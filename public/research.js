'use strict';
const field = id => document.getElementById(id);
const api = '/api/network-ops/research';
const names = Object.fromEntries(Array.from(field('profile').options, o=>[o.value,o.text]));
const tapeProfiles = {
  tapeBurst: {label:'ظرفیت ارسال اولیه', levels:'5,20,50', hint:'هر سطح از نرخ هدف تا تعداد درخواست. دو اتصال و دو کلاینت در هر اتصال.'},
  tapeConnections: {label:'تعداد اتصال‌ها', levels:'1,2,4', hint:'۱ تا ۸ اتصال با دو کلاینت در هر اتصال. ظرفیت اولیه برابر نرخ هدف است.'},
  tapeClients: {label:'کلاینت در هر اتصال', levels:'1,2,4', hint:'۱ تا ۸ کلاینت برای هر یک از دو اتصال. ظرفیت اولیه برابر نرخ هدف است.'}
};
function tapeLabel(condition) {
  if (!condition?.connections) return '';
  return condition.connections+' اتصال × '+condition.clientsPerConn+' کلاینت · Burst '+condition.burst;
}
const descriptions = {
  payload:'اندازهٔ مجموع آرگومان‌های UTF-8 با افزایش طول شناسه یا فیلد متنی تنظیم می‌شود. مقایسه در TPS ثابت.',
  reads:'پرس‌وجوی QueryAllAssets از peer سازمان ۱. حجم پاسخ به وضعیت دفترکل وابسته است.',
  parallel:'مقایسهٔ یک هدف فعال و دو هدف هم‌زمان؛ ۱۰ TPS برای هر هدف.',
  load:'Caliper در سطوح بار انتخابی با یک worker.',
  workers:'Caliper با یک و دو worker در نرخ هدف ثابت ۱۰ TPS.',
  tools:'Caliper و Tape در نرخ درخواستی ۱۰ TPS. مسیر ارسال و نحوهٔ اعمال بار این دو ابزار متفاوت است.',
  blocks:'Tape در سطوح بار انتخابی؛ گذردهی ثبت، تعداد بلوک و میانگین تراکنش در بلوک.'
};
const labels = {running:'در حال اجرا',finished:'کامل',partial:'نتیجهٔ ناقص',failed:'خطا',cancelled:'متوقف',interrupted:'قطع‌شده'};
let channels = [], busy = false, submitting = false;
async function request(url, body) {
  const response = await fetch(url, body === undefined ? {cache:'no-store'} :
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if (!response.ok) throw Error((await response.text()).slice(0,300));
  return response;
}
function controls() {
  const network=field('scope').value==='network';
  field('planNote').hidden=!network;
  field('contract').disabled=field('channel').disabled=network;
  field('profile').querySelector('[value="parallel"]').disabled=!network;
  if(!network && field('profile').value==='parallel')field('profile').value='load';
  const profile=field('profile').value;
  const tape=tapeProfiles[profile];
  const group=field('tapeFields');
  group.hidden=group.disabled=!tape;
  if (tape && group.dataset.profile!==profile) {
    group.dataset.profile=profile;
    field('tapeAxis').textContent=tape.label+' (با کاما)';
    field('tapeLevels').value=tape.levels;
    field('tapeHint').textContent=tape.hint+' ۲ تا ۶ سطح متمایز وارد کن.';
  }
  field('sizes').disabled=field('fixedTps').disabled=profile!=='payload';
  field('fixedBytes').disabled=profile!=='load';
  field('rates').disabled=!['load','blocks','reads'].includes(field('profile').value);
  field('rateUnit').disabled=field('rates').disabled||profile==='reads';
  field('recordBytes').disabled=field('rateUnit').disabled||field('rateUnit').value!=='kbps';
  for (const id of ['channel','contract','sizes','fixedTps','fixedBytes','rates','rateUnit','recordBytes']) {
    const input=field(id);
    input.closest('label').hidden=input.disabled;
  }
  field('startResearch').disabled = !channels.length || (!network&&!field('contract').value) || busy || submitting;
}
function plan() {
  controls();
  const key=field('profile').value;
  const n=field('scope').value==='network'?channels.flatMap(c=>c.contracts).filter(t=>key==='reads'||t.writable).length:Number(Boolean(field('contract').value));
  const sweep=tapeProfiles[key];
  const levels=tapeLevels();
  const rate=Number(field('tapeRate').value);
  if (sweep) {
    const count=Number(field('tx').value);
    const burst=key==='tapeBurst';
    const valid=rate<=count && levels.length>=2 && levels.length<=6 && new Set(levels).size===levels.length &&
      levels.every(v=>Number.isInteger(v) && v>=(burst?rate:1) && v<=(burst?count:8));
    field('tapeLevels').setCustomValidity(valid?'':'سطوح یا نرخ هدف را مطابق راهنمای Tape اصلاح کن.');
  }
  const samples=n*(sweep?levels.length:key==='load'||key==='blocks'||key==='reads'?rates().length:key==='payload'?field('sizes').value.split(/[,،]/).length:2)*Number(field('repeat').value);
  const fmtCount=value=>channels.length&&Number.isFinite(value)&&value>=0?value.toLocaleString('fa-IR'):'—';
  field('numTargets').textContent=fmtCount(n);
  field('numRuns').textContent=fmtCount(samples);
  field('numTx').textContent=fmtCount(samples*Number(field('tx').value));
  field('toolName').textContent=sweep||key==='blocks'?'Tape':key==='tools'?'Caliper + Tape':'Caliper';
  const converted=field('recordBytes').disabled?'':' بار هر هدف به TPS گرد می‌شود: '+rates().map(k=>Math.round(k*1000/(8*Number((key==='load'&&field('fixedBytes').value)||field('recordBytes').value)))).join('، ')+' .';
  const description=sweep ? 'Tape با نرخ هدف '+rate+' و تغییر '+sweep.label+'.' : descriptions[key];
  field('plan').textContent=description+converted;
}
function tapeLevels(){return field('tapeLevels').value.split(/[,،]/).map(Number);}
function rates(){return field('rates').value.split(/[,،]/).map(v=>Number(v.trim()));}
function contracts(){
  const channel=channels.find(c=>c.channel===field('channel').value);
  field('contract').replaceChildren(...(channel?.contracts||[]).filter(t=>field('profile').value==='reads'||(t.writable&&!t.antennaDep)).map(t=>new Option(t.contract,t.contract)));
  plan();
}
const fmt = x => Number.isFinite(x) ? x.toLocaleString('fa-IR',{maximumFractionDigits:2}) : '—';
const mean = values => values.length ? values.reduce((s,v)=>s+v,0)/values.length : null;
let displayedRun;
function drawComparison() {
  const run=displayedRun;
  if(!run)return;
  const [channel,contract]=JSON.parse(field('chartTarget').value);
  const observations=run.rows.filter(r=>(r.channel??run.channel)===channel && (r.contract??run.contract)===contract);
  const ceiling=Math.max(1,...observations.flatMap(r=>[r.trace_send_tps||0,r.client_valid_tps||0,r.response_tps||0,r.throughput_tps||0]));
  const body=field('loadRows');body.replaceChildren();
  for(const r of observations){
    const tr=body.insertRow();
    const rate=r.response_tps??r.client_valid_tps??r.throughput_tps;
    const condition=run.conditions[r.level];
    for(const [i,x] of [r.rep,tapeLabel(condition)||r.tool,r.target_tps,r.target_arg_bytes,r.trace_send_tps,rate,r.rejected,r.p50_ms,r.p95_ms,Number.isFinite(r.committed_args_bps)?r.committed_args_bps/8000:null].entries()){
      const cell=tr.insertCell();cell.textContent=i===1?x:fmt(x);
      if((i===4||i===5)&&Number.isFinite(x)){const bar=document.createElement('meter');bar.max=ceiling;bar.value=x;bar.style.display='block';bar.style.width='100%';cell.append(bar);}
    }
  }
  ResearchFigures.research(run, channel, contract);
}
field('figureScope').onchange=drawComparison;
field('metricTopic').onchange=drawComparison;
field('figureWatts').oninput=drawComparison;
field('figureCondition').onchange=drawComparison;
field('chartTarget').onchange=drawComparison;
field('chartMetric').onchange=drawComparison;
function updateComparison(run) {
  displayedRun=run;
  field('loadCurve').hidden=!run?.rows.length;
  field('comparison').hidden=!run?.rows.length;
  if(!run?.rows.length)return;
  const targets=run.targets||[{channel:run.channel,contract:run.contract}];
  const picker=field('chartTarget'),before=picker.value;
  picker.replaceChildren(...targets.map(t=>new Option(t.channel+' / '+t.contract,JSON.stringify([t.channel,t.contract]))));
  if([...picker.options].some(o=>o.value===before))picker.value=before;
  drawComparison();
}
let summaryUrl;
function render(run) {
  updateComparison(run);
  if(summaryUrl) URL.revokeObjectURL(summaryUrl);
  field('summary').hidden=!run;
  field('status').textContent=run ? [labels[run.status],run.rows.length+' / '+(run.targets?.length||1)*run.conditions.length*run.repeat,run.current?.batch?.map(t=>t.contract).join(' + '),run.error].filter(Boolean).join(' · ') : 'هنوز آزمایشی ثبت نشده است.';
  field('stop').hidden=run?.status!=='running';
  field('stop').disabled=!!run?.stop;
  field('networkCsv').hidden=run?.profile==='reads'||!run?.waves;
  field('eventsCsv').hidden=!run?.markers?.length;
  if(run)field('eventsCsv').href=api+'/'+run.id+'/events.csv';
  field('traceCsv').hidden=!run?.rows.some(r=>r.trace_count);
  if(run)field('traceCsv').href=api+'/'+run.id+'/transactions.csv';
  for(const event of ['outage','restored']){
    field(event).hidden=run?.status!=='running';
    field(event).onclick=async()=>{try{await request(api+'/'+run.id+'/mark',{event});await refresh();}catch(e){showError(e);}};
  }
  field('readsCsv').hidden=!run?.read_check;
  if(run?.waves)field('networkCsv').href=api+'/'+run.id+'/network.csv';
  if(run?.read_check)field('readsCsv').href='/api/network-ops/runs/'+run.read_check+'/reads.csv';
  for(const format of ['json','csv']){
    field(format).hidden=!run;
    if(run)field(format).href=api+'/'+run.id+'/'+format;
  }
  field('rows').replaceChildren();
  if(!run)return;
  const summary=[['run_id','channel','contract','profile','tool','target_tps','workers','complete_samples','observed_samples','mean_success_per_s','sample_sd_tps','mean_round_latency_ms','tape_connections','tape_clients_per_connection','tape_burst']];
  run.conditions.forEach((condition,level)=>{
    for(const t of run.targets||[{channel:run.channel,contract:run.contract}]){
    const all=run.rows.filter(r=>r.level===level && (!r.channel || (r.channel===t.channel && r.contract===t.contract)));
    const rows=all.filter(r=>r.ok&&(r.responses_ok??r.committed)===run.txNumber);
    const rates=rows.map(r=>r.response_tps??r.throughput_tps).filter(Number.isFinite), avg=mean(rates);
    const sd=rates.length>1?Math.sqrt(rates.reduce((s,x)=>s+(x-avg)**2,0)/(rates.length-1)):null;
    const latency=mean(rows.map(r=>r.latency_avg_ms).filter(Number.isFinite));
    summary.push([run.id,t.channel,t.contract,run.profile,condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:null,rows.length,all.length,avg,sd,latency,condition.connections,condition.clientsPerConn,condition.burst]);
    const tr=field('rows').insertRow();
    for(const v of [t.channel+' / '+t.contract,condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:tapeLabel(condition)||'—',rows.length+' / '+all.length,fmt(avg),fmt(sd),fmt(latency)])tr.insertCell().textContent=v;
    }
  });
  const csv=summary.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  summaryUrl=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  field('summary').href=summaryUrl;
  field('summary').download=run.id+'-summary.csv';
}
let sequence=0;
async function refresh(preferred){
  const ticket=++sequence;
  const list=await (await request(api)).json();
  if(ticket!==sequence)return;
  const picker=field('historyRuns'), id=preferred||picker.value||list.find(item=>item.id===new URLSearchParams(location.search).get('paired'))?.id||list[0]?.id;
  picker.replaceChildren(...list.map(r=>new Option((r.dynamicId?'C · ':'')+names[r.profile]+' · '+(r.contract==='*'?'کل شبکه':r.contract)+' · '+new Date(r.started).toLocaleString('fa-IR'),r.id)));
  if(id)picker.value=id;
  busy=list.some(r=>r.status==='running'); controls();
  const run=id?await (await request(api+'/'+id)).json():null;
  if(ticket===sequence){render(run); compareSavedRuns(run,list); }
}
const showError=e=>field('error').textContent=e.message;
field('experiment').oninput=plan;
field('contract').onchange=plan;
const labLinks=document.querySelector('.lab-links');
function updateLabLink(){
  const current=location.hash||'#experiment';
  if(current==='#method')field('method').open=true;
  for(const a of labLinks.children) {
    if(a.hash===current)a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange',updateLabLink);
updateLabLink();
field('channel').onchange=field('profile').onchange=contracts;
field('historyRuns').onchange=()=>refresh().catch(showError);
field('experiment').onsubmit=async e=>{
  e.preventDefault(); if(submitting||busy)return;
  submitting=true; controls();field('error').textContent='';
  try {
    const r=await (await request(api,{
      tape_levels:tapeLevels(),tape_rate:Number(field('tapeRate').value),
      sizes:field('sizes').value.split(/[,،]/).map(Number),fixed_tps:Number(field('fixedTps').value),fixed_bytes:field('fixedBytes').value?Number(field('fixedBytes').value):null,scope:field('scope').value,rate_unit:field('rateUnit').value,record_bytes:Number(field('recordBytes').value),rates:field('rates').disabled?[5,10,20]:rates(),deadline_ms:Number(field('deadline').value),reports_per_second:Number(field('reports').value),profile:field('profile').value,channel:field('channel').value,contract:field('contract').value,repeat:Number(field('repeat').value),txNumber:Number(field('tx').value)})).json();
    await refresh(r.id);
    location.hash='results';
  } catch(err){showError(err);} finally{submitting=false;controls();}
};
field('stop').onclick=async()=>{
  try {await request(api+'/'+field('historyRuns').value+'/stop',{});await refresh();}catch(e){showError(e);}
};
async function poll(){try {await refresh();}catch(e){showError(e);}setTimeout(poll,5000);}
(async()=>{
  plan();
  try {channels=(await (await request('/api/bench/catalog')).json()).channels;
    field('channel').replaceChildren(...channels.map(c=>new Option(c.channel,c.channel)));
    if(channels.some(c=>c.channel==='datachannel'))field('channel').value='datachannel';
    const source=new URLSearchParams(location.search);
    const chosen=channels.find(c=>c.channel===source.get('channel'));
    if(source.get('profile')==='reads')field('profile').value='reads';
    const target=chosen?.contracts.find(t=>t.contract===source.get('contract') && (field('profile').value==='reads'||t.writable) && !t.antennaDep);
    if(target){field('scope').value='contract';field('channel').value=chosen.channel;}
    contracts();
    if(target){field('contract').value=target.contract;plan();}
  } catch(e){showError(e);}
  poll();
})();
