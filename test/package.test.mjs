import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPackage, extensionOf, folderName } from '../site/js/package.js';

const tender = (extra = {}) => ({
  id: '1', org: 'MUNICIPIO DE SANTA RITA', city: 'Santa Rita do Passa Quatro', number: '52', year: 2026, modality: 'pregao-eletronico',
  object: 'Toners & cartuchos', value: 1500.5, closesAt: '2027-01-15T09:00:00', platform: 'CONAM',
  sources: [{ name: 'PNCP', url: 'https://pncp.gov.br/app/editais/45749819000194/2026/162' }], ...extra,
});

test('folder names follow the manual naming pattern', () => {
  const withBll = tender({ sources: [...tender().sources, { name: 'BLL', url: 'https://bllcompras.com/x' }] });
  assert.equal(folderName(withBll, ['Toner e cartuchos']), '15-01-PE-052-2026-TONER E CARTUCHOS-SANTA RITA DO PASSA QUATRO-BLL');
  assert.equal(folderName(tender({ number: 'x', object: 'A/B: "teste"' }), []), '15-01-PE-x-2026-A B TESTE-SANTA RITA DO PASSA QUATRO-PNCP');
});

test('extension comes from the content when the title has none', () => {
  const bytes = (text) => Uint8Array.from(text, (char) => char.charCodeAt(0));
  assert.equal(extensionOf('EDITAL', bytes('%PDF-1.7')), 'pdf');
  assert.equal(extensionOf('Anexo', bytes('PK\x03\x04....word/document.xml')), 'docx');
  assert.equal(extensionOf('Anexos.zip', bytes('PK\x03\x04')), 'zip');
});

test('adds the portal link when a tender has no files', async (context) => {
  context.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('/arquivos') ? Response.json([{ titulo: 'EDITAL', url: 'https://pncp.gov.br/f/1', statusAtivo: true }]) : new Response('%PDF-1'));
  const selection = [tender(), tender({ sources: [{ name: 'BLL', url: 'https://bllcompras.com/x' }] })]
    .map((item) => ({ tender: item, categories: [], items: [['Toner', 2, 'UN', 90]], matched: new Set([0]) }));
  const { blob, files, incomplete } = await createPackage(selection);
  const content = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  assert.equal(files, 1);
  assert.equal(incomplete, 1);
  assert.match(content, /EDITAL\.pdf/);
  assert.match(content, /BAIXAR NO PORTAL\.txt/);
});
