'use strict';
// Pair a single native study with C. The native engine owns its own data and cleanup.
const research=['load','payload','reads','workers','tools','parallel','blocks','tapeBurst','tapeConnections','tapeClients'];
const studies=['freshness','spread','hotspot','interference','growth','raft'];
function prepare(spec,c,live,check,adapter,width){
 if(spec==null)return null;
 const name=spec.name;
 const type=research.includes(name)?'research':studies.includes(name)?'studies':null;
 if(!type)throw Error('آزمون ناشناخته است.');
 const cycles=spec.cycles??1;
 if(!Number.isInteger(cycles)||cycles<1||cycles>60||cycles*c.seconds*c.tps>12000)
   throw Error('۱ تا ۶۰ چرخه و حداکثر ۱۲۰۰۰ نوبت پس‌زمینه مجاز است.');
 if(name==='raft'){
   if(!c.population?.follow&&cycles*c.seconds<60)throw Error('برای آزمون Raft دست‌کم ۶۰ ثانیه زمان در نظر بگیرید.');
   if(live&&spec.confirmFault!==true)throw Error('قطع واقعی یک Orderer به تأیید جداگانه نیاز دارد.');
 }
 if(type==='research'&&!['contract','network'].includes(spec.scope))throw Error('دامنهٔ آزمون را انتخاب کنید.');
 const api=adapter||require(type==='research'?'./research':'./study-routes').paired;
 const child=api.prepare({...spec,...(name==='raft'?{tps:1}:{}),profile:name,kind:name,confirm:name==='raft'},check,!live);
 if(width&&type==='research'&&name!=='parallel'){
   child.conditions=child.conditions.map(level=>({...level,width}));
   child.concurrency=width;
 }
 const info={name,type,cycles,maxSeconds:cycles*c.seconds,status:'planned',
   ...(type==='research'?{scope:child.scope,channel:child.channel,contract:child.contract,conditions:child.conditions,
    targets:child.targets.length,repeat:child.repeat,txNumber:child.txNumber,
    requests:child.targets.length*child.conditions.length*child.repeat*child.txNumber,
    reports_per_second:child.reports_per_second,record_bytes:child.nominal_record_bytes}
    :{role:child.role,count:child.count,tps:child.tps}),deadline_ms:child.deadline_ms};
 if(c.population?.drain)info.timeLimit=info.maxSeconds+Math.min(11*info.maxSeconds,3600);
 if(c.population?.follow){
   info.follow=true;
   info.slotLimit=12000;
   info.maxSeconds=Math.min(36000,info.slotLimit/c.tps);
   info.timeLimit=info.maxSeconds+3600;
 }
 if(name==='load'){
   const waves=Math.ceil(info.targets/(width||1));
   info.nominalSeconds=Math.ceil(waves*info.repeat*info.txNumber*info.conditions.reduce((sum,x)=>sum+1/x.tps,0));
   if(live&&info.follow&&info.nominalSeconds>=info.maxSeconds)
     throw Error('زمان اسمی ابزار به سقف ایمنی می‌رسد. نرخ هر دستگاه یا تعداد درخواست ابزار را کاهش دهید.');
   if(live&&c.waitForSlot&&info.nominalSeconds>info.maxSeconds)
     throw Error('زمان اسمی بار همراه '+info.nominalSeconds+' ثانیه است. سقف چرخه را بیشتر یا دامنه را کوچک کنید.');
 }
 if(c.finishFlows){
   const engine=require('./dynamic-c'),timeline=engine.schedule(c);
   const minimum=engine.targets.length+5*(c.users+c.iot);
   const offset=Math.floor(minimum/timeline.length)*c.seconds*1000+timeline[minimum%timeline.length].due;
   info.minPreparation=minimum;
   info.earliestSeconds=offset/1000;
   if(live&&(minimum>=timeline.length*cycles||offset/1000+(info.nominalSeconds|| (name==='raft'?60:0))>info.maxSeconds))
     throw Error('پوشش و مسیرها دست‌کم '+minimum+' نوبت نیاز دارند. برای زمان آزمون همراه هم ظرفیت لازم است. سقف چرخه را افزایش دهید.');
 }
 if(type==='research'){
   info.expectedRows=info.targets*info.conditions.length*info.repeat;
   if(c.seedPolicy&&child.targets.some(t=>t.channel==='policychannel'&&t.contract==='UpdatePolicy')&&
     info.conditions.some(x=>!x.queryOnly)){
     info.policyKey='dc-'+child.id;
     // Unversioned saved plans retain the historical shared-key workload.
     info.policyMode=c.policyMode==='independent'&&info.conditions.some(x=>x.tool==='caliper'&&!x.queryOnly)?'independent':'shared';
     info.policyKeyCount=info.policyMode==='independent'?child.txNumber:1;
   }
 }
 let task,done=false;
 function sync(){
   if(!info.id)return;
   if(type==='research'){
     if(child.orgTotals)info.orgTotals=child.orgTotals;
     info.causes=require('./rejection-causes').companion(child.rows);
     info.quality=child.quality??require('./execution-quality').summarize(child.rows,child.txNumber,info.expectedRows,!!child.distribution);
     info.completeRows=child.rows.filter(row=>row.ok&&(row.responses_ok??row.committed)===child.txNumber).length;
     info.incompleteRows=child.rows.length-info.completeRows;
     info.remainingRows=Math.max(0,info.expectedRows-child.rows.length);
   }
   Object.assign(info,{status:child.status,rows:child.rows.length,current:child.current,
     started:child.started,ended:child.ended,error:child.error});
 }
 return {info,get done(){return done;},sync,
   start(parent,onEnd){
     if(!live||info.id)throw Error('Invalid paired launch');
     if(info.policyKey){
       if(parent.pairedPolicySetup?.outcome!=='valid'||parent.pairedPolicySetup.key!==info.policyKey)
         throw Error('سیاست آزمون همراه آماده نیست.');
       child.policyKey=info.policyKey;
       child.policyMode=info.policyMode;
       const pool=require('./policy-keys').committed(parent,info);
       if(info.policyMode==='independent')child.policyKeys=pool;
     }
     child.dynamicId=parent.id;
     if(type==='research'&&c.population?.distribute){
       child.org='population';
       Object.defineProperty(child,'distribution',{value:require('./org-load').tracker(parent)});
     }
     child.started=new Date().toISOString();
     info.id=child.id;
     try{
       if(parent.config?.eco&&type==='research'){
       Object.defineProperty(child,'beforeWave',{value:async()=>{
         while(!child.stop&&parent.pace?.factor===0)await new Promise(resolve=>setTimeout(resolve,1000));
       }});
     }
     task=api.launch(child).catch(e=>{child.status='failed';child.error=e.message;})
         .finally(()=>{done=true;sync();onEnd?.();});
     }catch(e){child.status='failed';child.error=e.message;sync();throw e;}
     sync();
   },
   cancel(){if(!done)child.stop=true;},
   async finish(){if(!done)child.stop=true;await task;sync();}
 };
}
module.exports={prepare,research,studies};
