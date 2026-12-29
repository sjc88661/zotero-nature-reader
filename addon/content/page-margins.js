(function (root) {
  'use strict';
  // Inspect copies of the strings. PDF offsets, even around nonbreaking spaces,
  // are also used by the bilingual highlights.
  const normalize = text => text.replace(/[\u200b\u00ad]/g, '').replace(/\s+/gu, ' ').trim();
  const badge = /^(?:researcharticle|openaccess|research|articles?|reviews?|minireview|protocol|primer)$/i;
  const numberedReference = /^(?:\[\d+\]|\(\d+\)|\d+[.)]\s)/;
  const journal = /^(?:[\p{L} .,'’&-]+?)(?:\d+\s*\(\d{4}\)\s*\d+[–-]\d+|, \d+, \d{4}, [a-z]+\d+| \d{4}, \d+, \d+[–-]\d+)$/iu;
  const authorLine = /^(?:\d+ )?[\p{L} .'’–-]+ et al\.(?: \d+)?$/iu;
  const authorJournal = /^[\p{L} .'’–-]+ et al\. [\p{L} .,&–-]+ \(?\d{4}\)?,? \d+:\d+(?: https?:\/\/\S+)?$/iu;

  function frontMatter(text, bottom) {
    if (bottom > .30) return false;
    if (bottom <= .15 && badge.test(text.replaceAll(' ', ''))) return true;
    if (/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:?\s*)10\.\d{4,9}\/\S+(?: Advance Access Publication Date: \d{1,2} [a-z]+ \d{4}(?: [a-z ]+)?)?$/i.test(text)) return true;
    if (/^(?:[^|]{1,70} \| AOP, )?Published online:? \d{1,2} [a-z]+ \d{4}; doi:\s*10\.\d{4,9}\/\S+$/i.test(text)) return true;
    return /^(?:(?:Received|Accepted|Published online): (?:\d{1,2} [a-z]+ \d{4}|xx xx xxxx)|Check for updates|Contents lists available at ScienceDirect|journal homepage: (?:https?:\/\/|www\.)\S+)$/i.test(text);
  }

  const inside = (box, outer) => box[0] >= outer[0] - 1 && box[1] >= outer[1] - 1 &&
    box[2] <= outer[2] + 1 && box[3] <= outer[3] + 1;

  // Some publishers' running headers are extracted as an image on each page,
  // sometimes alternating between a "table" and a "figure". Compare relative
  // coordinates, never the generated image names or the text of a reading note.
  function mastheads(blocks, layout) {
    const ids = new Set(), bands = [];
    for (const block of blocks) {
      const {page, bbox, type} = block, size = layout?.pages?.[page];
      if (!size || size.rotation || !block.asset || block.visualParentId || block.captionIds?.length ||
          !['table','figure'].includes(type) || block.original?.trim() || block.translation?.trim() ||
          ![size.width, size.height].every(n => Number.isFinite(n) && n > 0) ||
          bbox?.length !== 4 || !bbox.every(Number.isFinite)) continue;
      const [x, y, r, b] = bbox;
      if (x < 0 || y < 0 || r > size.width || b > size.height || b <= y ||
          r - x < size.width * .72 || b - y > size.height * .05 ||
          (b > size.height * .08 && y < size.height * .92)) continue;
      bands.push({block, left:x/size.width, right:r/size.width, top:y/size.height, bottom:b/size.height});
    }
    const sameWidth = (a,b) => Math.abs(a.left-b.left) <= .02 && Math.abs(a.right-b.right) <= .02;
    for (const band of bands) {
      if (bands.some(other => other.block.page !== band.block.page && sameWidth(band,other) &&
          Math.abs(other.top-band.top) <= .01 && Math.abs(other.bottom-band.bottom) <= .01)) ids.add(band.block.id);
    }
    // The title page may have a matching, one-off imprint at the opposite edge.
    // Require both a page number and a publisher URL inside that exact crop.
    const first = blocks[0]?.page;
    for (const band of bands) {
      const {block} = band;
      if (block.page !== first || band.top < .92 || ids.has(block.id) ||
          !bands.some(h => h.block.page === first && h.bottom <= .08 && ids.has(h.block.id) && sameWidth(h,band))) continue;
      const labels = blocks.filter(b => b.page === first && b.type === 'note' && b.bbox?.length === 4 &&
        inside(b.bbox, block.bbox)).map(b => normalize(b.original || ''));
      if (labels.some(t => /^\d{1,6}$/.test(t)) && labels.some(t => /^(?:https?:\/\/|www\.|[\w.-]+\.[a-z]{2,}\/)/i.test(t))) ids.add(block.id);
    }
    return ids;
  }

  function detect(blocks, layout) {
    const ids = mastheads(blocks, layout), candidates = new Map();
    const bands = blocks.filter(b => ids.has(b.id));
    const first = blocks[0]?.page;
    for (const block of blocks) {
      const {id, page, bbox, type, original} = block;
      const info = layout?.pages?.[page];
      if (!info || info.rotation || !(info.height > 0) || !original || block.asset || block.visualParentId
        || !['paragraph', 'heading', 'note'].includes(type) || bbox?.length !== 4 || !bbox.every(Number.isFinite)) continue;
      if (type === 'note' && bands.some(b => b.page === page && inside(bbox,b.bbox))) {
        ids.add(id); continue;
      }
      const top = bbox[1] / info.height, bottom = bbox[3] / info.height;
      if (top < 0 || bottom > 1 || bottom <= top || bottom - top > .05) continue;
      const text = normalize(original);
      if (!text || text.length > 180 || numberedReference.test(text)) continue;
      if (page === first && frontMatter(text, bottom)) ids.add(id);
      const edge = bottom <= .09 ? 'top' : top >= .925 ? 'bottom' : null;
      if (!edge) continue;
      const publication = journal.test(text) || authorLine.test(text) || authorJournal.test(text);
      if (/^Page \d+ (?:of|\/) \d+$/i.test(text)
        || (publication && (page === first || (authorLine.test(text) && /^\d+ | \d+$/.test(text))))) {
        ids.add(id); continue;
      }

      // A standalone number must increment with the PDF page at the same
      // height. A running title can alternate between left and right margins.
      const number = /^\d{1,6}$/.test(text);
      if (number && !(bbox[2] < info.width * .18 || bbox[0] > info.width * .82
        || Math.abs((bbox[0] + bbox[2]) / 2 - info.width / 2) < info.width * .04)) continue;
      const label = text.replaceAll(' ', '');
      const signature = text.replace(/^\d+ \| /, '').replace(/ \| \d+$/, '')
        .replace(/^\d+ (?=.*\bVol\.)/i, '');
      const key = edge + ':' + (number ? '#' + (Number(text) - page) : badge.test(label) ? label.toLowerCase() : signature);
      // Don't use repeated axis labels, reference fragments or short section
      // headings as evidence. Bare URLs require repetition as well.
      if (!number && !publication && !badge.test(label) && !/(?:^| \| )(?:https?:\/\/|www\.)\S+$/i.test(signature)
        && (type === 'heading' || signature.length < 12 || !/\p{L}+\s+\p{L}/u.test(signature)
          || (edge === 'top' && bottom > .07) || /[.?!]$/.test(text))) continue;
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push({id, page, y: (top + bottom) / 2});
    }
    for (const matches of candidates.values()) {
      for (const entry of matches) {
        if (matches.some(other => other.page !== entry.page && Math.abs(other.y - entry.y) < .008)) ids.add(entry.id);
      }
    }
    return ids;
  }
  root.ZNRMargins = { detect, mastheads };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ZNRMargins;
})(globalThis);
