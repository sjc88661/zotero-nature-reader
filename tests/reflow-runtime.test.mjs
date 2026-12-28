// Check offline/online transitions with no Zotero, remote model, or filesystem writes.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
let preference=true;
const files=new Map();
const env = {HOME:'/mac-home'};
const sandbox={
  Components:{classes:{'@mozilla.org/process/environment;1':{getService:()=>({get:key=>env[key]})}},interfaces:{}},
  Services:{prefs:{getBoolPref:()=>preference,setBoolPref:(_,v)=>preference=v}},
  Zotero:{getMainWindow:()=>({}),DataDirectory:{dir:'/mock'},logError:e=>{throw e;}},
  PathUtils:path,IOUtils:{writeUTF8:async(file,text)=>files.set(file,JSON.parse(text))},structuredClone,
  ZNRAnnotations:class {refreshSoon(){}}
};
vm.runInNewContext(fs.readFileSync(new URL('../addon/content/runtime.js',import.meta.url),'utf8'),sandbox);
const app=new sandbox.ZNRRuntime();
const connectionPath=home=>path.join(home,'.dsh','zotero-nature','connection.json');
assert.equal(app.defaultConnectionPath(),connectionPath(env.HOME));
env.USERPROFILE='/windows-profile';
assert.equal(app.defaultConnectionPath(),connectionPath(env.USERPROFILE));
app.layout=app.emit=()=>{};
app.bridge=()=>({archiveReading(){assert.fail('A display-only change must not archive again.');}});
const key='1-sample',binding={key,paper:{}},snapshot={key,paper:{},chat:[],revision:20,reading:{revision:5},reflow:{
  status:'complete',revision:4,contentId:'abc',plan:{version:1},enabled:true,hasPlan:true
}};
const item={key,paper:{},snapshot,archivedReading:5};
app.known.set(key,item);
const choose=mode=>app.action(binding,{action:'reflow',paperKey:key,mode});
app.request=async()=>assert.fail('Network access while offline');
await choose('disable');
assert.equal(item.snapshot.reflow.enabled,false);
assert.equal(files.get(app.statePath).documents[0].pendingReflow.enabled,false);
assert.equal(item.snapshot.reading.revision,5);
let calls=0;
app.request=async(method,route,data)=>{
  app.connected=true;
  if (route==='/health') return {protocolVersion:1};
  assert.equal(route,'/paper/1-sample/reflow');
  assert.equal(data.mode,'disable');assert.equal(data.revision,4);assert.equal(data.contentId,'abc');
  calls++;
  return {...snapshot,revision:21,reflow:{...snapshot.reflow,revision:5,enabled:false}};
};
await app.tick();assert.equal(calls,1);assert.equal(item.pendingReflow,null);
assert.equal(item.snapshot.reflow.enabled,false);
await app.action(binding,{action:'auto-reflow',enabled:false});
assert.equal(preference,false);
app.request=async(method,route,data)=>{
  assert.equal(route,'/paper/1-sample/generate');assert.equal(data.autoReflow,false);calls++;
  return item.snapshot;
};
await app.action(binding,{action:'generate'});assert.equal(calls,2);
await assert.rejects(app.action(binding,{action:'reflow',mode:'start',paperKey:'other'}),/文献已切换/);
console.log('Zotero runtime preferences, offline choice, reconnect and stale requests passed.');
