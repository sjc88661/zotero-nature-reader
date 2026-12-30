// Local setup only. No executable is launched and no model is contacted.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { agentFile, agentLabels, createAgentRegistry, readAgentConfig, externalAgent } from '../backend/agents.mjs';

const home = process.env.DSH_HOME || path.join(homedir(), '.dsh');
const file = agentFile(home);
const ids = Object.keys(agentLabels).filter(id => id !== 'dsh');
const registry = await createAgentRegistry({ home });
console.log('Nature 精读 · 本机配置检查（不校验账户，不调用模型）');
console.log('DSH 由 DeepSeek Harness 配套端提供。其他选项也可用 npm run bridge 独立启动。');
for (const [i,id] of ids.entries()) {
  const entry = registry.agents.find(a => a.id === id);
  console.log((i+1) + '. ' + entry.label, entry.available ? '✓' : '·', entry.detail);
}
console.log('配置文件', file);
if (process.stdin.isTTY && !process.argv.includes('--check')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const config = await readAgentConfig(home);
    const answer = await rl.question('输入序号来配置一项，或直接回车结束  ');
    const id = ids[Number(answer.trim()) - 1];
    if (answer.trim() && !id) throw new Error('序号无效，未写入。');
    if (id) {
      const previous = config[id] || {}, entry = {};
      const ask = async (field, text, fallback) => {
        const value = (await rl.question(text + (fallback ? ' [' + fallback + ']' : '') + '  ')).trim() || fallback;
        if (value && value !== '-') entry[field] = value;
      };
      console.log(agentLabels[id] + ' · 回车保留建议值，输入 - 清空选填项。请勿输入密钥。');
      if (id === 'openai' || id === 'ollama') {
        const official = 'https://api.openai.com/v1';
        await ask('baseUrl', '服务根地址', previous.baseUrl || (id === 'openai' ? official : 'http://127.0.0.1:11434'));
        if (!entry.baseUrl) throw new Error('请填写服务根地址。');
        await ask('model', '模型名', previous.model);
        if (id === 'openai') {
          const oldKey = entry.baseUrl === previous.baseUrl ? previous.apiKeyEnv : undefined;
          await ask('apiKeyEnv','密钥环境变量名（本地无密钥可留空）', oldKey || (entry.baseUrl === official ? 'OPENAI_API_KEY' : undefined));
        }
        entry.vision = (await rl.question('该模型支持图片并允许发送图表原图吗？输入 y 启用，回车仅传文字和图注  ')).trim().toLowerCase() === 'y';
      } else {
        await ask('executable', 'CLI 绝对路径（可留空自动查找）', previous.executable);
        await ask('model','指定模型（可留空使用 CLI 默认值）', previous.model);
      }
      externalAgent(id, entry);
      if ((await rl.question('保存到本机？输入 y 确认  ')).trim().toLowerCase() === 'y') {
        const current = await readAgentConfig(home);
        if (JSON.stringify(current) !== JSON.stringify(config)) throw new Error('配置已被修改，请重新运行。');
        current[id] = entry;
        await mkdir(path.dirname(file), {recursive:true,mode:0o700});
        const tmp = file + '.' + process.pid + '.tmp';
        await writeFile(tmp, JSON.stringify(current,null,2) + '\n', {flag:'wx',mode:0o600});
        await rename(tmp,file);
        console.log('已保存。请在当前任务结束后重启精读服务，再到侧栏选择智能体。');
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally { rl.close(); }
}
