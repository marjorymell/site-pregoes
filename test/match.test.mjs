import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatcher, parseNumber, sameOrg } from '../scripts/match.mjs';

test('parseNumber reads the formats used by the portals', () => {
  const cases = {
    '079/2026': [79, 2026],
    '000130-2026': [130, 2026],
    '00047/26': [47, 2026],
    'CMM 03/2026': [3, 2026],
    '50PR2026': [50, 2026],
    '22A/2026- REPUBLICAÇÃO': [22, 2026],
    '2027/000001': [1, 2027],
    '104 | Processo 20514': [104, 2020],
    13051: [13051, 2020],
    10148149: [10148149, 2020],
  };
  for (const [text, [number, year]] of Object.entries(cases)) {
    assert.deepEqual(parseNumber(text, 2020), { number, year }, text);
  }
});

test('sameOrg separates different bodies of the same city', () => {
  const org = (name) => ({ org: name, city: 'Piracicaba' });
  assert.ok(sameOrg(org('MUNICIPIO DE PIRACICABA'), org('Prefeitura Municipal de Piracicaba')));
  assert.ok(!sameOrg(org('MUNICIPIO DE PIRACICABA'), org('SERVICO MUNICIPAL DE AGUA E ESGOTO')));
});

test('matcher ignores accents and number padding', () => {
  const pncp = { org: 'MUNICIPIO DE SAO SEBASTIAO', city: 'São Sebastião', number: '104 | Processo 20514', year: 2026, modality: 'pregao-eletronico' };
  const portal = { org: 'MUNICÍPIO DE SÃO SEBASTIÃO', city: 'SÃO SEBASTIÃO', number: '104/2026', year: 2026, modality: 'pregao-eletronico' };
  const find = createMatcher([pncp]);
  assert.equal(find(portal), pncp);
  assert.equal(find({ ...portal, modality: 'dispensa-eletronica' }), undefined);
  assert.equal(find({ ...portal, number: '105/2026' }), undefined);
});
