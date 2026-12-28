const PLURALS = [
  [/(oes|aos|aes)$/, 'ao'],
  [/([aeou])is$/, '$1l'],
  [/ns$/, 'm'],
  [/([rz])es$/, '$1'],
  [/([^s])s$/, '$1'],
];

const stems = new Map();

export const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function stem(word) {
  let result = stems.get(word);
  if (result === undefined) {
    result = fold(word);
    const rule = result.length > 3 && PLURALS.find(([pattern]) => pattern.test(result));
    if (rule) result = result.replace(...rule);
    stems.set(word, result);
  }
  return result;
}

const WORD = /[\p{L}\p{N}]+/gu;

export const toStems = (text) => (text.match(WORD) ?? []).map(stem);

const phrase = (text) => {
  const words = toStems(text);
  return words.length ? ` ${words.join(' ')} ` : null;
};

export function createIndex(documents) {
  const postings = new Map();
  const segments = documents.map((texts, position) =>
    texts.map((text) => {
      const words = toStems(text);
      for (const word of words) {
        const list = postings.get(word);
        if (!list) postings.set(word, [position]);
        else if (list.at(-1) !== position) list.push(position);
      }
      return ` ${words.join(' ')} `;
    }),
  );
  return { postings, segments };
}

function candidates({ postings }, term) {
  const lists = toStems(term).map((word) => postings.get(word) ?? []);
  return lists.length ? lists.reduce((shortest, list) => (list.length < shortest.length ? list : shortest)) : [];
}

// An excluded word only discards the segment (title or item) where it appears,
// so a tender with "cartucho de gás" and "toner" still matches because of the toner.
export function matchCategory(index, { include, exclude }) {
  const excluded = exclude.map(phrase).filter(Boolean);
  const matches = new Map();
  for (const term of include) {
    const wanted = phrase(term);
    if (!wanted) continue;
    for (const position of candidates(index, term)) {
      index.segments[position].forEach((segment, segmentIndex) => {
        if (!segment.includes(wanted) || excluded.some((word) => segment.includes(word))) return;
        if (!matches.has(position)) matches.set(position, { terms: new Set(), segments: new Set() });
        matches.get(position).terms.add(term);
        matches.get(position).segments.add(segmentIndex);
      });
    }
  }
  return matches;
}

export function splitHighlights(text, terms) {
  const wanted = terms.map(toStems).filter((words) => words.length);
  const words = [...text.matchAll(WORD)].map((match) => ({
    stem: stem(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));

  const parts = [];
  let cursor = 0;
  for (let i = 0; i < words.length; i++) {
    const lengths = wanted.filter((term) => term.every((word, k) => words[i + k]?.stem === word)).map((t) => t.length);
    if (!lengths.length) continue;
    const last = i + Math.max(...lengths) - 1;
    if (words[i].start > cursor) parts.push({ text: text.slice(cursor, words[i].start), highlight: false });
    parts.push({ text: text.slice(words[i].start, words[last].end), highlight: true });
    cursor = words[last].end;
    i = last;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), highlight: false });
  return parts;
}
