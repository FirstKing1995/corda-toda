const passe = new URLSearchParams(location.hash.slice(1)).get('brasa') || '';
// A chave sai do endereço para não ficar no histórico nem em captura de tela.
if (location.hash) history.replaceState(null, '', location.pathname);
if (passe) { document.getElementById('com').hidden = false; document.getElementById('sem').hidden = true; }
document.getElementById('copiar').onclick = async () => {
  let ok = false;
  try { await navigator.clipboard.writeText(passe); ok = true; } catch {
    const t = document.createElement('textarea'); t.value = passe; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  document.getElementById('aviso').textContent = ok ? 'Copiada. Agora abra o jogo.' : 'O navegador não deixou copiar. Tente abrir esta página em outro navegador.';
};
