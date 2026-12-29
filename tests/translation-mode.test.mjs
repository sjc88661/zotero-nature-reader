import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import fs from 'node:fs';

function setup() {
  const frames = new Map(), files = new Map();
  const sandbox = {
    Zotero:{getMainWindow:()=>({}), DataDirectory:{dir:'/mock'}, logError:e=>{throw e;}},
    Services:{prefs:{getStringPref:()=> '{}',getBoolPref:()=>true}},
    IOUtils:{writeUTF8:async(file,value)=>files.set(file,JSON.parse(value))},
    ZNRAnnotations:class {rows=new Map();data={undo:[]};},
    PathUtils:path, structuredClone
  };
  vm.runInNewContext(fs.readFileSync(new URL('../addon/content/runtime.js',import.meta.url),'utf8'),sandbox);
  const app = new sandbox.ZNRRuntime();
  app.request=app.bridge=()=>assert.fail('Display switches must work offline and without archival');
  app.emitDocument=(frame,data)=>frames.set(frame,structuredClone(data));
  const frame=()=>({style:{},setAttribute(){},hidden:false});
  function attach(key,translation) {
    const binding={key,reader:{},mode:'pdf',width:315,paper:{title:key},viewer:frame(),sidebar:frame(),
      handle:frame(),source:frame(),oldVisibility:'visible',parent:{getBoundingClientRect:()=>({width:1080,height:680})}};
    const snapshot={reading:{id:key,revision:3,blocks:[{original:'Example',translation,id:'S01'}]},
      reflow:{enabled:true,revision:4},chat:[]};
    app.bindings.set(binding.reader,binding);
    app.known.set(key,{key,mode:'pdf',snapshot});
    return binding;
  }
  return {app,attach,frames,files};
}

test('纯译文逐篇保存，定位正文保留模式，切换不调用模型、不修改文献或归档', async()=>{
  const {app,attach,frames,files}=setup();
  const a=attach('A','示例'), b=attach('B','');
  const original=JSON.stringify(app.known.get('A').snapshot);
  const choose=async(binding,mode)=>{
    await app.action(binding,{action:'mode',paperKey:binding.key,mode});
    await app.saveTail;
  };
  await choose(a,'bilingual');
  assert.equal(frames.get(a.viewer).mode,'bilingual');
  await choose(a,'translation');
  assert.equal(frames.get(a.viewer).mode,'translation');
  assert.equal(frames.get(a.sidebar).mode,'translation');
  assert.equal(frames.get(a.sidebar).reading.hasTranslation,true);
  assert.equal(a.viewer.hidden,false);assert.equal(a.source.style.visibility,'hidden');
  await app.action(a,{action:'locate',blockId:'S01'});
  assert.equal(frames.get(a.viewer).mode,'translation');
  assert.equal(frames.get(a.viewer).navigation.blockId,'S01');
  await choose(b,'translation');
  assert.equal(b.mode,'pdf');
  assert.deepEqual(files.get(app.statePath).documents.map(d=>d.mode),['translation','pdf']);
  await assert.rejects(app.action(b,{action:'mode',mode:'translation',paperKey:'A'}),/文献已切换/);
  await choose(a,'bilingual');
  assert.equal(frames.get(a.viewer).mode,'bilingual');
  await choose(a,'pdf');
  assert.equal(a.viewer.hidden,true); assert.equal(a.source.style.visibility,'visible');
  assert.equal(JSON.stringify(app.known.get('A').snapshot),original);
});

test('切换语言时忽略较早完成的绘制和上一份文献的延迟滚动记录', async()=>{
  const {app,attach,frames}=setup();
  const a=attach('A','已有译文');
  let ready;
  app.tableViews=()=>new Promise(resolve=>{ready=resolve;});
  a.mode='bilingual';
  const stale=app.emitReader(a);
  app.tableViews=async()=>[];
  await app.action(a,{action:'mode',mode:'translation',paperKey:'A'});
  ready([]);await stale;
  assert.equal(frames.get(a.viewer).mode,'translation');
  await app.action(a,{action:'position',paperKey:'B',position:{scrollTop:460}});
  assert.equal(app.known.get('A').position,undefined);
});
