import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function fixture() {
  const prefs = new Map(), calls = [], archived = [];
  const scope = vm.createContext({Zotero:{HTTP:{request(){assert.fail('unexpected network request');}}},
    Services:{prefs:{getStringPref:(k,d)=>prefs.get(k)??d, setStringPref:(k,v)=>prefs.set(k,v),getBoolPref:()=>true}},structuredClone});
  vm.runInContext(readFileSync(new URL('../addon/content/runtime.js',import.meta.url),'utf8'),scope);
  const app = Object.create(scope.ZNRRuntime.prototype);
  const key='sample',binding={key,mode:'bilingual',paper:{}};
  Object.assign(app,{connected:true,bindings:new Map([[1,binding]]),known:new Map([[key,{snapshot:{chat:[]}}]]),
    agents:[{id:'dsh',available:true},{id:'pi',available:true},{id:'ollama',available:false}],
    emit(){},layout(){},async absorb(){},bridge:()=>({archiveExternal:async({record})=>archived.push(structuredClone(record))})});
  return {app,binding,calls,archived,prefs};
}

test('智能体偏好持久化，翻译、手动排版和问答使用点击时的选择',async()=>{
  const {app,binding,calls,archived,prefs}=fixture();
  app.request=async(method,path,body)=>{calls.push({path,body});return {};};
  const select=agentId=>app.action(binding,{action:'select-agent',agentId});
  assert.equal(app.agentId,'dsh');
  await assert.rejects(select('unknown'), /不可用/);
  await assert.rejects(select('ollama'), /不可用/);
  await select('pi');
  assert.equal(prefs.get('extensions.zotero.natureReader.agentId'),'pi');
  await app.action(binding,{action:'generate'});
  await app.action(binding,{action:'reflow',paperKey:'sample',mode:'start'});
  const chat=app.action(binding,{action:'chat',id:'sample-chat',question:'问题'});
  await select('dsh'); await chat;
  assert.deepEqual(calls.map(c=>c.body.agentId),['pi','pi','pi']);
  assert.equal(archived[0].source,'nature'); assert.equal(archived[0].agentId,'pi');
  assert.equal(app.agentId,'dsh');
  await select('pi');
  app.bridge=()=>({getStatus:()=>({version:'0.3.7'})});
  await assert.rejects(app.action(binding,{action:'chat',id:'upgrade',question:'旧版本'}),/升级至 0.3.8/);
  app.agents=undefined;
  await assert.rejects(app.action(binding,{action:'generate'}),/不可用/);
  assert.equal(calls.length,3);
  await select('dsh'); assert.equal(app.agentId,'dsh');
});

test('旧服务接管后拒绝非 DSH 请求，不会把问题发错服务',async()=>{
  const {app}=fixture();
  app.connection=async()=>({url:'http://127.0.0.1:1',protocolVersion:1});
  await assert.rejects(app.request('POST','/paper/example/chat',{agentId:'pi'}),/仅支持 DSH/);
});
