'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('C design produces distributed cooperative traffic for all 16 profiles and the suite',()=>{
 const read=f=>fs.readFileSync(require.resolve('../public/'+f),'utf8');
 const nodes={};
 function createElement(tag){
   return {tag,style:{},value:'',checked:false,children:[],append(...els){for(const el of els){el.parentNode=this;this.children.push(el);if(el.id)nodes[el.id]=el;}},
     add(opt){if(!this.children.length)this.value=opt.value;this.append(opt);},replaceChildren(){this.children=[];}};
 }
 for(const [,id] of read('dynamic-c.html').matchAll(/ id="([^"]+)"/g))nodes[id]=createElement('div');
 Object.assign(nodes.phoneRate,{value:'0.2'});nodes.sensorRate.value='0.1';nodes.rest.value='60';
 const context=vm.createContext({document:{getElementById:id=>nodes[id],createElement},Option:function(text,value){this.value=value;}});
 const js=read('dynamic-c.js');
 vm.runInContext([read('dynamic-suite.js'),read('dynamic-tests.js'),js.slice(0,js.indexOf('function controls()')),
 "pairedUI.init({targets:['datachannel/LocationBasedSignalStrength'],writable:['datachannel/LocationBasedSignalStrength']});fields.forEach((row,i)=>input(i<3?'fields':'advancedC',...row))"].join('\n'),context);
 const t=require('./dynamic-tests'),engine=require('./dynamic-c');
 for(const name of ['',...t.research,...t.studies,'suite']){
   nodes.pairName.value=name;nodes.pairName.onchange();
   const body=JSON.parse(JSON.stringify(vm.runInContext('values()',context)));
   assert.equal(body.test?.name||'',name);
   const c=engine.config(body);
   assert.equal(c.tps,2);
   assert.equal(engine.schedule(c).length,200);
   for(const k of ['relay','bestSignal','adaptive','radio','queue','distribute'])assert.equal(c.population[k],true);
   assert.equal(!!c.population.drain,!!name);
   if(name==='raft')assert.equal(body.test.confirmFault,false);
   if(name==='suite')assert.equal(body.test.names.length,15);
 }
});
