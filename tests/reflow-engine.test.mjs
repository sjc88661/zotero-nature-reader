import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {ReadingEngine} from '../backend/engine.mjs';
import {prepareReflow,currentReflow,runReflow} from '../backend/reflow.mjs';

const raw=(edits={})=>JSON.stringify({...ZNRAgentLayout.empty(),...edits});
const success=raw({roles:[['S002','heading']],joins:[['S003','S004']]});
const example=()=>['Sample article','Local observations','The rainfall was','lower than expected.','Conclusions'].map((original,i)=>({
  original,id:'S00'+(i+1),order:i,page:i<3?1:2,type:i?'paragraph':'heading',bbox:[40,150+(i%3)*40,250,175+(i%3)*40]
}));
async function setup(t,{autoReflow=true,response=success,failGuide=false}={}) {
  const workRoot=await fs.mkdtemp(path.join(os.tmpdir(),'znr-reflow-'));
  const pdfPath=path.join(workRoot,'sample.pdf');
  await fs.writeFile(pdfPath,'offline fixture');
  const events=[],model={async run({kind,prompt,signal}) {
    if (kind==='reflow') {
      events.push(kind);
      assert(!prompt.includes(workRoot));
      assert(!prompt.includes('Private conversation'));
      assert(prompt.includes('译文'));
      return typeof response==='function'?response(signal):response;
    }
    if (prompt.includes('paragraphContext')) {
      events.push('translate');
      return JSON.stringify({blocks:example().map(b=>({id:b.id,translation:'译文 '+b.id}))});
    }
    events.push('guide');
    return failGuide?'oops':JSON.stringify({overview:'sample',highlights:[]});
  }};
  const engine=new ReadingEngine({workRoot,model,extract:async()=>({blocks:example()})});
  t.after(async()=>{await engine.close(); await fs.rm(workRoot,{recursive:true,force:true});});
  await engine.start();
  const {key}=await engine.open({paper:{title:'Sample article',libraryID:1,itemKey:'TEST2026'},pdfPath,attachmentKey:'PDF20261'});
  const doc=engine.get(key);
  doc.chat.push({answer:'Private conversation',status:'complete'});
  engine.startReading(key,{autoReflow});
  await engine.jobs.get(key+':reading').promise;
  return {doc,key,engine,events,model,workRoot};
}
async function manual(engine,key) {
  const s=await engine.reflow(key,'start'); assert(s.busyReflow);
  await engine.jobs.get(key+':reflow').promise;
  return engine.snapshot(key);
}
test('translation → reflow → guide, can switch back and restart without changing a single stored paragraph', async t=>{
  const {doc,key,engine,events,workRoot,model}=await setup(t);
  assert.deepEqual(events,['translate','reflow','guide']);
  assert.equal(doc.reading.status,'complete'); assert.equal(doc.reflow.changes,2);
  const initial=structuredClone(doc.reading);
  const readMap=()=>fs.readFile(path.join(doc.directory,'source_map.json'),'utf8');
  const initialMap=await readMap();
  function view() {return ZNRReaderPlan.build(doc.reading,doc.paper,null,[],currentReflow(doc));}
  assert.equal(view().byId.get('S002').type,'heading');
  assert.equal(view().continuationOwners.get('S004'),'S003');
  await engine.reflow(key,'disable'); assert.equal(view().byId.get('S002').type,'paragraph');
  await engine.reflow(key,'enable'); assert.equal(view().byId.get('S002').type,'heading');
  assert.deepEqual(doc.reading,initial);
  assert.equal(await readMap(),initialMap);
  engine.startReading(key); assert.equal(events.length,3);
  const old=structuredClone(doc.reflow.plan);
  model.run=async()=>raw({moves:[['S002','S005']],roles:[['S003','<img>']],joins:[['S003','S666']]});
  const failed=await manual(engine,key);
  assert.equal(failed.reflow.status,'error');
  assert.deepEqual(failed.reflow.plan,old);
  assert.deepEqual(doc.reading,initial);
  doc.reflow.status='running';await engine.save(doc);await engine.close();
  const restarted=new ReadingEngine({workRoot,model});
  await restarted.start();
  assert.equal(restarted.snapshot(key).reflow.status,'interrupted');
  assert.deepEqual(restarted.snapshot(key).reflow.plan,old);
  restarted.get(key).reading.blocks[2].translation+=' changed';
  assert.equal(restarted.snapshot(key).reflow,null);
  await restarted.close();
});
test('disabled automatic pass, guide error, manual reflow and retry without further auto calls', async t=>{
  const {doc,key,engine,events}=await setup(t,{autoReflow:false,failGuide:true});
  assert.deepEqual(events,['translate','guide']);
  assert.equal(doc.reading.status,'error');
  assert.equal((await manual(engine,key)).reflow.status,'complete');
  engine.startReading(key);await engine.jobs.get(key+':reading').promise;
  assert.deepEqual(events,['translate','guide','reflow','guide']);
  doc.reading.blocks[1].status='pending';
  await assert.rejects(engine.reflow(key,'start'),/翻译/);
});
test('bad response cannot interrupt guide generation, reflow retries can be stopped independently',async t=>{
  const {doc,key,engine,events,model}=await setup(t,{response:'no'});
  assert.equal(doc.reflow.status,'error');assert.equal(doc.reading.status,'complete');
  assert.deepEqual(events,['translate','reflow','guide']);
  const started=Promise.withResolvers();
  model.run=({signal})=>new Promise((resolve,reject)=>{
    started.resolve();signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  });
  await engine.reflow(key,'start');
  const job=engine.jobs.get(key+':reflow');
  await started.promise;
  await engine.reflow(key,'start');assert.equal(engine.jobs.get(key+':reflow'),job);
  assert.throws(()=>engine.startReading(key),/重排/);
  await engine.reflow(key,'cancel'); await job.promise;
  assert.equal(doc.reflow.status,'interrupted');assert.equal(doc.reading.status,'complete');
  assert(!engine.snapshot(key).busyReflow);
});
test('only valid same-page moves and adjacent joins survive, referenced text is untouched',()=>{
  const blocks=example();const r={id:'test',blocks},before=structuredClone(blocks);
  const base=ZNRReaderPlan.build(r,{title:blocks[0].original},null);
  const edits=JSON.parse(raw({roles:[['S001','paragraph'],['S003','note']],moves:[['S003','S002'],['S003','S004']],joins:[['S003','S004']]}));
  const {view,changes,skipped}=ZNRAgentLayout.project(base,null,edits);
  assert.deepEqual(view.blocks.map(b=>b.id),['S001','S003','S002','S004','S005']);
  assert.equal(changes,1);assert.equal(skipped,4);assert.deepEqual(blocks,before);
});
test('large document retains the seam between batches and never accepts partial or invented content',async()=>{
  const blocks=Array.from({length:700},(_,i)=>({...example()[2],id:'S'+i,order:i,page:1+Math.floor(i/25),original:'The rainfall was '+i+' over the previous summer'}));
  const doc={paper:{title:'Rain'},reading:{id:'r',blocks}};
  const {batches}=prepareReflow(doc,null);
  assert(batches.length>1); assert.equal(batches.flatMap(b=>b.rows).length,blocks.length);
  for (let i=1;i<batches.length;i++) assert.deepEqual(batches[i].overlap,batches[i-1].rows.at(-1));
  let batch=0;
  await assert.rejects(runReflow(doc,null,{run:async()=>batch++ ? '{"roles":[]}' : raw()},new AbortController().signal,()=>{}),/不完整/);
});
