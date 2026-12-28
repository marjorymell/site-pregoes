// Runs on the BLL or BNC results page, so it cannot use anything from this site.
function exportResults() {
  const portal = { 'bllcompras.com': 'bll', 'bnccompras.com': 'bnc' }[location.hostname.replace(/^www\./, '')];
  if (!portal) {
    alert('Use este botão na página de busca da BLL ou da BNC.');
    return;
  }
  const rows = [...document.querySelectorAll('#tableProcessDataBody tr')].flatMap((row) => {
    const cells = [...row.cells].map((cell) => cell.textContent.replace(/\s+/g, ' ').trim());
    const link = row.querySelector('a[href*="ProcessView"]');
    if (cells.length < 8 || !link) return [];
    const [, org, number, modality, city, status, publishedAt, disputeAt] = cells;
    return [{ org, number, modality, city, status, publishedAt, disputeAt, url: link.href }];
  });
  const selected = rows.filter(({ city }) => /-\s*SP$/i.test(city));
  if (!selected.length) {
    alert('Nenhum processo de SP na página. Pesquise com o estado SP na busca avançada.');
    return;
  }
  const isPartial = rows.length % 100 === 0;
  if (isPartial && !confirm(`A lista tem ${rows.length} resultados e pode haver mais. Role até o fim da página antes de salvar. Salvar mesmo assim?`)) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(selected, null, 1)], { type: 'application/json' }));
  link.download = `${portal}.json`;
  link.click();
  alert(`${selected.length} processos de SP salvos em ${portal}.json.`);
}

export const bookmarkletUrl = `javascript:${encodeURIComponent(`(${exportResults})()`)}`;
