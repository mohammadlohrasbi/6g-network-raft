'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),f=require('../public/c-figures');
const targets=['a/x','b/x'];
const row={channel:'a',contract:'x',org:1,sensor:false,device:'U1',start:0,due:0,end:100,ms:100,outcome:'valid',block:'2',bytes:100};
const run=(id,users=5)=>({id,config:{users,iot:10,tps:2,seed:42},status:'finished',mode:'fabric',elapsed:20000,
 rows:[row,{...row,channel:'b',start:9900,end:10000},{...row,sensor:true,device:'S1',start:11000,end:11100,outcome:'read_ok'}]});
test('writes, reads, distinct blocks per channel, payload, deadlines and estimated power',()=>{
 const m=f.measure(run('x'),targets);
 a.equal(m.values.valid,.1);a.equal(m.values.read,.05);a.equal(m.values.blocks,2);a.equal(m.values.good,.08);a.equal(m.values.p95,100);
 a.equal(f.get(m,'timely',99),0);a.equal(f.get(m,'cost',0,0),null);a.equal(f.get(m,'cost',0,10),100);
 a.equal(m.values.wait95,null);a.equal(m.values.coverage,100);
});
test('different loads and companions excluded, repeats grouped and partial opt-in explicit',()=>{
 const x=run('a'),b=run('b'),p=run('p');b.rows.pop();b.rows.pop();p.status='partial';p.rows.push({outcome:'busy'});
 const list=[x,b,x,p,run('c',10),{...x,id:'d',test:{name:'load',status:'finished'}},{...x,id:'e',config:{...x.config,tps:3}},{...x,id:'f',status:'stopped'}].map(r=>f.describe(r,targets));
 const result=f.aggregate(list,list[0],'users','valid');
 a.deepEqual(result.series.map(z=>z.slice(0,3).map(n=>+n.toFixed(4))),[[5,.075,2],[10,.1,1]]);
 a.equal(result.audit.length,7);a.equal(f.aggregate(list,list[0],'users','drop',0,0,true).series[0][2],3);
 a.equal(list[3].m.values.drop,25);
 const y=run('y',10);y.config.iot=5;
 a.equal(f.signature(list[0],'mix'),f.signature(f.describe(y,targets),'mix'));
 a.notEqual(f.signature(list[0],'mix'),f.signature(list[4],'mix'));
});
test('activity counts distinct starts, valid confirmations use their own window',()=>{
 const r=run('x');r.elapsed=21500;
 a.deepEqual(f.windows(r,'activeU'),[[0,10,1,.1],[10,20,0,.1]]);
 a.deepEqual(f.windows(r,'activeI'),[[0,10,0,.1],[10,20,1,.1]]);
});
test('panel chart choices, history, SVG, missing power and preview',async()=>{
 const el={};global.Option=class{constructor(label,value){this.value=value}};
 global.document={getElementById:key=>el[key]??={parentElement:{},options:[],value:'',replaceChildren(...o){this.options=o;this.value=o[0].value}}};
 const e=k=>document.getElementById('cf-'+k);e('deadline').value='1000';
 f.show(run('r'),{targets,files:[{id:'z'}]},async()=>run('z',20));
 await e('load').onclick();a.equal(e('plot').innerHTML.match(/<circle /g).length,2);
 for(const x of Object.keys(f.axes)){
  e('axis').value=x;e('axis').onchange();
  for(const t of e('topic').options){
   e('topic').value=t.value;e('topic').onchange();
   for(const m of e('metric').options){
    e('metric').value=m.value;e('metric').onchange();
    a.doesNotMatch(e('plot').innerHTML,/NaN|Infinity|undefined/);
    if(t.value==='energy')a.equal(e('svg').disabled,true);
   }
  }
 }
 f.show({mode:'preview'});a.equal(e('panel').hidden,true);
});
