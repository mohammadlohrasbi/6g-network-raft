'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const {nodeSample}=require('./dynamic-routes'),fig=require('../public/c-figures');
const name='peer0.org1.example.com';
test('cgroup readings use real intervals, retain zero and never extrapolate missing samples',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c-node-'));
 try{
   const file=path.join(dir,'cpu.stat'),groups=[{file,name}],r={samples:[],rows:[]};
   fs.writeFileSync(path.join(dir,'memory.current'),'2097152');
   function sample(t,cpu){
     fs.writeFileSync(file,'usage_usec '+cpu+'\n');
     const fabric=nodeSample(r,groups,t);r.samples.push({fabric});return fabric.nodes[name];
   }
   a.equal(sample(0,0).cpu,undefined);a.equal(sample(1000,2000000).cpu,200);
   a.equal(sample(4000,2000000).cpu,0);
   a.equal(sample(5000,100).cpu,undefined);
   const p=fig.nodePlots(r);
   a.equal(p.nodeCpu.data.length,11);
   a.deepEqual(p.nodeCpu.data[0],['Peer 1',50,200]);
   a.deepEqual(p.nodeMem.data[0],['Peer 1',2,2,null]);
   a.equal(p.nodeMem.data[10][1],null);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
const run=i=>({id:'sample'+i,elapsed:10000+i*1000,config:{users:i+1,iot:2},mode:'fabric',status:'finished',planned:1,
 rows:[{start:0,end:100,org:1,ms:100,outcome:'valid',channel:'a',contract:'b'}]});
test('legacy reports support organization traffic without fabricated resource measurements',()=>{
 const p=fig.nodePlots(run(0));
 a.equal(p.orgRate.data[0][2],.1);a.equal(p.orgDelay.data[0][2],100);
 a.equal(p.orgDelay.data[1][2],null);a.equal(p.nodeCpu.data[0][1],null);
});
test('full curves use actual durations, page repeats, exclude incompatible jobs, and preserve steps',()=>{
 const list=Array.from({length:8},(_,i)=>fig.describe(run(i),['a/b']));
 list[7].config.iot=5;
 for(const id of ['load','orgRate','cdf','latency']){
   const {audit}=fig.aggregate(list,list[0],'users','study:'+id+':0:1',0,0,false,true);
   const plot=list[0].m.plots[id],draw=n=>fig.overlay(audit,id,0,plot,'users',n);
   const first=draw(0),last=draw(1);
   a.equal(first.count,7);a.equal(first.pages,2);
   a.equal(new Set(first.rows.map(row=>row[0])).size,6);
   a.equal(last.rows[0][0],'sample6');
   a.doesNotMatch(first.svg,/NaN|undefined|Infinity/);
   if(id==='load')a.equal(last.rows.at(-1)[3],16);
   if(id==='cdf')a.match(first.svg,/H956V154/);
 }
});
