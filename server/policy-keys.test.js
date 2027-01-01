'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const lib=require('./policy-keys'),{verifyProbe}=require('./phase38');
const first='dc-'+require('crypto').randomUUID();
test('setup stops on an unconfirmed write and never replays it',async()=>{
 const r={};let calls=0;
 await assert.rejects(lib.seed({send:async()=>{if(++calls===2)throw Error('uncertain');return 'valid'}},r,first,10),/uncertain/);
 assert.equal(calls,2);assert.equal(r.pairedPolicySetups[1].outcome,'unconfirmed');
 assert.throws(()=>lib.committed(r,{policyKey:first,policyKeyCount:10}));
});
test('only complete isolated 1 and 2 TPS results unlock the main series',async()=>{
 const run={setupOnlyPolicy:true,contract:'UpdatePolicy',channel:'policychannel',policyMode:'independent',txNumber:10,status:'finished',policyKey:first,
 rows:[1,2].map(target_tps=>({target_tps,tool:'caliper',contract:'UpdatePolicy',ok:true,committed:10,rejected:0,policyMode:'independent'}))};
 run.policyKeys=await lib.seed({send:async(tx,args)=>{assert.equal(args[0],tx.key);return 'valid'}},run,first,10);
 verifyProbe(run);
 run.rows[1].rejected=1;assert.throws(()=>verifyProbe(run));run.rows[1].rejected=0;
 run.pairedPolicySetups[1].key=first;assert.throws(()=>verifyProbe(run));
});
test('two concurrent workers use disjoint keys and a shared run retains one key',async()=>{
 const Module=require('module'),old=Module._load;
 const pool=lib.keys(first,10),sent=[];
 const init=async(index,policyKeys)=>{
   const w=require('./research-workload').createWorkloadModule();
   await w.initializeWorkloadModule(index,2,0,{policyKey:first,policyKeys,contractName:'UpdatePolicy',genericModule:'fake38'},
     {sendRequests:async req=>{sent.push(req.contractArguments[0])}});
   return w;
 };
 try{
   Module._load=function(n,...a){return n!=='fake38'?old.call(this,n,...a):{createWorkloadModule:()=>({
      initializeWorkloadModule(i,w,r,args,adapter){this.adapter=adapter},
      submitTransaction(){return this.adapter.sendRequests({contractArguments:['x','allow-all']})}
   })}};
   const workers=await Promise.all([init(0,pool),init(1,pool)]);
   await Promise.all(pool.map((_,i)=>workers[i%2].submitTransaction()));
   assert.deepEqual(sent,pool);
   await assert.rejects(workers[0].submitTransaction(),/exhausted/);
   const shared=await init(0);await shared.submitTransaction();await shared.submitTransaction();
   assert.deepEqual(sent.slice(10),[first,first]);
 }finally{Module._load=old}
});
