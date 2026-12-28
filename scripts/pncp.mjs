const API = 'https://pncp.gov.br/api';
const PAGE_SIZE = 50;
const ITEMS_PAGE_SIZE = 500;
const ACTIVE_STATUS = 1;
const DESCRIPTION_LIMIT = 500;

export const MODALITIES = {
  6: 'pregao-eletronico',
  7: 'pregao-presencial',
  8: 'dispensa-eletronica',
};

const validUrl = (text) => (/^https?:\/\//i.test(text?.trim() ?? '') ? text.trim() : null);

function platformName(name = '') {
  if (/\bBLL\b/i.test(name)) return 'BLL';
  if (/\bBNC\b/i.test(name)) return 'BNC';
  return name;
}

export function toTender(record) {
  const { cnpj, razaoSocial } = record.orgaoEntidade;
  const platform = platformName(record.usuarioNome);
  const originUrl = validUrl(record.linkSistemaOrigem);
  const sources = [
    { name: 'PNCP', url: `https://pncp.gov.br/app/editais/${cnpj}/${record.anoCompra}/${record.sequencialCompra}` },
  ];
  if (originUrl) sources.push({ name: platform, url: originUrl });

  return {
    id: record.numeroControlePNCP,
    org: razaoSocial,
    unit: record.unidadeOrgao.nomeUnidade,
    city: record.unidadeOrgao.municipioNome,
    number: record.numeroCompra,
    year: record.anoCompra,
    modality: MODALITIES[record.modalidadeId],
    object: record.objetoCompra?.replace(/\s+/g, ' ').trim() ?? null,
    value: record.valorTotalEstimado || null,
    publishedAt: record.dataPublicacaoPncp,
    opensAt: record.dataAberturaProposta,
    closesAt: record.dataEncerramentoProposta,
    updatedAt: record.dataAtualizacaoGlobal ?? record.dataAtualizacao,
    platform,
    sources,
  };
}

export async function fetchOpenTenders(client, modalityCode, now) {
  const lastDay = new Date(now.getTime() + 365 * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
  const records = new Map();
  let total = 0;

  for (let page = 1, pages = 1; page <= pages; page++) {
    const query = new URLSearchParams({
      dataFinal: lastDay,
      uf: 'SP',
      codigoModalidadeContratacao: modalityCode,
      pagina: page,
      tamanhoPagina: PAGE_SIZE,
    });
    const body = await client.json(`${API}/consulta/v1/contratacoes/proposta?${query}`);
    if (!body) break;
    pages = body.totalPaginas;
    total = body.totalRegistros;
    for (const record of body.data) records.set(record.numeroControlePNCP, record);
  }

  return {
    // Records can shift between pages while the listing is being read.
    complete: records.size >= total * 0.98,
    tenders: [...records.values()].filter((record) => record.situacaoCompraId === ACTIVE_STATUS).map(toTender),
  };
}

export async function fetchItems(client, tenderId) {
  const [, cnpj, sequence, year] = tenderId.match(/^(\d+)-\d+-(\d+)\/(\d+)$/);
  const items = [];

  for (let page = 1; ; page++) {
    const url = `${API}/pncp/v1/orgaos/${cnpj}/compras/${year}/${Number(sequence)}/itens?pagina=${page}&tamanhoPagina=${ITEMS_PAGE_SIZE}`;
    const batch = (await client.json(url)) ?? [];
    if (!Array.isArray(batch)) throw new Error('Unexpected items response');
    items.push(...batch);
    if (batch.length < ITEMS_PAGE_SIZE) break;
  }

  return items.map((item) => [
    (item.descricao ?? '').replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_LIMIT),
    item.quantidade,
    item.unidadeMedida,
    item.orcamentoSigiloso ? null : item.valorUnitarioEstimado,
  ]);
}
