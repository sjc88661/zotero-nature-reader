import assert from 'node:assert/strict';
import test from 'node:test';
import { HarnessModel } from '../backend/harness.mjs';

const selection = { provider: 'fake', model: 'default', reasoningEffort: 'low' };
const stop = { type: 'finish', reason: { kind: 'stop' } };
const delta = text => ({ type: 'text-delta', index: 1, text });
const call = (model, prompt = 'layout', options = {}) => model.run({
  kind: 'reflow', prompt, signal: new AbortController().signal, ...options,
});
function harness(stream, timeoutMs) {
  const ctx = {
    agentDefaultModel: { currentSelection: () => ({ ...selection }) },
    llm: { stream },
    get agents() { assert.fail('Must not create or resume an agent'); },
    get sessions() { assert.fail('Must not persist a session'); },
    get attachments() { assert.fail('Must not open attachments'); },
  };
  return new HarnessModel({ ctx, timeoutMs, checkpoint: () => assert.fail('Unexpected checkpoint') });
}

test('one-shot DSH requests send only the current text and use the current default', async () => {
  const requests = [], outputs = [];
  const model = harness(async function* (request) {
    requests.push(request);
    yield { type: 'reasoning-delta', index: 0, text: 'private' };
    yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'private' } };
    yield { type: 'block-start', index: 1, blockType: 'text' };
    yield delta('draft');
    yield { type: 'block-end', index: 1, block: { type: 'text', text: '```json\n{"order":' } };
    yield { type: 'text-delta', index: 2, text: '[]}\n```' };
    yield stop;
  });
  const doc = Object.freeze({ sessions: Object.freeze({ reading: 'private' }) });
  await call(model, 'page 1', { doc, images: [{ sourcePath: 'never-opened' }], onText: text => outputs.push(text) });
  model.ctx.agentDefaultModel.currentSelection = () => ({ ...selection, model: 'new', unrelated: 'private' });
  assert.equal(await call(model, 'page 2', { doc }), '{"order":[]}');
  assert.deepEqual(outputs, ['{"order":[]}']);
  assert.equal(requests.length, 2);
  assert.notEqual(requests[0].signal, requests[1].signal);
  for (const [i, request] of requests.entries()) {
    assert.deepEqual(request, {
      ...selection, model: i ? 'new' : 'default',
      system: request.system, signal: request.signal,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'page ' + (i + 1) }] }],
    });
    assert.match(request.system, /JSON/);
  }
  assert.equal(model.handles.size, 0);
  await model.close();
});

test('reject tool calls, partial output and invalid JSON without disclosing response text', async () => {
  for (const frames of [
    [delta('{}'), { type: 'tool-call-delta' }, stop],
    [{ type: 'block-start', blockType: 'tool-call' }, delta('{}'), stop],
    [delta('{}'), { type: 'block-end', block: { type: 'tool-call' } }, stop],
    [delta('{}')], [delta('{"private":'), stop], [delta('private {}'), stop], [stop],
    ...['max-tokens', 'aborted', 'tool-calls', 'error'].map(kind =>
      [delta('{}'), { type: 'finish', reason: { kind, failure: { message: 'private' } } }]),
  ]) {
    const model = harness(() => frames);
    await assert.rejects(call(model), error => !error.message.includes('private'));
  }
  await assert.rejects(call(harness(() => { throw new Error('private'); })), /Harness 排版请求失败/);
  await assert.rejects(call(harness(undefined)), /不支持/);
});

test('cancelling, timing out and closing abort the provider even when a stream stalls', async () => {
  for (const mode of ['abort', 'timeout', 'close']) {
    let adapterSignal;
    const model = harness(async function* ({signal}) {
      adapterSignal = signal;
      yield delta('{}');
      await new Promise(() => {});
    }, mode === 'timeout' ? 10 : 1000);
    const controller = new AbortController();
    const result = call(model, 'test', { signal: controller.signal });
    if (mode === 'abort') controller.abort();
    if (mode === 'close') await model.close();
    await assert.rejects(result, mode === 'timeout' ? /超时/ : { name: 'AbortError' });
    assert.equal(adapterSignal.aborted, true);
  }
});

test('a pre-cancelled request never dispatches', async () => {
  let calls = 0;
  const model = harness(() => { calls++; return [delta('{}'), stop]; });
  await assert.rejects(call(model, 'test', { signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(calls, 0);
  assert.equal(await call(model), '{}');
});
