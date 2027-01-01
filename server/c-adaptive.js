'use strict';
function reject(row,error){
 if(row.failureStage!=='endorsement')return null;
 const details=error?.details;
 if(!Array.isArray(details)||!details.length)return null;
 const matches=details.map(d=>/out of coverage: SINR (-?\d+) mdB on (antenna-[1-8]) is below the (-?\d+) mdB threshold/i.exec(d.message||''));
 if(!matches.every(m=>m&&m[0]===matches[0][0]))return null;
 const [,v,cell,t]=matches[0];
 return {sinrDb:+v/1000,cell,thresholdDb:+t/1000};
}
function choose(cells,last){
 if(!Array.isArray(cells)||cells.length!==8||new Set(cells.map(a=>a.servingCell)).size!==8||
 cells.some(a=>!/^antenna-[1-8]$/.test(a.servingCell)||!['sinrMilliDb','rssiMilliDbm','distanceM','freeHz','usedCapacity','maxCapacity'].every(k=>Number.isFinite(a[k]))))throw Error('Invalid RankCells response');
 const ready=a=>a.sinrMilliDb>=-6000&&a.freeHz>0&&(!a.maxCapacity||a.usedCapacity<a.maxCapacity);
 const best=cells.filter(ready).sort((a,b)=>b.sinrMilliDb-a.sinrMilliDb||b.freeHz-a.freeHz||b.rssiMilliDbm-a.rssiMilliDbm||a.distanceM-b.distanceM)[0]||cells[0];
 const old=cells.find(a=>a.servingCell===last);
 return old&&ready(old)&&(old.sinrMilliDb>=-3000||best.sinrMilliDb-old.sinrMilliDb<(old.sinrMilliDb<-5000?500:2000))?old:best;
}
async function transmit({row,task,client,sleep,elapsed,halt,smart,relay}){
 const quality=smart&&relay?.bestSignal&&!row.sensor;
 const spatial=smart&&row.contract.startsWith('LocationBased');
 const rankPhone=quality||spatial;
 const begin=elapsed();
 if(rankPhone)row.radioChecks=[];
 let deferred=false;
 for(let i=0;;i++){
   if(i){
     row.radioState='waiting';
     await sleep(i*1000);
     if(halt())return row.rejectInfo?'radio_rejected':'late';
     task.move(elapsed());
   }
   if(rankPhone){
     row.radioState='ranking';
     const query=spatial?row:{...row,contract:'LocationBasedAssignment',channel:'datachannel'};
     // Only retry the read-only RankCells evaluation. Never replay a write.
     let cells;
     try{cells=await client.rank(query)}
     catch(e){
       if((e.code!==4&&!/DEADLINE_EXCEEDED/.test(e.message))||halt()){row.diagnostic='rank_failed';throw e}
       await sleep(250);
       if(halt())return 'late';
       row.rankRetries=(row.rankRetries||0)+1;
       try{cells=await client.rank(query)}catch(err){row.diagnostic='rank_failed';throw err}
     }
     const best=choose(cells,quality?null:task.last);
     const top=quality?best:cells[0];
     row.radioChecks.push({at:elapsed(),x:row.x,y:row.y,top:top.servingCell,sinrDb:top.sinrMilliDb/1000,selected:best.servingCell,selectedDb:best.sinrMilliDb/1000});
     row.radioWaitMs=elapsed()-begin;
     if(halt())return row.rejectInfo?'radio_rejected':'late';
     // Only the contract can choose the final serving cell. Probe again after movement.
     if(quality&&row.relay&&!row.attempts&&['no_nearby','no_eligible','declined'].includes(row.relay.status)){
       (row.previousSearches??=[]).push(row.relay);delete row.relay;
     }
     if(relay&&!row.sensor&&!row.relay){
       await relay.assist(row,top,halt,elapsed);
       if(halt())return 'late';
     }
     if(row.relay?.status!=='valid'&&top.sinrMilliDb< -6000&&!deferred&&!row.sensor&&!row.rejectInfo){deferred=true;continue;}
     task.select(best,!spatial||!!row.rejectInfo);
     // Keep the original entity, location, function and arguments for ledger validation.
     if(row.relay?.status==='valid'&&!row.attempts){
       row.directOrg=row.org;
       row.org=row.relay.org;

     }
     row.radioState='sending';
   }
   if(row.airMs){
     row.airStart=elapsed();
     row.txMilliJ=(row.totalAirMs=(row.totalAirMs||0)+row.airMs)/10;
     await sleep(row.airMs);
     if(halt())return row.rejectInfo?'radio_rejected':'late';
   }
   if(row.relay?.status==='valid'&&!row.attempts)row.relay.used=true;
   row.start??=elapsed();
   row.attempts=(row.attempts||0)+1;
   // Isolate proposal IDs. A commit timeout must never re-enter this loop.
   const attempt={...row};
   for(const k of ['txid','failureStage','endorsement','block','code'])delete attempt[k];
   const copy=()=>{for(const k of ['txid','failureStage','endorsement','block','code']){delete row[k];if(k in attempt)row[k]=attempt[k]}};
   try{
     const result=await client.send(attempt,task.args);
     copy();
     if(row.rejectInfo&&result==='valid')row.recoveryMs=elapsed()-row.rejections[0].at;
     return result;
   }catch(e){
     copy();
     const info=reject(attempt,e);
     if(!info)throw e;
     row.rejectInfo=info;
     (row.rejections??=[]).push({...info,txid:row.txid,at:elapsed(),x:row.x,y:row.y,org:row.org});
     row.endorsement=[{org:'org'+row.org+'MSP',reason:'خارج از پوشش رادیویی'}];
     if(!spatial||row.attempts>=3||halt())return 'radio_rejected';
   }
 }
}
module.exports={choose,reject,transmit};
