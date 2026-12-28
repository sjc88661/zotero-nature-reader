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

  function detect(blocks, layout) {
    const ids = new Set(), candidates = new Map();
    const first = blocks[0]?.page;
    for (const block of blocks) {
      const {id, page, bbox, type, original} = block;
      const info = layout?.pages?.[page];
      if (!info || info.rotation || !(info.height > 0) || !original || block.asset || block.visualParentId
        || !['paragraph', 'heading', 'note'].includes(type) || bbox?.length !== 4 || !bbox.every(Number.isFinite)) continue;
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
  root.ZNRMargins = { detect };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ZNRMargins;
})(globalThis);
