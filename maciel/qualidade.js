'use strict';
// ------------------------------------------------------------------------------------------------
// QUALIDADE — não conformidades (NC) com resposta da empresa e validação do administrador.
//   1. A GESTÃO registra: empresa responsável, local, descrição, gravidade, fotos "antes" e o PRAZO PARA RESPONDER.
//   2. A EMPRESA responde na própria NC (texto e, quando disponíveis, fotos "depois") dentro do prazo; a NC chega como alerta na aba dela.
//   3. A NC fica RESPONDIDA (linha azul, aguardando a aprovação). A GERENCIADORA analisa: APROVA (CONCLUÍDA, com ressalva opcional) ou REPROVA (volta para a empresa, com a ressalva).
// Cada empresa só vê as próprias NCs. Relatórios mostram ANTES × DEPOIS. Gravação: rota `qualidade` (api.php) e fotos em nc_foto.php.
// ------------------------------------------------------------------------------------------------

const QUAL_URL = new URLSearchParams(location.search);   // link do Meu Dashboard: ?aba=qualidade&sub=nc&sit=atrasada abre a sub-aba e o filtro
const QUAL = { sub: ['dashboard', 'nc', 'checklist'].includes(QUAL_URL.get('sub')) ? QUAL_URL.get('sub') : 'dashboard', emp: '', sit: /^[a-z]{3,12}$/.test(QUAL_URL.get('sit') || '') ? QUAL_URL.get('sit') : '', grav: '', busca: '', fotosPend: [], sel: new Set() };   // sel = não conformidades marcadas para o relatório dos selecionados
const QUAL_FOTO = 'nc_foto.php';
const QUAL_SIT = { aberta: 'Aguardando resposta', andamento: 'Em andamento', respondida: 'RESPONDIDA', concluida: 'Concluída' };
const QUAL_SIT_MANUAL = ['aberta', 'andamento', 'concluida'];   // o administrador escolhe qualquer uma destas na hora; "RESPONDIDA" só nasce quando a empresa responde e a gerenciadora aprova ou reprova
const QUAL_GRAV = { baixa: 'Baixa', media: 'Média', alta: 'Alta', critica: 'Crítica' };
const QUAL_COR_SIT = { aberta: 'vermelho', andamento: 'azul', respondida: 'azul', concluida: 'verde' };
const QUAL_COR_GRAV = { baixa: 'verde', media: 'amarelo', alta: 'vermelho', critica: 'vermelho' };

const qualSomenteLeitura = () => document.body.classList.contains('somente-leitura');
const qualMinhaEmpresa = () => (window.USUARIO_RESTRITO ?? window.USUARIO_EMPRESA ?? '').trim();
const qualEhAdmin = () => !!(D && D.usuario && (D.usuario.perfil === 'admin' || D.usuario.admin_obra));
const qualAberta = n => n.situacao === 'aberta' || n.situacao === 'andamento';   // com a empresa: aguardando resposta ou em andamento
// Uma NC pode ter mais de uma empresa (empresa = 'CMM|EJ'): cada uma responde a sua parte (tabela nc_respostas); NC de uma empresa só usa as colunas da própria NC.
const qualEmps = n => String(n.empresa || '').split('|').map(x => x.trim()).filter(Boolean);
const qualMulti = n => !!n._multi || qualEmps(n).length > 1;   // '_multi': usuário de empresa recebe só o próprio nome, mas a NC continua compartilhada
const qualEmpTxt = n => qualEmps(n).join(' + ');
const qualDaEmpresa = (n, e) => qualEmps(n).includes(e);
const qualRespDe = (n, emp) => qualMulti(n)
  ? ((T.nc_respostas || []).find(x => x.nc_id === n.linha && x.empresa === emp) || {})
  : { acao: n.acao, respondida_em: n.respondida_em, respondida_por: n.respondida_por, devolucao: n.devolucao };
const qualPendenteEmp = (n, emp) => qualAberta(n) && (!qualMulti(n) || !qualRespDe(n, emp).respondida_em);   // a empresa ainda precisa responder
const qualRespAtraso = (n, r) => !!(n.prazo && r && r.respondida_em && String(r.respondida_em).slice(0, 10) > n.prazo);
const qualTodas = () => (T.nao_conformidades || []).filter(n => !qualMinhaEmpresa() || qualDaEmpresa(n, qualMinhaEmpresa()));   // empresa: só as NCs dela, sempre
const qualFotosDe = (id, tipo, emp) => (T.nc_fotos || []).filter(f => f.nc_id === id && (!tipo || (f.tipo || 'antes') === tipo) && (!emp || !f.empresa || f.empresa === emp)).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.linha - b.linha);
const qualAtrasada = n => !!n.prazo && qualAberta(n) && n.prazo < hoje();   // prazo para responder venceu e a empresa ainda não respondeu
const qualDiasPrazo = n => n.prazo ? diasEntre(hoje(), n.prazo) : null;
const qualRespondidaAtraso = n => !!(n.prazo && n.respondida_em && String(n.respondida_em).slice(0, 10) > n.prazo);
function qualPrazoTxt(n) {
  if (!n.prazo) return '—';
  if (!qualAberta(n)) return fdA(n.prazo);
  const d = qualDiasPrazo(n);
  return `${fdA(n.prazo)} <span class="nota">${d < 0 ? `(atrasada há ${-d} dia(s))` : d === 0 ? '(vence hoje)' : `(faltam ${d} dia(s))`}</span>`;
}
const qualEmpresas = () => {
  const minha = qualMinhaEmpresa();
  if (minha) return [minha];
  return [...new Set([...(M.empresas || []).map(e => e.nome), ...qualTodas().flatMap(qualEmps)])].sort((a, b) => a.localeCompare(b, 'pt'));
};
function qualPassaSit(n, sit) {
  if (!sit) return true;
  if (sit === 'atrasada') return qualAtrasada(n);
  if (sit === 'pendente') return n.situacao !== 'concluida';
  if (sit === 'graves') return n.situacao !== 'concluida' && ['alta', 'critica'].includes(n.gravidade);
  if (sit === 'outras') return !Object.prototype.hasOwnProperty.call(QUAL_SIT, n.situacao);
  return n.situacao === sit;
}
function qualFiltradas() {
  const q = ganNorm(QUAL.busca || '');
  return qualTodas().filter(n => (!QUAL.emp || qualDaEmpresa(n, QUAL.emp)) && qualPassaSit(n, QUAL.sit) && (!QUAL.grav || n.gravidade === QUAL.grav)
    && (!q || ganNorm([n.codigo, n.titulo, n.descricao, n.local, n.responsavel, n.empresa, n.acao].join(' ')).includes(q)))
    .sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.codigo || '').localeCompare(a.codigo || '', 'pt', { numeric: true }));
}
const qualResumo = lista => ({
  total: lista.length, aguardaResp: lista.filter(n => n.situacao === 'aberta').length, andam: lista.filter(n => n.situacao === 'andamento').length, aguardaVal: lista.filter(n => n.situacao === 'respondida').length,
  concl: lista.filter(n => n.situacao === 'concluida').length, atras: lista.filter(qualAtrasada).length,
  graves: lista.filter(n => n.situacao !== 'concluida' && (n.gravidade === 'alta' || n.gravidade === 'critica')).length,
});
const qualSelo = (txt, cor) => `<span class="farol f-${cor}">${esc(txt)}</span>`;
// situação que a tela mostra: a empresa que já respondeu a sua parte de uma NC compartilhada vê RESPONDIDA (aguardando as outras empresas e a gerenciadora)
const qualSitTela = n => { const e = qualMinhaEmpresa(); return e && qualMulti(n) && qualAberta(n) && qualRespDe(n, e).respondida_em ? 'respondida' : n.situacao; };
// cor da linha na lista (gestão visual): respondida = azul, concluída = verde, atrasada = vermelho, pendente (aguardando resposta / em andamento) = laranja
const qualClasseLinha = n => { const s = qualSitTela(n); return s === 'respondida' ? 'qual-linha-resp' : s === 'concluida' ? 'qual-linha-ok' : qualAtrasada(n) ? 'qual-linha-atraso' : 'qual-linha-pend'; };
const qualSeloSit = n => { const s = qualSitTela(n); return qualSelo(QUAL_SIT[s] || s || '—', QUAL_COR_SIT[s] || 'amarelo') + (n.situacao === 'concluida' && n.ressalva ? ' ' + qualSelo('COM RESSALVA', 'amarelo') : ''); };


// Seletor de situação (só administrador): muda na hora para Aguardando resposta, Em andamento ou Concluída.
function qualSelSit(n) {
  if (!qualPermissoes(n).situacao) return '';
  const opts = QUAL_SIT_MANUAL.map(k => `<option value="${k}" ${n.situacao === k ? 'selected' : ''}>${QUAL_SIT[k]}</option>`);
  if (!QUAL_SIT_MANUAL.includes(n.situacao)) opts.unshift(`<option value="${esc(n.situacao)}" selected disabled>${esc(QUAL_SIT[n.situacao] || n.situacao)}</option>`);
  return `<select class="qual-sit-sel" data-qual-sit="${n.linha}" title="Mudar a situação desta não conformidade">${opts.join('')}</select>`;
}
async function qualMudarSituacao(linha, sit) {
  const n = qualTodas().find(x => x.linha === linha);
  if (!n || n.situacao === sit) return;
  const d = document.getElementById('dlgNC'), naFicha = !!(d && d.open && d._id === linha);   // mudou a situação de dentro da ficha: ela continua aberta para seguir editando
  const digitado = naFicha ? ((d.querySelector('#qualResposta') || {}).value || '') : null;
  try {
    const j = await postar(API + 'qualidade', { acao: 'situacao', id: linha, campos: { situacao: sit } });
    await carregar(); toast(`${j.codigo}: situação alterada para ${QUAL_SIT[sit]}.`);
    if (naFicha) {
      qualAbrir(linha);
      const ta = d.querySelector('#qualResposta');
      if (ta && !ta.disabled && digitado !== null && digitado !== ta.value) ta.value = digitado;   // o que já estava digitado não se perde
    }
  } catch (e) { toast(e.message, true); if (naFicha) qualAbrir(linha); else renderQualidade(); }
}

// Contador do menu: empresa = o que ela precisa responder; administrador = o que espera a validação; demais da gestão = respostas atrasadas.
function qualPendencias() {
  const t = qualTodas();
  if (qualMinhaEmpresa()) return t.filter(n => qualPendenteEmp(n, qualMinhaEmpresa()));
  if (qualEhAdmin()) return t.filter(n => n.situacao === 'respondida');
  return t.filter(qualAtrasada);
}
function qualAtualizarContador() {
  const el = document.getElementById('ncCont');
  if (!el) return;
  const n = qualPendencias().length;
  el.hidden = !n; el.textContent = n;
  if (typeof tfAtualizarMenu === 'function') tfAtualizarMenu();   // a NC também conta como tarefa a fazer
}
// Aviso vermelho (toast) SÓ no momento em que uma nova não conformidade é registrada para a empresa — não a cada entrada no sistema.
// Ao entrar, o que está pendente aparece como alerta clicável na tela Tarefas a fazer (qualAlertaTarefasHtml) e no contador do menu.
// Chamado por carregar() (app.js) a cada atualização dos dados: a primeira chamada só memoriza o que já existia; as seguintes avisam as NCs novas.
function qualAvisoNovas() {
  const cur = new Set(qualPendencias().map(n => n.linha));
  if (!QUAL.conhecidas) { QUAL.conhecidas = cur; return; }
  if (qualMinhaEmpresa()) {
    const novas = qualPendencias().filter(n => !QUAL.conhecidas.has(n.linha));
    if (novas.length) toast(`⚠ Nova não conformidade para a ${qualMinhaEmpresa()}: ${novas.map(n => n.codigo + ' — ' + n.titulo).join(' · ')}. Veja em Tarefas a fazer.`, true, 9000);
  }
  QUAL.conhecidas = cur;
}

// Alerta na tela Tarefas a fazer (primeira tela): a não conformidade é uma tarefa. Clicar leva direto à Qualidade › Não conformidades.
function qualAlertaTarefasHtml() {
  if (typeof qualTodas !== 'function') return '';
  const p = qualPendencias();
  if (!p.length) return '';
  const minha = qualMinhaEmpresa(), adm = qualEhAdmin();
  const tit = minha ? `${p.length} não conformidade(s) aguardando a resposta da ${esc(minha)}`
    : adm ? `${p.length} não conformidade(s) RESPONDIDA(S) aguardando a sua análise (aprovar ou reprovar)` : `${p.length} não conformidade(s) com resposta atrasada`;
  const acao = minha ? 'Responder' : adm ? 'Analisar' : 'Ver';
  const lista = p.slice().sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999')).slice(0, 8);
  return `<div class="tf-alertas tf-qual"><div class="tf-alerta-tit">⚠ Qualidade — ${tit}
      <button type="button" class="btn qual-resp" data-qual-ir="">Abrir Qualidade › Não conformidades</button></div><ul>` +
    lista.map(n => `<li><button type="button" class="btn qual-resp" data-qual-ir="${n.linha}">${acao}</button> <span class="tf-cod">${esc(n.codigo)}</span>
      <a href="#" data-qual-ir="${n.linha}">${esc(n.titulo)}</a> <span class="nota">${minha ? '' : `· ${esc(qualEmpTxt(n))} `}${n.local ? `· ${esc(n.local)} ` : ''}· prazo ${qualPrazoTxt(n)}</span></li>`).join('') +
    (p.length > 8 ? `<li class="nota">…e mais ${p.length - 8}. Abra a Qualidade para ver todas.</li>` : '') + '</ul></div>';
}
// clique no alerta (Tarefas a fazer): vai para a Qualidade e, se foi numa não conformidade, já abre a ficha dela
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-qual-ir]');
  if (!b) return;
  ev.preventDefault();
  const linha = Number(b.dataset.qualIr) || 0;
  QUAL.sub = 'nc';
  mudarAba('qualidade');
  if (linha) setTimeout(() => { try { qualAbrir(linha); } catch (_) { } }, 350);
});

// ---------------------------------------------------------------- tela
// Alerta de NCs em atraso: prazo para responder vencido sem resposta (empresa vê as dela; gestão vê todas)
function qualAtrasoAlertaHtml() {
  const lista = qualTodas().filter(qualAtrasada).sort((a, b) => (a.prazo || '').localeCompare(b.prazo || ''));
  if (!lista.length) return '';
  return `<div class="qual-alerta" style="border-color:var(--vermelho)"><b>⚠ ${lista.length} não conformidade(s) em atraso</b> — o prazo para responder já venceu.
    <ul>${lista.slice(0, 8).map(n => `<li><button class="btn" data-qual-abrir="${n.linha}">Abrir</button> <b>${esc(n.codigo || '')}</b> — ${esc(n.titulo || '')} <span class="nota">(${esc(qualEmpTxt(n))})</span> · prazo ${fdA(n.prazo)} · ${esc(QUAL_SIT[n.situacao] || n.situacao)}</li>`).join('')}</ul>${lista.length > 8 ? `<p class="nota">+ ${lista.length - 8} em atraso (use o filtro “Resposta atrasada”).</p>` : ''}</div>`;
}
function qualAlertaHtml() {
  const minha = qualMinhaEmpresa(), t = qualTodas();
  if (minha) {
    const lista = t.filter(qualAberta).sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999'));
    if (!lista.length) return `<div class="qual-alerta ok"><b>✔ Nenhuma não conformidade aguardando a sua resposta.</b></div>`;
    return `<div class="qual-alerta"><b>⚠ ${lista.length} não conformidade(s) aguardando a resposta da ${esc(minha)}</b> — envie a resposta dentro do prazo e anexe fotos da correção quando disponíveis.
      <ul>${lista.map(n => `<li><button class="btn qual-resp" data-qual-abrir="${n.linha}">Responder</button> <b>${esc(n.codigo)}</b> — ${esc(n.titulo)} <span class="nota">(${esc(n.local || '')})</span> · prazo ${qualPrazoTxt(n)}${n.devolucao ? `<div class="qual-devol">↩ ${esc(n.devolucao)}</div>` : ''}</li>`).join('')}</ul></div>`;
  }
  const fotosPorNc = new Map();
  for (const foto of T.nc_fotos || []) {
    if (foto.tipo !== 'depois') continue;
    if (!fotosPorNc.has(foto.nc_id)) fotosPorNc.set(foto.nc_id, []);
    fotosPorNc.get(foto.nc_id).push(foto);
  }
  const correcoes = [];
  for (const n of t) {
    if (n.situacao === 'concluida') continue;
    const fotos = fotosPorNc.get(n.linha) || [];
    const empresas = qualEmps(n).flatMap(empresa => {
      const resposta = qualRespDe(n, empresa);
      const fotosEmpresa = fotos.filter(f => f.empresa === empresa || (!qualMulti(n) && !f.empresa));
      return resposta.respondida_em || fotosEmpresa.length ? [{ empresa, resposta, fotos: fotosEmpresa }] : [];
    });
    if (!empresas.length && n.situacao !== 'respondida') continue;
    const ultima = empresas.flatMap(e => [e.resposta.respondida_em || '', ...e.fotos.map(f => f.em || '')]).sort().pop() || n.respondida_em || '';
    correcoes.push({ n, empresas, ultima });
  }
  if (!correcoes.length) return '';
  correcoes.sort((a, b) => b.ultima.localeCompare(a.ultima) || b.n.linha - a.n.linha);
  return `<div class="qual-alerta val"><b>Respostas e fotos de correção recebidas (${correcoes.length} NCs)</b>
    <ul>${correcoes.map(({ n, empresas }) => `<li>
      <button type="button" class="btn qual-resp" data-qual-abrir="${n.linha}">${n.situacao === 'respondida' && qualEhAdmin() ? 'Analisar' : 'Ver correção'}</button>
      <b>${esc(n.codigo)}</b> — ${esc(n.titulo)} · ${qualSeloSit(n)}
      ${empresas.length ? `<ul>${empresas.map(({ empresa, resposta, fotos }) => {
        const textos = [];
        if (resposta.respondida_em) {
          textos.push('Resposta enviada em ' + fdA(String(resposta.respondida_em).slice(0, 10)));
        }
        if (fotos.length) {
          const ultimaFoto = fotos.reduce((data, f) => f.em && f.em > data ? f.em : data, '');
          const descricao = fotos.length + (fotos.length === 1 ? ' foto da correção' : ' fotos da correção');
          textos.push(descricao + (ultimaFoto ? ' · último anexo em ' + fdA(ultimaFoto.slice(0, 10)) : ''));
        }
        return `<li><b>${esc(empresa)}</b> · ${esc(textos.join(' · '))}</li>`;
      }).join('')}</ul>` : ''}
    </li>`).join('')}</ul></div>`;
}

// Seleção de não conformidades (caixas da lista) para baixar o relatório só das marcadas
function qualSelBarra() {
  const b = document.getElementById('qualSelBarra');
  if (!b) return;
  const vivos = new Set(qualTodas().map(n => n.linha));
  [...QUAL.sel].forEach(id => { if (!vivos.has(id)) QUAL.sel.delete(id); });
  const n = QUAL.sel.size;
  b.hidden = !n;
  b.innerHTML = n ? `<b>${n} não conformidade(s) selecionada(s)</b> <button type="button" class="btn qual-ok" id="qualRelSel">Relatório dos selecionados</button> <label class="check"><input type="checkbox" id="qualSelFotos" ${QUAL.selSemFotos ? '' : 'checked'}> com fichas e fotos</label> <button type="button" class="btn" id="qualSelLimpar">Limpar seleção</button>` : '';
  const todos = document.getElementById('qualSelTodos');
  if (todos) { const vis = qualFiltradas(); todos.checked = vis.length > 0 && vis.every(x => QUAL.sel.has(x.linha)); todos.indeterminate = !todos.checked && vis.some(x => QUAL.sel.has(x.linha)); }
}
function qualSubAbasHtml() {
  return `<div class="seg qual-subabas" role="group" aria-label="Sub-abas de Qualidade">
    <button type="button" data-qual-sub="dashboard" class="${QUAL.sub === 'dashboard' ? 'ativa' : ''}" aria-pressed="${QUAL.sub === 'dashboard'}">Dashboard</button>
    <button type="button" data-qual-sub="checklist" class="${QUAL.sub === 'checklist' ? 'ativa' : ''}" aria-pressed="${QUAL.sub === 'checklist'}">Checklist</button>
    <button type="button" data-qual-sub="nc" class="${QUAL.sub === 'nc' ? 'ativa' : ''}" aria-pressed="${QUAL.sub === 'nc'}">Não conformidades</button>
  </div>`;
}
// Barra do topo: sub-abas à esquerda, botões de ação à direita, orientação curta embaixo
function qualAcoesHtml(gestao, ro) {
  return `<div class="qual-topbar">
    ${qualSubAbasHtml()}
    <div class="qual-topbar-acoes">
      <button class="btn" id="qualRelGeral" title="Relatório completo: checklist (três mapas e pendências), não conformidades tratadas com antes × depois e pendentes">Relatório de qualidade geral</button>
      <button class="btn" id="qualRel" title="Relatório de não conformidades (antes × depois, com fotos)">Relatório de não conformidades</button>
      ${typeof reRedmineVisivel === 'function' && reRedmineVisivel() ? '<details class="pl-doc-menu qual-email-menu"><summary class="btn" title="Envia o relatório em PDF anexo por e-mail">Enviar por e-mail ▾</summary><div class="pl-doc-opcoes"><button type="button" class="btn" id="qualEmailGeral">Relatório de qualidade geral</button><button type="button" class="btn" id="qualEmailNC">Relatório de não conformidades</button></div></details>' : ''}
      ${gestao && !ro ? '<button class="btn primario" id="qualNova">+ Nova não conformidade</button>' : ''}
    </div>
  </div>
  <p class="nota qual-topbar-nota">${gestao ? 'Registre a não conformidade com o prazo para a empresa responder. Acompanhe as respostas e as fotos de correção enviadas pelas executoras.' : 'Envie a resposta dentro do prazo. As fotos da correção podem ser anexadas separadamente.'}</p>`;
}
function qualEmpresaNavHtml(todas, porEmp) {
  return porEmp.length > 1 ? `<div class="seg qual-seg" id="qualSegEmp"><button type="button" data-qual-emp="" class="${QUAL.emp ? '' : 'ativa'}">Todas as empresas (${todas.length})</button>${porEmp.map(p => `<button type="button" data-qual-emp="${esc(p.emp)}" class="${QUAL.emp === p.emp ? 'ativa' : ''}">${esc(p.emp)} (${p.total}${p.total - p.concl ? ` · ${p.total - p.concl} pendente(s)` : ''})</button>`).join('')}</div>` : '';
}
function qualPizzaHtml(estados, total) {
  const percentual = n => total ? nf(n / total * 100, 1) + '%' : '0%';
  let angulo = -Math.PI / 2;
  const ponto = a => [120 + 108 * Math.cos(a), 120 + 108 * Math.sin(a)].map(v => v.toFixed(4)).join(' ');
  const fatias = estados.filter(s => s.n > 0).map(s => {
    const inicio = angulo, abertura = s.n / total * Math.PI * 2;
    angulo += abertura;
    const atributos = `class="qual-pizza-fatia" fill="${s.cor}" data-qual-status="${s.sit}" tabindex="0" role="button" aria-label="${esc(s.nome)}: ${s.n} (${percentual(s.n)}). Abrir não conformidades deste status."`;
    const titulo = `<title>${esc(s.nome)}: ${nf(s.n, 0)} · ${percentual(s.n)}</title>`;
    return s.n === total
      ? `<circle cx="120" cy="120" r="108" ${atributos}>${titulo}</circle>`
      : `<path d="M 120 120 L ${ponto(inicio)} A 108 108 0 ${abertura > Math.PI ? 1 : 0} 1 ${ponto(angulo)} Z" ${atributos}>${titulo}</path>`;
  }).join('');
  return `<div class="qual-pizza-wrap">
    <svg class="qual-pizza" viewBox="0 0 240 240" role="group" aria-label="Gráfico de pizza: distribuição de ${nf(total, 0)} não conformidades por status">
      ${total ? fatias : '<circle cx="120" cy="120" r="108" class="qual-pizza-vazia"/><text x="120" y="124" text-anchor="middle" class="qual-pizza-vazia-texto">Sem registros</text>'}
    </svg>
    <div class="qual-pizza-legenda" aria-label="Legenda e filtros por status">
      ${estados.map(s => `<button type="button" class="qual-pizza-item" data-qual-status="${s.sit}" aria-label="${esc(s.nome)}: ${s.n} não conformidades, ${percentual(s.n)}">
        <span class="qual-pizza-cor" style="background:${s.cor}" aria-hidden="true"></span>
        <span class="qual-pizza-nome">${s.nome}</span><b>${nf(s.n, 0)} <small>${percentual(s.n)}</small></b>
      </button>`).join('')}
      <p class="nota">Clique na fatia ou no status para abrir a lista.</p>
    </div>
  </div>`;
}

function qualDashboardHtml(r, porEmp) {
  const outras = r.total - r.aguardaResp - r.andam - r.aguardaVal - r.concl;
  const estados = [
    { sit: 'aberta', nome: QUAL_SIT.aberta, n: r.aguardaResp, cor: 'var(--vermelho)' },
    { sit: 'andamento', nome: QUAL_SIT.andamento, n: r.andam, cor: 'var(--azul, #1e4fa8)' },
    { sit: 'respondida', nome: QUAL_SIT.respondida, n: r.aguardaVal, cor: 'var(--azul)' },
    { sit: 'concluida', nome: 'Concluídas', n: r.concl, cor: 'var(--verde)' },
    ...(outras ? [{ sit: 'outras', nome: 'Outras situações', n: outras, cor: 'var(--fg3)' }] : []),
  ];
  const percentual = n => r.total ? nf(n / r.total * 100, 1) + '%' : '0%';
  const tile = (sit, nome, n, sub, cor) => `<button type="button" class="tile qual-dash-tile" data-qual-status="${sit}" style="--c:${cor}" aria-label="Ver ${n} não conformidade(s): ${nome}">
    <span class="rot">${nome}</span><span class="val">${nf(n, 0)}</span><span class="sub">${sub}</span>
  </button>`;
  const celula = (p, sit, n) => `<button type="button" class="qual-dash-num" data-qual-status="${sit}" data-qual-status-emp="${esc(p.emp)}" aria-label="${esc(p.emp)}: ver ${n} ${esc(QUAL_SIT[sit] || (sit === 'atrasada' ? 'com resposta atrasada' : 'não conformidades'))}">${nf(n, 0)}</button>`;
  return `<div class="qual-dashboard">
    <div class="qual-dash-cab"><div><h2>Dashboard de não conformidades</h2><p class="nota">${esc(QUAL.emp || qualMinhaEmpresa() || 'Todas as empresas da obra')} · situação atual de todos os registros. Clique em um indicador para abrir a lista.</p></div><span class="qual-dash-taxa"><b>${percentual(r.concl)}</b> concluídas</span></div>
    <div class="tiles qual-dash-tiles">
      ${tile('', 'Não conformidades', r.total, 'total de registros', 'var(--acento)')}
      ${estados.map(s => tile(s.sit, s.nome, s.n, percentual(s.n) + ' do total', s.cor)).join('')}
    </div>
    ${!r.total ? '<div class="bloco"><p class="nota">Nenhuma não conformidade registrada para esta visão.</p></div>' : ''}
    <div class="qual-dash-grade">
      <section class="bloco"><div class="bloco-cab"><h2>Distribuição por status</h2></div>
        ${qualPizzaHtml(estados, r.total)}
      </section>
      <section class="bloco"><div class="bloco-cab"><h2>Pontos de atenção</h2></div><div class="qual-dash-atencao">
        ${tile('atrasada', 'Resposta atrasada', r.atras, 'prazo venceu e a NC ainda aguarda resposta', r.atras ? 'var(--vermelho)' : 'var(--verde)')}
        ${tile('graves', 'Graves pendentes', r.graves, 'gravidade alta ou crítica, ainda não concluídas', r.graves ? 'var(--vermelho)' : 'var(--verde)')}
        <p class="nota">Atrasos e gravidade destacam registros dos status acima; não são somados novamente ao total.</p>
      </div></section>
    </div>
    ${!QUAL.emp && porEmp.length > 1 ? `<section class="bloco"><div class="bloco-cab"><h2>Status por empresa</h2></div><div class="tabela-rolagem"><table data-sem-ferramentas><thead><tr><th>Empresa</th><th class="n">Total</th><th class="n">Aguardando resposta</th><th class="n">Em andamento</th><th class="n">Respondidas</th><th class="n">Concluídas</th><th class="n">Resposta atrasada</th><th class="n">% concluídas</th></tr></thead><tbody>
      ${porEmp.map(p => `<tr><td><button type="button" class="qual-dash-empresa" data-qual-emp="${esc(p.emp)}">${esc(p.emp)}</button></td><td class="n">${celula(p, '', p.total)}</td><td class="n">${celula(p, 'aberta', p.aguardaResp)}</td><td class="n">${celula(p, 'andamento', p.andam)}</td><td class="n">${celula(p, 'respondida', p.aguardaVal)}</td><td class="n">${celula(p, 'concluida', p.concl)}</td><td class="n">${celula(p, 'atrasada', p.atras)}</td><td class="n">${p.total ? nf(p.concl / p.total * 100, 1) + '%' : '—'}</td></tr>`).join('')}
    </tbody></table></div><p class="nota qual-dash-nota">NCs compartilhadas aparecem em cada empresa envolvida. No total da obra, cada NC é contada uma única vez. Os status são os da NC, conforme a lista.</p></section>` : ''}
  </div>`;
}
// ---------------------------------------------------------------- checklist no dashboard: serviços pendentes por local × serviço
function qualChkCarregar(forcar) {
  const C = window.QC_CMM;
  if (!C || QUAL.chkCarregando) return;
  if (!forcar && C.state.data && Date.now() - (QUAL.chkEm || 0) < 60000) return;
  if (!forcar && QUAL.chkTentou && !C.state.data) return;   // sem acesso ao checklist (empresa que não é a CMM): o bloco não aparece
  QUAL.chkCarregando = true; QUAL.chkTentou = true;
  Promise.resolve(C.load()).catch(() => {}).finally(() => {
    QUAL.chkCarregando = false; QUAL.chkEm = Date.now();
    if (C.state.data && (C.state.data.ncs_abertas || C.state.data.ncs_retiradas)) { const d = C.state.data; toast([d.ncs_abertas ? `${d.ncs_abertas} não conformidade(s) aberta(s) automaticamente para itens de checklist atrasados.` : '', d.ncs_retiradas ? `${d.ncs_retiradas} não conformidade(s) do checklist retirada(s): as datas foram ajustadas e o item não está mais atrasado.` : ''].filter(Boolean).join(' ')); Promise.resolve(carregar()).catch(() => {}); }
    if (abaAtual === 'qualidade' && QUAL.sub === 'dashboard') renderQualidade();
  });
}
function qualChkDashHtml() {
  const C = window.QC_CMM, d = C && C.state.data;
  if (!C || (!d && QUAL.chkTentou && !QUAL.chkCarregando)) return '';
  const cab = '<div class="bloco-cab"><h2>Checklist de qualidade · CMM</h2></div>';
  if (!d) return `<section class="bloco">${cab}<p class="nota">Carregando o checklist…</p></section>`;
  const todos = C.pendRows(true), cont = s => todos.filter(r => C.status(r) === s).length;
  const atr = todos.filter(r => !r.auto_limites).reduce((a, r) => a + C.lateTasks(r).length, 0);
  const ids = new Set(todos.flatMap(r => r.ncs || []).map(n => n.id)), ncs = (T.nao_conformidades || []).filter(n => ids.has(n.linha));
  const tile = (rot, val, sub, cor) => `<div class="tile" style="--c:${cor}"><span class="rot">${rot}</span><span class="val">${nf(val, 0)}</span><span class="sub">${sub}</span></div>`;
  const av = C.avRuas ? C.avRuas() : null;
  return `<section class="bloco qual-chk">${cab}
    <div class="qual-chk-cards">${tile('Locais liberados', cont('liberado'), `de ${todos.length} locais nos três mapas`, 'var(--verde)')}${tile('Em andamento', cont('andamento'), 'ao menos um item iniciado', 'var(--azul, #1e4fa8)')}${tile('Não iniciados', cont('pendente'), 'nenhum item iniciado', 'var(--vermelho)')}${tile('Itens atrasados', atr, 'término previsto vencido sem OK', atr ? 'var(--vermelho)' : 'var(--verde)')}${tile('NCs do checklist', ids.size, `${ncs.filter(qualAberta).length} aguardando a CMM · ${ncs.filter(n => n.situacao === 'concluida').length} concluídas`, ids.size ? 'var(--amarelo)' : 'var(--verde)')}${av ? `<div class="tile" style="--c:var(--qc-and, var(--azul, #1e4fa8))"><span class="rot">Avanço das ruas em aberto</span><span class="val">${av.abertas.length ? C.pc(av.mediaAbertas) : '100,0%'}</span><span class="sub">média de ${av.abertas.length} rua(s) em aberto · todas: ${C.pc(av.mediaTodas)}</span></div>` : ''}</div>
    ${av ? `<details class="qual-chk-av" ${QUAL.chkAvAberto === false ? '' : 'open'}><summary><b>Avanço por rua</b> <span class="nota">fixação 30% · torque 30% · pintura 40% · média geral das ruas em aberto</span></summary><div class="tabela-rolagem">${C.avTable()}</div></details>` : ''}
    <div class="qual-chk-acoes"><b>Serviços pendentes por local</b><span class="nota">fixação, torque e pintura · item atrasado abre não conformidade automática (a rua mostra as NCs dos seus limites)</span>
      <label class="check"><input type="checkbox" id="qualChkTodos" ${QUAL.chkTodos ? 'checked' : ''}> mostrar todos os locais</label>
      <button type="button" class="btn" data-qual-sub="checklist">Abrir checklist</button></div>
    <div class="tabela-rolagem">${C.pendTable(!!QUAL.chkTodos, QUAL.chkTodos ? 0 : 40)}</div></section>`;
}

// ---------------------------------------------------------------- Relatório de qualidade geral (relatório completo)
async function qualGeralHtml() {
  const C = window.QC_CMM;
  if (C) await C.ensure();
  const chk = C && C.state.data;
  const minha = qualMinhaEmpresa();
  const lista = qualTodas().slice().sort((a, b) => (a.codigo || '').localeCompare(b.codigo || '', 'pt', { numeric: true }));
  const tratadas = lista.filter(n => n.situacao === 'concluida' || qualSitTela(n) === 'respondida');
  const pendentes = lista.filter(n => !tratadas.includes(n));
  const r = qualResumo(lista);
  const { ficha, tabela } = await qualBlocos(tratadas, minha, true);
  const tabP = (await qualBlocos(pendentes, minha, false)).tabela;
  const card = (rot, val, sub, cls) => `<div class="card ${cls}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  let chkCards = '', chkCorpo = '<p class="nota">Checklist indisponível para este usuário.</p>';
  if (chk) {
    const todos = C.pendRows(true), cont = s => todos.filter(x => C.status(x) === s).length;
    const atr = todos.filter(x => !x.auto_limites).reduce((a, x) => a + C.lateTasks(x).length, 0);
    chkCards = card('Locais liberados', nf(cont('liberado'), 0), `de ${todos.length} locais`, 'vd') + card('Locais em andamento', nf(cont('andamento'), 0), 'checklist', 'az') + card('Locais não iniciados', nf(cont('pendente'), 0), 'checklist', 'vm') + card('Itens atrasados', nf(atr, 0), 'abrem NC automática', atr ? 'vm' : 'vd')
    const av = C.avRuas ? C.avRuas() : null;
    if (av) chkCards += card('Avanço das ruas em aberto', av.abertas.length ? C.pc(av.mediaAbertas) : '100,0%', `média de ${av.abertas.length} rua(s) · todas ${C.pc(av.mediaTodas)}`, 'az');
    chkCorpo = C.reportBody({ gantt: false, exec: false, obs: false, quebra: false, resumo: false }) + '<h3>Serviços pendentes por local × serviço</h3>' + C.pendTable(false, 0, true);
  }
  const empresas = qualEmpresas(), porEmp = empresas.map(e => ({ emp: e, ...qualResumo(lista.filter(n => qualDaEmpresa(n, e))) })).filter(p => p.total);
  const corpo = `${QUAL_CSS}<style>.qg-quebra{break-before:page}</style><section class="emp-sec"><div class="pag">
    <h1>Relatório de qualidade geral</h1>
    <p class="sub-cab">${esc((D.obra && D.obra.nome) || '')} · ${minha ? 'Empresa: ' + esc(minha) : 'Todas as empresas'} · posição em ${fdA(hoje())}</p>
    <h2>1. Resumo geral</h2>
    <div class="cards">${card('Não conformidades', nf(r.total, 0), 'registradas', 'az')}${card('Tratadas', nf(tratadas.length, 0), `${nf(r.concl, 0)} concluídas · ${nf(r.aguardaVal, 0)} respondidas`, 'vd')}${card('Pendentes', nf(pendentes.length, 0), 'aguardando a empresa', pendentes.length ? 'vm' : 'vd')}${card('Resposta atrasada', nf(r.atras, 0), 'prazo vencido sem resposta', r.atras ? 'vm' : 'vd')}</div>
    ${chkCards ? `<div class="cards">${chkCards}</div>` : ''}
    ${porEmp.length > 1 ? `<h3>Não conformidades por empresa</h3><table><thead><tr><th>Empresa</th><th class="n">Total</th><th class="n">Aguardando resposta</th><th class="n">Em andamento</th><th class="n">Respondidas</th><th class="n">Concluídas</th><th class="n">Resposta atrasada</th></tr></thead><tbody>${porEmp.map(p => `<tr><td><b>${esc(p.emp)}</b></td><td class="n">${p.total}</td><td class="n">${p.aguardaResp}</td><td class="n">${p.andam}</td><td class="n">${p.aguardaVal}</td><td class="n">${p.concl}</td><td class="n">${p.atras}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2 class="qg-quebra">2. Checklist de qualidade · três mapas e serviços pendentes</h2>${chkCorpo}
    <h2 class="qg-quebra">3. Não conformidades tratadas — ${tratadas.length}</h2>
    ${tratadas.length ? tabela(tratadas) + '<h3>Fichas antes × depois</h3>' + tratadas.map(ficha).join('') : '<p class="nota">Nenhuma não conformidade tratada até agora.</p>'}
    <h2 class="qg-quebra">4. Não conformidades pendentes — ${pendentes.length}</h2>
    ${pendentes.length ? tabP(pendentes) : '<p class="nota">Nenhuma não conformidade pendente.</p>'}
    <div class="nc-assinaturas"><div class="nc-assinatura">Responsável da empresa${minha ? ' — ' + esc(minha) : ''}<br><span class="nota">Nome, assinatura e data</span></div><div class="nc-assinatura">Qualidade / Administração da obra<br><span class="nota">Nome, assinatura e data</span></div></div>
  </div></section>`;
  return tplDocumento({ titulo: 'Relatório de qualidade geral', subtitulo: `${(D.obra && D.obra.nome) || ''} — ${minha || 'todas as empresas'}`, meta: 'Checklist (três mapas e pendências), não conformidades tratadas com antes × depois e pendentes', corpo, empresa: minha || '', publico: 'cliente' });
}
async function qualGeralGerar(btn) {
  const rot = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Montando…'; }
  try { await Promise.resolve(carregar()).catch(() => {}); reAbrirPrevia(await qualGeralHtml(), `Qualidade-geral-${hoje()}.html`, 'Relatório de qualidade geral'); }
  catch (e) { console.error(e); toast('Não foi possível gerar o relatório: ' + (e.message || e), true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = rot; } }
}
function renderQualidade() {
  const corpo = $('#qualCorpo');
  if (!corpo) return;
  if (QUAL.sub === 'checklist') { renderChecklistCMM(); return; }
  const ae = document.activeElement;
  if (ae && ae.id === 'qualBusca') return;   // quem está digitando na busca não é interrompido
  qualAtualizarContador();
  const gestao = !qualMinhaEmpresa(), ro = qualSomenteLeitura();
  const todas = qualTodas(), lista = qualFiltradas(), r = qualResumo(todas.filter(n => !QUAL.emp || qualDaEmpresa(n, QUAL.emp)));
  const empresas = qualEmpresas().filter(e => !(typeof empInativa === 'function' && empInativa(e)) || todas.some(n => qualDaEmpresa(n, e)));   // empresa inativa sem NC não aparece nos botões
  const porEmp = empresas.map(e => ({ emp: e, ...qualResumo(todas.filter(n => qualDaEmpresa(n, e))) }));
  const topo = qualAcoesHtml(gestao, ro) + qualEmpresaNavHtml(todas, porEmp);
  if (QUAL.sub === 'dashboard') {
    corpo.innerHTML = topo + qualDashboardHtml(r, porEmp) + qualChkDashHtml() + qualAlertaHtml();
    qualChkCarregar();
    return;
  }
  corpo.innerHTML = `
    ${topo}
    ${qualAlertaHtml()}${qualAtrasoAlertaHtml()}
    <div class="bloco">
      <div class="bloco-cab"><h2>Não conformidades</h2>
        <div class="qual-filtros">
          <select id="qualSit"><option value="">Todas as situações</option><option value="pendente" ${QUAL.sit === 'pendente' ? 'selected' : ''}>Pendentes (não concluídas)</option>${Object.entries(QUAL_SIT).map(([k, v]) => `<option value="${k}" ${QUAL.sit === k ? 'selected' : ''}>${v}</option>`).join('')}<option value="atrasada" ${QUAL.sit === 'atrasada' ? 'selected' : ''}>Resposta atrasada</option><option value="graves" ${QUAL.sit === 'graves' ? 'selected' : ''}>Graves pendentes</option><option value="outras" ${QUAL.sit === 'outras' ? 'selected' : ''}>Outras situações</option></select>
          <select id="qualGrav"><option value="">Todas as gravidades</option>${Object.entries(QUAL_GRAV).map(([k, v]) => `<option value="${k}" ${QUAL.grav === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <input type="search" id="qualBusca" placeholder="Buscar código, local, descrição…" value="${esc(QUAL.busca)}">
        </div>
      </div>
      <div class="qual-sel-barra" id="qualSelBarra" hidden></div>
      <div class="tabela-rolagem"><table id="tabQual"><thead><tr><th class="qual-sel-col"><input type="checkbox" id="qualSelTodos" title="Selecionar todas as não conformidades da lista (com os filtros atuais)"></th><th>Código</th><th>Registrada em</th><th>Empresa</th><th>Não conformidade</th><th>Local</th><th>Gravidade</th><th>Situação</th><th>Prazo para responder</th><th>Resposta</th><th class="n">Fotos</th><th></th></tr></thead><tbody>
        ${lista.length ? lista.map(n => {
          const antes = qualFotosDe(n.linha, 'antes').length, depois = qualFotosDe(n.linha, 'depois').length;
          const acaoRot = qualAberta(n) && !gestao ? 'Responder' : n.situacao === 'respondida' && qualEhAdmin() ? 'Analisar' : (ro || (gestao && n.situacao === 'concluida') || (!gestao && !qualAberta(n))) ? 'Abrir' : 'Editar';
          return `<tr class="${qualClasseLinha(n)}"><td class="qual-sel-col"><input type="checkbox" data-qual-sel="${n.linha}" ${QUAL.sel.has(n.linha) ? 'checked' : ''} title="Selecionar para o relatório"></td><td><b>${esc(n.codigo || '')}</b></td><td>${fdA(n.data)}</td><td>${esc(qualEmpTxt(n))}</td>
            <td><a href="#" class="link" data-qual-abrir="${n.linha}"><b>${esc(n.titulo || '')}</b></a>${n.descricao ? `<div class="nota qual-desc">${esc(n.descricao)}</div>` : ''}${n.devolucao && qualAberta(n) ? `<div class="qual-devol">↩ ${esc(n.devolucao)}</div>` : ''}</td>
            <td>${esc(n.local || '')}</td>
            <td>${qualSelo(QUAL_GRAV[n.gravidade] || n.gravidade || '—', QUAL_COR_GRAV[n.gravidade] || 'amarelo')}</td>
            <td>${qualAtrasada(n) && qualSitTela(n) !== 'respondida' ? qualSelo('ATRASADO', 'vermelho') : qualSeloSit(n)}${qualSelSit(n) ? `<div>${qualSelSit(n)}</div>` : ''}${n.situacao === 'concluida' && n.encerrada_em ? `<div class="nota">aprovada em ${fdA(n.encerrada_em)}${n.validada_por ? ' por ' + esc(n.validada_por) : ''}</div>` : ''}${n.situacao === 'concluida' && n.ressalva ? `<div class="nota" title="${esc(n.ressalva)}">ressalva: ${esc(String(n.ressalva).slice(0, 80))}${String(n.ressalva).length > 80 ? '…' : ''}</div>` : ''}${qualSitTela(n) === 'respondida' ? '<div class="nota">aguardando a análise da gerenciadora</div>' : ''}</td>
            <td>${n.prazo ? fdA(n.prazo) : '—'}</td>
            <td>${(qualMulti(n) ? qualEmps(n).filter(e => !qualMinhaEmpresa() || e === qualMinhaEmpresa()) : [qualEmps(n)[0] || '']).map(e => { const r = qualRespDe(n, e); return `<div>${qualMulti(n) ? `<b>${esc(e)}:</b> ` : ''}${r.respondida_em ? `${fdA(String(r.respondida_em).slice(0, 10))}<div class="nota">${esc(r.respondida_por || '')}</div>` : (n.situacao === 'concluida' ? '—' : '<span class="nota">sem resposta</span>')}</div>`; }).join('')}</td>
            <td class="n">${antes || depois ? `📷 ${antes} antes · ${depois} depois` : '—'}</td>
            <td class="qual-acoes"><button class="btn${acaoRot === 'Responder' || acaoRot === 'Analisar' ? ' qual-ok' : ''}" data-qual-abrir="${n.linha}">${acaoRot}</button> <button class="btn" data-qual-rnc="${n.linha}" title="Relatório desta não conformidade, antes × depois">Relatório</button></td></tr>`;
        }).join('') : `<tr><td colspan="12" class="vazio">${todas.length ? 'Nenhuma não conformidade com estes filtros.' : (gestao ? 'Nenhuma não conformidade registrada ainda. Use “+ Nova não conformidade”.' : 'Nenhuma não conformidade para a sua empresa. 👍')}</td></tr>`}
      </tbody></table></div>
    </div>`;
  qualSelBarra();
}

// ---------------------------------------------------------------- fotos
function qualReduzir(arq, max = 1600, qualidade = 0.82) {   // reduz e converte para JPEG antes de enviar (foto de celular tem vários MB)
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(arq), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? ok(b) : erro(new Error('não consegui reduzir a foto')), 'image/jpeg', qualidade);
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('arquivo de imagem inválido')); };
    img.src = url;
  });
}
async function qualEnviarFoto(ncId, arq, tipo, emp) {
  const blob = await qualReduzir(arq);
  const r = await fetch(`${QUAL_FOTO}?acao=enviar&nc=${ncId}&tipo=${tipo}&empresa=${encodeURIComponent(emp || '')}&nome=${encodeURIComponent(arq.name)}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '', 'Content-Type': 'image/jpeg' }, body: blob });
  const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
  if (!r.ok) throw new Error(j.erro || 'falha no envio');
}
async function qualFotoDataUri(id, tentativas = 4) {   // a foto vai embutida no relatório (a visualização, a impressão e o PDF não dependem da sessão); repete se o servidor recusar na hora
  let ultimo = null;
  for (let t = 0; t < tentativas; t++) {
    try {
      const r = await fetch(`${QUAL_FOTO}?acao=ver&id=${id}`, { cache: 'no-store' });
      if (r.status === 404) throw new Error('foto não encontrada no servidor');   // arquivo ausente: repetir não adianta
      if (!r.ok) throw new Error('servidor ocupado (' + r.status + ')');
      const b = await r.blob();
      if (!b.size) throw new Error('foto vazia');
      return await new Promise((ok, erro) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => erro(fr.error); fr.readAsDataURL(b); });
    } catch (e) {
      ultimo = e;
      if (/não encontrada/.test(e.message)) break;
      await new Promise(ok => setTimeout(ok, 400 * (t + 1)));
    }
  }
  throw ultimo || new Error('foto indisponível');
}
async function qualFotosEmLote(ids, max = 3) {   // poucas fotos por vez: dezenas de pedidos juntos fazem o servidor recusar alguns e a ficha sairia "sem foto"
  const uris = new Map(), falhas = [], motivos = new Map();
  let i = 0;
  const trabalhador = async () => {
    while (i < ids.length) {
      const id = ids[i++];
      try { uris.set(id, await qualFotoDataUri(id)); } catch (e) { uris.set(id, ''); motivos.set(id, e.message); falhas.push({ id, motivo: e.message }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, ids.length) }, trabalhador));
  return { uris, falhas, motivos };
}

// ---------------------------------------------------------------- janela da não conformidade
function qualDialogo() {
  let d = document.getElementById('dlgNC');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlgNC'; d.className = 'qual-dialog'; document.body.appendChild(d); }
  return d;
}
// quem pode o quê, para esta NC e este usuário
function qualPermissoes(n) {
  const emp = qualMinhaEmpresa(), ro = qualSomenteLeitura(), admin = qualEhAdmin(), sit = n ? n.situacao : 'aberta';
  return {
    editar: !ro && !emp && sit !== 'concluida',              // gestão edita o registro (antes)
    responder: !ro && (sit === 'aberta' || sit === 'andamento') && !!n && (emp ? qualPendenteEmp(n, emp) : admin),   // empresa (ou admin) responde
    decidir: !ro && admin && sit === 'respondida',          // gerenciadora aprova ou reprova (com ressalva)
    reabrir: !ro && admin && sit === 'concluida',
    fotoDepois: !ro && (admin || (!!emp && (sit === 'aberta' || sit === 'andamento'))) && !!n,   // quem anexa a foto da correção
    situacao: !ro && admin && !!n,                           // administrador muda a situação direto: aguardando resposta, em andamento ou concluída
    excluir: !ro && !!n && !emp && (admin || n.por === (D.usuario && D.usuario.nome)),
    rascunho: !ro && !!n && (admin || (!!emp && (sit === 'aberta' || sit === 'andamento') && qualPendenteEmp(n, emp))),   // salvar o texto da resposta sem enviar (admin: qualquer situação; empresa: só a sua, enquanto aguarda)
  };
}
// "DEPOIS": uma resposta (texto + fotos) por empresa; NC de uma empresa só = um bloco com os ids de sempre. A empresa vê só o bloco dela.
function qualBlocosDepois(n) {
  const multi = qualMulti(n), eu = qualMinhaEmpresa(), ro = qualSomenteLeitura(), adm = qualEhAdmin();
  const lista = multi ? qualEmps(n).filter(e => !eu || e === eu) : [qualEmps(n)[0] || ''];
  return lista.map((e, i) => {
    const r = qualRespDe(n, e), pend = qualPendenteEmp(n, e);
    const podeEd = !ro && (eu ? pend : adm), podeResp = !ro && (eu || adm) && pend, podeSalvar = !ro && (adm || (eu && pend));
    return `<div class="qual-resp-emp">
      ${multi ? `<h4 class="qual-resp-tit">${esc(e)} <span class="nota">${r.respondida_em ? '— respondida em ' + fdA(String(r.respondida_em).slice(0, 10)) : '— aguardando resposta'}</span></h4>` : ''}
      ${multi && r.devolucao && pend ? `<div class="qual-devol">↩ ${esc(r.devolucao)}</div>` : ''}
      ${podeEd || r.acao ? `<label class="qual-larga">Descrição do que foi feito e corrigido (resposta)${podeResp ? ' <span class="nota">(obrigatória para enviar a resposta; foto opcional)</span>' : ''}<textarea class="qual-resp-ta" data-emp="${esc(e)}" ${multi ? '' : 'id="qualResposta" name="resposta"'} rows="4" placeholder="Descreva o que foi feito e corrigido e o que evita que se repita. Aparece no relatório." ${podeEd ? '' : 'disabled'}>${esc(r.acao || '')}</textarea></label>` : ''}
      ${r.respondida_em ? `<p class="nota">Respondida por ${esc(r.respondida_por || '—')} em ${fdA(String(r.respondida_em).slice(0, 10))} às ${String(r.respondida_em).slice(11, 16)}${qualRespAtraso(n, r) ? ' — <b style="color:var(--vermelho)">fora do prazo</b>' : ' — dentro do prazo'}</p>` : ''}
      <div class="qual-fotos-bloco"><div class="bloco-cab"><h4>Fotos da correção (depois)${multi ? ' — ' + esc(e) : ''}</h4>${podeEd ? `<label class="btn qual-up">+ Anexar fotos<input type="file" ${multi ? '' : 'id="qualArqDepois"'} data-qual-arq-depois="${esc(multi ? e : '')}" accept="image/*" multiple hidden></label>` : ''}</div>
        <div class="qual-fotos" ${multi ? '' : 'id="qualFotosDepois"'} data-qual-fotos-depois="${esc(multi ? e : '')}" data-ed="${podeEd ? 1 : 0}"></div></div>
      ${multi && (podeResp || podeSalvar) ? `<div class="qual-resp-btns">${podeSalvar ? `<button type="button" class="btn" data-qual-resp-salvar="${esc(e)}" title="Grava o texto sem enviar">${podeResp ? 'Salvar rascunho' : 'Salvar resposta'}${eu ? '' : ' de ' + esc(e)}</button>` : ''}${podeResp ? `<button type="button" class="btn qual-ok" data-qual-resp-enviar="${esc(e)}" title="Grava e envia para a gerenciadora analisar">Salvar e enviar resposta${eu ? '' : ' de ' + esc(e)}</button>` : ''}</div>` : ''}
    </div>`;
  }).join('');
}
function qualAbrir(id) {
  const n = id ? qualTodas().find(x => x.linha === id) : null;
  if (id && !n) return;
  const d = qualDialogo(), perm = qualPermissoes(n), minha = qualMinhaEmpresa();
  QUAL.fotosPend = [];
  d._id = n ? n.linha : null;
  const empresas = qualEmpresas();
  const locais = [...new Set(qualTodas().map(x => x.local).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
  const v = (k, pad = '') => esc(n ? (n[k] ?? '') : pad);
  const ed = perm.editar ? '' : 'disabled';
  const empSel = n ? qualEmps(n) : (QUAL.emp ? [QUAL.emp] : []), multi = !!n && qualMulti(n);
  const prazoPad = !n ? add(hoje(), 3) : '';
  d.innerHTML = `<form method="dialog" id="formNC" class="qual-form" autocomplete="off">
    <div class="qual-topo"><h3>${n ? `Não conformidade ${esc(n.codigo || '')}` : 'Nova não conformidade'}</h3>${n ? qualSeloSit(n) : ''}</div>
    ${n ? `<p class="nota">Registrada por ${esc(n.por || '—')}${n.em ? ' em ' + fdA(String(n.em).slice(0, 10)) + ' às ' + String(n.em).slice(11, 16) : ''} · empresa(s) responsável(is): <b>${esc(qualEmpTxt(n))}</b></p>` : ''}
    ${n && n.devolucao && qualAberta(n) ? `<div class="qual-devol grande">↩ ${esc(n.devolucao)}</div>` : ''}
    <fieldset class="qual-sec antes"><legend>ANTES — não conformidade encontrada</legend>
      <div class="qual-grade">
        <fieldset class="qual-larga qual-emps"><legend>Empresa(s) responsável(is) <span class="nota">— marque uma ou mais; cada empresa responde a sua parte</span></legend>${empresas.filter(e => !(typeof empInativa === 'function' && empInativa(e)) || empSel.includes(e)).map(e => `<label class="check"><input type="checkbox" name="empresas" value="${esc(e)}" ${empSel.includes(e) ? 'checked' : ''} ${perm.editar && (!n || qualAberta(n)) ? '' : 'disabled'}> ${esc(e)}</label>`).join(' ')}</fieldset>
        <label>Data do registro<input type="date" name="data" value="${v('data', hoje())}" ${ed} required></label>
        <label class="qual-larga">Não conformidade (resumo)<input name="titulo" maxlength="255" value="${v('titulo')}" placeholder="Ex.: Solda sem acabamento na viga VC-12" required ${ed}></label>
        <label class="qual-larga">Descrição detalhada<textarea name="descricao" rows="3" placeholder="O que foi encontrado, em que condição, requisito não atendido…" ${ed}>${v('descricao')}</textarea></label>
        <label>Local da não conformidade<input name="local" list="qualLocais" value="${v('local')}" placeholder="Ex.: Galpão — eixo 05, fileira C" required ${ed}><datalist id="qualLocais">${locais.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label>Contato / responsável na empresa <span class="nota">(opcional)</span><input name="responsavel" value="${v('responsavel')}" placeholder="Nome de quem deve tratar" ${ed}></label>
        <label>Gravidade<select name="gravidade" ${ed}>${Object.entries(QUAL_GRAV).map(([k, t]) => `<option value="${k}" ${(n ? n.gravidade : 'media') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Prazo para a empresa responder<input type="date" name="prazo" value="${n ? v('prazo') : prazoPad}" required ${ed}></label>
      </div>
      <div class="qual-fotos-bloco"><div class="bloco-cab"><h4>Fotos do registro (antes)</h4>${perm.editar ? `<label class="btn qual-up">+ Anexar fotos<input type="file" id="qualArqAntes" accept="image/*" multiple hidden></label>` : ''}</div>
        <div id="qualFotosAntes" class="qual-fotos"></div></div>
    </fieldset>
    ${n ? `<fieldset class="qual-sec depois"><legend>DEPOIS — resposta${multi ? 's das empresas' : ' da empresa'}</legend>
      ${qualAberta(n) && !perm.responder ? `<p class="nota">Aguardando a resposta de ${esc(qualEmps(n).filter(e => qualPendenteEmp(n, e)).join(' + '))} até ${n.prazo ? fdA(n.prazo) : '—'}.</p>` : ''}
      ${qualBlocosDepois(n)}
      ${n.situacao === 'concluida' ? `<p class="nota">✔ Aprovada por ${esc(n.validada_por || '—')} em ${fdA(n.encerrada_em)}.</p>${n.ressalva ? `<div class="qual-ressalva"><b>Aprovada com ressalva:</b> ${esc(n.ressalva)}</div>` : ''}` : ''}
    </fieldset>` : ''}
    ${perm.situacao ? `<fieldset class="qual-sec"><legend>Situação (administrador)</legend><label>Mudar a situação para ${qualSelSit(n)}</label><p class="nota">Vale na hora e não envia e-mail. Concluída registra hoje e o seu nome como aprovação; as outras limpam a aprovação.</p></fieldset>` : ''}
    ${perm.decidir ? `<fieldset class="qual-sec qual-analise"><legend>Análise da gerenciadora — aprovar ou reprovar</legend><p class="nota">A empresa respondeu (status RESPONDIDA). Confira a descrição e as fotos da correção e decida. <b>Aprovar</b> conclui a não conformidade (a ressalva é opcional e aparece no relatório). <b>Reprovar</b> devolve para a empresa corrigir (a ressalva é obrigatória e vira o motivo).</p>${multi ? `<label>Reprovar a resposta de<select id="qualDevEmp"><option value="">Todas as empresas</option>${qualEmps(n).map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('')}</select></label>` : ''}<label class="qual-larga">Ressalva da gerenciadora <span class="nota">(opcional para aprovar; obrigatória para reprovar)</span><textarea id="qualMotivo" rows="3" placeholder="Ex.: aprovado, mas refazer o retoque de pintura na próxima visita / reprovado: a solda continua sem acabamento"></textarea></label></fieldset>` : ''}
    <div class="qual-rodape"><span class="nota" id="qualMsg"></span>
      <button type="button" class="btn" id="qualFechar">Fechar</button>
      ${perm.excluir ? '<button type="button" class="btn qual-excluir" id="qualExcluir">Excluir</button>' : ''}
      ${perm.rascunho && !multi ? `<button type="button" class="btn${perm.responder ? '' : ' qual-ok'}" id="qualSalvarResp" title="Grava o texto sem enviar; a situação não muda">${perm.responder ? 'Salvar rascunho' : 'Salvar resposta'}</button>` : ''}
      ${perm.reabrir ? '<button type="button" class="btn" id="qualReabrir">Reabrir</button>' : ''}
      ${perm.decidir ? '<button type="button" class="btn qual-excluir" id="qualDevolver">✖ Reprovar</button><button type="button" class="btn qual-ok" id="qualValidar">✔ Aprovar</button>' : ''}
      ${perm.responder && !multi ? '<button type="button" class="btn qual-ok" id="qualResponder" title="Grava a resposta e envia para a gerenciadora analisar (status RESPONDIDA)">Salvar e enviar resposta</button>' : ''}
      ${perm.editar ? `<button type="submit" class="btn qual-ok" id="qualSalvar">${n ? 'Salvar' : 'Registrar'}</button>` : ''}</div>
  </form>`;
  qualDesenharFotos();
  if (!d.open) d.showModal();
  d.querySelector(perm.responder ? '#qualResposta' : 'input[name=titulo]')?.focus();
}
function qualDesenharFotos() {
  const d = document.getElementById('dlgNC');
  if (!d) return;
  const n = d._id ? qualTodas().find(x => x.linha === d._id) : null, perm = qualPermissoes(n);
  const fig = (f, i, tot, pode) => `<figure class="qual-foto"><a href="${QUAL_FOTO}?acao=ver&id=${f.linha}" target="_blank" rel="noopener"><img src="${QUAL_FOTO}?acao=ver&id=${f.linha}" loading="lazy" alt="Foto ${i + 1}"></a>
      <textarea rows="2" data-qual-leg="${f.linha}" placeholder="Legenda da foto" ${pode ? '' : 'disabled'}>${esc(f.legenda || '')}</textarea>${pode ? `<button type="button" class="btn" data-qual-fdel="${f.linha}">Excluir foto</button>` : ''}</figure>`;
  const antes = d.querySelector('#qualFotosAntes');
  if (antes) {
    const salvas = n ? qualFotosDe(n.linha, 'antes') : [];
    antes.innerHTML = [...salvas.map((f, i) => fig(f, i, salvas.length, perm.editar)),
      ...QUAL.fotosPend.map((p, i) => `<figure class="qual-foto pend"><img src="${p.url}" alt="Nova foto"><div class="nota">${esc(p.arq.name)} — será enviada ao registrar</div><button type="button" class="btn" data-qual-pdel="${i}">Remover</button></figure>`)].join('') || '<p class="nota">Nenhuma foto anexada.</p>';
  }
  d.querySelectorAll('[data-qual-fotos-depois]').forEach(c => {   // uma lista por empresa (NC de uma empresa só: uma lista)
    const e = c.dataset.qualFotosDepois || (n ? qualEmps(n)[0] : '') || '';
    const salvas = n ? qualFotosDe(n.linha, 'depois', e) : [];
    c.innerHTML = salvas.map((f, i) => fig(f, i, salvas.length, c.dataset.ed === '1')).join('') || '<p class="nota">Nenhuma foto da correção anexada.</p>';
  });
}
function qualMsg(t) { const m = document.querySelector('#dlgNC #qualMsg'); if (m) m.textContent = t || ''; }
async function qualAcao(corpo, okTxt) {
  const d = document.getElementById('dlgNC');
  d.querySelectorAll('button').forEach(b => b.disabled = true);
  try { const j = await postar(API + 'qualidade', corpo); d.close(); await carregar(); toast(okTxt(j)); return j; }
  catch (e) { toast(e.message, true); d.querySelectorAll('button').forEach(b => b.disabled = false); qualMsg(''); }
}
async function qualSalvar(form) {
  const d = document.getElementById('dlgNC'), fd = new FormData(form), campos = Object.fromEntries(fd.entries());
  campos.empresa = fd.getAll('empresas').join('|');   // uma ou mais empresas
  const btn = form.querySelector('#qualSalvar'); btn.disabled = true;
  try {
    const j = await postar(API + 'qualidade', { acao: 'salvar', id: d._id, campos });
    const atual = d._id ? qualTodas().find(x => x.linha === d._id) : null;
    if (atual && qualPermissoes(atual).situacao && !(campos.empresa && campos.empresa !== qualEmps(atual).slice().sort().join('|'))) {   // o texto da resposta digitado também é salvo (a menos que as empresas tenham mudado agora: salve de novo)
      for (const ta of d.querySelectorAll('.qual-resp-ta')) {
        const e = ta.dataset.emp, txt = ta.value.trim();
        if (txt && txt !== String(qualRespDe(atual, e).acao || '').trim()) await postar(API + 'qualidade', { acao: 'resposta', id: d._id, campos: { resposta: txt, empresa: e } });
      }
    }
    let enviadas = 0;
    for (const p of QUAL.fotosPend) {
      try { qualMsg(`Enviando foto ${enviadas + 1} de ${QUAL.fotosPend.length}…`); await qualEnviarFoto(j.id, p.arq, 'antes'); enviadas++; }
      catch (e) { toast(`Foto "${p.arq.name}": ${e.message}`, true); }
    }
    QUAL.fotosPend.forEach(p => URL.revokeObjectURL(p.url)); QUAL.fotosPend = [];
    const novo = !d._id; d.close(); await carregar();
    toast(`${j.codigo} ${novo ? 'registrada — a empresa foi avisada' : 'atualizada'}${enviadas ? ` com ${enviadas} foto(s)` : ''}.`);
  } catch (e) { toast(e.message, true); btn.disabled = false; qualMsg(''); }
}
async function qualExcluirFotoSalva(id) {
  if (!confirm('Excluir esta foto?')) return;
  const r = await fetch(`${QUAL_FOTO}?acao=excluir&id=${id}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.erro || 'Não foi possível excluir a foto.', true); return; }
  await carregar(); qualDesenharFotos();
}
async function qualSalvarLegenda(ta) {
  const id = +ta.dataset.qualLeg, f = (T.nc_fotos || []).find(x => x.linha === id);
  if (!f || (f.legenda || '') === ta.value.trim()) return;
  const r = await fetch(`${QUAL_FOTO}?acao=legenda&id=${id}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '', 'Content-Type': 'application/json' }, body: JSON.stringify({ legenda: ta.value.trim() }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); toast(j.erro || 'Não foi possível gravar a legenda.', true); return; }
  f.legenda = ta.value.trim();
}
async function qualAdicionarFotos(lista, tipo, emp) {
  const d = document.getElementById('dlgNC');
  if (d._id) {   // NC já existe: envia na hora
    let n = 0;
    for (const arq of lista) { try { qualMsg(`Enviando ${n + 1} de ${lista.length}…`); await qualEnviarFoto(d._id, arq, tipo, emp); n++; } catch (e) { toast(`Foto "${arq.name}": ${e.message}`, true); } }
    qualMsg(''); await carregar(); qualDesenharFotos();
    if (n) toast(`${n} foto(s) anexada(s).`);
  } else {   // registro novo: as fotos esperam o "Registrar"
    lista.forEach(arq => QUAL.fotosPend.push({ arq, url: URL.createObjectURL(arq) }));
    qualDesenharFotos();
  }
}

// ---------------------------------------------------------------- relatórios (antes × depois)
function qualRelAbrir() {
  let d = document.getElementById('dlgNCRel');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlgNCRel'; d.className = 'qual-dialog qual-dialog-peq'; document.body.appendChild(d); }
  const empresas = qualEmpresas();
  const minha = qualMinhaEmpresa();
  d.setAttribute('aria-labelledby','qualRelTitulo');
  const sits = [['pendente', 'Pendentes', 'tudo o que não foi concluído'], ['aberta', QUAL_SIT.aberta, ''], ['andamento', QUAL_SIT.andamento, ''], ['respondida', 'Respondidas', 'aguardando análise'], ['concluida', 'Concluídas', ''], ['atrasada', 'Resposta atrasada', 'prazo vencido sem resposta']];
  d.innerHTML = `<form method="dialog" id="formNCRel" class="qual-form qual-rel">
    <div class="qual-rel-cab"><h3 id="qualRelTitulo">Relatório de não conformidades</h3><button type="button" class="btn-icone" id="qualRelFechar" aria-label="Fechar">×</button></div>
    <div class="qual-rel-corpo">
    <div class="qual-rel-sec">
      <div class="qual-rel-tit">1. Empresa</div>
      <select name="emp" ${minha ? 'disabled' : ''} aria-label="Empresa">${minha ? '' : '<option value="">Todas as empresas</option>'}${empresas.map(e => `<option value="${esc(e)}" ${e === (QUAL.emp || minha) ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>
      <p class="nota">${minha ? 'O relatório sai só com a parte da sua empresa.' : 'Todas as empresas = um resumo único em ordem de código (para enviar ao cliente).'}</p>
    </div>
    <div class="qual-rel-sec">
      <div class="qual-rel-tit">2. Situação <span class="nota">nenhuma marcada = todas</span></div>
      <div class="qual-rel-chips">${sits.map(([v, nome, dica]) => `<label class="qual-rel-chip"><input type="checkbox" name="sit" value="${esc(v)}"><span><b>${esc(nome)}</b>${dica ? `<small>${esc(dica)}</small>` : ''}</span></label>`).join('')}</div>
    </div>
    <div class="qual-rel-sec">
      <div class="qual-rel-tit">3. Período de registro <span class="nota">em branco = desde o início</span></div>
      <div class="qual-rel-datas"><label>De<input type="date" name="ini"></label><label>Até<input type="date" name="fim"></label></div>
    </div>
    <div class="qual-rel-sec">
      <div class="qual-rel-tit">4. Conteúdo</div>
      <label class="qual-rel-chip qual-rel-chip-larga"><input type="checkbox" name="fotos" checked><span><b>Fichas antes × depois com fotos</b><small>sem isto o relatório traz só a tabela resumo</small></span></label>
    </div>
    </div>
    <div class="qual-rodape"><button type="button" class="btn" data-qual-rel-cancelar>Cancelar</button><button type="submit" class="btn qual-ok">Visualizar relatório</button></div></form>`;
  d.showModal();
}
const QUAL_CSS = `<style>
.nc-ficha{border:1px solid #98a2b3;border-radius:8px;padding:12px 14px;margin:0 0 16px;background:#fff}
.nc-ficha h3{margin:0 0 8px;font-size:15px}.nc-meta{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 14px;margin:0 0 10px;font-size:11.5px}
.nc-meta b{display:block;font-size:9.5px;color:#667085;text-transform:uppercase;letter-spacing:.04em;font-weight:700}
.nc-ad{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.nc-lado{border:3px solid #98a2b3;border-radius:6px;padding:8px 10px;background:#fcfcfd}.nc-lado.antes{border-color:#b42318;background:#fffbfa}.nc-lado.depois{border-color:#067647;background:#f6fef9}
.nc-resp-emp{border:2px dashed #98a2b3;border-radius:5px;padding:6px 8px;margin:6px 0;background:#fff}.nc-resp-emp.ok{border:2px solid #067647;background:#ecfdf3}
.nc-lado h4{margin:0 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase}.nc-lado.antes h4{color:#b42318}.nc-lado.depois h4{color:#067647}.nc-lado.depois.pend{border-color:#98a2b3;background:#f9fafb}.nc-lado.depois.pend h4{color:#667085}
.nc-txt{white-space:pre-wrap;margin:2px 0 8px;font-size:12px}.nc-rot{font-size:10px;color:#667085;text-transform:uppercase;font-weight:700;margin:6px 0 2px}
.nc-fotos{display:grid;grid-template-columns:1fr;gap:8px;margin-top:6px}.nc-fotos figure{margin:0;border:1px solid #1f3a5f;border-radius:5px;padding:4px;background:#fff;break-inside:avoid}.nc-fotos.antes figure{border:2px solid #b42318}.nc-fotos.depois figure{border:2px solid #067647}
.nc-fotos .nc-quadro{border:1px solid #cbd5e1;background:#f1f5f9;display:flex;align-items:center;justify-content:center;min-height:90px;padding:2px}
.nc-fotos img{max-width:100%;max-height:230px;width:auto;height:auto;display:block}.nc-fotos figcaption{font-size:10.5px;margin-top:4px}
.nc-vazio{color:#667085;font-style:italic;font-size:11.5px}
tr.qual-linha-resp td{background:#e8f0fe!important}tr.qual-linha-ok td{background:#e6f4ea!important}tr.qual-linha-atraso td{background:#fde8e8!important}tr.qual-linha-pend td{background:#fff0e0!important}
tr.qual-linha-resp td:first-child{box-shadow:inset 4px 0 0 #2563eb}tr.qual-linha-ok td:first-child{box-shadow:inset 4px 0 0 #16a34a}tr.qual-linha-atraso td:first-child{box-shadow:inset 4px 0 0 #dc2626}tr.qual-linha-pend td:first-child{box-shadow:inset 4px 0 0 #ea580c}
.nc-ficha.qual-linha-resp{border-left:6px solid #2563eb}.nc-ficha.qual-linha-resp h3{background:#e8f0fe}.nc-ficha.qual-linha-ok{border-left:6px solid #16a34a}.nc-ficha.qual-linha-ok h3{background:#e6f4ea}
.nc-ficha.qual-linha-atraso{border-left:6px solid #dc2626}.nc-ficha.qual-linha-atraso h3{background:#fde8e8}.nc-ficha.qual-linha-pend{border-left:6px solid #ea580c}.nc-ficha.qual-linha-pend h3{background:#fff0e0}
.nc-ficha h3{padding:5px 8px;border-radius:4px}
.nc-legenda{display:flex;flex-wrap:wrap;gap:12px;font-size:11px;margin:4px 0 10px}.nc-legenda span{display:inline-flex;align-items:center;gap:5px}.nc-legenda i{width:14px;height:12px;border-radius:2px;display:inline-block}
.nc-assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:42px;margin-top:46px}.nc-assinatura{border-top:1px solid #111;text-align:center;padding-top:6px;font-size:11px}
</style>`;
// Fichas antes × depois e tabela resumo das NCs (Relatório de não conformidades e Relatório de qualidade geral)
async function qualBlocos(lista, empresaUnica, comFotos) {
  let uris = new Map(), motivos = new Map();
  if (comFotos) {
    const ids = [...new Set(lista.flatMap(n => qualFotosDe(n.linha)).map(ft => ft.linha))];
    const lote = await qualFotosEmLote(ids);
    uris = lote.uris; motivos = lote.motivos;
    if (lote.falhas.length) toast(`${lote.falhas.length} de ${ids.length} foto(s) não carregaram (${lote.falhas[0].motivo}). Gere o relatório de novo para tentar outra vez.`, true);
  }
  const selo = (t, cor) => `<span class="farol f-${cor}">${esc(t)}</span>`;
  const meta = (rot, val) => `<div><b>${rot}</b>${val}</div>`;
  const fotosHtml = (n, tipo, emp) => {
    const fts = qualFotosDe(n.linha, tipo, emp);
    if (!fts.length) return `<div class="nc-vazio">${tipo === 'antes' ? 'Sem foto do registro.' : 'Sem foto da correção.'}</div>`;
    return `<div class="nc-fotos ${tipo}">${fts.map((ft, i) => `<figure><div class="nc-quadro">${uris.get(ft.linha) ? `<img src="${uris.get(ft.linha)}" alt="Foto ${i + 1}">` : `<span class="nota">${/não encontrada/.test(motivos.get(ft.linha) || '') ? 'arquivo da foto não encontrado no servidor' : 'foto não carregou — gere o relatório de novo'}</span>`}</div><figcaption><b>Foto ${i + 1} de ${fts.length}</b>${ft.legenda ? ' — ' + esc(ft.legenda) : ''}</figcaption></figure>`).join('')}</div>`;
  };
  const ficha = n => { const ec = empresaUnica ? [empresaUnica] : qualEmps(n); return `<div class="nc-ficha ${qualClasseLinha(n)}"><h3>${esc(n.codigo || '')} — ${esc(n.titulo || '')}</h3>
      <div class="nc-meta">${meta(ec.length > 1 ? 'Empresas responsáveis' : 'Empresa responsável', esc(ec.join(' + ')))}${meta('Registrada em', fdA(n.data))}${meta('Local', esc(n.local || '—'))}${meta('Contato', esc(n.responsavel || '—'))}
        ${meta('Gravidade', selo(QUAL_GRAV[n.gravidade] || n.gravidade, QUAL_COR_GRAV[n.gravidade] || 'amarelo'))}${meta('Situação', qualSeloSit(n))}
        ${meta('Prazo para responder', n.prazo ? fdA(n.prazo) + (qualAtrasada(n) ? ' ' + selo('ATRASADA', 'vermelho') : '') : '—')}${meta('Registrada por', esc(n.por || '—'))}</div>
      <div class="nc-ad">
        <div class="nc-lado antes"><h4>Antes — não conformidade</h4>
          <div class="nc-rot">Descrição</div><div class="nc-txt">${esc(n.descricao || n.titulo || '—')}</div>
          ${comFotos ? fotosHtml(n, 'antes') : ''}</div>
        ${(() => { const resp = ec.filter(e => qualRespDe(n, e).acao).length, todas = resp === ec.length;   // verde só com a resposta enviada; sem resposta (ou faltando empresa) fica cinza
          return `<div class="nc-lado depois${todas ? '' : ' pend'}"><h4>Depois — ${todas ? 'resposta' + (ec.length > 1 ? 's das empresas' : ' da empresa') : (resp ? `aguardando ${ec.length - resp} de ${ec.length} empresas` : 'aguardando resposta' + (ec.length > 1 ? ' das empresas' : ' da empresa'))}</h4>`; })()}
          ${ec.map(e => { const r = qualRespDe(n, e), pend = qualPendenteEmp(n, e);
            return `<div class="nc-resp-emp${r.acao ? ' ok' : ''}">${ec.length > 1 ? `<div class="nc-rot">Empresa</div><div class="nc-txt"><b>${esc(e)}</b></div>` : ''}
          ${r.acao ? `<div class="nc-rot">Descrição do que foi feito e corrigido</div><div class="nc-txt">${esc(r.acao)}</div>` : `<div class="nc-vazio">${pend ? 'Aguardando a resposta' + (ec.length > 1 ? ' de ' + esc(e) : ' da empresa') + (n.prazo ? ' até ' + fdA(n.prazo) : '') + '.' : 'Sem resposta registrada.'}</div>`}
          ${r.respondida_em ? `<div class="nc-rot">Respondida</div><div class="nc-txt">${esc(r.respondida_por || '—')} em ${fdA(String(r.respondida_em).slice(0, 10))}${qualRespAtraso(n, r) ? ' — <b>fora do prazo</b>' : ' — dentro do prazo'}</div>` : ''}
          ${comFotos ? fotosHtml(n, 'depois', e) : ''}
          ${r.devolucao && pend ? `<div class="nc-rot">Devolução</div><div class="nc-txt">${esc(r.devolucao)}</div>` : ''}</div>`; }).join('')}
          ${n.situacao === 'concluida' ? `<div class="nc-rot">Análise da gerenciadora</div><div class="nc-txt">✔ Aprovada por ${esc(n.validada_por || '—')} em ${fdA(n.encerrada_em)}${n.ressalva ? `<br><b>Com ressalva:</b> ${esc(n.ressalva)}` : ''}</div>` : ''}</div>
      </div></div>`; };
  const legenda = `<div class="nc-legenda"><span><i style="background:#fff0e0;box-shadow:inset 3px 0 0 #ea580c"></i>Pendente (aguardando resposta / em andamento)</span><span><i style="background:#fde8e8;box-shadow:inset 3px 0 0 #dc2626"></i>Atrasada</span><span><i style="background:#e8f0fe;box-shadow:inset 3px 0 0 #2563eb"></i>Respondida (aguardando aprovação)</span><span><i style="background:#e6f4ea;box-shadow:inset 3px 0 0 #16a34a"></i>Concluída</span></div>`;
  const tabela = l => legenda + `<table><thead><tr><th>Código</th><th>Registrada</th><th>Não conformidade</th><th>Local</th><th>Gravidade</th><th>Situação</th><th>Prazo p/ responder</th><th>Respondida</th><th>O que foi feito e corrigido</th></tr></thead><tbody>${l.map(n =>
    `<tr class="${qualClasseLinha(n)}"><td><b>${esc(n.codigo || '')}</b></td><td>${fdA(n.data)}</td><td>${esc(n.titulo || '')}</td><td>${esc(n.local || '')}</td><td>${selo(QUAL_GRAV[n.gravidade] || n.gravidade, QUAL_COR_GRAV[n.gravidade] || 'amarelo')}</td><td>${qualSeloSit(n)}</td><td>${n.prazo ? fdA(n.prazo) : '—'}${qualAtrasada(n) ? ' ' + selo('ATRASADA', 'vermelho') : ''}</td><td>${(empresaUnica ? [empresaUnica] : qualEmps(n)).map(e => { const r = qualRespDe(n, e), mu = !empresaUnica && qualMulti(n); return `<div>${mu ? `<b>${esc(e)}:</b> ` : ''}${r.respondida_em ? fdA(String(r.respondida_em).slice(0, 10)) + (qualRespAtraso(n, r) ? ' ' + selo('COM ATRASO', 'vermelho') : '') : '—'}</div>`; }).join('')}</td><td>${(empresaUnica ? [empresaUnica] : qualEmps(n)).map(e => { const r = qualRespDe(n, e), mu = !empresaUnica && qualMulti(n); return `<div>${mu ? `<b>${esc(e)}:</b> ` : ''}${r.acao ? `<span class="nc-txt">${esc(r.acao)}</span>${r.respondida_por ? ` <span class="nota">${esc(r.respondida_por)}</span>` : ''}` : '<span class="nota">sem resposta</span>'}</div>`; }).join('')}</td></tr>`).join('')}</tbody></table>`;
  return { ficha, tabela, selo };
}
async function qualHtml(f) {
  const empresaUnica = f.emp || qualMinhaEmpresa();
  const situacoes = Array.isArray(f.sit) ? f.sit : (f.sit ? [f.sit] : []);
  let lista = qualTodas().filter(n => (!empresaUnica || qualDaEmpresa(n, empresaUnica)) && (!situacoes.length || situacoes.some(sit => qualPassaSit(n, sit))) && (!f.ini || (n.data || '') >= f.ini) && (!f.fim || (n.data || '') <= f.fim));
  if (f.id) lista = qualTodas().filter(n => n.linha === f.id);
  if (f.ids) lista = qualTodas().filter(n => f.ids.includes(n.linha));   // só as não conformidades marcadas na lista
  lista.sort((a, b) => (a.codigo || '').localeCompare(b.codigo || '', 'pt', { numeric: true }));   // sempre na ordem dos códigos (o geral não separa por empresa: vai para o cliente)
  const rotulo = n => empresaUnica || qualEmpTxt(n);   // relatório de uma empresa: só ela; geral: a NC com mais de uma empresa sai UMA vez, com a informação das duas
  const r = qualResumo(lista), emps = [...new Set(lista.map(rotulo))];
  const card = (rot, val, sub, cls) => `<div class="card ${cls}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const comFotos = f.fotos !== false;
  const { ficha, tabela, selo } = await qualBlocos(lista, empresaUnica, comFotos);
  const sitNome = k => k === 'pendente' ? 'pendentes' : k === 'atrasada' ? 'resposta atrasada' : (QUAL_SIT[k] || k).toLowerCase();
  const filtroTxt = f.ids ? [empresaUnica ? `Empresa: ${empresaUnica}` : '', `${lista.length} não conformidade(s) selecionada(s)`].filter(Boolean).join(' · ') : [empresaUnica ? `Empresa: ${empresaUnica}` : 'Todas as empresas', situacoes.map(sitNome).join(', '), f.ini ? `de ${fdA(f.ini)}` : '', f.fim ? `até ${fdA(f.fim)}` : ''].filter(Boolean).join(' · ');
  const individual = !!f.id, n0 = individual ? lista[0] : null;
  const corpo = `${QUAL_CSS}<section class="emp-sec"><div class="pag">
    <h1>${individual && n0 ? `Relatório de não conformidade ${esc(n0.codigo || '')}` : 'Relatório de não conformidades'}</h1>
    <p class="sub-cab">${esc((D.obra && D.obra.nome) || '')} · ${esc(individual && n0 ? rotulo(n0) : filtroTxt)}</p>
    ${individual ? '' : `<div class="cards">${card('Não conformidades', nf(r.total, 0), empresaUnica ? esc(empresaUnica) : 'no período', 'az')}${card('Aguardando resposta', nf(r.aguardaResp, 0), 'com a empresa', 'vm')}${card('Respondidas', nf(r.aguardaVal, 0), 'aguardando a gerenciadora', 'am')}${card('Concluídas', nf(r.concl, 0), r.total ? nf(r.concl / r.total * 100, 0) + '% do total' : '—', 'vd')}${card('Em andamento', nf(r.andam, 0), 'empresa tratando', r.andam ? 'am' : 'vd')}</div>`}
    ${individual ? (n0 ? ficha(n0) : '<p class="nota">Não conformidade não encontrada.</p>') : (lista.length ? (empresaUnica ? emps.map(e => { const l = lista.filter(n => rotulo(n) === e); return `<h2>${esc(e)} — ${l.length} não conformidade(s)</h2>${tabela(l)}<h3>Fichas antes × depois, com a resposta da empresa — ${esc(e)}</h3>${l.map(ficha).join('')}`; }).join('') : `<h2>RESUMO — ${lista.length} NÃO CONFORMIDADE(S)</h2>${tabela(lista)}<h3>Fichas antes × depois, com a resposta da empresa</h3>${lista.map(ficha).join('')}`) : '<p class="nota">Nenhuma não conformidade neste filtro.</p>')}
    <div class="nc-assinaturas"><div class="nc-assinatura">Responsável da empresa${individual && n0 ? ' — ' + esc(rotulo(n0)) : (empresaUnica ? ' — ' + esc(empresaUnica) : '')}<br><span class="nota">Nome, assinatura e data</span></div><div class="nc-assinatura">Qualidade / Administração da obra<br><span class="nota">Nome, assinatura e data</span></div></div>
  </div></section>`;
  const emp = individual && n0 ? (empresaUnica || (qualMulti(n0) ? '' : n0.empresa)) : empresaUnica;
  return tplDocumento({ titulo: individual && n0 ? `RNC — ${n0.codigo}` : 'Relatório de não conformidades', subtitulo: `${(D.obra && D.obra.nome) || ''} — ${individual && n0 ? rotulo(n0) : filtroTxt}`,
    meta: 'Qualidade: não conformidades, antes × depois, resposta da empresa e análise da gerenciadora', corpo, empresa: emp || '', publico: 'cliente' });
}
async function qualGerar(f, btn) {
  const rot = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Montando…'; }
  try { await Promise.resolve(carregar()).catch(() => {}); reAbrirPrevia(await qualHtml(f), `Qualidade-${f.id ? 'NC-' + f.id : f.ids ? 'selecionadas' : (f.emp || 'geral')}-${hoje()}.html`, f.id ? 'Relatório de não conformidade' : 'Relatório de não conformidades'); }
  catch (e) { console.error(e); toast('Não foi possível gerar o relatório: ' + (e.message || e), true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = rot; } }
}

// ---------------------------------------------------------------- eventos
document.addEventListener('keydown', ev => {
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('.qual-pizza-fatia')) {
    ev.preventDefault();
    ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
});
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('#qualNova, #qualRel, #qualRelGeral, #qualEmailGeral, #qualEmailNC, #qualRelSel, #qualSelLimpar, #qualFechar, #qualExcluir, #qualRelFechar, [data-qual-rel-cancelar], #qualResponder, #qualSalvarResp, [data-qual-resp-enviar], [data-qual-resp-salvar], #qualValidar, #qualDevolver, #qualReabrir, [data-qual-sub], [data-qual-status], [data-qual-emp], [data-qual-abrir], [data-qual-rnc], [data-qual-fdel], [data-qual-pdel]');
  if (!t) return;
  const d = document.getElementById('dlgNC');
  if (t.id === 'qualNova') qualAbrir(null);
  else if (t.id === 'qualRel') qualRelAbrir();
  else if (t.id === 'qualRelGeral') qualGeralGerar(t);
  else if (t.id === 'qualEmailGeral' || t.id === 'qualEmailNC') {   // mesmo relatório, mas abre a janela de e-mail em vez da visualização
    t.closest('details')?.removeAttribute('open');
    if (typeof reEmailIniciar !== 'function') return toast('Atualize a página (Ctrl+F5) e tente de novo.', true);
    reEmailIniciar('qualidade', () => {});
    if (t.id === 'qualEmailGeral') qualGeralGerar(document.getElementById('qualRelGeral'));
    else { qualRelAbrir(); const ok = document.querySelector('#dlgNCRel .qual-rodape [type=submit]'); if (ok) ok.textContent = 'Continuar para o e-mail'; }
  }
  else if (t.id === 'qualRelSel') { if (QUAL.sel.size) qualGerar({ ids: [...QUAL.sel], emp: qualMinhaEmpresa(), fotos: !QUAL.selSemFotos }, t); }
  else if (t.id === 'qualSelLimpar') { QUAL.sel.clear(); document.querySelectorAll('#tabQual [data-qual-sel]').forEach(c => { c.checked = false; }); qualSelBarra(); }
  else if (t.id === 'qualFechar') { QUAL.fotosPend.forEach(p => URL.revokeObjectURL(p.url)); QUAL.fotosPend = []; d.close(); }
  else if (t.id === 'qualExcluir') { const n = qualTodas().find(x => x.linha === d._id); if (n && confirm(`Excluir a não conformidade ${n.codigo} e as fotos dela? Não há lixeira.`)) qualAcao({ acao: 'excluir', id: n.linha }, () => `${n.codigo} excluída.`); }
  else if (t.id === 'qualResponder') qualAcao({ acao: 'responder', id: d._id, campos: { resposta: (d.querySelector('#qualResposta') || {}).value || '' } }, j => `${j.codigo}: resposta salva e enviada — status RESPONDIDA, aguardando a análise da gerenciadora.`);
  else if (t.id === 'qualSalvarResp') qualAcao({ acao: 'resposta', id: d._id, campos: { resposta: (d.querySelector('#qualResposta') || {}).value || '' } }, j => `${j.codigo}: rascunho da resposta salvo (ainda não enviado).`);
  else if (t.dataset.qualRespEnviar !== undefined || t.dataset.qualRespSalvar !== undefined) {   // NC com várias empresas: enviar/salvar a resposta de uma empresa
    const enviar = t.dataset.qualRespEnviar !== undefined, e = enviar ? t.dataset.qualRespEnviar : t.dataset.qualRespSalvar;
    const ta = [...d.querySelectorAll('.qual-resp-ta')].find(x => x.dataset.emp === e);
    qualAcao({ acao: enviar ? 'responder' : 'resposta', id: d._id, campos: { resposta: (ta || {}).value || '', empresa: e } }, j => enviar ? `${j.codigo}: resposta de ${e} salva e enviada — RESPONDIDA.` : `${j.codigo}: rascunho da resposta de ${e} salvo.`);
  }
  else if (t.id === 'qualValidar') qualAcao({ acao: 'validar', id: d._id, campos: { ressalva: (d.querySelector('#qualMotivo') || {}).value || '' } }, j => `${j.codigo} aprovada${j.ressalva ? ' com ressalva' : ''} e concluída.`);
  else if (t.id === 'qualDevolver') qualAcao({ acao: 'devolver', id: d._id, campos: { motivo: (d.querySelector('#qualMotivo') || {}).value || '', empresa: (d.querySelector('#qualDevEmp') || {}).value || '' } }, j => `${j.codigo} reprovada — voltou para a empresa corrigir.`);
  else if (t.id === 'qualReabrir') { if (confirm('Reabrir esta não conformidade? Ela volta para a empresa responder de novo.')) qualAcao({ acao: 'reabrir', id: d._id }, j => `${j.codigo} reaberta.`); }
  else if (t.id === 'qualRelFechar' || t.dataset.qualRelCancelar !== undefined) { if (typeof reEmailCancelarPendente === 'function') reEmailCancelarPendente(); document.getElementById('dlgNCRel').close(); }
  else if (t.dataset.qualSub !== undefined) {
    QUAL.sub = ['nc','checklist'].includes(t.dataset.qualSub) ? t.dataset.qualSub : 'dashboard';
    renderQualidade();
    document.querySelector(`[data-qual-sub="${QUAL.sub}"]`)?.focus({ preventScroll: true });
  }
  else if (t.dataset.qualStatus !== undefined) {
    if (t.dataset.qualStatusEmp !== undefined) QUAL.emp = t.dataset.qualStatusEmp;
    QUAL.sit = t.dataset.qualStatus;
    QUAL.grav = ''; QUAL.busca = ''; QUAL.sub = 'nc';
    renderQualidade();
    document.getElementById('qualSit')?.focus({ preventScroll: true });
  }
  else if (t.dataset.qualEmp !== undefined) { QUAL.emp = t.dataset.qualEmp; renderQualidade(); }
  else if (t.dataset.qualAbrir) { ev.preventDefault(); qualAbrir(+t.dataset.qualAbrir); }
  else if (t.dataset.qualRnc) qualGerar({ id: +t.dataset.qualRnc, fotos: true }, t);
  else if (t.dataset.qualFdel) qualExcluirFotoSalva(+t.dataset.qualFdel);
  else if (t.dataset.qualPdel !== undefined) { const p = QUAL.fotosPend.splice(+t.dataset.qualPdel, 1)[0]; if (p) URL.revokeObjectURL(p.url); qualDesenharFotos(); }
});
document.addEventListener('submit', ev => {
  if (ev.target.id === 'formNC') { ev.preventDefault(); qualSalvar(ev.target); }
  else if (ev.target.id === 'formNCRel') {
    ev.preventDefault();
    const fd = new FormData(ev.target), d = document.getElementById('dlgNCRel');
    const f = { emp: qualMinhaEmpresa() || fd.get('emp') || '', sit: fd.getAll('sit'), ini: fd.get('ini') || '', fim: fd.get('fim') || '', fotos: fd.get('fotos') === 'on' };
    if (f.ini && f.fim && f.fim < f.ini) { toast('A data final não pode ser antes da inicial.', true); return; }
    d.close(); qualGerar(f, null);
  }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset && t.dataset.qualSel) { t.checked ? QUAL.sel.add(+t.dataset.qualSel) : QUAL.sel.delete(+t.dataset.qualSel); qualSelBarra(); }
  else if (t.id === 'qualSelTodos') { qualFiltradas().forEach(n => { t.checked ? QUAL.sel.add(n.linha) : QUAL.sel.delete(n.linha); }); document.querySelectorAll('#tabQual [data-qual-sel]').forEach(c => { c.checked = QUAL.sel.has(+c.dataset.qualSel); }); qualSelBarra(); }
  else if (t.id === 'qualSelFotos') QUAL.selSemFotos = !t.checked;
  else if (t.id === 'qualChkTodos') { QUAL.chkTodos = t.checked; renderQualidade(); }
  else if (t.dataset && t.dataset.qualSit) qualMudarSituacao(+t.dataset.qualSit, t.value);
  else if (t.id === 'qualSit') { QUAL.sit = t.value; renderQualidade(); }
  else if (t.id === 'qualGrav') { QUAL.grav = t.value; renderQualidade(); }
  else if (t.id === 'qualArqAntes' || (t.dataset && t.dataset.qualArqDepois !== undefined)) { const l = [...t.files], tipo = t.id === 'qualArqAntes' ? 'antes' : 'depois', emp = tipo === 'depois' ? t.dataset.qualArqDepois : ''; t.value = ''; if (l.length) qualAdicionarFotos(l, tipo, emp); }
  else if (t.dataset && t.dataset.qualLeg) qualSalvarLegenda(t);
});
let qualBuscaT = 0;
document.addEventListener('input', ev => {
  if (ev.target.id === 'qualBusca') {
    QUAL.busca = ev.target.value;
    const pos = ev.target.selectionStart;
    clearTimeout(qualBuscaT); qualBuscaT = setTimeout(() => { const ae = document.activeElement; if (ae && ae.id === 'qualBusca') ae.blur(); renderQualidade(); const n = $('#qualBusca'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250);
  }
});
