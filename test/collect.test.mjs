import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect } from '../scripts/collect.mjs';
import { createClient, HttpError } from '../scripts/http.mjs';

const NOW = new Date('2026-12-28T12:00:00-03:00');
const EMPTY = { tenders: [], items: {}, meta: {} };

const record = (sequence, extra = {}) => ({
  numeroControlePNCP: `111-1-${String(sequence).padStart(6, '0')}/2026`,
  orgaoEntidade: { cnpj: '111', razaoSocial: 'MUNICIPIO DE SANTOS' },
  unidadeOrgao: { nomeUnidade: 'Compras', municipioNome: 'Santos' },
  numeroCompra: String(sequence),
  anoCompra: 2026,
  sequencialCompra: sequence,
  modalidadeId: 6,
  situacaoCompraId: 1,
  objetoCompra: `Objeto ${sequence}`,
  dataPublicacaoPncp: '2026-12-23T10:00:00',
  dataEncerramentoProposta: '2027-01-10T10:00:00',
  dataAtualizacaoGlobal: '2026-12-23T10:00:00',
  usuarioNome: 'Compras.gov.br',
  linkSistemaOrigem: ' ',
  ...extra,
});

const row = ([org, number, modality, city], index) =>
  `<tr><td><a href="/Process/ProcessView?param1=${index}&amp;x=1"></a></td><td>${org}</td><td>${number}</td><td>${modality}</td><td>${city}</td><td>RECEP&#199;&#195;O</td><td>23/12/2026 16:29</td><td>04/01/2027 08:05</td></tr>`;

function fakeClient({ records = [], rows = [], fail = () => false, total } = {}) {
  const calls = [];
  const run = (url, respond) => {
    calls.push(url);
    if (fail(url)) throw new HttpError(503, url);
    return respond();
  };
  return {
    calls,
    json: async (url) =>
      run(url, () => {
        if (url.includes('/itens')) return [{ descricao: 'Toner  preto', quantidade: 2, unidadeMedida: 'UN', valorUnitarioEstimado: 90 }];
        if (!url.includes('codigoModalidadeContratacao=6')) return null;
        return { data: records, totalRegistros: total ?? records.length, totalPaginas: 1 };
      }),
    text: async (url) =>
      run(url, () => {
        if (url.includes('ProcessView')) {
          return '<input id="ProposalAnalysisStart" value="03/01/2027 07:00"><textarea id="ProductOrService">\r\nPAPEL A4 N&#186; 1</textarea>';
        }
        return `<tbody id="tableProcessDataBody">${rows.map(row).join('')}</tbody>`;
      }),
  };
}

const run = (client, previous = EMPTY, options = {}) =>
  collect({ client, previous, now: NOW, log: () => {}, ...options });

test('merges portal tenders with PNCP and keeps the ones PNCP does not have', async () => {
  const client = fakeClient({
    records: [record(13053), record(2, { situacaoCompraId: 2 }), record(3, { dataEncerramentoProposta: '2026-12-28T11:59:00' })],
    rows: [
      ['MUNICIPIO DE SANTOS', '13053/2026', 'PREG&#195;O ELETR&#212;NICO', 'SANTOS-SP'],
      ['MUNICIPIO DE TORRINHA', '68/2026', 'DISPENSA ELETR&#212;NICA', 'TORRINHA-SP'],
      ['MUNICIPIO DE LAJEADO', '22/2026', 'PREG&#195;O ELETR&#212;NICO', 'LAJEADO-TO'],
      ['MUNICIPIO DE MARILIA', '14/2026', 'CONCORR&#202;NCIA ELETR&#212;NICA', 'MAR&#205;LIA-SP'],
    ],
  });
  const { tenders, items, meta } = await run(client);

  assert.deepEqual(tenders.map((t) => [t.platform, t.sources.map((s) => s.name).join('+')]), [
    ['BLL', 'BLL'],
    ['BNC', 'BNC'],
    ['Compras.gov.br', 'PNCP+BLL+BNC'],
  ]);
  assert.equal(tenders[0].object, 'PAPEL A4 Nº 1');
  assert.equal(tenders[0].closesAt, '2027-01-03T07:00:00');
  assert.deepEqual(Object.values(items), [[['Toner preto', 2, 'UN', 90]]]);
  assert.equal(meta.runs[0].onlyInPortals, 2);
  assert.equal(client.calls.filter((url) => url.includes('ProcessView')).length, 2);
});

test('a second run reuses items and descriptions and keeps the first seen date', async () => {
  const rows = [['MUNICIPIO DE TORRINHA', '68/2026', 'DISPENSA ELETR&#212;NICA', 'TORRINHA-SP']];
  const first = await run(fakeClient({ records: [record(1)], rows }));
  const client = fakeClient({ records: [record(1), record(5)], rows });
  const second = await run(client, first, { now: new Date('2026-12-28T18:00:00-03:00') });

  assert.equal(client.calls.filter((url) => url.includes('ProcessView')).length, 0);
  assert.equal(client.calls.filter((url) => url.includes('/itens')).length, 1);
  assert.equal(second.meta.runs[0].newTenders, 1);
  assert.equal(second.tenders.find((t) => t.number === '1').firstSeenAt, '2026-12-28T12:00:00');
});

test('keeps previous tenders when PNCP fails and removes them when it succeeds', async () => {
  const rows = [['MUNICIPIO DE LAJEADO', '22/2026', 'PREG&#195;O ELETR&#212;NICO', 'LAJEADO-TO']];
  const first = await run(fakeClient({ records: [record(1), record(2)], rows }));
  const failed = await run(fakeClient({ rows, fail: (url) => url.includes('pncp') }), first);
  assert.equal(failed.tenders.length, 2);
  assert.ok(failed.meta.runs[0].warnings.some((w) => w.code === 'source-failed'));

  const partial = await run(fakeClient({ records: [record(1)], total: 2, rows }), first);
  assert.equal(partial.tenders.length, 2);
  const revoked = await run(fakeClient({ records: [record(1)], rows }), first);
  assert.equal(revoked.tenders.length, 1);
});

test('moves a portal tender to PNCP when it shows up there', async () => {
  const rows = [['MUNICIPIO DE SANTOS', '7/2026', 'PREG&#195;O ELETR&#212;NICO', 'SANTOS-SP']];
  const first = await run(fakeClient({ rows }));
  assert.equal(first.tenders.length, 2);
  const second = await run(fakeClient({ records: [record(7)], rows }), first, { now: new Date('2026-12-28T18:00:00-03:00') });
  assert.equal(second.tenders.length, 1);
  assert.equal(second.tenders[0].firstSeenAt, '2026-12-28T12:00:00');
});

test('warns about a possible gap when no known tender is still listed', async () => {
  const rows = (number) => [['MUNICIPIO DE LAJEADO', number, 'PREG&#195;O ELETR&#212;NICO', 'LAJEADO-TO']];
  const first = await run(fakeClient({ rows: rows('1/2026') }));
  const second = await run(fakeClient({ rows: rows('2/2026') }), first);
  assert.deepEqual(second.meta.runs[0].warnings.map((w) => w.code), ['possible-gap', 'possible-gap']);
});

test('fails instead of publishing when every source is down', async () => {
  await assert.rejects(run(fakeClient({ fail: () => true })), /Every source failed/);
});

test('client retries 429 and 5xx but not other client errors', async () => {
  const client = (statuses) => {
    let count = 0;
    const fetchImpl = async () => new Response('{"ok":1}', { status: statuses[count++] });
    return { client: createClient({ delays: { 'a.b': 0 }, backoffMs: 1, fetchImpl }), count: () => count };
  };
  const retried = client([429, 503, 200]);
  assert.deepEqual(await retried.client.json('https://a.b/'), { ok: 1 });
  const refused = client([403, 200]);
  await assert.rejects(refused.client.json('https://a.b/'), /HTTP 403/);
  assert.equal(refused.count(), 1);
});

test('merges the same tender sent to PNCP by two systems', async () => {
  const twin = { numeroCompra: '015204', objetoCompra: 'Aquisição de monitores para a CODEVIDA', dataEncerramentoProposta: '2027-01-10T09:00:00' };
  const records = [
    record(1, { numeroCompra: '15204', objetoCompra: 'Aquisição de monitores para uso da CODEVIDA' }),
    record(2, twin),
    record(3, { numeroCompra: '15204', objetoCompra: 'Serviço de poda de árvores' }),
  ];
  const { tenders } = await run(fakeClient({ records, rows: [['X', '1/2026', 'PREG&#195;O ELETR&#212;NICO', 'LAJEADO-TO']] }));
  assert.equal(tenders.length, 2);
  assert.equal(tenders[0].closesAt, '2027-01-10T09:00:00');
  assert.equal(tenders[0].sources.length, 2);
  assert.deepEqual(tenders[0].aliases, ['111-1-000002/2026']);
});

test('matches a portal tender by description when PNCP uses another number', async () => {
  const object = 'Aquisição de pedra britada para manutenção das estradas rurais';
  const client = fakeClient({
    records: [record(10664, { objetoCompra: object, dataEncerramentoProposta: '2027-01-03T08:00:00' })],
    rows: [['MUNICIPIO DE SANTOS', '126/2026', 'PREG&#195;O ELETR&#212;NICO', 'SANTOS-SP']],
  });
  const { text } = client;
  client.text = async (url) => (await text(url)).replace('PAPEL A4 N&#186; 1', object);
  const { tenders } = await run(client);
  assert.equal(tenders.length, 1);
  assert.deepEqual(tenders[0].sources.map((source) => source.name), ['PNCP', 'BLL', 'BNC']);
});

test('includes imported tenders once and ignores the ones already closed', async () => {
  const importedRow = (number, disputeAt) => ({
    org: 'MUNICIPIO DE DUMONT', number, modality: 'PREGÃO ELETRÔNICO', city: 'DUMONT-SP', status: '',
    publishedAt: '04/12/2026 10:00', disputeAt, url: 'https://bllcompras.com/Process/ProcessView?param1=1',
  });
  const imported = [importedRow('025/2026', '04/01/2027 09:00'), importedRow('024/2026', '20/12/2026 09:00')];
  const rows = [['MUNICIPIO DE LAJEADO', '22/2026', 'PREG&#195;O ELETR&#212;NICO', 'LAJEADO-TO']];
  const first = await run(fakeClient({ rows }), EMPTY, { imported });
  assert.deepEqual(first.tenders.map((tender) => tender.number), ['025/2026']);
  assert.equal(first.tenders[0].object, 'PAPEL A4 Nº 1');
  const second = await run(fakeClient({ rows }), first, { imported });
  assert.equal(second.tenders.length, 1);
});
