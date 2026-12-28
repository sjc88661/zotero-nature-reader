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
      else repair(items, size, 2, result);
    }
    return result;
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
