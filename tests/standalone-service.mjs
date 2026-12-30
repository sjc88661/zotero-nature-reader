// Disposable profile + synthetic cached paper + loopback-only simulated model.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { startStandalone } from '../backend/plugin.mjs';
import { LAYOUT_VERSION, LAYOUT_MAPPING_VERSION, layoutContentHash } from '../backend/layout.mjs';
import { READING_ORDER_VERSION } from '../backend/reading-order.mjs';

const home = await fs.mkdtemp(path.join(os.tmpdir(), 'nature-standalone-'));
const workRoot = path.join(home, 'work');
const profile = path.join(home, 'zotero-nature');
const connectionFile = path.join(profile, 'connection.json');
const key = '1-TEST2026-ATTACH26-0000000000000000';
const root = path.join(workRoot, key);
const route = '/paper/' + key;
const blocks = ['Coastal cities', 'Key observations', 'We collected local records.'].map((original, i) => ({
  id: 'S00' + (i + 1), type: i ? 'paragraph' : 'heading', original, page: 1, order: i,
  bbox: [80, 80 + 30 * i, 390, 102 + 30 * i], translation: i < 2 ? '译文' + i : '', status: i < 2 ? 'complete' : 'pending'
}));
const paper = { libraryID: 1, itemKey: 'TEST2026', title: blocks[0].original };
const reading = { id: 'ATTACH26:0', title: paper.title, revision: 1, status: 'interrupted', blocks,
  totalBlocks: 3, doneBlocks: 2, assets: [], notes: [] };
const chat = [{ id: 'old', status: 'complete', source: 'dsh', question: 'private-history', answer: 'DSH-only' }];
const doc = { key, version: 1, paper, paperId: '1:TEST2026', attachmentKey: 'ATTACH26', fingerprint: '0', reading,
  chat, sessions: { chat: 'private-session' }, source: { blocks }, readingOrderVersion: READING_ORDER_VERSION };
const layout = { version: LAYOUT_VERSION, mappingVersion: LAYOUT_MAPPING_VERSION, status: 'ready',
  contentHash: layoutContentHash(blocks), fingerprint: '0', pages: { 1: { width: 612, height: 792 } }, blocks: {}, fonts: [] };
const plan = { roles: [['S002', 'heading']], joins: [], breaks: [], moves: [], captions: [] };
const translation = '我们收集了当地的记录。';
const answer = '采用当地记录 [S003 p.1]。';
const replies = [
  JSON.stringify({ blocks: [{ id: 'S003', translation }] }),
  JSON.stringify(plan),
  JSON.stringify({ overview: '沿海城市', highlights: [] }),
  answer,
  JSON.stringify(plan)
];
const calls = [];
const model = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const content = replies[calls.length];
  calls.push({ url: req.url, auth: !!req.headers.authorization, payload: JSON.parse(Buffer.concat(chunks)) });
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] }));
});

let host;
try {
  model.listen(0, '127.0.0.1');
  await once(model, 'listening');
  const baseUrl = 'http://127.0.0.1:' + model.address().port + '/v1';
  await fs.mkdir(profile, { recursive: true });
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(profile, 'agents.json'), JSON.stringify({ openai: { baseUrl, model: 'fixture' } }));
  await fs.writeFile(path.join(root, 'document.json'), JSON.stringify(doc));
  await fs.writeFile(path.join(root, 'layout-v' + LAYOUT_VERSION + '.json'), JSON.stringify(layout));
  const options = { dshHome: home, workRoot };
  host = await startStandalone(options);
  const connection = JSON.parse(await fs.readFile(connectionFile));
  assert.match(connection.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(connection.agentProtocol, 1);
  await assert.rejects(startStandalone(options), /已有精读服务/);
  assert.deepEqual(JSON.parse(await fs.readFile(connectionFile)), connection);

  async function request(url, body, expected = body ? 202 : 200, headers = {}) {
    const reply = await fetch(connection.url + url, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + connection.token, 'Content-Type': 'application/json', ...headers }
    });
    const data = await reply.json();
    assert.equal(reply.status, expected, url + ' ' + (data.error || reply.status));
    return data;
  }
  async function run(action, body, busy) {
    const start = await request(route + '/' + action, { agentId: 'openai', ...body });
    assert(start[busy]);
    for (let i = 0; i < 200; i++) {
      const snapshot = await request(route);
      if (!snapshot[busy]) return snapshot;
      await wait(20);
    }
    assert.fail(action + ' timed out');
  }

  await request('/health', undefined, 401, { Authorization: '' });
  await request('/health', undefined, 403, { Origin: 'https://example.invalid' });
  const health = await request('/health');
  assert.equal(health.host, 'standalone');
  assert.deepEqual(health.agents.map(a => a.id).sort(), ['claude', 'codex', 'dsh', 'gemini', 'ollama', 'openai', 'pi']);
  assert.equal(health.agents.find(a => a.id === 'dsh').available, false);
  assert.equal(health.agents.find(a => a.id === 'openai').available, true);
  assert(!JSON.stringify(health).includes(baseUrl));
  const question = '研究使用了什么资料？';
  const target = baseUrl + '/forbidden';
  await request(route + '/generate', {}, 400);
  await request(route + '/chat', { question, agentId: 'openai' }, 401, { Authorization: 'Bearer invalid' });
  for (const agentId of [undefined, 'dsh', 'nonexistent', target, { baseUrl: target }]) {
    await request(route + '/chat', { question, agentId }, 400);
  }
  for (const extra of [{ baseUrl: target }, { model: 'other' }, { executable: 'forbidden' }, { apiKey: 'invalid' },
    { apiKeyEnv: 'OTHER' }, { vision: true }]) {
    await request(route + '/chat', { question, agentId: 'openai', ...extra }, 400);
  }
  assert.deepEqual((await request(route)).chat, chat);
  assert.equal(calls.length, 0);

  const generated = await run('generate', { autoReflow: true }, 'busyReading');
  assert.equal(generated.reading.status, 'complete', generated.reading.error);
  assert.equal(generated.reading.agentId, 'openai');
  assert.equal(generated.reading.blocks[2].translation, translation);
  assert.equal(generated.reading.guide.overview, '沿海城市');
  assert.equal(generated.reflow.agentId, 'openai');
  assert.equal(generated.reflow.status, 'complete', generated.reflow.error);
  assert.equal(calls.length, 3);
  const answered = await run('chat', { id: 'new', question }, 'busyChat');
  const record = answered.chat.at(-1);
  assert.equal(record.status, 'complete', record.error);
  assert.equal(record.agentId, 'openai');
  assert.equal(record.answer, answer);
  assert(calls[3].payload.messages[1].content.includes(question));
  await request(route + '/reflow', { mode: 'start' }, 400);
  const done = await run('reflow', { mode: 'start' }, 'busyReflow');
  assert.equal(done.reflow.status, 'complete', done.reflow.error);
  assert.equal(done.reflow.agentId, 'openai');
  assert.deepEqual(done.reflow.plan.roles, plan.roles);
  assert.deepEqual(done.reading.blocks, generated.reading.blocks);
  assert.equal(calls.length, replies.length);
  for (const { url, auth, payload } of calls) {
    assert.equal(url, '/v1/chat/completions');
    assert.equal(auth, false);
    assert.equal(payload.model, 'fixture');
    assert.equal(payload.tools, undefined);
    assert.deepEqual(payload.messages.map(m => m.role), ['system', 'user']);
    assert.doesNotMatch(JSON.stringify(payload), /private-history|private-session|DSH-only|nature-standalone-/);
  }
  assert(!calls[4].payload.messages[1].content.includes(question));
  await host.close();
  await assert.rejects(fs.access(connectionFile), { code: 'ENOENT' });
  const saved = JSON.parse(await fs.readFile(path.join(root, 'document.json')));
  assert.deepEqual(saved.sessions, doc.sessions);
  assert.equal(saved.chat.at(-1).answer, answer);
  console.log('Standalone service passed: authentication, provider selection, translation, reflow, chat and cleanup.');
} finally {
  await host?.close();
  model.closeAllConnections();
  model.close();
  await fs.rm(home, { recursive: true, force: true });
}
