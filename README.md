# site-pregoes

Personal website that gathers open public tenders from the state of São Paulo, Brazil, in one place and filters them by keyword.

## Data sources

| Source | What is read |
|---|---|
| [PNCP](https://pncp.gov.br) | Public API: open tenders from São Paulo and their items |
| [BLL Compras](https://bllcompras.com) | Public list of the 100 most recent open tenders, and each new São Paulo tender's description |
| [BNC](https://bnccompras.com) | Same as BLL |

Electronic and in-person auctions (*pregão*) and electronic waivers (*dispensa eletrônica*) are collected. Pages protected by captcha are not accessed.

## How it works

1. GitHub Actions runs the **Collect tenders** workflow every two hours from 06:23 to 20:23 (São Paulo time).
2. Tenders found in more than one source are merged into one.
3. The result is saved to the `data` branch, which always holds a single commit.
4. The **Publish site** workflow deploys `site/` and the collected data to GitHub Pages.

Keyword filtering happens in the browser. Categories, words and marked tenders are saved only in the visitor's local storage.

| File | Content |
|---|---|
| `tenders.json` | Open tenders |
| `items.json` | Items of each tender: description, quantity, unit and estimated unit price |
| `meta.json` | Last update, run history and warnings |

## Downloading documents

Starred tenders can be downloaded as a single zip, with one folder per tender and a summary spreadsheet. The browser fetches the files directly from PNCP. Tenders that exist only in BLL or BNC get a text file with the link instead.

## Importing older tenders

BLL and BNC list only their 100 most recent tenders, so older ones that are not in PNCP have to be imported once from a search page saved in the browser:

```bash
npm run import -- path/to/saved-page.html
```

The command writes the São Paulo tenders to `imports/`. Pushing that folder starts a new collection.

The site also has a bookmarklet, under **Conferir BLL e BNC**, that saves the same file directly from the results page.

## Running locally

Requires Node.js 22 or later. There are no dependencies to install.

```bash
npm test
npm run collect
```

To open the site, copy `data/` into `site/` and serve that folder with any static server.

`ITEMS_MINUTES` limits the time spent reading items (default: 25). Tenders left without items are picked up in the next run.

## Credits

The [Public Sans](https://github.com/uswds/public-sans) typeface is distributed under the SIL Open Font License.
