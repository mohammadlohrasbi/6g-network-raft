'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { spawn } = require('child_process');
const runner = require('./bench-runner');
const router = express.Router();
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'test-tools', 'network-checks');
const latest = path.join(dir, 'latest.json');
let active = false;

const deploy = require('./deploy-state');
const deploying = () => active || deploy.locked(dir);
const state = () => deploy.current(dir,active);
function save(s) {
  const meta = path.join(dir,s.id,'run.json');
  fs.writeFileSync(meta+'.tmp',JSON.stringify(s),{mode:0o600});
  fs.renameSync(meta+'.tmp',meta);
  fs.writeFileSync(latest + '.tmp', JSON.stringify(s), { mode: 0o600 });
  fs.renameSync(latest + '.tmp', latest);
}
function tail(file) {
  if (!fs.existsSync(file)) return '';
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(8192, size));
    const n = fs.readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    return buffer.toString('utf8', 0, n);
  } finally { fs.closeSync(fd); }
}
// nginx terminates TLS and authenticates dashboard users. Do not expose the
// maintenance API through Node's direct public listener or cross-origin JS.
router.use((req, res, next) => {
  res.removeHeader('Access-Control-Allow-Origin');
  res.set('Cache-Control', 'no-store');
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      req.get('X-Forwarded-Proto') !== 'https' || !/^Basic /i.test(req.get('Authorization') || ''))
    return res.status(403).json({error:'Open the authenticated HTTPS dashboard.'});
  if (req.method === 'POST') {
    let origin;
    try { origin = new URL(req.get('Origin')); } catch (_) { return res.sendStatus(403); }
    if (origin.protocol !== 'https:' || origin.hostname !== req.hostname || !req.is('application/json'))
      return res.sendStatus(403);
  }
  next();
});
const research = require('./research');
const studies=require('./study-routes');
const dynamicC=require('./dynamic-routes');
const gossip=require('./gossip');
const maintenance=require('./ledger-admin');
maintenance.mount(router,()=>deploying()||gossip.busy()||dynamicC.busy()||studies.busy()||research.busy()||runner.listJobs().some(j=>j.status==='running'));
gossip.mount(router,()=>deploying()||dynamicC.busy()||studies.busy()||research.busy()||runner.listJobs().some(j=>j.status==='running'),()=>state().status==='ready');
router.use((req,res,next)=>req.method==='POST'&&gossip.busy()
  ?res.status(409).json({error:'آزمایش Gossip فعال است یا نیاز به بازیابی دارد.'}):next());
dynamicC.mount(router,()=>{
  if(deploying()||studies.busy()||research.busy()||runner.listJobs().some(j=>j.status==='running'))return false;
  const checked=state();
  return checked.status==='ready'&&checked.id;
});
router.use((req,res,next)=>req.method==='POST'&&dynamicC.busy()
  ?res.status(409).json({error:'سناریوی C در حال اجراست.'}):next());
router.use('/studies',(req,res,next)=>req.method==='POST' && req.path==='/' &&
  (deploying()||research.busy()||runner.listJobs().some(j=>j.status==='running'))?res.sendStatus(409):next(),studies);
router.use((req,res,next)=>req.method==='POST'&&studies.busy()?res.sendStatus(409):next());
router.use('/research', (req,res,next)=>{
  if(req.method==='POST' && req.path==='/' && req.body?.scope==='network'){
    const check=state();
    if(check.status!=='ready')return res.status(409).json({error:'ابتدا بررسی و ادامهٔ استقرار را تا قبولی خواندن همهٔ قراردادها اجرا کن.'});
    req.readCheck=check.id;
  }
  next();
});
router.use('/research', (req,res,next) => deploying() && req.method==='POST'
  ? res.status(409).json({error:'ابتدا استقرار شبکه را تکمیل کن.'}) : next(), research);
router.get('/state', (req, res) => {
  const s = state();
  if (s.id) {
    s.log = tail(path.join(dir, s.id, 'run.log'));
    s.passed = deploy.progress(path.join(dir,s.id)).passed;
    if (s.job) {
      const job = runner.getJob(s.job);
      const previous = path.join(runner.RUN_DIR, s.job, 'job.json');
      const j = job || (fs.existsSync(previous) ? JSON.parse(fs.readFileSync(previous,'utf8')) : null);
      s.benchmark = j ? {status:j.status, completed:j.results.length,
        passed:j.results.filter(r => r.ok && r.successCount === 10 && r.failedCount === 0).length} : {status:'interrupted'};
    }
  }
  res.json(s);
});
router.get('/history', (req,res) => {
  if (!fs.existsSync(dir)) return res.json([]);
  const rows = fs.readdirSync(dir).filter(id=>/^[a-f0-9-]{36}$/.test(id))
    .map(id=>path.join(dir,id,'run.json')).filter(file=>fs.existsSync(file))
    .map(file=>JSON.parse(fs.readFileSync(file,'utf8')));
  for (const row of deploy.consoles(dir,!active && deploy.locked(dir))) {
    const meta=path.join(dir,row.id,'run.json');
    if(fs.existsSync(meta)) row.job=JSON.parse(fs.readFileSync(meta,'utf8')).job;
    rows.push(row);
  }
  res.json(rows.sort((a,b)=>b.started.localeCompare(a.started)));
});
router.post('/start', (req,res) => {
  if (deploying() || research.busy() || runner.listJobs().some(j => j.status === 'running')) return res.status(409).json({error:'استقرار یا آزمون دیگری فعال است. تا پایان آن صبر کنید.'});
  const s = {id:randomUUID(),status:'running',started:new Date().toISOString()};
  const run = path.join(dir,s.id);
  fs.mkdirSync(run,{recursive:true,mode:0o700});
  const fd = fs.openSync(path.join(run,'run.log'),'wx',0o600);
  let child;
  try {
    save(s);
    child = spawn('flock',['-n','-E','73',path.join(dir,'worker.lock'),'bash',path.join(root,'scripts','web-network-check.sh'),run],
      {cwd:root,stdio:['ignore',fd,fd]});
  } finally { fs.closeSync(fd); }
  active = true;
  child.once('error', err => fs.appendFileSync(path.join(run,'run.log'), String(err)+'\n'));
  child.once('close', code => {
    active = false;
    s.status = code===0 && deploy.progress(run).complete?'ready':code===75?'paused':'failed';
    s.finished=new Date().toISOString();
    save(s);
  });
  res.status(202).json(s);
});
router.post('/pause', (req,res) => {
  if (!active) return res.sendStatus(409);
  fs.writeFileSync(path.join(dir,state().id,'stop'),'');
  res.sendStatus(202);
});
router.post('/writes', (req,res) => {
  const s=state();
  if(s.status!=='ready' || research.busy() || runner.listJobs().some(j=>j.status==='running'))
    return res.status(409).json({error:'Complete the read checks and wait for other jobs.'});
  const job=runner.startJob({tool:'caliper',selection:{mode:'all'},txNumber:10,tps:5,workers:1,concurrency:1,repeat:1});
  s.job=job.id;
  save(s);
  res.status(202).json({id:job.id});
});
router.get('/runs/:id/:name', (req,res) => {
  const {id,name}=req.params;
  if(!deploy.consoleId.test(id) && !/^[0-9a-f-]{36}$/.test(id)) return res.sendStatus(404);
  if(name==='writes.csv') {
    const meta=path.join(dir,id,'run.json');
    if(!fs.existsSync(meta)) return res.sendStatus(404);
    const {job}=JSON.parse(fs.readFileSync(meta,'utf8'));
    if(!job) return res.sendStatus(404);
    const live=runner.getJob(job);
    if(live) return res.attachment(job+'.csv').send(runner.resultsToCsv(live));
    return res.download(path.join(runner.RUN_DIR,job,'results.csv'),job+'.csv');
  }
  if (!['run.log','reads.csv'].includes(name)) return res.sendStatus(404);
  res.download(path.join(dir,id,name),id+'-'+name);
});
router.blockBenchDuringDeploy = (req,res,next) => maintenance.busy() || gossip.busy() || dynamicC.busy() || deploying() || studies.busy() || research.busy()
  ? res.status(409).json({error:'Wait for the network check to finish.'}) : next();
module.exports=router;
