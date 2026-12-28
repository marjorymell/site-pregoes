const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? entity;
    const isHex = code[1].toLowerCase() === 'x';
    return String.fromCodePoint(parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10));
  });
}

const cleanText = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function parseList(html, baseUrl) {
  const start = html.search(/id=["']tableProcessDataBody["']/i);
  if (start < 0) return [];
  const end = html.indexOf('</tbody>', start);

  return html
    .slice(start, end < 0 ? undefined : end)
    .split(/<tr\b/i)
    .slice(1)
    .flatMap((row) => {
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => cleanText(match[1]));
      const href = row.match(/href=["']([^"']*ProcessView[^"']*)["']/i);
      if (cells.length < 8 || !href) return [];
      const [, org, number, modality, city, status, publishedAt, disputeAt] = cells;
      const url = new URL(decode(href[1]), baseUrl).href;
      return [{ org, number, modality, city, status, publishedAt, disputeAt, url }];
    });
}

export function parseField(html, id) {
  const textarea = html.match(new RegExp(`<textarea\\b[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)</textarea>`, 'i'));
  if (textarea) return cleanText(textarea[1]) || null;
  const input = html.match(new RegExp(`<input\\b[^>]*\\bid=["']${id}["'][^>]*>`, 'i'));
  const value = input?.[0].match(/\bvalue=(?:"([^"]*)"|'([^']*)')/i);
  return value ? cleanText(value[1] ?? value[2]) || null : null;
}
