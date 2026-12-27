'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const js=read('nexus.js'),pages=Array.from(js.matchAll(/^ \['([a-z-]+)','[^']+','M/gm),x=>x[1]);
test('project navigation has exactly one link per page, loaded after existing styles',()=>{
 assert.equal(new Set(pages).size,14);
 for(const name of pages){
  const h=read(name+'.html');
  assert.equal(h.split('nexus.js?v=1').length,2,name);
  assert.ok(h.includes('href="nexus.css?v=1"><script defer src="nexus.js?v=1" data-page="'+name+'"></script>'),name);
  assert.ok(h.indexOf('nexus.js?v=1')<h.indexOf('<body'),name);
 }
 assert.ok(read('gossip.html').includes('id="guide"'));
 assert.ok(read('nexus-field.svg').includes('id="tower"'));
});
test('new styles have bounded media rules, mobile nav, print and motion fallbacks',()=>{
 const s=read('nexus.css');
 let depth=0;
 for(const c of s){if(c==='{')depth++;if(c==='}')depth--;assert.ok(depth>=0)}
 assert.equal(depth,0);
 for(const x of ['@media print','@media(max-width:1199px)','@media(prefers-reduced-motion:reduce)','@media(max-width:510px)','nexus-field.svg'])assert.ok(s.includes(x),x);
});
class Mock {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList=new Set();this.classList.contains=x=>this.classList.has(x);this.classList.toggle=(x,v=!this.classList.has(x))=>{if(v)this.classList.add(x);else this.classList.delete(x);return v}}
 set innerHTML(s){if(s.includes('nx-toggle'))this.append(new Mock('button'),new Mock('button'));if(s.includes('nx-query'))this.append(new Mock('input'),new Mock('button'),new Mock('div'))}
 get childElementCount(){return this.children.length}
 get firstChild(){return this.children[0]}
 get lastChild(){return this.children.at(-1)}
 append(...a){this.children.push(...a)}
 prepend(...a){this.children.unshift(...a)}
 insertBefore(a,b){this.children.splice(this.children.indexOf(b),0,a)}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this[k]=v}
 removeAttribute(k){delete this[k]}
 querySelector(tag){return this.children.find(e=>e.tag===tag)}
 querySelectorAll(tag){return this.children.filter(e=>e.tag===tag)}
 showModal(){this.open=true}
 close(){this.open=false}
 focus(){}
}
function setup(page,mobile){
 const body=new Mock('body'),root=new Mock('html');
 const document={createElement:tag=>new Mock(tag),currentScript:{dataset:{page}},documentElement:root,body,querySelector:s=>s.startsWith('link')?{sheet:{}}:null,querySelectorAll:()=>[],addEventListener(){}};
 vm.runInNewContext(js,{document,window:{HTMLDialogElement:true,addEventListener(){},scrollY:0},matchMedia:()=>({matches:mobile,addEventListener(){}})});
 assert.equal(root.dataset.nexus,page);
 return {root,body};
}
test('all routes highlight the right page and expose mobile navigation without storage or backend',()=>{
 for(const page of pages){
  const {body}=setup(page,true),[rail,top,popup]=body.children;
  assert.deepEqual(rail.children.filter(e=>e['aria-current']).map(e=>e.href),[page+'.html']);
  top.firstChild.onclick();
  assert.equal(popup.open,true);
  assert.equal(popup.lastChild.querySelectorAll('a').length,14);
  popup.firstChild.value='آزمايشگاه پژوهش';popup.firstChild.oninput();
  assert.equal(popup.lastChild.querySelector('a').href,'research.html');
  popup.querySelector('button').onclick();assert.equal(popup.open,false);
 }
});
test('desktop toggle, search and no-results fallback',()=>{
 const {root,body}=setup('index',false),[,top,popup]=body.children;
 top.firstChild.onclick();assert.ok(root.classList.contains('nx-fold'));
 top.lastChild.onclick();popup.firstChild.value='xxxx-no-match';popup.firstChild.oninput();
 assert.equal(popup.lastChild.firstChild.tag,'p');
});
