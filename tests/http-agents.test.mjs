import assert from 'node:assert/strict';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createHttpAgent } from '../backend/http-agents.mjs';

const env = { OPENAI_API_KEY: 'test-openai', OTHER_KEY: 'test-custom' };
const model = 'test-model';
const input = { system: '阅读规则', prompt: '合成示例' };
const message = { role: 'assistant', content: '回答' };
const completion = { choices: [{ message, finish_reason: 'stop' }] };
const local = { details: { family: 'local' } };
const localReply = { done: true, done_reason: 'stop', message };
const make = (id, config, fetchImpl) => createHttpAgent(id, { model, ...config }, { env, fetchImpl });

test('HTTP settings never inherit an OpenAI credential on another origin', async () => {
  for (const [baseUrl, apiKeyEnv, expectedAuth, url] of [
    [undefined, undefined, 'Bearer test-openai', 'https://api.openai.com/v1/chat/completions'],
    ['https://example.invalid/path/v1/', 'OTHER_KEY', 'Bearer test-custom', 'https://example.invalid/path/v1/chat/completions'],
    ['http://127.0.0.1:9900/v1', undefined, null, 'http://127.0.0.1:9900/v1/chat/completions']
  ]) {
    let request;
    const agent = make('openai', { baseUrl, apiKeyEnv }, async (...args) => {
      request = new Request(...args);
      return Response.json(completion);
    });
    assert.equal(await agent.run(input), '回答');
    assert.equal(request.url, url);
    assert.equal(request.method, 'POST');
    assert.equal(request.redirect, 'error');
    assert.equal(request.headers.get('authorization'), expectedAuth);
    assert.deepEqual(await request.json(), { model, stream: false, messages: [
      { role: 'system', content: input.system }, { role: 'user', content: input.prompt }
    ] });
  }
});

test('HTTP settings reject invalid endpoints, missing models and unsafe key selection before any request', () => {
  for (const baseUrl of ['https://api.openai.com.attacker.invalid/v1', 'https://api.openai.com:9443/v1',
    'http://api.openai.com/v1', 'https://u:secret@api.openai.com/', 'https://api.openai.com/?key=secret', 'file:///tmp']) {
    assert.throws(() => make('openai', { baseUrl }), error => !/secret|openai\.com|test-openai/.test(error.message));
  }
  for (const baseUrl of ['https://127.0.0.1.example.invalid', 'http://192.168.1.1', 'https://example.invalid']) {
    assert.throws(() => make('ollama', { baseUrl }), /本机/);
    assert.throws(() => make('openai', { baseUrl, apiKeyEnv: 'OPENAI_API_KEY' }));
  }
  assert.throws(() => make('openai', { apiKeyEnv: 'MISSING' }), /密钥/);
  assert.throws(() => make('openai', { apiKeyEnv: 'test-custom' }), /apiKeyEnv/);
  for (const id of ['ollama', 'openai']) assert.throws(() => make(id, { model: ' ' }), /模型名/);
});

test('Ollama rejects cloud names and remote aliases before it receives document content', async () => {
  for (const tag of ['test:cloud', 'test:7b-cloud']) assert.throws(() => make('ollama', { model: tag }), /本地/);
  for (const response of [{}, { ...local, remote_host: 'https://example.invalid' }, { ...local, remote_model: 'alias' }]) {
    const requests = [];
    const agent = make('ollama', {}, async (url, options) => {
      requests.push([url, JSON.parse(options.body)]);
      return Response.json(response);
    });
    await assert.rejects(agent.run(input), /本地/);
    assert.deepEqual(requests, [['http://127.0.0.1:11434/api/show', { model }]]);
  }
});

test('vision is opt-in, encodes images per protocol and limits local reads', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'test-http-agents-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const sourcePath = path.join(folder, 'synthetic.png');
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  await writeFile(sourcePath, png);
  const withImage = { ...input, images: [{ mediaType: 'image/png', sourcePath }] };
  const data = png.toString('base64');
  for (const id of ['openai', 'ollama']) {
    let request;
    const agent = make(id, { vision: true }, async (url, options) => {
      if (url.endsWith('/api/show')) return Response.json(local);
      request = new Request(url, options);
      return Response.json(id === 'openai' ? completion : localReply);
    });
    await assert.rejects(make(id, {}, async () => {}).run(withImage), /未启用/);
    assert.equal(await agent.run(withImage), '回答');
    const payload = await request.json();
    assert.equal(payload.stream, false);
    assert.equal(payload.tools, undefined);
    assert(!JSON.stringify(payload).includes('synthetic.png'));
    if (id === 'ollama') {
      assert.equal(request.url, 'http://127.0.0.1:11434/api/chat');
      assert.equal(request.headers.has('authorization'), false);
      assert.equal(payload.truncate, false);
      assert.deepEqual(payload.messages[1], { role: 'user', content: input.prompt, images: [data] });
    } else {
      assert.deepEqual(payload.messages[1].content, [
        { type: 'text', text: input.prompt }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + data } }
      ]);
    }
  }
  await truncate(sourcePath, 13 * 1024 * 1024);
  await assert.rejects(make('openai', { vision: true }, async () => {}).run(withImage), /12 MiB/);
});

test('both HTTP clients fail closed on truncation, tool calls, refusal or missing text', async () => {
  for (const id of ['openai', 'ollama']) {
    for (const [stop, body] of [['length', message], ['tool_calls', message], [undefined, message],
      ['stop', { ...message, refusal: 'secret' }], ['stop', { ...message, tool_calls: [{}] }],
      ['stop', { ...message, function_call: {} }], ['stop', { content: ' ' }]]) {
      const response = id === 'ollama' ? { ...localReply, done_reason: stop, message: body }
        : { choices: [{ finish_reason: stop, message: body }] };
      const agent = make(id, {}, async url => Response.json(url.endsWith('/api/show') ? local : response));
      await assert.rejects(agent.run(input), /完整|截断/);
    }
  }
  const incomplete = make('ollama', {}, async url => Response.json(url.endsWith('/api/show') ? local : { ...localReply, done: false }));
  await assert.rejects(incomplete.run(input), /完整/);
});

test('HTTP clients limit response size, hide remote error details and preserve cancellation', async () => {
  const secret = 'do-not-display';
  for (const fetchImpl of [async () => { throw new Error(secret); }, async () => new Response(secret),
    async () => new Response(secret, { status: 401 }), async () => new Response(secret, { status: 307 })]) {
    await assert.rejects(make('openai', {}, fetchImpl).run(input), error => !error.message.includes(secret));
  }
  await assert.rejects(make('openai', {}, async () => new Response('x'.repeat(4 * 1024 * 1024 + 1))).run(input), /过大/);
  const controller = new AbortController();
  let count = 0;
  const agent = make('openai', {}, async (url, { signal }) => {
    count++;
    controller.abort();
    signal.throwIfAborted();
  });
  for (let i = 0; i < 2; i++) await assert.rejects(agent.run({ ...input, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(count, 1);
});
