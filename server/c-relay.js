'use strict';
// Keep market balances and relay IDs in one chaincode namespace across phone steps.
const market={channel:'datachannel',contract:'LocationBasedAssignment'};
const ready=c=>c.sinrMilliDb>=-6000&&c.freeHz>0&&(!c.maxCapacity||c.usedCapacity<c.maxCapacity);
// Estimate the first hop using RelayFor's default profile. No co-channel D2D interferers.
function firstHopDb(m){
 const loss=20*Math.log10(3500)+30*Math.log10(Math.max(1,m))-27.6;
 return Math.round((23-loss-(-174+10*Math.log10(100000)+7))*1000)/1000;
}
function coordinator(client,id,bestSignal=false,reads){
 const pool=new Map(),locks=new Set(),isolated=new Set();
 function observe(r){
   if(!r.sensor)return;
   if(r.outcome!=='valid')pool.delete(r.device);
   else if(r.contract==='LocationBasedIoTConnection')pool.set(r.device,{device:r.device,x:r.x,y:r.y,org:r.org});
 }
 async function assist(row,top,halt,elapsed){
   if(row.sensor||row.relay||(!bestSignal&&top.sinrMilliDb>=-3000&&ready(top)))return;
   const a=row.relay={status:'search',at:elapsed(),directDb:top.sinrMilliDb/1000,x:row.x,y:row.y,
     dealID:'c-'+id+'-'+row.seq,candidates:[],...market};
   if(bestSignal)Object.assign(a,{policy:'bestSignal',directCell:top.servingCell,directReady:ready(top)});
   const near=[...pool.values()].filter(s=>!locks.has(s.device)&&!isolated.has(s.device))
     .map(s=>({...s,meters:Math.round(Math.hypot(s.x-row.x,s.y-row.y)),range:Math.hypot(s.x-row.x,s.y-row.y)}))
     .filter(s=>(bestSignal?s.range:s.meters)<=1500).sort((l,r)=>l.meters-r.meters||l.device.localeCompare(r.device)).slice(0,bestSignal?pool.size:3);
   if(!near.length){a.status='no_nearby';return;}
   const score=[];
   const control=reads??require('./c-reads').controller(client,1,ms=>new Promise(resolve=>setTimeout(resolve,ms)),elapsed);
   const rank=t=>control.read(row,halt,'RankCells',t);
   const lookup=(t,fn,key)=>control.read(row,halt,fn,t,key);
   try{
     const direct=bestSignal||row.contract===market.contract?top:(await rank({...row,...market}))[0];
     for(const s of near){
       if(halt()){a.status='stopped';return;}
       const hop=bestSignal?firstHopDb(s.range):null;
       // An upper bound that cannot beat direct needs no extra Fabric query.
       if(bestSignal&&(hop< -6||(ready(top)&&hop<=a.directDb))){
         a.candidates.push({...s,hopDb:hop,reason:'first_hop'});continue;
       }
       const cells=await rank({...s,...market});
       const c=cells[0];
       const entry={...s,sinrDb:c.sinrMilliDb/1000,cell:c.servingCell,energy:c.energyMicroJ};
       a.candidates.push(entry);
       if(bestSignal){
         entry.hopDb=hop;
         entry.routeDb=Math.min(hop,entry.sinrDb);
         if(ready(top)&&entry.routeDb<=a.directDb){entry.reason='direct_better_or_equal';continue;}
       }
       if(!ready(c)||(!bestSignal&&c.sinrMilliDb<=direct.sinrMilliDb)||!Number.isFinite(c.energyMicroJ)||c.energyMicroJ<0||
          !/^antenna-[1-8]$/.test(c.servingCell)){entry.reason='link';continue;}
       const battery=await lookup({...market,org:s.org},'EnergyOf',s.device);
       entry.remaining=battery.remainingMicroJ;
       if(!Number.isSafeInteger(entry.remaining)||entry.remaining<=0){entry.reason='battery';continue;}
       score.push(entry);
     }
   }catch(e){a.status=halt()?'stopped':'lookup_failed';a.error=String(e.message).slice(0,150);return;}
   // Screen by link energy, then distance. RelayFor checks the exact two-hop budget and price.
   if(bestSignal)score.sort((l,r)=>r.routeDb-l.routeDb||l.energy-r.energy||l.range-r.range||l.device.localeCompare(r.device));
   else score.sort((l,r)=>l.energy-r.energy||l.meters-r.meters||r.sinrDb-l.sinrDb);
   for(const s of score){
     if(halt()){a.status='stopped';return;}
     if(pool.get(s.device)?.x!==s.x||pool.get(s.device)?.y!==s.y||locks.has(s.device)||isolated.has(s.device)){s.reason='unavailable';continue;}
     locks.add(s.device);
     try{
       const org=Number(s.cell.slice(-1));
       const tx={...market,org,op:'write',fn:'RelayFor'};
       const args=[a.dealID,row.device,row.x,row.y,s.device,s.x,s.y].map(String);
       let before;
       try{before=(await lookup(tx,'EnergyOf',s.device)).remainingMicroJ;}
       catch(e){a.status=halt()?'stopped':'lookup_failed';a.error=String(e.message).slice(0,150);return;}
       if(!Number.isSafeInteger(before)||before<=0){s.reason='battery';continue;}
       if(halt()){a.status='stopped';return;}
       s.submittedAt=elapsed();
       try{
         a.status='pending';
         a.status=await client.send(tx,args);
       }catch(e){
         const known=/relaying costs more|relaying gains nothing|cannot pay the relay|but the hop costs|no usable rate|neither path carries/i;
         if(tx.failureStage==='endorsement'&&e.details?.length&&e.details.every(x=>known.test(x.message))){
           s.reason='declined';s.proposal=tx.txid;s.detail=String(e.details[0].message).slice(-200);continue;
         }
         a.status=tx.failureStage==='endorsement'?'endorsement_error':'unconfirmed';
         a.error=String(e.message).slice(0,160);
         if(a.status==='unconfirmed')isolated.add(s.device);
       }
       if(bestSignal)a.routeDb=s.routeDb;
       Object.assign(a,{org,sensor:s.device,cell:s.cell,sx:s.x,sy:s.y,meters:s.meters,
         txid:tx.txid,block:tx.block,code:tx.code,end:elapsed()});
       if(a.status!=='valid')return;
       try{
         const d=await lookup(tx,'RelayOf',a.dealID);
         if(d.dealID!==a.dealID||d.edgeEntity!==row.device||d.relayEntity!==s.device||
            ![d.directEnergyMicroJ,d.relayedEnergyMicroJ,d.savedMicroJ,d.paidMicro].every(n=>Number.isSafeInteger(n)&&n>=0)||
            d.directEnergyMicroJ-d.relayedEnergyMicroJ!==d.savedMicroJ)throw Error('deal mismatch');
         a.savedMicroJ=d.savedMicroJ;a.directMicroJ=d.directEnergyMicroJ;a.paidMicro=d.paidMicro;
         const after=(await lookup(tx,'EnergyOf',s.device)).remainingMicroJ;
         if(Number.isSafeInteger(after)&&after>=0&&after<before&&before-after<d.savedMicroJ){
           a.sensorMicroJ=before-after;a.netMicroJ=d.savedMicroJ-a.sensorMicroJ;
         }
       }catch{a.missingReceipt=true;}
       return;
     }finally{locks.delete(s.device);}
   }
   a.status=score.some(s=>s.reason==='declined')?'declined':'no_eligible';
 }
 return {observe,assist,bestSignal};
}
module.exports={coordinator};
