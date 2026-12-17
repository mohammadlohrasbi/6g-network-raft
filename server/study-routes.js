'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto');
const router=require('express').Router(),runner=require('./bench-runner');
const summarize=require('./study-summary');
const {execute}=require('./cellular-studies');
const dir=path.join(runner.TEST_TOOLS_DIR,'cellular-studies'),kinds=['freshness','spread','hotspot','interference','raft','growth'];
let active;
function save(run){fs.mkdirSync(dir,{recursive:true,mode:0o700});const file=path.join(dir,run.id+'.json');fs.writeFileSync(file+'.tmp',JSON.stringify(run),{mode:0o600});fs.renameSync(file+'.tmp',file);}
function get(id){
  if(active?.id===id)return active;
  if(!/^[0-9a-f-]{36}$/.test(id))return;
  const file=path.join(dir,id+'.json');if(!fs.existsSync(file))return;
  const run=JSON.parse(fs.readFileSync(file));if(run.status==='running')run.status='interrupted';return run;
}
function prepare(body,readCheck){
  const {kind,count=20,tps=5,role}=body;
  const deadline=Number(body.deadline_ms??1000);
  if(!Number.isInteger(deadline)||deadline<1||deadline>60000||!kinds.includes(kind)||!Number.isInteger(count)||count<10||count>100||!Number.isInteger(tps)||tps<1||tps>20||
    (kind==='raft'&&(!['leader','follower'].includes(role)||body.confirm!==true)))throw Error('ورودی مطالعه یا تأیید قطع معتبر نیست.');
  const run={id:randomUUID(),kind,count,tps,deadline_ms:deadline,role:kind==='raft'?role:undefined,started:new Date().toISOString(),status:'running',rows:[]};
  return run;
}
function launch(run){
  if(active)throw Error('آزمون دیگری در حال اجراست.');
  save(run);active=run;
  const timer=setInterval(()=>{try{save(run);}catch(e){run.stop=true;run.error=e.message;}},5000);
  return execute(run,()=>save(run)).then(()=>{
    run.status=run.stop?'cancelled':run.rows.some(r=>['unconfirmed','unobserved','read_error','client_busy'].includes(r.outcome))?'partial':'finished';
  }).catch(e=>{run.status='failed';run.error=e.message;}).finally(()=>{clearInterval(timer);run.ended=new Date().toISOString();try{save(run);}finally{active=null;}});
}
router.paired={prepare,launch};
router.post('/',(req,res)=>{
  if(active)return res.sendStatus(409);
  let run;
  try{run=prepare(req.body,req.readCheck);}
  catch(e){return res.status(400).json({error:e.message});}
  launch(run).catch(console.error);
  res.status(202).json({id:run.id});
});
router.get('/',(req,res)=>{
  const list=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>get(f.slice(0,-5))):[];
  res.json(list.map(({id,kind,started,status,dynamicId})=>({id,kind,started,status,dynamicId})).sort((a,b)=>b.started.localeCompare(a.started)));
});
router.post('/:id/stop',(req,res)=>{if(!active||active.id!==req.params.id)return res.sendStatus(409);active.stop=true;res.sendStatus(202);});
router.get('/:id/:format?',(req,res)=>{
  const run=get(req.params.id);if(!run)return res.sendStatus(404);
  const summary=summarize(run);
  if(!req.params.format)return res.json({...run,summary});
  if(req.params.format==='json')return res.attachment(run.id+'.json').json({...run,summary});
  if(req.params.format==='summary.csv')return res.attachment(run.id+'-summary.csv').type('text/csv').send(['group,metric,value,unit',...summary.map(r=>[r.group,r.metric,r.value,r.unit].join(','))].join('\r\n'));
  if(req.params.format!=='csv')return res.sendStatus(404);
  const keys=[...new Set(run.rows.flatMap(Object.keys))],escape=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  res.attachment(run.id+'.csv').type('text/csv').send([['run_id','kind',...keys],...run.rows.map(row=>[run.id,run.kind,...keys.map(k=>row[k])])].map(r=>r.map(escape).join(',')).join('\r\n'));
});
router.busy=()=>!!active;
module.exports=router;
