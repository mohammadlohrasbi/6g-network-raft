'use strict';
const cmd=require('util').promisify(require('child_process').execFile);
const members=['orderer.example.com','orderer2.example.com','orderer3.example.com'];
const docker=(...args)=>cmd('docker',args,{timeout:25000,maxBuffer:2*1024*1024});
// Election records may precede thousands of application blocks. Stream retained
// logs to avoid buffering the full file or silently selecting an older leader.
async function lastElection(name,since){
  const child=require('child_process').spawn('docker',['logs','--timestamps','--since',since,name],{timeout:15000});
  let last;
  const read=async stream=>{
    const lines=require('readline').createInterface({input:stream,crlfDelay:Infinity});
    for await(const line of lines){
      const m=line.match(/^(\S+).*Raft leader changed:\s*\d+ -> (\d+)[^\n]*?channel=datachannel\s+node=(\d+)/);
      if(m&&(!last||m[1]>=last.time))last={name,time:m[1],leader:Number(m[2]),node:Number(m[3])};
    }
  };
  const exit=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',n=>n===0?resolve():reject(Error('Cannot read election log: '+name)));});
  await Promise.all([read(child.stdout),read(child.stderr),exit]);
  if(!last)throw Error('No datachannel election evidence for '+name);
  return last;
}
async function roles(){
  const observations=await Promise.all(members.map(async name=>{
    const state=JSON.parse((await docker('inspect',name)).stdout)[0];
    if(!state.State.Running||state.State.Restarting||state.Config.Labels['com.docker.compose.project.working_dir']!=='/root/6g-network-raft/config')
      throw Error('Three running project orderers are required');
    return lastElection(name,state.State.StartedAt);
  }));
  const leader=observations[0].leader;
  if(!leader||!observations.every(r=>r.leader===leader)||new Set(observations.map(r=>r.node)).size!==3||!observations.some(r=>r.node===leader))
    throw Error('Orderers do not agree on the channel leader');
  return observations;
}
module.exports=async function(run,record,save,clock,sleep){
  const choose=rs=>rs.find(r=>(r.node===r.leader)===(run.role==='leader')).name;
  const initial=await roles(),target=choose(initial);
  const leader=initial.find(r=>r.node===r.leader).name,firstFollower=initial.find(r=>r.node!==r.leader).name;
  const survivor=members.find(n=>n!==leader&&n!==firstFollower);
  const port=7050+1000*members.indexOf(survivor),unit='fabric-study-'+run.id;
  run.orderers=initial;run.target=target;run.submit_endpoint=survivor+':'+port;
  async function probe(phase,i){
    const row={phase,seq:i,start_ms:clock()};
    try{
      const payload=JSON.stringify({Args:['RecordSignalStrength','raft-'+run.id+'-'+i,'-72','100','100','']});
      const r=await docker('exec','-e','CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp','peer0.org1.example.com',
        'peer','chaincode','invoke','-C','datachannel','-n','LocationBasedSignalStrength','-c',payload,
        '-o',run.submit_endpoint,'--tls','--cafile','/etc/hyperledger/fabric/orderer-tls/ca.crt','--waitForEvent','--waitForEventTimeout','15s');
      const match=(r.stdout+r.stderr).match(/txid\s+\[([a-f0-9]+)\].*?status\s+\((\w+)\)/i);
      if(!match)throw Error('Missing Fabric validation receipt');
      row.txid=match[1];row.outcome=match[2]==='VALID'?'valid':'invalid';row.validation=match[2];
    }catch(e){row.outcome='unconfirmed';row.error=String(e.stderr||e.message).slice(-350);}
    row.end_ms=clock();row.latency_ms=row.end_ms-row.start_ms;record(row);
  }
  let phase='baseline',done=false,i=0;
  const pending=new Set();
  const traffic=(async()=>{
    while(!done&&!run.stop){
      if(pending.size<4){const task=probe(phase,i++);pending.add(task);task.then(()=>pending.delete(task),()=>pending.delete(task));}
      else record({phase,seq:i++,outcome:'client_busy',end_ms:clock()});
      await sleep(1000);
    }
    await Promise.all([...pending]);
  })();
  let attempted=false;
  async function restore(){
    await cmd('systemctl',['stop',unit],{timeout:30000}).catch(()=>{});
    await docker('start',target);
    if((await docker('inspect','-f','{{.State.Running}}',target)).stdout.trim()!=='true')throw Error('Orderer restart unconfirmed: '+target);
    run.running_observed_ms=clock();phase='recovery';save();
  }
  try{
    await sleep(10000);
    if(run.stop)return;
    if(run.rows.filter(r=>r.phase==='baseline'&&r.outcome==='valid').length<2)throw Error('Insufficient valid baseline through surviving endpoint');
    if(choose(await roles())!==target)throw Error('Role changed after baseline');
    if(run.stop)return;
    run.fault_requested_ms=clock();phase='transition';attempted=true;
    // Host supervision owns the restart even if the Node service is interrupted.
    await cmd('systemd-run',['--unit='+unit,'--property=Type=exec','--property=RuntimeMaxSec=40s',
      '--property=ExecStopPost=/usr/bin/docker start '+target,'/bin/sh','-ec',
      '/usr/bin/docker stop -t 5 "$1" >/dev/null; sleep 12','sh',target],{timeout:10000});
    const until=clock()+10000;
    while((await docker('inspect','-f','{{.State.Running}}',target)).stdout.trim()==='true'){
      if(clock()>until)throw Error('Stop was not observed');await sleep(150);
    }
    run.stop_observed_ms=clock();phase='outage';save();
    while(clock()<run.stop_observed_ms+12000&&!run.stop)await sleep(200);
    await restore();attempted=false;
    await sleep(15000);
  }finally{
    try{if(attempted)await restore();}finally{done=true;await traffic;}
  }
};
