import { el, icon } from './dom.js';
import {
  daysBetween, formatCity, formatCount, formatDateTime, formatDay, formatMoney, formatOrg, formatRemaining, formatWholeMoney,
  hoursBetween, nowInSaoPaulo, plural, relativeDay,
} from './format.js';
import { createPackage } from './package.js';
import { renderImportView } from './import-view.js';
import { defaultCategories, loadCategories, loadMarks, parseCategories, saveCategories, saveMarks } from './store.js';
import { createIndex, matchCategory, splitHighlights, toStems } from './words.js';
import { renderWordsView } from './words-view.js';

const PAGE_SIZE = 80;
const ITEMS_PREVIEW = 15;
const URGENT_DAYS = 2;
const STALE_HOURS = 30;
const MODALITIES = {
  'pregao-eletronico': 'Pregão eletrônico',
  'pregao-presencial': 'Pregão presencial',
  'dispensa-eletronica': 'Dispensa eletrônica',
};

const OPEN_LABELS = { PNCP: 'Abrir no PNCP', BLL: 'Abrir na BLL', BNC: 'Abrir na BNC' };

const $ = (selector) => document.querySelector(selector);
const filters = $('#filters');

const state = {
  tenders: [],
  items: {},
  index: null,
  matches: [],
  categories: loadCategories(),
  marks: loadMarks(),
  view: 'mine',
  limit: PAGE_SIZE,
  now: nowInSaoPaulo(),
  firstRun: null,
};

const segmentsOf = (tender) => [tender.object ?? '', ...(state.items[tender.id] ?? []).map(([description]) => description)];
const markOf = (tender) => {
  const id = [tender.id, ...(tender.aliases ?? [])].find((key) => state.marks.has(key));
  return state.marks.get(id) ?? null;
};
const isStarred = (tender) => markOf(tender) === 'star';
const isHidden = (tender) => markOf(tender) === 'hide';
const hasSource = (tender, name) => tender.sources.some((source) => source.name === name);
const isFresh = (tender) => tender.firstSeenAt > state.firstRun && hoursBetween(tender.firstSeenAt, state.now) <= 24;
const isUrgent = (tender) => daysBetween(state.now, tender.closesAt) <= URGENT_DAYS;

function computeMatches() {
  state.matches = state.categories.map((category) => matchCategory(state.index, category));
}

function matchFor(position) {
  if (typeof state.view === 'number') return state.matches[state.view].get(position);
  const found = state.matches.map((matches) => matches.get(position)).filter(Boolean);
  if (!found.length) return undefined;
  return {
    terms: new Set(found.flatMap((match) => [...match.terms])),
    segments: new Set(found.flatMap((match) => [...match.segments])),
  };
}

const hasReadableItems = (tender) => {
  const items = state.items[tender.id];
  return items ? items.length > 0 : hasSource(tender, 'PNCP');
};

function inView(tender, position, view = state.view) {
  if (view === 'starred') return isStarred(tender);
  if (view === 'hidden') return isHidden(tender);
  if (isHidden(tender)) return false;
  if (view === 'all') return true;
  const isMine = state.matches.some((matches) => matches.has(position));
  if (view === 'mine') return isMine;
  if (view === 'check') return !isMine && !hasReadableItems(tender);
  return state.matches[view].has(position);
}

const countView = (view) => state.tenders.filter((tender, position) => inView(tender, position, view)).length;

function filteredResults() {
  const { text, modality, city, days, from, to, source, fresh } = Object.fromEntries(new FormData(filters));
  const words = toStems(text);
  return state.tenders.flatMap((tender, position) => {
    if (!inView(tender, position)) return [];
    if (modality && tender.modality !== modality) return [];
    if (city && tender.city !== city) return [];
    if (days === 'range') {
      const day = tender.closesAt.slice(0, 10);
      if ((from && day < from) || (to && day > to)) return [];
    } else if (days && daysBetween(state.now, tender.closesAt) > Number(days)) return [];
    if (source && (source === 'outside' ? hasSource(tender, 'PNCP') : !hasSource(tender, source))) return [];
    if (fresh && !isFresh(tender)) return [];
    if (words.length) {
      tender.searchText ??= ` ${toStems(`${tender.org} ${tender.city} ${tender.number}`).join(' ')} ${state.index.segments[position].join(' ')}`;
      if (!words.every((word) => tender.searchText.includes(` ${word}`))) return [];
    }
    return [{ tender, match: matchFor(position) }];
  });
}

const highlighted = (text, terms) =>
  splitHighlights(text, terms).map((part) => (part.highlight ? el('mark', {}, part.text) : part.text));

function renderRail() {
  const link = (view, label) =>
    el('button', { type: 'button', 'aria-current': state.view === view && 'true', onclick: () => openView(view) },
      label, el('span', { class: 'count' }, state.index ? formatCount(countView(view)) : ''));

  $('#categories').replaceChildren(
    link('mine', 'Todas as minhas'),
    ...state.categories.map((category, position) => link(position, category.name)),
    link('check', 'Conferir à mão'),
    link('all', 'Tudo em São Paulo'),
  );
  $('#marks').replaceChildren(link('starred', 'Interessantes'), link('hidden', 'Descartados'));
  $('#edit-words').toggleAttribute('aria-current', state.view === 'words');
  $('#open-import').toggleAttribute('aria-current', state.view === 'import');
}

function setMark(tender, mark) {
  const previous = markOf(tender);
  const apply = (value) => {
    for (const alias of tender.aliases ?? []) state.marks.delete(alias);
    if (value) state.marks.set(tender.id, value);
    else state.marks.delete(tender.id);
    if (!saveMarks(state.marks)) showToast('O navegador não deixou salvar esta marcação.');
    renderRail();
    renderResults();
  };
  apply(previous === mark ? null : mark);
  if (mark === 'hide' && previous !== 'hide') showToast('Processo descartado.', 'Desfazer', () => apply(previous));
}

function renderItems(tender, match) {
  const items = state.items[tender.id];
  if (!items?.length) {
    const pending = !items && hasSource(tender, 'PNCP');
    return el('p', { class: 'meta' }, pending
      ? 'Os itens ainda não foram lidos. Eles entram em uma das próximas coletas.'
      : 'Os itens só estão disponíveis no edital ou no portal de origem.');
  }

  const found = new Set([...(match?.segments ?? [])].map((segment) => segment - 1));
  const ordered = items.map((item, position) => ({ item, found: found.has(position) })).sort((a, b) => b.found - a.found);
  const body = el('tbody');
  const fill = (count) => body.replaceChildren(...ordered.slice(0, count).map(({ item, found: isFound }) => {
    const [description, quantity, unit, unitValue] = item;
    return el('tr', {},
      el('td', {}, isFound ? highlighted(description, [...match.terms]) : description),
      el('td', { class: 'num' }, `${quantity == null ? '' : formatCount(quantity)} ${unit ?? ''}`.trim()),
      el('td', { class: 'num' }, formatMoney(unitValue) ?? 'Não informado'));
  }));
  fill(ITEMS_PREVIEW);

  const showAll = items.length > ITEMS_PREVIEW && el('button', {
    type: 'button',
    class: 'quiet',
    onclick: (event) => { fill(items.length); event.target.remove(); },
  }, `Mostrar os ${formatCount(items.length)} itens`);

  return el('div', { class: 'table-wrap' },
    el('table', {},
      el('caption', {}, plural(items.length, 'item', 'itens')),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Descrição'), el('th', { scope: 'col', class: 'num' }, 'Quantidade'), el('th', { scope: 'col', class: 'num' }, 'Valor unitário'))),
      body),
    showAll);
}

function selectionFor(tender) {
  const position = state.tenders.indexOf(tender);
  const found = state.matches.map((matches) => matches.get(position));
  return {
    tender,
    categories: state.categories.filter((_, i) => found[i]).map(({ name }) => name),
    items: state.items[tender.id] ?? [],
    matched: new Set(found.flatMap((match) => [...(match?.segments ?? [])]).map((segment) => segment - 1)),
  };
}

let isDownloading = false;

async function download(tenders, button) {
  if (isDownloading) {
    showToast('Já existe um download em andamento.');
    return;
  }
  isDownloading = true;
  const label = button.textContent;
  button.disabled = true;
  try {
    const { blob, files, incomplete } = await createPackage(tenders.map(selectionFor), (current, total) => {
      button.textContent = total === 1 ? 'Baixando…' : `Baixando ${current} de ${total}…`;
    });
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: `pregoes-${nowInSaoPaulo().slice(0, 10)}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    const pending = incomplete ? ` Em ${plural(incomplete, 'processo', 'processos')}, baixe pelo link que está na pasta.` : '';
    showToast(`Zip pronto com ${plural(files, 'arquivo', 'arquivos')}.${pending}`);
  } catch (error) {
    console.error(error);
    showToast('Não foi possível montar o zip. Tente de novo.');
  } finally {
    isDownloading = false;
    button.disabled = false;
    button.textContent = label;
  }
}

function openLabel(sources, position) {
  const { name } = sources[position];
  const repeated = sources.slice(0, position).filter((source) => source.name === name).length;
  return (OPEN_LABELS[name] ?? 'Abrir no sistema de origem') + (repeated ? ` (${repeated + 1})` : '');
}

function renderDetails(tender, match) {
  const facts = [
    ['Órgão', tender.org],
    ['Unidade', tender.unit],
    ['Número', tender.number],
    ['Publicado em', formatDateTime(tender.publishedAt)],
    ['Propostas a partir de', formatDateTime(tender.opensAt)],
    ['Propostas até', formatDateTime(tender.closesAt)],
    ['Valor estimado', formatMoney(tender.value)],
    ['Sistema', tender.platform],
  ].filter(([, value]) => value);

  return el('div', { class: 'details' },
    el('p', {}, tender.object ? highlighted(tender.object, [...(match?.terms ?? [])]) : 'O portal não informou o objeto.'),
    el('dl', { class: 'facts' }, facts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
    el('div', { class: 'links' }, tender.sources.map((source, position) =>
      el('a', { class: position ? 'quiet bordered' : 'button', href: source.url, target: '_blank', rel: 'noopener' },
        openLabel(tender.sources, position), position === 0 && icon('external'))),
      el('button', { type: 'button', class: 'quiet bordered', onclick: (event) => download([tender], event.currentTarget) }, 'Baixar edital (.zip)')),
    renderItems(tender, match));
}

function foundInItems(tender, match) {
  const positions = [...(match?.segments ?? [])].filter((segment) => segment > 0);
  if (!positions.length || match.segments.has(0)) return null;
  const [description] = state.items[tender.id][positions[0] - 1];
  return el('p', { class: 'found clamp' }, `${plural(positions.length, 'item encontrado', 'itens encontrados')}: `, highlighted(description, [...match.terms]));
}

function renderTender({ tender, match }) {
  const title = el('button', { type: 'button', class: 'title', 'aria-expanded': 'false' },
    icon('chevron'),
    el('span', { class: 'clamp' }, tender.object ? highlighted(tender.object, [...(match?.terms ?? [])]) : 'Objeto não informado'));
  const article = el('article', { class: 'tender', 'data-id': tender.id },
    el('div', { class: 'row' },
      el('div', { class: 'time' }, tender.closesAt.slice(11, 16), el('small', {}, formatRemaining(state.now, tender.closesAt))),
      el('div', {},
        title,
        el('div', { class: 'about' },
          el('p', { class: 'meta' },
            isFresh(tender) && el('span', { class: 'tag' }, 'Novo'),
            !hasSource(tender, 'PNCP') && el('span', { class: 'tag outline' }, `Só na ${tender.platform}`),
            formatOrg(tender)),
          el('p', { class: 'meta' }, `${MODALITIES[tender.modality]} ${tender.number}`),
          foundInItems(tender, match))),
      el('div', { class: 'value' }, formatWholeMoney(tender.value) ?? '', el('small', {}, tender.value ? 'estimado' : 'Sem valor informado')),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'icon-button', 'aria-pressed': String(isStarred(tender)), 'aria-label': 'Interessante', title: 'Marcar como interessante', onclick: () => setMark(tender, 'star') }, icon('star', 'star')),
        el('button', { type: 'button', class: 'icon-button', 'aria-pressed': String(isHidden(tender)), 'aria-label': 'Descartar', title: isHidden(tender) ? 'Devolver à lista' : 'Descartar', onclick: () => setMark(tender, 'hide') }, icon('hide')))));

  title.addEventListener('click', () => {
    const open = title.getAttribute('aria-expanded') === 'true';
    title.setAttribute('aria-expanded', String(!open));
    if (open) article.querySelector('.details').remove();
    else article.append(renderDetails(tender, match));
  });
  return article;
}

function renderEmpty() {
  if (state.view === 'starred') return ['Nenhum processo marcado', 'Use a estrela ao lado de um processo para guardá-lo aqui.'];
  if (state.view === 'check' && !hasFilters()) return ['Nada para conferir', 'Todos os processos abertos tiveram os itens lidos ou já estão nas suas categorias.'];
  if (state.view === 'hidden') return ['Nenhum processo descartado', 'O que você descartar sai das outras listas e fica aqui.'];
  if (hasFilters()) return ['Nenhum processo com esses filtros', 'Limpe os filtros ou tente outra busca.'];
  return ['Nenhum processo aberto com essas palavras', 'Inclua outras palavras na categoria ou volte depois da próxima atualização.'];
}

const hasFilters = () => [...new FormData(filters).values()].some(Boolean);

function renderResults() {
  const results = filteredResults();
  const titles = { mine: 'Todas as minhas', check: 'Conferir à mão', all: 'Tudo em São Paulo', starred: 'Interessantes', hidden: 'Descartados' };
  const label = titles[state.view] ?? state.categories[state.view].name;
  $('#list-title').textContent = `${label}: ${plural(results.length, 'processo', 'processos')}`;
  $('#clear-filters').hidden = !hasFilters();
  $('#list-help').hidden = state.view !== 'check';
  $('#download-all').hidden = state.view !== 'starred' || !results.length;

  const focused = document.activeElement?.closest?.('.tender')?.dataset.id;
  const focusedLabel = document.activeElement?.getAttribute('aria-label');
  const opened = new Set([...document.querySelectorAll('.title[aria-expanded="true"]')].map((title) => title.closest('.tender').dataset.id));

  const days = Map.groupBy(results.slice(0, state.limit), ({ tender }) => tender.closesAt.slice(0, 10));
  const totals = Map.groupBy(results, ({ tender }) => tender.closesAt.slice(0, 10));
  const sections = [...days].map(([day, entries]) => {
    const relative = relativeDay(day, state.now);
    return el('section', { class: `day ${isUrgent(entries[0].tender) ? 'urgent' : ''}` },
      el('div', { class: 'day-head' }, el('h3', {},
        relative && el('strong', {}, relative), formatDay(day, state.now),
        el('span', {}, ` ${plural(totals.get(day).length, 'processo', 'processos')}`))),
      el('div', {}, entries.map(renderTender)));
  });

  if (!results.length) {
    const [title, help] = renderEmpty();
    sections.push(el('div', { class: 'empty' }, el('h3', {}, title), el('p', {}, help)));
  }
  if (results.length > state.limit) {
    sections.push(el('div', { class: 'more' }, el('button', {
      type: 'button',
      class: 'quiet bordered',
      onclick: () => { state.limit += PAGE_SIZE; renderResults(); },
    }, `Mostrar mais ${Math.min(PAGE_SIZE, results.length - state.limit)}`)));
  }

  $('#results').replaceChildren(...sections);
  $('#results').setAttribute('aria-busy', 'false');
  for (const article of document.querySelectorAll('.tender')) {
    if (opened.has(article.dataset.id)) article.querySelector('.title').click();
    if (article.dataset.id === focused && focusedLabel) article.querySelector(`[aria-label="${focusedLabel}"]`)?.focus();
  }
}

function updateCategories(categories, focusId) {
  state.categories = categories;
  if (!saveCategories(categories)) showToast('O navegador não deixou salvar suas palavras.');
  computeMatches();
  renderRail();
  renderWords();
  if (focusId) document.getElementById(focusId)?.focus();
}

function replaceCategories(categories, message) {
  const previous = state.categories;
  updateCategories(categories);
  showToast(message, 'Desfazer', () => updateCategories(previous));
}

function renderWords() {
  renderWordsView($('#words-view'), {
    categories: state.categories,
    countMatches: (position) => countView(position),
    onClose: () => openView('mine'),
    onChange: (next, focusId) => {
      if (next.length < state.categories.length) replaceCategories(next, 'Categoria excluída.');
      else updateCategories(next, focusId);
    },
    onReset: () => replaceCategories(defaultCategories(), 'Lista inicial restaurada.'),
    onExport: async () => {
      const text = JSON.stringify(state.categories);
      try {
        await navigator.clipboard.writeText(text);
        showToast('Palavras copiadas.');
      } catch {
        const field = $('#import');
        field.value = text;
        field.select();
        showToast('Copie o texto selecionado no campo.');
      }
    },
    onImport: (text) => {
      let categories = null;
      try {
        categories = parseCategories(JSON.parse(text));
      } catch {}
      if (categories) replaceCategories(categories, 'Palavras atualizadas.');
      else showToast('O texto colado não é uma lista de palavras deste site.');
    },
  });
}

function openView(view) {
  state.view = view;
  state.limit = PAGE_SIZE;
  $('#list-view').hidden = view === 'words' || view === 'import';
  $('#words-view').hidden = view !== 'words';
  $('#import-view').hidden = view !== 'import';
  renderRail();
  if (view === 'words') renderWords();
  else if (view === 'import') renderImportView($('#import-view'));
  else renderResults();
  scrollTo(0, 0);
}

let toastTimer;
function showToast(message, action, onAction) {
  const toast = $('#toast');
  const close = () => { toast.hidden = true; };
  toast.replaceChildren(message, action ? el('button', { type: 'button', onclick: () => { close(); onAction(); } }, action) : '');
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(close, 7000);
}

function renderStatus(meta) {
  $('#updated').textContent = `Atualizado em ${formatDateTime(meta.updatedAt)}`;
  const notices = [];
  if (hoursBetween(meta.updatedAt, state.now) > STALE_HOURS) notices.push('A última coleta tem mais de um dia. Processos recentes podem não aparecer.');
  const warnings = meta.runs?.[0]?.warnings ?? [];
  const sourcesWith = (...codes) => [...new Set(warnings.filter((warning) => codes.includes(warning.code)).map((warning) => warning.source))].join(', ');
  const failed = sourcesWith('source-failed', 'incomplete-listing');
  const gaps = sourcesWith('possible-gap');
  if (failed) notices.push(`A última coleta não conseguiu ler tudo em: ${failed}. Os dados anteriores foram mantidos.`);
  if (gaps) notices.push(`Alguns processos podem ter passado sem registro em: ${gaps}.`);
  $('#warnings').replaceChildren(...notices.map((notice) => el('p', { class: 'notice' }, notice)));
}

async function load() {
  const read = async (name) => {
    const response = await fetch(`data/${name}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };
  const [tenders, items, meta] = await Promise.all(['tenders', 'items', 'meta'].map(read));

  state.items = items;
  state.firstRun = tenders.reduce((first, tender) => (tender.firstSeenAt < first ? tender.firstSeenAt : first), '9');
  state.tenders = tenders
    .filter((tender) => tender.closesAt > state.now)
    .map((tender) => ({ ...tender, city: formatCity(tender.city) }));
  state.index = createIndex(state.tenders.map(segmentsOf));
  computeMatches();

  const cities = [...new Set(state.tenders.map((tender) => tender.city))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  filters.elements.city.append(...cities.map((city) => el('option', { value: city }, city)));
  renderStatus(meta);
}

function syncDateRange(changed) {
  const { days, from, to } = filters.elements;
  const choosing = days.value === 'range';
  $('#date-range').hidden = !choosing;
  for (const input of [from, to]) {
    input.disabled = !choosing;
    input.min = state.now.slice(0, 10);
  }
  if (changed === from && from.value && (!to.value || to.value < from.value)) to.value = from.value;
  if (changed === to && to.value && from.value > to.value) from.value = to.value;
}

let filterTimer;
filters.addEventListener('change', (event) => syncDateRange(event.target));
filters.addEventListener('input', () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    state.limit = PAGE_SIZE;
    if (state.index) renderResults();
  }, 150);
});
filters.addEventListener('submit', (event) => event.preventDefault());
filters.addEventListener('reset', () => setTimeout(() => {
  syncDateRange();
  renderResults();
}));
$('#download-all').addEventListener('click', (event) => download(filteredResults().map(({ tender }) => tender), event.currentTarget));
$('#edit-words').addEventListener('click', () => state.index && openView('words'));
$('#open-import').addEventListener('click', () => state.index && openView('import'));

renderRail();
$('#results').replaceChildren(...Array.from({ length: 6 }, () => el('div', { class: 'skeleton' })));
try {
  await load();
  openView('mine');
} catch (error) {
  console.error(error);
  $('#list-title').textContent = 'Não foi possível carregar os processos';
  filters.hidden = true;
  $('#results').setAttribute('aria-busy', 'false');
  $('#results').replaceChildren(el('div', { class: 'empty' },
    el('p', {}, 'Os dados da coleta ainda não estão disponíveis ou a conexão falhou.'),
    el('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Tentar de novo')));
}
