import { fold } from './words.js';

const DAY_MS = 86_400_000;

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const wholeMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const longDay = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const localNow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' });

export const formatCount = (value) => number.format(value);
export const formatMoney = (value) => (value ? money.format(value) : null);
export const formatWholeMoney = (value) => (value ? wholeMoney.format(value) : null);
export const plural = (count, one, many) => `${formatCount(count)} ${count === 1 ? one : many}`;

export const nowInSaoPaulo = (date = new Date()) => localNow.format(date).replace(' ', 'T');

// Dates arrive as Brasília time without an offset; reading all of them as UTC keeps differences correct.
const toUtc = (local) => Date.parse(`${local.length === 10 ? `${local}T00:00:00` : local}Z`);

export const hoursBetween = (from, to) => (toUtc(to) - toUtc(from)) / 3_600_000;
export const daysBetween = (from, to) => Math.round((toUtc(to.slice(0, 10)) - toUtc(from.slice(0, 10))) / DAY_MS);

export function formatDay(local, now) {
  const text = longDay.format(toUtc(local.slice(0, 10)));
  const year = local.slice(0, 4) === now.slice(0, 4) || daysBetween(now, local) < 60 ? '' : ` de ${local.slice(0, 4)}`;
  return text + year;
}

export function formatDateTime(local) {
  if (!local) return null;
  const [year, month, day] = local.slice(0, 10).split('-');
  return `${day}/${month}/${year} às ${local.slice(11, 16)}`;
}

export function formatRemaining(now, closesAt) {
  const hours = hoursBetween(now, closesAt);
  if (hours < 1) return 'menos de 1 h';
  if (hours < 24) return `em ${Math.floor(hours)} h`;
  return `em ${plural(daysBetween(now, closesAt), 'dia', 'dias')}`;
}

export function relativeDay(local, now) {
  const days = daysBetween(now, local);
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  return null;
}

const LOWERCASE_WORDS = new Set(['a', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'para']);

const titleCase = (text) =>
  text.toLowerCase().replace(/[\p{L}\p{N}]+/gu, (word, index) =>
    index && LOWERCASE_WORDS.has(word) ? word : word[0].toUpperCase() + word.slice(1));

export const formatCity = (city) => (city === city.toUpperCase() ? titleCase(city) : city);

export function formatOrg({ org, city }) {
  const name = titleCase(org).replace(/^Municipio\b/, 'Município');
  return fold(name) === fold(`Municipio de ${city}`) ? `Município de ${city}` : `${city}, ${name}`;
}
