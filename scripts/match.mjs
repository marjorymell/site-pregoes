import { parseNumber } from '../site/js/number.js';

export { parseNumber };

const GENERIC_WORDS = new Set(
  'municipio municipal prefeitura estancia turistica balnearia climatica hidromineral de da do das dos e sp'.split(' '),
);

export const normalize = (text) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function distinctiveWords(tender) {
  const cityWords = new Set(normalize(tender.city).split(' '));
  return new Set(
    normalize(tender.org)
      .split(' ')
      .filter((word) => word && !GENERIC_WORDS.has(word) && !cityWords.has(word)),
  );
}

export function sameOrg(a, b) {
  if (normalize(a.org) === normalize(b.org)) return true;
  const [smaller, larger] = [distinctiveWords(a), distinctiveWords(b)].sort((x, y) => x.size - y.size);
  if (!smaller.size) return !larger.size;
  return [...smaller].filter((word) => larger.has(word)).length / smaller.size > 0.5;
}

function matchKey(tender) {
  const { number, year } = parseNumber(tender.number, tender.year);
  return number === null ? null : [normalize(tender.city), number, year, tender.modality].join('|');
}

const MIN_OBJECT_LENGTH = 40;

function objectKey(tender) {
  const object = normalize(tender.object).slice(0, 200);
  if (object.length < MIN_OBJECT_LENGTH || !tender.closesAt) return null;
  return [normalize(tender.city), object, tender.closesAt.slice(0, 10), tender.modality].join('|');
}

function createIndex(tenders, getKey) {
  const index = new Map();
  for (const tender of tenders) {
    const key = getKey(tender);
    if (key) index.set(key, [...(index.get(key) ?? []), tender]);
  }
  return (tender) => index.get(getKey(tender))?.find((candidate) => sameOrg(candidate, tender));
}

export function createMatcher(tenders) {
  const list = [...tenders];
  const byNumber = createIndex(list, matchKey);
  const byObject = createIndex(list, objectKey);
  return (tender) => byNumber(tender) ?? byObject(tender);
}

function similarObjects(a, b) {
  const [smaller, larger] = [a, b].map((t) => new Set(normalize(t.object).split(' '))).sort((x, y) => x.size - y.size);
  return [...smaller].filter((word) => larger.has(word)).length / smaller.size >= 0.6;
}

// Two systems can send the same tender to PNCP. Different units of one agency also
// reuse numbers, so the closing day and the description must agree as well.
export function groupDuplicates(tenders) {
  const groups = new Map();
  for (const tender of [...tenders].sort((a, b) => a.id.localeCompare(b.id))) {
    const key = `${matchKey(tender) ?? tender.id}|${tender.closesAt?.slice(0, 10)}`;
    const candidates = groups.get(key) ?? [];
    const group = candidates.find(([first]) => sameOrg(first, tender) && similarObjects(first, tender));
    if (group) group.push(tender);
    else groups.set(key, [...candidates, [tender]]);
  }
  return [...groups.values()].flat();
}
