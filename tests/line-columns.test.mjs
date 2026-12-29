import assert from 'node:assert/strict';
import test from 'node:test';
import '../addon/content/page-columns.js';

const layout = {pages: {1: {width: 600, height: 800}}};
const line = (id, x, y, original, type = 'paragraph', width = 244) =>
  ({id, page: 1, type, bbox: [x, y, x + width, y + 8], original});
const left = [
  line('L1', 46, 656, 'The station on the mountain recorded'),
  line('L2', 46, 669, 'the highest rainfall in the region.'),
];
const right = [
  line('R1', 308, 630, 'A second series of daily measurements'),
  line('R2', 308, 643, 'was recorded near the seashore and'),
  line('R3', 308, 656, 'compared with measurements previously taken from'),
  line('R4', 308, 669, 'the station near the forest.'),
];
const mixed = [left[0], right[2], left[1], right[3]];
const order = (blocks, omitted) => ZNRColumns.order(blocks, layout, omitted);

test('逐行双栏先左后右，保留栏首编号、标题和源对象', () => {
  const number = line('N', 46, 630, '1 |', 'paragraph', 15);
  const title = line('H', 70, 630, 'Results', 'heading', 130);
  const blocks = [number, title, ...right.slice(0, 2), ...mixed];
  blocks.forEach((b, order) => { b.order = order; });
  const saved = structuredClone(blocks);
  const sorted = order(blocks);
  assert.deepEqual(sorted, [number, title, ...left, ...right]);
  assert.deepEqual(order(sorted), sorted);
  assert.deepEqual(blocks, saved);
  for (const b of sorted) assert.equal(b, blocks[b.order]);
});

test('跨栏图表和留白隔开各自的双栏区域', () => {
  const upper = mixed.map(b => ({...b, id: 'top-' + b.id, bbox: b.bbox.map((n,i) => i % 2 ? n - 180 : n)}));
  for (const separator of [[], [line('T', 46, 510, '', 'table', 506)]]) {
    const result = order([...upper, ...separator, ...mixed]);
    assert.deepEqual(result, [upper[0], upper[2], upper[1], upper[3], ...separator, ...left, ...right.slice(2)]);
  }
});

test('排除表格、图注、边注、参考文献和证据不足的短行', () => {
  const unchanged = blocks => assert.deepEqual(order(blocks), blocks);
  for (const type of ['figure', 'caption', 'table', 'note']) {
    unchanged([mixed[0], line('X', 46, 666, 'Data', type), ...mixed.slice(1)]);
  }
  assert.deepEqual(order(mixed, new Set(['R3'])), mixed);
  unchanged(mixed.map(b => ({...b, original: '[4] ' + b.original})));
  unchanged(mixed.map(b => ({...b, original: b.original + '.'})));
  unchanged(mixed.map(b => ({...b, original: 'Series 1 2 3 4 5 6 7 8 9'})));
  unchanged(mixed.slice(0, 3));
  unchanged(mixed.map(b => b.id.startsWith('R') ? {...b, bbox: [290, b.bbox[1], 534, b.bbox[3]]} : b));
  unchanged(mixed.map(b => b.id.startsWith('R') ? {...b, original: 'This is a separate heading'} : b));
  unchanged([mixed[0], line('cell', 46, 656, 'Another cell at the same height'), ...mixed.slice(1)]);
  assert.deepEqual(ZNRColumns.order(mixed, {pages: {1: {...layout.pages[1], rotation: 90}}}), mixed);
});
