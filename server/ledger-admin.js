'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),base='/root/6g-ledger-sessions',record=base+'/web.json';
const checks=root+'/test-tools/network-checks',deploy=require('./deploy-state');
const nodes=['orderer','orderer2','orderer3',...Array.from({length:8},(_,i)=>'peer0.org'+(i+1))].map(n=>n+'.example.com');
const read=f=>fs.readFileSync(f,'utf8').trim();
const state=()=>fs.existsSync(record)?JSON.parse(read(record)):{stage:'idle'};
const save=s=>{
 fs.writeFileSync(record+'.tmp',JSON.stringify(s),{mode:0o600});fs.renameSync(record+'.tmp',record)};
const space=()=>{const d=fs.statfsSync(root);return Math.floor(d.bavail*d.bsize/1048576)};
const run=(cmd,...args)=>cp.execFileSync(cmd,args,{encoding:'utf8',cwd:root,timeout:60000,stdio:['ignore','pipe','pipe']}).trim();
const docker=(...args)=>run('docker',...args);
function check(ok){if(!ok)throw Error('Maintenance check failed')}
const busy=()=>['working','review'].includes(state().stage);
function ready(){
 const s=deploy.current(checks,false);
 return s.status==='ready'&&/^(?:console\.[a-zA-Z0-9]{8}|[0-9a-f-]{36})$/.test(s.id)&&deploy.progress(path.join(checks,s.id)).complete;
}
function choices(stage,ok,mb){
 if(stage==='idle')return mb>=32768?['fresh']:[];
 if(stage==='new')return ['restore',...(ok?['purge']:[])];
 if(['returned','partial'].includes(stage)&&ok)return ['purge'];
 return [];
}
function options(s,ok,mb){
 const allowed=choices(s.stage,ok,mb);
 const manifest=base+'/baseline/manifest.json';
 let baseline=null;
 if(fs.existsSync(manifest)){
   const {created,size,required}=JSON.parse(read(manifest));
   baseline={created,size,required};
 }
 if(s.stage==='idle'&&!fs.existsSync(base+'/current')){
   if(ok&&!baseline&&mb>=32768)allowed.push('capture');
   if(baseline&&mb>=Math.max(32768,2049+Math.ceil(baseline.required/1048576)))allowed.push('rewind');
   allowed.push('reports','older');
 }
 return {baseline,allowed};
}
function summary(blocked){
 const s=state(),mb=space(),ok=ready(),locked=blocked||busy();
 const {baseline,allowed}=options(s,ok,mb);
 return {lastCleanup:s.lastCleanup,baseline,rewound:s.rewound,removed:s.removed,stage:s.stage,session:s.session||null,action:s.action,started:s.started,free:mb,ready:ok,
   freed:s.freed,locked,remaining:s.pending?.length,allowed:locked?[]:allowed};
}
function validName(name,n){
 return name==='config_'+n||(/^config_session-[a-zA-Z0-9]{8}_/.test(name)&&name.slice('config_session-12345678_'.length)===n);
}
function validate(vols){
 check(Array.isArray(vols)&&vols.length===11);
 vols.forEach((v,i)=>check(v.node===nodes[i]&&validName(v.name,v.node)&&v.created));
}
function identify(names){
 const data=JSON.parse(docker('volume','inspect',...names));
 const vols=data.map((v,i)=>{
   check(v.Name===names[i]&&v.Driver==='local'&&!Object.keys(v.Options||{}).length&&v.Labels?.['com.docker.compose.project']==='config'&&v.Labels?.['com.docker.compose.volume']===nodes[i]);
   return {node:nodes[i],name:v.Name,created:v.CreatedAt};
 });
 validate(vols);return vols;
}
function live(){
 const containers=JSON.parse(docker('inspect',...nodes));
 const names=containers.map((v,i)=>{
   const n=nodes[i],p='/var/hyperledger/production'+(i<3?'/orderer':'');
   check(v.State.Running&&v.Name==='/'+n&&v.Config.Labels['com.docker.compose.project']==='config'&&v.Config.Labels['com.docker.compose.service']===n);
   const m=v.Mounts.find(x=>x.Destination===p);
   check(m?.Type==='volume'&&validName(m.Name,n));return m.Name;
 });
 return identify(names);
}
function same(a,b){check(JSON.stringify(a)===JSON.stringify(b))}
function detached(s,active){
 validate(s.old);validate(s.active);same(s.active,active);
 check(s.old.every(v=>!active.some(w=>w.name===v.name)));
 check(Array.isArray(s.pending)&&s.pending.length>0&&s.pending.every((v,i)=>v===s.old[11-s.pending.length+i]?.name));
}
function clearOld(s){
 // The worker now owns worker.lock, so current() would show a running job.
 check(/^(?:console\.[a-zA-Z0-9]{8}|[0-9a-f-]{36})$/.test(s.readId)&&deploy.progress(path.join(checks,s.readId)).complete);
 detached(s,live());
 const dir=base+'/'+s.session;
 if(!s.returned)check(read(base+'/current')===dir&&fs.existsSync(dir+'/switched'));
 else check(!fs.existsSync(base+'/current')&&fs.existsSync(dir+'/restored'));
 const onDisk=new Set(docker('volume','ls','-q').split('\n'));
 for(const name of s.pending){
   if(!onDisk.has(name)){check(s.deleting===name);continue}
   const v=JSON.parse(docker('volume','inspect',name))[0];
   const old=s.old.find(x=>x.name===name);
   check(v.Name===name&&v.CreatedAt===old.created&&v.Labels?.['com.docker.compose.volume']===old.node&&v.Labels?.['com.docker.compose.project']==='config'&&v.Driver==='local'&&!Object.keys(v.Options||{}).length);
   check(!docker('ps','-aq','--filter','volume='+name));
 }
 fs.writeFileSync(dir+'/purging','web',{mode:0o600});
 s.irreversible=true;save(s);
 while(s.pending.length){
   const name=s.pending[0];s.deleting=name;save(s);
   if(onDisk.has(name))docker('volume','rm',name);
   s.pending.shift();delete s.deleting;save(s);
 }
 if(!s.returned)fs.renameSync(base+'/current',dir+'/purged');
 console.log('Deleted detached set',s.session);
 return {stage:'idle',freed:space()-s.before,session:s.session};
}
function worker(){
 const s=state();check(s.stage==='working'&&['fresh','restore','purge','capture','rewind','reports','older'].includes(s.action));
 process.umask(0o077);
 let stop=false,switched=false;
 try{
   check(!deploy.locked(checks)&&!fs.existsSync(root+'/test-tools/gossip/pending.json'));
   check(['fresh','capture','rewind','reports','older'].includes(s.action)||/^session-[a-zA-Z0-9]{8}$/.test(s.session));
   const old=['reports','older'].includes(s.action)?[]:live();
   if(s.action==='restore'){detached(s,old);same(identify(s.old.map(v=>v.name)),s.old);check(read(base+'/current')===base+'/'+s.session)}
   if(s.action==='capture')check(ready());
   if(['fresh','capture','rewind'].includes(s.action))check(!fs.existsSync(base+'/current')&&space()>=32768);
   stop=true;run('systemctl','stop','dashboard.service');
   check(run('systemctl','show','dashboard.service','-p','ActiveState','--value')==='inactive');
   if(['reports','older'].includes(s.action)){
     cp.execFileSync('flock',['-n','/run/lock/6g-dynamic-install.lock','flock','-n',checks+'/worker.lock',process.execPath,__filename,'locked-reports'],{cwd:root,stdio:'inherit'});
     return;
   }
   if(s.action==='purge'){
     check(ready());s.readId=deploy.current(checks,false).id;save(s);
     cp.execFileSync('flock',['-n','/run/lock/6g-dynamic-install.lock','flock','-n',checks+'/worker.lock',process.execPath,__filename,'locked-purge'],{cwd:root,stdio:'inherit'});
     return;
   }
   switched=s.action!=='capture';
   cp.execFileSync('bash',['scripts/c-ledger-session.sh',s.action,'OFFLINE-CONFIRMED'],{cwd:root,stdio:'inherit'});
   if(s.action==='capture'){same(live(),old);save({stage:'idle',action:'capture',lastCleanup:s.lastCleanup});return}
   const session=s.action!=='restore'?path.basename(read(base+'/current')):s.session;
   check(/^session-[a-zA-Z0-9]{8}$/.test(session));
   const active=live(),returned=s.action==='restore';
   if(returned)same(active,s.old);
   else check(active.every(v=>v.name==='config_'+session+'_'+v.node));
   const next={lastCleanup:s.lastCleanup,rewound:s.action==='rewind',stage:returned?'returned':'new',session,returned,old,active,pending:old.map(v=>v.name)};
   detached(next,active);save(next);
 }catch(e){
   console.error('Ledger maintenance stopped',s.action,e.message);
   if(s.action==='purge')Object.assign(s,state());
   s.stage=switched?'review':s.irreversible?(s.pending.length?'partial':'review'):s.previous;
   s.failed=true;save(s);process.exitCode=1;
 }finally{if(stop)run('systemctl','start','dashboard.service')}
}
function admin(req){
 const raw=Buffer.from(req.get('Authorization').slice(6),'base64').toString(),i=raw.indexOf(':');
 const user=raw.slice(0,i),file='/etc/nginx/auth/.htpasswd';
 const accounts=read(file).split('\n').filter(x=>x&&!x.startsWith('#'));
 if(accounts.length!==1||i<1||!/^[A-Za-z0-9_][A-Za-z0-9_.@-]{0,100}$/.test(user)||accounts[0].split(':')[0]!==user||/[\r\n\0]/.test(raw))return false;
 return cp.spawnSync('/usr/bin/htpasswd',['-iv',file,user],{input:raw.slice(i+1)+'\n',timeout:3000}).status===0;
}
let ticket;
function mount(router,blocked){
 router.get('/ledger-admin/storage',async(req,res)=>{
   res.set('Cache-Control','no-store');
   try{
     const s=state();
     if(busy()||blocked())return res.sendStatus(409);
     const data=await require('./storage').read(s);
     if(JSON.stringify(s)!==JSON.stringify(state()))return res.sendStatus(409);
     res.json(data);
   }catch{res.sendStatus(503)}
 });
 router.get('/ledger-admin',(req,res)=>res.json({...summary(blocked()),failed:!!state().failed}));
 router.post('/ledger-admin',(req,res)=>{
   try{
     const {action,code,confirmed}=req.body||{},s=state();
     check(req.get('X-Ledger-Admin')==='1'&&req.get('Origin')==='https://'+req.get('host')&&admin(req));
     check(summary(blocked()).allowed.includes(action));
     const lib=require('./ledger-reports');
     const reports=action==='older'?lib.older(lib.inventory()):action==='reports'?lib.inventory():null;
     if(reports&&!reports.count)return res.status(409).json({error:'گزارش پایان‌یافته‌ای برای پاک‌سازی پیدا نشد.'});
     if(code===undefined){
       ticket={action,hash:reports?.hash,session:s.session,code:crypto.randomBytes(5).toString('hex').toUpperCase(),until:Date.now()+120000};
       return res.json({code:ticket.code,count:reports?.count,bytes:reports?.bytes});
     }
     const t=ticket;ticket=null;
     check(t&&t.hash===reports?.hash&&confirmed===true&&t.action===action&&t.session===s.session&&t.until>Date.now()&&t.code===code);
     fs.mkdirSync(base,{recursive:true,mode:0o700});check(!fs.lstatSync(base).isSymbolicLink());
     save({...s,reportHash:t.hash,previous:s.stage,stage:'working',started:new Date().toISOString(),before:space(),action,failed:false});
     try{
       cp.execFileSync('systemd-run',['--quiet','--collect','--unit=6g-ledger-maintenance','--on-active=4s','--timer-property=AccuracySec=1s',process.execPath,__filename,'worker'],{stdio:'pipe'});
     }catch(e){save(s);throw e}
     res.status(202).json({accepted:true});
   }catch{res.status(409).json({error:'مجوز، وضعیت شبکه یا کد تأیید معتبر نیست. وضعیت را دوباره بررسی کنید.'})}
 });
 router.use((req,res,next)=>req.method!=='GET'&&(busy()||state().stage==='review')?res.sendStatus(409):next());
}
if(require.main===module&&process.argv[2]==='worker')worker();
if(require.main===module&&process.argv[2]==='locked-reports'){
 const s=state();check(s.stage==='working'&&['reports','older'].includes(s.action)&&s.previous==='idle');
 check(run('systemctl','show','dashboard.service','-p','ActiveState','--value')==='inactive');
 const removed=require('./ledger-reports').clean(s.reportHash,undefined,s.action==='older');
 const freed=space()-s.before;save({stage:'idle',removed,freed,action:s.action,lastCleanup:{at:Date.now(),action:s.action,count:removed,delta:freed}});
}
if(require.main===module&&process.argv[2]==='locked-purge'){
 const s=state();
 check(s.stage==='working'&&s.action==='purge'&&/^session-[a-zA-Z0-9]{8}$/.test(s.session));
 check(run('systemctl','show','dashboard.service','-p','ActiveState','--value')==='inactive');
 const result=clearOld(s);save({...result,lastCleanup:{at:Date.now(),action:'purge',delta:result.freed}});
}
if(require.main===module&&process.argv[2]==='check'){
 console.log('Verified Fabric volumes:',live().length,'ready:',ready(),'free MiB:',space());
}
module.exports={live,state,mount,busy,choices,detached,validate,nodes};
