'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID, createHash } = require('crypto');
const { execFileSync } = require('child_process');
const runner = require('./bench-runner');
const { catalog } = require('./bench-catalog');
const router = require('express').Router();

const directory = path.join(runner.TEST_TOOLS_DIR, 'research');
const profiles = {
  load: [5, 10, 20].map(tps => ({ tool: 'caliper', tps, workers: 1 })),
  workers: [1, 2].map(workers => ({ tool: 'caliper', tps: 10, workers })),
  tools: ['caliper', 'tape'].map(tool => ({ tool, tps: 10, workers: 1 })),
  blocks: [5, 10, 20].map(tps => ({ tool: 'tape', tps, workers: 1 })),
};
let active = null;
const stamp = () => new Date().toISOString();
function save(run) {
  const file = path.join(directory, run.id + '.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(run), {mode: 0o600});
  fs.renameSync(file + '.tmp', file);
}
function get(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  if (active?.id === id) return active;
  const file = path.join(directory, id + '.json');
  if (!fs.existsSync(file)) return null;
  const result = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (result.status === 'running') result.status = 'interrupted';
  return result;
}
function git(args) {
  try { return execFileSync('git',args,{cwd:__dirname,encoding:'utf8',timeout:2000}).trim(); }
  catch { return null; }
}
function cpuTotals() {
  let total = 0, idle = 0;
  for (const cpu of os.cpus()) {
    idle += cpu.times.idle;
    total += Object.values(cpu.times).reduce((sum, n) => sum + n, 0);
  }
  return {total, idle};
}
async function execute(run) {
  try {
    for (let rep = 1; rep <= run.repeat; rep++) {
      // Rotate the first condition to distribute startup and ledger growth across levels.
      for (let i = 0; i < run.conditions.length; i++) {
        if (run.stop) break;
        const level = (i + rep - 1) % run.conditions.length;
        const condition = run.conditions[level];
        const cpuStart = cpuTotals();
        let minFreeBytes = os.freemem();
        const job = runner.startJob({...condition, repeat:1, concurrency:1, org:1, policy:'any',
          keyPrefix:'r' + run.id + '-' + rep + '-' + level, txNumber:run.txNumber,
          selection:{mode:'contract', channel:run.channel, contract:run.contract}});
        run.current = {job:job.id, level, rep};
        save(run);
        while (job.status === 'running') {
          await new Promise(resolve => setTimeout(resolve, 500));
          minFreeBytes = Math.min(minFreeBytes, os.freemem());
        }
        const cpuEnd = cpuTotals();
        const ticks = cpuEnd.total - cpuStart.total;
        const row = job.results[0];
        const valid = job.status === 'finished' && !!row?.ok;
        run.rows.push({
          rep, level, tool:condition.tool, target_tps:condition.tps,
          workers:condition.tool === 'caliper' ? condition.workers : null,
          job:job.id, start:job.startedAt, end:job.finishedAt, ok:valid,
          throughput_tps:row?.reported?.throughput ?? null, latency_avg_ms:valid && row.latencyReported ? row.latencyAvg : null,
          host_cpu_pct:ticks > 0 ? 100 * (1 - (cpuEnd.idle - cpuStart.idle) / ticks) : null,
          host_min_free_bytes:minFreeBytes, committed:row?.reported?.committed ?? null, rejected:row?.reported?.rejected ?? null,
          blocks:row?.blockCount ?? null, avg_block_size:row?.avgBlockSize ?? null,
          error:row?.error || job.error || (valid ? null : job.status),
          tool_output:row?.output || ''
        });
        run.current = null;
        save(run);
      }
      if (run.stop) break;
    }
    run.status = run.stop ? 'cancelled' : run.rows.every(r => r.ok && r.committed === run.txNumber) ? 'finished' : 'partial';
  } catch (err) {
    run.status = 'failed';
    run.error = err.message;
  } finally {
    run.ended = stamp();
    run.current = null;
    try { save(run); } finally { active = null; }
  }
}

router.post('/', (req,res) => {
  if (active || runner.listJobs().some(j=>j.status==='running')) return res.status(409).json({error:'یک آزمون در حال اجراست.'});
  const {profile, channel, contract, repeat, txNumber} = req.body;
  if (!Object.hasOwn(profiles,profile) || !Number.isInteger(repeat) || repeat<1 || repeat>10 ||
      !Number.isInteger(txNumber) || txNumber<10 || txNumber>2000 ||
      !catalog().channels.find(c=>c.channel===channel)?.contracts.some(t=>t.contract===contract && t.writable && !t.antennaDep))
    return res.status(400).json({error:'تنظیمات یا قرارداد آزمون معتبر نیست.'});
  const run = {id:randomUUID(),profile,channel,contract,repeat,txNumber,conditions:profiles[profile],
    started:stamp(),status:'running',current:null,rows:[],org:1,policy:'any',concurrency:1,
    host:{arch:os.arch(),cpus:os.cpus().length,memory_bytes:os.totalmem(),kernel:os.release(),node:process.version,
      runner_sha256:createHash('sha256').update(fs.readFileSync(require.resolve('./bench-runner'))).digest('hex'),
      checkout:git(['rev-parse','HEAD']),tracked_changes:git(['status','--short','--untracked-files=no'])}};
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  save(run);
  active=run;
  execute(run).catch(err=>console.error('Research persistence:',err.message));
  res.status(202).json({id:run.id});
});
router.post('/:id/stop',(req,res)=>{
  if (!active || active.id!==req.params.id) return res.sendStatus(409);
  active.stop=true;
  res.sendStatus(202);
});
router.get('/',(req,res)=>{
  const files=fs.existsSync(directory)?fs.readdirSync(directory):[];
  res.json(files.filter(f=>f.endsWith('.json')).map(f=>get(f.slice(0,-5))).filter(Boolean)
    .map(({id,started,status,profile,contract})=>({id,started,status,profile,contract})).sort((a,b)=>b.started.localeCompare(a.started)));
});
router.get('/:id/:format?',(req,res)=>{
  const run=get(req.params.id);
  if (!run) return res.sendStatus(404);
  if (!req.params.format) return res.json(run);
  if(req.params.format==='json') return res.attachment(run.id+'.json').json(run);
  if(req.params.format!=='csv') return res.sendStatus(404);
  const fields=['id','profile','channel','contract','txNumber','org','policy','rep','level','tool','target_tps','workers','job','start','end','ok','throughput_tps','latency_avg_ms','committed','rejected','blocks','avg_block_size','host_cpu_pct','host_min_free_bytes','error'];
  const csv=[fields.join(',')];
  for(const row of run.rows){
    const record={...run,...row};
    csv.push(fields.map(key=>'"'+String(record[key]??'').replace(/"/g,'""')+'"').join(','));
  }
  res.attachment(run.id+'.csv').type('text/csv').send('\uFEFF'+csv.join('\r\n'));
});
router.busy=()=>!!active;
module.exports=router;
