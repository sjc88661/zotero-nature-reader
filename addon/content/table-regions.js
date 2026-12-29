// Recover a table only where a caption and aligned cells agree. These boxes
// describe the view, never the underlying reading, source map or annotations.
(function (root) {
  'use strict';
  const valid = b => b?.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];
  function hasCells(mapped) {
    const lines = mapped?.rects || [];
    return lines.some(({rect:a}, i) => lines.slice(i+1).some(({rect:b}) =>
      Math.min(a[3],b[3])-Math.max(a[1],b[1]) > Math.min(a[3]-a[1],b[3]-b[1])*.55 &&
      Math.max(b[0]-a[2],a[0]-b[2]) > 1));
  }
  // A landscape table can be typeset sideways on an otherwise upright page.
  // Verify the reading direction in PDF coordinates, not just the aspect
  // ratio: an ordinary narrow caption can also span most of a page.
  function readsUp(mapped) {
    if (!mapped?.mapped || !mapped.chars?.length) return false;
    let up = 0, pairs = 0;
    for (let i = 1; i < mapped.chars.length; i++) {
      const a = mapped.chars[i-1], b = mapped.chars[i];
      if (a.line !== b.line || !valid(a.rect) || !valid(b.rect)) continue;
      const dx = b.rect[0] - a.rect[0], dy = b.rect[1] - a.rect[1];
      if (Math.abs(dx) + Math.abs(dy) < .1) continue;
      pairs++;
      if (dy > Math.abs(dx)) up++;
    }
    return up > 0 && up >= .8 * pairs;
  }

  function sidewaysTable(caption, onPage, layout, crop) {
    const [left,bottom,right,top] = crop, w = right-left, h = top-bottom;
    const cap = caption.bbox;
    if (caption.asset || caption.visualParentId || !valid(crop)) return;
    const cells = onPage.filter(b => b !== caption && !b.asset && b.original
      && ['paragraph','note'].includes(b.type) && b.bbox[0] >= cap[2]
      && readsUp(layout.blocks?.[b.id]));
    if (cells.length < 16) return;
    const boxes = cells.map(b => b.bbox);
    const x = Math.min(...boxes.map(b=>b[0])), y = Math.min(...boxes.map(b=>b[1]));
    const r = Math.max(...boxes.map(b=>b[2])), low = Math.max(...boxes.map(b=>b[3]));
    if (x-cap[2] > 40 || r-x < .25*w || low-y < .45*h || Math.abs(low-cap[3]) > 30
        || x < 0 || y < 0 || r > w || low > h) return;
    const bbox = [Math.max(cap[2],x-5), Math.max(0,y-5), Math.min(w,r+5), Math.min(h,low+5)];
    if (!valid(bbox)) return;
    const members = new Set(cells);
    for (const block of onPage) {
      if (block === caption || members.has(block)) continue;
      const [a,b,c,d] = block.bbox;
      if (a >= bbox[2] || b >= bbox[3] || c <= bbox[0] || d <= bbox[1]) continue;
      // Single digits and flags have no direction. Include them only inside
      // the verified grid. Never crop across prose or another graphic.
      if (block.asset || block.type !== 'paragraph' || block.original?.trim().length !== 1
        || a < bbox[0] || b < bbox[1] || c > bbox[2] || d > bbox[3]) return;
      members.add(block);
    }
    // After a clockwise quarter turn, increasing x is top-to-bottom and
    // decreasing y is left-to-right. Keep the same order for the text fallback.
    const rows = [];
    for (const block of [...members].sort((a,b) => a.bbox[0]-b.bbox[0])) {
      if (!rows.length || block.bbox[0]-rows.at(-1)[0].bbox[0] > 2) rows.push([]);
      rows.at(-1).push(block);
    }
    const columns = [];
    for (const row of rows) {
      row.sort((a,b) => b.bbox[3]-a.bbox[3]);
      for (const block of row) {
        let column = columns.find(c => Math.abs(c.y-block.bbox[3]) <= 2);
        if (!column) { column = {y:block.bbox[3],rows:new Set()}; columns.push(column); }
        column.rows.add(row);
      }
    }
    if (rows.filter(row=>row.length >= 4).length < 4 || columns.filter(c=>c.rows.size >= 4).length < 4) return;
    const ids = rows.flat().map(b=>b.id);
    if (new Set(ids).size !== ids.length || ids.includes(caption.id)) return;
    return {page:caption.page, captionId:caption.id, ids, bbox, rotation:90,
      rect:[left+bbox[0],top-bbox[3],left+bbox[2],top-bbox[1]]};
  }
  function detect(blocks, layout) {
    const tables = [];
    if (!layout?.pages) return tables;
    for (const caption of blocks) {
      if (caption.type !== 'caption' || !/^(?:(?:Supplementary|Extended\s+Data)\s+)?Table\s*[A-Z]?\d+\b/i.test(caption.original)) continue;
      const page = layout.pages[caption.page], cap = caption.bbox;
      if (!page || page.rotation || !valid(cap)) continue;
      const [left, bottom, right, top] = page.cropBox || [0,0,page.width,page.height];
      const w = right-left, h = top-bottom;
      const onPage = blocks.filter(b => b.page === caption.page && valid(b.bbox) && !b.visualParentId);
      if (cap[3]-cap[1] >= 3*(cap[2]-cap[0]) && readsUp(layout.blocks?.[caption.id])) {
        const table = sidewaysTable(caption,onPage,layout,[left,bottom,right,top]);
        if (table && !tables.some(t=>t.ids.some(id=>table.ids.includes(id)))) tables.push(table);
        continue;
      }
      if (cap[3]-cap[1] > 60) continue;
      const asset = onPage.find(b => b.type === 'table' && b.asset && b.captionIds?.includes(caption.id));
      const rows = [];
      // Anchor at the caption's left edge. Allow a narrow caption above a
      // full-width table, but never sweep up prose in a neighbouring column.
      const candidates = onPage.filter(b => b.original && b.bbox[1] >= cap[3]-1 && b.bbox[0] >= cap[0]-9
        && b.bbox[2] <= w*.98 && b.bbox[1] < h*.95 && b.bbox[3]-b.bbox[1] <= 110)
        .sort((a,b) => a.bbox[1]-b.bbox[1] || a.bbox[0]-b.bbox[0]);
      let end = cap[3], edge = Math.max(cap[2],asset?.bbox[2] || 0);
      for (const block of candidates) {
        const [x,y,r,low] = block.bbox;
        if (y-end > 16) break;
        if (x > edge + 22 && x > cap[0] + w*.44) continue;
        if (block.type === 'caption') {
          if (x < edge && r > cap[0]) break;
          continue;
        }
        const mapped = layout.blocks?.[block.id], cells = hasCells(mapped);
        const paired = !cells && low-y > 22 && candidates.some(other => other !== block && Math.abs(other.bbox[1]-y)<4 &&
          other.bbox[0] >= r && hasCells(layout.blocks?.[other.id]));
        if (!cells && !paired && (low-y > 22 || block.original.length > 135)) continue;
        if (!cells && x > edge+20 && !rows.some(row => Math.abs(row.y-y)<4)) continue;
        let row = rows.find(row => Math.abs(row.y-y)<4);
        if (!row) { row = { y, items:[], cells:false }; rows.push(row); }
        row.items.push(block);
        row.cells ||= cells;
        end = Math.max(end, low);
        edge = Math.max(edge,r);
      }
      const tabular = row => row.cells || row.items.length > 1;
      while (rows.length && !tabular(rows.at(-1))) {
        const b = rows.at(-1).items[0];
        // Keep a small footnote that belongs to the table, not a running footer.
        if (rows.length >= 4 && b.bbox[1] < h*.93 && b.bbox[2] <= edge+3 &&
            Math.abs(b.bbox[0]-cap[0]) < 6 && b.original.length > 24 && /[.]$/.test(b.original)
            && layout.blocks?.[b.id]?.baseSize < layout.blocks?.[rows.at(-2).items[0].id]?.baseSize) break;
        rows.pop();
      }
      if (rows.filter(tabular).length < 3 || rows[0].y-cap[3] > 16) continue;
      const members = rows.flatMap(row => row.items.sort((a,b) => a.bbox[0]-b.bbox[0]));
      const boxes = members.map(b => b.bbox);
      if (asset) {
        // An existing complete crop needs no replacement.
        if (!boxes.some(b => b[2] > asset.bbox[2]+6 || b[0] < asset.bbox[0]-6 || b[3] > asset.bbox[3]+6)) continue;
        boxes.push(asset.bbox);
      }
      const bbox = [Math.max(0, Math.min(...boxes.map(b=>b[0]))-4),
        Math.max(cap[3],Math.min(...boxes.map(b=>b[1]))-4),
        Math.min(w,Math.max(...boxes.map(b=>b[2]))+5),
        Math.min(h,Math.max(...boxes.map(b=>b[3]))+5)];
      if (!valid(bbox) || bbox[2]-bbox[0] < .16*w || bbox[3]-bbox[1] > .87*h) continue;
      const ids = members.map(b=>b.id);
      if (tables.some(t=>t.ids.some(id=>ids.includes(id)))) continue;
      // Never cover an unrelated caption or a narrative column.
      if (onPage.some(b=>b !== asset && b !== caption && !ids.includes(b.id)
        && Math.min(b.bbox[2],bbox[2])-Math.max(b.bbox[0],bbox[0])>6
        && Math.min(b.bbox[3],bbox[3])-Math.max(b.bbox[1],bbox[1])>5)) continue;
      tables.push({page:caption.page, captionId:caption.id, assetId:asset?.id, ids, bbox,
        rect:[left+bbox[0],top-bbox[3],left+bbox[2],top-bbox[1]]});
    }
    return tables;
  }
  root.ZNRTables = { detect };
})(globalThis);
