import { fold } from './words.js';
import { parseNumber } from './number.js';
import { createSpreadsheet } from './spreadsheet.js';
import { crc32, createZip } from './zip.js';

const ATTEMPTS = 3;
const PAUSE_MS = 400;
const RETRY_MS = 5_000;
const TIMEOUT_MS = 120_000;
const NAME_LIMIT = 120;
const TYPES = { 'pregao-eletronico': 'PE', 'pregao-presencial': 'PP', 'dispensa-eletronica': 'DISPENSA' };
const MODALITIES = { 'pregao-eletronico': 'Pregão eletrônico', 'pregao-presencial': 'Pregão presencial', 'dispensa-eletronica': 'Dispensa eletrônica' };
const PLATFORMS = [[/^BLL$/, 'BLL'], [/^BNC$/, 'BNC'], [/compras\.gov/i, 'COMPRASGOV'], [/bbmnet/i, 'BBMNET'], [/licita..es-e/i, 'LICITACOES-E']];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cleanName = (text) =>
  text.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT).replace(/[. ]+$/, '');

export function portalName(tender) {
  const names = [...tender.sources.map((source) => source.name), tender.platform];
  for (const [pattern, name] of PLATFORMS) if (names.some((text) => pattern.test(text))) return name;
  return 'PNCP';
}

export function folderName(tender, categories) {
  const [year, month, day] = tender.closesAt.slice(0, 10).split('-');
  const { number, year: tenderYear } = parseNumber(tender.number, tender.year ?? Number(year));
  const product = categories.length ? categories.slice(0, 2).join(' E ') : (tender.object ?? 'SEM OBJETO').slice(0, 40);
  return cleanName([
    `${day}-${month}`,
    TYPES[tender.modality],
    number === null ? cleanName(tender.number) : String(number).padStart(3, '0'),
    tenderYear,
    cleanName(product).toUpperCase(),
    tender.city.toUpperCase(),
    portalName(tender),
  ].join('-'));
}

const startsWith = (bytes, text) => [...text].every((char, i) => bytes[i] === char.charCodeAt(0));

export function extensionOf(title, bytes) {
  const fromTitle = title.match(/\.(pdf|docx?|xlsx?|odt|ods|zip|rar|7z|txt|jpe?g|png)$/i);
  if (startsWith(bytes, '%PDF')) return 'pdf';
  if (fromTitle) return fromTitle[1].toLowerCase();
  if (startsWith(bytes, 'PK')) {
    const names = new TextDecoder('latin1').decode(bytes.subarray(0, 4_000));
    if (names.includes('word/')) return 'docx';
    if (names.includes('xl/')) return 'xlsx';
    return 'zip';
  }
  if (startsWith(bytes, 'Rar!')) return 'rar';
  if (startsWith(bytes, '7z')) return '7z';
  if (startsWith(bytes, '\xd0\xcf\x11\xe0')) return 'doc';
  return 'pdf';
}

function uniqueName(name, extension, used) {
  const suffix = extension ? `.${extension}` : '';
  let candidate = name + suffix;
  for (let count = 2; used.has(fold(candidate)); count++) candidate = `${name} (${count})${suffix}`;
  used.add(fold(candidate));
  return candidate;
}

async function request(url, read) {
  let error;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await sleep(attempt === 1 ? PAUSE_MS : RETRY_MS * (attempt - 1));
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 404) return null;
      if (response.ok) return await read(response);
      error = new Error(`HTTP ${response.status}`);
    } catch (cause) {
      error = cause;
    }
  }
  throw error;
}

function filesUrl(source) {
  const match = source.url.match(/\/editais\/(\d+)\/(\d+)\/(\d+)$/);
  return match && `https://pncp.gov.br/api/pncp/v1/orgaos/${match[1]}/compras/${match[2]}/${match[3]}/arquivos`;
}

async function downloadFiles(tender) {
  const files = [];
  const used = new Set();
  const contents = new Set();
  let failed = 0;
  for (const source of tender.sources.filter(({ name }) => name === 'PNCP')) {
    let list;
    try {
      list = await request(filesUrl(source), (response) => (response.status === 204 ? null : response.json()));
    } catch {
      failed++;
      continue;
    }
    for (const file of Array.isArray(list) ? list.filter(({ statusAtivo }) => statusAtivo !== false) : []) {
      try {
        const content = await request(file.url, async (response) => new Uint8Array(await response.arrayBuffer()));
        if (!content?.length) continue;
        const fingerprint = `${content.length}:${crc32(content)}`;
        if (contents.has(fingerprint)) continue;
        contents.add(fingerprint);
        const extension = extensionOf(file.titulo, content);
        const title = cleanName(file.titulo.replace(new RegExp(`\\.${extension}$`, 'i'), '')) || 'ARQUIVO';
        files.push({ name: uniqueName(title, extension, used), content });
      } catch {
        failed++;
      }
    }
  }
  return { files, failed };
}

function manualDownloadText(tender) {
  return [
    'Os arquivos deste processo precisam ser baixados no portal.',
    '',
    ...tender.sources.map(({ name, url }) => `${name}: ${url}`),
    '',
  ].join('\r\n');
}

export function createSummary(entries) {
  return createSpreadsheet([
    {
      name: 'Processos',
      columns: [
        { title: 'Prazo da proposta', width: 17, type: 'date' }, { title: 'Modalidade', width: 19 }, { title: 'Número', width: 16 },
        { title: 'Categoria', width: 22 }, { title: 'Objeto', width: 70 }, { title: 'Órgão', width: 36 }, { title: 'Cidade', width: 22 },
        { title: 'Valor estimado', width: 17, type: 'money' }, { title: 'Portal', width: 15 }, { title: 'Link', width: 45, type: 'link' },
        { title: 'Arquivos no zip', width: 24 }, { title: 'Pasta', width: 60 },
      ],
      rows: entries.map(({ tender, categories, folder, files, failed }) => [
        tender.closesAt, MODALITIES[tender.modality], tender.number, categories.join(', '), tender.object, tender.org, tender.city,
        tender.value, portalName(tender), tender.sources[0].url,
        !files.length ? 'Baixar no portal' : failed ? `${files.length} (faltou algum)` : String(files.length), folder,
      ]),
    },
    {
      name: 'Itens',
      columns: [
        { title: 'Processo', width: 45 }, { title: 'Item', width: 8, type: 'number' }, { title: 'Descrição', width: 80 }, { title: 'Quantidade', width: 13, type: 'number' },
        { title: 'Unidade', width: 16 }, { title: 'Valor unitário', width: 17, type: 'money' }, { title: 'Tem minhas palavras', width: 21 },
      ],
      rows: entries.flatMap(({ tender, items, matched }) => items.map(([description, quantity, unit, value], i) => [
        `${tender.number}, ${tender.city}`, i + 1, description, quantity, unit, value, matched.has(i) ? 'Sim' : '',
      ])),
    },
  ]);
}

export async function createPackage(selection, onProgress = () => {}) {
  const used = new Set();
  const entries = [];
  for (const [position, selected] of selection.entries()) {
    onProgress(position + 1, selection.length);
    const folder = uniqueName(folderName(selected.tender, selected.categories), '', used);
    entries.push({ ...selected, folder, ...(await downloadFiles(selected.tender)) });
  }

  const summary = new Uint8Array(await createSummary(entries).arrayBuffer());
  const blob = createZip([
    { name: 'RESUMO.xlsx', content: summary },
    ...entries.flatMap(({ tender, folder, files, failed }) => [
      ...files.map(({ name, content }) => ({ name: `${folder}/${name}`, content })),
      ...(failed || !files.length ? [{ name: `${folder}/BAIXAR NO PORTAL.txt`, content: manualDownloadText(tender) }] : []),
    ]),
  ]);
  return {
    blob,
    files: entries.reduce((total, { files }) => total + files.length, 0),
    incomplete: entries.filter(({ files, failed }) => failed || !files.length).length,
  };
}
