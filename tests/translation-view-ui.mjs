// PLAYWRIGHT_PATH=/path/to/playwright node tests/translation-view-ui.mjs
// The reader runs offline. Replay only the mode changes a Zotero host would send.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const blocks = [
  ['S001', 'Annual rainfall in coastal towns', '沿海城镇年降雨量', 'heading'],
  ['S002', 'Weather stations', '气象站', 'heading'],
  ['S003', 'We recorded rainfall at two sites.', '我们记录了两地的降雨量。'],
  ['S004', 'The first station was inland,', '第一座气象站在内陆，'],
  ['S005', 'and the second was on the coast.', '第二座气象站在海岸。'],
  ['F001', '', '', 'figure', 'chart.svg', 'C001'],
  ['C001', 'Figure one. Monthly totals.', '图一　每月总降雨量。', 'caption'],
  ['T001', '', '', 'table', 'table.svg', 'C002'],
  ['C002', 'Table one. Annual totals.', '表一　全年总降雨量。', 'caption'],
].map(([id, original, translation, type = 'paragraph', asset, caption], order) => ({
  id, original, translation, type, order, page: 1, status: 'complete',
  bbox: [40, 80 + 60 * order, 350, 110 + 60 * order],
  ...(asset ? {asset, captionIds: [caption]} : {}),
}));
const marked = blocks[2];
function segment(block, language, text) {
  const start = block[language].indexOf(text);
  assert.notEqual(start, -1);
  return {blockId: block.id, language, start, end: start + text.length, text};
}
const svg = path => 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="310" height="30"><path stroke="blue" fill="none" d="' + path + '"/></svg>');
const paper = {
  key: 'coastal', paper: {title: blocks[0].original, authors: []},
  reading: {id: 'paper-1', revision: 4, status: 'complete', blocks, doneBlocks: blocks.length, totalBlocks: blocks.length,
    flow: {version: 2, folded: [], paragraphs: [['S004', 'S005']]}},
  layout: {status: 'ready', revision: 'layout-1', pages: {1: {width: 600, height: 800, rotation: 0}}, blocks: {}},
  appearance: {fontSize: 20, fitWidth: true}, fonts: {}, tableViews: [],
  assets: {'chart.svg': svg('M2 28 L80 3 150 16 300 5'), 'table.svg': svg('M2 2H308V28H2Z M150 2V28 M2 15H308')},
  annotations: [{key: 'SAVED', color: '#ffd400', paragraphRefs: [], segments: [
    segment(marked, 'original', 'rainfall'), segment(marked, 'translation', '两地'),
  ]}],
};

const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--disable-background-networking']});
try {
  const context = await browser.newContext({offline: true, viewport: {width: 940, height: 780}});
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(3500);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url()), file = pathname.slice(1);
    if (origin !== 'http://localhost' || !/^[a-z-]+\.(js|css|xhtml)$/.test(file)) return route.abort();
    const mime = file.endsWith('.xhtml') ? 'application/xhtml+xml' : file.endsWith('.js') ? 'text/javascript' : 'text/css';
    const source = fs.readFileSync(new URL('../addon/content/' + file, import.meta.url), 'utf8');
    return route.fulfill({contentType: mime + '; charset=utf-8', body: source.replaceAll('chrome://zotero-nature/content/', '/')});
  });
  await page.goto('http://localhost/reader.xhtml');
  await page.evaluate(() => {
    window.requests = [];
    document.addEventListener('znr-action', event => {
      const message = JSON.parse(event.detail);
      if (message.action !== 'position') window.requests.push(message);
    });
  });

  const body = page.locator('#reading-body');
  async function render(state, mode) {
    await page.evaluate(detail => document.dispatchEvent(new CustomEvent('znr-state', {detail})), JSON.stringify({...state, mode}));
    assert.deepEqual(errors, []);
    assert.equal(await page.textContent('#feedback-text'), '');
    assert.equal(await page.getAttribute('#translation-only', 'aria-pressed'), String(mode === 'translation'));
    assert.equal(await page.getAttribute('#bilingual', 'aria-pressed'), String(mode === 'bilingual'));
  }
  async function switchTo(state, mode) {
    await page.click(mode === 'translation' ? '#translation-only' : '#bilingual');
    assert.deepEqual(await page.evaluate(() => window.requests.splice(0)), [{action: 'mode', mode, paperKey: state.key}]);
    await render(state, mode);
  }
  async function onlyChinese(state) {
    const visible = await body.innerText();
    for (const block of state.reading.blocks) {
      if (block.original) assert(!visible.includes(block.original), 'Visible source text in ' + block.id);
      if (block.translation) assert(visible.includes(block.translation), 'Missing translation in ' + block.id);
    }
    assert(!visible.includes(state.paper.title), 'English metadata fallback leaked into the reader');
    assert.equal(await body.locator('.original:visible, .continuation-original:visible').count(), 0);
  }
  async function checkImages() {
    for (const id of ['F001', 'T001']) {
      const image = body.locator('#source-' + id + ' img');
      assert(await image.isVisible(), 'Missing ' + id);
      await image.scrollIntoViewIfNeeded();
      assert(await image.evaluate(async node => { await node.decode(); return node.naturalWidth > 0; }));
    }
  }
  async function checkMarks(bilingual) {
    const marks = body.locator('#source-S003 .user-highlight[data-annotation-keys="SAVED"]:visible');
    assert.deepEqual(await marks.allTextContents(), bilingual ? ['rainfall', '两地'] : ['两地']);
  }
  // Select by offsets through the saved mark, or inside a joined paragraph.
  async function checkSelection(selector, block, text) {
    const expected = {...segment(block, 'translation', text), page: 1};
    const captured = await body.locator(selector).evaluate((node, {start, end}) => {
      const point = offset => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        for (let part; (part = walker.nextNode()); offset -= part.length) {
          if (offset <= part.length) return [part, offset];
        }
        throw new Error('Selection outside translation');
      };
      const range = document.createRange();
      range.setStart(...point(start)); range.setEnd(...point(end));
      getSelection().removeAllRanges(); getSelection().addRange(range);
      return ZNRTools.capture()?.segments;
    }, expected);
    assert.deepEqual(captured, [expected]);
  }

  // A mode-only change must take effect even though no content revision changed.
  await render(paper, 'bilingual');
  await checkMarks(true);
  await switchTo(paper, 'translation');
  await onlyChinese(paper);
  await checkImages();
  await checkMarks(false);
  const style = await body.evaluate(root => {
    const css = id => getComputedStyle(root.querySelector('#source-' + id + ' > .translation'));
    const title = css('S001'), heading = css('S002'), prose = css('S003');
    return {title: parseFloat(title.fontSize), heading: parseFloat(heading.fontSize),
      prose: parseFloat(prose.fontSize), leading: parseFloat(prose.lineHeight)};
  });
  assert(style.title > style.prose && style.heading >= style.prose && style.leading > style.prose);
  await checkSelection('#source-S003 > .translation', marked, '记录了两地的降雨量');
  await checkSelection('.source-part.translation[data-source-id="S005"]', blocks[4], '气象站在海岸');

  for (const width of [680, 320]) {
    await page.setViewportSize({width, height: 760});
    assert(await page.evaluate(() => {
      const within = selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1;
      };
      return ['#bilingual', '#translation-only', '#reading-body'].every(within)
        && document.scrollingElement.scrollWidth <= innerWidth + 1;
    }), 'Reader overflow at ' + width + 'px');
    await switchTo(paper, 'bilingual');
    await checkMarks(true);
    assert((await body.innerText()).includes(marked.original));
    await switchTo(paper, 'translation');
    await onlyChinese(paper);
    await checkMarks(false);
  }
  await checkImages();
  await checkSelection('#source-S003 > .translation', marked, '记录了两地的降雨量');

  // No translated text yet, then a partial translation with a missing title,
  // paragraph and captions. A different paper must send its own key.
  const pending = blocks.map(b => b.asset ? b : {...b, status: 'pending', translation: ''});
  const empty = {...paper, key: 'partial', annotations: [], reading: {...paper.reading,
    id: 'paper-2', revision: 1, status: 'translating', doneBlocks: 0, blocks: pending}};
  await render(empty, 'bilingual');
  assert(await page.isDisabled('#translation-only'));
  const partial = {...empty, reading: {...empty.reading, revision: 2, doneBlocks: 1,
    blocks: pending.map(b => b.id === marked.id ? marked : b)}};
  await render(partial, 'bilingual');
  await switchTo(partial, 'translation');
  await onlyChinese(partial);
  await checkImages();
  const fallback = {...partial, key: 'metadata-only', paper: {title: 'Untranslated metadata title'}};
  await render(fallback, 'translation');
  await onlyChinese(fallback);
  await switchTo(fallback, 'bilingual');
  assert((await body.innerText()).includes(marked.original));
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => window.requests), []);
  // Changing the active agent updates the open figure, including keyboard
  // submission and retry buttons, even with no reading revision changes.
  await page.setViewportSize({width:1140,height:840});
  const agents=[
    {id:'dsh',label:'DSH',available:true,vision:null},
    {id:'codex',label:'Codex',available:true,vision:false},
    {id:'gemini',label:'Gemini CLI',available:false,vision:false},
    {id:'ollama',label:'Ollama',available:true,vision:true}
  ];
  const chat=[{id:'old',question:'这是什么意思？',selection:{kind:'figure',blockId:'F001'},status:'error',agentId:'codex',imageMode:'caption'}];
  const frame=(agentId,extra={})=>render({...paper,connected:true,agentId,agents,chat,...extra}, 'translation');
  await frame('codex');
  await page.click('#source-F001 img');
  await page.click('#figure-tab-note');
  assert.match(await page.innerText('#figure-explain-agent'),/Codex.*仅用图注和正文/);
  await frame('gemini');
  assert(await page.isDisabled('#figure-explain'));
  await page.click('#figure-tab-chat');
  const retry=page.locator('#figure-messages [data-retry-agent]');
  const input=page.locator('#figure-question');
  await input.fill('图中有什么？');
  await input.press('Enter');
  assert.equal(await input.evaluate(el=>el.value),'图中有什么？');
  assert(await page.isDisabled('#figure-chat-send'));
  assert(await retry.isDisabled());
  assert.match(await page.innerText('#figure-agent'),/请选择|选择可用/);
  await frame('dsh');
  assert.match(await page.innerText('#figure-agent'),/按模型能力附图/);
  await frame('ollama',{busyChat:true});
  assert.match(await page.innerText('#figure-agent'),/Ollama.*将附上原图/);
  assert(await retry.isDisabled());
  assert(await page.isDisabled('#figure-chat-send'));
  await frame('ollama');
  assert.match(await page.innerText('#figure-messages'),/Codex.*仅文字/);
  assert.equal(await retry.innerText(),'用 Ollama 重试');
  assert(await retry.isEnabled());
  await frame('codex',{connected:false});
  await input.press('Enter');
  assert(await retry.isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.requests),[]);
  await frame('codex');
  await input.press('Enter');
  const requests=await page.evaluate(()=>window.requests);
  assert.equal(requests.length,1);
  assert.equal(requests[0].action,'chat');
  assert.equal(requests[0].selection.blockId,'F001');
  assert.doesNotMatch(requests[0].selection.text,/已附|原图/);
  assert.deepEqual(errors,[]);
  console.log('Translation view preserves figures, tables, Chinese layout, annotations and selection offsets.');
} finally {
  await browser.close();
}
