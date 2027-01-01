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
const tapeAxes = {tapeBurst:'burst', tapeConnections:'connections', tapeClients:'clientsPerConn'};
const profiles = {
  payload: [],
  reads: [],
  load: [5, 10, 20].map(tps => ({ tool: 'caliper', tps, workers: 1 })),
  workers: [1, 2].map(workers => ({ tool: 'caliper', tps: 10, workers })),
  tools: ['caliper', 'tape'].map(tool => ({ tool, tps: 10, workers: 1 })),
  blocks: [5, 10, 20].map(tps => ({ tool: 'tape', tps, workers: 1 })),
};
profiles.parallel = [1,2].map(width=>({tool:'caliper',tps:10,workers:1,width}));
const {metrics} = require('./research-metrics');
const causes=require('./rejection-causes');
const fabricCpu=require('./research-cpu');
const {startCounter}=require('./research-energy');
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
function swapUsed() {
  try {
    const info=fs.readFileSync('/proc/meminfo','utf8');
    return (Number(info.match(/^SwapTotal:\s+(\d+)/m)[1])-Number(info.match(/^SwapFree:\s+(\d+)/m)[1]))*1024;
  } catch { return null; }
}
async function measureWave(run, condition, rep, level, width, offset, groups) {
  const batch=run.targets.slice(offset, offset+width);
  const routing=run.distribution?.();
  if(routing){
    routing.shares=require('./org-load').allocate(routing.counts,run.txNumber,run.waves.length);
    run.orgTotals??={planned:Array(8).fill(0),caliperAttempts:Array(8).fill(0),tapeReported:Array(8).fill(0),missing:0};
    Object.assign(run.orgTotals,{latest:routing,waves:run.waves.length+1});
    routing.shares.forEach((n,i)=>run.orgTotals.planned[i]+=n*batch.length);
  }
  const before=fabricCpu.sample(groups);
  const cpuStart = cpuTotals();
  let minFreeBytes = os.freemem();
  let peakSwap=swapUsed();
  const energy=startCounter(process.env.RESEARCH_ENERGY_COUNTER_UJ);
  const job = runner.startJob({...condition,routing, policyKey:run.policyKey, policyKeys:condition.tool==='caliper'?run.policyKeys:undefined, repeat:1, concurrency:width, org:1, policy:'any',
    keyPrefix:'r' + run.id + '-' + rep + '-' + level + '-' + offset, txNumber:run.txNumber,
    selection:{mode:'targets',targets:batch,includeAntennaDep:true,includeReadOnly:condition.queryOnly===true}}, true);
  run.current = {job:job.id, level, rep, batch};
  save(run);
  function sampleResources(){
    energy?.sample();
    const swap=swapUsed();
    if(swap!=null)peakSwap=Math.max(peakSwap??0,swap);
    minFreeBytes = Math.min(minFreeBytes, os.freemem());
  }
  // Keep the 500 ms resource sampling interval without delaying the next wave.
  if(job.completion){
    const timer=setInterval(sampleResources,500);
    try{await job.completion}finally{clearInterval(timer)}
    sampleResources();
  }else while(job.status==='running'){
    await new Promise(resolve=>setTimeout(resolve,500));sampleResources();
  }
  const joules=energy?.finish() ?? null;
  const cpuEnd = cpuTotals();
  const ticks = cpuEnd.total - cpuStart.total;
  const after=fabricCpu.sample(groups);
  const sumCommitted=job.results.reduce((n,r)=>n+(r.reported?.committed??0),0);
  const wallSeconds=(Date.parse(job.finishedAt)-Date.parse(job.startedAt))/1000;
  const allCounts=job.results.length===batch.length && job.results.every(r=>Number.isFinite(r.reported?.committed));
  run.waves.push({rep,level,routing,job:job.id,targets:batch,wall_s:wallSeconds,energy_counter_j:joules,
    committed:allCounts?sumCommitted:null,
    peer_cpu_ms:allCounts?fabricCpu.cost(before,after,1,'peer',8):null,
    orderer_cpu_ms:allCounts?fabricCpu.cost(before,after,1,'orderer',3):null,
    cpu_busy_ms:ticks-(cpuEnd.idle-cpuStart.idle)});
  for(const target of batch){
    const row=job.results.find(r=>r.channel===target.channel && r.contract===target.contract);
    const measured = condition.tool==='caliper' && runner.RUN_DIR ? metrics(path.join(runner.RUN_DIR,job.id,target.channel+'-'+target.contract),
      condition.workers,row?.reported?.committed,row?.reported?.rejected,run.deadline_ms) : {};

    const routed={};
    let verified=true;
    if(routing){
      const cal=condition.tool==='caliper';
      const observed=cal?measured.orgAttempts:routing.shares.map((n,i)=>n?(row?.parts?.find(p=>p.org===i+1)?.reported??null):0);
      const totals=run.orgTotals[cal?'caliperAttempts':'tapeReported'];
      verified=routing.shares.every((n,i)=>observed?.[i]===n);
      if(!observed||observed.includes(null))run.orgTotals.missing++;
      observed?.forEach((n,i)=>{if(n!=null)totals[i]+=n;});
      Object.assign(routed,{org:'population',org_planned:routing.shares.join('|'),
        org_devices:routing.counts.join('|'),org_estimated:routing.estimated,
        org_caliper_attempts:cal?observed?.join('|'):undefined,
        org_tape_reported:cal?undefined:observed.join('|'),org_verified:verified,tapeParts:row?.parts});
    }
    const valid = job.status === 'finished' && !!row?.ok && verified;
    run.rows.push({
      policyMode:target.contract==='UpdatePolicy'&&!condition.queryOnly&&run.policyKey?
        (condition.tool==='caliper'?run.policyMode||'shared':'shared'):undefined,
      ...target,...measured,...row?.peerBlocks,...routed,causes:row?.causes??null,
      tape_connections:condition.connections ?? null,
      tape_clients_per_connection:condition.clientsPerConn ?? null,
      tape_burst:condition.burst ?? null,
      operation:condition.queryOnly?'query':'write', target_arg_bytes:condition.argBytes??null,
      energy_counter_j:batch.length===1?joules:null,
      configured_arg_bytes:row?.configuredArgBytes??null,
      tape_configured_bps:valid && Number.isFinite(row.configuredArgBytes) && Number.isFinite(row.reported?.throughput)
        ? row.configuredArgBytes*8*row.reported.throughput : null,
      tool_duration_s:row?.durationSec??null,
      host_peak_swap_bytes:peakSwap, host_peak_used_bytes:os.totalmem()-minFreeBytes,
      response_tps:condition.queryOnly?row?.reported?.throughput:null,
      responses_ok:condition.queryOnly?row?.reported?.committed:null,
      ...(condition.queryOnly?{client_valid_tps:null,committed_args_bps:null}:{}), requested_kbps:condition.requested_kbps??null, measured_send_tps:row?.reported?.sendRate ?? null, rep, level, tool:condition.tool, target_tps:condition.tps,
      workers:condition.tool === 'caliper' ? condition.workers : null,
      job:job.id, jobStatus:job.status, start:job.startedAt, end:job.finishedAt, ok:valid,
      throughput_tps:condition.queryOnly?null:row?.reported?.throughput ?? null, latency_avg_ms:valid && row.latencyReported ? row.latencyAvg : null,
      host_cpu_pct:ticks > 0 ? 100 * (1 - (cpuEnd.idle - cpuStart.idle) / ticks) : null,
      host_min_free_bytes:minFreeBytes, committed:condition.queryOnly?null:row?.reported?.committed ?? null, rejected:row?.reported?.rejected ?? null,
      blocks:row?.blockCount ?? null, avg_block_size:row?.avgBlockSize ?? null,
      error:row?.error || job.error || (!verified?'Organization counts incomplete':valid ? null : job.status),
      tool_output:run.scope==='network' ? undefined : row?.output || ''
    });
  }
  run.current = null;
  save(run);
}

async function execute(run) {
  try {
    const groups=fabricCpu.observeFabric();
    if(run.setupOnlyPolicy){
      const client=require('./dynamic-c').gatewayClient();
      try{
        run.policyKeys=await require('./policy-keys').seed(client,run,run.policyKey,run.txNumber,()=>save(run));
      }finally{await client.close()}
      run.started=stamp();save(run);
    }
    for (let rep = 1; rep <= run.repeat; rep++) {
      // Rotate the first condition to distribute startup and ledger growth across levels.
      for (let i = 0; i < run.conditions.length; i++) {
        if (run.stop) break;
        const level = (i + rep - 1) % run.conditions.length;
        const condition = run.conditions[level];
        const width=condition.width || 1;
        for(let offset=0; offset<run.targets.length && !run.stop; offset+=width) {
          if(run.beforeWave){await run.beforeWave();if(run.stop)break;}
          await measureWave(run, condition, rep, level, width, offset, groups);
        }
      }
      if (run.stop) break;
    }
    run.quality=require('./execution-quality').summarize(run.rows,run.txNumber,run.targets.length*run.conditions.length*run.repeat,!!run.distribution);
    run.status=run.stop?'cancelled':run.quality.complete?'finished':'partial';
  } catch (err) {
    run.status = 'failed';
    run.error = err.message;
  } finally {
    run.ended = stamp();
    run.current = null;
    try { save(run); } finally { active = null; }
  }
}

function prepare(body,readCheck,preview=false){
  const {profile, channel, contract, repeat, txNumber} = body;
  const network=body.scope==='network';
  const deadline=Number(body.deadline_ms??1000), reports=Number(body.reports_per_second??1);
  const byData=body.rate_unit==='kbps' && ['load','blocks'].includes(profile);
  const levels=body.rates ?? [5,10,20];
  const nominal=Number((profile==='load'?body.fixed_bytes:null)??body.record_bytes??128);
  if(!Array.isArray(levels)||levels.some(v=>!Number.isFinite(v)||v<=0)||
      !Number.isInteger(nominal)||nominal<1||nominal>1048576)
    throw Error('نرخ داده یا اندازهٔ رکورد معتبر نیست.');
  const requestedRates=byData?levels.map(kbps=>Math.round(kbps*1000/(8*nominal))):levels;
  if(!Array.isArray(requestedRates)||requestedRates.length<1||requestedRates.length>6||
    requestedRates.some(x=>!Number.isInteger(x)||x<1||x>5000)||new Set(requestedRates).size!==requestedRates.length||
    !Number.isFinite(deadline)||deadline<=0||!Number.isFinite(reports)||reports<=0)
    throw Error('مقادیر نرخ یا مهلت نامعتبر است.');
  const channels=catalog().channels;
  const groups=channels.map(c=>c.contracts.filter(t=>profile==='reads'||t.writable).map(t=>({channel:c.channel,contract:t.contract})));
  const targets=[];
  for(let i=0;i<Math.max(...groups.map(g=>g.length));i++)for(const g of groups)if(g[i])targets.push(g[i]);
  const tapeSweep = Object.hasOwn(tapeAxes, profile);
  if ((!tapeSweep && !Object.hasOwn(profiles,profile)) || !Number.isInteger(repeat) || repeat<1 || repeat>10 ||
      !Number.isInteger(txNumber) || txNumber<10 || txNumber>2000 ||
      (profile==='parallel' && !network) || (!network && !targets.some(t=>t.channel===channel && t.contract===contract)))
    throw Error('تنظیمات یا قرارداد آزمون معتبر نیست.');
  const sizes=body.sizes??[128,256,512];
  const fixed=Number(body.fixed_tps??10);
  const fixedBytes=body.fixed_bytes??null;
  const validSize=n=>Number.isInteger(n)&&n>=128&&n<=4096;
  if ((profile==='payload' && (!Array.isArray(sizes)||!sizes.length||sizes.length>6||
       sizes.some(n=>!validSize(n))||new Set(sizes).size!==sizes.length||!Number.isInteger(fixed)||fixed<1||fixed>5000)) ||
       (profile==='load' && fixedBytes!==null&&!validSize(fixedBytes)))
    throw Error('اندازهٔ آرگومان باید بین ۱۲۸ تا ۴۰۹۶ بایت باشد.');
  let sweep;
  if (tapeSweep) {
    const axis = tapeAxes[profile];
    const values = body.tape_levels;
    const rate = body.tape_rate;
    const burst = axis === 'burst';
    const limit = burst ? txNumber : 8;
    if (!Number.isInteger(rate) || rate < 1 || rate > Math.min(100,txNumber) ||
        !Array.isArray(values) || values.length < 2 || values.length > 6 ||
        new Set(values).size !== values.length ||
        values.some(v=>!Number.isInteger(v) || v < (burst ? rate : 1) || v > limit)) {
      throw Error('نرخ Tape باید ۱ تا ۱۰۰ و حداکثر برابر شمار درخواست باشد. ۲ تا ۶ سطح صحیح متمایز وارد کنید. اتصال و کلاینت از ۱ تا ۸ و Burst از نرخ تا شمار درخواست مجاز است.');
    }
    sweep = values.map(value=>({
      tool:'tape', tps:rate, connections:2, clientsPerConn:2, burst:rate, [axis]:value
    }));
  }
  const conditions=sweep || (profile==='reads'?requestedRates.map(tps=>({tool:'caliper',tps,workers:1,queryOnly:true})):
    profile==='payload'?sizes.map(argBytes=>({tool:'caliper',tps:fixed,workers:1,argBytes})):
    ['load','blocks'].includes(profile)?requestedRates.map((tps,i)=>({...profiles[profile][0],tps,argBytes:profile==='load'?fixedBytes:null,requested_kbps:byData?levels[i]:null})):profiles[profile]);
  const run = {id:randomUUID(),profile,scope:network?'network':'contract',
    targets:network?targets:[{channel,contract}], channel:network?'*':channel,contract:network?'*':contract,
    nominal_record_bytes:byData?nominal:null,read_check:network?readCheck:null,deadline_ms:deadline,reports_per_second:reports,waves:[],markers:[],
    repeat,txNumber,conditions,
    started:stamp(),status:'running',current:null,rows:[],org:1,policy:'any',concurrency:1,
    host:preview?null:{energy_counter_source:process.env.RESEARCH_ENERGY_COUNTER_UJ || null,arch:os.arch(),cpus:os.cpus().length,memory_bytes:os.totalmem(),kernel:os.release(),node:process.version,
      measurement_sha256:['bench-runner','research','research-workload','research-metrics','rejection-causes','research-energy','org-load'].reduce((hash,file)=>hash.update(fs.readFileSync(require.resolve('./'+file))),createHash('sha256')).digest('hex'),
      runner_sha256:createHash('sha256').update(fs.readFileSync(require.resolve('./bench-runner'))).digest('hex'),
      checkout:git(['rev-parse','HEAD']),tracked_changes:git(['status','--short','--untracked-files=no'])}};
  return run;
}
function launch(run){
  if(active)throw Error('آزمون دیگری در حال اجراست.');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  save(run);
  active=run;
  return execute(run);
}
router.paired={prepare,launch};
router.post('/', (req,res) => {
  if (active || runner.listJobs().some(j=>j.status==='running')) return res.status(409).json({error:'یک آزمون در حال اجراست.'});
  let run;
  try{run=prepare(req.body,req.readCheck);}
  catch(e){return res.status(400).json({error:e.message});}
  launch(run).catch(console.error);
  res.status(202).json({id:run.id});
});
router.post('/:id/mark',(req,res)=>{
  if(!active || active.id!==req.params.id)return res.sendStatus(409);
  if(!['outage','restored'].includes(req.body.event))return res.sendStatus(400);
  active.markers.push({event:req.body.event,time:stamp(),job:active.current?.job});
  save(active);res.sendStatus(202);
});
router.post('/:id/stop',(req,res)=>{
  if (!active || active.id!==req.params.id) return res.sendStatus(409);
  active.stop=true;
  res.sendStatus(202);
});
router.get('/',(req,res)=>{
  const files=fs.existsSync(directory)?fs.readdirSync(directory):[];
  if(req.query.channel){
    const points=[];
    for(const file of files.filter(f=>f.endsWith('.json'))){
      const run=get(file.slice(0,-5));
      if(!run)continue;
      for(const row of run.rows){
        if((row.channel??run.channel)!==req.query.channel || (req.query.contract && (row.contract??run.contract)!==req.query.contract))continue;
        points.push({contract:row.contract??run.contract,id:run.id,started:row.end||run.started,profile:run.profile,tool:row.tool,
          workers:row.workers,width:run.conditions[row.level]?.width||1,rep:row.rep,tps:row.target_tps,bytes:row.target_arg_bytes??null,
          rate:row.response_tps??row.throughput_tps,p95:row.p95_ms,ok:row.ok && (row.responses_ok??row.committed)===run.txNumber,operation:row.operation||'write',
          count:row.responses_ok??row.committed,rejected:row.rejected});
      }
    }
    return res.json(points.sort((a,b)=>b.started.localeCompare(a.started)).slice(0,100));
  }
  res.json(files.filter(f=>f.endsWith('.json')).map(f=>get(f.slice(0,-5))).filter(Boolean)
    .map(({id,started,status,profile,contract,dynamicId})=>({id,started,status,profile,contract,dynamicId})).sort((a,b)=>b.started.localeCompare(a.started)));
});
router.get('/:id/:format?',async (req,res,next)=>{
  try {
  const run=get(req.params.id);
  if (!run) return res.sendStatus(404);
  if (!req.params.format) return res.json(run);
  if(req.params.format==='events.csv'){
    const lines=['event,user_mark_utc,job,verified_responses_before_and_after,last_before_ms,first_after_ms,gap_ms,mark_to_next_response_ms'];
    for(const marker of run.markers||[]){
      const at=Date.parse(marker.time);
      let before=null,after=null;
      for(const row of run.rows.filter(r=>r.job===marker.job && r.rejected===0 && Number.isFinite(r.client_valid_tps))){
        for(let i=0;i<row.workers;i++){
          const file=path.join(runner.RUN_DIR,row.job,row.channel+'-'+row.contract,'trace-'+i+'.json');
          for(const [,end] of JSON.parse(await fs.promises.readFile(file,'utf8'))){
            if(end<=at)before=Math.max(before??end,end);
            if(end>=at)after=Math.min(after??end,end);
          }
        }
      }
      const covered=before!=null && after!=null;
      lines.push([marker.event,marker.time,marker.job,covered,before,after,covered?after-before:null,covered?after-at:null].join(','));
    }
    return res.attachment(run.id+'-events.csv').type('text/csv').send(lines.join('\r\n'));
  }
  if(req.params.format==='transactions.csv'){
    res.attachment(run.id+'-transactions.csv').type('text/csv');
    res.write('job,channel,contract,repeat,level,worker,submit_epoch_ms,response_epoch_ms,latency_ms,argument_bytes,within_deadline,round_all_valid,operation,request_success,invoker_org\r\n');
    for(const row of run.rows.filter(r=>r.trace_count)){
      for(let i=0;i<row.workers;i++){
        if(res.destroyed)return;
        const file=path.join(runner.RUN_DIR,row.job,row.channel+'-'+row.contract,'trace-'+i+'.json');
        const samples=JSON.parse(await fs.promises.readFile(file,'utf8'));
        for(const [start,end,bytes,success,org] of samples){
          const values=[row.job,row.channel,row.contract,row.rep,row.level,i,start,end,end-start,bytes,
            end-start<=run.deadline_ms,row.operation==='query'?row.responses_ok===row.trace_count && row.rejected===0:row.rejected===0 && row.committed===row.trace_count,row.operation||'write',success??(row.rejected===0 && (row.responses_ok??row.committed)===row.trace_count?true:null),org??(run.org===1?1:null)];
          if(!res.write(values.join(',')+'\r\n')){
            if(res.destroyed)return;
            await new Promise(resolve=>{
              const done=()=>{res.off('close',done);res.off('drain',done);resolve();};
              res.once('close',done);res.once('drain',done);
            });
            if(res.destroyed)return;
          }
        }
      }
    }
    return res.end();
  }
  if(req.params.format==='network.csv'){
    if(run.profile==='reads')return res.sendStatus(404);
    const componentCost=(waves,key,n)=>n>0 && waves.every(w=>Number.isFinite(w[key]))?waves.reduce((a,w)=>a+w[key],0)/n:null;
    const lines=['rep,level,tool,target_tps_per_contract,planned_width,observed_targets,complete_targets,committed,elapsed_job_s,end_to_end_tps,client_window_tps,committed_args_bps,host_cpu_ms_per_commit,peers_cpu_ms_per_commit,orderers_cpu_ms_per_commit,modeled_users,tape_connections,tape_clients_per_connection,tape_burst'];
    for(let rep=1;rep<=run.repeat;rep++)run.conditions.forEach((c,level)=>{
      const waves=(run.waves||[]).filter(w=>w.rep===rep && w.level===level);
      if(!waves.length)return;
      const rows=run.rows.filter(r=>r.rep===rep&&r.level===level);
      const known=waves.every(w=>Number.isFinite(w.committed));
      const n=known?waves.reduce((a,w)=>a+w.committed,0):null;
      const elapsed=waves.reduce((a,w)=>a+w.wall_s,0);
      const complete=rows.filter(r=>r.ok&&r.committed===run.txNumber).length;
      const traced=rows.every(r=>Number.isFinite(r.committed_args_bps));
      let window=0;
      if(traced)for(const w of waves){
        const waveRows=rows.filter(r=>r.job===w.job);
        window+=(Math.max(...waveRows.map(r=>r.last_response_ms))-Math.min(...waveRows.map(r=>r.first_submit_ms)))/1000;
      }
      const tps=window>0 && known?n/window:null;
      const meets=traced && rows.every(r=>r.within_deadline===run.txNumber) && complete===run.targets.length;
      lines.push([rep,level,c.tool,c.tps,c.width||1,rows.length,complete,n,elapsed,known&&elapsed>0?n/elapsed:null,tps,
        window>0?rows.reduce((a,r)=>a+r.committed_args_bps*(r.last_response_ms-r.first_submit_ms)/1000,0)/window:null,
        n>0?waves.reduce((a,w)=>a+w.cpu_busy_ms,0)/n:null,componentCost(waves,'peer_cpu_ms',n),componentCost(waves,'orderer_cpu_ms',n),meets && tps!=null?Math.floor(tps/run.reports_per_second):null,
        c.connections,c.clientsPerConn,c.burst].join(','));
    });
    return res.attachment(run.id+'-network.csv').type('text/csv').send(lines.join('\r\n'));
  }
  if(req.params.format==='json') return res.attachment(run.id+'.json').json(run);
  if(req.params.format!=='csv') return res.sendStatus(404);
  const fields=['id','profile','channel','contract','txNumber','org','policy','rep','level','tool','target_tps','workers','job','start','end','ok','throughput_tps','latency_avg_ms','committed','rejected','blocks','avg_block_size','requested_kbps','nominal_record_bytes','measured_send_tps','client_valid_tps','args_bytes','offered_args_bps','committed_args_bps','trace_count','first_submit_ms','last_response_ms','p50_ms','p95_ms','p99_ms','within_deadline','deadline_ms','max_response_gap_ms','host_cpu_pct','host_min_free_bytes','host_peak_used_bytes','host_peak_swap_bytes','trace_send_tps','target_arg_bytes','last_submit_ms','operation','response_tps','responses_ok','configured_arg_bytes','tape_configured_bps','tool_duration_s','energy_counter_j','error',
    'tape_connections','tape_clients_per_connection','tape_burst','peer_block_count','peer_block_min_tx',
    'peer_block_max_tx','peer_block_p95_tx','peer_gap_count','peer_gap_mean_ms','org_devices','org_estimated','org_planned','org_caliper_attempts','org_tape_reported','org_verified',...Object.keys(causes.fields())];
  const csv=[fields.join(',')];
  for(const row of run.rows){
    const record={...run,...row,...causes.fields(row.causes)};
    csv.push(fields.map(key=>'"'+String(record[key]??'').replace(/"/g,'""')+'"').join(','));
  }
  res.attachment(run.id+'.csv').type('text/csv').send('\uFEFF'+csv.join('\r\n'));
  } catch(err){next(err);}
});
router.busy=()=>!!active;
module.exports=router;
