// Gestão › Envios: todos os e-mails que o sistema mandou e as tarefas/respostas criadas no Redmine.
// Lista enxuta; clicar na linha abre o detalhe (mensagem, destinatários, cópias, anexos e, no Redmine, as respostas da tarefa).
const ENV = { dados: null, carregando: false, ini: '', fim: '', tipo: '', sit: '', busca: '', aberto: null, det: {}, rm: {}, pag: 1, comMsg: false };
const ENV_POR_PAG = 15;   // linhas por página na tela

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
  const nPag = Math.max(1, Math.ceil(lista.length / ENV_POR_PAG));
  if (ENV.pag > nPag) ENV.pag = nPag;
  if (ENV.pag < 1) ENV.pag = 1;
  const i0 = (ENV.pag - 1) * ENV_POR_PAG;
  const linhas = lista.slice(i0, i0 + ENV_POR_PAG).map(e => {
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
      <div class="env-per"><label>De<input type="date" id="envIni" value="${ENV.ini}"></label><label>Até<input type="date" id="envFim" value="${ENV.fim}"></label><button type="button" class="btn" id="envAtualizar">Atualizar</button>
        <span class="env-pdf"><button type="button" class="btn" id="envRelPdf"${lista.length ? '' : ' disabled'}>Baixar relatório (PDF)</button><label class="env-chk"><input type="checkbox" id="envComMsg"${ENV.comMsg ? ' checked' : ''}> com a mensagem de cada envio</label></span></div>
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
      ${envPaginasHtml(lista.length, nPag, i0)}`
      : `<p class="nota">Nenhum envio ${todos.length ? 'com estes filtros' : 'registrado neste período'}.${todos.length ? '' : ' Os envios passam a ser registrados aqui a partir desta versão (RDO por e-mail, RDO no Redmine e solicitações já enviadas também aparecem).'}</p>`}
    ${ENV.dados && ENV.dados.restrito ? '<p class="nota">Você vê só os envios feitos pelo seu usuário.</p>' : ''}`;
}

function envPaginasHtml(total, nPag, i0) {
  if (total <= ENV_POR_PAG) return `<p class="nota env-pag-info">${total} envio(s).</p>`;
  const p = ENV.pag, nums = new Set([1, nPag, p - 1, p, p + 1].filter(n => n >= 1 && n <= nPag));
  let ant = 0, bt = '';
  [...nums].sort((a, b) => a - b).forEach(n => { if (n - ant > 1) bt += '<span class="env-pag-gap">…</span>'; bt += `<button type="button" class="btn${n === p ? ' ativa' : ''}" data-env-pag="${n}"${n === p ? ' aria-current="page"' : ''}>${n}</button>`; ant = n; });
  return `<div class="env-pag"><span>Linhas ${i0 + 1}–${Math.min(i0 + ENV_POR_PAG, total)} de ${total}</span>
    <button type="button" class="btn" data-env-pag="${p - 1}"${p <= 1 ? ' disabled' : ''}>‹ Anterior</button>${bt}
    <button type="button" class="btn" data-env-pag="${p + 1}"${p >= nPag ? ' disabled' : ''}>Próxima ›</button><span>Página ${p} de ${nPag}</span></div>`;
}

// Relatório dos envios (os filtros da tela valem: período, tipo, situação e busca) → visualização padrão → Baixar PDF.
function envSemData(t) { return String(t ?? '').replace(/(\d{4})-(\d{2})-(\d{2})/g, '$1\u2011$2\u2011$3'); }   // nome de arquivo não vira dd/mm/aaaa
async function envBuscarDetalhes(lista, aviso) {
  const fila = lista.filter(e => !ENV.det[String(e.id)]);
  let feitos = 0;
  const trabalhar = async () => {
    while (fila.length) {
      const e = fila.shift(), k = String(e.id);
      try {
        const r = await fetch(`envios.php?acao=detalhe&id=${encodeURIComponent(k)}`, { cache: 'no-store' });
        const j = await r.json();
        ENV.det[k] = r.ok ? j.envio : { _falha: j.erro || 'Falha ao abrir o envio.' };
      } catch (er) { ENV.det[k] = { _falha: er.message }; }
      ENV.det['_c' + k] = 1;
      aviso(++feitos);
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
}
function envRelPessoas(e) {
  if (e.tipo === 'redmine') return envH(e.atribuido ? 'Atribuído a ' + e.atribuido : (e.projeto || '—'));
  const p = e.para || [];
  return p.length ? p.map(envH).join('<br>') : 'sem destinatário';
}
function envRelDetalhe(e) {
  const d = ENV.det[String(e.id)];
  const cab = `<div class="ed-cab"><b>${e.tipo === 'redmine' ? 'Redmine' : 'E-mail'} · ${envH(e.titulo || '(sem título)')}</b><span>${envData(e.quando)}${e.tarefa ? ' · tarefa #' + e.tarefa : ''} · ${e.ok ? 'Enviado' : 'Falhou'}</span></div>`;
  if (!d || d._falha) return `<div class="ed">${cab}<p class="nota">${envH(d && d._falha ? d._falha : 'Detalhe não carregado.')}</p></div>`;
  const x = d.dados || {}, c = (rot, v) => { const t = Array.isArray(v) ? v.filter(Boolean).join(', ') : (v ?? ''); return t ? `<tr><th>${rot}</th><td>${envH(t)}</td></tr>` : ''; };
  const recus = x.recusados && typeof x.recusados === 'object' ? Object.entries(x.recusados).map(([a, m]) => `${a}: ${m}`) : [];
  const campos = d.tipo === 'email'
    ? c('Enviado por', d.usuario || 'Sistema') + c('De', x.de) + c('Para', x.para) + c('Cópia', x.cc) + c('Cópia oculta', x.bcc) + c('Respostas vão para', x.responder)
      + c('Anexos', (x.anexos || []).map(envSemData)) + c('Recusados', recus) + c('Erro', d.erro)
    : c('Enviado por', d.usuario) + c('Ação', x.acao) + c('Projeto', x.projeto) + c('Atribuído a', x.atribuido) + c('Tipo', x.tipo_tarefa) + c('Situação no envio', x.situacao)
      + c('Prioridade', x.prioridade) + c('Prazo', x.prazo ? envData(x.prazo) : '') + c('Anexos', (x.anexos || []).map(envSemData)) + c('Erro', d.erro);
  let m = String(x.mensagem || '');
  if (m.length > 2500) m = m.slice(0, 2500) + '\n… (mensagem cortada no relatório; o texto completo está no sistema)';
  return `<div class="ed">${cab}<table class="ed-campos">${campos}</table>${m ? `<div class="ed-msg">${envH(m)}</div>` : '<p class="nota">Mensagem não guardada para este envio.</p>'}</div>`;
}
async function envRelatorio() {
  const lista = envLista();
  if (!lista.length) { toast('Nenhum envio para o relatório com estes filtros.', true); return; }
  if (typeof tplDocumento !== 'function' || typeof reAbrirPrevia !== 'function') { toast('O gerador de relatório não carregou. Atualize a página (Ctrl+F5).', true); return; }
  const bt = document.getElementById('envRelPdf'), rot = bt ? bt.textContent : '';
  const comMsg = ENV.comMsg, LIM = 200, comDet = comMsg ? lista.slice(0, LIM) : [];
  try {
    if (bt) { bt.disabled = true; bt.textContent = 'Montando o relatório…'; }
    if (comDet.length) await envBuscarDetalhes(comDet, n => { if (bt) bt.textContent = `Lendo as mensagens ${n} de ${comDet.length}…`; });
    const nEm = lista.filter(e => e.tipo === 'email').length, nRm = lista.length - nEm, nF = lista.filter(e => !e.ok).length;
    const porOrigem = {};
    lista.forEach(e => { const o = e.origem || 'Outros', g = porOrigem[o] || (porOrigem[o] = { em: 0, rm: 0, f: 0 }); g[e.tipo === 'redmine' ? 'rm' : 'em']++; if (!e.ok) g.f++; });
    const filtros = [ENV.tipo ? (ENV.tipo === 'email' ? 'só e-mails' : 'só Redmine') : 'e-mails e Redmine', ENV.sit ? (ENV.sit === 'ok' ? 'só enviados' : 'só falhas') : 'todas as situações', ENV.busca ? `busca "${ENV.busca}"` : ''].filter(Boolean).join(' · ');
    const cartao = (r, v, s, cor) => `<div class="card"${cor ? ` style="border-top-color:${cor}"` : ''}><div class="rot">${r}</div><div class="val">${v}</div><div class="sub">${s}</div></div>`;
    const corpo = `
      <p class="nota">Período: ${envData(ENV.ini)} a ${envData(ENV.fim)} · ${envH(filtros)}${ENV.dados && ENV.dados.restrito ? ' · somente os envios do usuário que gerou o relatório' : ''}.</p>
      <div class="cards">${cartao('Envios', lista.length, 'no período e filtros')}${cartao('E-mails', nEm, 'RDO, relatórios e avisos', '#2563eb')}${cartao('Redmine', nRm, 'tarefas e respostas', '#c62828')}${cartao('Falhas', nF, nF ? 'motivo na lista' : 'nenhuma falha', nF ? '#c62828' : '#2e7d32')}</div>
      <h2>Resumo por origem</h2>
      <table><thead><tr><th>Origem</th><th class="num">E-mails</th><th class="num">Redmine</th><th class="num">Total</th><th class="num">Falhas</th></tr></thead><tbody>
      ${Object.entries(porOrigem).sort((a, b) => (b[1].em + b[1].rm) - (a[1].em + a[1].rm)).map(([o, g]) => `<tr><td>${envH(o)}</td><td class="num">${g.em}</td><td class="num">${g.rm}</td><td class="num"><b>${g.em + g.rm}</b></td><td class="num">${g.f || ''}</td></tr>`).join('')}
      <tr class="tot"><td>TOTAL</td><td class="num">${nEm}</td><td class="num">${nRm}</td><td class="num">${lista.length}</td><td class="num">${nF || ''}</td></tr></tbody></table>
      <h2>Lista dos envios</h2>
      <table class="env-rel"><thead><tr><th>Tipo</th><th>Título</th><th>Data</th><th>Tarefa</th><th>Enviado por</th><th>Destinatários ou atribuído</th><th>Situação</th></tr></thead><tbody>
      ${lista.map(e => `<tr><td>${e.tipo === 'redmine' ? 'Redmine' : 'E-mail'}</td><td><b>${envH(e.titulo || '(sem título)')}</b><br><small>${envH(e.origem || '')}${e.acao && e.acao !== 'Tarefa criada' ? ' · ' + envH(e.acao) : ''}${e.antigo ? ' · registro anterior' : ''}</small></td>
        <td style="white-space:nowrap">${envData(e.quando)}</td><td>${e.tarefa ? '#' + e.tarefa : '—'}</td><td>${envH(e.usuario || (e.tipo === 'email' ? 'Sistema' : '—'))}</td><td>${envRelPessoas(e)}</td>
        <td>${e.ok ? '<span style="color:#2e7d32;font-weight:600">Enviado</span>' : `<span style="color:#c62828;font-weight:600">Falhou</span>${e.erro ? `<br><small>${envH(e.erro)}</small>` : ''}`}</td></tr>`).join('')}
      </tbody></table>
      ${comDet.length ? `<h2>Mensagens e detalhes</h2>${lista.length > LIM ? `<p class="nota">Detalhe dos ${LIM} envios mais recentes da lista (de ${lista.length}).</p>` : ''}${comDet.map(envRelDetalhe).join('')}` : ''}
      <p class="nota">Respostas a e-mails não passam pelo sistema: chegam direto no endereço de resposta de cada envio. E-mails de senha e de confirmação ficam registrados sem o texto.</p>`;
    const css = `<style>.env-rel td{vertical-align:top;font-size:11px}.env-rel small{color:#667}
      .ed{border:1px solid #d9dee5;border-left:3px solid #2563eb;border-radius:4px;padding:8px 10px;margin:8px 0;break-inside:avoid}
      .ed-cab{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}.ed-cab span{color:#556;font-size:11px}
      .ed-campos{width:auto;margin:0 0 6px;box-shadow:none}.ed-campos th,.ed-campos td{border:0 !important;background:none !important;box-shadow:none !important}.ed-campos th{text-align:left;font-weight:600;white-space:nowrap;padding:2px 10px 2px 0;background:none;color:#445;font-size:11px}.ed-campos td{padding:2px 0;font-size:11px;overflow-wrap:anywhere}
      .ed-msg{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f6f8;border-radius:4px;padding:6px 8px;font-size:11px}</style>`;
    const html = tplDocumento({ titulo: 'Relatório de envios — e-mail e Redmine', subtitulo: `${envData(ENV.ini)} a ${envData(ENV.fim)}`, meta: filtros, corpo, css });
    reAbrirPrevia(html, `envios_${ENV.ini}_a_${ENV.fim}.html`, 'Relatório de envios');
  } catch (er) { toast('Não foi possível montar o relatório: ' + er.message, true); }
  finally { if (bt) { bt.disabled = false; bt.textContent = rot; } }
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
  if (f) { ENV[f.dataset.envF] = f.dataset.v; ENV.pag = 1; renderEnvios(); return; }
  const pg = ev.target.closest('[data-env-pag]');
  if (pg) { if (pg.disabled) return; ENV.pag = +pg.dataset.envPag || 1; ENV.aberto = null; renderEnvios(); document.querySelector('#aba-envios .env-tab')?.scrollIntoView({ block: 'nearest' }); return; }
  if (ev.target.closest('#envRelPdf')) { envRelatorio(); return; }
  if (ev.target.closest('#envComMsg, .env-chk')) { const c = document.getElementById('envComMsg'); if (c) ENV.comMsg = c.checked; return; }
  if (ev.target.closest('#envAtualizar')) { const a = document.getElementById('envIni').value, b = document.getElementById('envFim').value; if (a && b && a > b) { toast('A data inicial é depois da final.', true); return; } ENV.ini = a || ENV.ini; ENV.fim = b || ENV.fim; ENV.dados = null; ENV.det = {}; ENV.rm = {}; ENV.aberto = null; ENV.pag = 1; renderEnvios(); return; }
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
  ENV.busca = ev.target.value; ENV.pag = 1; const pos = ev.target.selectionStart; clearTimeout(envTimer);
  envTimer = setTimeout(() => { renderEnvios(); const el = document.getElementById('envBusca'); el?.focus(); el?.setSelectionRange(pos, pos); }, 250);
});
