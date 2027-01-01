'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function pilot(prior,mode){
 const fast=mode==='--fast-with-policy';
 if(fast){
   assert.ok(prior.matrix&&prior.plan.series.pilot&&prior.stages.length===3&&
     ['partial','finished'].includes(prior.status)&&prior.plan.test.width===1);
   assert.deepEqual(prior.stages.map(x=>x.name),['load','reads','spread']);
 }else assert.ok(prior.matrix&&prior.status==='stopped'&&prior.stages.length===208);
 const body={...prior.plan,series:{levels:{},pilot:true,repeat:1,rest:15},
   test:{...prior.plan.test,confirmFault:false,names:['load','reads','spread']}};
 if(fast){body.seedPolicy=true;body.test.width=2}
 const {stages,report}=require('./c-series').plan(body,false);
 assert.deepEqual(stages.map(t=>t.name),body.test.names);
 assert.deepEqual(stages.map(t=>t.pair.info.requests??t.pair.info.count),[1780,1800,10]);
 for(const t of report.stages){
   const base=prior.stages.find(x=>x.name===t.name&&x.axis==='base');
   for(const k of ['users','iot','limit','speed','tps','slots','requests'])assert.equal(t[k],base[k],k);
 }
 assert.equal(body.users,5);assert.equal(body.iot,10);assert.equal(body.limit,3);
 assert.equal(body.speed,15);assert.equal(stages[0].config.tps,2);
 return body;
}
function read(dir,id,mode){
 assert.match(id,/^[0-9a-f-]{36}$/);
 const prior=JSON.parse(fs.readFileSync(path.join(dir,id+'.json.series')));
 assert.equal(prior.id,id);
 if(mode==='--check38'||mode==='--main195'){
   const body=require('./phase38').mainPlan(prior);
   return {...body,consoleAction:mode};
 }
 return pilot(prior,mode);
}
function listen(dir,launch){
 const root='/run/6g-pilot33';
 if(!fs.existsSync(root))return;
 const st=fs.lstatSync(root);
 if(!st.isDirectory()||st.uid!==0||(st.mode&0o077))return;
 let n=0;
 const timer=setInterval(()=>{
   const file=root+'/start-'+process.pid;
   if(++n>=120)clearInterval(timer);
   if(!fs.existsSync(file))return;
   clearInterval(timer);
   try{
     const st=fs.lstatSync(file);
     assert.ok(st.isFile()&&st.uid===0&&Math.abs(Date.now()-st.mtimeMs)<10000);
     fs.renameSync(file,root+'/used');
     const [inv,id,mode,probeId]=fs.readFileSync(root+'/used','utf8').trim().split(' ');
     assert.equal(inv,process.env.INVOCATION_ID);
     const body=read(dir,id,mode);
     if(mode==='--main195'){
       assert.match(probeId,/^[a-f0-9-]{36}$/);
       const result=JSON.parse(fs.readFileSync(path.join(dir,'../research',probeId+'.json')));
       assert.equal(result.id,probeId);
       require('./phase38').verifyProbe(result);
     }
     const run=launch(body);
     fs.writeFileSync(root+'/result',run+'\n');
   }catch(e){fs.writeFileSync(root+'/result','STOP '+e.message+'\n');}
 },500).unref();
}
module.exports={listen,pilot};
if(require.main===module){
 const p=read(path.resolve(__dirname,'../test-tools/dynamic-c'),process.argv[2],process.argv[3]);
 console.log('PREVIEW',p.test.names,'targets 1780/1800/10, no Raft, seedPolicy',!!p.seedPolicy,'width',p.test.width);
}
