'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {summarize,measure}=require('./storage');
const {inventory,older,clean}=require('./ledger-reports');
test('physical channel blocks across replicas exclude indexes, packages and WAL',()=>{
 const data=summarize([{node:'peer0.org1',rows:new Map([['',100],['externalbuilder/builds',50],['lifecycle/chaincodes',20],['ledgersData/chains/chains/datachannel',10],['ledgersData/chains/index',1]])},
 {node:'orderer',rows:new Map([['',120],['etcdraft',90],['etcdraft/wal',89],['chains/datachannel',10],['chains/system-channel',5]])}]);
 assert.deepEqual(data.groups,{build:50,packages:20,raft:90,blocks:25,other:35});
 assert.deepEqual(data.channels[0],{name:'datachannel',peer:10,orderer:10,copies:2});
 assert.equal(data.active,220);
 assert.throws(()=>summarize([{node:'orderer',rows:new Map([['',1],['etcdraft',2]])}]));
});
test('retain newest per category and active runs, refuse changed plans',t=>{
 const dir=fs.mkdtempSync(path.join(__dirname,'storage-test-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 function make(i,status='finished',category='research'){
  const id='4527adca-d06e-4537-bc13-ab324ee21ef'+i;
  const f=path.join(dir,category,id+'.json');
  fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify({id,status}));
  fs.utimesSync(f,i,i);return f;
 }
 const a=make(1),b=make(2),c=make(3,'running'),d=make(4,'finished','dynamic-c');
 assert.ok(measure(dir,1).get('research')>0);
 const old=older(inventory(dir));assert.equal(old.count,1);
 fs.utimesSync(b,5,5);assert.throws(()=>clean(old.hash,dir,true));
 assert.equal(clean(older(inventory(dir)).hash,dir,true),1);
 assert.ok(!fs.existsSync(a)&&[b,c,d].every(f=>fs.existsSync(f)));
});
