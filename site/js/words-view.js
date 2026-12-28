import { el, icon } from './dom.js';
import { plural } from './format.js';

export function renderWordsView(root, { categories, countMatches, onChange, onExport, onImport, onReset, onClose }) {
  const change = (update, focus) => {
    const next = structuredClone(categories);
    update(next);
    onChange(next, focus);
  };

  const termList = (category, position, key, title, placeholder) => {
    const id = `${key}-${position}`;
    const add = (event) => {
      event.preventDefault();
      const input = event.target.elements.term;
      const terms = input.value.split(',').map((term) => term.trim().toLowerCase()).filter(Boolean);
      if (terms.length) change((next) => { next[position][key] = [...new Set([...category[key], ...terms])]; }, id);
    };
    return el('div', { class: `terms ${key === 'exclude' ? 'excluded' : ''}` },
      el('h4', {}, title),
      category[key].length > 0 && el('ul', {}, category[key].map((term) => el('li', { class: 'term' }, term,
        el('button', {
          type: 'button',
          'aria-label': `Remover ${term}`,
          onclick: () => change((next) => { next[position][key] = category[key].filter((other) => other !== term); }, id),
        }, icon('hide'))))),
      el('form', { onsubmit: add },
        el('input', { name: 'term', id, 'aria-label': `${title} em ${category.name}`, placeholder, autocomplete: 'off' }),
        el('button', { class: 'quiet bordered' }, 'Adicionar')));
  };

  const importField = el('textarea', { id: 'import', 'aria-label': 'Palavras copiadas de outro aparelho', placeholder: 'Cole aqui o texto copiado no outro aparelho' });

  root.replaceChildren(
    el('div', { class: 'words-head' },
      el('div', {},
        el('h2', {}, 'Minhas palavras'),
        el('p', {}, 'Um processo entra na categoria quando o objeto ou algum item tem uma das palavras. Singular, plural e acentos não fazem diferença.')),
      el('button', { type: 'button', class: 'button', onclick: onClose }, 'Ver processos')),
    ...categories.map((category, position) => el('section', { class: 'category', 'aria-label': category.name },
      el('div', { class: 'category-name' },
        el('input', {
          id: `name-${position}`,
          value: category.name,
          'aria-label': 'Nome da categoria',
          onchange: (event) => {
            const name = event.target.value.trim();
            if (name) change((next) => { next[position].name = name; });
            else event.target.value = category.name;
          },
        }),
        el('span', { class: 'meta' }, plural(countMatches(position), 'processo aberto', 'processos abertos')),
        el('button', { type: 'button', class: 'quiet', onclick: () => change((next) => next.splice(position, 1)) }, 'Excluir categoria')),
      el('div', {},
        termList(category, position, 'include', 'Buscar', 'Ex.: projetor'),
        termList(category, position, 'exclude', 'Ignorar quando tiver', 'Ex.: locação')))),
    el('div', { class: 'words-foot' },
      el('div', {}, el('button', {
        type: 'button',
        class: 'quiet bordered',
        onclick: () => change((next) => next.push({ name: 'Nova categoria', include: [], exclude: [] }), `name-${categories.length}`),
      }, 'Criar categoria')),
      el('div', { class: 'transfer' },
        el('h3', {}, 'Usar em outro aparelho'),
        el('p', {}, 'As palavras ficam salvas só neste navegador. Copie aqui e cole no outro aparelho, ou guarde o texto como cópia de segurança.'),
        importField,
        el('div', { class: 'buttons' },
          el('button', { type: 'button', class: 'quiet bordered', onclick: onExport }, 'Copiar minhas palavras'),
          el('button', { type: 'button', class: 'quiet bordered', onclick: () => onImport(importField.value) }, 'Usar o texto colado'),
          el('button', { type: 'button', class: 'quiet', onclick: onReset }, 'Voltar à lista inicial')))));
}
