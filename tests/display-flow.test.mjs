import test from 'node:test';
import assert from 'node:assert/strict';
for (const f of ['paper-metadata','page-margins','page-columns','reading-layout','reader-plan','agent-layout','display-flow']) {
  await import('../addon/content/'+f+'.js');
}
const page={width:600,height:800,rotation:0};
const paper={title:'How oceans change with seasons',authors:['Lina River','Kai Lake']};
function plan(blocks) {
  const layout={status:'ready',pages:{1:page},blocks:{}};
  const before=JSON.stringify(blocks);
  const base=ZNRReaderPlan.build({blocks},paper,layout);
  const out=ZNRDisplay.arrange(base,paper,layout,null);
  assert.equal(JSON.stringify(blocks),before);
  assert.equal(out.byId.size,blocks.length);
  assert.deepEqual(out.blocks.map(b=>b.id).sort(),blocks.map(b=>b.id).sort());
  return out;
}
const b=(id,type,original,translation,bbox)=>({id,type,page:1,original,translation,bbox});
test('A title has to match all lines, followed by verified byline and a boxed abstract',()=>{
  const blocks=[
    b('S01','heading','How oceans','海洋',[44,60,280,80]),
    b('S02','heading','change with seasons','如何随季节变化',[44,80,310,100]),
    b('S03','heading','Lina River • Kai Lake','作者',[44,125,295,145]),
    {...b('F01','figure','','',[150,150,550,450]),asset:'abstract.png'},
    b('S04','paragraph','1.2 |','1.2 |',[55,465,84,476]),
    b('S05','heading','Experiments','实验',[89,465,200,476]),
    b('S06','note','Abstract','摘要',[160,164,210,178]),
    b('S07','note','The ocean becomes warmer in the summer. '.repeat(4),'夏季水温较高。',[160,185,535,265]),
    b('S08','note','We used a thermometer to measure its temperature.','我们测量了水温。',[160,270,535,305]),
    b('S09','note','KEYWORDS','关键词',[160,320,230,330]),
    b('S10','note','temperature, ocean','温度，海洋',[160,340,422,350]),
  ];
  const out=plan(blocks);
  assert.equal(out.titleId,'S01');
  assert.equal(out.owners.get('S03'),out.metadataKey);
  assert.equal(out.owners.get('F01'),out.metadataKey);
  assert.deepEqual(out.continuations.get('S07').map(v=>v.id),['S07','S08']);
  assert.equal(out.continuationOwners.get('S05'),'S04');
  assert.equal(out.byId.get('S04').type,'heading');
  assert.deepEqual(out.blocks.filter(b=>!out.owners.has(b.id)).map(b=>b.id),['S01','S02','S06','S07','S08','S09','S10','S04','S05']);
  const untouched=plan(blocks.map(x=>x.asset?{...x,captionIds:['C01']}:x));
  assert(!untouched.owners.has('F01'));
  assert.equal(untouched.byId.get('S06').type,'note');
  assert.deepEqual(ZNRDisplay.titleParts(blocks.slice(0,1),paper.title),[]);
});
test('Chinese pauses preserve offsets, decimal numbers, references and short paragraphs',()=>{
  const text='第一段介绍站点的环境与测量方法（温度计说明。精度为 0.2 °C），连续采样五天。'.repeat(22);
  const cuts=ZNRDisplay.pauses(text);
  assert(cuts.length>=3);
  for (const start of cuts) assert.equal(text.slice(start-3,start),'五天。');
  assert.deepEqual(ZNRDisplay.pauses('只有一句。'),[]);
  assert.deepEqual(ZNRDisplay.pauses('含量为 0.1%，'.repeat(80)),[]);
});
test('A numbered item in another column cannot attach to a heading',()=>{
  const out=plan([b('S01','paragraph','3 |','3 |',[50,310,65,322]),b('S02','heading','Summary','摘要',[307,310,440,322])]);
  assert(!out.continuations.size);
});
