import test from 'node:test';
import assert from 'node:assert/strict';
await import('../addon/content/page-margins.js');

const size = { width:600, height:800, rotation:0 };
const layout = {pages:{1:size,2:size,3:{width:1200,height:1600},4:{...size,rotation:90}}};
const crop = (id,page,bbox,extra={}) => ({
  id, page, bbox, type:'figure', asset:id+'.png', original:'', translation:'', ...extra
});
const note = (id,original,bbox,page=1) => ({ id, original, bbox, page, type:'note' });

test('同一刊头可被识别成不同种类的图片，折入附注后原图和图解不变', () => {
  const blocks = [
    crop('T1',1,[43,25,551,41],{type:'table',readingNote:{text:'保留图解'}}),
    note('N1','12',[500,32,520,40]),
    crop('F2',2,[44,19,552,38]),
    crop('F3',3,[86,38,1102,76]),
    crop('F4',4,[44,19,552,38])
  ];
  const original = structuredClone(blocks);
  assert.deepEqual(ZNRMargins.mastheads(blocks,layout), new Set(['T1','F2','F3']));
  assert.deepEqual(ZNRMargins.detect(blocks,layout), new Set(['T1','N1','F2','F3']));
  assert.deepEqual(blocks,original);
});

test('重复页脚和首页出版信息需有独立证据', () => {
  const top = [40,18,560,36], bottom = [40,754,560,774];
  const blocks = [crop('H1',1,top),crop('F1',1,bottom),crop('H2',2,top)];
  const url = note('N1','example.org/research',[48,757,190,772]);
  const page = note('N2','127',[534,757,556,772]);
  assert.deepEqual(ZNRMargins.mastheads([...blocks,url],layout), new Set(['H1','H2']));
  assert.deepEqual(ZNRMargins.mastheads([...blocks,url,page],layout), new Set(['H1','H2','F1']));
  assert.deepEqual(ZNRMargins.mastheads([blocks[1],url,page],layout), new Set());
  assert.deepEqual(ZNRMargins.mastheads([blocks[1],crop('F2',2,bottom)],layout), new Set(['F1','F2']));
});

test('保留单页图片、图注、公式、正文和几何信息不足的区域', () => {
  const banner = [40,18,560,36];
  const blocks = [crop('H1',1,banner),crop('H1b',1,banner),
    crop('H2',2,banner,{captionIds:['C1']}),crop('F2',2,banner,{visualParentId:'C1'}),
    crop('E2',2,banner,{type:'equation'}),crop('T2',2,banner,{translation:'表格 2'}),
    crop('F3',2,[0,0,600,62]),crop('F4',2,[22,18,270,34]),
    crop('F5',2,[40,118,560,136]),crop('F6',2,[40,18,NaN,36]),
    crop('F7',2,[40,18,560,14]),crop('F8',2,[40,44,560,60])];
  assert.deepEqual(ZNRMargins.mastheads(blocks,layout), new Set());
  assert.deepEqual(ZNRMargins.mastheads(blocks,null), new Set());
});
