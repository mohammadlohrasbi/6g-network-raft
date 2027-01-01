'use strict';
const {randomUUID}=require('node:crypto');
const valid=k=>typeof k==='string'&&/^dc-[0-9a-f-]{36}$/.test(k);
function keys(first,n){
 if(!valid(first)||!Number.isInteger(n)||n<1||n>2000)throw Error('Invalid policy pool');
 return Array.from({length:n},(_,i)=>i?'dc-'+randomUUID():first);
}
function verify(pool,first,n){
 if(!Array.isArray(pool)||pool.length!==n||pool[0]!==first||new Set(pool).size!==n||!pool.every(valid))
   throw Error('Invalid or duplicate UpdatePolicy keys');
 return pool;
}
// Provision before starting the measured workload. Never replay an ambiguous write.
async function seed(client,parent,first,n,tick=()=>{}){
 const pool=keys(first,n);
 const rows=parent.pairedPolicySetups=[];
 for(const key of pool){
   if(parent.stop)throw Error('Policy preparation stopped');
   const tx={key,org:1,channel:'policychannel',contract:'UpdatePolicy',fn:'CreateBenchmarkPolicy',op:'write',outcome:'pending'};
   rows.push(tx);
   parent.pairedPolicySetup??=tx;
   try{tx.outcome=await client.send(tx,[key])}
   catch(e){tx.outcome='unconfirmed';throw e}
   if(tx.outcome!=='valid')throw Error('ثبت کلید آزمایشی تأیید نشد.');
   if(rows.length%10===0)tick();
 }
 return pool;
}
function committed(parent,info){
 const rows=parent.pairedPolicySetups;
 if(!rows?.every(x=>x.outcome==='valid'))throw Error('Incomplete policy setup');
 return verify(rows.map(x=>x.key),info.policyKey,info.policyKeyCount);
}
module.exports={keys,verify,seed,committed};
