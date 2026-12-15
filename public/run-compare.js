'use strict';
const compareSavedRuns=(()=>{
  const el=id=>document.getElementById(id), picker=el('baseline'), download=el('compareDownload');
  const metrics={tool_duration_s:'زمان ابزار (s)',peer_gap_mean_ms:'فاصلهٔ بلوک (ms)',peer_block_p95_tx:'صدک ۹۵ تراکنش در بلوک',trace_send_tps:'ارسال واقعی (TPS)', throughput_tps:'ثبت (TPS)', response_tps:'خواندن (query/s)', rejected:'رد',p50_ms:'میانه (ms)',p95_ms:'صدک ۹۵ (ms)', committed_kBs:'دادهٔ معتبر (kB/s)',host_cpu_pct:'CPU (%)',host_peak_used_bytes:'RAM مصرفی (بایت)',host_peak_swap_bytes:'Swap مصرفی (بایت)'};
  let selected, signature, revision=0, csv;
  function records(run){
    return new Map(run.rows.map(row=>{
      const key=[row.channel??run.channel,row.contract??run.contract,row.operation||'write',row.tool,row.target_tps,row.workers??'',row.target_arg_bytes??'',run.conditions[row.level]?.width||1,row.rep,row.tape_connections??'',row.tape_clients_per_connection??'',row.tape_burst??''];
      return [JSON.stringify(key),{...row,committed_kBs:Number.isFinite(row.committed_args_bps)?row.committed_args_bps/8000:null}];
    }));
  }
  async function compare(){
    const token=++revision,run=selected;
    el('diffHead').replaceChildren();el('diffBody').replaceChildren();download.disabled=true;
    el('compareInfo').textContent='';
    if(!run||!picker.value)return;
    try{
      const response=await fetch('/api/network-ops/research/'+picker.value,{cache:'no-store'});
      if(!response.ok)throw Error();
      const base=await response.json();
      if(token!==revision)return;
      const left=records(base), right=records(run);
      const head=['کانال / قرارداد','تکرار','TPS هدف','سنجه','مبنا','منتخب','تغییر'];
      const tr=document.createElement('tr');
      for(const title of head){const th=document.createElement('th');th.textContent=title;tr.append(th);}
      el('diffHead').append(tr);
      const table=[['base_id','selected_id','channel','contract','operation','tool','target_tps','workers','target_arg_bytes','width','repeat','tape_connections','tape_clients_per_connection','tape_burst','metric','baseline','selected','delta','base_ok','selected_ok','base_version','selected_version','base_policy','selected_policy','base_count','selected_count','base_runner_sha256','selected_runner_sha256','base_measurement_sha256','selected_measurement_sha256']];
      let pairs=0;
      for(const [key,b] of right){
        const a=left.get(key);if(!a)continue;
        pairs++;
        const keys=JSON.parse(key);
        for(const [metric,label] of Object.entries(metrics)){
          const x=a[metric],y=b[metric],delta=Number.isFinite(x)&&Number.isFinite(y)?y-x:null;
          table.push([base.id,run.id,...keys,metric,x,y,delta,a.ok,b.ok,base.host?.checkout,run.host?.checkout,base.policy,run.policy,base.txNumber,run.txNumber,base.host?.runner_sha256,run.host?.runner_sha256,base.host?.measurement_sha256,run.host?.measurement_sha256]);
          if(table.length>41 || delta==null)continue;
          const row=el('diffBody').insertRow();
          for(const v of [keys.slice(0,2).join(' / ')+(keys[9]?' · '+keys.slice(9).join(' / '):''),keys[8],keys[4],label,x,y,delta])row.insertCell().textContent=typeof v==='number'?v.toLocaleString('fa-IR',{maximumFractionDigits:3}):v;
        }
      }
      const meta=r=>[r.policy,r.txNumber+' درخواست',r.host?.checkout?.slice(0,8)||'—'].join(' · ');
      el('compareInfo').textContent='مبنا: '+meta(base)+' | منتخب: '+meta(run)+' | شرایط و تکرار مشترک: '+pairs+'؛ جدول پیش‌نمایش و CSV کامل است.';
      csv=table.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
      download.disabled=!pairs;
    }catch{if(token===revision)el('compareInfo').textContent='دریافت اجرای مبنا ممکن نشد.';}
  }
  picker.onchange=compare;
  download.onclick=()=>{
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=picker.value+'-vs-'+selected.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return (run,list)=>{
    selected=run;
    const key=JSON.stringify([run?.id,run?.rows.length,list.map(r=>[r.id,r.status])]);
    if(signature===key)return;
    signature=key;
    const prev=picker.value;picker.replaceChildren(new Option('انتخاب اجرا',''),...list.filter(r=>r.id!==run?.id&&r.status!=='running').map(r=>new Option(r.contract+' · '+new Date(r.started).toLocaleString('fa-IR')+' · '+r.id.slice(0,8),r.id)));
    picker.value=prev;compare();
  };
})();
