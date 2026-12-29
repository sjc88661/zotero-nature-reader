// Shared by the local Harness service and Zotero. A model may only refer to
// existing source IDs. The returned view never owns or rewrites any text.
(function (root) {
  'use strict';
  const fields = ['roles','moves','captions','breaks','joins'];
  const maxConsecutiveJoins = 8;
  const empty = () => Object.fromEntries(fields.map(k=>[k,[]]));
  const textRole = b => ['paragraph','heading','note'].includes(b.type) && !b.asset;
  const edge = (a,b) => a+'>'+b;
  function inspect(base) {
    const bound = new Set(base.blocks.flatMap(b=>b.captionIds || []));
    const titleIds = new Set(base.titleId ? [base.titleId] : []);
    for (const part of base.continuations.get(base.titleId) || []) titleIds.add(part.id);
    const allowed = new Map(), links = new Map();
    for (const b of base.blocks) {
      const owner=base.owners.get(b.id);
      if (titleIds.has(b.id) || b.visualParentId || bound.has(b.id) || base.tableById.has(b.id)
          || (owner && !owner.startsWith('notes-'))) continue;
      if (textRole(b) || b.type==='caption' || b.asset && ['figure','table'].includes(b.type))
        allowed.set(b.id,owner ? 'note' : b.type);
    }
    for (const [id,group] of base.continuations) {
      if (titleIds.has(id)) continue;
      for (let i=1;i<group.length;i++) links.set(group[i].id,group[i-1].id);
    }
    return {allowed,links,titleIds};
  }

  function plausibleRole(b,role,layout) {
    const text=b.original?.trim();
    if (!text || !textRole(b)) return false;
    if (role==='paragraph') return true;
    if (role==='heading') return text.length<=180 && /\p{L}/u.test(text)
      && !/[.!?。！？]$/.test(text) && !/^\[?\d+\]?\s*[.)]?\s*\w+,/.test(text);
    // Only a small, isolated line in the physical margin can be folded.
    const page=layout?.pages?.[b.page];
    return role==='note' && page && !page.rotation && b.bbox && text.length<=110 &&
      (b.bbox[3]<page.height*.09 || b.bbox[1]>page.height*.91) &&
      !/[.!?。！？]$/.test(text) && !/^\[?\d+[.)\]]\s+/.test(text);
  }

  function nearbyCaption(a,b) {
    if (!a.asset || a.captionIds?.length || b.type!=='caption' || a.page!==b.page || !a.bbox || !b.bbox) return false;
    const text=(b.original||'').replace(/^(?:supplementary|extended data)\s+/i,'');
    if (!(a.type==='figure' ? /^(?:fig(?:ure)?\.?|图)\s*[A-Z]?\d/i : /^(?:table|表)\s*[A-Z]?\d/i).test(text)) return false;
    return Math.min(a.bbox[2],b.bbox[2])-Math.max(a.bbox[0],b.bbox[0])>12 &&
      Math.max(a.bbox[1]-b.bbox[3],b.bbox[1]-a.bbox[3],0)<85;
  }

  function project(base, layout, input) {
    const accepted=empty(), {allowed,links,titleIds}=inspect(base);
    const blocks=base.blocks.slice(), byId=new Map(base.byId), owners=new Map(base.owners);
    const prefixes=new Map(base.prefixes), seen=new Set(), bound=new Set(), broken=new Set();
    let skipped=0,changes=0,skippedLongJoins=0;
    const accept=(k,pair)=>{accepted[k].push(pair);changes++;};
    const replace=(b,patch)=>{
      const updated={...b,...patch};
      blocks[blocks.indexOf(b)]=updated; byId.set(b.id,updated); prefixes.delete(b.id);
    };
    for (const k of fields) {
      if (!Array.isArray(input[k]) || input[k].length>blocks.length) throw new Error('排版操作数量异常。');
      if (k==='joins') break;
      for (const pair of input[k]) {
        if (!Array.isArray(pair) || pair.length!==2 || !allowed.has(pair[0]) ||
            k!=='roles' && (!allowed.has(pair[1]) || pair[0]===pair[1])) { skipped++; continue; }
        const [id,value]=pair, a=byId.get(id), b=byId.get(value);
        const mark=k+'-'+id;
        if (seen.has(mark)) { skipped++; continue; }
        if (k==='roles') {
          if (allowed.get(id)===value) continue;
          if (!plausibleRole(a,value,layout)) { skipped++; continue; }
          replace(a,{type:value});
          if (value==='note') owners.set(id,'notes-'+a.page); else owners.delete(id);
        } else if (k==='moves') {
          // Move the entire bilingual block before a same-page anchor.
          const i=blocks.indexOf(a), j=blocks.indexOf(b);
          if (a.page!==b.page || owners.has(id) || owners.has(value) ||
              blocks.slice(Math.min(i,j),Math.max(i,j)+1).some(x=>titleIds.has(x.id))) { skipped++; continue; }
          if (i+1===j) continue;
          blocks.splice(i,1); blocks.splice(blocks.indexOf(b),0,a);
        } else if (k==='captions') {
          if (bound.has(value) || !nearbyCaption(a,b)) { skipped++; continue; }
          replace(a,{captionIds:[value]}); bound.add(value);
        } else if (k==='breaks') {
          if (links.get(value)!==id) { skipped++; continue; }
          broken.add(edge(id,value));
        }
        seen.add(mark); accept(k,[id,value]);
      }
    }
    const flow=blocks.filter(b=>textRole(b) && !b.visualParentId && !owners.has(b.id) && !titleIds.has(b.id));
    const previous=new Map(flow.slice(1).map((b,i)=>[b.id,flow[i]])), joins=new Set();
    // An isolated request to join two complete sentences is too ambiguous.
    // Preserve existing geometry-based joins, but reject new long chains and
    // sentence-final punctuation unless it is clearly an abbreviation.
    const terminal=text=>/[.!?。！？][”"'’)]*$/.test(text.trimEnd()) &&
      !/(?:\b[A-Z]|\bet al|\be\.g|\bi\.e|\bFig|\bEq|\bRef)\.$/.test(text.trimEnd());
    for (const pair of input.joins) {
      if (!Array.isArray(pair) || pair.length!==2) { skipped++; continue; }
      const [id,value]=pair, a=byId.get(id), b=byId.get(value);
      if (!allowed.has(id) || !allowed.has(value) || previous.get(value)!==a ||
          a.type!==b.type || !['heading','paragraph'].includes(a.type) || b.page<a.page || b.page>a.page+1 ||
          !a.original || !b.original || broken.has(edge(id,value)) || prefixes.has(value) ||
          (a.type==='heading' && (a.page!==b.page || a.original.length+b.original.length>200))) { skipped++; continue; }
      if (links.get(value)===id || joins.has(value)) continue;
      if (a.type==='paragraph' && terminal(a.original)) { skipped++; continue; }
      joins.add(value);
    }
    if (joins.size) {
      // Discover runs in final reading order, independent of the order of
      // suggestions or batch boundaries. Reject a whole overlong run, never
      // a prefix or suffix, without losing unrelated validated corrections.
      let start=0;
      for (let end=0;end<=flow.length;end++) {
        if (end<flow.length && joins.has(flow[end].id)) continue;
        if (end-start>maxConsecutiveJoins) {
          skippedLongJoins+=end-start;
          for (let i=start;i<end;i++) joins.delete(flow[i].id);
        }
        start=end+1;
      }
      skipped+=skippedLongJoins;
      for (const id of joins) accept('joins',[previous.get(id).id,id]);
    }
    if (!changes) return {view:base,accepted,changes,skipped,skippedLongJoins};
    const groups=new Map(),continuations=new Map(),continuationOwners=new Map();
    const title=base.continuations.get(base.titleId);
    if (title) {
      continuations.set(base.titleId,title.slice());
      for (const b of title) continuationOwners.set(b.id,base.titleId);
    }
    for (const b of blocks) {
      const group=owners.get(b.id);
      if (!group || group==='table-cell') continue;
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(b);
    }
    for (const b of flow) {
      const a=previous.get(b.id);
      if (!a || a.type!==b.type || broken.has(edge(a.id,b.id)) || !(links.get(b.id)===a.id || joins.has(b.id))) continue;
      const first=continuationOwners.get(a.id)||a.id;
      if (!continuations.has(first)) continuations.set(first,[a]);
      continuations.get(first).push(b);
      continuationOwners.set(a.id,first); continuationOwners.set(b.id,first);
    }
    if (byId.size!==blocks.length || blocks.some((b,i)=>b.page!==base.blocks[i].page || byId.get(b.id)!==b))
      throw new Error('重排后原文定位不一致。');
    const view={...base,blocks,byId,groups,owners,continuations,continuationOwners,prefixes};
    return {view,accepted,changes,skipped,skippedLongJoins};
  }

  function apply(base, reading, layout, reflow) {
    const plan=reflow?.plan;
    if (!reflow?.enabled || !plan || plan.version!==1 || !reading.id || plan.readingId!==reading.id) return base;
    try { return project(base,layout,plan).view; }
    catch { return base; }
  }
  root.ZNRAgentLayout={fields,empty,inspect,project,apply,maxConsecutiveJoins};
})(globalThis);
