'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choices,detached,nodes,validate}=require('./ledger-admin');
const set=prefix=>nodes.map(node=>({node,name:prefix+node,created:'2026-01-01'}));
const old=set('config_'),active=set('config_session-1a2b3c4d_');
const pending=old.map(v=>v.name),s={active,old,pending};
test('no deletion until a fresh set exists and all reads pass',()=>{
 assert.deepEqual(choices('idle',true,32000),[]);
 assert.deepEqual(choices('idle',true,32768),['fresh']);
 assert.deepEqual(choices('new',false,50000),['restore']);
 assert.deepEqual(choices('new',true,12),['restore','purge']);
 for(const stage of ['working','review','broken'])assert.deepEqual(choices(stage,true,90000),[]);
 assert.deepEqual(choices('partial',true,50000),['purge']);
 assert.deepEqual(choices('returned',false,50000),[]);
});
test('never select active, unrelated, reordered or replaced volumes',()=>{
 detached(s,active);
 for(const bad of [old,active.slice(1),active.slice().reverse(),set('other_'),active.map(v=>({...v,created:'later'}))])
   assert.throws(()=>detached(s,bad));
 assert.throws(()=>detached({...s,old:active,pending:active.map(v=>v.name)},active));
 assert.throws(()=>validate(set('config_session-BAD_')));
});
test('resume accepts only exact remaining suffix, either direction',()=>{
 detached({...s,pending:pending.slice(4)},active);
 detached({active:old,old:active,pending:active.map(v=>v.name)},old);
 for(const bad of [[],pending.slice(0,5),[active[10].name],['other'],pending.slice().reverse()])assert.throws(()=>detached({...s,pending:bad},active));
});
test('mock purge refuses attached sets and tolerates interruption after removal',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const fixture=structuredClone({...s,stage:'working',action:'purge',session:'session-1a2b3c4d',readId:'console.12345678',before:1024});
 const v=n=>({Name:n.name,CreatedAt:n.created,Labels:{'com.docker.compose.project':'config','com.docker.compose.volume':n.node},Driver:'local'});
 const disk=new Set(pending);let attached=true,fail=true;
 const fakeFS={existsSync:()=>true,statfsSync:()=>({bavail:1024,bsize:1048576}),readFileSync:()=>'/root/6g-ledger-sessions/'+fixture.session,writeFileSync(){},renameSync(){}};
 function run(cmd,a){
  assert.equal(cmd,'docker');
  if(a[0]==='inspect')return JSON.stringify(active.map((n,i)=>({Name:'/'+n.node,State:{Running:true},Config:{Labels:{'com.docker.compose.project':'config','com.docker.compose.service':n.node}},Mounts:[{Destination:'/var/hyperledger/production'+(i<3?'/orderer':''),Type:'volume',Name:n.name}]})));
  if(a[0]==='ps')return attached?'used':'';
  if(a[1]==='ls')return [...disk].join('\n');
  if(a[1]==='inspect')return JSON.stringify(a.slice(2).map(k=>v([...active,...old].find(n=>n.name===k))));
  assert.equal(a[1],'rm');assert.ok(disk.delete(a[2]));
  if(fail&&disk.size===7){fail=false;throw Error('interrupt')}
  return '';
 }
 const context={__dirname,module:{},console:{log(){}},process:{argv:[]},require:id=>id==='fs'?fakeFS:id==='child_process'?{execFileSync:run}:id==='./deploy-state'?{progress:()=>({complete:true})}:require(id)};
 vm.runInNewContext(fs.readFileSync(__dirname+'/ledger-admin.js','utf8'),context);
 assert.throws(()=>context.clearOld(fixture));assert.equal(disk.size,11);
 attached=false;assert.throws(()=>context.clearOld(fixture),/interrupt/);assert.equal(disk.size,7);
 assert.equal(context.clearOld(fixture).stage,'idle');assert.equal(disk.size,0);
});
