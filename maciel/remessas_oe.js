// Suprimentos › Remessas em aberto: tarefas abertas no projeto "ORDEM DE EMBARQUE - 198" do Redmine e o PDF de cada uma.
// Tarefa nova = alerta na tela "Tarefas a fazer" para os usuários escolhidos (padrão: Marcos e Felipe), com o PDF aberto no sistema.
const RAO = { dados: null, carregando: false, avisados: new Set(), primeira: true };

async function raoCarregar(forcar) {
  if (RAO.carregando) return RAO.dados;
  RAO.carregando = true;
  try {
    const r = await fetch('remessas_oe.php?acao=dados' + (forcar ? '&forcar=1' : ''), { cache: 'no-store' });
    if (r.status === 403 || r.status === 401) { RAO.dados = { sem: true, tarefas: [], alertas: [] }; return RAO.dados; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Falha ao ler as remessas (' + r.status + ').');
    const antes = new Set((RAO.dados && RAO.dados.alertas) || []);
    RAO.dados = j;
    const novos = (j.alertas || []).filter(id => !antes.has(id) && !RAO.avisados.has(id));
    if (novos.length && !RAO.primeira) {
      const t = (j.tarefas || []).find(x => x.id === novos[0]);
      if (t && typeof toast === 'function') toast(`📦 Nova Ordem de Embarque: #${t.id} — ${t.assunto}. Veja em Tarefas a fazer.`);
    }
    novos.forEach(id => RAO.avisados.add(id));
    RAO.primeira = false;
    raoAtualizarMenu();
    if (typeof abaAtual !== 'undefined') {
      if (abaAtual === 'estoe') renderRemessasOE();
      else if (abaAtual === 'tarefas' && typeof renderTarefas === 'function' && (novos.length || antes.size !== (j.alertas || []).length)) renderTarefas();
    }
    return j;
  } catch (e) { if (RAO.dados) RAO.dados.erroRede = e.message; return RAO.dados; }
  finally { RAO.carregando = false; }
}

function raoAtualizarMenu() {
  const el = document.getElementById('raoCont'); if (!el) return;
  const d = RAO.dados, n = d && !d.sem ? (d.tarefas || []).length : 0, a = d ? (d.alertas || []).length : 0;
  el.hidden = !n; el.textContent = a ? `${a} nova${a > 1 ? 's' : ''}` : String(n);
  el.classList.toggle('alerta', !!a);
}

const raoPdfUrl = (t, p, baixar) => `remessas_oe.php?acao=pdf&tarefa=${t}&anexo=${p}${baixar ? '&baixar=1' : ''}`;
const raoTam = b => b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const raoQuando = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}` : '—';
function raoPdfBotoes(t) {
  if (!t.pdfs || !t.pdfs.length) return '<span class="nota">sem PDF anexado</span>';
  return t.pdfs.map(p => `<button type="button" class="btn rao-pdf" data-rao-pdf="${t.id}:${p.id}" title="${esc(p.nome)} · ${raoTam(p.tam)}">📄 ${esc(p.nome)}</button>`).join(' ');
}

/** Alerta na tela Tarefas a fazer (chamado por tfAlertasHtml). */
function raoAlertaTarefasHtml() {
  const d = RAO.dados;
  if (!d || !d.alertas || !d.alertas.length) return '';
  const l = d.alertas.map(id => (d.tarefas || []).find(t => t.id === id)).filter(Boolean);
  if (!l.length) return '';
  return `<div class="tf-alertas rao-alerta"><div class="tf-alerta-tit">📦 ${l.length === 1 ? 'Nova Ordem de Embarque aberta no Redmine' : l.length + ' novas Ordens de Embarque abertas no Redmine'} · ${esc(d.projeto || '')}</div><ul>` +
    l.slice(0, 8).map(t => `<li><span class="farol f-amarelo">NOVA</span> <a href="${esc(d.redmine)}/issues/${t.id}" target="_blank" rel="noopener" class="tf-cod">#${t.id}</a> <b>${esc(t.assunto)}</b>
      <span class="nota">· aberta em ${raoQuando(t.criada)}${t.autor ? ' por ' + esc(t.autor) : ''}</span>
      <div class="rao-alerta-acoes">${raoPdfBotoes(t)} <button type="button" class="btn" data-rao-visto="${t.id}">Marcar como vista</button></div></li>`).join('') +
    (l.length > 8 ? `<li class="nota">…e mais ${l.length - 8}.</li>` : '') +
    `</ul><button type="button" class="btn" data-rao-ir>Abrir Suprimentos › Remessas em aberto</button></div>`;
}

function renderRemessasOE() {
  const box = document.getElementById('raoCorpo'); if (!box) return;
  const d = RAO.dados;
  if (!d) { box.innerHTML = '<p class="nota">Lendo as Ordens de Embarque do Redmine…</p>'; raoCarregar(); return; }
  if (d.sem) { box.innerHTML = '<p class="nota">Você não tem acesso a esta lista.</p>'; return; }
  const novas = new Set(d.alertas || []), l = d.tarefas || [];
  box.innerHTML = `<div class="rao-topo"><div><h2>Remessas em aberto · Ordem de Embarque</h2>
      <p class="nota">Tarefas abertas no projeto <b>${esc(d.projeto || '')}</b> do Redmine, com o PDF lançado em cada uma. ${l.length} em aberto · atualizado ${d.em ? 'às ' + esc(d.em.slice(11, 16)) + ' de ' + esc(raoQuando(d.em).slice(0, 10)) : '—'} (o sistema confere sozinho a cada 2 minutos).</p></div>
      <button type="button" class="btn" data-rao-atualizar>Atualizar agora</button></div>
    ${d.erro ? `<p class="sol-aviso erro">Não foi possível ler o Redmine agora: ${esc(d.erro)}${l.length ? ' Mostrando a última lista lida.' : ''}</p>` : ''}
    <div class="tabela-rolagem"><table class="rao-tab" data-sem-limite data-sem-ferramentas><thead><tr><th>Tarefa</th><th>Remessa</th><th>Aberta em</th><th>Aberta por</th><th>Situação</th><th>PDF</th></tr></thead><tbody>
    ${l.length ? l.map(t => `<tr class="${novas.has(t.id) ? 'rao-nova' : ''}"><td><a href="${esc(d.redmine)}/issues/${t.id}" target="_blank" rel="noopener">#${t.id}</a></td>
      <td>${novas.has(t.id) ? '<span class="farol f-amarelo">NOVA</span> ' : ''}<b>${esc(t.assunto)}</b>${t.responsavel ? `<div class="nota">Responsável: ${esc(t.responsavel)}</div>` : ''}</td>
      <td>${raoQuando(t.criada)}</td><td>${esc(t.autor || '—')}</td><td>${esc(t.situacao || '—')}</td><td>${raoPdfBotoes(t)}</td></tr>`).join('')
      : `<tr><td colspan="6" class="nota">${d.erro ? 'Sem dados.' : 'Nenhuma Ordem de Embarque em aberto no Redmine.'}</td></tr>`}
    </tbody></table></div>
    ${d.config ? raoConfigHtml(d.config) : ''}`;
}

function raoConfigHtml(c) {
  return `<details class="rao-cfg"><summary>Configurar (administrador da obra)</summary>
    <label>Projeto do Redmine<input id="raoCfgProj" value="${esc(c.projeto)}" maxlength="120"></label>
    <p class="nota">Quem recebe o alerta de Ordem de Embarque nova na tela "Tarefas a fazer"${c.escolhidos ? '' : ' (hoje: escolha automática pelos nomes Marcos e Felipe)'}:</p>
    <div class="rao-cfg-usu">${c.opcoes.map(o => `<label><input type="checkbox" value="${o.id}" ${c.usuarios.includes(o.id) ? 'checked' : ''}> ${esc(o.nome)} <span class="nota">(${esc(o.login)})</span></label>`).join('')}</div>
    <button type="button" class="btn primario" data-rao-cfg-salvar>Salvar configuração</button></details>`;
}

function raoVerPdf(tid, pid) {
  const d = RAO.dados || {}, t = (d.tarefas || []).find(x => x.id === tid), p = t && t.pdfs.find(x => x.id === pid);
  if (!t || !p) return;
  document.getElementById('raoDlgPdf')?.remove();
  const dlg = document.createElement('dialog'); dlg.id = 'raoDlgPdf'; dlg.className = 're-previa';
  const nova = (d.alertas || []).includes(tid);
  dlg.innerHTML = `<div class="re-previa-topo"><b>#${t.id} · ${esc(t.assunto)}</b><span class="nota">${esc(p.nome)} · ${raoTam(p.tam)}</span>
    <span class="re-previa-acoes"><a class="btn primario" href="${raoPdfUrl(tid, pid, true)}">Baixar PDF</a><a class="btn" href="${raoPdfUrl(tid, pid)}" target="_blank" rel="noopener">Abrir em nova aba</a>${nova ? `<button type="button" class="btn" data-rao-visto="${tid}">Marcar como vista</button>` : ''}<button type="button" class="btn" data-rao-fechar>Fechar</button></span></div>
    <iframe class="re-previa-quadro" title="PDF da Ordem de Embarque" src="${raoPdfUrl(tid, pid)}"></iframe>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

async function raoPost(acao, dados) {
  const r = await fetch('remessas_oe.php?acao=' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: JSON.stringify(dados) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.erro || 'Falha (' + r.status + ').');
  return j;
}

document.addEventListener('click', async ev => {
  const t = ev.target; if (!t.closest) return;
  const pdf = t.closest('[data-rao-pdf]'), visto = t.closest('[data-rao-visto]');
  if (pdf) { const [a, b] = pdf.dataset.raoPdf.split(':').map(Number); return raoVerPdf(a, b); }
  if (t.closest('[data-rao-fechar]')) return document.getElementById('raoDlgPdf')?.close();
  if (t.closest('[data-rao-ir]')) return typeof mudarAba === 'function' && mudarAba('estoe');
  if (t.closest('[data-rao-atualizar]')) { const b = t.closest('button'); b.disabled = true; b.textContent = 'Atualizando…'; await raoCarregar(true); renderRemessasOE(); return; }
  if (visto) {
    const id = Number(visto.dataset.raoVisto);
    try {
      await raoPost('lido', { ids: [id] });
      if (RAO.dados) RAO.dados.alertas = (RAO.dados.alertas || []).filter(x => x !== id);
      document.getElementById('raoDlgPdf')?.close();
      raoAtualizarMenu();
      if (typeof abaAtual !== 'undefined') { if (abaAtual === 'tarefas' && typeof renderTarefas === 'function') renderTarefas(); if (abaAtual === 'estoe') renderRemessasOE(); }
    } catch (e) { toast(e.message, true); }
    return;
  }
  if (t.closest('[data-rao-cfg-salvar]')) {
    const box = t.closest('.rao-cfg');
    try {
      await raoPost('config', { projeto: box.querySelector('#raoCfgProj').value, usuarios: [...box.querySelectorAll('.rao-cfg-usu input:checked')].map(i => Number(i.value)) });
      toast('Configuração das remessas salva. Lendo o Redmine de novo…');
      RAO.dados = null; await raoCarregar(true); renderRemessasOE();
    } catch (e) { toast(e.message, true); }
  }
});

{ const ini = setInterval(() => { if (typeof D !== 'undefined' && D && D.usuario) { clearInterval(ini); raoCarregar(); setInterval(() => { if (!document.hidden) raoCarregar(); }, 120e3); } }, 500); }
