// Presentation-only corrections. Never rewrite a cached translation or a PDF offset.
(function (root) {
  'use strict';
  const key = value => String(value || '').replace(/<\/?(?:i|em|strong|b|sub|sup|sc|small)>/gi,'')
    .replace(/&(?:amp|nbsp);/gi,' ').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const prose = b => !b.asset && !b.visualParentId && ['heading','paragraph'].includes(b.type);

  function titleParts(blocks, title) {
    const match = key(title);
    if (!match) return [];
    const page = blocks[0]?.page;
    for (let i=0; i<blocks.length && blocks[i].page===page; i++) {
      let text='';
      for (let j=i; j<Math.min(i+6,blocks.length); j++) {
        const b=blocks[j];
        if (b.page!==page || !prose(b) || !b.original?.trim()) break;
        text+=key(b.original);
        if (text===match) return blocks.slice(i,j+1);
        if (!match.startsWith(text)) break;
      }
    }
    return [];
  }

  // Find natural reading pauses even when the English and Chinese sentences
  // have different counts. These offsets create empty, CSS-only line breaks.
  function pauses(text) {
    if (text.length<260 || !/[\u3400-\u9fff]/.test(text)) return [];
    const stops=[], stack=[], pairs={'（':'）','(':')','【':'】','[':']','“':'”','《':'》'};
    for (let i=0;i<text.length;i++) {
      const c=text[i];
      if (pairs[c]) stack.push(pairs[c]);
      else if (c===stack.at(-1)) stack.pop();
      if (stack.length) continue;
      if (/[。！？]/.test(c) || /[”」]/.test(c) && /[。！？]/.test(text[i-1])
          || c==='.' && /\)\s*$/.test(text.slice(Math.max(0,i-3),i)) && /^\s*[\u3400-\u9fff]/.test(text.slice(i+1,i+6))) {
        if (!/[。！？）》」”\]】]/.test(text[i+1])) stops.push(i+1);
      }
    }
    const cuts=[];
    let start=0;
    while (text.length-start>=260) {
      const rest=text.length-start, target=start+rest/Math.max(2,Math.round(rest/180));
      const options=stops.filter(n=>n-start>=78 && text.length-n>=72);
      if (!options.length) break;
      start=options.reduce((a,b)=>Math.abs(a-target)<=Math.abs(b-target)?a:b);
      cuts.push(start);
    }
    return cuts;
  }

  function publication(first, title, paper, layout) {
    const ids=new Set(), authors=(Array.isArray(paper?.authors)?paper.authors:[]).filter(s=>typeof s==='string').map(key).filter(s=>s.length>3);
    if (!title.length) return ids;
    const end=first.indexOf(title.at(-1)), page=layout?.pages?.[title[0].page];
    const size=b=>layout?.blocks?.[b.id]?.baseSize;
    // A run of typeset author lines has to be supported by the actual byline.
    for (const b of first.slice(end+1,end+12)) {
      const text=key(b.original);
      if (!prose(b) || !text || b.original.length>650) break;
      if (text==='and' && ids.size) continue;
      const matches=authors.filter(name=>text.includes(name));
      if (!matches.length || (b.original.length>180 && matches.length<2) ||
          (matches.length===1 && text.length>matches[0].length*2+8)) break;
      ids.add(b.id);
      const prev=first[first.indexOf(b)-1];
      if (key(prev.original)==='and' && ids.has(first[first.indexOf(b)-2]?.id)) ids.add(prev.id);
    }
    if (!page || page.rotation) return ids;
    for (const [i,b] of first.entries()) {
      if (!b.bbox || b.visualParentId) continue;
      const [x,y,r,bottom]=b.bbox;
      if (b.asset) {
        // Short strips entirely above the verified paper title are publisher art.
        if (i<first.indexOf(title[0]) && bottom<=title[0].bbox?.[1] && bottom<page.height*.16 &&
            bottom-y<page.height*.045 && !b.captionIds?.length && b.type==='table') ids.add(b.id);
        continue;
      }
      if (!prose(b) || i<=end) continue;
      const text=b.original?.trim() || '';
      if (/^\d{1,2}\s*[A-Z]/.test(text) && /(?:University|Institute|Centre|Center|Department)\b/i.test(text) &&
          text.includes(',') && y<page.height*.45 && !/\b(?:we|results?|methods?)\b/i.test(text)) ids.add(b.id);
      if (/^(?:[-\s]*)(?:This is an open access article|©\s*\d{4})/i.test(text) && bottom>page.height*.86) ids.add(b.id);
      // Publishing notices often separate the left and right halves of an
      // abstract. Require a specific label, a smaller font and the same column.
      if (!/^(?:Funding information|Electronic supplementary material|Received(?:[:\s]+)\d{1,2}\s+[A-Za-z]{3,9})\b/i.test(text) ||
          !size(b) || size(b)>=size(title[0])*.75 || y<page.height*.36 || r-x>page.width*.49) continue;
      ids.add(b.id);
      let edge=bottom;
      for (const next of first.slice(i+1,i+12)) {
        if (!prose(next) || !next.bbox || !size(next) || Math.abs(size(next)-size(b))>.25 ||
            next.bbox[0]<x-5 || next.bbox[2]>x+page.width*.46 || next.bbox[1]<y-2 || next.bbox[1]-edge>20 ||
            next.type==='heading' && !/^Funding information$/i.test(next.original)) break;
        ids.add(next.id);edge=Math.max(edge,next.bbox[3]);
      }
    }
    return ids;
  }

  function boxedAbstract(first) {
    for (const image of first) {
      if (!image.asset || image.captionIds?.length || !image.bbox || image.visualParentId) continue;
      const [x,y,r,low]=image.bbox;
      const inside=first.filter(b=>b.type==='note' && !b.visualParentId && b.bbox && b.original &&
        b.bbox[0]>=x-1 && b.bbox[1]>=y-1 && b.bbox[2]<=r+1 && b.bbox[3]<=low+1)
        .sort((a,b)=>a.bbox[1]-b.bbox[1] || a.bbox[0]-b.bbox[0]);
      const index=inside.findIndex(b=>key(b.original)==='keywords');
      if (key(inside[0]?.original)!=='abstract' || index<3 || !inside[index+1] ||
          inside.slice(1,index).reduce((n,b)=>n+b.original.length,0)<160 ||
          !inside.slice(1,index).some(b=>b.translation?.trim()) ||
          inside.some((b,i)=>i && b.bbox[1]<inside[i-1].bbox[3]-2)) continue;
      return {image, heading:inside[0], body:inside.slice(1,index), keywords:inside.slice(index)};
    }
  }

  // Repair only line-size indents and interrupted abstracts, never arbitrary
  // short paragraphs or model-confirmed paragraph boundaries.
  function resumes(a,b,layout,interrupted) {
    if (!a || a.type!=='paragraph' || b.type!=='paragraph' || !a.bbox || !b.bbox ||
        !a.original || !b.original || /[.!?。！？:：]["”’)]*$/.test(a.original.trimEnd()) ||
        !/^[a-z]/.test(b.original.trimStart()) || /^\d+[.)]/.test(a.original)) return false;
    const page=layout?.pages?.[a.page], size=layout?.blocks?.[a.id]?.baseSize;
    if (!page || page.rotation || !size || Math.abs(size-(layout.blocks[b.id]?.baseSize||0))>.25) return false;
    const [x,y,r,bottom]=a.bbox, [left,top,right]=b.bbox;
    if (r-x<page.width*.26 || Math.abs((r-x)-(right-left))>size*3) return false;
    if (a.page!==b.page) {
      const next=layout.pages[b.page];
      return interrupted && b.page===a.page+1 && next && !next.rotation &&
        bottom>page.height*.83 && top<next.height*.12 && r>page.width*.80 && left<next.width*.20;
    }
    if (interrupted && left>r && left-r<page.width*.10 && top<y && top<page.height*.45) return true;
    return x>left+size*.5 && x-left<size*2.5 && Math.abs(r-right)<size*1.5 &&
      bottom-y<size*1.7 && top-bottom>=-1 && top-bottom<size*1.1;
  }

  // The cache may already contain an approved layout. Work on its projection,
  // then rebuild the index of visible groups once, without touching the cache.
  function arrange(plan,paper,layout,reflow) {
    const blocks=plan.blocks.slice(), byId=new Map(plan.byId), owners=new Map(plan.owners);
    const frontPage=blocks[0]?.page, first=blocks.filter(b=>b.page===frontPage);
    const title=titleParts(first,plan.title), titleId=title[0]?.id || plan.titleId;
    let metadataKey=plan.metadataKey;
    const metadata=publication(first,title,paper,layout);
    const links=new Map(), explicit=new Set(), blocked=new Set();
    for (const parts of plan.continuations.values()) for (let i=1;i<parts.length;i++) links.set(parts[i].id,parts[i-1].id);
    if (reflow?.enabled) for (const [a,b] of reflow.plan?.breaks || []) blocked.add(a+'>'+b);
    const role=(b,type)=>{
      if (b.type===type) return;
      const changed={...b,type};byId.set(b.id,changed);blocks[blocks.indexOf(b)]=changed;
    };
    const collect=(parts,type)=>{
      for (const [i,b] of parts.entries()) {
        owners.delete(b.id); role(b,type); explicit.add(b.id);
        if (i) links.set(b.id,parts[i-1].id); else links.delete(b.id);
      }
    };
    if (title.length>1) collect(title,'heading');
    const boxed=boxedAbstract(first);
    if (boxed) {
      const {image,heading,body,keywords}=boxed;
      const contents=[heading,...body,...keywords];
      for (const b of contents) blocks.splice(blocks.indexOf(b),1);
      blocks.splice(blocks.indexOf(image),0,...contents);
      collect([heading],'heading');collect(body,'paragraph');
      collect([keywords[0]],'heading');collect(keywords.slice(1),'paragraph');
      metadata.add(image.id);
    }
    for (let i=1;i<blocks.length;i++) {
      const prev=blocks[i-1], b=blocks[i];
      if (prev.page!==b.page || prev.type!=='paragraph' || b.type!=='heading' ||
          !/^\d{1,2}(?:\.\d{1,2}){0,3}\s*[|｜]$/.test(prev.original?.trim()) ||
          owners.has(b.id) || owners.get(prev.id)==='table-cell' || !prev.bbox || !b.bbox ||
          Math.abs(prev.bbox[1]-b.bbox[1])>3 || b.bbox[0]-prev.bbox[2]<-1 || b.bbox[0]-prev.bbox[2]>20) continue;
      collect([prev,b],'heading');
    }
    for (const id of metadata) {
      if (owners.get(id)==='table-cell' || plan.tableById.has(id)) continue;
      metadataKey ||= 'authors-'+id;
      owners.set(id,metadataKey);
    }
    // Labels associated with a folded banner should not float in the text.
    for (const [id,group] of owners) if (group.startsWith('graphic-') && owners.has(group.slice(8))) {
      owners.set(id,owners.get(group.slice(8)));
    }
    const groups=new Map(), continuations=new Map(), continuationOwners=new Map();
    let previous=null, interrupted=false;
    for (const b of blocks) {
      const group=owners.get(b.id);
      if (group) {
        if (group!=='table-cell') {
          if (!groups.has(group)) groups.set(group,[]);
          groups.get(group).push(b);
          if (group===metadataKey) interrupted=true;
        }
        continue;
      }
      if (b.visualParentId) continue;
      if (!prose(b)) {previous=null;continue;}
      const a=previous, linked=links.get(b.id);
      const follow=linked || (a && !explicit.has(b.id) && !plan.prefixes.has(b.id) &&
        !blocked.has(a.id+'>'+b.id) && resumes(a,b,layout,interrupted && a.page===frontPage) ? a.id : null);
      if (follow && !owners.has(follow) && byId.get(follow)?.type===b.type &&
          (!explicit.has(follow) || explicit.has(b.id) || b.type==='heading' && !title.some(t=>t.id===follow))) {
        const id=continuationOwners.get(follow)||follow;
        if (!continuations.has(id)) {continuations.set(id,[byId.get(follow)]);continuationOwners.set(follow,id);}
        continuations.get(id).push(b);continuationOwners.set(b.id,id);
      }
      previous=b;interrupted=false;
    }
    return {...plan,blocks,byId,owners,groups,titleId,metadataKey,continuations,continuationOwners};
  }

  root.ZNRDisplay={titleParts,pauses,arrange};
})(globalThis);
