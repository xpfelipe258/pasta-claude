// Gestão › Envios: todos os e-mails que o sistema mandou e as tarefas/respostas criadas no Redmine.
// Lista enxuta; clicar na linha abre o detalhe (mensagem, destinatários, cópias, anexos e, no Redmine, as respostas da tarefa).
const ENV = { dados: null, carregando: false, ini: '', fim: '', tipo: '', sit: '', busca: '', aberto: null, det: {}, rm: {}, limite: 150 };

function envH(v) { return typeof esc === 'function' ? esc(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function envData(q) { const m = String(q || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ' ' + m[4] + ':' + m[5] : ''}` : (q || ''); }
function envIsoDia(d) { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }

async function envCarregar() {
  if (ENV.carregando) return;
  if (!ENV.fim) { const h = new Date(); ENV.fim = envIsoDia(h); h.setDate(h.getDate() - 60); ENV.ini = envIsoDia(h); }
  ENV.carregando = true;
  try {
    const r = await fetch(`envios.php?acao=lista&ini=${ENV.ini}&fim=${ENV.fim}`, { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Falha ao ler os envios (' + r.status + ').');
    ENV.dados = j; ENV.erro = '';
  } catch (e) { ENV.erro = e.message; }
  finally { ENV.carregando = false; }
  renderEnvios();
}

function envLista() {
  const q = (ENV.busca || '').toLowerCase();
  return ((ENV.dados && ENV.dados.envios) || []).filter(e => (!ENV.tipo || e.tipo === ENV.tipo)
    && (!ENV.sit || (ENV.sit === 'ok' ? e.ok : !e.ok))
    && (!q || [e.titulo, e.origem, e.usuario, e.atribuido, e.projeto, (e.para || []).join(' '), e.tarefa ? '#' + e.tarefa : '', e.erro].join(' ').toLowerCase().includes(q)));
}

function envPessoas(e) {
  if (e.tipo === 'redmine') return `<b>${envH(e.usuario || '—')}</b>${e.atribuido ? `<small>atribuído a ${envH(e.atribuido)}</small>` : (e.projeto ? `<small>${envH(e.projeto)}</small>` : '')}`;
  const p = e.para || [];
  return `<b>${envH(e.usuario || 'Sistema')}</b><small>${p.length ? 'para ' + envH(p[0]) + (p.length > 1 ? ` +${p.length - 1}` : '') : 'sem destinatário'}</small>`;
}

function renderEnvios() {
  const host = document.getElementById('envCorpo');
  if (!host) return;
  if (!ENV.dados && !ENV.erro) { host.innerHTML = '<p class="nota">Carregando os envios…</p>'; envCarregar(); return; }
  const todos = (ENV.dados && ENV.dados.envios) || [];
  const lista = envLista();
  const nEm = todos.filter(e => e.tipo === 'email').length, nRm = todos.filter(e => e.tipo === 'redmine').length, nF = todos.filter(e => !e.ok).length;
  const seg = (campo, val, rot) => `<button type="button" data-env-f="${campo}" data-v="${val}" class="${ENV[campo] === val ? 'ativa' : ''}">${rot}</button>`;
  const linhas = lista.slice(0, ENV.limite).map(e => {
    const k = String(e.id), ab = ENV.aberto === k;
    return `<tr class="env-linha${ab ? ' aberta' : ''}${e.ok ? '' : ' falha'}" data-env-id="${envH(k)}" tabindex="0" aria-expanded="${ab}">
      <td><span class="env-chip ${e.tipo}">${e.tipo === 'redmine' ? 'Redmine' : 'E-mail'}</span></td>
      <td><b>${envH(e.titulo || '(sem título)')}</b><small>${envH(e.origem || '')}${e.acao && e.acao !== 'Tarefa criada' ? ' · ' + envH(e.acao) : ''}${e.antigo ? ' · registro anterior' : ''}</small></td>
      <td class="env-data">${envData(e.quando)}</td>
      <td>${e.tarefa ? (e.url ? `<a href="${envH(e.url)}" target="_blank" rel="noopener" data-env-link>#${e.tarefa}</a>` : '#' + e.tarefa) : '<span class="env-mudo">—</span>'}</td>
      <td>${envPessoas(e)}</td>
      <td>${e.ok ? '<span class="env-ok">✔ Enviado</span>' : `<span class="env-erro" title="${envH(e.erro)}">✖ Falhou</span>`}</td>
    </tr>${ab ? `<tr class="env-det-linha"><td colspan="6">${envDetalheHtml(k)}</td></tr>` : ''}`;
  }).join('');
  host.innerHTML = `
    <div class="env-topo">
      <div><h2>Envios · e-mail e Redmine</h2><p class="nota">Tudo o que o sistema enviou nesta obra: e-mails (RDO, relatórios, avisos, tarefas) e tarefas ou respostas criadas no Redmine. Clique na linha para ver a mensagem e os detalhes.</p></div>
      <div class="env-per"><label>De<input type="date" id="envIni" value="${ENV.ini}"></label><label>Até<input type="date" id="envFim" value="${ENV.fim}"></label><button type="button" class="btn" id="envAtualizar">Atualizar</button></div>
    </div>
    <div class="tiles env-tiles">
      <div class="tile" style="--c:var(--fg)"><div class="rot">Envios no período</div><div class="val">${todos.length}</div><div class="sub">${envData(ENV.ini)} a ${envData(ENV.fim)}</div></div>
      <div class="tile" style="--c:var(--azul, #2563eb)"><div class="rot">E-mails</div><div class="val">${nEm}</div><div class="sub">RDO, relatórios e avisos</div></div>
      <div class="tile" style="--c:var(--vermelho, #c62828)"><div class="rot">Redmine</div><div class="val">${nRm}</div><div class="sub">tarefas e respostas</div></div>
      <div class="tile" style="--c:${nF ? 'var(--vermelho, #c62828)' : 'var(--verde, #2e7d32)'}"><div class="rot">Falhas</div><div class="val">${nF}</div><div class="sub">${nF ? 'veja o motivo no detalhe' : 'nenhuma falha'}</div></div>
    </div>
    <div class="env-filtros">
      <div class="seg">${seg('tipo', '', 'Todos')}${seg('tipo', 'email', 'E-mail')}${seg('tipo', 'redmine', 'Redmine')}</div>
      <div class="seg">${seg('sit', '', 'Todas as situações')}${seg('sit', 'ok', 'Enviados')}${seg('sit', 'falha', 'Falhas')}</div>
      <input type="search" id="envBusca" placeholder="Buscar título, pessoa, e-mail ou #tarefa" value="${envH(ENV.busca)}">
    </div>
    ${ENV.erro ? `<p class="aviso-erro">${envH(ENV.erro)}</p>` : ''}
    ${lista.length ? `<div class="tabela-rolagem"><table class="env-tab" data-sem-ferramentas data-sem-limite>
      <thead><tr><th>Tipo</th><th>Título</th><th>Data</th><th>Tarefa</th><th>Remetente / destinatários ou atribuído</th><th>Situação</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>
      ${lista.length > ENV.limite ? `<p class="nota">Mostrando ${ENV.limite} de ${lista.length}. <button type="button" class="btn" id="envMais">Mostrar mais</button></p>` : ''}`
      : `<p class="nota">Nenhum envio ${todos.length ? 'com estes filtros' : 'registrado neste período'}.${todos.length ? '' : ' Os envios passam a ser registrados aqui a partir desta versão (RDO por e-mail, RDO no Redmine e solicitações já enviadas também aparecem).'}</p>`}
    ${ENV.dados && ENV.dados.restrito ? '<p class="nota">Você vê só os envios feitos pelo seu usuário.</p>' : ''}`;
}

function envLinhaDet(rot, val, cru) { return val === '' || val == null || (Array.isArray(val) && !val.length) ? '' : `<div><span>${rot}</span><b${cru ? ' data-sem-data-br' : ''}>${Array.isArray(val) ? val.map(envH).join(', ') : envH(val)}</b></div>`; }

function envDetalheHtml(k) {
  const d = ENV.det[k];
  if (!d) { envDetalhe(k); return '<p class="nota">Carregando o detalhe…</p>'; }
  if (d._falha) return `<p class="aviso-erro">${envH(d._falha)}</p>`;
  const x = d.dados || {};
  const recus = x.recusados && typeof x.recusados === 'object' ? Object.entries(x.recusados).map(([e, m]) => `${e}: ${m}`) : [];
  let campos;
  if (d.tipo === 'email') {
    campos = envLinhaDet('Data', envData(d.quando)) + envLinhaDet('Enviado por', d.usuario || 'Sistema') + envLinhaDet('De', x.de) + envLinhaDet('Para', x.para || []) + envLinhaDet('Cópia', x.cc || [])
      + envLinhaDet('Cópia oculta', x.bcc || []) + envLinhaDet('Respostas vão para', x.responder) + envLinhaDet('Anexos', x.anexos || [], 1)
      + envLinhaDet('Caminho', x.via === 'smtp' ? 'Caixa de e-mail (SMTP)' : x.via === 'mail' ? 'Envio simples do servidor' : x.via) + envLinhaDet('Recusados', recus) + envLinhaDet('Erro', d.erro);
  } else {
    campos = envLinhaDet('Data', envData(d.quando)) + envLinhaDet('Enviado por', d.usuario) + envLinhaDet('Ação', x.acao) + envLinhaDet('Tarefa', d.tarefa ? '#' + d.tarefa : '')
      + envLinhaDet('Projeto', x.projeto) + envLinhaDet('Atribuído a', x.atribuido) + envLinhaDet('Tipo', x.tipo_tarefa) + envLinhaDet('Situação no envio', x.situacao)
      + envLinhaDet('Prioridade', x.prioridade) + envLinhaDet('Início', x.inicio ? envData(x.inicio) : '') + envLinhaDet('Prazo', x.prazo ? envData(x.prazo) : '')
      + envLinhaDet('Anexos', x.anexos || [], 1) + envLinhaDet('Erro', d.erro);
  }
  const msg = x.mensagem ? `<h4>Mensagem</h4><div class="env-msg">${envH(x.mensagem)}</div>` : '<p class="nota">Mensagem não guardada para este envio.</p>';
  let resp;
  if (d.tipo === 'redmine' && d.tarefa) {
    const r = ENV.rm[d.tarefa];
    resp = `<h4>Respostas no Redmine ${d.url ? `<a href="${envH(d.url)}" target="_blank" rel="noopener">abrir tarefa #${d.tarefa}</a>` : ''}</h4>` + (!r ? (envRedmine(d.tarefa), '<p class="nota">Consultando o Redmine…</p>')
      : r.erro ? `<p class="aviso-erro">${envH(r.erro)}</p>`
      : `<p class="env-rm-sit">Situação agora: <b>${envH(r.situacao)}</b>${r.atribuido ? ` · atribuída a <b>${envH(r.atribuido)}</b>` : ''} · ${r.concluida}% concluída${r.atualizada ? ' · atualizada em ' + envData(r.atualizada.replace('T', ' ')) : ''}</p>`
        + (r.respostas.length ? r.respostas.map(j => `<div class="env-resp"><div><b>${envH(j.por)}</b> · ${envData(String(j.em).replace('T', ' '))}${j.mudou.length ? ` · alterou ${envH(j.mudou.join(', '))}` : ''}</div>${j.nota ? `<div class="env-msg">${envH(j.nota)}</div>` : ''}</div>`).join('') : '<p class="nota">Ainda sem respostas na tarefa.</p>'));
  } else if (d.tipo === 'email') {
    resp = `<h4>Resposta</h4><p class="nota">As respostas a este e-mail não passam pelo sistema: chegam direto em ${envH(x.responder || 'quem enviou')}.</p>`;
  } else resp = '';
  return `<div class="env-det"><div class="env-campos">${campos}</div>${msg}${resp}</div>`;
}

async function envDetalhe(k) {
  if (ENV.det['_c' + k]) return; ENV.det['_c' + k] = 1;
  try {
    const r = await fetch('envios.php?acao=detalhe&id=' + encodeURIComponent(k), { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    ENV.det[k] = r.ok ? j.envio : { _falha: j.erro || 'Falha ao abrir o envio.' };
  } catch (e) { ENV.det[k] = { _falha: e.message }; }
  if (ENV.aberto === k) renderEnvios();
}

async function envRedmine(t) {
  if (ENV.rm['_c' + t]) return; ENV.rm['_c' + t] = 1;
  try {
    const r = await fetch('envios.php?acao=redmine&tarefa=' + t, { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    ENV.rm[t] = r.ok ? j.tarefa : { erro: j.erro || 'Falha ao consultar o Redmine.' };
  } catch (e) { ENV.rm[t] = { erro: e.message }; }
  renderEnvios();
}

document.addEventListener('click', ev => {
  if (!ev.target.closest('#aba-envios')) return;
  if (ev.target.closest('[data-env-link]')) return;
  const f = ev.target.closest('[data-env-f]');
  if (f) { ENV[f.dataset.envF] = f.dataset.v; ENV.limite = 150; renderEnvios(); return; }
  if (ev.target.closest('#envAtualizar')) { const a = document.getElementById('envIni').value, b = document.getElementById('envFim').value; if (a && b && a > b) { toast('A data inicial é depois da final.', true); return; } ENV.ini = a || ENV.ini; ENV.fim = b || ENV.fim; ENV.dados = null; ENV.det = {}; ENV.rm = {}; ENV.aberto = null; renderEnvios(); return; }
  if (ev.target.closest('#envMais')) { ENV.limite += 150; renderEnvios(); return; }
  if (ev.target.closest('.env-det-linha')) return;
  const tr = ev.target.closest('tr[data-env-id]');
  if (tr) { const k = tr.dataset.envId; ENV.aberto = ENV.aberto === k ? null : k; renderEnvios(); }
});
document.addEventListener('keydown', ev => {
  if (!['Enter', ' '].includes(ev.key) || !ev.target.matches?.('#aba-envios tr[data-env-id]')) return;
  ev.preventDefault(); const k = ev.target.dataset.envId; ENV.aberto = ENV.aberto === k ? null : k; renderEnvios();
  document.querySelector(`#aba-envios tr[data-env-id="${CSS.escape(k)}"]`)?.focus();
});
let envTimer;
document.addEventListener('input', ev => {
  if (ev.target.id !== 'envBusca') return;
  ENV.busca = ev.target.value; const pos = ev.target.selectionStart; clearTimeout(envTimer);
  envTimer = setTimeout(() => { renderEnvios(); const el = document.getElementById('envBusca'); el?.focus(); el?.setSelectionRange(pos, pos); }, 250);
});
