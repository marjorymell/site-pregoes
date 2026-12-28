# site-pregoes

Personal website that gathers open public tenders from the state of São Paulo, Brazil, in one place and filters them by keyword.

## Status

The daily collection is ready. The website is the next step.

## Data sources

| Source | What is read |
|---|---|
| [PNCP](https://pncp.gov.br) | Public API: open tenders from São Paulo and their items |
| [BLL Compras](https://bllcompras.com) | Public list of the 100 most recent open tenders, and each new São Paulo tender's description |
| [BNC](https://bnccompras.com) | Same as BLL |

Electronic and in-person auctions (*pregão*) and electronic waivers (*dispensa eletrônica*) are collected. Pages protected by captcha are not accessed.

## How it works

1. GitHub Actions runs the **Collect tenders** workflow three times a day; the last morning run is scheduled for 10:37, so the data is ready by noon.
2. Tenders found in more than one source are merged into one.
3. The result is saved to the `data` branch, which always holds a single commit.

| File | Content |
|---|---|
| `tenders.json` | Open tenders |
| `items.json` | Items of each tender: description, quantity, unit and estimated unit price |
| `meta.json` | Last update, run history and warnings |

## Running locally

Requires Node.js 22 or later. There are no dependencies to install.

```bash
npm test
npm run collect
```

`ITEMS_MINUTES` limits the time spent reading items (default: 25). Tenders left without items are picked up in the next run.
