'use strict';
const field = id => document.getElementById(id);
const api = '/api/network-ops/research';
const names = Object.fromEntries(Array.from(field('profile').options, o=>[o.value,o.text]));
const descriptions = {
  load:'Caliper با نرخ هدف ۵، ۱۰ و ۲۰ TPS و یک worker.',
  workers:'Caliper با یک و دو worker در نرخ هدف ثابت ۱۰ TPS.',
  tools:'Caliper و Tape در نرخ درخواستی ۱۰ TPS. مسیر ارسال و نحوهٔ اعمال بار این دو ابزار متفاوت است.',
  blocks:'Tape در نرخ‌های درخواستی ۵، ۱۰ و ۲۰ TPS. تعداد و میانگین اندازهٔ بلوک‌ها در CSV می‌آید.'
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
  field('startResearch').disabled = !field('contract').value || busy || submitting;
}
function plan() {
  const key=field('profile').value;
  const samples=(key==='load'||key==='blocks'?3:2)*Number(field('repeat').value);
  field('plan').textContent=descriptions[key]+' تعداد اجرا: '+samples+'، تراکنش درخواستی: '+samples*Number(field('tx').value);
}
function contracts(){
  const channel=channels.find(c=>c.channel===field('channel').value);
  field('contract').replaceChildren(...(channel?.contracts||[]).filter(t=>t.writable&&!t.antennaDep).map(t=>new Option(t.contract,t.contract)));
  controls();
}
const fmt = x => Number.isFinite(x) ? x.toLocaleString('fa-IR',{maximumFractionDigits:2}) : '—';
const mean = values => values.length ? values.reduce((s,v)=>s+v,0)/values.length : null;
let summaryUrl;
function render(run) {
  if(summaryUrl) URL.revokeObjectURL(summaryUrl);
  field('summary').hidden=!run;
  field('status').textContent=run ? [labels[run.status],run.rows.length+' / '+run.conditions.length*run.repeat,run.error].filter(Boolean).join(' · ') : 'هنوز آزمایشی ثبت نشده است.';
  field('stop').hidden=run?.status!=='running';
  field('stop').disabled=!!run?.stop;
  for(const format of ['json','csv']){
    field(format).hidden=!run;
    if(run)field(format).href=api+'/'+run.id+'/'+format;
  }
  field('rows').replaceChildren();
  if(!run)return;
  const summary=[['run_id','channel','contract','profile','tool','target_tps','workers','complete_samples','observed_samples','mean_tps','sample_sd_tps','mean_round_latency_ms']];
  run.conditions.forEach((condition,level)=>{
    const all=run.rows.filter(r=>r.level===level);
    const rows=all.filter(r=>r.ok&&r.committed===run.txNumber);
    const rates=rows.map(r=>r.throughput_tps).filter(Number.isFinite), avg=mean(rates);
    const sd=rates.length>1?Math.sqrt(rates.reduce((s,x)=>s+(x-avg)**2,0)/(rates.length-1)):null;
    const latency=mean(rows.map(r=>r.latency_avg_ms).filter(Number.isFinite));
    summary.push([run.id,run.channel,run.contract,run.profile,condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:null,rows.length,all.length,avg,sd,latency]);
    const tr=field('rows').insertRow();
    for(const v of [condition.tool,condition.tps,condition.tool==='caliper'?condition.workers:'—',rows.length+' / '+all.length,fmt(avg),fmt(sd),fmt(latency)])tr.insertCell().textContent=v;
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
  picker.replaceChildren(...list.map(r=>new Option(names[r.profile]+' · '+r.contract+' · '+new Date(r.started).toLocaleString('fa-IR'),r.id)));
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
    const r=await (await request(api,{profile:field('profile').value,channel:field('channel').value,contract:field('contract').value,repeat:Number(field('repeat').value),txNumber:Number(field('tx').value)})).json();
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
    contracts();
  } catch(e){showError(e);}
  poll();
})();
