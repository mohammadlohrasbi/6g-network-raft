'use strict';
const field = id => document.getElementById(id);
const api = '/api/network-ops/research';
const names = Object.fromEntries(Array.from(field('profile').options, o=>[o.value,o.text]));
const descriptions = {
  parallel:'مقایسهٔ یک هدف فعال و دو هدف هم‌زمان؛ ۱۰ TPS برای هر هدف.',
  load:'Caliper در سطوح بار انتخابی با یک worker.',
  workers:'Caliper با یک و دو worker در نرخ هدف ثابت ۱۰ TPS.',
  tools:'Caliper و Tape در نرخ درخواستی ۱۰ TPS. مسیر ارسال و نحوهٔ اعمال بار این دو ابزار متفاوت است.',
  blocks:'Tape در سطوح بار انتخابی. تعداد و میانگین اندازهٔ بلوک‌ها در CSV می‌آید.'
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
  field('contract').disabled=field('channel').disabled=network;
  field('profile').querySelector('[value="parallel"]').disabled=!network;
  if(!network && field('profile').value==='parallel')field('profile').value='load';
  field('rates').disabled=!['load','blocks'].includes(field('profile').value);
  field('rateUnit').disabled=field('rates').disabled;
  field('recordBytes').disabled=field('rates').disabled||field('rateUnit').value!=='kbps';
  field('startResearch').disabled = !channels.length || (!network&&!field('contract').value) || busy || submitting;
}
function plan() {
  controls();
  const key=field('profile').value;
  const n=field('scope').value==='network'?channels.flatMap(c=>c.contracts).filter(t=>t.writable).length:1;
  const samples=n*(key==='load'||key==='blocks'?rates().length:2)*Number(field('repeat').value);
  const converted=field('recordBytes').disabled?'':' بار هر هدف به TPS گرد می‌شود: '+rates().map(k=>Math.round(k*1000/(8*Number(field('recordBytes').value)))).join('، ')+' .';
  field('plan').textContent=descriptions[key]+converted+' تعداد اجرا: '+samples+'، تراکنش درخواستی: '+samples*Number(field('tx').value);
}
function rates(){return field('rates').value.split(/[,،]/).map(v=>Number(v.trim()));}
function contracts(){
  const channel=channels.find(c=>c.channel===field('channel').value);
  field('contract').replaceChildren(...(channel?.contracts||[]).filter(t=>t.writable&&!t.antennaDep).map(t=>new Option(t.contract,t.contract)));
  plan();
}
const fmt = x => Number.isFinite(x) ? x.toLocaleString('fa-IR',{maximumFractionDigits:2}) : '—';
const mean = values => values.length ? values.reduce((s,v)=>s+v,0)/values.length : null;
let displayedRun;
function drawComparison() {
  const run=displayedRun;
  if(!run)return;
  const [channel,contract]=JSON.parse(field('chartTarget').value);
  const metric=field('chartMetric').value;
  const series=run.conditions.map((c,level)=>{
    const observed=run.rows.filter(r=>r.level===level && (r.channel||run.channel)===channel &&
      (r.contract||run.contract)===contract && r.ok && r.committed===run.txNumber && Number.isFinite(r[metric]));
    return {label:[c.tool,c.tps+' TPS',c.tool==='caliper'?'W'+c.workers:'',c.width?'×'+c.width:''].filter(Boolean).join(' · '),
      value:mean(observed.map(r=>r[metric])), n:observed.length};
  });
  const max=Math.max(0,...series.map(v=>v.value||0));
  field('comparisonBars').replaceChildren(...series.map(v=>{
    const line=document.createElement('div'),label=document.createElement('bdi'),track=document.createElement('span'),
      bar=document.createElement('i'),value=document.createElement('bdi');
    label.dir='ltr';label.textContent=v.label;
    value.textContent=v.value==null?'بدون داده':fmt(v.value)+' (n='+v.n+')';
    bar.style.width=(max>0 && v.value!=null?100*v.value/max:0)+'%';
    track.append(bar);line.append(label,track,value);return line;
  }));
}
field('chartTarget').onchange=drawComparison;
field('chartMetric').onchange=drawComparison;
function updateComparison(run) {
  displayedRun=run;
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
  field('networkCsv').hidden=!run?.waves;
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
  const summary=[['run_id','channel','contract','profile','tool','target_tps','workers','complete_samples','observed_samples','mean_tps','sample_sd_tps','mean_round_latency_ms']];
  run.conditions.forEach((condition,level)=>{
    for(const t of run.targets||[{channel:run.channel,contract:run.contract}]){
    const all=run.rows.filter(r=>r.level===level && (!r.channel || (r.channel===t.channel && r.contract===t.contract)));
    const rows=all.filter(r=>r.ok&&r.committed===run.txNumber);
    const rates=rows.map(r=>r.throughput_tps).filter(Number.isFinite), avg=mean(rates);
    const sd=rates.length>1?Math.sqrt(rates.reduce((s,x)=>s+(x-avg)**2,0)/(rates.length-1)):null;
    const latency=mean(rows.map(r=>r.latency_avg_ms).filter(Number.isFinite));
    summary.push([run.id,t.channel,t.contract,run.profile,condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:null,rows.length,all.length,avg,sd,latency]);
    const tr=field('rows').insertRow();
    for(const v of [t.channel+' / '+t.contract,condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:'—',rows.length+' / '+all.length,fmt(avg),fmt(sd),fmt(latency)])tr.insertCell().textContent=v;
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
  const picker=field('historyRuns'), id=preferred||picker.value||list[0]?.id;
  picker.replaceChildren(...list.map(r=>new Option(names[r.profile]+' · '+(r.contract==='*'?'کل شبکه':r.contract)+' · '+new Date(r.started).toLocaleString('fa-IR'),r.id)));
  if(id)picker.value=id;
  busy=list.some(r=>r.status==='running'); controls();
  const run=id?await (await request(api+'/'+id)).json():null;
  if(ticket===sequence)render(run);
}
const showError=e=>field('error').textContent=e.message;
field('experiment').oninput=plan;
field('channel').onchange=contracts;
field('historyRuns').onchange=()=>refresh().catch(showError);
field('experiment').onsubmit=async e=>{
  e.preventDefault(); if(submitting||busy)return;
  submitting=true; controls();field('error').textContent='';
  try {
    const r=await (await request(api,{scope:field('scope').value,rate_unit:field('rateUnit').value,record_bytes:Number(field('recordBytes').value),rates:field('rates').disabled?[5,10,20]:rates(),deadline_ms:Number(field('deadline').value),reports_per_second:Number(field('reports').value),profile:field('profile').value,channel:field('channel').value,contract:field('contract').value,repeat:Number(field('repeat').value),txNumber:Number(field('tx').value)})).json();
    await refresh(r.id);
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
    const target=chosen?.contracts.find(t=>t.contract===source.get('contract') && t.writable && !t.antennaDep);
    if(target){field('scope').value='contract';field('channel').value=chosen.channel;}
    contracts();
    if(target){field('contract').value=target.contract;plan();}
  } catch(e){showError(e);}
  poll();
})();
