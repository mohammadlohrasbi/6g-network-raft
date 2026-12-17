'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),os=require('os'),{randomUUID}=require('crypto');
const g=require('./gossip'),p=require('./gossip-peer');
test('explicit consent for writes and every fault, fixed modes and acceptable intervals',()=>{
 for(const b of [{mode:'pilot'},{mode:'other',confirm:true},{mode:'single',confirm:true,level:'8'},{mode:'sweep',confirm:true,load:true},
   {mode:'sweep',confirm:true,write:true,role:'leader',fault:true,faults:1}])assert.throws(()=>g.options(b));
 assert.deepEqual(g.options({mode:'sweep',confirm:true,write:true,role:'leader',fault:true,faults:4}).levels,[4,8,12,16]);
 assert.deepEqual(g.options({mode:'check',role:'leader'}),{mode:'check'});
 assert.throws(()=>p.peer('2'));assert.throws(()=>p.peer(0));
});
test('only valid writes enter percentiles, bytes and throughput',()=>{
 const r=g.traffic({elapsed:2000,rows:[{outcome:'valid',bytes:200,ms:20,start:1,channel:'a',contract:'b'},
  {outcome:'invalid',bytes:999,ms:200,start:2},{outcome:'read_ok',channel:'a',contract:'c',start:4},{outcome:'late'}]});
 assert.equal(r.p99,20);assert.equal(r.valid_tps,.5);assert.equal(r.kbps,.8);assert.equal(r.targets,2);assert.equal(r.dropped,1);
});
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gossip-unit-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const levels=Object.fromEntries(p.orgs.map(i=>[i,4])),changes=[],observed=[];
 const rows=()=>Object.fromEntries(p.orgs.map(i=>[i,{seconds:levels[i],started:'boot',count:2,channels:Array(20).fill('channel')}]));
 const io={orgs:p.orgs,inventory:async()=>({rows:rows()}),cluster:async()=>({rows:rows()}),host:()=>({}),guard(){},
   sleep:async()=>{},count:async()=>2,verify:async()=>{},change:async(i,v,b,folder,log,restore=false)=>{
     if(levels[i]!==v)changes.push([i,v,restore]);levels[i]=v;
   }};
 async function run(mode,fn,extra={}){
   const r={id:randomUUID(),rows:[],events:[],options:g.options({mode,confirm:true,...extra})};
   fs.mkdirSync(path.join(root,r.id));
   await g.runExperiment(r,io,fn|| (async (r,x)=>{observed.push(x.level);x.status='finished';}),root);
   return r;
 }
 return {changes,observed,run,io,levels,root};
}
test('check does not change containers, pilot only touches Org2 and restores it',async t=>{
 const f=fixture(t);assert.equal((await f.run('check')).status,'finished');assert.equal(f.changes.length,0);
 const r=await f.run('pilot');assert.deepEqual(f.observed,[4,8]);assert.ok(r.restored);assert.deepEqual(f.changes,[[2,8,false],[2,4,true]]);
});
test('whole sweep measures every repeat, then restores in reverse order',async t=>{
 const f=fixture(t);const r=await f.run('sweep',null,{repeat:2});
 assert.equal(r.status,'finished');assert.deepEqual(f.observed,[4,4,8,8,12,12,16,16]);
 assert.equal(f.changes.length,32);assert.deepEqual(f.changes.slice(-8).map(x=>x[0]),[...p.orgs].reverse());
});
test('operator stop, resource failure and failed readiness roll back',async t=>{
 for(const fail of ['stop','guard','warm']){
   const f=fixture(t);
   if(fail==='warm')f.io.count=async()=>0;
   if(fail==='guard')f.io.guard=()=>{if(f.changes.length>0)throw Error('disk');};
   const r=await f.run('single',async r=>{r.stop=true;});
   assert.equal(r.status,fail==='stop'?'stopped':'failed');assert.ok(r.restored);assert.ok(Object.values(f.levels).every(v=>v===4));
 }
});
test('kept setting can be restored after a failed rollback attempt',async t=>{
 const f=fixture(t);assert.ok((await f.run('apply')).kept);
 const change=f.io.change;f.io.change=async()=>{throw Error('docker');};
 assert.equal((await f.run('restore')).status,'failed');assert.ok(fs.existsSync(path.join(f.root,'pending.json')));
 f.io.change=change;assert.ok((await f.run('restore')).restored);
});
test('rejects image, memory, bind, TLS and port drift before compose up',()=>{
 const n=p.peer(2),cfg=path.resolve(__dirname,'../config');
 const svc={environment:{CORE_PEER_TLS_ENABLED:'true'},mem_limit:512,memswap_limit:1024,ports:[{target:8051,published:'8051',protocol:'tcp',host_ip:'127.0.0.1'}],volumes:[{target:'/var/hyperledger/production',type:'volume',source:n},{type:'bind',target:'/etc/hyperledger/percfg/core.yaml',source:cfg+'/core.yaml',read_only:true}]};
 const live={Image:'id',Config:{Labels:{'com.docker.compose.project':'config','com.docker.compose.service':n,'com.docker.compose.project.working_dir':cfg},Env:['CORE_PEER_TLS_ENABLED=true']},
 HostConfig:{Memory:512,MemorySwap:1024,PortBindings:{'8051/tcp':[{HostIp:'127.0.0.1',HostPort:'8051'}]}},
 Mounts:[{Name:'config_'+n,Type:'volume',RW:true,Destination:'/var/hyperledger/production'},{Source:cfg+'/core.yaml',Type:'bind',RW:false,Destination:'/etc/hyperledger/percfg/core.yaml'}]};
 assert.equal(p.validate(2,live,svc,'id'),4);
 for(const mutate of [l=>l.Image='new',l=>l.HostConfig.Memory=1,l=>l.Mounts.pop(),l=>l.Config.Env=[],l=>l.HostConfig.PortBindings={}]){
  const copy=structuredClone(live);mutate(copy);assert.throws(()=>p.validate(2,copy,svc,'id'));
 }
});
