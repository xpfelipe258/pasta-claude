'use strict';
// Configuração comum de destino, com preferências separadas no servidor para cada módulo/obra/usuário.
// agora = true: "definir o envio agora" — confere o destino no Redmine e devolve, sem salvar.
async function redmineConfiguracao({ chamar, titulo, padroes, legado = {}, agora = false }) {
  const dlg = document.createElement('dialog'); dlg.className = 'sol-dlg rdo-redmine-dialog';
  dlg.style.cssText = 'width:min(820px,94vw);max-width:94vw';
  dlg.innerHTML = `<form class="sol-dlg-f"><h3>${esc(titulo)}</h3>
    <div class="campos sol-dlg-g"><label>Projeto<select name="projeto_raiz_id" required><option value="">Carregando projetos…</option></select></label>
      <label>Subprojeto<select name="subprojeto"><option value="">Usar o próprio projeto</option></select></label>
      <p data-rme-destino class="nota" style="grid-column:1/-1"></p>
      <label>Tipo<select name="tracker_id" required></select></label><label>Situação<select name="status_id" required></select></label>
      <label>Prioridade<select name="priority_id" required></select></label><label>Responsável<select name="responsavel" required></select></label>
      <label>Prazo padrão em dias<input type="number" name="prazo" min="0" max="365" required></label>
      <label style="grid-column:1/-1">Título da tarefa<input name="assunto" maxlength="255" required></label>
      <label style="grid-column:1/-1">Descrição<textarea name="descricao" rows="3" maxlength="4000" required></textarea></label></div>
    <p class="nota">${esc(padroes.ajuda)} ${agora ? 'Vale só para este envio: nada fica salvo.' : 'Configuração salva para seu usuário nesta obra.'} O PDF será anexado no envio.</p>
    <p data-rme-status role="status">Carregando configuração…</p>
    <div class="sol-acoes acoes"><button class="btn" type="button" data-rme-cancelar>Cancelar</button><button class="btn primario" type="submit" disabled>${agora ? 'Usar este destino e enviar' : 'Salvar configuração'}</button></div></form>`;
  document.body.appendChild(dlg); dlg.showModal();
  const form = dlg.querySelector('form'), salvar = form.querySelector('[type="submit"]'), status = form.querySelector('[data-rme-status]');
  let projetos = [], config = null, versao = 0, destinoCarregado = 0, resposta = null, salvando = false;
  const fim = new Promise(resolve => dlg.addEventListener('close', () => { versao++; dlg.remove(); resolve(resposta); }, { once: true }));
  const g = n => form.elements[n];
  const destino = () => Number(g('subprojeto').value || g('projeto_raiz_id').value);
  const habilitarSeletores = b => ['projeto_raiz_id','subprojeto','tracker_id','status_id','priority_id','responsavel'].forEach(k => { g(k).disabled = !b; });
  const opcoes = async (restaurar = false) => {
    const v = ++versao, pid = destino(); destinoCarregado = 0; salvar.disabled = true;
    for (const k of ['tracker_id','status_id','priority_id','responsavel']) { g(k).replaceChildren(new Option('Selecione…', '')); }
    const p = projetos.find(p => p.id === pid); form.querySelector('[data-rme-destino]').textContent = p ? 'Destino do envio: ' + p.caminho : '';
    if (!pid) { status.textContent = 'Escolha o projeto e, se necessário, o subprojeto.'; return; }
    status.textContent = 'Carregando as opções do destino selecionado…';
    try {
      const d = await chamar('opcoes', { projeto_id: pid }); if (v !== versao || !dlg.open) return;
      const listas = { tracker_id:d.tipos, status_id:d.situacoes, priority_id:d.prioridades, responsavel:d.usuarios };
      for (const [k, itens] of Object.entries(listas)) {
        for (const item of itens || []) g(k).add(new Option(item.nome, item.id));
        if (restaurar && Number(config?.projeto_id) === pid) g(k).value = config[k] || '';
      }
      if (Object.values(listas).some(x => !Array.isArray(x) || !x.length)) throw new Error('O destino não retornou todas as opções obrigatórias ou responsáveis. Confira as permissões no Redmine.');
      destinoCarregado = pid; salvar.disabled = false; status.textContent = '';
    } catch (e) { if (v === versao && dlg.open) status.textContent = e.message; }
  };
  const filhos = (restaurar = false) => {
    const raiz = Number(g('projeto_raiz_id').value); g('subprojeto').replaceChildren(new Option('Usar o próprio projeto', ''));
    projetos.filter(p => p.raiz_id === raiz && p.id !== raiz).forEach(p => g('subprojeto').add(new Option(p.caminho, p.id)));
    if (restaurar && config?.projeto_id && Number(config.projeto_id) !== raiz) g('subprojeto').value = config.projeto_id;
    return opcoes(restaurar);
  };
  g('projeto_raiz_id').onchange = () => filhos(); g('subprojeto').onchange = () => opcoes();
  form.querySelector('[data-rme-cancelar]').onclick = () => { if (!salvando) dlg.close(); };
  dlg.addEventListener('cancel', ev => { if (salvando) ev.preventDefault(); });
  form.onsubmit = async ev => {
    ev.preventDefault(); if (salvando || salvar.disabled || destinoCarregado !== destino() || !form.reportValidity()) return;
    salvando = true; salvar.disabled = true; habilitarSeletores(false); form.querySelector('[data-rme-cancelar]').disabled = true; status.textContent = 'Salvando…';
    const dados = Object.fromEntries(new FormData(form));
    // Selects desabilitados não entram em FormData; são copiados explicitamente.
    for (const k of ['projeto_raiz_id','tracker_id','status_id','priority_id','responsavel']) dados[k] = g(k).value;
    dados.projeto_id = destino();
    try { const r = await chamar(agora ? 'validar' : 'config_salvar', dados); resposta = r.config; dlg.close(); }
    catch (e) { if (dlg.open) { status.textContent = e.message; habilitarSeletores(true); salvar.disabled = false; } }
    finally { salvando = false; if (dlg.isConnected) form.querySelector('[data-rme-cancelar]').disabled = false; }
  };
  try {
    const [r, p] = await Promise.all([chamar('config'), chamar('projetos')]); if (!dlg.open) return fim;
    projetos = p.projetos || []; config = r.config || { ...padroes, ...legado };
    const antigo = projetos.find(p => p.identificador === config.projeto_identificador || p.id === Number(config.projeto_id));
    if (!r.config && antigo) config = { ...config, projeto_id: antigo.id, projeto_raiz_id: antigo.raiz_id };
    for (const campo of ['assunto','descricao','prazo']) g(campo).value = config[campo] ?? padroes[campo] ?? '';
    g('projeto_raiz_id').replaceChildren(new Option('Escolha o projeto…', ''));
    projetos.filter(p => p.id === p.raiz_id).forEach(p => g('projeto_raiz_id').add(new Option(p.caminho, p.id)));
    if (config.projeto_raiz_id) g('projeto_raiz_id').value = config.projeto_raiz_id;
    await filhos(true);
  } catch (e) { if (dlg.open) status.textContent = e.message; }
  return fim;
}

function redmineAplicarModelo(modelo, valores) {
  return String(modelo || '').replace(/\{(data|obra|codigo|titulo|tipo)\}/g, (m, k) => String(valores[k] ?? ''));
}
