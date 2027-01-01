'use strict';
const {performance}=require('perf_hooks');
const {connectGateway}=require('./connection');
const execFile=require('util').promisify(require('child_process').execFile);
const clock=()=>performance.timeOrigin+performance.now();
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const data=['datachannel','LocationBasedSignalStrength'];
const audit=['auditchannel','LogAccessAudit'];
const errorText=e=>String(e.message||e).slice(0,350);

// Keep the offered schedule independent of outcomes. Report missed arrivals
// rather than queuing an unbounded backlog on the 4 GiB host.
async function paced(count,rate,task,drop,cancel){
  const pending=new Set(),start=clock();
  try{
    for(let i=0;i<count&&!cancel();i++){
      await sleep(start+1000*i/rate-clock());
      if(cancel())break;
      if(pending.size>=32){drop(i);continue;}
      const job=Promise.resolve().then(()=>task(i));pending.add(job);
      job.then(()=>pending.delete(job),()=>pending.delete(job));
    }
  }finally{await Promise.all([...pending]);}
}
function decodeStatus(protos,bytes){
  if(!bytes.length)throw Error('Empty QSCC reply');
  let tx;
  try{tx=protos.ProcessedTransaction.deserializeBinary(bytes);}
  catch(e){if(bytes.at(-1)!==10)throw e;tx=protos.ProcessedTransaction.deserializeBinary(bytes.subarray(0,-1));}
  return typeof tx.getValidationCode==='function'?tx.getValidationCode():tx.getValidationcode();
}
function peerTypes(){
  const api=require('@hyperledger/fabric-protos');
  const types=api.peer??api.protos;
  if(!types?.ProcessedTransaction?.deserializeBinary)throw Error('ProcessedTransaction decoder unavailable');
  return types;
}
async function observePeer(org,txid){
  const protos=peerTypes();
  if(!Number.isInteger(org)||org<1||org>8||!/^[a-f0-9]{64}$/.test(txid))throw Error('Invalid peer or transaction');
  const host='peer0.org'+org+'.example.com';
  const reply=await execFile('docker',['exec','-e','CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp','-e',
  'CORE_PEER_ADDRESS='+host+':'+(6051+org*1000),host,'peer','chaincode','query','-C',audit[0],'-n','qscc',
  '-c',JSON.stringify({Args:['GetTransactionByID',audit[0],txid]}),'--raw'],{encoding:'buffer',timeout:5000,maxBuffer:2*1024*1024});
  const bytes=reply.stdout;
  return decodeStatus(protos,bytes);
}
async function execute(run,save){
  const sessions=new Map();
  const cancelled=()=>run.stop;
  async function contract(org,channel,name){
    if(!sessions.has(org))sessions.set(org,connectGateway(org));
    return (await sessions.get(org)).gateway.getNetwork(channel).getContract(name);
  }
  function record(row){run.rows.push(row);}
  async function query(org,target,fn,args){
    const c=await contract(org,...target);
    return c.newProposal(fn,{arguments:args, endorsingOrganizations:['org'+org+'MSP']}).evaluate();
  }
  async function write(org,target,fn,args,row,onTx){
    row.start_ms=clock();
    try{
      const c=await contract(org,...target),p=c.newProposal(fn,{arguments:args});
      row.txid=p.getTransactionId();
      const endorsed=await p.endorse();
      if(onTx)onTx(row.txid);
      const commit=await endorsed.submit();
      const status=await commit.getStatus();
      row.code=Number(status.code);row.outcome=status.successful?'valid':'invalid';
      row.block=String(status.blockNumber);
    }catch(e){row.outcome='unconfirmed';row.error=errorText(e);}
    row.end_ms=clock();row.latency_ms=row.end_ms-row.start_ms;record(row);return row;
  }
  async function load(label,n,tps,task,fields={}){
    await paced(n,tps,task,i=>record({...fields,phase:label,seq:i,outcome:'client_busy',end_ms:clock()}),cancelled);
    save();
  }
  const prefix='study-'+run.id, n=run.count, rate=run.tps;
  const signal=(key,x,y)=>[key,'-72',String(x),String(y),''];
  const log=(key)=>[key,'study'];
  async function readRow(org,target,fn,args,fields){
    const start=clock();
    try{
      const bytes=await query(org,target,fn,args),end=clock();
      const value=JSON.parse(Buffer.from(bytes).toString());
      const row={...fields,start_ms:start,end_ms:end,latency_ms:end-start,response_bytes:bytes.length,outcome:'response'};
      record(row);return {row,value};
    }catch(e){record({...fields,start_ms:start,end_ms:clock(),outcome:'read_error',error:errorText(e)});return {};}
  }
  async function freshness(){
    const sites=JSON.parse(Buffer.from(await query(1,data,'NetworkStatus',[])).toString());
    const pair=[1,2].map(i=>sites.find(a=>a.antennaID==='antenna-'+i));
    if(!pair.every(a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.y)))throw Error('Two seeded cells required');
    const xy=Array.from({length:n},(_,i)=>['x','y'].map(k=>Math.round(pair[0][k]+(pair[1][k]-pair[0][k])*i/(n-1))));
    const index=new Map(xy.map((pt,i)=>[pt.join(','),i]));
    if(index.size!==n)throw Error('Route too short to encode unique report positions');
    // Fixed-width decimal coordinates preserve the user key and exact total argument bytes.
    const args=i=>{
      const fields=signal('',...xy[i]);fields[2]=fields[2].padStart(6,'0');fields[3]=fields[3].padStart(6,'0');
      fields[0]=prefix.padEnd(256-Buffer.byteLength(fields.join('')),'x');return fields;
    };
    const generated=[],key=args(0)[0];
    const initial=[...args(0)];
    const location=[xy[0][0],xy[0][1]];
    for(let dx=-1;index.has(location.join(','));dx++){location[0]=Math.max(0,xy[0][0]+dx);location[1]=Math.max(0,xy[0][1]-1);if(dx>n+1)throw Error('No distinct warmup location');}
    initial[2]=String(location[0]).padStart(6,'0');initial[3]=String(location[1]).padStart(6,'0');
    generated[-1]=clock();index.set(location.join(','),-1);
    if((await write(1,data,'RecordSignalStrength',initial,{phase:'warmup',seq:-1,generated_ms:generated[-1]})).outcome!=='valid')
      throw Error('Initial signal record did not commit');
    let latest=-1;
    await load('handover',n,rate,async i=>{
      generated[i]=clock();latest=i;
      const read=async()=>{
        const snapshot=latest;
        const {row,value}=await readRow(2,data,'QueryAsset',[key],{phase:'destination',seq:i,latest_at_read:snapshot});
        if(!row)return;
        const observed=index.get([value?.x,value?.y].join(','));
        if(observed===undefined||generated[observed]==null)return;
        row.observed_seq=observed;row.cell=value.servingCell;row.age_ms=row.end_ms-generated[observed];row.stale=observed<snapshot;
      };
      await Promise.all([write(i<n/2?1:2,data,'RecordSignalStrength',args(i),{phase:'handover',seq:i,generated_ms:generated[i],argument_bytes:256}),read()]);
    });
  }
  async function spread(){
    peerTypes();
    for(let i=0;i<n&&!cancelled();i++){
      let observations=[];
      const row=await write(1,audit,'Log',log(prefix+i),{phase:'submit',seq:i},txid=>{
        observations=Array.from({length:8},(_,j)=>(async()=>{
          const until=clock()+30000,org=j+1;
          let error;
          do{
            try{
              const code=await observePeer(org,txid),observed=clock();
              record({phase:'peer',seq:i,org,txid,end_ms:observed,code,outcome:code===0?'valid':'invalid'});return;
            }catch(e){error=errorText(e);}
            await sleep(200);
          }while(clock()<until&&!cancelled());
          record({phase:'peer',seq:i,org,txid,outcome:'unobserved',error});
        })());
      });
      await Promise.all(observations);
      const times=run.rows.filter(r=>r.phase==='peer'&&r.txid===row.txid&&r.outcome==='valid').map(r=>r.end_ms);
      row.observed_peers=times.length;if(times.length===8)row.spread_ms=Math.max(...times)-Math.min(...times);
      save();
    }
  }
  async function hotspot(){
    const sites=JSON.parse(Buffer.from(await query(1,data,'NetworkStatus',[])).toString())
      .sort((a,b)=>a.antennaID.localeCompare(b.antennaID));
    if(sites.length!==8||!sites.every(a=>Number.isInteger(a.txPowerMilliDbm)))throw Error('Eight seeded cells with reported power are required');
    for(const phase of ['uniform','concentrated']){
      await load(phase,n,rate,i=>{
        const cell=phase==='uniform'?i%8:(i%10<8?0:1+(Math.floor(i/10)*2+i%10-8)%7);
        return write(1,data,'SetPower',[sites[cell].antennaID,String(sites[cell].txPowerMilliDbm)],{phase,seq:i,user:i,cell:sites[cell].antennaID});
      });
    }
  }
  async function interference(){
    for(const other of [0,rate,2*rate]){
      const phase='audit-'+other;
      await Promise.all([load(phase,n,rate,i=>write(1,data,'RecordSignalStrength',signal(prefix+phase+i,100,100),{phase,stream:'monitor',seq:i}),{stream:'monitor'}),
        other?load(phase,n*other/rate,other,i=>write(1,audit,'Log',log(prefix+phase+i),{phase,stream:'audit',seq:i}),{stream:'audit'}):null]);
    }
  }
  async function growth(){
    let key;
    for(let stage=0;stage<3&&!cancelled();stage++){
      for(let i=0;i<n&&!cancelled();i++){
        const id=prefix+'-'+stage+'-'+i;
        const result=await write(1,audit,'Log',log(id),{phase:'populate',stage,seq:i});
        if(result.outcome==='valid')key=id;
      }
      if(!key)throw Error('No valid records available');
      for(const fn of (stage%2?['QueryAllAssets','QueryAsset']:['QueryAsset','QueryAllAssets'])){
        await load(fn,n,rate,async i=>{
          const {row,value}=await readRow(1,audit,fn,fn==='QueryAsset'?[key]:[],{phase:fn,stage,seq:i});
          if(row&&Array.isArray(value))row.records=value.length;
        },{stage});
      }
      save();
    }
  }
  try{
    if(run.kind==='raft')await require('./study-raft')(run,record,save,clock,sleep);
    else await ({freshness,spread,hotspot,interference,growth})[run.kind]();
  }finally{
    for(const pending of sessions.values()){const s=await pending.catch(()=>null);if(s){s.gateway.close();s.client.close();}}
  }
}
module.exports={execute,clock,paced,observePeer,decodeStatus};
