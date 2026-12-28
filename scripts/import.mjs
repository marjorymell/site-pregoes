import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseList } from './parse.mjs';
import { portalOf, PORTALS, selectTenders } from './portals.mjs';

const files = process.argv.slice(2);
if (!files.length) throw new Error('Usage: npm run import -- <saved-page.html> [...]');

const rows = [];
for (const file of files) rows.push(...parseList(await readFile(file, 'utf8'), 'https://unknown.invalid'));

await mkdir('imports', { recursive: true });
let imported = 0;
for (const portal of Object.keys(PORTALS)) {
  const portalRows = rows.filter((row) => portalOf(row.url) === portal);
  const urls = new Set(selectTenders(portalRows, portal).map((tender) => tender.sources[0].url));
  const selected = portalRows.filter((row) => urls.has(row.url));
  console.log(`${portal}: ${portalRows.length} tenders in the page, ${selected.length} from SP`);
  if (!selected.length) continue;
  await writeFile(join('imports', `${portal.toLowerCase()}.json`), `${JSON.stringify(selected, null, 1)}\n`);
  imported += selected.length;
}
if (!imported) throw new Error('No São Paulo tenders found. Save the results page of BLL or BNC as HTML.');
