// Teste de acesso: verifica se PNCP, BLL e BNC respondem de onde este script roda.
// Uso: node scripts/access-test.mjs

import { appendFile } from 'node:fs/promises';
import { isSP, parseList, parseObject } from './parse.mjs';

const PNCP = 'https://pncp.gov.br/api';
const PORTAIS = {
  BLL: 'https://bllcompras.com/Process/ProcessSearchPublic?param1=0',
  BNC: 'https://bnccompras.com/Process/ProcessSearchPublic?param1=0',
};
const MODALIDADES = { 6: 'pregão eletrônico', 7: 'pregão presencial', 8: 'dispensa eletrônica' };
const PAUSA = 3000;
const TENTATIVAS = 3;

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Busca uma página com limite de tempo, pausa e novas tentativas.
// Um 403 não é repetido: é uma recusa do site, e insistir não ajuda.
async function busca(url) {
  let erro;
  for (let i = 1; i <= TENTATIVAS; i++) {
    await espera(i === 1 ? PAUSA : PAUSA * 5 * (i - 1));
    try {
      const resposta = await fetch(url, {
        signal: AbortSignal.timeout(60_000),
        headers: { 'user-agent': 'site-pregoes/0.1 (+https://github.com/marjorymell/site-pregoes)' },
      });
      if (resposta.ok) return resposta;
      erro = new Error(`HTTP ${resposta.status}`);
      if (resposta.status < 500 && resposta.status !== 429) break;
    } catch (e) {
      erro = new Error(e.cause?.code ?? e.message);
    }
  }
  throw erro;
}

function dataPncp(diasAFrente) {
  const data = new Date(Date.now() + diasAFrente * 86_400_000);
  return data.toISOString().slice(0, 10).replaceAll('-', '');
}

async function testaPncp(codigo) {
  const url = `${PNCP}/consulta/v1/contratacoes/proposta?dataFinal=${dataPncp(60)}&uf=SP&codigoModalidadeContratacao=${codigo}&pagina=1&tamanhoPagina=50`;
  const resposta = await busca(url);
  if (resposta.status === 204) return { detalhe: 'respondeu, nenhum processo aberto' };
  const { totalRegistros, data } = await resposta.json();
  return { detalhe: `${totalRegistros} processos abertos em SP`, primeiro: data[0] };
}

async function testaItens(compra) {
  if (!compra) throw new Error('sem processo para consultar');
  const { orgaoEntidade, anoCompra, sequencialCompra } = compra;
  const url = `${PNCP}/pncp/v1/orgaos/${orgaoEntidade.cnpj}/compras/${anoCompra}/${sequencialCompra}/itens?pagina=1&tamanhoPagina=10`;
  const itens = await (await busca(url)).json();
  if (!Array.isArray(itens) || !itens.length) throw new Error('resposta sem itens');
  return { detalhe: `item lido: ${itens[0].descricao.slice(0, 80)}` };
}

async function testaLista(url) {
  const processos = parseList(await (await busca(url)).text(), url);
  if (!processos.length) throw new Error('a página abriu, mas sem a lista de processos');
  const sp = processos.filter(isSP);
  return { detalhe: `${processos.length} processos lidos, ${sp.length} de SP`, primeiro: sp[0] ?? processos[0] };
}

async function testaObjeto(processo) {
  if (!processo) throw new Error('sem processo para abrir');
  const objeto = parseObject(await (await busca(processo.url)).text());
  if (!objeto) throw new Error('a página abriu, mas sem o objeto');
  return { detalhe: `objeto lido: ${objeto.slice(0, 80)}` };
}

const resultados = [];

async function roda(nome, teste) {
  const inicio = Date.now();
  let retorno;
  try {
    retorno = await teste();
    resultados.push({ nome, ok: true, detalhe: retorno.detalhe });
  } catch (e) {
    resultados.push({ nome, ok: false, detalhe: e.message });
  }
  const r = resultados.at(-1);
  r.segundos = Math.round((Date.now() - inicio) / 1000);
  console.log(`${r.ok ? 'OK   ' : 'FALHA'} ${nome} (${r.segundos}s): ${r.detalhe}`);
  return retorno?.primeiro;
}

let compra;
for (const [codigo, nome] of Object.entries(MODALIDADES)) {
  const primeiro = await roda(`PNCP, ${nome}`, () => testaPncp(codigo));
  compra ??= primeiro;
}
await roda('PNCP, itens', () => testaItens(compra));

for (const [portal, url] of Object.entries(PORTAIS)) {
  const processo = await roda(`${portal}, lista`, () => testaLista(url));
  await roda(`${portal}, objeto`, () => testaObjeto(processo));
}

const falhas = resultados.filter((r) => !r.ok).length;
const conclusao = falhas ? `${falhas} de ${resultados.length} testes falharam.` : 'Todos os testes passaram.';
console.log(`\n${conclusao}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const celula = (t) => String(t).replace(/[|<>\r\n]/g, ' ');
  const linhas = resultados.map((r) => `| ${r.ok ? '✅' : '❌'} | ${r.nome} | ${r.segundos}s | ${celula(r.detalhe)} |`);
  await appendFile(
    process.env.GITHUB_STEP_SUMMARY,
    `## Teste de acesso\n\n${conclusao}\n\n| | Teste | Tempo | Detalhe |\n|---|---|---|---|\n${linhas.join('\n')}\n`,
  );
}

process.exitCode = falhas ? 1 : 0;
