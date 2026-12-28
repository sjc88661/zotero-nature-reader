// Run with PLAYWRIGHT_PATH=/path/to/playwright node tests/reflow-ui.mjs
// Exercise the packaged reader, with a synthetic document and no host or model.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const content = path.resolve(import.meta.dirname, '../addon/content');
const blocks = [
  ['S001', 'Annual rainfall in coastal towns', '沿海城镇年降雨量'],
  ['S002', 'We compared two coastal towns.', '我们比较了两个沿海城镇。'],
  ['S003', 'Study area and design', '研究区域与设计'],
  ['S004', 'Each town had two weather stations.', '每个城镇有两个气象站。'],
].map(([id, original, translation], i) => ({
  id, original, translation, page: 1, order: i, status: 'complete',
  type: i ? 'paragraph' : 'heading', bbox: [48, 110 + i * 50, 352, 126 + i * 50],
}));
const target = blocks[2];
const state = {
  key: 'reflow-ui', paper: {title: blocks[0].original, authors: []},
  reading: {id: 'reading-1', revision: 5, status: 'complete', blocks, doneBlocks: 4, totalBlocks: 4},
  layout: {status: 'ready', revision: 'layout-1', pages: {1: {width: 600, height: 800, rotation: 0}}, blocks: {}},
  appearance: {fontSize: 20}, assets: {}, fonts: {}, tableViews: [],
  annotations: [{
    key: 'TEST', color: '#ffd400', paragraphRefs: [], segments: [
      {blockId: target.id, language: 'original', start: 6, end: 10, text: 'area'},
      {blockId: target.id, language: 'translation', start: 2, end: 4, text: '区域'},
    ],
  }],
};
const plan = {
  version: 1, readingId: state.reading.id, roles: [[target.id, 'heading']],
  moves: [], joins: [], breaks: [], captions: [],
};

const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--disable-background-networking']});
try {
  const context = await browser.newContext({offline: true, viewport: {width: 800, height: 780}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url());
    const file = pathname.slice(1);
    if (origin !== 'http://localhost' || !/^[a-z-]+\.(js|css|xhtml)$/.test(file)) return route.abort();
    return route.fulfill({
      contentType: file.endsWith('.xhtml') ? 'application/xhtml+xml; charset=utf-8'
        : file.endsWith('.js') ? 'text/javascript' : 'text/css',
      body: fs.readFileSync(path.join(content, file), 'utf8').replaceAll('chrome://zotero-nature/content/', '/'),
    });
  });
  await page.goto('http://localhost/reader.xhtml');

  // Select across both boundaries of a saved highlight, then keep the selection
  // alive through a DOM replacement. Offsets must still index the PDF strings.
  const select = language => page.evaluate(({id, language}) => {
    const text = document.getElementById('source-' + id).querySelector('.' + language);
    const range = document.createRange();
    range.setStart(text.firstChild.firstChild, 1);
    range.setEnd(text.lastChild.firstChild, 1);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    return ZNRTools.capture()?.segments;
  }, {id: target.id, language});

  async function render(enabled, selected, currentPlan = plan) {
    const reflow = enabled === undefined ? undefined
      : {status: 'complete', enabled, hasPlan: true, revision: 1, changes: 1, plan: currentPlan};
    const report = await page.evaluate(detail => {
      document.dispatchEvent(new CustomEvent('znr-state', {detail}));
      const nodes = [...document.querySelectorAll('#reading-body [id^="source-"]')];
      return {
        text: nodes.map(n => [n.id, n.querySelector('.original')?.textContent, n.querySelector('.translation')?.textContent]),
        headings: nodes.filter(n => n.matches('.heading') && n.querySelector('h2')).map(n => n.dataset.id),
        outline: [...document.querySelectorAll('#outline button')].map(n => n.textContent),
        marked: [...document.querySelectorAll('#reading-body .user-highlight')].map(n => n.textContent),
        selection: ZNRTools.capture()?.segments,
        error: document.getElementById('feedback-text').textContent,
      };
    }, JSON.stringify({...state, reflow}));
    assert.deepEqual(errors, []);
    assert.equal(report.error, '');
    assert.deepEqual(report.text, blocks.map(b => ['source-' + b.id, b.original, b.translation]));
    const active = !!enabled && currentPlan.readingId === state.reading.id;
    assert.equal((await page.locator('#reading-status').textContent())==='智能排版',active);
    assert.deepEqual(report.headings, active ? [target.id] : []);
    assert.equal(report.outline.includes(target.translation), active);
    assert.deepEqual(report.marked, ['area', '区域']);
    if (selected) assert.deepEqual(report.selection, selected);
  }

  await render();
  // Flip only enabled, leaving both the document and plan revisions unchanged.
  for (const language of ['original', 'translation']) {
    const selection = await select(language);
    const end = language === 'original' ? 11 : 5;
    assert.deepEqual(selection, [{
      blockId: target.id, page: 1, language, start: 1, end, text: target[language].slice(1, end),
    }]);
    await render(true, selection);
    await render(false, selection);
  }
  await render(true, null, {...plan, readingId: 'an-earlier-reading'});

  // A separate offline reading has a stored but wrong paragraph break, two
  // interleaved fragments, a loose caption and a footer in the body text.
  const sources = [
    ['S101', 'Rain gauge readings', '雨量计读数', 'heading'],
    ['S102', 'The gauge recorded', '雨量计记录了'],
    ['S103', 'We checked the readings.', '我们核对了读数。'],
    ['S104', 'daily rainfall.', '每日降雨量。'],
    ['S105', 'The first station was inland.', '第一站位于内陆。'],
    ['S106', 'The second was on the coast.', '第二站位于海岸。'],
    ['F001', '', '', 'figure'],
    ['C001', 'Figure 1. Rainfall totals.', '图 1. 总降雨量。', 'caption'],
    ['S107', 'Weather bulletin', '天气公报'],
  ].map(([id, original, translation, type = 'paragraph'], i) => ({
    id, original, translation, type, page: 1, order: i, status: 'complete',
    bbox: id === 'S107' ? [50, 754, 190, 766] : [50, 100 + 50*i, 380, 130 + 50*i],
    ...(type === 'figure' ? {asset: 'rain.svg', captionIds: []} : {}),
  }));
  const reading = {
    id: 'reading-2', revision: 7, status: 'complete', blocks: sources,
    doneBlocks: sources.length, totalBlocks: sources.length,
    flow: {version: 2, folded: [], paragraphs: [['S105', 'S106']]},
  };
  const image = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect x="10" y="20" width="24" height="70" fill="blue"/></svg>');
  const second = {...state, key: 'reflow-ui-2', annotations: [], reading, paper: {title: sources[0].original}, assets: {'rain.svg': image}};
  const changes = {
    version: 1, readingId: reading.id, roles: [['S107', 'note']], captions: [['F001', 'C001']],
    moves: [['S104', 'S103']], joins: [['S102', 'S104']], breaks: [['S105', 'S106']],
  };
  const caption = sources.find(b => b.id === 'C001');
  async function checkFlow(enabled) {
    const reflow = {status: 'complete', enabled, revision: 2, hasPlan: true, changes: 5, plan: changes};
    const report = await page.evaluate(detail => {
      document.dispatchEvent(new CustomEvent('znr-state', {detail}));
      const body = document.getElementById('reading-body');
      const anchors = [...body.querySelectorAll('[id^="source-"]')];
      // A continuation has a separate source span for each language and ID.
      const strings = [...body.querySelectorAll('.source-block > .original, .source-block > .translation, .source-part')]
        .map(n => [n.dataset.sourceId || n.parentNode.dataset.id, n.classList.contains('original') ? 'original' : 'translation', n.textContent]);
      return {
        order: anchors.map(n => n.id.slice(7)), strings,
        pairs: [...body.querySelectorAll('.continuation-paragraph')].map(group =>
          [...group.querySelectorAll('.source-part.original')].map(n => n.dataset.sourceId)),
        standalone: body.querySelectorAll(':scope > #source-C001').length,
        nested: body.querySelectorAll('#source-F001 > #source-C001').length,
        footer: !!body.querySelector('.fragment-group #source-S107'),
        nav: document.getElementById('figure-outline').textContent,
        error: document.getElementById('feedback-text').textContent,
      };
    }, JSON.stringify({...second, reflow}));
    assert.deepEqual(errors, []);
    assert.equal(report.error, '');
    const order = sources.map(b => b.id);
    if (enabled) [order[2], order[3]] = [order[3], order[2]];
    assert.deepEqual(report.order, order);
    assert.deepEqual(report.pairs, enabled ? [['S102', 'S104']] : [['S105', 'S106']]);
    assert.equal(report.footer, enabled);
    assert.equal(report.standalone, Number(!enabled));
    assert.equal(report.nested, Number(enabled));
    assert.equal(report.nav.includes(caption.translation), enabled);
    assert.deepEqual(report.strings.sort(), sources.filter(b => b.original).flatMap(b =>
      [[b.id, 'original', b.original], [b.id, 'translation', b.translation]]).sort());
  }
  await checkFlow(false);
  // This source changes position and becomes the second span in a joint
  // paragraph. The offset must continue to be relative to its own source.
  const moved = await page.evaluate(() => {
    const text = document.querySelector('#source-S104 .original span').firstChild;
    const range = document.createRange();
    range.setStart(text, 6);
    range.setEnd(text, 14);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    return ZNRTools.capture().segments;
  });
  assert.deepEqual(moved, [{blockId: 'S104', page: 1, language: 'original', start: 6, end: 14, text: 'rainfall'}]);
  for (const enabled of [true, false]) {
    await checkFlow(enabled);
    assert.deepEqual(await page.evaluate(() => ZNRTools.capture()?.segments), moved);
  }
  await checkFlow(true);
  await page.locator('#source-F001 .figure-actions button').last().click({timeout: 3000});
  const viewer = page.locator('#figure-viewer[open]');
  assert.ok(await viewer.isVisible());
  // Keep the same figure window open across both refreshes and toggles.
  for (const enabled of [true, false, true, false]) {
    await checkFlow(enabled);
    const dialogCaptions = viewer.locator('#figure-caption-panel .figure-caption-text');
    assert.equal(await dialogCaptions.count(), Number(enabled));
    assert.equal(await viewer.locator('#figure-title').textContent(), enabled ? caption.translation.split('。')[0] : '完整图表');
    assert.equal(await viewer.locator('#figure-image').getAttribute('alt'), enabled ? caption.original : '完整图表 · 第 1 页');
    if (enabled) {
      assert.equal(await dialogCaptions.locator('.original').textContent(), caption.original);
      assert.equal(await dialogCaptions.locator('.translation').textContent(), caption.translation);
    }
  }
  await viewer.locator('#figure-close').click({timeout: 3000});
  assert.deepEqual(errors, []);
  console.log('Reader reflow toggles preserve IDs, text, highlights, selections, paragraph boundaries and caption ownership.');
} finally {
  await browser.close();
}
