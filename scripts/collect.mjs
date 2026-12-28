import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from './http.mjs';
import { createMatcher } from './match.mjs';
import { fetchItems, fetchOpenTenders, MODALITIES } from './pncp.mjs';
import { fetchDetails, fetchPortal, PORTALS } from './portals.mjs';
import { toLocal } from './time.mjs';

const RUNS_TO_KEEP = 90;
const MAX_CONSECUTIVE_ITEM_FAILURES = 5;

const isPncp = (tender) => tender.sources[0].name === 'PNCP';

function addSources(tender, sources) {
  const names = new Set(tender.sources.map((source) => source.name));
  tender.sources.push(...sources.filter((source) => !names.has(source.name)));
}

export async function collect({ client, previous, now = new Date(), itemsMinutes = 25, log = console.log }) {
  const startedAt = toLocal(now);
  const isOpen = (tender) => !tender.closesAt || tender.closesAt > startedAt;
  const old = new Map(previous.tenders.map((tender) => [tender.id, tender]));
  const tenders = new Map();
  const warnings = [];
  const portals = { ...previous.meta.portals };
  const newInPortals = {};
  let successes = 0;

  const warn = (code, source, detail) => {
    warnings.push({ code, source, detail });
    log(`WARNING ${source}: ${code}${detail ? ` (${detail})` : ''}`);
  };

  for (const [code, modality] of Object.entries(MODALITIES)) {
    let complete = false;
    try {
      const result = await fetchOpenTenders(client, code, now);
      complete = result.complete;
      successes++;
      for (const tender of result.tenders.filter(isOpen)) tenders.set(tender.id, tender);
      log(`PNCP ${modality}: ${result.tenders.length} active tenders`);
      if (!complete) warn('incomplete-listing', 'PNCP', modality);
    } catch (error) {
      warn('source-failed', 'PNCP', `${modality}: ${error.message}`);
    }
    if (!complete) {
      for (const tender of old.values()) {
        if (isPncp(tender) && tender.modality === modality && isOpen(tender) && !tenders.has(tender.id)) {
          tenders.set(tender.id, tender);
        }
      }
    }
  }

  for (const tender of tenders.values()) {
    const known = old.get(tender.id);
    tender.firstSeenAt = known?.firstSeenAt ?? startedAt;
    tender.itemsVersion = known?.itemsVersion ?? null;
    if (known) addSources(tender, known.sources);
  }

  const portalTenders = new Map([...old.values()].filter((t) => !isPncp(t) && isOpen(t)).map((t) => [t.id, t]));
  for (const portal of Object.keys(PORTALS)) {
    try {
      const result = await fetchPortal(client, portal);
      successes++;
      const seen = new Set(portals[portal]?.keys);
      const fresh = result.keys.filter((key) => !seen.has(key)).length;
      if (seen.size && fresh === result.keys.length) warn('possible-gap', portal);
      newInPortals[portal] = seen.size ? fresh : null;
      portals[portal] = { keys: result.keys, readAt: startedAt };
      for (const tender of result.tenders.filter(isOpen)) {
        const known = portalTenders.get(tender.id);
        portalTenders.set(tender.id, known ? { ...known, sources: tender.sources } : { ...tender, firstSeenAt: startedAt });
      }
      log(`${portal}: ${result.keys.length} listed, ${result.tenders.length} from SP`);
    } catch (error) {
      warn('source-failed', portal, error.message);
    }
  }

  if (!successes) throw new Error('Every source failed');

  const findInPncp = createMatcher(tenders.values());
  for (const tender of portalTenders.values()) {
    const match = findInPncp(tender);
    if (match) {
      addSources(match, tender.sources);
      if (tender.firstSeenAt < match.firstSeenAt) match.firstSeenAt = tender.firstSeenAt;
      continue;
    }
    if (!tender.object) {
      try {
        Object.assign(tender, await fetchDetails(client, tender));
      } catch (error) {
        warn('details-failed', tender.platform, `${tender.org} ${tender.number}: ${error.message}`);
      }
    }
    if (isOpen(tender)) tenders.set(tender.id, tender);
  }

  const items = {};
  for (const id of tenders.keys()) if (previous.items[id]) items[id] = previous.items[id];

  const queue = [...tenders.values()]
    .filter((tender) => isPncp(tender) && tender.itemsVersion !== tender.updatedAt)
    .sort((a, b) => Boolean(items[a.id]) - Boolean(items[b.id]) || a.closesAt.localeCompare(b.closesAt));
  const itemsDeadline = Date.now() + itemsMinutes * 60_000;
  let itemsRead = 0;
  let failuresInARow = 0;
  for (const tender of queue) {
    if (Date.now() > itemsDeadline) break;
    try {
      items[tender.id] = await fetchItems(client, tender.id);
      tender.itemsVersion = tender.updatedAt;
      itemsRead++;
      failuresInARow = 0;
    } catch (error) {
      log(`Items failed for ${tender.id}: ${error.message}`);
      if (++failuresInARow === MAX_CONSECUTIVE_ITEM_FAILURES) {
        warn('source-failed', 'PNCP', `items: ${error.message}`);
        break;
      }
    }
    if (itemsRead && itemsRead % 100 === 0) log(`Items: ${itemsRead} of ${queue.length}`);
  }

  const list = [...tenders.values()].sort((a, b) => (a.closesAt ?? '9').localeCompare(b.closesAt ?? '9'));
  const run = {
    startedAt,
    finishedAt: toLocal(new Date()),
    tenders: list.length,
    newTenders: list.filter((tender) => tender.firstSeenAt === startedAt).length,
    onlyInPortals: list.filter((tender) => !isPncp(tender)).length,
    withoutItems: list.filter((tender) => isPncp(tender) && !items[tender.id]).length,
    itemsRead,
    newInPortals,
    warnings,
  };
  return {
    tenders: list,
    items,
    meta: { updatedAt: run.finishedAt, portals, runs: [run, ...(previous.meta.runs ?? [])].slice(0, RUNS_TO_KEEP) },
  };
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function main() {
  const dir = process.env.DATA_DIR ?? 'data';
  const file = (name) => join(dir, `${name}.json`);
  const itemsMinutes = Number(process.env.ITEMS_MINUTES || 25);
  if (!Number.isFinite(itemsMinutes) || itemsMinutes < 0) throw new Error('ITEMS_MINUTES must be a positive number');

  const previous = {
    tenders: await readJson(file('tenders'), []),
    items: await readJson(file('items'), {}),
    meta: await readJson(file('meta'), {}),
  };
  const client = createClient({ delays: { 'pncp.gov.br': 1_500 } });
  const result = await collect({ client, previous, itemsMinutes });

  await mkdir(dir, { recursive: true });
  for (const [name, content] of Object.entries(result)) await writeFile(file(name), JSON.stringify(content));

  const [run] = result.meta.runs;
  const summary = [
    ['Open tenders', run.tenders],
    ['New in this run', run.newTenders],
    ['Not found in PNCP', run.onlyInPortals],
    ['Items read', run.itemsRead],
    ['Still without items', run.withoutItems],
    ['Warnings', run.warnings.map((w) => `${w.source} ${w.code} ${w.detail ?? ''}`.trim()).join('; ') || 'none'],
  ];
  console.log(summary.map(([label, value]) => `${label}: ${value}`).join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = summary.map(([label, value]) => `| ${label} | ${String(value).replace(/[|<>\r\n]/g, ' ')} |`);
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Collection\n\n| | |\n|---|---|\n${rows.join('\n')}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
