// Independent local fixtures. No Zotero actions, connection file or model calls.
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=process.argv[2];
if (out) mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
try {
  const context=await browser.newContext({offline:true,deviceScaleFactor:2});
  const page=await context.newPage(), errors=[];
  page.setDefaultTimeout(2500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const f=new URL(route.request().url()).pathname.slice(1);
    if(!/^[a-z-]+\.(js|css|xhtml)$/.test(f))return route.abort();
    const type=f.endsWith('.xhtml')?'application/xhtml+xml':f.endsWith('.js')?'text/javascript':'text/css';
    const body=readFileSync(new URL('../addon/content/'+f,import.meta.url),'utf8').replaceAll('chrome://zotero-nature/content/','/');
    return route.fulfill({contentType:type+'; charset=utf-8',body});
  });
  await page.goto('http://localhost/panel.xhtml');
  await page.evaluate(()=>{window.actions=[];document.addEventListener('znr-action',e=>window.actions.push(JSON.parse(e.detail)));});
  const paper={title:'Seasonal rainfall across coastal cities and inland towns varies with elevation and the distance between long-term weather stations'};
  const reading={status:'translating',totalBlocks:1078,doneBlocks:86};
  const complete={...reading,status:'complete',doneBlocks:1078,guide:{overview:'精读摘要',highlights:[]}};
  const baseline={key:'article',mode:'bilingual',connected:true,paper,busyReading:true,reading};
  const render=async extra=>{
    await page.evaluate(detail=>document.dispatchEvent(new CustomEvent('znr-state',{detail})),JSON.stringify({...baseline,...extra}));
    await page.evaluate(()=>document.fonts.ready);
  };
  const shot=async id=>{if(out){await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});await page.screenshot({path:path.join(out,id+'.png')});}};
  const measure=()=>page.evaluate(()=>{
    const n=id=>document.querySelector(id),r=id=>n(id).getBoundingClientRect();
    const overflow=[...document.querySelectorAll('body,#paper-controls,.generation-head,.panel-header,.tabs,#tab-body,#chat-form,#reflow-controls')]
      .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id);
    return {head:r('.tabs').top,space:r('#tab-body').height,input:r('#question').height,bottom:r('#chat-form').bottom,overflow,progress:r('.generation-head').height,clip:n('#paper-controls').scrollHeight-n('#paper-controls').clientHeight};
  });
  const chat=[{id:'sample',question:'这篇论文主要讨论什么？',answer:'可以先从摘要入手，找出研究问题，再对照图表核对作者的结论。',status:'complete'}];
  const done={busyReading:false,reading:complete,reflow:{hasPlan:true,enabled:true,changes:16,status:'complete',skipped:15}};
  let count=0;
  for(const [width,height] of [[365,912],[270,520],[286,760],[330,688],[540,946],[270,400]]){
    await page.setViewportSize({width,height});
    for(const theme of ['light','dark']){
      const withTheme=extra=>render({appearance:{theme,overviewExpanded:true},...extra});
      await withTheme({});
      await page.evaluate(()=>document.activeElement?.blur());await page.mouse.move(1,1);
      const m=await measure();
      console.log(width,height,theme,m.head,m.space,m.input,m.progress,m.clip);
      assert(m.head<210 && m.space>90 && m.progress<39 && !m.clip);
      assert.equal(await page.locator('#progress').evaluate(p=>p.position.toFixed(3)),(86/1078).toFixed(3));
      assert.equal(await page.locator('#compact-title').innerText(),paper.title);
      assert.equal(await page.locator('body').evaluate(el=>el.innerText.split('1078').length-1),1);
      if(width===365 || width===270 && height===520)await shot('reading-'+width+'-'+theme);
      await page.click('#open-reflow');
      if(width===365)await shot('menu-'+theme);
      await page.keyboard.press('Escape');
      for (const fixture of [
        {busyReading:false,reading:null},done,{...done,chat}, {busyReading:false,reading:{...reading,status:'interrupted',error:'已暂停，已保存的内容可以继续阅读。'}},
        {busyReading:true,busyReflow:true,reflow:{status:'running',done:1,total:3},reading:complete},
        {busyReading:false,connected:false,error:'暂时无法连接，已加载本地缓存。',reading:complete},
        {busyChat:true,chat,selected:{text:'引用选段'.repeat(20)}}
      ]){
        await withTheme(fixture);
        const metrics=await measure();
        assert.deepEqual(metrics.overflow,[],JSON.stringify({width,height,fixture,metrics}));
        assert(metrics.bottom<=height && metrics.space>32);
        count++;
      }
      await withTheme(done);
      await page.evaluate(()=>document.activeElement?.blur());await page.mouse.move(1,1);
      if(width===365)await shot('complete-'+theme);
    }
  }
  await page.setViewportSize({width:365,height:912});
  await render({});
  await page.waitForFunction(()=>document.querySelector('#paper-overview summary').tabIndex===0);
  await page.click('#paper-overview summary');
  assert(await page.locator('#paper-overview').evaluate(n=>n.open));
  await page.click('#paper-overview summary');
  const input=page.locator('#question');
  const h=(await measure()).input;
  await page.locator('[data-prompt]').first().click();
  assert((await input.evaluate(el=>el.value)).includes('核心问题'));
  await input.evaluate(el=>el.select());await page.keyboard.insertText('一个问题\n第二行\n第三行');
  assert((await measure()).input>h+30);
  await input.press('Shift+Enter');assert.equal((await input.evaluate(el=>el.value)).split('\n').length,4);
  await input.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true})));
  assert((await input.evaluate(el=>el.value)).length);
  await render({key:'second'});assert.equal(await input.evaluate(el=>el.value),'');
  await render({});assert((await input.evaluate(el=>el.value)).includes('第二行'));
  await input.press('Enter');assert.equal(await input.evaluate(el=>el.value),'');
  assert.equal((await measure()).input,h);
  assert.deepEqual(await page.evaluate(()=>window.actions.map(x=>x.action)),['chat']);
  for(const button of ['#mode-pdf','#mode-bilingual','#mode-translation','#open-note','#collapse'])await page.click(button);
  assert.deepEqual(await page.evaluate(()=>window.actions.slice(1).map(x=>x.mode||x.action)),['pdf','bilingual','translation','open-note','collapse']);
  assert.equal(await page.evaluate(()=>window.actions.find(x=>x.mode==='translation').paperKey),'article');
  await render({mode:'translation',connected:false,...done});
  assert.equal(await page.getAttribute('#mode-translation','aria-pressed'),'true');
  assert.equal(await page.getAttribute('#mode-bilingual','aria-pressed'),'false');
  await render({reading:{...reading,hasTranslation:false}});
  assert(await page.isDisabled('#mode-translation'));
  await render({reading:{...reading,hasTranslation:true}});
  assert(await page.isEnabled('#mode-translation'));
  await page.click('[data-tab=guide]');assert(await page.isVisible('#guide-tab'));
  await page.click('[data-tab=highlights]');assert(await page.isVisible('#highlights-tab'));
  await page.click('[data-tab=chat]');assert(await page.isVisible('#chat-tab'));
  await render({paper:{title:'Short title'}});
  await page.waitForSelector('#paper-overview.short-title');
  await page.click('#paper-overview summary');
  assert(!await page.locator('#paper-overview').evaluate(n=>n.open));
  assert(await page.isHidden('#open-agent'), 'Legacy service remains usable without a selector');
  const agents=[
    {id:'dsh',label:'DeepSeek Harness',available:true,detail:'使用 Harness 当前模型。'},
    {id:'codex',label:'Codex',available:true,detail:'使用 CLI 登录状态',vision:false},
    {id:'claude',label:'Claude Code',available:false,detail:'请安装并登录 <b>Claude Code</b>'},
    {id:'gemini',label:'Gemini CLI',available:false,detail:'请安装并登录 Gemini CLI'},
    {id:'pi',label:'Pi Agent',available:true},
    {id:'openai',label:'OpenAI 兼容接口',available:true,detail:'test-model · 仅文字和图注'},
    {id:'ollama',label:'Ollama',available:false,detail:'请选择本地模型'}
  ];
  const agentState={agents,agentId:'openai',busyReading:false,reading:null};
  await page.evaluate(()=>window.actions.splice(0));
  for (const [width,height,theme] of [[365,912,'light'],[270,400,'dark']]) {
    await page.setViewportSize({width,height});
    await render({...agentState,appearance:{theme}});
    assert.equal(await page.innerText('#agent-label'),'OpenAI 兼容接口');
    await shot('agents-'+theme);
    await page.click('#open-agent');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'agent-select');
    assert.equal(await page.locator('#agent-select option').count(),7);
    assert.equal(await page.locator('#agent-select').evaluate(el=>el.value),'openai');
    assert(await page.isDisabled('#agent-select option[value="claude"]'));
    assert.match(await page.innerText('#agent-cost'),/文献.*额度/);
    await shot('agents-menu-'+theme);
    await page.click('#agent-help summary');
    assert.match(await page.innerText('#agent-help'),/请安装.*Claude Code/);
    assert.equal(await page.locator('#agent-help b').count(),0);
    assert.deepEqual((await measure()).overflow,[]);
    assert(await page.locator('#reflow-controls').evaluate(el=>{
      const r=el.getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight;
    }));
    await page.click('#agent-help summary');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'open-agent');
  }
  await render({...agentState,busyReading:true,reading});
  await page.click('#open-reflow');
  await page.selectOption('#agent-select','codex');
  await render({...agentState,busyReading:true,reading,agentId:'codex'});
  assert.equal(await page.innerText('#agent-detail'),agents[1].detail);
  assert.deepEqual(await page.evaluate(()=>window.actions.splice(0)),[{action:'select-agent',agentId:'codex'}]);
  assert(await page.isVisible('#cancel-reading'));
  await page.keyboard.press('Escape');
  await render({...agentState,agentId:'codex',selected:{kind:'figure',text:'图表 F001'}});
  assert.match(await page.innerText('#selection-text'),/仅用图注和正文/);
  const failed={...agentState,agentId:'claude',chat:[{id:'failed',agentId:'codex',question:'请解释',status:'error'}]};
  const retry=page.locator('[data-retry-agent]');
  await render(failed);
  assert.equal(await page.innerText('.assistant .role'),'Codex');
  assert(await page.isDisabled('#generate'));
  assert(await retry.isDisabled());
  assert(await page.isDisabled('#send'));
  await input.fill('未发送的问题');await input.press('Enter');assert.equal(await input.evaluate(el=>el.value),'未发送的问题');
  await render({...failed,...done});
  await page.click('#open-agent');
  assert.equal(await page.locator('#agent-select').evaluate(el=>el.value),'claude');
  assert.match(await page.innerText('#agent-detail'),/请安装/);
  assert(await page.isEnabled('#agent-select'));
  assert(await page.isDisabled('#start-reflow'));
  assert(await page.isEnabled('#switch-reflow'));
  await page.selectOption('#agent-select','dsh');
  await render({...failed,agentId:'dsh'});
  await page.keyboard.press('Escape');
  assert(await retry.isEnabled());
  assert.equal(await retry.innerText(),'用 DeepSeek Harness 重试');
  assert(await page.isEnabled('#generate'));
  await render({...failed,agentId:'dsh',busyChat:true});
  assert(await retry.isDisabled());
  assert(await page.isEnabled('#stop-chat'));
  await render({...failed,agents:undefined,agentId:'missing'});
  assert(await page.isDisabled('#send'));
  assert.equal(await page.locator('#agent-select').evaluate(el=>el.value),'missing');
  await render({...failed,agentId:'codex',connected:false});
  assert(await page.isDisabled('#agent-select'));
  assert(await retry.isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.actions),[{action:'select-agent',agentId:'dsh'}]);
  assert.deepEqual(errors,[]);
  console.log('Validated',count,'sidebar states, paper-specific drafts and agent selection.');
} finally { await browser.close(); }
