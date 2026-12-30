import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCliAgent } from '../backend/cli-agents.mjs';

// Simulate each CLI as a real child with pipes. No login, CLI installation or network.
const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GEMINI_API_KEY: 'fake-gemini-key', UNRELATED_SECRET: 'do not forward' };
const request = { system: '测试助手', prompt: '文献🏠\n@/private/file "$(touch should-not-run)"' };

async function fake(t, script) {
  const root = await mkdtemp(path.join(tmpdir(), 'fake agent 中文 '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'stub.mjs');
  await writeFile(file, 'import assert from "node:assert/strict";\n' +
    'const argv=process.argv.slice(2); const flag=name=>argv[argv.indexOf(name)+1];\n' +
    'const send=x=>console.log(JSON.stringify(x));\n' + script);
  return file;
}

test('CLI discovery rejects relative paths, switches in model names and missing executables without leaking paths', () => {
  assert.throws(() => createCliAgent('toString'), /未知/);
  assert.throws(() => createCliAgent('pi', { executable: './bad' }), /绝对路径/);
  assert.throws(() => createCliAgent('pi', { executable: process.execPath, model: '--tools' }), /模型/);
  assert.throws(() => createCliAgent('gemini', { executable: process.execPath }, { env: {} }), /GEMINI_API_KEY/);
  const missing = path.join(tmpdir(), 'private-name-not-found', 'codex');
  assert.throws(() => createCliAgent('codex', { executable: missing }), e => /未找到/.test(e.message) && !e.message.includes('private-name'));
});

for (const id of ['pi', 'gemini', 'claude']) {
  test(id + ' sends text on stdin, disables tools and returns the final text only', async t => {
    const executable = await fake(t, String.raw`
      import fs from 'node:fs';
      const text=fs.readFileSync(0,'utf8');
      assert(text.includes('文献🏠') && text.includes('测试助手'));
      assert(!argv.join(' ').includes('文献🏠'));
      assert.equal(process.env.UNRELATED_SECRET,undefined);
      assert.equal(flag('--model'),'provider/model:fast');
      assert(!fs.existsSync('should-not-run'));
      const result = JSON.stringify({answer:'译文🏠',cwd:process.cwd()});
      if(argv.includes('--no-session')) {
        for(const key of ['--print','--no-mcp','--no-tools','--no-extensions','--no-prompt-templates',
          '--no-skills','--no-context-files','--no-approve']) assert(argv.includes(key));
        assert.equal(process.env.GEMINI_API_KEY,'fake-gemini-key');
        assert.equal(flag('--mode'),'json');
        send({type:'message_end',message:{role:'user',content:text}});
        send({type:'message_end',message:{role:'assistant',stopReason:'stop',
          content:[{type:'thinking',thinking:'internal'},{type:'text',text:result}]}});
      } else if(argv.includes('--policy')) {
        assert.equal(process.env.GEMINI_API_KEY,'fake-gemini-key');
        assert(!text.includes('@/private'));
        assert.match(fs.readFileSync(flag('--policy'),'utf8'), /toolName = "\*"[\s\S]*decision = "deny"/);
        assert.deepEqual(JSON.parse(fs.readFileSync('.gemini/settings.json')).tools.core,[]);
        assert.equal(flag('--extensions'),'none');
        send({response:result,stats:{tools:{totalCalls:0}}});
      } else {
        assert(!text.includes('@/private'));
        assert.equal(process.env.GEMINI_API_KEY,undefined);
        assert.equal(flag('--tools'),'');
        assert.equal(flag('--disallowedTools'),'*');
        for(const key of ['--strict-mcp-config','--safe-mode','--no-session-persistence','--disable-slash-commands']) assert(argv.includes(key));
        send({type:'result',subtype:'success',stop_reason:'end_turn',result});
      }
    `);
    const agent = createCliAgent(id, { executable, model: 'provider/model:fast' }, { env });
    const {answer,cwd} = JSON.parse(await agent.run(request));
    assert.equal(answer,'译文🏠');
    await assert.rejects(access(cwd), {code:'ENOENT'});
    await assert.rejects(agent.run({...request,images:[{}]}), /文字/);
  });
}

const handshake = String.raw`
  import {createInterface} from 'node:readline';
  assert.equal(argv[0],'app-server');
  assert(argv.includes('hooks') && argv.includes('plugins') && argv.includes('apps') && argv.includes('shell_tool'));
  for await(const line of createInterface({input:process.stdin})) {
    const {id,method,params}=JSON.parse(line);
    if(method==='initialize') send({id,result:{}});
    if(method==='thread/start') {
      assert(params.isolatedDynamicTools && params.ephemeral);
      assert.deepEqual(params.dynamicTools,[]);
      assert.equal(params.sandbox,'read-only');
      assert.equal(params.approvalPolicy,'never');
      assert.equal(params.developerInstructions,'测试助手');
      assert(!line.includes('文献🏠'));
      send({id,result:{thread:{id:'t',ephemeral:true},isolatedDynamicTools:params.model!=='legacy'}});
    }
    if(method==='turn/start') {
      assert(params.input[0].text.includes('文献🏠'));
      assert.equal(params.threadId,'t');
      send({id,result:{turn:{id:'turn'}}});
      const item=(phase,text)=>send({method:'item/completed',params:{threadId:'t',turnId:'turn',item:{type:'agentMessage',phase,text}}});
      item('commentary','other');
      item('final_answer','最终答案');
      send({method:'turn/completed',params:{threadId:'t',turn:{id:'turn',status:'completed'}}});
    }
  }
`;
test('Codex requires an isolated, ephemeral thread before sending the paper and only takes the final answer', async t => {
  const executable = await fake(t, handshake);
  const agent = model => createCliAgent('codex',{executable,model},{env});
  assert.equal(await agent('current').run(request),'最终答案');
  await assert.rejects(agent('legacy').run(request),/升级 Codex/);
});

test('invalid, incomplete, tool or oversize results are rejected without exposing CLI errors or paper text', async t => {
  const executable = await fake(t, String.raw`
    import fs from 'node:fs';
    const text=fs.readFileSync(0,'utf8');
    switch(flag('--model')) {
      case 'fail': console.error(text); console.log(text); process.exitCode=1; break;
      case 'too-long': console.log('x'.repeat(17*1024*1024)); break;
      case 'truncated': send({type:'message_end',message:{role:'assistant',stopReason:'length',content:[]}}); break;
      case 'tools': send({response:'bad',stats:{tools:{totalCalls:1}}}); break;
      case 'error': send({type:'result',subtype:'success',is_error:true,result:text}); break;
      case 'broken': console.log(text); break;
    }
  `);
  for (const [id,model] of [['gemini','fail'],['pi','too-long'],['pi','truncated'],['gemini','tools'],['claude','error'],['claude','broken']]) {
    const agent = createCliAgent(id,{executable,model},{env});
    await assert.rejects(agent.run(request),error => /请求失败|输出过长/.test(error.message) && !error.message.includes('文献'));
  }
});

test('cancellation stops the CLI and preserves the caller cancellation reason',async t => {
  const executable = await fake(t, 'setInterval(()=>{},10000);');
  const agent = createCliAgent('pi',{executable},{env});
  const signal = AbortSignal.timeout(150);
  await assert.rejects(agent.run({...request,signal}),{name:'TimeoutError'});
  await assert.rejects(agent.run({...request,signal}),{name:'TimeoutError'});
});
