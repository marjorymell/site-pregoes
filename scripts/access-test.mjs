import { createClient } from './http.mjs';
import { fetchItems, fetchOpenTenders } from './pncp.mjs';
import { fetchDetails, fetchPortal, PORTALS } from './portals.mjs';

const client = createClient({ backoffMs: 10_000 });
let failures = 0;

async function check(name, test) {
  try {
    const { detail, value } = await test();
    console.log(`OK   ${name}: ${detail}`);
    return value;
  } catch (error) {
    failures++;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

const tender = await check('PNCP listing', async () => {
  const { tenders } = await fetchOpenTenders(client, 7, new Date());
  return { detail: `${tenders.length} active in-person tenders`, value: tenders[0] };
});
if (tender) {
  await check('PNCP items', async () => ({ detail: `${(await fetchItems(client, tender.id)).length} items read` }));
}

for (const portal of Object.keys(PORTALS)) {
  const first = await check(`${portal} listing`, async () => {
    const { keys, tenders } = await fetchPortal(client, portal);
    return { detail: `${keys.length} listed, ${tenders.length} from SP`, value: tenders[0] };
  });
  if (first) {
    await check(`${portal} details`, async () => ({
      detail: (await fetchDetails(client, first)).object.slice(0, 80),
    }));
  }
}

process.exitCode = failures ? 1 : 0;
