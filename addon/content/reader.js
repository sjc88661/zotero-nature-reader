'use strict';
const $ = id => document.getElementById(id);
let prefixes = new Map(), viewCaptions = new Map();
let state = {}, signature = '', readingId = '', expandedGroups = new Set(), lastNavigation = '', positionTimer;
let appearance = { fontSize: 20, fontFamily: 'source', chineseFont: 'sans', paperWidth: 1280, fitWidth: true, outlineOpen: false, theme: 'system', showHighlights: true };
const nodes = new Map(), groups = new Map(), loadedFonts = new Map();
// Switching languages is local. Leave the block nodes and their source offsets
// in place so figures, annotations and selections keep the same identities.
function showMode(translation) {
  document.body.dataset.mode = translation ? 'translation' : 'bilingual';
  document.title = translation ? '纯译文' : '双语精读';
  for (const [id, active] of [['translation-only', translation], ['bilingual', !translation]]) {
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
  $('figure-tab-caption').textContent = translation ? '中文图注' : '双语图注';
  for (const label of document.querySelectorAll('[data-zh-label]')) {
    label.textContent = translation ? label.dataset.zhLabel : label.dataset.dualLabel;
  }
}
function modeLabel(node, dual, zh) {
  if (dual !== zh) {
    node.dataset.dualLabel = dual;
    node.dataset.zhLabel = zh;
  }
  node.textContent = state.mode === 'translation' ? zh : dual;
}
function position() {
  const article = [...document.querySelectorAll('.reading-anchor')].find(node => !node.closest('details:not([open])') && node.getClientRects().length && node.getBoundingClientRect().bottom > 90);
  return { scrollTop: document.scrollingElement.scrollTop, blockId: article?.dataset.id || '', offset: article ? article.getBoundingClientRect().top - 60 : 0, anchorHeight: article?.getBoundingClientRect().height || 0, anchorVersion: 3, expandedGroups: [...expandedGroups] };
}
function reveal(article) { for (let parent = article?.parentElement; parent; parent = parent.parentElement) if (parent.localName === 'details') parent.open = true; }
function sourceAnchor(id) {
  let node = document.getElementById('source-' + id);
  if (node?.dataset.visualParentId) node = document.getElementById('source-' + node.dataset.visualParentId);
  if (!node) return;
  // A continuation's original carries its ID even when it is hidden.
  if (state.mode === 'translation' && node.classList.contains('source-part')) {
    const owner = node.closest('.continuation-paragraph');
    node = [...owner.querySelectorAll('.source-part.translation')].find(part => part.dataset.sourceId === id && part.textContent) || owner;
  }
  return node;
}
function restorePosition(saved) {
  if (!saved) return;
  const article = saved.blockId && sourceAnchor(saved.blockId);
  reveal(article);
  let offset = saved.anchorVersion >= 2 ? saved.offset || 0 : 0;
  if (article && saved.anchorVersion === 3 && offset < 0 && saved.anchorHeight > 0) offset *= article.getBoundingClientRect().height / saved.anchorHeight;
  document.scrollingElement.scrollTop = article ? document.scrollingElement.scrollTop + article.getBoundingClientRect().top - 60 - offset : saved.scrollTop || 0;
}
function locate(id) {
  const node = sourceAnchor(id);
  if (!node) return;
  reveal(node); node.scrollIntoView({ block: 'center', behavior: 'auto' }); node.classList.remove('located'); void node.offsetWidth; node.classList.add('located');
  window.setTimeout(() => node.classList.remove('located'), 2200); queuePosition();
}
function applyAppearance(next) {
  appearance = { ...appearance, ...next };
  document.documentElement.style.setProperty('--reader-font', appearance.fontSize + 'px');
  document.documentElement.style.setProperty('--paper-width', appearance.fitWidth ? '100%' : appearance.paperWidth + 'px');
  document.body.dataset.fitWidth = String(appearance.fitWidth);
  document.body.dataset.font = appearance.fontFamily; document.body.dataset.chineseFont = appearance.chineseFont;
  document.body.dataset.highlights = String(appearance.showHighlights); ZNR.theme(appearance.theme);
  $('reader-font-family').value = appearance.fontFamily; $('reader-chinese-font').value = appearance.chineseFont; $('reader-theme').value = appearance.theme;
  $('reader-font-size').value = appearance.fontSize; $('font-size-value').textContent = appearance.fontSize + ' px';
  $('reader-width').value = appearance.paperWidth; $('width-value').textContent = appearance.fitWidth ? '适应窗口' : appearance.paperWidth + ' px';
  $('fit-width').setAttribute('aria-pressed', String(appearance.fitWidth)); $('toggle-highlights').setAttribute('aria-pressed', String(appearance.showHighlights));
  $('outline-panel').hidden = !appearance.outlineOpen; $('toggle-outline').setAttribute('aria-expanded', String(appearance.outlineOpen));
}
function changeAppearance(patch) { const saved = position(); applyAppearance(patch); restorePosition(saved); ZNR.action('appearance', { appearance: patch }); }
function reconcile(parent, desired) {
  for (let i = 0; i < desired.length; i++) if (parent.children[i] !== desired[i]) parent.insertBefore(desired[i], parent.children[i] || null);
  const keep = new Set(desired); for (const child of [...parent.children]) if (!keep.has(child)) child.remove();
}
function sourceButton(block, compact = false) {
  const button = ZNR.element('button', compact ? `p.${block.page}` : `${block.id} · 原文第 ${block.page} 页`, 'source-button');
  button.title = `${block.id} · 定位原文第 ${block.page} 页`; button.setAttribute('aria-label', button.title);
  button.addEventListener('click', () => ZNR.action('source', { blockId: block.id, page: block.page })); return button;
}
function categoryTone(category) { return /方法/.test(category) ? 'amber' : /结果/.test(category) ? 'blue' : /局限|不足/.test(category) ? 'rose' : /结论/.test(category) ? 'violet' : 'green'; }
function paintText(node, block, language, sourceOffset = 0, sourceEnd = block[language].length) {
  const text = block[language], layout = state.layout?.blocks?.[block.id];
  const runs = language === 'original' ? layout?.runs || [] : [];
  const annotations = (state.annotations || []).flatMap(a => (a.segments || []).filter(s => s.blockId === block.id && s.language === language).map(s => ({ ...s, key: a.key, color: a.color })));
  const highlights = (state.reading.guide?.highlights || []).filter(h => h.blockId === block.id).flatMap(h => {
    const quote = h[language]; if (!quote || text.indexOf(quote) < 0) return [];
    const start = text.indexOf(quote); return [{ start, end: start + quote.length, tone: categoryTone(h.category) }];
  });
  const prefix = language === 'original' && prefixes.get(block.id);
  const boundaries = [...new Set([sourceOffset, sourceEnd, prefix?.end, ...[...runs, ...annotations, ...highlights].flatMap(r => [r.start, r.end])])].filter(n => Number.isInteger(n) && n >= sourceOffset && n <= sourceEnd).sort((a, b) => a - b);
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i], end = boundaries[i + 1]; if (end <= start) continue;
    const run = runs.find(r => r.start <= start && r.end >= end), marked = annotations.filter(r => r.start < end && r.end > start), emphasis = highlights.find(r => r.start < end && r.end > start);
    const span = ZNR.element('span', text.slice(start, end));
    if (run) {
      if (run.bold) span.style.fontWeight = '700'; if (run.italic) span.style.fontStyle = 'italic';
      if (run.script === 'super' || run.script === 'sub') { span.classList.add('script-' + run.script); }
      else if (run.size && layout.baseSize && Math.abs(run.size / layout.baseSize - 1) > .12) span.style.fontSize = Math.max(.72, Math.min(1.5, run.size / layout.baseSize)) + 'em';
      if (run.fontId && /^[a-zA-Z0-9_-]+$/.test(run.fontId)) { span.classList.add('pdf-run'); span.style.setProperty('--source-face', `var(--pdf-${run.fontId}, var(--serif))`); }
    }
    if (prefix && end <= prefix.end) {
      span.classList.add('section-prefix');
      if (end === prefix.end) span.classList.add('prefix-end');
    }
    if (emphasis) { span.classList.add('reading-emphasis'); span.dataset.tone = emphasis.tone; }
    if (marked.length) { span.classList.add('user-highlight'); span.dataset.annotationKeys = marked.map(a => a.key).join(','); span.style.setProperty('--mark-color', marked[0].color); span.title = '点击编辑高亮与批注'; }
    node.append(span);
  }
}
// Empty inline markers have no text or offsets. A Chinese-only break can
// split a highlighted span and never needs an invented English counterpart.
function formatChinese(paragraph) {
  const text=paragraph.textContent;
  if ((text.match(/[A-Za-z]/g)||[]).length>text.length*.23) paragraph.classList.add('mixed-prose');
  const pauses=ZNRDisplay.pauses(text);
  if (!pauses.length) return;
  const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
  let start=0, n=0;
  const points=[];
  for (let leaf; n<pauses.length && (leaf=walker.nextNode());) {
    const end=start+leaf.length;
    while(n<pauses.length && pauses[n]<=end) points.push([leaf,pauses[n++]-start]);
    start=end;
  }
  for (const [leaf,offset] of points.reverse()) {
    const marker=ZNR.element('span',undefined,'zh-pause');
    marker.setAttribute('aria-hidden','true');
    if (offset===leaf.length) leaf.after(marker);
    else leaf.splitText(offset).before(marker);
  }
}
function blockArticle(block, isTitle = false, compact = false) {
  const annotations = (state.annotations || []).filter(a => a.segments.some(s => s.blockId === block.id) || a.paragraphRefs?.includes(block.id));
  const stamp = JSON.stringify([block, prefixes.get(block.id), state.layout?.revision, state.layout?.status, state.reading.guide?.highlights?.filter(h => h.blockId === block.id), annotations, !!state.assets?.[block.asset], isTitle, compact]);
  const cached = nodes.get(block.id); if (cached?.stamp === stamp) return cached.node;
  const article = ZNR.element('article', undefined, 'source-block reading-anchor ' + block.type + (isTitle ? ' paper-title-block' : '') + (compact ? ' compact-fragment' : ''));
  article.id = 'source-' + block.id; article.dataset.id = block.id; article.dataset.page = block.page;
  const meta = ZNR.element('div', undefined, 'block-meta'); meta.append(sourceButton(block, !compact)); article.append(meta);
  if (block.original) { const original = ZNR.element(isTitle ? 'h1' : block.type === 'heading' ? 'h2' : 'div', undefined, 'original'); paintText(original, block, 'original'); article.append(original); }
  if (block.asset) {
    const actions = ZNR.element('div', undefined, 'figure-actions');
    const ask = ZNR.element('button', '问这张图', 'text-button'), explain = ZNR.element('button', '图表与解读', 'text-button');
    ask.addEventListener('click', () => ZNRTools.askFigure(block)); explain.addEventListener('click', () => ZNRTools.openFigure(block, explain));
    actions.append(ask, explain); article.append(actions);
    if (state.assets?.[block.asset]) {
      const image = ZNR.element('img'); image.src = state.assets[block.asset]; image.alt = `原文第 ${block.page} 页完整图表`; image.loading = 'lazy'; image.draggable = false;
      if (block.bbox) image.style.aspectRatio = (block.bbox[2] - block.bbox[0]) + ' / ' + (block.bbox[3] - block.bbox[1]);
      image.tabIndex = 0; image.setAttribute('role', 'button'); image.title = '点击放大查看完整图表';
      image.addEventListener('click', () => ZNRTools.openFigure(block, image)); image.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ZNRTools.openFigure(block, image); } }); article.append(image);
    } else article.append(ZNR.element('div', '图片暂不可用，请回到原文查看。', 'pending-translation'));
  }
  if (block.translation?.trim()) {
    const translation = ZNR.element('div', undefined, 'translation');
    translation.lang = 'zh-CN';
    paintText(translation, block, 'translation');
    if (!compact && !isTitle && block.type==='paragraph') formatChinese(translation);
    article.append(translation);
  } else if (block.original && !block.asset) {
    if (block.type === 'equation' || (compact && !/[a-zA-Z]{3,}/.test(block.original))) article.classList.add('keep-data');
    else if (block.status !== 'complete') article.append(ZNR.element('div', '等待本段译文…', 'pending-translation'));
    else article.append(ZNR.element('div', '本段暂无译文', 'pending-translation translation-placeholder'));
  }
  for (const annotation of annotations.filter(a => a.paragraphRefs?.includes(block.id) && !a.segments.some(s => s.blockId === block.id && s.language === 'translation'))) {
    const badge = ZNR.element('button', '本段有原文标注', 'paragraph-annotation'); badge.dataset.annotationKeys = annotation.key; article.append(badge);
  }
  nodes.set(block.id, { stamp, node: article }); return article;
}
function continuationArticle(blocks, isTitle=false) {
  const key='continuation:'+blocks[0].id, ids=new Set(blocks.map(b=>b.id));
  const annotations=(state.annotations||[]).filter(a=>(a.segments||[]).some(s=>ids.has(s.blockId))||a.paragraphRefs?.some(id=>ids.has(id)));
  const stamp=JSON.stringify([blocks,isTitle,prefixes.get(blocks[0].id),state.layout?.revision,state.layout?.status,annotations,state.reading.guide?.highlights]);
  const cached=nodes.get(key);if(cached?.stamp===stamp)return cached.node;
  const article=ZNR.element('article',undefined,'source-block reading-anchor continuation-paragraph');article.id='source-'+blocks[0].id;article.dataset.id=blocks[0].id;article.dataset.page=blocks[0].page;
  const meta=ZNR.element('div',undefined,'block-meta');
  for(const [i,block] of blocks.entries()) {
    const button=sourceButton(block,true);
    if (i && block.page===blocks[i-1].page) button.classList.add('same-page');
    meta.append(button);
  }
  article.append(meta);
  const isHeading=blocks[0].type==='heading';
  if (isHeading) article.classList.add('heading');
  if (isTitle) article.classList.add('paper-title-block');
  const translationSpans=ZNRLayout.translationSpans(blocks);
  for(const chunk of ZNRReaderPlan.chunks(blocks,translationSpans)) for(const language of ['original','translation']){
    const paragraph=ZNR.element(isHeading && language==='original'?(isTitle?'h1':'h2'):'div',undefined,'continuation-'+language);let previous='';
    if (language === 'translation') paragraph.lang = 'zh-CN';
    for (const {block,index,start,end} of chunk) {
      const text=block[language]||'';
      const whole=start[language]===0 && end[language]===text.length;
      let ranges=language==='translation' && whole ? ZNRLayout.displayRanges(translationSpans[index])
        : [{start:start[language],end:end[language]}];
      // An existing annotation on legacy commentary takes precedence over folding.
      if(whole && annotations.some(a=>(a.segments||[]).some(s=>s.blockId===block.id&&s.language===language&&ranges.reduce((n,r)=>n+Math.max(0,Math.min(r.end,s.end)-Math.max(r.start,s.start)),0)<s.end-s.start)))ranges=[{start:0,end:text.length}];
      const visible=ranges.map(r=>text.slice(r.start,r.end)).join('');
      if(previous && visible) {
        let space=ZNRLayout.separator(previous,visible,language);
        if (language==='translation' && (/[，、。；：？！“（《]$/.test(previous) || /^[，。、；：？！）”》]/.test(visible) ||
            /[）”》]$/.test(previous) && /^[\u3400-\u9fff]/.test(visible))) space='';
        if (space) paragraph.append(document.createTextNode(space));
      }
      for(const range of ranges){
        const part=ZNR.element('span',undefined,'source-part '+language);part.dataset.sourceId=block.id;part.dataset.page=block.page;part.dataset.language=language;part.dataset.sourceOffset=String(range.start);part.dataset.sourceEnd=String(range.end);
        if(language==='original'&&index&&range.start===0){part.id='source-'+block.id;part.dataset.id=block.id;}
        paintText(part,block,language,range.start,range.end);paragraph.append(part);
      }
      if (language === 'translation' && !text.trim() && block.original) {
        paragraph.append(ZNR.element('span', block.status === 'complete' ? '本段暂无译文' : '等待本段译文…', 'pending-translation translation-placeholder'));
      }
      previous=visible;
    }
    if (!isHeading && language==='translation') formatChinese(paragraph);
    article.append(paragraph);
  }
  if (!isHeading && blocks.length>1) {
    const sources=ZNR.element('div',undefined,'continuation-sources');sources.append(ZNR.element('span','原文续段','muted small'));
    for(const block of blocks)sources.append(sourceButton(block));article.append(sources);
  }
  const legacyNotes=translationSpans.flatMap((span,index)=>span.notes.map(note=>`${blocks[index].id}：${note}`));
  if(legacyNotes.length){const details=ZNR.element('details',undefined,'fragment-group');details.append(ZNR.element('summary','原译文的断栏说明（已折叠）'));for(const note of legacyNotes)details.append(ZNR.element('p',note,'muted small'));article.append(details);}
  for(const annotation of annotations.filter(a=>a.paragraphRefs?.some(id=>ids.has(id))&&!(a.segments||[]).some(s=>ids.has(s.blockId)))){
    const badge=ZNR.element('button','本段有原文标注','paragraph-annotation');badge.dataset.annotationKeys=annotation.key;article.append(badge);
  }
  nodes.set(key,{stamp,node:article});return article;
}
function fragmentGroup(key, blocks, graphic) {
  let group = groups.get(key);
  const authors = key.startsWith('authors-');
  if (!group) {
    group = ZNR.element('details', undefined, 'fragment-group' + (authors ? ' author-details' : '')); group.dataset.group = key; group.open = expandedGroups.has(key);
    const summary = ZNR.element('summary'); summary.append(ZNR.element('span', authors ? '文献信息 · 作者、单位与出版说明' : graphic ? '图表文字与译文' : `第 ${blocks[0].page} 页附注`), ZNR.element('span', authors ? [state.paper?.journal, state.paper?.year].filter(Boolean).join(' · ') : `${blocks.length} 条 · 点击展开`, 'muted small'));
    group.append(summary, ZNR.element('div', undefined, 'fragment-list')); groups.set(key, group);
    group.addEventListener('toggle', () => { if (group.open) expandedGroups.add(key); else expandedGroups.delete(key); queuePosition(); });
  }
  if (graphic) modeLabel(group.firstElementChild.firstElementChild, '图表文字与译文', '图表文字');
  if (!authors) group.firstElementChild.lastElementChild.textContent = `${blocks.length} 条 · 点击展开`;
  reconcile(group.lastElementChild, blocks.map(block => blockArticle(block, false, true))); return group;
}
function tableArticle(table, byId) {
  const caption = byId.get(table.captionId), asset = byId.get(table.assetId);
  const wrapper = ZNR.element('section', undefined, 'recovered-table');
  if (asset) {
    wrapper.id='source-'+asset.id; wrapper.dataset.id=asset.id; wrapper.dataset.page=asset.page;
    wrapper.classList.add('reading-anchor');
  }
  wrapper.append(blockArticle(caption));
  const toolbar = ZNR.element('div', undefined, 'table-actions');
  const rows = fragmentGroup('table-'+caption.id, table.ids.map(id=>byId.get(id)), true);
  modeLabel(rows.firstElementChild.firstElementChild, '表格原文与译文', '表格数据');
  toolbar.append(sourceButton(caption));
  if (asset?.readingNote?.text) {
    const old=ZNR.element('button','查看原有截图和解读','text-button');
    old.addEventListener('click',()=>ZNRTools.openFigure(asset,old)); toolbar.append(old);
  }
  wrapper.append(toolbar);
  if (table.image) {
    const scroller=ZNR.element('div',undefined,'table-scroll');
    const image=ZNR.element('img'), toggle=ZNR.element('button','放大表格','text-button');
    image.alt=caption.translation || caption.original; image.src=table.image;
    const zoom=()=>{
      const enlarged=scroller.classList.toggle('enlarged');
      toggle.textContent=enlarged?'适应宽度':'放大表格';
      toggle.setAttribute('aria-pressed',String(enlarged));
    };
    toggle.addEventListener('click',zoom); image.addEventListener('click',zoom);
    image.addEventListener('error',()=>{ scroller.hidden=true; toggle.hidden=true; rows.open=true; });
    toolbar.append(toggle);
    if (table.rotation===90) {
      // Rotate the original crop without a lossy re-encode. Reserve the
      // rotated geometry even before the bitmap has decoded.
      const crop=ZNR.element('div',undefined,'sideways-table');
      const [x,y,r,low]=table.bbox, ratio=(r-x)/(low-y);
      crop.style.aspectRatio=String(1/ratio);
      image.style.width=(ratio*100)+'%';
      crop.append(image); scroller.append(crop);
    } else scroller.append(image);
    wrapper.append(scroller);
  } else rows.open=true;
  wrapper.append(rows);
  return wrapper;
}
async function installFonts(next) {
  for (const font of next.layout?.fonts || []) {
    if (!next.fonts?.[font.id] || loadedFonts.has(font.id) || !/^[a-zA-Z0-9_-]+$/.test(font.id)) continue;
    const saved = position(), before = document.scrollingElement.scrollTop, paperKey = next.key;
    const face = new FontFace(font.family, `url(${next.fonts[font.id]})`, { display: 'swap' }); loadedFonts.set(font.id, face);
    try { await face.load(); document.fonts.add(face); document.documentElement.style.setProperty('--pdf-' + font.id, '"' + font.family.replaceAll('"', '') + '"'); if (state.key === paperKey && Math.abs(document.scrollingElement.scrollTop - before) < 3) restorePosition(saved); }
    catch { loadedFonts.delete(font.id); }
  }
  const fonts = next.layout?.fonts || []; $('font-status').textContent = fonts.length ? `原文 ${fonts.filter(f => f.available).length} / ${fonts.length} 种字体可用；其余自动使用学术字体。` : '原文字体准备中，当前使用本地学术字体。';
}
function render(next) {
  const changedPaper = state.key !== next.key || readingId !== next.reading?.id;
  const savedPosition = !changedPaper && signature ? position() : next.position;
  const translation = next.mode === 'translation';
  const switching = translation !== (state.mode === 'translation');
  let savedSelection = !changedPaper ? ZNRTools.capture() : null;
  if (switching) {
    $('selection-tools').hidden = true;
    if (translation && savedSelection?.segments?.some(s => s.language === 'original')) {
      window.getSelection()?.removeAllRanges();
      savedSelection = null;
    }
  }
  if (switching || changedPaper) showMode(translation);
  $('translation-only').disabled = !next.key || !next.reading?.blocks?.some(b => b.translation?.trim());
  $('translation-only').title = $('translation-only').disabled ? '有译文后即可切换' : '只看中文译文和图表，不重新翻译';
  state = next; applyAppearance(next.appearance || {});
  if (changedPaper) { window.clearTimeout(positionTimer); nodes.clear(); groups.clear(); expandedGroups = new Set(next.position?.expandedGroups || []); ZNRTools.reset(); signature = ''; }
  const reading = next.reading; readingId = reading?.id || '';
  $('toggle-sidebar').setAttribute('aria-pressed', String(!next.sidebarCollapsed));
  if (!reading) {
    ZNRTools.update(next);
    $('reading-body').replaceChildren(); $('outline').replaceChildren(); $('figure-outline').replaceChildren();
    const empty = ZNR.element('div', undefined, 'reader-empty'); empty.append(ZNR.element('span', 'N', 'empty-symbol'), ZNR.element('h1', '读懂原文，逐段深入'), ZNR.element('p', '点击阅读助手中的“开始精读”，已完成段落与讨论将自动保存到 Obsidian。')); $('reading-body').append(empty); $('reading-status').textContent = ''; return;
  }
  $('reading-status').textContent = reading.status === 'complete' ? '全文已完成' : `${reading.doneBlocks || 0} / ${reading.totalBlocks || 0} 段`;
  if (next.reflow?.status==='running') $('reading-status').textContent='正在智能重排…';
  else if (next.reflow?.enabled && next.reflow.plan?.version===1 && next.reflow.plan.readingId===reading.id) $('reading-status').textContent='智能排版';
  const stamp = JSON.stringify([reading.id, reading.revision, next.reflow?.enabled, next.reflow?.plan, next.layout?.revision, next.layout?.status, next.annotations || [], Object.keys(next.assets || {})]);
  const rebuilding = stamp !== signature;
  if (rebuilding) {
    const base = ZNRReaderPlan.build(reading, next.paper, next.layout, next.tableViews);
    const local = ZNRDisplay.arrange(base, next.paper, next.layout, next.reflow);
    const plan = ZNRAgentLayout.apply(local, reading, next.layout, next.reflow);
    prefixes = plan.prefixes;
    viewCaptions = new Map(plan.blocks.filter(b=>b.asset && b.captionIds?.length).map(b=>[b.id,b.captionIds]));
    const {blocks, byId} = plan, captionOwners = new Map();
    for (const block of blocks) if (block.asset) for (const id of block.captionIds || []) if (byId.get(id)?.type === 'caption') captionOwners.set(id, block.id);
    const desired = [], notes = [], toc = [], figures = [], lastOnPage = new Map(); for (const block of blocks) lastOnPage.set(block.page, block.id);
    if (!plan.titleId) desired.push(ZNR.element('h1', plan.title, /[\u3400-\u9fff]/.test(plan.title) ? 'reading-title' : 'reading-title source-title'));
    const addMetadata = () => { if (plan.metadataKey) desired.push(fragmentGroup(plan.metadataKey, plan.groups.get(plan.metadataKey), false)); };
    if (!plan.titleId) addMetadata();
    const nav = (block, text, imageSource, translated = text, rotation = 0) => {
      const link = ZNR.element('button', undefined, imageSource !== undefined ? 'figure-nav-item' : '');
      if (imageSource) {
        const image=ZNR.element('img'); image.src=imageSource; image.alt=''; image.loading='lazy'; if(rotation===90) image.style.transform='rotate(90deg)'; link.append(image);
      }
      const label = ZNR.element('span');
      modeLabel(label, text, translated || ('第 ' + block.page + ' 页' + (imageSource !== undefined ? '图表' : '')));
      link.append(label);
      link.addEventListener('click', () => { locate(block.id); changeAppearance({ outlineOpen: false }); });
      (imageSource !== undefined ? figures : toc).push(link);
    };
    const suffixes = new Map([...prefixes].filter(([,p])=>p.previous).map(([id,p])=>[p.previous,byId.get(id).original.slice(0,p.end).trim()]));
    for (const block of blocks) {
      const continued = plan.continuationOwners.has(block.id) && plan.continuationOwners.get(block.id)!==block.id;
      const table = plan.tableById.get(block.id);
      if (table) {
        const caption = byId.get(table.captionId);
        desired.push(tableArticle(table,byId));
        nav(block,caption.translation || caption.original,table.image || '',caption.translation || '',table.rotation);
      } else if (!continued && !plan.owners.has(block.id) && !captionOwners.has(block.id) && !block.visualParentId) {
        const parts=plan.continuations.get(block.id) ||
          (block.id!==plan.titleId && ZNRReaderPlan.pairedBreaks(block).length ? [block] : null);
        const article = parts ? continuationArticle(parts,plan.titleId===block.id) : blockArticle(block, plan.titleId === block.id);
        if (block.type==='heading') {
          const label=(parts||[block]).map(b=>b.original).join(' ');
          article.classList.toggle('subheading',/^\s*\d+\.\d+/.test(label));
          article.classList.toggle('abstract-heading',/^(abstract|summary)$/i.test(label.trim()));
          article.classList.toggle('keyword-heading',/^key\s*words?$/i.test(label.trim()));
        }
        desired.push(article);
        if (block.id === plan.titleId) addMetadata();
        for (const id of block.captionIds || []) if (byId.get(id)?.type === 'caption') {
          const caption = blockArticle(byId.get(id));
          for (const previous of [...article.children]) if (previous.id === caption.id && previous !== caption) previous.remove();
          if (caption.parentElement !== article) article.append(caption);
        }
        if (block.type === 'heading' && block.id !== plan.titleId) {
          const name = suffixes.has(block.id) ? block.original+' '+suffixes.get(block.id)
            : (parts||[block]).map(b=>b.translation||b.original).join(' ');
          nav(block,name,undefined,(parts||[block]).map(b=>b.translation).filter(Boolean).join(' '));
        }
        const prefix=prefixes.get(block.id);
        if (prefix && !prefix.previous) {
          const zh = block.translation?.trim().split(/[：:。！？\n]/)[0] || '';
          nav(block,block.original.slice(0,prefix.end).trim(),undefined,zh.length > 32 ? zh.slice(0,32)+'…' : zh);
        }
        if (block.asset) {
          const caption = byId.get(block.captionIds?.[0]);
          nav(block,caption?.translation || caption?.original || `第 ${block.page} 页图表`,state.assets?.[block.asset] || '',caption?.translation || '');
        }
      }
      const graphics = plan.groups.get('graphic-' + block.id);
      if (graphics) desired.push(fragmentGroup('graphic-' + block.id, graphics, true));
      // A continued source can be the final block on this page as well.
      if (lastOnPage.get(block.page) === block.id && plan.groups.has('notes-' + block.page)) notes.push(fragmentGroup('notes-' + block.page, plan.groups.get('notes-' + block.page), false));
    }
    // Only fold an explicitly labelled run of citations. A later section
    // or graphic remains in the reading flow and each citation stays linkable.
    const refs=desired.findIndex(n=>n.classList.contains('heading') &&
      /^(?:references|bibliography|literature cited|参考文献)$/i.test(byId.get(n.dataset.id)?.original?.trim()||''));
    if (refs>=0) {
      const list=[];
      for (const row of desired.slice(refs+1)) {
        if (!row.matches('.paragraph, .continuation-paragraph:not(.heading)')) break;
        list.push(row);
      }
      const sample=list.slice(0,5).map(n=>byId.get(n.dataset.id)?.original||'').join(' ');
      if (list.length>=2 && (sample.match(/\b(?:19|20)\d{2}\b/g)||[]).length>=3) {
        const drawer=ZNR.element('details',undefined,'fragment-group bibliography');
        drawer.open=expandedGroups.has('references');
        drawer.append(ZNR.element('summary','查看参考文献'),...list);
        drawer.addEventListener('toggle',()=>{
          if (!drawer.isConnected) return;
          if (drawer.open) expandedGroups.add('references'); else expandedGroups.delete('references');
          queuePosition();
        });
        desired.splice(refs+1,list.length,drawer);
      }
    }
    // Page boundaries disappear in a continuous article. Keep every note
    // reachable at the end and auto-expand its page when locating an ID.
    if (notes.length>1) {
      const appendix=ZNR.element('details',undefined,'fragment-group page-appendix');
      appendix.open=expandedGroups.has('all-notes');
      appendix.append(ZNR.element('summary','各页附注与出版信息 · '+notes.length+' 页'),...notes);
      appendix.addEventListener('toggle',()=>{
        if (!appendix.isConnected) return;
        if (appendix.open) expandedGroups.add('all-notes'); else expandedGroups.delete('all-notes');
        queuePosition();
      });
      desired.push(appendix);
    } else desired.push(...notes);
    reconcile($('reading-body'), desired);
    for (const block of reading.blocks) if (block.visualParentId && !document.getElementById('source-' + block.id)) {
      const anchor = ZNR.element('span', undefined, 'source-alias'); anchor.id = 'source-' + block.id; anchor.dataset.visualParentId = block.visualParentId; document.getElementById('source-' + block.visualParentId)?.prepend(anchor);
    }
    if (!toc.length) for (const page of [...new Set(reading.blocks.map(b => b.page))]) { const block = reading.blocks.find(b => b.page === page), link = ZNR.element('button', `第 ${page} 页`); link.addEventListener('click', () => locate(block.id)); toc.push(link); }
    $('outline').replaceChildren(...toc); $('figure-outline').replaceChildren(...figures);
    document.documentElement.setAttribute('data-reader-ready','1');
    signature = stamp;
    restorePosition(savedPosition); ZNRTools.restoreSelection(savedSelection); installFonts(next);
  } else if (switching) {
    restorePosition(savedPosition);
  }
  if (switching || rebuilding) {
    for (const title of $('reading-body').querySelectorAll('.paper-title-block > .translation, .heading > .translation, .heading > .continuation-translation')) {
      if (translation) {
        title.setAttribute('role', 'heading');
        title.setAttribute('aria-level', title.parentElement.classList.contains('paper-title-block') ? '1' : '2');
      } else {
        title.removeAttribute('role');
        title.removeAttribute('aria-level');
      }
    }
  }
  if (switching && !changedPaper) queuePosition();
  // Keep the figure dialog in sync even when only the chat or annotations change.
  if (next.reflow?.enabled && next.reflow.plan?.captions?.length && viewCaptions.size) {
    state={...next,reading:{...reading,blocks:reading.blocks.map(b=>viewCaptions.has(b.id) ? {...b,captionIds:viewCaptions.get(b.id)} : b)}};
  }
  ZNRTools.update(state);
  if (next.navigation?.id && next.navigation.id !== lastNavigation) {
    lastNavigation = next.navigation.id;
    const figure=next.navigation.openFigure&&state.reading.blocks.find(b=>b.id===next.navigation.blockId&&b.asset);
    if(figure)ZNRTools.openFigure(figure);else locate(next.navigation.blockId);
  }
}
ZNRTools.init({ state: () => state, position, restore: restorePosition, paintText });
let layoutAnchor;
document.addEventListener('znr-before-layout', () => { if (state.reading && !layoutAnchor) layoutAnchor = position(); });
document.addEventListener('znr-after-layout', () => { if (layoutAnchor) { restorePosition(layoutAnchor); layoutAnchor = null; queuePosition(); } });
document.addEventListener('znr-state', event => { try { render(JSON.parse(event.detail)); } catch (error) { ZNRTools.feedback('阅读界面：' + error.message); console.error(error); } });
for (const [id, mode] of [['original','pdf'], ['bilingual','bilingual'], ['translation-only','translation']]) {
  $(id).addEventListener('mousedown', event => { if (event.button === 0) event.preventDefault(); });
  $(id).addEventListener('click', () => ZNR.action('mode', { mode, paperKey: state.key }));
}
$('toggle-sidebar').addEventListener('click', () => ZNR.action('toggle-sidebar'));
$('toggle-outline').addEventListener('click', () => changeAppearance({ outlineOpen: !appearance.outlineOpen })); $('close-outline').addEventListener('click', () => changeAppearance({ outlineOpen: false }));
$('toggle-highlights').addEventListener('click', () => changeAppearance({ showHighlights: !appearance.showHighlights }));
for (const [id, field] of [['reader-font-family', 'fontFamily'], ['reader-chinese-font', 'chineseFont'], ['reader-theme', 'theme']]) $(id).addEventListener('change', event => changeAppearance({ [field]: event.target.value }));
$('reader-font-size').addEventListener('input', event => changeAppearance({ fontSize: Number(event.target.value) })); $('reader-width').addEventListener('input', event => changeAppearance({ paperWidth: Number(event.target.value), fitWidth: false }));
$('fit-width').addEventListener('click', () => changeAppearance({ fitWidth: true })); $('comfort-width').addEventListener('click', () => changeAppearance({ fitWidth: false, paperWidth: 1120 }));
for (const [id, isFigures] of [['outline-sections', false], ['outline-figures', true]]) $(id).addEventListener('click', () => { $('outline').hidden = isFigures; $('figure-outline').hidden = !isFigures; $('outline-sections').classList.toggle('active', !isFigures); $('outline-figures').classList.toggle('active', isFigures); });
document.addEventListener('click', event => { if (!event.target.closest?.('#appearance-menu')) $('appearance-menu').open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape') { $('appearance-menu').open = false; if (appearance.outlineOpen) changeAppearance({ outlineOpen: false }); } });
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => ZNR.theme(appearance.theme));
function queuePosition() {
  window.clearTimeout(positionTimer);
  const paperKey = state.key;
  positionTimer = window.setTimeout(() => {
    if (paperKey && paperKey === state.key && $('reading-body').getClientRects().length)
      ZNR.action('position', { paperKey, position: position() });
  }, 500);
}
document.addEventListener('scroll', queuePosition, { passive: true });
document.addEventListener('DOMContentLoaded', () => ZNR.action('ready'));
