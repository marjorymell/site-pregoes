import { parseField, parseList } from './parse.mjs';
import { parseBrazilianDate } from './time.mjs';

export const PORTALS = {
  BLL: 'https://bllcompras.com/Process/ProcessSearchPublic?param1=0',
  BNC: 'https://bnccompras.com/Process/ProcessSearchPublic?param1=0',
};

const MODALITIES = {
  'PREGÃO ELETRÔNICO': 'pregao-eletronico',
  'DISPENSA ELETRÔNICA': 'dispensa-eletronica',
};

const STATE_SUFFIX = /\s*-\s*SP$/i;

function toTender(row, portal) {
  const publishedAt = parseBrazilianDate(row.publishedAt);
  return {
    id: [portal, row.org, row.number, row.modality].join(':'),
    org: row.org,
    unit: null,
    city: row.city.replace(STATE_SUFFIX, ''),
    number: row.number,
    year: Number(publishedAt?.slice(0, 4)) || null,
    modality: MODALITIES[row.modality],
    object: null,
    value: null,
    publishedAt,
    opensAt: null,
    closesAt: parseBrazilianDate(row.disputeAt),
    updatedAt: publishedAt,
    platform: portal,
    sources: [{ name: portal, url: row.url }],
  };
}

export const selectTenders = (rows, portal) =>
  rows
    .filter((row) => STATE_SUFFIX.test(row.city) && MODALITIES[row.modality])
    .map((row) => toTender(row, portal));

export function portalOf(url) {
  const { host } = new URL(url);
  return Object.keys(PORTALS).find((portal) => new URL(PORTALS[portal]).host === host);
}

export async function fetchPortal(client, portal) {
  const rows = parseList(await client.text(PORTALS[portal]), PORTALS[portal]);
  if (!rows.length) throw new Error('Page loaded without the tender list');
  return {
    keys: rows.map((row) => [row.org, row.number, row.modality].join(':')),
    tenders: selectTenders(rows, portal),
  };
}

export async function fetchDetails(client, tender) {
  const html = await client.text(tender.sources[0].url);
  const object = parseField(html, 'ProductOrService');
  if (!object) throw new Error('Page loaded without the tender description');
  return {
    object,
    opensAt: parseBrazilianDate(parseField(html, 'ProposalReceivingStart')),
    closesAt: parseBrazilianDate(parseField(html, 'ProposalAnalysisStart')) ?? tender.closesAt,
  };
}
