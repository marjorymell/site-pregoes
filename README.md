# site-pregoes

Personal website that gathers open public tenders from the state of São Paulo, Brazil, in one place and filters them by keyword.

## Status

Early stage. The repository currently contains only an access test, which checks whether the data sources respond to requests made from GitHub Actions.

## Data sources

| Source | What is read |
|---|---|
| [PNCP](https://pncp.gov.br) | Public API: tenders and their items, filtered by state |
| [BLL Compras](https://bllcompras.com) | Public list of the 100 most recent open tenders, and each tender's description |
| [BNC](https://bnccompras.com) | Same as BLL |

Pages protected by captcha are not accessed.

## Running the access test

On GitHub: **Actions** > **Teste de acesso** > **Run workflow**. The result appears in the run summary.

Locally (Node.js 20 or later, no dependencies to install):

```bash
node scripts/access-test.mjs
```
