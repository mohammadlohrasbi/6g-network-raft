'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fromLog,dynamic,companion,report}=require('./rejection-causes');
const log=msg=>'Failed to perform submit transaction [x] with error: EndorseError: 10 ABORTED\nDetails:\n- peer0.org4: '+msg+'\n';
const radio='out of coverage: SINR -6281 mdB on antenna-4 is below the -6000 mdB threshold';
test('one failed request can contain several endorsements, missing evidence remains unknown',()=>{
 a.deepEqual(fromLog(log(radio+'\n- peer2: '+radio)+log('14 UNAVAILABLE')+log('policy abc does not exist'),4),
  {radio:1,fabric:1,contract:1,unknown:1});
 a.equal(fromLog(log('deadline exceeded'),1).unknown,1);
 a.equal(fromLog(log(radio.replace('-6281','-5980')),1).unknown,1);
 a.equal(fromLog(log(radio)+log('ECONNRESET'),1).unknown,1);
 a.equal(fromLog(log(radio),NaN),null);
});
test('C counts final outcomes, excludes unsent slots and keeps recovery independent',()=>{
 const rows=[{outcome:'late'},{start:0,outcome:'valid',rejections:[{},{}]},
  {start:1,outcome:'radio_rejected'},{start:2,outcome:'unconfirmed',diagnostic:'policy_missing'},
  {start:3,outcome:'unconfirmed',error:'14 UNAVAILABLE'},{start:4,outcome:'invalid'},{start:5,outcome:'pending'}];
 a.deepEqual(dynamic(rows),{total:6,success:1,recovered:1,pending:1,radio:1,fabric:1,contract:1,unknown:1});
});
test('Caliper counts do not depend on legacy ok, omit missing counts and exclude Tape',()=>{
 const row={tool:'caliper',committed:9,rejected:1,ok:true};
 a.deepEqual(companion([row,{...row,tool:'tape'},{...row,committed:null},{...row,causes:fromLog(log(radio),1)}]),
  {total:20,success:18,radio:1,contract:0,fabric:0,unknown:1,missingRows:1});
});
test('saved companion is matched by job, contract and parent; raw files remain intact',t=>{
 const fs=require('node:fs'),path=require('node:path'),root=fs.mkdtempSync(path.join(require('os').tmpdir(),'causes-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const id=require('crypto').randomUUID(),r={id:'parent',test:{type:'research',id},rows:[]};
 const row={channel:'iot',contract:'x',committed:9,rejected:1,tool:'caliper',job:'job'};
 fs.mkdirSync(root+'/research');fs.mkdirSync(root+'/bench-runs/job',{recursive:true});
 fs.writeFileSync(root+'/bench-runs/job/job.json',JSON.stringify({results:[{...row,failedCount:1,output:log(radio)}]}));
 const file=root+'/research/'+id+'.json',raw=JSON.stringify({id,dynamicId:r.id,rows:[row]});
 fs.writeFileSync(file,raw);
 a.equal(report(r,root).causes.caliper.radio,1);
 a.equal(report({...r,id:'other'},root).causes.caliper,undefined);
 a.equal(fs.readFileSync(file,'utf8'),raw);
});
test('selected run and comparison use the same denominator and null for missing data',()=>{
 const d=require('./dynamic-c'),r=d.preview(d.config({users:5,iot:10,seconds:100,population:{phone:.2,sensor:.1,queue:true}}));
 r.mode='fabric';r.causes={caliper:{radio:1,fabric:0,contract:0,unknown:0,total:10}};
 const targets=d.targets.map(t=>t.id);
 const plot=require('../public/c-study').compute(r,targets).plots.causeRate;
 a.deepEqual(plot.data[0],['Coverage',null,10]);
 a.deepEqual(require('../public/c-figures').describe(r,targets).m.plots.causeRate,plot);
});
