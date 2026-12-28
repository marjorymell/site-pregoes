// Leitura do HTML das páginas públicas da BLL e da BNC (as duas usam o mesmo sistema).

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const hex = code[1].toLowerCase() === 'x';
      return String.fromCodePoint(parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function clean(html) {
  return decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// Lista pública: devolve um objeto por processo.
export function parseList(html, baseUrl) {
  const start = html.search(/id=["']tableProcessDataBody["']/i);
  if (start < 0) return [];
  const end = html.indexOf('</tbody>', start);
  const body = html.slice(start, end < 0 ? undefined : end);

  return body
    .split(/<tr\b/i)
    .slice(1)
    .map((row) => {
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => clean(m[1]));
      const href = row.match(/href=["']([^"']*ProcessView[^"']*)["']/i);
      if (cells.length < 8 || !href) return null;
      const [, promotor, numero, modalidade, cidade, situacao, publicacao, disputa] = cells;
      const url = new URL(decode(href[1]), baseUrl).href;
      return { promotor, numero, modalidade, cidade, situacao, publicacao, disputa, url };
    })
    .filter(Boolean);
}

export const isSP = (processo) => /-\s*SP$/i.test(processo.cidade);

// Página do processo: devolve o texto do objeto, ou null se não achar.
export function parseObject(html) {
  const area = html.match(/<textarea\b[^>]*\bid=["']ProductOrService["'][^>]*>([\s\S]*?)<\/textarea>/i);
  if (area) return clean(area[1]) || null;
  const input = html.match(/<input\b[^>]*\bid=["']ProductOrService["'][^>]*>/i);
  const value = input && input[0].match(/\bvalue=(?:"([^"]*)"|'([^']*)')/i);
  return value ? clean(value[1] ?? value[2]) || null : null;
}
