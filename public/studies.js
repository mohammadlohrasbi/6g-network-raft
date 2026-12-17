'use strict';
(()=>{
  const el=id=>document.getElementById(id),api='/api/network-ops/studies',kind=el('studyKind'),history=el('studyHistory');
  const help={freshness:'گزارش ۲۵۶ بایتی با یک کلید ثابت از سایت ۱ تا ۲؛ خواندن هم‌زمان از سازمان ۲.',
    spread:'هر شناسهٔ تراکنش جداگانه از هشت همتا استعلام می‌شود؛ فاصلهٔ بازبینی ۲۰۰ ms است.',
    hotspot:'توان فعلی هر آنتن دوباره ثبت می‌شود تا کلید مشترک خوانده و نوشته شود؛ توزیع یکنواخت و تمرکز ۸۰٪.',
    interference:'نرخ پایش ثابت؛ بار ممیزی در سه سطح صفر، برابر و دو برابر نرخ پایش.',
    growth:'سه مرحله افزودن رکورد ممیزی. در هر مرحله یک کلید و کل مجموعه با نرخ هدف یکسان خوانده می‌شوند.',
    raft:'خط پایه، توقف موقت یک گره و بازیابی با ارسال مستقیم به گره دیگر. آزمون با یک درخواست در ثانیه اجرا می‌شود.'};
  function configure(){
    el('studyPlan').textContent=help[kind.value];el('studyRate').disabled=['raft','spread'].includes(kind.value);
    el('studyCount').disabled=kind.value==='raft';el('deadlineField').hidden=kind.value!=='freshness';
    el('roleField').hidden=el('faultField').hidden=kind.value!=='raft';el('allowFault').checked=false;
  }
  kind.onchange=configure;configure();
  async function request(path='',body){
    const res=await fetch(api+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
    if(!res.ok)throw Error(res.status===409?'آزمایش یا عملیات دیگری در حال اجراست.':'درخواست پذیرفته نشد ('+res.status+')');
    return res;
  }
  let stats=[], selectedStudy;
  function draw(){
    const metric=el('studyMetric').value;
    const rows=stats.filter(r=>r.metric===metric);
    ResearchFigures.figure(el('studyChart'), {
      title:metric, unit:rows[0]?.unit || '', subtitle:selectedStudy.kind,
      id:selectedStudy.id, key:metric, status:selectedStudy.status,
      points:rows.map(r=>({label:r.group,value:r.value}))
    });
  }
  el('studyMetric').onchange=draw;
  let seq=0;
  async function refresh(preferred){
    const token=++seq,list=await (await request()).json();if(token!==seq)return;
    const id=preferred||history.value||list.find(item=>item.id===new URLSearchParams(location.search).get('paired'))?.id||list[0]?.id;
    history.replaceChildren(...list.map(r=>new Option((r.dynamicId?'C · ':'')+kind.querySelector('[value="'+r.kind+'"]').textContent+' · '+new Date(r.started).toLocaleString('fa-IR'),r.id)));
    el('studyForm').querySelector('button').disabled=list.some(r=>r.status==='running');
    if(!id)return;history.value=id;const r=await (await request('/'+id)).json();if(token!==seq)return;
    el('studyStatus').textContent=[r.status,r.rows.length+' مشاهده',r.error].filter(Boolean).join(' · ');
    el('stopStudy').hidden=r.status!=='running';el('stopStudy').disabled=!!r.stop;
    for(const [link,format] of [['studyRaw','csv'],['studyStats','summary.csv'],['studyJson','json']]){
      el(link).hidden=false;el(link).href=api+'/'+id+'/'+format;
    }
    selectedStudy=r;stats=r.summary;const picker=el('studyMetric'),prev=picker.value,metrics=[...new Set(stats.map(r=>r.metric))];
    picker.replaceChildren(...metrics.map(m=>new Option(m,m)));
    const defaultMetric={freshness:'age_ms_p95',spread:'submit_to_observation_p95',hotspot:'mvcc_conflict_pct',interference:'latency_ms_p95',growth:'latency_ms_p95',raft:'successful_per_second'};
    if(metrics.includes(prev))picker.value=prev;else if(metrics.includes(defaultMetric[r.kind]))picker.value=defaultMetric[r.kind];draw();
    const table=el('studyBody');table.replaceChildren();
    for(const row of r.summary){const tr=table.insertRow();for(const v of [row.group,row.metric,row.value.toLocaleString('fa-IR',{maximumFractionDigits:3}),row.unit])tr.insertCell().textContent=v;}
  }
  const error=e=>el('studyStatus').textContent=e.message;
  el('studyForm').onsubmit=async e=>{
    e.preventDefault();if(kind.value==='raft'&&!el('allowFault').checked){error(Error('تأیید توقف orderer لازم است.'));return;}
    try{const r=await (await request('',{kind:kind.value,count:+el('studyCount').value,tps:+el('studyRate').value,
      deadline_ms:+el('studyDeadline').value,role:el('studyRole').value,confirm:el('allowFault').checked})).json();
      el('allowFault').checked=false;await refresh(r.id);
    }catch(e){error(e);}
  };
  history.onchange=()=>refresh().catch(error);
  el('stopStudy').onclick=()=>request('/'+history.value+'/stop',{}).then(()=>refresh()).catch(error);
  async function poll(){try{await refresh();}catch(e){error(e);}setTimeout(poll,7000);}poll();
})();
