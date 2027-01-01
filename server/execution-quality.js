'use strict';
const fs=require('node:fs'),path=require('node:path');
const count=n=>Number.isSafeInteger(n)&&n>=0;
const pct=(n,d)=>d?Math.round(10000*n/d)/100:null;
function summarize(rows,tx,expected,distributed=false){
 let success=0,rejected=0,executed=0;
 const reasons={};
 for(const row of rows){
   const ok=row.responses_ok??row.committed;
   const bad=row.tool==='tape'&&row.ok&&ok===tx?0:row.rejected;
   const counts=count(ok)&&count(bad)&&ok+bad===tx;
   const knownRejection=row.tool==='caliper'&&bad>0&&row.error==='Caliper: '+ok+'/'+tx+' successful, '+bad+' rejected';
   if(counts){success+=ok;rejected+=bad}
   const reason=!counts?'counts':row.org_verified===false||(distributed&&row.org_verified!==true)?'routing':
     row.jobStatus!=null&&row.jobStatus!=='finished'||!row.ok&&!knownRejection?'tool':null;
   if(reason)reasons[reason]=(reasons[reason]||0)+1;
   else executed++;
 }
 return {executed,expected,success,rejected,successPct:pct(success,success+rejected),reasons,
   complete:expected>0&&rows.length===expected&&executed===expected};
}
function unfinished(r){
 return !!(r.windowExpired||r.generation?.truncated||r.unstarted||!r.rows.length||r.rows.length<r.planned||
   r.phoneService?.missing?.length||r.phoneService?.mainPlanned===0||r.rows.some(x=>['pending','busy','late'].includes(x.outcome)));
}
function finish(r){
 const t=r.test;
 if(!t||!['finished','partial'].includes(r.status))return;
 const q=t.quality;
 const outcomes=require('./rejection-causes').dynamic(r.rows);
 const issues=[];
 const rankFailures=r.rows.filter(x=>x.diagnostic==='rank_failed').length;
 if(rankFailures)issues.push('خطای رتبه‌بندی سلول‌ها در '+rankFailures+' نوبت');
 if(t.name==='spread'&&t.status==='partial')issues.push('مشاهدات انتشار را در گزارش همتاها بررسی کنید');
 if(r.unstarted||r.rows.length<r.planned||!r.rows.length)issues.push('نوبت ارسال‌نشده');
 if(r.windowExpired||r.generation?.truncated)issues.push('پایان مهلت یا سقف تولید');
 if(r.relayIssues)issues.push('خطای واسطه');
 if(r.phoneService?.missing?.length||r.phoneService?.mainPlanned===0)issues.push('سرویس ناقص گوشی');
 if(r.rows.some(x=>!['valid','invalid','radio_rejected','read_ok','endorsement_error'].includes(x.outcome)))issues.push('نتیجهٔ نامشخص یا نوبت اجرا نشده');
 if(q){
   if(q.reasons.routing)issues.push('توزیع سازمان‌ها تأیید نشد');
   if(q.reasons.tool)issues.push('خطای ابزار');
   if(q.reasons.counts||q.executed!==q.expected||t.rows!==q.expected)issues.push('ردیف فاقد نتیجهٔ کامل');
   if(q.complete&&t.status==='partial'&&!t.error){t.originalStatus=t.status;t.status='finished'}
 }
 if(t.status!=='finished'||t.error)issues.push('آزمون همراه پایان نیافت');
 if(t.expectedRows&&!q&&t.completeRows!==t.expectedRows)issues.push('نتایج ابزار تأیید نشد');
 if(r.reason||r.error||r.stop)issues.push(r.error||r.reason||'توقف');
 if(t.name==='raft'&&r.status!=='finished')issues.push('بررسی سلامت Raft لازم است');
 if(r.status==='partial'&&!q&&!r.rows.some(x=>['invalid','endorsement_error'].includes(x.outcome))&&!issues.length)issues.push('اجرای ناقص');
 const final=issues.length?'partial':'finished';
 if(final!==r.status){r.originalStatus=r.status;r.status=final}
 r.execution={incomplete:unfinished(r),
   deviceSuccess:outcomes.success,deviceTotal:outcomes.total,devicePct:pct(outcomes.success,outcomes.total),
   toolSuccess:q?.success,toolRejected:q?.rejected,toolPct:q?.successPct,executedRows:q?.executed,expectedRows:q?.expected,
   issues,withRejections:!!q?.rejected||outcomes.total>outcomes.success||r.rows.some(x=>x.outcome==='radio_rejected')};
}
// Project legacy pilot evidence in memory only. Never rewrite recorded outcomes.
function pilot(report,dir,selected){
 if(!report?.plan?.series?.pilot||report.stages.length!==3||!['partial','finished'].includes(report.status))return;
 for(const stage of report.stages){
   if((stage.execution&&(stage.status!=='partial'||stage.execution.incomplete!=null))||!['finished','partial'].includes(stage.status)||!valid(stage.id))continue;
   try{
     const r=selected?.id===stage.id?selected:JSON.parse(fs.readFileSync(path.join(dir,stage.id+'.json')));
     const t=r.test;
     if(r.series?.id!==report.id||r.id!==stage.id||!r.ended||r.status!==stage.status||t?.name!==stage.name||!valid(t.id)||stage.toolId!==t.id)continue;
     if(stage.execution){
       // Older saved summaries lacked the flag. Verify the original device rows in memory.
       if(!count(r.planned)||r.unstarted!==0||r.stop||r.error||r.reason||t.error||t.status!=='finished'||!Array.isArray(r.rows))continue;
       const incomplete=unfinished(r);
       stage.execution={...stage.execution,incomplete};
       if(r.execution)r.execution={...r.execution,incomplete};
       continue;
     }
     if(t.type==='research'){
       const job=JSON.parse(fs.readFileSync(path.join(dir,'..','research',t.id+'.json')));
       if(job.dynamicId!==r.id||job.id!==t.id||job.status!==t.status||job.stop||job.error||!job.ended||job.txNumber!==t.txNumber||job.rows.length!==t.rows)continue;
       t.quality=summarize(job.rows,t.txNumber,t.expectedRows,!!r.config.population?.distribute);
     }
     finish(r);
     if(r.execution&&t.name==='load'&&!r.config.seedPolicy&&t.quality?.reasons.counts)
       r.execution.issues.push('آماده‌سازی UpdatePolicy غیرفعال بوده است');
     stage.originalStatus=stage.status;stage.originalToolStatus=stage.toolStatus;stage.toolStatus=t.status;stage.status=r.status;stage.execution=r.execution;
   }catch{/* Missing evidence cannot promote a stage. */}
 }
 if(report.status==='partial'&&report.stages.every(x=>x.status==='finished')){
   report.originalStatus=report.status;report.status='finished';
 }
}
function valid(id){return typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)}
// Keep the raw quality status, including partial, for eligibility in research charts.
function endState(t){
 if(t.status!=='partial')return t.status;
 const e=t.execution;
 if(!e||e.incomplete!==false||t.error||t.reason||t.stop||t.test?.error||(t.name??t.test?.name)==='raft'||t.unstarted!==0||t.windowExpired||t.generation?.truncated)return 'incomplete';
 if((['load','reads'].includes(t.name??t.test?.name)&&!e.expectedRows)||(e.expectedRows>0&&e.executedRows!==e.expectedRows))return 'incomplete';
 if((t.toolStatus??t.test?.status)!=='finished')return 'incomplete';
 return 'completed_errors';
}
function done(t){return t?.status==='finished'||(t&&endState(t)==='completed_errors')}
function present(r){
 const result={...r,endState:endState(r)};
 if(r.series?.matrix){
   const stages=r.series.stages.map(t=>({...t,endState:endState(t)}));
   const end=r.series.status==='partial'?(stages.every(done)?'completed_errors':'incomplete'):r.series.status;
   result.series={...r.series,stages,endState:end};
 }
 return result;
}
module.exports={summarize,finish,pilot,endState,done,present};
