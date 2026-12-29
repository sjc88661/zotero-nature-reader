// A disposable server on loopback, a synthetic document, and an in-memory LLM.
// Run with npm run test:service
import {apply} from '../backend/plugin.mjs';
import {layoutContentHash} from '../backend/layout.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';

const home=await fs.mkdtemp(path.join(os.tmpdir(),'nature-test-home-'));
const key='1-TEST2026-ATTACH26-0000000000000000', root=path.join(home,'work',key);
const blocks=['Coastal cities','Key observations','We collected local records.'].map((original,i)=>({
  id:'S00'+(i+1),type:i?'paragraph':'heading',translation:'译文'+i,page:1,original,order:i,
  bbox:[80,80+30*i,390,102+30*i],status:'complete'
}));
const paper={libraryID:1,itemKey:'TEST2026',title:blocks[0].original};
const reading={id:'ATTACH26:0',title:paper.title,revision:1,status:'complete',blocks,totalBlocks:3,doneBlocks:3,assets:[],notes:[]};
const doc={key,version:1,paper,paperId:'1:TEST2026',attachmentKey:'ATTACH26',fingerprint:'0',reading,readingOrderVersion:4};
const layout={version:1,mappingVersion:2,status:'ready',contentHash:layoutContentHash(blocks),fingerprint:'0',pages:{1:{width:612,height:792}},blocks:{},fonts:[]};
let shutdown, calls=0;
try {
  await fs.mkdir(root,{recursive:true});
  await fs.writeFile(path.join(root,'document.json'),JSON.stringify(doc));
  await fs.writeFile(path.join(root,'layout-v1.json'),JSON.stringify(layout));
  const ctx={
    effect:fn=>{shutdown=fn();},
    agentDefaultModel:{currentSelection:()=>({provider:'fake',model:'local'})},
    llm:{async *stream(request){
      calls++;
      assert.equal(request.messages.length,1);assert(!request.tools);
      assert(request.messages[0].content[0].text.includes('Key observations'));
      yield {type:'block-start',index:0,blockType:'text'};
      yield {type:'text-delta',index:0,text:JSON.stringify({roles:[['S002','heading']],joins:[],breaks:[],moves:[],captions:[]})};
      yield {type:'finish',reason:{kind:'stop'}};
    }}
  };
  // Supply only synthetic file names and text in a disposable profile.
  const skillRoot=path.join(home,'skills');
  for (const file of ['nature-reader/SKILL.md','nature-reader/static/core/principles.md',
    'nature-reader/static/core/workflow.md','nature-reader/static/core/output-contract.md',
    'nature-reader/static/fragments/source/pdf-text.md','nature-reader/references/grounding-rules.md',
    'nature-shared/core/terminology-ledger.md']) {
    const stub=path.join(skillRoot,file);
    await fs.mkdir(path.dirname(stub),{recursive:true});
    await fs.writeFile(stub,'Test fixture');
  }
  await apply(ctx,{workRoot:path.join(home,'work'),dshHome:home,skillRoot});
  const connection=JSON.parse(await fs.readFile(path.join(home,'zotero-nature','connection.json')));
  assert.match(connection.url,/^http:\/\/127\.0\.0\.1:\d+$/);
  const request=async (url,body)=>{
    const reply=await fetch(connection.url+url,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      headers:{Authorization:'Bearer '+connection.token,'Content-Type':'application/json'}});
    assert(reply.ok);return reply.json();
  };
  const route='/paper/'+key;
  assert.equal((await request('/health')).version,'0.2.18');
  const snapshot=await request(route);
  assert.equal(snapshot.reflowAvailable,true);assert.equal(calls,0);
  const start=await request(route+'/reflow',{mode:'start'});
  assert(start.busyReflow);
  let done;
  for (let i=0;i<100;i++) {
    done=await request(route+'?revision='+start.revision);
    if (!done.unchanged && !done.busyReflow) break;
    await wait(20);
  }
  assert.equal(done.reflow.status,'complete',done.reflow.error);
  assert.deepEqual(done.reflow.plan.roles,[['S002','heading']]);
  assert.equal((await request(route+'/reflow',{mode:'disable'})).reflow.enabled,false);
  assert.equal((await request(route+'/reflow',{mode:'enable'})).reflow.enabled,true);
  assert.deepEqual((await request(route)).reading.blocks,blocks);
  assert.equal(calls,1);
  console.log('Isolated local service passed: start, poll, validate, switch, one simulated model call.');
} finally {
  await shutdown?.();
  await fs.rm(home,{recursive:true,force:true});
}
