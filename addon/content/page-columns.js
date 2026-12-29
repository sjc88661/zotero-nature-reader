(function (root) {
  'use strict';

  // A cached PDF can interleave columns when a picture touches the gutter.
  // Repair only demonstrable inversions in regular two- or three-column bands.
  // Keep the source IDs, order fields, offsets and excluded slots untouched.
  function order(blocks, layout, excludedIds = new Set(), threeColumns = new Set()) {
    const result = blocks.slice();
    for (let start = 0, end; start < blocks.length; start = end) {
      const page = blocks[start].page, size = layout?.pages?.[page];
      end = start + 1;
      while (end < blocks.length && blocks[end].page === page) end++;
      if (!size || size.rotation || ![size.width, size.height].every(n => Number.isFinite(n) && n > 0)) continue;
      const items = [];
      for (let index = start; index < end; index++) {
        const b = blocks[index], box = b.bbox;
        if (excludedIds.has(b.id) || b.type === 'note' || b.visualParentId) continue;
        if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)
            || box[0] >= box[2] || box[1] >= box[3]) { items.length = 0; break; }
        items.push({ b, index, left: box[0], top: box[1], right: box[2], bottom: box[3] });
      }
      if (items.length < 2) continue;
      // A three-column page must not be mistaken for a pair of outer columns.
      if (repair(items, size, 3, result)) threeColumns.add(page);
      else {
        repair(items, size, 2, result);
        repairLines(items, size.width, result);
      }
    }
    return result;
  }

  // Some PDFs encode a whole paragraph as one block per printed line.
  // Use the two-column assignments above, but never use a single short box
  // as evidence of a column. Require a continuing sentence in BOTH lanes.
  function repairLines(items, width, result) {
    const prose = item => item.b.type === 'paragraph' && item.right - item.left >= width * .32
      && (item.b.original?.match(/\p{L}{2,}/gu) || []).length >= 5;
    const connects = (a, b) => {
      const step = b.top - a.top, height = a.bottom - a.top;
      return prose(a) && prose(b) && step >= height * .8 && step <= height * 2.6
        && Math.abs(a.left - b.left) <= width * .01 && Math.abs(a.right - b.right) <= width * .01
        && !/[.!?。！？][\s"”')\]]*$/.test(a.b.original) && /^\s*\p{Ll}/u.test(b.b.original);
    };
    let band = [];
    function flush() {
      if (band.length < 4 || !band.some((item,i) => item.col === 0 && band[i-1]?.col === 1)) return;
      const lanes = [0,1].map(col => band.filter(item => item.col === col));
      // A heading and its section number may share a baseline. Two prose
      // cells side by side within one lane are more likely to be a table.
      const pairs = [];
      for (const lane of lanes) {
        if (lane.some((item,i) => i && item.top < lane[i-1].bottom - 2 &&
            !(item.b.type === 'heading' && item.left > lane[i-1].right &&
              Math.abs(item.top - lane[i-1].top) <= 2))) return;
        pairs.push(lane.flatMap((item,i) => i && connects(lane[i-1],item) ? [[lane[i-1],item]] : []));
      }
      // The lines should face each other across an actual gutter. Also
      // require an inversion between the two runs, not just their headings.
      if (!pairs[0].some(([,a]) => pairs[1].some(([start,b]) => start.index < a.index
          && b.left - a.right >= 2 && b.left - a.right < width * .1
          && Math.abs(a.top - b.top) <= (a.bottom - a.top) * .7))) return;
      const sorted = lanes.flat();
      band.forEach((item,i) => { result[item.index] = sorted[i].b; });
    }
    for (const item of items) {
      const prev = band.at(-1);
      const fits = item.col >= 0 && !item.b.asset && item.bottom - item.top <= width * .03
        && result[item.index] === item.b && (item.b.type === 'heading' || item.b.type === 'paragraph' &&
          (item.right - item.left >= width * .2 || /^\s*\d+(?:\.\d+)*\s*[|｜]$/.test(item.b.original)))
        && !/(?:\bdoi\s*:|\bhttps?:\/\/|^\s*(?:\[\d+\]|\d+[.)])\s+)/i.test(item.b.original);
      if (!fits || prev && (item.index !== prev.index + 1 || Math.abs(item.top - prev.top) > width * .055)) {
        flush(); band = [];
      }
      if (fits) band.push(item);
    }
    flush();
  }

  function repair(items, size, count, result) {
    // Use the central 86% only to nominate equal-width lanes. The actual
    // gap and vertical overlap must be supported by the source boxes below.
    const w = size.width, margin = w * .07, pitch = (w - 2 * margin) / count;
    const buckets = Array.from({ length: count }, () => []);
    for (const item of items) {
      const { b, left, right, top, bottom } = item;
      const col = Math.floor(((left + right) / 2 - margin) / pitch);
      const edge = margin + col * pitch;
      // Small crop padding can extend a few points beyond the column.
      const fits = col >= 0 && col < count && left >= edge - w * .035
        && right <= edge + pitch + w * .035 && right - left <= pitch * 1.06;
      const wide = right - left >= pitch * .75;
      const prose = b.type === 'paragraph' && (b.original || '').length >= 90;
      const picture = b.type === 'figure' && b.captionIds?.length;
      item.col = fits && (!b.asset || wide) ? col : -1;
      item.anchor = item.col >= 0 && wide && bottom - top >= 20 && (prose || picture);
      if (item.anchor) buckets[col].push(item);
    }
    if (buckets.some(column => !column.length)) return false;
    // Each pair of neighbors needs a real gutter and vertically overlapping
    // content. A short heading or table cell alone cannot establish a column.
    const neighbors = (a, b) => b.left - a.right >= 2 && b.left - a.right <= w * .10
      && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= 16;
    if (!buckets.every((column, i) => !i || column.some(b =>
      buckets[i - 1].some(a => neighbors(a, b))))) return false;

    let run = [];
    for (const item of items) {
      if (item.col >= 0) run.push(item);
      else { repairBand(run, item); run = []; }
    }
    repairBand(run);
    return true;

    function repairBand(band, next) {
      if (band.length < count) return;
      const anchors = band.filter(i => i.anchor);
      if (new Set(anchors.map(i => i.col)).size !== count) return;
      // An inset and the prose beneath it can each have their own columns.
      // A blank strip across the entire band separates those reading regions.
      const rows = [...band].sort((a, b) => a.top - b.top);
      let bottom = rows[0].bottom;
      for (const row of rows.slice(1)) {
        if (row.top - bottom > size.height * .02) {
          const upper = band.filter(i => i.bottom <= bottom);
          const lower = band.filter(i => i.top >= row.top);
          if (upper.at(-1).index < lower[0].index) {
            repairBand(upper);
            repairBand(lower, next);
            return;
          }
        }
        bottom = Math.max(bottom, row.bottom);
      }
      const inverted = anchors.some(b => anchors.some(a =>
        b.index < a.index && b.col > a.col && neighbors(a, b)
        && (a.b.type === 'paragraph' || b.b.type === 'paragraph')));
      if (!inverted) return;
      // Keep a heading immediately above a multi-column box with that box.
      const rank = i => next && i.b.type === 'heading' && Math.abs(i.left - next.left) <= 8
        && next.top >= i.bottom && next.top - i.bottom <= 16 ? count : i.col;
      const sorted = [...band].sort((a, b) => rank(a) - rank(b));
      band.forEach((item, i) => { result[item.index] = sorted[i].b; });
    }
  }

  const api = { order };
  root.ZNRColumns = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
