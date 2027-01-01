'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {summarize,finish,pilot}=require('./execution-quality');
const rejected={tool:'caliper',ok:false,committed:9,rejected:1,org_verified:true,error:'Caliper: 9/10 successful, 1 rejected'};
const stage=()=>({status:'partial',planned:1,rows:[{start:0,outcome:'valid'}],test:{status:'partial',rows:1,expectedRows:1,completeRows:0,quality:summarize([rejected],10,1)}});
test('a measured rejection completes execution without losing the failure',()=>{
 const r=stage();finish(r);a.equal(r.status,'finished');a.equal(r.execution.toolPct,90);
 a.equal(r.execution.withRejections,true);a.equal(r.test.completeRows,0);
 a.equal(require('../public/c-progress')({...r,generation:{},config:{}},[]).goal,100);
 const read=summarize([{...rejected,committed:null,responses_ok:9}],10,1);
 a.equal(read.successPct,90);a.equal(read.complete,true);
});
test('missing evidence, execution errors, unknown device outcomes and safety gates stay incomplete',()=>{
 for(const patch of [{rejected:null},{rejected:0},{org_verified:false},{jobStatus:'failed'},{error:'timeout'},{committed:11},{committed:null}]){
   const q=summarize([{...rejected,...patch}],10,1,true);a.equal(q.complete,false);
 }
 a.equal(summarize([rejected],10,2).complete,false);
 for(const patch of [{windowExpired:true},{unstarted:1},{relayIssues:1},{phoneService:{missing:[1]}},{rows:[{start:1,outcome:'unconfirmed'}]}]){
   const r={...stage(),...patch};finish(r);a.equal(r.status,'partial');
 }
 for(const status of ['stopped','failed','interrupted']){const r={...stage(),status};finish(r);a.equal(r.status,status)}
});
test('pilot review requires matching raw evidence, skips completed work and never overwrites history',()=>{
 const fs=require('fs'),path=require('path'),base=fs.mkdtempSync(path.join(require('os').tmpdir(),'pilot-'));
 try{
 const dir=path.join(base,'dynamic-c');fs.mkdirSync(dir);fs.mkdirSync(path.join(base,'research'));
 const id='a'.repeat(36),toolId='b'.repeat(36);
 const r=stage();delete r.test.quality;
 Object.assign(r,{id,ended:'yes',series:{id},config:{population:{distribute:true}}});
 Object.assign(r.test,{id:toolId,name:'load',type:'research',txNumber:10});
 const report={id,plan:{series:{pilot:true}},status:'partial',stages:[{name:'load',id,toolId,status:'partial'},{status:'finished'},{status:'finished'}]};
 const file=path.join(dir,id+'.json');fs.writeFileSync(file,JSON.stringify(r));
 pilot(report,dir);a.equal(report.status,'partial');
 const job={id:toolId,dynamicId:id,status:'partial',ended:'yes',txNumber:10,rows:[rejected]};
 fs.writeFileSync(path.join(base,'research',toolId+'.json'),JSON.stringify(job));
 pilot(report,dir);a.equal(report.status,'finished');a.equal(report.stages[0].execution.toolPct,90);
 a.equal(JSON.parse(fs.readFileSync(file)).status,'partial');
 }finally{fs.rmSync(base,{recursive:true})}
});
