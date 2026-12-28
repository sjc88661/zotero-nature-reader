(function (root) {
  'use strict';
  // Project the cached sources onto the reading page. No changes to the
  // versioned flow shared by Harness, Obsidian or the annotation service.
  const plainTitle = text => String(text || '').replace(/<\/?(?:i|em|strong|b|sub|sup|sc|small)>/gi, '')
    .replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+([,.)])/g,'$1').replace(/\(\s+/g,'(');
  const key = s => plainTitle(s).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  function front(blocks, title, authors, layout, margins) {
    const wanted = key(title), first = blocks[0]?.page;
    const titleBlock = wanted && blocks.find(b => b.page === first && ['paragraph','heading'].includes(b.type)
      && (key(b.original) === wanted || key((b.original||'').replace(/^(?:research\s+article|article|minireview|review|protocol)\s+/i,'')) === wanted));
    const metadataIds = new Set();
    if (titleBlock) {
      margins.delete(titleBlock.id);
      const names = Array.isArray(authors) ? authors.filter(n=>typeof n==='string'&&n.length>3).map(key) : [];
      const i = blocks.indexOf(titleBlock);
      for (const b of blocks.slice(i+1,i+5)) {
        if (b.page !== first || !b.original || margins.has(b.id)) continue;
        if (b.original.length > 700 || !['paragraph','heading'].includes(b.type)) break;
        const value = key(b.original);
        const matches = names.filter(name=>value.includes(name)).length;
        if (!names.length || matches < Math.min(names.length,metadataIds.size ? 1 : 2)) break;
        metadataIds.add(b.id);
      }
      // Journal mastheads sometimes appear as wide uncaptioned figures.
      // Retain their image and existing interpretation in publication details.
      const page = layout?.pages?.[first];
      if (page && !page.rotation) for (const b of blocks.slice(0,i)) {
        if (b.asset && !b.captionIds?.length && b.bbox?.[3] < page.height*.20 &&
          b.bbox[2]-b.bbox[0] > page.width*.65 && b.bbox[3]-b.bbox[1] < page.height*.12) metadataIds.add(b.id);
      }
    }
    for (const b of blocks) {
      if (b.page !== first) break;
      if (b.type==='paragraph' && /\b(?:is|are) at the (?:University|Institute)\b/i.test(b.original)
        && /e-?mail:\s*\S+@/i.test(b.original)) metadataIds.add(b.id);
    }
    return { titleId:titleBlock?.id, metadataIds };
  }

  function placeTables(blocks, tables, layout) {
    // Use the width of the rows, not the width of the caption, for a table
    // spanning both columns. Keep a table in one column in its original slot.
    for (const t of tables) {
      if (t.assetId || t.bbox[2]-t.bbox[0] < layout.pages[t.page].width*.62) continue;
      const i = blocks.findIndex(b=>b.id===t.captionId);
      const caption = blocks[i];
      if (i<0) continue;
      let last = i;
      for (let j=i+1; j<blocks.length && blocks[j].page===t.page; j++) {
        const b=blocks[j];
        if (b.type!=='note' && b.bbox?.[3] <= caption.bbox[1]+1) last=j;
      }
      if (last>i) blocks.splice(last,0,blocks.splice(i,1)[0]);
    }
  }

  function headings(plan, blocks, layout) {
    const prefixes = new Map();
    const visible = blocks.filter(b=>!plan.owners.has(b.id) && !b.visualParentId);
    for (let i=0; i<visible.length; i++) {
      const b=visible[i], a=visible[i-1], mapped=layout?.blocks?.[b.id];
      if (b.id===plan.titleId || !b.bbox || !mapped?.mapped || layout?.pages?.[b.page]?.rotation) continue;
      const first=mapped.runs?.[0], next=mapped.runs?.[1];
      const above=a?.type==='heading' && a.id!==plan.titleId && a.page===b.page && a.bbox
        && Math.abs(a.bbox[0]-b.bbox[0])<4 && b.bbox[1]-a.bbox[3]>=-2 && b.bbox[1]-a.bbox[3]<6
        && /^[a-z]/.test(b.original) && Math.abs((layout.blocks[a.id]?.baseSize||0)-first?.size)<.25;
      if (above && b.type==='heading' && a.original.length+b.original.length < 180) {
        const id=plan.continuationOwners.get(a.id) || a.id;
        const group=plan.continuations.get(id)||[a];
        group.push(b); plan.continuations.set(id,group);
        plan.continuationOwners.set(a.id,id); plan.continuationOwners.set(b.id,id);
      }
      // Some PDFs include a small heading in the same block as the first
      // sentence. Only style a font transition that also ends a physical line.
      if (b.type!=='paragraph' || !next || first.end<4 || first.end>140 || !first.fontId ||
        first.fontId===next.fontId || !(first.bold && !next.bold || above && first.fontId===layout.blocks[a.id]?.runs?.[0]?.fontId)
        || /[.!?;:]$/.test(b.original.slice(0,first.end).trim())) continue;
      if (!mapped.chars?.length) continue;
      const k=mapped.chars.findIndex(c=>c.start>=first.end);
      if (k<=0 || mapped.chars[k].line===mapped.chars[k-1].line ||
        mapped.chars[k].rect[1] >= mapped.chars[k-1].rect[1]-first.size*.5) continue;
      prefixes.set(b.id, {end:first.end, previous:above ? a.id : null});
    }
    return prefixes;
  }

  // Paired breaks require either matching abstract labels or an ordered
  // sentence map with content anchors. Never estimate by character ratio.
  function pairedBreaks(block) {
    const en=block.original, zh=block.translation;
    if (!zh || !en || en.length<400 || block.type!=='paragraph') return [];
    const cuts=[];
    if (/^(?:background|objectives?|aims?|purpose|methods?)\s*:/i.test(en)) {
      const labels=[[/\bMethods?\s*:/i,/方法[：:]/], [/\bResults?\s*:/i,/结果[：:]/],
        [/\bConclusions?\s*:/i,/结论[：:]/], [/\bKey\s*words?\s*:/i,/关键词[：:]/]];
      for (const [source,translated] of labels) {
        const a=en.search(source), b=zh.search(translated);
        if (a>0 && b>0 && /[.!?]\s*$/.test(en.slice(0,a)) && /[。！？]\s*$/.test(zh.slice(0,b))
            && (!cuts.length || a>cuts.at(-1).original && b>cuts.at(-1).translation)) cuts.push({original:a,translation:b});
      }
      if (cuts.length) return cuts;
    }
    if (en.length<1050 || en.length>5000 || zh.length<160 || !root.ZNRSentenceAlignment ||
        (zh.match(/[。！？]/g)||[]).length < 3) return [];
    const {original,translation,pairs}=root.ZNRSentenceAlignment.align(block);
    if (original.length!==translation.length || pairs.some((p,i)=>p && (p.a!==i || p.b!==i))) return [];
    let last=0;
    for (let i=1; i<pairs.length; i++) {
      const a=original[i].start, b=translation[i].start;
      if (a-last<500 || en.length-a<250 || !pairs[i] || !pairs[i-1]) continue;
      if (!/^[A-Z]/.test(en.slice(a)) || !/[。！？]\s*$/.test(zh.slice(0,b))) continue;
      cuts.push({original:a,translation:b}); last=a;
    }
    return cuts;
  }

  function chunks(blocks,spans) {
    const chunks=[[]];
    for (const [index,block] of blocks.entries()) {
      const end={original:block.original.length,translation:(block.translation||'').length};
      const span=spans[index], cuts=span.start || span.end!==end.translation || span.ranges ? [] : pairedBreaks(block);
      let start={original:0,translation:0};
      for (const next of [...cuts,end]) {
        chunks.at(-1).push({block,index,start,end:next});
        if (next!==end) chunks.push([]);
        start=next;
      }
    }
    return chunks;
  }

  function build(reading,paper,layout,tables=[],reflow=null) {
    const title=plainTitle(paper?.title||reading.title);
    const source=reading.blocks, byId=new Map(source.map(b=>[b.id,b]));
    const margins=root.ZNRMargins.detect(source,layout);
    const info=front(source,title,paper?.authors,layout,margins);
    const tableById=new Map(tables.map(t=>[t.assetId||t.captionId,t]));
    const cellIds=new Set(tables.flatMap(t=>t.ids));
    for (const id of cellIds) margins.delete(id);
    const omitted=new Set([...margins,...cellIds,...info.metadataIds]);
    const threeColumns=new Set();
    const blocks=root.ZNRColumns.order(source,layout,omitted,threeColumns);
    placeTables(blocks,tables,layout);
    const ready=layout?.status==='ready' && source.some(b=>layout.blocks?.[b.id]?.chars?.length);
    // Only recompute old, mistaken joins when glyphs are available. Stripped
    // offline snapshots can still render the recorded flow.
    const plan=root.ZNRLayout.layoutReading(blocks,title,paper?.authors,layout,ready?null:reading.flow,
      { ...info,margins,cellIds,threeColumns });
    const prefixes=headings(plan,blocks,layout);
    Object.assign(plan,{blocks,byId,title,tableById,prefixes});
    return reflow?.enabled && root.ZNRAgentLayout ? root.ZNRAgentLayout.apply(plan,reading,layout,reflow) : plan;
  }
  root.ZNRReaderPlan = { build, plainTitle, chunks, pairedBreaks };
})(globalThis);
