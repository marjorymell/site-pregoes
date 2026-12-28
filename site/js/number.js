export function parseNumber(text, fallbackYear) {
  const number = (text ?? '').split('|')[0].trim();
  const yearFirst = number.match(/^(20\d{2})\s*[/-]\s*(\d+)$/);
  if (yearFirst) return { number: Number(yearFirst[2]), year: Number(yearFirst[1]) };

  const yearLast = number.match(/(\d+)\s*(?:[a-z]{0,3}\s*[/-]|[a-z]{1,3})\s*(20\d{2}|\d{2})(?!\d)/i);
  if (yearLast) return { number: Number(yearLast[1]), year: Number(yearLast[2]) % 100 + 2000 };

  const digits = number.match(/\d+/);
  return { number: digits ? Number(digits[0]) : null, year: fallbackYear };
}
