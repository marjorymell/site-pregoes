import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_CATEGORIES } from '../site/js/defaults.js';
import { createIndex, matchCategory, splitHighlights, stem } from '../site/js/words.js';

test('stem joins singular and plural forms', () => {
  const pairs = [['toner', 'toners'], ['cartão', 'CARTÕES'], ['papel', 'papéis'], ['refrigerador', 'refrigeradores'], ['mouse', 'mouses'], ['material', 'materiais'], ['lápis', 'LAPIS'], ['fogão', 'fogões'], ['impressora', 'impressoras']];
  for (const [singular, plural] of pairs) assert.equal(stem(singular), stem(plural), plural);
});

test('matches whole words in any segment', () => {
  const index = createIndex([['Monitoramento de rede'], ['Aquisição', 'MONITORES LED'], ['Material de Expediente'], ['expediente de material']]);
  assert.deepEqual([...matchCategory(index, { include: ['monitor'], exclude: [] }).keys()], [1]);
  assert.deepEqual([...matchCategory(index, { include: ['materiais de expediente'], exclude: [] }).keys()], [2]);
});

test('an excluded word only affects its own segment', () => {
  const index = createIndex([['Compra', 'Cartucho de gás'], ['Compra', 'Cartucho de gás', 'Cartucho HP 664']]);
  const matches = matchCategory(index, { include: ['cartucho'], exclude: ['cartucho de gás'] });
  assert.deepEqual([...matches.keys()], [1]);
  assert.deepEqual([...matches.get(1).segments], [2]);
});

test('highlights keep the original text', () => {
  const parts = splitHighlights('Aquisição de Tôners e papéis A4.', ['toner', 'papel a4']);
  assert.equal(parts.map((part) => part.text).join(''), 'Aquisição de Tôners e papéis A4.');
  assert.deepEqual(parts.filter((part) => part.highlight).map((part) => part.text), ['Tôners', 'papéis A4']);
});

test('default words find the real tenders seen during research', () => {
  const samples = [
    ['Informática', 'Equipamentos de informática para o CITEC'],
    ['Papelaria', 'Registro de preços para materiais de expediente e suprimentos de escritório'],
    ['Eletrodomésticos', 'Refrigerador e frigobares'],
    ['Eletrodomésticos', 'Aquisição de diversos equipamentos eletroeletrônicos'],
    ['Toner e cartuchos', 'Aquisições futuras e parceladas de suprimentos para impressoras'],
  ];
  for (const [name, text] of samples) {
    const category = DEFAULT_CATEGORIES.find((item) => item.name === name);
    assert.equal(matchCategory(createIndex([[text]]), category).size, 1, text);
  }
});
