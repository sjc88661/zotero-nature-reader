import { lstat, readFile } from 'node:fs/promises';

const MAX_IMAGES = 12 * 1024 * 1024;
const MAX_REPLY = 4 * 1024 * 1024;

function endpoint(ollama, baseUrl) {
  const base = baseUrl ?? (ollama ? 'http://127.0.0.1:11434' : 'https://api.openai.com/v1');
  if (typeof base !== 'string' || !/^https?:\/\//i.test(base) || /[?#\\\s]/.test(base) || !URL.canParse(base))
    throw new Error('请检查 baseUrl，填写不含密钥或查询参数的服务地址。');
  const url = new URL(base);
  if (url.username || url.password || url.port === '0') throw new Error('请检查服务地址及端口，勿在地址中填写凭据。');
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  const local = ['127.0.0.1', '[::1]'].includes(url.hostname);
  if (ollama && !local) throw new Error('Ollama 仅支持本机地址。');
  if (!local && url.protocol !== 'https:') throw new Error('远程接口必须使用 HTTPS。');
  const path = url.pathname.replace(/\/+$/, '');
  const prefix = ollama ? path.replace(/\/api(?:\/chat)?$/, '') : path.replace(/\/chat\/completions$/, '');
  return { root: url.origin + prefix, local, official: url.origin === 'https://api.openai.com' };
}

function resolveKey({ official, local }, name, env) {
  // Never forward the default OpenAI credential to a compatible server.
  if (official) name ??= 'OPENAI_API_KEY';
  if (local && name == null) return;
  if (typeof name !== 'string' || !/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(name) ||
      (!official && name.toUpperCase() === 'OPENAI_API_KEY'))
    throw new Error('请用 apiKeyEnv 指定该接口专用的密钥环境变量名。');
  const key = Object.hasOwn(env, name) && env[name];
  if (typeof key !== 'string' || !/^[!-~]+$/.test(key)) throw new Error('请检查服务进程的 API 密钥环境变量。');
  return key;
}

async function userMessage(prompt, images, ollama, signal) {
  const user = { role: 'user', content: prompt };
  if (!images.length) return user;
  if (images.length > 8) throw new Error('一次最多可发送 8 张图表。');
  if (ollama) user.images = [];
  else user.content = [{ type: 'text', text: prompt }];
  let remaining = MAX_IMAGES;
  for (const { sourcePath, mediaType } of images) {
    signal?.throwIfAborted();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mediaType)) throw new Error('图表格式不受支持。');
    const file = await lstat(sourcePath).catch(() => null);
    if (!file?.isFile() || !file.size) throw new Error('图表文件不可用，请重新打开文献。');
    if (file.size > remaining) throw new Error('图表总大小超过 12 MiB，请关闭图片输入后重试。');
    const bytes = await readFile(sourcePath, { signal }).catch(() => null);
    signal?.throwIfAborted();
    if (!bytes || bytes.length !== file.size) throw new Error('图表读取失败，请重新打开文献。');
    remaining -= bytes.length;
    const data = bytes.toString('base64');
    if (ollama) user.images.push(data);
    else user.content.push({ type: 'image_url', image_url: { url: `data:${mediaType};base64,${data}` } });
  }
  return user;
}

async function post(fetchImpl, url, key, payload, signal) {
  signal?.throwIfAborted();
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers, redirect: 'error', signal, body: JSON.stringify(payload) });
  } catch {
    signal?.throwIfAborted();
    throw new Error('模型连接失败，请检查服务地址和运行状态。');
  }
  if (!response.ok || response.redirected) {
    await response.body?.cancel().catch(() => {});
    if ([401, 403].includes(response.status)) throw new Error('模型鉴权失败，请检查密钥和权限。');
    if (response.status === 404) throw new Error('未找到模型或接口，请检查模型名和服务地址。');
    if (response.status === 429) throw new Error('模型请求限流或额度不足，请稍后再试。');
    throw new Error(`模型请求失败（HTTP ${response.status}），请检查服务和模型上下文长度。`);
  }
  const chunks = [];
  let size = 0;
  try {
    // Count decoded bytes too, including chunked or compressed responses.
    for await (const chunk of response.body) {
      signal?.throwIfAborted();
      size += chunk.length;
      if (size > MAX_REPLY) break;
      chunks.push(chunk);
    }
    signal?.throwIfAborted();
    if (size <= MAX_REPLY) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    signal?.throwIfAborted();
    throw new Error('模型响应格式错误或传输中断。');
  }
  throw new Error('模型响应过大，请缩短输入。');
}

function replyText(result, ollama) {
  const choice = ollama ? result : result?.choices?.[0];
  const message = choice?.message;
  const stop = ollama ? choice?.done_reason : choice?.finish_reason;
  if (stop === 'length') throw new Error('模型输出被截断，请增加上下文长度或换用其他模型。');
  if (result?.error || (ollama ? choice?.done !== true : result?.choices?.length !== 1) ||
      stop !== 'stop' || message?.refusal || message?.function_call || message?.tool_calls?.length ||
      (message?.role != null && message.role !== 'assistant') || typeof message?.content !== 'string' || !message.content.trim())
    throw new Error('模型未返回完整的文本回答。');
  return message.content.trim();
}

export function createHttpAgent(id, config, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (id !== 'openai' && id !== 'ollama') throw new Error('不支持该模型接口。');
  const ollama = id === 'ollama';
  const model = typeof config?.model === 'string' ? config.model.trim() : '';
  if (!model) throw new Error('请先设置模型名 model。');
  if (ollama && /[:-]cloud$/i.test(model)) throw new Error('请选择已下载的本地 Ollama 模型。');
  const server = endpoint(ollama, config.baseUrl);
  const key = ollama ? undefined : resolveKey(server, config.apiKeyEnv, env);
  const vision = config.vision === true;
  return {
    async run({ system, prompt, images = [], signal }) {
      signal?.throwIfAborted();
      if (images.length && !vision) throw new Error('该接口未启用图片输入。');
      if (ollama) {
        // Even a local Ollama daemon can route a model alias to its cloud service.
        const info = await post(fetchImpl, server.root + '/api/show', undefined, { model }, signal);
        if (info?.error || info?.remote_host || info?.remote_model || !info?.details)
          throw new Error('无法确认是本地模型，请检查 Ollama 中已下载的模型。');
      }
      const user = await userMessage(prompt, images, ollama, signal);
      const payload = { model, stream: false, messages: [{ role: 'system', content: system }, user] };
      if (ollama) Object.assign(payload, { truncate: false, shift: false });
      const url = server.root + (ollama ? '/api/chat' : '/chat/completions');
      return replyText(await post(fetchImpl, url, key, payload, signal), ollama);
    }
  };
}
