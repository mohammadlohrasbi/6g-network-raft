'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto');
const peers=require('./gossip-peer'),cpu=require('./research-cpu'),engine=require('./dynamic-c');
const {assert,orgs,intervals}=peers;
const dir=path.resolve(__dirname,'../test-tools/gossip'),pending=path.join(dir,'pending.json');
const uuid=/^[a-f0-9-]{36}$/;
const now=()=>new Date().toISOString();
const write=(f,data)=>{fs.writeFileSync(f+'.part',JSON.stringify(data),{mode:0o600});fs.renameSync(f+'.part',f);};
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const file=id=>path.join(dir,id,'run.json');
let active,sub;
function options(b={}){
 const {mode,confirm,load=false,spread=false,role='none',seconds=60,tps=1,repeat=1,level=8}=b;
 assert(['check','pilot','sweep','single','apply','restore'].includes(mode),'حالت نامعتبر');
 if(mode==='check')return {mode};
 assert(confirm===true,'تأیید تغییر Peer لازم است');
 if(mode==='restore')return {mode};
 assert(intervals.includes(level)&&[60,150,300].includes(seconds)&&[1,2,3].includes(tps)&&[1,2,3].includes(repeat),'پارامتر نامعتبر');
 const levels=mode==='pilot'?[4,8]:mode==='sweep'?intervals:[level];
 if(mode==='apply')return {mode,levels};
 assert(typeof load==='boolean'&&typeof spread==='boolean'&&['none','leader','follower'].includes(role),'Invalid study');
 if(load||spread||role!=='none')assert(b.write===true,'ثبت واقعی را تأیید کن');
 if(role!=='none')assert(b.fault===true&&b.faults===levels.length*repeat,'تعداد توقف واقعی Orderer را تأیید کن');
 return {mode,levels,load,spread,role,seconds,tps,repeat};
}
const quant=(values,q)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(q*values.length)-1]:null;
const avg=a=>a.length&&a.every(Number.isFinite)?a.reduce((s,x)=>s+x,0)/a.length:null;
function traffic(r){
 const valid=r.rows.filter(x=>x.outcome==='valid'),lat=valid.map(x=>x.ms);
 const n=r.rows.filter(x=>x.start!=null).length;
 return {sent:n,valid:valid.length,successful_reads:r.rows.filter(x=>x.outcome==='read_ok').length,
   dropped:r.rows.length-n,valid_tps:r.elapsed?valid.length*1000/r.elapsed:null,
   kbps:r.elapsed?valid.reduce((n,x)=>n+8*x.bytes,0)/r.elapsed:null,
   p50:quant(lat,.5),p95:quant(lat,.95),p99:quant(lat,.99),
   targets:new Set(r.rows.filter(x=>['valid','read_ok'].includes(x.outcome)).map(x=>x.channel+'/'+x.contract)).size};
}
function counters(groups){
 const host=peers.guard(),values=cpu.sample(groups);
 const memory=groups.filter(g=>g.name.startsWith('peer')).map(g=>+fs.readFileSync(path.join(path.dirname(g.file),'memory.current'),'utf8'));
 return {host,values,ms:performance.now(),memory:memory.length===8?memory.reduce((a,b)=>a+b,0)/1048576:null};
}
async function measure(run,row,log,folder){
 const o=run.options;
 const groups=cpu.observeFabric();
 const before=counters(groups);
 const sampler=()=>{
   const s=counters(groups),dt=s.ms-before.ms;
   const peerMs=cpu.cost(before.values,s.values,1,'peer',8);
   const name=peers.peer(2),n=s.values[name]-before.values[name];
   row.samples.push({ms:dt,...s.host,peer_mib:s.memory,peers_pct:dt>0&&peerMs!=null?100*peerMs/dt:null,
     org2_pct:dt>0&&Number.isFinite(n)&&n>=0?n/(10*dt):null});
 };
 if(o.load){
   const r=engine.newRun(engine.config({seconds:o.seconds,tps:o.tps,limit:2,seed:42}),'fabric');
   sub=r;
   try{await engine.execute(r,engine.gatewayClient(),item=>{if(run.stop)item.stop=true;sampler();});}
   finally{sub=null;write(path.join(folder,row.key+'.json'),r);}
   Object.assign(row,traffic(r),{trace:true,status:r.status});
   assert(['finished','partial'].includes(r.status),r.error||r.reason||'توقف جریان C');
 }else{
   const until=performance.now()+o.seconds*1000;
   while(performance.now()<until&&!run.stop){await peers.sleep(3000);sampler();}
   row.status=run.stop?'stopped':'finished';
 }
 sampler();
 const last=row.samples.at(-1);
 Object.assign(row,{peers_pct:last.peers_pct,org2_pct:last.org2_pct,peer_mib:avg(row.samples.map(x=>x.peer_mib)),
   memory_full:avg(row.samples.map(x=>x.memPressure)),cpu_some:avg(row.samples.map(x=>x.cpuPressure)),duration_s:last.ms/1000});
 if(last.peers_pct===null||last.org2_pct===null||row.peer_mib===null)row.status='partial';
 for(const kind of [o.spread&&'spread',o.role!=='none'&&'raft'].filter(Boolean)){
   if(run.stop)break;
   peers.guard();
   log(kind==='spread'?'مشاهده روی هشت همتا':'توقف آزمایشی Orderer');
   const api=require('./study-routes').paired;
   const c=api.prepare({kind,role:o.role,confirm:true,count:10,tps:1});
   sub=c;row[kind+'_id']=c.id;
   let guardError;
   const watch=setInterval(()=>{try{peers.guard();}catch(e){guardError=e;c.stop=true;}},3000);
   try{await api.launch(c);}finally{clearInterval(watch);sub=null;}
   if(guardError)throw guardError;
   assert(c.status!=='failed',c.error||'Study failed');
   if(c.status!=='finished')row.status='partial';
   if(kind==='spread'){
     const a=c.rows.map(x=>x.spread_ms).filter(Number.isFinite);
     row.spread_n=a.length;row.spread_p95=quant(a,.95);
     if(a.length!==10)row.status='partial';
   }else{
     const summary=require('./study-summary')(c);
     for(const key of ['commit_gap','return_to_baseline_window'])row[key]=summary.find(x=>x.metric===key)?.value??null;
     if(row.commit_gap==null||row.return_to_baseline_window==null)row.status='partial';
   }
 }
}
async function runExperiment(r,io=peers,measureFn=measure,store=dir){
 const folder=path.join(store,r.id),o=r.options,pending=path.join(store,'pending.json');
 const persist=()=>write(path.join(folder,'run.json'),r);
 const log=msg=>{r.events.push({at:now(),msg});persist();};
 const check=()=>{if(r.stop)throw Error('توقف کاربر');io.guard();};
 let journal;
 async function restore(){
   const j=journal;
   assert(j&&uuid.test(j.id),'Missing recovery record');
   for(const i of [...j.changed].reverse()){
     await io.change(i,j.base.rows[i].seconds,j.base,folder,log,true);
   }
   const back=await io.cluster();
   for(const i of orgs)assert(back.rows[i].seconds===j.base.rows[i].seconds,'بازگشت ناقص');
   r.final=back.rows;fs.unlinkSync(pending);r.restored=true;
 }
 try{
   if(o.mode==='restore'){
     journal=read(pending);r.recoveryOf=journal.id;r.base=journal.base;r.status='restoring';
     await restore();r.status='finished';return;
   }
   log('کنترل Compose، TLS، Volume و عضویت کانال‌ها');
   const base=await io.inventory(log);
   r.base=base;r.resources=io.host();
   if(o.mode==='check'){r.status=r.stop?'stopped':'finished';return;}
   check();
   assert(orgs.every(i=>base.rows[i].seconds===4),'ابتدا تنظیم پایه را از بخش بازگشت بازیابی کن');
   if(o.load||o.spread||o.role&&o.role!=='none')
     assert(orgs.every(i=>base.rows[i].channels.length===20),'پوشش ۲۰ کانال کامل نیست');
   journal={id:r.id,base,changed:[]};
   write(pending,journal);
   for(const level of o.levels){
     const selected=o.mode==='pilot'?[2]:orgs;
     r.level=level;
     for(const i of selected){
       check();
       if(level!==4&&!journal.changed.includes(i)){journal.changed.push(i);write(pending,journal);}
       await io.change(i,level,base,folder,log);
     }
     log('پایداری پیش از اندازه‌گیری · '+level+'s');
     for(let n=0;n<20;n++){check();await io.sleep(3000);}
     check();
     let warm=false;
     for(let n=0;n<10;n++){
       check();
       const counts={};
       for(const i of selected)counts[i]=await io.count(i);
       log('پردازه‌های قرارداد · '+selected.map(i=>'org'+i+'='+counts[i]).join(' / '));
       const enough=selected.every(i=>counts[i]>=base.rows[i].count);
       if(enough&&warm)break;
       if(n===9)throw Error('تعداد پردازه‌ها به خط پایه نرسید');
       warm=enough;
       for(let j=0;j<10;j++){check();await io.sleep(3000);}
     }
     const fresh=await io.cluster();
     assert(orgs.every(i=>fresh.rows[i].running!==false),'Peer unavailable');
     for(const i of orgs){
       assert(fresh.rows[i].seconds===(selected.includes(i)?level:4),'فاصلهٔ مؤثر متفاوت است');
       await io.verify(i,base.rows[i]);
     }
     if(o.mode==='apply'){check();r.final=fresh.rows;r.kept=level!==4;r.status='finished';return;}
     for(let rep=1;rep<=o.repeat;rep++){
       check();
       const row={level,rep,key:'g'+level+'r'+rep,start:now(),status:'running',samples:[]};
       r.rows.push(row);log('اندازه‌گیری '+level+'s · تکرار '+rep);
       await measureFn(r,row,log,folder);check();
       const after=await io.cluster();
       for(const i of orgs){
         assert(after.rows[i].started===fresh.rows[i].started&&after.rows[i].seconds===fresh.rows[i].seconds,'Peer restarted or changed');
       }
       row.end=now();persist();
     }
   }
   r.status=r.rows.some(x=>x.status!=='finished')?'partial':'finished';
 }catch(e){
   r.error=e.message;r.status=r.stop?'stopped':'failed';
   if(r.rows.at(-1)&&!r.rows.at(-1).end)r.rows.at(-1).status=r.status;
 }finally{
   if(journal&&o.mode!=='restore'&&!r.kept){
     const end=r.status;r.status='restoring';
     try{await restore();r.status=end;}
     catch(e){r.restoreError=e.message;r.status='failed';}
   }
   r.ended=now();persist();
 }
}
const fields='level rep status start end duration_s peers_pct org2_pct peer_mib memory_full cpu_some sent valid successful_reads dropped targets valid_tps kbps p50 p95 p99 spread_n spread_p95 commit_gap return_to_baseline_window spread_id raft_id'.split(' ');
function needsRecovery(){
 if(!fs.existsSync(pending))return false;
 try{const j=read(pending);return !read(file(j.id)).kept;}catch{return true;}
}
function mount(router,isBusy,isReady){
 const exists=()=>fs.existsSync(pending);
 const get=id=>{
   if(!uuid.test(id))return;
   if(active?.id===id)return active;
   if(!fs.existsSync(file(id)))return;
   const r=read(file(id));if(!r.ended){
     r.status='interrupted';for(const row of r.rows)if(!row.end)row.status='interrupted';
   }return r;
 };
 router.get('/gossip',(req,res)=>{
   const ids=fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>uuid.test(x)&&fs.existsSync(file(x))).map(id=>({id,mtime:fs.statSync(file(id)).mtimeMs})).sort((a,b)=>b.mtime-a.mtime):[];
   res.json({ids,active:active?.id,recovery:exists(),host:peers.host()});
 });
 router.get('/gossip/:id/:format?',(req,res)=>{
   const r=get(req.params.id);if(!r)return res.sendStatus(404);
   const f=req.params.format;if(!f)return res.json(r);
   if(f==='json')return res.attachment(r.id+'.json').json(r);
   if(f==='csv')return res.attachment(r.id+'.csv').type('text/csv').send([fields.join(','),...r.rows.map(x=>fields.map(k=>x[k]??'').join(','))].join('\r\n'));
   if(r.rows.some(x=>x.trace&&x.key===f))return res.download(path.join(dir,r.id,f+'.json'));
   res.sendStatus(404);
 });
 router.post('/gossip/stop',(req,res)=>{
   if(!active||active.id!==req.body?.id||active.status==='restoring')return res.sendStatus(409);
   active.stop=true;if(sub)sub.stop=true;res.json({ok:true});
 });
 router.post('/gossip/start',(req,res)=>{
   if(active||isBusy())return res.status(409).json({error:'اجرای دیگری فعال است.'});
   try{
     const o=options(req.body);
     if(o.mode==='restore')assert(exists(),'تنظیم ذخیره‌شده‌ای برای بازگشت وجود ندارد');
     else if(o.mode!=='check'){
       assert(!exists(),'ابتدا به تنظیم پایه برگردید');
       if(o.load||o.spread||o.role&&o.role!=='none')assert(isReady(),'آخرین خواندن کل شبکه باید موفق باشد');
       peers.guard();
     }
     const r={id:randomUUID(),status:'running',start:now(),options:o,rows:[],events:[]};
     fs.mkdirSync(path.dirname(file(r.id)),{recursive:true,mode:0o700});
     write(file(r.id),r);active=r;
     runExperiment(r).catch(e=>console.error('Gossip:',e.message)).finally(()=>{active=null;sub=null;});
     res.status(202).json({id:r.id});
   }catch(e){res.status(400).json({error:e.message});}
 });
}
module.exports={options,runExperiment,traffic,mount,busy:()=>!!active||needsRecovery()};
