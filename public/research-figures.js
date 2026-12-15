'use strict';
// Keep exported SVG self-contained so editors and the PNG rasterizer agree.
const ResearchFigures = (() => {
  const ns = 'http://www.w3.org/2000/svg';
  const finite = Number.isFinite;
  const el = id => document.getElementById(id);
  const format = new Intl.NumberFormat('en', {maximumFractionDigits: 2});
  const metrics = [
    ['response_tps','نرخ پاسخ خواندن','Query response rate','query/s'],
    ['throughput_tps','گذردهی ثبت','Transaction throughput','TPS'],
    ['trace_send_tps','نرخ واقعی ارسال','Observed send rate','requests/s'],
    ['latency_avg_ms','میانگین تأخیر','Mean latency','ms'],
    ['p50_ms','میانهٔ تأخیر','P50 latency','ms'],['p95_ms','صدک ۹۵','P95 latency','ms'],['p99_ms','صدک ۹۹','P99 latency','ms'],
    ['on_time','پاسخ در مهلت','On-time requests','%'],
    ['success','درصد موفقیت','Successful requests','%'],['rejected','تعداد رد','Rejected requests','count'],
    ['committed_args_bps','نرخ دادهٔ ثبت‌شده','Committed argument data rate','bit/s'],
    ['offered_args_bps','نرخ دادهٔ عرضه‌شده','Offered argument data rate','bit/s'],
    ['tape_configured_bps','نرخ اسمی آرگومان Tape','Configured payload rate (Tape)','bit/s'],
    ['energy_counter_j','انرژی شمارنده در بازهٔ ابزار','Metered energy per tool run','J'],
    ['meter_per_success','انرژی شمارنده به ازای موفقیت','Metered energy per success','J/request'],
    ['modeled_j','انرژی تخمینی با توان ثابت','Constant-power energy estimate','J'],
    ['model_per_success','انرژی تخمینی به ازای موفقیت','Estimated energy per success','J/request'],
    ['tool_duration_s','مدت گزارش‌شدهٔ Tape','Tape reported duration','s'],
    ['tape_ratio','نسبت TPS گزارش‌شده به هدف','Reported TPS relative to target','%'],
    ['peer_block_count','بلوک‌های مشاهده‌شده در Peer','Observed peer blocks','blocks'],
    ['peer_block_min_tx','کمترین تراکنش در بلوک','Minimum observed peer block size','tx/block'],
    ['peer_block_max_tx','بیشترین تراکنش در بلوک','Maximum observed peer block size','tx/block'],
    ['peer_block_p95_tx','صدک ۹۵ تعداد تراکنش در بلوک','P95 of observed peer block sizes','tx/block'],
    ['peer_gap_mean_ms','میانگین فاصلهٔ مشاهدهٔ بلوک‌های متوالی','Mean gap between consecutive peer blocks','ms'],
    ['blocks','تعداد بلوک','Block count','blocks'],['avg_block_size','اندازهٔ میانگین بلوک','Mean block size','tx/block'],
    ['host_cpu_pct','CPU میزبان','Host CPU use','%'],['host_peak_used_bytes','بیشینهٔ RAM','Peak host RAM','MiB'],
    ['host_peak_swap_bytes','بیشینهٔ swap','Peak host swap','MiB']
  ];
  const topics={
    tape:['tool_duration_s','tape_ratio','peer_block_count','peer_block_min_tx','peer_block_max_tx',
      'peer_block_p95_tx','peer_gap_mean_ms','blocks','avg_block_size','tape_configured_bps'],
    rate:['throughput_tps','trace_send_tps','response_tps'],
    latency:['latency_avg_ms','p50_ms','p95_ms','p99_ms'],
    data:['offered_args_bps','committed_args_bps','tape_configured_bps'],
    energy:['energy_counter_j','meter_per_success','modeled_j','model_per_success']
  };
  function value(row,key,run,watts) {
    if (key==='tape_ratio') {
      return row.tool==='tape' && finite(row.throughput_tps) && row.target_tps>0
        ? 100*row.throughput_tps/row.target_tps : null;
    }
    const successes=row.responses_ok??row.committed;
    if(key==='meter_per_success')return finite(row.energy_counter_j)&&successes>0?row.energy_counter_j/successes:null;
    if(key==='modeled_j'||key==='model_per_success'){
      const seconds=(Date.parse(row.end)-Date.parse(row.start))/1000;
      if(!(watts>0 && finite(watts) && seconds>0) || (run.conditions[row.level]?.width??1)>1)return null;
      const joules=watts*seconds;
      if(key==='modeled_j')return joules;
      return successes>0?joules/successes:null;
    }
    if (key==='on_time' || key==='success') {
      const count = key==='on_time' ? row.within_deadline : row.responses_ok ?? row.committed;
      return finite(count) && run.txNumber>0 ? 100*count/run.txNumber : null;
    }
    if (!finite(row[key])) return null;
    return key.endsWith('_bytes') ? row[key]/1048576 : row[key];
  }
  function choices(select, entries) {
    const signature=JSON.stringify(entries);
    if(select.dataset.signature===signature)return;
    const prev=select.value;
    select.replaceChildren(...entries.map(([key,label])=>new Option(label,key)));
    if(entries.some(([key])=>key===prev))select.value=prev;
    select.dataset.signature=signature;
  }
  function node(tag,attrs,content) {
    const item=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))item.setAttribute(k,v);
    if(content!=null)item.textContent=content;
    return item;
  }
  function save(blob,name) {
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  async function png(blob,w,h) {
    const img=new Image(),url=URL.createObjectURL(blob);
    try {
      img.src=url;await img.decode();
      const scale=Math.min(3,8192/h,8192/w);
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error()),'image/png'));
    } finally {URL.revokeObjectURL(url);}
  }
  function figure(root, model) {
    const {title,unit,subtitle,id,key,status,points}=model;
    if(!points.some(p=>finite(p.value))){
      root.textContent='برای این انتخاب هنوز دادهٔ عددی ثبت نشده است.';return;
    }
    const curve=model.axis && points.length>1 && new Set(points.map(p=>p.x)).size===points.length;
    const width=980,rowH=32,top=104,height=curve?450:top+points.length*rowH+72;
    const svg=node('svg',{width,height,viewBox:'0 0 '+width+' '+height,
      direction:'ltr',role:'img','aria-label':title,'font-family':'DejaVu Sans, Arial, sans-serif'});
    const add=(tag,attrs,content)=>svg.append(node(tag,attrs,content));
    const label=(x,y,str,size,attrs={})=>add('text',{x,y,fill:'#253f48','font-size':size,...attrs},str);
    add('rect',{width,height,fill:'#ffffff'});
    add('rect',{x:24,y:20,width:5,height:48,fill:'#167c76'});
    label(42,39,title,23,{'font-weight':700});
    label(42,64,subtitle,14);
    const left=357,right=810,values=points.map(p=>p.value).filter(finite);
    const min=Math.min(0,...values),max=Math.max(min===0?1:0,unit==='%'?100:0,...values);
    const scale=x=>left+(x-min)/(max-min)*(right-left);
    if(curve){
      const sorted=[...points].sort((a,b)=>a.x-b.x);
      const xMin=sorted[0].x,xMax=sorted.at(-1).x;
      const xx=x=>95+790*(x-xMin)/(xMax-xMin);
      const yy=v=>322-194*(v-min)/(max-min);
      for(let i=0;i<=4;i++){
        const val=min+i*(max-min)/4,y=yy(val);
        add('line',{x1:85,x2:903,y1:y,y2:y,stroke:'#dbe5e4'});
        label(76,y+4,format.format(val),12,{'text-anchor':'end'});
      }
      label(40,100,unit,14);
      let last;
      for(const p of sorted){
        const x=xx(p.x);
        label(x,353,format.format(p.x),13,{'text-anchor':'middle'});
        if(!finite(p.value)){
          label(x,335,'—',14,{'text-anchor':'middle'});last=null;continue;
        }
        const y=yy(p.value);
        if(last)add('line',{x1:last.x,y1:last.y,x2:x,y2:y,stroke:'#167c76','stroke-width':3});
        add('circle',{cx:x,cy:y,r:6,fill:p.partial?'#b95822':'#08786e'});
        label(x,y-13,format.format(p.value)+' (n='+p.n+')'+(p.partial?'*':''),13,{'text-anchor':'middle'});
        last={x,y};
      }
      label(490,382,model.axis,15,{'text-anchor':'middle'});
    }else{
      for(let j=0;j<=4;j++){
        const v=min+(max-min)*j/4,x=scale(v);
        add('line',{x1:x,x2:x,y1:top-8,y2:height-61,stroke:'#dbe5e4','stroke-dasharray':'3 5'});
        label(x,top-18,format.format(v),12,{'text-anchor':'middle'});
      }
      label(847,top-18,unit,12);
      const hasN=points.some(p=>p.n!=null);
      if(hasN)label(943,top-18,'n',12);
      points.forEach((p,i)=>{
        const y=top+i*rowH+13;
        label(24,y+4,p.label,13);
        if(finite(p.value)){
          const x=scale(p.value);
          add('line',{x1:scale(0),x2:x,y1:y,y2:y,stroke:'#92c7bf','stroke-width':4});
          add('circle',{cx:x,cy:y,r:5,fill:p.partial?'#b95822':'#08786e'});
        }
        label(847,y+4,finite(p.value)?format.format(p.value):'—',14,{'font-weight':600});
        if(hasN)label(943,y+4,String(p.n)+(p.partial?'*':''),12);
      });
    }
    label(24,height-35,model.note || 'Reported study summary by group',13);
    label(24,height-13,'Run '+id+'   ·   '+status,12);
    const frame=document.createElement('div');frame.className='paper-frame';frame.append(svg);
    const toolbar=document.createElement('div');toolbar.className='paper-tools';
    const message=document.createElement('span');message.setAttribute('role','status');
    for(const ext of ['svg','png']){
      const btn=document.createElement('button');btn.type='button';btn.className='btn';
      btn.textContent='دانلود '+ext.toUpperCase();
      btn.onclick=async()=>{
        try{
          const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'});
          save(ext==='svg'?blob:await png(blob,width,height),[id,key].join('-').replace(/[^a-zA-Z0-9_.-]/g,'_')+'.'+ext);
        }catch{message.textContent='ذخیرهٔ شکل ناموفق بود. خروجی SVG را امتحان کنید.';}
      };toolbar.append(btn);
    }
    toolbar.append(message);root.replaceChildren(toolbar,frame);
  }
  function research(run,channel,contract) {
    const scope=el('figureScope').value,single=scope==='target';
    const conditionName=c=>[c.tool,c.tps+' /s',c.tool==='caliper' && c.workers?'W'+c.workers:'',
      c.connections?c.connections+' conn × '+c.clientsPerConn+' clients · burst '+c.burst:'',c.argBytes?c.argBytes+' B':'',c.width?'x'+c.width:''].filter(Boolean).join(' · ');
    const names=run.conditions.map(c=>conditionName(c)+(finite(c.requested_kbps)?' · '+c.requested_kbps+' kbit/s':''));
    el('chartTarget').closest('label').hidden=!single;
    choices(el('figureCondition'),names.map((label,i)=>[String(i),label]));
    el('conditionField').hidden=single;
    const level=Number(el('figureCondition').value);
    const targets=run.targets?.length?run.targets:[{channel,contract}];
    const groups=new Map();
    const groupKey=(ch,cc)=>scope==='channel'?ch:ch+' / '+cc;
    if(single)names.forEach((name,i)=>groups.set(i,[]));
    else targets.forEach(t=>groups.set(groupKey(t.channel,t.contract),[]));
    for(const r of run.rows){
      const ch=r.channel??run.channel,cc=r.contract??run.contract;
      if(single ? ch!==channel||cc!==contract : r.level!==level)continue;
      groups.get(single?r.level:groupKey(ch,cc))?.push(r);
    }
    const rows=[...groups.values()].flat();
    el('tapeWarning').hidden=!rows.some(r=>r.tool==='tape');
    const topic=el('metricTopic').value;
    el('powerField').hidden=topic!=='energy';
    const watts=topic==='energy'?el('figureWatts').valueAsNumber:null;
    const hints={
      tape:'فاصلهٔ بلوک از زمان مشاهده در Peer است. نسبت TPS به هدف ممکن است با ارسال اولیه از ۱۰۰٪ بیشتر شود. شمار Tape به‌تنهایی اعتبار تک‌تک تراکنش‌ها را نشان نمی‌دهد.',
      all:'',rate:'گذردهی ابزار و نرخ واقعی ارسال از دو پنجرهٔ اندازه‌گیری متفاوت به دست می‌آیند.',
      latency:'تأخیر درخواست فقط در صورت گزارش ابزار یا وجود trace نمایش داده می‌شود. برای مقایسه با Tape از مرحلهٔ Caliper استفاده کنید.',
      data:'نرخ Tape از بایت آرگومان پیکربندی‌شده و TPS گزارش‌شده به دست می‌آید. نرخ Caliper از trace درخواست‌هاست؛ این دو معیار شامل سربار شبکه نیستند.',
      energy:'شمارندهٔ اختیاری، انرژی دامنهٔ حسگر را می‌سنجد. برای برآورد مدل، توان متوسط فرضی را وارد کنید. انرژی مدل = وات × زمان کل اجرای ابزار. انرژی یک موج هم‌زمان به یک هدف نسبت داده نمی‌شود.'
    };
    el('topicHint').textContent=hints[topic];
    const available=metrics.filter(([key])=>(topic==='all'||topics[topic]?.includes(key)) && rows.some(r=>finite(value(r,key,run,watts))));
    choices(el('chartMetric'),available.map(([k,label])=>[k,label]));
    const metric=available.find(m=>m[0]===el('chartMetric').value);
    if(!metric){el('researchFigure').textContent='برای این انتخاب داده‌ای موجود نیست.';return;}
    const [key,,title,unit]=metric;
    const byData=run.conditions.every(c=>finite(c.requested_kbps));
    const axes={
      tapeConnections:['connections','Connections'], tapeBurst:['burst','Burst capacity (requests)'],
      tapeClients:['clientsPerConn','Clients per connection'], payload:['argBytes','Target argument size (bytes)']
    };
    const rateAxis=byData?['requested_kbps','Requested data rate (kbit/s)']:['tps','Target request rate (requests/s)'];
    const [axisKey,axisLabel]=axes[run.profile] || rateAxis;
    const axis=single && (axes[run.profile] || ['load','blocks','reads'].includes(run.profile))
      && run.conditions.length<=8 && run.conditions.every(c=>finite(c[axisKey])) ? axisLabel : null;
    const points=[...groups].map(([group,items])=>{
      const vals=items.map(r=>value(r,key,run,watts)).filter(finite);
      return {label:single?names[group]:group,x:single?run.conditions[group][axisKey]:null,n:vals.length,
        partial:items.some(r=>!r.ok||(r.responses_ok??r.committed)!==run.txNumber),
        value:vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null};
    });
    figure(el('researchFigure'),{title,unit,points,axis,id:run.id,status:run.status,
      key:[scope,single?channel+'-'+contract:'level'+level,key,...(key.startsWith('model')?[watts+'W']:[])].join('-'),
      subtitle:single?groupKey(channel,contract)+(run.conditions[0]?.connections?'   /   Target '+run.conditions[0].tps+' TPS':''):names[level]+'   /   '+(scope==='channel'?'Channels':'Channel and contract'),
      note:key==='peer_gap_mean_ms'?'Consecutive peer block observations only, 10 ms log resolution. Not transaction latency.':
        key==='tape_ratio'?'Reported TPS / requested TPS × 100. Initial bursts can produce values above 100%.':
        key.startsWith('model')?'Estimate: '+watts+' W × wall-clock tool time (including startup); single-target windows only.':
        ['energy_counter_j','meter_per_success'].includes(key)?'Counter domain: '+(run.host?.energy_counter_source??'unspecified')+'   ·   tool window':
        key==='tape_configured_bps'?'Configured UTF-8 argument bytes × 8 × reported TPS. Excludes protocol overhead.':
        'Mean of reported sample values   ·   n = measured samples   ·   * includes incomplete runs   ·   — unavailable'});
  }
  return {research,figure};
})();
