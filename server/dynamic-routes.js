'use strict';
const fs=require('fs'),path=require('path');
const series=require('./c-series');
const suite=require('./dynamic-suite');
const engine=require('./dynamic-c');
const dir=path.resolve(__dirname,'../test-tools/dynamic-c');
const file=id=>path.join(dir,id+'.json');
const uuid=/^[0-9a-f-]{36}$/;
let paired=null,current=null,last=null;
const counters=require('./research-cpu');
const observers=new WeakMap();
function nodeSample(r,groups,now=performance.now()){
 const cpu=counters.sample(groups),nodes={};
 const prev=r.samples.at(-1)?.fabric;
 for(const {name,file} of groups){
   const item={};
   if(Number.isFinite(cpu[name])){
     item.usec=cpu[name];
     const delta=item.usec-prev?.nodes[name]?.usec,ms=now-prev?.time;
     if(delta>=0&&ms>0)item.cpu=delta/(10*ms);
   }
   for(const [key,filename] of [['ram','memory.current'],['swap','memory.swap.current']]){
     try{
       const v=fs.readFileSync(path.join(path.dirname(file),filename),'utf8').trim();
       if(/^\d+$/.test(v))item[key]=Number(v)/1048576;
     }catch{} // Missing controllers or a restarted container leave gaps.
   }
   if(Object.keys(item).length)nodes[name]=item;
 }
 return {time:now,nodes};
}
function sample(r){
 const mem=fs.readFileSync('/proc/meminfo','utf8');
 const mib=name=>Math.floor(Number(mem.match(new RegExp(name+': *([0-9]+)'))?.[1])/1024);
 const stat=fs.statfsSync(dir);
 const s={ms:r.elapsed,freeDiskMiB:Math.floor(stat.bavail*stat.bsize/1048576),
   availableMiB:mib('MemAvailable'),freeSwapMiB:mib('SwapFree'),swapMiB:mib('SwapTotal'),
   cpu:fs.readFileSync('/proc/stat','utf8').split('\n')[0].trim().split(/\s+/).slice(1,9).map(Number)};
 if(![s.freeDiskMiB,s.availableMiB,s.freeSwapMiB].every(Number.isFinite))throw Error('خواندن منابع سرور ممکن نشد.');
 const prev=r.samples.at(-1);
 if(prev){
   const delta=s.cpu.map((v,i)=>v-prev.cpu[i]);
   const total=delta.reduce((a,b)=>a+b,0);
   if(total>0)s.hostBusyPct=Math.round(1000*(total-delta[3]-delta[4])/total)/10;
 }
 if(r.mode==='fabric'){
   if(!observers.has(r))observers.set(r,counters.observeFabric());
   s.fabric=nodeSample(r,observers.get(r));
 }
 r.samples.push(s);
 if(s.freeDiskMiB<1024||s.availableMiB<320||(s.swapMiB>0&&s.freeSwapMiB<128))
   throw Error('کمبود منابع سرور. فضای دیسک، حافظه و Swap را بررسی کنید.');
}
function save(r){
 const dst=file(r.id);
 fs.writeFileSync(dst+'.tmp',JSON.stringify(r),{mode:0o600});
 fs.renameSync(dst+'.tmp',dst);
 if(r.series){
   const manifest=file(r.series.id)+'.series';
   fs.writeFileSync(manifest+'.tmp',JSON.stringify(r.series),{mode:0o600});
   fs.renameSync(manifest+'.tmp',manifest);
 }
 if(r.suite){
   const manifest=file(r.suite.id)+'.suite';
   fs.writeFileSync(manifest+'.tmp',JSON.stringify(r.suite),{mode:0o600});
   fs.renameSync(manifest+'.tmp',manifest);
 }
}
function health(){
 const groups=counters.observeFabric();
 const error='وضعیت ۸ همتا و ۳ سفارش‌دهنده را پیش از ادامه بررسی کنید.';
 if(groups.length!==11||Object.keys(counters.sample(groups)).length!==11)throw Error(error);
 const states=require('child_process').execFileSync('docker',['inspect','-f',
   '{{.State.Running}} {{.State.Paused}} {{.State.Restarting}} {{if .State.Health}}{{.State.Health.Status}}{{end}}',
   ...groups.map(g=>g.name)],{encoding:'utf8',timeout:5000}).trim().split('\n');
 if(states.length!==11||states.some(x=>!/^true false false( healthy)?$/.test(x.trim())))throw Error(error);
}
function mount(router,ready){
 const history=require('./c-history')(dir);
 router.post('/dynamic-c/history/:action',(req,res)=>{
   try{
     const entry=history.change(req.params.action,req.body,current);
     res.json({id:entry.id});
   }catch(e){res.status(409).json({error:e.code||e instanceof SyntaxError?'امکان به‌روزرسانی تاریخچه وجود ندارد.':e.message});}
 });
 require('./c-ledger').mount(router,file,()=>!!current);
 router.get('/dynamic-c',(req,res)=>{
   const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(n=>n.endsWith('.json')&&uuid.test(n.slice(0,-5))).map(n=>({id:n.slice(0,-5),time:fs.statSync(path.join(dir,n)).mtimeMs})).sort((a,b)=>b.time-a.time):[];
   const trash=history.read(),hidden=new Set(trash.flatMap(e=>e.ids));
   res.json({historyVersion:1,trash,groups:engine.groups,writable:engine.targets.filter(t=>t.writable&&!t.antennaDep).map(t=>t.id),targets:engine.targets.map(t=>t.id),files:files.filter(f=>!hidden.has(f.id)),active:current?.series?.id||current?.suite?.id||current?.id,last:hidden.has(last?.id)?null:last?.id});
 });
 router.get('/dynamic-c/:id',(req,res)=>{
   const id=req.params.id;
   if(!uuid.test(id)||history.lookup(history.read(),id))return res.sendStatus(404);
   const respond=run=>{
     if(run.series?.matrix&&run.series.status==='running')run.series.eta=require('./matrix-flow').eta(run.series);
     return res.json(require('./execution-quality').present(require('./rejection-causes').report(run,path.dirname(dir))));
   };
   if(current?.id===id||current?.series?.id===id||current?.suite?.id===id)return respond(current);
   if(last?.id===id&&!last.suite)return respond(last);
   if(!fs.existsSync(file(id)))return res.sendStatus(404);
   const r=JSON.parse(fs.readFileSync(file(id),'utf8'));
   if(r.series&&uuid.test(r.series.id)){
     const manifest=file(r.series.id)+'.series';
     if(fs.existsSync(manifest))r.series=JSON.parse(fs.readFileSync(manifest,'utf8'));
     if(r.series.status==='running'&&current?.series?.id!==r.series.id){
       r.series.status='interrupted';
       for(const t of r.series.stages)if(t.status==='running')t.status='interrupted';
     }
   }
   if(r.suite){
     const manifest=file(r.suite.id)+'.suite';
     if(fs.existsSync(manifest))r.suite=JSON.parse(fs.readFileSync(manifest,'utf8'));
     if(r.suite.status==='running'&&current?.suite?.id!==r.suite.id){
       r.suite.status='interrupted';
       for(const stage of r.suite.stages)if(stage.status==='running')stage.status='interrupted';
     }
   }
   if(['running','preparing','draining','resting'].includes(r.status)){
     r.status='interrupted';if(r.test?.status==='running')r.test.status='interrupted';
     for(const row of r.rows)if(row.outcome==='pending')row.outcome='unconfirmed';
   }
   require('./execution-quality').pilot(r.series,dir,r);
   respond(r);
 });
 router.post('/dynamic-c/stop',(req,res)=>{
   if(!current||(current.series?.id||current.suite?.id||current.id)!==req.body?.id)return res.sendStatus(409);
   current.stop=true;paired?.cancel();
   res.json({id:current.id});
 });
 router.post('/dynamic-c/:action',(req,res)=>{
   const action=req.params.action;
   if(['resume-series','resume'].includes(action)&&history.lookup(history.read(),req.body?.id))return res.status(409).json({error:'ابتدا گزارش را از سطل بازیافت بازگردانید.'});
   let c,prior;
   try{
     if(action==='resume-series'){
       if(current||!uuid.test(req.body.id)||req.body.confirm!==true)return res.sendStatus(409);
       prior=JSON.parse(fs.readFileSync(file(req.body.id)+'.series','utf8'));
       if(!prior.matrix||prior.id!==req.body.id)throw Error('سری جامع پیدا نشد.');
       require('./execution-quality').pilot(prior,dir);
       c=engine.config(prior.plan);
     }else if(action==='resume'){
       if(current||!uuid.test(req.body.id)||req.body.reviewed!==true)return res.sendStatus(409);
       prior=JSON.parse(fs.readFileSync(file(req.body.id)+'.suite','utf8'));
       if(!prior.plan||prior.id!==req.body.id)throw Error('ادامه ممکن نیست');
       c=engine.config({...prior.plan.config,test:prior.plan.spec});
     }else c=engine.config(req.body);
   }catch(e){return res.status(400).json({error:e.message});}
   const batch=!!prior||req.body.test?.name==='suite';
   const prepare=check=>batch?suite.prepare(req.body.test,c,action==='start',check):require('./dynamic-tests').prepare(req.body.test,c,action==='start',check);
   if(action==='preview'){
     if(req.body?.series)try{
       const {report,stages}=series.plan(req.body);
       return res.json({...engine.preview(c),series:report,test:stages[0].pair?.info,configs:stages.filter(t=>t.rep===1).map(t=>t.config)});
     }catch(e){return res.status(400).json({error:e.message})}
     try{return res.json({...engine.preview(c),...(batch?{suite:prepare().report}:{test:prepare()?.info})});}
     catch(e){return res.status(400).json({error:e.message});}
   }
   if((action!=='start'&&!prior)||req.body.confirm!==true)return res.sendStatus(400);
   const check=ready();
   if(current||!check)return res.status(409).json({error:'ابتدا پوشش خواندن را در مرکز عملیات کامل کنید و منتظر پایان سایر آزمون‌ها بمانید.'});
   let r;
   let pair,bundle;
   try{
     if(action==='resume-series'||(req.body.series&&!prior)){
       bundle=prior?series.resume(prior,req.body,check):series.plan(req.body,true,check);
       c=bundle.stages[0].config;
     }
     r=engine.newRun(c,'fabric');r.checkId=check;
     if(bundle){

       r.series=bundle.report;r.series.id??=r.id;pair=bundle.stages[0].pair;
     }else if(batch){
       bundle=prior?suite.resume(prior,req.body.count,check,req.body.confirmFault):prepare(check);
       r.suite=bundle.report;r.suite.id??=r.id;pair=bundle.stages[0];
       if((c.eco||c.population)&&!prior){
         const rest=req.body.rest??60;
         if(!Number.isInteger(rest)||rest<10||rest>600)throw Error('استراحت ۱۰ تا ۶۰۰ ثانیه');
         r.suite.plan={rest,config:c,check,spec:{...req.body.test,confirmFault:false}};
       }
     }
     else pair=prepare(check);
     if(pair)r.test=pair.info;
   }
   catch(e){return res.status(400).json({error:e.message});}
   try{launch(r,pair,bundle,batch,c);}
   catch(e){return res.status(409).json({error:e.message});}
   res.status(202).json({id:r.series?.id||r.suite?.id||r.id});
 });
 function launch(r,pair,bundle,batch,c){
   if(r.series?.matrix)health();
   fs.mkdirSync(dir,{recursive:true,mode:0o700});sample(r);save(r);
   last=null;current=r;paired=pair;
   function run(stage,controller){
     let checkpoint=0;
     return engine.execute(stage,engine.gatewayClient(),item=>{
       controller?.sync();sample(item);
       if(item.elapsed>=checkpoint){save(item);checkpoint=item.elapsed+15000;}
     },undefined,undefined,controller);
   }
   const task=r.series?series.execute(bundle,r,{ready,health,save,run,activate(stage,controller){current=stage;paired=controller;}}):batch?suite.execute(bundle,r,{
     create:()=>engine.newRun(c,'fabric'),ready,save,run,
     activate(stage,controller){current=stage;paired=controller;}
   }):run(r,pair);
   task.catch(e=>{current.status='failed';current.error=e.message;}).finally(()=>{
     try{save(current);}catch(e){current.saveError=e.message;}
     last=current;current=null;paired=null;
   });
 }
 // Accept one explicitly armed local console pilot during this service start.
 if(process.platform==='linux'&&process.env.INVOCATION_ID&&process.getuid()===0){
   require('./pilot33').listen(dir,body=>{
     const check=ready();
     if(!check||current||require('./gossip').busy()||require('./ledger-admin').busy())
       throw Error('Network not ready or busy');
     if(!body.seedPolicy)throw Error('Pilot needs explicit UpdatePolicy setup. Use dashboard resume with confirmation.');
     if(body.consoleAction==='--check38'){
       health();
       return require('./phase38').probe(check);
     }
     const bundle=series.plan(body,true,check),{pair,config}=bundle.stages[0];
     const r=engine.newRun(config,'fabric');
     r.checkId=check;r.series=bundle.report;r.series.id=r.id;r.test=pair.info;
     launch(r,pair,bundle,true,config);
     return r.id;
   });
 }
}
module.exports={nodeSample,mount,busy:()=>!!current,sample};
