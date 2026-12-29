import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareReflow, runReflow} from '../backend/reflow.mjs';

const id = i => 'S' + String(i).padStart(3, '0');
const chain = (start, count) => Array.from({length: count}, (_, i) =>
  [id(start + i), id(start + i + 1)]);
const edits = patch => ({...ZNRAgentLayout.empty(), ...patch});
const sample = (count = 30) => ({
  paper: {title: 'Coastal observations'},
  reading: {id: 'sample', blocks: Array.from({length: count}, (_, i) => ({
    id: id(i), order: i, page: 1 + Math.floor(i / 30), type: 'paragraph',
    original: 'An observation from the coast ' + i, translation: '海岸观测记录 ' + i,
  }))},
});
function run(doc, response, signal = new AbortController().signal) {
  return runReflow(doc, null, {run: async request => JSON.stringify(
    typeof response === 'function' ? response(request) : response
  )}, signal, () => {});
}

test('超长合并整串跳过，保留八个以内的独立合并和其他修改', () => {
  const doc = sample();
  const {base} = prepareReflow(doc, null);
  const untouched = structuredClone(doc);
  const good = chain(11, 8);
  const input = edits({
    roles: [[id(10), 'heading']],
    joins: [...chain(0, 9), ...good, ...chain(20, 9)].reverse(),
  });
  const {view, accepted, changes, skipped, skippedLongJoins} = ZNRAgentLayout.project(base, null, input);
  assert.equal(skipped, 18);
  assert.equal(skippedLongJoins, 18);
  assert.equal(changes, 9);
  assert.deepEqual(accepted.joins, good.toReversed());
  assert.deepEqual([...view.continuations.keys()], [id(11)]);
  assert.equal(view.continuations.get(id(11)).length, 9);
  assert.equal(view.byId.get(id(10)).type, 'heading');
  const replay = ZNRAgentLayout.project(base, null, accepted);
  assert.equal(replay.skipped, 0);
  assert.deepEqual(replay.view, view);
  assert.deepEqual(doc, untouched);
});

test('分批边界同样检测整串，保留合法标题，按原批次数请求模型', async () => {
  const doc = sample(700);
  const {batches} = prepareReflow(doc, null);
  assert(batches.length > 1);
  const seam = batches[0].rows.length;
  const joins = chain(seam - 5, 10);
  let calls = 0;
  const result = await run(doc, ({prompt}) => {
    assert.match(prompt, /语意分段/);
    assert.match(prompt, /连续新增合并最多 8 对/);
    const rows = new Set(batches[calls++].rows.map(row => row[0]));
    return edits({
      roles: rows.has(id(1)) ? [[id(1), 'heading']] : [],
      joins: joins.filter(([, target]) => rows.has(target)),
    });
  });
  assert.equal(calls, batches.length);
  assert.equal(result.skipped, 10);
  assert.equal(result.changes, 1);
  assert.deepEqual(result.plan, {version: 1, readingId: 'sample',
    ...edits({roles: [[id(1), 'heading']]})});
});

test('超长合并不抵消坏编号、错位、结构错误和取消保护', async () => {
  const doc = sample();
  const valid = {roles: [[id(11), 'heading']], joins: chain(0, 9)};
  const oneBad = await run(doc, edits({...valid, moves: [['unknown', id(1)]]}));
  assert.equal(oneBad.changes, 1);
  assert.equal(oneBad.skipped, 10);
  const bad = edits({...valid, joins: [...valid.joins, [id(12), id(15)], ['unknown', id(5)]]});
  await assert.rejects(run(doc, bad), /定位检查/);
  await assert.rejects(run(doc, valid), /不完整/);
  const controller = new AbortController();
  await assert.rejects(run(doc, () => {
    controller.abort();
    return edits(valid);
  }, controller.signal), {name: 'AbortError'});
});

test('全部超限时不以空方案覆盖已有排版', async () => {
  const doc = sample();
  doc.reflow = await run(doc, edits({roles: [[id(20), 'heading']]}));
  const old = structuredClone(doc.reflow);
  const excessive = edits({joins: chain(0, 9)});
  const {base} = prepareReflow(doc, null);
  const projected = ZNRAgentLayout.project(base, null, excessive);
  assert.equal(projected.view, base);
  assert.equal(projected.changes, 0);
  assert.equal(projected.skipped, 9);
  assert.deepEqual(projected.accepted, edits({}));
  await assert.rejects(run(doc, excessive), /连续合并过多/);
  assert.deepEqual(doc.reflow, old);
});

test('模型与阅读器共用本地版式，多行标题和署名不进入任务，正文修正后仍完整', async () => {
  const doc = sample(9);
  doc.paper = {title: 'The changing patterns of coastal weather', authors: ['Dana Grey']};
  const source = ['The changing', 'patterns of', 'coastal weather', 'Dana Grey', 'Observations'];
  source.forEach((original,i) => Object.assign(doc.reading.blocks[i], {
    type: i < 4 ? 'heading' : 'paragraph', original,
  }));
  const untouched = structuredClone(doc);
  const {base, batches} = prepareReflow(doc, null);
  assert.deepEqual(batches[0].rows.map(row => row[0]), [4,5,6,7,8].map(id));
  assert.equal(base.titleId, id(0));
  assert.equal(base.owners.get(id(3)), base.metadataKey);
  const proposed = edits({
    roles: [[id(1), 'paragraph'], [id(3), 'paragraph'], [id(4), 'heading']],
    moves: [[id(2), id(5)], [id(6), id(1)]],
    breaks: [[id(0), id(1)]],
    joins: [[id(1), id(2)], [id(5), id(6)]],
  });
  const {view, skipped, changes} = ZNRAgentLayout.project(base, null, proposed);
  assert.equal(skipped, 6);
  assert.equal(changes, 2);
  assert.deepEqual(view.continuations.get(id(0)).map(b => b.id), [0,1,2].map(id));
  for (const i of [0,1,2]) assert.equal(view.continuationOwners.get(id(i)), id(0));
  assert.equal(view.byId.get(id(4)).type, 'heading');
  assert.equal(view.continuationOwners.get(id(6)), id(5));
  const result = await run(doc, ({prompt}) => {
    for (const text of source.slice(0,4)) assert(!prompt.includes(text));
    return edits({roles: [[id(4), 'heading']], joins: [[id(5), id(6)]]});
  });
  const local = ZNRDisplay.arrange(
    ZNRReaderPlan.build(doc.reading, doc.paper, null, []), doc.paper, null, null);
  const replay = ZNRAgentLayout.apply(local, doc.reading, null, {...result, enabled: true});
  assert.deepEqual(replay, view);
  assert.deepEqual(doc, untouched);
});
