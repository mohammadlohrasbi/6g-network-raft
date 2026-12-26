'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const base='/root/6g-ledger-sessions';
const root=path.resolve(__dirname,'..');
const run=(cmd,args)=>cp.execFileSync(cmd,args,{encoding:'utf8',timeout:25000,maxBuffer:16<<20,stdio:['ignore','pipe','pipe']});
function measure(dir,depth=0){
 if(fs.realpathSync(dir)!==dir||fs.statSync(dir).dev!==fs.statSync(root).dev)throw Error('unexpected mount');
 const rows=new Map();
 for(const line of run('du',['-x','-B1','-d',String(depth),'-0','--',dir]).split('\0')){
  if(!line)continue;
  const i=line.indexOf('\t'),size=Number(line.slice(0,i));
  if(i<1||!Number.isSafeInteger(size))throw Error('invalid du');
  rows.set(path.relative(dir,line.slice(i+1)),size);
 }
 if(!rows.has(''))throw Error('missing total');
 return rows;
}
function summarize(volumes){
 const channels=new Map(),groups={build:0,packages:0,raft:0,blocks:0,other:0};
 const nodes=volumes.map(({node,rows})=>{
  const peer=node.startsWith('peer'),prefix=peer?'ledgersData/chains/chains/':'chains/';
  const total=rows.get(''),build=rows.get('externalbuilder/builds')||0,
    packages=rows.get('lifecycle/chaincodes')||0,raft=rows.get('etcdraft')||0;
  let blocks=0;
  for(const [p,n] of rows){
   if(!p.startsWith(prefix))continue;
   const name=p.slice(prefix.length);
   if(!/^[a-z][a-z0-9.-]{0,248}$/.test(name))continue;
   const c=channels.get(name)||{name,peer:0,orderer:0,copies:0};
   c[peer?'peer':'orderer']+=n;c.copies++;blocks+=n;channels.set(name,c);
  }
  const other=total-build-packages-raft-blocks;
  if(!Number.isSafeInteger(other)||other<0)throw Error('inconsistent volume');
  const row={node:node.replace('.example.com',''),total,build,packages,raft,blocks,other};
  for(const k of Object.keys(groups))groups[k]+=row[k];
  return row;
 });
 return {groups,nodes,channels:[...channels.values()],active:nodes.reduce((s,r)=>s+r.total,0)};
}
function scan(){
 const {live,state,detached}=require('./ledger-admin');
 const initial=state(),active=live();
 if(initial.stage==='working')throw Error('busy');
 const volumeDir=name=>{
  const p=run('docker',['volume','inspect','-f','{{.Mountpoint}}',name]).trim();
  if(!p.endsWith('/'+name+'/_data'))throw Error('volume path');
  return p;
 };
 const data=summarize(active.map(v=>({node:v.node,rows:measure(volumeDir(v.name),v.node.startsWith('peer')?4:2)})));
 let inactive=0;
 if(['new','returned','partial'].includes(initial.stage)){
  detached(initial,active);
  for(const name of initial.pending){
   const old=initial.old.find(v=>v.name===name);
   const v=JSON.parse(run('docker',['volume','inspect',name]))[0];
   if(v.Name!==name||v.Driver!=='local'||v.CreatedAt!==old.created||v.Labels?.['com.docker.compose.volume']!==old.node||run('docker',['ps','-aq','--filter','volume='+name]).trim())throw Error('detached volume changed');
   inactive+=measure(volumeDir(name)).get('');
  }
 }else if(initial.stage!=='idle')throw Error('review');
 const backups=fs.existsSync(base)?measure(base,1):new Map();
 const baseline=backups.get('baseline')||0,sessions=(backups.get('')||0)-baseline;
 const reports=require('./ledger-reports').inventory();
 const older=require('./ledger-reports').older(reports);
 const allocated=reports.files.reduce((sum,f)=>sum+f.allocated,0);
 const tools=fs.existsSync(root+'/test-tools')?measure(root+'/test-tools').get(''):0;
 if(JSON.stringify(initial)!==JSON.stringify(state())||JSON.stringify(active)!==JSON.stringify(live()))throw Error('changed');
 const d=fs.statfsSync(root),free=d.bavail*d.bsize,used=(d.blocks-d.bfree)*d.bsize;
 const rest=used-data.active-inactive-baseline-sessions-tools;
 if(rest<0||tools<allocated)throw Error('storage changed');
 return {...data,free,used,reserved:(d.bfree-d.bavail)*d.bsize,rest,baseline,sessions,inactive,tools:tools-allocated,
  reports:allocated,count:reports.count,older:older.files.reduce((a,f)=>a+f.allocated,0),olderCount:older.count,
  stage:initial.stage,session:initial.session,at:Date.now()};
}
let pending,cache,failed=0;
async function read(s){
 if(pending)return pending;
 const key=JSON.stringify(s);
 if(cache?.key===key&&Date.now()-cache.data.at<60000)return cache.data;
 if(Date.now()-failed<10000)throw Error('retry later');
 pending=new Promise((resolve,reject)=>{
  cp.execFile(process.execPath,[__filename,'scan'],{timeout:90000},(err,out)=>{
   try{if(err)throw err;const data=JSON.parse(out);cache={data,key};resolve(data)}
   catch(e){failed=Date.now();reject(e)}
  });
 }).finally(()=>{pending=null});
 return pending;
}
if(require.main===module&&process.argv[2]==='scan')console.log(JSON.stringify(scan()));
module.exports={summarize,read,measure};
