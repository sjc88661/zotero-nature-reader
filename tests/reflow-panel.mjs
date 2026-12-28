// Exercise only the sidebar with synthetic state and a disconnected action bridge.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-background-networking'] });
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 286, height: 760 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const f = new URL(route.request().url()).pathname.slice(1);
    if (!/^[a-z-]+\.(js|css|xhtml)$/.test(f)) return route.abort();
    const contentType = f.endsWith('.xhtml') ? 'application/xhtml+xml' : f.endsWith('.js') ? 'text/javascript' : 'text/css';
    const body = readFileSync(new URL('../addon/content/' + f, import.meta.url), 'utf8');
    return route.fulfill({ contentType: contentType + '; charset=utf-8', body: body.replaceAll('chrome://zotero-nature/content/', '/') });
  });
  await page.goto('http://localhost/panel.xhtml');
  page.setDefaultTimeout(3000);
  await page.evaluate(() => {
    window.actions = [];
    document.addEventListener('znr-action', event => {
      const message = JSON.parse(event.detail);
      if (['auto-reflow', 'reflow', 'cancel'].includes(message.action)) window.actions.push(message);
    });
  });
  const translated = { status: 'complete', doneBlocks: 9, totalBlocks: 9 };
  const baseline = { key: 'paper-A', connected: true, mode: 'bilingual', appearance: {},
    paper: { title: 'A paper with a translated body and an incomplete guide' },
    reading: { ...translated, status: 'error', error: '指南生成失败' } };
  const render = overrides => page.evaluate(detail => document.dispatchEvent(new CustomEvent('znr-state', { detail })),
    JSON.stringify({ ...baseline, ...overrides }));
  const click = async (id, expected) => {
    await page.click('#' + id);
    assert.deepEqual(await page.evaluate(() => window.actions.splice(0)), [expected], id);
  };
  const action = (mode, paperKey = baseline.key) => ({ action: 'reflow', mode, paperKey });
  const menu = async open => {
    assert.equal(await page.isVisible('#reflow-controls'), open, 'Settings popover visibility');
    assert.equal(await page.getAttribute('#open-reflow', 'aria-expanded'), String(open));
  };
  const openMenu = async () => {
    if (!await page.isVisible('#reflow-controls')) await page.click('#open-reflow');
    await menu(true);
  };
  const overviewOpen = () => page.locator('#paper-overview').evaluate(el => el.open);

  // Accessing settings must neither expand the title nor trigger a model request.
  await render({ reading: null });
  assert.equal((await page.textContent('#open-reflow')).trim(), '排版');
  assert(await page.isVisible('#generate'));
  assert(!await page.isVisible('#progress'));
  assert(!await page.isVisible('#reflow-progress'));
  await menu(false);
  await openMenu();
  assert(!await overviewOpen());
  assert.match(await page.innerText('#reflow-cost'), /额度|用量/);
  await page.click('#open-reflow');
  await menu(false);
  await openMenu();
  await page.keyboard.press('Escape');
  await menu(false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-reflow');
  await openMenu();
  await page.click('#question');
  await menu(false);
  await openMenu();
  assert(await page.isChecked('#auto-reflow'));
  assert(await page.isDisabled('#start-reflow'));
  await click('auto-reflow', { action: 'auto-reflow', enabled: false });
  await render({ autoReflow: false, reading: { doneBlocks: 8, totalBlocks: 9 } });
  await openMenu();
  assert(!await page.isChecked('#auto-reflow'));
  assert(await page.isDisabled('#start-reflow'));
  await click('auto-reflow', { action: 'auto-reflow', enabled: true });
  await render({ reflowAvailable: false });
  await openMenu();
  assert(await page.isDisabled('#auto-reflow'));
  assert.match(await page.innerText('#reflow-status'), /版本|更新|不支持/);
  assert(await page.isDisabled('#start-reflow'));
  await page.keyboard.press('Escape');

  // The main panel must show progress and pause without opening any menus.
  await render({ busyReading: true, reading: { status: 'translating', doneBlocks: 4, totalBlocks: 9 } });
  assert(!await page.isVisible('#generate'));
  assert(await page.isVisible('#progress'));
  assert(!await page.isVisible('#reflow-progress'));
  assert(await page.isVisible('#compact-status'));
  await openMenu();
  assert(await page.isDisabled('#auto-reflow'));
  assert(await page.isDisabled('#start-reflow'));
  await page.keyboard.press('Escape');
  const running = { busyReflow: true, reflow: { status: 'running', done: 2, total: 6 } };
  await render({ ...running, busyReading: true, reading: translated });
  assert(!await page.isVisible('#generate'));
  await click('cancel-reading', { action: 'cancel', kind: 'reading' });
  await render({ busyReflow: true, reflow: { status: 'running' } });
  assert(await page.isVisible('#reflow-progress'));
  assert.equal(await page.getAttribute('#reflow-progress', 'value'), null);
  await click('show-reflow', action('cancel'));
  await menu(false);

  // A failed guide does not block layout when all translated blocks are present.
  await render({});
  assert.match(await page.innerText('#generation-note'), /指南生成失败/);
  await openMenu();
  await click('start-reflow', action('start'));
  await menu(false);
  await render(running);
  assert(await page.isHidden('#generate') || await page.isDisabled('#generate'));
  assert(await page.isVisible('#compact-status'));
  assert(await page.isVisible('#reflow-progress'));
  assert.match(await page.innerText('#compact-status'), /2\s*\/\s*6/);
  assert(await page.locator('#reflow-progress').evaluate(bar => Math.abs(bar.position - 2 / 6) < 0.01));
  await openMenu();
  assert(!await page.isVisible('#start-reflow'));
  await click('cancel-reflow', action('cancel'));
  await render({ reflow: { status: 'interrupted' } });
  assert(!await page.isVisible('#reflow-progress'));
  await openMenu();
  assert.match(await page.innerText('#reflow-status'), /原排版|原版/);
  await click('start-reflow', action('start'));
  await menu(false);
  await render({ reflow: { status: 'error', error: '<b>模拟异常</b>' } });
  await openMenu();
  assert.equal(await page.locator('#reflow-status b').count(), 0);
  assert.match(await page.innerText('#reflow-status'), /模拟异常/);
  await click('start-reflow', action('start'));
  await menu(false);

  // Long titles and saved layouts must be independent of the settings popover.
  const complete = { status: 'complete', hasPlan: true, enabled: true, changes: 3, skipped: 1 };
  await render({ reflow: complete, paper: { title: 'A very long translated title '.repeat(15) }, reading: translated });
  assert(!await page.isVisible('.generation'));
  assert(await page.isVisible('#open-reflow'));
  assert(!await page.isVisible('#progress'));
  assert(!await page.isVisible('#reflow-progress'));
  assert(!await page.isVisible('#generate'));
  await page.click('#open-reflow');
  await menu(true);
  await page.keyboard.press('Escape');
  await page.click('#paper-overview summary');
  assert(await overviewOpen());
  await menu(false);
  await openMenu();
  assert(await overviewOpen());
  assert(await page.locator('#reflow-controls').evaluate(node => {
    const r = node.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && node.scrollWidth <= node.clientWidth;
  }), 'Settings must fit the narrow sidebar');
  assert.equal(await page.innerText('#start-reflow'), '重新排版');
  assert.match(await page.innerText('#reflow-status'), /3.*1/);
  await click('switch-reflow', action('disable'));
  await menu(false);
  await render({ reflow: { ...complete, enabled: false } });
  await openMenu();
  await click('switch-reflow', action('enable'));
  await menu(false);
  await render({ reflow: { ...complete, status: 'error' } });
  await openMenu();
  assert.match(await page.innerText('#reflow-status'), /智能版|智能排版/);

  // A new paper closes the previous menu and discards its layout and error state.
  await render({ key: 'paper-B', connected: false });
  await menu(false);
  await openMenu();
  assert(!await page.isVisible('#switch-reflow'));
  assert(await page.isDisabled('#start-reflow'));
  assert.doesNotMatch(await page.innerText('#reflow-status'), /模拟异常|保留智能版/);
  await render({ key: 'paper-B' });
  await openMenu();
  await click('start-reflow', action('start', 'paper-B'));
  await menu(false);
  assert(!await page.isVisible('#error'), await page.textContent('#error'));
  assert.deepEqual(errors, []);
  console.log('Offline sidebar settings, progress, recovery and layout switching checks passed');
} finally {
  await browser.close();
}
