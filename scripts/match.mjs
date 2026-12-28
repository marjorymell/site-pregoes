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

export function parseNumber(text, fallbackYear) {
  const number = (text ?? '').split('|')[0].trim();
  const yearFirst = number.match(/^(20\d{2})\s*[/-]\s*(\d+)$/);
  if (yearFirst) return { number: Number(yearFirst[2]), year: Number(yearFirst[1]) };

  const yearLast = number.match(/(\d+)\s*(?:[a-z]{0,3}\s*[/-]|[a-z]{1,3})\s*(20\d{2}|\d{2})(?!\d)/i);
  if (yearLast) return { number: Number(yearLast[1]), year: Number(yearLast[2]) % 100 + 2000 };

  const digits = number.match(/\d+/);
  return { number: digits ? Number(digits[0]) : null, year: fallbackYear };
}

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

export function createMatcher(tenders) {
  const index = new Map();
  for (const tender of tenders) {
    const key = matchKey(tender);
    if (key) index.set(key, [...(index.get(key) ?? []), tender]);
  }
  return (tender) => index.get(matchKey(tender))?.find((candidate) => sameOrg(candidate, tender));
}
