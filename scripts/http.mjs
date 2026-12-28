import { setTimeout as sleep } from 'node:timers/promises';

const USER_AGENT = 'site-pregoes/0.1 (+https://github.com/marjorymell/site-pregoes)';
const TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 5;
const MAX_DELAY_MS = 10_000;
const DEFAULT_DELAY_MS = 3_000;

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.status = status;
  }
}

export function createClient({ delays = {}, backoffMs = 30_000, fetchImpl = fetch } = {}) {
  const hosts = new Map();

  async function request(url, read) {
    const { host } = new URL(url);
    if (!hosts.has(host)) hosts.set(host, { delay: delays[host] ?? DEFAULT_DELAY_MS, last: 0 });
    const state = hosts.get(host);

    let error;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) await sleep(backoffMs * (attempt - 1));
      await sleep(Math.max(0, state.last + state.delay - Date.now()));

      try {
        const response = await fetchImpl(url, {
          headers: { 'user-agent': USER_AGENT },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 204) return null;
        if (response.ok) return await read(response);
        error = new HttpError(response.status, url);
      } catch (cause) {
        error = cause;
      } finally {
        state.last = Date.now();
      }

      if (error.status === 429) state.delay = Math.min(state.delay * 1.5, MAX_DELAY_MS);
      else if (error.status >= 400 && error.status < 500) throw error;
    }
    throw error;
  }

  return {
    json: (url) => request(url, (response) => response.json()),
    text: (url) => request(url, (response) => response.text()),
  };
}
