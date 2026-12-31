'use strict';
const fs=require('node:fs'),path=require('node:path');
const keys=['radio','fabric','contract','unknown'];
const empty=()=>({radio:0,fabric:0,contract:0,unknown:0});
const count=x=>Number.isSafeInteger(x)&&x>=0;
function classify(text){
 const radio=[...text.matchAll(/out of coverage:\s*SINR (-?\d+) mdB on (antenna-[1-8]) is below the (-?\d+) mdB threshold/gi)];
 const infra=/\bUNAVAILABLE\b|ECONNREFUSED|ECONNRESET|failed to connect to all addresses|transport is closing|همتا در دسترس نیست/i.test(text);
 const contract=/policy .*?does not exist|antenna .*?not registered|cannot convert .*? to bool|سیاست پیدا نشد|رکورد تکراری|رکورد یا قرارداد پیدا نشد/i.test(text);
 if(radio.length){
   const m=radio[0];
   return !infra&&!contract&&radio.every(x=>x[0]===m[0])&&Number(m[1])<Number(m[3])?'radio':'unknown';
 }
 if(infra&&!contract)return 'fabric';
 return contract&&!infra?'contract':'unknown';
}
// Count failed requests, never individual peer messages. Truncated output may
// explain a subset only. A surplus of events makes attribution ambiguous.
function fromLog(text,rejected){
 if(!count(rejected))return null;
 const out=empty();
 if(!rejected)return out;
 const parts=String(text||'').split(/Failed to perform (?:submit|evaluate|query) transaction\b/i).slice(1);
 out.unknown=rejected;
 if(parts.length>rejected)return out;
 for(const part of parts){
   const cause=classify(part.split(/\n(?=\d{4}[-.]\d\d[-.]\d\d[ T])/)[0]);
   out[cause]++;out.unknown--;
 }
 return out;
}
function fields(c){
 return Object.fromEntries(keys.map(k=>[k+'_rejected',c?.[k]??null]));
}
function dynamic(rows){
 const result={...empty(),total:0,success:0,pending:0,recovered:0};
 for(const row of rows){
   if(!Number.isFinite(row.start)||row.start<0)continue;
   result.total++;
   if(['valid','read_ok'].includes(row.outcome)){
     result.success++;
     if(row.rejections?.length)result.recovered++;
   }else if(row.outcome==='pending')result.pending++;
   else if(row.outcome==='radio_rejected')result.radio++;
   else if(row.diagnostic==='policy_missing')result.contract++;
   else result[classify([row.error,...(row.endorsement||[]).map(e=>e.reason)].join(' '))]++;
 }
 return result;
}
function companion(rows,root){
 const result={...empty(),total:0,success:0,missingRows:0};
 for(const row of rows){
   if(row.tool!=='caliper')continue;
   const good=row.responses_ok??row.committed,bad=row.rejected;
   if(!count(good)||!count(bad)){result.missingRows++;continue;}
   result.total+=good+bad;result.success+=good;
   if(!bad)continue;
   let c=row.causes;
   if(!c&&root&&/^[\w-]+$/.test(row.job||'')){
     try{
       const job=JSON.parse(fs.readFileSync(path.join(root,row.job,'job.json'),'utf8'));
       const matches=job.results.filter(r=>r.contract===row.contract&&r.channel===row.channel&&r.failedCount===bad);
       if(matches.length===1)c=fromLog(matches[0].output,bad);
     }catch{/* Old or unavailable evidence stays unclassified. */}
   }
   if(!keys.every(k=>count(c?.[k]))||keys.reduce((n,k)=>n+c[k],0)!==bad)result.unknown+=bad;
   else for(const k of keys)result[k]+=c[k];
 }
 return result;
}
function report(r,tools){
 const out={dynamic:dynamic(r.rows)};
 if(r.test?.type==='research'&&/^[a-f0-9-]{36}$/.test(r.test.id)){
   if(r.test.causes)out.caliper=r.test.causes;
   else if(!['running','preparing','draining'].includes(r.status)){
     try{
       const run=JSON.parse(fs.readFileSync(path.join(tools,'research',r.test.id+'.json'),'utf8'));
       if(run.dynamicId===r.id&&run.id===r.test.id)out.caliper=companion(run.rows,path.join(tools,'bench-runs'));
     }catch{/* A missing companion is not a zero measurement. */}
   }
 }
 return {...r,causes:out};
}
module.exports={fromLog,fields,dynamic,companion,report};

// Console check for the most recent series. Never rewrites saved evidence.
if(require.main===module){
 const tools=path.resolve(__dirname,'../test-tools'),dir=path.join(tools,'dynamic-c');
 const recent=fs.readdirSync(dir).filter(f=>/^[a-f0-9-]{36}\.json\.series$/.test(f))
   .sort((a,b)=>fs.statSync(path.join(dir,b)).mtimeMs-fs.statSync(path.join(dir,a)).mtimeMs)[0];
 if(recent){
   const series=JSON.parse(fs.readFileSync(path.join(dir,recent),'utf8'));
   console.log(series.id,series.status,series.stages.length);
   for(const stage of series.stages.filter(t=>/^[a-f0-9-]{36}$/.test(t.id)).slice(-3)){
     const r=JSON.parse(fs.readFileSync(path.join(dir,stage.id+'.json'),'utf8'));
     console.log(r.id,r.status,r.test?.name,r.test?.completeRows,r.test?.expectedRows,r.elapsed,r.generation?.endMs);
     console.log(JSON.stringify(r.reason||'').replace(/[^ -~]/g,c=>'U+'+c.charCodeAt(0).toString(16)));
     for(const [key,value] of Object.entries(report(r,tools).causes))console.log(key,JSON.stringify(value));
   }
 }
}
