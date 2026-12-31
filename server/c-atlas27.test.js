'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const f=require('../public/c-figures'),s=require('./c-series'),engine=require('./dynamic-c');
const {base:{phoneRate:phone,sensorRate:sensor,...base},levels}=f.atlasPlan();
const input={...base,recordHeights:true,population:{phone,sensor,radio:true,queue:true,adaptive:true,distribute:true,bestSignal:true,relay:true,requirePhones:true},series:{levels,repeat:1,rest:15}};
const {report,stages}=s.plan(input);
const targets=['a/b'];
const list=stages.map(({config},i)=>f.describe({id:String(i),mode:'fabric',status:'finished',config,elapsed:200000,rows:[{start:0,end:200,ms:200,outcome:'valid',channel:'a',contract:'b',org:1}]},targets));
test('one preset spans all six axes with one baseline, within the server limits',()=>{
 a.equal(stages.length,13);a.equal(report.axes.length,6);
 a.equal(stages.filter(t=>t.axis==='base').length,1);
 a.equal(s.plan({...input,series:{...input.series,repeat:2}}).stages.length,26);
 a.throws(()=>s.plan({...input,series:{...input.series,repeat:3}}));
 for(const {config} of stages){
   const preview=engine.preview(config);
   a.ok(preview.rows.length>=200);
   a.ok(preview.rows.every(r=>r.outcome==='planned'));
 }
 console.log('planned slots',report.stages.reduce((n,t)=>n+t.slots,0));
});
test('inventory shows three real levels per axis and keeps unavailable metrics missing',()=>{
 for(const x of report.axes){
   const rows=f.inventory(list,list[0],x,1000,0,false);
   a.equal(rows.find(t=>t.col==='valid').count,3,x);
   a.equal(rows.find(t=>t.topic==='study:orgRate').count,3);
   a.equal(rows.find(t=>t.topic==='study:nodeCpu').count,0);
   a.equal(rows.find(t=>t.col==='energy').count,0);
   a.equal(rows.find(t=>t.col==='roam95').count,0);
   a.equal(new Set(rows.filter(t=>t.topic.startsWith('study:')).map(t=>t.topic)).size,27);
 }
});
test('series opens on a non-base run and its index selects a full graph',async()=>{
 const el={};global.Option=class{constructor(label,value){this.value=value}};
 global.document={getElementById:key=>el[key]??={parentElement:{},options:[],value:'',scrollIntoView(){},replaceChildren(...o){this.options=o;this.value=o[0]?.value||''}}};
 try{
   const e=k=>document.getElementById('cf-'+k);
   const runs=stages.map(({config},i)=>({config,id:report.stages[i].id=String(i),series:report,mode:'fabric',status:'finished',elapsed:200000,rows:[{start:0,end:200,ms:200,outcome:'valid',channel:'a',contract:'b',org:1}]}));
   f.show(runs[3],{targets,files:[]},async path=>runs[+path.slice(1)]);
   await new Promise(setImmediate);
   const index=f.inventory(list,list[0],'users',0,0,false).findIndex(t=>t.topic==='study:orgRate');
   a.ok(e('inventory').innerHTML.includes('۳ سطح')||e('inventory').innerHTML.includes('3 سطح'));
   e('inventory').onclick({target:{closest:()=>({dataset:{entry:String(index)}})}});
   a.equal(e('topic').value,'study:orgRate');a.ok(e('full').checked);
   a.match(e('plot').innerHTML,/Org throughput/);
 }finally{delete global.document;delete global.Option}
});
