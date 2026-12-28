import assert from 'node:assert/strict';
for(const name of ['paper-metadata','page-margins','table-regions','page-columns','reading-layout','reader-plan'])
  await import('../addon/content/'+name+'.js');

const page = {height:800,width:600,rotation:0};
const make = (id,original,bbox,p=1,type='paragraph') => ({id,original,translation:'',bbox,page:p,type});
const layout={status:'ready',pages:{1:page,2:page},blocks:{}};
const example = [
  make('a','RESEARCH ARTICLE',[50,25,160,36],1,'heading'),make('b','A brief study',[50,120,360,144]),
  make('c','A real sentence about the previous study.',[50,150,350,172]),
  make('d','Page 2 of 15',[470,22,520,34],2),make('e','Page 3 of 15',[470,140,520,152],2),
  make('f','1. Smith et al. 2020. Some references.',[50,735,240,758],2)
];
const plan=ZNRReaderPlan.build({blocks:example},{title:'A <i>brief</i> study'},layout);
assert.equal(plan.titleId,'b');
assert.deepEqual([...plan.owners.keys()],['a','d']);
assert.equal(ZNRReaderPlan.build({blocks:example},{title:'A brief study'},null).titleId,'b');
assert.deepEqual([...ZNRMargins.detect(example,{pages:{1:{...page,rotation:90}}})],[]);
const caption=make('cap','Table 1. Measurements',[50,200,220,214],1,'caption');
const data=[caption,...[0,1,2,3].map(n=>make('r'+n,'Sample '+n,[50,222+n*12,360,232+n*12]))];
assert.deepEqual(ZNRTables.detect(data,layout),[],'Ordinary lines below a caption are insufficient');
assert.deepEqual(ZNRTables.detect([caption],null),[]);
for(const b of data.slice(1))layout.blocks[b.id]={rects:[{rect:[50,90,95,100]},{rect:[102,90,111,100]}]};
assert.equal(ZNRTables.detect(data,layout)[0].ids.length,4);
assert.equal(ZNRTables.detect([...data,make('fig','',[42,216,390,280],1,'figure')],layout).length,0);
assert.equal(ZNRTables.detect(data,{...layout,pages:{1:{...page,rotation:180}}}).length,0);
assert.deepEqual(ZNRColumns.order(example,{}),example);
assert.deepEqual(ZNRColumns.order([],{}),[]);
assert.equal(ZNRReaderPlan.plainTitle('An <i>example</i> &amp; <sup>2</sup>'),'An example & 2');
console.log('Synthetic geometry, title and boundary checks passed');
