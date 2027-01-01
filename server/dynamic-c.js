'use strict';
const {allTargets,buildArgs,BENCH_SEED}=require('./bench-catalog');
const {makeRng}=require('./scenario-core');
const {randomUUID}=require('crypto');
const {performance}=require('perf_hooks');
const targets=allTargets();
const byName=new Map(targets.map(t=>[t.id,t]));
const groups=[
 ['radio',25,'datachannel connectivitychannel'],
 ['resource',15,'resourcechannel managementchannel optimizationchannel'],
 ['monitor',15,'networkchannel monitoringchannel performancechannel'],
 ['iot',15,'iotchannel'],
 ['traffic',10,'trafficchannel sessionchannel'],
 ['security',5,'authchannel securitychannel accesschannel'],
 ['analytics',5,'analyticschannel'],
 ['audit',5,'auditchannel'],
 ['other',5,'policychannel compliancechannel integrationchannel faultchannel']
];
function config(body={}){
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Invalid configuration');
 if(body.weights!==undefined&&(!Array.isArray(body.weights)||body.weights.length!==groups.length))throw Error('Nine weights required');
 const c={};
 if(body.policyMode!=null){
   if(!['independent','shared'].includes(body.policyMode))throw Error('Invalid policy mode');
   c.policyMode=body.policyMode;
 }
 if(body.population!==undefined){
   const pop=body.population;
   if(!pop||typeof pop!=='object'||Array.isArray(pop)||body.eco||body.finishFlows||body.waitForSlot||(body.test?.name==='suite'&&!pop.queue))
     throw Error('برای مجموعهٔ جمعیتی صف را روشن و گزینه‌های استاندارد و کم‌مصرف را خاموش کنید.');
   const {phone,sensor,radio=false,queue=false}=pop;
   if(typeof queue!=='boolean'||typeof radio!=='boolean'||![phone,sensor].every(v=>Number.isFinite(v)&&v>=0.001&&v<=20&&Math.abs(v*1000-Math.round(v*1000))<1e-8))
     throw Error('نرخ هر دستگاه باید مثبت با حداکثر سه رقم اعشار باشد.');
   c.population={phone,sensor,radio};
   if(pop.distribute!==undefined&&typeof pop.distribute!=='boolean')throw Error('Invalid distribution option');
   if(pop.distribute)c.population.distribute=true;
   if(pop.adaptive!==undefined&&typeof pop.adaptive!=='boolean')throw Error('Invalid adaptive option');
   if(pop.adaptive){
     if(!radio||!queue)throw Error('مدل هوشمند نیاز به صف و رادیو دارد.');
     c.population.adaptive=true;
   }
   if(pop.relay!==undefined&&typeof pop.relay!=='boolean')throw Error('Invalid relay option');
   if(pop.bestSignal!==undefined&&(typeof pop.bestSignal!=='boolean'||(pop.bestSignal&&!pop.relay)))throw Error('Invalid signal policy');
   if(pop.bestSignal)c.population.bestSignal=true;
   if(pop.relay){
     if(!pop.adaptive)throw Error('واسطه‌گری به مدیریت هوشمند، صف و رادیو نیاز دارد.');
     c.population.relay=true;
   }
   if(queue)c.population.queue=true;
   if(pop.requirePhones!==undefined&&typeof pop.requirePhones!=='boolean')throw Error('Invalid service requirement');
   if(pop.requirePhones){
     if(!queue)throw Error('تکمیل سرویس گوشی‌ها به صف نیاز دارد.');
     c.population.requirePhones=true;
   }
   if(pop.follow!==undefined&&typeof pop.follow!=='boolean')throw Error('Invalid follow mode');
   if(pop.follow){
     if(!queue||!pop.drain||!body.test?.name)throw Error('تولید پیوسته نیازمند صف، تخلیه و آزمون همراه است.');
     c.population.follow=true;
   }
   if(pop.drain!==undefined&&typeof pop.drain!=='boolean')throw Error('گزینهٔ تخلیه معتبر نیست.');
   if(queue&&(body.test?.name==='suite'||pop.drain))c.population.drain=true;
 }
 if(body.recordHeights===true)c.recordHeights=true;
 if(body.eco===true)c.eco=true;
 for(const key of ['waitForSlot','finishFlows','seedPolicy']){
   if(body[key]===true){
     if(c.eco)throw Error('گزینه‌های اجرای استاندارد را در حالت کم‌مصرف خاموش کنید.');
     c[key]=true;
   }
 }
 for(const [name,value,min,max] of [['users',3,1,c.population?200:40],['iot',2,1,c.population?200:40],['seed',42,1,2147483647],['speed',15,0,60],['tps',2,1,20],['seconds',150,10,c.eco?1200:600],['limit',3,1,8]]){
   if(name==='tps'&&c.population)continue;
   const n=body[name]??value;
   if(c.eco&&name==='tps'&&[0.1,0.25,0.5].includes(n)){c.tps=n;continue;}
   if(!Number.isInteger(n)||n<min||n>max)throw Error('Invalid '+name);
   c[name]=n;
 }
 if(c.population){
   const {phone,sensor}=c.population;
   if([phone,sensor].some(v=>Math.round(v*1000)*c.seconds%1000))
     throw Error('نرخ هر دستگاه × مدت چرخه باید عدد صحیح باشد. مثلاً برای نرخ ۰٫۱ مدت ۱۰۰ ثانیه را امتحان کنید.');
   c.tps=(Math.round(phone*1000)*c.users+Math.round(sensor*1000)*c.iot)/1000;
   if(c.tps>20)throw Error('نرخ مجموع دستگاه‌ها بیش از ۲۰ درخواست در ثانیه است.');
 }
 if(c.eco&&(!Number.isInteger(c.tps*c.seconds)||c.tps*c.seconds<targets.length&&body.test==null))
   throw Error('تعداد نوبت باید صحیح باشد و اجرای مستقل حداقل ۹۰ نوبت نیاز دارد.');
 if(Math.round(c.tps*c.seconds)>3000)throw Error('حداکثر ۳۰۰۰ درخواست در هر اجرا');
 c.weights=groups.map(([key,w],i)=>{
   const v=body.weights?.[i]??w;
   if(!Number.isInteger(v)||v<0||v>100)throw Error(key);
   return v;
 });
 if(c.weights.reduce((a,b)=>a+b,0)!==100)throw Error('جمع وزن‌ها باید صد باشد.');
 return c;
}
// Four equal phases in time, exact total N. Half-open intervals avoid double arrivals.
function schedule(c){
 const n=Math.round(c.seconds*c.tps), times=[];
 if(c.population){
   // Each device has its own periodic clock. Offset starts to avoid a burst at t=0.
   for(const sensor of [false,true]){
     const count=sensor?c.iot:c.users,rate=sensor?c.population.sensor:c.population.phone;
     const slots=Math.round(c.seconds*rate);
     for(let i=0;i<count;i++)for(let k=0;k<slots;k++){
       const offset=(i+(sensor?0.75:0.25))/count;
       times.push({phase:'population',actor:(sensor?c.users:0)+i,due:Math.floor((k+offset)*1000/rate)});
     }
   }
   return times.sort((a,b)=>a.due-b.due||a.actor-b.actor);
 }
 if(c.eco)return Array.from({length:n},(_,i)=>({phase:i<targets.length?'coverage':'mixed',due:Math.round(1000*i/c.tps)}));
 let done=0;
 for(const [phase,end] of [0.125,0.375,0.875,1].entries()){
   const count=Math.round(end*n)-done;
   for(let j=0;j<count;j++)times.push({phase:phase+1,due:Math.round((phase+j/count)*c.seconds*250)});
   done+=count;
 }
 return times;
}
function layout(sites){
 if(!Array.isArray(sites)||sites.length!==8)throw Error('هشت آنتن لازم است.');
 return Array.from({length:8},(_,i)=>{
   const a=sites.find(x=>x.antennaID==='antenna-'+(i+1));
   if(!a||![a.x,a.y].every(n=>Number.isFinite(n)&&n>=0&&n<=10000))throw Error('Invalid antenna layout');
   return {x:a.x,y:a.y,id:a.antennaID,org:i+1};
 });
}
function planner(c,sites,runId){
 const rng=makeRng(c.seed), prefix='dc-'+runId;
 const buckets=groups.map(([,w,list])=>targets.filter(t=>list.split(' ').includes(t.channel)));
 const cycle=targets.slice();
 for(let i=cycle.length-1;i>0;i--){
   const j=Math.floor(rng()*(i+1));[cycle[i],cycle[j]]=[cycle[j],cycle[i]];
 }
 const devices=Array.from({length:c.users+c.iot},(_,i)=>{
   const sensor=i>=c.users,index=sensor?i-c.users:i;
   const rand=c.population?makeRng(c.seed+2*index+Number(sensor)):rng;
   const angle=rand()*Math.PI*2;
   return {key:prefix+'-'+(c.population?(sensor?'S':'U')+(index+1):'d'+i),iot:sensor,x:rand()*10000,y:rand()*10000,
     dx:Math.cos(angle),dy:Math.sin(angle),stage:0,busy:false};
 });
 const bounce=n=>10000-Math.abs(((n%20000+20000)%20000)-10000);
 let cover=0,actor=0,slot=0,first=0;
 return (seq,time,retry,owner)=>{
   let kind=['coverage','weighted','flow'][slot++%3],d,t,group='';
   const focus=c.finishFlows&&devices.some(x=>!x.completed);
   if(focus)kind='flow';
   if((c.eco||c.finishFlows)&&seq<cycle.length){t=cycle[seq];kind='priority';}
   if(retry){t=byName.get(retry);kind='retry';}
   if(c.population){
     d=devices[owner];
     if(!d)throw Error('Missing device clock');
     kind='flow';
     if(d.busy)return {row:{seq,kind,device:d.key,sensor:d.iot,outcome:'busy',diagnostic:'device_pending'}};
   }else if(kind==='flow'){
     for(let i=0;i<devices.length;i++){
       const next=focus?devices[(first+i)%devices.length]:devices[actor++%devices.length];
       if(focus&&next.completed)continue;
       if(!next.busy){d=next;break;}
     }
     if(!d)kind='weighted';
   }
   if(kind==='coverage')t=cycle[cover++%cycle.length];
   if(kind==='weighted'){
     let ticket=rng()*100;
     const i=c.weights.findIndex(w=>(ticket-=w)<0);
     group=groups[i][0];
     t=buckets[i][Math.floor(rng()*buckets[i].length)];
   }
   if(!d){
     const sensor=t.contract.includes('IoT')||t.params.includes('deviceID');
     d=devices[(sensor?c.users:0)+Math.floor(rng()*(sensor?c.iot:c.users))];
   }
   const smart=c.population?.adaptive&&runId!=='preview';
   const build=(time,choice,keep)=>{
   const distance=d.iot?0:c.speed*time/1000;
   const x=Math.round(bounce(d.x+d.dx*distance)),y=Math.round(bounce(d.y+d.dy*distance));
   const dist=s=>Math.hypot(s.x-x,s.y-y);
   const nearest=sites.reduce((a,b)=>dist(a)<=dist(b)?a:b);
   const site=sites.find(a=>a.id===(choice?.servingCell||(smart&&d.last)))||nearest;
   // Authentication does not establish a serving cell. Before initial
   // assignment a change in the best cell must not turn into endless roaming.
   const firstAccess=c.population?.requirePhones&&!d.iot&&!d.assigned;
   const changed=!firstAccess&&!!d.last&&d.last!==site.id;
   if(kind==='flow'){
     const route=d.iot?['authchannel/AuthenticateIoT','iotchannel/LocationBasedIoTConnection',
       'iotchannel/LocationBasedIoTBandwidth','iotchannel/MonitorIoT','auditchannel/LogIoTAudit']:
       ['authchannel/AuthenticateUser','datachannel/LocationBasedAssignment',
        'datachannel/LocationBasedSignalStrength','datachannel/LocationBasedBandwidth','auditchannel/LogUserAudit'];
     t=byName.get(keep||(changed&&d.stage>0?'connectivitychannel/LocationBasedRoaming':route[d.stage]));
     d.busy=true;
   }
   const args=t.writable?buildArgs(t.contract,seq,prefix):[];
   if(c.seedPolicy&&t.contract==="UpdatePolicy")args[0]=prefix;
   t.params.forEach((p,i)=>{
     if(p==='x'||p==='y')args[i]=String(p==='x'?x:y);
     if(p==='antennaID')args[i]=site.id;
     if(kind==='flow'&&['userID','entityID','deviceID'].includes(p))args[i]=d.key;
   });
   const link={};
   if(c.population?.radio){
     // Explicit illustrative uplink budget, not measured radio telemetry.
     link.distanceM=Math.round(dist(site));
     link.rssDbm=Math.round(20-40-30*Math.log10(Math.max(1,link.distanceM)));
     const signal=t.params.indexOf('signal');
     if(signal>=0)args[signal]=String(link.rssDbm);
     const bps=1e6*Math.log2(1+10**((link.rssDbm+100)/10));
     link.airMs=Math.ceil(8000*args.reduce((s,a)=>s+Buffer.byteLength(a),0)/bps);
     link.txMilliJ=link.airMs/10;
   }
   const row={...link,seq,kind,group,device:d.key,sensor:d.iot,x,y,nearest:site.id,org:site.org,
     channel:t.channel,contract:t.contract,fn:t.writable?t.fn:t.readAllFn,op:t.writable?'write':'read',
     bytes:args.reduce((s,arg)=>s+Buffer.byteLength(arg),0)};
   if(kind==='flow'){row.step=d.stage;row.previous=d.previous??null;row.handover=t.contract==='LocationBasedRoaming';}
   if(smart){row.nearest=nearest.id;row.selected=site.id;}
   return {row,args};
   };
   const task=build(time),{row}=task;
   let at=time;
   task.last=d.last;
   task.move=now=>{
     at=now;
     const next=build(now,null,row.channel+'/'+row.contract);
     Object.assign(row,next.row);task.args=next.args;
   };
   task.select=(choice,keep)=>{
     const next=build(at,choice,keep?row.channel+'/'+row.contract:null);
     Object.assign(row,next.row);task.args=next.args;
   };
   task.finish=function(ok){
     if(kind!=='flow')return;
     d.busy=false;d.previous=seq;
     if(ok&&row.contract==='LocationBasedAssignment')d.assigned=true;
     if(ok){if(!row.handover&&d.stage===4)d.completed=true;d.last=row.selected||row.nearest;d.stage=row.handover?1:(d.stage+1)%5;}
     else{d.stage=0;d.last=null;if(focus)first=(devices.indexOf(d)+1)%devices.length;}
   };return task;
 };
}
function gatewayClient(){
 const pool=new Map();
 async function contract(org,ch,cc){
   if(!pool.has(org))pool.set(org,require('./connection').connectGateway(org));
   return (await pool.get(org)).gateway.getNetwork(ch).getContract(cc);
 }
 return {
  async sites(){
   const cc=await contract(1,'datachannel','LocationBasedSignalStrength');
   return layout(JSON.parse(Buffer.from(await cc.evaluateTransaction('NetworkStatus')).toString()));
  },
  async lookup(r,fn,key,timeout=8000){
   if(!['EnergyOf','RelayOf'].includes(fn))throw Error('Unsupported relay query');
   const cc=await contract(r.org,r.channel,r.contract);
   return JSON.parse(Buffer.from(await cc.newProposal(fn,{arguments:[key]}).evaluate({deadline:Date.now()+timeout})).toString());
  },
  async rank(r,timeout=8000){
   const cc=await contract(r.org,r.channel,r.contract);
   return JSON.parse(Buffer.from(await cc.newProposal('RankCells',{arguments:[r.device,String(r.x),String(r.y)]}).evaluate({deadline:Date.now()+timeout})).toString());
  },
  async send(r,args){
   const cc=await contract(r.org,r.channel,r.contract);
   const proposal=cc.newProposal(r.fn,{arguments:args});
   r.txid=proposal.getTransactionId();
   if(r.op==='read'){await proposal.evaluate();return 'read_ok';}
   let endorsed;
   try{endorsed=await proposal.endorse();}
   catch(e){
     r.failureStage='endorsement';
     r.endorsement=(Array.isArray(e.details)?e.details:[]).slice(0,8).map(d=>{
       const msg=String(d?.message||'');
       const reason=[[/policy .*does not exist/i,'سیاست پیدا نشد'],[/not found|does not exist/i,'رکورد یا قرارداد پیدا نشد'],[/already exists/i,'رکورد تکراری'],[/deadline|timeout/i,'پایان مهلت'],[/unavailable|connection/i,'همتا در دسترس نیست'],[/denied|unauthori/i,'مجوز کافی نیست'],[/mismatch|inconsistent/i,'ناهمخوانی پاسخ‌ها']].find(([re])=>re.test(msg));
       return {org:String(d?.mspId||'').match(/^org[1-8]MSP$/)?.[0]||null,reason:reason?.[1]||'علت مشخص نشده'};
     });
     throw e;
   }
   const commit=await endorsed.submit();
   const status=await commit.getStatus();
   r.code=Number(status.code);r.block=String(status.blockNumber);
   return status.successful?'valid':'invalid';
  },
  async close(){for(const v of await Promise.allSettled(pool.values()))if(v.status==='fulfilled'){
    v.value.gateway.close();v.value.client.close();
  }}
 };
}
function newRun(c,mode){
 return {radioVersion:1,id:randomUUID(),mode,config:c,layoutSeed:BENCH_SEED,created:new Date().toISOString(),
  status:'preparing',planned:Math.round(c.tps*c.seconds),rows:[],samples:[],elapsed:0,stop:false};
}
function preview(c){
 const r=newRun(c,'preview');
 const sites=Array.from({length:8},(_,i)=>({id:'antenna-'+(i+1),org:i+1,x:1250+2500*(i%4),y:i<4?2500:7500}));
 const plan=planner(c,sites,r.id);
 schedule(c).forEach(({phase,due,actor},i)=>{
   const task=plan(i,due,null,actor);
   r.rows.push({...task.row,phase,due,outcome:'planned'});task.finish(true);
 });
 r.sites=sites;r.status='preview';return r;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
function serviceTracker(r){
 const byId=new Map(Array.from({length:r.config.users},(_,actor)=>['dc-'+r.id+'-U'+(actor+1),
   {actor,id:'U'+(actor+1),reason:'no_turn',served:false,unsafe:false}]));
 const info=r.phoneService={total:byId.size,served:0,extra:0,state:'main'};
 function observe(row){
   const phone=byId.get(row.device);
   if(!phone||phone.served||row.kind!=='flow')return;
   if(row.outcome==='valid'&&row.channel==='datachannel'&&row.contract==='LocationBasedAssignment'){
     phone.served=true;info.served++;return;
   }
   if(row.outcome==='unconfirmed'||row.relay?.status==='unconfirmed'){
     phone.unsafe=true;phone.reason='unconfirmed';return;
   }
   if(!phone.unsafe)phone.reason=row.outcome==='valid'?'awaiting_assignment':row.outcome;
 }
 function remaining(){return [...byId.values()].filter(x=>!x.served)}
 function finish(){
   info.state='closed';
   info.missing=remaining().map(({id,reason})=>({id,reason}));
   if(!info.missing.length)return;
   if(r.status==='finished')r.status='partial';
   delete r.completedWithRejections;
   r.reason=[r.reason,'تخصیص معتبر برای '+info.missing.length+' گوشی تأیید نشد.'].filter(Boolean).join(' · ');
 }
 return {info,observe,remaining,finish};
}
async function execute(r,client,sample,clock=()=>performance.now(),sleep=wait,pair=null){
 if(r.config.eco)return require('./dynamic-eco').execute(r,client,sample,clock,sleep,pair,{planner,targets});
 const pending=new Set(),c=r.config;
 const phones=c.population?.requirePhones?serviceTracker(r):null;
 const staged=!!(pair&&c.finishFlows),covered=new Set(),finished=new Set();
 const ready=()=>covered.size===targets.length&&finished.size===c.users+c.iot;
 let launched=false,start,bad=0;
 const follow=!!(pair&&c.population?.follow);
 const managed=follow&&r.series?.matrix===true;
 let flow;
 function expire(){
   if(managed&&pair.done&&['finished','partial'].includes(pair.info.status)&&!r.stop){
     r.windowExpired=true;r.reason='مهلت تخلیهٔ صف پایان یافت. نوبت‌های باقی‌مانده ثبت نشده‌اند.';
   }else{r.stop=true;r.reason='پایان پنجرهٔ ارسال';}
 }
 let closeGeneration,refresh;
 if(staged)r.preparation={phase:'coverage',targets:targets.length,devices:c.users+c.iot,covered:0,completed:0};
 try{
   sample(r);
   r.sites=await client.sites();
   if(r.stop)return r;
   if(c.seedPolicy){
     {
       const name='policySetup',key='dc-'+r.id;
       sample(r);
       if(r.stop)return r;
       const setup=r[name]={key,org:1,channel:'policychannel',contract:'UpdatePolicy',fn:'CreateBenchmarkPolicy',op:'write',outcome:'pending'};
       try{setup.outcome=await client.send(setup,[key]);}
       catch(e){setup.outcome='unconfirmed';throw Error('آماده‌سازی UpdatePolicy انجام نشد. نسخهٔ قرارداد و تأییدها را بررسی کنید. '+e.message);}
       if(setup.outcome!=='valid')throw Error('ثبت اولیهٔ سیاست معتبر نبود.');
       if(r.stop)return r;
     }
     if(pair?.info.policyKey&&!r.stop)
       await require('./policy-keys').seed(client,r,pair.info.policyKey,pair.info.policyKeyCount,()=>sample(r));
   }
   if(c.recordHeights&&!r.stop)await require('./c-ledger').snapshot(r,'before');
   if(r.stop)return r;
   const plan=planner(c,r.sites,r.id);
   const reads=c.population?.adaptive?require('./c-reads').controller(client,c.limit,sleep,clock):null;
   if(reads)r.readControl=reads.stats;
   const effectiveLimit=()=>reads?.stats.current??c.limit;
   const relay=c.population?.relay?require('./c-relay').coordinator(client,r.id,c.population.bestSignal,reads):null;
   if(pair&&!staged){
     sample(r);
     if(r.stop)return r;
     if(!follow){pair.start(r);launched=true;}
   }
   r.status='running';start=clock();r.startEpoch=Date.now();
   let check=0;
   const elapsed=()=>Math.round(clock()-start);
   const timeline=schedule(c),cycles=pair?.info.cycles||1;
   r.planned=timeline.length*cycles;
   let shift=0;
   const nominal=cycles*c.seconds*1000;
   // Preserve original arrival times. The finite schedule is the FIFO backlog.
   const queued=c.population?.queue, actors=new Set();
   const drain=queued&&c.population.drain;
   if(queued&&!follow)r.arrivals=Array.from({length:r.planned},(_,i)=>timeline[i%timeline.length].due+Math.floor(i/timeline.length)*c.seconds*1000);
   let cap=queued&&(!pair||drain)?nominal+Math.min(11*nominal,3600000):c.waitForSlot&&!pair?2*nominal:nominal;
   const dueAt=i=>timeline[i%timeline.length].due+Math.floor(i/timeline.length)*c.seconds*1000;
   let cursor=0;
   if(follow){
     // The device clocks keep their phase, identity and path across cycle boundaries.
     // Generate by elapsed time even when FIFO admission is blocked.
     const limit=12000, end=managed?36000000:Math.min(36000000,dueAt(limit));
     r.arrivals=[];r.planned=0;cap=end+3600000;
     r.generation={state:'live',limit,deadlineMs:end};
     if(managed)flow=require('./matrix-flow').controller(r.generation,c.tps,dueAt);
     const appendThrough=ms=>{
       if(flow){
         flow.append(ms,r.arrivals,r.rows.length-pending.size,r.rows.length);
         r.planned=r.arrivals.length;
         return;
       }
       while(r.planned<limit&&dueAt(r.planned)<=ms&&dueAt(r.planned)<end)
         r.arrivals.push(dueAt(r.planned++));
     };
     closeGeneration=()=>{
       if(r.generation.state!=='live')return;
       const finishedAt=elapsed(),at=Math.min(end,finishedAt);
       appendThrough(at);
       Object.assign(r.generation,{state:'closed',endMs:at});
       cap=flow?flow.close(at,r.planned-r.rows.length+pending.size):at+3600000;
       if(flow&&r.planned===limit&&dueAt(limit)+r.generation.clockDelayMs<=at){
         r.generation.truncated=true;
         r.reason='سقف ۱۲٬۰۰۰ نوبت پر شد. تولید بار پیش از پایان ابزار بسته شد.';
       }
       if(finishedAt>end||(!pair.done&&at>=end)){
         r.stop=true;r.reason='سقف ایمنی تولید پیوسته پیش از پایان ابزار رسید. نرخ دستگاه یا حجم آزمون را کاهش دهید.';
       }
     };
     refresh=()=>{
       if(pair.done||r.stop||elapsed()>=end)closeGeneration();
       else appendThrough(elapsed());
     };
     pair.start(r,closeGeneration);launched=true;
   }
   const issued=new Set();
   function complete(){
     if(follow){
       refresh();
       return r.stop||['failed','cancelled'].includes(pair.info.status)||
         (r.generation.state==='closed'&&cursor>=r.planned);
     }
     return launched&&pair.done&&(['failed','cancelled'].includes(pair.info.status)||
       (!drain&&(!r.suite||issued.size===targets.length)));
   }
   const pause=async deadline=>{
     while(!r.stop&&!complete()&&elapsed()<deadline){
       r.elapsed=elapsed();
       if(r.elapsed>=check){sample(r);check=r.elapsed+3000;}
       if(!r.stop)await sleep(Math.min(500,Math.max(0,deadline-elapsed())));
     }
   };
   function submit(seq,slot,phase,due,arrived){
     const task=plan(seq,elapsed(),null,slot.actor),row=task.row;
     if(row.diagnostic==='device_pending'){r.rows.push({...row,phase,due});return;}
     if(staged)row.segment=launched?'paired':seq<targets.length?'coverage':'flows';
     Object.assign(row,{phase,due,outcome:'pending'});
     if(row.airMs)row.airStart=elapsed();
     else row.start=elapsed();
     if(queued){
       actors.add(slot.actor);
       row.waitMs=Math.max(0,(row.airStart??row.start)-due);
       row.lagMs=row.waitMs;
     }else if(c.waitForSlot){
       row.waitMs=Math.max(0,row.start-arrived);
       row.lagMs=Math.max(0,row.start-due);
       shift=Math.max(shift,row.lagMs);
     }
     r.rows.push(row);
     if(r.suite)issued.add(row.channel+'/'+row.contract);
     const p=Promise.resolve().then(async()=>{
       if(c.population?.adaptive)delete row.airStart;
       const halt=()=>{
         if(!r.stop&&elapsed()<cap&&!(phase==='phone_service'&&elapsed()>=phones.info.deadlineMs))return false;
         row.diagnostic=r.stop?'cancel_before_gateway':'link_deadline';return true;
       };
       return require('./c-adaptive').transmit({row,task,client,sleep,elapsed,halt,relay,reads,smart:c.population?.adaptive});
     }).then(status=>{row.outcome=status;})
      .catch(e=>{row.outcome='unconfirmed';
        if(Array.isArray(e.details)&&e.details.some(x=>/policy .* does not exist/i.test(x?.message)))row.diagnostic='policy_missing';
        row.error=String(e.message||e).slice(0,240);})
      .finally(()=>{
        delete row.radioState;row.end=elapsed();if(row.start!=null)row.ms=row.end-row.start;
        const ok=['valid','read_ok'].includes(row.outcome);
        phones?.observe(row);relay?.observe(row);task.finish(ok);pending.delete(p);if(queued)actors.delete(slot.actor);
        if(staged&&ok&&!launched){
          if(row.segment==='coverage')covered.add(row.channel+'/'+row.contract);
          if(row.kind==='flow'&&row.step===4&&!row.handover&&row.outcome==='valid')finished.add(row.device);
          Object.assign(r.preparation,{covered:covered.size,completed:finished.size,
            phase:covered.size===targets.length?'flows':'coverage'});
        }
        if(row.start!=null||row.diagnostic==='rank_failed')bad=ok||row.outcome==='radio_rejected'?0:bad+1;
        if(bad>=6){r.stop=true;r.reason='شش درخواست پیاپی بدون موفقیت';}
      });
     pending.add(p);
   }
   for(let seq=0;follow||seq<r.planned;seq++){
     cursor=seq;
     const slot=timeline[seq%timeline.length],phase=slot.phase;
     let due=slot.due+Math.floor(seq/timeline.length)*c.seconds*1000;
     if(r.stop||complete())break;
     if(flow){
       // When bounded, wait for the next real arrival. Never create a
       // synthetic burst to make up for backpressure or exceed the slot cap.
       while(seq>=r.planned&&!r.stop&&!complete()&&elapsed()<cap){
         const next=seq>=r.generation.limit?r.generation.deadlineMs:due+r.generation.clockDelayMs;
         await pause(Math.min(cap,elapsed()+500,Math.max(elapsed()+1,next)));
       }
       if(r.stop||complete())break;
       if(seq>=r.planned){expire();break;}
       due=r.arrivals[seq];
     }
     const scheduled=due+shift;
     if(queued&&scheduled>elapsed())await pause(Math.min(cap,scheduled,follow?r.generation.deadlineMs:Infinity));
     else await sleep(Math.max(0,Math.min(cap,scheduled)-elapsed()));
     const arrived=elapsed();
     // Drain the first 90 confirmations before admitting any device step.
     const barrier=()=>staged&&!launched&&seq>=targets.length&&covered.size<targets.length&&pending.size>0;
     const blocked=()=>((queued||c.waitForSlot)&&pending.size>=effectiveLimit())||(queued&&actors.has(slot.actor));
     while((blocked()||barrier())&&!r.stop&&!complete()&&elapsed()<cap){
       r.elapsed=elapsed();
       if(r.elapsed>=check){sample(r);check=r.elapsed+3000;}
       await sleep(Math.min(50,cap-r.elapsed));
     }
     if(r.stop||complete())break;
     r.elapsed=elapsed();
     if(r.elapsed>=cap){expire();break;}
     if(r.elapsed>=check){sample(r);check=r.elapsed+3000;}
     if(r.stop||complete())break;
     if((queued||c.waitForSlot)&&elapsed()>=cap){expire();break;}
     if(staged&&!launched){
       if(seq>=targets.length&&covered.size<targets.length){
         r.reason='پوشش موفق کامل نشد. آزمون همراه شروع نشد.';break;
       }
       if(ready()){
         sample(r);
         if(r.stop)break;
         const minTime=(pair.info.nominalSeconds||(pair.info.name==='raft'?60:0))*1000;
         if(elapsed()>=cap||cap-elapsed()<minTime){
           r.reason='زمان باقی‌مانده برای آزمون همراه کافی نیست. سقف چرخه را افزایش دهید.';break;
         }
         r.preparation.phase='paired';
         r.preparation.pairedStart=elapsed();
         pair.start(r);launched=true;
       }
     }
     if(!queued&&!c.waitForSlot&&(pending.size>=c.limit||elapsed()-due>500/c.tps+250)){
       const skipped={seq,due,phase,outcome:pending.size>=c.limit?'busy':'late'};
       if(c.population){
         skipped.sensor=slot.actor>=c.users;
         skipped.device='dc-'+r.id+'-'+(skipped.sensor?'S'+(slot.actor-c.users+1):'U'+(slot.actor+1));
         skipped.diagnostic=skipped.outcome==='busy'?'global_limit':'late';
       }
       r.rows.push(skipped);continue;
     }
     submit(seq,slot,phase,due,arrived);
   }
   if(queued){
     if(follow)closeGeneration();
     else if(!r.stop&&!complete())await pause(nominal);
     if(phones&&!r.stop&&!r.windowExpired&&(!pair||pair.done&&['finished','partial'].includes(pair.info.status))){
       // Resolve the original FIFO before adding new work. Never replay an
       // uncertain submission, start the companion twice or reset a device.
       await Promise.allSettled(pending);
       const {info}=phones;
       info.mainPlanned=r.planned;info.mainServed=info.served;info.mainEndMs=elapsed();
       info.mainValid=r.rows.filter(x=>x.outcome==='valid').length;
       info.state='supplement';
       const until=Math.min(cap,elapsed()+300000);
       info.deadlineMs=until;
       const canSend=()=>!r.stop&&r.planned<12000&&elapsed()<until;
       for(let round=0;round<6&&canSend();round++){
         const todo=phones.remaining().filter(x=>!x.unsafe);
         if(!todo.length)break;
         if(round)await sleep(Math.min(1000,until-elapsed()));
         for(let i=0;i<todo.length&&canSend();){
           const width=effectiveLimit();
           r.elapsed=elapsed();
           if(r.elapsed>=check||i===0){sample(r);check=r.elapsed+3000;}
           for(const {actor} of todo.slice(i,i+width)){
             if(!canSend())break;
             const due=elapsed(),seq=r.planned;
             r.arrivals.push(due);r.planned++;info.extra++;
             submit(seq,{actor},'phone_service',due,due);
           }
           i+=width;
           await Promise.allSettled(pending);
         }
       }
       if(!r.stop&&phones.remaining().some(x=>!x.unsafe))info.limit=r.planned>=12000?'slots':elapsed()>=until?'deadline':'rounds';
     }
     r.admissionEnd=elapsed();
     if(drain&&launched&&!pair.done&&!r.stop){
       r.waitingForCompanion=true;
       while(!pair.done&&!r.stop&&elapsed()<cap){
         r.elapsed=elapsed();
         if(r.elapsed>=check){sample(r);check=r.elapsed+3000;}
         if(!r.stop)await sleep(Math.min(500,Math.max(0,cap-elapsed())));
       }
       r.waitingForCompanion=false;
     }
   }else if(!r.stop&&(!pair||launched&&!pair.done))await sleep(Math.max(0,Math.min(cap,nominal+shift)-elapsed()));
   if(launched&&!pair.done&&!r.stop){r.stop=true;r.reason='سقف چرخه‌ها تمام شد. پایان آزمون همراه در انتظار تخلیه است.';}
 }catch(e){r.error=String(e.message||e).slice(0,350);}
 finally{
   closeGeneration?.();
   r.status='draining';
   if(r.arrivals)r.admissionEnd??=Math.round(clock()-start);
   if(launched&&!pair.done)pair.cancel();
   await Promise.allSettled(pending);
   if(start!==undefined)r.elapsed=Math.round(clock()-start);
   try{await client.close();}finally{if(launched)await pair.finish();}
   if(r.ledger&&start!==undefined&&!r.stop)await require('./c-ledger').snapshot(r,'after');
   if(staged&&!launched){
     pair.info.status='not_started';
     if(!r.reason&&!r.error)r.reason=r.stop?'توقف پیش از شروع آزمون همراه':'سقف نوبت برای تکمیل مسیرها و شروع آزمون همراه کافی نبود.';
   }
   if(pair?.info.status==='failed')r.error=pair.info.error||'آزمون همراه ناموفق بود.';
   r.status=r.error?'failed':r.stop?'stopped':(pair&&(pair.info.status!=='finished'||!r.rows.length))||r.rows.some(x=>!['valid','read_ok'].includes(x.outcome))?'partial':'finished';
   r.unstarted=Math.max(0,r.planned-r.rows.length);
   r.completedDevices=new Set(r.rows.filter(x=>x.kind==='flow'&&x.step===4&&!x.handover&&x.outcome==='valid').map(x=>x.device)).size;
   if(c.population?.drain&&r.status==='finished'&&(r.unstarted||pair?.info.expectedRows&&pair.info.completeRows!==pair.info.expectedRows))r.status='partial';
   if(c.finishFlows&&r.status==='finished'&&r.completedDevices<c.users+c.iot)r.status='partial';
   if(r.status==='partial'&&c.population&&!r.unstarted&&r.rows.some(x=>x.outcome==='radio_rejected')&&
     r.rows.every(x=>['valid','read_ok','radio_rejected'].includes(x.outcome))&&
     (!pair||pair.info.status==='finished'&&(!pair.info.expectedRows||pair.info.completeRows===pair.info.expectedRows))){
     r.status='finished';r.completedWithRejections=true;
   }
   if(c.population?.relay){
     r.relayIssues=r.rows.filter(x=>['unconfirmed','invalid','lookup_failed','endorsement_error','pending'].includes(x.relay?.status)).length;
     if(r.relayIssues&&r.status==='finished')r.status='partial';
   }
   if(phones&&follow&&phones.info.mainPlanned===0&&r.status==='finished'){
     r.status='partial';r.reason='ابزار قبل از نخستین نوبت جمعیتی تمام شد. سرویس تکمیلی جای بار هم‌زمان را نمی‌گیرد.';
   }
   if(flow){
     r.generation.waiting=Math.max(0,r.planned-r.rows.length);
     if((r.windowExpired||r.generation.truncated)&&r.status==='finished')r.status='partial';
   }
   phones?.finish();
   if(follow&&pair.info.id)require('./execution-quality').finish(r);
   r.ended=new Date().toISOString();
 }
 return r;
}
module.exports={targets,groups,config,schedule,planner,preview,execute,newRun,gatewayClient,layout};
