import { bookmarkletUrl } from './bookmarklet.js';
import { el } from './dom.js';

const UPLOAD_URL = 'https://github.com/marjorymell/site-pregoes/upload/main/imports';
const external = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

export function renderImportView(root) {
  root.replaceChildren(
    el('h2', {}, 'Conferir BLL e BNC'),
    el('p', { class: 'intro' }, 'A coleta automática lê os 100 processos mais recentes de cada portal. Uma vez por semana, ou se a coleta ficar parada, traga a lista completa daqui.'),
    el('section', { class: 'step' },
      el('h3', {}, 'Só na primeira vez'),
      el('p', {}, 'Arraste este botão para a barra de favoritos do navegador. Se ela não aparece, use Ctrl+Shift+B.'),
      el('a', { class: 'button', href: bookmarkletUrl, onclick: (event) => event.preventDefault() }, 'Salvar processos de SP')),
    el('section', { class: 'step' },
      el('h3', {}, 'Para trazer a lista'),
      el('ol', {},
        el('li', {}, 'Abra a busca da ', external('https://bllcompras.com/Process/ProcessSearchPublic?param1=0', 'BLL'), ' ou da ', external('https://bnccompras.com/Process/ProcessSearchPublic?param1=0', 'BNC'), '.'),
        el('li', {}, 'Na busca avançada, escolha o estado SP e a situação Recepção de propostas, e pesquise.'),
        el('li', {}, 'Role a página até o número de resultados, no rodapé, parar de crescer.'),
        el('li', {}, 'Clique em Salvar processos de SP, na barra de favoritos. O arquivo vai para Downloads.'),
        el('li', {}, 'Na ', external(UPLOAD_URL, 'página de envio do GitHub'), ', solte o arquivo e confirme em Commit changes. A coleta começa sozinha.'))));
}
