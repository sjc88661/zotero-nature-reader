'use strict';
const $ = id => document.getElementById(id);
let state = {}, sending = false, lastChat = '', lastGuide = '', activeTab = 'chat';
const paperUI = new Map(); let lastKey = '', lastCommand = '';
let lastAgents = '', canRun = false, settingsTrigger;
const legacyAgents = [{ id: 'dsh', label: 'DSH', available: true }];
function selectTab(tab) {
  activeTab = tab;
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.classList.toggle('active', button.dataset.tab === tab);
    button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
  }
  for (const name of ['chat', 'highlights', 'guide']) $(name + '-tab').hidden = name !== tab;
}
function renderChat(records, agents) {
  const labels = new Map(agents.map(agent => [agent.id,agent.label]));
  const signature = JSON.stringify([records,[...labels]]);
  if (signature === lastChat) return;
  lastChat = signature;
  $('welcome').hidden = !!records.length;
  $('messages').hidden = !records.length;
  if (!records.length) { $('messages').replaceChildren(); return; }
  const scroller = $('tab-body'), nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
  const messages = $('messages'); messages.replaceChildren();
  for (const record of records) {
    const user = ZNR.element('article', undefined, 'message user');
    const question=ZNR.element('div', record.question, 'message-body');question.dataset.recordId=record.id;question.dataset.recordRole='user';
    user.append(ZNR.element('div', '我', 'role'), question); messages.append(user);
    const author = record.agentId || 'dsh';
    const answer = ZNR.element('article', undefined, 'message assistant');
    answer.append(ZNR.element('div', labels.get(author) || author, 'role'));
    const body = ZNR.element('div', undefined, 'message-body'); ZNR.markdown(body, record.answer || (record.status === 'pending' ? '正在准备原文材料…' : '')); answer.append(body);
    if(record.answer){body.dataset.recordId=record.id;body.dataset.recordRole='assistant';}
    const names = { pending: '已保存问题，正在准备', streaming: '正在回答 · 自动保存中', complete: '', interrupted: '已停止 · 已生成内容保留', error: '生成遇到问题' };
    if (record.error || names[record.status]) answer.append(ZNR.element('div', record.error || names[record.status], 'message-state'));
    if (['interrupted', 'error'].includes(record.status)) {
      const retry = ZNR.element('button', '重试回答', 'text-button');
      retry.dataset.retryAgent = author;
      retry.addEventListener('click', () => {
        if (!canRun || sending || state.busyChat) return;
        sending = true;
        ZNR.action('chat', { id: record.id, question: record.question, retry: true });
      });
      answer.append(retry);
    }
    messages.append(answer);
  }
  if (nearBottom || records.length === 1) scroller.scrollTop = scroller.scrollHeight;
}
function renderGuide(guide, figureNotes = []) {
  const signature = JSON.stringify([guide, figureNotes]);
  if (signature === lastGuide) return;
  lastGuide = signature; $('highlights').replaceChildren(); $('guide').replaceChildren();
  if (!guide) {
    $('highlights').append(ZNR.element('p', '开始精读后，这里会按研究目标、方法、结果与局限展示有原文依据的阅读重点。', 'status-empty'));
    $('guide').append(ZNR.element('p', '精读指南会在全文处理后生成。你也可以先在问答中请求学习建议。', 'status-empty')); return;
  }
  const categories = [...new Set((guide.highlights || []).map(item => item.category))];
  for (const category of categories) {
    const group = ZNR.element('details', undefined, 'highlight-group'); group.open = true;
    group.dataset.tone = /方法/.test(category) ? 'amber' : /结果/.test(category) ? 'blue' : /局限|不足/.test(category) ? 'rose' : /结论/.test(category) ? 'violet' : 'green';
    const heading = ZNR.element('summary', undefined, 'category-heading');
    heading.append(ZNR.element('span', category), ZNR.element('span', String(guide.highlights.filter(item => item.category === category).length), 'category-count'));
    group.append(heading); $('highlights').append(group);
    for (const item of guide.highlights.filter(item => item.category === category)) {
      const card = ZNR.element('details', undefined, 'highlight-card');
      const preview = ZNR.element('summary');
      preview.append(ZNR.element('div', item.original, 'original'), ZNR.element('div', item.translation, 'translation'), ZNR.element('span', '展开解读', 'expand-hint')); card.append(preview);
      if (item.explanation) card.append(ZNR.element('div', item.explanation, 'explanation'));
      const actions = ZNR.element('div', undefined, 'highlight-actions');
      const locate = ZNR.element('button', '定位正文', 'source text-button'), source = ZNR.element('button', '查看原 PDF', 'source text-button');
      locate.addEventListener('click', () => ZNR.action('locate', { blockId: item.blockId })); source.addEventListener('click', () => ZNR.action('source', { blockId: item.blockId })); actions.append(locate, source); card.append(actions);
      group.append(card);
    }
  }
  $('guide').append(ZNR.element('h2', '这篇文献怎样读'));
  ZNR.markdown($('guide'), guide.overview);
  if (guide.readingOrder?.length) {
    $('guide').append(ZNR.element('h3', '建议阅读顺序')); const list = ZNR.element('ol');
    for (const text of guide.readingOrder) { const row = ZNR.element('li'); ZNR.inline(row, text); list.append(row); } $('guide').append(list);
  }
  if (guide.glossary?.length) {
    $('guide').append(ZNR.element('h3', '术语对照'));
    for (const entry of guide.glossary) { const row = ZNR.element('div', undefined, 'glossary-row'); row.append(ZNR.element('strong', entry.term), document.createTextNode(' · ' + entry.translation)); if (entry.note) row.append(ZNR.element('small', entry.note)); $('guide').append(row); }
  }
  if (figureNotes.length) {
    $('guide').append(ZNR.element('h3', '图表精读'));
    for (const figure of figureNotes) {
      const row = ZNR.element('div', undefined, 'category-group');
      const link = ZNR.element('button', `${figure.blockId} · 第 ${figure.page} 页 · ${figure.note?.text ? '图表与解读' : '打开图表'}`, 'source text-button');
      link.addEventListener('click', () => ZNR.action('locate', { blockId: figure.blockId, openFigure: true })); row.append(link); $('guide').append(row);
    }
  }
}
function setStatus(id, text) {
  const node = $(id);
  if (node.textContent !== text) node.textContent = text;
}
function renderAgents(next) {
  const id = next.agentId || 'dsh';
  const legacy = !Array.isArray(next.agents);
  const agents = legacy ? legacyAgents : next.agents;
  const current = agents.find(agent => agent.id === id);
  const active = current || { id, label: id, available: false, detail: '当前服务没有此智能体，请重新选择或更新精读服务。' };
  const show = !legacy || !current;
  $('agent-settings').hidden = $('open-agent').hidden = !show;
  $('key-hint').hidden = show;
  $('agent-busy').hidden = !next.busyReading && !next.busyReflow && !next.busyChat;
  const select = $('agent-select');
  // Keep the native selector stable across progress and health polling.
  const signature = JSON.stringify([agents,current ? null : id]);
  if (signature !== lastAgents) {
    lastAgents = signature;
    select.replaceChildren();
    const help = $('agent-instructions');
    help.replaceChildren();
    for (const agent of current ? agents : [active,...agents]) {
      const option = ZNR.element('option', agent.label + (agent.available ? '' : ' · 不可用'));
      option.value = agent.id;
      option.disabled = !agent.available;
      if (!agent.available) {
        option.title = agent.detail || '请检查配置';
        const line = ZNR.element('li');
        line.append(ZNR.element('strong',agent.label), ' ' + option.title);
        help.append(line);
      }
      select.append(option);
    }
    $('agent-help').hidden = !help.childElementCount;
  }
  if (select.value !== id) select.value = id;
  select.disabled = !next.connected || !agents.some(agent => agent.available);
  canRun = !!next.connected && !!active.available;
  const status = !next.connected ? '精读服务未连接' : canRun ? '精读服务已连接' : '智能体不可用';
  const agentStatus = active.label + ' · ' + status;
  setStatus('connection',status);
  $('connection-dot').classList.toggle('connected', canRun);
  $('connection-dot').title = agentStatus;
  $('connection-dot').setAttribute('aria-label', agentStatus);
  setStatus('agent-label',active.label);
  $('open-agent').title = agentStatus + '，点击切换智能体';
  $('open-agent').setAttribute('aria-label', '切换智能体，当前为' + active.label);
  setStatus('agent-detail', active.detail || (active.available ? '' : '请检查配置或切换智能体。'));
  return agents;
}
function setOptions(open, restoreFocus = false, trigger = $('open-reflow')) {
  const panel = $('reflow-controls');
  if (open) settingsTrigger = trigger;
  panel.hidden = !open;
  panel.classList.toggle('from-composer', open && trigger === $('open-agent'));
  for (const id of ['open-reflow','open-agent']) $(id).setAttribute('aria-expanded', String(open && trigger === $(id)));
  if (open) {
    panel.scrollTop = 0;
    const focus = trigger === $('open-agent') && !$('agent-select').disabled ? $('agent-select')
      : panel.querySelector('input:enabled,button:enabled:not([hidden])');
    focus?.focus({ preventScroll:true });
  } else if (restoreFocus) (settingsTrigger || $('open-reflow')).focus({ preventScroll:true });
}
function checkTitle() {
  const title = $('compact-title'), details = $('paper-overview'), trigger = details.querySelector('summary');
  if (details.open || !title.clientWidth) return;
  const clipped = title.scrollHeight > title.clientHeight + 1;
  details.classList.toggle('short-title', !clipped);
  trigger.tabIndex = clipped ? 0 : -1;
  trigger.setAttribute('aria-disabled', String(!clipped));
}
function resizeQuestion() {
  const input = $('question');
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
}
function renderProgress(next, reading) {
  const busy = !!next.busyReading, job = next.reflow || {};
  const running = next.busyReflow ?? job.status === 'running';
  const ready = reading?.status === 'complete';
  const total = reading?.totalBlocks || 0, done = reading?.doneBlocks || 0;
  const translated = total > 0 && done === total;
  const missing = reading?.figureNotes?.filter(f => !f.note?.text).length || 0;
  const canStart = !ready || missing > 0;
  const error = job.status === 'error' || job.status === 'interrupted';
  // A completed paper needs no extra row of disabled actions. Its layout
  // and reading summary are still available via the header.
  const idle = ready && !canStart && !busy && !running && !error && canRun && !reading.error;
  document.querySelector('.generation').hidden = idle;
  const showMenu = running || (!busy && error && translated && !canStart && next.reflowAvailable !== false);
  $('open-reflow').title = job.hasPlan
    ? (job.enabled === false ? '正在使用原排版' : '正在使用智能排版') + '，点击切换或设置'
    : '智能体、排版与连接设置';
  $('open-reflow').classList.toggle('is-smart', idle && !!job.hasPlan && job.enabled !== false);
  const progress = $('progress'), layout = $('reflow-progress');
  const generate = $('generate'), action = $('show-reflow');
  generate.hidden = busy || running || !canStart || !next.key;
  generate.disabled = generate.hidden || !canRun;
  generate.textContent = ready && missing ? '补全图解' : reading ? '继续精读' : '开始精读';
  generate.title = ready && missing ? '补全 ' + missing + ' 张图表解读' : '生成双语全文和精读指南';
  $('cancel-reading').hidden = !busy;
  action.hidden = !showMenu;
  action.textContent = running ? '停止重排' : '查看排版';
  action.title = running ? '仅停止重排' : '查看智能重排选项';
  action.dataset.running = String(running);
  progress.hidden = running || !busy || translated;
  if (!progress.hidden) {
    if (total) progress.value = 100 * done / total;
    else progress.removeAttribute('value');
  }
  layout.hidden = !running;
  if (running && job.total > 0) {
    layout.max = job.total;
    layout.value = job.done || 0;
  } else layout.removeAttribute('value');
  let label, count = '';
  if (running) {
    label = job.total ? '重排中 · ' + (job.done || 0) + ' / ' + job.total : '准备重排';
  } else if (busy) {
    label = !total ? '解析中' : !translated ? '精读中' : reading.guide ? '正在解读图表' : '正在生成指南';
    if (total && !translated) count = done + ' / ' + total + ' 段';
  } else if (!next.connected) label = '精读服务未连接';
  else if (!canRun) label = '请选择可用智能体';
  else if (!next.key) label = '等待打开文献';
  else if (error && translated) label = job.status === 'error' ? '重排失败' : '重排已停止';
  else if (ready && missing) label = '待补全 ' + missing + ' 张图解';
  else if (ready) label = job.hasPlan ? (job.enabled === false ? '原排版' : '智能排版') : '精读已完成';
  else if (translated) label = '全文已翻译';
  else if (reading) label = total ? '已完成 ' + done + ' / ' + total + ' 段' : '精读已暂停';
  else label = next.autoReflow !== false && next.reflowAvailable !== false ? '自动重排另计额度' : '双语全文与指南';
  setStatus('compact-status',label);
  setStatus('progress-label',count);
  $('progress-label').hidden = !count;
  $('compact-status').classList.toggle('in-progress',busy || running);
  $('generation-note').hidden = !reading?.error || busy || running;
  setStatus('generation-note',reading?.error || '');
  const start = $('start-reflow'), auto = $('auto-reflow'), available = next.reflowAvailable !== false;
  auto.checked = next.autoReflow !== false;
  auto.disabled = !available || busy;
  auto.title = busy ? '当前精读结束后可以修改' : '下次开始精读时生效';
  start.hidden = running || busy || !translated;
  start.textContent = job.hasPlan ? '重新排版' : '智能重排';
  start.disabled = running || !next.key || !translated || !available || !canRun || busy;
  $('cancel-reflow').hidden = !running;
  $('switch-reflow').hidden = !job.hasPlan || running;
  const enabled = job.hasPlan && job.enabled !== false;
  $('switch-reflow').textContent = enabled ? '切换到原排版' : '切换到智能版';
  const current = enabled ? '智能版' : '原排版';
  let status = '';
  if (running) status = '正在智能重排…';
  else if (error) status = (job.status === 'error' ? '重排失败' : '重排已停止') + '，保留' + current + '。' + (job.error || '');
  else if (job.status === 'complete' || job.hasPlan) {
    status = job.hasPlan ? '使用' + current : '已检查，保留原排版';
    if (job.changes) status += ' · 调整 ' + job.changes + ' 处';
    if (job.skipped) status += ' · 跳过 ' + job.skipped + ' 处';
  }
  let hint = '';
  if (!available) hint = '当前后端版本不支持重排，请更新精读服务。';
  else if (!next.connected) hint = '连接精读服务后可以重排。';
  else if (!running && busy) hint = '精读结束后可手动重排。';
  else if (!translated) hint = '全文译完后可重排。';
  if (idle && !status) status = '精读已完成';
  setStatus('reflow-status',[status,hint].filter(Boolean).join(' '));
}
function render(next) {
  const key = next.key || '';
  if (key !== lastKey) {
    setOptions(false);
    $('paper-overview').open = false;
    ZNRPanelSelection.reset();
    if (lastKey) paperUI.set(lastKey, { draft: $('question').value, tab: activeTab, scroll: $('tab-body').scrollTop });
    const saved = paperUI.get(key); $('question').value = saved?.draft || ''; selectTab(saved?.tab || 'chat');
    resizeQuestion();
    $('tab-body').scrollTop = saved?.scroll || 0; lastChat = ''; lastGuide = ''; lastCommand = ''; lastKey = key;
  }
  state = next; sending = false;
  document.body.dataset.mode = next.mode || 'pdf';
  ZNR.theme(next.appearance?.theme || 'system');
  const title = next.paper?.title || '请打开一篇 PDF 文献';
  const changedTitle = title !== $('compact-title').textContent;
  setStatus('compact-title',title);
  if (changedTitle) window.requestAnimationFrame(checkTitle);
  $('compact-title').title = title;
  $('open-note').disabled = !next.key;
  const agents = renderAgents(next);
  $('error').hidden = !next.error; $('error').textContent = next.error || '';
  $('source-notice').hidden = !next.notice; $('source-notice').textContent = next.notice || '';
  $('archive-error').hidden = !next.archiveError; $('archive-error').textContent = next.archiveError ? '已保存在本地待归档：' + next.archiveError : '';
  setStatus('archive-status',next.archiveError ? '待同步至 Obsidian' : next.annotationStatus || '自动保存至 Obsidian');
  for (const mode of ['pdf','bilingual','translation']) {
    $('mode-' + mode).setAttribute('aria-pressed',String(next.mode === mode));
  }
  const reading = next.reading;
  const translated = $('mode-translation');
  translated.disabled = !next.key || !(reading?.hasTranslation ?? reading?.doneBlocks > 0);
  translated.title = translated.disabled ? '有译文后即可切换' : '只看中文译文和图表，不重新翻译';
  renderProgress(next,reading);
  $('stop-chat').hidden = !next.busyChat;
  $('send').hidden = !!next.busyChat;
  $('send').disabled = !canRun || !!next.busyChat;
  $('selection').hidden = !next.selected;
  let selectedText = next.selected?.text?.slice(0, 240) || '';
  if (canRun && next.selected?.kind === 'figure') {
    const vision = agents.find(agent => agent.id === (next.agentId || 'dsh'))?.vision;
    selectedText += ' · ' + (vision === true ? '将附上原图' : vision === false ? '仅用图注和正文' : '按模型能力附图');
  }
  setStatus('selection-text',selectedText);
  renderChat(next.chat || [],agents);
  for (const retry of $('messages').querySelectorAll('[data-retry-agent]')) {
    retry.disabled = $('send').disabled;
    const changed = retry.dataset.retryAgent !== (next.agentId || 'dsh');
    const label = changed && canRun ? '用 ' + $('agent-label').textContent + ' 重试' : '重试回答';
    if (retry.textContent !== label) retry.textContent = label;
  }
  renderGuide(reading?.guide || null, reading?.figureNotes || []);
  if (next.panelCommand?.id && next.panelCommand.id !== lastCommand) {
    lastCommand = next.panelCommand.id; selectTab(next.panelCommand.tab || 'chat');
    if (next.panelCommand.prompt) $('question').value = next.panelCommand.prompt;
    resizeQuestion();
    if (next.panelCommand.focus) $('question').focus();
  }
}
document.addEventListener('znr-state', event => { try { render(JSON.parse(event.detail)); } catch (error) { $('error').hidden = false; $('error').textContent = String(error); } });
ZNRPanelSelection.init(()=>state);
for (const id of ['open-reflow','open-agent']) $(id).addEventListener('click', () => {
  setOptions($('reflow-controls').hidden || settingsTrigger !== $(id), false, $(id));
});
$('agent-select').addEventListener('change', event => {
  const agentId = event.target.value;
  if (agentId !== (state.agentId || 'dsh') && state.connected &&
      (state.agents || legacyAgents).some(agent => agent.id === agentId && agent.available)) {
    ZNR.action('select-agent', { agentId });
  }
});
$('show-reflow').addEventListener('click', () => {
  if ($('show-reflow').dataset.running === 'true') reflowAction('cancel');
  else setOptions(true);
});
document.addEventListener('click', event => {
  if (!$('reflow-controls').hidden && !event.target.closest('#reflow-controls,#open-reflow,#open-agent,#show-reflow')) setOptions(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('reflow-controls').hidden) {
    event.preventDefault(); setOptions(false, true);
  }
});
document.addEventListener('focusin', event => {
  if (!$('reflow-controls').hidden && !event.target.closest('#reflow-controls,#open-reflow,#open-agent,#show-reflow')) setOptions(false);
});
window.addEventListener('blur', () => setOptions(false));
$('paper-overview').addEventListener('click',event=>{
  if ($('paper-overview').classList.contains('short-title')) event.preventDefault();
});
$('paper-overview').addEventListener('toggle',checkTitle);
window.addEventListener('resize', ()=>{ resizeQuestion(); checkTitle(); });
document.fonts.ready.then(checkTitle);
$('question').addEventListener('input', resizeQuestion);
for (const button of document.querySelectorAll('[data-tab]')) button.addEventListener('click', () => selectTab(button.dataset.tab));
for (const button of document.querySelectorAll('[data-prompt]')) button.addEventListener('click', () => { $('question').value = button.dataset.prompt; resizeQuestion(); $('question').focus(); });
for (const [id, action, data] of [['reconnect','reconnect',{}],['collapse','collapse',{}],['settings','settings',{}],['open-note','open-note',{}],['generate','generate',{}],['cancel-reading','cancel',{kind:'reading'}],['stop-chat','cancel',{kind:'chat'}],['clear-selection','selection',{selection:null}]]) $(id).addEventListener('click', () => ZNR.action(action, data));
for (const mode of ['pdf','bilingual','translation']) {
  $('mode-' + mode).addEventListener('click', () => ZNR.action('mode', { mode, paperKey: state.key }));
}
$('auto-reflow').addEventListener('change', event => ZNR.action('auto-reflow', { enabled: event.target.checked }));
function reflowAction(mode) {
  if (!state.key) return;
  setOptions(false, true);
  ZNR.action('reflow', { mode, paperKey: state.key });
}
$('start-reflow').addEventListener('click', () => reflowAction('start'));
$('cancel-reflow').addEventListener('click', () => reflowAction('cancel'));
$('switch-reflow').addEventListener('click', () => reflowAction(state.reflow?.enabled === false ? 'enable' : 'disable'));
$('chat-form').addEventListener('submit', event => {
  event.preventDefault(); const question = $('question').value.trim();
  if (!question || !canRun || sending || state.busyChat) return;
  sending = true; $('send').disabled = true; $('question').value = ''; resizeQuestion(); selectTab('chat'); ZNR.action('chat', { question });
});
$('question').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); $('chat-form').requestSubmit(); } });
document.addEventListener('DOMContentLoaded', () => ZNR.action('ready'));
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => ZNR.theme(state.appearance?.theme || 'system'));
document.documentElement.setAttribute('data-panel-ready', '1');
