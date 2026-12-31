'use strict';

// ------------------------------------------------------------ estado
let D = null;            // resposta de /api/dados
let M = null;            // modelo da planilha
let T = null;            // tabelas do sistema (estoque, equipamentos)
let ref = null;          // data de referência / corte
let per = null;          // período do painel {ini, fim}
let painelEmpFiltro = null; // null = Geral (todas), string = nome da empresa
let painelModo = (() => { try { return localStorage.getItem('painelModo') === 'det' ? 'det' : 'exec'; } catch (e) { return 'exec'; } })();   // exec = gestão à vista (padrão); det = tudo
let faseFiltro = '';        // '' = Total, '1' = Fase 1 (Galpão F1), '2' = Fase 2 (Anexos)
// Abas e sub-abas que o administrador ocultou para este usuário (index.php injeta window.UI_OCULTOS; administrador nunca tem ocultações)
const UI_OCULTOS = Object.assign({ abas: [], subs: [] }, window.UI_OCULTOS || {});
const subOculta = (aba, sub) => (UI_OCULTOS.subs || []).includes(aba + ':' + sub);
// Lista [[id, rótulo], ...] sem as sub-abas ocultas (nunca devolve vazio: se tudo foi ocultado, mantém a primeira)
function subsVisiveis(aba, lista) { const v = lista.filter(([k]) => !subOculta(aba, k)); return v.length ? v : lista.slice(0, 1); }
let eqFiltroEmp = '', eqFiltroNome = '', eqFiltroUso = 'todos';
let eqAgrup = 'auto', eqRtGrafico = [];   // agrupamento do gráfico de custo (automático, dia, semana, mês, ano) e os registros do último desenho
let abaAtual = new URLSearchParams(window.location.search).get('aba') || 'tarefas';   // a primeira tela é sempre a das tarefas
let empSel = null;
let filtroImp = 'abertos';
let dpEmpSel = null;
let metasNavDate = null; // null = usa ref global
const pend = new Map();  // `${aba}|${data}|${col}` -> texto digitado
const metasPend = new Map(); // linha -> {meta_dia, du, gap}
const planoPend = new Map(); // 'emp|serv' -> meta_dia digitada
const graficos = {};
let EP = null;           // dados de estoque da planilha (/api/estoque-planilha)
let salvando = false;

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const COR_EMP = { 'EJ': '--ej', 'CMM': '--cmm', 'GLOBO AÇOS': '--ga', 'ESTRUTURA MONTAGENS': '--se' };   // ESTRUTURA MONTAGENS = amarelo (pedido de 2026-12-22)
const API = window.API_BASE || 'api/';
let ONDE = 'na planilha';
const ABAS_PERIODO = new Set(['painel', 'cliente', 'equip', 'tendencia']);
const ABAS_PRODUCAO = new Set(['painel', 'semana', 'lanc', 'apont', 'plan', 'avanco', 'gantt', 'cliente', 'tendencia']);
const ABAS_ESTOQUE = new Set(['estmat', 'estrem', 'estcons', 'estinv', 'estcrit', 'estsis']);


function setMenuCont(id, n) {
  const el = document.getElementById(id); if (!el) return;
  el.textContent = n; el.hidden = !(n > 0);
}
function atualizarIndicadoresMenu() {
  if (typeof qualAtualizarContador === 'function') qualAtualizarContador();
  if (!EP) return;
  const invCrit = (typeof inventarioSoFixadores === 'function' ? inventarioSoFixadores(EP.inventario || [], i => i.tag, i => i.produto || i.material) : (EP.inventario || [])).filter(x => {
    const st = String(x.status || '').toUpperCase(), ac = Number(x.acuracidade ?? 1), acao = String(x.acao || 'OK').trim().toUpperCase();
    return (st && st !== 'CONFORME') || ac < .8 || (acao && acao !== 'OK');
  }).length;
  const falta = (EP.materiais || []).filter(x => Number(x.estoque_pos_baixa || 0) <= 0 || String(x.prioridade || '').toUpperCase() === 'P1' || /FALTA/i.test(String(x.situacao || x.status_logistico || ''))).length;
  setMenuCont('invCritCont', invCrit); setMenuCont('faltaSemanaCont', falta);
  const regras = regrasBaixa(atualizarIndicadoresMenu), prem = regras?.consumo_por_servico?.PREMONTAGEM?.itens || [];
  if (regras) {
    let n = 0; prem.forEach(i => { const r = (EP.remessas?.itens || []).find(x => x.tag === i.codigo); if (Number(r?.total_recebido || 0) <= 0) n++; });
    setMenuCont('fixCritCont', n);
  }
}

// ------------------------------------------------------------ utilidades
const $ = s => document.querySelector(s);
const p2 = n => String(n).padStart(2, '0');
function hoje() { const t = new Date(); return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`; }
function dU(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function add(s, n) { const d = dU(s); d.setUTCDate(d.getUTCDate() + n); if (isNaN(d)) throw new RangeError(`Data inválida: "${s}"`); return d.toISOString().slice(0, 10); }
function dow(s) { return (dU(s).getUTCDay() + 6) % 7; }
function segunda(s) { return add(s, -dow(s)); }
function diasEntre(a, b) { return Math.round((dU(b) - dU(a)) / 864e5); }
const ehISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const minD = (a, b) => (a < b ? a : b);
const maxD = (a, b) => (a > b ? a : b);
function fd(s) { if (!s) return '—'; if (!ehISO(s)) return esc(s); const [, m, d] = s.split('-'); return `${d}/${m}`; }
function fdA(s) { if (!s) return '—'; if (!ehISO(s)) return esc(s); const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; }
function isoDeTexto(t) { const m = t.match(/^(\d{1,2})\/?(\d{1,2})\/?(\d{4})$/); return m ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : null; }
// Os campos de data são tratados por datas_br.js (texto dd/mm/aaaa + calendário); mantida porque várias telas ainda a chamam depois de desenhar.
function patchDatas() { if (typeof datasBrVarrer === 'function') datasBrVarrer(); }
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function nf(v, dec = 0) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: dec }); }
// Regra financeira do sistema: SEMPRE com centavos (R$ 1.234,56), em qualquer tela, relatório ou PDF. rs e rs2 são iguais.
function rs(v) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function rs2(v) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function cap(s) { s = String(s || ''); if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s; return s.toLowerCase().replace(/(^|\s|–|-|\/)(\S)/g, (m, a, b) => a + b.toUpperCase()); }
function cor(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
function corEmp(nome) { return `var(${COR_EMP[nome] || '--fg3'})`; }
function corEmpHex(nome) { return cor(COR_EMP[nome] || '--fg3'); }
function diaUtil(s) { return dow(s) < 5; }
function somarDiasUteis(s, n) { let d = s; n = Math.min(n, 2600); while (n > 0) { d = add(d, 1); if (diaUtil(d)) n--; } return d; }   // teto de ~10 anos: ritmo quase zero gerava ano 10000 e quebrava o Painel
function contarDiasUteis(a, b) { let n = 0; for (let d = add(a, 1); d <= b; d = add(d, 1)) if (diaUtil(d)) n++; return n; }
function inicioMes(s) { return ehISO(s) ? s.slice(0, 8) + '01' : hoje().slice(0, 8) + '01'; }
function fimMes(s) { const d = dU(inicioMes(s)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); }
function datasMes(s) { const a = inicioMes(s), b = fimMes(s), xs = []; for (let d = a; d <= b; d = add(d, 1)) xs.push(d); return xs; }
function diaSemana(s) { return ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][dow(s)] || ''; }
function normEmp(s) { const t = String(s || '').trim().toUpperCase(); return t === 'GA' || t.startsWith('GLOBO') ? 'GLOBO AÇOS' : t; }
function empresasDe(s) {
  const bruto = String(s || '').replace(/\s+(?:E|&|AND)\s+/gi, '/').split(/[\/;,\+]+/);
  const vistos = new Set();
  return bruto.map(normEmp).filter(Boolean).filter(e => { if (vistos.has(e)) return false; vistos.add(e); return true; });
}
const soma0 = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);

// mensagens técnicas do navegador (em inglês) viram texto claro: no iPhone (Safari) uma resposta do servidor que não é JSON
// aparece como "The string did not match the expected pattern"; no Chrome, "Unexpected token <…"
function msgAmigavel(msg) {
  const m = String(msg || '');
  if (/did not match the expected pattern|Unexpected token|is not valid JSON|JSON\.parse|JSON Parse error|Unexpected end of JSON/i.test(m))
    return 'O servidor respondeu de forma inesperada (a resposta veio incompleta ou com erro). Tente de novo em instantes.';
  if (/Failed to fetch|Load failed|NetworkError|network connection was lost/i.test(m))
    return 'Sem conexão com o servidor agora. Confira a internet e tente de novo.';
  return m;
}
function toast(msg, erro = false, duracao) {
  const t = $('#toast');
  msg = msgAmigavel(msg);
  t.textContent = msg;
  t.className = 'toast mostra' + (erro ? ' erro' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.className = 'toast' + (erro ? ' erro' : ''), duracao || (erro ? 6000 : 2600));
}

// ------------------------------------------------------------ regras de baixa (regras_baixa.json)
// Devolve as regras já carregadas; se ainda não, busca uma vez e chama `refazer` ao terminar.
function regrasBaixa(refazer) {
  if (window._regras_baixa) return window._regras_baixa;
  if (!window._regras_pend) {
    window._regras_pend = fetch(API + 'regras-baixa', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : {})
      .catch(() => ({}))
      .then(j => { window._regras_baixa = j; });
  }
  window._regras_pend.then(refazer);
  return null;
}

// ------------------------------------------------------------ scroll topo sincronizado
// Toda tabela larga (.tabela-rolagem) ganha uma barra de rolagem horizontal acima dela, que acompanha a tela
// (fica grudada no topo enquanto a tabela estiver à vista). Reaplica sozinha quando a tela muda (abas,
// filtros, colunas novas), sem precisar ser chamada em cada renderização.
function syncScrollTopo() {
  document.querySelectorAll('.scroll-topo').forEach(t => { const n = t.nextElementSibling; if (!n || !n.classList.contains('tabela-rolagem')) t.remove(); });   // barra que ficou solta (outra barra entrou entre ela e a tabela)
  document.querySelectorAll('.tabela-rolagem').forEach(el => {
    const tem = el.offsetParent !== null && el.scrollWidth > el.clientWidth + 2;
    let topo = el.previousElementSibling;
    if (topo && !topo.classList.contains('scroll-topo')) topo = null;
    if (!tem) { if (topo) topo.remove(); return; }
    if (!topo) {
      topo = document.createElement('div');
      topo.className = 'scroll-topo';
      topo.innerHTML = '<div></div>';
      el.parentNode.insertBefore(topo, el);
      let syncing = false;
      topo.addEventListener('scroll', () => { if (!syncing) { syncing = true; el.scrollLeft = topo.scrollLeft; syncing = false; } });
      el.addEventListener('scroll', () => { if (!syncing) { syncing = true; topo.scrollLeft = el.scrollLeft; syncing = false; } });
    }
    if (topo.scrollLeft !== el.scrollLeft) topo.scrollLeft = el.scrollLeft;
    const w = el.scrollWidth + 'px';
    if (topo.firstChild.style.width !== w) topo.firstChild.style.width = w;
  });
}
let _agendaScroll = 0;
function agendarScrollTopo() {
  if (_agendaScroll) return;
  _agendaScroll = requestAnimationFrame(() => { _agendaScroll = 0; syncScrollTopo(); });
}
function vigiarScrollTopo() {
  const main = document.querySelector('main');
  if (!main) return;
  new MutationObserver(agendarScrollTopo).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', agendarScrollTopo);
  agendarScrollTopo();
}

// ------------------------------------------------------------ dados de produção
function empresa(nome) { return M.empresas.find(e => e.nome === nome); }
// "Telhar" passou a se chamar "Instalação de telhas" (nome do catálogo do BM, GLO-3.2.1-02). Aceita os dois nomes (texto já normalizado por ganNorm).
function ehTelhar(n) { return n.includes('TELHAR') || n === 'INSTALACAO DE TELHAS'; }
// "VIGAS" está contido em "ECLUSA – MONTAGEM DE VIGAS", "PORTARIA – VIGAS E TERÇAS"…: a comparação por trecho de texto fazia a produção (e a medição do BM)
// dos ANEXOS (Eclusa, Portaria, Refeitório, Vestiário, Passarelas, Marquise…) entrar no serviço do galpão (ex.: Vigas do Galpão F1 com 18 un
// quando o galpão montou 4). Serviço lançado em frente anexa só conta para um alvo de nome parecido se for do MESMO anexo ou tiver o MESMO nome.
function servicoLancadoPermitido(s, alvoNome, frenteAlvo) {
  if (!ehFrenteAnexa(s.frente)) return true;
  if (frenteAlvo && ganNorm(s.frente) === ganNorm(frenteAlvo)) return true;
  return ganNorm(s.nome) === ganNorm(alvoNome);
}
// Atividade do catálogo do BM que pertence a um anexo (item 3.3.x: eclusa, portaria, refeitório, vestiário, área de vivência, passarelas, QDF; marquises e HVAC).
function bmAtividadeDeAnexo(a) {
  return /ECLUSA|PORTARIA|REFEITORIO|VESTIARIO|VIVENCIA|PASSARELA|PEDESTRES|MARQUISE|QDF|HVAC|TESTEIRA|PLATIBANDA|ANEXOS|ESCADA/.test(ganNorm(`${a?.item_desc || ''} ${a?.atividade || ''}`));
}
const bmAtividadePermitida = (a, frenteAlvo) => (frenteAlvo && ehFrenteAnexa(frenteAlvo) ? true : !bmAtividadeDeAnexo(a));
function servicoCompat(nomeFonte, nomeAlvo) {
  const f = ganNorm(nomeFonte), a = ganNorm(nomeAlvo);
  if (!f || !a) return false;
  if (f === a) return true;
  const fontePerfil = f.includes('PERFILAG') || f.includes('PERFILAC');
  const alvoPerfil = a.includes('PERFILAG') || a.includes('PERFILAC');
  if (alvoPerfil) return fontePerfil;
  if (ehTelhar(a)) return !fontePerfil && !f.includes('PERFIL') && (f.includes('INSTALACAO DE TELH') || f.includes('INSTALACAO DE ISOLAMENTO ACUSTICO') || f.includes('FACEFELT') || f.includes('MONTAGEM TELH') || f === 'TELHAS' || f === 'TELHA' || f.includes(' TELHAS') || f.includes(' TELHA'));
  return f.includes(a) || a.includes(f);
}
function colDe(e, serv) { const s = e && (e.servicos.find(x => servicoCompat(x.nome, serv) && servicoLancadoPermitido(x, serv, null)) || e.servicos.find(x => servicoCompat(x.nome, serv))); return s ? s.col : null; }
function soma(e, col, ini, fim) {
  let t = 0;
  for (const d in e.registros) {
    if (d >= ini && d <= fim) { const v = e.registros[d].v[col]; if (typeof v === 'number') t += v; }
  }
  return t;
}
const GLOBO_M2_POR_UN = 177.32 * 0.485; // 86,00 m² por telha (177,32 m do eixo A ao H × 0,485 m de largura entre eixos)
function precisaConverterGloboM2(e, servico) {
  return false;
}
function producaoServicoValor(e, sv, ini, fim) {
  return soma(e, sv.col, ini, fim);
}
function bmAtividadeCompatServico(a, servico) {
  const alvo = ganNorm(servico);
  const item = ganNorm(a?.item_desc || '');
  const ativ = ganNorm(a?.atividade || '');
  const ctl = ganNorm(a?.controle || '');
  if (!alvo) return false;
  if (ctl && servicoCompat(ctl, servico)) return true;
  const alvoPerfil = alvo.includes('PERFILAG') || alvo.includes('PERFILAC');
  if (alvoPerfil) return ativ.includes('PERFILAG') || ativ.includes('PERFILAC');
  if (ehTelhar(alvo)) return !ativ.includes('PERFIL') && (ativ.includes('INSTALACAO DE TELH') || ativ.includes('INSTALACAO DE ISOLAMENTO ACUSTICO') || ativ.includes('FACEFELT') || ativ === 'TELHAS' || ativ.includes(' TELHAS'));
  if (servicoCompat(item, servico) || servicoCompat(ativ, servico)) return true;
  return false;
}

function bmTextoAtividade(a) { return ganNorm(`${a?.codigo || ''} ${a?.item || ''} ${a?.item_desc || ''} ${a?.atividade || ''} ${a?.controle || ''} ${a?.obs || ''}`); }
function bmAtividadeFase(a) {
  const t = bmTextoAtividade(a);
  if (t.includes('FASE 2') || t.includes('F2') || t.includes('EIXO 21') || t.includes('EIXOS 21') || t.includes('21 A') || t.includes('21 AO')) return '2';
  if (t.includes('FASE 1') || t.includes('F1') || t.includes('EIXO 11') || t.includes('EIXOS 11') || t.includes('11 A 20') || t.includes('11 AO 20')) return '1';
  return '';
}
function bmAtividadePertenceFase(a, fase) {
  if (!fase) return true;
  const f = bmAtividadeFase(a);
  return !f || f === String(fase);
}
function bmCatalogoServico(servico, fase = '') {
  const alvo = ganNorm(servico);
  return bmTab('bm_atividades').filter(a => {
    if (!bmAtividadePertenceFase(a, fase)) return false;
    const emp = ganNorm(a.empresa), txt = bmTextoAtividade(a), ativ = ganNorm(a.atividade || '');
    const itemCobGalpao = txt.includes('COBERTURA DO GALPAO EM TELHA ZIPADA') || txt.includes('COBERTURA DO GALPAO EM TELHA');
    if ((alvo.includes('PERFILAG') || alvo.includes('PERFILAC'))) return emp === 'GLOBO ACOS' && itemCobGalpao && (ativ.includes('PERFILAG') || ativ.includes('PERFILAC'));
    if (ehTelhar(alvo)) return emp === 'GLOBO ACOS' && itemCobGalpao && !ativ.includes('PERFIL') && (ativ.includes('INSTALACAO DE TELH') || ativ.includes('INSTALACAO DE ISOLAMENTO ACUSTICO') || ativ.includes('FACEFELT'));
    if (alvo === 'FECHAMENTO') return emp === 'GLOBO ACOS' && !itemCobGalpao && (txt.includes('FECHAMENTO LATERAL') || txt.includes('RUFO') || txt.includes('RUFOS'));
    if (alvo.includes('FECH LATERAL ESTRUTURA') || alvo.includes('FECHAMENTO LATERAL ESTRUTURA')) return txt.includes('FECHAMENTO LATERAL') && !ativ.includes('TELHA');   // qualquer empresa com o item (EJ, CMM, Globo, copiada…)
    return false;
  });
}
function contratoCatalogoServico(servico, fase = '') {
  const ats = bmCatalogoServico(servico, fase);
  const alvo = ganNorm(servico);
  if (ehTelhar(alvo)) return ats.length ? Math.max(...ats.map(a => Number(a.qtd) || 0)) : 0;
  return soma0(ats, a => Number(a.qtd) || 0);
}
function servicoUsaCatalogoM2(servico) {
  const s = ganNorm(servico);
  return s.includes('PERFILAG') || s.includes('PERFILAC') || ehTelhar(s) || s === 'FECHAMENTO' || s.includes('FECH LATERAL ESTRUTURA') || s.includes('FECHAMENTO LATERAL ESTRUTURA');
}
function bmApontamentoServicoValor(a, quantidade, servico) {
  const emp = normEmp(a?.empresa || '');
  const un = bmNormUn(a?.unidade || '');
  const qtd = Number(quantidade) || 0;
  const alvo = ganNorm(servico);
  return qtd;
}
function prodServicoBm(servico, empresaNome, ini, fim) {
  if (!T || !Array.isArray(T.bm_atividades) || !Array.isArray(T.bm_apontamentos)) return 0;
  const atividades = T.bm_atividades.filter(a => (!empresaNome || normEmp(a.empresa) === normEmp(empresaNome)) && bmAtividadeCompatServico(a, servico) && bmAtividadePermitida(a, null));
  if (!atividades.length) return 0;
  const porCod = new Map(atividades.map(a => [String(a.codigo), a]));
  let t = 0;
  T.bm_apontamentos.forEach(x => {
    const a = porCod.get(String(x.codigo));
    if (!a || !x.data || x.data < ini || x.data > fim) return;
    t += bmApontamentoServicoValor(a, x.quantidade, servico);
  });
  return t;
}
function prodServico(servico, empresaNome, ini, fim) {
  let t = 0;
  M.empresas.forEach(e => {
    if (empresaNome && e.nome !== empresaNome) return;
    e.servicos.filter(s => servicoCompat(s.nome, servico) && servicoLancadoPermitido(s, servico, null)).forEach(s => t += producaoServicoValor(e, s, ini, fim));
  });
  return t + prodServicoBm(servico, empresaNome, ini, fim);
}
function metasSemana(r) { const s = segunda(r); return M.metas.filter(m => m.inicio === s); }
const metaSemanaTotal = m => m.meta_dia * m.du + (m.gap || 0);

function diasDecorridos(m, r) {
  if (r < m.inicio) return 0;
  const lim = minD(r, m.fim);
  let n = 0;
  for (let d = m.inicio; d <= lim; d = add(d, 1)) if (diaUtil(d)) n++;
  return m.du ? Math.min(n, m.du) : n;
}

function kpi(m, r) {
  const e = empresa(m.empresa), col = colDe(e, m.servico);
  const semana = metaSemanaTotal(m);
  const dec = diasDecorridos(m, r);
  const prevAte = m.du ? semana * dec / m.du : 0;
  const real = col && r >= m.inicio ? soma(e, col, m.inicio, minD(r, m.fim)) : 0;
  const realSemana = col ? soma(e, col, m.inicio, m.fim) : 0;
  const pct = prevAte > 0 ? real / prevAte * 100 : null;
  return { m, e, col, semana, prevAte, real, realSemana, pct, dec };
}

// Previsto distribuído pelos dias úteis de cada semana de meta.
function diasMeta(m) {
  if (!m._d) { const ds = []; for (let d = m.inicio; d <= m.fim && ds.length < (m.du || 0); d = add(d, 1)) if (diaUtil(d)) ds.push(d); m._d = ds; }
  return m._d;
}
function prevMeta(m, ini, fim) {
  const ds = diasMeta(m);
  return ds.length ? metaSemanaTotal(m) / ds.length * ds.filter(d => d >= ini && d <= fim).length : 0;
}
function paresMeta() {
  const vistos = new Map();
  M.metas.forEach(m => { const k = m.empresa + '|' + m.servico; if (!vistos.has(k)) vistos.set(k, [m.empresa, m.servico]); });
  let pares = [...vistos.values()];
  if (faseFiltro) {
    const svDaFase = new Set(
      M.empresas.flatMap(e => e.servicos.filter(sv => faseItem(sv.frente) === faseFiltro).map(sv => sv.nome))
    );
    pares = pares.filter(([, serv]) => svDaFase.has(serv));
  }
  return pares;
}
function kpiPer(emp, serv, ini, fim, corte) {
  const tot = telharM2(emp, serv, ini, fim);   // telhas da Globo: previsto e realizado em m² (catálogo do BM)
  if (tot) {
    const ate = minD(fim, corte), t = corte < ini ? { prev: 0, real: 0 } : telharM2(emp, serv, ini, ate) || { prev: 0, real: 0 };
    return { emp, serv, e: empresa(emp), col: colDe(empresa(emp), serv), prevTotal: tot.prev, prev: t.prev, real: t.real, pct: t.prev > 0 ? t.real / t.prev * 100 : null, un: 'm²' };
  }
  const e = empresa(emp), col = colDe(e, serv);
  const ms = M.metas.filter(m => m.empresa === emp && m.servico === serv && m.fim >= ini && m.inicio <= fim);
  const prevTotal = soma0(ms, m => prevMeta(m, ini, fim));
  const prev = corte < ini ? 0 : soma0(ms, m => prevMeta(m, ini, minD(fim, corte)));
  const real = col && corte >= ini ? soma(e, col, ini, minD(fim, corte)) : 0;
  return { emp, serv, e, col, prevTotal, prev, real, pct: prev > 0 ? real / prev * 100 : null };
}

function farol(pct, semMeta) {
  if (semMeta) return ['pendente', 'SEM META'];
  if (pct == null) return ['pendente', 'PENDENTE'];
  if (pct >= 100) return ['verde', 'VERDE'];
  if (pct >= 90) return ['amarelo', 'AMARELO'];
  return ['vermelho', 'VERMELHO'];
}
function farolHtml(pct, semMeta) { const [c, t] = farol(pct, semMeta); return `<span class="farol f-${c}">${t}</span>`; }
const corte = () => minD(per.fim, ref);

// ------------------------------------------------------------ comunicação
function saneDatasModelo() {
  const iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(dU(v));
  const ruins = [];
  [['M.cliente', M.cliente, ['inicio_plan', 'prazo']], ['M.metas', M.metas, ['inicio', 'fim']]].forEach(([nome, arr, campos]) => {
    (arr || []).forEach((x, i) => campos.forEach(c => { if (x && x[c] && !iso(x[c])) { ruins.push(`${nome}[${i}].${c} = "${x[c]}"${x.servico ? ' (' + x.servico + ')' : ''}`); x[c] = null; } }));
  });
  if (ruins.length) { console.warn('Datas inválidas ignoradas:', ruins); setTimeout(() => toast(`${ruins.length} data(s) inválida(s) ignorada(s): ${ruins.slice(0, 3).join('; ')}. Corrija em Metas.`, true, 15000), 500); }
}
// lê o JSON de uma resposta; corpo que não é JSON (página de erro do servidor, conexão cortada no celular) vira erro claro
async function lerJson(r, oque) {
  const txt = await r.text();
  try { return JSON.parse(txt); }
  catch (_) {
    const e = new Error(`O servidor não respondeu direito ${oque} (HTTP ${r.status}${txt ? '' : ', resposta vazia'}). Tente de novo em instantes.`);
    e.semJson = true; throw e;
  }
}
async function carregar() {
  // até 3 tentativas: no celular a resposta (grande) às vezes chega cortada ou o servidor devolve uma página de erro momentânea
  let r, j;
  for (let t = 1; ; t++) {
    try {
      r = await fetch(API + 'dados', { cache: 'no-store' });
      if (r.status === 401) { location.href = 'login.php'; return; }
      j = await lerJson(r, 'ao atualizar os dados da obra');
      if (!r.ok && r.status >= 500 && t < 3) throw Object.assign(new Error(j.erro || 'Falha ao ler a planilha'), { semJson: true });
      break;
    } catch (e) {
      if (t >= 3 || !(e.semJson || e instanceof TypeError)) throw e;
      await new Promise(ok => setTimeout(ok, 1200 * t));
    }
  }
  if (!r.ok) throw new Error(j.erro || 'Falha ao ler a planilha');
  GAN_REC.carregada=false; GAN_REC.erro='';
  D = j; if (j.codigo && !CODIGO) CODIGO = j.codigo; M = j.modelo; T = M.tabelas || { materiais: [], movimentos: [], equipamentos: [], usos: [] };
  ['bm_atividades', 'bm_periodos', 'bm_apontamentos', 'bm_deducoes', 'bm_fechamentos', 'bm_fech_atividades',
   'estoque_eventos', 'estoque_remessas', 'estoque_inventario', 'apontamentos', 'rdo_dias', 'rdo_fotos', 'nao_conformidades', 'nc_fotos', 'equipamento_docs'].forEach(k => T[k] ||= []);
  if (typeof PL !== 'undefined') PL._atv = null;   // lançamentos novos: refaz as atividades/realizado dos planos 5W2H
  saneDatasModelo();   // data digitada errada em Metas/Metas cliente não pode derrubar o Painel
  M.cliente = (M.cliente || []).filter(c => !ehGalpaoFase2(c.frente));   // a Fase 2 do galpão não é usada: o contrato total fica numa linha só, a da cobertura (Fase 1)
  M.cliente = eclusaSepararCliente(M.cliente);   // Eclusa – Vigas e Joists vira dois itens (vigas 9 un, joists 18 un)
  if (!empSel || !M.empresas.some(e => e.aba === empSel)) empSel = M.empresas[0]?.aba;
  $('#arquivoTxt').textContent = `${j.arquivo} · gravada em ${new Date(j.modificado).toLocaleString('pt-BR')}`;
  $('#pontoSync').className = 'ponto ok';
  $('#faixaExterna').hidden = true;
  const rec = j.recursos || {};
  ONDE = rec.online ? 'no sistema' : 'na planilha';
  document.querySelectorAll('.btn-salvar-destino').forEach(b => b.textContent = rec.online ? 'Salvar' : 'Salvar na planilha');
  $('#btnImportarEq').hidden = rec.importar_mensal === false;
  if (j.usuario) {
    const u = j.usuario;
    window.USUARIO_PERFIL = u.perfil;
    window.USUARIO_EMPRESA = u.empresa || '';
    window.USUARIO_EMPRESA_NOME = u.empresa_nome || 'Sem empresa vinculada';
    window.USUARIO_RESTRITO = u.empresa_restrita || '';   // empresa a que a visão fica restrita ('' = enxerga tudo, ex.: obra criada pela própria empresa)
    if (typeof tplIdentidadeCarregar === 'function') tplIdentidadeCarregar();
    $('#usuarioBox').hidden = false;
    $('#usuarioBox').innerHTML = `<button type="button" class="tf-chat-btn" id="tfChatBtn" title="Mensagens das tarefas e do mural">💬 <span>Mensagens</span><span class="tf-chat-badge" id="tfChatBadge" hidden>0</span></button><span>${esc(u.nome)} · ${esc(u.empresa_nome || 'Sem empresa vinculada')}</span><a href="dashboard_admin.php">${u.perfil === 'admin' ? 'Dashboard geral' : 'Meu dashboard'}</a>${u.perfil === 'admin' ? '<a href="admin.php">Administração</a>' : ''}<a href="sair.php">Sair</a>`;
    if (typeof tfChatPintar === 'function') tfChatPintar();
    const menuDash = document.getElementById('menuDashboardGeral');
    if (menuDash) menuDash.textContent = u.perfil === 'admin' ? 'Dashboard geral' : 'Meu dashboard';
    document.body.classList.toggle('somente-leitura', u.perfil === 'leitura');
    const mods = Array.isArray(u.modulos) ? u.modulos : ['producao','suprimentos','consumo','financeiro','gestao'];
    document.querySelectorAll('.sidebar-titulo[data-grupo]').forEach(t => {
      const grupo = t.dataset.grupo;
      if (grupo === 'geral') return;   // área Geral (Tutorial, Configurações): todos os usuários
      const caixa = t.closest('.sidebar-grupo');
      if (caixa) caixa.hidden = !mods.includes(grupo);
    });
    document.querySelectorAll('.sidebar-titulo[data-grupo]').forEach(t => {   // área em que o administrador ocultou todas as abas
      const caixa = t.closest('.sidebar-grupo');
      if (caixa && !caixa.hidden && t.dataset.grupo !== 'geral' && t.dataset.grupo !== 'sesmt' && !caixa.querySelector('button[data-aba]')) caixa.hidden = true;
    });
    const ativa = document.querySelector('.sidebar-grupo:not([hidden]) button[data-aba]');
    if (ativa && (!document.querySelector(`button[data-aba="${abaAtual}"]`) || document.querySelector(`button[data-aba="${abaAtual}"]`).closest('.sidebar-grupo')?.hidden)) {
      abaAtual = ativa.dataset.aba;
    }
  }
  if (rec.exportar) { $('#usuarioBox').hidden = false; $('#usuarioBox').innerHTML = '<a href="api/exportar">Exportar dados para o sistema online</a>'; }
  preencherListas();
  renderTudo();
  if (typeof qualAtualizarContador === 'function') qualAtualizarContador();
  if (typeof qualAvisoNovas === 'function') qualAvisoNovas();   // aviso vermelho só quando chega uma NC nova (não a cada entrada)
  fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { EP = j; atualizarIndicadoresMenu(); if (ABAS_ESTOQUE.has(abaAtual)) renderEstoquePlanilha(); if (abaAtual === 'estvinc' || abaAtual === 'estpronto' || abaAtual === 'estsol') renderAba(); }).catch(() => {});
}

async function postar(url, corpo) {
  salvando = true;
  try { return await postarBruto(url, corpo); } finally { salvando = false; }
}

async function postarBruto(url, corpo) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: JSON.stringify(corpo) });
  if (r.status === 401) { location.href = 'login.php'; throw new Error('Sessão expirada'); }
  const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor' }));
  if (!r.ok) throw new Error(j.erro || 'Falha ao gravar');
  if (j.versao && D) D.versao = j.versao;
  return j;
}

// Situação da atualização automática do programa (só existe no servidor local)
async function mostrarAtualizacao() {
  try {
    const r = await fetch(API + 'atualizacao', { cache: 'no-store' });
    if (!r.ok) return;
    const e = await r.json(), el = $('#atualiz');
    if (e.online) { el.hidden = true; return; }   // sistema online: sempre na versão publicada, sem texto na tela
    el.hidden = false;
    const ver = e.codigo ? e.codigo.slice(0, 7) : '—';
    const quando = e.verificado_em ? Math.max(0, Math.round((e.agora - e.verificado_em) / 60)) : null;
    const ha = quando == null ? '' : quando < 1 ? 'agora há pouco' : `há ${quando} min`;
    let txt, cls = '';
    if (e.online) txt = 'Sistema online · sempre na versão publicada';
    else if (!e.ativo) { txt = `Programa ${ver} · atualização automática desligada`; cls = 'aviso'; }
    else if (e.resultado === 'erro') { txt = `Programa ${ver} · sem conseguir atualizar: ${e.detalhe}`; cls = 'erro'; }
    else txt = `Programa ${ver} · atualização automática ligada · conferido ${ha}`;
    $('#atualizTxt').textContent = txt;
    el.className = 'arquivo atualiz ' + cls;
    $('#btnAtualizar').hidden = !e.ativo || !!e.online;
  } catch { }
}
async function verificarAtualizacaoAgora() {
  const b = $('#btnAtualizar'); b.disabled = true; b.textContent = 'Verificando…';
  try {
    const antes = CODIGO;
    const e = await postar(API + 'atualizacao/verificar', {});
    await mostrarAtualizacao();
    if (e.resultado === 'erro') toast(e.detalhe, true, 9000);
    else if (e.codigo && e.codigo !== antes) toast('Nova versão instalada. Atualizando a tela…', false, 3000);
    else toast('O programa já está na versão mais recente.');
  } catch (err) { toast(err.message, true); }
  b.disabled = false; b.textContent = 'Verificar atualização';
}
let CODIGO = null, avisouCodigo = false;   // versão do código carregada nesta página
// Uso simultâneo: quando outro usuário grava, esta tela se atualiza SOZINHA e em silêncio, só quando quem está usando não está no meio de nada
// (sem aviso, sem recarregar por cima do que está sendo digitado, selecionado ou aberto).
let ultimaInteracao = 0;
function usuarioOcupado(ociosoMs = 15000) {
  if (pend.size || metasPend.size || bmPend.size) return true;                       // lançamentos digitados e ainda não salvos
  if (Date.now() - ultimaInteracao < ociosoMs) return true;                            // digitou/clicou há pouco
  if (document.querySelector('dialog[open], .modal-fundo.aberto, .pl-modal-fundo')) return true;   // janela de edição aberta
  if (typeof PL !== 'undefined' && PL.wiz) return true;                                // assistente de planejamento
  if (typeof apEst !== 'undefined' && (apEst.sel.size || apEst.mapaJ.size || apEst.mapaV.size || apEst.frente.size || apEst.histSel.size)) return true;   // peças marcadas no apontamento
  const a = document.activeElement;
  return !!(a && /^(TEXTAREA)$/.test(a.tagName)) || !!(a && a.isContentEditable);
}
async function verificarVersao() {
  if (salvando || !D) return;
  try {
    const r = await fetch(API + 'versao', { cache: 'no-store' });
    const j = await r.json();
    $('#pontoSync').className = 'ponto ok';
    $('#arquivo').classList.remove('sem-conexao');
    // versão nova do programa instalada: recarrega em silêncio, só depois de 1 minuto sem uso e sem nada pendente/aberto
    if (j.codigo) {
      if (!CODIGO) CODIGO = j.codigo;
      else if (j.codigo !== CODIGO && !usuarioOcupado(60000)) { location.reload(); return; }
    }
    // dados gravados por outro usuário: atualiza em silêncio quando a pessoa estiver livre (senão tenta de novo no próximo ciclo)
    if (j.versao !== D.versao && !usuarioOcupado()) await carregar();
  } catch {
    $('#pontoSync').className = 'ponto erro';
    $('#arquivoTxt').textContent = 'Sem conexão com o programa. Verifique se a janela do servidor está aberta.';
    $('#arquivo').classList.add('sem-conexao');
  }
}
['keydown', 'input', 'pointerdown', 'paste'].forEach(ev => document.addEventListener(ev, () => { ultimaInteracao = Date.now(); }, true));

// empresas que aparecem nas listas: na G200 (obra antiga) as fixas EJ/CMM/GLOBO; em obra nova, só as cadastradas nela
const obraLegada = () => !!M.cronograma_padrao;
const empresasDaObra = () => (M.empresas || []).map(e => e.nome);
// empresa inativa (obra 198: EJ): sai das opções para itens NOVOS; o que ela já executou, lançou e registrou (catálogo, lançamentos, BM, relatórios) continua
const empInativa = n => { const ina = (M.empresas_inativas || []).map(normEmp); return !!ina.length && String(n || '').split('/').some(p => ina.includes(normEmp(p))); };
const empresasAtivas = () => empresasDaObra().filter(n => !empInativa(n));
function preencherListas() {
  const minhaE = window.USUARIO_RESTRITO ? normEmp(window.USUARIO_RESTRITO) : '';   // usuário de empresa só vê o nome da própria empresa nas listas
  const serv = new Set(), emps = new Set(minhaE ? [minhaE] : obraLegada() ? ['EJ', 'CMM', 'GLOBO AÇOS', 'EJ/CMM', 'CMM/GLOBO AÇOS', ...Object.keys(bmAvancoCfg())] : []);
  M.empresas.forEach(e => { emps.add(e.nome); e.servicos.forEach(s => serv.add(s.nome)); });
  M.impactos.forEach(i => i.servico && serv.add(String(i.servico).toUpperCase()));
  if (!minhaE && obraLegada()) T.usos.forEach(u => u.empresa && emps.add(u.empresa));
  $('#listaServicos').innerHTML = [...serv].sort().map(n => `<option value="${esc(n)}">`).join('');
  $('#listaSetores').innerHTML = [...new Set([...SETORES_IMPACTO, ...M.impactos.map(i => String(i.setor || '').trim()).filter(Boolean)])].map(n => `<option value="${esc(n)}">`).join('');
  $('#listaEmpresas').innerHTML = [...emps].filter(n => minhaE || !empInativa(n)).sort().map(n => `<option value="${esc(n)}">`).join('');
  $('#listaEquip').innerHTML = T.equipamentos.map(e => `<option value="${esc(e.equipamento)}">`).join('');
}

// ------------------------------------------------------------ navegação e período
let planSub = 'principal';
function mudarAba(nome) {
  if (nome === 'metas') { nome = 'plan'; planSub = 'metas'; }
  if (nome === 'plan') {
    const metas = planSub === 'metas' && !UI_OCULTOS.abas.includes('metas');
    $('#planPrincipal').hidden = metas;
    $('#aba-metas').hidden = !metas;
    document.querySelectorAll('[data-plan-sub]').forEach(b => {
      b.hidden = b.dataset.planSub === 'metas' && UI_OCULTOS.abas.includes('metas');
      b.classList.toggle('ativa', b.dataset.planSub === (metas ? 'metas' : 'principal'));
    });
  }
  abaAtual = nome;
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === nome));
  document.querySelectorAll('.top-aberto').forEach(x => x.classList.remove('top-aberto'));   // menu superior: fecha a lista depois de escolher
  document.querySelectorAll('.sidebar-titulo.area-ativa').forEach(x => x.classList.remove('area-ativa'));
  document.querySelector('#abas button.ativa')?.closest('.sidebar-grupo')?.querySelector('.sidebar-titulo')?.classList.add('area-ativa');
  document.querySelectorAll('main > section').forEach(s => s.hidden = s.id !== 'aba-' + nome);
  const emPeriodo = ABAS_PERIODO.has(nome) || (nome === 'plan' && !$('#aba-metas').hidden);
  const emProducao = ABAS_PRODUCAO.has(nome);
  // a Fase 2 do galpão saiu das linhas (2026-10-31): o filtro Total/Fase 1/Fase 2 não tem mais uso e a faixa só aparece nas abas com período
  void emProducao; faseFiltro = '';
  $('#barraPeriodo').hidden = !emPeriodo;
  const pc = $('#perControles');
  if (pc) pc.style.display = emPeriodo ? 'contents' : 'none';
  $('#faseCaixa').hidden = true;
  try { localStorage.setItem('obra198_aba', nome); } catch { }
  renderAba();
}

function atualizarFaseCaixa() {
  const labels = { '': 'Total', '1': 'Fase 1', '2': 'Fase 2' };
  const el = $('#faseCaixaTxt');
  if (el) el.textContent = labels[faseFiltro] ?? 'Total';
}

function atualizarBotoesSegFase() {
  atualizarFaseCaixa();
}

function definirRef(d) {
  if (!ehISO(d)) return;
  ref = d;
  if (typeof PL !== 'undefined') PL._atv = null;
  $('#refData').value = d;
  const s = segunda(d);
  $('#semanaTxt').textContent = `Semana ${fdA(s)} a ${fdA(add(s, 6))}`;
  definirPeriodo(s, add(s, 6), 'semana');
}

function definirPeriodo(ini, fim, atalho) {
  if (!ehISO(ini) || !ehISO(fim)) return;
  if (fim < ini) [ini, fim] = [fim, ini];
  per = { ini, fim };
  $('#perIni').value = ini; $('#perFim').value = fim;
  patchDatas();
  document.querySelectorAll('#perAtalhos button').forEach(b => b.classList.toggle('ativa', b.dataset.p === atalho));
  $('#perTxt').textContent = `${diasEntre(ini, fim) + 1} dias · ${contarDiasUteis(add(ini, -1), fim)} dias úteis · resultados apurados até ${fdA(minD(fim, ref))}`;
  renderTudo();
}

function atalhoPeriodo(p) {
  const s = segunda(ref);
  if (p === 'semana') return definirPeriodo(s, add(s, 6), p);
  if (p === 'mes') { const ini = ref.slice(0, 8) + '01'; const d = dU(ini); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return definirPeriodo(ini, d.toISOString().slice(0, 10), p); }
  if (p === '30') return definirPeriodo(add(ref, -29), ref, p);
  if (p === 'obra') return definirPeriodo(M?.datas[0] || add(ref, -90), ref, p);
}

function renderTudo() {
  if (!M) return;
  const abertos = impactosComAutomaticos().filter(i => !i.solucionado).length;
  $('#impCont').hidden = !abertos; $('#impCont').textContent = abertos;
  const rExt = estoqueExternoResumo();
  // Badge de Materiais = somente as linhas vermelhas exibidas em Materiais.
  // Inventário, fixadores e baixa automática possuem seus próprios indicadores.
  const faltaMateriais = estoqueLinhas().filter(l => l.nivel === 'vermelho').length;
  $('#estCont').hidden = !faltaMateriais; $('#estCont').textContent = faltaMateriais;
  atualizarPendentes();
  renderAba();
}

function renderAba() {
  if (!M) return;
  try {
  // cada aba é chamada só quando é a atual: um script que não carregou (ex.: tarefas.js) deixa de derrubar TODAS as telas
  const ABAS = { tarefas: () => renderTarefas(), painel: () => renderPainel(), semana: () => renderSemana(), lanc: () => renderLanc(), avanco: () => renderAvanco(), cliente: () => renderCliente(), gantt: () => renderGantt(),
     estmat: () => renderEstMateriais(), estrem: () => renderEstRemessas(), estcons: () => renderEstConsumo(), estinv: () => renderEstInventario(), estcrit: () => renderEstCriticos(), estsis: () => renderEstoque(), estvinc: () => renderVinculos(), estpronto: () => renderPronto(), estsol: () => renderSolicitacao(), estoe: () => renderRemessasOE(), envios: () => renderEnvios(),
     equip: () => renderEquip(), bm: () => renderBM(), metas: () => renderMetas(), impactos: () => renderImpactos(), dp: () => renderDP(), tendencia: () => renderTendencia(), proj: () => renderProjecao(), cff: () => renderCff(), contaspagar: () => renderContasPagar(), custosativ: () => renderCustosAtividades(), apont: () => renderApont(), rdo: () => renderRdo(), m3d: () => renderModelo3d(), qualidade: () => renderQualidade(), sesmtocorr: () => renderSesmtOcorr(),
     plan: () => $('#aba-metas').hidden ? renderPlanejamento() : renderMetas(), config: () => renderConfig(), tutorial: () => renderTutorial() };
  const rendFn = ABAS[abaAtual];
  if (!rendFn) return;
  const exigido = { tarefas: ['renderTarefas', 'tarefas.js'], rdo: ['renderRdo', 'rdo.js'], m3d: ['renderModelo3d', 'modelo3d.js'], qualidade: ['renderQualidade', 'qualidade.js'], sesmtocorr: ['renderSesmtOcorr', 'sesmt_aba.js'], cff: ['renderCff', 'cff.js'], contaspagar: ['renderContasPagar', 'contas_pagar.js'], custosativ: ['renderCustosAtividades', 'custos_atividades.js'], proj: ['renderProjecao', 'projecao.js'], plan: ['renderPlanejamento', 'planos.js'], estvinc: ['renderVinculos', 'vinculos.js'], estpronto: ['renderPronto', 'vinculos.js'], estsol: ['renderSolicitacao', 'solicitacao.js'], envios: ['renderEnvios', 'envios.js'], estoe: ['renderRemessasOE', 'remessas_oe.js'], config: ['renderConfig', 'config.js'], tutorial: ['renderTutorial', 'tutorial.js'] }[abaAtual];
  if (exigido && typeof window[exigido[0]] !== 'function') {   // o arquivo da aba não foi carregado (rede/cache): busca de novo uma vez e redesenha
    const chave = '_script_' + exigido[1];
    if (window[chave] === 'carregando') return;   // já está buscando; redesenha quando chegar
    if (!window[chave]) {
      window[chave] = 'carregando';
      const sc = document.createElement('script');
      sc.src = exigido[1] + '?r=' + Date.now();
      sc.onload = () => { window[chave] = 'ok'; document.querySelectorAll('.erro-aba').forEach(e => e.remove()); if (typeof tfCarregar === 'function' && exigido[1] === 'tarefas.js') tfCarregar(true).then(() => { if (typeof tfAvisoAoAbrir === 'function') tfAvisoAoAbrir(); renderAba(); }); else renderAba(); };
      sc.onerror = () => { window[chave] = 'erro'; renderAba(); };
      document.head.appendChild(sc);
      return;
    }
    throw new Error('O arquivo ' + exigido[1] + ' não carregou. Atualize a página (Ctrl+F5); se continuar, avise o administrador.');
  }
  rendFn();
  } catch (err) {   // um erro de desenho não pode deixar a aba em branco sem explicação: mostra o que houve (e segue com o resto do carregamento)
    console.error('Erro ao desenhar a aba', abaAtual, err);
    const sec = document.getElementById('aba-' + abaAtual);
    if (sec) { sec.querySelector('.erro-aba')?.remove(); const e = document.createElement('div'); e.className = 'aviso erro-aba'; e.style.cssText = 'margin:12px 0;padding:10px 14px;border:1px solid #b42318;background:#fff1f0;color:#7a1a12;border-radius:6px;font-size:13px'; e.innerHTML = `<b>Não foi possível montar esta tela.</b> ${esc(String(err && err.message || err))}<br><span class="nota">Detalhe: ${esc(String(err && err.stack || '').split('\n').slice(0, 8).join(' | '))}</span>`; sec.prepend(e); }
  }
  requestAnimationFrame(syncScrollTopo);
  if (!obraLegada()) obraSemNomesG200(document.getElementById('aba-' + abaAtual));
}

// Obra nova: o contrato da medição não é da Rótula (nome que veio da G200). Troca só o TEXTO visível; os dados não mudam.
function obraSemNomesG200(raiz) {
  if (!raiz || abaAtual === 'config' || abaAtual === 'tutorial') return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const mud = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (/R[ÓO]TULA/.test(n.nodeValue) && !n.parentElement.closest('input,textarea,select,option')) mud.push(n);
  mud.forEach(n => { n.nodeValue = n.nodeValue
    .replace(/\s*\((?:contrato )?R[ÓO]TULA\)/g, '').replace(/contrato R[ÓO]TULA/gi, 'contrato').replace(/Contrato R[ÓO]TULA/g, 'Contrato')
    .replace(/contratada pela R[ÓO]TULA/g, 'contratada').replace(/ \(EJ e CMM: o programa carrega o BM1 pago ao abrir\)/, '').replace(/R[ÓO]TULA/g, 'Contrato'); });
}

// ------------------------------------------------------------ PAINEL (por período)
// Painel de produtividade: previsto do Planejamento de montagem (planos 5W2H) × realizado no período (grade e BM), por empresa; também no relatório geral
// códigos (sem prefixo) das atividades do catálogo ligadas a uma linha do cronograma
function painelCods(a) { try { return new Set((a.it._bmAt ? (a.it._bmAts || [a.it._bmAt]) : ganBmAtividades(a.it)).map(x => bmSufixo(x.codigo))); } catch (err) { return new Set(); } }
function painelProdDados(inicio, fim, c) {
  const ksAll = plFarolSemanal(inicio, fim, c);
  // tudo o que foi executado no período, mesmo fora do plano 5W2H (catálogo do BM: grade e lançamentos do BM, por empresa)
  if (typeof lcDados === 'function' && c >= inicio) (M.empresas || []).forEach(e => {
    if (window.USUARIO_RESTRITO && normEmp(e.nome) !== normEmp(window.USUARIO_RESTRITO)) return;
    let q; try { q = lcDados(e.nome, inicio, c); } catch (err) { return; }
    q.itens.forEach(x => x.ats.forEach(t => {
      if (!(t.per > 0)) return;
      const n = ganNorm(t.a.atividade || ''), suf = bmSufixo(t.a.codigo);
      // a mesma atividade já no plano 5W2H (linha do cronograma ligada a esta atividade do catálogo) ou com o mesmo nome: uma linha só
      const mesmaUn = k => { const u = x => (typeof plUnidadeCatalogo === 'function' ? plUnidadeCatalogo(x) : ganNorm(x)); return !k.un || u(k.un) === u(t.a.unidade); };
      const ja = ksAll.find(k => normEmp(k.emp) === normEmp(e.nome) && !k.cod && mesmaUn(k) && ((k.ativ && painelCods(k.ativ).has(suf))
        || ganNorm(k.serv).startsWith(n) || n.startsWith(ganNorm(k.serv).replace(/ \(PREVISAO COMPARTILHADA\)$/, ''))));
      if (ja) { ja.real = Math.max(ja.real, t.per); ja.pct = ja.prev > 0 ? ja.real / ja.prev * 100 : null; return; }
      ksAll.push({ emp: e.nome, serv: t.a.atividade, un: t.a.unidade || '', prevTotal: 0, prev: 0, real: t.per, pct: null, foraPlano: true, cod: t.a.codigo, qtdAtiv: Number(t.a.qtd) || 0 });
    }));
  });
  ksAll.sort((a, b) => a.emp.localeCompare(b.emp) || String(a.serv).localeCompare(String(b.serv)));
  // sem plano 5W2H: o previsto vem do cronograma do Planejamento de montagem (mesma conta da "Sugestão do cronograma"), pela linha ligada à atividade do catálogo
  if (typeof plAtividades === 'function' && typeof plSugestao === 'function') {
    let ativs = []; try { ativs = plAtividades(); } catch (err) { ativs = []; }
    const idx = ativs.map(a => ({ a, cods: painelCods(a) }));
    ksAll.filter(k => !(k.prevTotal > 0)).forEach(k => {
      const suf = k.cod ? bmSufixo(k.cod) : '';
      const hit = (suf && idx.find(x => x.cods.has(suf) && (!x.a.empresas.length || x.a.empresas.some(n => normEmp(n) === normEmp(k.emp)))))
        || idx.find(x => ganNorm(x.a.nome || x.a.it.servico || '').startsWith(ganNorm(k.serv)) && x.a.empresas.some(n => normEmp(n) === normEmp(k.emp)));
      if (!hit) return;
      let sg; try { sg = plSugestao(hit.a, inicio, fim); } catch (err) { return; }
      // o cronograma pode estar em outra unidade (%, peças do IFC…): vale a FRAÇÃO prevista no período, aplicada à quantidade
      // contratada desta atividade no catálogo da empresa (mesma unidade e quantidade de Lançamentos e do catálogo)
      const qL = Number(sg.qtd) || 0;
      if (!(qL > 0) || !(k.qtdAtiv > 0)) return;
      k.prevTotal = sg.previstoPeriodo / qL * k.qtdAtiv; k.prev = sg.prevPerRef / qL * k.qtdAtiv;
      if (k.prevTotal > 0) { k.pct = k.prev > 0 ? k.real / k.prev * 100 : null; k.fontePrev = 'cronograma'; k.foraPlano = false; }
    });
  }
  return ksAll;
}
function renderPainel() {
  const inicio = per.ini, fim = per.fim;   // o período escolhido na barra (De / até)
  const c = minD(ref, per.fim);
  plIndicePainel();   // planos 5W2H ativos (Farol, alertas e bloco de planejamento)
  if (!PL.dados && !PL._carregandoPainel) { PL._carregandoPainel = true; plCarregar().then(() => { PL._carregandoPainel = false; if (abaAtual === 'painel') renderPainel(); }); }
  const ksAll = painelProdDados(inicio, fim, c);

  // --- filtro de empresa ---
  const emps = [...new Set(ksAll.map(k => k.emp))];
  // reseta filtro se empresa sumiu dos dados
  if (painelEmpFiltro && !emps.includes(painelEmpFiltro)) painelEmpFiltro = null;
  if (typeof reSincronizarBarra === 'function') setTimeout(reSincronizarBarra, 0);   // período e empresa do botão de relatório
  $('#segPainelEmp').innerHTML =
    `<button data-painel-emp="" class="${!painelEmpFiltro ? 'ativa' : ''}">Geral</button>` +
    emps.map(n => `<button data-painel-emp="${esc(n)}" class="${n === painelEmpFiltro ? 'ativa' : ''}" style="--c:${corEmp(n)}">${esc(n)}</button>`).join('');

  const exec = painelModo === 'exec';
  $('#aba-painel').classList.toggle('painel-exec', exec);
  document.querySelectorAll('#segPainelModo button').forEach(b => b.classList.toggle('ativa', b.dataset.painelModo === painelModo));
  const ks = painelEmpFiltro ? ksAll.filter(k => k.emp === painelEmpFiltro) : ksAll;
  const du = contarDiasUteis(add(inicio, -1), c);
  $('#notaFarol').textContent = `Período de ${fdA(inicio)} a ${fdA(fim)} · corte em ${fdA(c)} · previsto = planejamento 5W2H; realizado = tudo o que foi lançado no período (grade e BM)`;

  const tile = (rot, linhas, cor) => {
    const comPrevisao = linhas.filter(k => k.pct != null);
    const pct = comPrevisao.length ? soma0(comPrevisao, k => Math.min(100, k.pct)) / comPrevisao.length : null;
    const noPrazo = comPrevisao.filter(k => k.pct >= 100).length;
    return `<div class="tile" style="--c:${cor}"><div class="rot"><span>${esc(rot)}</span>${farolHtml(pct, !comPrevisao.length)}</div>
      <div class="val">${pct == null ? '—' : nf(pct) + '%'}</div>
      <div class="sub">${noPrazo} de ${comPrevisao.length} atividades no prazo até ${fd(c)}</div></div>`;
  };
  $('#tiles').innerHTML = !ks.length
    ? `<div class="bloco vazio">Nenhuma atividade planejada ou executada de ${fdA(inicio)} a ${fdA(fim)}.</div>`
    : painelEmpFiltro ? tile(painelEmpFiltro, ks, corEmp(painelEmpFiltro))
      : tile('Geral da obra', ks, 'var(--fg)') + emps.map(emp => tile(emp, ks.filter(k => k.emp === emp), corEmp(emp))).join('');

  if (exec) {
    // gestão à vista: serviço, realizado / previsto, % e farol; os piores primeiro dentro de cada empresa
    let hx = '<thead><tr><th>Atividade</th><th class="n">Realizado / previsto</th><th class="n">%</th><th>Situação</th><th style="min-width:110px">% do planejado no período</th></tr></thead><tbody>';
    let ult = null;
    [...ks].sort((a, b) => a.emp.localeCompare(b.emp) || (a.pct == null ? 1 : b.pct == null ? -1 : a.pct - b.pct)).forEach(k => {
      if (k.emp !== ult) { ult = k.emp; hx += `<tr class="grupo"><td colspan="5"><span class="emp-tag" style="--c:${corEmp(ult)}">${esc(ult)}</span></td></tr>`; }
      const semMeta = k.prevTotal === 0, pctTot = k.prevTotal > 0 ? Math.min(100, k.real / k.prevTotal * 100) : 0;
      hx += `<tr><td>${esc(cap(k.serv))}${k.un ? ' <span class="nota">(' + k.un + ')</span>' : ''}${k.foraPlano ? ' <span class="nota">· fora do plano</span>' : k.fontePrev ? ' <span class="nota">· previsto do cronograma</span>' : ''}</td><td class="n"><b>${nf(k.real, 1)}</b> / ${nf(k.prev, 1)}</td><td class="n"><b>${k.pct == null ? '—' : nf(k.pct) + '%'}</b></td><td>${farolHtml(k.pct, semMeta)}</td>
        <td><div class="barra" title="${nf(pctTot)}% do planejado no período"><i style="width:${pctTot}%;--c:${corEmp(k.emp)}"></i></div></td></tr>`;
    });
    $('#tabFarol').innerHTML = hx + '</tbody>';
    renderAlertas(ks, c, true, inicio);
    graficoPainel(ks);
    return;
  }
  let h = `<thead><tr><th>Atividade</th><th class="n">Planejado no período</th><th class="n">Previsto até ${fd(c)}</th><th class="n">Realizado</th><th class="n">Desvio</th><th class="n">Média/dia útil</th><th>Farol</th><th style="min-width:90px">% do planejado</th></tr></thead><tbody>`;
  let ultimo = null;
  ks.forEach(k => {
    if (k.emp !== ultimo) { ultimo = k.emp; h += `<tr class="grupo"><td colspan="8"><span class="emp-tag" style="--c:${corEmp(ultimo)}">${esc(ultimo)}</span></td></tr>`; }
    const semMeta = k.prevTotal === 0, desvio = k.real - k.prev;
    const pctTot = k.prevTotal > 0 ? Math.min(100, k.real / k.prevTotal * 100) : 0;
    const atrasado = k.prev > 0 && k.real === 0 && c >= inicio;
    h += `<tr><td>${esc(cap(k.serv))}${k.un ? ' <span class="nota">(' + k.un + ')</span>' : ''}${k.foraPlano ? ' <span class="nota">· fora do plano</span>' : k.fontePrev ? ' <span class="nota">· previsto do cronograma</span>' : ''}${atrasado ? ' <span class="farol f-vermelho" style="font-size:.7em">ATRASADO</span>' : ''}</td><td class="n">${nf(k.prevTotal, 1)}</td><td class="n">${nf(k.prev, 1)}</td><td class="n"><b>${nf(k.real, 1)}</b></td>
      <td class="n" style="color:${semMeta ? 'inherit' : desvio < 0 ? 'var(--vermelho)' : 'var(--verde)'}">${semMeta ? '—' : (desvio > 0 ? '+' : '') + nf(desvio, 1)}</td>
      <td class="n">${du ? nf(k.real / du, 2) : '—'}</td><td>${farolHtml(k.pct, semMeta)}</td>
      <td><div class="barra" title="${nf(pctTot)}% do planejado no período"><i style="width:${pctTot}%;--c:${corEmp(k.emp)}"></i></div></td></tr>`;
  });
  $('#tabFarol').innerHTML = h + '</tbody>';
  renderAlertas(ks, c, false, inicio);
  graficoPainel(ks);
  renderPlanoAcao(c);
  renderPainelPlanos();
}

function renderAlertas(ks, c, exec, inicio) {
  const al = [];
  ks.filter(k => k.prevTotal > 0 && k.pct != null && k.pct < 90).sort((a, b) => a.pct - b.pct).forEach(k =>
    al.push(['vermelho', `<b>${esc(k.emp)} · ${esc(cap(k.serv))}</b>: ${nf(k.real, 1)} de ${nf(k.prev, 1)} previstos (${nf(k.pct)}%). Faltam ${nf(Math.max(k.prevTotal - k.real, 0), 1)} para o planejado no período.`]));
  ks.filter(k => k.prevTotal > 0 && k.pct != null && k.pct >= 90 && k.pct < 100).forEach(k =>
    al.push(['amarelo', `<b>${esc(k.emp)} · ${esc(cap(k.serv))}</b>: no limite (${nf(k.pct)}%).`]));

  const limite = add(c, -1);
  [...new Set(ks.filter(k => k.prevTotal > 0).map(k => k.emp))].forEach(n => {
    const e = empresa(n); if (!e) return;
    const faltam = [];
    for (let d = inicio; d <= limite; d = add(d, 1)) if (diaUtil(d) && !e.registros[d]) faltam.push(fd(d));
    if (faltam.length) al.push(['amarelo', `<b>${esc(n)}</b> sem lançamento em ${faltam.length > 6 ? faltam.length + ' dias úteis (últimos: ' + faltam.slice(-6).join(', ') + ')' : faltam.join(', ')}. <button class="link" data-ir-lanc="${esc(e.aba)}">Lançar agora</button>`]);
  });

  estoqueLinhas().filter(l => l.nivel !== 'verde' && l.nivel !== 'pendente').forEach(l =>
    al.push([l.nivel, `<b>Estoque · ${esc(l.material)}</b>: ${esc(l.status.toLowerCase())}. Saldo ${nf(l.saldo, 1)} ${esc(l.unidade || '')}, necessário ${nf(l.necSemana + l.necProx, 1)} até a próxima semana. <button class="link" data-ir-aba="estsis">Ver estoque</button>`]));

  alertasEstoqueExterno().forEach(x => al.push(x));
  const abertos = impactosComAutomaticos().filter(i => !i.solucionado);
  if (abertos.length) {
    const velhos = abertos.filter(i => ehISO(i.data)).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 3)
      .map(i => `${esc(cap(i.motivo))} (${diasEntre(i.data, ref)} dias)`);
    al.push(['vermelho', `<b>${abertos.length} impacto(s) em aberto</b>. Mais antigos: ${velhos.join('; ')}. <button class="link" data-ir-aba="impactos">Ver impactos</button>`]);
  }
  projecoesPorEmpresa(c).filter(x => (!painelEmpFiltro || x.emp === painelEmpFiltro) && x.status === 'ATRASO')
    .forEach(x => {
      const cl = M.cliente.find(cl2 => cl2.servico === x.serv && faseItem(cl2.frente) === faseItem(x.sv.frente));
      al.push(['vermelho', `<b>${esc(x.emp)} · ${esc(cap(x.serv))}</b>: no ritmo atual termina em ${fdA(x.projecao)}${cl?.prazo ? ', depois do prazo ' + fdA(cl.prazo) : ''}. Escopo: ${nf(x.escopo)} · realizado: ${nf(x.acum, 1)} · ritmo: ${nf(x.ritmo, 2)}/dia.`]);
    });

  M.cliente.filter(cl => cl.inicio_plan && cl.inicio_plan <= hoje()).forEach(cl => {
    const produzido = prodServico(cl.servico, null, '2000-01-01', hoje());
    if (produzido === 0) al.push(['vermelho', `<b>${esc(cap(cl.servico))}</b>: planejado iniciar em ${fd(cl.inicio_plan)} mas ainda não iniciado — <span class="farol f-vermelho">ATRASADO</span>`]);
  });

  // faixa de gestão à vista: quantos pontos críticos, de atenção e impactos em aberto
  const nCrit = al.filter(a => a[0] === 'vermelho').length, nAten = al.length - nCrit, nImp = abertos.length;
  const faixa = (rot, v, cc) => `<div class="exec-num" style="--c:${cc}"><b>${v}</b><span>${rot}</span></div>`;
  const faixaEl = $('#painelFaixa');
  if (faixaEl) faixaEl.innerHTML = faixa('pontos críticos', nCrit, nCrit ? 'var(--vermelho)' : 'var(--verde)') + faixa('pontos de atenção', nAten, nAten ? 'var(--amarelo)' : 'var(--verde)') + faixa('impactos em aberto', nImp, nImp ? 'var(--vermelho)' : 'var(--verde)');
  let lista = al, resto = 0;
  if (exec) {
    lista = [...al].sort((a, b) => (a[0] === 'vermelho' ? 0 : 1) - (b[0] === 'vermelho' ? 0 : 1));
    resto = Math.max(0, lista.length - 6);
    lista = lista.slice(0, 6);
  }
  // visão detalhada: formato reduzido (uma linha por ponto, críticos primeiro; clicar na linha abre o texto inteiro)
  const ul = $('#alertas'), comp = !exec;
  ul.classList.toggle('al-comp', comp);
  if (comp) lista = [...al].sort((a, b) => (a[0] === 'vermelho' ? 0 : 1) - (b[0] === 'vermelho' ? 0 : 1));
  const resumoEl = $('#alertasResumo');
  if (resumoEl) resumoEl.textContent = comp && al.length ? `${nCrit} crítico(s) · ${nAten} em atenção — clique na linha para ver o texto inteiro` : '';
  ul.innerHTML = lista.length
    ? lista.map(([n, t]) => `<li${comp ? ' class="al-l"' : ''}><span class="farol f-${n}">${n === 'vermelho' ? 'CRÍTICO' : 'ATENÇÃO'}</span><span class="al-txt">${t}</span></li>`).join('') +
      (resto ? `<li class="vazio">+ ${resto} ponto(s) a mais · <button class="link" data-painel-modo-ir="det">ver na visão detalhada</button></li>` : '')
    : '<li class="vazio">Nenhum ponto de atenção para o período.</li>';
}

// ------------------------------------------------------------ PLANO DE AÇÃO SEMANAL
// Chave interna usa \x1F como separador para evitar conflito com nomes
function _pKey(emp, serv, fase) { return emp + '\x1F' + serv + '\x1F' + fase; }

function renderPlanoAcao(c) {
  const proxSeg = add(segunda(ref), 7);
  const proxFim = add(proxSeg, 5);
  const segPass = add(segunda(ref), -7);
  const fimPass = add(segPass, 5);
  const duProx = contarDiasUteis(add(proxSeg, -1), proxFim);
  const semAtual = segunda(ref);

  // Calcula ritmo de 14 dias (usado para meta nec.)
  const ini14 = add(c, -14);
  let du14 = 0; for (let d = ini14; d <= c; d = add(d, 1)) if (diaUtil(d)) du14++;

  // Constrói grupos: 'emp\x1Fserv' -> { emp, e, serv, fases: {f: {escopo,acum,saldo,ritmo}} }
  const grupos = {};
  M.empresas.forEach(e => {
    if (painelEmpFiltro && e.nome !== painelEmpFiltro) return;
    e.servicos.forEach(sv => {
      const fase = faseItem(sv.frente);
      // Filtra por faseFiltro se ativo (ao ver só F1 ou só F2)
      if (faseFiltro && fase !== faseFiltro) return;
      const acum = producaoServicoValor(e, sv, '0000', c);
      const cl = M.cliente.find(cl2 => cl2.servico === sv.nome && faseItem(cl2.frente) === fase);
      // Inclui serviço se tem escopo, produção ou contrato do cliente
      if (!sv.escopo && !acum && !cl?.qtd) return;
      const k = e.nome + '\x1F' + sv.nome;
      const g = grupos[k] ||= { emp: e.nome, e, serv: sv.nome, fases: {} };
      const fd = g.fases[fase] ||= { escopo: 0, acum: 0, saldo: 0, ritmo: 0 };
      const acumIni14 = producaoServicoValor(e, sv, '0000', add(ini14, -1));
      fd.escopo += sv.escopo || 0;
      fd.acum   += acum;
      fd.saldo  += Math.max((sv.escopo || 0) - acum, 0);
      fd.ritmo  += (acum - acumIni14) / Math.max(du14, 1);
    });
  });

  // Garante F2 nos grupos com F1, mesmo que F2 tenha escopo/produção zero.
  // Sem isso, multiFase nunca é ativado e Total = F1 apenas.
  if (!faseFiltro || faseFiltro === '2') {
    M.empresas.forEach(e => {
      if (painelEmpFiltro && e.nome !== painelEmpFiltro) return;
      e.servicos.forEach(sv => {
        if (faseItem(sv.frente) !== '2') return;
        const k = e.nome + '\x1F' + sv.nome;
        const g = grupos[k];
        if (!g || g.fases['2']) return; // grupo não existe ou F2 já adicionado
        const acum2 = producaoServicoValor(e, sv, '0000', c);
        const acumIni14_2 = producaoServicoValor(e, sv, '0000', add(ini14, -1));
        g.fases['2'] = {
          escopo: sv.escopo || 0,
          acum: acum2,
          saldo: Math.max((sv.escopo || 0) - acum2, 0),
          ritmo: (acum2 - acumIni14_2) / Math.max(du14, 1)
        };
      });
    });
  }

  let h = `<thead><tr>
    <th>Empresa</th><th>Fase</th><th>Serviço</th>
    <th class="n">Escopo</th><th class="n">Realiz.</th><th class="n">Saldo</th><th class="n">% concl.</th>
    <th class="n" title="Somatória de (real − meta) em semanas encerradas">Gap acum.</th>
    <th class="n">Sem. passada<br><small>meta / real / gap</small></th>
    <th class="n">Meta nec./dia</th>
    <th>Próx. semana — meta/dia<br><small class="nota">${fdA(proxSeg)} → ${fdA(proxFim)} · ${duProx} d.u.</small></th>
  </tr></thead><tbody>`;

  const vals = Object.values(grupos);
  vals.forEach(g => {
    const fasesOrdem = Object.keys(g.fases).sort(); // ['1'], ['2'], ou ['1','2']
    const multiFase = fasesOrdem.length > 1;

    // Calcula totais
    const tot = { escopo: 0, acum: 0, saldo: 0, ritmo: 0 };
    fasesOrdem.forEach(f => { const fd = g.fases[f]; tot.escopo += fd.escopo; tot.acum += fd.acum; tot.saldo += fd.saldo; tot.ritmo += fd.ritmo; });

    // Encontra prazo do serviço — tenta a fase filtrada primeiro, cai para qualquer fase
    const cl = M.cliente.find(cl2 => cl2.servico === g.serv && (!faseFiltro || faseItem(cl2.frente) === faseFiltro))
               || M.cliente.find(cl2 => cl2.servico === g.serv);
    const prazo = cl?.prazo;
    const duRestAoPrazo = prazo && prazo > c ? contarDiasUteis(c, prazo) : null;

    // Gap acum. e semana passada (Total — todas as fases juntas)
    const metasAnt = M.metas.filter(m => m.empresa === g.emp && m.servico === g.serv && m.fim < semAtual);
    const gapAcum = soma0(metasAnt, m => prodServico(m.servico, g.emp, m.inicio, m.fim) - (m.meta_dia * m.du + (m.gap || 0)));
    const metasPass = M.metas.filter(m => m.empresa === g.emp && m.servico === g.serv && m.inicio === segPass);
    const metaPassTotal = soma0(metasPass, m => m.meta_dia * m.du + (m.gap || 0));
    const realPass = prodServico(g.serv, g.emp, segPass, fimPass);
    const gapPass = realPass - metaPassTotal;
    const semPassTxt = metaPassTotal > 0
      ? `${nf(metaPassTotal, 1)} / ${nf(realPass, 1)} / <span style="color:${gapPass >= 0 ? 'var(--verde)' : 'var(--vermelho)'}">${gapPass > 0 ? '+' : ''}${nf(gapPass, 1)}</span>`
      : `— / ${nf(realPass, 1)} / —`;

    // Helper para uma célula de input
    const inputCell = (fase, fd) => {
      const metaNec = duRestAoPrazo && fd.saldo > 0 ? fd.saldo / duRestAoPrazo : null;
      const metaProx = M.metas.find(m => m.empresa === g.emp && m.servico === g.serv && m.inicio === proxSeg && (m.fase || '') === fase);
      const pKey = _pKey(g.emp, g.serv, fase);
      const pendVal = planoPend.get(pKey);
      const suggested = metaNec != null ? +metaNec.toFixed(2) : '';
      const inputVal = pendVal !== undefined ? pendVal : (metaProx != null ? metaProx.meta_dia : suggested);
      const inputNum = inputVal !== '' ? Number(inputVal) : 0;
      const baixo = metaNec != null && inputNum > 0 && inputNum < metaNec * 0.9;
      return `<td>
        <input class="plano-in" type="number" step="0.1" min="0"
          data-emp="${esc(g.emp)}" data-serv="${esc(g.serv)}" data-fase="${fase}"
          data-prox="${proxSeg}" data-du="${duProx}"
          data-linha="${metaProx?.linha ?? ''}"
          value="${inputVal !== '' ? inputVal : ''}" placeholder="${suggested}">
        ${baixo ? '<span class="farol f-vermelho" style="font-size:.65em;margin-left:4px">↑ INSUF.</span>' : ''}
      </td>`;
    };

    if (multiFase) {
      // Linha Total — rowspan 3 para Empresa
      const totMetaNec = duRestAoPrazo && tot.saldo > 0 ? tot.saldo / duRestAoPrazo : null;
      const totPend = planoPend.get(_pKey(g.emp, g.serv, 'T'));
      // Valor do Total input: se pendente usa isso, senão soma dos inputs de fase
      const f1Meta = M.metas.find(m => m.empresa === g.emp && m.servico === g.serv && m.inicio === proxSeg && (m.fase || '') === '1');
      const f2Meta = M.metas.find(m => m.empresa === g.emp && m.servico === g.serv && m.inicio === proxSeg && (m.fase || '') === '2');
      const totSaved = (f1Meta?.meta_dia || 0) + (f2Meta?.meta_dia || 0);
      const totSuggest = totMetaNec != null ? +totMetaNec.toFixed(2) : '';
      const totInputVal = totPend !== undefined ? totPend : (totSaved > 0 ? totSaved : totSuggest);
      const totPct = tot.escopo > 0 ? tot.acum / tot.escopo * 100 : null;

      h += `<tr class="plano-total">
        <td rowspan="${1 + fasesOrdem.length}"><span class="emp-tag" style="--c:${corEmp(g.emp)}">${esc(g.emp)}</span></td>
        <td><b>Total</b></td><td><b>${esc(cap(g.serv))}</b></td>
        <td class="n"><b>${nf(tot.escopo)}</b></td><td class="n"><b>${nf(tot.acum, 1)}</b></td>
        <td class="n"><b>${nf(tot.saldo, 1)}</b></td>
        <td class="n">${totPct != null ? nf(totPct, 1) + '%' : '—'}</td>
        <td class="n" style="color:${gapAcum >= 0 ? 'var(--verde)' : 'var(--vermelho)'}">${(gapAcum > 0 ? '+' : '') + nf(gapAcum, 1)}</td>
        <td class="n">${semPassTxt}</td>
        <td class="n">${totMetaNec != null ? `<b>${nf(totMetaNec, 2)}</b>/dia` : '—'}</td>
        <td><input class="plano-in" type="number" step="0.1" min="0"
          data-emp="${esc(g.emp)}" data-serv="${esc(g.serv)}" data-fase="T"
          data-prox="${proxSeg}" data-du="${duProx}" data-linha=""
          value="${totInputVal !== '' ? totInputVal : ''}" placeholder="${totSuggest}"></td>
      </tr>`;

      // Sub-linhas por fase
      fasesOrdem.forEach(f => {
        const fd = g.fases[f];
        const fMetaNec = duRestAoPrazo && fd.saldo > 0 ? fd.saldo / duRestAoPrazo : null;
        const fPct = fd.escopo > 0 ? fd.acum / fd.escopo * 100 : null;
        h += `<tr class="plano-sub">
          <td class="nota">F${f}</td><td class="nota">${esc(cap(g.serv))}</td>
          <td class="n nota">${nf(fd.escopo)}</td><td class="n nota">${nf(fd.acum, 1)}</td>
          <td class="n nota">${nf(fd.saldo, 1)}</td>
          <td class="n nota">${fPct != null ? nf(fPct, 1) + '%' : '—'}</td>
          <td class="n nota">—</td><td class="n nota">—</td>
          <td class="n nota">${fMetaNec != null ? nf(fMetaNec, 2) + '/dia' : '—'}</td>
          ${inputCell(f, fd)}
        </tr>`;
      });
    } else {
      // Serviço de fase única — linha simples
      const fase = fasesOrdem[0];
      const fd = g.fases[fase];
      const metaNec = duRestAoPrazo && fd.saldo > 0 ? fd.saldo / duRestAoPrazo : null;
      const pct = fd.escopo > 0 ? fd.acum / fd.escopo * 100 : null;
      h += `<tr>
        <td><span class="emp-tag" style="--c:${corEmp(g.emp)}">${esc(g.emp)}</span></td>
        <td>F${fase}</td><td>${esc(cap(g.serv))}</td>
        <td class="n">${nf(fd.escopo)}</td><td class="n">${nf(fd.acum, 1)}</td>
        <td class="n"><b>${nf(fd.saldo, 1)}</b></td>
        <td class="n">${pct != null ? nf(pct, 1) + '%' : '—'}</td>
        <td class="n" style="color:${gapAcum >= 0 ? 'var(--verde)' : 'var(--vermelho)'}">${(gapAcum > 0 ? '+' : '') + nf(gapAcum, 1)}</td>
        <td class="n">${semPassTxt}</td>
        <td class="n">${metaNec != null ? `<b>${nf(metaNec, 2)}</b>/dia` : '—'}</td>
        ${inputCell(fase, fd)}
      </tr>`;
    }
  });

  if (!vals.length) {
    h += `<tr><td colspan="11" class="vazio">Nenhum serviço encontrado para o filtro atual.</td></tr>`;
  }
  $('#tabPlanoAcao').innerHTML = h + '</tbody>';
  // pendentes reais: F1, F2 ou fase única (não T que é derivado)
  const nPend = [...planoPend].filter(([k]) => !k.endsWith('\x1FT')).length;
  $('#btnSalvarPlano').disabled = !nPend;
  $('#planoTxt').textContent = nPend
    ? `${nPend} meta(s) pendente(s) — clique em "Salvar" para registrar`
    : `Sem. passada: ${fdA(segPass)}–${fdA(fimPass)} · Próx.: ${fdA(proxSeg)}–${fdA(proxFim)} · ${duProx} dias úteis`;
}

async function salvarPlanoAcao() {
  const metas = [];
  planoPend.forEach((metaDia, key) => {
    if (key.endsWith('\x1FT')) return; // Total é derivado, não salva
    if (metaDia === null || metaDia === undefined) return;
    const [emp, serv, fase] = key.split('\x1F');
    const inp = document.querySelector(`input.plano-in[data-emp="${CSS.escape(emp)}"][data-serv="${CSS.escape(serv)}"][data-fase="${fase}"]`);
    if (!inp) return;
    metas.push({ empresa: emp, servico: serv, inicio: inp.dataset.prox, du: +inp.dataset.du, meta_dia: +metaDia, fase, linha: inp.dataset.linha || null });
  });
  if (!metas.length) return;
  try {
    const r = await postar(API + 'criar-meta', { metas });
    planoPend.clear();
    await carregar();
    toast(`${r.criadas} meta(s) da próxima semana salva(s) ${ONDE}.`);
    if (abaAtual === 'painel') renderPainel();
  } catch (err) { toast(err.message, true); }
}

function eixos(extraY = {}, extraX = {}) {
  const txt = cor('--fg2'), grade = cor('--linha');
  return {
    x: { ticks: { color: txt }, grid: { display: false }, ...extraX },
    y: { beginAtZero: true, ticks: { color: txt }, grid: { color: grade }, border: { display: false }, ...extraY },
  };
}

function trocarGrafico(id, cfg) {
  if (typeof Chart === 'undefined') return;
  graficos[id]?.destroy();
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.animation.duration = 250;
  graficos[id] = new Chart(document.getElementById(id), cfg);
}

function graficoPainel(ks) {
  const lista = ks.filter(k => k.prevTotal > 0 || k.real > 0);
  trocarGrafico('gPainel', {
    type: 'bar',
    data: {
      labels: lista.map(k => [k.emp, cap(k.serv)]),
      datasets: [
        { label: 'Previsto até a data de corte', data: lista.map(k => +k.prev.toFixed(1)), backgroundColor: cor('--prev'), borderRadius: 4, maxBarThickness: 28 },
        { label: 'Realizado', data: lista.map(k => k.real), backgroundColor: lista.map(k => corEmpHex(k.emp)), borderRadius: 4, maxBarThickness: 28 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.raw, 1)}` } } },
      scales: eixos(),
    },
  });
}

// ------------------------------------------------------------ PROGRAMAÇÃO SEMANAL
function renderSemana() {
  const s = segunda(ref);
  const dias = [0, 1, 2, 3, 4, 5].map(i => add(s, i));
  const ks = metasSemana(ref).map(m => kpi(m, ref));
  let h = '<thead><tr><th>Serviço</th>' + dias.map((d, i) => `<th class="n ${d === ref ? 'hoje' : ''}" style="text-align:center">${DIAS[i]}<br>${fd(d)}</th>`).join('') + '<th class="n">Semana</th><th>Farol</th></tr></thead><tbody>';
  let ultimo = null;
  const linha = (rotulo, e, col, meta, k) => {
    let r = `<tr><td>${rotulo}</td>`;
    dias.forEach(d => {
      const dentro = meta && d >= meta.inicio && d <= meta.fim && diaUtil(d);
      const md = dentro ? meta.meta_dia : 0;
      const v = e.registros[d]?.v[col];
      const futuro = d > ref;
      let cls = 'dia' + (d === ref ? ' hoje' : '');
      if (futuro) cls += ' futuro';
      else if (md > 0 && typeof v === 'number') cls += ' c-' + farol(v / md * 100)[0];
      else if (md > 0 && d < ref && v == null) cls += ' c-vermelho';
      const valor = v == null ? (futuro ? '' : '—') : (typeof v === 'number' ? nf(v, 1) : `<span class="nota">${esc(v)}</span>`);
      r += `<td class="${cls}"><b>${valor}</b>${md > 0 ? `<small>meta ${nf(md, 2)}</small>` : ''}</td>`;
    });
    if (k) r += `<td class="n"><b>${nf(k.realSemana, 1)}</b> / ${nf(k.semana, 1)}</td><td>${farolHtml(k.pct, k.semana === 0)}</td>`;
    else r += `<td class="n"><b>${nf(soma(e, col, s, add(s, 6)), 1)}</b></td><td><span class="nota">sem meta</span></td>`;
    return r + '</tr>';
  };
  ks.forEach(k => {
    if (k.m.empresa !== ultimo) { ultimo = k.m.empresa; h += `<tr class="grupo"><td colspan="9"><span class="emp-tag" style="--c:${corEmp(ultimo)}">${esc(ultimo)}</span></td></tr>`; }
    if (k.col) h += linha(esc(cap(k.m.servico)), k.e, k.col, k.m, k);
  });
  const extras = [];
  M.empresas.forEach(e => e.servicos.forEach(sv => {
    const temMeta = ks.some(k => k.e === e && k.col === sv.col);
    if (!temMeta && dias.some(d => e.registros[d]?.v[sv.col] != null)) extras.push([e, sv]);
  }));
  if (extras.length) {
    h += `<tr class="grupo"><td colspan="9">Outros serviços com produção na semana</td></tr>`;
    extras.forEach(([e, sv]) => h += linha(`<span class="emp-tag" style="--c:${corEmp(e.nome)}">${esc(e.nome)}</span> ${esc(cap(sv.nome))}`, e, sv.col, null, null));
  }
  $('#tabSemana').innerHTML = h + '</tbody>';

  const plan = ks.filter(k => k.semana > 0);
  const responsavelDe = serv => { const cl = M.cliente.find(c => c.servico === serv); return cl?.responsavel || ''; };
  $('#planejado').innerHTML = plan.length ? plan.map(k => {
    const resp = responsavelDe(k.m.servico);
    const atrasado = k.pct != null && k.pct < 90 && ref > k.m.inicio;
    return `<li><span><span class="emp-tag" style="--c:${corEmp(k.m.empresa)}">${esc(k.m.empresa)}</span> ${esc(cap(k.m.servico))}${resp ? ` <small>(${esc(resp)})</small>` : ''}${atrasado ? ' <span class="farol f-vermelho">ATRASADO</span>' : ''}</span>
      <span>${nf(k.m.meta_dia, 2)}/dia × ${nf(k.m.du)} dias${k.m.gap ? ` + GAP ${nf(k.m.gap, 1)}` : ''} = <b>${nf(k.semana, 1)}</b> · realizado <b>${nf(k.realSemana, 1)}</b> (${k.pct != null ? nf(k.pct, 0) + '%' : '—'})</span></li>`;
  }).join('')
    : '<li class="vazio">Nenhum serviço com meta nesta semana.</li>';

  const fim = add(s, 6);
  const imps = impactosComAutomaticos().filter(i => ehISO(i.data) && i.data >= s && i.data <= fim);
  $('#impSemana').innerHTML = imps.length ? imps.map(i => `<li><span><b>${fd(i.data)}</b> · ${esc(cap(i.servico))}: ${esc(i.motivo)}</span><span>${i.solucionado ? '<span class="farol f-verde">SOLUCIONADO</span>' : '<span class="farol f-vermelho">ABERTO</span>'}</span></li>`).join('')
    : '<li class="vazio">Nenhum impacto registrado nesta semana.</li>';
}

// ------------------------------------------------------------ LANÇAMENTOS
const chave = (aba, d, c) => `${aba}|${d}|${c}`;
function textoSalvo(e, d, c) {
  const r = e.registros[d];
  const v = r ? (c === e.col_obs ? r.obs : r.v[c]) : null;
  if (v == null) return '';
  return typeof v === 'number' ? String(v).replace('.', ',') : String(v);
}

function renderLanc() {
  if (typeof lcSincronizarBarra === 'function') lcSincronizarBarra();
  $('#segEmpresas').innerHTML = M.empresas.map(e => {
    const n = [...pend.keys()].filter(k => k.startsWith(e.aba + '|')).length + [...bmPend.keys()].filter(k => k.startsWith(e.nome + '|')).length;
    return `<button data-emp="${esc(e.aba)}" class="${e.aba === empSel ? 'ativa' : ''}">${esc(e.nome)}${n ? ` <span class="contador">${n}</span>` : ''}</button>`;
  }).join('');
  const e = M.empresas.find(x => x.aba === empSel);
  $('#btnLancarProducao').hidden = !lancPodeEditar() || !e || !bmAtiv(e.nome).length || bmAtiv(e.nome).every(bmMedeAvanco);   // fiscalização não lança produção (só as atividades de execução recebidas por transferência)
  renderLancCartoes(e);
  if (!e) return;
  $('#tabLanc').className = '';
  return renderLancServico(e);
}

function lancPodeEditar() {
  const u = D?.usuario;
  return !document.body.classList.contains('somente-leitura') &&
    (!u?.modulos_edicao || u.modulos_edicao.includes('producao'));
}

function renderLancCartoes(e) {
  const box = $('#lancCartoes');
  if (!e) { box.innerHTML = '<p class="vazio">Nenhuma empresa disponível.</p>'; return; }
  const its = bmItens(e.nome, ref), s = segunda(ref);
  box.innerHTML = its.length ? its.map(it => `<div class="lanc-grupo"><h3>${esc(it.item)} · ${esc(cap(it.desc))}</h3>${it.ats.map(({ a, real, pct }) => {
    const ctl = a.controle ? colDe(e, a.controle) : null;
    const und = ctl ? soma(e, ctl, s, add(s, 6)) : null;
    const semana = ctl ? bmQtdFinanceira(a, und) : bmSomaSemana(a, s, add(s, 6));
    return `<article class="lanc-cartao"><h4>${esc(a.atividade)}</h4><p class="nota">${esc(a.codigo)} · ${esc(bmUnFinanceira(a))}</p><dl><div><dt>Na semana</dt><dd>${bmFmtQtdFinanceira(a, semana, und)}</dd></div><div><dt>Acumulado</dt><dd>${bmFmtQtdFinanceira(a, real, ctl ? soma(e, ctl, '0000', ref) : null)}</dd></div><div><dt>Avanço</dt><dd>${nf(pct * 100, 1)}%</dd></div></dl>${typeof vcConsumoAbrir === 'function' ? `<p><button type="button" class="link vc-cons-btn" data-cons-ativ="${esc(a.codigo)}">Consumo de material${vcConsumoResumo(a.codigo)}</button></p>` : ''}${lancPodeEditar() ? `<button type="button" class="btn primario" data-lanc-atividade="${esc(a.codigo)}">Lançar produção</button>` : ''}</article>`;
  }).join('')}</div>`).join('') : '<p class="vazio">Não há atividades do BM cadastradas para esta empresa.</p>';
}

function lancContexto() {
  const dlg = $('#dlgLancProducao');
  const e = M.empresas.find(x => x.aba === dlg.dataset.aba);
  const a = e && bmAtiv(e.nome).find(x => x.codigo === $('#lancProducaoAtividade').value);
  if (!a) return null;
  const d = $('#lancProducaoData').value, ctl = a.controle ? colDe(e, a.controle) : null;
  const mapa = ctl ? pend : bmPend;
  const k = ctl ? chave(e.aba, d, ctl) : bmChave(e.nome, a.codigo, d);
  const salvo = ctl ? textoSalvo(e, d, ctl) : bmQtdSalva(e.nome, a.codigo, d);
  return { e, a, d, ctl, mapa, k, salvo, valor: mapa.has(k) ? mapa.get(k) : salvo };
}

function lancAtualizarCampos() {
  const c = lancContexto();
  if (!c) return;
  $('#lancProducaoQtd').value = c.valor;
  $('#lancProducaoUnidade').textContent = `Quantidade lançada (${c.ctl ? bmUnProducao(c.a) : bmUnFinanceira(c.a)})`;
  const fechado = bmPeriodos(c.e.nome).find(p => p.fechado && c.d >= p.ini && c.d <= p.fim);
  $('#lancProducaoNota').textContent = (c.valor !== '' ? `Valor atual no dia: ${c.valor}. Informe o total do dia para corrigir; o valor será substituído.` : 'Informe o total executado nesta data.') +
    (fechado ? ` O BM${fechado.n} está fechado: a correção entra como ajuste no BM em aberto.` : '') +
    (pend.size + bmPend.size ? ' Ao salvar, as alterações pendentes da grade também serão gravadas.' : '');
  $('#lancProducaoErro').hidden = true;
}

function abrirLancProducao(codigo) {
  if (!lancPodeEditar() || salvando) return;
  const e = M.empresas.find(x => x.aba === empSel);
  const ats = e ? bmAtiv(e.nome).filter(a => !bmMedeAvanco(a)) : [];
  if (!ats.length) { toast('Cadastre uma atividade no catálogo do BM.', true); return; }
  const dlg = $('#dlgLancProducao');
  dlg.dataset.aba = e.aba;
  $('#lancProducaoEmpresa').textContent = e.nome;
  $('#lancProducaoAtividade').innerHTML = ats.map(a => `<option value="${esc(a.codigo)}">${esc(a.item)} · ${esc(a.atividade)} (${esc(a.codigo)})</option>`).join('');
  if (codigo) $('#lancProducaoAtividade').value = codigo;
  $('#lancProducaoData').value = minD(ref, hoje());
  lancAtualizarCampos();
  dlg.showModal();
  patchDatas();
}

async function salvarLancProducao(ev) {
  ev.preventDefault();
  const dlg = $('#dlgLancProducao');
  if (dlg.dataset.salvando || salvando || !lancPodeEditar()) return;
  const c = lancContexto(), texto = $('#lancProducaoQtd').value.trim();
  const erro = msg => { $('#lancProducaoErro').textContent = msg; $('#lancProducaoErro').hidden = false; };
  if (!c || !ehISO(c.d) || (c.ctl && !M.datas.includes(c.d))) { erro('Escolha uma data disponível no calendário da obra.'); return; }
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(texto) || !Number.isFinite(Number(texto.replace(/\./g, '').replace(',', '.')))) {
    erro('Informe uma quantidade válida, maior ou igual a zero. Use vírgula para os decimais.'); return;
  }
  if (texto === c.salvo) c.mapa.delete(c.k); else c.mapa.set(c.k, texto);
  atualizarPendentes(); renderLanc();
  dlg.dataset.salvando = '1';
  dlg.querySelectorAll('button, input, select').forEach(el => el.disabled = true);
  try {
    if ((!pend.size && !bmPend.size) || await salvarLanc()) dlg.close();
    else erro('O lançamento ainda não foi salvo. Confira o aviso e tente novamente.');
  } finally {
    delete dlg.dataset.salvando;
    dlg.querySelectorAll('button, input, select').forEach(el => el.disabled = false);
  }
}

function pendentesEmPeriodoFechado() {
  const cache = {};
  const fech = emp => cache[emp] ||= bmPeriodos(emp).filter(p => p.fechado);
  let n = 0;
  pend.forEach((v, k) => {
    const [aba, data, col] = k.split('|'), e = M.empresas.find(x => x.aba === aba);
    if (e && col !== e.col_obs && fech(e.nome).some(p => data >= p.ini && data <= p.fim)) n++;
  });
  bmPend.forEach((v, k) => { const [emp, , data] = k.split('|'); if (fech(emp).some(p => data >= p.ini && data <= p.fim)) n++; });
  return n;
}

function atualizarPendentes() {
  const n = pend.size + bmPend.size;
  const nf_ = n ? pendentesEmPeriodoFechado() : 0;
  const pc = $('#pendCont'), pt = $('#pendTxt');   // o botão Lançamentos some do menu quando o administrador oculta essa aba
  if (pc) { pc.hidden = !n; pc.textContent = n; }
  if (pt) pt.textContent = n ? `${n} alteração(ões) não salva(s)${nf_ ? ` · ${nf_} em período de BM fechado (vira ajuste no BM em aberto)` : ''}` : `Tudo salvo ${ONDE}`;
  $('#btnSalvar').disabled = !n || salvando;
  $('#btnDescartar').disabled = !n || salvando;
}

function aoEditarLanc(inp) {
  const e = M.empresas.find(x => x.aba === empSel);
  const novo = inp.value.trim();
  if (inp.dataset.bm) {
    const kb = bmChave(e.nome, inp.dataset.cod, inp.dataset.d);
    if (novo === bmQtdSalva(e.nome, inp.dataset.cod, inp.dataset.d)) bmPend.delete(kb); else bmPend.set(kb, novo);
    inp.classList.toggle('editado', bmPend.has(kb));
  } else {
    const k = chave(e.aba, inp.dataset.d, inp.dataset.c);
    if (novo === textoSalvo(e, inp.dataset.d, inp.dataset.c)) pend.delete(k); else pend.set(k, novo);
    inp.classList.toggle('editado', pend.has(k));
  }
  atualizarPendentes();
  const n = [...pend.keys()].filter(x => x.startsWith(e.aba + '|')).length + [...bmPend.keys()].filter(x => x.startsWith(e.nome + '|')).length;
  const b = document.querySelector(`#segEmpresas button[data-emp="${CSS.escape(e.aba)}"]`);
  if (b) b.innerHTML = `${esc(e.nome)}${n ? ` <span class="contador">${n}</span>` : ''}`;
}

// Popup para coletar breakdown de tipos de joist antes do salvar
function pedirTiposJoist(totalJoists) {
  return new Promise(resolve => {
    const dlg = document.getElementById('dlgJoistTipo');
    const nota = document.getElementById('dlgJoistNota');
    const somaEl = document.getElementById('dlgJoistSoma');
    const okBtn = document.getElementById('dlgJoistOk');
    const campos = ['J01', 'J02', 'J03', 'J04'];
    nota.textContent = `Você está salvando ${nf(totalJoists)} joist(s) de PRÉ-MONTAGEM. Informe quantas de cada tipo (soma deve ser ${nf(totalJoists)}):`;
    // Preenche J01 com total por padrão
    campos.forEach((t, i) => { document.getElementById('jTipo' + t).value = i === 0 ? totalJoists : 0; });
    const atualizar = () => {
      const soma = campos.reduce((s, t) => s + (parseInt(document.getElementById('jTipo' + t).value) || 0), 0);
      const ok = soma === totalJoists;
      somaEl.textContent = `Soma: ${soma} de ${totalJoists}${ok ? ' ✓' : ' — ajuste até igualar o total'}`;
      somaEl.style.color = ok ? 'var(--verde)' : 'var(--vermelho)';
      okBtn.disabled = !ok;
    };
    dlg.querySelectorAll('input').forEach(inp => inp.addEventListener('input', atualizar));
    atualizar();
    const fechar = (cancelar) => {
      dlg.removeEventListener('cancel', cancelarEsc);
      dlg.close();
      dlg.querySelectorAll('input').forEach(inp => inp.removeEventListener('input', atualizar));
      if (cancelar) { resolve(null); return; }
      const qtds = {};
      campos.forEach(t => { const v = parseInt(document.getElementById('jTipo' + t).value) || 0; if (v > 0) qtds[t] = v; });
      resolve(qtds);
    };
    const cancelarEsc = ev => { ev.preventDefault(); fechar(true); };
    dlg.addEventListener('cancel', cancelarEsc);
    document.getElementById('dlgJoistFechar').onclick = () => fechar(true);
    document.getElementById('dlgJoistCancelar').onclick = () => fechar(true);
    document.getElementById('dlgJoistForm').onsubmit = e => { e.preventDefault(); fechar(false); };
    dlg.showModal();
  });
}

// Detecta total de PREMONTAGEM no pend para uma empresa
function totalPremontPend(e) {
  if (!e) return 0;
  const regras = window._regras_baixa;
  if (!regras?.consumo_por_servico?.PREMONTAGEM) return 0;
  const colPrem = colDe(e, 'PREMONTAGEM');
  if (!colPrem) return 0;
  let total = 0;
  pend.forEach((v, k) => {
    const [aba, , col] = k.split('|');
    if (aba === e.aba && col === colPrem && v !== '' && v !== null) {
      total += parseFloat(String(v).replace(',', '.')) || 0;
    }
  });
  return total;
}

async function salvarLanc() {
  if ((!pend.size && !bmPend.size) || salvando) return;
  const bmAlt = [];
  for (const [k, v] of bmPend) {
    const [emp, cod, data] = k.split('|');
    const q = v === '' ? null : Number(v.replace(/\./g, '').replace(',', '.'));
    if (v !== '' && (isNaN(q) || q < 0)) { toast(`Quantidade inválida em "${cod}" (${fdA(data)}): use somente números.`, true); return; }
    bmAlt.push({ empresa: emp, codigo: cod, data, quantidade: q });
  }

  // Verificar se há PREMONTAGEM sendo salva → abrir popup de tipos
  const empAtual = M.empresas.find(x => x.aba === empSel);
  const totalPrem = totalPremontPend(empAtual);
  let tipoJoistQtds = null;
  if (totalPrem > 0) {
    tipoJoistQtds = await pedirTiposJoist(Math.round(totalPrem));
    if (!tipoJoistQtds) { toast('Salvo cancelado.'); return; } // usuário cancelou
  }

  salvando = true; atualizarPendentes();
  const porAba = {};
  pend.forEach((v, k) => { const [aba, data, col] = k.split('|'); (porAba[aba] ||= []).push({ data, col, valor: v === '' ? null : v }); });
  try {
    let total = 0, baixas = [];
    for (const [aba, alteracoes] of Object.entries(porAba)) {
      const corpo = { aba, alteracoes };
      // Inclui breakdown de tipos somente na empresa com PREMONTAGEM
      if (tipoJoistQtds && empAtual && aba === empAtual.aba) corpo.tipo_joist_qtds = tipoJoistQtds;
      const r = await postarBruto(API + 'producao', corpo);
      total += r.celulas;
      if (r.baixa_auto && r.baixa_auto.length) baixas.push(...r.baixa_auto);
      [...pend.keys()].filter(k => k.startsWith(aba + '|')).forEach(k => pend.delete(k));
    }
    if (bmAlt.length) {
      const r = await postarBruto(API + 'bm/apontar', { alteracoes: bmAlt });
      total += r.celulas ?? bmAlt.length;
      bmPend.clear();
    }
    salvando = false;
    await carregar();

    // Sincroniza apontamentos F2 para lançamentos se houver salvamento de produção
    if (porAba) {
      const e = M.empresas.find(x => x.aba === empSel);
      if (e) {
        const datasUnicas = new Set([...pend.keys()].filter(k => k.startsWith(empSel + '|')).map(k => k.split('|')[1]));
        for (const data of datasUnicas) {
          try {
            await postarBruto(API + 'apontamentos/sincronizar-fase2', { data, empresa: e.nome });
          } catch (err) {
            console.warn('Sincronização F2 falhou:', err.message);
          }
        }
      }
    }

    if (baixas.length) {
      const agrup = {};
      baixas.forEach(b => { agrup[b.codigo] = (agrup[b.codigo] || 0) + b.quantidade; });
      const linhas = Object.entries(agrup).map(([c, q]) => {
        const desc = baixas.find(b => b.codigo === c);
        return `${desc ? desc.material : c}: ${q % 1 ? q.toFixed(1) : q}`;
      }).join(', ');
      toast(`Salvo ${ONDE} (${total} célula(s)). Baixa automática: ${linhas}`, false, 6000);
    } else {
      toast(`Salvo ${ONDE} (${total} célula(s))`);
    }
    return true;
  } catch (err) {
    salvando = false; atualizarPendentes();
    toast(err.message, true);
  }
}

// ------------------------------------------------------------ AVANÇO FÍSICO
function realizadoTotal(servico, ate) { return prodServico(servico, null, '0000', ate); }
function realizadoFase(servico, fase, ate) {
  let t = 0;
  M.empresas.forEach(e => {
    e.servicos.filter(s => {
      if (!servicoCompat(s.nome, servico)) return false;
      const sf = faseItem(s.frente);
      if (sf === fase) return true;
      const emp = normEmp(e.nome);
      const sv = ganNorm(s.nome);
      const globoCobertura = emp === 'GLOBO AÇOS' && ['PERFILACAO', 'PERFILAGEM', 'TELHAR', 'TELHA', 'TELHAS', 'INSTALACAO DE TELH'].some(x => sv.includes(x));
      return globoCobertura;
    }).forEach(s => t += producaoServicoValor(e, s, '0000', ate));
  });
  return Math.max(t, prodServicoBm(servico, null, '0000', ate));
}

function faseItem(frente) {
  if (!frente) return '1';
  return frente.toUpperCase().startsWith('GALPÃO F2') ? '2' : '1';
}

function clienteQtdContrato(c) {
  // Valor manual cadastrado tem prioridade sobre o catálogo BM
  if (Number(c?.qtd) > 0) return Number(c.qtd);
  const fase = faseItem(c?.frente);
  if (servicoUsaCatalogoM2(c?.servico)) {
    const qFase = contratoCatalogoServico(c.servico, fase);
    if (qFase > 0) return qFase;
    const qTotal = contratoCatalogoServico(c.servico, '');
    if (qTotal > 0) return fase === '1' ? qTotal : 0;
  }
  return 0;
}
// Meta por dia útil que cumpre a quantidade entre o início planejado e o prazo (mesma unidade da quantidade).
function metaDiaPorPrazo(c) {
  const dias = c?.inicio_plan && c?.prazo ? contarDiasUteis(add(c.inicio_plan, -1), c.prazo) : 0;
  return dias > 0 && c.qtd > 0 ? c.qtd / dias : 0;
}
function clienteComContratoAtual(c) {
  const qtd = clienteQtdContrato(c);
  let meta_dia = c?.qtd ? (Number(c.meta_dia) || 0) * (qtd / (Number(c.qtd) || qtd || 1)) : (Number(c?.meta_dia) || 0);
  const peso = c?.qtd ? (Number(c.peso) || Number(c.qtd) || qtd) * (qtd / (Number(c.qtd) || qtd || 1)) : (Number(c?.peso) || qtd);
  // Serviços medidos em m² (quantidade do catálogo do BM): a meta cadastrada pode estar em outra unidade (ex.: telhas/dia).
  // Se ela não fecha com a quantidade no prazo, a meta passa a ser m² ÷ dias úteis entre início planejado e prazo.
  let meta_derivada = false;
  if (!(Number(c?.qtd) > 0) && qtd > 0 && servicoUsaCatalogoM2(c?.servico)) {
    const porPrazo = metaDiaPorPrazo({ ...c, qtd });
    const dias = porPrazo ? qtd / porPrazo : 0;
    if (porPrazo && !(meta_dia > 0 && meta_dia * dias >= qtd * .5 && meta_dia * dias <= qtd * 2)) { meta_dia = porPrazo; meta_derivada = true; }
  }
  return { ...c, qtd, meta_dia, peso, meta_derivada };
}

// ------------------------------------------------------------ FONTES DO DASHBOARD CLIENTE
// Contrato = soma das atividades do catálogo do BM (EJ + CMM; Globo Aços); nome = nome do catálogo;
// datas = cronograma do cliente (as mesmas do Gantt); meta/dia = contrato ÷ dias úteis entre início e prazo;
// realizado = lançamentos de produção. O catálogo de EJ/CMM cobre o galpão inteiro (Fase 1 + Fase 2) e fica na linha da Fase 1.
const CLIENTE_FONTES = [
  { chave: 'PREMONTAGEM', nome: 'Pré-montagem de joist', atividades: ['EJ-3.1.1-02', 'CMM-3.1.1-02'] },
  { chave: 'ICAMENTO JOIST', nome: 'Instalação de joist', atividades: ['EJ-3.1.1-03', 'CMM-3.1.1-03'] },
  { chave: 'VIGAS', nome: 'Instalação de estrutura principal vigas senoidais e laminadas', atividades: ['EJ-3.1.1-01', 'CMM-3.1.1-01'] },
  { chave: 'PERFILACAO', nome: 'Perfilagem de telhas', atividades: ['GLO-3.2.1-01'] },
  { chave: 'INSTALACAO DE TELHAS', nome: 'Instalação de telhas', atividades: ['GLO-3.2.1-02'] },
  { chave: 'FECHAMENTO', nome: 'Instalação das telhas (fechamento lateral)', atividades: ['GLO-3.2.2-01'] },
  { chave: 'FECH LATERAL ESTRUTURA', nome: 'Fechamento lateral (estrutura)', unidade: 'vão' },
];
function clienteFonte(c) { let k = ganNorm(c?.servico); if (k === 'FECHAMENTO LATERAL ESTRUTURA') k = 'FECH LATERAL ESTRUTURA'; if (k === 'TELHAR') k = 'INSTALACAO DE TELHAS'; return CLIENTE_FONTES.find(f => f.chave === k) || null; }
// mesma atividade em qualquer empresa: mesmo número do código, com qualquer prefixo (EJ-, CMM-, GLO-, atividade copiada…)
const bmSufixo = c => String(c || '').replace(/^[A-Za-z][A-Za-z0-9]*-(?=\d)/, '');
const bmMesmaAtividade = codigos => { const sf = new Set(codigos.map(bmSufixo)); return bmTab('bm_atividades').filter(a => codigos.includes(a.codigo) || sf.has(bmSufixo(a.codigo))); };
function catalogoQtd(codigos) { return soma0(bmMesmaAtividade(codigos), a => Number(a.qtd) || 0); }

function clienteDatasCronograma(c) {
  if (M.cronograma_padrao === false) return null;   // obra nova: as datas vêm do cadastro do cliente ou do cronograma importado, nunca da G200
  let cr = GAN_CRONOGRAMA_CLIENTE.find(x => ganChavePlanejada(x) === ganChavePlanejada(c));
  if (!cr) {   // nome do cadastro mais longo que o do cronograma (ex.: "ECLUSA – TELHAS COBERTURA" × "Eclusa - Telhas"): vale a linha de mesmo início de nome
    const nc = ganNorm(c.servico);
    cr = GAN_CRONOGRAMA_CLIENTE.filter(x => ganNorm(x.frente) === ganNorm(c.frente) && ganFaseNumero(x) === ganFaseNumero(c) && nc.startsWith(ganNorm(x.servico) + ' '))
      .sort((a, b) => ganNorm(b.servico).length - ganNorm(a.servico).length)[0] || null;
  }
  const it = ganAplicarDatas({ ...c, servico: cr?.servico || c.servico, inicio_plan: cr?.inicio_plan || c.inicio_plan, prazo: cr?.prazo || c.prazo });
  return { inicio_plan: it.inicio_plan || null, prazo: it.prazo || null };
}

function clienteAtividadesCatalogo(c, fonte) {
  if (fonte?.unidade === 'vão') {
    return bmCatalogoServico(c.servico).filter(a => ['VAO', 'VAOS'].includes(ganNorm(a.unidade)));
  }
  if (fonte) return bmMesmaAtividade(fonte.atividades);
  if (c._eclusa) return bmTab('bm_atividades').filter(a => eclusaCodigos(c._eclusa).includes(a.codigo));
  if (ehFrenteAnexa(c.frente)) {
    return ganBmAtividades(c).filter(a => bmAtividadeDeAnexo(a));
  }
  return bmCatalogoServico(c.servico, faseItem(c.frente));
}

function clienteColunas(e, c) {
  if (!c.contrato_total && ehFrenteAnexa(c.frente)) return servicosDaFrente(e, c);
  const exatas = e.servicos.filter(s => {
    if (!c.contrato_total && faseItem(s.frente) !== faseItem(c.frente)) return false;
    if (c.unidade === 'vão') return /FECH(?:AMENTO)? LATERAL ESTRUTURA/.test(ganNorm(s.nome));
    return !ehFrenteAnexa(s.frente) && (clienteFonte(s) === clienteFonte(c) && !!clienteFonte(c) || ganNorm(s.nome) === ganNorm(c.servico));
  });
  if (exatas.length || c.unidade === 'vão') return exatas;
  return e.servicos.filter(s => !ehFrenteAnexa(s.frente) && (c.contrato_total || faseItem(s.frente) === faseItem(c.frente))
    && ganServicoCombina(c.servico, s.nome) && (ganNorm(c.servico) !== 'FECHAMENTO' || !ganNorm(s.nome).includes('ESTRUTURA')));
}

function clienteComFontes(c0) {
  const fonte = clienteFonte(c0);
  const contratoTotal = !!fonte;
  const item = { ...c0, ...clienteDatasCronograma(c0), contrato_total: contratoTotal, unidade: fonte?.unidade || '' };
  if (contratoTotal && faseItem(c0.frente) !== '1') return { ...item, qtd: 0, peso: 0 };
  const atividades = clienteAtividadesCatalogo(c0, fonte).filter(a => Number(a.qtd) > 0);
  const unidades = [...new Set(atividades.map(a => {
    const un = bmNormUn(a.unidade);
    if (['UN', 'UND', 'UNIDADE', 'UNIDADES'].includes(un)) return 'un';
    if (['VAO', 'VAOS'].includes(ganNorm(un))) return 'vão';
    return ({ M2: 'm²', M3: 'm³', M: 'm', ML: 'm' })[un] || un.toLowerCase();
  }).filter(Boolean))];
  const qtdCatalogo = unidades.length > 1 ? 0 : fonte?.unidade === 'vão'
    ? Math.max(0, ...atividades.map(a => Number(a.qtd)))
    : soma0(atividades, a => Number(a.qtd));
  const escopos = M.empresas.flatMap(e => clienteColunas(e, item).map(s => Number(s.escopo) || 0));
  const qtdLancamento = fonte?.unidade === 'vão' ? Math.max(0, ...escopos) : soma0(escopos, q => q);
  const qtdOrigem = qtdCatalogo || qtdLancamento;
  const manual = Number((M.contratos_cliente || {})[contratoCliKey(c0)]);
  const contratoManual = !qtdOrigem && manual > 0;
  const qtd = qtdOrigem || (contratoManual ? manual : Number(c0.qtd)) || 0;
  return { ...item, qtd, peso: Number(c0.peso) || qtd, unidade: fonte?.unidade || (unidades.length === 1 ? unidades[0] : ''),
    servico_exib: fonte?.nome || '', fonte_catalogo: qtdCatalogo > 0, contrato_editavel: !qtdOrigem && fonte?.unidade !== 'vão', contrato_manual: contratoManual, meta_dia: metaDiaPorPrazo({ ...item, qtd }) || Number(c0.meta_dia) || 0 };
}
const contratoCliKey = c => `${ganNorm(c?.frente)}|${ganNorm(c?.servico)}`;

// ECLUSA – VIGAS E JOISTS separada em dois itens do cronograma, em unidades: Vigas (contrato = catálogo do BM EJ-3.3.1-01, 9 un) e Joists
// (EJ-3.3.1-03, 18 un). O executado vem do que foi LANÇADO nas colunas da Eclusa de cada empresa, classificadas pelo nome (coluna com "viga"
// = vigas; com "joist" = joists; pré-montagem não entra; coluna que junta as duas palavras não dá para separar e fica de fora).
const ECLUSA_VJ = [['viga', 'ECLUSA – VIGAS', ['EJ-3.3.1-01'], 9], ['joist', 'ECLUSA – JOISTS', ['EJ-3.3.1-03'], 18]];
function eclusaTipoServico(nome) {
  const n = ganNorm(nome);
  if (/PREMONT|PRE MONT/.test(n)) return null;
  const v = /VIGA/.test(n), j = /JOIST/.test(n);
  return v && !j ? 'viga' : j && !v ? 'joist' : v && j ? 'junta' : null;   // 'junta' = coluna única "Vigas e Joists": o lançamento é dividido pelo contrato
}
// Parte de uma coluna "Vigas e Joists" (junta) que cabe a vigas ou a joists: contrato de cada um ÷ contrato total (9 + 18 → 1/3 e 2/3).
function eclusaFracao(tipo) { const tot = soma0(ECLUSA_VJ, d => eclusaQtd(d[0])) || 1; return eclusaQtd(tipo) / tot; }
const eclusaQtd = tipo => { const d = ECLUSA_VJ.find(x => x[0] === tipo); return d ? (catalogoQtd(d[2]) || d[3]) : 0; };
function eclusaSerie(tipo, empNome) {
  const ds = [];
  M.empresas.forEach(e => {
    if (empNome && e.nome !== empNome) return;
    (e.servicos || []).filter(sv => ganNorm(sv.frente) === 'ECLUSA' && [tipo, 'junta'].includes(eclusaTipoServico(sv.nome))).forEach(sv => Object.keys(e.registros || {}).forEach(d => {
      const v = e.registros[d].v[sv.col], f = eclusaTipoServico(sv.nome) === 'junta' ? eclusaFracao(tipo) : 1;
      if (typeof v === 'number' && v > 0) ds.push([d, v * f]);
    }));
  });
  return ds.sort((a, b) => a[0].localeCompare(b[0]));
}
// Eclusa – Vigas / Joists também seguem o catálogo de atividades do BM (mesma atividade da medição): instalação das vigas EJ-3.3.1-01 e
// instalação de joists EJ-3.3.1-03. O que for apontado nessas atividades (Medição) vale como executado, igual ao lançamento da grade;
// o executado da atividade é o MAIOR dos dois (nunca a soma), como nas demais atividades interligadas ao catálogo.
const eclusaCodigos = tipo => { const d = ECLUSA_VJ.find(x => x[0] === tipo); return d ? d[2] : []; };
function eclusaBmSerie(tipo, ate) {
  const cods = eclusaCodigos(tipo), ds = [];
  bmTab('bm_apontamentos').forEach(x => { if (cods.includes(x.codigo) && x.data && (!ate || x.data <= ate) && (Number(x.quantidade) || 0) > 0) ds.push([x.data, Number(x.quantidade)]); });
  return ds.sort((a, b) => a[0].localeCompare(b[0]));
}
function eclusaSepararCliente(lista) {
  const out = [];
  (lista || []).forEach(c => {
    if (ganNorm(c.frente) === 'ECLUSA' && ganNorm(c.servico).includes('VIGAS E JOISTS')) {
      const itens = ECLUSA_VJ.map(([tipo, nome]) => ({ tipo, nome, qtd: eclusaQtd(tipo) })), tot = soma0(itens, x => x.qtd) || 1;
      itens.forEach(x => out.push({ ...c, servico: x.nome, qtd: x.qtd, peso: (Number(c.peso) || 1) * x.qtd / tot, meta_dia: null, _eclusa: x.tipo }));
    } else out.push(c);
  });
  return out;
}
// Frentes anexas (Eclusa, Portaria, Refeitório, Vestiário, Passarelas, Marquise...): o realizado vem só das colunas da própria
// frente (e, na Eclusa, das atividades do BM dela). Antes entrava qualquer serviço de nome parecido (ex.: VIGAS do galpão) e o
// realizado ficava muito acima do que foi lançado.
const ehFrenteAnexa = f => { const n = ganNorm(f); return !!n && (!n.startsWith('GALPAO') || n.includes('MARQUISE')); };
function servicosDaFrente(e, c) {
  if (c._eclusa) return (e.servicos || []).filter(s => ganNorm(s.frente) === 'ECLUSA' && [c._eclusa, 'junta'].includes(eclusaTipoServico(s.nome)));   // Eclusa: vigas ou joists (e a coluna junta "Vigas e Joists")
  const fr = ganNorm(c.frente), sv = ganNorm(c.servico);
  const daFrente = (e.servicos || []).filter(s => ganNorm(s.frente) === fr);
  const exato = daFrente.filter(s => ganNorm(s.nome) === sv);
  return exato.length ? exato : daFrente.filter(s => servicoCompat(s.nome, c.servico));
}
function realizadoAnexo(c, empresaNome, ini, fim) {
  let t = 0;
  M.empresas.forEach(e => {
    if (empresaNome && e.nome !== empresaNome) return;
    servicosDaFrente(e, c).forEach(s => t += producaoServicoValor(e, s, ini, fim) * (c._eclusa && eclusaTipoServico(s.nome) === 'junta' ? eclusaFracao(c._eclusa) : 1));
  });
  return t;
}
function realizadoPeriodoItem(c, empresaNome, ini, fim) {
  if (fim < ini || (clienteFonte(c) && faseItem(c.frente) !== '1')) return 0;
  return soma0(M.empresas.filter(e => !empresaNome || e.nome === empresaNome), e =>
    soma0(clienteColunas(e, c), sv => {
      const fator = c._eclusa && eclusaTipoServico(sv.nome) === 'junta' ? eclusaFracao(c._eclusa) : 1;
      return producaoServicoValor(e, sv, ini, fim) * fator;
    }));
}
function realizadoItem(c, ate) {
  return realizadoPeriodoItem(c, null, '0000', ate);
}

function contratoLinhas(ate = ref) {
  const ini = add(ate, -14);
  let du = 0; for (let d = ini; d <= ate; d = add(d, 1)) if (diaUtil(d)) du++;
  return M.cliente.filter(c => !faseFiltro || faseItem(c.frente) === faseFiltro).map(c0 => {
    const c = clienteComFontes(c0);
    const fase = faseItem(c.frente);
    const real = realizadoItem(c, ate);
    const ritmo = (real - realizadoItem(c, add(ini, -1))) / Math.max(du, 1);
    const saldo = c.qtd ? Math.max(c.qtd - real, 0) : null;
    let projecao = null, status;
    if (!c.qtd) {
      status = real > 0 ? 'EM ANDAMENTO' : 'SEM CONTRATO';
    } else if (saldo <= 0) status = 'CONCLUÍDO';
    else if (ritmo <= 0 && c.inicio_plan && c.inicio_plan > ate) {
      status = 'NÃO INICIADO';
      if (c.meta_dia) projecao = somarDiasUteis(add(c.inicio_plan, -1), Math.ceil(saldo / c.meta_dia));
    } else if (ritmo <= 0) status = 'SEM RITMO';
    else {
      projecao = somarDiasUteis(ate, Math.ceil(saldo / ritmo));
      status = c.prazo && projecao > c.prazo ? 'ATRASO' : 'NO PRAZO';
    }
    const necessario = c.qtd && c.prazo && saldo > 0 && c.prazo > ate ? saldo / Math.max(1, contarDiasUteis(ate, c.prazo)) : null;
    return { ...c, real, ritmo, saldo, projecao, status, necessario, fase: faseItem(c.frente) };
  });
}
const COR_STATUS = { 'CONCLUÍDO': 'verde', 'NO PRAZO': 'verde', 'ADIANTADO': 'verde', 'ATRASO': 'vermelho', 'ATRASADO': 'vermelho', 'SEM RITMO': 'amarelo', 'NÃO INICIADO': 'pendente', 'NO LIMITE': 'amarelo' };
function ganStatusCor(status) { return COR_STATUS[status] || 'pendente'; }
function ganStatusAtrasado(status) { return status === 'ATRASADO' || status === 'ATRASO'; }

// Projeção de período por empresa — usa escopo próprio de cada empresa (servicos.escopo) e produção individual
function projecoesPorEmpresa(ate) {
  const ini14 = add(ate, -14);
  let du = 0; for (let d = ini14; d <= ate; d = add(d, 1)) if (diaUtil(d)) du++;
  const duRestante = contarDiasUteis(ate, per.fim);
  const result = [];
  M.empresas.forEach(e => {
    e.servicos.filter(sv => sv.escopo > 0 && (!faseFiltro || faseItem(sv.frente) === faseFiltro)).forEach(sv => {
      const acum = producaoServicoValor(e, sv, '0000', ate);
      const acumIni14 = producaoServicoValor(e, sv, '0000', add(ini14, -1));
      const ritmo = (acum - acumIni14) / Math.max(du, 1);
      const realPer = producaoServicoValor(e, sv, per.ini, ate);
      const maxProdPeriodo = Math.max(sv.escopo - (acum - realPer), 0);
      const projetadoPer = Math.min(maxProdPeriodo, Math.max(0, realPer + ritmo * duRestante));
      const saldo = Math.max(sv.escopo - acum, 0);
      let projecao = null, status;
      if (saldo <= 0) {
        status = 'CONCLUÍDO';
      } else if (ritmo <= 0) {
        status = acum > 0 ? 'SEM RITMO' : 'SEM PRODUÇÃO';
      } else {
        projecao = somarDiasUteis(ate, Math.ceil(saldo / ritmo));
        const cl = M.cliente.find(c => servicoCompat(sv.nome, c.servico) && faseItem(c.frente) === faseItem(sv.frente));
        status = cl?.prazo && projecao > cl.prazo ? 'ATRASO' : 'NO PRAZO';
      }
      result.push({ emp: e.nome, e, serv: sv.nome, sv, acum, ritmo, saldo, projecao, status, projetadoPer, escopo: sv.escopo });
    });
  });
  return result;
}

// ------------------------------------------------------------ CRONOGRAMA (GANTT) PREVISTO x REALIZADO
// Previsto: início planejado até o término pela meta do cliente (meta/dia x dias úteis), com o prazo contratual marcado.
// Realizado: primeiro dia com produção até a data de referência (ou até concluir), preenchido pelo % do contrato produzido.
// Tracejado: término projetado no ritmo das últimas duas semanas.
const ganEst = { zoom: 'normal', frente: '', porEmp: false, escopo: (() => { try { const v = sessionStorage.getItem('obra-gantt-escopo:' + (window.OBRA_ATUAL?.id || window.location.pathname)); return ['estrutura', 'cobertura'].includes(v) ? v : 'geral'; } catch { return 'geral'; } })() };
const GAN_PX = { semana: 2.2, normal: 4.5, detalhe: 11 };
const GAN_ESQ = 300;


// Cronograma previsto do cliente extraído do PDF "02 - F.PLA.005 - Cronograma Rótula - LSF G200 - 19 08 26".
// Usado somente no Gantt: ajusta as barras planejadas e cria atividades planejadas novas sem alterar medição/BM.
const GAN_CRONOGRAMA_CLIENTE = [
  // Galpão - Fase 1
  { frente: 'GALPÃO F1 – FECHAMENTO LATERAL', fase: '1', servico: 'Fech. Lateral – Estrutura', inicio_plan: '2026-09-17', prazo: '2026-12-07', fontes: ['Fech. Lateral – Estrutura', 'Fechamento Lateral Estrutura', 'Fechamento Lateral'] },
  { frente: 'GALPÃO F1 – FECHAMENTO LATERAL', fase: '1', servico: 'Fechamento', inicio_plan: '2026-09-30', prazo: '2026-12-18', fontes: ['Fechamento', 'Fechamento Lateral Telha PIR', 'Telha PIR'] },
  { frente: 'GALPÃO F1 – MARQUISE', fase: '1', servico: 'Marquise - Vigas', inicio_plan: '2026-09-24', prazo: '2026-12-07', fontes: ['Marquise - Vigas', 'Vigas'] },
  { frente: 'GALPÃO F1 – MARQUISE', fase: '1', servico: 'Marquise - Montagem Terças', inicio_plan: '2026-10-06', prazo: '2026-12-17', fontes: ['Marquise - Montagem Terças', 'Terças'] },
  { frente: 'GALPÃO F1 – MARQUISE', fase: '1', servico: 'Marquise - Calhas', inicio_plan: '2026-10-07', prazo: '2026-12-18', fontes: ['Marquise - Calhas', 'Calhas'] },
  { frente: 'GALPÃO F1 – MARQUISE', fase: '1', servico: 'Marquise - Telhas', inicio_plan: '2026-10-15', prazo: '2026-12-28', fontes: ['Marquise - Telhas', 'Telhas', 'Instalação de telhas'] },
  { frente: 'GALPÃO F1 – MARQUISE', fase: '1', servico: 'Marquise - Testeira', inicio_plan: '2026-10-19', prazo: '2026-12-30', fontes: ['Marquise - Testeira', 'Testeira'] },

  // Prédios anexos / áreas complementares
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Vigas', inicio_plan: '2026-09-08', prazo: '2026-09-16', fontes: [], _eclusa: 'viga' },
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Joists', inicio_plan: '2026-09-08', prazo: '2026-09-16', fontes: [], _eclusa: 'joist' },
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Calhas', inicio_plan: '2026-09-17', prazo: '2026-09-23', fontes: ['Eclusa', 'Calhas'] },
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Telhas', inicio_plan: '2026-09-24', prazo: '2026-10-09', fontes: ['Eclusa', 'Telhas', 'Instalação de telhas'] },
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Fechamento ACM', inicio_plan: '2026-11-03', prazo: '2026-11-12', fontes: ['Eclusa', 'Fechamento ACM', 'Fechamento'] },
  { frente: 'ECLUSA', fase: '1', servico: 'Eclusa - Rufos e Arremates', inicio_plan: '2026-11-03', prazo: '2026-11-16', fontes: ['Eclusa', 'Rufos', 'Arremates'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Vigas e Terças', inicio_plan: '2026-09-17', prazo: '2026-09-28', fontes: ['Portaria', 'Vigas', 'Terças'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Calhas', inicio_plan: '2026-09-29', prazo: '2026-10-01', fontes: ['Portaria', 'Calhas'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Telhas', inicio_plan: '2026-10-13', prazo: '2026-10-26', fontes: ['Portaria', 'Telhas', 'Instalação de telhas'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Platibanda', inicio_plan: '2026-10-27', prazo: '2026-11-05', fontes: ['Portaria', 'Platibanda'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Fechamento ACM', inicio_plan: '2026-11-16', prazo: '2026-11-24', fontes: ['Portaria', 'Fechamento ACM', 'Fechamento'] },
  { frente: 'PORTARIA', fase: '1', servico: 'Portaria - Rufos e Arremates', inicio_plan: '2026-11-16', prazo: '2026-11-25', fontes: ['Portaria', 'Rufos', 'Arremates'] },
  { frente: 'REFEITÓRIO', fase: '1', servico: 'Refeitório - Vigas e Terças', inicio_plan: '2026-09-29', prazo: '2026-10-07', fontes: ['Refeitório', 'Vigas', 'Terças'] },
  { frente: 'REFEITÓRIO', fase: '1', servico: 'Refeitório - Calhas', inicio_plan: '2026-10-08', prazo: '2026-10-14', fontes: ['Refeitório', 'Calhas'] },
  { frente: 'REFEITÓRIO', fase: '1', servico: 'Refeitório - Telhas', inicio_plan: '2026-10-09', prazo: '2026-10-21', fontes: ['Refeitório', 'Telhas', 'Instalação de telhas'] },
  { frente: 'REFEITÓRIO', fase: '1', servico: 'Refeitório - Rufos e Arremates', inicio_plan: '2026-11-23', prazo: '2026-12-02', fontes: ['Refeitório', 'Rufos', 'Arremates'] },
  { frente: 'VESTIÁRIO', fase: '1', servico: 'Vestiário - Vigas e Terças', inicio_plan: '2026-10-08', prazo: '2026-10-15', fontes: ['Vestiário', 'Vigas', 'Terças'] },
  { frente: 'VESTIÁRIO', fase: '1', servico: 'Vestiário - Calhas', inicio_plan: '2026-10-16', prazo: '2026-10-20', fontes: ['Vestiário', 'Calhas'] },
  { frente: 'VESTIÁRIO', fase: '1', servico: 'Vestiário - Telhas', inicio_plan: '2026-10-21', prazo: '2026-11-06', fontes: ['Vestiário', 'Telhas', 'Instalação de telhas'] },
  { frente: 'VESTIÁRIO', fase: '1', servico: 'Vestiário - Rufos e Arremates', inicio_plan: '2026-12-08', prazo: '2026-12-21', fontes: ['Vestiário', 'Rufos', 'Arremates'] },
  { frente: 'PASSARELAS / ÁREA DE VIVÊNCIA', fase: '1', servico: 'Cobertura de Pedestres - Estrutura', inicio_plan: '2026-10-16', prazo: '2026-12-16', fontes: ['Cobertura de Pedestres', 'Passarela', 'Estrutura'] },
  { frente: 'PASSARELAS / ÁREA DE VIVÊNCIA', fase: '1', servico: 'Cobertura de Pedestres - Telhas', inicio_plan: '2026-11-16', prazo: '2026-12-09', fontes: ['Cobertura de Pedestres', 'Telhas', 'Instalação de telhas'] },
  { frente: 'PASSARELAS / ÁREA DE VIVÊNCIA', fase: '1', servico: 'Cobertura de Pedestres - Testeira', inicio_plan: '2026-11-27', prazo: '2026-12-14', fontes: ['Cobertura de Pedestres', 'Testeira'] },
  { frente: 'PASSARELAS / ÁREA DE VIVÊNCIA', fase: '1', servico: 'Cobertura Área de Vivência', inicio_plan: '2026-11-18', prazo: '2026-12-16', fontes: ['Área de Vivência', 'Cobertura'] },

];

const GAN_AJUSTES_DATAS_PADRAO = {
  'GALPÃO F1 – COBERTURA|Instalação de telhas|1': { inicio_plan: '2026-10-01', prazo: '2026-11-27' },
  'GALPÃO F1 – FECHAMENTO LATERAL|Fech. Lateral – Estrutura|1': { inicio_plan: '2026-10-01' },
  'GALPÃO F1 – FECHAMENTO LATERAL|Fechamento|1': { inicio_plan: '2026-10-01' },
  'ECLUSA|Eclusa - Vigas|1': { inicio_plan: '2026-10-13', prazo: '2026-10-21' },
  'ECLUSA|Eclusa - Joists|1': { inicio_plan: '2026-10-13', prazo: '2026-10-21' },
  'ECLUSA|Eclusa - Calhas|1': { inicio_plan: '2026-10-22', prazo: '2026-10-28' },
  'ECLUSA|Eclusa - Telhas|1': { inicio_plan: '2026-10-29', prazo: '2026-11-13' },
  'ECLUSA|Eclusa - Fechamento ACM|1': { inicio_plan: '2026-12-03', prazo: '2026-12-14' },
  'ECLUSA|Eclusa - Rufos e Arremates|1': { inicio_plan: '2026-12-03', prazo: '2026-12-16' },
  'PORTARIA|Portaria - Vigas e Terças|1': { inicio_plan: '2026-10-17', prazo: '2026-10-28' },
  'PORTARIA|Portaria - Calhas|1': { inicio_plan: '2026-10-29', prazo: '2026-10-31' },
  'PORTARIA|Portaria - Telhas|1': { inicio_plan: '2026-11-12', prazo: '2026-11-25' },
  'PORTARIA|Portaria - Platibanda|1': { inicio_plan: '2026-11-26', prazo: '2026-12-05' },
  'PORTARIA|Portaria - Fechamento ACM|1': { inicio_plan: '2026-12-16', prazo: '2026-12-24' },
  'PORTARIA|Portaria - Rufos e Arremates|1': { inicio_plan: '2026-12-16', prazo: '2026-12-25' },
  'REFEITÓRIO|Refeitório - Vigas e Terças|1': { inicio_plan: '2026-10-29', prazo: '2026-11-06' },
  'REFEITÓRIO|Refeitório - Calhas|1': { inicio_plan: '2026-11-07', prazo: '2026-11-13' },
  'REFEITÓRIO|Refeitório - Telhas|1': { inicio_plan: '2026-11-08', prazo: '2026-11-20' },
  'REFEITÓRIO|Refeitório - Rufos e Arremates|1': { inicio_plan: '2026-12-23', prazo: '2027-01-01' },
  'VESTIÁRIO|Vestiário - Vigas e Terças|1': { inicio_plan: '2026-11-07', prazo: '2026-11-14' },
  'VESTIÁRIO|Vestiário - Calhas|1': { inicio_plan: '2026-11-15', prazo: '2026-11-19' },
  'VESTIÁRIO|Vestiário - Telhas|1': { inicio_plan: '2026-11-20', prazo: '2026-12-06' },
  'VESTIÁRIO|Vestiário - Rufos e Arremates|1': { inicio_plan: '2027-01-07', prazo: '2027-01-20' },
  'PASSARELAS / ÁREA DE VIVÊNCIA|Cobertura de Pedestres - Estrutura|1': { inicio_plan: '2026-11-15', prazo: '2027-01-15' },
  'PASSARELAS / ÁREA DE VIVÊNCIA|Cobertura de Pedestres - Telhas|1': { inicio_plan: '2026-12-16', prazo: '2027-01-08' },
  'PASSARELAS / ÁREA DE VIVÊNCIA|Cobertura de Pedestres - Testeira|1': { inicio_plan: '2026-12-27', prazo: '2027-01-13' },
  'PASSARELAS / ÁREA DE VIVÊNCIA|Cobertura Área de Vivência|1': { inicio_plan: '2026-12-18', prazo: '2027-01-15' },
};

function ganDataKey(it) { const k = `${it.frente || 'SEM FRENTE'}|${it.servico}|${ganFaseNumero(it)}`; return it._ganEscopo && it._ganEscopo !== 'geral' ? k + '|' + it._ganEscopo : k; }
function ganDataOverrides() {
  try {
    const o = JSON.parse(localStorage.getItem('obra198_gantt_datas') || '{}') || {};
    // datas salvas antes de "Telhar" virar "Instalação de telhas": passam para a chave nova
    const antigas = Object.keys(o).filter(k => /\|telhar\|/i.test(k));
    if (antigas.length) {
      antigas.forEach(k => { o[k.replace(/\|telhar\|/i, '|Instalação de telhas|')] ||= o[k]; delete o[k]; });
      localStorage.setItem('obra198_gantt_datas', JSON.stringify(o));
    }
    return o;
  } catch { return {}; }
}

// Programação da G200 revisada em 14/12/2026. Datas condicionais não alteram produção/BMs.
const GAN_PROGRAMACAO_REV = 'g200-anexos-20261214';
const GAN_VESTIARIO_REV = 'vestiario-mais-30-20261214';
function ganProgramacaoAtividade(it) {
  if (!M?.cronograma_padrao || !it._ganCatalogo) return null;
  const cod = it._ganCodigo, p = (inicio_plan, prazo, nota) => ({ inicio_plan, prazo, nota });
  const projeto = 'Referência condicionada à solução de projetos após não conformidade e avaria por terceiros. Equipe a definir.';
  const liberacao = 'Condicionado à confirmação da liberação com uma semana de antecedência para programar a equipe. Terça Z na fábrica.';
  if (/^3\.3\.3-0[1-4]$/.test(cod)) return p('2026-11-26','2026-12-02',projeto+' Reconfirmar a janela da estrutura da cobertura.');
  if (cod==='3.3.8-01') return p('2027-01-09','2027-01-13',liberacao+' Programação deslocada em 30 dias; duração de 5 dias corridos preservada.');
  if (cod==='3.3.8-02') return p('2027-01-13','2027-01-17',liberacao+' Programação deslocada em 30 dias; duração de 5 dias corridos preservada.');
  if (/^3\.3\.8-0[34]$/.test(cod)) return p('2027-01-18','2027-01-25','Alinhado após as terças, conforme confirmação da programação. Duração original de 8 dias corridos preservada; condicionado à liberação da frente.');
  if (cod==='3.4.1-04') return p('2027-01-26','2027-02-04','Cobertura do Vestiário reprogramada após a estrutura. Duração original de 10 dias corridos preservada.');
  if (/^3\.3\.[78]-01$/.test(cod)) return p('2026-12-10','2026-12-14',liberacao+' 10/12 é a referência de liberação; vigas até 14/12.');
  if (/^3\.3\.[78]-02$/.test(cod)) return p('2026-12-14','2026-12-18',liberacao);
  if (cod==='3.4.1-02') return p(null,'2026-12-12','Meta de término condicionada à solução de projetos e conclusão da estrutura da Portaria. Início a reconfirmar.');
  if (['3.4.2-01','3.4.2-02','3.4.2-04'].includes(cod)) return p('2027-01-06','2027-01-15','Janela de retomada da cobertura. Sem frente de 20/12/2026 a 05/01/2027; conclusão em 15/01, condicionada à liberação e à estrutura.');
  if (cod==='3.4.2-03') return p('2027-01-23','2027-02-15','Meta revisada de rufos e arremates do Refeitório, após evolução da cobertura.');
  if (cod==='3.4.4-03') return p(null,'2026-12-01','Conclusão prevista informada para 01/12/2026 — Globo Aços. Avanço físico permanece o dos lançamentos.');
  if (['3.4.10-02','3.4.10-09','3.4.10-04','3.4.10-11','3.4.10-06','3.4.10-13'].includes(cod)) return p(null,null,'Datas a definir conforme liberação da frente e evolução da montagem/cobertura. Não considerar as metas anteriores de 30/12 ou 10/01.');
  if (cod==='3.4.1-07') return p(null,null,'Rufos consolidados dos anexos: quantidade única preservada. Prazos por local nos marcos da programação; sem rateio de quantidade inventado.');
  if (['3.4.10-01','3.4.10-08'].includes(cod)) return {nota:'Calhas da Eclusa informadas como finalizadas. Data de conclusão não informada; confirmação física pelos lançamentos.'};
  return null;
}
function ganProgramacaoMarcos(escopo='geral') {
  if (!M?.cronograma_padrao) return [];
  const visivel = bmTab('bm_atividades'), tem = cod => visivel.some(a=>ganCatCodigo(a)===cod);
  const xs=[];
  if(escopo!=='cobertura' && tem('3.3.3-01'))xs.push(['Portaria','Estrutura da cobertura','2026-11-26','2026-12-02','Referência a reconfirmar após solução de projetos; equipe a definir.']);
  if(escopo!=='cobertura' && tem('3.3.7-01'))xs.push(['Refeitório','Vigas · liberação em 10/12','2026-12-10','2026-12-14','Confirmar liberação com uma semana de antecedência.']);
  if(escopo!=='cobertura' && tem('3.3.8-01'))xs.push(['Vestiário','Vigas','2027-01-09','2027-01-13','Deslocado em 30 dias; duração preservada.']);
  if(escopo!=='cobertura' && tem('3.3.7-02'))xs.push(['Refeitório','Terça Z','2026-12-14','2026-12-18','Material na fábrica; programação depende da liberação.']);
  if(escopo!=='cobertura' && tem('3.3.8-02'))xs.push(['Vestiário','Terça Z','2027-01-13','2027-01-17','Deslocado em 30 dias; duração preservada.']);
  if(escopo!=='cobertura' && (tem('3.3.8-03')||tem('3.3.8-04')))xs.push(['Vestiário','Contraventamento e checklist','2027-01-18','2027-01-25','Após as terças; duração de 8 dias preservada.']);
  if(escopo!=='estrutura' && tem('3.4.1-02'))xs.push(['Portaria','Telhas da cobertura',null,'2026-12-12','Condicionado à solução de projetos e conclusão da estrutura.']);
  if(escopo!=='estrutura' && tem('3.4.2-01'))xs.push(['Refeitório','Cobertura · retomada','2027-01-06','2027-01-15','Sem frente de cobertura após 19/12 até o retorno em 06/01.']);
  if(escopo!=='estrutura' && tem('3.4.1-04'))xs.push(['Vestiário','Cobertura','2027-01-26','2027-02-04','Após a estrutura; duração de 10 dias preservada.']);
  if(escopo!=='estrutura' && tem('3.4.2-03'))xs.push(['Refeitório','Rufos e arremates','2027-01-23','2027-02-15','Meta revisada; calhas acompanham liberação e cobertura.']);
  if(escopo!=='estrutura' && tem('3.4.1-07')) {
    xs.push(['Portaria','Rufos e arremates','2027-01-06','2027-01-22','Meta de referência condicionada à solução de projetos.']);
    xs.push(['Vestiário','Rufos e arremates','2027-01-23','2027-02-15','Meta revisada; calhas acompanham liberação e cobertura.']);
  }
  if(escopo!=='estrutura' && tem('3.4.4-03')) xs.push(['Eclusa','Rufos e arremates',null,'2026-12-01','Conclusão prevista informada; Globo Aços.']);
  return xs;
}
function ganProgramacaoResumo(escopo='geral') {
 const linhas=ganProgramacaoMarcos(escopo);if(!linhas.length)return '';
 return '<div class="caixa gan-programacao"><h3>Marcos por local · programação revisada</h3><p class="nota">Eclusa: testeira informada como finalizada (EJ) e calhas finalizadas, sem data de conclusão informada. O avanço permanece o dos lançamentos. Referências sujeitas à liberação de projetos e frentes. Estes marcos não duplicam quantidades nem entram no avanço físico. Recesso da cobertura: 20/12/2026 a 05/01/2027.</p><table class="tabela"><thead><tr><th>Local</th><th>Serviço</th><th>Início de referência</th><th>Fim de referência</th><th>Premissa</th></tr></thead><tbody>'+linhas.map(x=>'<tr>'+x.map((v,i)=>'<td>'+esc(i===2||i===3?v?fdA(v):'A confirmar':v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}

function ganSalvarDataOverride(k, v) { const o = ganDataOverrides(); o[k] = { ...v, _rev: ganImpRev(), _programacao: GAN_PROGRAMACAO_REV, _vestiario_rev: GAN_VESTIARIO_REV }; localStorage.setItem('obra198_gantt_datas', JSON.stringify(o)); }
function ganAplicarDatas(it) {
  const k = ganDataKey(it), kn = ganNorm(k);
  const padrao = Object.entries(GAN_AJUSTES_DATAS_PADRAO).find(([kk]) => ganNorm(kk) === kn);
  // Cronograma importado (aba Gantt › Importar cronograma) vale sobre as datas padrão. A data alterada à mão neste navegador ("Alterar datas")
  // só vale sobre o importado se foi feita DEPOIS da importação atual (mesma revisão); ajuste antigo não esconde o cronograma novo.
  const baseK = it._ganEscopo && it._ganEscopo !== 'geral' ? ganDataKey({ ...it, _ganEscopo: 'geral' }) : k;
  const imp = ganImpMapa()?.linhas.get(kn) || ganImpMapa()?.linhas.get(ganNorm(baseK)) || null;
  const overrides = ganDataOverrides(), loc = overrides[k] || overrides[baseK] || null;
  const locVale = !!loc && (!imp || loc._rev === ganImpRev());
  const aj = { ...(padrao ? padrao[1] : {}), ...(imp ? { inicio_plan: imp.inicio_plan, prazo: imp.prazo } : {}), ...(locVale ? loc : {}) };
  const programa=ganProgramacaoAtividade(it);
  if(programa){
    const alvoVestiario=it._ganCatalogo && (/^3\.3\.8-/.test(it._ganCodigo)||it._ganCodigo==='3.4.1-04');
    const usarLocal=locVale && loc._programacao===GAN_PROGRAMACAO_REV && (!alvoVestiario||loc._vestiario_rev===GAN_VESTIARIO_REV);
    Object.assign(aj,programa,usarLocal?loc:{});
    it._ganProgramacaoNota=programa.nota;
    it._ganDatasOrigem='Programação revisada em 14/12/2026'+(usarLocal?' · ajuste manual posterior':'');
  }
  if(Object.prototype.hasOwnProperty.call(aj,'inicio_plan'))it.inicio_plan=aj.inicio_plan;
  if(Object.prototype.hasOwnProperty.call(aj,'prazo'))it.prazo=aj.prazo;
  if (imp) { it._impNomes = imp.nomes; if (!locVale) it._impDatas = true; }
  return it;
}

// ---- Cronograma importado (PDF, planilha ou MS Project): M.cronograma_importado = { arquivo, rev, substituir, atividades: [{ nome, grupo, inicio, fim, vinculo }] }
// vinculo.tipo: 'linha' = atividade que já existe no Gantt (as datas dela passam a ser as do arquivo; vale em todas as telas);
//               'bm' = atividade(s) do catálogo (linha nova no Gantt com o avanço lido dos lançamentos); 'nova' = linha nova sem leitura; 'ignorar'.
function ganImp() { const ci = M && M.cronograma_importado; return ci && Array.isArray(ci.atividades) && ci.atividades.length ? ci : null; }
function ganImpRev() { return Number(M?.cronograma_importado?.rev) || 0; }
let ganImpCache = null;
function ganImpMapa() {
  const ci = ganImp();
  if (!ci) return null;
  if (ganImpCache && ganImpCache.src === ci) return ganImpCache;
  const linhas = new Map();
  ci.atividades.forEach(a => {
    const v = a.vinculo || {};
    if (v.tipo !== 'linha' || !v.chave || !ehISO(a.inicio) || !ehISO(a.fim)) return;
    const kn = ganNorm(v.chave), o = linhas.get(kn) || { inicio_plan: a.inicio, prazo: a.fim, nomes: [] };
    if (a.inicio < o.inicio_plan) o.inicio_plan = a.inicio;   // várias atividades do arquivo na mesma linha (ex.: Fase 1 e Fase 2): do primeiro início ao último término
    if (a.fim > o.prazo) o.prazo = a.fim;
    o.nomes.push(a.nome);
    linhas.set(kn, o);
  });
  return ganImpCache = { src: ci, linhas };
}
const ganImpChaveAtiv = cod => typeof vcChaveAtiv === 'function' ? vcChaveAtiv(cod) : String(cod || '').replace(/^(EJ|CMM)-/, '');
// Linhas novas do Gantt criadas pelo cronograma importado (só na aba Cronograma: não entram em Planejamento, Projeção nem no avanço ponderado).
function ganLinhasImportadas(c) {
  const ci = ganImp();
  if (!ci) return [];
  const todas = bmTab('bm_atividades'), pesoItem = new Map();
  todas.forEach(a => { const k = `${a.empresa}|${a.item}`; pesoItem.set(k, (pesoItem.get(k) || 0) + (a.peso || 0)); });
  return ci.atividades.filter(a => ['bm', 'nova'].includes(a.vinculo?.tipo) && ehISO(a.inicio) && ehISO(a.fim)).map(a => {
    const cods = a.vinculo.tipo === 'bm' ? (a.vinculo.cods || []) : [];
    const ats = cods.length ? todas.filter(x => cods.includes(ganImpChaveAtiv(x.codigo))) : [];
    const frente = String((a.grupo || []).slice(-1)[0] || 'CRONOGRAMA IMPORTADO').toUpperCase();
    const mesmaUn = ats.length > 0 && cods.length === 1 && new Set(ats.map(x => ganNorm(x.unidade))).size === 1 && ats.every(x => Number(x.qtd) > 0);
    const qtd = mesmaUn ? soma0(ats, x => Number(x.qtd) || 0) : 100;
    const it = { frente, fase: '1', servico: a.nome, inicio_plan: a.inicio, prazo: a.fim, qtd, peso: 1, virtual_gantt: true, bm_percentual: !mesmaUn, _impId: a.id, _impUn: mesmaUn ? (ats[0].unidade || '') : '%' };
    it.meta_dia = metaDiaPorPrazo(it);
    let realAc = 0; const ds = [], emp = new Map();
    if (ats.length) {
      const valor = x => Math.max(x.valor_rotula || x.valor_qpc || 0, 0) * ((x.peso || 0) / (pesoItem.get(`${x.empresa}|${x.item}`) || 1));
      const somaV = soma0(ats, valor);
      ats.forEach(x => {
        const q = Number(x.qtd) || 0, real = Math.min(q || Infinity, Math.max(0, bmRealizado(x, c)));
        const w = mesmaUn ? 1 : (somaV > 0 ? valor(x) / somaV : 1 / ats.length) * (q ? 100 / q : 0);   // % = parte do valor da atividade × avanço dela
        const bruto = ganBmDatasAtividade(x, c), totB = soma0(bruto, ([, v]) => v), f = totB > 0 ? real / totB : 0;
        realAc += real * w;
        const lista = bruto.map(([d, v]) => [d, v * f * w]).filter(([, v]) => v > 0);
        ds.push(...lista);
        if (lista.length) emp.set(x.empresa, [...(emp.get(x.empresa) || []), ...lista]);
      });
    }
    ds.sort((x, y) => x[0].localeCompare(y[0]));
    const semLeitura = !ats.length, prevAc = prevCliente(it, c), concluiu = !semLeitura && realAc >= qtd - 1e-6;
    const status = semLeitura ? 'SEM LEITURA' : concluiu ? 'CONCLUÍDO' : prevAc === 0 && realAc === 0 ? 'NÃO INICIADO' : realAc >= prevAc ? 'ADIANTADO' : realAc >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
    return { it, ini: a.inicio, fimPrev: a.fim, prazo: a.fim, ri: ds.length ? ds[0][0] : null, rf: concluiu && ds.length ? ds[ds.length - 1][0] : (ds.length ? c : null), ultimo: ds.length ? ds[ds.length - 1][0] : null,
      realAc, prevAc, pctReal: Math.min(1, realAc / qtd), pctPrev: Math.min(1, prevAc / qtd), projecao: null, status, semLeitura, dsReal: ds,
      porEmp: [...emp.entries()].map(([nome, lista]) => ({ nome, ds: lista.sort((x, y) => x[0].localeCompare(y[0])) })),
      impDetalhe: semLeitura ? (cods.length ? 'Atividade do catálogo vinculada não encontrada: ' + cods.join(', ') : 'Sem vínculo com atividade lançada: só o previsto') : 'Catálogo: ' + ats.map(x => x.codigo).join(', ') };
  });
}


function ganSuprimirAvancoVisual(it) {
  if (it._eclusa || ganBmAtividadesEspecificas(it).length) return false;
  const fr = ganNorm(it.frente), sv = ganNorm(it.servico);
  return fr === 'ECLUSA'
    || fr === 'PORTARIA'
    || fr === 'REFEITORIO'
    || fr === 'VESTIARIO'
    || fr.includes('PASSARELAS')
    || fr.includes('AREA DE VIVENCIA')
    || fr.includes('MARQUISE')
    || fr === 'GALPAO F2'
    || fr.includes('GALPAO F2')
    || fr.includes('FECHAMENTO LATERAL') && fr.includes('GALPAO F2')
    || (fr.includes('GALPAO F2') && sv.includes('FECHAMENTO'));
}

function ganServicosFonte(itOuServico) {
  if (typeof itOuServico === 'string') return [itOuServico];
  return [...new Set([itOuServico.servico, ...(itOuServico.fontes || [])].filter(Boolean))];
}

function ganServicoCombina(servicoFonte, servicoLancado) {
  const a = ganNorm(servicoFonte), b = ganNorm(servicoLancado);
  if (!a || !b) return false;
  const alvoPerfil = a.includes('PERFILAG') || a.includes('PERFILAC');
  const fontePerfil = b.includes('PERFILAG') || b.includes('PERFILAC');
  if (alvoPerfil) return fontePerfil;
  if (ehTelhar(a)) return !fontePerfil && !b.includes('PERFIL') && (b.includes('INSTALACAO DE TELH') || b.includes('INSTALACAO DE ISOLAMENTO ACUSTICO') || b.includes('FACEFELT') || b === 'TELHAS' || b.includes(' TELHAS'));
  if (fontePerfil) return false;   // coluna de perfilagem só alimenta serviço de perfilagem (ex.: "Telhas" genérico não puxa "Perfilagem de telhas")
  return a === b || a.includes(b) || b.includes(a);
}

function ganProducao(itOuServico, empNome, somenteGrade = false) {
  if (itOuServico && itOuServico._eclusa) return eclusaSerie(itOuServico._eclusa, empNome);   // Eclusa: só as colunas de vigas ou de joists
  const fontes = ganServicosFonte(itOuServico), frenteAlvo = typeof itOuServico === 'string' ? null : itOuServico.frente;
  const ds = [], dsBmAp = [];   // grade e apontamentos do BM separados: o mesmo trabalho pode estar nas duas fontes (telhas apontadas no mapa lançam nas duas)
  M.empresas.forEach(e => {
    if (empNome && e.nome !== empNome) return;
    e.servicos.filter(s => fontes.some(f => ganServicoCombina(f, s.nome) && servicoLancadoPermitido(s, f, frenteAlvo))).forEach(s => Object.keys(e.registros).forEach(d => {
      const v = e.registros[d].v[s.col];
      const ajustado = v;
      if (typeof ajustado === 'number' && ajustado > 0) ds.push([d, ajustado]);
    }));
  });
  if (somenteGrade) return ds;
  if (T && Array.isArray(T.bm_atividades) && Array.isArray(T.bm_apontamentos)) {
    fontes.forEach(f => {
      const atividades = T.bm_atividades.filter(a => (!empNome || normEmp(a.empresa) === normEmp(empNome)) && bmAtividadeCompatServico(a, f) && bmAtividadePermitida(a, frenteAlvo));
      const porCod = new Map(atividades.map(a => [String(a.codigo), a]));
      T.bm_apontamentos.forEach(x => {
        const a = porCod.get(String(x.codigo));
        if (!a || !x.data || !(Number(x.quantidade) > 0)) return;
        dsBmAp.push([x.data, bmApontamentoServicoValor(a, x.quantidade, f)]);
      });
    });
  }
  // vale a MAIOR fonte (grade × BM), nunca a soma: antes 1.720 m² lançados na grade e no BM viravam 3.440 no realizado
  const tot = l => soma0(l, ([, v]) => v);
  if (tot(dsBmAp) > tot(ds)) return dsBmAp.sort((a, b) => a[0].localeCompare(b[0]));
  return ds.sort((a, b) => a[0].localeCompare(b[0]));
}

function ganNorm(txt) {
  return String(txt || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
}

// Linhas "GALPÃO F2…" (cobertura, fechamento lateral, marquise) não são usadas: valem só as linhas de Fase 1, que já trazem o contrato total.
function ehGalpaoFase2(frente) {
  return /^GALP[AÃ]O\s+F2\b/i.test(String(frente || '').trim());
}
function ganFaseNumero(it) {
  return it.fase || faseItem(it.frente);
}

function ganChavePlanejada(it) {
  return `${ganNorm(it.frente)}|${ganNorm(it.servico)}|${ganFaseNumero(it)}`;
}

function ganSimilarCronograma(a, b) {
  return ganFaseNumero(a) === ganFaseNumero(b) && (ganNorm(a.servico) === ganNorm(b.servico) || (a.fontes || []).some(f => ganServicoCombina(f, b.servico)) || (b.fontes || []).some(f => ganServicoCombina(f, a.servico)));
}

function ganQtdRef(cr) {
  const clientes = (M.cliente || []).map(clienteComContratoAtual);
  const exata = clientes.find(c => ganFaseNumero(c) === cr.fase && ganNorm(c.servico) === ganNorm(cr.servico) && (c.qtd || 0));
  if (exata) return exata.qtd || 1;
  const fonte = clientes.find(c => ganFaseNumero(c) === cr.fase && (cr.fontes || []).some(f => ganServicoCombina(f, c.servico)) && (c.qtd || 0));
  if (fonte) return fonte.qtd || 1;
  return 1;
}

function ganItensCliente() {
  const base = (M.cliente || []).filter(c => !(/MARQUISE/.test(ganNorm(c.frente + ' ' + c.servico)) && /PRE.*MONT/.test(ganNorm(c.servico)) && /TERCAS/.test(ganNorm(c.servico)))).map(clienteComContratoAtual).filter(c => c.qtd && (!faseFiltro || ganFaseNumero(c) === faseFiltro)).map(c => ({ ...c, fontes: [c.servico] }));
  const impMapa = ganImpMapa(), impSubstitui = !!(impMapa && ganImp().substituir);
  (M.cronograma_padrao === false ? [] : GAN_CRONOGRAMA_CLIENTE).forEach(cr => {   // as linhas fixas da G200 não entram em obra nova
    if (faseFiltro && cr.fase !== faseFiltro) return;
    let alvo = base.find(c => ganChavePlanejada(c) === ganChavePlanejada(cr));
    if (!alvo && impSubstitui && !impMapa.linhas.has(ganNorm(ganDataKey(cr)))) return;   // cronograma importado substitui o padrão: linha padrão sem vínculo não aparece
    if (alvo) {
      alvo.frente = cr.frente;
      alvo.inicio_plan = cr.inicio_plan;
      alvo.prazo = cr.prazo;
      alvo.fontes = [...new Set([...(alvo.fontes || []), ...(cr.fontes || []), cr.servico])];
    } else {
      const porBm = ganBmAtividadesEspecificas(cr).length > 0;
      if (M.obra_empresa && !porBm) {   // obra própria da empresa: só entra a linha do cronograma geral que for de um serviço dela (a Fase 2 acompanha a Fase 1)
        // "GALPÃO F2" (sem complemento) é a cobertura da Fase 2: acompanha "GALPÃO F1 – COBERTURA"; "GALPÃO F2 – MARQUISE" acompanha "GALPÃO F1 – MARQUISE"
        const semFase = x => {
          let f = ganNorm(String(x.frente || '').replace(/\bF\d\b/gi, '')).replace(/[^A-Z0-9]+/g, ' ').trim();
          if (f === 'GALPAO') f = 'GALPAO COBERTURA';
          return `${f}|${ganNorm(x.servico)}`;
        };
        if (!(M.cliente || []).some(c => ganChavePlanejada(c) === ganChavePlanejada(cr) || semFase(c) === semFase(cr))) return;
      }   // obra própria da empresa: linha do cronograma geral que não é dela não aparece
      const qtd = cr._eclusa ? eclusaQtd(cr._eclusa) : porBm ? 100 : ganQtdRef(cr);
      base.push({ ...cr, qtd, peso: porBm ? 1 : qtd || 1, meta_dia: qtd ? qtd / Math.max(1, contarDiasUteis(add(cr.inicio_plan, -1), cr.prazo)) : 0, virtual_gantt: true, bm_percentual: porBm });
    }
  });
  return base.map(it => {
    ganAplicarDatas(it);
    if (it.meta_derivada || it.bm_percentual || it._impDatas) it.meta_dia = metaDiaPorPrazo(it) || it.meta_dia;   // datas do cronograma importado: a meta/dia acompanha o novo prazo
    return it;
  });
}

function ganLimiteFaseAnterior(it) {
  const faseAtual = Number(ganFaseNumero(it) || 1);
  if (!Number.isFinite(faseAtual) || faseAtual <= 1) return 0;
  return soma0((M.cliente || []).map(clienteComContratoAtual), c => {
    if (c.servico !== it.servico || !(c.qtd || 0)) return 0;
    const fase = Number(faseItem(c.frente) || 1);
    return Number.isFinite(fase) && fase < faseAtual ? c.qtd || 0 : 0;
  });
}

function ganSerieFase(it, bruto) {
  const limiteAnt = ganLimiteFaseAnterior(it);
  const limiteFim = limiteAnt + (it.qtd || 0);
  if (!it.qtd) return bruto;
  let ac = 0;
  return (bruto || []).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => {
    const antes = ac;
    ac += v;
    const parte = Math.max(0, Math.min(ac, limiteFim) - Math.max(antes, limiteAnt));
    return parte > 0 ? [d, parte] : null;
  }).filter(Boolean);
}

function ganProducaoFase(it, empNome) {
  return ganSerieFase(it, ganProducao(it, empNome));
}

// Anexos (Portaria, Refeitório, Vestiário, Passarelas, Área de Vivência, Eclusa – platibanda): cada linha do cronograma corresponde a poucas atividades
// EXATAS do catálogo do BM. A busca por semelhança de nome juntava atividades de outros prédios e inflava valor e avanço (Portaria: 34 mil planejados para 14 mil contratados).
const ANEXO_CAT = {
  P: { EST: ['EJ-3.3.3-01', 'EJ-3.3.3-02', 'EJ-3.3.3-03', 'EJ-3.3.3-04'], CAL: ['GLO-3.4.10-02', 'GLO-3.4.10-09'], TEL: ['GLO-3.4.1-02'], PLAT: ['EJ-3.3.4-01', 'EJ-3.3.4-02'] },
  R: { EST: ['EJ-3.3.7-01', 'EJ-3.3.7-02', 'EJ-3.3.7-03', 'EJ-3.3.7-04'], CAL: ['GLO-3.4.10-06', 'GLO-3.4.10-13'], TEL: ['GLO-3.4.2-01', 'GLO-3.4.2-02', 'GLO-3.4.2-04'], RUF: ['GLO-3.4.2-03'] },
  V: { EST: ['EJ-3.3.8-01', 'EJ-3.3.8-02', 'EJ-3.3.8-03', 'EJ-3.3.8-04'], CAL: ['GLO-3.4.10-04', 'GLO-3.4.10-11'], TEL: ['GLO-3.4.1-04'] },
  PD: { EST: ['EJ-3.3.13-01', 'EJ-3.3.13-02', 'EJ-3.3.13-03', 'EJ-3.3.13-04', 'EJ-3.3.15-01', 'EJ-3.3.15-02', 'EJ-3.3.15-03', 'EJ-3.3.15-04'], CAL: ['GLO-3.4.10-03', 'GLO-3.4.10-10'], TEL: ['GLO-3.4.1-03'] },
  AV: { EST: ['EJ-3.3.11-01', 'EJ-3.3.11-02', 'EJ-3.3.11-03', 'EJ-3.3.11-04'], CAL: ['GLO-3.4.10-07', 'GLO-3.4.10-14'], TEL: ['GLO-3.4.3-01', 'GLO-3.4.3-02', 'GLO-3.4.3-03', 'GLO-3.4.3-04'] },
  E: { PLAT_EST: ['EJ-3.3.2-01', 'EJ-3.3.2-02'], PLAT_TEL: ['GLO-3.4.1-01'] },   // platibanda – telhas = 3.4.1-01 (pedido do usuário em 2026-11-08: estava trocado com a cobertura)
};
const ANEXO_FRENTE = { P: 'PORTARIA', R: 'REFEITÓRIO', V: 'VESTIÁRIO', PD: 'PASSARELAS / ÁREA DE VIVÊNCIA', AV: 'PASSARELAS / ÁREA DE VIVÊNCIA', QDF: 'QDF CAG', E: 'ECLUSA', C: 'ANEXOS – COMUNS' };
function anexoPredio(texto) {
  const t = ganNorm(texto);
  if (/VIVENCIA|PRACA/.test(t)) return 'AV';
  const achou = [/PORTARIA/.test(t) && 'P', /REFEITORIO/.test(t) && 'R', /VESTIARIO/.test(t) && 'V', /PEDESTRE|PASSARELA|ONIBUS/.test(t) && 'PD', /QDF/.test(t) && 'QDF', /ECLUSA/.test(t) && 'E'].filter(Boolean);
  return achou.length === 1 ? achou[0] : null;
}
// Atividades do catálogo da linha do cronograma de um anexo; null = a linha não é desse tipo (segue a busca por nome).
function ganBmAnexoLinha(it) {
  if (it._bmAt || it._eclusa || it.bm_percentual || !ehFrenteAnexa(it.frente) || ganNorm(it.frente).includes('GALPAO')) return null;
  const sv = ganNorm(it.servico);
  let pr = anexoPredio(it.frente + ' ' + it.servico);
  if (!pr || pr === 'QDF') return null;
  if (pr === 'E' && !ganBmAtividadesEspecificas(it).length) {
    const k = /PLATIBANDA/.test(sv) ? (/TELHA/.test(sv) ? 'PLAT_TEL' : 'PLAT_EST') : null;
    if (!k && !/FECHAMENTO|RUFO|ARREMATE/.test(sv)) return null;
    return bmTab('bm_atividades').filter(a => (ANEXO_CAT.E[k] || []).includes(a.codigo));
  }
  if (pr === 'E') return null;
  const tab = ANEXO_CAT[pr];
  let tipo = /PLATIBANDA/.test(sv) ? 'PLAT' : /CALHA/.test(sv) ? 'CAL' : /TELHA/.test(sv) ? 'TEL' : /RUFO|ARREMATE/.test(sv) ? 'RUF' : /VIGA|TERCA|PILAR|ESTRUTURA/.test(sv) ? 'EST' : null;
  let cods = tipo ? (tab[tipo] || []) : [];
  if (!tipo && pr === 'AV') cods = [...tab.EST, ...tab.TEL];   // "Cobertura Área de Vivência": estrutura + telhas
  return bmTab('bm_atividades').filter(a => cods.includes(a.codigo));
}

function ganBmAtividades(it) {
  if (it._ganAtividades) return it._ganAtividades;   // linha do Gantt montada pelo catálogo: exatamente as atividades dela
  if (it._bmAt) return it._bmAts || [it._bmAt];
  const anexo = ganBmAnexoLinha(it);
  if (anexo) return anexo;
  const serv = ganNorm(it.servico), frente = ganNorm(it.frente), fontes = ganServicosFonte(it).map(ganNorm);
  if (!serv || it._eclusa) return [];
  const ehFechamentoGalpao = serv === 'FECHAMENTO';
  const ehFechEstrutura = serv.includes('FECH LATERAL ESTRUTURA') || serv.includes('FECHAMENTO LATERAL ESTRUTURA');
  return bmTab('bm_atividades').filter(a => {
    const emp = ganNorm(a.empresa), item = ganNorm(a.item_desc), ativ = ganNorm(a.atividade), ctl = ganNorm(a.controle);
    if (ehFechamentoGalpao) {
      return emp === 'GLOBO ACOS' && item.includes('FECHAMENTO LATERAL DO GALPAO') && ativ.includes('TELHA');
    }
    if (ehFechEstrutura) {
      return item === 'FECHAMENTO LATERAL' && !ativ.includes('TELHA');   // qualquer empresa com o item
    }
    return fontes.some(f => bmAtividadeCompatServico(a, f)) && bmAtividadePermitida(a, it.frente);
  });
}

function ganBmDatasAtividade(a, ate, comEspelho = false) {   // comEspelho: relatórios de lançamento mostram também os dias espelhados (as séries do Planejamento/Gantt não)
  const ds = [];
  const esp = comEspelho ? bmApontEfetivos(a) : null;
  if (esp) { esp.forEach((q, d) => { if (d <= ate && q > 0) ds.push([d, q]); }); return ds; }
  if (a.controle) {
    const e = empresa(a.empresa), col = colDe(e, a.controle);
    if (e && col) Object.keys(e.registros).forEach(d => {
      if (d <= ate) {
        const v = e.registros[d].v[col];
        if (typeof v === 'number' && v > 0) ds.push([d, v]);
      }
    });
  }
  bmTab('bm_apontamentos').forEach(x => {
    if (x.empresa === a.empresa && x.codigo === a.codigo && x.data && x.data <= ate && (x.quantidade || 0) > 0) ds.push([x.data, x.quantidade || 0]);
  });
  return ds;
}

function ganBmResumo(it, ate) {
  const ats = ganBmAtividades(it);
  if (!ats.length || !it.qtd) return null;
  const servNorm = ganNorm(it.servico);
  const estruturaMediaEmpresas = servNorm.includes('FECH LATERAL ESTRUTURA') || servNorm.includes('FECHAMENTO LATERAL ESTRUTURA');
  if (estruturaMediaEmpresas) {
    const porEmpresa = new Map();
    ats.forEach(a => {
      const o = porEmpresa.get(a.empresa) || { somaPesos: 0, pct: 0, ds: [], qtd: 0 };
      o.qtd = Math.max(o.qtd, Number(a.qtd) || 0);   // vãos do contrato da empresa
      const peso = a.peso || 0;
      const real = bmRealizado(a, ate);
      const pctAtiv = a.qtd ? Math.min(1, Math.max(0, real / a.qtd)) : 0;
      o.somaPesos += peso;
      o.pct += pctAtiv * peso;
      o.ds.push(...ganBmDatasAtividade(a, ate));
      porEmpresa.set(a.empresa, o);
    });
    const minhaE = window.USUARIO_RESTRITO ? normEmp(window.USUARIO_RESTRITO) : '';
    // todas as empresas com o item no catálogo (EJ, CMM, Globo…), cada uma pesando pelos vãos do próprio contrato
    const nomes = [...porEmpresa.keys()].filter(n => !minhaE || normEmp(n) === minhaE);
    const pesoE = n => porEmpresa.get(n).qtd || 1, somaP = soma0(nomes, pesoE) || 1;
    const pct = Math.min(1, Math.max(0, soma0(nomes, n => { const o = porEmpresa.get(n); return (o.somaPesos ? o.pct / o.somaPesos : 0) * pesoE(n); }) / somaP));
    const ds = [];
    const porEmp = [];
    porEmpresa.forEach((o, nome) => { if (o.ds.length) { const lista = o.ds.sort((a,b)=>a[0].localeCompare(b[0])); ds.push(...lista); porEmp.push({ nome, ds: lista }); } });
    if (!ds.length && pct <= 0) return null;
    return { real: pct * it.qtd, pct, ds: ds.sort((a,b)=>a[0].localeCompare(b[0])), porEmp };
  }

  const grupos = new Map();
  ats.forEach(a => {
    const k = `${a.empresa}|${a.item}|${a.item_desc}`;
    let g = grupos.get(k);
    if (!g) { g = { pesoItem: Math.max(a.valor_rotula || a.valor_qpc || 0, 0), somaPesos: 0, pct: 0, ds: [], empresas: new Map() }; grupos.set(k, g); }
    if (!g.pesoItem) g.pesoItem = 1;
    const peso = a.peso || 0;
    const real = bmRealizado(a, ate);
    const pctAtiv = a.qtd ? Math.min(1, Math.max(0, real / a.qtd)) : 0;
    g.somaPesos += peso;
    g.pct += pctAtiv * peso;
    const dsa = ganBmDatasAtividade(a, ate);
    g.ds.push(...dsa);
    if (dsa.length) {
      const emp = g.empresas.get(a.empresa) || [];
      emp.push(...dsa);
      g.empresas.set(a.empresa, emp);
    }
  });
  let pesoTotal = 0, pctPond = 0;
  const empresas = new Map(), ds = [];
  grupos.forEach(g => {
    if (!g.ds.length && g.pct <= 0) return;
    const pct = g.somaPesos ? g.pct / g.somaPesos : 0;
    pesoTotal += g.pesoItem;
    pctPond += pct * g.pesoItem;
    ds.push(...g.ds);
    g.empresas.forEach((lista, emp) => {
      const atual = empresas.get(emp) || [];
      atual.push(...lista);
      empresas.set(emp, atual);
    });
  });
  if (!pesoTotal) return null;
  const pct = Math.min(1, Math.max(0, pctPond / pesoTotal));
  const real = pct * it.qtd;
  const porEmp = [...empresas.entries()].map(([nome, lista]) => ({ nome, ds: lista.sort((a, b) => a[0].localeCompare(b[0])) }));
  return { real, pct, ds: ds.sort((a, b) => a[0].localeCompare(b[0])), porEmp };
}
// Linhas das frentes anexas cujo avanço vem das atividades do BM da própria frente (e não das colunas gerais do galpão).
// Eclusa: Vigas e Joists = item 3.3.1 (instalação das vigas, pré-montagem e instalação de joists, contraventamento);
// Calhas = suportes e calhas da Eclusa (3.4.10); Telhas da cobertura = 3.4.4-01 (a platibanda usa a 3.4.1-01).
// Marquise do galpão (aba MARQUISES do catálogo): cada linha do Gantt lê as atividades do BM do seu serviço. O catálogo cobre o galpão inteiro,
// então só a linha da Fase 1 recebe o avanço (a Fase 2 começa depois e continua sem avanço até ter atividade própria).
function ganBmMarquise(it) {
  const fr = ganNorm(it.frente);
  if (!fr.includes('MARQUISE') || !fr.includes('GALPAO F1')) return null;
  const sv = ganNorm(it.servico), item = a => ganNorm(a.item_desc), ativ = a => ganNorm(a.atividade);
  if (/PRE.*MONT/.test(sv) && sv.includes('TERCAS')) return () => false;
  if (sv.includes('VIGAS')) return a => item(a) === 'MARQUISES' && ativ(a).includes('VIGAS PRINCIPAIS');
  if (sv.includes('TERCAS')) return a => item(a) === 'MARQUISES' && (ativ(a).includes('TERCAMENTO') || ativ(a).includes('ALINHAMENTO DAS TERCAS'));
  if (sv.includes('CALHAS')) return a => item(a).includes('CALHAS METALICAS PARA AS MARQUISES');
  if (sv.includes('TELHAS')) return a => item(a).includes('COBERTURAS DAS MARQUISES');
  if (sv.includes('TESTEIRA')) return a => item(a).includes('TESTEIRA METALICA FRONTAL PARA MARQUISE DO GALPAO');
  return null;
}
function ganBmAtividadesEspecificas(it) {
  if (it._bmAt) return [];
  const filtroMarquise = ganBmMarquise(it);
  if (filtroMarquise) return bmTab('bm_atividades').filter(filtroMarquise);
  if (ganNorm(it.frente) !== 'ECLUSA') return [];
  const sv = ganNorm(it.servico);
  let filtro = null;
  if (sv.includes('VIGAS E JOISTS')) filtro = a => ganNorm(a.item_desc).includes('COBERTURA DA ECLUSA');
  else if (sv.includes('CALHAS')) filtro = a => ganNorm(a.item_desc).includes('CALHAS') && ganNorm(a.atividade).includes('ECLUSA');
  else if (sv.includes('PLATIBANDA')) filtro = null;   // platibanda tem atividades próprias (ANEXO_CAT.E), não as da cobertura
  else if (sv.includes('TELHAS')) filtro = a => a.codigo === 'GLO-3.4.4-01';   // cobertura da Eclusa – telhas = 3.4.4-01 (instalação de telhas)
  return filtro ? bmTab('bm_atividades').filter(filtro) : [];
}

// Avanço em % (base 100) das atividades do BM: cada atividade pesa pelo seu peso e conta realizado ÷ quantidade do BM.
function ganBmPercentual(it, ate) {
  const ats = ganBmAtividadesEspecificas(it);
  const somaPesos = soma0(ats, a => a.peso || 0);
  if (!ats.length || !somaPesos) return null;
  let pct = 0;
  const ds = [], porEmpresa = new Map();
  ats.forEach(a => {
    const w = (a.peso || 0) / somaPesos;
    const real = bmRealizado(a, ate);
    pct += w * (a.qtd ? Math.min(1, Math.max(0, real / a.qtd)) : 0);
    const bruto = ganBmDatasAtividade(a, ate), totalBruto = soma0(bruto, ([, v]) => v);
    const fator = totalBruto > 0 && a.qtd ? real / totalBruto : 0;
    const lista = bruto.map(([d, v]) => [d, w * (v * fator / a.qtd) * 100]).filter(([, v]) => v > 0);
    ds.push(...lista);
    if (lista.length) porEmpresa.set(a.empresa, [...(porEmpresa.get(a.empresa) || []), ...lista]);
  });
  if (!ds.length && pct <= 0) return null;
  return { real: pct * 100, pct, ds: ds.sort((x, y) => x[0].localeCompare(y[0])),
    porEmp: [...porEmpresa.entries()].map(([nome, lista]) => ({ nome, ds: lista.sort((x, y) => x[0].localeCompare(y[0])) })) };
}

function ganApontResumo(it, ate) {
  const serv = ganNorm(it.servico);
  if (!it.qtd || !(serv === 'FECHAMENTO' || serv.includes('FECH LATERAL ESTRUTURA') || serv.includes('FECHAMENTO LATERAL ESTRUTURA'))) return null;
  const estrutura = serv.includes('FECH LATERAL ESTRUTURA') || serv.includes('FECHAMENTO LATERAL ESTRUTURA');
  const regs = (T.apontamentos || []).filter(a => {
    if (ganNorm(a.tipo) !== 'FECHAMENTO' || !a.data || a.data > ate) return false;
    const emp = ganNorm(a.empresa), etapa = ganNorm(a.letra);
    if (serv === 'FECHAMENTO') return emp === 'GLOBO ACOS' && (!etapa || etapa.includes('TELHA') || etapa.includes('FECHAMENTO'));
    return estrutura;   // qualquer empresa que montou a estrutura do fechamento
  });
  if (!regs.length) return null;
  const empresas = new Map(), ds = [];
  let real = 0;
  regs.forEach(a => {
    const q = a.qtd || 1;
    real += q;
    ds.push([a.data, q]);
    const emp = a.empresa || '—', atual = empresas.get(emp) || [];
    atual.push([a.data, q]);
    empresas.set(emp, atual);
  });
  const porEmp = [...empresas.entries()].map(([nome, lista]) => ({ nome, ds: lista.sort((a, b) => a[0].localeCompare(b[0])) }));
  return { real, pct: Math.min(1, real / it.qtd), ds: ds.sort((a, b) => a[0].localeCompare(b[0])), porEmp };
}

function ganAjustarFechamentoLateral(ls) {
  // Cada atividade conserva o início, o fim e o realizado próprios; a frente não substitui as datas das suas linhas.
  return ls;
}

// Gantt físico: identidade e unidade do catálogo, separado da ponderação financeira do BM.
function ganCatUn(u) { const n = ganNorm(u); return ({ UND: 'UN', UNID: 'UN', UNIDADE: 'UN', VAOS: 'VAO', RUAS: 'RUA' })[n] || n; }
// Chave da atividade na numeração da OBRA (a mesma para EJ, CMM e Globo). Segue as transferências de saldo (EJ-3.1.1-01 → CMM-3.1.1-01,
// CMM-3.1.2-01 → GLO-3.1.2-01-T) e, numa empresa de fiscalização com numeração própria (ESTRUTURA MONTAGENS), a atividade de execução recebida
// vale pela chave de origem da obra (SE-3.3.2-04 = 3.3.3-01, vigas da Portaria), nunca pelo número dela.
function ganCatCodigo(a) {
  if (typeof bmEhExecAv === 'function' && bmEhExecAv(a)) return bmChaveObra(a);
  const pares = (M.bm_transferencias || []).flatMap(t => t.linhas || []), pendentes = [String(a.codigo || '')], vistos = new Set();
  while (pendentes.length) {
    const cod = pendentes.pop(); if (vistos.has(cod)) continue; vistos.add(cod);
    pares.forEach(l => { if (l.codigo_de === cod && l.codigo_para) pendentes.push(l.codigo_para); if (l.codigo_para === cod && l.codigo_de) pendentes.push(l.codigo_de); });
  }
  const porCod = new Map(bmTab('bm_atividades').map(x => [x.codigo, x]));
  const chave = c => { const x = porCod.get(c); return x && typeof bmEhExecAv === 'function' && bmEhExecAv(x) ? bmChaveObra(x) : bmSufixo(c); };
  return [...vistos].filter(c => { const x = porCod.get(c); return !x || typeof bmEhAvanco !== 'function' || !bmEhAvanco(x.empresa) || bmEhExecAv(x); })
    .map(chave).sort((x, y) => x.length - y.length || x.localeCompare(y, 'pt-BR', { numeric: true }))[0] || bmSufixo(a.codigo);
}
// Atividade de FISCALIZAÇÃO (empresa medida pelo avanço da obra): não tem quantidade física própria — só acompanha a execução das montadoras.
// Fica fora das quantidades do cronograma físico e do planejamento (senão a mesma viga contaria duas vezes); o valor dela entra no financeiro.
const ganEhFiscalizacao = a => typeof bmMedeAvanco === 'function' && bmMedeAvanco(a);

function ganCatChave(a) { return ganCatCodigo(a) + '|' + ganCatUn(a.unidade); }
function ganCatFrente(a) {
  const t = ganNorm(a.item_desc + ' ' + a.atividade), item = ganNorm(a.item_desc);
  if (/MARQUI/.test(item) && /REFEITORIO|VESTIARIO/.test(item)) return 'MARQUISES – REFEITÓRIO / VESTIÁRIO';
  if (item === 'MARQUISES' || /MARQUI/.test(item) && /GALPAO/.test(item) || /^(COBERTURAS? DAS MARQUISES|CALHAS METALICAS PARA AS MARQUISES)/.test(item)) return 'GALPÃO F1 – MARQUISE';   // telhas (3.2.5) e calhas (3.2.8) das marquises do galpão, da Globo
  const anexo = anexoPredio(a.atividade) || anexoPredio(a.item_desc);
  if (anexo) return ANEXO_FRENTE[anexo] || a.item_desc;
  if (/ANEXOS/.test(item)) return 'ANEXOS – COMUNS';
  if (/HVAC|DUTOS/.test(item) && !/ABERTURA/.test(item)) return 'GALPÃO – ESTRUTURA AUXILIAR HVAC';
  if (/FECHAMENTO LATERAL/.test(item)) return 'GALPÃO F1 – FECHAMENTO LATERAL';
  if (/GALPAO/.test(t)) return 'GALPÃO F1 – COBERTURA';
  return a.item_desc || 'CATÁLOGO';
}
function ganCatControle(a) {
  if (a.controle) return a.controle;
  const codigo = ganCatCodigo(a);
  const nomes = {
    '3.1.1-01': 'VIGAS', '3.1.1-02': 'PREMONTAGEM', '3.1.1-03': 'IÇAMENTO JOIST',
    '3.1.2-03': 'FECH. LATERAL – ESTRUTURA', '3.1.3-01': 'MARQUISE – VIGAS PRINCIPAIS', '3.1.3-02': 'MARQUISE – TERÇAS',
    '3.2.1-01': 'PERFILAGEM DE TELHAS', '3.2.1-02': 'Instalação de telhas',
    '3.2.2-01': 'FECHAMENTO', '3.2.5-02': 'MARQUISE – TELHAS', '3.2.8-02': 'MARQUISE – CALHAS',
    '3.4.1-01': 'ECLUSA – TELHAS COBERTURA', '3.4.1-02': 'PORTARIA – TELHAS',
    '3.4.1-03': 'COB. PEDESTRES – TELHAS', '3.4.1-04': 'VESTIÁRIO – TELHAS',
    '3.4.2-01': 'REFEITÓRIO – TELHAS', '3.4.3-01': 'COB. PRAÇA VIVÊNCIA – TELHAS',
    '3.4.4-01': 'ECLUSA – PLATIBANDA – TELHAS',
    '3.4.10-08': 'ECLUSA – CALHAS', '3.4.10-09': 'PORTARIA – CALHAS',
    '3.4.10-10': 'COB. PEDESTRES – CALHAS E DESCIDAS', '3.4.10-11': 'VESTIÁRIO – CALHAS',
    '3.4.10-13': 'REFEITÓRIO – CALHAS', '3.4.10-14': 'COB. PRAÇA VIVÊNCIA – CALHAS E DESCIDAS',
  };
  return nomes[codigo] || '';
}
function ganCatSerie(a, ate) {
  const grade = new Map(), bm = new Map(), explicitos = new Set(), controle = ganCatControle(a), e = empresa(a.empresa);
  if (controle && e) {
    const cols = [...new Set((e.servicos || []).filter(s => ganNorm(s.nome) === ganNorm(controle)).map(s => s.col))];
    const fator = bmFatorControle({ ...a, controle });
    Object.entries(e.registros || {}).forEach(([d, r]) => {
      if (!ehISO(d) || d > ate) return;
      const v = soma0(cols, col => Number(r.v?.[col]) || 0) * fator;
      if (v > 0) grade.set(d, v);
    });
  }
  bmTab('bm_apontamentos').forEach(x => {
    if (x.codigo !== a.codigo || x.empresa !== a.empresa || !ehISO(x.data) || x.data > ate) return;
    explicitos.add(x.data);
    const v = Number(x.quantidade) || 0;
    if (v > 0) bm.set(x.data, (bm.get(x.data) || 0) + v);
  });
  // Facefelt acompanha a instalação de telhas por regra explícita; uma quantidade própria no dia prevalece.
  const fonte = bmFonteEspelho(a);
  if (fonte) ganCatSerie(fonte, ate).forEach(([d, v]) => { if (!explicitos.has(d)) bm.set(d, v); });
  // Mesmo dia e atividade: maior fonte; datas diferentes são avanços distintos. Sem ponderação financeira.
  let lista = [...new Set([...grade.keys(), ...bm.keys()])].sort().map(d => [d, Math.max(grade.get(d) || 0, bm.get(d) || 0)]);
  let limite = Infinity, transferidoAntigo = 0;
  for (const t of M.bm_transferencias || []) {
    if (t.de !== a.empresa || !t.corte || ate <= t.corte) continue;
    const ls = (t.linhas || []).filter(l => l.codigo_de === a.codigo);
    if (!ls.length) continue;
    if (t.ajustado) limite = Math.min(limite, Number(a.qtd) || 0);
    else transferidoAntigo += soma0(ls, l => Number(l.saldo) || 0);
  }
  if (transferidoAntigo) limite = Math.min(limite, Math.max(0, (Number(a.qtd) || 0) - transferidoAntigo));
  let acumulado = 0;
  lista = lista.map(([d, v]) => { const qtd = Math.max(0, Math.min(v, limite - acumulado)); acumulado += qtd; return [d, qtd]; }).filter(([, v]) => v > 0);
  return lista;
}
function ganCatDatas(a, templates) {
  const chave = ganCatChave(a), frente = ganCatFrente(a), controle = ganCatControle(a);
  const local = templates.filter(t => ganNorm(t.frente) === ganNorm(frente) && !ehGalpaoFase2(t.frente));
  const imp = (ganImp()?.atividades || []).filter(x => x.vinculo?.tipo === 'bm' && (x.vinculo.cods || []).some(c => c === ganCatCodigo(a) || c === ganImpChaveAtiv(a.codigo)) && ehISO(x.inicio) && ehISO(x.fim));
  if (imp.length) return { inicio_plan: imp.map(x => x.inicio).sort()[0], prazo: imp.map(x => x.fim).sort().pop(), origem: 'Cronograma importado, vínculo com a atividade', nomes: imp.map(x => x.nome) };
  const candidatos = local.filter(t => {
    if (/PLATIBANDA/.test(ganNorm(a.item_desc)) && !/PLATIBANDA/.test(ganNorm(t.servico))) return false;
    if (ganBmAtividadesEspecificas(t).some(x => ganCatChave(x) === chave)) return true;
    if (ganBmAtividades(t).some(x => ganCatChave(x) === chave)) return true;
    return controle && ganServicosFonte(t).some(f => ganNorm(f) === ganNorm(controle));
  });
  const datas = candidatos.length ? candidatos : local;
  const ini = datas.map(t => t.inicio_plan).filter(ehISO).sort()[0] || null;
  const fim = datas.map(t => t.prazo).filter(ehISO).sort().pop() || null;
  return { inicio_plan: ini, prazo: fim, origem: candidatos.length ? 'Datas da etapa vinculada no cronograma' : datas.length ? 'Janela da frente; ajuste as datas desta atividade em Alterar datas' : 'Sem datas vinculadas; informe em Alterar datas', nomes: candidatos.flatMap(t => t._impNomes || []) };
}
function ganEmpresaNoCronograma(nome, escopo) {
  const n = ganNorm(nome);
  return escopo === 'estrutura' ? /^(EJ|CMM)(?: |$)/.test(n) : escopo === 'cobertura' ? /^GLOBO ACOS(?: |$)/.test(n) : true;
}
function ganEscopoAtual() {
  const pedido = ['estrutura', 'cobertura'].includes(ganEst.escopo) ? ganEst.escopo : 'geral';
  if (pedido !== 'geral' && !bmTab('bm_atividades').some(a => ganEmpresaNoCronograma(a.empresa, pedido))) return 'geral';
  return pedido;
}
function ganNomeCronograma(escopo = ganEscopoAtual()) {
  return escopo === 'estrutura' ? 'Estrutura — CMM' : escopo === 'cobertura' ? 'Cobertura — GLOBO AÇOS' : 'Geral — todas as empresas';
}
function ganRenderEscopos() {
  const zoom = $('#segGanZoom'); if (!zoom) return;
  let seg = $('#segGanEscopo');
  if (!seg) { seg = document.createElement('div'); seg.id = 'segGanEscopo'; seg.className = zoom.className || 'segmentos'; seg.setAttribute('role', 'tablist'); seg.setAttribute('aria-label', 'Cronograma por catálogo de empresas'); zoom.insertAdjacentElement('beforebegin', seg); }
  let pdfBtn = $('#btnGanPdf');
  if (!pdfBtn) { pdfBtn = document.createElement('button'); pdfBtn.type = 'button'; pdfBtn.id = 'btnGanPdf'; pdfBtn.className = 'btn'; pdfBtn.textContent = 'Baixar cronograma (PDF)'; seg.insertAdjacentElement('afterend', pdfBtn); pdfBtn.onclick = ganCronogramaPdfAbrir; }
  pdfBtn.disabled = !bmTab('bm_atividades').some(a => Number(a.qtd) > 0 && (ganEmpresaNoCronograma(a.empresa, 'estrutura') || ganEmpresaNoCronograma(a.empresa, 'cobertura')));
  const atual = ganEscopoAtual(); ganEst.escopo = atual;
  const opcoes = [['geral', 'Geral'], ['estrutura', 'Estrutura · CMM'], ['cobertura', 'Cobertura · GLOBO AÇOS']].filter(([k]) => k === 'geral' || bmTab('bm_atividades').some(a => ganEmpresaNoCronograma(a.empresa, k)));
  seg.innerHTML = opcoes.map(([k, nome]) => `<button type="button" role="tab" aria-selected="${k === atual}" class="${k === atual ? 'ativa' : ''}" data-gan-escopo="${k}">${nome}</button>`).join('');
  seg.onclick = ev => { const b = ev.target.closest('[data-gan-escopo]'); if (!b || !seg.contains(b) || b.dataset.ganEscopo === ganEst.escopo) return;
    ganEst.escopo = b.dataset.ganEscopo; ganEst.frente = ''; ganEst.rolou = false;
    try { sessionStorage.setItem('obra-gantt-escopo:' + (window.OBRA_ATUAL?.id || window.location.pathname), ganEst.escopo); } catch { }
    renderGantt();
  };
}

// Peso global = valor do item × peso normalizado da atividade, como no catálogo do BM.
function ganCatalogoPesos() {
  const ats = bmTab('bm_atividades'), totais = new Map(), valores = new Map();
  const chave = a => JSON.stringify([a.empresa, a.item]);
  ats.forEach(a => { const k = chave(a), p = Math.max(0, Number(a.peso) || 0); totais.set(k, (totais.get(k) || 0) + p);
    if (!valores.has(k)) valores.set(k, Math.max(0, Number(a.valor_rotula) || Number(a.valor_qpc) || 0)); });
  const financeiro = [...valores.values()].some(v => v > 0);
  return a => { const k = chave(a), sp = totais.get(k) || 0; return sp > 0 ? (Math.max(0, Number(a.peso) || 0) / sp) * (financeiro ? valores.get(k) || 0 : 1) : 0; };
}
function ganAvancoCatalogo(linhas, campo) {
  const total = soma0(linhas, l => Math.max(0, Number(l.it.peso) || 0));
  if (!total) return 0;
  return soma0(linhas, l => Math.max(0, Number(l.it.peso) || 0) * (campo === 'pctReal' && l.avancoCatalogo != null ? l.avancoCatalogo : Math.max(0, Math.min(1, l[campo] || 0)))) / total * 100;
}
function ganCatalogoLinhas(ate, escopo = ganEscopoAtual()) {
  const catalogo = bmTab('bm_atividades').filter(a => a.codigo && Number(a.qtd) >= 0 && !ganEhFiscalizacao(a) && ganEmpresaNoCronograma(a.empresa, escopo));
  const referencia = a => /^(CMM(?: |$)|GLOBO ACOS(?: |$))/.test(ganNorm(a.empresa));
  if (!catalogo.length) return escopo === 'geral' ? null : [];
  const grupos = new Map();
  // CMM e Globo definem o catálogo de referência. A EJ e demais empresas visíveis conservam a parte contratada e o avanço próprios.
  [...catalogo.filter(referencia), ...catalogo.filter(a => !referencia(a))].forEach(a => {
    const k = ganCatChave(a);
    if (!grupos.has(k)) grupos.set(k, { ref: a, atividades: [] });
    grupos.get(k).atividades.push(a);
  });
  const templates = ganItensCliente(), pesoCatalogo = ganCatalogoPesos();
  const linhas = [];
  grupos.forEach(g => {
    const qtd = soma0(g.atividades, a => Math.max(0, Number(a.qtd) || 0));
    if (!(qtd > 0)) return;
    const a = g.ref, frente = ganCatFrente(a), datas = ganCatDatas(a, templates);
    const it = { servico: a.atividade, frente: frente + ' · ' + a.item + ' · ' + a.item_desc, fase: '1', qtd, unidade: a.unidade, peso: soma0(g.atividades, pesoCatalogo), inicio_plan: datas.inicio_plan, prazo: datas.prazo,
      _ganCatalogo: true, _ganEscopo: escopo, _ganBaseFrente: frente, _ganCodigo: ganCatCodigo(a), _ganAtividades: g.atividades, _ganDatasOrigem: datas.origem, _impNomes: datas.nomes.length ? datas.nomes : null };
    ganAplicarDatas(it);
    if (faseFiltro && ganFaseNumero(it) !== faseFiltro) return;
    it.meta_dia = metaDiaPorPrazo(it);
    const du = it.inicio_plan && it.prazo ? contarDiasUteis(add(it.inicio_plan, -1), it.prazo) : 0;
    const fracaoPrev = !it.inicio_plan || !it.prazo || ate < it.inicio_plan ? 0 : ate >= it.prazo ? 1 : du > 0 ? contarDiasUteis(add(it.inicio_plan, -1), ate) / du : 0;
    const prevAc = qtd * Math.min(1, Math.max(0, fracaoPrev)), empresas = new Map(), porDia = new Map();
    let avancoCatalogo = 0;
    g.atividades.forEach(x => {
      const ds = ganCatSerie(x, ate);
      avancoCatalogo += pesoCatalogo(x) * (Number(x.qtd) > 0 ? Math.min(1, Math.max(0, soma0(ds, ([, v]) => v) / Number(x.qtd))) : 0);
      if (ds.length) empresas.set(x.empresa, [...(empresas.get(x.empresa) || []), ...ds]);
      ds.forEach(([d, v]) => porDia.set(d, (porDia.get(d) || 0) + v));
    });
    const ds = [...porDia].sort((x, y) => x[0].localeCompare(y[0])), realAc = soma0(ds, ([, v]) => v), pctReal = Math.min(1, realAc / qtd);
    const concluida = realAc >= qtd - 1e-6;
    let ac = 0, concluiu = null;
    ds.forEach(([d, v]) => { ac += v; if (!concluiu && ac >= qtd - 1e-6) concluiu = d; });
    const status = concluida ? 'CONCLUÍDO' : !it.inicio_plan || !it.prazo ? 'SEM PLANEJAMENTO' : prevAc === 0 && realAc === 0 ? 'NÃO INICIADO' : realAc >= prevAc ? 'ADIANTADO' : realAc >= prevAc * .95 ? 'NO LIMITE' : 'ATRASADO';
    const janela = somarDiasUteis(ate, 0), inicioRitmo = (() => { let d = janela, n = 0; while (n < 4) { d = add(d, -1); if (diaUtil(d)) n++; } return d; })();
    const ritmo = soma0(ds.filter(([d]) => d >= inicioRitmo && d <= ate), ([, v]) => v) / 5;
    linhas.push({ it, ini: it.inicio_plan, fimPrev: it.prazo, prazo: it.prazo, ri: ds[0]?.[0] || null, rf: concluida ? concluiu : ds.length ? ate : null, ultimo: ds[ds.length - 1]?.[0] || null,
      realAc, prevAc, pctReal, avancoCatalogo: it.peso > 0 ? avancoCatalogo / it.peso : 0, pctPrev: Math.min(1, fracaoPrev), projecao: !concluida && ritmo > 0 ? somarDiasUteis(ate, Math.ceil((qtd - realAc) / ritmo)) : null, status,
      porEmp: [...empresas].map(([nome, ds]) => ({ nome, ds: ds.sort((x, y) => x[0].localeCompare(y[0])) })), dsReal: ds });
  });
  return linhas.sort((a, b) => a.it._ganCodigo.localeCompare(b.it._ganCodigo, 'pt-BR', { numeric: true }));
}

const GAN_CRONOGRAMA_AVISO = 'Cronograma sujeito a alterações conforme a atualização do planejamento e o andamento da obra.';
function ganCronogramaEixo(dados) {
  const datas = [dados.ate]; dados.linhas.forEach(l => [l.ini, l.fimPrev, l.ri, l.rf].forEach(d => { if (ehISO(d)) datas.push(d); }));
  const ini = add(datas.reduce(minD), -2), fim = add(datas.reduce(maxD), 2), nd = diasEntre(ini, fim) + 1;
  const meses = []; for (let d = ini; d <= fim; d = add(d, 1)) if (!meses.length || meses[meses.length - 1].k !== d.slice(0, 7)) meses.push({ k: d.slice(0, 7), d });
  return { ini, fim, nd, meses };
}
function ganCronogramaHtml(dados) {
  const { linhas, titulo, ate, emissor, obra, inicioPlanejado, fimPlanejado } = dados, eixo = ganCronogramaEixo(dados);
  const x = d => Math.max(0, Math.min(1, diasEntre(eixo.ini, d) / eixo.nd)) * 316 + 2;
  const legenda = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="22" viewBox="0 0 320 22">${eixo.meses.filter((m, i) => i % Math.max(1, Math.ceil(eixo.meses.length / 6)) === 0).map(m => { const [a, mm] = m.k.split('-'); const rot = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'][+mm - 1] + '/' + a.slice(2); return `<text x="${Math.min(282, x(m.d))}" y="15" font-family="Arial" font-size="9" fill="#ffffff">${rot}</text>`; }).join('')}</svg>`;
  const grafico = l => `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="27" viewBox="0 0 320 27">${eixo.meses.map(m => `<line x1="${x(m.d)}" x2="${x(m.d)}" y1="0" y2="27" stroke="#dfe6ef"/>`).join('')}${l.ini && l.fimPrev ? `<rect x="${x(l.ini)}" y="4" width="${Math.max(1, x(add(l.fimPrev, 1)) - x(l.ini))}" height="4" fill="#b8c1cf"/>` : '<text x="3" y="8" font-family="Arial" font-size="8" fill="#64748b">Janela a confirmar</text>'}${!l.ini && l.fimPrev ? `<path d="M ${x(l.fimPrev)} 1 l 4 4 l -4 4 l -4 -4 z" fill="#b8c1cf"/>` : ''}${l.ri && l.rf ? `<rect x="${x(l.ri)}" y="15" width="${Math.max(1, x(add(l.rf, 1)) - x(l.ri))}" height="5" fill="#16629f"/>` : ''}<line x1="${x(ate)}" x2="${x(ate)}" y1="0" y2="27" stroke="#c91e28" stroke-width="1.2"/></svg>`;
  let grupo = '';
  const rows = linhas.map(l => {
    const rot = l.it._ganBaseFrente + ' - ' + l.it._ganAtividades[0].item + ' - ' + l.it._ganAtividades[0].item_desc;
    const cab = rot !== grupo ? `<tr class="grupo"><td colspan="10"><b>${esc(rot)}</b></td></tr>` : ''; grupo = rot;
    return cab + `<tr><td>${esc(l.it._ganCodigo)}</td><td>${esc(l.it.servico)}<small style="display:block;font-size:9px">${esc(ganRecResumoLinha(l))}</small>${l.it._ganProgramacaoNota?'<small style="display:block;font-size:9px;color:#64748b">'+esc(l.it._ganProgramacaoNota)+'</small>':''}</td><td>${esc(l.it.unidade || '')}</td><td class="n">${nf(l.it.qtd, 2)}</td><td class="n">${nf(l.realAc, 2)}${l.realAc > l.it.qtd + 1e-6 ? '*' : ''}</td><td>${l.ini ? fdA(l.ini) : '-'}</td><td>${l.fimPrev ? fdA(l.fimPrev) : '-'}</td><td class="n">${l.ini && l.fimPrev ? nf(l.pctPrev * 100, 2) + '%' : '-'}</td><td class="n"><b>${nf(l.pctReal * 100, 2)}%</b></td><td class="gan-doc-tempo">${grafico(l)}</td></tr>`;
  }).join('');
  const media = ganAvancoCatalogo(linhas, 'pctReal');
  const cards = [['Atividades', linhas.length], ['Avanço ponderado', nf(media, 2) + '%'], ['Concluídas', linhas.filter(l => l.status === 'CONCLUÍDO').length], ['Sem início / fim', linhas.filter(l => !l.ini || !l.fimPrev).length]];
  const corpo = `<div class="cards gan-doc-cards">${cards.map(([rot, val]) => `<div class="card az"><div class="rot">${esc(rot)}</div><div class="val">${esc(val)}</div></div>`).join('')}</div>${ganProgramacaoResumo(dados.escopo)}<p class="nota">Quantidade = catálogo. Avanço da atividade = executado / catálogo. Consolidado ponderado pelos pesos e valores dos itens do catálogo. Planejado (%) = previsão até a data de referência. Cinza = planejado; azul = período com avanço; vermelho = referência. * Quantidade acima do catálogo: conferir.</p><table class="gan-doc-tabela"><colgroup>${[8.5, 23.5, 3.5, 7, 7, 7, 7, 6, 6, 24.5].map(w => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${['Código', 'Atividade', 'Un.', 'Quantidade<br>catálogo', 'Quantidade<br>executada', 'Início<br>planejado', 'Fim<br>planejado', 'Planejado<br>(%)', 'Avanço<br>(%)'].map(s => `<th>${s}</th>`).join('')}<th>${legenda}</th></tr></thead><tbody>${rows}</tbody></table>${inicioPlanejado && fimPlanejado ? ganRecHistHtml(linhas,inicioPlanejado,fimPlanejado,false,true) : ''}`;
  const subtitulo = 'Obra: ' + obra + ' | Referência: ' + fdA(ate) + ' | Início planejado: ' + (inicioPlanejado ? fdA(inicioPlanejado) : 'Não definido') + ' | Fim planejado: ' + (fimPlanejado ? fdA(fimPlanejado) : 'Não definido');
  const css = `<style>@page{size:A4 landscape}.tpl-pagina{max-width:1400px}.gan-doc-cards{grid-template-columns:repeat(4,minmax(0,1fr))}.gan-doc-tabela{table-layout:fixed!important;font-size:11.5px}.gan-doc-tabela th{font-size:10px;background:#0a2c57;color:#fff}.gan-doc-tabela td,.gan-doc-tabela th{padding:5px 4px;overflow-wrap:anywhere;vertical-align:middle}.gan-doc-tabela td:nth-child(3){white-space:nowrap;font-size:9px}.gan-doc-tempo{padding:0!important}.gan-doc-tempo svg,.gan-doc-tabela th svg{display:block;width:100%;height:27px}.gan-doc-tabela th svg{height:22px}.gan-doc-tabela tr{break-inside:avoid}.gan-doc-tabela thead{display:table-header-group}</style>`;
  if (typeof tplDocumento === 'function') return tplDocumento({ titulo, subtitulo, meta: GAN_CRONOGRAMA_AVISO, corpo, css, empresa: emissor });
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>${css}</head><body><h1>${esc(titulo)}</h1><p class="sub">${esc(subtitulo)}</p><p class="aviso">${esc(GAN_CRONOGRAMA_AVISO)}</p>${corpo}</body></html>`;
}
async function ganCronogramaVisualizar(escopo, ate) {
  await ganRecCarregar();
  if (typeof reAbrirPrevia !== 'function') throw new Error('Atualize o sistema para carregar a visualização dos relatórios.');
  const dados = ganCronogramaPdfDados(escopo, ate), html = ganCronogramaHtml(dados);
  return reAbrirPrevia(html, dados.nome.replace(/\.pdf$/i, '.html'), dados.titulo);
}
function ganCronogramaPdfDados(escopo, ate) {
  if (!['geral', 'estrutura', 'cobertura'].includes(escopo)) throw new Error('Escolha Geral, Estrutura ou Cobertura.');
  if (!ehISO(ate) || Number.isNaN(+dU(ate)) || dU(ate).toISOString().slice(0, 10) !== ate) throw new Error('Informe uma data de referência válida.');
  if (!bmTab('bm_atividades').some(a => ganEmpresaNoCronograma(a.empresa, escopo))) throw new Error('Este cronograma não está disponível na sua visão da obra.');
  const fase = faseFiltro; let linhas;
  try { faseFiltro = ''; linhas = ganCatalogoLinhas(ate, escopo) || []; } finally { faseFiltro = fase; }
  if (!linhas.length) throw new Error('O catálogo deste cronograma não tem atividades com quantidade.');
  const emissor = escopo === 'geral' ? undefined : escopo === 'estrutura' ? 'CMM' : 'GLOBO AÇOS';
  return { escopo, emissor, titulo: escopo === 'geral' ? 'Cronograma geral' : 'Cronograma de ' + (escopo === 'estrutura' ? 'estrutura - CMM' : 'cobertura - GLOBO AÇOS'),
    obra: D?.obra?.nome || window.OBRA_ATUAL?.nome || 'Obra', ate, linhas,
    inicioPlanejado: linhas.map(l => l.ini).filter(ehISO).sort()[0] || null,
    fimPlanejado: linhas.map(l => l.fimPrev).filter(ehISO).sort().pop() || null,
    nome: 'cronograma_' + escopo + (escopo === 'geral' ? '' : '_' + (escopo === 'estrutura' ? 'CMM' : 'GLOBO_ACOS')) + '_' + ate + '.pdf' };
}
async function ganCronogramaPdfBaixar(escopo, ate, opcoes = {}) {
  await ganRecCarregar();
  return ganCronogramaPdfSalvarDados(ganCronogramaPdfDados(escopo, ate), opcoes);
}
async function ganCronogramaPdfSalvarDados(dados, opcoes = {}) {
  if (typeof relPdfGerar !== 'function') throw new Error('Atualize o sistema para carregar a biblioteca de PDF.');
  const html = ganCronogramaHtml(dados);
  const r = await relPdfGerar(html, dados.nome.replace(/\.pdf$/i, '.html'), dados.titulo, null, opcoes.blob ? { blob: true } : undefined);
  return { ...(r && typeof r === 'object' ? r : {}), paginas: typeof r === 'number' ? r : r.total, nome: dados.nome, dados };
}
function ganCronogramaPdfAbrir() {
  const disponiveis = ['geral', 'estrutura', 'cobertura'].filter(k => bmTab('bm_atividades').some(a => Number(a.qtd) > 0 && ganEmpresaNoCronograma(a.empresa, k)));
  if (!disponiveis.length) return toast('Não há catálogo disponível para gerar o cronograma.', true);
  const atual = ganEscopoAtual(), padrao = disponiveis.includes(atual) ? atual : disponiveis[0];
  if (atual !== 'geral' && disponiveis.includes(atual)) { try { return ganCronogramaVisualizar(atual, corte()).catch(e=>toast(e.message,true)); } catch (e) { return toast(e.message || String(e), true); } }
  const dlg = document.createElement('dialog'); dlg.className = 'bm-copiar'; dlg.id = 'ganPdfDialog';
  dlg.innerHTML = `<form><h2>Visualizar cronograma</h2><p class="nota">Documento separado, em paisagem, com todas as atividades do catálogo escolhido, quantidades, datas, avanço e linha do tempo.</p><label>Cronograma<select data-gan-pdf-tipo>${disponiveis.map(k => `<option value="${k}"${k === padrao ? ' selected' : ''}>${k === 'geral' ? 'Geral - todas as empresas visíveis' : k === 'estrutura' ? 'Estrutura - CMM' : 'Cobertura - GLOBO AÇOS'}</option>`).join('')}</select></label><label>Data de referência<input type="date" data-gan-pdf-data required value="${esc(corte())}"></label><p class="nota">As atividades sem prazo são identificadas no documento. A exportação inclui todas as frentes deste cronograma.</p><p data-gan-pdf-erro role="status"></p><div class="acoes"><button type="button" class="btn" data-gan-pdf-cancelar>Cancelar</button><button type="submit" class="btn primario" data-gan-pdf-baixar>Abrir prévia</button></div></form>`;
  document.body.appendChild(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
  dlg.querySelector('[data-gan-pdf-cancelar]').onclick = () => dlg.close(); let ocupado = false;
  dlg.querySelector('form').onsubmit = async ev => { ev.preventDefault(); if (ocupado) return; ocupado = true;
    const b = dlg.querySelector('[data-gan-pdf-baixar]'), erro = dlg.querySelector('[data-gan-pdf-erro]'); b.disabled = true; b.textContent = 'Abrindo prévia...'; erro.textContent = '';
    try { await ganCronogramaVisualizar(dlg.querySelector('[data-gan-pdf-tipo]').value, dlg.querySelector('[data-gan-pdf-data]').value); dlg.close(); }
    catch (e) { ocupado = false; b.disabled = false; b.textContent = 'Abrir prévia'; erro.textContent = e.message || String(e); }
  };
}

function ganLinhas(c) {
  const catalogoFisico = ganCatalogoLinhas(c);
  if (catalogoFisico) return catalogoFisico;
  const proj = Object.fromEntries(contratoLinhas(c).map(x => [x.servico, x]));
  const linhas = ganItensCliente().map(it => {
    const suprimirAvanco = ganSuprimirAvancoVisual(it), porBm = !!it.bm_percentual;
    const dsProd = suprimirAvanco || porBm ? [] : ganProducaoFase(it).filter(([d]) => d <= c);
    const bm = porBm ? ganBmPercentual(it, c) : suprimirAvanco ? null : ganBmResumo(it, c), ap = suprimirAvanco || porBm ? null : ganApontResumo(it, c);
    const dsBm = suprimirAvanco ? [] : ganSerieFase(it, it._eclusa ? eclusaBmSerie(it._eclusa, c) : bm?.ds || []).filter(([d]) => d <= c);
    const dsAp = suprimirAvanco ? [] : ganSerieFase(it, ap?.ds || []).filter(([d]) => d <= c);
    const ds = [...dsProd, ...dsBm, ...dsAp].sort((a, b) => a[0].localeCompare(b[0]));
    const realProd = soma0(dsProd, ([, v]) => v), realBm = soma0(dsBm, ([, v]) => v), realAp = soma0(dsAp, ([, v]) => v), realAc = Math.max(realProd, realBm, realAp), prevAc = prevCliente(it, c);
    const fimMeta = it.inicio_plan && it.meta_dia ? somarDiasUteis(add(it.inicio_plan, -1), Math.ceil(it.qtd / it.meta_dia)) : null;
    let acum = 0, concluiu = null;
    dsProd.forEach(([d, v]) => { acum += v; if (!concluiu && acum >= it.qtd) concluiu = d; });
    if (!concluiu && (bm?.pct >= 1 || ap?.pct >= 1) && ds.length) concluiu = ds[ds.length - 1][0];
    if (!concluiu && it._eclusa && realBm >= it.qtd - 1e-9 && dsBm.length) concluiu = dsBm[dsBm.length - 1][0];
    const p = proj[it.servico] || {};
    const status = realAc >= it.qtd ? 'CONCLUÍDO' : prevAc === 0 && realAc === 0 ? 'NÃO INICIADO' : realAc >= prevAc ? 'ADIANTADO' : realAc >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
    const porEmpProd = suprimirAvanco || porBm ? [] : M.empresas.map(e => ({ nome: e.nome, ds: ganProducaoFase(it, e.nome).filter(([d]) => d <= c) })).filter(x => x.ds.length);
    const mapaEmp = new Map(porEmpProd.map(x => [x.nome, [...x.ds]]));
    if (!suprimirAvanco) [...(bm?.porEmp || []), ...(ap?.porEmp || [])].forEach(x => {
      const dsFase = ganSerieFase(it, x.ds || []).filter(([d]) => d <= c);
      if (dsFase.length) mapaEmp.set(x.nome, [...(mapaEmp.get(x.nome) || []), ...dsFase].sort((a, b) => a[0].localeCompare(b[0])));
    });
    const porEmp = [...mapaEmp.entries()].map(([nome, lista]) => ({ nome, ds: lista }));
    return { it, ini: it.inicio_plan || null, fimPrev: it.prazo || fimMeta || null, prazo: it.prazo || null, ri: ds.length ? ds[0][0] : null,
      rf: concluiu || (ds.length ? c : null), ultimo: ds.length ? ds[ds.length - 1][0] : null, realAc, prevAc, pctReal: Math.min(1, realAc / it.qtd), pctPrev: Math.min(1, prevAc / it.qtd),
      projecao: p.projecao || null, status, porEmp,
      dsReal: [dsProd, dsBm, dsAp].sort((x, y) => soma0(y, ([, v]) => v) - soma0(x, ([, v]) => v))[0] || [] };
  });
  return ganAjustarFechamentoLateral(linhas);
}

function ganAbrirPopupDatas() {
  const linhas = ganEst.linhasEdit || ganLinhas(corte()).filter(l => !ganEst.frente || (l.it.frente || 'SEM FRENTE') === ganEst.frente);
  const antigo = document.getElementById('ganDatasPopup');
  if (antigo) antigo.remove();
  const pop = document.createElement('div');
  pop.id = 'ganDatasPopup';
  pop.className = 'modal-fundo aberto';
  pop.setAttribute('style', 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.68);padding:24px;box-sizing:border-box;');
  const opts = linhas.map((l, i) => {
    const k = ganDataKey(l.it);
    const rot = `${l.it.frente || 'SEM FRENTE'} · ${cap(l.it.servico)}`;
    return `<option value="${esc(k)}" data-ini="${esc(l.ini || '')}" data-fim="${esc(l.fimPrev || l.prazo || '')}">${esc(rot)}</option>`;
  }).join('');
  pop.innerHTML = `<div class="modal-card gan-datas-card" style="width:min(760px,calc(100vw - 48px));max-height:calc(100vh - 72px);overflow:auto;background:var(--card);color:var(--fg);border:1px solid var(--linha-forte);border-radius:14px;box-shadow:0 24px 80px rgba(0,0,0,.55);padding:20px;box-sizing:border-box;"><div class="bloco-cab" style="margin-bottom:10px;"><h2>Alterar datas do Gantt</h2><button class="btn" data-gan-fechar>Fechar</button></div>
    <p class="nota">Selecione um serviço e ajuste as datas previstas. A barra cinza do cronograma previsto se move conforme essas datas. O realizado aparece somente quando houver início real ou quando o início previsto já venceu.</p>
    <div class="campos gan-datas-form" style="display:grid;grid-template-columns:1fr 170px 170px;gap:12px;align-items:end;margin:18px 0;"><label class="largo">Serviço<select style="width:100%;box-sizing:border-box;" data-gan-servico>${opts || '<option value="">Nenhuma atividade visível</option>'}</select></label><label>Data de início<input style="width:100%;box-sizing:border-box;" type="date" data-gan-ini></label><label>Data de fim<input style="width:100%;box-sizing:border-box;" type="date" data-gan-fim></label></div>
    <div class="barra-acoes" style="margin-top:12px;"><span class="nota" data-gan-dica></span><button class="btn primario" data-gan-salvar-datas>Salvar datas</button></div></div>`;
  document.body.appendChild(pop);
  const sel = pop.querySelector('[data-gan-servico]'), ini = pop.querySelector('[data-gan-ini]'), fim = pop.querySelector('[data-gan-fim]'), dica = pop.querySelector('[data-gan-dica]');
  const carregar = () => {
    const op = sel.selectedOptions[0];
    ini.value = op?.dataset.ini || '';
    fim.value = op?.dataset.fim || '';
    dica.textContent = op ? 'Editando: ' + op.textContent : '';
  };
  carregar();
  sel.addEventListener('change', carregar);
  pop.addEventListener('click', ev => {
    if (ev.target === pop || ev.target.closest('[data-gan-fechar]')) pop.remove();
    const salvar = ev.target.closest('[data-gan-salvar-datas]');
    if (!salvar) return;
    const k = sel.value, di = ini.value, df = fim.value;
    if (!k) { toast('Selecione um serviço.', true); return; }
    if (!ehISO(di) || !ehISO(df)) { toast('Informe data de início e fim válidas.', true); return; }
    if (df < di) { toast('A data final não pode ser menor que a data inicial.', true); return; }
    ganSalvarDataOverride(k, { inicio_plan: di, prazo: df });
    pop.remove();
    renderGantt();
    toast('Datas do Gantt atualizadas.');
  });
}


function renderGantt() {
  ganRenderEscopos();
  let programacao=document.getElementById('ganProgramacaoResumo');
  if(!programacao){programacao=document.createElement('div');programacao.id='ganProgramacaoResumo';document.getElementById('ganTiles').after(programacao);}
  programacao.innerHTML=ganProgramacaoResumo(ganEscopoAtual());
  const c = corte(), linhasBase = ganLinhas(c), fisico = linhasBase.some(l => l.it._ganCatalogo);
  const importadas = ganLinhasImportadas(c).filter(l => ganEscopoAtual() === 'geral' && (!fisico || (ganImp()?.atividades || []).some(a => a.id === l.it._impId && a.vinculo?.tipo === 'nova')));
  const ls0 = [...linhasBase, ...importadas];
  if (typeof ciAtualizarBarra === 'function') ciAtualizarBarra();
  const frentes = [...new Set(ls0.map(l => l.it.frente || 'SEM FRENTE'))];
  if (ganEst.frente && !frentes.includes(ganEst.frente)) ganEst.frente = '';
  $('#selGanFrente').innerHTML = `<option value="">Todas</option>` + frentes.map(f => `<option ${f === ganEst.frente ? 'selected' : ''}>${esc(f)}</option>`).join('');
  $('#chkGanEmp').checked = ganEst.porEmp;
  $('#segGanZoom').innerHTML = [['semana', 'Visão geral'], ['normal', 'Normal'], ['detalhe', 'Detalhe']]
    .map(([k, r]) => `<button data-gan-zoom="${k}" class="${k === ganEst.zoom ? 'ativa' : ''}">${r}</button>`).join('');
  $('#ganLegenda').innerHTML = `<span><i style="--c:var(--fg3)"></i>Planejado (cronograma)</span><span><i style="--c:var(--verde)"></i>Adiantado / no prazo</span><span><i style="--c:var(--amarelo)"></i>No limite</span><span><i style="--c:var(--vermelho)"></i>Atrasado</span><span><i style="--c:var(--pend)"></i>Não iniciado</span><span><i style="--c:var(--acento)"></i>Concluído</span><span><i class="g-leg-inicio"></i>Início planejado</span><span><i class="g-leg-fim"></i>Fim planejado</span><span><i class="g-leg-proj"></i>Projeção</span><span><i class="g-leg-hoje"></i>Hoje</span>`;

  const ls = ls0.filter(l => !ganEst.frente || (l.it.frente || 'SEM FRENTE') === ganEst.frente);
  ganRecRender(ls);
  ganEst.linhasEdit = ls.filter(l => !l.it._impId);   // linhas criadas pelo cronograma importado mudam de data na conciliação
  const fisicas = ls.filter(l => l.it._ganCatalogo), media = campo => ganAvancoCatalogo(fisicas, campo);
  const avPrev = fisico ? media('pctPrev') : avancoPonderado(c, true), avReal = fisico ? media('pctReal') : avancoPonderado(c, false), gap = avReal - avPrev;
  const atras = ls.filter(l => ganStatusAtrasado(l.status)).length, ok = ls.filter(l => ['ADIANTADO', 'CONCLUÍDO', 'NO PRAZO'].includes(l.status)).length;
  const atrasSemInicio = ls.filter(l => ganStatusAtrasado(l.status) && !l.ri).length;
  const prazoFinal = ls.map(l => l.prazo).filter(Boolean).sort().pop();
  const projFinal = ls.every(l => l.projecao || l.status === 'CONCLUÍDO') ? ls.map(l => l.projecao).filter(Boolean).sort().pop() : null;
  const tile = (rot, val, sub, st, cc = 'var(--acento)') => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span>${st || ''}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  $('#ganTiles').innerHTML =
    tile(fisico ? 'Avanço ponderado do catálogo' : 'Avanço físico realizado', nf(avReal, 1) + '%', `Previsto: ${nf(avPrev, 1)}% · desvio ${gap >= 0 ? '+' : ''}${nf(gap, 1)} p.p. em ${fdA(c)}`, `<span class="farol f-${gap >= 0 ? 'verde' : gap > -5 ? 'amarelo' : 'vermelho'}">${gap >= 0 ? 'ADIANTADO' : 'ATRASADO'}</span>`, 'var(--fg)') +
    tile('Serviços atrasados', String(atras), `${ok} no prazo/adiantados de ${ls.length} serviços${atrasSemInicio ? ` · ${atrasSemInicio} sem início` : ''}`, atrasSemInicio ? '<span class="farol f-vermelho">INÍCIO ATRASADO</span>' : '', atras ? 'var(--vermelho)' : 'var(--verde)') +
    tile('Término projetado', projFinal ? fdA(projFinal) : 'Indefinido', prazoFinal ? `${ls.some(l=>l.it._ganProgramacaoNota)?'Fim de referência (ver premissas)':'Prazo contratual'}: ${fdA(prazoFinal)}` : '', projFinal && prazoFinal ? `<span class="farol f-${projFinal <= prazoFinal ? 'verde' : 'vermelho'}">${projFinal <= prazoFinal ? 'NO PRAZO' : 'ATRASO'}</span>` : '');

  // projeções muito distantes (ritmo quase parado) não esticam a escala: ficam limitadas ao prazo final + 4 meses
  const limite = add(ls.map(l => l.prazo).filter(Boolean).reduce(maxD, c), 120);
  ls.forEach(l => { if (l.projecao && l.projecao > limite) { l.projReal = l.projecao; l.projecao = limite; } });
  const datas = [c];
  ls.forEach(l => [l.ini, l.fimPrev, l.prazo, l.ri, l.rf, l.projecao].forEach(d => d && datas.push(d)));
  if (!ls.length) { $('#ganGrafico').innerHTML = '<p class="vazio">Nenhuma atividade com quantidade no catálogo deste cronograma.</p>'; return; }
  const ini = segunda(add(datas.reduce(minD), -7)), fim = add(datas.reduce(maxD), 14), px = GAN_PX[ganEst.zoom];
  const nd = diasEntre(ini, fim) + 1, W = Math.round(nd * px);
  const X = d => Math.round(diasEntre(ini, d) * px);
  $('#ganNota').textContent = `${ganNomeCronograma()} · ${fdA(ini)} a ${fdA(fim)} · hoje = ${fdA(c)} (data de referência) · ${fisico ? 'quantidade = catálogo · % da atividade = executado ÷ contratado · consolidado = pesos do catálogo · ' + fisicas.filter(l => !l.ini || !l.prazo).length + ' atividade(s) sem datas vinculadas' : 'previsto = datas cadastradas'} · linha pontilhada = projeção pelo ritmo atual`;

  // cabeçalho: meses e semanas
  const meses = [];
  for (let d = ini; d <= fim; d = add(d, 1)) {
    const k = d.slice(0, 7);
    if (!meses.length || meses[meses.length - 1].k !== k) meses.push({ k, d, n: 0 });
    meses[meses.length - 1].n++;
  }
  const nomeMes = k => { const [a, m] = k.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m - 1] + '/' + a.slice(2); };
  const cab = `<div class="g-linha g-cab"><div class="g-rot" style="width:${GAN_ESQ}px">Atividade · realizado / catálogo</div><div class="g-trilha" style="width:${W}px">` +
    meses.map(m => `<span class="g-mes" style="left:${X(m.d)}px;width:${X(add(m.d, m.n)) - X(m.d)}px">${nomeMes(m.k)}</span>`).join('') + '</div></div>';

  // Intervalo inclusivo: o fim fica na borda após o último dia, igual na barra e no marcador.
  const bar = (cls, a, b, extra = '', tit = '', top = 0, progresso = null) => {
    if (!a || !b || b < a) return '';
    const x = X(a), w = Math.max(1, X(add(b, 1)) - x);
    const preenchimento = progresso == null ? '' : `<i class="g-prog" style="width:${Math.max(0, Math.min(1, progresso)) * 100}%"></i>`;
    return `<div class="g-bar ${cls}" data-gan-inicio="${esc(a)}" data-gan-fim="${esc(b)}" style="left:${x}px;width:${w}px;${top ? 'top:' + top + 'px;' : ''}${extra}" title="${esc(tit)}">${preenchimento}</div>`;
  };
  let corpo = '';
  const porFrente = {};
  ls.forEach(l => (porFrente[l.it.frente || 'SEM FRENTE'] ||= []).push(l));
  Object.entries(porFrente).forEach(([fr, xs]) => {
    // As frentes físicas usam a mesma ponderação do indicador e do relatório.
    const catalogoFrente = xs.every(l => l.it._ganCatalogo);
    const pesoL = xs.some(l => l.it.bm_percentual) ? () => 1 : l => l.it.peso;
    const pesoT = soma0(xs, pesoL) || 1;
    const fp = catalogoFrente ? ganAvancoCatalogo(xs, 'pctPrev') : soma0(xs, l => pesoL(l) * l.pctPrev) / pesoT * 100, fr_ = catalogoFrente ? ganAvancoCatalogo(xs, 'pctReal') : soma0(xs, l => pesoL(l) * l.pctReal) / pesoT * 100;
    corpo += `<div class="g-linha g-frente"><div class="g-rot" style="width:${GAN_ESQ}px"><b>${esc(fr)}</b> <span class="nota">real ${nf(fr_, 0)}% · prev. ${nf(fp, 0)}%</span></div><div class="g-trilha" style="width:${W}px"></div></div>`;
    xs.forEach(l => {
      const iniciouAtrasado = !!(l.ri && l.ini && l.ri > l.ini);
      const iniciouAdiantadoOuNoPrazo = !!(l.ri && l.ini && l.ri <= l.ini);
      const semInicioAtrasado = !!(!l.semLeitura && !l.ri && l.ini && l.ini <= c);
      const cor = l.status === 'CONCLUÍDO' ? 'concl' : iniciouAtrasado ? 'vermelho' : iniciouAdiantadoOuNoPrazo ? 'verde' : ganStatusCor(l.status);
      const realIniVis = l.ri || null;
      const realFimVis = l.rf || (l.ri ? c : null);
      const realPctVis = l.ri && l.rf ? l.pctReal : l.ri ? Math.max(l.pctReal, .03) : 0;
      const un = l.it._ganCatalogo ? ' ' + (l.it.unidade || '') : l.it._impId ? (l.it._impUn === '%' ? ' %' : ' ' + l.it._impUn) : l.it.bm_percentual ? ' %' : servicoUsaCatalogoM2(l.it.servico) && !l.it.virtual_gantt ? ' m²' : '';
      const rotStatus = semInicioAtrasado ? 'INÍCIO ATRASADO' : iniciouAtrasado ? 'INICIOU ATRASADO' : l.status;
      const tit = `${cap(l.it.servico)}${l.it._ganProgramacaoNota ? '\nProgramação: '+l.it._ganProgramacaoNota : ''}\nStatus: ${rotStatus}\nPrevisto: ${l.ini ? fdA(l.ini) : '—'} a ${l.fimPrev ? fdA(l.fimPrev) : '—'} (prazo ${l.prazo ? fdA(l.prazo) : '—'})\nRealizado: ${l.ri ? fdA(l.ri) : 'não iniciado'}${l.rf && l.status === 'CONCLUÍDO' ? ' a ' + fdA(l.rf) : ''}\nProduzido ${nf(l.realAc, 1)}${un} de ${nf(l.it.qtd, l.it._ganCatalogo ? 2 : 0)}${un} (${nf(l.pctReal * 100, 1)}%) · previsto até hoje ${nf(l.prevAc, 1)}${un} (${nf(l.pctPrev * 100, 1)}%)${semInicioAtrasado ? '\nAlerta: atividade já deveria ter iniciado.' : ''}${l.projecao && l.status !== 'CONCLUÍDO' ? '\nProjeção de término: ' + fdA(l.projReal || l.projecao) : ''}${l.it._ganCatalogo && l.realAc > l.it.qtd + 1e-6 ? '\nATENÇÃO: quantidade lançada acima do catálogo; registros preservados para conferência.' : ''}${l.it._ganCatalogo ? '\nCatálogo: ' + l.it._ganAtividades.map(a => a.codigo + ' (' + a.empresa + ': ' + nf(a.qtd, 2) + ' ' + (a.unidade || '') + ')').join('; ') + '\nDatas: ' + l.it._ganDatasOrigem : ''}${l.it._impId ? '\nCronograma importado · ' + l.impDetalhe : l.it._impNomes ? '\nCronograma importado: ' + l.it._impNomes.join(' + ') + (l.it._impDatas ? '' : ' (datas alteradas à mão depois)') : ''}`;
      corpo += `<div class="g-linha ${semInicioAtrasado ? 'g-alerta-atraso' : ''}"><div class="g-rot" style="width:${GAN_ESQ}px" title="${esc(tit)}"><span class="g-nome">${l.it._impId || l.it._impNomes ? '<i class="g-imp" title="Datas do cronograma importado">⇄</i> ' : ''}${esc(cap(l.it.servico))}<small style="display:block;font-size:10px">${esc(ganRecResumoLinha(l))}</small>${l.it._ganProgramacaoNota ? '<small style="display:block;font-size:9px;color:var(--fg3)">Programação revisada · ver premissas</small>' : ''}</span>
        <span class="g-num">${l.semLeitura ? '<span class="nota">s/ leitura</span>' : `<b class="${ganStatusAtrasado(l.status) ? 'valor-neg' : ''}">${nf(l.pctReal * 100, l.it._ganCatalogo ? 2 : 0)}%</b>`} / ${nf(l.pctPrev * 100, l.it._ganCatalogo ? 2 : 0)}%${l.it._ganCatalogo ? `<small style="display:block;font-size:10px">${l.realAc > l.it.qtd + 1e-6 ? '⚠ ' : ''}${nf(l.realAc, 2)} / ${nf(l.it.qtd, 2)} ${esc(l.it.unidade || '')}</small>` : ''}</span></div>
        <div class="g-trilha" style="width:${W}px">
          ${bar('prev', l.ini, l.fimPrev, '', tit, 7, l.pctPrev)}
          ${bar('real ' + cor + (semInicioAtrasado ? ' inicio-atrasado' : ''), realIniVis, realFimVis, '', tit, 20, realPctVis)}
          ${l.status !== 'CONCLUÍDO' && l.projecao && l.projecao > c ? bar('proj', add(c, 1), l.projecao, '', 'Projeção de término: ' + fdA(l.projReal || l.projecao) + (l.projReal ? ' (muito distante: ritmo atual quase parado)' : ''), 20) : ''}
          ${l.ini ? `<span class="g-inicio-plan" style="left:${X(l.ini)}px" title="Início planejado ${fdA(l.ini)}"></span>` : ''}
          ${iniciouAtrasado ? `<span class="g-inicio-atraso" style="left:${X(l.ri)}px" title="Início real atrasado: ${fdA(l.ri)} · previsto: ${fdA(l.ini)}"></span>` : ''}
          ${(l.fimPrev || l.prazo) ? `<span class="g-prazo" style="left:${X(add(l.fimPrev || l.prazo, 1))}px" title="Fim planejado ${fdA(l.fimPrev || l.prazo)}${l.prazo ? ` · prazo contratual ${fdA(l.prazo)}` : ``}"></span>` : ''}
        </div></div>`;
      if (ganEst.porEmp) l.porEmp.forEach(e => {
        const tot = soma0(e.ds, ([, v]) => v);
        corpo += `<div class="g-linha g-sub"><div class="g-rot" style="width:${GAN_ESQ}px"><span class="g-nome" style="--c:${corEmp(e.nome)}">${esc(e.nome)}</span><span class="g-num">${nf(tot, 1)}</span></div>
          <div class="g-trilha" style="width:${W}px">${bar('real emp', e.ds[0][0], e.ds[e.ds.length - 1][0], `background:${corEmpHex(e.nome)}`, `${e.nome}: ${fdA(e.ds[0][0])} a ${fdA(e.ds[e.ds.length - 1][0])} · ${nf(tot, 1)} produzidos`, 12)}</div></div>`;
      });
    });
  });
  const hoje = `<div class="g-hoje" style="left:${GAN_ESQ + X(c) + Math.round(px / 2)}px"><span>${fd(c)}</span></div>`;
  $('#ganGrafico').style.setProperty('--gan-w', (GAN_ESQ + W) + 'px');
  $('#ganGrafico').style.setProperty('--gan-sem', Math.round(7 * px) + 'px');
  $('#ganGrafico').innerHTML = cab + corpo + hoje;
  const cx = $('#ganGrafico').closest('.tabela-rolagem');
  if (!ganEst.rolou) { ganEst.rolou = true; cx.scrollLeft = Math.max(0, GAN_ESQ + X(c) - cx.clientWidth / 2); }
  requestAnimationFrame(syncScrollTopo);
}

// Converte 'dd/mm/aaaa' → 'aaaa-mm-dd'
function brParaIso(br) {
  if (!br) return null;
  if (br.includes('-')) return br;
  const p = br.split('/');
  if (p.length !== 3) return null;
  return `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`;
}

function renderAvanco() {
  const linhas = contratoLinhas(); // já filtrado por faseFiltro via contratoLinhas()

  // resumo: itens com contrato / total / % concluídos
  const comContrato = linhas.filter(c => c.qtd);
  const concluidos = comContrato.filter(c => c.status === 'CONCLUÍDO').length;
  $('#avancoResumo').textContent = `${linhas.length} serviços · ${comContrato.length} com quantidade contratada · ${concluidos} concluídos`;

  const semContratoNote = '<span class="nota" title="Sem quantidade contratada cadastrada">s/ contrato</span>';
  const statusPrioridadeContrato = ['ATRASO', 'SEM RITMO', 'NO LIMITE', 'EM ANDAMENTO', 'NO PRAZO', 'NÃO INICIADO', 'SEM CONTRATO', 'CONCLUÍDO'];

  // Agrupa por serviço para exibir Total (F1+F2) quando multiFase
  // trim() evita que espaços extras impeçam o agrupamento entre F1 e F2
  const gruposContrato = {};
  linhas.forEach(c => { (gruposContrato[c.servico.trim()] ||= []).push(c); });

  let tBodyContrato = '';
  Object.entries(gruposContrato).forEach(([serv, fases]) => {
    const barra = (pct, real) => pct == null
      ? (real > 0 ? `<span class="nota">${nf(real, 1)} lançados</span>` : '—')
      : `<div class="barra" title="${nf(pct, 1)}%"><i style="width:${Math.min(pct, 100)}%"></i></div><span class="nota">${nf(pct, 1)}%</span>`;

    // Uma linha por serviço — sempre mostra Total (F1+F2 agregados)
    const totQtd = soma0(fases, f => f.qtd || 0);
    const totReal = soma0(fases, f => f.real || 0);
    const totSaldo = totQtd > 0 ? Math.max(totQtd - totReal, 0) : null;
    const totPct = totQtd ? totReal / totQtd * 100 : null;
    const totProjecao = fases.map(f => f.projecao).filter(Boolean).sort().pop() || null;
    const prazoMax = fases.map(f => f.prazo).filter(Boolean).sort().pop() || null;
    const totStatus = fases.map(f => f.status).sort((a, b) => statusPrioridadeContrato.indexOf(a) - statusPrioridadeContrato.indexOf(b))[0];
    const totNecessario = soma0(fases, f => f.necessario || 0) || null;
    const totRitmo = soma0(fases, f => f.ritmo || 0);
    const ed1 = fases.length === 1 && !fases[0].fonte_catalogo && !fases[0]._eclusa;   // Eclusa vigas/joists: itens derivados de uma linha só do cadastro
    tBodyContrato += `<tr>
      <td><b>${esc(fases.find(f => f.servico_exib)?.servico_exib || cap(serv))}</b></td>
      <td class="n${ed1 ? ' editavel' : ''}"${ed1 ? ` data-edit-campo="qtd" data-edit-id="${fases[0].linha}" data-edit-val="${fases[0].qtd ?? ''}"` : ''}><b>${totQtd ? nf(totQtd) : semContratoNote}</b></td>
      <td><b>${nf(totReal, 1)}</b><div style="margin-top:4px">${barra(totPct, totReal)}</div></td>
      <td class="n">${totSaldo != null ? nf(totSaldo, 1) : '—'}</td>
      <td class="n">${nf(totRitmo, 2)}</td>
      <td class="n" style="color:${totNecessario && totRitmo < totNecessario ? 'var(--vermelho)' : 'inherit'}">${totNecessario ? nf(totNecessario, 2) : '—'}</td>
      <td>${fdA(prazoMax)}</td>
      <td><b>${fdA(totProjecao)}</b></td>
      <td><span class="farol f-${COR_STATUS[totStatus] || 'pendente'}">${totStatus}</span></td>
      <td>${ed1 ? `<button class="btn-icone" data-editar-reg="cliente" data-linha="${fases[0].linha}" title="Editar / excluir serviço">✎</button>` : ''}</td></tr>`;
  });

  $('#tabContrato').innerHTML = `<thead><tr><th>Serviço</th><th class="n" title="Soma das atividades do catálogo do BM. Serviços sem catálogo mapeado: clique para editar.">Contrato</th><th class="n">Realizado</th><th class="n">Saldo</th><th class="n">Ritmo/dia</th><th class="n">Necessário/dia</th><th title="Cronograma do cliente (mesmas datas do Gantt)">Prazo</th><th>Projeção</th><th>Situação</th><th></th></tr></thead><tbody>` +
    (tBodyContrato || '<tr><td colspan="10" class="vazio">Nenhum serviço para este filtro.</td></tr>') + '</tbody>';

  // avanço por empresa — filtrar serviços pela fase selecionada (global)
  const projEmpAvanco = projecoesPorEmpresa(ref);
  $('#avancoEmpresas').innerHTML = M.empresas.map(e => {
    let itens = e.servicos.map(sv => ({ sv, acum: producaoServicoValor(e, sv, '0000', ref) })).filter(x => x.sv.escopo || x.acum);
    if (faseFiltro) itens = itens.filter(x => faseItem(x.sv.frente) === faseFiltro);
    return `<div><h2 style="margin-bottom:10px"><span class="emp-tag" style="--c:${corEmp(e.nome)}">${esc(e.nome)}</span></h2>
      <table><thead><tr><th>Serviço</th><th class="n">Escopo</th><th class="n">Acum.</th><th style="min-width:90px">%</th><th>Projeção término</th><th>Situação</th></tr></thead><tbody>` +
      (itens.length ? itens.map(({ sv, acum }) => {
        const p = sv.escopo ? acum / sv.escopo * 100 : null;
        const proj = projEmpAvanco.find(x => x.emp === e.nome && x.serv === sv.nome && x.sv.col === sv.col);
        return `<tr><td>${esc(cap(sv.nome))}</td><td class="n">${nf(sv.escopo)}</td><td class="n">${nf(acum, 1)}</td>
          <td>${p == null ? '<span class="nota">sem escopo</span>' : `<div class="barra"><i style="width:${Math.min(p, 100)}%;--c:${corEmp(e.nome)}"></i></div><span class="nota">${nf(p, 1)}%</span>`}</td>
          <td>${proj ? fdA(proj.projecao) : '—'}</td>
          <td>${proj ? `<span class="farol f-${COR_STATUS[proj.status] || 'pendente'}">${proj.status}</span>` : '—'}</td></tr>`;
      }).join('') : '<tr><td colspan="6" class="vazio">Sem escopo ou produção.</td></tr>') + '</tbody></table></div>';
  }).join('');
}

// ------------------------------------------------------------ DASHBOARD CLIENTE
function prevCliente(c, ate) {
  if (!c.qtd || !c.inicio_plan || !c.meta_dia || ate < c.inicio_plan) return 0;
  return Math.min(c.qtd, c.meta_dia * contarDiasUteis(add(c.inicio_plan, -1), ate));
}
function itensCliente() {
  return M.cliente.map(clienteComFontes).filter(c => c.qtd && (!faseFiltro || faseItem(c.frente) === faseFiltro));
}
function avancoPonderado(ate, previsto, itensList) {
  const itens = itensList ?? itensCliente();
  const pesoTot = soma0(itens, c => c.peso);
  if (!pesoTot) return 0;
  return soma0(itens, c => c.peso * Math.min(1, (previsto ? prevCliente(c, ate) : realizadoItem(c, ate)) / c.qtd)) / pesoTot * 100;
}

// No Total (faseFiltro=''), F2 items start only after F1's last prazo (sequential)
function itensClienteSequencial() {
  if (faseFiltro) return itensCliente();
  const f1Max = M.cliente.filter(cl => faseItem(cl.frente) === '1').map(cl => cl.prazo).filter(Boolean).sort().pop() || null;
  if (!f1Max) return itensCliente();
  return itensCliente().map(it => {
    if (faseItem(it.frente) !== '2') return it;
    const novoInicio = it.inicio_plan && it.inicio_plan > f1Max ? it.inicio_plan : f1Max;
    return { ...it, inicio_plan: novoInicio };
  });
}

function renderCliente() {
  const c = corte(), ini = per.ini, antes = add(ini, -1);
  const itens = itensCliente();
  const emps = M.empresas.map(e => e.nome);
  const proj = Object.fromEntries(contratoLinhas(c).map(x => [x.servico, x]));

  // Agrupa itens por serviço para consolidar F1+F2
  const gruposServ = {};
  itens.forEach(it => {
    const k = JSON.stringify([it.servico.trim(), it.unidade || '']);
    (gruposServ[k] ||= []).push(it);
  });

  const linhas = Object.values(gruposServ).map(fases => {
    const servNome = fases[0].servico.trim();
    // Totais consolidados F1+F2
    const totQtd = soma0(fases, f => f.qtd || 0);
    const totInicioMin = fases.map(f => f.inicio_plan).filter(Boolean).sort()[0] || null;
    const totInicioMax = fases.map(f => f.inicio_plan).filter(Boolean).sort().pop() || null;
    const totMetaDia = fases.length === 1 ? fases[0].meta_dia : soma0(fases, f => f.meta_dia || 0) / fases.length;

    // PREVISTO PERÍODO: previsto acumulado no fim do período − previsto acumulado na véspera do início
    // (respeita início, prazo e contrato de cada item; nunca passa do contrato)
    const prevAc = soma0(fases, f => prevCliente(f, c) || 0);
    const prevPer = Math.max(0, prevAc - soma0(fases, f => prevCliente(f, antes) || 0));
    const porEmp = Object.fromEntries(emps.map(n => [n, soma0(fases, f => realizadoPeriodoItem(f, n, ini, c))]));
    const realPer = soma0(Object.values(porEmp), v => v);
    const realAc = soma0(fases, f => realizadoItem(f, c));
    const saldo = Math.max(totQtd - realAc, 0);

    // Situação pelo % do previsto no período: >= 100% adiantado, 95% a 100% no limite, abaixo de 95% atrasado
    const pctPrev = prevPer > 0 ? realPer / prevPer : null;
    const status = realAc >= totQtd ? 'CONCLUÍDO' : prevPer === 0 && realPer === 0 ? 'NÃO INICIADO' : pctPrev === null || pctPrev >= 1 ? 'ADIANTADO' : pctPrev >= .95 ? 'NO LIMITE' : 'ATRASADO';

    // Projeção agregada
    const projFases = fases.map(f => proj[f.servico]).filter(Boolean);
    const p = projFases.length > 0 ? projFases[0] : {};
    const prazoMax = fases.map(f => f.prazo).filter(Boolean).sort().pop() || p.prazo || null;

    const it = { servico: servNome, servico_exib: fases.find(f => f.servico_exib)?.servico_exib || '', unidade: fases[0]?.unidade || '', qtd: totQtd, inicio_plan: totInicioMin, meta_dia: totMetaDia, prazo: prazoMax, peso: soma0(fases, f => f.peso || 0) || totQtd, frente: fases[0]?.frente || '' };
    return { it, prevPer, porEmp, realPer, prevAc, realAc, saldo, p, status, fases };
  });

  const avPrev = avancoPonderado(c, true), avReal = avancoPonderado(c, false);
  const pesoTot = soma0(itens, x => x.peso) || 1;
  const perPrev = soma0(linhas, l => l.it.peso * l.prevPer / l.it.qtd) / pesoTot * 100;
  const perReal = soma0(linhas, l => l.it.peso * l.realPer / l.it.qtd) / pesoTot * 100;
  const prazoFinal = itens.map(x => x.prazo).filter(Boolean).sort().pop();
  const semRitmo = Object.values(proj).filter(x => x.status === 'SEM RITMO');
  const projFinal = semRitmo.length ? null : Object.values(proj).map(x => x.projecao).filter(Boolean).sort().pop();
  const atrasados = linhas.filter(l => l.status === 'ATRASADO');
  const gap = avReal - avPrev;
  const tile = (rot, val, sub, st, cc = 'var(--acento)') => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span>${st || ''}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  $('#cliTiles').innerHTML =
    tile('Avanço físico realizado', nf(avReal, 1) + '%', `Previsto pelo cliente: ${nf(avPrev, 1)}% · desvio ${gap >= 0 ? '+' : ''}${nf(gap, 1)} p.p.`, `<span class="farol f-${gap >= 0 ? 'verde' : gap > -5 ? 'amarelo' : 'vermelho'}">${gap >= 0 ? 'ADIANTADO' : 'ATRASADO'}</span>`, 'var(--fg)') +
    tile('Avanço no período', nf(perReal, 1) + ' p.p.', `Previsto no período: ${nf(perPrev, 1)} p.p. (${fd(ini)} a ${fd(c)})`, farolHtml(perPrev > 0 ? perReal / perPrev * 100 : null, perPrev === 0)) +
    tile('Término projetado', projFinal ? fdA(projFinal) : 'Indefinido', projFinal ? `Prazo contratual: ${fdA(prazoFinal)}` : `Sem ritmo de produção: ${semRitmo.map(x => cap(x.servico)).join(', ')} · prazo ${fdA(prazoFinal)}`, projFinal && prazoFinal ? `<span class="farol f-${projFinal <= prazoFinal ? 'verde' : 'vermelho'}">${projFinal <= prazoFinal ? 'NO PRAZO' : 'ATRASO'}</span>` : '') +
    tile('Serviços atrasados', String(atrasados.length), `de ${itens.length} serviços com quantidade contratada`, '', atrasados.length ? 'var(--vermelho)' : 'var(--verde)');

  $('#cliNota').textContent = `Período ${fdA(ini)} a ${fdA(c)} · contrato = catálogo do BM ou escopo em Lançamentos · datas = cronograma do cliente (igual ao Gantt) · meta/dia = contrato ÷ dias úteis · realizado = lançamentos de produção`;
  let h = `<thead><tr><th>Serviço</th><th class="n" title="Quantidade do catálogo de medição ou do escopo do lançamento">Contrato</th><th title="Cronograma do cliente (mesmas datas do Gantt; ajuste em Gantt > Alterar datas)">Início cliente</th><th class="n" title="Contrato ÷ dias úteis entre início e prazo">Meta cliente/dia</th><th class="n">Previsto período</th>${emps.map(n => `<th class="n">${esc(n)}</th>`).join('')}<th class="n">Realizado período</th><th class="n">GAP período</th><th class="n">% ating.</th><th class="n">Previsto acum.</th><th class="n">Realizado acum.</th><th class="n">Saldo</th><th>Término projetado</th><th title="Cronograma do cliente (mesmas datas do Gantt)">Prazo</th><th title="% do previsto no período: 100% ou mais adiantado, 95% a 100% no limite, abaixo de 95% atrasado">Situação</th></tr></thead><tbody>`;
  linhas.forEach(l => {
    const gp = l.realPer - l.prevPer;
    const pctAting = l.prevPer > 0 ? nf(l.realPer / l.prevPer * 100) + '%' : '—';
    const nomeExib = l.it.servico_exib || cap(l.it.servico);
    const baseCtr = l.fases.length === 1 && l.fases[0].contrato_editavel ? l.fases[0] : null;
    const unidade = l.it.unidade === 'vão' ? ' vãos' : l.it.unidade ? ' ' + esc(l.it.unidade) : '';
    h += `<tr><td><b>${esc(nomeExib)}</b></td><td class="n${baseCtr ? ' editavel' : ''}"${baseCtr ? ` data-ctr-chave="${esc(contratoCliKey(baseCtr))}" data-ctr-val="${baseCtr.qtd ?? ''}" title="Clique para editar o contrato (apague o valor para voltar ao cadastro do cronograma)"` : ''}><b>${nf(l.it.qtd, Number.isInteger(l.it.qtd) ? 0 : 2)}${unidade}</b>${baseCtr?.contrato_manual ? ' <span class="nota" title="Contrato editado manualmente">✎</span>' : ''}</td><td>${fdA(l.it.inicio_plan)}</td><td class="n">${nf(l.it.meta_dia, 2)}</td><td class="n">${nf(l.prevPer, 1)}</td>
      ${emps.map(n => `<td class="n">${l.porEmp[n] ? nf(l.porEmp[n], 1) : '—'}</td>`).join('')}
      <td class="n"><b>${nf(l.realPer, 1)}</b></td><td class="n ${gp < 0 ? 'valor-neg' : ''}">${(gp > 0 ? '+' : '') + nf(gp, 1)}</td>
      <td class="n">${pctAting}</td><td class="n"><b>${nf(l.prevAc, 1)}</b></td><td class="n"><b>${nf(l.realAc, 1)}</b></td><td class="n">${nf(l.saldo, 1)}</td>
      <td>${fdA(l.p.projecao)}</td><td>${fdA(l.it.prazo)}</td><td><span class="farol f-${COR_STATUS[l.status]}">${l.status}</span></td></tr>`;
  });
  $('#tabCliente').innerHTML = h + '</tbody>';

  const frentes = {};
  linhas.forEach(l => {
    const f = frentes[l.it.frente || 'SEM FRENTE'] ||= { peso: 0, prev: 0, real: 0, prevPer: 0, realPer: 0 };
    f.peso += l.it.peso;
    f.prev += l.it.peso * Math.min(1, l.prevAc / l.it.qtd); f.real += l.it.peso * Math.min(1, l.realAc / l.it.qtd);
    f.prevPer += l.it.peso * l.prevPer / l.it.qtd; f.realPer += l.it.peso * l.realPer / l.it.qtd;
  });
  $('#tabFrentes').innerHTML = `<thead><tr><th>Frente</th><th class="n">% previsto período</th><th class="n">% realizado período</th><th class="n">% previsto acum.</th><th class="n">% realizado acum.</th><th style="min-width:140px">Realizado acum.</th><th class="n">GAP (p.p.)</th></tr></thead><tbody>` +
    Object.entries(frentes).map(([n, f]) => {
      const pa = f.prev / f.peso * 100, ra = f.real / f.peso * 100;
      return `<tr><td><b>${esc(n)}</b></td><td class="n">${nf(f.prevPer / f.peso * 100, 1)}%</td><td class="n">${nf(f.realPer / f.peso * 100, 1)}%</td><td class="n">${nf(pa, 1)}%</td><td class="n">${nf(ra, 1)}%</td>
        <td><div class="barra"><i style="width:${Math.min(ra, 100)}%"></i></div></td><td class="n ${ra - pa < 0 ? 'valor-neg' : ''}">${(ra - pa > 0 ? '+' : '') + nf(ra - pa, 1)}</td></tr>`;
    }).join('') + '</tbody>';

  // insights
  const ins = [];
  ins.push([gap >= 0 ? 'verde' : 'vermelho', `Avanço físico ponderado de <b>${nf(avReal, 1)}%</b> contra <b>${nf(avPrev, 1)}%</b> previstos pelo cliente em ${fdA(c)} (${gap >= 0 ? '+' : ''}${nf(gap, 1)} p.p.).`]);
  if (semRitmo.length) ins.push(['vermelho', `Término do contrato indefinido: ${semRitmo.map(x => '<b>' + esc(cap(x.servico)) + '</b>').join(', ')} sem produção nas últimas duas semanas.`]);
  if (projFinal && prazoFinal) ins.push([projFinal <= prazoFinal ? 'verde' : 'vermelho', `No ritmo das últimas duas semanas, o escopo contratado termina em <b>${fdA(projFinal)}</b>; o prazo é <b>${fdA(prazoFinal)}</b>.`]);
  atrasados.forEach(l => ins.push(['vermelho', `<b>${esc(l.it.servico_exib || cap(l.it.servico))}</b>: ${nf(l.realAc, 1)} de ${nf(l.prevAc, 1)} previstos (faltam ${nf(l.prevAc - l.realAc, 1)} para alcançar o cliente).${l.p.necessario ? ` Para cumprir o prazo são necessários ${nf(l.p.necessario, 2)}/dia; ritmo atual ${nf(l.p.ritmo, 2)}/dia.` : ''}`]));
  linhas.filter(l => l.status === 'NO LIMITE').forEach(l => ins.push(['amarelo', `<b>${esc(l.it.servico_exib || cap(l.it.servico))}</b> no limite do previsto (${nf(l.realAc, 1)} × ${nf(l.prevAc, 1)}).`]));
  linhas.filter(l => l.status === 'ADIANTADO' && l.realAc > 0).forEach(l => ins.push(['verde', `<b>${esc(l.it.servico_exib || cap(l.it.servico))}</b> à frente do previsto do cliente (${nf(l.realAc, 1)} × ${nf(l.prevAc, 1)}).`]));
  const abertos = impactosComAutomaticos().filter(i => !i.solucionado);
  if (abertos.length) ins.push(['amarelo', `<b>${abertos.length} impacto(s) em aberto</b> afetando a produção: ${[...new Set(abertos.map(i => cap(i.motivo).trim()))].slice(0, 4).map(esc).join('; ')}.`]);
  alertasEstoqueExterno().filter(x => x[0] === 'vermelho').forEach(x => ins.push(['vermelho', x[1].replace(/<button[^>]*>.*?<\/button>/g, '')]));
  const falta = estoqueLinhas().filter(l => l.nivel === 'vermelho');
  if (falta.length) ins.push(['vermelho', `Material insuficiente para a semana: ${falta.map(l => esc(l.material)).join(', ')}.`]);
  $('#cliInsights').innerHTML = ins.map(([n, t]) => `<li><span class="farol f-${n}">${n === 'verde' ? 'OK' : n === 'amarelo' ? 'ATENÇÃO' : 'CRÍTICO'}</span><span>${t}</span></li>`).join('');
  $('#cliResumo').hidden = true;
  $('#cliResumo').value = ['OBRA 198 — Posição em ' + fdA(c), ...ins.map(([, t]) => '• ' + t.replace(/<[^>]+>/g, '')),
    '', 'Por serviço (realizado acumulado / previsto cliente / contrato):',
    ...linhas.map(l => `• ${l.it.servico_exib || cap(l.it.servico)}: ${nf(l.realAc, 1)} / ${nf(l.prevAc, 1)} / ${nf(l.it.qtd)} — ${l.status}`)].join('\n');

  $('#btnConsolidarCli').hidden = D?.usuario?.perfil !== 'admin';
  graficoCurvaS(c);
}

// Consolidação: grava em METAS CLIENTE os valores resolvidos pelas fontes (catálogo do BM, cronograma, meta calculada),
// para o banco ficar com um único valor por campo. Mostra o antes e o depois e só grava após a confirmação.
function clienteConsolidacao() {
  const out = [];
  M.cliente.forEach(c0 => {
    if (c0._eclusa) return;   // itens derivados (vigas/joists) não existem como linhas do cadastro
    const r = clienteComFontes(c0);
    if (!r.qtd) return;
    // O contrato NÃO é gravado: a rota de registro copia cliente.qtd para servicos.escopo (grade por empresa, em outra unidade).
    const novo = {
      meta_dia: Math.round(r.meta_dia * 10000) / 10000,
      inicio_plan: r.inicio_plan || null, prazo: r.prazo || null,
    };
    const igual = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.0001);
    const campos = ['meta_dia', 'inicio_plan', 'prazo'].filter(k => !igual(novo[k], c0[k])).map(k => ({ k, de: c0[k] ?? null, para: novo[k] ?? null }));
    if (campos.length) out.push({ linha: c0.linha, servico: r.servico_exib || cap(c0.servico), campos });
  });
  return out;
}
function abrirConsolidacaoCliente() {
  const dif = clienteConsolidacao(), box = $('#cliConsolidar');
  const rot = { qtd: 'Contrato', meta_dia: 'Meta/dia', inicio_plan: 'Início', prazo: 'Prazo' };
  const fmt = (k, v) => v == null ? '—' : (k === 'inicio_plan' || k === 'prazo') ? fdA(v) : nf(v, k === 'meta_dia' ? 2 : 1);
  box.hidden = false;
  if (!dif.length) { box.innerHTML = '<div class="faixa">O cadastro já está igual às fontes. Nada a consolidar.</div>'; return; }
  box.innerHTML = `<div class="faixa" style="margin:0 0 10px">Estes valores digitados no cadastro serão substituídos pelos das fontes escolhidas. O contrato continua vindo do catálogo do BM e não é gravado (para não alterar o escopo por empresa). Confira antes de gravar.</div>
    <div class="tabela-rolagem"><table><thead><tr><th>Serviço</th><th>Campo</th><th class="n">No cadastro hoje</th><th class="n">Passa a ser</th></tr></thead><tbody>` +
    dif.flatMap(d => d.campos.map((c, i) => `<tr><td>${i === 0 ? '<b>' + esc(d.servico) + '</b>' : ''}</td><td>${rot[c.k]}</td><td class="n">${fmt(c.k, c.de)}</td><td class="n"><b>${fmt(c.k, c.para)}</b></td></tr>`)).join('') +
    `</tbody></table></div><div class="barra-acoes" style="margin-top:10px"><button class="btn primario" id="btnConfirmarConsCli">Gravar ${dif.length} serviço(s) no cadastro</button><button class="btn" id="btnCancelarConsCli">Cancelar</button></div>`;
}
async function confirmarConsolidacaoCliente() {
  const dif = clienteConsolidacao(), btn = $('#btnConfirmarConsCli');
  btn.disabled = true;
  try {
    for (const d of dif) {
      const campos = Object.fromEntries(d.campos.map(c => [c.k, c.para]));
      await postar(API + 'registro', { tabela: 'cliente', linha: d.linha, campos });
      Object.assign(M.cliente.find(c => c.linha === d.linha), campos);
    }
    toast(`${dif.length} serviço(s) consolidados no cadastro.`);
    $('#cliConsolidar').hidden = true;
    renderCliente();
  } catch (e) { btn.disabled = false; toast(e.message || 'Erro ao gravar.', true); }
}

function graficoCurvaS(c) {
  // No Total, F2 items são deslocados para após F1 concluir (visão sequencial)
  const itens = itensClienteSequencial();
  const itensReal = itensCliente(); // Realizado usa produção real sem ajuste de sequência
  const tit = document.querySelector('#aba-cliente .bloco-cab h2');
  const faseLabel = faseFiltro === '1' ? ' — Fase 1' : faseFiltro === '2' ? ' — Fase 2' : '';
  if (tit) tit.textContent = `Curva S — avanço físico ponderado${faseLabel}`;
  if (!itens.length) {
    if (typeof Chart !== 'undefined' && graficos['gCurvaS']) { graficos['gCurvaS'].destroy(); delete graficos['gCurvaS']; }
    return;
  }
  const inicioData = itens.map(x => x.inicio_plan).filter(Boolean).sort()[0] || M.datas[0];
  const inicio = segunda(inicioData);
  const prazoFinal = itens.map(x => x.prazo).filter(Boolean).sort().pop() || null;
  const fimPlan = maxD(prazoFinal || c, c);
  const semanas = [];
  for (let d = add(inicio, 6); d <= add(fimPlan, 6); d = add(d, 7)) semanas.push(d);
  if (!semanas.length) return;

  // Cronograma contratual: ramp ponderada por peso × dias úteis (usa itens sequenciais)
  const pesoTot = soma0(itens, x => x.peso) || 1;
  const cronograma = semanas.map(d => {
    if (!prazoFinal) return null;
    const pct = soma0(itens, it => {
      if (!it.inicio_plan || !it.prazo || it.prazo <= it.inicio_plan) return 0;
      const dur = Math.max(1, contarDiasUteis(it.inicio_plan, it.prazo));
      const decor = Math.max(0, Math.min(dur, contarDiasUteis(it.inicio_plan, minD(add(d, -6), it.prazo))));
      return it.peso * decor / dur;
    }) / pesoTot * 100;
    return +pct.toFixed(1);
  });

  trocarGrafico('gCurvaS', {
    type: 'line',
    data: {
      labels: semanas.map(fd),
      datasets: [
        { label: 'Cronograma contratual', data: cronograma, borderColor: cor('--verde'), backgroundColor: cor('--verde'), borderDash: [2, 3], borderWidth: 1.5, pointRadius: 0, tension: 0 },
        { label: 'Previsto cliente', data: semanas.map(d => +avancoPonderado(d, true, itens).toFixed(1)), borderColor: cor('--prev'), backgroundColor: cor('--prev'), borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: .2 },
        { label: 'Realizado', data: semanas.map(d => add(d, -6) <= c ? +avancoPonderado(minD(d, c), false, itensReal).toFixed(1) : null), borderColor: cor('--acento'), backgroundColor: cor('--acento'), borderWidth: 2, pointRadius: 3, tension: .2 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${x.raw == null ? '—' : nf(x.raw, 1) + '%'}` } } },
      scales: eixos({ max: 100, ticks: { color: cor('--fg2'), callback: v => v + '%' } }, { ticks: { color: cor('--fg2'), maxTicksLimit: 12 } }),
    },
  });
}

async function copiarResumo() {
  const t = $('#cliResumo');
  try { await navigator.clipboard.writeText(t.value); toast('Resumo copiado. Cole no e-mail ou WhatsApp.'); }
  catch { t.hidden = false; t.focus(); t.select(); toast('Selecionei o resumo: copie com Ctrl+C.'); }
}

// ------------------------------------------------------------ ESTOQUE
function metaServicoSemana(servico, emp, seg) {
  return soma0(M.metas.filter(m => m.inicio === seg && m.servico === servico && (!emp || m.empresa === emp)), metaSemanaTotal);
}

function estoqueLinhas() {
  if (!T || !M) return [];
  const seg = segunda(ref), prox = add(seg, 7);
  const ini15 = add(ref, -14), du15 = Math.max(1, contarDiasUteis(add(ini15, -1), ref));
  return T.materiais.map(mt => {
    const emp = mt.empresa ? normEmp(mt.empresa) : null;
    const base = mt.data_saldo || '0000-01-01';
    const movs = T.movimentos.filter(v => v.codigo === mt.codigo && (!v.data || (v.data >= base && v.data <= ref)));
    const q = tipo => soma0(movs.filter(v => v.tipo === tipo), v => v.quantidade);
    const coef = mt.coef || 0;
    const vinculado = coef > 0 && !!mt.servico;
    const consumo = vinculado ? coef * prodServico(mt.servico, emp, base, ref) : 0;
    const saldo = (mt.saldo_inicial || 0) + q('ENTRADA') - q('SAÍDA') + q('AJUSTE') - consumo;
    const metaSem = vinculado ? metaServicoSemana(mt.servico, emp, seg) : 0;
    const realSem = vinculado ? prodServico(mt.servico, emp, seg, ref) : 0;
    const necSemana = Math.max(metaSem - realSem, 0) * coef;
    const necProx = vinculado ? metaServicoSemana(mt.servico, emp, prox) * coef : 0;
    const consumoDia = vinculado ? prodServico(mt.servico, emp, ini15, ref) / du15 * coef : 0;
    const cobertura = consumoDia > 0 ? saldo / consumoDia : null;
    let status, nivel;
    if (vinculado && saldo < necSemana) [status, nivel] = ['FALTA NA SEMANA', 'vermelho'];
    else if (vinculado && saldo < necSemana + necProx) [status, nivel] = ['REPOR PARA A PRÓXIMA SEMANA', 'amarelo'];
    else if (mt.minimo && saldo < mt.minimo) [status, nivel] = ['ABAIXO DO MÍNIMO', 'amarelo'];
    else if (mt.prazo_reposicao && cobertura != null && cobertura < mt.prazo_reposicao) [status, nivel] = ['PEDIR AGORA (PRAZO DE REPOSIÇÃO)', 'amarelo'];
    else if (!vinculado) [status, nivel] = ['SEM VÍNCULO COM SERVIÇO', 'pendente'];
    else [status, nivel] = ['OK', 'verde'];
    const comprar = Math.max(0, necSemana + necProx + (mt.minimo || 0) - saldo);
    return { ...mt, emp, consumo, saldo, metaSem, necSemana, necProx, consumoDia, cobertura, status, nivel, comprar, entradas: q('ENTRADA') };
  });
}

function renderEstoque() {
  renderEstoqueExterno();
  renderEstoqueIfc();
  const ls = estoqueLinhas();
  const cont = n => ls.filter(l => l.nivel === n).length;
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  $('#estTiles').innerHTML = tile('Materiais cadastrados', ls.length, 'aba ESTOQUE MATERIAIS', 'var(--fg)') +
    tile('Falta na semana', cont('vermelho'), 'saldo menor que o necessário para a meta', 'var(--vermelho)') +
    tile('Repor / atenção', cont('amarelo'), 'não cobre a próxima semana ou abaixo do mínimo', 'var(--amarelo)') +
    tile('Abastecidos', cont('verde'), 'cobrem esta semana e a próxima', 'var(--verde)');
  $('#estNota').textContent = `Semana ${fdA(segunda(ref))} a ${fdA(add(segunda(ref), 6))} · saldo apurado até ${fdA(ref)}`;
  $('#tabEstoque').innerHTML = `<thead><tr><th>Material</th><th>Serviço vinculado</th><th class="n">Consumo/un.</th><th class="n">Saldo atual</th><th class="n">Necessário resto da semana</th><th class="n">Necessário próx. semana</th><th class="n">Consumo/dia (ritmo)</th><th class="n">Cobertura</th><th class="n">Comprar</th><th>Situação</th><th></th></tr></thead><tbody>` +
    (ls.length ? ls.sort((a, b) => ['vermelho', 'amarelo', 'pendente', 'verde'].indexOf(a.nivel) - ['vermelho', 'amarelo', 'pendente', 'verde'].indexOf(b.nivel)).map(l => `<tr>
      <td><b>${esc(l.material)}</b><br><span class="nota">${esc(l.codigo)} · ${esc(l.unidade || '')}${l.fornecedor ? ' · ' + esc(l.fornecedor) : ''}</span></td>
      <td>${esc(cap(l.servico || '—'))}<br><span class="nota">${esc(l.emp || 'todas as empresas')}</span></td>
      <td class="n">${nf(l.coef, 3)}</td><td class="n ${l.saldo < 0 ? 'valor-neg' : ''}"><b>${nf(l.saldo, 1)}</b></td>
      <td class="n">${nf(l.necSemana, 1)}</td><td class="n">${nf(l.necProx, 1)}</td><td class="n">${nf(l.consumoDia, 2)}</td>
      <td class="n">${l.cobertura == null ? '—' : nf(Math.max(l.cobertura, 0), 1) + ' d.u.'}</td><td class="n">${l.comprar > 0 ? '<b>' + nf(l.comprar, 1) + '</b>' : '—'}</td>
      <td><span class="farol f-${l.nivel}">${l.status}</span></td>
      <td class="acoes-linha"><button class="link" data-mov="${esc(l.codigo)}">Movimentar</button> · <button class="link" data-editar-reg="materiais" data-linha="${l.linha}">Editar / excluir</button></td></tr>`).join('')
      : '<tr><td colspan="11" class="vazio">Nenhum material cadastrado. Use "+ Material" para começar (ex.: parafusos por joist, telha por m² de cobertura).</td></tr>') + '</tbody>';

  const nomes = Object.fromEntries(T.materiais.map(m => [m.codigo, m.material]));
  const movs = [...T.movimentos].sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 40);
  $('#tabMov').innerHTML = `<thead><tr><th>Data</th><th>Material</th><th>Tipo</th><th class="n">Quantidade</th><th>Documento</th><th>Empresa</th><th>Observação</th><th></th></tr></thead><tbody>` +
    (movs.length ? movs.map(v => `<tr><td>${fdA(v.data)}</td><td>${esc(nomes[v.codigo] || v.codigo)}</td><td><span class="farol f-${v.tipo === 'ENTRADA' ? 'verde' : v.tipo === 'SAÍDA' ? 'vermelho' : 'pendente'}">${esc(v.tipo)}</span></td>
      <td class="n">${nf(v.quantidade, 2)}</td><td>${esc(v.documento)}</td><td>${esc(v.empresa)}</td><td>${esc(v.obs)}</td>
      <td><button class="link" data-editar-reg="movimentos" data-linha="${v.linha}">Editar</button></td></tr>`).join('')
      : '<tr><td colspan="8" class="vazio">Nenhuma movimentação registrada.</td></tr>') + '</tbody>';
}


// ---------------------------------------- BAIXA POR IFC (regras × eventos) ----
function renderEstoqueIfc() {
  const box = M && M.estoque_ifc;
  if (box?.regras?.versao_identidade === 1) return renderBaixaIdentidadeIfc();
  const nota = $('#estIfcNota'), tiles = $('#estIfcTiles'), resumo = $('#estIfcResumo');
  const tabMat = $('#tabEstIfc'), tabRuas = $('#tabEstIfcRuas'), tabEv = $('#tabEstEventos'), al = $('#estIfcAlertas');
  if (!box || !box.inventario || !box.regras) {
    nota.textContent = 'IFC ou regras de baixa não encontrados. Gere dados/ifc_r0d_inventario.json (ferramentas/ifc_inventario.py) e programa_obra198/regras_baixa.json.';
    tiles.innerHTML = ''; resumo.textContent = ''; tabMat.innerHTML = ''; tabRuas.innerHTML = ''; tabEv.innerHTML = ''; al.innerHTML = '';
    return;
  }
  const inv = box.inventario, reg = box.regras, r = box.resumo || { materiais: [], por_rua_faixa: [], alertas: [] };
  const jp = inv.joists_projetadas || {};
  const t = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${esc(rot)}</span></div><div class="val">${val}</div><div class="sub">${esc(sub)}</div></div>`;
  const totApont = r.por_rua_faixa.reduce((a, x) => a + x.apontado, 0);
  const totProj = (reg.limites_ifc || {}).joists_no_galpao_maximo || jp.total || 0;
  const limRua = (reg.limites_ifc || {}).joists_por_rua_maximo || 43;
  const perdaPos = r.materiais.filter(m => m.perda != null && m.perda < 0).length;
  const acuMed = (() => {
    const xs = r.materiais.map(m => m.acuracidade).filter(v => v != null);
    return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length) * 100 : null;
  })();
  tiles.innerHTML =
    t('Joists apontadas', totApont, `de ${totProj} previstas (${limRua} por rua) · ${totProj ? Math.round(100 * totApont / totProj) : 0}%`, 'var(--fg)') +
    t('Alertas', r.alertas.length, r.alertas.length ? 'ver abaixo' : 'nada crítico', r.alertas.length ? 'var(--vermelho)' : 'var(--verde)') +
    t('Perda apurada', perdaPos, 'materiais com físico < saldo teórico', perdaPos ? 'var(--amarelo)' : 'var(--fg)') +
    t('Acurácia média', acuMed == null ? '—' : nf(acuMed, 1) + '%', 'inventário × teórico', 'var(--fg)');
  nota.textContent = `Fonte: ${inv.fonte} · ${inv.totais.conjuntos} conjuntos, ${totProj} joists previstas (${limRua} por rua).`;
  resumo.textContent = `Malha: ${inv.malha.eixos.length} eixos (${inv.malha.eixos[0]}..${inv.malha.eixos.at(-1)}) · ${inv.malha.ruas.length} ruas · 7 faixas (AB–GH). Regras: ${reg.eventos.length} eventos, ${Object.values(reg.criterio_por_letra).filter(c => !c.oitao).length} letras (mais ${Object.values(reg.criterio_por_letra).filter(c => c.oitao).length} trechos de viga nos oitões).`;

  // materiais
  const codDesc = {}; (reg.eventos || []).forEach(e => (e.baixa || []).concat(e.baixa_por_joist || []).forEach(b => { if (b.codigo && b.descricao) codDesc[b.codigo] = b.descricao; }));
  Object.values(reg.criterio_por_letra || {}).forEach(c => { if (c.parafuso && c.descricao_parafuso) codDesc[c.parafuso] = c.descricao_parafuso; });
  const mats = [...r.materiais].sort((a, b) => (b.consumo_teorico || 0) - (a.consumo_teorico || 0));
  tabMat.innerHTML = `<thead><tr><th>Código</th><th>Descrição</th><th class="n">QTD Consumida</th><th class="n">QTD Chegou</th><th class="n">Estoque Virtual</th><th class="n">Físico</th><th class="n">Perda</th><th class="n">Acurácia</th><th class="n">Cobertura</th></tr></thead><tbody>` +
    (mats.length ? mats.map(m => {
      const perdaCls = m.perda == null ? '' : m.perda < 0 ? 'valor-neg' : '';
      const acu = m.acuracidade == null ? '—' : nf(m.acuracidade * 100, 1) + '%';
      const cob = m.cobertura_dias == null ? '—' : m.cobertura_dias < 0 ? '<span class="farol f-vermelho">Vencido</span>' : `${nf(m.cobertura_dias, 1)} d`;
      const saldoCls = m.saldo_teorico < 0 ? 'valor-neg' : '';
      return `<tr><td><b>${esc(m.codigo)}</b></td><td>${esc(codDesc[m.codigo] || '—')}</td>
        <td class="n">${nf(m.consumo_teorico, 0)}</td><td class="n">${nf(m.chegou, 0)}</td>
        <td class="n ${saldoCls}"><b>${nf(m.saldo_teorico, 0)}</b></td>
        <td class="n">${m.fisico == null ? '—' : nf(m.fisico, 0)}</td>
        <td class="n ${perdaCls}">${m.perda == null ? '—' : nf(m.perda, 0)}</td>
        <td class="n">${acu}</td><td class="n">${cob}</td></tr>`;
    }).join('') : '<tr><td colspan="9" class="vazio">Sem consumo ainda. Lance um evento de produção para começar.</td></tr>') + '</tbody>';

  // ruas × faixas — pivot: linha = rua, colunas = faixas
  const faixas = inv.malha.faixas || ['AB', 'BC', 'CD', 'DE', 'EF', 'FG', 'GH'];
  const ruas = inv.malha.ruas || [];
  const apontMap = {}; r.por_rua_faixa.forEach(x => { (apontMap[x.rua] ||= {})[x.faixa] = x.apontado; });
  tabRuas.innerHTML = `<thead><tr><th>Rua</th>${faixas.map(f => `<th class="n">${f}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>` +
    ruas.map(ru => {
      let tot = 0, tds = faixas.map(f => {
        const ap = (apontMap[ru] || {})[f] || 0;
        tot += ap;
        return `<td class="n ${ap > 7 ? 'valor-neg' : ''}">${ap}</td>`;
      }).join('');
      return `<tr><td><b>${ru}</b></td>${tds}<td class="n ${tot > limRua ? 'valor-neg' : tot === limRua ? 'valor-ok' : ''}">${tot}/${limRua}</td></tr>`;
    }).join('') + '</tbody>';

  // últimos apontamentos de montagem (editar/excluir em Produção > Apontar montagem)
  const evs = [...(T.apontamentos || [])].filter(a => !window.USUARIO_RESTRITO || normEmp(a.empresa) === normEmp(window.USUARIO_RESTRITO)).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || b.linha - a.linha).slice(0, 20);
  tabEv.innerHTML = `<thead><tr><th>Data</th><th>Tipo</th><th>Rua/Eixo</th><th>Letra/Faixa</th><th class="n">Qtd</th><th>Empresa</th></tr></thead><tbody>` +
    (evs.length ? evs.map(e => `<tr><td>${fdA(e.data)}</td><td>${(e.tipo || '').toUpperCase() === 'JOIST' ? 'Joist içada' : 'Viga montada'}</td>
      <td>${esc(e.rua || e.eixo || '')}</td><td>${esc(e.letra || '')}${e.faixa ? ' · ' + esc(e.faixa) : ''}</td>
      <td class="n">${nf(e.qtd, 0)}</td><td>${esc(e.empresa || '')}</td></tr>`).join('')
      : '<tr><td colspan="6" class="vazio">Nenhum apontamento ainda. Use Produção > Apontar montagem.</td></tr>') + '</tbody>';

  al.innerHTML = r.alertas.length ? r.alertas.map(a => `<li class="alerta a-vermelho">${esc(a.mensagem)}</li>`).join('') : '';
}

// ------------------------------------------------------------ PLANILHA DE ESTOQUE (externa, somente leitura)
function estoqueExternoResumo() {
  const E = M && M.estoque_externo;
  if (!E) return null;
  const seg = segunda(ref), prox = add(seg, 7);
  const etapas = ['PREMONTAGEM', 'IÇAMENTO JOIST'].map(serv => {
    const metaSem = metaServicoSemana(serv, null, seg), realSem = prodServico(serv, null, seg, ref);
    const rest = Math.max(metaSem - realSem, 0), proxMeta = metaServicoSemana(serv, null, prox);
    const cap = (E.capacidade || {})[serv] || {};
    const j = cap.joists;
    const nivel = j == null ? 'pendente' : j >= rest + proxMeta ? 'verde' : j >= rest ? 'amarelo' : 'vermelho';
    return { serv, metaSem, realSem, rest, proxMeta, cap, nivel };
  });
  const itens = (E.itens || []).filter(i => i.coef > 0).map(i => {
    const et = etapas.find(e => e.serv === i.etapa) || etapas[0];
    const necSem = et.rest * i.coef, necProx = et.proxMeta * i.coef, disp = i.disponivel || 0;
    const nivel = disp < necSem ? 'vermelho' : disp < necSem + necProx ? 'amarelo' : 'verde';
    return { ...i, necSem, necProx, cobertura: disp / i.coef, nivel };
  }).sort((a, b) => a.cobertura - b.cobertura);
  const ordem = ['verde', 'amarelo', 'vermelho'];
  etapas.forEach(e => {
    e.itensFalta = itens.filter(i => i.etapa === e.serv && i.nivel === 'vermelho');
    const pior = itens.filter(i => i.etapa === e.serv).reduce((a, i) => Math.max(a, ordem.indexOf(i.nivel)), 0);
    if (e.nivel !== 'pendente' && pior > ordem.indexOf(e.nivel)) e.nivel = ordem[pior];
  });
  const fixCrit = (E.fixadores || []).filter(f => /CR[IÍ]TICO|FALTA/i.test(f.status || '') || (f.saldo != null && f.saldo < 0));
  const aguardando = soma0(E.mix_joists || [], m => m.aguardando_icamento);
  return { E, etapas, itens, fixCrit, aguardando };
}

function alertasEstoqueExterno() {
  const r = estoqueExternoResumo();
  if (!r) return [];
  const al = [];
  r.etapas.forEach(e => {
    const lim = e.cap.limitante ? ` (limitante: ${esc(e.cap.limitante)}${e.cap.descricao ? ' – ' + esc(e.cap.descricao) : ''})` : '';
    const semSaldo = e.itensFalta.length ? ` Itens sem saldo para a semana: ${e.itensFalta.map(i => esc(i.tag)).join(', ')}.` : '';
    if (e.nivel === 'vermelho') al.push(['vermelho', `<b>Material para ${esc(cap(e.serv))}</b>: a planilha de estoque indica capacidade de ${nf(e.cap.joists)} joists; a meta restante da semana é ${nf(e.rest)}${lim}.${semSaldo} <button class="link" data-ir-aba="estsis">Ver estoque</button>`]);
    else if (e.nivel === 'amarelo') al.push(['amarelo', `<b>Material para ${esc(cap(e.serv))}</b>: cobre a semana, mas não a próxima (${nf(e.cap.joists)} joists × ${nf(e.rest + e.proxMeta)} necessárias)${lim}.`]);
  });
  if (r.fixCrit.length) al.push(['vermelho', `<b>Fixadores em falta</b>: ${r.fixCrit.map(f => `${esc(f.codigo)} (${esc(f.descricao || '')}, saldo ${nf(f.saldo)})`).join('; ')}.`]);
  return al;
}

function renderEstoqueExterno() {
  const box = $('#estExterno');
  const r = estoqueExternoResumo();
  if (!r) { box.innerHTML = ''; return; }
  const { E, etapas, itens, fixCrit, aguardando } = r;
  const tile = (rot, val, sub, st, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span>${st || ''}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const rot = { verde: 'COBRE 2 SEMANAS', amarelo: 'SÓ ESTA SEMANA', vermelho: 'FALTA NA SEMANA', pendente: 'SEM DADO' };
  let h = `<div class="bloco-cab"><h2>Planilha de estoque · ${esc(E.arquivo)}</h2><span class="nota">Valores calculados pela própria planilha (gravada em ${new Date(E.modificado).toLocaleString('pt-BR')}) · somente leitura</span></div>`;
  h += '<div class="tiles">' + etapas.map(e => tile(`Material para ${esc(cap(e.serv))}`, `${nf(e.cap.joists)} joists`,
      `Meta restante da semana ${nf(e.rest)} · próxima semana ${nf(e.proxMeta)}${e.cap.limitante ? ` · limitante ${esc(e.cap.limitante)}` : ''}${e.itensFalta.length ? ` · <b>sem saldo para a semana: ${e.itensFalta.map(i => esc(i.tag)).join(', ')}</b>` : ''}`,
      `<span class="farol f-${e.nivel}">${rot[e.nivel]}</span>`, `var(--${e.nivel === 'pendente' ? 'fg3' : e.nivel})`)).join('') +
    tile('Premontadas aguardando içamento', `${nf(aguardando)} joists`, 'Apontamento_Montagem · pendente montar', '', 'var(--acento)') +
    tile('Fixadores em falta', String(fixCrit.length), fixCrit.length ? fixCrit.map(f => esc(f.codigo)).join(', ') : 'nenhum item crítico', '', fixCrit.length ? 'var(--vermelho)' : 'var(--verde)') + '</div>';
  h += `<div class="bloco"><div class="bloco-cab"><h2>Componentes por joist × meta</h2><span class="nota">Consumo por joist ponderado pelo mix de joists pendentes, com perda.</span></div><div class="tabela-rolagem"><table id="tabEstExt">
    <thead><tr><th>TAG</th><th>Produto</th><th>Etapa</th><th class="n">Disponível</th><th class="n">Consumo por joist</th><th class="n">Necessário resto da semana</th><th class="n">Necessário próx. semana</th><th class="n">Cobertura (joists)</th><th>Situação</th><th>Status na planilha</th><th class="n">Solicitar</th></tr></thead><tbody>` +
    itens.map(i => `<tr><td><b>${esc(i.tag)}</b></td><td>${esc(cap(i.produto || ''))}<br><span class="nota">${esc(i.material || '')}</span></td><td>${esc(cap(i.etapa))}</td>
      <td class="n"><b>${nf(i.disponivel)}</b></td><td class="n">${nf(i.coef, 2)}</td><td class="n">${nf(i.necSem, 0)}</td><td class="n">${nf(i.necProx, 0)}</td>
      <td class="n ${i.cobertura < 1 ? 'valor-neg' : ''}">${nf(Math.floor(i.cobertura))}</td><td><span class="farol f-${i.nivel}">${rot[i.nivel]}</span></td>
      <td class="sub">${esc(i.status || '—')}</td><td class="n">${i.solicitar > 0 ? nf(i.solicitar) : '—'}</td></tr>`).join('') + '</tbody></table></div></div>';
  if ((E.fixadores || []).length) {
    h += `<div class="bloco"><div class="bloco-cab"><h2>Fixadores de montagem (quadrantes)</h2></div><div class="tabela-rolagem"><table><thead><tr><th>Código</th><th>Descrição</th><th>Aplicação</th><th class="n">Consumo previsto</th><th class="n">Disponível</th><th class="n">Saldo</th><th>Status</th><th>Regra</th></tr></thead><tbody>` +
      E.fixadores.map(f => { const crit = fixCrit.includes(f); return `<tr><td><b>${esc(f.codigo)}</b></td><td>${esc(f.descricao)}</td><td class="sub">${esc(f.escopo)}</td><td class="n">${nf(f.consumo_total)}</td><td class="n">${nf(f.disponivel)}</td>
        <td class="n ${f.saldo < 0 ? 'valor-neg' : ''}">${nf(f.saldo)}</td><td><span class="farol f-${crit ? 'vermelho' : 'verde'}">${esc(f.status || (crit ? 'FALTA' : 'OK'))}</span></td><td class="sub">${esc(f.regra || '')}</td></tr>`; }).join('') + '</tbody></table></div></div>';
  }
  const inv = (E.inventario || []).filter(i => i.acuracidade != null);
  if (inv.length) {
    const media = soma0(inv, i => i.acuracidade) / inv.length * 100;
    const piores = [...inv].sort((a, b) => a.acuracidade - b.acuracidade).slice(0, 6);
    h += `<div class="bloco"><div class="bloco-cab"><h2>Inventário físico × virtual</h2><span class="nota">Acuracidade média ${nf(media, 1)}% em ${inv.length} itens contados · maiores divergências abaixo</span></div><div class="tabela-rolagem"><table><thead><tr><th>TAG</th><th>Produto</th><th class="n">Estoque virtual</th><th class="n">Estoque físico</th><th class="n">Perda real</th><th class="n">Acuracidade</th></tr></thead><tbody>` +
      piores.map(i => `<tr><td><b>${esc(i.tag)}</b></td><td>${esc(i.produto)}</td><td class="n">${nf(i.virtual)}</td><td class="n">${nf(i.fisico)}</td><td class="n">${nf(i.perda)}</td>
        <td class="n ${i.acuracidade < 0.8 ? 'valor-neg' : ''}">${nf(i.acuracidade * 100, 1)}%</td></tr>`).join('') + '</tbody></table></div></div>';
  }
  box.innerHTML = h;
}

// ------------------------------------------------------------ ESTOQUE PLANILHA (4 abas importadas)
function renderEstoquePlanilha() {
  if (!EP) return;
  renderEstMateriais();
  renderEstRemessas();
  renderEstConsumo();
  renderEstInventario();
  renderEstCriticos();
  if (M?.estoque_ifc?.regras?.versao_identidade === 1 && abaAtual === 'estsis') renderEstoqueIfc();
}

function _filtroMat() { return ($('#estMatFiltro')?.value || '').toUpperCase(); }
function _filtroMatEtapa() { return ($('#estMatEtapa')?.value || ''); }
function _filtroMatStatus() { return ($('#estMatStatus')?.value || ''); }
function _filtroMatLocal() { return ($('#estMatLocal')?.value || ''); }
function _filtroMatTipo() { return ($('#estMatTipo')?.value || ''); }
function ehFixador(m) { return (m.tipo_material || '').toUpperCase() === 'FIXADOR'; }

function ehFixadorCadastro(m) {
  const txt = ganNorm(`${m.tipo_material || ''} ${m.codigo || ''} ${m.material || ''} ${m.obs || ''}`);
  return txt.includes('FIXADOR') || txt.includes('PARAFUS') || txt.includes('CHUMBADOR') || txt.includes('ARRUELA') || txt.includes('PORCA');
}
function matCadastroProduto(m) { return m.material || m.produto || m.codigo || ''; }
function matCadastroEtapa(m) { return m.etapa || m.servico || (ehFixadorCadastro(m) ? 'FIXADORES' : 'CADASTRO MANUAL'); }
function matCadastroLocal(m) { return m.local || (ehFixadorCadastro(m) ? 'FIXADORES' : 'SUPRIMENTOS'); }
const matChaveTag = tag => M?.estoque_ifc?.regras?.versao_identidade === 1 ? String(tag || '').trim() : ganNorm(tag);
function estMateriaisComCadastros() {
  const base = EP && Array.isArray(EP.materiais) ? EP.materiais.map(m => ({ ...m })) : [];
  const vistos = new Set(base.map(m => matChaveTag(m.tag)));
  (T?.materiais || []).forEach(m => {
    const tag = String(m.codigo || '').trim();
    if (!tag || vistos.has(matChaveTag(tag))) return;
    const planejado = Number(m.saldo_inicial || 0) || 0;
    base.push({
      linha: m.linha,
      tag,
      material: m.material || tag,
      produto: matCadastroProduto(m),
      local: matCadastroLocal(m),
      etapa: matCadastroEtapa(m),
      tipo_material: ehFixadorCadastro(m) ? 'FIXADOR' : (m.tipo_material || 'ESTRUTURA'),
      planejado,
      chegou: 0,
      consumido: 0,
      estoque_pos_baixa: 0,
      atendimento: planejado ? 0 : null,
      status_logistico: planejado ? 'Crítico' : 'Cadastrado',
      prioridade: ehFixadorCadastro(m) ? 'FIXADOR' : '',
      origem_cadastro: 'manual',
    });
    vistos.add(matChaveTag(tag));
  });
  // quantidade de parafusos, arruelas e porcas do projeto (modelos TRB) somada ao planejado das TAGs de fixador (vinculos.js)
  const comFix = typeof vcAplicarTrb === 'function' ? vcAplicarTrb(base) : base;
  // conjuntos de estrutura: o MAIOR entre cadastro, lista de partes por conjunto e IFC (vinculos.js)
  return typeof vcAplicarEstrutura === 'function' ? vcAplicarEstrutura(comFix) : comFix;
}
function estRemessasComCadastros() {
  const rem = EP?.remessas || { colunas: [], datas: {}, itens: [] };
  const out = { ...rem, colunas: [...(rem.colunas || [])], datas: { ...(rem.datas || {}) }, itens: (rem.itens || []).map(i => ({ ...i, qtd_por_remessa: { ...(i.qtd_por_remessa || {}) } })) };
  const vistos = new Set(out.itens.map(i => matChaveTag(i.tag)));
  (T?.materiais || []).forEach(m => {
    const tag = String(m.codigo || '').trim();
    if (!tag || vistos.has(matChaveTag(tag))) return;
    out.itens.push({
      tag,
      material: m.material || tag,
      produto: matCadastroProduto(m),
      etapa: matCadastroEtapa(m),
      qtd_por_remessa: {},
      total_recebido: 0,
      origem_cadastro: 'manual',
    });
    vistos.add(matChaveTag(tag));
  });
  return out;
}

// Fixadores cadastrados em Materiais (T.materiais) entram também no Consumo físico e no Inventário, com a mesma TAG,
// mesmo que a planilha importada não os tenha (o servidor também cria essas linhas ao cadastrar o fixador).
function fixadoresCadastrados() {
  return (T?.materiais || []).filter(m => String(m.codigo || '').trim() && (M?.estoque_ifc?.regras?.versao_identidade === 1 || ehFixadorCadastro(m)));
}
function estConsumoComCadastros() {
  const cf = EP?.consumo_fisico || { semanas: [], empresas: [], itens: [], inventarios_datas: [] };
  const itens = [...(cf.itens || [])];
  const vistos = new Set(itens.map(i => matChaveTag(i.tag)));
  fixadoresCadastrados().forEach(m => {
    const tag = String(m.codigo).trim();
    if (vistos.has(matChaveTag(tag))) return;
    itens.push({ tag, produto: matCadastroProduto(m), consumo_semanas: {}, total_consumo: 0, inventarios_fisicos: {}, origem_cadastro: 'manual' });
    vistos.add(matChaveTag(tag));
  });
  return { ...cf, itens };
}
// O Inventário acompanha só os fixadores (parafusos, porcas, arruelas, chumbadores…): vale o tipo do cadastro de Materiais e,
// para a TAG que não está lá, o nome (FG/FJ###, parafuso, porca…). Estrutura sai da lista.
function inventarioSoFixadores(lista, tagDe, nomeDe) {
  const tipoPorTag = new Map(estMateriaisComCadastros().map(m => [matChaveTag(m.tag), ehFixador(m)]));
  return lista.filter(i => {
    const k = matChaveTag(tagDe(i));
    if (tipoPorTag.has(k)) return tipoPorTag.get(k);
    return /^F[GJ]\d/i.test(String(tagDe(i)).trim()) || ehFixadorCadastro({ codigo: tagDe(i), material: nomeDe(i) });
  });
}
function estInventarioComCadastros() {
  const trb = typeof vcPlanejadoTrbPorTag === 'function' ? vcPlanejadoTrbPorTag() : new Map();
  const inv = (EP?.inventario || []).map(i => (trb.has(i.tag) ? { ...i, planejado: (Number(i.planejado) || 0) + trb.get(i.tag), planejado_trb: trb.get(i.tag) } : i));
  const vistos = new Set(inv.map(i => matChaveTag(i.tag)));
  fixadoresCadastrados().forEach(m => {
    const tag = String(m.codigo).trim();
    if (vistos.has(matChaveTag(tag))) return;
    inv.push({ tag, material: m.material || tag, produto: matCadastroProduto(m), planejado: Number(m.saldo_inicial || 0) || 0,
      estoque_virtual_base: 0, estoque_fisico: 0, consumo_virtual: 0, consumo_fisico: 0, estoque_virtual_atual: 0, dif_estoque: 0,
      perda_real: 0, taxa_perda: 0, acuracidade: 1, status: 'CONFORME', acao: 'OK', obs: '', origem_cadastro: 'manual' });
    vistos.add(matChaveTag(tag));
  });
  return inventarioSoFixadores(inv, i => i.tag, i => i.produto || i.material);   // Inventário = só fixadores
}

function renderEstMateriais() {
  if (!EP || !M) return;
  const regras = regrasBaixa(renderEstMateriais);
  frentesMontagem(renderEstMateriais);   // o consumo de fechamento e marquise vem do mapa do IFC
  const cvMapa = regras ? consumoVirtualPorTag(regras) : new Map();
  const consumidoDe = m => cvMapa.has(m.tag) ? cvMapa.get(m.tag).cv : m.consumido;
  const posBaixaDe = m => cvMapa.has(m.tag) ? m.chegou - cvMapa.get(m.tag).cv : m.estoque_pos_baixa;
  const itens = estMateriaisComCadastros();
  const f = _filtroMat(), fe = _filtroMatEtapa(), fs = _filtroMatStatus();
  const fl = _filtroMatLocal(), ft = _filtroMatTipo();
  const vis = itens.filter(m => {
    if (f && !m.tag.toUpperCase().includes(f) && !(m.produto || '').toUpperCase().includes(f)
      && !(m.etapa || '').toUpperCase().includes(f) && !(m.local || '').toUpperCase().includes(f)) return false;
    if (fl && (m.local || '') !== fl) return false;
    if (ft === 'SO_FIXADOR' && !ehFixador(m)) return false;
    if (ft === 'SEM_FIXADOR' && ehFixador(m)) return false;
    if (fe && m.etapa !== fe) return false;
    if (fs && m.status_logistico !== fs) return false;
    return true;
  });
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const totPlan = soma0(itens, m => m.planejado);
  const totCheg = soma0(itens, m => m.chegou);
  const atend = totPlan ? Math.round(100 * totCheg / totPlan) : 0;
  const criticos = itens.filter(m => m.status_logistico === 'Crítico').length;
  const parciais = itens.filter(m => m.status_logistico === 'Recebimento Parcial').length;
  $('#estMatTiles').innerHTML =
    tile('Itens', itens.length, `${vis.length} visíveis no filtro`, 'var(--fg)') +
    tile('Fixadores', itens.filter(ehFixador).length, `${itens.length - itens.filter(ehFixador).length} itens de estrutura`, 'var(--fg3)') +
    tile('Atendimento geral', atend + '%', `${nf(totCheg)} de ${nf(totPlan)} planejados`, 'var(--acento)') +
    tile('Críticos', criticos, 'nenhuma peça chegou', 'var(--vermelho)') +
    tile('Recebimento parcial', parciais, 'falta enviar', 'var(--amarelo)');

  const locais = [...new Set(itens.map(m => m.local).filter(Boolean))].sort();
  const selL = $('#estMatLocal');
  if (selL && selL.options.length <= 1) locais.forEach(l => { const o = document.createElement('option'); o.value = l; o.textContent = l; selL.appendChild(o); });
  const etapas = [...new Set(itens.map(m => m.etapa).filter(Boolean))].sort();
  const selE = $('#estMatEtapa');
  if (selE && selE.options.length <= 1) etapas.forEach(e => { const o = document.createElement('option'); o.value = e; o.textContent = e; selE.appendChild(o); });
  const statuses = [...new Set(itens.map(m => m.status_logistico).filter(Boolean))].sort();
  const selS = $('#estMatStatus');
  if (selS && selS.options.length <= 1) statuses.forEach(s => { const o = document.createElement('option'); o.value = s; o.textContent = s; selS.appendChild(o); });

  const farolSt = s => {
    if (s === 'Atendido' || s === 'Excedente') return 'verde';
    if (s === 'Recebimento Parcial') return 'amarelo';
    if (s === 'Crítico') return 'vermelho';
    return 'pendente';
  };
  const podeLote = matPodeEditar();
  const visTags = vis.map(m => m.tag), nSelVis = visTags.filter(t => MAT_SEL.has(t)).length;
  $('#tabEstMat').innerHTML = `<thead><tr>${podeLote ? `<th class="mat-ck"><input type="checkbox" id="matSelTodos" title="Selecionar (ou limpar) todos os itens que aparecem na lista" aria-label="Selecionar todos os itens da lista" ${vis.length && nSelVis === vis.length ? 'checked' : ''}></th>` : ''}<th>TAG</th><th>Nome</th><th>Produto</th><th>Tipo</th><th>Local</th><th>Etapa</th><th class="n">Planejado</th><th class="n">Chegou</th><th class="n">Consumido</th><th class="n">Est. Pós-Baixa</th><th class="n">Atendimento</th><th>Status</th><th>Prioridade</th><th>Ações</th></tr></thead><tbody>` +
    (vis.length ? vis.map(m => {
      const acoes = `<button class="link" data-mat-edit="${esc(m.tag)}">Editar</button> <button type="button" class="link" data-rs-item="${esc(m.tag)}" title="Gerar relatório apenas desta TAG">Relatório deste item</button>`;
      const tagBtn = `<button type="button" class="link mat-tag" data-mat-edit="${esc(m.tag)}" title="Clique para editar este item (tipo, nome, local, etapa, planejado)"><b>${esc(m.tag)}</b></button>`;
      return `<tr class="${MAT_SEL.has(m.tag) ? 'mat-sel' : ''}">
      ${podeLote ? `<td class="mat-ck"><input type="checkbox" data-mat-sel="${esc(m.tag)}" aria-label="Selecionar ${esc(m.tag)}" ${MAT_SEL.has(m.tag) ? 'checked' : ''}></td>` : ''}<td>${tagBtn}</td><td>${esc(m.material)}</td><td>${esc(m.produto)}</td><td>${esc(m.tipo_material || '—')}</td>
      <td>${esc(m.local || '—')}</td><td>${esc(m.etapa)}</td>
      <td class="n">${nf(m.planejado)}${m.planejado_estr ? `<br><span class="nota" title="Planejado = o MAIOR entre o cadastro (${nf(m.planejado_cad ?? m.planejado)}), a lista de partes por conjunto (${nf(m.planejado_lista)}) e o IFC (${nf(m.planejado_ifc)})">${esc(m.planejado_estr)}</span>` : m.planejado_proj != null ? `<br><span class="nota" title="Planejado = o MAIOR entre o cadastro (${nf(m.planejado_cad)}), a lista de fixadores (${nf(m.planejado_lista)}) e o IFC (${nf(m.planejado_ifc)})">lista ${nf(m.planejado_lista)} · IFC ${nf(m.planejado_ifc)}${m.planejado_cad > m.planejado_proj ? ' · cadastro maior' : ''}</span>` : m.planejado_trb ? `<br><span class="nota" title="Quantidade do projeto (modelos TRB: ${esc((m.trb_itens || []).join(', '))}) somada ao planejado do cadastro">cadastro ${nf(m.planejado_cad)} + projeto ${nf(m.planejado_trb)}</span>` : ''}</td><td class="n">${nf(m.chegou)}</td><td class="n">${nf(consumidoDe(m))}</td>
      <td class="n ${posBaixaDe(m) < 0 ? 'valor-neg' : ''}">${nf(posBaixaDe(m))}</td>
      <td class="n">${m.atendimento != null ? nf(m.atendimento * 100, 1) + '%' : '—'}</td>
      <td><span class="farol f-${farolSt(m.status_logistico)}">${esc(m.status_logistico || '—')}</span></td>
      <td>${esc(m.prioridade || '')}</td><td>${acoes}</td></tr>`;
    }).join('')
    : `<tr><td colspan="${podeLote ? 15 : 14}" class="vazio">Nenhum item encontrado.</td></tr>`) + '</tbody>';
  const ckTodos = $('#matSelTodos');
  if (ckTodos) ckTodos.indeterminate = nSelVis > 0 && nSelVis < vis.length;
  matBarraLote(itens);
}

// ---- seleção em lote na aba Materiais: caixa em cada linha + ações para os selecionados (mudar local, mudar tipo, excluir)
const MAT_SEL = new Set();
const matPodeEditar = () => !document.body.classList.contains('somente-leitura');
function matBarraLote(itens) {
  const sec = $('#aba-estmat');
  if (!sec) return;
  let el = $('#matLote');
  if (!el) { el = document.createElement('div'); el.id = 'matLote'; const bl = sec.querySelector('.bloco'); sec.insertBefore(el, bl); }
  const existentes = new Set(itens.map(m => m.tag));
  [...MAT_SEL].forEach(t => { if (!existentes.has(t)) MAT_SEL.delete(t); });   // item que sumiu (excluído em outra tela) sai da seleção
  if (!MAT_SEL.size || !matPodeEditar()) { el.hidden = true; el.innerHTML = ''; return; }
  const n = MAT_SEL.size, fora = [...MAT_SEL].filter(t => !matFiltroPassa(itens.find(m => m.tag === t))).length;
  el.hidden = false;
  el.className = 'mat-lote';
  el.innerHTML = `<b>${nf(n, 0)} item(ns) selecionado(s)</b>${fora ? ` <span class="nota">(${nf(fora, 0)} fora do filtro atual)</span>` : ''}
    <span class="mat-lote-acoes">
      <button type="button" class="btn" data-mat-lote="local">Mudar local</button>
      <button type="button" class="btn" data-mat-lote="etapa">Mudar etapa</button>
      <button type="button" class="btn" data-mat-lote="tipo">Mudar tipo</button>
      <button type="button" class="btn perigo" data-mat-lote="excluir">Excluir</button>
      <button type="button" class="btn" data-mat-lote="limpar">Limpar seleção</button>
    </span>`;
}
function matFiltroPassa(m) {
  if (!m) return false;
  const f = _filtroMat(), fe = _filtroMatEtapa(), fs = _filtroMatStatus(), fl = _filtroMatLocal(), ft = _filtroMatTipo();
  if (f && !m.tag.toUpperCase().includes(f) && !(m.produto || '').toUpperCase().includes(f) && !(m.etapa || '').toUpperCase().includes(f) && !(m.local || '').toUpperCase().includes(f)) return false;
  if (fl && (m.local || '') !== fl) return false;
  if (ft === 'SO_FIXADOR' && !ehFixador(m)) return false;
  if (ft === 'SEM_FIXADOR' && ehFixador(m)) return false;
  if (fe && m.etapa !== fe) return false;
  if (fs && m.status_logistico !== fs) return false;
  return true;
}
const matTemMovimento = m => (Number(m.chegou) || 0) > 0 || (Number(m.consumido) || 0) > 0;

function matLoteAbrir(acao) {
  if (!matPodeEditar() || !MAT_SEL.size) return;
  const itens = estMateriaisComCadastros(), sel = [...MAT_SEL].map(t => itens.find(m => m.tag === t)).filter(Boolean);
  if (!sel.length) return;
  let dlg = $('#dlgMatLote');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgMatLote'; dlg.className = 'dlg-mat-lote';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', ev => { if (ev.target === dlg && !dlg.dataset.rodando) dlg.close(); });
  }
  dlg.dataset.acao = acao; dlg.dataset.rodando = '';
  const lista = sel.slice(0, 8).map(m => esc(m.tag)).join(', ') + (sel.length > 8 ? ` e mais ${nf(sel.length - 8, 0)}` : '');
  let corpo = '', rotBtn = 'Aplicar', perigo = false;
  if (acao === 'local') {
    const locais = [...new Set(itens.map(m => m.local).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    corpo = `<p>Novo local para <b>${nf(sel.length, 0)}</b> item(ns): <span class="nota">${lista}</span></p>
      <label>Local / grupo<input type="text" id="matLoteLocal" list="matLoteLocais" maxlength="120" placeholder="Digite ou escolha um local já existente" autocomplete="off"></label>
      <datalist id="matLoteLocais">${locais.map(l => `<option value="${esc(l)}">`).join('')}</datalist>`;
    rotBtn = 'Mudar local';
  } else if (acao === 'etapa') {
    const etapas = [...new Set(itens.map(m => m.etapa).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    corpo = `<p>Nova etapa para <b>${nf(sel.length, 0)}</b> item(ns): <span class="nota">${lista}</span></p>
      <label>Etapa<input type="text" id="matLoteEtapa" list="matLoteEtapas" maxlength="120" placeholder="Digite ou escolha uma etapa já existente" autocomplete="off"></label>
      <datalist id="matLoteEtapas">${etapas.map(l => `<option value="${esc(l)}">`).join('')}</datalist>`;
    rotBtn = 'Mudar etapa';
  } else if (acao === 'tipo') {
    const tipos = [...new Set(['ESTRUTURA', 'FIXADOR', 'CONSUMO', 'OUTROS', ...itens.map(m => String(m.tipo_material || '').toUpperCase()).filter(Boolean)])];
    corpo = `<p>Novo tipo para <b>${nf(sel.length, 0)}</b> item(ns): <span class="nota">${lista}</span></p>
      <label>Tipo de material<select id="matLoteTipo">${tipos.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label>
      <p class="nota">Trocar entre fixador e carga leva o item para as remessas, o consumo físico e o inventário do tipo novo. Itens que já receberam quantidade numa remessa do outro tipo são recusados pelo sistema e listados no fim.</p>`;
    rotBtn = 'Mudar tipo';
  } else if (acao === 'excluir') {
    const comMov = sel.filter(matTemMovimento);
    corpo = `<p>Excluir <b>${nf(sel.length, 0)}</b> item(ns) da lista de materiais (e do cadastro, quando existir): <span class="nota">${lista}</span></p>
      <p><b class="perigo-txt">Não há como desfazer.</b> O item some das abas Materiais, Remessas, Consumo físico e Inventário.</p>
      ${comMov.length ? `<p class="aviso">${nf(comMov.length, 0)} item(ns) já têm <b>recebimento ou consumo lançado</b> (${comMov.slice(0, 5).map(m => esc(m.tag)).join(', ')}${comMov.length > 5 ? '…' : ''}). Por segurança eles <b>não são excluídos</b>, a menos que você marque a caixa abaixo.</p>
      <label class="mat-lote-forcar"><input type="checkbox" id="matLoteForcar"> Excluir também os itens que já têm recebimento ou consumo lançado</label>` : ''}`;
    rotBtn = `Excluir ${nf(sel.length, 0)} item(ns)`; perigo = true;
  }
  dlg.innerHTML = `<form method="dialog" id="matLoteForm"><div class="bloco-cab"><h2>${acao === 'local' ? 'Mudar local' : acao === 'etapa' ? 'Mudar etapa' : acao === 'tipo' ? 'Mudar tipo' : 'Excluir itens selecionados'}</h2><button type="button" class="btn-icone" data-mat-lote-fechar aria-label="Fechar">×</button></div>
    <div class="mat-lote-corpo">${corpo}</div><p class="nota" id="matLoteProg" hidden></p>
    <div class="acoes"><span class="espaco"></span><button type="button" class="btn" data-mat-lote-fechar>Cancelar</button>
    <button type="button" class="btn ${perigo ? 'perigo' : 'primario'}" id="matLoteAplicar">${rotBtn}</button></div></form>`;
  dlg.showModal();
  (dlg.querySelector('#matLoteLocal') || dlg.querySelector('#matLoteEtapa') || dlg.querySelector('#matLoteTipo') || dlg.querySelector('#matLoteAplicar'))?.focus();
}

async function matLoteAplicar() {
  const dlg = $('#dlgMatLote'), btn = $('#matLoteAplicar'), prog = $('#matLoteProg');
  if (!dlg || dlg.dataset.rodando) return;
  const acao = dlg.dataset.acao, itens = estMateriaisComCadastros();
  const sel = [...MAT_SEL].map(t => itens.find(m => m.tag === t)).filter(Boolean);
  let campos = null, alvo = sel, forcar = false;
  if (acao === 'local') {
    const v = ($('#matLoteLocal')?.value || '').trim();
    if (!v) { toast('Informe o novo local.', true); return; }
    campos = { local: v };
  } else if (acao === 'etapa') {
    const v = ($('#matLoteEtapa')?.value || '').trim();
    if (!v) { toast('Informe a nova etapa.', true); return; }
    campos = { etapa: v };
  } else if (acao === 'tipo') {
    campos = { tipo_material: $('#matLoteTipo').value };
  } else if (acao === 'excluir') {
    if (!btn.dataset.confirmar) { btn.dataset.confirmar = '1'; btn.textContent = 'Confirmar exclusão'; return; }
    forcar = !!$('#matLoteForcar')?.checked;
    alvo = forcar ? sel : sel.filter(m => !matTemMovimento(m));
    if (!alvo.length) { dlg.close(); toast('Nenhum item foi excluído: todos os selecionados já têm recebimento ou consumo lançado.', true, 6000); return; }
  }
  if (!alvo.length) { dlg.close(); return; }
  dlg.dataset.rodando = '1'; btn.disabled = true;
  prog.hidden = false;
  const falhas = [], feitos = [];
  salvando = true;
  try {
    for (let i = 0; i < alvo.length; i++) {
      const m = alvo[i];
      prog.textContent = `Processando ${i + 1} de ${alvo.length} — ${m.tag}…`;
      try {
        if (acao === 'excluir') await postarBruto(API + 'estoque-planilha/material', { tag: m.tag, excluir: true, forcar });
        else await postarBruto(API + 'estoque-planilha/material', { tag: m.tag, campos });
        feitos.push(m.tag);
      } catch (err) { falhas.push(`${m.tag}: ${err.message}`); }
    }
  } finally { salvando = false; dlg.dataset.rodando = ''; }
  feitos.forEach(t => MAT_SEL.delete(t));
  dlg.close();
  try { await carregar(); } catch (e) { /* a tela é atualizada na próxima leitura */ }
  const verbo = acao === 'local' ? 'com o local alterado' : acao === 'etapa' ? 'com a etapa alterada' : acao === 'tipo' ? 'com o tipo alterado' : 'excluído(s)';
  toast(`${nf(feitos.length, 0)} item(ns) ${verbo}.${falhas.length ? ` ${falhas.length} não foi(ram) alterado(s): ${falhas.slice(0, 3).join(' · ')}${falhas.length > 3 ? '…' : ''}` : ''}`, !!falhas.length && !feitos.length, falhas.length ? 9000 : undefined);
  if (falhas.length) console.warn('Ação em lote nos materiais — falhas:', falhas);
}

// ---- editar um item da aba Materiais (clicar na TAG): abre o mesmo pop-up do cadastro, já preenchido
function matAbrirEdicao(tag) {
  if (document.body.classList.contains('somente-leitura')) return;
  const m = estMateriaisComCadastros().find(x => x.tag === tag);
  if (!m) return;
  const cad = (T.materiais || []).find(x => matChaveTag(x.codigo) === matChaveTag(tag));
  const planBase = m.planejado_trb ? m.planejado_cad : m.planejado;   // o que vem do projeto (TRB) é somado à parte e não se edita aqui
  abrirDialogo('materiais_edit', cad ? cad.linha : null, {
    ...(cad || {}), codigo: m.tag, material: m.material || '', produto: m.produto || '', tipo_material: (m.tipo_material || 'ESTRUTURA').toUpperCase(),
    local: m.local || '', etapa: m.etapa || '', saldo_inicial: planBase || '',
  });
}

// Remessa de CARGA (estrutura) e remessa de FIXADOR são separadas: cada uma tem o seu tipo (EP.remessas.tipos[nome]);
// remessa antiga sem tipo é deduzida pelos itens que recebeu (só fixadores = FIXADOR, só carga = CARGA, os dois = MISTA, aparece nas duas telas).
let remTipoSel = 'CARGA';
try { if (localStorage.getItem('remTipoSel') === 'FIXADOR') remTipoSel = 'FIXADOR'; } catch (e) { /* sem armazenamento */ }
function remTagsFixador() {
  const s = new Set();
  estMateriaisComCadastros().forEach(m => { if (m.tipo_editado ? ehFixador(m) : (ehFixador(m) || ehFixadorCadastro({ tipo_material: m.tipo_material, codigo: m.tag, material: m.material }))) s.add(m.tag); });
  return s;
}
function remTipoDe(rem, nome, fix) {
  const t = (rem.tipos || {})[nome];
  if (t === 'CARGA' || t === 'FIXADOR') return t;
  let f = 0, c = 0;
  (rem.itens || []).forEach(i => { if ((i.qtd_por_remessa || {})[nome]) (fix.has(i.tag) ? f++ : c++); });
  return f && c ? 'MISTA' : f ? 'FIXADOR' : 'CARGA';
}
// seleção de itens na aba Remessas: só para o relatório "remessas dos itens selecionados" (vale também para quem só consulta)
const REM_SEL = new Set();
function remBarraSel(rem, vis) {
  const sec = $('#aba-estrem');
  if (!sec) return;
  let el = $('#remSelBarra');
  if (!el) { el = document.createElement('div'); el.id = 'remSelBarra'; sec.insertBefore(el, sec.querySelector('.bloco')); }
  const existentes = new Set((rem.itens || []).map(m => m.tag));
  [...REM_SEL].forEach(t => { if (!existentes.has(t)) REM_SEL.delete(t); });   // item que sumiu sai da seleção
  if (!REM_SEL.size) { el.hidden = true; el.innerHTML = ''; return; }
  const visSet = new Set(vis.map(m => m.tag)), fora = [...REM_SEL].filter(t => !visSet.has(t)).length;
  el.hidden = false;
  el.className = 'mat-lote rem-sel-barra';
  el.innerHTML = `<b>${nf(REM_SEL.size, 0)} item(ns) selecionado(s)</b>${fora ? ` <span class="nota">(${nf(fora, 0)} fora da lista atual: outro filtro ou outro tipo de remessa)</span>` : ''}
    <span class="mat-lote-acoes">
      <button type="button" class="btn primario" data-rs-itens="1" title="Relatório com as remessas em que cada item selecionado chegou: quantidades, datas e prazos">Relatório de remessas dos selecionados</button>
      <button type="button" class="btn" data-rem-sel-limpar="1">Limpar seleção</button>
    </span>`;
}
function renderEstRemessas() {
  if (!EP) return;
  const rem = estRemessasComCadastros();
  { const sr = subsVisiveis('estrem', [['carga', ''], ['fixador', '']]); if (!sr.some(([k]) => k.toUpperCase() === remTipoSel)) remTipoSel = sr[0][0].toUpperCase(); }   // tipo ocultado pelo administrador: usa o outro
  const bnc = $('#btnNovaRemessaCarga'), bnf = $('#btnNovaRemessaFixador'); if (bnc) bnc.hidden = subOculta('estrem', 'carga'); if (bnf) bnf.hidden = subOculta('estrem', 'fixador');
  const fix = remTagsFixador(), tipo = remTipoSel, ehFix = tipo === 'FIXADOR';
  const edTipo = estEdit.rem?.tipo;
  const cols = rem.colunas.filter(c => { const t = remTipoDe(rem, c, fix); return t === tipo || t === 'MISTA'; });
  const f = ($('#estRemFiltro')?.value || '').toUpperCase();
  const vis = rem.itens.filter(m => {
    if (fix.has(m.tag) !== ehFix) return false;
    if (f && !m.tag.toUpperCase().includes(f) && !(m.produto || '').toUpperCase().includes(f)) return false;
    return true;
  });
  const segR = $('#segRemTipo');
  if (segR) segR.innerHTML = subsVisiveis('estrem', [['carga', 'Remessas de carga'], ['fixador', 'Remessas de fixador']]).map(([k, r]) => [k.toUpperCase(), r]).map(([k, r]) => `<button type="button" class="${tipo === k ? 'ativa' : ''}" data-rem-tipo="${k}">${r}</button>`).join('');
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const itensTipo = rem.itens.filter(m => fix.has(m.tag) === ehFix);
  const totRec = soma0(itensTipo, m => m.total_recebido);
  $('#estRemTiles').innerHTML =
    tile('Itens', itensTipo.length, `${vis.length} visíveis`, 'var(--fg)') +
    tile(ehFix ? 'Remessas de fixador' : 'Remessas de carga', cols.length, 'colunas de envio', 'var(--acento)') +
    tile('Total recebido', nf(totRec), ehFix ? 'soma das remessas de fixador' : 'soma das remessas de carga', 'var(--verde)');

  const abrev = s => s.length > 18 ? s.slice(0, 16) + '…' : s;
  const dataRemInput = (remessa, campo, rot, valor) => `<label class="rem-data rem-data-edit"><span>${rot}</span><input type="text" value="${esc(valor || '')}" placeholder="dd/mm/aaaa" data-remessa-data="${esc(remessa)}" data-remessa-campo="${esc(campo)}"></label>`;
  const novaDataInput = (campo, rot, valor, prop) => `<label class="rem-data rem-data-edit"><span>${rot}</span><input type="text" class="ed-dat-head" data-ed="rem" data-ed-dat="${esc(prop)}" placeholder="dd/mm/aaaa" value="${esc(valor || '')}"></label>`;
  const ed = estEdit.rem, cxR = $('#tabEstRem').closest('.tabela-rolagem'), sxR = cxR.scrollLeft;
  const nSelVisR = vis.filter(m => REM_SEL.has(m.tag)).length;
  remBarraSel(rem, vis);
  $('#tabEstRem').innerHTML = `<thead><tr><th class="mat-ck"><input type="checkbox" id="remSelTodos" title="Selecionar (ou limpar) todos os itens que aparecem na lista, para o relatório de remessas" aria-label="Selecionar todos os itens da lista" ${vis.length && nSelVisR === vis.length ? 'checked' : ''}></th><th>TAG</th><th>Material</th><th>Produto</th><th>Etapa</th>` +
    (!ed ? cols.map(c => {
      const dt = (rem.datas || {})[c] || {};
      const dicas = [dt.prevista_chegada && `prevista ${dt.prevista_chegada}`,
        dt.emissao_nota && `nota ${dt.emissao_nota}`,
        dt.chegada_obra && `chegada ${dt.chegada_obra}`].filter(Boolean).join(' · ');
      return `<th class="n rem-head" title="${esc(c)}${dicas ? ' — ' + esc(dicas) : ''}">`
        + dataRemInput(c, 'prevista_chegada', 'Prev.', dt.prevista_chegada)
        + dataRemInput(c, 'emissao_nota', 'NF', dt.emissao_nota)
        + dataRemInput(c, 'chegada_obra', 'Obra', dt.chegada_obra)
        + `<div class="rem-numero">${esc(c)}</div><button type="button" class="link" data-rem-editar="${esc(c)}">Editar remessa</button></th>`;
    }).join('') : '') +
    (ed ? `<th class="n col-nova rem-head">`
      + novaDataInput('prevista_chegada', 'Prev.', ed.prevista, 'prevista')
      + novaDataInput('emissao_nota', 'NF', ed.emissaoNf, 'emissaoNf')
      + novaDataInput('chegada_obra', 'Obra', ed.chegadaObra, 'chegadaObra')
      + `<input class="ed-cab" data-ed="rem" placeholder="Nº da remessa de ${ehFix ? 'fixador' : 'carga'}" value="${esc(ed.nome)}" aria-label="Nº da remessa"></th>` : '') +
    `<th class="n">Total</th></tr></thead><tbody>` +
    (vis.length ? vis.map(m => `<tr class="${REM_SEL.has(m.tag) ? 'mat-sel' : ''}"><td class="mat-ck"><input type="checkbox" data-rem-sel="${esc(m.tag)}" aria-label="Selecionar ${esc(m.tag)}" ${REM_SEL.has(m.tag) ? 'checked' : ''}></td><td><b>${esc(m.tag)}</b><br><button type="button" class="link" data-rs-item="${esc(m.tag)}" title="Gerar relatório apenas desta TAG">Relatório deste item</button></td><td>${esc(m.material)}</td><td>${esc(m.produto)}</td><td>${esc(m.etapa)}</td>` +
      (!ed ? cols.map(c => { const q = m.qtd_por_remessa[c]; return `<td class="n">${q ? nf(q) : ''}</td>`; }).join('') : '') +
      (ed ? `<td class="col-nova"><input class="ed-in" data-ed="rem" data-tag="${esc(m.tag)}" data-col="q" inputmode="decimal" value="${esc(ed.val.get(m.tag) ?? '')}" aria-label="${esc(m.tag)}"></td>` : '') +
      `<td class="n"><b>${nf(m.total_recebido)}</b></td></tr>`).join('')
    : `<tr><td colspan="${5 + (ed ? 1 : cols.length) + 1}" class="vazio">Nenhum item encontrado.</td></tr>`) + '</tbody>';
  cxR.scrollLeft = sxR;   // redesenhar (filtro, digitação) não pode voltar a tabela para o início
  edBarra('rem');
}

// ---- edição direta na tabela: "+ Nova remessa" / "+ Registrar consumo" abrem uma coluna nova para digitar
const estEdit = { rem: null, cons: null };   // { nome, val: Map } enquanto a coluna nova está aberta
const ED = {
  rem: { tabela: '#tabEstRem', barra: '#estRemEd', rotulo: 'remessa', endpoint: 'estoque-planilha/remessa', campo: 'remessa', render: () => renderEstRemessas() },
  cons: { tabela: '#tabEstCons', barra: '#estConsEd', rotulo: 'semana', endpoint: 'estoque-planilha/consumo', campo: 'semana', render: () => renderEstConsumo() },
};
const edNum = v => Number(String(v).trim().replace(/\./g, '').replace(',', '.'));
function edItens(k) {
  const ed = estEdit[k], itens = [];
  let erro = null;
  ed.val.forEach((v, chave) => {
    if (!String(v).trim()) return;
    const [tag, emp] = chave.split('|'), q = edNum(v);
    if (!Number.isFinite(q) || q < 0 || (q === 0 && !(k === 'rem' && ed.substituir))) erro ||= `${tag}${emp ? ' (' + emp + ')' : ''}: quantidade inválida.`;
    else itens.push({ tag, empresa: emp || undefined, quantidade: q });
  });
  return { itens, erro };
}
function edBarra(k) {
  const box = $(ED[k].barra), ed = estEdit[k];
  if (!box) return;
  box.hidden = !ed;
  if (!ed) { box.innerHTML = ''; return; }
  const { itens } = edItens(k), tot = itens.reduce((s, i) => s + i.quantidade, 0);
  const resumo = !itens.length ? 'Digite as quantidades na coluna nova' : k === 'cons'
    ? `${itens.length} lançamento(s) · ` + relConsEmpresas().map(e => `${e} ${nf(itens.filter(i => i.empresa === e).reduce((s, i) => s + i.quantidade, 0))}`).join(' · ')
    : `${itens.length} item(ns) · total ${nf(tot)}`;
  if (!box.dataset.pronto) {
    box.dataset.pronto = '1';
    const datasHtml = k === 'rem'
      ? `<span class="ed-datas"><label>Prev. chegada<input class="ed-dat" data-ed="${k}" data-ed-dat="prevista" placeholder="dd/mm/aaaa" value="${esc(ed.prevista)}"></label>`
        + `<label>Emissão NF<input class="ed-dat" data-ed="${k}" data-ed-dat="emissaoNf" placeholder="dd/mm/aaaa" value="${esc(ed.emissaoNf)}"></label>`
        + `<label>Chegada obra<input class="ed-dat" data-ed="${k}" data-ed-dat="chegadaObra" placeholder="dd/mm/aaaa" value="${esc(ed.chegadaObra)}"></label></span>` : '';
    const tipoTxt = k === 'rem' ? (ed.tipo === 'FIXADOR' ? ' de fixador' : ' de carga') : '';
    box.innerHTML = `<span><b>${k === 'rem' ? (ed.substituir ? 'Editar remessa' : 'Nova remessa') + tipoTxt : 'Novo consumo'}:</b> ${k === 'rem' && ed.substituir ? 'ajuste quantidades, nome e datas; quantidade 0 remove o item desta remessa ao salvar.' : 'preencha a coluna no fim da tabela e escreva o ' + (k === 'rem' ? 'nº da remessa' : 'período da semana') + ' no cabeçalho.'}</span>`
      + datasHtml
      + (k === 'cons' ? `<span class="ed-datas"><label>Período do consumo — de<input type="date" class="ed-dat" data-ed="cons" data-ed-dat="periodoIni" value="${esc(ed.periodoIni || '')}"></label><label>até<input type="date" class="ed-dat" data-ed="cons" data-ed-dat="periodoFim" value="${esc(ed.periodoFim || '')}"></label></span>` : '')
      + `<span class="ed-resumo"></span><span class="espaco"></span>`
      + (k === 'rem' && ed.substituir ? `<button type="button" class="btn perigo" data-ed-excluir="rem" title="Apaga esta remessa: as quantidades, as datas e a coluna">Excluir remessa</button>` : '')
      + `<button type="button" class="btn" data-ed-cancelar="${k}">Cancelar</button>`
      + `<button type="button" class="btn primario btn-salvar-destino" data-ed-salvar="${k}">Salvar</button>`;
  }
  box.querySelector('.ed-resumo').textContent = resumo;
}
function edAbrir(k, tipo) {
  if (!EP) return;
  if (k === 'rem' && estEdit.rem && tipo && estEdit.rem.tipo !== tipo) { toast('Salve ou cancele a remessa que está aberta antes de abrir outra.', true); return; }
  if (k === 'rem') { remTipoSel = tipo || remTipoSel; try { localStorage.setItem('remTipoSel', remTipoSel); } catch (e) { /* sem armazenamento */ } }
  if (!estEdit[k]) estEdit[k] = k === 'rem'
    ? { nome: '', val: new Map(), prevista: '', emissaoNf: '', chegadaObra: '', original: '', substituir: false, tipo: remTipoSel }
    : { nome: '', val: new Map(), periodoIni: '', periodoFim: '' };
  $(ED[k].barra).dataset.pronto = '';
  ED[k].render();
  const cab = $(ED[k].tabela).querySelector('.ed-cab');
  const cx = $(ED[k].tabela).closest('.tabela-rolagem');
  cx.scrollLeft = cx.scrollWidth;   // mostra as últimas colunas, com a nova à direita
  if (cab) cab.focus({ preventScroll: true });
  agendarScrollTopo();
}
function edAbrirRemessaExistente(nome) {
  if (!EP || !nome) return;
  const rem = estRemessasComCadastros();
  const dt = (rem.datas || {})[nome] || {};
  const ed = estEdit.rem = { nome, val: new Map(), prevista: dt.prevista_chegada || '', emissaoNf: dt.emissao_nota || '', chegadaObra: dt.chegada_obra || '', original: nome, substituir: true, tipo: remTipoSel };
  const fixEd = remTagsFixador();
  (rem.itens || []).forEach(i => {
    if (fixEd.has(i.tag) !== (remTipoSel === 'FIXADOR')) return;   // a edição mexe só nos itens do tipo da tela
    const v = (i.qtd_por_remessa || {})[nome];
    if (v != null && v !== '') ed.val.set(i.tag, String(v).replace('.', ','));
  });
  $('#estRemEd').dataset.pronto = '';
  renderEstRemessas();
  const cx = $('#tabEstRem').closest('.tabela-rolagem');
  cx.scrollLeft = cx.scrollWidth;
  setTimeout(() => $('#tabEstRem .ed-cab')?.focus({ preventScroll: true }), 0);
  agendarScrollTopo();
}
function edFechar(k) { estEdit[k] = null; $(ED[k].barra).dataset.pronto = ''; ED[k].render(); }
async function edSalvar(k) {
  const ed = estEdit[k], nome = (ed?.nome || '').trim();
  if (!nome) { toast(`Escreva ${k === 'rem' ? 'o nº da remessa' : 'a semana'} no cabeçalho da coluna nova.`, true); $(ED[k].tabela).querySelector('.ed-cab')?.focus(); return; }
  const { itens, erro } = edItens(k);
  if (erro) { toast(erro, true); return; }
  if (!itens.length) { toast('Digite ao menos uma quantidade.', true); return; }
  if (k === 'cons') {
    if (!ehISO(ed.periodoIni)) { toast('Informe a data inicial do período do consumo.', true); $(ED[k].barra).querySelector('[data-ed-dat="periodoIni"]')?.focus(); return; }
    if (ed.periodoFim && ed.periodoFim < ed.periodoIni) { toast('O fim do período não pode ser anterior ao início.', true); return; }
  }
  const b = document.querySelector(`[data-ed-salvar="${k}"]`); b.disabled = true;
  try {
    const corpo = { [ED[k].campo]: nome, itens };
    if (k === 'rem') corpo.tipo = ed.tipo || remTipoSel;
    if (k === 'cons') { corpo.periodo_ini = ed.periodoIni; corpo.periodo_fim = ed.periodoFim || ed.periodoIni; }
    if (k === 'rem') {
      if (ed.substituir) { corpo.substituir = true; corpo.original_remessa = ed.original || nome; }
      if (ed.prevista || ed.emissaoNf || ed.chegadaObra || ed.substituir) corpo.datas = { prevista_chegada: ed.prevista, emissao_nota: ed.emissaoNf, chegada_obra: ed.chegadaObra };
    }
    const r = await postar(API + ED[k].endpoint, corpo);
    const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(x => x.ok ? x.json() : null);
    if (j) EP = j;
    estEdit[k] = null; $(ED[k].barra).dataset.pronto = '';
    renderEstoquePlanilha();
    toast(`${r.salvos ?? itens.length} lançamento(s) salvos ${ONDE}`);
  } catch (err) { toast(err.message, true); b.disabled = false; }
}
// Excluir a remessa que está em edição (dois cliques); recalcula o que chegou de cada item
async function edExcluirRemessa(b) {
  const ed = estEdit.rem;
  if (!ed || !ed.substituir) return;
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = 'Confirmar: excluir a remessa ' + (ed.original || ed.nome); return; }
  b.disabled = true;
  try {
    await postar(API + 'estoque-planilha/remessa', { remessa: ed.original || ed.nome, original_remessa: ed.original || ed.nome, tipo: ed.tipo || remTipoSel, excluir: true });
    const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(x => x.ok ? x.json() : null);
    if (j) EP = j;
    const nome = ed.original || ed.nome;
    estEdit.rem = null; $('#estRemEd').dataset.pronto = '';
    renderEstoquePlanilha();
    if (abaAtual === 'impactos') renderImpactos();
    toast(`Remessa ${nome} excluída ${ONDE}`);
  } catch (err) { toast(err.message || 'Não foi possível excluir a remessa.', true); b.disabled = false; b.dataset.confirmar = ''; b.textContent = 'Excluir remessa'; }
}
async function salvarDataRemessa(inp) {
  const remessa = inp.dataset.remessaData, campo = inp.dataset.remessaCampo;
  if (!remessa || !campo) return;
  const dt = ((EP?.remessas?.datas || {})[remessa] || {});
  const datas = { prevista_chegada: dt.prevista_chegada || '', emissao_nota: dt.emissao_nota || '', chegada_obra: dt.chegada_obra || '' };
  datas[campo] = inp.value.trim();
  inp.disabled = true;
  try {
    await postar(API + 'estoque-planilha/remessa-datas', { remessa, datas });
    const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(x => x.ok ? x.json() : null);
    if (j) EP = j;
    renderEstRemessas();
    if (abaAtual === 'impactos') renderImpactos();
    toast('Datas da remessa atualizadas');
  } catch (err) { toast(err.message || 'Erro ao salvar datas da remessa.', true); inp.disabled = false; }
}
function ligarEdicaoEstoque() {
  const secs = [$('#aba-estrem'), $('#aba-estcons')];
  const sec = { addEventListener: (ev, fn) => secs.forEach(s => s.addEventListener(ev, fn)) };
  $('#aba-estmat')?.addEventListener('click', ev => { const t = ev.target.closest('[data-mat-edit]'); if (t) matAbrirEdicao(t.dataset.matEdit); const b = ev.target.closest('[data-mat-lote]'); if (b) { if (b.dataset.matLote === 'limpar') { MAT_SEL.clear(); renderEstMateriais(); } else matLoteAbrir(b.dataset.matLote); } });
  $('#aba-estmat')?.addEventListener('change', ev => {
    const c = ev.target.closest('[data-mat-sel]');
    if (c) { c.checked ? MAT_SEL.add(c.dataset.matSel) : MAT_SEL.delete(c.dataset.matSel); renderEstMateriais(); return; }
    if (ev.target.id === 'matSelTodos') {   // marca ou limpa todos os itens que aparecem na lista (respeita os filtros)
      const vis = estMateriaisComCadastros().filter(matFiltroPassa).map(m => m.tag);
      vis.forEach(t => ev.target.checked ? MAT_SEL.add(t) : MAT_SEL.delete(t));
      renderEstMateriais();
    }
  });
  document.addEventListener('click', ev => {
    if (ev.target.closest && ev.target.closest('[data-mat-lote-fechar]')) { const d = $('#dlgMatLote'); if (d && !d.dataset.rodando) d.close(); }
    else if (ev.target.id === 'matLoteAplicar') matLoteAplicar();
  });
  $('#aba-estrem')?.addEventListener('change', ev => {
    const c = ev.target.closest && ev.target.closest('[data-rem-sel]');
    if (c) { c.checked ? REM_SEL.add(c.dataset.remSel) : REM_SEL.delete(c.dataset.remSel); renderEstRemessas(); return; }
    if (ev.target.id === 'remSelTodos') {   // marca ou limpa os itens que aparecem na lista (filtro e tipo de remessa da tela)
      const fixS = remTagsFixador(), ehF = remTipoSel === 'FIXADOR', f = ($('#estRemFiltro')?.value || '').toUpperCase();
      estRemessasComCadastros().itens.filter(m => fixS.has(m.tag) === ehF && (!f || m.tag.toUpperCase().includes(f) || (m.produto || '').toUpperCase().includes(f)))
        .forEach(m => ev.target.checked ? REM_SEL.add(m.tag) : REM_SEL.delete(m.tag));
      renderEstRemessas();
    }
  });
  $('#aba-estrem')?.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('[data-rem-sel-limpar]')) { REM_SEL.clear(); renderEstRemessas(); } });
  $('#btnNovaRemessaCarga').onclick = () => edAbrir('rem', 'CARGA');
  $('#btnNovaRemessaFixador').onclick = () => edAbrir('rem', 'FIXADOR');
  $('#segRemTipo').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-rem-tipo]');
    if (!b || b.dataset.remTipo === remTipoSel) return;
    if (estEdit.rem) { toast('Salve ou cancele a remessa aberta antes de trocar de tipo.', true); return; }
    remTipoSel = b.dataset.remTipo;
    try { localStorage.setItem('remTipoSel', remTipoSel); } catch (e) { /* sem armazenamento */ }
    renderEstRemessas();
  });
  $('#btnNovoConsumo').onclick = () => edAbrir('cons');
  sec.addEventListener('input', ev => {
    const el = ev.target, k = el.dataset.ed;
    if (!k || !estEdit[k]) return;
    if (el.classList.contains('ed-cab')) estEdit[k].nome = el.value;
    else if (el.dataset.edDat) { estEdit[k][el.dataset.edDat] = el.value; }
    else {
      const chave = el.dataset.emp ? `${el.dataset.tag}|${el.dataset.emp}` : el.dataset.tag;
      estEdit[k].val.set(chave, el.value);
      el.classList.toggle('preenchido', !!el.value.trim());
      edBarra(k);
    }
  });
  sec.addEventListener('change', ev => {
    const el = ev.target.closest('[data-remessa-data]');
    if (el) salvarDataRemessa(el);
  });
  sec.addEventListener('keydown', ev => {
    const el = ev.target;
    if (!el.classList?.contains('ed-in') || ev.key !== 'Enter') return;
    ev.preventDefault();   // Enter desce na mesma coluna
    let tr = el.closest('tr').nextElementSibling;
    const seletor = `.ed-in[data-ed="${el.dataset.ed}"]${el.dataset.emp ? `[data-emp="${el.dataset.emp}"]` : ''}`;
    const prox = tr?.querySelector(seletor);
    if (prox) { prox.focus(); prox.select(); }
  });
  sec.addEventListener('click', ev => {
    const cc = ev.target.closest('td[data-cons-tag]');
    if (cc) { ev.preventDefault(); return editarConsumoInline(cc); }
    const er = ev.target.closest('[data-rem-editar]');
    if (er) { ev.preventDefault(); return edAbrirRemessaExistente(er.dataset.remEditar); }
    const x = ev.target.closest('[data-ed-excluir]');
    if (x) return edExcluirRemessa(x);
    const c = ev.target.closest('[data-ed-cancelar]'), s = ev.target.closest('[data-ed-salvar]');
    if (s) return edSalvar(s.dataset.edSalvar);
    if (c) {
      const k = c.dataset.edCancelar;
      if (edItens(k).itens.length && !c.dataset.confirmar) { c.dataset.confirmar = '1'; c.textContent = 'Descartar o que digitei?'; return; }
      edFechar(k);
    }
  });
}

// Célula do consumo físico (TAG x semana x empresa) editável direto na tabela: clique, digite e Enter.
function celulaConsumo(m, s, emp) {
  const d = m.consumo_semanas[s], v = d ? Number(d[emp]) || 0 : 0;
  return `<td class="n editavel" data-cons-tag="${esc(m.tag)}" data-cons-sem="${esc(s)}" data-cons-emp="${emp}" data-cons-val="${v || ''}" title="Clique para editar ${esc(m.tag)} · ${esc(s)} · ${emp}">${d ? nf(d[emp]) : ''}</td>`;
}
function editarConsumoInline(td) {
  if (td.querySelector('input')) return;
  const dados = { tag: td.dataset.consTag, semana: td.dataset.consSem, empresa: td.dataset.consEmp };
  const antes = td.dataset.consVal;
  const inp = document.createElement('input');
  inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = antes ? String(antes).replace('.', ',') : '';
  inp.setAttribute('aria-label', `${dados.tag} ${dados.semana} ${dados.empresa}`);
  inp.style.cssText = 'width:100%;min-width:56px;border:0;background:var(--acento-suave);padding:3px 5px;border-radius:3px;font:inherit;text-align:right;outline:1px solid var(--acento);';
  td.textContent = '';
  td.appendChild(inp);
  inp.focus(); inp.select();
  let feito = false;
  const sair = () => { feito = true; renderEstConsumo(); };
  async function salvar() {
    if (feito) return; feito = true;
    const txt = inp.value.trim(), q = txt === '' ? 0 : edNum(txt);
    if (!(q >= 0)) { toast('Quantidade inválida: use um número maior ou igual a zero.', true); renderEstConsumo(); return; }
    if (q === (Number(antes) || 0)) { renderEstConsumo(); return; }
    try {
      await postar(API + 'estoque-planilha/consumo-celula', { ...dados, quantidade: q });
      const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(x => x.ok ? x.json() : null);
      if (j) EP = j;
      renderEstoquePlanilha();
      toast(`${dados.tag} · ${dados.semana} · ${dados.empresa}: ${nf(q)} ${ONDE}`);
    } catch (err) { toast(err.message || 'Erro ao salvar.', true); renderEstConsumo(); }
  }
  inp.addEventListener('blur', salvar);
  inp.addEventListener('keydown', ke => {
    if (ke.key === 'Enter') { ke.preventDefault(); inp.blur(); }
    else if (ke.key === 'Escape') { ke.preventDefault(); sair(); }
  });
}

// ------------------------------------------------------------ RELATÓRIO DE CONSUMO (Consumo físico)
// Escolhe empresa (cada uma em separado, só EJ, só CMM ou geral somado), semanas e itens; gera um HTML para imprimir/salvar em PDF.
const relCons = { sem: new Set(), it: new Set() };
function relConsEmpresas() {   // colunas do consumo = empresas da obra (EJ, CMM e GLOBO AÇOS); o servidor já manda a lista, a Globo é garantida aqui se estiver cadastrada
  const cf = estConsumoComCadastros(), l = (cf.empresas && cf.empresas.length ? [...cf.empresas] : obraLegada() ? ['EJ', 'CMM'] : empresasDaObra()).filter(Boolean);
  const ga = (M?.empresas || []).find(e => ganNorm(e.nome) === 'GLOBO ACOS');
  if (ga && !l.some(n => ganNorm(n) === 'GLOBO ACOS')) l.push(ga.nome);
  const minhaE = window.USUARIO_RESTRITO ? normEmp(window.USUARIO_RESTRITO) : '';   // usuário de empresa só vê a coluna da própria empresa
  return minhaE ? l.filter(n => normEmp(n) === minhaE) : l;
}
const consCorEmp = e => `var(${COR_EMP[e] || '--fg'})`;
function relConsTotalItem(m, sems) { let t = 0; sems.forEach(s => { const d = m.consumo_semanas[s]; if (d) relConsEmpresas().forEach(e => { t += Number(d[e]) || 0; }); }); return t; }
function abrirRelConsumo() {
  if (!EP) return toast('Aguarde o carregamento do estoque.', true);
  const cf = estConsumoComCadastros();
  const emps = relConsEmpresas();
  $('#relConsEmp').innerHTML = `<option value="cada">Cada empresa em separado (${emps.map(esc).join(' e ')})</option>` + emps.map(e => `<option value="${esc(e)}">Somente ${esc(e)}</option>`).join('') + `<option value="geral">Geral (${emps.map(esc).join(' + ')} somadas)</option>`;
  relCons.sem = new Set(cf.semanas);
  relCons.it = new Set(cf.itens.filter(m => m.total_consumo > 0).map(m => m.tag));
  if (!relCons.it.size) relCons.it = new Set(cf.itens.map(m => m.tag));
  $('#relConsBusca').value = '';
  relConsDesenhar();
  const pop = $('#modalRelCons'); pop.hidden = false; document.body.classList.add('modal-aberto');
}
function fecharRelConsumo() { const pop = $('#modalRelCons'); if (pop) pop.hidden = true; document.body.classList.remove('modal-aberto'); }
function relConsDesenhar() {
  const cf = estConsumoComCadastros();
  $('#relConsSemanas').innerHTML = cf.semanas.map((s, i) => `<label><input type="checkbox" data-rc-sem="${esc(s)}" ${relCons.sem.has(s) ? 'checked' : ''}> ${esc(s)}</label>`).join('') || '<span class="nota">Sem semanas registradas.</span>';
  const f = ganNorm($('#relConsBusca')?.value || '');
  const vis = cf.itens.filter(m => !f || ganNorm(m.tag + ' ' + (m.produto || '')).includes(f));
  $('#relConsItens').innerHTML = vis.map(m => `<label><input type="checkbox" data-rc-it="${esc(m.tag)}" ${relCons.it.has(m.tag) ? 'checked' : ''}> <b>${esc(m.tag)}</b> ${esc(m.produto || '')}<span class="n">${nf(m.total_consumo)}</span></label>`).join('') || '<span class="nota">Nenhum item encontrado.</span>';
  $('#relConsContagem').textContent = `· ${relCons.it.size} de ${cf.itens.length} selecionados`;
}
function relConsDados(modo, semanas, tags, ocultarZero) {
  const cf = estConsumoComCadastros(), emps = relConsEmpresas();
  const sems = cf.semanas.filter(s => semanas.has(s));
  const itens = cf.itens.filter(m => tags.has(m.tag));
  const val = (m, s, e) => { const d = m.consumo_semanas[s]; return d ? Number(d[e]) || 0 : 0; };
  const alvo = modo === 'cada' ? emps : modo === 'geral' ? ['GERAL'] : [modo];
  const tabelas = alvo.map(emp => {
    const es = emp === 'GERAL' ? emps : [emp];
    let linhas = itens.map(m => { const porSem = sems.map(s => soma0(es, e => val(m, s, e))); return { tag: m.tag, produto: m.produto || '', porSem, total: soma0(porSem, v => v) }; });
    if (ocultarZero) linhas = linhas.filter(l => l.total > 0);
    return { emp, rotulo: emp === 'GERAL' ? emps.join(' + ') : emp, linhas, totSem: sems.map((s, i) => soma0(linhas, l => l.porSem[i])), total: soma0(linhas, l => l.total) };
  });
  return { sems, tabelas, emps, itens };
}
function relConsHtml(modo, semanas, tags, ocultarZero) {
  const d = relConsDados(modo, semanas, tags, ocultarZero);
  const unica = d.tabelas.length === 1, e0 = unica ? d.tabelas[0].emp : null;
  const titulo = modo === 'cada' ? 'Relatório de consumo físico por empresa' : e0 === 'GERAL' ? 'Relatório de consumo físico — geral' : `Relatório de consumo físico — ${e0}`;
  const periodo = d.sems.length ? (d.sems.length > 3 ? `${d.sems[0]} … ${d.sems[d.sems.length - 1]} (${d.sems.length} semanas)` : d.sems.join(' · ')) : 'sem semanas';
  const css = `<style>body{font-family:Arial,sans-serif;color:#111;margin:28px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px;text-transform:uppercase;letter-spacing:.04em}.sub{color:#555;margin:0 0 18px}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:16px 0}.card{border:1px solid #ddd;border-radius:8px;padding:10px}.rot{font-size:11px;color:#666;text-transform:uppercase}.val{font-size:18px;font-weight:700;margin-top:4px}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:8px}th,td{border:1px solid #ddd;padding:5px 6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}tfoot th{background:#eee}.assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:42px;margin-top:54px}.assinatura{border-top:1px solid #111;text-align:center;padding-top:8px;font-size:12px}.nota{color:#666;font-size:11px}@media print{body{margin:10mm}.no-print{display:none}.quebra{break-before:page}}</style>`;
  const tabela = (t, k) => `<h2 class="${k ? 'quebra' : ''}">${modo === 'cada' || unica ? 'Consumo — ' + esc(t.rotulo) : ''}</h2>
    <table><thead><tr><th>TAG</th><th>Produto</th>${d.sems.map(s => `<th class="n">${esc(s)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${
      t.linhas.map(l => `<tr><td><b>${esc(l.tag)}</b></td><td>${esc(l.produto)}</td>${l.porSem.map(v => `<td class="n">${v ? nf(v) : ''}</td>`).join('')}<td class="n"><b>${nf(l.total)}</b></td></tr>`).join('') || `<tr><td colspan="${3 + d.sems.length}">Nenhum item com consumo no que foi escolhido.</td></tr>`
    }</tbody><tfoot><tr><th colspan="2">Total (${t.linhas.length} itens)</th>${t.totSem.map(v => `<th class="n">${nf(v)}</th>`).join('')}<th class="n">${nf(t.total)}</th></tr></tfoot></table>`;
  let corpo = d.tabelas.map(tabela).join('');
  if (modo === 'cada' && d.tabelas.length > 1) {   // resumo lado a lado
    const tags = [...new Set(d.tabelas.flatMap(t => t.linhas.map(l => l.tag)))];
    const por = (t, tag) => (t.linhas.find(l => l.tag === tag) || { total: 0 }).total;
    const prod = tag => (d.itens.find(m => m.tag === tag) || {}).produto || '';
    corpo += `<h2 class="quebra">Resumo por item — ${d.tabelas.map(t => esc(t.rotulo)).join(' × ')}</h2><table><thead><tr><th>TAG</th><th>Produto</th>${d.tabelas.map(t => `<th class="n">${esc(t.rotulo)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${
      tags.map(tag => `<tr><td><b>${esc(tag)}</b></td><td>${esc(prod(tag))}</td>${d.tabelas.map(t => `<td class="n">${nf(por(t, tag))}</td>`).join('')}<td class="n"><b>${nf(soma0(d.tabelas, t => por(t, tag)))}</b></td></tr>`).join('')
    }</tbody><tfoot><tr><th colspan="2">Total</th>${d.tabelas.map(t => `<th class="n">${nf(t.total)}</th>`).join('')}<th class="n">${nf(soma0(d.tabelas, t => t.total))}</th></tr></tfoot></table>`;
  }
  const totalGeral = soma0(d.tabelas, t => t.total);
  const assinatura = unica && e0 !== 'GERAL' ? `<div class="assinaturas"><div class="assinatura">Responsável da ${esc(e0)}<br><span class="nota">Nome, assinatura e data</span></div><div class="assinatura">MTEC / Administração da obra<br><span class="nota">Nome, assinatura e data</span></div></div>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>${css}</head><body><button class="no-print" onclick="window.print()">Imprimir / salvar PDF</button><h1>${esc(titulo)}</h1><p class="sub">Obra: ${esc(M?.obra?.nome || D?.obra?.nome || 'OBRA 198')} · Período: <b>${esc(periodo)}</b> · Gerado em ${fdA(hoje())}</p>
    <div class="cards"><div class="card"><div class="rot">Itens no relatório</div><div class="val">${nf(d.itens.length, 0)}</div></div><div class="card"><div class="rot">Semanas</div><div class="val">${nf(d.sems.length, 0)}</div></div><div class="card"><div class="rot">${modo === 'cada' ? 'Total consumido (empresas somadas)' : 'Total consumido'}</div><div class="val">${nf(totalGeral)}</div></div></div>${corpo}${assinatura}</body></html>`;
}
function gerarRelConsumo() {
  const modo = $('#relConsEmp').value || 'cada';
  if (!relCons.sem.size) return toast('Marque pelo menos uma semana.', true);
  if (!relCons.it.size) return toast('Marque pelo menos um item.', true);
  const html = relConsHtml(modo, relCons.sem, relCons.it, $('#relConsSemZero').checked);
  const nome = `relatorio_consumo_${modo === 'cada' ? 'por_empresa' : modo.toLowerCase()}_${hoje()}.html`;
  fecharRelConsumo();
  reAbrirPrevia(html, nome, 'Relatório de consumo físico');   // visualização antes de baixar
}

// ------------------------------------------------------------ EDITAR COLUNA (semana) DO CONSUMO FÍSICO
// Renomeia a semana, ajusta EJ/CMM de vários itens de uma vez e exclui a coluna (rota estoque-planilha/consumo-semana).
// Cada semana do consumo é um nome livre ("SEMANA 6 SET 12 a 19"); a data da semana (gravada em consumo_fisico.semanas_datas) liga o consumo ao
// calendário nos relatórios. Sem data gravada, tenta-se ler o intervalo do nome (dd a dd + mês, ou o mês da semana anterior).
const ABR_MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const consSemanasPeriodos = cf => (cf.semanas_periodos && !Array.isArray(cf.semanas_periodos) ? cf.semanas_periodos : {});
function consPeriodoTxt(cf, nome) {   // "dd/mm a dd/mm" do período gravado (ou vazio)
  const p = consSemanasPeriodos(cf)[nome];
  return p && ehISO(p.ini) ? `${fd(p.ini)}${p.fim && p.fim !== p.ini ? ' a ' + fd(p.fim) : ''}` : '';
}
function consSemanasDatas(cf) {
  const salvas = { ...(cf.semanas_datas && !Array.isArray(cf.semanas_datas) ? cf.semanas_datas : {}) };
  Object.entries(consSemanasPeriodos(cf)).forEach(([n, p]) => { if (p && ehISO(p.ini)) salvas[n] = p.ini; });
  const ano = Number(String((M && M.datas && M.datas[0]) || hoje()).slice(0, 4)), out = new Map();
  let mesAnt = null;
  (cf.semanas || []).forEach(nome => {
    const u = ganNorm(nome), mes = ABR_MES.findIndex(m => u.split(' ').some(w => w.startsWith(m)));
    const m = String(nome).match(/(\d{1,2})\s*(?:a|à|até|[-–])\s*(\d{1,2})/i);
    const mesUsado = mes >= 0 ? mes : mesAnt;
    if (mes >= 0) mesAnt = mes;
    if (ehISO(salvas[nome])) { out.set(nome, { data: segunda(salvas[nome]), origem: 'cadastrada', bruta: salvas[nome] }); return; }
    if (m && mesUsado != null) {
      const mk = dia => `${ano}-${String(mesUsado + 1).padStart(2, '0')}-${String(Math.min(31, Number(dia))).padStart(2, '0')}`, d = mk(m[1]), f = mk(m[2]);
      if (ehISO(d)) out.set(nome, { data: segunda(d), origem: 'inferida do nome', bruta: d, fim: ehISO(f) && f >= d ? f : d });
    }
  });
  return out;
}
const consSem = { semana: '', originais: new Map(), novos: new Map(), dataOrig: '' };
function abrirConsSemana(semana) {
  const cf = estConsumoComCadastros();
  consSem.semana = semana; consSem.novos = new Map(); consSem.originais = new Map();
  cf.itens.forEach(m => { const d = m.consumo_semanas[semana] || {}; consSem.originais.set(m.tag, Object.fromEntries(relConsEmpresas().map(e => [e, Number(d[e]) || 0]))); });
  $('#tituloConsSemana').textContent = `Editar coluna — ${semana}`;
  $('#consSemNome').value = semana; $('#consSemBusca').value = '';
  const dt = consSemanasDatas(cf).get(semana), per = consSemanasPeriodos(cf)[semana], salva = (per && per.ini) || (cf.semanas_datas && !Array.isArray(cf.semanas_datas) ? cf.semanas_datas[semana] : '') || '';
  consSem.dataOrig = salva ? `${salva}|${(per && per.fim) || ''}` : '|';
  $('#consSemData').value = salva || (dt ? dt.bruta : '');
  $('#consSemFim').value = (per && per.fim) || (salva ? '' : (dt && dt.fim) || '');
  $('#consSemDataDica').textContent = salva ? '' : dt ? 'sugerido pelo nome da semana — confirme e salve' : 'informe de quando a quando o material foi retirado';
  const ex = $('#btnConsSemExcluir'); ex.dataset.confirmar = ''; ex.textContent = 'Excluir coluna';
  consSemDesenhar();
  $('#modalConsSemana').hidden = false; document.body.classList.add('modal-aberto');
}
function fecharConsSemana() { const m = $('#modalConsSemana'); if (m) m.hidden = true; document.body.classList.remove('modal-aberto'); }
function consSemDesenhar() {
  const cf = estConsumoComCadastros(), f = ganNorm($('#consSemBusca').value || '');
  const vis = cf.itens.filter(m => !f || ganNorm(m.tag + ' ' + (m.produto || '')).includes(f));
  const val = (tag, emp) => { const n = consSem.novos.get(tag); const v = n && emp in n ? n[emp] : consSem.originais.get(tag)[emp]; return v ? String(v).replace('.', ',') : ''; };
  $('#tabConsSemana').innerHTML = '<thead><tr><th>TAG</th><th>Produto</th>' + relConsEmpresas().map(e => `<th class="n">${esc(e)}</th>`).join('') + '</tr></thead><tbody>' +
    (vis.map(m => `<tr><td><b>${esc(m.tag)}</b></td><td>${esc(m.produto || '')}</td>` +
      relConsEmpresas().map(e => `<td class="n"><input type="text" inputmode="decimal" data-cs-tag="${esc(m.tag)}" data-cs-emp="${esc(e)}" value="${esc(val(m.tag, e))}" aria-label="${esc(m.tag)} ${esc(e)}"></td>`).join('') + '</tr>').join('')
      || '<tr><td colspan="4" class="vazio">Nenhum item encontrado.</td></tr>') + '</tbody>';
}
async function salvarConsSemana() {
  const semana = consSem.semana, novo = $('#consSemNome').value.trim();
  if (!novo) return toast('Informe o nome da semana.', true);
  const valores = [];
  consSem.novos.forEach((n, tag) => {
    const o = consSem.originais.get(tag), v = { tag };
    relConsEmpresas().forEach(e => { if (e in n && n[e] !== o[e]) v[e] = n[e]; });
    if (Object.keys(v).length > 1) valores.push(v);
  });
  const dataNova = $('#consSemData').value || '', fimNovo = $('#consSemFim').value || '';
  if (dataNova && fimNovo && fimNovo < dataNova) return toast('O fim do período não pode ser anterior ao início.', true);
  if (novo === semana && !valores.length && `${dataNova}|${fimNovo}` === consSem.dataOrig) { fecharConsSemana(); return toast('Nada foi alterado.'); }
  try {
    await postar(API + 'estoque-planilha/consumo-semana', { semana, novo_nome: novo, valores, periodo_ini: dataNova, periodo_fim: fimNovo || dataNova });
    fecharConsSemana(); await recarregarEstoquePlanilha();
    toast(`Coluna ${novo} salva ${ONDE}`);
  } catch (err) { toast(err.message || 'Erro ao salvar.', true); }
}
async function excluirConsSemana() {
  const b = $('#btnConsSemExcluir');
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = 'Confirmar exclusão da coluna'; return; }
  try {
    await postar(API + 'estoque-planilha/consumo-semana', { semana: consSem.semana, excluir: true });
    fecharConsSemana(); await recarregarEstoquePlanilha();
    toast(`Coluna ${consSem.semana} excluída ${ONDE}`);
  } catch (err) { toast(err.message || 'Erro ao excluir.', true); }
}
// "Datar semanas": uma tabela com todas as semanas do consumo e a data de cada uma (gravada ou sugerida pelo nome)
function abrirConsDatas() {
  const cf = estConsumoComCadastros(), datas = consSemanasDatas(cf), pers = consSemanasPeriodos(cf);
  $('#tabConsDatas').innerHTML = '<thead><tr><th>Semana</th><th>Período — de</th><th>até</th><th>Origem</th></tr></thead><tbody>' +
    ((cf.semanas || []).map(n => { const d = datas.get(n), p = pers[n], ini = (p && p.ini) || (d ? d.bruta : ''), fim = (p && p.fim) || (!p && d && d.fim) || '', salva = !!(p && p.ini) || (d && d.origem === 'cadastrada');
      return `<tr><td><b>${esc(n)}</b></td><td><input type="date" data-cd-sem="${esc(n)}" data-cd-campo="ini" data-cd-orig="${esc(salva ? ini : '')}" value="${esc(ini)}"></td><td><input type="date" data-cd-sem="${esc(n)}" data-cd-campo="fim" data-cd-orig="${esc(salva ? fim : '')}" value="${esc(fim)}"></td><td class="nota">${salva ? 'cadastrado' : d ? 'sugerido pelo nome — confirme' : 'sem período'}</td></tr>`; }).join('')
      || '<tr><td colspan="4" class="vazio">Sem semanas registradas.</td></tr>') + '</tbody>';
  $('#modalConsDatas').hidden = false; document.body.classList.add('modal-aberto');
}
function fecharConsDatas() { const m = $('#modalConsDatas'); if (m) m.hidden = true; document.body.classList.remove('modal-aberto'); }
async function salvarConsDatas() {
  const por = new Map();   // semana → {ini, fim, mudou}
  document.querySelectorAll('#tabConsDatas [data-cd-sem]').forEach(i => {
    const o = por.get(i.dataset.cdSem) || { ini: '', fim: '', mudou: false };
    o[i.dataset.cdCampo] = i.value; if (i.value !== i.dataset.cdOrig) o.mudou = true; por.set(i.dataset.cdSem, o);
  });
  const mudou = [...por].filter(([, o]) => o.mudou);
  if (!mudou.length) { fecharConsDatas(); return toast('Nenhum período alterado.'); }
  const ruim = mudou.find(([, o]) => o.fim && o.ini && o.fim < o.ini);
  if (ruim) return toast(`${ruim[0]}: o fim do período não pode ser anterior ao início.`, true);
  try {
    for (const [nome, o] of mudou) await postar(API + 'estoque-planilha/consumo-semana', { semana: nome, novo_nome: nome, valores: [], periodo_ini: o.ini, periodo_fim: o.fim || o.ini });
    fecharConsDatas(); await recarregarEstoquePlanilha();
    toast(`${mudou.length} semana(s) com período salvo ${ONDE}`);
  } catch (err) { toast(err.message || 'Erro ao salvar as datas.', true); }
}
async function recarregarEstoquePlanilha() {
  const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(x => x.ok ? x.json() : null);
  if (j) EP = j;
  renderEstoquePlanilha();
}

function renderEstConsumo() {
  if (!EP) return;
  const tituloCons = [...document.querySelectorAll('#aba-estcons h2')].find(h => /^Consumo por semana/.test(h.textContent));
  if (tituloCons) tituloCons.textContent = window.USUARIO_RESTRITO ? 'Consumo por semana (' + normEmp(window.USUARIO_RESTRITO) + ')' : 'Consumo por semana (' + ((estConsumoComCadastros().empresas || []).length ? estConsumoComCadastros().empresas : empresasDaObra()).join(' + ') + ')';
  const cf = estConsumoComCadastros();
  const sems = cf.semanas;
  const f = ($('#estConsFiltro')?.value || '').toUpperCase();
  const vis = cf.itens.filter(m => {
    if (f && !m.tag.toUpperCase().includes(f) && !(m.produto || '').toUpperCase().includes(f)) return false;
    return true;
  });
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const totCons = soma0(cf.itens, m => window.USUARIO_RESTRITO ? relConsTotalItem(m, sems) : m.total_consumo);
  $('#estConsTiles').innerHTML =
    tile('Fixadores', cf.itens.length, `${vis.length} visíveis`, 'var(--fg)') +
    tile('Semanas', sems.length, 'períodos registrados', 'var(--acento)') +
    tile('Total consumido', nf(totCons), 'soma de todos os itens', 'var(--vermelho)');

  const abrevS = s => s.length > 14 ? s.slice(0, 12) + '…' : s;
  const emps = relConsEmpresas(), nE = emps.length;   // uma coluna por empresa (EJ, CMM, GLOBO AÇOS) em cada semana
  const ed = estEdit.cons, cxC = $('#tabEstCons').closest('.tabela-rolagem'), sxC = cxC.scrollLeft;
  const inp = (m, emp) => `<td class="col-nova"><input class="ed-in" data-ed="cons" data-tag="${esc(m.tag)}" data-emp="${emp}" inputmode="decimal" value="${esc(ed.val.get(m.tag + '|' + emp) || '')}" aria-label="${esc(m.tag)} ${emp}"></td>`;
  $('#tabEstCons').innerHTML = `<thead><tr><th>TAG</th><th>Produto</th>` +
    sems.map(s => `<th class="n" colspan="${nE}" title="${esc(s)}${consPeriodoTxt(cf, s) ? ' · período ' + esc(consPeriodoTxt(cf, s)) : ''}">${esc(abrevS(s))}${consPeriodoTxt(cf, s) ? `<div class="nota">${esc(consPeriodoTxt(cf, s))}</div>` : ''} <button type="button" class="btn-col-edit" data-cons-col="${esc(s)}" title="Editar coluna: ${esc(s)}" aria-label="Editar coluna ${esc(s)}">✎</button></th>`).join('') +
    (ed ? `<th class="n col-nova" colspan="${nE}"><input class="ed-cab" data-ed="cons" placeholder="Semana (ex: 28/09 a 02/10)" value="${esc(ed.nome)}" aria-label="Semana"></th>` : '') +
    `<th class="n">Total</th></tr><tr><th></th><th></th>` +
    sems.map(() => emps.map(e => `<th class="n" style="color:${consCorEmp(e)}">${esc(e)}</th>`).join('')).join('') +
    (ed ? emps.map(e => `<th class="n col-nova" style="color:${consCorEmp(e)}">${esc(e)}</th>`).join('') : '') +
    `<th></th></tr></thead><tbody>` +
    (vis.length ? vis.map(m => `<tr><td><b>${esc(m.tag)}</b></td><td>${esc(m.produto)}</td>` +
      sems.map(s => emps.map(e => celulaConsumo(m, s, e)).join('')).join('') +
      (ed ? emps.map(e => inp(m, e)).join('') : '') +
      `<td class="n"><b>${nf(window.USUARIO_RESTRITO ? relConsTotalItem(m, sems) : m.total_consumo)}</b></td></tr>`).join('')
    : `<tr><td colspan="${2 + sems.length * nE + (ed ? nE : 0) + 1}" class="vazio">Nenhum item encontrado.</td></tr>`) + '</tbody>';
  cxC.scrollLeft = sxC;
  edBarra('cons');

  const invDatas = cf.inventarios_datas || [];
  if (invDatas.length) {
    $('#tabEstConsInv').innerHTML = `<thead><tr><th>TAG</th><th>Produto</th>` +
      invDatas.map(d => `<th class="n">${esc(d)}</th>`).join('') +
      `</tr></thead><tbody>` +
      vis.filter(m => Object.keys(m.inventarios_fisicos || {}).length).map(m => `<tr><td><b>${esc(m.tag)}</b></td><td>${esc(m.produto)}</td>` +
        invDatas.map(d => `<td class="n">${m.inventarios_fisicos[d] != null ? nf(m.inventarios_fisicos[d]) : ''}</td>`).join('') + `</tr>`).join('') + '</tbody>';
  } else {
    $('#tabEstConsInv').innerHTML = '';
  }
}

// Colunas derivadas do INVENTARIO (mesma lógica da planilha): base = recebido, cv = consumo virtual, cf = retirado fisico.
function derivarInventario(base, cv, cf) {
  const fis = base - cf, virt = base - cv, perda = virt - fis;
  const taxa = virt !== 0 ? perda / virt : (fis !== 0 ? 1 : 0);
  const acu = Math.max(0, 1 - Math.abs(taxa));
  return {
    estoque_fisico: fis, estoque_virtual_atual: virt, perda_real: perda, taxa_perda: taxa, acuracidade: acu,
    status: acu >= 0.98 ? 'CONFORME' : acu >= 0.95 ? 'ATENÇÃO' : 'CRÍTICO',
    acao: perda > 0 ? 'INVESTIGAR PERDA / SAÍDA NÃO APONTADA' : perda < 0 ? 'VALIDAR SOBRA / ENTRADA / BAIXA' : 'OK',
  };
}

// Consumo virtual por TAG. PREMONTAGEM = produção x composição. Montagem (joists e vigas) = apontamento por quadrante/tipo
// de viga (exato); joists içadas ainda sem quadrante usam a divisão média (estimada). Vigas sem tipo apontado ainda não
// têm consumo contabilizado. Itens sem regra mensurável ficam fora do mapa e mantêm o valor da planilha.
const FRENTE_CHAVE = { FECHAMENTO: 'fechamento', MARQUISE: 'marquise', CONTRAVENTAMENTO: 'contraventamento', TELHA: 'telha', PERFILAGEM: 'perfilagem', TELHAFECH: 'telha_fechamento' };

// Fixadores que um trecho de frente consome: kit de cada família (do projeto) x peças daquele trecho no IFC.
// O contraventamento não tem baixa. Devolve [] quando o mapa do IFC ainda não foi carregado.
function fixadoresDoTrecho(tipo, parte, trecho, etapa, regras) {
  const chave = FRENTE_CHAVE[String(tipo || '').toUpperCase()];
  const base = chave && ((window._frentes || {}).frentes || {})[chave];
  const fr = base?.por_etapa?.[etapa] || base;
  if (!fr || chave === 'contraventamento') return [];
  const conf = (regras.consumo_por_servico || {})[chave === 'marquise' ? 'MARQUISE' : (etapa || fr.servico)] || {};
  const porPeca = conf.por_peca || (conf.por_etapa || {})[etapa] || {};
  if (!Object.keys(porPeca).length) return [];
  const p = (fr.partes || []).find(x => x.id === parte);
  const cel = p && p.celulas.find(c => c.trecho === trecho);
  if (!cel) return [];
  const saida = [];
  Object.entries(cel.pecas).forEach(([familia, n]) =>
    (porPeca[familia] || []).forEach(b => saida.push({ codigo: b.codigo, quantidade: b.quantidade * n, familia })));
  return saida;
}

// Estrutura que baixa junto com o trecho do fechamento lateral (regras_baixa › estrutura_por_peca): a própria terça/espaçador e o suporte de terça (ST).
// O mapa do trecho só sabe QUANTAS peças há de cada família, não a marca (TAG) de cada uma; por isso a baixa é distribuída entre as TAGs do produto
// (mesmo local) na proporção do planejado de cada TAG. Devolve [{produto, local, quantidade}].
function estruturaDoTrecho(tipo, parte, trecho, etapa, regras) {
  if (FRENTE_CHAVE[String(tipo || '').toUpperCase()] !== 'fechamento') return [];
  const fr = ((window._frentes || {}).frentes || {}).fechamento;
  if (!fr) return [];
  const porPeca = ((regras.consumo_por_servico || {})[etapa || fr.servico] || {}).estrutura_por_peca || {};
  const p = (fr.partes || []).find(x => x.id === parte);
  const cel = p && p.celulas.find(c => c.trecho === trecho);
  if (!cel) return [];
  const saida = [];
  Object.entries(cel.pecas).forEach(([familia, n]) =>
    (porPeca[familia] || []).forEach(b => saida.push({ produto: b.produto, local: b.local || '', tags: b.tags || null, quantidade: b.quantidade * n })));
  return saida;
}

// Reparte uma quantidade do produto entre as suas TAGs (Materiais) na proporção do planejado. Devolve [{tag, quantidade}] (vazio sem TAG).
function tagsDaEstrutura(produto, local, quantidade, somenteTags) {
  const prod = ganNorm(produto), loc = ganNorm(local), so = Array.isArray(somenteTags) && somenteTags.length ? new Set(somenteTags.map(t => String(t).toUpperCase())) : null;   // "tags" da regra separa produtos iguais de frentes diferentes (ST do fechamento × ST da marquise)
  const tags = (EP && EP.materiais || []).filter(m => m.tag && ganNorm(m.produto) === prod && (!loc || ganNorm(m.local) === loc) && (!so || so.has(String(m.tag).toUpperCase())) && Number(m.planejado) > 0);
  const total = tags.reduce((n, m) => n + Number(m.planejado), 0);
  return total > 0 ? tags.map(m => ({ tag: m.tag, quantidade: quantidade * Number(m.planejado) / total })) : [];
}

function consumoVirtualPorTag(regras) {
  if (regras.versao_identidade === 1) {
    return consumoIdentidadeIfc(regras, M.vinculos_material || {}, bmTab('bm_atividades'), T.apontamentos || [], a => bmRealizado(a, '9999-12-31'), M.fixadores_atividade || {});
  }
  const servicos = regras.consumo_por_servico || {};
  const cfgAp = regras.apontamento || {};
  const aps = T.apontamentos || [];
  const apJoists = soma0(aps.filter(a => (a.tipo || '').toUpperCase() === 'JOIST'), a => a.qtd);
  const apVigas = aps.filter(a => (a.tipo || '').toUpperCase() === 'VIGA').length;
  const prodVigas = cfgAp.servico_viga ? prodServico(cfgAp.servico_viga, null, '0000-01-01', '9999-12-31') : 0;
  const evCons = new Map(((M.estoque_ifc || {}).resumo?.materiais || []).filter(x => x.consumo_teorico).map(x => [x.codigo, x.consumo_teorico]));
  const tagsViga = new Set((regras.eventos || []).filter(e => (e.codigo || '').startsWith('VIGA_')).flatMap(e => (e.baixa || []).map(b => b.codigo)));

  const acum = new Map();
  const entrada = cod => { let o = acum.get(cod); if (!o) acum.set(cod, o = { qtd: 0, partes: [], estimado: false, parcial: false, apont: false, extra: '' }); return o; };
  Object.entries(servicos).forEach(([nome, conf]) => {
    if (nome.startsWith('_') || !conf.itens) return;
    if (!M.empresas.some(e => e.servicos.some(s => s.nome === nome))) return;
    let n = prodServico(nome, null, '0000-01-01', '9999-12-31');
    let rotulo = cap(nome);
    if (nome === cfgAp.servico_joist) { n = Math.max(0, n - apJoists); rotulo += ' sem quadrante'; }
    conf.itens.forEach(it => {
      const o = entrada(it.codigo);
      o.qtd += it.por_unidade * n;
      if (n > 0) o.partes.push(`${nf(n)} ${rotulo} × ${nf(it.por_unidade, 2)}`);
      if (it.estimado && n > 0) o.estimado = true;
    });
  });
  // peças das obras importadas: cada TAG, no seu local, baixa (quantidade ÷ quantidade da atividade) por unidade produzida na atividade, até o planejado
  if (typeof vcRealizadoAtividade === 'function') Object.entries(regras.consumo_por_atividade || {}).forEach(([key, conf]) => {
    const un = vcRealizadoAtividade(key);
    if (!(un > 0) || !Array.isArray(conf.itens)) return;
    conf.itens.forEach(it => {
      const lim = Number(it.quantidade) > 0 ? Number(it.quantidade) : Infinity;
      const o = entrada(it.codigo);
      o.qtd += Math.min(it.por_unidade * un, lim);
      o.partes.push(`${nf(un, 2)} und de ${key} (${it.local || 'local'}) × ${nf(it.por_unidade, 4)}`);
    });
  });
  // fixadores por unidade de cada atividade (Suprimentos › Vínculos › Por atividade): unidades já produzidas na atividade × fixadores por unidade
  if (typeof vcRealizadoAtividade === 'function') Object.entries(M.fixadores_atividade || {}).forEach(([key, cfg]) => {
    const un = vcRealizadoAtividade(key);
    if (!(un > 0)) return;
    (cfg.linhas || []).forEach(l => [[l.tag, l.por_unidade], [l.arruela, l.arruela_qtd != null ? l.arruela_qtd : l.por_unidade], [l.porca, l.porca_qtd != null ? l.porca_qtd : l.por_unidade]].forEach(([tag, por]) => {
      if (!tag || !(por > 0)) return;
      const o = entrada(tag);
      o.qtd += por * un; o.partes.push(`${nf(un, 2)} und de ${key} × ${nf(por, 4)}`);
    }));
  });
  evCons.forEach((q, cod) => { const o = entrada(cod); o.qtd += q; o.apont = true; o.partes.push(`${nf(q)} por apontamento`); });

  // fechamento lateral e marquise: cada trecho apontado consome os fixadores do projeto
  const porFrente = new Map(), estruturaTag = new Map();
  aps.filter(a => FRENTE_CHAVE[(a.tipo || '').toUpperCase()]).forEach(a => {
    fixadoresDoTrecho(a.tipo, a.faixa, a.rua, a.letra || '', regras).forEach(b => {
      const o = porFrente.get(b.codigo) || { qtd: 0, trechos: 0 };
      o.qtd += b.quantidade; o.trechos++;
      porFrente.set(b.codigo, o);
    });
    estruturaDoTrecho(a.tipo, a.faixa, a.rua, a.letra || '', regras).forEach(b =>
      tagsDaEstrutura(b.produto, b.local, b.quantidade, b.tags).forEach(t => {
        const o = estruturaTag.get(t.tag) || { qtd: 0, produto: b.produto };
        o.qtd += t.quantidade; estruturaTag.set(t.tag, o);
      }));
  });
  estruturaTag.forEach((o, tag) => {
    const e = entrada(tag);
    e.qtd += o.qtd; e.apont = true;
    e.extra = 'baixa por trecho apontado, distribuída entre as TAGs do produto na proporção do planejado, pois o mapa não informa a marca da peça';
    e.partes.push(`${nf(o.qtd, 1)} ${cap(o.produto)} nos trechos de fechamento apontados`);
  });
  porFrente.forEach((o, cod) => {
    const e = entrada(cod);
    e.qtd += o.qtd; e.apont = true;
    e.partes.push(`${nf(o.qtd)} em ${nf(o.trechos)} trecho(s) de fechamento/marquise apontados`);
  });

  const mapa = new Map();
  acum.forEach((o, tag) => {
    const parcial = o.apont && tagsViga.has(tag) && prodVigas > apVigas;
    const nota = o.partes.join(' + ') + (o.estimado && !o.extra ? ' (joists sem quadrante: divisão entre tipos de parafuso estimada)' : '') + (o.extra ? ` (${o.extra})` : '')
      + (parcial ? ` (${nf(apVigas)} de ${nf(prodVigas)} vigas apontadas; as demais ainda não entram)` : '');
    mapa.set(tag, { cv: Math.round(o.qtd), origem: o.apont ? 'apontamento' : 'producao', estimado: o.estimado || !!o.extra, parcial, nota });
  });
  (regras.inventario_ajustes || []).forEach(a => mapa.set(a.tag, { cv: a.consumo_virtual, origem: 'ajuste', estimado: false, parcial: false, nota: a.motivo }));
  return mapa;
}

// Inventário: recebido e retirado vêm das abas Remessas e Consumo físico (editáveis).
function inventarioCalculado(regras) {
  const mapa = consumoVirtualPorTag(regras);
  const notas = regras.inventario_notas || {};
  const recebido = new Map(estRemessasComCadastros().itens.map(r => [r.tag, r.total_recebido]));
  const retirado = new Map(estConsumoComCadastros().itens.map(c => [c.tag, c.total_consumo]));
  return estInventarioComCadastros().map(m => {
    if (!m.status) return { ...m, origem: null, delta: 0 };
    const base = recebido.has(m.tag) ? recebido.get(m.tag) : m.estoque_virtual_base;
    const cf = retirado.has(m.tag) ? retirado.get(m.tag) : m.consumo_fisico;
    const c = mapa.get(m.tag) || { cv: m.consumo_virtual, origem: 'planilha', estimado: false,
      nota: notas[m.tag] || 'Sem regra de consumo pela produção: mantido o valor da planilha.' };
    return { ...m, estoque_virtual_base: base, consumo_fisico: cf, consumo_virtual: c.cv, consumo_planilha: m.consumo_virtual,
      delta: c.cv - m.consumo_virtual, origem: c.origem, estimado: c.estimado, parcial: !!c.parcial, nota: c.nota, ...derivarInventario(base, c.cv, cf) };
  });
}

function renderEstInventario() {
  if (!EP || !M) return;
  const regras = regrasBaixa(renderEstInventario);
  frentesMontagem(renderEstInventario);   // o consumo de fechamento e marquise vem do mapa do IFC
  if (!regras) { $('#tabEstInv').innerHTML = '<tbody><tr><td class="vazio">Carregando regras de baixa...</td></tr></tbody>'; return; }
  const inv = inventarioCalculado(regras);
  const norm = s => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const f = ($('#estInvFiltro')?.value || '').toUpperCase();
  const fs = ($('#estInvStatus')?.value || '');
  const vis = inv.filter(m => {
    if (f && !m.tag.toUpperCase().includes(f) && !(m.produto || '').toUpperCase().includes(f)) return false;
    return !fs || norm(m.status) === fs;
  });
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const avaliados = inv.filter(m => m.status);
  const criticos = avaliados.filter(m => norm(m.status) === 'CRITICO').length;
  const conformes = avaliados.filter(m => norm(m.status) === 'CONFORME').length;
  const corrigidos = inv.filter(m => Math.abs(m.delta) >= 1).length;
  const acuMedia = avaliados.length ? soma0(avaliados, m => m.acuracidade || 0) / avaliados.length * 100 : 0;
  const prem = prodServico('PREMONTAGEM', null, '0000-01-01', '9999-12-31'), ic = prodServico('IÇAMENTO JOIST', null, '0000-01-01', '9999-12-31');
  const cfgAp = regras.apontamento || {}, aps = T.apontamentos || [];
  const pendJ = Math.max(0, ic - soma0(aps.filter(a => (a.tipo || '').toUpperCase() === 'JOIST'), a => a.qtd));
  const pendV = Math.max(0, prodServico(cfgAp.servico_viga || 'VIGAS', null, '0000-01-01', '9999-12-31') - aps.filter(a => (a.tipo || '').toUpperCase() === 'VIGA').length);
  $('#estInvNota').textContent = `Consumo virtual = produção acumulada (${nf(prem)} joists pré-montadas, ${nf(ic)} içadas) × regras de baixa, com o tipo exato vindo do Apontamento de montagem. Faltam apontar ${nf(pendJ)} joists (quadrante) e ${nf(pendV)} vigas (tipo): por isso ≈ (parafusos estimados) e ≥ (fixadores de viga parciais).`;
  if (regras.versao_identidade === 1) $('#estInvNota').textContent = 'Consumo por TAG e local do IFC, ligado ao catálogo. ≈ indica distribuição estimada de produção sem peça identificada; apontar no mapa concilia a parcela exata.';
  $('#estInvTiles').innerHTML =
    tile('Itens avaliados', avaliados.length, `${vis.length} visíveis`, 'var(--fg)') +
    tile('Acuracidade média', nf(acuMedia, 1) + '%', 'meta >= 98%', 'var(--acento)') +
    tile('Críticos', criticos, 'acuracidade < 95%', 'var(--vermelho)') +
    tile('Conformes', conformes, 'acuracidade >= 98%', 'var(--verde)') +
    tile('Consumo virtual corrigido', corrigidos, 'diferem da planilha', corrigidos ? 'var(--amarelo)' : 'var(--verde)');

  const farolAcu = s => ({ CONFORME: 'verde', ATENCAO: 'amarelo', CRITICO: 'vermelho' })[norm(s)] || 'pendente';
  $('#tabEstInv').innerHTML = `<thead><tr><th>TAG</th><th>Produto</th><th class="n">Planejado</th><th class="n">Recebido</th><th class="n">Est. Físico</th><th class="n">Consumo Virtual</th><th class="n">Consumo Físico</th><th class="n">Est. Virtual Atual</th><th class="n">Perda Real</th><th class="n">Acuracidade</th><th>Status</th><th>Ação</th></tr></thead><tbody>` +
    (vis.length ? vis.map(m => {
      return `<tr>
      <td><b>${esc(m.tag)}</b></td><td>${esc(m.produto)}</td>
      <td class="n">${nf(m.planejado)}</td><td class="n">${nf(m.estoque_virtual_base)}</td><td class="n">${nf(m.estoque_fisico)}</td>
      <td class="n"${m.nota ? ` title="${esc(m.nota)}"` : ''}><b>${m.parcial ? '≥ ' : ''}${nf(m.consumo_virtual)}</b>${m.estimado ? ' ≈' : ''}</td>
      <td class="n">${nf(m.consumo_fisico)}</td><td class="n">${nf(m.estoque_virtual_atual)}</td>
      <td class="n ${m.perda_real < 0 ? 'valor-neg' : ''}">${nf(m.perda_real)}</td>
      <td class="n">${m.status ? nf(m.acuracidade * 100, 1) + '%' : '—'}</td>
      <td>${m.status ? `<span class="farol f-${farolAcu(m.status)}">${esc(m.status)}</span>` : ''}</td>
      <td>${esc(m.acao || '')}</td></tr>`;
    }).join('')
    : '<tr><td colspan="12" class="vazio">Nenhum item encontrado.</td></tr>') + '</tbody>';
  requestAnimationFrame(syncScrollTopo);
}

// ------------------------------------------------------------ MATERIAIS CRÍTICOS (PREMONTAGEM / JOIST)
function ultimoInventarioFisicoItem(m) {
  const invs = m && m.inventarios_fisicos ? Object.entries(m.inventarios_fisicos) : [];
  const validos = invs.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '' && !Number.isNaN(Number(v)));
  validos.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  if (!validos.length) return null;
  const [data, valor] = validos[validos.length - 1];
  return { data, valor: Number(valor) };
}

function renderEstCriticos() {
  if (!EP || !M) return;
  const regras = regrasBaixa(renderEstCriticos);
  frentesMontagem(renderEstCriticos);   // o consumo de fechamento e marquise vem do mapa do IFC
  if (!regras) {
    const box = document.getElementById('tabEstCrit');
    if (box) box.innerHTML = '<tbody><tr><td class="vazio">Carregando regras de baixa...</td></tr></tbody>';
    return;
  }
  const premont = regras.consumo_por_servico?.PREMONTAGEM;
  if (!premont) {
    document.getElementById('tabEstCrit').innerHTML = '<tbody><tr><td class="vazio">Regras de baixa (regras_baixa.json) indisponíveis neste servidor.</td></tr></tbody>';
    return;
  }
  const totalJoists = prodServico('PREMONTAGEM', null, '2000-01-01', '2099-12-31');
  const totalJ01 = prodServico('PREMONTAGEM_J01', null, '2000-01-01', '2099-12-31');
  const totalJ02 = prodServico('PREMONTAGEM_J02', null, '2000-01-01', '2099-12-31');
  const totalJ03 = prodServico('PREMONTAGEM_J03', null, '2000-01-01', '2099-12-31');
  const totalJ04 = prodServico('PREMONTAGEM_J04', null, '2000-01-01', '2099-12-31');
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const inv = inventarioCalculado(regras);
  const invPorTag = new Map(inv.map(m => [ganNorm(m.tag), m]));
  const remPorTag = new Map(estRemessasComCadastros().itens.map(r => [ganNorm(r.tag), r]));
  const fisPorTag = new Map(EP.consumo_fisico.itens.map(c => [ganNorm(c.tag), c]));

  const itensBase = premont.itens.map(item => {
    const tag = ganNorm(item.codigo);
    const porUnidade = Number(item.por_unidade) || 0;
    const teorico = Math.ceil(porUnidade * totalJoists);
    const remItem = remPorTag.get(tag);
    const invItem = invPorTag.get(tag);
    const regFisico = fisPorTag.get(tag);
    const inventarioReal = ultimoInventarioFisicoItem(invItem);
    const recebido = remItem ? Number(remItem.total_recebido) || 0 : 0;
    const consumoFisico = regFisico ? Number(regFisico.total_consumo) || 0 : (invItem ? Number(invItem.consumo_fisico) || 0 : 0);
    const consumoVirtual = invItem ? Number(invItem.consumo_virtual) || 0 : teorico;
    const saldoVirtual = invItem ? Number(invItem.estoque_virtual_atual) || 0 : recebido - consumoVirtual;
    const estoqueFisicoCalculado = invItem ? Number(invItem.estoque_fisico) || 0 : recebido - consumoFisico;
    const saldoReal = inventarioReal ? inventarioReal.valor : estoqueFisicoCalculado;
    const capVirtual = porUnidade > 0 ? Math.floor(Math.max(0, saldoVirtual) / porUnidade) : 0;
    const capReal = porUnidade > 0 ? Math.floor(Math.max(0, saldoReal) / porUnidade) : 0;
    const capacidade = Math.min(capVirtual, capReal);
    const coberturaVirtual = teorico > 0 ? (recebido / teorico) * 100 : 100;
    let status = 'OK', nivel = 'verde';
    if (porUnidade <= 0) { status = 'SEM REGRA'; nivel = 'pendente'; }
    else if (capacidade <= 0 || saldoReal < porUnidade || saldoVirtual < porUnidade) { status = 'CRÍTICO'; nivel = 'vermelho'; }
    else if (capacidade <= 25 || saldoReal < porUnidade * 25 || saldoVirtual < porUnidade * 25) { status = 'ATENÇÃO'; nivel = 'amarelo'; }
    return { ...item, porUnidade, teorico, recebido, consumoVirtual, consumoFisico, saldoVirtual, saldoReal, inventarioReal,
      capVirtual, capReal, capacidade, coberturaVirtual, status, nivel };
  });

  const itens = itensBase;
  const gargalos = itensBase.filter(i => i.porUnidade > 0).sort((a, b) =>
    (a.capacidade - b.capacidade) || (a.saldoReal - b.saldoReal) || (a.saldoVirtual - b.saldoVirtual));
  const gargalo = gargalos[0];
  const criticos = itensBase.filter(i => i.nivel === 'vermelho').length;
  const atencao = itensBase.filter(i => i.nivel === 'amarelo').length;
  const ok = itensBase.filter(i => i.nivel === 'verde').length;
  const possivel = gargalo ? gargalo.capacidade : 0;
  document.getElementById('estCritTiles').innerHTML =
    tile('Joists produzidas', nf(totalJoists), `J01:${nf(totalJ01)} · J02:${nf(totalJ02)} · J03:${nf(totalJ03)} · J04:${nf(totalJ04)}`, 'var(--acento)') +
    tile('Posso produzir', nf(possivel), gargalo ? `limitado por ${esc(gargalo.codigo)}` : 'sem regra de material', possivel > 25 ? 'var(--verde)' : (possivel > 0 ? 'var(--amarelo)' : 'var(--vermelho)')) +
    tile('Item mais crítico', gargalo ? esc(gargalo.codigo) : '—', gargalo ? `real ${nf(gargalo.saldoReal)} · virtual ${nf(gargalo.saldoVirtual)}` : 'sem dados', gargalo && gargalo.nivel === 'verde' ? 'var(--verde)' : 'var(--vermelho)') +
    tile('Alertas', criticos + atencao, `${criticos} críticos · ${atencao} atenção · ${ok} OK`, criticos ? 'var(--vermelho)' : (atencao ? 'var(--amarelo)' : 'var(--verde)'));

  const isFixadorJoist = i => /^FJ/i.test(i.codigo) || ehFixadorCadastro({ codigo: i.codigo, material: i.descricao || '' });
  const termoCrit = ganNorm(document.getElementById('estCritFiltro')?.value || '');
  const filtrados = termoCrit ? itens.filter(i => ganNorm(`${i.codigo || ''} ${i.descricao || ''} ${i.status || ''}`).includes(termoCrit)) : itens;
  const ordenarCrit = lista => [...lista].sort((a, b) =>
    (a.capacidade - b.capacidade) || (a.saldoReal - b.saldoReal) || String(a.codigo).localeCompare(String(b.codigo)));
  const compEstrutura = ordenarCrit(filtrados.filter(i => i.porUnidade > 0 && !isFixadorJoist(i)));
  const fixJoist = ordenarCrit(filtrados.filter(i => i.porUnidade > 0 && isFixadorJoist(i)));
  const sorted = [...compEstrutura, ...fixJoist];
  const tabCrit = document.getElementById('tabEstCrit');
  const wrapCrit = tabCrit?.closest('.tabela-rolagem');
  if (wrapCrit && !document.getElementById('estCritFiltro')) {
    const filtro = document.createElement('div');
    filtro.className = 'filtros';
    filtro.innerHTML = '<label>Filtrar materiais críticos <input id="estCritFiltro" type="search" placeholder="código, descrição ou status"></label>';
    wrapCrit.parentNode.insertBefore(filtro, wrapCrit);
    filtro.querySelector('input').addEventListener('input', renderEstCriticos);
  }
  const linhaCrit = i => `<tr>
      <td><b>${esc(i.codigo)}</b></td><td>${esc(i.descricao)}</td>
      <td class="n">${i.porUnidade ? nf(i.porUnidade, 2) : '—'}</td>
      <td class="n">${nf(i.recebido)}</td>
      <td class="n">${i.teorico ? `<b>${nf(i.consumoVirtual)}</b><br><span class="nota">teórico premontagem ${nf(i.teorico)}</span>` : '—'}</td>
      <td class="n ${i.saldoVirtual < 0 ? 'valor-neg' : ''}"><b>${nf(i.saldoVirtual)}</b></td>
      <td class="n ${i.saldoReal < 0 ? 'valor-neg' : ''}"><b>${nf(i.saldoReal)}</b>${i.inventarioReal ? `<br><span class="nota">inventário ${esc(i.inventarioReal.data)}</span>` : `<br><span class="nota">recebido - baixa física</span>`}</td>
      <td class="n">${i.porUnidade ? nf(i.capVirtual) : '—'}</td>
      <td class="n">${i.porUnidade ? nf(i.capReal) : '—'}</td>
      <td class="n"><b>${i.porUnidade ? nf(i.capacidade) : '—'}</b></td>
      <td><span class="farol f-${i.nivel}">${esc(i.status)}</span></td></tr>`;
  let corpoCrit = '';
  if (compEstrutura.length) corpoCrit += `<tr class="grupo-item"><td colspan="11"><b>Componentes estruturais — Joists J01 / J02 / J03 / J04</b></td></tr>` + compEstrutura.map(linhaCrit).join('');
  if (fixJoist.length) corpoCrit += `<tr class="grupo-item"><td colspan="11"><b>Fixadores Joist (parafusos, porcas, arruelas)</b></td></tr>` + fixJoist.map(linhaCrit).join('');
  document.getElementById('tabEstCrit').innerHTML =
    `<thead><tr><th>Codigo</th><th>Descricao</th><th class="n">Por joist</th><th class="n">Recebido</th><th class="n">Consumo virtual</th><th class="n">Saldo virtual</th><th class="n">Estoque real</th><th class="n">Cap. virtual</th><th class="n">Cap. real</th><th class="n">Posso produzir</th><th>Status</th></tr></thead><tbody>` +
    (corpoCrit || '<tr><td colspan="11" class="vazio">Nenhum material encontrado para o filtro.</td></tr>') + '</tbody>';
}

// ------------------------------------------------------------ APONTAMENTO DE MONTAGEM
// Fonte única da montagem: cada apontamento (joists por quadrante, vigas por eixo/letra) soma na grade de produção
// (de onde vêm BM, cronograma e dashboards) e define os fixadores baixados no estoque.
// A empresa é indicada em cada clique ("pincel" na barra do topo): quem montou é quem entra no BM.
// Modos: 'mapa' (clicar na planta: 43 retângulos de joist por rua + quadrados de viga) e 'viga' (digitação por eixo).
const apEst = { modo: 'mapa', data: null, empresa: null, eixo: '11', sel: new Set(),
  mapaJ: new Map(), mapaV: new Map(), fase: 'fase1', zoom: (window.matchMedia && matchMedia('(max-width: 900px)').matches) ? 'grande' : 'normal', regular: false, obs: '',
  frente: new Map(), etapa: '', histSel: new Set(), histTodos: false, histFiltro: { emp: '', tipo: '', prod: '', ini: '', fim: '', q: '' }, histTotal: 0 };   // histSel = linhas marcadas em "Últimos apontamentos"; frente: chave `tipo|parte|trecho|etapa` -> empresa que montou
// Frentes montadas fora do plano das joists, extraídas do IFC (fechamento lateral, marquise e contraventamento).
const AP_FRENTE = { fech: 'FECHAMENTO', marq: 'MARQUISE', cont: 'CONTRAVENTAMENTO', telha: 'TELHA', perfil: 'PERFILAGEM', tfech: 'TELHAFECH' };
function frentesMontagem(refazer) {
  if (window._frentes) return window._frentes.frentes ? window._frentes : null;
  if (!window._frentes_pend) {
    window._frentes_pend = fetch(API + 'frentes-montagem', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null).then(j => { window._frentes = j || { frentes: {} }; });
  }
  window._frentes_pend.then(refazer);
  return null;
}
const apFrenteAtual = () => {
  const f = window._frentes && window._frentes.frentes;
  const frente = f ? f[{ fech: 'fechamento', marq: 'marquise', cont: 'contraventamento', telha: 'telha', perfil: 'perfilagem', tfech: 'telha_fechamento' }[apEst.modo]] : null;
  const etapa = frente?.etapas?.includes(apEst.etapa) ? apEst.etapa : frente?.etapas?.[0];
  return frente?.por_etapa?.[etapa] || frente;
};
const AP_TIPO = { VIGA_APOIO_MONTADA: 'Apoio', VIGA_INTERM_MONTADA: 'Intermediária', VIGA_VC01_MONTADA: 'VC01', VIGA_OITAO_MONTADA: 'Oitão' };
// geometria do mapa (px): cada rua tem 43 retângulos (joists); `passo` é a altura de cada um, em três tamanhos
const APM_PASSO = { compacto: 10, normal: 14, grande: 19, maximo: 26 };
const APM = { mEsq: 70, mTop: 44, pad: 6 };
const corSelEmp = emp => `var(${COR_EMP[emp] || '--acento'})`;

function apContexto(regras) {
  const cfg = regras.apontamento, crit = regras.criterio_por_letra, pos = regras.faixas_posicoes;
  const layout = Object.entries(regras.layout_joists || {}).filter(([f]) => f !== 'nota').flatMap(([f, ls]) => ls.map(l => ({ faixa: f, letra: l })));
  const aps = T.apontamentos || [];
  const joists = aps.filter(a => (a.tipo || '').toUpperCase() === 'JOIST');
  const vigas = aps.filter(a => (a.tipo || '').toUpperCase() === 'VIGA');
  const vigaMontada = new Map(vigas.map(a => [a.viga_id, a]));
  const porPos = new Map(), totalRua = new Map(), slotRow = new Map();
  joists.forEach(a => {
    const k = `${a.rua}/${a.faixa}/${a.letra}`, q = a.qtd || 0;
    porPos.set(k, (porPos.get(k) || 0) + q);
    totalRua.set(a.rua, (totalRua.get(a.rua) || 0) + q);
    if (a.slot) slotRow.set(`${a.rua}|${a.slot}`, a);
  });
  // registros antigos sem número de joist ocupam os primeiros retângulos livres da mesma viga de apoio
  joists.filter(a => !a.slot).forEach(a => {
    let n = a.qtd || 0;
    layout.forEach((p, i) => { if (n > 0 && p.faixa === a.faixa && p.letra === a.letra && !slotRow.has(`${a.rua}|${i + 1}`)) { slotRow.set(`${a.rua}|${i + 1}`, a); n--; } });
  });
  const vigaId = (eixo, letra) => `E${eixo}-${letra}-${crit[letra].viga}`;
  const ruas = cfg.eixos.slice(0, -1).map((e, i) => `${e}-${cfg.eixos[i + 1]}`);
  // eixos comuns: 13 vigas (letras A a H); oitões (eixos 01 e 20): 21 vigas, uma por trecho do IFC (regras.vigas_oitao)
  const oit = regras.vigas_oitao || { eixos: [], letras: [] };
  const ehOitao = eixo => oit.eixos.includes(eixo);
  const letrasBase = regras.letras_ordem || Object.keys(crit).filter(k => !crit[k].oitao);
  const letrasEixo = eixo => ehOitao(eixo) ? oit.letras : letrasBase;
  const letrasFaixa = (eixo, faixa) => ehOitao(eixo) ? oit.letras.filter(l => crit[l].faixa === faixa) : pos[faixa];
  const quadrante = (rua, faixa) => {
    const [a, b] = rua.split('-');
    const n = pos[faixa].reduce((s, l) => s + (porPos.get(`${rua}/${faixa}/${l}`) || 0), 0);
    const faltam = [a, b].flatMap(e => letrasFaixa(e, faixa).filter(l => !vigaMontada.has(vigaId(e, l))).map(l => vigaId(e, l)));
    return { n, faltam, liberado: !faltam.length };
  };
  const lim = regras.limites_ifc || {};
  return { cfg, crit, pos, layout, joists, vigas, vigaMontada, porPos, totalRua, slotRow, vigaId, ruas, quadrante, letras: letrasBase, letrasEixo, ehOitao, pilareteBaixa: oit.pilarete_baixa || [],
    limRua: lim.joists_por_rua_maximo || 43, limGalpao: lim.joists_no_galpao_maximo || 817,
    evento: cod => (regras.eventos || []).find(e => e.codigo === cod) || {} };
}

// Telhas: a empresa que monta é a que tem o serviço de instalação de telhas (Globo Aços); joists, vigas e as demais frentes: quem tem o içamento de joist
const apModoTelha = () => apEst.modo === 'telha' || apEst.modo === 'perfil';   // mapas das telhas e da perfilagem (Globo Aços)
const telhaEmpresas = () => M.empresas.filter(e => e.servicos.some(s => ehTelhar(ganNorm(s.nome)) || ganNorm(s.nome).includes('PERFILAGEM')));
const apModoGlobo = () => apModoTelha() || apEst.modo === 'tfech';   // modos de apontamento da Globo Aços (telhas, perfilagem e telhas do fechamento lateral)
const apEmpresas = ctx => {
  const suf = c => { const i = String(c).indexOf('-'); return i < 0 ? String(c) : String(c).slice(i + 1); };
  const atvs = bmTab('bm_atividades');
  let base, sv;
  if (apModoGlobo()) {
    base = telhaEmpresas();
    sv = new Set(M.empresas.flatMap(e => e.servicos).filter(s => ehTelhar(ganNorm(s.nome)) || ganNorm(s.nome).includes('PERFILA') || ganNorm(s.nome) === 'FECHAMENTO').map(s => ganNorm(s.nome)));
    ['3.2.1-01', '3.2.1-02', '3.2.2-01'].forEach(t => sv.add('#' + t));
  } else {
    sv = new Set([ctx.cfg.servico_joist, ctx.cfg.servico_viga].filter(Boolean).map(ganNorm));   // joist e vigas
    const fr = AP_FRENTE[apEst.modo] ? apFrenteAtual() : null; if (fr?.servico) sv.add(ganNorm(fr.servico));   // contraventamento, fechamento, marquise…
    base = M.empresas.filter(e => e.servicos.some(s => sv.has(ganNorm(s.nome))));
  }
  // também quem tem no catálogo do BM a atividade desse serviço (cadastrada ou copiada de outra empresa): entra como opção de quem montou
  const sufs = new Set(atvs.filter(a => a.controle && sv.has(ganNorm(a.controle))).map(a => suf(a.codigo)));
  sv.forEach(k => { if (k[0] === '#') sufs.add(k.slice(1)); });
  // e pelo nome da atividade no catálogo, conforme o mapa aberto
  const anexo = /MARQUISE|ECLUSA|PORTARIA|REFEIT|VESTI|PASSARELA|VIVENCIA/;
  const pNome = { fech: t => t.includes('FECHAMENTO LATERAL') && !t.includes('TELHA'), marq: t => t.includes('MARQUISE'), cont: t => t.includes('CONTRAVENT'),
    tfech: t => t.includes('FECHAMENTO') && t.includes('TELHA'), telha: t => t.includes('TELHA') && !t.includes('FECHAMENTO'), perfil: t => t.includes('PERFILA'),
    mapa: t => /JOIST|VIGA/.test(t) && !anexo.test(t), viga: t => /VIGA/.test(t) && !anexo.test(t) }[apEst.modo];
  const doCat = new Set(atvs.filter(a => (a.controle && sv.has(ganNorm(a.controle))) || sufs.has(suf(a.codigo)) || (pNome && pNome(ganNorm((a.item_desc || '') + ' ' + (a.atividade || ''))))).map(a => a.empresa));
  return M.empresas.filter(e => (base.includes(e) || doCat.has(e.nome)) && !empInativa(e.nome));
};
const apEmpresasDe = servico => M.empresas.filter(e => e.servicos.some(s => s.nome === servico));

function apGarantirEstado(ctx) {
  if (!apEst.data) apEst.data = M.datas.includes(ref) ? ref : (M.datas.filter(d => d <= hoje()).pop() || M.datas[0]);
  if (!apEmpresas(ctx).some(e => e.nome === apEst.empresa)) apEst.empresa = null;
  if (!apEst.empresa && apModoGlobo() && apEmpresas(ctx).length === 1) apEst.empresa = apEmpresas(ctx)[0].nome;   // só a Globo monta telhas
  if (!ctx.cfg.eixos.includes(apEst.eixo)) apEst.eixo = ctx.cfg.eixos[0];
}

// Seleção atual convertida em peças (cada uma com a empresa que montou) e em grupos empresa + serviço.
// Código do material -> nome legível (do catálogo de materiais e das descrições nas regras de baixa).
function codigosBaixa(regras) {
  const n = {};
  (regras.eventos || []).forEach(e => (e.baixa || []).concat(e.baixa_por_joist || [])
    .forEach(b => { if (b.codigo && b.descricao) n[b.codigo] = b.descricao; }));
  Object.values(regras.consumo_por_servico || {}).forEach(s => {
    const grupos = [s.por_peca, ...Object.values(s.por_etapa || {})].filter(Boolean);
    grupos.forEach(g => Object.values(g).forEach(lista => lista.forEach(b => { if (b.descricao) n[b.codigo] = b.descricao; })));
    (s.itens || []).forEach(b => { if (b.descricao) n[b.codigo] = b.descricao; });
  });
  (EP ? EP.materiais || [] : []).forEach(m => { if (m.tag && m.produto) n[m.tag] = m.produto; });
  return n;
}

function apSelecao(ctx) {
  const extrasJ = (ctx.evento('JOIST_ICADA').baixa_por_joist || []).filter(b => b.codigo !== 'PARAFUSO_FIX_JOIST');
  const joists = [], vigas = [];
  if (apEst.modo === 'mapa') {
    apEst.mapaJ.forEach((emp, k) => { const [rua, slot] = k.split('|'), p = ctx.layout[+slot - 1]; joists.push({ rua, slot: +slot, faixa: p.faixa, letra: p.letra, n: 1, emp }); });
    apEst.mapaV.forEach((emp, k) => { const [eixo, letra] = k.split('|'); vigas.push({ eixo, letra, emp }); });
  } else if (apEst.modo === 'viga') apEst.sel.forEach(l => vigas.push({ eixo: apEst.eixo, letra: l, emp: apEst.empresa }));
  const frente = [];
  apEst.frente.forEach((emp, k) => { const [tipo, parte, trecho, etapa] = k.split('|'); frente.push({ tipo, parte, trecho, etapa, emp }); });

  const grupos = new Map(), baixa = new Map(), estrutura = new Map();
  const soma = (cod, q) => baixa.set(cod, (baixa.get(cod) || 0) + q);
  const grupo = (emp, servico) => { const k = (emp || '') + '|' + servico; if (!grupos.has(k)) grupos.set(k, { emp, servico, delta: 0 }); return grupos.get(k); };
  joists.forEach(j => {
    grupo(j.emp, ctx.cfg.servico_joist).delta += 1;
    soma(ctx.crit[j.letra].parafuso, 8);
    extrasJ.forEach(b => soma(b.codigo, b.quantidade));
  });
  vigas.forEach(v => {
    grupo(v.emp, ctx.cfg.servico_viga).delta += 1;
    (ctx.evento(ctx.crit[v.letra].evento_viga).baixa || []).forEach(b => soma(b.codigo, b.quantidade));
    // oitão: a viga que cobre o pilarete baixa as porcas e arruelas Ø3/4" dele (posição lida do IFC)
    const npil = (ctx.crit[v.letra].pilaretes || []).length;
    if (npil) (ctx.pilareteBaixa || []).forEach(b => soma(b.codigo, b.quantidade * npil));
  });
  const fs = (window._frentes || {}).frentes || {};
  const regras = window._regras_baixa || {};
  let nTelFech = 0, m2TelFech = 0;   // telhas do fechamento lateral selecionadas e o m² delas (cada telha vale o m² do comprimento dela)
  frente.forEach(f => {
    const chaveF = FRENTE_CHAVE[f.tipo];
    const cfgF = fs[chaveF]?.por_etapa?.[f.etapa] || fs[chaveF] || {};
    // no contraventamento a "etapa" guarda o trecho do kit, não um serviço
    let nTel = 1;
    if (f.tipo === 'TELHAFECH') {   // telhas do fechamento lateral: a célula é o trecho e leva todas as telhas dele
      const cel = ((cfgF.partes || []).find(p => p.id === f.parte)?.celulas || []).find(c => c.trecho === f.trecho);
      nTel = (cel && cel.total) || 1;
      nTelFech += nTel;
      m2TelFech += (cel && cel.m2) || apTelhaM2(cfgF);
    }
    if (f.tipo === 'CONTRAVENTAMENTO') nTel = apContravUnid(f.parte);   // kit em X = 2 un; CTH06 = 1 un; TP = 0
    const gSel = grupo(f.emp, chaveF === 'contraventamento' ? 'CONTRAVENTAMENTO' : (f.etapa || cfgF.servico || null));
    gSel.delta += nTel;
    if (f.tipo === 'TELHAFECH') gSel.m2 = (gSel.m2 || 0) + (((cfgF.partes || []).find(p => p.id === f.parte)?.celulas || []).find(c => c.trecho === f.trecho)?.m2 || apTelhaM2(cfgF));
    fixadoresDoTrecho(f.tipo, f.parte, f.trecho, f.etapa, regras).forEach(b => soma(b.codigo, b.quantidade));
    estruturaDoTrecho(f.tipo, f.parte, f.trecho, f.etapa, regras).forEach(b => estrutura.set(b.produto, (estrutura.get(b.produto) || 0) + b.quantidade));
  });
  const porEmp = {};
  [...joists, ...vigas, ...frente].forEach(x => porEmp[x.emp || '?'] = (porEmp[x.emp || '?'] || 0) + 1);
  return { joists, vigas, frente, grupos: [...grupos.values()], baixa, estrutura, porEmp,
    semEmpresa: [...joists, ...vigas, ...frente].some(x => !x.emp),
    nJ: joists.length, nV: vigas.length, nF: frente.length, nTelFech, m2TelFech };
}

function apEfeitosHtml(regras, ctx) {
  const sel = apSelecao(ctx);
  if (!sel.nJ && !sel.nV && !sel.nF) return '<p class="vazio">Selecione as peças para ver o efeito na produção, no BM e no estoque.</p>';
  const data = apEst.data, somar = !apEst.regular, itens = [], avisos = [];
  if (sel.semEmpresa) avisos.push('Indique a empresa que montou (barra no topo) antes de salvar.');
  sel.grupos.filter(g => g.emp).forEach(g => {
    if (!g.servico) {
      return;
    }
    const e = empresa(g.emp), col = e && colDe(e, g.servico);
    const meta = M.metas.find(m => m.empresa === g.emp && m.servico === g.servico && m.inicio <= data && m.fim >= data);
    let t = `<b>${esc(g.emp)} · ${esc(cap(g.servico))}:</b> `;
    const ehFech = apEst.modo === 'tfech' && sel.nTelFech > 0;   // telhas do fechamento lateral: o grupo é o serviço FECHAMENTO da Globo
    const ehTel = ehFech || ehTelhar(ganNorm(g.servico || '')) || ganNorm(g.servico || '').includes('PERFILAGEM'), frT = ((window._frentes || {}).frentes || {})[ehFech ? 'telha_fechamento' : 'telha'];
    const dl = ehFech && g.m2 ? g.m2 : g.delta * (ehTel ? (frT ? apTelhaM2(frT) : 86) : 1), m2f = g.delta ? dl / g.delta : 1;   // telhas e perfilagem: lançamento em m² (cada faixa = 177,32 × 0,485; telha de fechamento = contrato ÷ telhas do IFC)
    if (somar) {
      t += ehTel ? `+${nf(dl, 1)} m² em ${fdA(data)} (${nf(g.delta)} ${ehFech ? 'telha(s), conforme o comprimento de cada uma' : 'faixa(s)'}${ehFech ? '' : ` × ${nf(m2f, 2)} m²`}), em Lançamentos e na medição do BM.` : `+${nf(g.delta)} em ${fdA(data)}.`;
      if (meta && col) {
        const real = soma(e, col, meta.inicio, meta.fim), alvo = metaSemanaTotal(meta);
        t += ` Semana ${nf(real, ehTel ? 1 : 0)} → ${nf(real + dl, ehTel ? 1 : 0)} de ${nf(alvo, 1)} previstos${alvo ? ` (${nf((real + dl) / alvo * 100, 0)}%)` : ''}.`;
      } else t += ' Sem meta para essa semana.';
    } else t += `${nf(dl, ehTel ? 1 : 0)} em regularização (já estão no Lançamentos).`;
    const ats = g.servico === 'CONTRAVENTAMENTO' ? [apContravAtiv(g.emp)].filter(Boolean) : bmAtiv(g.emp).filter(a => a.controle === g.servico);
    const perBm = bmPeriodos(g.emp).find(p => data >= p.ini && data <= p.fim);
    if (ats.length) {
      const a = ats[0], acum = bmRealizado(a, '9999-12-31');
      t += ` <b>BM:</b> ${esc(a.atividade)} ${somar ? `${nf(acum, 1)} → ${nf(acum + dl, 1)}` : nf(acum, 1)} de ${nf(a.qtd, 1)} ${esc(a.unidade || '')}${perBm ? ` (BM${perBm.n} ${perBm.fechado ? 'fechado' : 'em aberto'})` : ''}.`;
    }
    if (somar && perBm && perBm.fechado) avisos.push(`${g.emp}: a data cai no BM${perBm.n}, já fechado; a produção entra como ajuste no BM em aberto.`);
    itens.push(t);
  });
  const nomes = codigosBaixa(regras);
  const baixa = [...sel.baixa].filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]);
  itens.push(baixa.length
    ? `<b>Estoque (baixa automática):</b> ${baixa.map(([c, q]) => `${esc(nomes[c] || c)} <b>×${nf(q)}</b>`).join(' · ')}.`
    : '<b>Estoque:</b> nenhum fixador mapeado para esta seleção.');
  const estr = [...sel.estrutura].filter(([, q]) => q > 0);
  if (estr.length) itens.push(`<b>Estrutura que baixa do estoque (TAGs de Materiais):</b> ${estr.map(([p, q]) => `${esc(cap(p))} <b>×${nf(q)}</b>`).join(' · ')}. A baixa é repartida entre as TAGs de cada produto na proporção do planejado; o suporte de terça (ST) baixa junto com as terças. A telha não entra aqui: é da Globo Aços (Telhas de fechamento).`);


  const idsSel = new Set(sel.vigas.map(v => ctx.vigaId(v.eixo, v.letra)));
  const quads = new Set(sel.joists.map(j => `${j.rua}/${j.faixa}`));
  quads.forEach(k => {
    const [rua, faixa] = k.split('/'), q = ctx.quadrante(rua, faixa);
    const falta = q.faltam.filter(id => !idsSel.has(id));
    if (falta.length) avisos.push(`Rua ${rua} faixa ${faixa}: vigas ainda não apontadas (${falta.join(', ')}).`);
  });
  return `<ul class="ap-efeitos">${itens.map(t => `<li>${t}</li>`).join('')}</ul>` +
    (avisos.length ? `<ul class="alertas">${avisos.map(a => `<li><span class="farol f-amarelo">Atenção</span><span>${esc(a)}</span></li>`).join('')}</ul>` : '');
}

function apResumoTxt(ctx) {
  const s = apSelecao(ctx);
  if (!s.nJ && !s.nV && !s.nF) return 'Nada selecionado';
  const emps = Object.entries(s.porEmp).map(([e, n]) => `${e === '?' ? 'sem empresa' : e} ${nf(n)}`).join(' · ');
  const frT = apModoTelha() ? apFrenteAtual() : null, frF = apEst.modo === 'tfech' ? apFrenteAtual() : null;
  const partes = [s.nJ ? `${nf(s.nJ)} joist(s)` : '', s.nV ? `${nf(s.nV)} viga(s)` : '',
    s.nF ? (frF ? `${nf(s.nTelFech)} telha(s) em ${nf(s.nF)} trecho(s) ≈ ${nf(s.m2TelFech, 1)} m²` : frT ? `${nf(s.nF)} telha(s) ≈ ${nf(s.nF * apTelhaM2(frT), 1)} m²` : `${nf(s.nF)} trecho(s)`) : ''].filter(Boolean);
  return `Seleção: ${partes.join(' · ')} (${emps})`;
}

// Barra fixa no topo: empresa que montou (vale para os próximos cliques), resumo e ações.
function apBarraHtml(ctx) {
  if (apEst.modo === 'geral') return '<span class="nota">Mapa geral: só consulta. Para apontar, escolha um dos mapas acima.</span>';
  if (apEst.modo === 'anex') {   // anexos: a empresa que montou filtra as atividades do prédio (inclusive a de execução recebida por transferência)
    if (!AX.predio && AX.dados) AX.predio = Object.keys(AX.dados.predios || {})[0] || '';
    const emps = axEmpresasPredio();
    return `<span class="ap-pincel"><span class="ap-pincel-rot">Empresa que montou</span>
      <span class="seg" id="segAxEmp"><button type="button" data-ax-emp="" class="${AX.emp ? '' : 'ativa'}">Pela atividade</button>${emps.map(e => `<button type="button" data-ax-emp="${esc(e)}" class="${e === AX.emp ? 'ativa' : ''}" style="--c:${corEmp(e)}">${esc(e)}</button>`).join('')}</span></span>
    <span class="ap-resumo">${AX.sel.size ? `${nf(AX.sel.size)} peça(s) selecionada(s)` : 'Nada selecionado'}</span>
    <span class="ap-botoes"><button class="btn" type="button" data-ax-limpar ${AX.sel.size ? '' : 'disabled'}>Limpar seleção</button><button class="btn primario" type="button" data-ax-salvar ${AX.sel.size && AX.atividade ? '' : 'disabled'}>Salvar apontamento</button></span>`;
  }
  const emps = apEmpresas(ctx);
  return `<span class="ap-pincel ${apEst.empresa ? '' : 'pede'}"><span class="ap-pincel-rot">Empresa que montou</span>
      <span class="seg" id="segApEmp">${emps.map(e => `<button data-ap-emp="${esc(e.nome)}" class="${e.nome === apEst.empresa ? 'ativa' : ''}" style="--c:${corEmp(e.nome)}">${esc(e.nome)}</button>`).join('')}</span>
      ${apEst.empresa ? '' : '<span class="nota">escolha antes de clicar</span>'}</span>
    <span id="apResumo" class="ap-resumo">${apResumoTxt(ctx)}</span>
    <span class="ap-botoes"><button class="btn" id="apLimpar">Limpar seleção</button><button class="btn primario" id="apSalvar">Salvar apontamento</button></span>`;
}

function apFormHtml(regras, ctx) {
  const s = apEst;
  const data = `<label class="rot-sel">Data <input type="date" id="apData" value="${s.data}" min="${M.datas[0]}" max="${M.datas[M.datas.length - 1]}"></label>`;
  const rodape = `<label class="ap-check"><input type="checkbox" id="apRegular" ${s.regular ? 'checked' : ''}> Regularização: já está no Lançamentos, não somar de novo na produção</label>
    <input type="text" id="apObs" class="input-filtro" placeholder="Observação / nº RDO" value="${esc(s.obs)}">`;
  let h = '';
  if (s.modo in AP_FRENTE) {
    const fr = apFrenteAtual();
    h += `<div class="ap-linha">${data}</div>
      <p class="nota">${s.modo === 'tfech' ? `Escolha a empresa na barra do topo e marque os trechos (vão do lado A/H ou faixa do oitão) cujas telhas do fechamento lateral foram instaladas: ${fr ? nf(fr.total) : '—'} telhas do projeto (IFC) em ${fr ? nf(fr.partes.reduce((n, p) => n + p.celulas.length, 0)) : '—'} trechos. Cada trecho lança todas as telhas dele, em m², no serviço FECHAMENTO e na medição (BM, GLO-3.2.2-01).` : s.modo === 'telha' || s.modo === 'perfil' ? `Escolha a empresa na barra do topo e marque no mapa abaixo ${s.modo === 'perfil' ? 'a perfilagem feita' : 'as telhas montadas'}: ${fr ? nf(fr.total) : '—'} faixas ao longo do galpão.` : `Escolha a empresa na barra do topo${fr && fr.etapas ? ', a etapa no mapa' : ''} e clique nos trechos montados. ${esc(fr ? fr.titulo : '')} vem do IFC do galpão: ${fr ? nf(fr.total) : '—'} peças.`}</p>
      <div class="ap-linha">${rodape}</div>`;
  } else if (s.modo === 'mapa') {
    h += `<div class="ap-linha">${data}</div>
      <p class="nota">Escolha a empresa na barra do topo e clique nos retângulos (joists) e nos quadrados (vigas) do mapa; dá para arrastar o mouse sobre várias joists. Cada peça fica com a empresa escolhida no momento do clique; dá para alternar entre EJ e CMM no mesmo salvamento.</p><div class="ap-linha">${rodape}</div>`;
  } else {
    h += `<div class="ap-linha">${data}
      <label class="rot-sel">Eixo <select id="apEixo">${ctx.cfg.eixos.map(x => `<option ${x === s.eixo ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <p class="nota">Marque as vigas montadas neste eixo (a empresa é a da barra do topo). Cada viga só pode ser apontada uma vez; o kit de fixadores vem do tipo.</p>
      <div class="ap-chips">${ctx.letrasEixo(s.eixo).map(l => {
        const c = ctx.crit[l], m = ctx.vigaMontada.get(ctx.vigaId(s.eixo, l));
        return `<button type="button" class="ap-chip ${s.sel.has(l) ? 'sel' : ''} ${m ? 'feita' : ''}" data-ap-letra="${l}" ${m ? 'disabled' : ''}
          title="${m ? `Montada em ${fdA(m.data)} (${esc(m.empresa || '')})` : ''}"><b>${l}</b><small>${c.viga} · ${AP_TIPO[c.evento_viga]}</small>${m ? '<small>✓ ' + fd(m.data) + '</small>' : ''}</button>`;
      }).join('')}</div><div class="ap-linha">${rodape}</div>`;
  }
  return h;
}

// ---- mapa em planta: eixos na horizontal, estações de viga (A, B, BC, C ... H) na vertical
function apMapaSvg(ctx) {
  const eixos = apEst.fase === 'fase1' ? ctx.cfg.eixos.filter(e => +e >= 11) :
                apEst.fase === 'fase2' ? ctx.cfg.eixos.filter(e => +e <= 11) :
                ctx.cfg.eixos;
  const passo = APM_PASSO[apEst.zoom] || APM_PASSO.normal, { mEsq, mTop, pad } = APM;
  const n = ctx.layout.length, altRua = n * passo, barH = passo - 3, colW = Math.round(passo * 7 + 6);
  // estações de viga alinhadas aos retângulos: cada faixa ocupa o trecho dos seus joists (em unidades de joist)
  const posL = {};
  let acum = 0;
  Object.entries(ctx.pos).forEach(([f, ps]) => {
    const qtd = ctx.layout.filter(p => p.faixa === f).length;
    posL[ps[0]] = acum; posL[ps[ps.length - 1]] = acum + qtd;
    ps.slice(1, -1).forEach(l => posL[l] = acum + qtd / 2);
    acum += qtd;
  });
  const yEst = l => mTop + posL[l] * passo;
  // oitão: a viga fica no meio do trecho entre as estações do projeto (A, A1, A2, A3, B, B1 ... G3, H),
  // interpolado entre as estações de letra (A=0, B=4, C=7, D=10, E=13, F=16, G=19, H=23)
  const ANC = [['A', 0], ['B', 4], ['C', 7], ['D', 10], ['E', 13], ['F', 16], ['G', 19], ['H', 23]];
  const yOitao = m => {
    for (let i = 1; i < ANC.length; i++) if (m <= ANC[i][1]) { const [l0, i0] = ANC[i - 1], [l1, i1] = ANC[i]; return yEst(l0) + (yEst(l1) - yEst(l0)) * (m - i0) / (i1 - i0); }
    return yEst('H');
  };
  const xEixo = e => mEsq + eixos.indexOf(e) * colW;
  const larg = mEsq + (eixos.length - 1) * colW + 36, alt = mTop + altRua + 40;
  const ruas = eixos.slice(0, -1).map((e, i) => `${e}-${eixos[i + 1]}`);
  const yFim = mTop + altRua;
  const selRua = new Map();
  apEst.mapaJ.forEach((emp, k) => { const r = k.split('|')[0]; selRua.set(r, (selRua.get(r) || 0) + 1); });
  const s = [`<svg class="apm" viewBox="0 0 ${larg} ${alt}" width="${larg}" height="${alt}" role="img" aria-label="Mapa de montagem: 43 joists por rua, eixos por estações de viga">`];

  Object.entries(ctx.pos).forEach(([f, ps]) => {
    const y0 = yEst(ps[0]), y1 = yEst(ps[ps.length - 1]);
    s.push(`<rect class="apm-faixa" x="${mEsq}" y="${y0}" width="${(eixos.length - 1) * colW}" height="${y1 - y0}"/>`);
    s.push(`<text class="apm-faixa-rot" x="12" y="${(y0 + y1) / 2 + 4}">${f}</text>`);
  });
  eixos.forEach(e => {
    const x = xEixo(e);
    s.push(`<line class="apm-eixo" x1="${x}" x2="${x}" y1="${mTop}" y2="${yFim}"/>`);
    s.push(`<g class="apm-eixo-rot" data-ap-eixosel="${e}"><title>Eixo ${e}${ctx.ehOitao(e) ? ` (oitão, ${ctx.letrasEixo(e).length} vigas)` : ''}: clique para marcar todas as vigas pendentes</title><circle cx="${x}" cy="${mTop - 22}" r="12"/><text x="${x}" y="${mTop - 18}" text-anchor="middle">${e}</text></g>`);
  });
  ctx.letras.forEach(l => s.push(`<text class="apm-est-rot" x="${mEsq - 10}" y="${yEst(l) + 3}" text-anchor="end">${l}</text>`));

  ruas.forEach((rua, i) => {
    const xl = xEixo(eixos[i]) + pad, xr = xEixo(eixos[i + 1]) - pad;
    for (let k = 1; k <= n; k++) {
      const p = ctx.layout[k - 1], row = ctx.slotRow.get(`${rua}|${k}`), emp = apEst.mapaJ.get(`${rua}|${k}`);
      const estMontado = row?.empresa || null;
      const est = row ? 'feita' : emp ? 'sel' : 'pend', y = mTop + (k - 1) * passo + 1.5, c = ctx.crit[p.letra];
      const info = `Rua ${rua} · joist ${k} de ${n} · faixa ${p.faixa} · apoio ${p.letra} (${c.viga} · ${AP_TIPO[c.evento_viga]}) · parafuso ${c.parafuso} · ` +
        (row ? `montada${row.empresa ? ' (' + row.empresa + ')' : ''}${row.data ? ' em ' + fdA(row.data) : ''}` : emp ? `selecionada (${emp})` : 'pendente');
      const estilo = est === 'sel' ? `style="--sel:${corSelEmp(emp)}"` : est === 'feita' && estMontado ? `style="--sel:${corSelEmp(estMontado)}"` : '';
      s.push(`<g class="apm-slot ${est}" ${estilo} data-ap-slot="${rua}|${k}" data-ap-info="${esc(info)}">` +
        `<rect class="hit" x="${xl}" y="${y - 1.5}" width="${xr - xl}" height="${passo}"/><rect class="bar" x="${xl}" y="${y}" width="${xr - xl}" height="${barH}" rx="3"/></g>`);
    }
    const tot = ctx.totalRua.get(rua) || 0, sr = selRua.get(rua) || 0, xm = (xEixo(eixos[i]) + xEixo(eixos[i + 1])) / 2;
    const cls = tot + sr > ctx.limRua ? 'exc' : tot >= ctx.limRua ? 'ok' : tot + sr > 0 ? 'parc' : '';
    s.push(`<text class="apm-rua-tot ${cls}" x="${xm}" y="${yFim + 30}" text-anchor="middle">${tot}${sr ? '+' + sr : ''}/${ctx.limRua}<title>Rua ${rua}: ${tot} joists apontadas${sr ? ', ' + sr + ' selecionadas' : ''} de ${ctx.limRua} previstas</title></text>`);
  });
  s.push(`<text class="apm-est-rot" x="${mEsq - 10}" y="${yFim + 30}" text-anchor="end">joists/rua</text>`);

  eixos.forEach(e => ctx.letrasEixo(e).forEach(l => {
    const id = ctx.vigaId(e, l), m = ctx.vigaMontada.get(id), c = ctx.crit[l], emp = apEst.mapaV.get(`${e}|${l}`);
    const yv = c.oitao ? yOitao(c.posicao_estacao) : yEst(l);
    const estMontado = m?.empresa || null;
    const est = m ? 'feita' : emp ? 'sel' : 'pend';
    const peq = c.oitao || c.evento_viga === 'VIGA_INTERM_MONTADA', tam = peq ? 9 : 13;
    const info = `${id} · ${c.oitao ? `oitão eixo ${e}, trecho ${l}${c.pilaretes?.length ? ' (cobre pilarete ' + c.pilaretes.join(', ') + ')' : ''} · ` : ''}${AP_TIPO[c.evento_viga]} · ` + (m ? `montada${m.empresa ? ' (' + m.empresa + ')' : ''}${m.data ? ' em ' + fdA(m.data) : ''}` : emp ? `selecionada (${emp})` : 'pendente');
    const estilo = est === 'sel' ? `style="--sel:${corSelEmp(emp)}"` : est === 'feita' && estMontado ? `style="--sel:${corSelEmp(estMontado)}"` : '';
    s.push(`<g class="apm-viga ${est} ${peq ? 'interm' : ''}" ${estilo} data-ap-viga="${e}|${l}" data-ap-info="${esc(info)}">` +
      `<rect x="${xEixo(e) - tam / 2 - 3}" y="${yv - tam / 2 - 3}" width="${tam + 6}" height="${tam + 6}" class="hit"/><rect class="q" x="${xEixo(e) - tam / 2}" y="${yv - tam / 2}" width="${tam}" height="${tam}" rx="2"/></g>`);
  }));
  return s.join('') + '</svg>';
}

// Mapa de uma frente: uma linha por parte (lado A, lado H, oitão, faixa...) e uma célula por trecho montável.
// Cada célula traz as peças do IFC daquele trecho; clicar seleciona com a empresa escolhida na barra do topo.
// Contraventamento em vista elevada: eixos na horizontal, estações de letra (A no topo a H na base)
// na vertical, e um X em cada painel contraventado — a mesma leitura do OF.198-MET-DM-001.
// Mapa na escala do projeto: as posições de cada eixo e de cada estação vêm da malha do IFC (mm),
// então os vãos saem como no desenho — 9.000 e 13.500 m entre eixos, 8.380 entre estações e 4.190
// junto às bordas. Três escalas mudam só quantos milímetros cabem em cada pixel.
const APC_MM_PX = { compacto: 420, normal: 350, grande: 245 };
const APC = { mEsq: 54, mTop: 78, mBase: 32 };
// Contraventamento em Lançamentos, conforme o contrato: kit em X (CTH01 a CTH05) = 2 un; CTH06 ("C") = 1 un; tirante TP ("T") = 0
const apContravUnid = marca => { const m = String(marca || '').toUpperCase(); return m.startsWith('TP') ? 0 : m === 'CTH06' ? 1 : 2; };
const apContravAtiv = emp => bmAtiv(emp).find(a => !a.controle && /CONTRAVENT/.test(ganNorm(a.atividade || '')) && /PILAR/.test(ganNorm(a.atividade || '')));
const APC_COR = { CTH01: 'var(--acento)', CTH02: 'var(--fg2)', CTH03: 'var(--acento)',
  CTH04: 'var(--fg2)', CTH05: 'var(--amarelo)' };
const apcChave = (marca, rua, trecho) => `${marca}|${rua}|${trecho}`;

// Cruzamentos e inclinações extraídos das marcas da planta OF.198-MET-DM-001 R01.
const APC_CRUZES = {
  "01-02": {"CTH02|A-A1":[6661,1784],"CTH02|A-A2":[9553,1784],"CTH02|A1-A3":[13738,1712],"CTH02|A2-B":[17882,1784],"CTH02|A3-B":[22066,1784],"CTH02|A3-B1":[26260,1784],"CTH02|B-B1":[30506,1784],"CTH02|B-B2":[34620,1784],"CTH02|B1-B2":[38852,1784],"CTH02|B1-C":[43643,1784],"CTH02|B2-C":[47178,1784],"CTH02|B2-C1":[51377,1784],"CTH02|C-C1":[55552,1784],"CTH02|C-C2":[59763,1784],"CTH02|C1-C2":[63915,1784],"CTH02|C1-D":[68184,1784],"CTH02|C2-D":[72337,1784],"CTH02|C2-D1":[76550,1784],"CTH02|D-D1":[80774,1784],"CTH02|D-D2":[84885,1784],"CTH02|D1-E":[91255,1784],"CTH02|D2-E":[95404,1784],"CTH02|D2-E1":[99711,1784],"CTH02|E-E1":[103897,1784],"CTH02|E-E2":[108615,1784],"CTH02|E1-E2":[112244,1784],"CTH02|E1-F":[116444,1784],"CTH02|E2-F":[120614,1784],"CTH02|E2-F1":[124731,1784],"CTH02|F-F1":[128956,1784],"CTH02|F-F2":[133174,1784],"CTH02|F1-F2":[137294,1784],"CTH02|F1-G":[141532,1784],"CTH02|F2-G":[145750,1784],"CTH02|F2-G1":[149881,1784],"CTH02|G-G1":[154089,1784],"CTH02|G-G2":[158263,1784],"CTH02|G1-G3":[162420,1712],"CTH02|G2-H":[166517,1784],"CTH02|G3-H":[170635,1784],"CTH01|A-A1":[1306,1482],"CTH01|G3-H":[174608,1482]},
  "04-05": {"CTH03|A-A2":[6032,4302],"CTH03|G2-H":[171399,4302],"CTH04|A1-B":[13721,3593],"CTH04|A3-B1":[22004,3664],"CTH04|B-B2":[30401,3664],"CTH04|B1-C":[38805,3664],"CTH04|B2-C1":[47117,3664],"CTH04|C-C2":[55558,3664],"CTH04|C1-D":[63929,3664],"CTH04|C2-D1":[72386,3664],"CTH04|D2-E1":[103819,3664],"CTH04|E-E2":[112197,3664],"CTH04|E1-F":[120569,3664],"CTH04|E2-F1":[128966,3664],"CTH04|F-F2":[137311,3664],"CTH04|F1-G":[145647,3664],"CTH04|F2-G1":[154080,3664],"CTH04|G-G3":[162196,3593],"CTH05|D-D2":[81772,4607],"CTH05|D1-E":[94358,4607]},
  "07-08": {"CTH04|A1-B":[15186,3593],"CTH04|A3-B1":[23476,3664],"CTH04|B-B2":[31873,3664],"CTH04|B1-C":[40271,3664],"CTH04|B2-C1":[48616,3664],"CTH04|C-C2":[57013,3664],"CTH04|C1-D":[65385,3664],"CTH04|C2-D1":[73782,3664],"CTH04|D2-E1":[105139,3664],"CTH04|E-E2":[113521,3664],"CTH04|E1-F":[121883,3664],"CTH04|E2-F1":[130320,3664],"CTH04|F-F2":[138678,3664],"CTH04|F1-G":[147075,3664],"CTH04|F2-G1":[155525,3664],"CTH04|G-G3":[163840,3593],"CTH05|D-D2":[83139,4607],"CTH05|D1-E":[95738,4607],"CTH03|A-A2":[6074,4302],"CTH03|G2-H":[171306,4302]},
  "09-10": {"CTH04|A1-B":[13707,3593],"CTH04|A3-B1":[21989,3664],"CTH04|B-B2":[30386,3664],"CTH04|B1-C":[38783,3664],"CTH04|B2-C1":[47129,3664],"CTH04|C-C2":[55497,3664],"CTH04|C1-D":[63868,3664],"CTH04|C2-D1":[72265,3664],"CTH04|D2-E1":[103770,3664],"CTH04|E-E2":[112167,3664],"CTH04|E1-F":[120538,3664],"CTH04|E2-F1":[128936,3664],"CTH04|F-F2":[137281,3664],"CTH04|F1-G":[145678,3664],"CTH04|F2-G1":[153986,3664],"CTH04|G-G3":[162340,3593],"CTH05|D-D2":[81716,4607],"CTH05|D1-E":[94317,4607],"CTH03|A-A2":[6051,4302],"CTH03|G2-H":[171417,4302]},
  "11-12": {"CTH03|A-A2":[6109,4302],"CTH03|G2-H":[171180,4302],"CTH04|A1-B":[13562,3593],"CTH04|A3-B1":[21836,3664],"CTH04|B-B2":[30233,3664],"CTH04|B1-C":[38630,3664],"CTH04|B2-C1":[46976,3664],"CTH04|C-C2":[55373,3664],"CTH04|C1-D":[63744,3664],"CTH04|C2-D1":[72142,3664],"CTH04|D2-E1":[103507,3664],"CTH04|E-E2":[111905,3664],"CTH04|E1-F":[120276,3664],"CTH04|E2-F1":[128673,3664],"CTH04|F-F2":[137019,3664],"CTH04|F1-G":[145416,3664],"CTH04|F2-G1":[153813,3664],"CTH04|G-G3":[162040,3593],"CTH05|D-D2":[81316,4607],"CTH05|D1-E":[93998,4607]},
  "13-14": {"CTH04|A1-B":[13679,3593],"CTH04|A3-B1":[22010,3664],"CTH04|B-B2":[30408,3664],"CTH04|B1-C":[38805,3664],"CTH04|B2-C1":[47150,3664],"CTH04|C-C2":[55548,3664],"CTH04|C1-D":[63919,3664],"CTH04|C2-D1":[72316,3664],"CTH04|D2-E1":[103772,3664],"CTH04|E-E2":[112190,3664],"CTH04|E1-F":[120562,3664],"CTH04|E2-F1":[128959,3664],"CTH04|F-F2":[137304,3664],"CTH04|F1-G":[145702,3664],"CTH04|F2-G1":[154099,3664],"CTH04|G-G3":[162458,3593],"CTH05|D-D2":[81705,4607],"CTH05|D1-E":[94332,4607],"CTH03|A-A2":[6085,4302],"CTH03|G2-H":[171414,4302]},
  "16-17": {"CTH04|A1-B":[13717,3593],"CTH04|A3-B1":[21998,3664],"CTH04|B-B2":[30396,3664],"CTH04|B1-C":[38793,3664],"CTH04|B2-C1":[47138,3664],"CTH04|C-C2":[55536,3664],"CTH04|C1-D":[63854,3664],"CTH04|C2-D1":[72251,3664],"CTH04|D2-E1":[103697,3664],"CTH04|E-E2":[112094,3664],"CTH04|E1-F":[120465,3664],"CTH04|E2-F1":[128912,3664],"CTH04|F-F2":[137257,3664],"CTH04|F1-G":[145655,3664],"CTH04|F2-G1":[154052,3664],"CTH04|G-G3":[162411,3593],"CTH05|D-D2":[81156,4607],"CTH05|D1-E":[93755,4607],"CTH03|A-A2":[6112,4302],"CTH03|G2-H":[171358,4302]},
  "19-20": {"CTH02|A-A1":[6616,1784],"CTH02|A-A2":[9556,1784],"CTH02|A1-A3":[13691,1712],"CTH02|A2-B":[17855,1784],"CTH02|A3-B":[21988,1784],"CTH02|A3-B1":[26162,1784],"CTH02|B-B1":[30360,1784],"CTH02|B-B2":[34559,1784],"CTH02|B1-B2":[38732,1784],"CTH02|B1-C":[42904,1784],"CTH02|B2-C":[47085,1784],"CTH02|B2-C1":[51284,1784],"CTH02|C-C1":[55483,1784],"CTH02|C-C2":[59655,1784],"CTH02|C1-C2":[63854,1784],"CTH02|C1-D":[68053,1784],"CTH02|C2-D":[72225,1784],"CTH02|C2-D1":[76424,1784],"CTH02|D-D1":[80623,1784],"CTH02|D-D2":[84849,1784],"CTH02|D1-E":[91165,1784],"CTH02|D2-E":[95333,1784],"CTH02|D2-E1":[99531,1784],"CTH02|E-E1":[103730,1784],"CTH02|E-E2":[107903,1784],"CTH02|E1-E2":[112092,1784],"CTH02|E1-F":[116300,1784],"CTH02|E2-F":[120473,1784],"CTH02|E2-F1":[124662,1784],"CTH02|F-F1":[128870,1784],"CTH02|F-F2":[133069,1784],"CTH02|F1-F2":[137241,1784],"CTH02|F1-G":[141414,1784],"CTH02|F2-G":[145613,1784],"CTH02|F2-G1":[149811,1784],"CTH02|G-G1":[154010,1784],"CTH02|G-G2":[158209,1784],"CTH02|G1-G3":[162371,1712],"CTH02|G2-H":[166446,1784],"CTH02|G3-H":[170801,1784],"CTH01|A-A1":[1589,1482],"CTH01|G3-H":[174692,1482]}
};
const APC_INCLINACOES = {
  "01-02": {"TP07|H-1":9804,"TP03|H-1":-8009,"TP05|A-1":-9804,"TP01|A-1":8009},
  "02-03": {"CTH06|EXT-A-1":5490,"CTH06|EXT-A-2":-5490,"TP02|A-1":-12144,"TP01|A-1":8009,"TP04|H-1":12144,"TP03|H-1":-8009,"CTH06|EXT-H-1":5490,"CTH06|EXT-H-2":-5490},
  "03-04": {"TP01|A-1":8009,"TP03|H-1":-8009,"TP04|H-1":12144},
  "04-05": {"TP04|H-1":12144,"CTH06|EXT-A-2":-5490,"TP02|A-1":-12144,"TP01|A-1":8009,"TP03|H-1":-8009,"CTH06|EXT-A-1":5490,"CTH06|EXT-H-1":5490,"CTH06|EXT-H-2":-5490},
  "05-06": {"CTH06|EXT-A-1":5490,"CTH06|EXT-H-2":-5490,"CTH06|EXT-A-2":-5490,"TP02|A-1":-12144,"TP01|A-1":8009,"TP04|H-1":12144,"TP03|H-1":-8009,"CTH06|EXT-H-1":5490},
  "06-07": {"TP02|A-1":-12144,"TP01|A-1":8009,"TP04|H-1":12144,"TP03|H-1":-8009},
  "07-08": {"TP03|H-1":-8009,"CTH06|EXT-H-1":5490,"CTH06|EXT-A-2":-5490,"TP04|H-1":12144,"TP02|A-1":-12144,"TP01|A-1":8009,"CTH06|EXT-A-1":5490,"CTH06|EXT-H-2":-5490},
  "08-09": {"TP02|A-1":-12144,"TP01|A-1":8009,"TP04|H-1":12144,"TP03|H-1":-8009},
  "09-10": {"TP01|A-1":8009,"TP02|A-1":-12144,"TP04|H-1":12144,"TP03|H-1":-8009},
  "10-11": {"CTH06|EXT-H-1":5490,"CTH06|EXT-H-2":-5490,"CTH06|EXT-A-2":-5490,"TP04|H-1":12144,"TP03|H-1":-8009,"TP02|A-1":-12144,"TP01|A-1":8009,"CTH06|EXT-A-1":5490},
  "11-12": {"TP03|H-1":-8009,"TP01|A-1":8009,"TP04|H-1":12144,"TP02|A-1":-12144},
  "12-13": {"CTH06|EXT-H-1":5490,"CTH06|EXT-A-1":5490,"CTH06|EXT-A-2":-5490,"TP04|H-1":12144,"TP03|H-1":-8009,"TP02|A-1":-12144,"TP01|A-1":8009,"CTH06|EXT-H-2":-5490},
  "13-14": {"CTH06|EXT-A-2":-5490,"TP02|A-1":-12144,"TP01|A-1":8009,"CTH06|EXT-H-2":-5490,"TP04|H-1":12144,"TP03|H-1":-8009,"CTH06|EXT-A-1":5490,"CTH06|EXT-H-1":5490},
  "14-15": {"TP02|A-1":-12144,"CTH06|EXT-A-2":-5490,"TP03|H-1":-8009,"CTH06|EXT-H-1":5490,"TP04|H-1":12144,"TP01|A-1":8009,"CTH06|EXT-A-1":5490,"CTH06|EXT-H-2":-5490},
  "15-16": {"TP03|H-1":-8009,"TP01|A-1":8009,"TP04|H-1":12144,"TP02|A-1":-12144},
  "16-17": {"TP02|A-1":-12144,"CTH06|EXT-A-1":5490,"TP03|H-1":-8009,"TP04|H-1":12144,"TP01|A-1":8009,"CTH06|EXT-A-2":-5490,"CTH06|EXT-H-1":5490,"CTH06|EXT-H-2":-5490},
  "17-18": {"TP01|A-1":8009,"TP02|A-1":-12144,"TP04|H-1":12144,"TP03|H-1":-8009},
  "18-19": {"TP01|A-1":8009,"CTH06|EXT-H-1":5490,"TP04|H-1":12144,"CTH06|EXT-A-2":-5490,"CTH06|EXT-A-1":5490,"TP02|A-1":-12144,"TP03|H-1":-8009,"CTH06|EXT-H-2":-5490},
  "19-20": {"TP08|H-1":-6384,"TP04|H-1":12144,"TP02|A-1":-12144,"TP06|A-1":6384}
};

function apContravSvg(paineis, feitas) {
  const el = apFrenteAtual().elevacao, malha = window._frentes.malha || {};
  const ruas = malha.ruas?.length ? malha.ruas : el.ruas;
  const eixos = [...new Set(ruas.flatMap(r => r.split('-')))].sort();
  const escalaX = APC_MM_PX[apEst.zoom] || APC_MM_PX.normal;
  const escalaY = { compacto: 240, normal: 200, grande: 145 }[apEst.zoom] || 200;
  const x = mm => APC.mEsq + mm / escalaX;
  const y = mm => APC.mTop + mm / escalaY;
  const eixoMm = e => malha.eixos_mm?.[e] ?? eixos.indexOf(e) * 22500;
  const estacaoMm = e => malha.estacoes_mm?.[e] ?? el.estacoes.indexOf(e) * 8380;
  const fimX = x(eixoMm(eixos.at(-1))), fimY = y(estacaoMm(el.estacoes.at(-1)));
  const w = fimX + 36, h = fimY + APC.mBase + 36;
  const linha = (x0, y0, x1, y1, attrs = '') => `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" ${attrs}/>`;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="apc" aria-label="Mapa de contraventamento">`;
  for (const e of eixos) {
    const x0 = x(eixoMm(e)), sub = e + 'a', xSub = malha.eixos_mm?.[sub];
    s += linha(x0, 23, x0, fimY + 25, 'class="apc-eixo"');
    s += `<text x="${x0}" y="14" class="apc-rot n b">${esc(e)}</text>`;
    if (Number.isFinite(xSub)) {
      s += linha(x(xSub), 23, x(xSub), fimY + 25, 'class="apc-eixo" opacity=".45"');
      s += `<text x="${x(xSub)}" y="29" class="apc-rot n peq">${esc(sub)}</text>`;
    }
  }
  for (const e of el.estacoes) {
    const yy = y(estacaoMm(e));
    s += linha(APC.mEsq, yy, fimX, yy, 'class="apc-est"');
    s += `<text x="${APC.mEsq - 12}" y="${yy + 3}" class="apc-rot">${esc(e)}</text>`;
  }
  const alvos = [];
  const porRua = new Map();
  for (const p of paineis) {
    const k = apcPainelChave(p), feita = feitas.get(k), emp = apEst.frente.get('CONTRAVENTAMENTO|' + k);
    const parte = p.marca + '|' + p.de + '-' + p.ate;
    const [a, b] = p.rua.split('-'), ini = eixoMm(a), fim = eixoMm(b);
    const sub = malha.eixos_mm?.[a + 'a'] ?? ini + (fim - ini) * .4;
    const meio = (ini + fim) / 2;
    const ehPeca = Number.isFinite(p.x) && Number.isFinite(p.y);
    const cor = feita || emp ? corSelEmp(feita?.empresa || emp)
      : p.marca.startsWith('TP') ? 'var(--azul, #3379bc)' : p.marca === 'CTH06' ? 'var(--amarelo)' : 'var(--fg3)';
    const traco = `stroke="${cor}" stroke-width="${feita || emp ? 2.2 : 1.15}" opacity="${feita || emp ? 1 : .7}" pointer-events="none"`;
    let alvoX, alvoY, grupo;
    if (ehPeca) {
      const ehCth = p.marca === 'CTH06';
      const lado = ehCth || p.x < sub;
      const de = lado ? ini : sub, ate = lado ? sub : fim;
      const inclinacao = (APC_INCLINACOES[p.rua]?.[parte] ?? 0) / 10000;
      const cy = p.y + inclinacao * ((de + ate) / 2 - p.x);
      const dy = inclinacao * (ate - de) / 2;
      s += linha(x(de), y(cy - dy), x(ate), y(cy + dy), traco);
      alvoX = x(ini + (fim - ini) * (ehCth ? .16 : lado ? .23 : .78));
      alvoY = y(cy);
      grupo = ehCth ? (p.de === 'EXT-A' ? 'ext-a' : 'ext-h') : lado ? 'tp-esq' : 'tp-dir';
    } else {
      if (!el.estacoes.includes(p.de) || !el.estacoes.includes(p.ate)) continue;
      const [cy, slope] = APC_CRUZES[p.rua]?.[parte] ?? [(estacaoMm(p.de) + estacaoMm(p.ate)) / 2,
        Math.abs(estacaoMm(p.ate) - estacaoMm(p.de)) * 10000 / (fim - ini)];
      const dy = slope * (fim - ini) / 20000;
      s += linha(x(ini), y(cy - dy), x(fim), y(cy + dy), traco);
      s += linha(x(ini), y(cy + dy), x(fim), y(cy - dy), traco);
      alvoX = x(meio);
      alvoY = y(cy);
      grupo = 'kit';
    }
    const chaveRua = p.rua + '|' + grupo;
    if (!porRua.has(chaveRua)) porRua.set(chaveRua, []);
    const alvo = { p, k, cor, feita, emp, x: alvoX, y: alvoY };
    porRua.get(chaveRua).push(alvo);
    alvos.push(alvo);
  }
  // Cada marca tem um alvo próprio. Quando os centros ficam próximos, desloca
  // só os alvos e mantém os traços na posição do projeto.
  for (const [grupo, itens] of porRua) {
    itens.sort((a, b) => a.y - b.y);
    const intervalo = 15;
    if (grupo.includes('|ext-') && itens.length === 2) {
      itens[1].x += intervalo;
      continue;
    }
    const ys = itens.map(a => a.y);
    for (let i = 1; i < itens.length; i++) itens[i].y = Math.max(ys[i], itens[i - 1].y + intervalo);
    const desloc = itens.reduce((soma, a, i) => soma + a.y - ys[i], 0) / itens.length;
    itens.forEach(a => { a.y -= desloc; });
  }
  for (const a of alvos) {
    const { p, k, cor, feita, emp } = a;
    const titulo = apcRotulo(p) + (feita ? ` · ${feita.empresa || ''} · ${fdA(feita.data)}` : '');
    const attrs = feita ? '' : `data-ap-frente="${esc(k)}" role="button" tabindex="0" aria-pressed="${!!emp}" style="cursor:pointer"`;
    const simbolo = p.marca.startsWith('TP') ? 'T' : p.marca === 'CTH06' ? 'C' : '×';
    s += `<g ${attrs} aria-label="${esc(titulo)}" data-ap-info="${esc(titulo)}"><title>${esc(titulo)}</title><circle cx="${a.x}" cy="${a.y}" r="6.3" fill="${feita || emp ? cor : 'var(--bg, white)'}" stroke="${cor}" stroke-width="1.4" pointer-events="all"/><text x="${a.x}" y="${a.y + 3}" text-anchor="middle" font-size="9" fill="${feita || emp ? 'white' : 'var(--fg)'}" pointer-events="none">${simbolo}</text></g>`;
  }
  return s + '</svg>';
}

const apcFiltro = { marca: '', rua: '', situacao: 'todos' };
const apcPainelChave = p => apcChave(p.marca, p.rua, `${p.de}-${p.ate}`);
const apcRotulo = p => `${p.marca} · Rua ${p.rua} · ${p.de}-${p.ate}`;
function apcVisiveis(paineis, feitas) {
  return paineis.filter(p => (!apcFiltro.marca || p.marca === apcFiltro.marca)
    && (!apcFiltro.rua || p.rua === apcFiltro.rua)
    && (apcFiltro.situacao === 'todos' || feitas.has(apcPainelChave(p)) === (apcFiltro.situacao === 'montado')));
}
function apContravHtml(fr, feitas, legenda) {
  const paineis = fr.elevacao.paineis;
  const visiveis = apcVisiveis(paineis, feitas);
  const pendentes = visiveis.filter(p => !feitas.has(apcPainelChave(p)));
  const todosMarcados = pendentes.length && pendentes.every(p => apEst.frente.has('CONTRAVENTAMENTO|' + apcPainelChave(p)));
  const filtro = (campo, rotulo, opcoes) => `<label class="rot-sel">${rotulo} <select data-apc-filtro="${campo}">${opcoes.map(([k, v]) => `<option value="${esc(k)}" ${apcFiltro[campo] === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  const opcoes = (chave, todos) => [['', todos], ...[...new Set(paineis.map(p => p[chave]))].sort().map(v => [v, v])];
  const lista = visiveis.map(p => {
    const k = apcPainelChave(p), feita = feitas.get(k), emp = apEst.frente.get('CONTRAVENTAMENTO|' + k);
    return `<tr><td>${esc(p.marca)}</td><td>${esc(p.rua)}</td><td>${esc(p.de + '-' + p.ate)}</td><td>${feita ? esc(feita.empresa || '') + ' · ' + fdA(feita.data) : esc(emp || 'Pendente')}</td><td>${feita ? 'Montado' : `<button type="button" class="btn ${emp ? 'primario' : ''}" data-ap-frente="${esc(k)}" aria-label="${emp ? 'Desmarcar' : 'Selecionar'} ${esc(apcRotulo(p))}" aria-pressed="${!!emp}">${emp ? 'Desmarcar' : 'Selecionar'}</button>`}</td></tr>`;
  }).join('');
  return `<div class="ap-linha ap-mapa-barra">
    ${filtro('marca', 'Marca', opcoes('marca', 'Todas'))}
    ${filtro('rua', 'Rua', opcoes('rua', 'Todas'))}
    ${filtro('situacao', 'Situação', [['todos', 'Todos'], ['pendente', 'Pendentes'], ['montado', 'Montados']])}
    <button type="button" class="btn" id="apcMarcarVisiveis" ${pendentes.length ? '' : 'disabled'}>${todosMarcados ? 'Desmarcar filtrados' : 'Selecionar pendentes filtrados'} (${nf(pendentes.length)})</button>
    <div class="seg">${[['compacto', 'Compacto'], ['normal', 'Normal'], ['grande', 'Grande']].map(([k, v]) => `<button type="button" class="${apEst.zoom === k ? 'ativa' : ''}" data-ap-zoom="${k}">${v}</button>`).join('')}</div>
    <span class="nota"><b>${nf(paineis.filter(p => feitas.has(apcPainelChave(p))).length)} de ${nf(paineis.length)}</b> montados · ${nf(visiveis.length)} no filtro</span>
    <div class="ap-legenda"><span>T · TP</span><span>C · CTH06</span><span>X · kit CTH</span>${legenda}</div></div>
    <div class="tabela-rolagem apm-caixa">${apContravSvg(visiveis, feitas)}</div>
    <details id="apcLista"><summary>Selecionar pela lista (${nf(visiveis.length)})</summary><div class="tabela-rolagem" style="max-height:24rem;overflow:auto"><table><thead><tr><th>Marca</th><th>Rua</th><th>Trecho</th><th>Empresa / data</th><th>Ação</th></tr></thead><tbody>${lista || '<tr><td colspan="5">Nenhum item com esses filtros.</td></tr>'}</tbody></table></div></details>
    <p class="nota">Ao salvar, conforme o contrato: cada <b>kit em X (CTH) soma 2 un</b>, cada <b>C (CTH06) soma 1 un</b> e o <b>T (tirante TP) não soma</b> (fica marcado só no mapa), em Lançamentos, na atividade “Contraventamentos de pilares intermediários” da empresa que montou (e na coluna Contraventamento). Mapa inteiro = 204 X × 2 + 40 C = 448 un. A regularização só atualiza o mapa.</p>`;
}
// Desenhos do Apontar montagem para os relatórios (RDO, relatório das empresas, mapa geral): mesma vista da tela, até a data de corte,
// com os estilos da página copiados para dentro do SVG (o relatório é um documento à parte).
function svgComEstilos(html) {
  if (!html) return '';
  const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
  box.innerHTML = html; document.body.appendChild(box);
  const svg = box.querySelector('svg'); if (!svg) { box.remove(); return ''; }
  [svg, ...svg.querySelectorAll('*')].forEach(el => { const cs = getComputedStyle(el);
    ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity', 'opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor'].forEach(k => { const v = cs.getPropertyValue(k); if (v) el.style.setProperty(k, v); }); });
  svg.removeAttribute('class'); svg.style.maxWidth = '100%'; svg.style.height = 'auto';
  svg.querySelectorAll('[data-ap-frente],[tabindex],[role="button"]').forEach(e => { e.removeAttribute('data-ap-frente'); e.removeAttribute('tabindex'); });
  const out = svg.outerHTML; box.remove(); return out;
}
function apVistaRel(modo, ate, gerar) {
  const sv = { modo: apEst.modo, zoom: apEst.zoom, frente: apEst.frente }, todos = T.apontamentos;
  try {
    apEst.modo = modo; apEst.zoom = ['compacto', 'normal', 'grande'].includes(sv.zoom) ? sv.zoom : 'normal'; apEst.frente = new Map();   // mesma escala escolhida no Apontar montagem (padrão: Normal)
    if (ate) T.apontamentos = (todos || []).filter(a => !a.data || a.data <= ate);
    const fr = apFrenteAtual(); return fr ? svgComEstilos(gerar(fr)) : '';
  } catch (e) { console.error('vista do apontamento no relatório', e); return ''; }
  finally { Object.assign(apEst, sv); T.apontamentos = todos; }
}
const apContravSvgRel = ate => apVistaRel('cont', ate, fr => fr.elevacao ? apContravSvg(fr.elevacao.paineis, apcFeitas()) : '');
const apTFechSvgRel = ate => apVistaRel('tfech', ate, fr => apTFechSvg(fr));

function apcFeitas() {
  return new Map((T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'CONTRAVENTAMENTO')
    .map(a => [apcChave(a.faixa, a.rua, a.letra || ''), a]));
}
function apcRenderSelecao() {
  const foco = document.activeElement?.closest('svg [data-ap-frente]')?.dataset.apFrente;
  const aberto = $('#apcLista')?.open;
  const rolagem = $('#apcLista .tabela-rolagem')?.scrollTop || 0;
  const mapa = $('#aba-apont .apm-caixa'), x = mapa?.scrollLeft || 0, y = mapa?.scrollTop || 0;
  renderApont();
  const lista = $('#apcLista'), novoMapa = $('#aba-apont .apm-caixa');
  if (lista && aberto) { lista.open = true; lista.querySelector('.tabela-rolagem').scrollTop = rolagem; }
  if (novoMapa) { novoMapa.scrollLeft = x; novoMapa.scrollTop = y; }
  if (foco && novoMapa) [...novoMapa.querySelectorAll('svg [data-ap-frente]')].find(el => el.dataset.apFrente === foco)?.focus({ preventScroll: true });
}

// ---- telhas da cobertura (Globo Aços): uma faixa vertical por telha, do eixo A (topo) ao H (base), 0,485 m de largura, do eixo 01 ao 20
const AP_TELHA_PX = { compacto: 2, normal: 3, grande: 5 };
const apTelhaN = fr => (fr && fr.total) || 0;
const apTipoT = () => AP_FRENTE[apEst.modo] || 'TELHA';
// Fase 1 = eixos 11 ao 20; Fase 2 = eixos 01 ao 11 (só para a visualização, como no mapa das joists). Devolve as telhas (1..n) que aparecem.
function apTelhaFaixa(fr, fase) {
  const t = fr.telha || {}, lar = t.largura_mm || 485, n = apTelhaN(fr), ini1 = t.fase1_ini_mm || 225000, primeiraF1 = Math.floor(ini1 / lar + 0.5) + 1;
  return fase === 'fase2' ? { de: 1, ate: Math.min(n, primeiraF1 - 1) } : fase === 'fase1' ? { de: primeiraF1, ate: n } : { de: 1, ate: n };
}
function apTelhaRuas(fr) {   // telhas (índices 1..n) de cada vão entre eixos principais
  const malha = (window._frentes || {}).malha || {}, em = malha.eixos_mm || {}, lar = (fr.telha || {}).largura_mm || 485, n = apTelhaN(fr);
  const eixos = (malha.eixos || Object.keys(em).filter(k => k.length === 2)).filter(e => e in em);
  return eixos.slice(0, -1).map((e, i) => ({ rua: `${e}-${eixos[i + 1]}`, de: Math.floor(em[e] / lar) + 1, ate: Math.min(n, Math.ceil(em[eixos[i + 1]] / lar)) }));
}
function apTelhaSvg(fr) {
  const t = fr.telha || {}, n = apTelhaN(fr), lar = t.largura_mm || 485, malha = (window._frentes || {}).malha || {}, tipo = apTipoT();
  const em = malha.eixos_mm || {}, estMm = malha.estacoes_mm || {}, px = AP_TELHA_PX[apEst.zoom] || 3, mEsq = 58, mTop = 52, alto = 300, H = mTop + alto + 46;
  const fx = apTelhaFaixa(fr, apEst.fase), nv = fx.ate - fx.de + 1, W = mEsq + nv * px + 24, parte = fr.partes[0];
  const feitas = new Map();
  (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === tipo).forEach(a => feitas.set(String(a.rua), a));
  const ruas = apTelhaRuas(fr).filter(r => r.ate >= fx.de && r.de <= fx.ate), ruaDe = i => ruas.find(r => i >= r.de && i <= r.ate);
  const X = i => mEsq + (i - fx.de) * px;
  const o = [`<svg class="apt" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Mapa: ${nv} faixas do eixo A ao H">`];
  const largMm = malha.largura_mm || 175980;
  Object.entries(estMm).filter(([l]) => /^[A-H]$/.test(l)).forEach(([l, y]) => {
    const yy = mTop + y / largMm * alto;
    o.push(`<line x1="${mEsq}" x2="${mEsq + nv * px}" y1="${yy}" y2="${yy}" class="apt-est"/><text x="${mEsq - 8}" y="${yy + 3}" text-anchor="end" class="apt-rot">${l}</text>`);
  });
  const nFeitasRua = new Map();
  for (let i = fx.de; i <= fx.ate; i++) {
    const num = String(i).padStart(4, '0'), k = `${parte.id}|${num}|`, ap = feitas.get(num), emp = apEst.frente.get(`${tipo}|${k}`);
    const cls = ap ? 'feita' : emp ? 'sel' : 'pend', cor = ap && ap.empresa ? corSelEmp(ap.empresa) : emp ? corSelEmp(emp) : '';
    const info = `${tipo === 'PERFILAGEM' ? 'Perfilagem' : 'Telha'} ${i} de ${n} · ${nf((i - 1) * lar / 1000, 1)} a ${nf(Math.min(i * lar, t.comprimento_galpao_mm || i * lar) / 1000, 1)} m do eixo 01 · ${nf(t.comprimento_m || 177.32, 2)} m (A→H) · ${nf(apTelhaM2(fr), 1)} m²` + (ap ? ` · montada em ${fdA(ap.data)} (${ap.empresa || ''})` : emp ? ` · selecionada (${emp})` : ' · pendente');
    if (ap) { const r = ruaDe(i); if (r) nFeitasRua.set(r.rua, (nFeitasRua.get(r.rua) || 0) + 1); }
    o.push(`<rect class="apt-t ${cls}" ${cor ? `style="--sel:${cor}"` : ''} x="${X(i)}" y="${mTop}" width="${Math.max(px - .6, 1)}" height="${alto}" data-ap-telha="${k}" data-ap-info="${esc(info)}"/>`);
  }
  ruas.forEach(r => {
    const de = Math.max(r.de, fx.de), ate = Math.min(r.ate, fx.ate), x0 = X(de), x1 = X(ate + 1), tot = ate - de + 1;
    o.push(`<g class="apt-eixo" data-ap-telha-faixa="${de}-${ate}"><title>Vão ${r.rua}: ${tot} faixas — clique para marcar todas as pendentes</title><line x1="${x0}" x2="${x0}" y1="${mTop - 10}" y2="${mTop + alto + 6}" class="apt-lin"/><text x="${x0}" y="${mTop - 16}" text-anchor="middle" class="apt-rot b">${r.de >= fx.de ? r.rua.split('-')[0] : ''}</text>` +
      `<text x="${(x0 + x1) / 2}" y="${mTop + alto + 24}" text-anchor="middle" class="apt-rot">${nFeitasRua.get(r.rua) || 0}/${tot}</text></g>`);
  });
  if (ruas.length) { const u = ruas[ruas.length - 1], x = X(Math.min(u.ate, fx.ate) + 1); o.push(`<line x1="${x}" x2="${x}" y1="${mTop - 10}" y2="${mTop + alto + 6}" class="apt-lin"/><text x="${x}" y="${mTop - 16}" text-anchor="middle" class="apt-rot b">${u.ate <= fx.ate ? u.rua.split('-')[1] : ''}</text>`); }
  return o.join('') + '</svg>';
}
const apTelhaM2 = fr => Number((fr.telha || {}).m2_por_telha) || ((fr.telha || {}).comprimento_m || 177.32) * ((fr.telha || {}).largura_mm || 485) / 1000;   // m² de uma telha (A→H × largura)
// Quadro: telhas e m² já apontadas, selecionadas (serão lançadas ao salvar) e pendentes depois do lançamento
function apTelhaResumoHtml(fr) {
  const n = apTelhaN(fr), m2 = apTelhaM2(fr), tipo = apTipoT(), perf = tipo === 'PERFILAGEM', un = perf ? 'faixas' : 'telhas';
  const feitas = (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === tipo).length, sel = [...apEst.frente.keys()].filter(k => k.startsWith(tipo + '|')).length;
  const pend = Math.max(0, n - feitas - sel);
  const f1 = apTelhaFaixa(fr, 'fase1'), f2 = apTelhaFaixa(fr, 'fase2');
  const feitasEm = fx => (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === tipo && +a.rua >= fx.de && +a.rua <= fx.ate).length;
  const tile = (rot, q, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${nf(q)} <small>${un}</small></div><div class="sub"><b>${nf(q * m2, 1)} m²</b> · ${sub}</div></div>`;
  return `<div class="tiles ap-telha-tiles">${tile('Apontadas', feitas, `${nf(n ? feitas / n * 100 : 0, 1)}% das ${nf(n)} ${un} · Fase 1: ${nf(feitasEm(f1))}/${nf(f1.ate - f1.de + 1)} · Fase 2: ${nf(feitasEm(f2))}/${nf(f2.ate - f2.de + 1)}`, 'var(--verde)')}${tile('Selecionadas — a lançar', sel, sel ? `ao salvar: +${nf(sel * m2, 1)} m² em Lançamentos e no BM (${perf ? 'Perfilagem' : 'Instalação'} de telhas)` : 'nada selecionado', 'var(--acento)')}${tile('Pendentes após lançar', pend, 'ainda sem apontamento', 'var(--fg3)')}${tile('Total do galpão', n, `${nf(m2 * n, 0)} m² (${nf(m2, 2)} m² por faixa)`, 'var(--amarelo)')}</div>`;
}
function apTelhaHtml(ctx, fr) {
  const t = fr.telha || {}, n = apTelhaN(fr), tipo = apTipoT(), perf = tipo === 'PERFILAGEM', fx = apTelhaFaixa(fr, apEst.fase);
  const leg = (cls, txt, st = '') => `<span><i class="apm-leg ${cls}" ${st ? `style="${st}"` : ''}></i>${txt}</span>`;
  const selLeg = apEmpresas(ctx).map(e => leg('joist sel', `selecionada ${esc(e.nome)}`, `--sel:${corSelEmp(e.nome)}`)).join('');
  const seg = (id, lista, atual, attr) => `<div class="seg" id="${id}">${lista.map(([k, r]) => `<button ${attr}="${k}" class="${k === atual ? 'ativa' : ''}">${r}</button>`).join('')}</div>`;
  return `<div id="apTelhaResumo">${apTelhaResumoHtml(fr)}</div>
    <div class="ap-linha ap-mapa-barra">${seg('segApFase', [['fase2', 'Fase 2 (Eixos 01-11)'], ['fase1', 'Fase 1 (Eixos 11-20)'], ['todos', 'Todos']], apEst.fase, 'data-ap-fase')}
      ${seg('segApZoom', [['compacto', 'Compacto'], ['normal', 'Normal'], ['grande', 'Grande']], apEst.zoom, 'data-ap-zoom')}
      <div class="ap-legenda">${leg('joist feita', 'montada')}${leg('joist pend', 'pendente')}${selLeg}</div></div>
    <div class="ap-linha"><label class="rot-sel">Marcar de <input type="number" id="apTelDe" min="1" max="${n}" value="${fx.de}" style="width:84px"> até <input type="number" id="apTelAte" min="1" max="${n}" value="${fx.ate}" style="width:84px"></label>
      <button class="btn" id="apTelMarcar">Marcar intervalo (só pendentes)</button><span class="nota">ou arraste o mouse sobre o mapa; o número do eixo marca o vão inteiro.</span></div>
    <div id="apMapaInfo" class="ap-info">Passe o mouse sobre uma faixa para ver o número e a posição no galpão.</div>
    <div class="tabela-rolagem apm-caixa">${apTelhaSvg(fr)}</div>
    <p class="nota">Cada faixa é ${perf ? 'uma fiada de perfilagem' : 'uma telha'} de ${nf(t.comprimento_m || 177.32, 2)} m que corre do eixo A (topo) ao H (base), com ${nf((t.largura_mm || 485) / 1000, 3)} m de largura entre eixos, numerada de 0001 a ${String(n).padStart(4, '0')} a partir do eixo 01 (${nf((t.comprimento_galpao_mm || 0) / 1000, 1)} m de galpão); cada uma vale ${nf(apTelhaM2(fr), 2)} m². Ao salvar, o apontamento lança <b>${nf(apTelhaM2(fr), 2)} m² por faixa</b> no serviço <b>${esc(cap(fr.servico))}</b> da empresa em Lançamentos (no dia apontado) e na atividade <b>${esc(t.codigo_bm || '')}</b> do catálogo do BM; excluir o apontamento devolve os dois.</p>`;
}

// ---- telhas do fechamento lateral (Globo Aços): cada telha do IFC é uma faixa, nas elevações dos lados A e H e dos oitões 01 e 20, agrupadas por trecho
// (vão entre eixos nos lados; faixa AB…GH nos oitões). O IFC dá a contagem de telhas por trecho; dentro do trecho elas seguem a ordem 01, 02, 03…
// Apontamento antigo do trecho inteiro (sem "/nn") vale para todas as telhas dele.
function apTFechFeitas(fr, apontamentos = T.apontamentos || []) {
  const m = new Map();
  apontamentos.filter(a => (a.tipo || '').toUpperCase() === 'TELHAFECH').forEach(a => {
    const p = fr.partes.find(x => x.id === a.faixa);
    // Coluna antiga cobre as duas peças bipartidas; trecho inteiro cobre todas as telhas.
    (p ? p.celulas : []).filter(c => c.trecho === a.rua || c.pai === a.rua || c.vao === a.rua)
      .forEach(c => m.set(`${p.id}|${c.trecho}`, a));
  });
  return m;
}
function apTFechAgrupar(p) {
  const vaos = [];
  p.celulas.forEach(c => { let v = vaos[vaos.length - 1]; if (!v || v.vao !== c.vao) { v = { vao: c.vao, cels: [] }; vaos.push(v); } v.cels.push(c); });
  return vaos;
}
// m² já lançado de uma linha de apontamento: o valor gravado nela ("m2:9,9") ou, nas antigas, telhas × m² da época
function apTFechM2Linha(a, fr) {
  const v = String(a.viga_id || '');
  if (v.startsWith('m2:')) return Number(v.slice(3)) || 0;
  return (Number(a.qtd) || 1) * ((fr.telha || {}).m2_legado || apTelhaM2(fr));
}
function apTFechSvg(fr) {
  const px = AP_TELHA_PX[apEst.zoom] || 3, gap = px + 3, mEsq = 104, mTop = 40, alto = 76, passo = alto + 64;
  const feitas = apTFechFeitas(fr);
  const parts = fr.partes.map(p => ({ p, vaos: apTFechAgrupar(p).map(v => {
    const colunas = new Map();
    v.cels.forEach(c => { const id = c.coluna || c.trecho; if (!colunas.has(id)) colunas.set(id, []); colunas.get(id).push(c); });
    return { ...v, colunas: [...colunas.values()] };
  }) }));
  const maxL = Math.max(...fr.partes.flatMap(p => p.celulas.map(c => (c.base_l || 0) + (c.l || 0))), 1);
  const larg = pt => pt.vaos.reduce((n, v) => n + v.colunas.length * px + gap, 0);
  const W = mEsq + Math.max(...parts.map(larg)) + 24, H = mTop + parts.length * passo;
  const o = [`<svg class="apt" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Telhas do fechamento lateral por peça; oitões com fiada inferior e superior">`];
  parts.forEach((pt, i) => {
    const y0 = mTop + i * passo, oit = pt.p.id.startsWith('OITÃO');
    o.push(`<text x="${mEsq - 10}" y="${y0 + alto / 2 - 2}" text-anchor="end" class="apt-rot b">${esc(pt.p.nome)}</text><text x="${mEsq - 10}" y="${y0 + alto / 2 + 11}" text-anchor="end" class="apt-rot">${nf(pt.p.total)} telhas</text>`);
    let x = mEsq;
    pt.vaos.forEach(v => {
      const feitasV = v.cels.filter(c => feitas.has(`${pt.p.id}|${c.trecho}`)).length, w = v.colunas.length * px;
      o.push(`<g class="apt-eixo" data-ap-tfech="${esc(pt.p.id)}|${esc(v.vao)}"><title>${esc(pt.p.nome)} · trecho ${esc(v.vao)}: ${v.cels.length} telhas — clique para marcar todas as pendentes</title><text x="${x + w / 2}" y="${y0 - 8}" text-anchor="middle" class="apt-rot b">${esc(v.vao)}</text><text x="${x + w / 2}" y="${y0 + alto + 16}" text-anchor="middle" class="apt-rot">${feitasV}/${v.cels.length}</text></g>`);
      v.colunas.forEach(col => {
        col.forEach(c => {
          const k = `${pt.p.id}|${c.trecho}|`, ap = feitas.get(`${pt.p.id}|${c.trecho}`), emp = apEst.frente.get(`TELHAFECH|${k}`);
          const cls = ap ? 'feita' : emp ? 'sel' : 'pend', cor = ap && ap.empresa ? corSelEmp(ap.empresa) : emp ? corSelEmp(emp) : '';
          const fiada = c.fiada ? ` · peça ${c.fiada === 'I' ? 'inferior' : 'superior'}` : '';
          const info = `${pt.p.nome} · trecho ${c.vao} · coluna ${c.n} de ${c.de}${fiada}` + (c.l ? ` · L=${nf(c.l / 1000, 2)} m` : '') +
            (c.x != null ? ` · a ${nf(c.x / 1000, 1)} m do ${oit ? 'eixo A' : 'eixo 01'}` : '') + ` · ${nf(c.m2 || apTelhaM2(fr), 2)} m²` + (ap ? ` · instalada em ${fdA(ap.data)} (${ap.empresa || ''})` : '');
          const h = c.l ? Math.max(4, alto * c.l / maxL) : alto;
          const y = y0 + alto - (c.base_l || 0) / maxL * alto - h;
          o.push(`<rect class="apt-t ${cls}" ${cor ? `style="--sel:${cor}"` : ''} x="${x}" y="${y}" width="${Math.max(px - .6, 1)}" height="${Math.max(3, h - (c.fiada ? 1.2 : 0))}" data-ap-telha="${esc(k)}" data-ap-info="${esc(info)}"><title>${esc(info)}</title></rect>`);
        });
        x += px;
      });
      x += gap;
    });
  });
  return o.join('') + '</svg>';
}
function apTFechResumoHtml(fr) {
  const n = fr.total, mapa = new Map(); fr.partes.forEach(p => p.celulas.forEach(c => mapa.set(`${p.id}|${c.trecho}`, c)));
  const aps = (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'TELHAFECH');
  const feitas = apTFechFeitas(fr).size, m2Feitas = soma0(aps, a => apTFechM2Linha(a, fr));
  const selK = [...apEst.frente.keys()].filter(k => k.startsWith('TELHAFECH|')), sel = selK.length;
  const m2Sel = selK.reduce((t, k) => { const [, parte, trecho] = k.split('|'); return t + (((mapa.get(`${parte}|${trecho}`) || {}).m2) || apTelhaM2(fr)); }, 0);
  const total = (fr.telha || {}).m2_total_contrato || 0, pend = Math.max(0, n - feitas - sel), m2Pend = Math.max(0, total - m2Feitas - m2Sel);
  const tile = (rot, q, m2, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${nf(q)} <small>telhas</small></div><div class="sub"><b>${nf(m2, 1)} m²</b> · ${sub}</div></div>`;
  return `<div class="tiles ap-telha-tiles">${tile('Instaladas', feitas, m2Feitas, `${nf(n ? feitas / n * 100 : 0, 1)}% das ${nf(n)} telhas do projeto`, 'var(--verde)')}${tile('Selecionadas — a lançar', sel, m2Sel, sel ? 'ao salvar: entram em Lançamentos (FECHAMENTO) e no BM (GLO-3.2.2-01)' : 'nada selecionado', 'var(--acento)')}${tile('Pendentes após lançar', pend, m2Pend, 'ainda sem apontamento', 'var(--fg3)')}${tile('Total do fechamento lateral', n, total, 'contrato da atividade "Instalação das telhas" (BM)', 'var(--amarelo)')}</div>`;
}
function apTFechHtml(ctx, fr) {
  const leg = (cls, txt, st = '') => `<span><i class="apm-leg ${cls}" ${st ? `style="${st}"` : ''}></i>${txt}</span>`;
  const selLeg = apEmpresas(ctx).map(e => leg('joist sel', `selecionada ${esc(e.nome)}`, `--sel:${corSelEmp(e.nome)}`)).join('');
  const seg = (id, lista, atual, attr) => `<div class="seg" id="${id}">${lista.map(([k, r]) => `<button ${attr}="${k}" class="${k === atual ? 'ativa' : ''}">${r}</button>`).join('')}</div>`;
  return `<div id="apTelhaResumo">${apTFechResumoHtml(fr)}</div>
    <div class="ap-linha ap-mapa-barra">${seg('segApZoom', [['compacto', 'Compacto'], ['normal', 'Normal'], ['grande', 'Grande']], apEst.zoom, 'data-ap-zoom')}
      <div class="ap-legenda">${leg('joist feita', 'instalada')}${leg('joist pend', 'pendente')}${selLeg}</div>
      <span class="nota">clique ou arraste o mouse sobre as telhas; o nome do trecho marca todas as pendentes dele.</span></div>
    <div id="apMapaInfo" class="ap-info">Passe o mouse sobre uma telha para ver o trecho e o número dela.</div>
    <div class="tabela-rolagem apm-caixa">${apTFechSvg(fr)}</div>
    <p class="nota">Cada faixa é uma telha do fechamento lateral, em elevação: ${nf(fr.total)} telhas — Lado A e Lado H (vãos entre eixos, do eixo 01 ao 20) e oitões dos eixos 01 e 20 (faixas AB a GH). ${(fr.telha || {}).projeto ? `As telhas seguem a prancha de paginação do projeto (${esc(fr.telha.projeto)}). Nos oitões 01 e 20, cada coluna tem <b>duas telhas selecionáveis: inferior e superior</b>, conforme os comprimentos da prancha. Clique ou arraste na peça desejada. As colunas são numeradas a partir do eixo A; nos lados a numeração parte do eixo 01. Apontamentos antigos da coluna inteira continuam abrangendo as duas peças, sem novo lançamento de avanço. A altura do desenho é proporcional ao comprimento.` : 'O IFC informa quantas telhas há em cada trecho; dentro do trecho elas aparecem na ordem 01, 02, 03…'} Cada telha vale <b>1,00 m de largura × altura de projeto</b> (média de ${nf(apTelhaM2(fr), 2)} m²; projeto inteiro = ${nf((fr.telha || {}).m2_total_projeto || 0, 2)} m², contrato da atividade "Instalação das telhas" = ${nf((fr.telha || {}).m2_total_contrato || 0, 2)} m²) e soma no serviço FECHAMENTO da Globo Aços e na medição (GLO-3.2.2-01).</p>`;
}

function apFrenteHtml(ctx) {
  const fr = apFrenteAtual();
  if (fr && apModoTelha()) return apTelhaHtml(ctx, fr);
  if (fr && apEst.modo === 'tfech') return apTFechHtml(ctx, fr);
  if (!fr) return window._frentes
    ? '<p class="vazio">O mapa desta frente ainda não chegou no programa. Ele vem junto com a atualização automática: aguarde alguns minutos ou clique em "Verificar atualização" no topo da tela.</p>'
    : '<p class="vazio">Carregando o mapa do IFC…</p>';
  const tipo = AP_FRENTE[apEst.modo];
  const etapas = fr.etapas || [];
  if (etapas.length && !etapas.includes(apEst.etapa)) apEst.etapa = etapas[0];
  const etapa = etapas.length ? apEst.etapa : '';
  const feitas = new Map();
  (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === tipo).forEach(a => {
    feitas.set(`${a.faixa}|${a.rua}|${a.letra || ''}`, a);
  });
  const nFeitas = fr.partes.reduce((n, p) => n + p.celulas.filter(c => feitas.has(`${p.id}|${c.trecho}|${etapa}`)).length, 0);
  const nTotal = fr.partes.reduce((n, p) => n + p.celulas.length, 0);
  const ehTF = apEst.modo === 'tfech', m2TF = ehTF ? apTelhaM2(fr) : 0;   // telhas do fechamento lateral: cada trecho tem N telhas e vale N × m² por telha
  const telFeitas = ehTF ? fr.partes.reduce((n, p) => n + p.celulas.filter(c => feitas.has(`${p.id}|${c.trecho}|${etapa}`)).reduce((m, c) => m + (c.total || 0), 0), 0) : 0;
  const barra = etapas.length
    ? `<div class="seg" id="segApEtapa">${etapas.map(e => `<button data-ap-etapa="${esc(e)}" class="${e === etapa ? 'ativa' : ''}">${esc(cap(e.replace(/^MARQUISE – /, '')))}</button>`).join('')}</div>` : '';
  const leg = (cls, txt, st = '') => `<span><i class="apm-leg ${cls}" ${st ? `style="${st}"` : ''}></i>${txt}</span>`;
  const selLeg = apEmpresas(ctx).map(e => leg('joist sel', `selecionado ${esc(e.nome)}`, `--sel:${corSelEmp(e.nome)}`)).join('');
  if (apEst.modo === 'cont' && fr.elevacao) return apContravHtml(fr, feitas, selLeg);
  if (apEst.modo === 'fech' && fr.partes.some(p => p.elev)) return apFechElevHtml(fr, feitas, etapa, selLeg, leg);
  let h = `<div class="ap-linha ap-mapa-barra">${barra}
    <span class="nota">${ehTF ? `${nf(nFeitas)} de ${nf(nTotal)} trechos · <b>${nf(telFeitas)} de ${nf(fr.total)} telhas</b> ≈ ${nf(telFeitas * m2TF, 1)} de ${nf(fr.total * m2TF, 1)} m² (${nf(fr.total ? telFeitas / fr.total * 100 : 0, 1)}%)` : `${nf(nFeitas)} de ${nf(nTotal)} trechos montados${etapa ? ' nesta etapa' : ''} · ${nf(fr.total)} peças no IFC`}</span>
    <div class="ap-legenda">${leg('joist feita', 'montado')}${leg('joist pend', 'pendente')}${selLeg}</div></div>
    <div class="tabela-rolagem"><table class="ap-frente" data-sem-ferramentas><tbody>`;
  fr.partes.forEach(p => {
    const feitasP = p.celulas.filter(c => feitas.has(`${p.id}|${c.trecho}|${etapa}`)).length;
    h += `<tr><th class="apf-rot"><b>${esc(p.nome)}</b><span class="nota">${feitasP}/${p.celulas.length} · ${nf(p.total)} ${ehTF ? 'telhas' : 'peças'}</span></th>`;
    p.celulas.forEach(c => {
      const k = `${p.id}|${c.trecho}|${etapa}`;
      const feita = feitas.get(k), emp = apEst.frente.get(`${tipo}|${k}`);
      const det = Object.entries(c.pecas).map(([n, q]) => `${n}: ${q}`).join('\n');
      const tit = `${p.nome} · ${c.trecho}${c.posicao_ifc ? ' · IFC ' + c.posicao_ifc + ' · ' + c.guid : ''}${etapa ? ' · ' + etapa : ''}\n${c.total} ${ehTF ? `telhas ≈ ${nf(c.total * m2TF, 1)} m²` : 'peças'}${det && !ehTF ? '\n' + det : ''}` +
        (feita ? `\nMontado em ${fdA(feita.data)} (${feita.empresa || ''})` : '');
      const estilo = emp ? `style="--sel:${corSelEmp(emp)}"` : feita?.empresa ? `style="--sel:${corSelEmp(feita.empresa)}"` : '';
      h += `<td><button type="button" class="apf-cel ${feita ? 'feita' : emp ? 'sel' : 'pend'}" ${estilo}
        data-ap-frente="${esc(k)}" ${feita ? 'disabled' : ''} title="${esc(tit)}"><b>${fr.por_eixo ? 'Eixo ' : ''}${esc(c.trecho)}</b><small>${fr.por_eixo ? esc(c.marca) + ' · ' : ''}${c.total || '—'}</small></button></td>`;
    });
    h += '</tr>';
  });
  h += '</tbody></table></div>';
  if (ehTF) h += `<p class="nota"><b>Telhas do fechamento lateral (Globo Aços).</b> Cada telha é uma peça ${esc(fr.familias.join(', '))} do IFC, contada por vão entre eixos nos lados A e H e por faixa nos oitões 01 e 20. Cada telha vale ${nf(m2TF, 2)} m² (${nf(fr.telha.m2_total_contrato, 1)} m² do contrato ÷ ${nf(fr.total)} telhas do projeto).</p>`;
  h += `<p class="nota">Cada célula é um trecho montável deste mapa, extraído do IFC (${esc(fr.familias.join(', '))}). O número embaixo é a quantidade de peças do trecho; passe o mouse para ver a composição. ` +
    (fr.servico && ganNorm(fr.servico).includes('FECH LATERAL ESTRUTURA') ? 'A telha do fechamento não faz parte desta estrutura: é apontada pela Globo Aços em "Telhas de fechamento". Ao apontar, baixam do estoque as terças, os espaçadores e os suportes de terça (ST). ' : '') +
    (fr.por_eixo ? 'As vigas são identificadas pelo eixo do pilar, lado, TAG e GUID originais do IFC. ' : '') +
    (fr.servico || etapa ? `O apontamento soma no serviço <b>${esc(cap(etapa || fr.servico))}</b> do controle de produção.` :
      'Esta frente não tem coluna no controle de produção: o apontamento serve de controle e não soma na produção.') + '</p>';
  return h;
}

// Fechamento lateral — estrutura em ELEVAÇÃO (vista lateral nos lados A e H, vista frontal nos oitões), desenhada pelo IFC:
// pilares dos eixos (cheios) e intermediários (tracejados), terças na altura real e espaçadores; cada vão entre eixos é um trecho clicável.
const AP_FECH_W = { compacto: 1500, normal: 2600, grande: 4200 };
function apFechElevSvg(p, feitas, etapa) {
  const e = p.elev, W = AP_FECH_W[apEst.zoom] || AP_FECH_W.normal, H = 150, mE = 14, mT = 22, mB = 30;
  const sx = W / (e.fim - e.ini), X = v => mE + (v - e.ini) * sx, Z = z => mT + (e.zmax - z) / ((e.zmax - e.zmin) || 1) * H;
  let o = `<svg class="apf-elev" viewBox="0 0 ${W + mE * 2} ${H + mT + mB}" width="${W + mE * 2}" height="${H + mT + mB}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(p.nome)}">`;
  p.celulas.forEach(c => {
    const r = e.cel[c.trecho]; if (!r) return;
    const k = `${p.id}|${c.trecho}|${etapa}`, feita = feitas.get(k) || (c.pai && feitas.get(`${p.id}|${c.pai}|${etapa}`)), emp = apEst.frente.get(`FECHAMENTO|${k}`);
    const cor = feita ? corSelEmp(feita.empresa || '') : emp ? corSelEmp(emp) : null;
    const tit = `${p.nome} · trecho ${c.trecho} · ${c.total} peças${feita ? `\nMontado em ${fdA(feita.data)} (${feita.empresa || ''})` : emp ? `\nSelecionado: ${emp}` : '\nPendente: clique para selecionar'}`;
    o += `<g ${feita ? '' : `data-ap-frente="${esc(k)}" tabindex="0" role="button" style="cursor:pointer"`}><title>${esc(tit)}</title>` +
      `<rect x="${X(r[0])}" y="${mT - 4}" width="${(r[1] - r[0]) * sx}" height="${H + 8}" fill="${cor || '#ffffff'}" fill-opacity="${feita ? 0.55 : emp ? 0.35 : 0}" stroke="${emp ? '#14202b' : 'none'}" stroke-width="${emp ? 1.5 : 0}"/>` +
      `<text x="${X((r[0] + r[1]) / 2)}" y="${H + mT + 22}" text-anchor="middle" font-size="${(r[1] - r[0]) * sx < 48 ? 8 : 11}" font-weight="700" fill="#14202b">${esc(c.trecho)}</text></g>`;
  });
  e.eixos.forEach(([n, v, princ]) => { const x = X(v);
    o += `<line x1="${x}" x2="${x}" y1="${mT - 8}" y2="${mT + H + 6}" stroke="${princ ? '#344054' : '#98a2b3'}" stroke-width="${princ ? 3 : 1.6}" ${princ ? '' : 'stroke-dasharray="5 4"'} pointer-events="none"/>` +
      `<text x="${x}" y="${mT - 11}" text-anchor="middle" font-size="${princ ? 11 : 9}" font-weight="${princ ? 700 : 400}" fill="${princ ? '#14202b' : '#667085'}" pointer-events="none">${esc(n)}</text>`; });
  e.esp.forEach(([v, z1, z2]) => { o += `<line x1="${X(v)}" x2="${X(v)}" y1="${Z(z2)}" y2="${Z(z1)}" stroke="#7a5af8" stroke-width="1" pointer-events="none"/>`; });
  e.tercas.forEach(([a, b, z]) => { o += `<line x1="${X(a)}" x2="${X(b)}" y1="${Z(z)}" y2="${Z(z)}" stroke="#0b6bcb" stroke-width="2.2" pointer-events="none"/>`; });
  e.sup.forEach(([v, z]) => { o += `<rect x="${X(v) - 2.5}" y="${Z(z) - 2.5}" width="5" height="5" fill="#f79009" pointer-events="none"/>`; });
  return o + '</svg>';
}
function apFechElevHtml(fr, feitas, etapa, selLeg, leg) {
  const fz = (p, c) => feitas.has(`${p.id}|${c.trecho}|${etapa}`) || (c.pai && feitas.has(`${p.id}|${c.pai}|${etapa}`));
  const nFeitas = fr.partes.reduce((n, p) => n + p.celulas.filter(c => fz(p, c)).length, 0), nTotal = fr.partes.reduce((n, p) => n + p.celulas.length, 0);
  const zoom = `<div class="seg">${[['compacto', 'Compacto'], ['normal', 'Normal'], ['grande', 'Grande']].map(([k, v]) => `<button type="button" class="${(apEst.zoom || 'normal') === k ? 'ativa' : ''}" data-ap-zoom="${k}">${v}</button>`).join('')}</div>`;
  const l = (cor, txt, tr) => `<span><i class="apm-leg" style="background:${tr ? 'none' : cor};border:${tr ? `2px ${tr} ${cor}` : `1px solid ${cor}`}"></i>${txt}</span>`;
  let h = `<div class="ap-linha ap-mapa-barra">${zoom}<span class="nota">${nf(nFeitas)} de ${nf(nTotal)} trechos montados · ${nf(fr.total)} peças no IFC</span>
    <div class="ap-legenda">${l('#0b6bcb', 'terça')}${l('#7a5af8', 'espaçador')}${l('#f79009', 'suporte de terça (ST)')}${l('#344054', 'pilar do eixo', 'solid')}${l('#98a2b3', 'pilar intermediário', 'dashed')}${leg('joist feita', 'montado')}${selLeg}</div></div>`;
  fr.partes.forEach(p => {
    if (!p.elev) return;
    const fp = p.celulas.filter(c => fz(p, c)).length;
    h += `<h3 class="apf-elev-tit">${esc(p.nome)} <span class="nota">${p.elev.vista === 'frontal' ? 'vista frontal (oitão)' : 'vista lateral'} · ${fp}/${p.celulas.length} trechos · ${nf(p.total)} peças</span></h3><div class="tabela-rolagem apm-caixa">${apFechElevSvg(p, feitas, etapa)}</div>`;
  });
  h += `<p class="nota">Desenho do IFC do galpão: cada linha azul é uma terça na altura real, entre os pilares dos eixos (linha cheia) e os pilares intermediários (tracejada). Nos lados A e H cada trecho vai do pilar do eixo ao pilar intermediário (ex.: 07-07a e 07a-08): clique no trecho para selecionar; cada trecho lança 1 vão; a telha do fechamento é apontada pela Globo Aços em "Telhas de fechamento". Ao apontar, baixam do estoque as terças, os espaçadores e os suportes de terça (ST). O apontamento soma no serviço <b>${esc(cap(etapa || fr.servico || ''))}</b> do controle de produção.</p>`;
  return h;
}

// Mapa geral (só consulta): todas as atividades que têm apontamento, com todas as vistas — planta de joists e vigas, contraventamento
// em elevação, fechamento lateral (lados e oitões, desenho do IFC), marquise, telhas, perfilagem e telhas do fechamento — pintadas pela empresa que montou.
function apGeralHtml() {
  if (typeof reMapa !== 'function') return '<p class="aviso">Recarregue a página (Ctrl+F5) para ver o mapa geral.</p>';
  if (!window._frentes) { frentesMontagem(() => renderApont()); return '<p class="vazio">Carregando os mapas do IFC…</p>'; }
  if (!window._regras_baixa && typeof regrasBaixa === 'function') { regrasBaixa(() => renderApont()); return '<p class="vazio">Carregando as regras de montagem…</p>'; }
  const ate = apEst.data && apEst.data < hoje() ? hoje() : (apEst.data || hoje());
  const PAL = ['#16a34a', '#2563eb', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
  const empsAll = [...new Set((T.apontamentos || []).map(a => a.empresa).filter(Boolean))].sort();
  const corE = e => (COR_EMP[e] ? corEmpHex(e) : PAL[Math.max(0, empsAll.indexOf(e)) % PAL.length]);
  const m = reMapa('', '0000-01-01', ate, { corEmp: corE, rotPer: 'montado(s)', porEmp: true, validas: null });
  if (!m) return '<p class="vazio">Esta obra não tem mapas de montagem.</p>';
  if (m.sem) return `<p class="aviso">${esc(m.sem)}</p>`;
  const linhas = [], figs = [];
  const lin = (rot, feitas, total, un = '') => { const p = total ? feitas / total * 100 : 0;
    linhas.push(`<tr><td><b>${esc(rot)}</b></td><td class="n">${nf(feitas, 0)}${un}</td><td class="n">${nf(total, 0)}${un}</td><td class="n">${nf(Math.max(0, total - feitas), 0)}${un}</td><td class="n"><b>${nf(p, 1)}%</b></td><td style="min-width:140px"><div class="apg-barra"><i style="width:${Math.min(100, p)}%"></i></div></td></tr>`); };
  const fig = (tit, svg, nota = '') => figs.push(`<section class="apg-fig"><h3>${esc(tit)}</h3><div class="tabela-rolagem">${svg}</div>${nota ? `<p class="nota">${nota}</p>` : ''}</section>`);
  if (m.planta) {
    lin('Joists', m.joist.feitas, m.joist.total); lin('Vigas', m.viga.feitas, m.viga.total);
    fig('Joists e vigas — planta do galpão', m.planta.svg, 'Cada retângulo é uma joist (43 por rua); os quadrados nos eixos são as vigas.');
  }
  if (m.contrav) { lin('Contraventamento (kits)', m.cont.feitas, m.cont.total); fig('Contraventamento — vista elevada', m.contrav.svg, m.contrav.vistaAp ? 'T = tirante (TP), C = CTH06, X = kit CTH; colorido = montado (cor da empresa), cinza = pendente.' : 'Cada X é um kit de contraventamento.'); }
  if (m.fech) { const f = m.fech.n; lin('Fechamento lateral — estrutura (trechos)', f.per + f.ant + f.outra, m.fech.total); fig('Fechamento lateral — estrutura (lados A e H em vista lateral, oitões 01 e 20 em vista frontal)', m.fech.svg); }
  const ax = axCarregar();   // anexos (Portaria, Eclusa, Refeitório, Vestiário): planta do IFC por prédio
  if (ax && ax.predios) {
    const fx = axFeitas(), m3 = axDo3d(), emA = [...new Set([...fx.values()].map(a => a.empresa))];
    Object.keys(ax.predios).forEach(pr => {
      const ps = ax.pecas.filter(p => p[0] === pr), nF = ps.filter(p => fx.has(p[7]) || m3[p[7]]).length;
      lin(`Anexo ${pr} (peças)`, nF, ps.length);
      fig(`Anexo ${pr} — planta (peças do IFC)`, axSvg(pr, ps, fx, null, false, e => apgCorEmp(e, emA), 1000));
    });
  }
  const fr = (window._frentes.frentes || {}).marquise;
  if (fr && fr.partes) {   // marquise: trechos apontados (qualquer etapa) por parte
    const feitas = new Set((T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'MARQUISE' && (!a.data || a.data <= ate)).map(a => `${a.faixa}|${a.rua}`));
    let tot = 0, ok = 0, svg = '<div class="apg-marq">';
    fr.partes.forEach(p => {
      svg += `<div class="apg-marq-l"><b>${esc(p.nome)}</b>` + p.celulas.map(c => { const f = feitas.has(`${p.id}|${c.trecho}`); tot++; if (f) ok++; const a = f ? (T.apontamentos || []).find(x => (x.tipo || '').toUpperCase() === 'MARQUISE' && x.faixa === p.id && x.rua === c.trecho) : null;
        return `<span class="apg-cel" style="${a ? `background:${corE(a.empresa)};color:#fff` : ''}" title="${esc(p.nome + ' · ' + c.trecho + (a ? ` · ${a.empresa} · ${fdA(a.data)}${a.letra ? ' · ' + a.letra : ''}` : ' · pendente'))}">${esc(c.trecho)}</span>`; }).join('') + '</div>';
    });
    if (ok) { lin('Marquise (trechos com apontamento)', ok, tot); fig('Marquise', svg + '</div>', 'Trecho pintado = já tem apontamento em alguma etapa da marquise.'); }
  }
  [['Telhas da cobertura', m.telha, 'telha(s)'], ['Perfilagem das telhas', m.perfil, 'faixa(s)']].forEach(([rot, t, u]) => {
    if (!t) return;
    lin(rot, t.n.per + t.n.ant + t.n.outra, t.total);
    fig(rot + ' (do eixo 01 ao 20)', t.fases.map(f => `<p class="nota"><b>${esc(f.nome)}</b></p>${f.svg}`).join(''), `Cada faixa é ${u === 'telha(s)' ? 'uma telha' : 'uma fiada de perfilagem'} (${nf(t.m2, 2)} m²).`);
  });
  if (m.tfech) {
    lin('Telhas do fechamento lateral', m.tfech.n.per + m.tfech.n.ant + m.tfech.n.outra, m.tfech.total);
    if (m.tfech.svg) fig('Telhas do fechamento lateral (lados A e H e oitões 01 e 20, em elevação)', m.tfech.svg, 'Cada faixa é uma telha; colorida = instalada (cor da empresa), cinza = pendente. O número embaixo de cada trecho é instaladas / total.');
  }
  const emps = [...new Set([...(T.apontamentos || []).map(a => a.empresa).filter(Boolean), ...empresasAtivas()])];   // inclui quem ainda não apontou (ex.: ESTRUTURA MONTAGENS)
  const sw = c => `<i style="display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:4px;vertical-align:middle;background:${c};border:1px solid #94a3b8"></i>`;
  const leg = emps.map(e => `<span>${sw(corE(e))}${esc(e)}</span>`).join('') + `<span>${sw('#fff')}pendente</span>`;
  return `<div class="ap-linha ap-mapa-barra"><span class="nota">Só consulta: para apontar, escolha a atividade nos botões acima. Situação até ${fdA(ate)}.</span><div class="ap-legenda">${leg}</div></div>
    <div class="tabela-rolagem"><table><thead><tr><th>Atividade</th><th class="n">Feito</th><th class="n">Total</th><th class="n">Falta</th><th class="n">% concluído</th><th>Avanço</th></tr></thead><tbody>${linhas.join('') || '<tr><td colspan="6" class="vazio">Nenhuma atividade com apontamento.</td></tr>'}</tbody></table></div>
    ${figs.join('')}`;
}

// ---- Anexos da G200 (Portaria, Eclusa, Refeitório, Vestiário): planta do prédio com cada peça montável do IFC, clicável.
// O apontamento é por peça (GUID) numa atividade do catálogo do BM (rota apontamento-pecas): a peça fica montada aqui, no mapa geral, no RDO e no Modelo 3D.
const AX = { dados: null, pend: null, predio: '', produto: '', atividade: '', emp: '', sel: new Set(), zoom: 1 };
function axCarregar() {
  if (AX.dados || AX.pend) return AX.dados;
  AX.pend = fetch(API + 'anexos-mapa', { cache: 'no-store' }).then(r => r.ok ? r.json() : { pecas: [], predios: {} }).catch(() => ({ pecas: [], predios: {} }))
    .then(j => { AX.dados = j; AX.pend = null; if (apEst.modo === 'anex' || apEst.modo === 'geral') renderApont(); });
  return null;
}
const axFeitas = () => { const m = new Map(); (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'PECA').forEach(a => { if (!m.has(a.letra)) m.set(a.letra, a); }); return m; };
// 3D: peças marcadas como içadas/torqueadas no Modelo 3D também contam como montadas (M.m3d_montadas: guid → {data, empresa})
const axDo3d = () => (AX.dados && AX.dados.m3d) || {};
function axSvg(predio, pecas, feitas, sel, interativo, corE, W = 1100, contexto = null) {
  const b = AX.dados.predios[predio]; if (!b) return '';
  const dx = (b.x1 - b.x0) || 1, dy = (b.y1 - b.y0) || 1, H = Math.max(260, Math.min(900, W * dy / dx)), sc = Math.min((W - 20) / dx, (H - 20) / dy);
  const X = x => 10 + (x - b.x0) * sc, Y = y => H - 10 - (y - b.y0) * sc, m3 = axDo3d();
  let o = `<svg class="ax-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(predio)}"><rect width="${W}" height="${H}" fill="#fbfcfe"/>`;
  // contorno real da peça vista de cima (retângulo girado com a peça, lido do IFC); sem ele, a caixa reta
  const forma = (p, attrs) => p[11] ? `<polygon points="${[0, 2, 4, 6].map(i => `${X(p[11][i]).toFixed(1)},${Y(p[11][i + 1]).toFixed(1)}`).join(' ')}" ${attrs}/>`
    : `<rect x="${X(p[3])}" y="${Y(p[6])}" width="${Math.max(2, (p[5] - p[3]) * sc)}" height="${Math.max(2, (p[6] - p[4]) * sc)}" ${attrs}/>`;
  const fundoP = p => /TELHA|RUFO|CALHA|BOCAL/.test(p[1]);
  if (contexto) contexto.forEach(p => { o += forma(p, `fill="none" stroke="#cbd5e1" stroke-width="0.4" pointer-events="none"`); });   // demais peças do prédio, só de referência
  pecas.slice().sort((p, q) => (fundoP(q) - fundoP(p)) || ((q[5] - q[3]) * (q[6] - q[4]) - (p[5] - p[3]) * (p[6] - p[4]))).forEach(p => {
    const f = feitas.get(p[7]) || (m3[p[7]] ? { empresa: m3[p[7]].empresa || '3D', data: m3[p[7]].data, de3d: true } : null), s = sel && sel.has(p[7]);
    const w = Math.max(2, (p[5] - p[3]) * sc), h = Math.max(2, (p[6] - p[4]) * sc);
    const fundo = /TELHA|RUFO|CALHA/.test(p[1]);   // telhas e calhas ficam claras, por baixo da estrutura
    const cor = s ? '#f59e0b' : f ? corE(f.empresa) : fundo ? '#eef2f7' : '#94a3b8';
    const tit = `${p[2] || p[1]} · ${p[1]}${p[10] ? ' · ' + p[10] : ''}${f ? `\nMontada em ${fdA(f.data)} (${f.empresa})${f.de3d ? ' — marcada no Modelo 3D' : ''}` : interativo ? '\nPendente: clique para selecionar' : '\nPendente'}`;
    o += forma(p, `fill="${cor}" fill-opacity="${f || s ? 0.9 : fundo ? 0.9 : 0.8}" stroke="${s ? '#92400e' : f ? '#14202b' : fundo ? '#d5dce6' : '#475569'}" stroke-width="${s ? 1.6 : fundo ? 0.3 : 0.7}" stroke-linejoin="round" ${interativo && !f ? `data-ax-guid="${esc(p[7])}" style="cursor:pointer"` : ''}`).replace(/\/>$/, `><title>${esc(tit)}</title></${p[11] ? 'polygon' : 'rect'}>`);
    if (interativo && !f && !fundo) o += forma(p, `fill="none" stroke="transparent" stroke-width="7" data-ax-guid="${esc(p[7])}" style="cursor:pointer"`).replace(/\/>$/, `><title>${esc(tit)}</title></${p[11] ? 'polygon' : 'rect'}>`);   // área de clique maior nas peças finas
  });
  return o + '</svg>';
}
// atividade que pode receber apontamento por peça: não é fiscalização (medida pelo avanço) e ainda tem quantidade no catálogo
// (a que foi toda repassada a outra empresa fica com quantidade 0 e sai da lista; quem recebeu ganhou a atividade de execução)
const axApontavel = a => !!a && !bmMedeAvanco(a) && Number(a.qtd) > 0;
function axAtividades(predio) {   // atividades do catálogo do BM ligadas ao prédio (pelo nome do item) — de qualquer empresa
  const k = ganNorm(predio).replace('ECLUSA', 'ECLUSA');
  const ats = bmTab('bm_atividades').filter(a => axApontavel(a) && ganNorm((a.item_desc || '') + ' ' + (a.atividade || '')).includes(k));
  return (ats.length ? ats : bmTab('bm_atividades').filter(axApontavel)).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), 'pt', { numeric: true }));
}
// empresas que podem ter montado peças do prédio aberto: as que têm atividade com saldo nele (inclusive a recebida por transferência)
const axEmpresasPredio = () => AX.predio ? [...new Set(axAtividades(AX.predio).map(a => a.empresa))].filter(e => !empInativa(e)) : [];
// mesma atividade da obra (chave sem o prefixo da empresa; a de execução recebida por transferência usa a chave de origem)
const axMesmaChave = (a, chave) => !!chave && (vcChaveAtiv(a.codigo) === chave || bmChaveObra(a) === chave || bmSufixo(a.codigo) === bmSufixo(chave));
// atividade de cada peça pelo IFC: vínculo confirmado em Suprimentos › Vínculos (produto + prédio) ou a sugestão automática da mesma tela
function axChaveSugerida(produto, predio) {
  if (typeof vcSugerir !== 'function') return '';
  const up = s => String(s || '').toUpperCase(), d = (M && M.vinculos_material) || {};
  const dec = d[`${up(produto)}|${predio}`] || d[`${up(produto)}|${up(predio)}`];
  if (dec && dec.estado === 'confirmado' && dec.atividade) return dec.atividade;
  const cat = new Map(bmTab('bm_atividades').map(a => [vcChaveAtiv(a.codigo), a]));
  const sg = vcSugerir(up(produto), predio, cat);
  return sg ? sg.key : '';
}
// área de cada telha dos anexos para atividade em m² (mesma regra do servidor: anexo_telha_dims em api.php)
const AX_TELHA_DIM = { VESTIARIO: [23, 0.49], REFEITORIO: [23, 0.49] };
function axTelhaM2(p) {
  if (!/TELHA/i.test(String(p[1] || ''))) return null;
  const d = AX_TELHA_DIM[String(p[0] || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()];
  return d ? Math.round(d[0] * d[1] * 1e4) / 1e4 : null;
}
function axAreaSel(at) {
  if (!at || !/m\s*[²2]/i.test(at.unidade || '') || !AX.sel.size) return null;
  const sel = AX.dados.pecas.filter(p => AX.sel.has(p[7]));
  const a = sel.map(axTelhaM2);
  return a.some(x => x == null) ? null : { n: sel.length, m2: a.reduce((s, x) => s + x, 0), un: a[0] };
}
function apAnexHtml() {
  const d = axCarregar();
  if (!d) return '<p class="vazio">Carregando o mapa dos anexos (IFC)…</p>';
  const predios = Object.keys(d.predios || {});
  if (!predios.length) return '<p class="vazio">Esta obra não tem o mapa dos anexos.</p>';
  if (!predios.includes(AX.predio)) { AX.predio = predios[0]; AX.produto = ''; AX.sel = new Set(); }
  const doPredio = d.pecas.filter(p => p[0] === AX.predio), produtos = [...new Set(doPredio.map(p => p[1]))].sort();
  if (AX.produto && !produtos.includes(AX.produto)) AX.produto = '';
  const vis = doPredio.filter(p => !AX.produto || p[1] === AX.produto), feitas = axFeitas(), m3 = axDo3d();
  const todasAts = axAtividades(AX.predio);
  if (AX.emp && !axEmpresasPredio().includes(AX.emp)) AX.emp = '';
  let ats = AX.emp ? todasAts.filter(a => a.empresa === AX.emp) : todasAts;
  const chaveIfc = AX.produto ? axChaveSugerida(AX.produto, AX.predio) : '';
  const sugeridas = chaveIfc ? bmTab('bm_atividades').filter(a => axApontavel(a) && axMesmaChave(a, chaveIfc) && (!AX.emp || a.empresa === AX.emp)) : [];
  if (sugeridas.length) ats = [...sugeridas, ...ats.filter(a => !sugeridas.includes(a))];
  if (!AX.ativManual && sugeridas.length) AX.atividade = sugeridas[0].codigo;
  if (!ats.some(a => a.codigo === AX.atividade)) AX.atividade = ats[0]?.codigo || '';
  const at = ats.find(a => a.codigo === AX.atividade);
  const semAtivEmp = AX.emp && !ats.length;
  const nF = doPredio.filter(p => feitas.has(p[7]) || m3[p[7]]).length;
  const emps = [...new Set([...feitas.values()].map(a => a.empresa))];
  const corE = e => apgCorEmp(e, emps);
  const pend = vis.filter(p => !feitas.has(p[7]) && !m3[p[7]]);
  return `<div class="ap-linha ap-mapa-barra">
      <div class="seg">${predios.map(n => `<button type="button" class="${n === AX.predio ? 'ativa' : ''}" data-ax-predio="${esc(n)}">${esc(n)}</button>`).join('')}</div>
      <label class="rot-sel">Produto <select data-ax-produto><option value="">Todos (${nf(doPredio.length)})</option>${produtos.map(n => `<option ${n === AX.produto ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="rot-sel">Atividade do BM <select data-ax-ativ>${ats.map(a => `<option value="${esc(a.codigo)}" ${a.codigo === AX.atividade ? 'selected' : ''}>${esc(a.codigo)} · ${esc(a.atividade)} · ${esc(a.empresa)}${sugeridas.includes(a) ? ' · sugerida pelo IFC' : ''}</option>`).join('')}</select></label>
    </div>
    <div class="ap-linha"><span class="nota">${at ? `Empresa que montou: <b>${esc(at.empresa)}</b>${bmEhExecAv(at) ? ' · atividade de execução recebida por transferência' : ''} (troque na barra do topo)` : semAtivEmp ? `<b>${esc(AX.emp)}</b> não tem atividade com saldo em ${esc(AX.predio)}.` : 'Escolha a empresa que montou (barra do topo) ou a atividade.'}</span></div>
    <div class="ap-linha"><span class="nota"><b>${nf(nF)} de ${nf(doPredio.length)}</b> peças montadas em ${esc(AX.predio)} · ${nf(AX.sel.size)} selecionada(s)${(() => { const ar = axAreaSel(at); return ar ? ` = <b>${nf(ar.m2, 2)} m²</b> (${nf(ar.n)} telha(s) × ${nf(ar.un, 2)} m², 23 × 0,49 m)` : ''; })()}${at ? ` · lança em <b>${esc(at.atividade)}</b> (${esc(at.empresa)}, ${esc(at.unidade || '')})` : ''}</span>
      <button type="button" class="btn" data-ax-todas ${pend.length ? '' : 'disabled'}>Selecionar pendentes visíveis (${nf(pend.length)})</button>
      <button type="button" class="btn" data-ax-limpar ${AX.sel.size ? '' : 'disabled'}>Limpar</button>
      <button type="button" class="btn primario" data-ax-salvar ${AX.sel.size && at ? '' : 'disabled'}>Salvar apontamento (${nf(AX.sel.size)})</button>
      <div class="ap-legenda">${emps.map(e => `<span><i style="display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:4px;background:${corE(e)}"></i>${esc(e)}</span>`).join('')}<span><i style="display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:4px;background:#f59e0b"></i>selecionada</span><span><i style="display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:4px;background:#cbd5e1"></i>pendente</span></div></div>
    <div class="tabela-rolagem apm-caixa">${axSvg(AX.predio, vis, feitas, AX.sel, true, corE, 1100, AX.produto ? doPredio.filter(p => p[1] !== AX.produto) : null)}</div>
    <p class="nota">Planta do IFC do prédio (vista de cima): cada retângulo é uma peça montável (viga, terça, joist, telha…). Escolha o produto: a atividade vem sozinha pelo vínculo do IFC (Suprimentos › Vínculos), e pode ser trocada. Clique para selecionar; a empresa e a unidade vêm da atividade. A peça apontada aparece também no mapa geral, no RDO e no Modelo 3D; as peças marcadas como içadas/torqueadas no Modelo 3D aparecem aqui como montadas.</p>`;
}
const APG_PAL = ['#16a34a', '#2563eb', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
function apgCorEmp(e, lista) { if (COR_EMP[e]) return corEmpHex(e); const l = [...new Set([...(lista || []), ...(T.apontamentos || []).map(a => a.empresa).filter(Boolean)])].sort(); return APG_PAL[Math.max(0, l.indexOf(e)) % APG_PAL.length]; }
async function axSalvar() {
  const pecas = [...AX.sel].map(guid => ({ guid }));
  const prods = new Set(AX.dados.pecas.filter(p => AX.sel.has(p[7])).map(p => p[1]));
  if (prods.size > 1 && !confirm(`A seleção tem ${prods.size} produtos diferentes (${[...prods].join(', ')}) e todas vão para a mesma atividade. Para usar a atividade de cada produto pelo IFC, filtre por produto. Continuar assim?`)) return;
  try {
    const r = await postar(API + 'apontamento-pecas', { anexos: true, data: apEst.data, atividade: AX.atividade, empresa: AX.emp || null, pecas, lanca_producao: !apEst.regular, obs: ($('#apObs')?.value || '').trim() || null });
    AX.sel = new Set(); await carregar(); toast(`${nf(r.salvos)} peça(s) apontada(s) · ${r.empresa} · ${nf(r.quantidade, 2)} ${r.unidade || ''}`);
  } catch (err) { toast(err.message, true); }
}

function apMapaHtml(ctx) {
  if (apEst.modo === 'geral') return apGeralHtml();
  if (apEst.modo === 'anex') return apAnexHtml();
  if (apEst.modo in AP_FRENTE) return apFrenteHtml(ctx);
  if (apEst.modo === 'mapa') {
    const leg = (cls, txt, st = '') => `<span><i class="apm-leg ${cls}" ${st ? `style="${st}"` : ''}></i>${txt}</span>`;
    const selLeg = apEmpresas(ctx).map(e => leg('joist sel', `selecionada ${esc(e.nome)}`, `--sel:${corSelEmp(e.nome)}`)).join('');
    const seg = (id, lista, atual, attr) => `<div class="seg" id="${id}">${lista.map(([k, r]) => `<button ${attr}="${k}" class="${k === atual ? 'ativa' : ''}">${r}</button>`).join('')}</div>`;
    return `<div class="ap-linha ap-mapa-barra">${seg('segApFase', [['fase2', 'Fase 2 (Eixos 01-11)'], ['fase1', 'Fase 1 (Eixos 11-20)'], ['todos', 'Todos']], apEst.fase, 'data-ap-fase')}
      ${seg('segApZoom', [['compacto', 'Compacto'], ['normal', 'Normal'], ['grande', 'Grande'], ['maximo', 'Máximo']], apEst.zoom, 'data-ap-zoom')}
      <div class="ap-legenda">${leg('joist feita', 'joist montada')}${leg('viga feita', 'viga montada')}${leg('joist pend', 'pendente')}${selLeg}</div></div>
      <div id="apMapaInfo" class="ap-info">${AP_INFO_PADRAO}</div>
      <div class="ap-mapa-grid">
        <div class="ap-mapa-col"><div id="apMapaSvg" class="tabela-rolagem apm-caixa">${apMapaSvg(ctx)}</div></div>
        <div id="apSelLog" class="ap-sel-log">${apSelLogHtml(ctx)}</div>
      </div>
      <p class="nota">Cada retângulo é uma joist: são ${ctx.layout.length} por rua, da estação A (topo) à H (base); a posição do retângulo define a viga de apoio e o tipo de parafuso. Quadrados nos eixos: vigas (maior = apoio/VC01, menor = intermediária). Embaixo de cada rua: joists apontadas/${ctx.limRua}. Clique no número do eixo para marcar todas as vigas pendentes dele.</p>`;
  }
  const tabela = (eixos, letras) => `<div class="tabela-rolagem"><table class="ap-mapa"><thead><tr><th>Eixo</th>${letras.map(l => `<th class="n" title="${ctx.crit[l].viga} · ${AP_TIPO[ctx.crit[l].evento_viga]}">${l}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>` +
    eixos.map(x => {
      let n = 0;
      const tds = letras.map(l => {
        const m = ctx.vigaMontada.get(ctx.vigaId(x, l));
        if (m) n++;
        return `<td class="n"><button type="button" class="ap-cel ${m ? 'ap-ok' : 'ap-blq'}" data-ap-eixo="${x}" title="${ctx.vigaId(x, l)}${m ? ' · montada em ' + fdA(m.data) + ' (' + (m.empresa || '?') + ')' : ''}">${m ? '✓' : '·'}</button></td>`;
      }).join('');
      return `<tr><td><b>${x}</b></td>${tds}<td class="n">${n}/${letras.length}</td></tr>`;
    }).join('') + '</tbody></table></div>';
  const comuns = ctx.cfg.eixos.filter(x => !ctx.ehOitao(x)), oitoes = ctx.cfg.eixos.filter(ctx.ehOitao);
  const totalVigas = soma0(ctx.cfg.eixos, x => ctx.letrasEixo(x).length);
  return tabela(comuns, ctx.letras) +
    (oitoes.length ? `<p class="nota"><b>Oitões (eixos ${oitoes.join(' e ')}):</b> ${ctx.letrasEixo(oitoes[0]).length} vigas em cada, uma por trecho do projeto (IFC). Previsto no galpão: ${nf(comuns.length)} × ${ctx.letras.length} + ${nf(oitoes.length)} × ${ctx.letrasEixo(oitoes[0]).length} = ${nf(totalVigas)} vigas.</p>` + tabela(oitoes, ctx.letrasEixo(oitoes[0])) : '');
}
const AP_INFO_PADRAO = 'Passe o mouse sobre uma joist ou viga para ver a posição e o tipo.';

function apSelLogHtml(ctx) {
  const sel = apSelecao(ctx);
  const total = sel.nJ + sel.nV + sel.nF;
  if (!total) return `<div class="ap-sel-log-vazio">Nenhum item selecionado<br><span class="nota">Clique ou arraste no mapa para selecionar joists e vigas.</span></div>`;
  let html = `<div class="ap-sel-log-topo"><b>${nf(total)}</b> item(ns) selecionado(s)</div>`;
  if (sel.nJ) {
    const porEmpJ = new Map();
    sel.joists.forEach(j => { const e = j.emp || '?'; if (!porEmpJ.has(e)) porEmpJ.set(e, []); porEmpJ.get(e).push(j); });
    html += `<div class="ap-sel-log-secao">Joists · ${nf(sel.nJ)}</div>`;
    for (const [emp, items] of porEmpJ) {
      html += `<div class="ap-sel-log-emp" style="--c:${corEmp(emp)}"><b>${esc(emp === '?' ? 'Sem empresa' : emp)}</b> · ${nf(items.length)} joist(s)</div>`;
      const porRua = new Map();
      items.forEach(j => { if (!porRua.has(j.rua)) porRua.set(j.rua, []); porRua.get(j.rua).push(j.slot); });
      for (const [rua, slots] of [...porRua].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
        const sl = [...slots].sort((a, b) => a - b);
        const faixa = items.find(j => j.rua === rua)?.faixa || '';
        html += `<div class="ap-sel-log-linha"><b>Rua ${esc(rua)}</b>${faixa ? ` <span class="nota">(${esc(faixa)})</span>` : ''}: slot ${sl.join(', ')}</div>`;
      }
    }
  }
  if (sel.nV) {
    const porEmpV = new Map();
    sel.vigas.forEach(v => { const e = v.emp || '?'; if (!porEmpV.has(e)) porEmpV.set(e, []); porEmpV.get(e).push(v); });
    html += `<div class="ap-sel-log-secao">Vigas · ${nf(sel.nV)}</div>`;
    for (const [emp, items] of porEmpV) {
      html += `<div class="ap-sel-log-emp" style="--c:${corEmp(emp)}"><b>${esc(emp === '?' ? 'Sem empresa' : emp)}</b> · ${nf(items.length)} viga(s)</div>`;
      items.forEach(v => { html += `<div class="ap-sel-log-linha">Eixo ${esc(v.eixo)} · Letra ${esc(v.letra)}</div>`; });
    }
  }
  if (sel.nF) {
    html += `<div class="ap-sel-log-secao">Frentes · ${nf(sel.nF)}</div>`;
    const porEmpF = new Map();
    sel.frente.forEach(f => { const e = f.emp || '?'; if (!porEmpF.has(e)) porEmpF.set(e, []); porEmpF.get(e).push(f); });
    for (const [emp, items] of porEmpF) {
      html += `<div class="ap-sel-log-emp" style="--c:${corEmp(emp)}"><b>${esc(emp === '?' ? 'Sem empresa' : emp)}</b> · ${nf(items.length)} trecho(s)</div>`;
      items.forEach(f => { html += `<div class="ap-sel-log-linha">${esc(f.tipo)} · ${esc(f.parte)} · trecho ${esc(f.trecho)}</div>`; });
    }
  }
  return html;
}

// Conciliação: o que foi lançado na produção (grade, base do BM) x o que foi apontado no mapa, por empresa.
const apDeTelha = a => ['TELHA', 'PERFILAGEM', 'TELHAFECH'].includes((a.tipo || '').toUpperCase());   // telhas e perfilagem são da Globo Aços: fora da conciliação das joists/vigas
function apConciliacaoHtml(ctx) {
  const nomes = apEmpresasDe(ctx.cfg.servico_joist).map(e => e.nome);
  const vazia = x => !nomes.includes(x);
  const semEmp = (T.apontamentos || []).filter(a => !apDeTelha(a) && vazia(a.empresa));
  const linhas = nomes.map(n => ({ n, lj: prodServico(ctx.cfg.servico_joist, n, '0000-01-01', '9999-12-31'), lv: prodServico(ctx.cfg.servico_viga, n, '0000-01-01', '9999-12-31'),
    aj: soma0(ctx.joists.filter(a => a.empresa === n), a => a.qtd), av: ctx.vigas.filter(a => a.empresa === n).length }));
  if (semEmp.length) linhas.push({ n: 'A DEFINIR', lj: 0, lv: 0, aj: soma0(semEmp.filter(a => (a.tipo || '').toUpperCase() === 'JOIST'), a => a.qtd), av: semEmp.filter(a => (a.tipo || '').toUpperCase() === 'VIGA').length, semEmp: true });
  const tot = linhas.reduce((o, l) => ({ lj: o.lj + l.lj, aj: o.aj + l.aj, lv: o.lv + l.lv, av: o.av + l.av }), { lj: 0, aj: 0, lv: 0, av: 0 });
  const dif = (l, a, por) => {
    if (por) return '<td class="n" colspan="1">—</td>';
    const d = l - a;
    return `<td class="n ${d === 0 ? 'valor-ok' : d > 0 ? '' : 'valor-neg'}"><b>${d > 0 ? '+' : ''}${nf(d)}</b></td>`;
  };
  const tr = (l, forte) => `<tr>${l.n === 'Total' ? '<td><b>Total</b></td>' : `<td><span class="emp-tag" style="--c:${corEmp(l.n)}">${esc(l.n)}</span></td>`}
    <td class="n">${nf(l.lj)}</td><td class="n">${nf(l.aj)}</td>${dif(l.lj, l.aj, l.semEmp && !forte)}
    <td class="n">${nf(l.lv)}</td><td class="n">${nf(l.av)}</td>${dif(l.lv, l.av, l.semEmp && !forte)}</tr>`;
  return `<thead><tr><th>Empresa</th><th class="n">Joists lançadas</th><th class="n">Apontadas</th><th class="n">Dif.</th><th class="n">Vigas lançadas</th><th class="n">Apontadas</th><th class="n">Dif.</th></tr></thead><tbody>` +
    linhas.map(l => tr(l)).join('') + tr({ n: 'Total', ...tot }, true) + '</tbody>';
}

const apDef = { tipo: 'VIGA', emp: '', e0: '', e1: '', l0: 'A', l1: 'H' };
function apDefLinhas(ctx) {
  const nomes = apEmpresasDe(ctx.cfg.servico_joist).map(e => e.nome);
  const i0 = ctx.letras.indexOf(apDef.l0), i1 = ctx.letras.indexOf(apDef.l1);
  return (T.apontamentos || []).filter(a => !nomes.includes(a.empresa) && (a.lanca_producao || '').toUpperCase() !== 'SIM' && (a.tipo || '').toUpperCase() === apDef.tipo).filter(a => {
    const eixo = apDef.tipo === 'VIGA' ? a.eixo : (a.rua || '').split('-')[0], i = ctx.letras.indexOf(ctx.crit[a.letra]?.oitao ? ctx.crit[a.letra].faixa[0] : a.letra);
    return eixo >= apDef.e0 && eixo <= apDef.e1 && i >= Math.min(i0, i1) && i <= Math.max(i0, i1);
  });
}
function apDefHtml(ctx) {
  const nomes = apEmpresasDe(ctx.cfg.servico_joist).map(e => e.nome);
  const pend = (T.apontamentos || []).filter(a => !apDeTelha(a) && !nomes.includes(a.empresa));
  if (!pend.length) return '';
  const tem = t => pend.some(a => (a.tipo || '').toUpperCase() === t);
  if (!tem(apDef.tipo)) apDef.tipo = tem('VIGA') ? 'VIGA' : 'JOIST';
  const eixos = ctx.cfg.eixos;
  if (!eixos.includes(apDef.e0)) apDef.e0 = eixos.find(e => +e >= 11) || eixos[0];
  if (!eixos.includes(apDef.e1)) apDef.e1 = eixos[eixos.length - 1];
  const sel = (id, lista, val) => `<select data-ap-def="${id}">${lista.map(x => `<option ${x === val ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
  return `<div class="ap-def"><p class="nota"><b>${nf(pend.length)} registro(s) do histórico sem empresa.</b> Defina quem montou por região (vale só para o histórico; o BM continua vindo dos lançamentos).</p>
    <div class="ap-linha"><label class="rot-sel">Peça ${sel('tipo', ['VIGA', 'JOIST'].filter(tem), apDef.tipo)}</label>
      <label class="rot-sel">Eixos de ${sel('e0', eixos, apDef.e0)} até ${sel('e1', eixos, apDef.e1)}</label>
      <label class="rot-sel">Letras de ${sel('l0', ctx.letras, apDef.l0)} até ${sel('l1', ctx.letras, apDef.l1)}</label>
      <label class="rot-sel">Empresa <select data-ap-def="emp"><option value="">— escolha —</option>${nomes.map(n => `<option ${n === apDef.emp ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <button class="btn primario" id="apDefAplicar">Definir empresa</button><span class="nota" id="apDefPrev">${apDefPrevTxt(ctx)}</span></div></div>`;
}
const apDefPrevTxt = ctx => { const n = apDefLinhas(ctx).reduce((s, a) => s + (a.qtd || 0), 0); return `${nf(n)} ${apDef.tipo === 'VIGA' ? 'viga(s)' : 'joist(s)'} nessa região`; };

const AP_MODOS = [['geral', 'Mapa geral (todas)'], ['mapa', 'Mapa (clicar)'], ['anex', 'Anexos (peças)'], ['viga', 'Digitar vigas'],
  ['fech', 'Fechamento lateral'], ['marq', 'Marquise'], ['cont', 'Contraventamento'], ['telha', 'Telhas (Globo Aços)'], ['perfil', 'Perfilagem (Globo Aços)'], ['tfech', 'Telhas de fechamento (Globo Aços)']];
// Redesenhar o apontamento (selecionar um trecho, uma viga, trocar zoom) não pode voltar os mapas e tabelas largas para o início:
// guarda a rolagem lateral de cada quadro rolável da aba e devolve depois de redesenhar.
function renderApont() {
  const ab = document.getElementById('aba-apont');
  const sel = '.tabela-rolagem, .apm-caixa';
  const chave = (el, i) => i + '|' + ((el.querySelector('table, svg') || {}).className?.baseVal ?? (el.querySelector('table') || {}).className ?? '');
  const antes = new Map();
  if (ab) ab.querySelectorAll(sel).forEach((el, i) => { if (el.scrollLeft || el.scrollTop) antes.set(chave(el, i), [el.scrollLeft, el.scrollTop]); });
  try { return renderApontCorpo(); }
  finally {
    if (ab && antes.size) ab.querySelectorAll(sel).forEach((el, i) => {
      const v = antes.get(chave(el, i)); if (!v) return;
      el.scrollLeft = v[0]; el.scrollTop = v[1];
      const topo = el.previousElementSibling;
      if (topo && topo.classList.contains('scroll-topo')) topo.scrollLeft = el.scrollLeft;
    });
  }
}
function renderApontCorpo() {
  if (!M) return;
  if (M.mapa_obra && typeof renderApontGenerico === 'function') return renderApontGenerico();   // obra criada pela importação automática: mapa por peça
  $('#aba-apont').classList.remove('ap-gen-ativo'); $('#apGen').hidden = true;
  const regras = regrasBaixa(renderApont);
  if (!regras) { $('#apForm').innerHTML = '<p class="vazio">Carregando regras...</p>'; return; }
  if (!regras.faixas_posicoes) { $('#apForm').innerHTML = '<p class="vazio">regras_baixa.json sem as regras de apontamento.</p>'; return; }
  frentesMontagem(renderApont);   // mapas de fechamento, marquise e contraventamento (carga preguiçosa)
  const ctx = apContexto(regras);
  apGarantirEstado(ctx);
  { const modosAp = subsVisiveis('apont', AP_MODOS); if (!modosAp.some(([k]) => k === apEst.modo)) apEst.modo = modosAp[0][0]; }   // modo ocultado pelo administrador: cai no primeiro visível

  const { cfg } = ctx;
  const prodJ = prodServico(cfg.servico_joist, null, '0000-01-01', '9999-12-31'), prodV = prodServico(cfg.servico_viga, null, '0000-01-01', '9999-12-31');
  const apJ = soma0(ctx.joists, a => a.qtd), apV = ctx.vigas.length;
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const dif = (prod, ap) => prod >= ap ? `${nf(prod - ap)} a apontar` : `apontadas ${nf(ap - prod)} acima da produção: confira`;
  const cor = (prod, ap) => prod === ap ? 'var(--verde)' : prod > ap ? 'var(--amarelo)' : 'var(--vermelho)';
  let lib = 0, tot = 0, completas = 0;
  ctx.ruas.forEach(r => { if ((ctx.totalRua.get(r) || 0) >= ctx.limRua) completas++; Object.keys(ctx.pos).forEach(f => { tot++; if (ctx.quadrante(r, f).liberado) lib++; }); });
  $('#apTiles').innerHTML =
    tile('Joists içadas (produção)', nf(prodJ), `${nf(apJ)} apontadas por quadrante · ${dif(prodJ, apJ)}`, cor(prodJ, apJ)) +
    tile('Vigas montadas (produção)', nf(prodV), `${nf(apV)} apontadas por tipo · ${dif(prodV, apV)}`, cor(prodV, apV)) +
    tile('Ruas completas', `${completas}/${ctx.ruas.length}`, `${ctx.limRua} joists por rua · ${nf(ctx.limGalpao)} no galpão`, 'var(--verde)') +
    tile('Quadrantes liberados', `${lib}/${tot}`, 'vigas apontadas nos dois eixos', 'var(--acento)');

  $('#segApModo').innerHTML = subsVisiveis('apont', AP_MODOS)
    .map(([k, r]) => `<button data-ap-modo="${k}" class="${k === apEst.modo ? 'ativa' : ''}">${r}</button>`).join('');
  $('#apBarra').innerHTML = apBarraHtml(ctx);
  $('#apForm').innerHTML = apFormHtml(regras, ctx);
  const fr = apFrenteAtual();
  $('#apMapaTit').textContent = apEst.modo === 'anex' ? 'Anexos — planta de cada prédio com as peças do IFC (clique para selecionar)'
    : apEst.modo === 'geral' ? 'Mapa geral — tudo o que já foi apontado, por atividade e por vista'
    : apEst.modo === 'mapa' ? 'Mapa de montagem (clique para selecionar)'
    : apEst.modo === 'viga' ? 'Situação das vigas (eixo × letra)'
    : (fr ? fr.titulo + ' (clique para selecionar)' : 'Carregando o mapa do IFC…');
  const seguro = (rot, fn) => { try { return fn(); } catch (e) { console.error('Apontar montagem —', rot, e); return `<p class="aviso">Não foi possível montar ${rot}: ${esc(e.message || e)}</p>`; } };
  $('#apMapa').innerHTML = seguro('o mapa', () => apMapaHtml(ctx));
  $('#apEfeitos').innerHTML = seguro('os efeitos do apontamento', () => apEfeitosHtml(regras, ctx));
  $('#tabApConc').innerHTML = seguro('a conciliação', () => apConciliacaoHtml(ctx));
  $('#apDefEmp').innerHTML = seguro('a definição de empresa', () => apDefHtml(ctx));

  apEst.ctxHist = ctx;
  apHistRender(ctx);
  patchDatas();
  requestAnimationFrame(syncScrollTopo);
}

// "Últimos apontamentos": filtros por empresa, tipo, produção, período e texto (valem para todo o histórico; a lista continua mostrando 40 até "Ver todos").
const apHistSomaProducao = a => (a.lanca_producao || '').toUpperCase() === 'SIM'
  && ((a.tipo || '').toUpperCase() !== 'CONTRAVENTAMENTO' || String(a.viga_id || '').startsWith('producao:contraventamento'));
const apHistTipoRot = a => ({ FECHAMENTO: 'Fechamento', MARQUISE: 'Marquise', CONTRAVENTAMENTO: 'Contravent.', TELHA: 'Telha', PERFILAGEM: 'Perfilagem', TELHAFECH: 'Telha fech.', JOIST: 'Joist', VIGA: 'Viga' })[(a.tipo || '').toUpperCase()] || 'Viga';
function apHistPassa(a) {
  const f = apEst.histFiltro;
  if (window.USUARIO_RESTRITO && normEmp(a.empresa) !== normEmp(window.USUARIO_RESTRITO)) return false;   // empresa só vê os próprios apontamentos na lista
  if (f.emp && a.empresa !== f.emp) return false;
  if (f.tipo && apHistTipoRot(a) !== f.tipo) return false;
  if (f.prod && (apHistSomaProducao(a) ? 'soma' : 'regularização') !== f.prod) return false;
  if (f.ini && (!a.data || a.data < f.ini)) return false;
  if (f.fim && (!a.data || a.data > f.fim)) return false;
  if (f.q) {
    const txt = ganNorm([fdA(a.data), a.empresa, apHistTipoRot(a), a.faixa, a.rua, a.letra, a.slot, a.viga_id, a.obs].join(' '));
    if (!f.q.split(/\s+/).filter(Boolean).every(t => txt.includes(ganNorm(t)))) return false;
  }
  return true;
}
function apHistFiltrosHtml(todas) {
  const el = $('#apHistFiltros');
  if (!el) return;
  const f = apEst.histFiltro, unicos = fn => [...new Set(todas.map(fn).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
  const sel = (id, rot, valores, atual) => `<label class="ap-filtro">${rot}<select id="${id}"><option value="">Todos</option>${valores.map(v => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  const ativo = Object.values(f).some(Boolean);
  el.innerHTML = `${sel('apHfEmp', 'Empresa', unicos(a => a.empresa), f.emp)}${sel('apHfTipo', 'Tipo', unicos(apHistTipoRot), f.tipo)}${sel('apHfProd', 'Produção', ['soma', 'regularização'], f.prod)}
    <label class="ap-filtro">De<input type="date" id="apHfIni" value="${esc(f.ini)}"></label><label class="ap-filtro">Até<input type="date" id="apHfFim" value="${esc(f.fim)}"></label>
    <label class="ap-filtro ap-filtro-q">Buscar<input type="search" id="apHfQ" placeholder="rua, faixa, viga, obs…" value="${esc(f.q)}"></label>
    <button class="btn" id="apHfLimpar" ${ativo ? '' : 'disabled'}>Limpar filtros</button>`;
}
function apHistFiltrar() {   // refaz só a lista (sem redesenhar o mapa); a barra de filtros mantém o foco de quem está digitando
  const ctx = apEst.ctxHist;
  if (!ctx) return renderApont();
  apHistRender(ctx, true);
}
function apHistRender(ctx, manterFiltros) {
  const todasSemFiltro = [...(T.apontamentos || [])].filter(a => !window.USUARIO_RESTRITO || normEmp(a.empresa) === normEmp(window.USUARIO_RESTRITO)).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || b.linha - a.linha);
  const histTodas = todasSemFiltro.filter(apHistPassa);   // os filtros valem para todo o histórico, não só para as 40 linhas mostradas
  apEst.histTotal = histTodas.length;
  const hist = apEst.histTodos ? histTodas : histTodas.slice(0, 40);
  const linhasHist = new Set(todasSemFiltro.map(a => String(a.linha)));
  apEst.histSel = new Set([...apEst.histSel].filter(l => linhasHist.has(l)));   // some o que já foi excluído
  $('#tabApHist').innerHTML = `<thead><tr><th><input type="checkbox" id="apHistTodos" title="Selecionar todos os apontamentos da lista" aria-label="Selecionar todos"></th><th>Data</th><th>Empresa</th><th>Tipo</th><th>Local</th><th class="n">Qtd</th><th>Produção</th><th>Obs.</th><th></th></tr></thead><tbody>` +
    (hist.length ? hist.map(a => {
      const tipo = (a.tipo || '').toUpperCase(), joist = tipo === 'JOIST';
      const c = ctx.crit[a.letra] || {};
      const rotFrente = { FECHAMENTO: 'Fechamento', MARQUISE: 'Marquise', CONTRAVENTAMENTO: 'Contravent.', TELHA: 'Telha', PERFILAGEM: 'Perfilagem', TELHAFECH: 'Telha fech.' }[tipo];
      return `<tr class="${apEst.histSel.has(String(a.linha)) ? 'ap-hist-sel' : ''}"><td><input type="checkbox" data-ap-hist-sel="${a.linha}" ${apEst.histSel.has(String(a.linha)) ? 'checked' : ''} aria-label="Selecionar apontamento"></td><td>${fdA(a.data)}</td><td><span class="emp-tag" style="--c:${corEmp(a.empresa)}">${esc(a.empresa)}</span></td><td>${rotFrente || (joist ? 'Joist' : 'Viga')}</td>
        <td>${rotFrente ? `${esc(a.faixa)} · ${esc(a.rua)}${a.letra ? ' · ' + esc(cap(a.letra)) : ''}`
          : joist ? `Rua ${esc(a.rua)} · ${a.slot ? 'joist ' + a.slot + ' · ' : ''}faixa ${esc(a.faixa)} · apoio ${esc(a.letra)} (${esc(c.viga || '')})` : `${esc(a.viga_id)} · ${esc(AP_TIPO[c.evento_viga] || '')}`}</td>
        <td class="n">${nf(a.qtd)}</td><td>${apHistSomaProducao(a) ? 'soma' : 'regularização'}</td><td class="sub">${esc(a.obs || '')}</td>
        <td><button class="link" data-ap-excluir="${a.linha}">Excluir</button></td></tr>`;
    }).join('') : `<tr><td colspan="9" class="vazio">${todasSemFiltro.length ? 'Nenhum apontamento com esses filtros.' : 'Nenhum apontamento ainda.'}</td></tr>`) + '</tbody>';
  apHistBarra(histTodas.length, hist.length);
  if (!manterFiltros) apHistFiltrosHtml(todasSemFiltro);
  else { const b = $('#apHfLimpar'); if (b) b.disabled = !Object.values(apEst.histFiltro).some(Boolean); }
  patchDatas();
}

// "Últimos apontamentos": seleção em lote (todos / por linha) e exclusão dos marcados.
const apHistLinhasVisiveis = () => [...document.querySelectorAll('#tabApHist [data-ap-hist-sel]')].filter(c => !c.closest('tr').classList.contains('tf-oculta'));
function apHistBarra(total, mostrando) {
  const el = $('#apHistBarra');
  if (!el) return;
  const n = apEst.histSel.size;
  const vis = apHistLinhasVisiveis(), marcadas = vis.filter(c => c.checked).length;
  const cab = $('#apHistTodos');
  if (cab) { cab.checked = vis.length > 0 && marcadas === vis.length; cab.indeterminate = marcadas > 0 && marcadas < vis.length; }
  el.innerHTML = `<button class="btn" id="apHistSelTodos">${vis.length && marcadas === vis.length ? 'Desmarcar todos' : 'Selecionar todos'}${vis.length ? ` (${vis.length})` : ''}</button>
    ${total > 40 || apEst.histTodos ? `<button class="btn" id="apHistVerTodos">${apEst.histTodos ? 'Ver só os últimos 40' : `Ver todos os ${nf(total)} apontamentos`}</button>` : ''}
    <span class="nota">${n ? `<b>${nf(n)}</b> selecionado(s)` : `Mostrando ${nf(mostrando)} de ${nf(total)} apontamentos`}</span>
    ${apHistSoPecas() ? `<button class="btn" id="apHistTrocar">Trocar empresa que montou (${nf(n)})</button>` : ''}
    <button class="btn perigo" id="apHistExcluir" ${n ? '' : 'disabled'}>Excluir selecionados${n ? ` (${nf(n)})` : ''}</button>`;
}
// apontamentos de peça (anexos) selecionados: podem trocar de empresa que montou
const apHistPecasSel = () => { const ids = new Set([...apEst.histSel].map(Number)); return (T.apontamentos || []).filter(a => ids.has(Number(a.linha)) && (a.tipo || '').toUpperCase() === 'PECA'); };
const apHistSoPecas = () => apEst.histSel.size > 0 && apHistPecasSel().length === apEst.histSel.size;
function apHistTrocarAbrir() {
  const sel = apHistPecasSel();
  if (!sel.length) return;
  const cat = bmTab('bm_atividades'), porCod = new Map(cat.map(a => [a.codigo, a]));
  const chaves = [...new Set(sel.map(a => { const x = porCod.get(a.eixo); return x ? bmChaveObra(x) : bmSufixo(a.eixo || ''); }))];
  const predios = [...new Set(sel.map(a => a.rua).filter(Boolean))];
  let ops = cat.filter(a => axApontavel(a) && chaves.some(k => axMesmaChave(a, k)));
  if (!ops.length) ops = predios.flatMap(p => axAtividades(p));
  ops = [...new Map(ops.map(a => [a.codigo, a])).values()];
  let dlg = $('#dlgApTrocar');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgApTrocar'; dlg.className = 'bm-transf-dlg'; document.body.appendChild(dlg); }
  const emps = [...new Set(sel.map(a => a.empresa))].join(', ');
  dlg.innerHTML = `<form method="dialog" class="ap-trocar">
    <h3>Trocar a empresa que montou</h3>
    <p class="nota">${nf(sel.length)} peça(s) de ${esc(predios.join(', ') || 'anexos')}, hoje em <b>${esc(emps)}</b>. A produção sai da atividade antiga e entra na atividade escolhida, no mesmo dia do apontamento.</p>
    <label class="rot-sel">Atividade da empresa que montou <select id="apTrocarAtiv">${ops.map(a => `<option value="${esc(a.codigo)}" ${bmEhExecAv(a) ? 'selected' : ''}>${esc(a.empresa)} · ${esc(a.codigo)} · ${esc(a.atividade)} (${nf(a.qtd)} ${esc(a.unidade || '')})</option>`).join('')}</select></label>
    <label class="caixa"><input type="checkbox" id="apTrocarLancar" checked> Lançar a produção na empresa nova (desmarque para manter como regularização)</label>
    <div class="ap-botoes"><button class="btn" value="cancelar">Cancelar</button><button type="button" class="btn primario" id="apTrocarOk" ${ops.length ? '' : 'disabled'}>Trocar empresa</button></div>
  </form>`;
  dlg.querySelector('#apTrocarOk').onclick = async () => {
    try {
      const r = await postar(API + 'apontamento-pecas', { trocar_empresa: true, anexos: true, linhas: sel.map(a => Number(a.linha)), atividade: dlg.querySelector('#apTrocarAtiv').value, lanca_producao: dlg.querySelector('#apTrocarLancar').checked });
      dlg.close(); apEst.histSel = new Set(); await carregar(); toast(`${nf(r.trocados)} peça(s) passaram para ${r.empresa} (${r.atividade})`);
    } catch (err) { toast(err.message, true); }
  };
  dlg.showModal();
}
function apHistMarcar(linhas, marcar) {
  linhas.forEach(c => { c.checked = marcar; c.closest('tr').classList.toggle('ap-hist-sel', marcar); if (marcar) apEst.histSel.add(c.dataset.apHistSel); else apEst.histSel.delete(c.dataset.apHistSel); });
  apHistBarra(apEst.histTotal, document.querySelectorAll('#tabApHist [data-ap-hist-sel]').length);
}
// peças apontadas por GUID (anexos) voltam pela rota de peças; as demais pela rota do mapa
async function apExcluirLinhas(linhas) {
  const ehPeca = new Set((T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'PECA').map(a => a.linha));
  const pecas = linhas.filter(l => ehPeca.has(l)), outras = linhas.filter(l => !ehPeca.has(l));
  if (pecas.length) await postar(API + 'apontamento-pecas', { excluir: true, linhas: pecas, anexos: true });
  if (outras.length === 1) await postar(API + 'apontamento', { excluir: true, linha: outras[0] });
  else if (outras.length) await postar(API + 'apontamento', { excluir: true, linhas: outras });
}
async function apHistExcluir(btn) {
  const linhas = [...apEst.histSel].map(Number);
  if (!linhas.length) return;
  if (!btn.dataset.confirmar) { btn.dataset.confirmar = '1'; btn.textContent = `Confirmar exclusão de ${nf(linhas.length)}`; return; }
  try { await apExcluirLinhas(linhas); apEst.histSel = new Set(); await carregar(); toast(`${nf(linhas.length)} apontamento(s) excluído(s) e produção ajustada`); }
  catch (err) { toast(err.message, true); }
}

// Atualiza só o que depende da seleção (mantém a rolagem do mapa).
function apAtualizarSelecao(redesenharMapa) {
  const regras = window._regras_baixa;
  if (!regras) return;
  const ctx = apContexto(regras);
  $('#apEfeitos').innerHTML = apEfeitosHtml(regras, ctx);
  $('#apResumo').textContent = apResumoTxt(ctx);
  apTelhaResumoAtualizar();
  if (redesenharMapa && apEst.modo === 'mapa') $('#apMapaSvg').innerHTML = apMapaSvg(ctx);
  const logEl = $('#apSelLog');
  if (logEl) logEl.innerHTML = apSelLogHtml(ctx);
}

async function salvarApontamento() {
  const regras = window._regras_baixa, ctx = apContexto(regras), s = apEst, sel = apSelecao(ctx);
  if (!sel.nJ && !sel.nV && !sel.nF) { toast('Selecione ao menos uma peça no mapa.', true); return; }
  if (sel.semEmpresa) { toast('Indique a empresa que montou (barra no topo) antes de salvar.', true); return; }
  const lote = [], porQuad = new Map(), porEixo = new Map();
  sel.joists.forEach(j => {
    const k = `${j.rua}|${j.emp}`;
    if (!porQuad.has(k)) porQuad.set(k, { tipo: 'JOIST', empresa: j.emp, rua: j.rua, slots: [] });
    porQuad.get(k).slots.push(j.slot);
  });
  sel.vigas.forEach(v => {
    const k = `${v.eixo}|${v.emp}`;
    if (!porEixo.has(k)) porEixo.set(k, { tipo: 'VIGA', empresa: v.emp, eixo: v.eixo, letras: [] });
porEixo.get(k).letras.push(v.letra);
  });
  const porFrente = new Map();
  sel.frente.forEach(f => {
    const k = `${f.tipo}|${f.parte}|${f.etapa}|${f.emp}`;
    if (!porFrente.has(k)) porFrente.set(k, { tipo: f.tipo, empresa: f.emp, parte: f.parte, etapa: f.etapa || null, trechos: [] });
    porFrente.get(k).trechos.push(f.trecho);
  });
  lote.push(...porQuad.values(), ...porEixo.values(), ...porFrente.values());
  const b = $('#apSalvar');
  b.disabled = true; b.textContent = 'Salvando…';
  try {
    const r = await postar(API + 'apontamento', { data: s.data, lanca_producao: !s.regular, obs: s.obs.trim() || null, lote });
    s.sel = new Set(); s.mapaJ = new Map(); s.mapaV = new Map(); s.frente = new Map(); s.obs = '';
    await carregar();
    const lanc = (r.lancamentos || []).map(l => `${l.empresa} · ${l.servico} +${nf(l.delta)} (dia fecha em ${nf(l.total)})`).join(' · ');
    const bmT = (r.bm_telhas || []).map(t => `${t.empresa} · ${nf(t.telhas)} telha(s) = ${nf(t.delta_m2, 1)} m² em ${t.codigo} (dia fecha em ${nf(t.total_m2, 1)} m²)`).join(' · ');
    const bmF = (r.bm_fechamento || []).map(t => `${t.empresa} · ${t.codigo} ${t.delta > 0 ? '+' : ''}${nf(t.delta)}`).join(' · ');
    const bmC = (r.bm_contraventamento || []).map(t => `${t.empresa} · ${t.codigo} +${nf(t.delta)} un`).join(' · ');
    toast(`${r.salvos} apontamento(s) salvo(s)`
      + (lanc ? `. Lançado em produção: ${lanc}` : (s.regular ? '. Regularização: não somou em Lançamentos.' : ''))
      + (bmT ? `. Medição (BM): ${bmT}` : '')
      + (bmF ? `. Lançamentos (fechamento lateral): ${bmF}` : '')
      + (bmC ? `. Lançamentos (contraventamento de pilares): ${bmC}` : '')
      + (r.avisos?.length ? '. Atenção: ' + r.avisos.join(' ') : ''),
      !!r.avisos?.length, (r.avisos?.length || lanc) ? 9000 : undefined);
  } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Salvar apontamento'; }
}

function apExigirEmpresa() {
  if (apEst.empresa) return true;
  toast('Indique primeiro a empresa que montou (barra no topo).', true);
  const p = document.querySelector('#apBarra .ap-pincel');
  if (p) { p.classList.remove('pisca'); void p.offsetWidth; p.classList.add('pisca'); }
  return false;
}

// Marca/desmarca um retângulo (joist) com a empresa atual; `modo` força 'add' ou 'remove' (arrastar).
function apMarcarSlot(ctx, chave, modo) {
  const [rua, slot] = chave.split('|');
  if (ctx.slotRow.has(chave)) return false;
  const atual = apEst.mapaJ.get(chave), remover = modo ? modo === 'remove' : atual === apEst.empresa;
  remover ? apEst.mapaJ.delete(chave) : apEst.mapaJ.set(chave, apEst.empresa);
  return true;
}
let apArraste = null, apUltimo = null, apArrasteT = null;
function apPintarTelha(el, modo) {   // só a faixa muda (redesenhar as 882 trocaria o elemento sob o mouse)
  const k = `${apTipoT()}|${el.dataset.apTelha}`;
  if (modo === 'add') { apEst.frente.set(k, apEst.empresa); el.setAttribute('class', 'apt-t sel'); el.style.setProperty('--sel', corSelEmp(apEst.empresa)); }
  else { apEst.frente.delete(k); el.setAttribute('class', 'apt-t pend'); el.style.removeProperty('--sel'); }
  apTelhaResumoAtualizar();
}
function apTelhaResumoAtualizar() {
  const el = $('#apTelhaResumo'), fr = apFrenteAtual();
  if (el && fr && apModoTelha()) el.innerHTML = apTelhaResumoHtml(fr);
  else if (el && fr && apEst.modo === 'tfech') el.innerHTML = apTFechResumoHtml(fr);
}
function apTelhasMarcar(de, ate) {   // marca (ou, se todas já estavam marcadas, desmarca) as telhas pendentes do intervalo
  const fr = apFrenteAtual(), id = fr.partes[0].id, tp = apTipoT(), feitas = new Set((T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === tp).map(a => String(a.rua)));
  const ks = []; for (let i = de; i <= ate; i++) { const num = String(i).padStart(4, '0'); if (!feitas.has(num)) ks.push(`${tp}|${id}|${num}|`); }
  const todas = ks.length && ks.every(k => apEst.frente.get(k) === apEst.empresa);
  ks.forEach(k => (todas ? apEst.frente.delete(k) : apEst.frente.set(k, apEst.empresa)));
}
// Arraste: marca todos os retângulos entre o último marcado e o atual (mouse rápido não pula joists), na mesma rua.
function apArrastarAte(ctx, chave) {
  const [rua, slot] = chave.split('|'), [ruaU, slotU] = (apUltimo || chave).split('|');
  const de = ruaU === rua ? +slotU : +slot, ate = +slot, passo = de <= ate ? 1 : -1;
  let mudou = false;
  for (let s = de; s !== ate + passo; s += passo) {
    const k = `${rua}|${s}`;
    if (apMarcarSlot(ctx, k, apArraste)) {
      const g = document.querySelector(`[data-ap-slot="${k}"]`);
      if (g) apPintarSlot(g, k);
      mudou = true;
    }
  }
  apUltimo = chave;
  if (mudou) apAtualizarSelecao(false);
}
function apPintarSlot(g, chave) {
  const emp = apEst.mapaJ.get(chave);
  g.classList.toggle('sel', !!emp); g.classList.toggle('pend', !emp);
  emp ? g.style.setProperty('--sel', corSelEmp(emp)) : g.style.removeProperty('--sel');
}

// Mapa geral (e telas com vários desenhos, como o fechamento lateral e os anexos): baixa TUDO o que está na tela — quadro-resumo e todas as vistas
function baixarMapaCompleto(apDiv) {
  const clone = apDiv.cloneNode(true);
  const orig = [...apDiv.querySelectorAll('svg')], cop = [...clone.querySelectorAll('svg')];
  orig.forEach((svg, n) => {   // estilos calculados (classes e variáveis CSS da página) vão para dentro do SVG
    const a = [svg, ...svg.querySelectorAll('*')], b = [cop[n], ...cop[n].querySelectorAll('*')];
    a.forEach((el, i) => { const dst = b[i]; if (!dst) return; const cs = getComputedStyle(el);
      ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'opacity', 'font-size', 'font-weight'].forEach(k => { const v = cs.getPropertyValue(k); if (v) dst.style.setProperty(k, v); }); });
    cop[n].style.maxWidth = '100%'; cop[n].style.height = 'auto';
  });
  clone.querySelectorAll('button, select, input, .tab-ferr, .tf-mais, script').forEach(e => e.remove());
  clone.querySelectorAll('.tabela-rolagem').forEach(e => { e.style.overflow = 'visible'; e.style.maxHeight = 'none'; });
  const tit = apEst.modo === 'geral' ? 'MAPEAMENTO GERAL'
    : ($('#apMapaTit')?.textContent || 'Mapa de montagem').replace(/\(clique.*\)/, '').trim();
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(tit)}</title><style>body{font-family:Arial,sans-serif;color:#111;margin:20px}h1{font-size:20px}h3{font-size:14px;margin:18px 0 6px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #ddd;padding:5px}.n{text-align:right}.nota{color:#555;font-size:11px}.apg-barra{height:10px;background:#f1f5f9}.apg-barra i{display:block;height:100%;background:#16a34a}.apg-cel{display:inline-block;min-width:40px;padding:3px;border:1px solid #c4cdd8;margin:2px;font-size:10px}svg{display:block;margin:4px 0}</style></head><body><h1>${esc(tit)}</h1><p class="nota">Situação em ${fdA(apEst.data || hoje())} · ${esc((D && D.obra && D.obra.nome) || '')}</p>${clone.innerHTML}</body></html>`;
  reAbrirPrevia(html, `mapa-geral-${ref}.html`, `${tit} · ${fdA(ref)}`);
}
async function baixarMapa() {
  const apDiv = $('#apMapa');
  const svg = apDiv && apDiv.querySelector('svg');
  if (!svg) { toast('Nenhum mapa para baixar', true); return; }
  if (apEst.modo === 'geral' || apDiv.querySelectorAll('svg').length > 1) return baixarMapaCompleto(apDiv);
  try {
    toast('Gerando imagem do mapa...');
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink','http://www.w3.org/1999/xlink');
    const box = svg.getBoundingClientRect(), w = Math.max(1, Math.ceil(box.width || svg.viewBox.baseVal.width || 1200));
    const h = Math.max(1, Math.ceil(box.height || svg.viewBox.baseVal.height || 800));
    clone.setAttribute('width', w); clone.setAttribute('height', h);
    // O mapa usa classes e variáveis CSS da página. Ao exportar o SVG isolado,
    // esses estilos não existem; copie os estilos calculados para preservar as cores.
    const origEls = [svg, ...svg.querySelectorAll('*')], cloneEls = [clone, ...clone.querySelectorAll('*')];
    origEls.forEach((el, i) => {
      const dst = cloneEls[i]; if (!dst) return;
      const cs = getComputedStyle(el);
      ['fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','font-family','font-size','font-weight','opacity'].forEach(k => {
        const v = cs.getPropertyValue(k); if (v && v !== 'none') dst.style.setProperty(k, v);
      });
    });
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {type:'image/svg+xml;charset=utf-8'});
    const src = URL.createObjectURL(blob), img = new Image();
    await new Promise((resolve,reject)=>{ img.onload=resolve; img.onerror=reject; img.src=src; });
    const canvas = document.createElement('canvas'); canvas.width=w*2; canvas.height=h*2;
    const ctx=canvas.getContext('2d'); ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(img,0,0,w*2,h*2); URL.revokeObjectURL(src);
    const png = canvas.toDataURL('image/png');
    const baixarPdf = async () => { try { await relPdfImagem(png, `mapa-montagem-${ref}.pdf`, `Mapa de montagem · ${fdA(ref)}`); toast('Mapa baixado em PDF.'); } catch (e) { console.error(e); toast('Não foi possível gerar o PDF: ' + (e.message || e), true); } };
    reAbrirPrevia(`<!doctype html><html><head><meta charset="utf-8"><title>Mapa de montagem</title></head><body style="margin:0;background:#fff"><img src="${png}" style="max-width:100%;display:block;margin:0 auto" alt="Mapa de montagem"></body></html>`,
      `mapa-montagem-${ref}.html`, `Mapa de montagem · ${fdA(ref)}`, { rotuloBaixar: 'Baixar mapa (PDF)', baixar: baixarPdf, semTemplate: true });   // visualização antes de baixar;
  } catch (err) { console.error(err); toast('Erro ao gerar mapa: '+(err?.message||err), true); }
}

function ligarApontamento() {
  const sec = document.getElementById('aba-apont');
  sec.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const alvo = ev.target.closest('.apc [data-ap-frente]');
    if (!alvo) return;
    ev.preventDefault();
    alvo.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  const regras = () => window._regras_baixa;
  sec.addEventListener('click', async ev => {
    const emp = ev.target.closest('[data-ap-emp]');
    if (emp && regras()) { apEst.empresa = emp.dataset.apEmp; $('#apBarra').innerHTML = apBarraHtml(apContexto(regras())); return apAtualizarSelecao(false); }
    const modo = ev.target.closest('[data-ap-modo]');
    if (modo) {
      apEst.modo = modo.dataset.apModo;
      const tipo = AP_FRENTE[apEst.modo];
      [...apEst.frente.keys()].filter(k => k.split('|')[0] !== tipo).forEach(k => apEst.frente.delete(k));
      return renderApont();
    }
    const etapa = ev.target.closest('[data-ap-etapa]');
    if (etapa) { apEst.etapa = etapa.dataset.apEtapa; return renderApont(); }
    const faixaT = ev.target.closest('[data-ap-telha-faixa]');
    if (faixaT && apFrenteAtual()) {
      if (!apExigirEmpresa()) return;
      const [a, b] = faixaT.dataset.apTelhaFaixa.split('-').map(Number);
      apTelhasMarcar(a, b);
      return renderApont();
    }
    if (ev.target.id === 'apTelMarcar' && apFrenteAtual()) {
      if (!apExigirEmpresa()) return;
      const n = apTelhaN(apFrenteAtual()), a = Math.max(1, Math.min(n, +$('#apTelDe').value || 1)), b = Math.max(1, Math.min(n, +$('#apTelAte').value || n));
      apTelhasMarcar(Math.min(a, b), Math.max(a, b));
      return renderApont();
    }
    const tfT = ev.target.closest('[data-ap-tfech]');
    if (tfT && apFrenteAtual()) {   // telhas do fechamento lateral: o nome do trecho marca (ou desmarca) as telhas pendentes dele
      if (!apExigirEmpresa()) return;
      const [pid, vao] = tfT.dataset.apTfech.split('|'), fr = apFrenteAtual(), feitas = apTFechFeitas(fr), p = fr.partes.find(x => x.id === pid);
      const ks = (p ? p.celulas : []).filter(c => c.vao === vao && !feitas.has(`${pid}|${c.trecho}`)).map(c => `TELHAFECH|${pid}|${c.trecho}|`);
      const todas = ks.length && ks.every(k => apEst.frente.get(k) === apEst.empresa);
      ks.forEach(k => (todas ? apEst.frente.delete(k) : apEst.frente.set(k, apEst.empresa)));
      return renderApont();
    }
    if (ev.target.closest('[data-ap-telha]')) return;   // telhas são tratadas em mousedown/arraste
    if (ev.target.id === 'apcMarcarVisiveis' && apFrenteAtual()?.elevacao) {
      if (!apExigirEmpresa()) return;
      const feitas = apcFeitas();
      const chaves = apcVisiveis(apFrenteAtual().elevacao.paineis, feitas).map(apcPainelChave)
        .filter(k => !feitas.has(k)).map(k => 'CONTRAVENTAMENTO|' + k);
      const desmarcar = chaves.every(k => apEst.frente.has(k));
      chaves.forEach(k => {
        if (desmarcar) apEst.frente.delete(k);
        else if (!apEst.frente.has(k)) apEst.frente.set(k, apEst.empresa);
      });
      return apcRenderSelecao();
    }
    const axg = ev.target.closest('[data-ax-guid]');
    if (axg) { const g = axg.dataset.axGuid; if (AX.sel.has(g)) AX.sel.delete(g); else AX.sel.add(g); return renderApont(); }
    const axp = ev.target.closest('[data-ax-predio]');
    if (axp) { AX.predio = axp.dataset.axPredio; AX.produto = ''; AX.sel = new Set(); return renderApont(); }
    const axe = ev.target.closest('[data-ax-emp]');
    if (axe) { AX.emp = axe.dataset.axEmp; AX.ativManual = false; return renderApont(); }
    if (ev.target.closest('[data-ax-todas]')) { const d = AX.dados, f = axFeitas(), m3 = axDo3d(); d.pecas.filter(p => p[0] === AX.predio && (!AX.produto || p[1] === AX.produto) && !f.has(p[7]) && !m3[p[7]]).forEach(p => AX.sel.add(p[7])); return renderApont(); }
    if (ev.target.closest('[data-ax-limpar]')) { AX.sel = new Set(); return renderApont(); }
    if (ev.target.closest('[data-ax-salvar]')) return axSalvar();
    const cel = ev.target.closest('[data-ap-frente]');
    if (cel) {
      if (!apExigirEmpresa()) return;
      const k = `${AP_FRENTE[apEst.modo]}|${cel.dataset.apFrente}`;
      if (apEst.frente.get(k) === apEst.empresa) apEst.frente.delete(k); else apEst.frente.set(k, apEst.empresa);
      if (apEst.modo === 'cont') return apcRenderSelecao();
      return renderApont();
    }
    const fase = ev.target.closest('[data-ap-fase]');
    if (fase) { apEst.fase = fase.dataset.apFase; return renderApont(); }
    const zoom = ev.target.closest('[data-ap-zoom]');
    if (zoom) { apEst.zoom = zoom.dataset.apZoom; return renderApont(); }
    if (ev.target.closest('[data-ap-slot]')) return;   // joists são tratadas em mousedown/arraste
    const viga = ev.target.closest('[data-ap-viga]');
    if (viga && regras()) {
      const ctx = apContexto(regras()), [e, l] = viga.dataset.apViga.split('|');
      if (ctx.vigaMontada.has(ctx.vigaId(e, l))) { toast('Essa viga já está apontada. Para corrigir, exclua o apontamento no histórico.'); return; }
      if (!apExigirEmpresa()) return;
      const k = viga.dataset.apViga;
      apEst.mapaV.get(k) === apEst.empresa ? apEst.mapaV.delete(k) : apEst.mapaV.set(k, apEst.empresa);
      return apAtualizarSelecao(true);
    }
    const eixoSel = ev.target.closest('[data-ap-eixosel]');
    if (eixoSel && regras()) {
      if (!apExigirEmpresa()) return;
      const ctx = apContexto(regras()), e = eixoSel.dataset.apEixosel;
      const pend = ctx.letrasEixo(e).filter(l => !ctx.vigaMontada.has(ctx.vigaId(e, l)));
      const todas = pend.every(l => apEst.mapaV.get(`${e}|${l}`) === apEst.empresa);
      pend.forEach(l => todas ? apEst.mapaV.delete(`${e}|${l}`) : apEst.mapaV.set(`${e}|${l}`, apEst.empresa));
      return apAtualizarSelecao(true);
    }
    const letra = ev.target.closest('[data-ap-letra]');
    if (letra) {
      const l = letra.dataset.apLetra;
      apEst.sel.has(l) ? apEst.sel.delete(l) : apEst.sel.add(l);
      return renderApont();
    }
    const eixo = ev.target.closest('[data-ap-eixo]');
    if (eixo) { apEst.eixo = eixo.dataset.apEixo; apEst.modo = 'viga'; apEst.sel = new Set(); return renderApont(); }
    if (ev.target.id === 'apDefAplicar' && regras()) {
      const ctx = apContexto(regras()), linhas = apDefLinhas(ctx).map(a => a.linha);
      if (!apDef.emp) { toast('Escolha a empresa que montou.', true); return; }
      if (!linhas.length) { toast('Nenhuma peça sem empresa nessa região.', true); return; }
      try { await postar(API + 'apontamento', { reatribuir: true, empresa: apDef.emp, linhas }); await carregar(); toast(`${linhas.length} registro(s) definidos como ${apDef.emp}`); }
      catch (err) { toast(err.message, true); }
      return;
    }
    if (ev.target.id === 'apLimpar') { apEst.sel = new Set(); apEst.mapaJ = new Map(); apEst.mapaV = new Map(); apEst.frente = new Map(); return renderApont(); }
    if (ev.target.id === 'apSalvar') return salvarApontamento();
    if (ev.target.id === 'btnBaixarMapa') return baixarMapa();
    if (ev.target.id === 'apHistSelTodos') { const vis = apHistLinhasVisiveis(); return apHistMarcar(vis, !(vis.length && vis.every(c => c.checked))); }
    if (ev.target.id === 'apHistVerTodos') { apEst.histTodos = !apEst.histTodos; return renderApont(); }
    if (ev.target.id === 'apHistExcluir') return apHistExcluir(ev.target);
    if (ev.target.id === 'apHistTrocar') return apHistTrocarAbrir();
    if (ev.target.id === 'apHfLimpar') { apEst.histFiltro = { emp: '', tipo: '', prod: '', ini: '', fim: '', q: '' }; apHistFiltrosHtml([...(T.apontamentos || [])]); return apHistFiltrar(); }
    const ex = ev.target.closest('[data-ap-excluir]');
    if (ex) {
      if (!ex.dataset.confirmar) { ex.dataset.confirmar = '1'; ex.textContent = 'Confirmar exclusão'; return; }
      try { await apExcluirLinhas([+ex.dataset.apExcluir]); await carregar(); toast('Apontamento excluído e produção ajustada'); }
      catch (err) { toast(err.message, true); }
    }
  });
  sec.addEventListener('change', ev => {
    if (ev.target.matches('[data-ax-produto]')) { AX.produto = ev.target.value; AX.ativManual = false; AX.sel = new Set(); return renderApont(); }
    if (ev.target.matches('[data-ax-ativ]')) { AX.atividade = ev.target.value; AX.ativManual = true; return renderApont(); }
    const id = ev.target.id;
    if (ev.target.dataset.apDef) {
      apDef[ev.target.dataset.apDef] = ev.target.value;
      if (ev.target.dataset.apDef === 'tipo') return renderApont();
      const p = $('#apDefPrev'); if (p && regras()) p.textContent = apDefPrevTxt(apContexto(regras()));
      return;
    }
    if (id === 'apData') { if (ehISO(ev.target.value)) apEst.data = ev.target.value; return apAtualizarSelecao(false); }
    const filtroCont = ev.target.dataset.apcFiltro;
    if (filtroCont) { apcFiltro[filtroCont] = ev.target.value; return apcRenderSelecao(); }
    if (id === 'apRegular') { apEst.regular = ev.target.checked; return apAtualizarSelecao(false); }
    if (id === 'apEixo') { apEst.eixo = ev.target.value; apEst.sel = new Set(); return renderApont(); }
    const hf = { apHfEmp: 'emp', apHfTipo: 'tipo', apHfProd: 'prod', apHfIni: 'ini', apHfFim: 'fim' }[id];
    if (hf) { apEst.histFiltro[hf] = ev.target.value; return apHistFiltrar(); }
    if (id === 'apHistTodos') return apHistMarcar(apHistLinhasVisiveis(), ev.target.checked);
    if (ev.target.dataset.apHistSel !== undefined) return apHistMarcar([ev.target], ev.target.checked);
  });
  // telhas: clique e arraste pintam várias faixas; a primeira decide se está marcando ou desmarcando
  sec.addEventListener('mousedown', ev => {
    const tel = ev.target.closest('[data-ap-telha]');
    if (!tel || ev.button) return;
    ev.preventDefault();
    if (!apExigirEmpresa()) return;
    if (tel.classList.contains('feita')) { toast('Essa telha já está apontada. Para corrigir, exclua o apontamento no histórico.'); return; }
    const k = `${apTipoT()}|${tel.dataset.apTelha}`;
    apArrasteT = apEst.frente.get(k) === apEst.empresa ? 'remove' : 'add';
    apPintarTelha(tel, apArrasteT);
  });
  sec.addEventListener('mouseover', ev => {
    const tel = ev.target.closest('[data-ap-telha]');
    if (apArrasteT && tel && !tel.classList.contains('feita')) apPintarTelha(tel, apArrasteT);
  });
  document.addEventListener('mouseup', () => {
    if (!apArrasteT) return;
    apArrasteT = null;
    if (regras()) apAtualizarSelecao(false);
  });
  // joists: clique e arraste pintam vários retângulos; o primeiro decide se está marcando ou desmarcando
  sec.addEventListener('mousedown', ev => {
    const slot = ev.target.closest('[data-ap-slot]');
    if (!slot || !regras() || ev.button) return;
    ev.preventDefault();
    if (!apExigirEmpresa()) return;
    const ctx = apContexto(regras()), k = slot.dataset.apSlot;
    if (ctx.slotRow.has(k)) { toast('Essa joist já está apontada. Para corrigir, exclua o apontamento no histórico.'); return; }
    apArraste = apEst.mapaJ.get(k) === apEst.empresa ? 'remove' : 'add';
    apMarcarSlot(ctx, k, apArraste);
    apPintarSlot(slot, k);
    apUltimo = k;
    apAtualizarSelecao(false);
  });
  sec.addEventListener('mouseover', ev => {
    const alvo = ev.target.closest('[data-ap-info]'), info = $('#apMapaInfo');
    if (info) info.textContent = alvo ? alvo.dataset.apInfo : (apModoTelha() ? 'Passe o mouse sobre uma faixa para ver o número e a posição no galpão.' : apEst.modo === 'tfech' ? 'Passe o mouse sobre uma telha para ver o trecho e o número dela.' : AP_INFO_PADRAO);
    const slot = ev.target.closest('[data-ap-slot]');
    // durante o arraste só o retângulo muda (redesenhar o mapa trocaria o elemento sob o mouse e perderia retângulos)
    if (apArraste && slot && regras()) apArrastarAte(apContexto(regras()), slot.dataset.apSlot);
  });
  document.addEventListener('mouseup', () => {
    if (!apArraste) return;
    apArraste = null; apUltimo = null;
    if (regras()) apAtualizarSelecao(true);   // fim do arraste: atualiza contadores por rua
  });
  sec.addEventListener('input', ev => {
    if (ev.target.id === 'apObs') apEst.obs = ev.target.value;
    if (ev.target.id === 'apHfQ') { apEst.histFiltro.q = ev.target.value.trim(); apHistFiltrar(); }
  });
}

// ------------------------------------------------------------ EQUIPAMENTOS
function usosPeriodo() { return T.usos.filter(u => u.data && u.data >= per.ini && u.data <= per.fim); }
function ratear(lista) {
  const out = [];
  lista.forEach(u => {
    let emps = empresasDe(u.empresa);
    const eq = ganNorm(u.equipamento);
    const uso = ganNorm(u.uso);
    const ehAbastecimento = uso.includes('ABASTECIMENTO') || (u.litros || 0) > 0 || (u.custo_combustivel || 0) > 0;
    const equipDivideAbast = ehAbastecimento && (eq === 'MUNCK AGTC' || eq.includes('SKYJACK'));
    if (equipDivideAbast && emps.length <= 1) emps = ['EJ', 'CMM'];
    const partes = emps.length ? emps : ['NÃO INFORMADA'];
    partes.forEach(emp => out.push({
      ...u,
      empAjust: emp,
      rateioAuto: equipDivideAbast,
      partesRateio: partes,   // empresas entre as quais o lançamento foi dividido (1 = sem rateio)
      custoR: (u.custo || 0) / partes.length,
      combR: (u.custo_combustivel || 0) / partes.length,
      litrosR: (u.litros || 0) / partes.length,
    }));
  });
  // usuário de empresa só enxerga o que é da própria empresa (as outras empresas, inclusive a parte delas num rateio, não aparecem)
  const minha = eqMinhaEmpresa();
  return minha ? out.filter(r => r.empAjust === minha) : out;
}
// empresa do usuário logado (normalizada) ou '' para a gestão/administrador
function eqMinhaEmpresa() { return window.USUARIO_RESTRITO ? normEmp(window.USUARIO_RESTRITO) : ''; }
// equipamentos do cadastro que a empresa do usuário pode ver: os dela (responsável) e os que ela usou/abasteceu
function eqCadastroVisivel(lista) {
  const minha = eqMinhaEmpresa();
  if (!minha) return lista;
  const usados = new Set(T.usos.filter(u => empresasDe(u.empresa).includes(minha)).map(u => ganNorm(u.equipamento)));
  return lista.filter(e => empresasDe(e.responsavel).includes(minha) || usados.has(ganNorm(e.equipamento)));
}

// Estimativa informativa da locação mensal; não altera lançamentos nem deduções dos BMs.
function relEquipPeriodoDias(ini, fim) {
  const inicio = Date.parse(ini + 'T00:00:00Z'), final = Date.parse(fim + 'T00:00:00Z');
  return Number.isFinite(inicio) && Number.isFinite(final) && final >= inicio ? Math.round((final - inicio) / 86400000) + 1 : 0;
}
function relEquipResumoMensal(e, ini, fim) {
  const cad = (T.equipamentos || []).find(x => ganNorm(x.equipamento) === ganNorm(e.equipamento));
  const cobranca = String(cad?.cobranca || '').trim().toUpperCase();
  if (!cad || ganNorm(cad.cobranca) !== 'MENSAL') return { ...e, cobranca, mensal: false, diaria: ganNorm(cad?.cobranca) === 'DIARIA', custoEstimado: e.custo };
  const dias = relEquipPeriodoDias(ini, fim), valor = Number(cad.valor);
  return { ...e, cobranca, mensal: true, diasPeriodo: dias, valorMensal: Number.isFinite(valor) && valor > 0 ? valor : null,
    custoEstimado: Number.isFinite(valor) && valor > 0 && dias > 0 ? Math.round(valor / 30 * dias * 100) / 100 : null };
}
function relEquipUsoResumo(e) {
  if (e.mensal || e.diaria) {
    const dias = e.mensal ? e.diasPeriodo : (e.diasUso?.size || 0);
    return `${nf(dias, 0)} ${dias === 1 ? 'dia' : 'dias'}`;
  }
  return nf(e.qtd, 1);
}
function relEquipEstimativaResumo(e) {
  if (!e.mensal) return rs2(e.custo);
  return e.custoEstimado == null ? '<span class="nota">Valor mensal não informado</span>'
    : `<b>${rs2(e.custoEstimado)}</b><br><span class="nota">${rs2(e.valorMensal)}/mês<br>÷ 30 × ${nf(e.diasPeriodo, 0)} dia(s)</span>`;
}

function relEquipDados(tipo, ini = per.ini, fim = per.fim, usoFiltro = 'todos') {
  let us = T.usos.filter(u => u.data && u.data >= ini && u.data <= fim);
  if (usoFiltro === 'abastecimento') us = us.filter(u => ganNorm(u.uso).includes('ABASTECIMENTO') || (u.litros || 0) > 0 || (u.custo_combustivel || 0) > 0);
  if (usoFiltro === 'equipamento') us = us.filter(u => !ganNorm(u.uso).includes('ABASTECIMENTO') && ((u.custo || 0) > 0 || !(u.litros || 0)));
  // Só abastecimento: nada de valor de equipamento; só equipamento: nada de litros/combustível (o lançamento pode trazer os dois)
  const soAbast = usoFiltro === 'abastecimento', soEq = usoFiltro === 'equipamento';
  // Projeção exclusiva do relatório: locação mensal aparece apenas na estimativa,
  // sem compor custos lançados. Os registros de T.usos e os descontos dos BMs não mudam.
  const mensais = new Set((T.equipamentos || []).filter(e => ganNorm(e.cobranca) === 'MENSAL').map(e => ganNorm(e.equipamento)));
  const rt = ratear(us).map(r => {
    const mensal = mensais.has(ganNorm(r.equipamento));
    return { ...r, mensal, custoR: soAbast || mensal ? 0 : r.custoR, combR: soEq ? 0 : r.combR, litrosR: soEq ? 0 : r.litrosR };
  });
  const filtroEmp = tipo && tipo !== 'geral' ? tipo : null;
  const respCad = nome => { const q = (T.equipamentos || []).find(x => ganNorm(x.equipamento) === ganNorm(nome) && String(x.responsavel || '').trim()); return q ? String(q.responsavel).trim() : ''; };
  const linhas = rt.filter(r => !filtroEmp || r.empAjust === filtroEmp)
    .sort((a, b) => (a.data || '').localeCompare(b.data || '') || String(a.empAjust || '').localeCompare(String(b.empAjust || '')) || String(a.equipamento || '').localeCompare(String(b.equipamento || '')));
  const porDia = new Map(), porEmp = new Map(), porEq = new Map();
  linhas.forEach((r, indice) => {
    const total = (r.custoR || 0) + (r.combR || 0);
    // Uma linha por lançamento e por parcela do rateio, sem juntar abastecimentos distintos.
    const kDia = indice;
    const d = porDia.get(kDia) || { linha: r.linha, mensal: r.mensal, preco_litro: r.preco_litro, data: r.data, empresa: r.empAjust, equipamento: r.equipamento || 'NÃO INFORMADO', uso: r.uso || '', qtd: 0, custo: 0, litros: 0, comb: 0, total: 0, obs: [], oper: new Set(), partes: new Set(), litrosTot: 0, combTot: 0, custoTot: 0 };
    (r.partesRateio || []).forEach(x => d.partes.add(x)); d.litrosTot += r.litros || 0; d.combTot += r.custo_combustivel || 0; d.custoTot += r.mensal ? 0 : (r.custo || 0);
    d.qtd += r.quantidade || 0; d.custo += r.custoR || 0; d.litros += r.litrosR || 0; d.comb += r.combR || 0; d.total += total;
    if (r.operador) d.oper.add(String(r.operador).trim());
    if (r.obs) d.obs.push(r.obs);
    porDia.set(kDia, d);
    const e = porEmp.get(r.empAjust) || { empresa: r.empAjust, custo: 0, litros: 0, comb: 0, total: 0, dias: new Set(), n: 0 };
    e.n++; e.custo += r.custoR || 0; e.litros += r.litrosR || 0; e.comb += r.combR || 0; e.total += total; if (r.data) e.dias.add(r.data); porEmp.set(r.empAjust, e);
    const q = porEq.get(r.equipamento || 'NÃO INFORMADO') || { equipamento: r.equipamento || 'NÃO INFORMADO', qtd: 0, custo: 0, litros: 0, comb: 0, total: 0, n: 0, emps: new Set(), oper: new Set(), dias: new Set(), diasUso: new Set() };
    if (!ganNorm(r.uso).includes('ABASTECIMENTO') && ganNorm(r.uso) !== 'NAO USO' && r.data && ((r.quantidade || 0) > 0 || (r.custo || 0) > 0 || ['DIARIA', 'TURNO', 'MEIO TURNO', 'HORAS'].includes(ganNorm(r.uso)))) q.diasUso.add(r.data);
    q.n++; q.emps.add(r.empAjust); if (r.operador) q.oper.add(String(r.operador).trim()); if (r.data) q.dias.add(r.data);
    q.qtd += r.quantidade || 0; q.custo += r.custoR || 0; q.litros += r.litrosR || 0; q.comb += r.combR || 0; q.total += total; porEq.set(q.equipamento, q);
  });
  // lançamento dividido entre empresas (EJ/CMM…): cada empresa tem a sua linha; o texto do rateio mostra o total original
  const rateioTxt = o => o.partes.size > 1 ? `rateio ${[...o.partes].join('/')} ÷ ${o.partes.size}` : '';
  const operTxt = o => [...o.oper].join(' / ') || '—';   // quem abasteceu/operou (campo operador do lançamento)
  const resp = o => respCad(o.equipamento) || [...o.oper].join(' / ') || '—';   // responsável: o cadastrado no equipamento; sem cadastro, quem lançou
  const linhasF = [...porDia.values()].map(l => ({ ...l, resp: resp(l), operTxt: operTxt(l), rateio: rateioTxt(l) }));
  const eqF = [...porEq.values()].map(q => relEquipResumoMensal({ ...q, resp: resp(q), operTxt: operTxt(q) }, ini, fim));
  return { linhas: linhasF, empresas: [...porEmp.values()], equipamentos: eqF };
}
// Dashboard de uso e consumo de máquinas (barras em HTML: imprime e vira PDF sem canvas)
function relEquipDashboard(dados, usoFiltro, ini, fim) {
  const soAbast = usoFiltro === 'abastecimento', soEq = usoFiltro === 'equipamento';
  const eqs = dados.equipamentos.map(q => ({ ...q, dU: q.mensal ? (q.diasPeriodo || 0) : (q.diasUso?.size || 0), gasto: (q.mensal ? (q.custoEstimado || 0) : q.custo) + q.comb }));
  const PAL = ['#2563eb', '#d97706', '#0f766e', '#7c3aed', '#dc2626', '#0891b2', '#65a30d', '#db2777', '#64748b'];
  // pizza em SVG (sai igual na tela e no PDF); até 8 fatias, o resto vira "Outros"
  const barras = (lista, val, fmt, cor, extra) => {
    let it = lista.filter(o => val(o) > 0);
    if (it.length > 8) { const r = it.slice(7); it = it.slice(0, 7).concat([{ nome: `Outros (${r.length})`, _v: soma0(r, val) }]); }
    const v = o => o._v != null ? o._v : val(o), tot = soma0(it, v);
    if (!tot) return '<p class="nota">Sem dados no período.</p>';
    let a = -Math.PI / 2; const R = 70, C = 80;
    const fat = it.map((o, i) => { const f = v(o) / tot, a2 = a + f * 2 * Math.PI, cor2 = PAL[i % PAL.length];
      const path = f >= 0.9999 ? `<circle cx="${C}" cy="${C}" r="${R}" fill="${cor2}"/>` : `<path d="M${C},${C} L${(C + R * Math.cos(a)).toFixed(2)},${(C + R * Math.sin(a)).toFixed(2)} A${R},${R} 0 ${f > 0.5 ? 1 : 0} 1 ${(C + R * Math.cos(a2)).toFixed(2)},${(C + R * Math.sin(a2)).toFixed(2)} Z" fill="${cor2}" stroke="#fff" stroke-width="1.5"/>`;
      a = a2; return { o, f, cor2, path }; });
    return `<div class="db-pz"><svg viewBox="0 0 160 160" width="150" height="150">${fat.map(x => x.path).join('')}</svg><div class="db-lg">${fat.map(x => `<div class="db-li"><span class="db-sw" style="background:${x.cor2}"></span><span class="db-n" title="${esc(x.o.nome)}">${esc(x.o.nome)}</span><b>${nf(x.f * 100, 1)}%</b><span class="db-v">${fmt(v(x.o))}${extra && x.o._v == null ? `<span class="nota"> ${extra(x.o)}</span>` : ''}</span></div>`).join('')}</div></div>`;
  };
  const blocos = [];
  if (!soAbast) blocos.push(['Dias de uso por máquina', barras(eqs.filter(q => q.dU > 0).sort((a, b) => b.dU - a.dU).map(q => ({ ...q, nome: q.equipamento })), o => o.dU, v => nf(v, 0) + ' d', '#2563eb', o => o.mensal ? '· mensal' : '')]);
  if (!soEq) blocos.push(['Litros abastecidos por máquina', barras(eqs.filter(q => q.litros > 0).sort((a, b) => b.litros - a.litros).map(q => ({ ...q, nome: q.equipamento })), o => o.litros, v => nf(v, 1) + ' L', '#d97706', o => o.dU > 0 ? `· ${nf(o.litros / o.dU, 1)} L/dia` : '')]);
  blocos.push([soAbast ? 'Combustível por máquina (R$)' : soEq ? 'Custo por máquina (R$)' : 'Custo total por máquina (equipamento estimado + combustível)', barras(eqs.filter(q => q.gasto > 0).sort((a, b) => b.gasto - a.gasto).map(q => ({ ...q, nome: q.equipamento })), o => o.gasto, rs2, '#0f766e')]);
  const emps = dados.empresas.map(e => ({ nome: e.empresa || '—', v: soAbast ? e.comb : soEq ? e.custo : e.total })).filter(e => e.v > 0).sort((a, b) => b.v - a.v);
  blocos.push([soAbast ? 'Combustível por empresa' : 'Custo lançado por empresa', barras(emps, o => o.v, rs2, '#7c3aed')]);
  // evolução semanal: equipamento lançado × combustível
  const sem = new Map();
  dados.linhas.forEach(l => { if (!l.data) return; const k = segunda(l.data); const o = sem.get(k) || { k, eq: 0, comb: 0, litros: 0 }; o.eq += l.custo || 0; o.comb += l.comb || 0; o.litros += l.litros || 0; sem.set(k, o); });
  const ss = [...sem.values()].sort((a, b) => a.k.localeCompare(b.k));
  const maxS = Math.max(...ss.map(o => (soAbast ? 0 : o.eq) + (soEq ? 0 : o.comb)), 0) || 1;
  const evol = ss.length ? `<div class="db-col">${ss.map(o => { const a = soAbast ? 0 : o.eq, b = soEq ? 0 : o.comb; return `<div class="db-c" title="Semana de ${fdA(o.k)}: ${rs2(a + b)}"><div class="db-cv">${rs2(a + b)}</div><div class="db-ct"><div style="height:${b / maxS * 100}%;background:#d97706"></div><div style="height:${a / maxS * 100}%;background:#2563eb"></div></div><div class="db-cx">${fdA(o.k).slice(0, 5)}</div></div>`; }).join('')}</div><p class="nota">${soAbast ? '' : '<span style="color:#2563eb">■</span> equipamento lançado '}${soEq ? '' : '<span style="color:#d97706">■</span> combustível'} · semanas a partir de segunda-feira</p>` : '<p class="nota">Sem lançamentos no período.</p>';
  const litros = soma0(eqs, q => q.litros), diasU = soma0(eqs, q => q.dU), diasP = relEquipPeriodoDias(ini, fim);
  const usadas = eqs.filter(q => q.dU > 0).length, cad = (T.equipamentos || []).filter(e => ganNorm(e.situacao) !== 'DESMOBILIZADO').length;
  const top = [...eqs].sort((a, b) => b.gasto - a.gasto)[0];
  const kpis = [
    ...(soAbast ? [] : [['Máquinas usadas / ativas', `${nf(usadas, 0)} / ${nf(cad, 0)}`], ['Ocupação média', cad && diasP ? nf(diasU / (cad * diasP) * 100, 0) + '%' : '—']]),
    ...(soEq ? [] : [['Consumo médio', diasU > 0 ? nf(litros / diasU, 1) + ' L/dia de uso' : '—'], ['Preço médio do litro', litros > 0 ? rs2(soma0(eqs, q => q.comb) / litros) : '—']]),
    ['Máquina de maior gasto', top && top.gasto > 0 ? `${esc(top.equipamento)}<br><span class="nota">${rs2(top.gasto)}</span>` : '—']];
  return `<h2>Dashboard de uso e consumo de máquinas</h2>
    <div class="cards db-k">${kpis.map(([r, v]) => `<div class="card"><div class="rot">${r}</div><div class="val">${v}</div></div>`).join('')}</div>
    <div class="db-g">${blocos.map(([t, h]) => `<div class="db-p"><h3>${t}</h3>${h}</div>`).join('')}<div class="db-p db-w"><h3>Evolução semanal do gasto</h3>${evol}</div></div>
    <p class="nota">Máquinas mensais: o custo do equipamento entra pela estimativa do período (valor mensal ÷ 30 × dias) e conta todos os dias do período como uso. Ocupação = dias de uso ÷ (máquinas ativas × ${diasP} dias).</p>`;
}
function relEquipHtml(tipo, ini = per.ini, fim = per.fim, usoFiltro = 'todos') {
  const geral = !tipo || tipo === 'geral', dados = relEquipDados(tipo, ini, fim, usoFiltro);
  const nomeRel = usoFiltro === 'abastecimento' ? 'abastecimento de combustível' : usoFiltro === 'equipamento' ? 'uso de equipamentos' : 'uso e consumo de equipamentos';
  const titulo = geral ? `Relatório geral de ${nomeRel}` : `Relatório de ${nomeRel} — ${tipo}`;
  const periodo = `${fdA(ini)} a ${fdA(fim)}`;
  const usoRotulo = usoFiltro === 'abastecimento' ? 'Somente abastecimento' : (usoFiltro === 'equipamento' ? 'Somente equipamento' : 'Equipamento + abastecimento');
  const total = soma0(dados.empresas, e => e.total), litros = soma0(dados.empresas, e => e.litros), comb = soma0(dados.empresas, e => e.comb), custo = soma0(dados.empresas, e => e.custo);
  const css = `<style>body{font-family:Arial,sans-serif;color:#111;margin:28px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px;text-transform:uppercase;letter-spacing:.04em}.sub{color:#555;margin:0 0 18px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}.card{border:1px solid #ddd;border-radius:8px;padding:10px}.rot{font-size:11px;color:#666;text-transform:uppercase}.val{font-size:18px;font-weight:700;margin-top:4px}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:8px}th,td{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}.assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:42px;margin-top:54px}.assinatura{border-top:1px solid #111;text-align:center;padding-top:8px;font-size:12px}.nota{color:#666;font-size:11px}.nota-mensal{background:#f5f8fc;border-left:3px solid #2563eb;padding:10px 12px;line-height:1.5}thead{display:table-header-group}tr{break-inside:avoid}.cards.db-k{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:10px}.db-k .val{font-size:17px}.db-g{display:grid;grid-template-columns:1fr 1fr;gap:12px}.db-p{border:1px solid #ddd;border-radius:8px;padding:10px 12px;break-inside:avoid}.db-w{grid-column:1/-1}.db-p h3{font-size:12px;margin:0 0 8px;text-transform:uppercase;color:#333}.db-l{display:grid;grid-template-columns:130px 1fr 120px;gap:8px;align-items:center;font-size:11px;margin:4px 0}.db-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.db-t{background:#f1f5f9;border-radius:3px;height:14px}.db-b{height:14px;border-radius:3px}.db-v{text-align:right;white-space:nowrap}.db-pz{display:flex;gap:14px;align-items:center}.db-pz svg{flex:none}.db-lg{flex:1;min-width:0}.db-li{display:grid;grid-template-columns:12px minmax(0,1fr) 46px auto;gap:6px;align-items:center;font-size:11px;margin:3px 0}.db-sw{width:12px;height:12px;border-radius:2px}.db-li b{text-align:right}.db-col{display:flex;gap:6px;align-items:flex-end;height:170px}.db-c{flex:1;display:flex;flex-direction:column;align-items:center;font-size:9px;height:100%}.db-cv{white-space:nowrap;color:#555}.db-ct{flex:1;width:70%;display:flex;flex-direction:column-reverse;background:#f8fafc}.db-cx{margin-top:2px}@media print{body{margin:12mm}.no-print{display:none}.quebra{break-before:page}}</style>`;
  const vazio = n => `<tr><td colspan="${n}">Sem registros no período.</td></tr>`;
  const soAbast = usoFiltro === 'abastecimento', soEq = usoFiltro === 'equipamento';
  const nEmps = q => [...q.emps].join(' / ');
  const cardsH = cs => `<div class="cards">${cs.map(([r, v]) => `<div class="card"><div class="rot">${r}</div><div class="val">${v}</div></div>`).join('')}</div>`;
  const notaMensal = !soAbast && dados.equipamentos.some(e => e.mensal) ? `<p class="nota nota-mensal"><b>Equipamentos mensais:</b> a quantidade considera os ${relEquipPeriodoDias(ini, fim)} dias corridos do período, incluindo início e fim. Estimativa integral da locação = valor mensal cadastrado ÷ 30 × dias do período, apenas para leitura. A locação mensal não compõe os custos lançados nem os totais deste relatório; aparece somente na coluna de estimativa. Combustível continua nos totais. Na cobrança diária, os dias de uso excluem abastecimento e não uso. Os registros originais e os BMs não são alterados.</p>` : '';
  let corpo;
  if (soAbast) {   // SOMENTE abastecimento: máquinas abastecidas, litros, valor e responsável — sem valor de equipamento
    const eqs = dados.equipamentos.filter(q => q.litros > 0 || q.comb > 0).sort((a, b) => b.comb - a.comb);
    const rowsEqA = eqs.map(q => `<tr><td><b>${esc(q.equipamento)}</b></td><td>${esc(q.resp)}</td><td>${esc(q.operTxt)}</td><td>${esc(nEmps(q))}</td><td class="n">${q.n}</td><td class="n">${nf(q.litros, 1)}</td><td class="n">${q.litros > 0 ? rs2(q.comb / q.litros) : '—'}</td><td class="n"><b>${rs2(q.comb)}</b></td></tr>`).join('') || vazio(8);
    const rowsEmpA = dados.empresas.filter(e => e.litros > 0 || e.comb > 0).sort((a, b) => b.comb - a.comb).map(e => `<tr><td>${esc(e.empresa)}</td><td class="n">${e.n}</td><td class="n">${nf(e.litros, 1)}</td><td class="n"><b>${rs2(e.comb)}</b></td></tr>`).join('') || vazio(4);
    const rowsDiaA = dados.linhas.filter(l => l.litros > 0 || l.comb > 0).map(l => `<tr><td>${fdA(l.data)}</td><td>${esc(l.equipamento)}</td><td>${esc(l.empresa)}</td><td>${esc(l.uso || '—')}${l.rateio ? `<br><span class="nota">${esc(l.rateio)} · total ${nf(l.litrosTot, 1)} L · ${rs2(l.combTot)}</span>` : ''}</td><td>${esc(l.resp)}</td><td>${esc(l.operTxt)}</td><td class="n">${nf(l.litros, 1)}</td><td class="n">${l.preco_litro ? rs2(l.preco_litro) : '—'}</td><td class="n"><b>${rs2(l.comb)}</b></td><td>${esc([...new Set(l.obs)].join(' | '))}</td></tr>`).join('') || vazio(10);
    corpo = `${cardsH([['Combustível no período', rs2(comb)], ['Litros', nf(litros, 1) + ' L'], ['Abastecimentos', nf(soma0(eqs, q => q.n), 0)], ['Máquinas abastecidas', nf(eqs.length, 0)]])}
      <h2>Máquinas abastecidas no período</h2><table><thead><tr><th>Máquina / equipamento</th><th>Responsável</th><th>Abastecido por</th><th>Empresa(s)</th><th class="n">Abastecimentos</th><th class="n">Litros</th><th class="n">R$/litro médio efetivo</th><th class="n">Valor abastecido</th></tr></thead><tbody>${rowsEqA}</tbody>
        <tfoot><tr><th colspan="4">Total</th><th class="n">${nf(soma0(eqs, q => q.n), 0)}</th><th class="n">${nf(litros, 1)}</th><th class="n">${litros > 0 ? rs2(comb / litros) : '—'}</th><th class="n">${rs2(comb)}</th></tr></tfoot></table>
      <h2>Abastecimento por empresa</h2><table><thead><tr><th>Empresa</th><th class="n">Abastecimentos</th><th class="n">Litros</th><th class="n">Valor abastecido</th></tr></thead><tbody>${rowsEmpA}</tbody></table>
      <h2 class="quebra">Detalhe dos abastecimentos — espelho dos lançamentos</h2><p class="nota">R$/litro é o preço informado no lançamento. Litros e valores são preservados, com o rateio entre empresas quando houver. A média efetiva dos resumos corresponde ao valor total dividido pelos litros.</p><table><thead><tr><th>Data</th><th>Máquina / equipamento</th><th>Empresa</th><th>Uso</th><th>Responsável</th><th>Abastecido por</th><th class="n">Litros</th><th class="n">R$/litro lançado</th><th class="n">Valor</th><th>Obs.</th></tr></thead><tbody>${rowsDiaA}</tbody></table>`;
  } else if (soEq) {   // SOMENTE equipamento: uso e custo do equipamento — sem litros nem combustível
    const eqs = dados.equipamentos.filter(q => q.custo > 0 || q.qtd > 0 || q.n > 0).sort((a, b) => b.custo - a.custo);
    const rowsEqE = eqs.map(q => `<tr><td><b>${esc(q.equipamento)}</b></td><td>${esc(q.cobranca || '—')}</td><td>${esc(q.resp)}</td><td>${esc(q.operTxt)}</td><td>${esc(nEmps(q))}</td><td class="n">${relEquipUsoResumo(q)}</td><td class="n">${q.mensal ? '—' : rs2(q.custo)}</td><td class="n">${relEquipEstimativaResumo(q)}</td></tr>`).join('') || vazio(8);
    const rowsEmpE = dados.empresas.sort((a, b) => b.custo - a.custo).map(e => `<tr><td>${esc(e.empresa)}</td><td class="n">${e.dias.size}</td><td class="n"><b>${rs2(e.custo)}</b></td></tr>`).join('') || vazio(3);
    const rowsDiaE = dados.linhas.map(l => `<tr><td>${fdA(l.data)}</td><td>${esc(l.equipamento)}</td><td>${esc(l.empresa)}</td><td>${esc(l.uso)}${l.rateio ? `<br><span class="nota">${esc(l.rateio)}${l.mensal ? '' : ` · total ${rs2(l.custoTot)}`}</span>` : ''}</td><td>${esc(l.resp)}</td><td>${esc(l.operTxt)}</td><td class="n">${nf(l.qtd, 1)}</td><td class="n"><b>${l.mensal ? '—' : rs2(l.custo)}</b></td><td>${esc([...new Set(l.obs)].join(' | '))}</td></tr>`).join('') || vazio(9);
    corpo = `${cardsH([['Custo lançado de equipamentos', rs2(custo)], ['Equipamentos usados', nf(eqs.length, 0)], ['Dias com uso', nf(new Set(dados.linhas.map(l => l.data)).size, 0)]])}
      <h2>Equipamentos usados no período</h2><table><thead><tr><th>Equipamento</th><th>USO</th><th>Responsável</th><th>Operador</th><th>Empresa(s)</th><th class="n">Uso / período</th><th class="n">Custo lançado</th><th class="n">Custo estimado<br>do período</th></tr></thead><tbody>${rowsEqE}</tbody>
        <tfoot><tr><th colspan="6">Total lançado</th><th class="n">${rs2(custo)}</th><th class="n">—</th></tr></tfoot></table>${notaMensal}
      <h2>Equipamentos por empresa</h2><table><thead><tr><th>Empresa</th><th class="n">Dias com uso</th><th class="n">Custo</th></tr></thead><tbody>${rowsEmpE}</tbody></table>
      <h2 class="quebra">Uso diário</h2><table><thead><tr><th>Data</th><th>Equipamento</th><th>Empresa</th><th>Uso</th><th>Responsável</th><th>Operador</th><th class="n">Qtd</th><th class="n">Custo</th><th>Obs.</th></tr></thead><tbody>${rowsDiaE}</tbody></table>`;
  } else {   // equipamento + abastecimento (relatório completo)
    const rowsEmp = dados.empresas.sort((a,b)=>b.total-a.total).map(e => `<tr><td>${esc(e.empresa)}</td><td class="n">${rs(e.custo)}</td><td class="n">${nf(e.litros,1)}</td><td class="n">${rs(e.comb)}</td><td class="n"><b>${rs(e.total)}</b></td><td class="n">${e.dias.size}</td></tr>`).join('') || vazio(6);
    const rowsEq = dados.equipamentos.sort((a,b)=>b.total-a.total).map(e => `<tr><td><b>${esc(e.equipamento)}</b></td><td>${esc(e.cobranca || '—')}</td><td>${esc(e.resp)}</td><td class="n">${relEquipUsoResumo(e)}</td><td class="n">${e.mensal ? '—' : rs2(e.custo)}</td><td class="n">${relEquipEstimativaResumo(e)}</td><td class="n">${nf(e.litros,1)}</td><td class="n">${rs2(e.comb)}</td><td class="n"><b>${e.mensal && !e.comb ? '—' : rs2(e.total)}</b></td></tr>`).join('') || vazio(9);
    const rowsDia = dados.linhas.map(l => `<tr><td>${fdA(l.data)}</td><td>${esc(l.empresa)}</td><td>${esc(l.equipamento)}</td><td>${esc(l.uso)}${l.rateio ? `<br><span class="nota">${esc(l.rateio)}</span>` : ''}</td><td class="n">${nf(l.qtd,1)}</td><td class="n">${l.mensal ? '—' : rs(l.custo)}</td><td class="n">${nf(l.litros,1)}</td><td class="n">${l.preco_litro ? rs2(l.preco_litro) : '—'}</td><td class="n">${rs(l.comb)}</td><td class="n"><b>${l.mensal && !l.comb ? '—' : rs(l.total)}</b></td><td>${esc([l.resp !== '—' ? l.resp : '', ...new Set(l.obs)].filter(Boolean).join(' | '))}</td></tr>`).join('') || vazio(11);
    corpo = `${cardsH([['Custo total lançado', rs2(total)], ['Equipamentos lançados', rs2(custo)], ['Combustível', rs(comb)], ['Litros', nf(litros, 1) + ' L']])}
      <h2>Resumo por empresa</h2><table><thead><tr><th>Empresa</th><th class="n">Equipamentos</th><th class="n">Litros</th><th class="n">Combustível</th><th class="n">Total</th><th class="n">Dias com uso</th></tr></thead><tbody>${rowsEmp}</tbody></table>
      <h2>Resumo por equipamento</h2><table><thead><tr><th>Equipamento</th><th>USO</th><th>Responsável</th><th class="n">Uso / período</th><th class="n">Equipamento<br>lançado</th><th class="n">Equipamento estimado<br>no período</th><th class="n">Litros</th><th class="n">Combustível</th><th class="n">Total<br>lançado</th></tr></thead><tbody>${rowsEq}</tbody></table>${notaMensal}
      <h2 class="quebra">Lançamentos por equipamento e empresa</h2><table><thead><tr><th>Data</th><th>Empresa</th><th>Equipamento</th><th>Uso</th><th class="n">Qtd</th><th class="n">Custo equip.</th><th class="n">Litros</th><th class="n">R$/litro lançado</th><th class="n">Combustível</th><th class="n">Total</th><th>Responsável / obs.</th></tr></thead><tbody>${rowsDia}</tbody></table>`;
  }
  const assinatura = geral ? '' : `<div class="assinaturas"><div class="assinatura">Responsável da ${esc(tipo)}<br><span class="nota">Nome, assinatura e data</span></div><div class="assinatura">MTEC / Administração da obra<br><span class="nota">Nome, assinatura e data</span></div></div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>${css}</head><body><button class="no-print" onclick="window.print()">Imprimir / salvar PDF</button><h1>${esc(titulo)}</h1><p class="sub">Obra: ${esc(M?.obra?.nome || D?.obra?.nome || 'OBRA 198')} · Período: <b>${periodo}</b> · Uso: <b>${esc(usoRotulo)}</b> · Gerado em ${fdA(hoje())}</p>${relEquipDashboard(dados, usoFiltro, ini, fim)}${corpo}${assinatura}</body></html>`;
}
function baixarRelEquip(tipo = 'geral', ini = per.ini, fim = per.fim, usoFiltro = 'todos') {
  const html = relEquipHtml(tipo, ini, fim, usoFiltro);
  const usoNome = usoFiltro === 'todos' ? 'todos' : usoFiltro;
  const nome = `relatorio_equipamentos_${tipo === 'geral' ? 'geral' : tipo.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'_').toLowerCase()}_${usoNome}_${ini}_${fim}.html`;
  reAbrirPrevia(html, nome, `Relatório de equipamentos · ${tipo === 'geral' ? 'geral' : tipo} · ${fdA(ini)} a ${fdA(fim)}`);   // visualização antes de baixar
}
let relEquipConfirmar = null;
function abrirRelEquipPopup(aoConfirmar = null) {
  if (relEquipConfirmar) relEquipConfirmar(null);
  relEquipConfirmar = typeof aoConfirmar === "function" ? aoConfirmar : null;
  const pop = $('#modalRelEquip');
  if (!pop) {
    const cb = relEquipConfirmar; relEquipConfirmar = null;
    if (cb) { cb(null); toast('Não foi possível abrir o período. Atualize o sistema e tente novamente.', true); return; }
    return baixarRelEquip('geral', per.ini, per.fim, 'todos');
  }
  const avancar = $('#btnGerarRelEquip');
  if (avancar) { avancar.dataset.rotuloRel ||= avancar.textContent; avancar.textContent = relEquipConfirmar ? 'Continuar para o Redmine' : avancar.dataset.rotuloRel; }
  pop.onkeydown = ev => { if (ev.key === 'Escape' && relEquipConfirmar) { ev.preventDefault(); fecharRelEquipPopup(); } };
  $('#relEquipIni').value = per.ini;
  $('#relEquipFim').value = per.fim;
  const relTipo = $('#relEquipTipo');
  if (relTipo && !relTipo.value) relTipo.value = 'geral';
  pop.hidden = false;
  document.body.classList.add('modal-aberto');
  setTimeout(() => $('#relEquipIni')?.focus(), 50);
}
function fecharRelEquipPopup() {
  const cb = relEquipConfirmar; relEquipConfirmar = null;
  const pop = $('#modalRelEquip');
  if (pop) pop.hidden = true;
  document.body.classList.remove('modal-aberto');
  if (cb) cb(null);
}
function gerarRelEquipPopup() {
  const tipo = $('#relEquipTipo')?.value || 'geral';
  const usoFiltro = $('#relEquipUso')?.value || 'todos';
  const ini = $('#relEquipIni')?.value || per.ini;
  const fim = $('#relEquipFim')?.value || per.fim;
  if (!ehISO(ini) || !ehISO(fim) || fim < ini) return toast('Informe um período válido para o relatório.');
  const cb = relEquipConfirmar; relEquipConfirmar = null;
  fecharRelEquipPopup();
  if (cb) return cb({ tipo, ini, fim, usoFiltro });
  baixarRelEquip(tipo, ini, fim, usoFiltro);
}

function renderEquip() {
  const us = usosPeriodo(), rt = ratear(us);
  const notaRateio = document.querySelector('#aba-equip .barra-acoes > .nota');
  if (notaRateio) notaRateio.hidden = !!eqMinhaEmpresa();   // a explicação do rateio entre empresas cita as outras empresas
  const relTipo = $('#relEquipTipo');
  if (relTipo) { const atual = relTipo.value || 'geral'; const opts = ['geral', ...new Set(rt.map(r => r.empAjust).filter(Boolean).sort())]; relTipo.innerHTML = opts.map(v => `<option value="${esc(v)}">${v === 'geral' ? 'Relatório geral' : 'Empresa: ' + esc(v)}</option>`).join(''); relTipo.value = opts.includes(atual) ? atual : 'geral'; }

  // — filtros da aba —
  const selFiltroEmp = $('#eqFiltroEmp');
  if (selFiltroEmp) {
    const empsAll = ['', ...new Set([...rt.map(r => r.empAjust).filter(Boolean), ...(eqMinhaEmpresa() ? [] : Object.keys(bmAvancoCfg()))].sort())];   // fiscalização (ESTRUTURA MONTAGENS) sempre na lista
    if (selFiltroEmp.options.length !== empsAll.length) {
      selFiltroEmp.innerHTML = empsAll.map(v => `<option value="${esc(v)}">${v || 'Todas as empresas'}</option>`).join('');
    }
    if (!empsAll.includes(eqFiltroEmp)) eqFiltroEmp = '';
    selFiltroEmp.value = eqFiltroEmp;
  }
  const selFiltroUso = $('#eqFiltroUso');
  if (selFiltroUso) selFiltroUso.value = eqFiltroUso;
  const inpFiltroNome = $('#eqFiltroNome');
  if (inpFiltroNome && inpFiltroNome !== document.activeElement) inpFiltroNome.value = eqFiltroNome;

  const nomeQ = ganNorm(eqFiltroNome);
  let rtF = rt;
  if (eqFiltroEmp) rtF = rtF.filter(r => r.empAjust === eqFiltroEmp);
  if (nomeQ) rtF = rtF.filter(r => ganNorm(r.equipamento || '').includes(nomeQ));
  if (eqFiltroUso === 'abastecimento') rtF = rtF.filter(r => ganNorm(r.uso || '').includes('ABASTECIMENTO') || (r.litrosR || 0) > 0);
  if (eqFiltroUso === 'equipamento') rtF = rtF.filter(r => !ganNorm(r.uso || '').includes('ABASTECIMENTO') && ((r.custoR || 0) > 0 || !(r.litrosR || 0)));
  const eqsCad = nomeQ ? eqCadastroVisivel(T.equipamentos).filter(e => ganNorm(e.equipamento || '').includes(nomeQ)) : eqCadastroVisivel(T.equipamentos);
  const ativo = eqFiltroEmp || nomeQ || eqFiltroUso !== 'todos';
  const cont = $('#eqFiltroContador');
  if (cont) cont.textContent = ativo ? `${rtF.length} registro(s) filtrado(s) de ${rt.length}` : '';

  const totEq = soma0(rtF, r => r.custoR), totComb = soma0(rtF, r => r.combR), totL = soma0(rtF, r => r.litrosR);
  const porEmp = {};
  rtF.forEach(r => { const o = porEmp[r.empAjust] ||= { eq: 0, comb: 0, l: 0, dias: new Set() }; o.eq += r.custoR; o.comb += r.combR; o.l += r.litrosR; o.dias.add(r.data); });
  const emps = Object.keys(porEmp).sort((a, b) => (porEmp[b].eq + porEmp[b].comb) - (porEmp[a].eq + porEmp[a].comb));
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${esc(rot)}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  $('#eqTiles').innerHTML = tile('Custo total no período', rs(totEq + totComb), `Equipamentos ${rs(totEq)} · combustível ${rs(totComb)}`, 'var(--fg)') +
    tile('Combustível', nf(totL, 0) + ' L', `${rs(totComb)} · média ${totL ? 'R$ ' + nf(totComb / totL, 2) : '—'}/L`, 'var(--acento)') +
    (eqMinhaEmpresa() ? [eqMinhaEmpresa()] : [...new Set([...(obraLegada() ? ['EJ', 'CMM', 'GLOBO AÇOS', ...Object.keys(bmAvancoCfg())] : empresasDaObra()), ...empresasDpExtras()])]).map(n => { const o = porEmp[n]; return tile(n, rs(o ? o.eq + o.comb : 0), o ? `${rs(o.eq)} equip. + ${rs(o.comb)} comb. · ${nf(o.l)} L` : 'sem registros no período', corEmp(n)); }).join('');

  const c = corte();
  $('#tabEqEmp').innerHTML = `<thead><tr><th>Empresa</th><th class="n">Equipamentos</th><th class="n">Combustível</th><th class="n">Litros</th><th class="n">Total</th><th class="n">% do custo</th><th class="n">Dias com uso</th><th class="n">Produção no período</th><th class="n">Custo por unidade produzida</th></tr></thead><tbody>` +
    (emps.length ? emps.map(n => {
      const o = porEmp[n], tot = o.eq + o.comb;
      const e = empresa(n);
      const prod = e ? soma0(M.metas.filter(m => m.empresa === n).map(m => m.servico).filter((v, i, a) => a.indexOf(v) === i), s => prodServico(s, n, per.ini, c)) : null;
      return `<tr><td><span class="emp-tag" style="--c:${corEmp(n)}">${esc(n)}</span></td><td class="n">${rs(o.eq)}</td><td class="n">${rs(o.comb)}</td><td class="n">${nf(o.l, 1)}</td><td class="n"><b>${rs(tot)}</b></td>
        <td class="n">${nf(tot / (totEq + totComb || 1) * 100, 1)}%</td><td class="n">${o.dias.size}</td><td class="n">${prod == null ? '—' : nf(prod, 1)}</td><td class="n">${prod ? rs(tot / prod) : '—'}</td></tr>`;
    }).join('') : '<tr><td colspan="9" class="vazio">Sem registros no período. Use "Importar abas mensais" ou "+ Uso / abastecimento".</td></tr>') + '</tbody>';

  const porEq = {};
  rtF.forEach(r => { const o = porEq[r.equipamento || 'NÃO INFORMADO'] ||= { n: 0, eq: 0, comb: 0, l: 0 }; if (r.custoR) o.n += r.quantidade || 1; o.eq += r.custoR || 0; o.comb += r.combR || 0; o.l += r.litrosR || 0; });
  $('#tabEqEquip').innerHTML = `<thead><tr><th>Equipamento</th><th class="n">Diárias/usos</th><th class="n">Custo</th><th class="n">Litros</th><th class="n">Combustível</th><th class="n">Total</th></tr></thead><tbody>` +
    Object.entries(porEq).sort((a, b) => (b[1].eq + b[1].comb) - (a[1].eq + a[1].comb)).map(([n, o]) =>
      `<tr><td><b>${esc(n)}</b></td><td class="n">${nf(o.n, 1)}</td><td class="n">${rs(o.eq)}</td><td class="n">${nf(o.l, 1)}</td><td class="n">${rs(o.comb)}</td><td class="n"><b>${rs(o.eq + o.comb)}</b></td></tr>`).join('') + '</tbody>';

  $('#tabEqCad').innerHTML = `<thead><tr><th>Equipamento</th><th>Tipo</th><th>Cobrança</th><th class="n">Valor</th><th>Responsável</th><th>Situação</th><th>Documentos</th><th></th></tr></thead><tbody>` +
    (eqsCad.length ? eqsCad.map(e => `<tr><td><b>${esc(e.equipamento)}</b><br><span class="nota">${esc(e.locadora || '')}</span></td><td>${esc(e.tipo || '—')}</td><td>${esc(e.cobranca || '—')}</td><td class="n">${rs(e.valor)}</td><td>${(eqMinhaEmpresa() ? empresasDe(e.responsavel).includes(eqMinhaEmpresa()) : e.responsavel) ? `<span class="farol f-amarelo">${esc(eqMinhaEmpresa() ? eqMinhaEmpresa() : e.responsavel)}</span>` : '<span class="nota">—</span>'}</td><td>${esc(e.situacao || '')}</td><td>${eqDocsResumoHtml(e.linha)}</td>
      <td><button class="link" data-editar-reg="equipamentos" data-linha="${e.linha}">Editar</button></td></tr>`).join('')
      : '<tr><td colspan="8" class="vazio">Nenhum equipamento encontrado.</td></tr>') + '</tbody>';

  $('#tabEqUso').innerHTML = `<thead><tr><th>Data</th><th>Equipamento</th><th>Empresa</th><th>Uso</th><th class="n">Qtd</th><th class="n">Custo</th><th class="n">Litros</th><th class="n">R$/L</th><th class="n">Combustível</th><th>Operador / obs.</th><th></th></tr></thead><tbody>` +
    (rtF.length ? [...rtF].sort((a, b) => b.data.localeCompare(a.data)).map(r => {
      const partes = r.rateioAuto && empresasDe(r.empresa).length <= 1 ? ['EJ','CMM'] : empresasDe(r.empresa), dividido = partes.length > 1;
      return `<tr><td>${fdA(r.data)}</td><td>${esc(r.equipamento)}</td><td>${esc(r.empAjust)}${dividido ? `<br><span class="nota">rateio ${eqMinhaEmpresa() ? '' : 'de ' + esc(r.empresa) + ' '}÷ ${partes.length}</span>` : ''}</td><td>${esc(r.uso)}</td><td class="n">${nf(r.quantidade, 1)}</td><td class="n">${r.custoR ? rs(r.custoR) : '—'}</td>
      <td class="n">${nf(r.litrosR, 1)}</td><td class="n">${r.preco_litro ? nf(r.preco_litro, 2) : '—'}</td><td class="n">${r.combR ? rs(r.combR) : '—'}</td><td class="sub">${esc([r.operador, r.obs].filter(Boolean).join(' · '))}</td>
      <td><button class="link" data-editar-reg="usos" data-linha="${r.linha}">Editar</button></td></tr>`;
    }).join('')
      : '<tr><td colspan="11" class="vazio">Sem registros no período.</td></tr>') + '</tbody>';

  graficoEquip(rtF);
}

const EQ_AGRUP = [['auto', 'Automático'], ['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano']];
function graficoEquip(rt) {
  eqRtGrafico = rt;
  const modo = eqAgrup === 'auto' ? (diasEntre(per.ini, per.fim) > 45 ? 'semana' : 'dia') : eqAgrup;
  const chaveT = d => modo === 'dia' ? d : modo === 'semana' ? segunda(d) : modo === 'mes' ? d.slice(0, 7) : d.slice(0, 4);
  const rotuloT = b => modo === 'dia' ? fd(b) : modo === 'semana' ? 'sem. ' + fd(b) : modo === 'mes' ? `${b.slice(5, 7)}/${b.slice(0, 4)}` : b;
  const segEq = $('#segEqAgrup');
  if (segEq) segEq.innerHTML = EQ_AGRUP.map(([k, r]) => `<button type="button" data-eq-agrup="${k}" class="${k === eqAgrup ? 'ativa' : ''}">${r}</button>`).join('');
  const buckets = [...new Set(rt.map(r => chaveT(r.data)))].sort();
  const emps = [...new Set(rt.map(r => r.empAjust))].sort((a, b) => (COR_EMP[a] ? 0 : 1) - (COR_EMP[b] ? 0 : 1) || a.localeCompare(b));
  $('#legEq').innerHTML = emps.map(n => `<span><i style="--c:${corEmp(n)}"></i>${esc(n)}</span>`).join('') + `<span class="nota">por ${({ dia: 'dia', semana: 'semana', mes: 'mês', ano: 'ano' })[modo]}</span>`;
  const outras = emps.filter(n => !COR_EMP[n]);
  const agrupado = modo === 'mes';   // por mês: uma barra por empresa lado a lado sobre o mês (nos demais, empilhado)
  trocarGrafico('gEquip', {
    type: 'bar',
    data: {
      labels: buckets.map(rotuloT),
      datasets: emps.map(n => ({
        label: n, data: buckets.map(b => +soma0(rt.filter(r => r.empAjust === n && chaveT(r.data) === b), r => r.custoR + r.combR).toFixed(2)),
        backgroundColor: COR_EMP[n] ? corEmpHex(n) : (outras.indexOf(n) % 2 ? cor('--fg3') : cor('--prev')), borderColor: cor('--card'), borderWidth: 1, borderRadius: 2, ...(agrupado ? {} : { stack: 'custo' }),
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${rs(x.raw)}`, footer: its => 'Total: ' + rs(soma0(its, i => i.raw)) } } },
      scales: { ...eixos({ stacked: !agrupado, ticks: { color: cor('--fg2'), callback: v => rs2(v) } }), x: { stacked: !agrupado, ticks: { color: cor('--fg2') }, grid: { display: false } } },
    },
  });
}

async function importarEquip() {
  const b = $('#btnImportarEq');
  b.disabled = true;
  try {
    const r = await postar(API + 'equip/importar', {});
    await carregar();
    toast(r.importados ? `${r.importados} registro(s) importado(s) das abas mensais` : 'Nada novo para importar: as abas mensais já estão no sistema.');
  } catch (err) { toast(err.message, true); } finally { b.disabled = false; }
}

// ------------------------------------------------------------ MEDIÇÃO (BM)
// Cada atividade do catálogo tem peso dentro do item; o avanço do item é a soma ponderada dos avanços das
// atividades (realizado acumulado / quantidade contratada, limitado a 100%) e o valor medido é o avanço do
// item x valor do item em cada contrato (QPC e RÓTULA). Equipamento e combustível lançados no sistema são
// descontados do contrato RÓTULA em cada período.
const BM_CONTRATOS = ['RÓTULA'];   // a medição e o pagamento são só do contrato RÓTULA (QPC não é mais usado na tela)
const BM_DESCONTA_EQUIP = 'RÓTULA';
const BM_SINAL_PERCENTUAL = 10;
let bmEmp = null, bmSub = 'boletim', bmPerSel = null, lancModo = 'servico';
const bmPend = new Map();      // `${empresa}|${codigo}|${data}` -> texto digitado no lançamento por serviço
const bmAbertos = new Set();   // itens expandidos no boletim

const bmTab = nome => (T && T[nome]) || [];
const bmAtiv = emp => bmTab('bm_atividades').filter(a => a.empresa === emp);
const bmEmpresas = () => [...new Set(bmTab('bm_atividades').map(a => a.empresa))];
const bmChave = (emp, cod, d) => `${emp}|${cod}|${d}`;
const bmTile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${esc(rot)}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
const bmNormUn = u => String(u || '').trim().toUpperCase().replace('²', '2').replace('³', '3');
function bmAtividadeUsaBaseFinanceira(a) {
  if (M?.estoque_ifc?.regras?.versao_identidade === 1) return true;
  const un = bmNormUn(a?.unidade || '');
  const txt = ganNorm(`${a?.item_desc || ''} ${a?.atividade || ''} ${a?.controle || ''}`);
  const alvo = txt.includes('COBERTURA') || txt.includes('TELHA') || txt.includes('TELHAR') || txt.includes('FACEFELT') || txt.includes('FECHAMENTO LATERAL');
  return alvo && (un === 'M2' || un === 'M²' || un === 'M2');
}
const bmUnProducao = a => a.controle && !bmAtividadeUsaBaseFinanceira(a) ? 'und' : (a.unidade || '');
const bmUnFinanceira = a => a.unidade || '';
const BM_GLOBO_TELHA_M2_POR_UND = GLOBO_M2_POR_UN;
const BM_GLOBO_TELHA_COMP = 177.32;
const BM_GLOBO_TELHA_LARG_UTIL = 0.485;
function bmEhGloboTelha(a) {
  const emp = ganNorm(a.empresa), txt = ganNorm(`${a.item_desc || ''} ${a.atividade || ''} ${a.controle || ''}`);
  return emp === 'GLOBO ACOS' && (txt.includes('TELHA') || txt.includes('FECHAMENTO'));
}
function bmFatorManual(a) {
  const obs = String(a.obs || '');
  const m = obs.match(/(?:m2_por_und|m²_por_und|fator_m2|fator_m²)\s*[:=]\s*([0-9]+(?:[,.][0-9]+)?)/i);
  return m ? Number(m[1].replace(',', '.')) || null : null;
}
function bmFatorControle(a) {
  if (!a.controle) return 1;
  if (bmAtividadeUsaBaseFinanceira(a)) return 1;
  const manual = bmFatorManual(a);
  if (manual) return manual;
  const un = bmNormUn(a.unidade);
  if (!(un === 'M2' || un === 'M²')) return 1;
  if (bmEhGloboTelha(a)) return BM_GLOBO_TELHA_M2_POR_UND;
  const e = empresa(a.empresa), sv = e ? (e.servicos || []).find(x => x.nome === a.controle || ganNorm(x.nome) === ganNorm(a.controle)) : null;
  const escopoUnd = sv && sv.escopo ? Number(sv.escopo) : 0;
  return escopoUnd && a.qtd ? (Number(a.qtd) / escopoUnd) : 1;
}
function bmQtdFinanceira(a, qtdProducao) {
  return (Number(qtdProducao) || 0) * bmFatorControle(a);
}
// "Instalação de isolamento acústico - facefelt" é feito junto com a instalação de telhas (é um conjunto): o que é produzido/lançado em
// "Instalação de telhas" da mesma empresa e item aparece igual nela, dia a dia. Um lançamento próprio da atividade, no mesmo dia, vale mais que o espelho.
// O espelho é só de leitura (não vira linha em bm_apontamentos): assim as séries de produção do Planejamento/Gantt não contam a mesma telha duas vezes.
function bmFonteEspelho(a) {
  if (!a || a.controle) return null;
  const nome = ganNorm(a.atividade);
  if (!(nome.includes('FACEFELT') || nome.includes('ISOLAMENTO ACUSTICO'))) return null;
  return bmTab('bm_atividades').find(x => x.empresa === a.empresa && x.item === a.item && x.codigo !== a.codigo && !x.controle
    && ganNorm(x.atividade).includes('INSTALACAO DE TELHAS') && !ganNorm(x.atividade).includes('ISOLAMENTO') && !ganNorm(x.atividade).includes('PERFIL')) || null;
}
function bmApontEfetivos(a) {   // null = a atividade não tem espelho; senão Map data → quantidade (própria; na falta, a das telhas)
  const fonte = bmFonteEspelho(a);
  if (!fonte) return null;
  const m = new Map();
  bmTab('bm_apontamentos').forEach(x => { if (x.empresa === fonte.empresa && x.codigo === fonte.codigo && x.data && (Number(x.quantidade) || 0) > 0) m.set(x.data, (m.get(x.data) || 0) + Number(x.quantidade)); });
  const proprios = new Map();
  bmTab('bm_apontamentos').forEach(x => { if (x.empresa === a.empresa && x.codigo === a.codigo && x.data) proprios.set(x.data, (proprios.get(x.data) || 0) + (Number(x.quantidade) || 0)); });
  proprios.forEach((q, d) => m.set(d, q));
  return m;
}
const bmSomaEfetiva = (m, ini, fim) => { let t = 0; m.forEach((q, d) => { if (d >= ini && d <= fim) t += q; }); return t; };

function bmQtdProducaoBruta(a, ini, fim) {
  if (bmManual()) return 0;
  if (a.controle) {
    const e = empresa(a.empresa), col = colDe(e, a.controle);
    return col ? soma(e, col, ini, fim) : 0;
  }
  const esp = bmApontEfetivos(a);
  if (esp) return bmSomaEfetiva(esp, ini, fim);
  let t = 0;
  bmTab('bm_apontamentos').forEach(x => { if (x.codigo === a.codigo && x.data && x.data >= ini && x.data <= fim) t += x.quantidade || 0; });
  return t;
}
function bmQtdContratadaUnd(a) {
  if (!a.controle || bmAtividadeUsaBaseFinanceira(a)) return null;
  const fator = bmFatorControle(a);
  return fator ? (Number(a.qtd) || 0) / fator : null;
}
function bmFmtQtdFinanceira(a, valor, undValor = null) {
  const un = bmUnFinanceira(a) || '';
  const und = undValor == null ? null : Number(undValor) || 0;
  return `${nf(valor, 1)}${un ? ' ' + esc(un) : ''}${a.controle && undValor != null ? ` <span class="nota">(${nf(und, 1)} und)</span>` : ''}`;
}
// Preço da atividade: valor do item no contrato (RÓTULA) × peso da atividade no item (normalizado);
// unitário = valor total da atividade ÷ quantidade contratada (na unidade do catálogo).
function bmPrecoAtividade(it, a, R = 'RÓTULA') {
  const total = (it.valor[R] || 0) * ((a.peso || 0) / (it.somaPesos || 1));
  return { total, unit: Number(a.qtd) > 0 ? total / Number(a.qtd) : 0 };
}
function bmLegendaUnidade(a) {
  if (!a.controle) return esc(a.unidade || '');
  if (bmAtividadeUsaBaseFinanceira(a)) return `${esc(a.unidade || '')} <span class="nota" title="Cobertura/telhas e fechamento lateral usam a própria quantidade e unidade financeira do catálogo de atividades.">catálogo</span>`;
  const fator = bmFatorControle(a);
  const fin = bmUnFinanceira(a) || 'und';
  return `${esc(fin)} <span class="nota" title="O apontamento produtivo fica em und; o BM/financeiro converte para ${esc(fin)}. Globo Aços/Telha: ${BM_GLOBO_TELHA_COMP} × ${BM_GLOBO_TELHA_LARG_UTIL} por unidade, adotando ${BM_GLOBO_TELHA_M2_POR_UND} m²/und conforme regra da obra.">(${esc(bmUnProducao(a))} × ${nf(fator, 2)})</span>`;
}

const bmManual = () => M.bm_modo === 'manual';
// BM manual: acumulado digitado no Boletim por BM; vale o do último BM que começa até a data
function bmManualAcum(a, ate) {
  const vals = (M.bm_manual || {})[a.empresa]?.[a.codigo] || {};
  let v = 0;
  bmPeriodos(a.empresa).forEach(p => { if (p.ini <= ate && vals[p.n] != null) v = Number(vals[p.n]) || 0; });
  return v;
}
// ---------------------------------------------------------------- MEDIÇÃO PELO AVANÇO DA OBRA (fiscalização: ESTRUTURA MONTAGENS)
// A empresa nesse modo não lança produção: realizado da atividade = quantidade contratada × avanço da obra nas atividades de montagem
// ligadas (Σ executado pelas montadoras ÷ Σ quantidade delas, mesmo código sem o prefixo). Configuração: M.bm_avanco_obra (inc/bm_avanco.php).
const bmAvancoCfg = () => (M && M.bm_avanco_obra) || {};
const bmEhAvanco = emp => !!bmAvancoCfg()[emp];
// Atividade de EXECUÇÃO numa empresa de fiscalização (recebida por transferência de saldo de uma montadora): {codigo: chave da obra}.
// É lançada como a de qualquer montadora e entra no avanço da obra pela chave de origem (ex.: 3.3.3-01 = Portaria na obra).
const bmAvancoExec = emp => (bmAvancoCfg()[emp] || {}).execucao || {};
const bmEhExecAv = a => !!a && bmEhAvanco(a.empresa) && Object.prototype.hasOwnProperty.call(bmAvancoExec(a.empresa), a.codigo);
const bmMedeAvanco = a => !!a && bmEhAvanco(a.empresa) && !bmEhExecAv(a);
const bmChaveObra = a => (bmEhExecAv(a) ? String(bmAvancoExec(a.empresa)[a.codigo]) : bmSufixo(a.codigo));
function bmAvancoFontes(a) {
  const f = (bmAvancoCfg()[a.empresa] || {}).fontes || {};
  return Object.prototype.hasOwnProperty.call(f, a.codigo) ? (f[a.codigo] || []) : [bmSufixo(a.codigo)];
}
const BM_AV_CACHE = new WeakMap();
function bmAvancoObra(chaves, ate) {
  const base = bmTab('bm_atividades');
  let c = BM_AV_CACHE.get(base); if (!c) { c = new Map(); BM_AV_CACHE.set(base, c); }
  const k = chaves.join(',') + '|' + ate;
  if (c.has(k)) return c.get(k);
  const alvo = new Set(chaves), ativs = [];
  let real = 0, qtd = 0;
  base.forEach(x => {
    if (bmMedeAvanco(x) || !alvo.has(bmChaveObra(x))) return;
    const q = +x.qtd || 0; if (q <= 0) return;
    const r = Math.min(q, bmRealCapTransf(x.empresa, x, ate));
    qtd += q; real += r; ativs.push({ a: x, real: r, qtd: q });
  });
  // montagem apontada pela própria empresa de fiscalização (Apontar montagem) numa atividade dela: conta como executado na obra
  base.forEach(x => {
    if (!bmMedeAvanco(x) || !alvo.has(bmSufixo(x.codigo))) return;
    let r = 0; bmTab('bm_apontamentos').forEach(p => { if (p.codigo === x.codigo && p.data && p.data <= ate) r += +p.quantidade || 0; });
    if (r > 0) { real += r; ativs.push({ a: x, real: r, qtd: 0 }); }
  });
  real = Math.min(real, qtd);
  const out = { real, qtd, frac: qtd > 0 ? Math.min(1, real / qtd) : 0, ativs };
  c.set(k, out);
  return out;
}
// Fórmula de medição da fiscalização (Boletim e BM baixado): por item, cada atividade com o avanço da obra nas atividades ligadas.
function bmAvancoFormulaHtml(emp, p, r, rel) {
  const cfg = bmAvancoCfg()[emp] || {}, R = 'RÓTULA', pc = v => nf(v * 100, 2) + '%';
  const cat = new Map(bmTab('bm_atividades').map(a => [a.codigo, a]));
  let linhas = '';
  r.itens.forEach(it => {
    linhas += `<tr class="${rel ? 'grp' : 'linha-item'}"><td colspan="2"><b>${esc(it.item)}</b> ${esc(cap(it.desc).slice(0, 110))}${it.desc.length > 110 ? '…' : ''}</td><td class="n"><b>${rs2(it.valor[R])}</b></td><td></td><td></td><td class="n"><b>${pc(it.pct)}</b></td><td class="n"><b>${rs2(it.pct * it.valor[R])}</b></td></tr>`;
    it.ats.forEach(x => {
      const a = cat.get(x.a.codigo) || x.a, exe = bmEhExecAv(a), fontes = exe ? [] : bmAvancoFontes(a), ob = exe ? { real: x.real, qtd: +a.qtd || 0, frac: x.pct, ativs: [] } : fontes.length ? bmAvancoObra(fontes, p.fim) : null;
      const quem = exe ? `execução própria (lançamentos) · obra ${bmChaveObra(a)}` : ob && ob.ativs.length ? [...new Set(ob.ativs.map(y => y.a.codigo))].join(', ') : (fontes.length ? fontes.join(', ') + ' (sem atividade na obra)' : 'sem atividade de montagem ligada');
      const peso = (x.a.peso || 0) / (it.somaPesos || 1);
      linhas += `<tr><td class="sub-ativ">${esc(x.a.atividade)}</td><td class="nota">${esc(quem)}</td><td class="n">${pc(peso)}</td>
        <td class="n">${ob ? nf(ob.real, 1) + ' de ' + nf(ob.qtd, 1) + ' ' + esc(x.a.unidade || '') : '—'}</td><td class="n">${ob ? pc(ob.frac) : '0,00%'}</td>
        <td class="n">${pc(peso * x.pct)}</td><td class="n">${rs2(peso * x.pct * it.valor[R])}</td></tr>`;
    });
  });
  return `<div class="bloco"><div class="bloco-cab"><h2>Fórmula de medição — fiscalização pelo avanço da obra</h2></div>
    <p class="nota"><b>${esc(emp)}</b>${cfg.contrato ? ' · contrato ' + esc(cfg.contrato) : ''} não lança produção: cada atividade é medida pelo <b>avanço geral da obra</b> nas atividades de montagem correspondentes.
    <b>Avanço da atividade</b> = executado pelas montadoras ÷ quantidade das montadoras (até ${fdA(p.fim)}); <b>% do item</b> = Σ (peso × avanço); <b>medido</b> = % do item × valor do item;
    <b>medição do BM</b> = acumulado − o que já foi medido nos BMs anteriores.${p.fechado ? ' Este BM está fechado: a medição usa os valores congelados no fechamento; a tabela mostra o avanço da obra na data do corte.' : ''}</p>
    <div class="tabela-rolagem"><table class="tabela-bm" data-sem-limite><thead><tr><th>Item / atividade</th><th>Atividades de montagem da obra (fonte)</th><th class="n">Peso / valor</th><th class="n">Executado na obra</th><th class="n">Avanço da obra</th><th class="n">% no item</th><th class="n">Medido (R$)</th></tr></thead><tbody>${linhas}</tbody></table></div></div>`;
}
function bmRealizado(a, ate) {
  if (bmMedeAvanco(a)) return (+a.qtd || 0) * bmAvancoObra(bmAvancoFontes(a), ate).frac;
  if (bmManual()) return bmManualAcum(a, ate);
  if (a.controle) {
    const e = empresa(a.empresa), col = colDe(e, a.controle);
    return col ? bmQtdFinanceira(a, soma(e, col, '0000', ate)) : 0;
  }
  const esp = bmApontEfetivos(a);
  if (esp) return bmSomaEfetiva(esp, '0000', ate);
  let t = 0;
  bmTab('bm_apontamentos').forEach(x => { if (x.codigo === a.codigo && x.data && x.data <= ate) t += x.quantidade || 0; });
  return t;
}

const bmFech = (emp, n) => bmTab('bm_fechamentos').find(f => f.empresa === emp && f.bm === n);
const bmFechAtiv = (emp, n) => bmTab('bm_fech_atividades').filter(r => r.empresa === emp && r.bm === n);

function bmMontarItens(lista) {
  const mapa = new Map();
  lista.forEach(x => {
    const a = x.a;
    let it = mapa.get(a.item);
    if (!it) { it = { item: a.item, desc: a.item_desc, valor: { 'QPC': a.valor_qpc || 0, 'RÓTULA': a.valor_rotula || 0 }, xs: [] }; mapa.set(a.item, it); }
    it.xs.push(x);
  });
  return [...mapa.values()].map(it => {
    const sp = it.xs.reduce((s, x) => s + (x.a.peso || 0), 0) || 1;
    let pct = 0, excedeu = false;
    const ats = it.xs.map(({ a, real }) => {
      const r = a.qtd ? real / a.qtd : 0;
      if (r > 1.000001) excedeu = true;
      const p = Math.min(1, r);
      pct += p * (a.peso || 0) / sp;
      return { a, real, pct: p };
    });
    return { item: it.item, desc: it.desc, valor: it.valor, ats, pct, somaPesos: sp, pesosAjustados: Math.abs(sp - 1) > 1e-6, excedeu };
  });
}

// snap: linhas de bm_fech_atividades (BM fechado) — usa quantidade, peso, valor e realizado congelados
function bmItens(emp, ate, snap) {
  if (snap) {
    const cat = new Map(bmTab('bm_atividades').map(a => [a.codigo, a]));
    return bmMontarItens(snap.map(r => {
      const b = cat.get(r.codigo) || {};
      return { a: { ...b, codigo: r.codigo, empresa: emp, item: r.item, item_desc: b.item_desc || r.item, atividade: b.atividade || r.codigo,
        unidade: b.unidade || '', qtd: r.qtd, peso: r.peso, valor_qpc: r.valor_qpc, valor_rotula: r.valor_rotula }, real: r.realizado || 0 };
    }));
  }
  return bmMontarItens(bmAtiv(emp).map(a => ({ a, real: bmRealCapTransf(emp, a, ate) })));
}
// Atividade com saldo transferido para outra empresa: depois do corte do BM da transferência a empresa que cedeu não mede mais
// nada nela (o realizado fica no que estava no fechamento; o resto é medido pela empresa que recebeu, no item do aditivo).
function bmRealCapTransf(emp, a, ate) {
  const real = bmRealizado(a, ate);
  let transf = 0, ajustado = false;
  for (const t of bmTransfs()) {
    if (t.de !== emp) continue;
    const corte = t.corte || ((bmTab('bm_periodos').filter(p => p.empresa === emp && ehISO(p.corte)).sort((x, y) => x.corte.localeCompare(y.corte))[t.bm - 1]) || {}).corte;
    if (!corte || ate <= corte) continue;
    const ls = (t.linhas || []).filter(x => x.codigo_de === a.codigo);
    if (!ls.length) continue;
    if (t.ajustado) ajustado = true;   // a quantidade transferida já saiu do catálogo: só não passa do que ficou
    else transf += soma0(ls, x => +x.saldo || 0);
  }
  if (ajustado) return Math.min(real, +a.qtd || 0);
  return transf > 0 ? Math.min(real, Math.max(0, (+a.qtd || 0) - transf)) : real;   // a cedente só mede o que sobrou depois da transferência
}

function bmPeriodos(emp) {
  const ps = bmTab('bm_periodos').filter(p => p.empresa === emp && ehISO(p.corte)).sort((a, b) => a.corte.localeCompare(b.corte));
  const lista = [];
  let ant = null, sinal = BM_SINAL_PERCENTUAL;   // % de sinal de contrato: o do próprio BM (linha "Sinal de contrato" dos descontos) ou, se vazio, o do BM anterior; padrão 10
  const sinaisDesc = bmTab('bm_deducoes').filter(d => d.empresa === emp && ganNorm(d.tipo) === 'SINAL DE CONTRATO' && d.percentual != null && d.percentual !== '' && isFinite(Number(d.percentual)));
  const sinalDoBm = (n, ini, fim) => sinaisDesc.filter(d => d.bm != null && d.bm !== '' ? Number(d.bm) === n : (d.data && d.data >= ini && d.data <= fim)).sort((a, b) => a.linha - b.linha).pop();
  ps.forEach((p, i) => {
    const n = p.bm || i + 1, fech = bmFech(emp, n), iniP = ant ? add(ant, 1) : '0000-01-01';
    const ld = sinalDoBm(n, iniP, p.corte);
    const antigo = p.sinal_perc != null && p.sinal_perc !== '' && isFinite(Number(p.sinal_perc));   // valor digitado na versão anterior da célula (vale se não houver linha de desconto)
    const propria = !!ld || antigo;
    if (ld) sinal = Number(ld.percentual); else if (antigo) sinal = Number(p.sinal_perc);
    lista.push({ chave: 'p' + p.linha, n, ini: iniP, fim: p.corte, cortado: true, fechado: !!fech, fech, sinalPerc: sinal, sinalPropria: propria, sinalLinha: ld ? ld.linha : null, linha: p.linha,
      rot: `BM${n} · corte ${fdA(p.corte)}${fech ? ' · fechado' + (fech.competencia ? ' · ref. ' + fech.competencia : '') : ''}` });
    ant = p.corte;
  });
  bmJanelasDescontos(lista);
  if (!ant || ref > ant) {
    const n = lista.length ? lista[lista.length - 1].n + 1 : 1;
    const iniA = ant ? add(ant, 1) : '0000-01-01', ldA = sinalDoBm(n, iniA, ref);
    if (ldA) sinal = Number(ldA.percentual);
    lista.push({ chave: 'aberto', n, ini: iniA, fim: ref, cortado: false, fechado: false, sinalPerc: sinal, sinalPropria: !!ldA, sinalLinha: ldA ? ldA.linha : null,
      rot: `BM${n} em aberto · até ${fdA(ref)}` });
    bmJanelasDescontos(lista);
  }
  return lista;
}

// ---------------------------------------------------------------- MÊS DE REFERÊNCIA DOS DESCONTOS (regra de 2026-12-04)
// Equipamentos, combustível, locação mensal, alimentação e descontos lançados sem nº de BM contam só no MÊS DE REFERÊNCIA do BM
// (01 ao último dia do mês), mesmo que o corte do BM passe para o mês seguinte; só a produção (lançamentos) passa do mês.
// Mês de referência = o mês com mais dias no período do BM (BM de 06/11 a 05/12 = novembro); no fechamento a pessoa confirma ou troca.
// Cada dia só é descontado uma vez: a janela começa depois do fim da janela do BM anterior.
// BM fechado antes desta regra (sem desc_mes no fechamento) continua com a janela antiga (início a corte), que é a dos valores congelados.
const bmMesFim = ym => { const [a, m] = ym.split('-').map(Number); return ym + '-' + String(new Date(a, m, 0).getDate()).padStart(2, '0'); };
const bmMesNome = ym => { if (!ym) return ''; const [a, m] = ym.split('-').map(Number); return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1] + '/' + a; };
function bmMesDominante(ini, fim) {
  if (!ehISO(fim)) return (ref || hoje()).slice(0, 7);
  if (!ehISO(ini) || ini === '0000-01-01' || ini > fim) ini = add(fim, -29);   // 1º BM (começa no início da obra): olha os 30 dias até o corte
  const cont = new Map();
  for (let d = ini; d <= fim; d = add(d, 1)) cont.set(d.slice(0, 7), (cont.get(d.slice(0, 7)) || 0) + 1);
  let melhor = '', n = -1;
  cont.forEach((q, m) => { if (q > n) { n = q; melhor = m; } });   // empate: o mês mais antigo
  return melhor;
}
// Janela dos descontos de um BM no mês ym, sem repetir dias do BM anterior (prevDFim) nem cobrar de novo a locação do mesmo mês (prevLocMes).
function bmJanelaMes(p, ym, prevDFim, prevLocMes) {
  const mIni = ym + '-01', mFim = bmMesFim(ym);
  let dIni = prevDFim && prevDFim >= mIni ? add(prevDFim, 1) : mIni;
  let dFim = mFim;
  if (!p.cortado && ref < dFim) dFim = ref;   // BM em aberto: só até a data de referência
  const vazio = dIni > dFim;
  const locMes = !vazio && (!prevLocMes || ym > prevLocMes) && (p.cortado || mIni <= ref) ? ym : null;
  return { refMes: ym, dIni, dFim, dVazio: vazio, locMes, prevDFim, prevLocMes, regraMes: true };
}
function bmJanelasDescontos(lista) {
  let prevDFim = null, prevLocMes = null;
  lista.forEach(p => {
    if (p.dIni && p._janPrev === prevDFim) { prevDFim = p.dVazio ? prevDFim : p.dFim; prevLocMes = p.locMes || prevLocMes; return; }
    let j;
    if (p.fechado && p.fech && !p.fech.desc_mes) {
      // fechado na regra antiga: descontos foram congelados de início a corte; locação = mês em que o BM começou até o último mês completo
      const ultCompleto = p.fim === bmMesFim(p.fim.slice(0, 7)) ? p.fim.slice(0, 7) : (() => { const [a, m] = p.fim.split('-').map(Number); return m === 1 ? (a - 1) + '-12' : a + '-' + String(m - 1).padStart(2, '0'); })();
      j = { refMes: p.fech.competencia || '', dIni: p.ini, dFim: p.fim, dVazio: false, locMes: ultCompleto, prevDFim, prevLocMes, regraMes: false };
    } else {
      const ym = p.fechado && p.fech ? p.fech.desc_mes : bmMesDominante(p.ini, p.fim);
      j = bmJanelaMes(p, ym, prevDFim, prevLocMes);
    }
    Object.assign(p, j, { _janPrev: prevDFim });
    if (!j.dVazio) prevDFim = j.dFim;
    if (j.locMes && (!prevLocMes || j.locMes > prevLocMes)) prevLocMes = j.locMes;
  });
}
const bmJanelaTxt = p => !p.regraMes ? `${p.dIni === '0000-01-01' ? 'início da obra' : fdA(p.dIni)} a ${fdA(p.dFim)} (regra anterior, valores do fechamento)`
  : p.dVazio ? `mês de referência ${bmMesNome(p.refMes)} já descontado no BM anterior` : `mês de referência ${bmMesNome(p.refMes)}: ${fdA(p.dIni)} a ${fdA(p.dFim)}`;

// % de sinal de contrato do BM n: vira (ou atualiza/apaga) a linha "SINAL DE CONTRATO" da lista de descontos daquele BM.
async function bmSinalSalvar(emp, n, perc) {
  const p = bmPeriodos(emp).find(x => x.n === n);
  if (!p) throw new Error('BM não encontrado. Recarregue a tela.');
  if (p.fechado) throw new Error(`O BM${n} está fechado: reabra o BM para mudar o % de sinal de contrato.`);
  const antigas = bmTab('bm_deducoes').filter(d => d.empresa === emp && ganNorm(d.tipo) === 'SINAL DE CONTRATO' && d.percentual != null && d.percentual !== '' && (d.bm != null && d.bm !== '' ? Number(d.bm) === n : (d.data && d.data >= p.ini && d.data <= p.fim)));
  if (perc == null) { for (const d of antigas) await postar(API + 'registro', { tabela: 'bm_deducoes', linha: d.linha, excluir: true }); }
  else if (antigas.length) {
    await postar(API + 'registro', { tabela: 'bm_deducoes', linha: antigas[antigas.length - 1].linha, campos: { percentual: perc } });
    for (const d of antigas.slice(0, -1)) await postar(API + 'registro', { tabela: 'bm_deducoes', linha: d.linha, excluir: true });
  } else await postar(API + 'registro', { tabela: 'bm_deducoes', campos: { empresa: emp, bm: n, data: p.fim, tipo: 'SINAL DE CONTRATO', descricao: 'Sinal de contrato (% do medido no BM)', percentual: perc, contrato: 'RÓTULA' } });
  if (p.cortado && p.linha != null) {   // valor digitado na versão anterior da célula (bm_periodos.sinal_perc) não pode reaparecer depois
    const lin = bmTab('bm_periodos').find(x => x.linha === p.linha);
    if (lin && lin.sinal_perc != null && lin.sinal_perc !== '') await postar(API + 'registro', { tabela: 'bm_periodos', linha: p.linha, campos: { sinal_perc: null } });
  }
}

// Desconto como nas planilhas: valor fixo ou % do medido no período (ex.: sinal de contrato 10%). Negativo = crédito.
const bmValorDeducao = (d, medido) => d.percentual != null && d.percentual !== '' ? medido * d.percentual / 100 : (d.valor || 0);
// Quantos meses-calendário o período toca (ex.: set/out = 2; dentro de set = 1).
function mesesNoPeriodo(ini, fim) {
  // "0000-01-01" é o marcador interno de início da obra, não uma data real.
  // Nunca calcular meses a partir do ano zero.
  if (!ini || !fim || ini === '0000-01-01') return 1;
  const [ai, mi] = ini.split('-').map(Number);
  const [af, mf] = fim.split('-').map(Number);
  return Math.max(1, (af - ai) * 12 + (mf - mi) + 1);
}
// Locação mensal de equipamento NO BM: cada mês é cobrado uma única vez, no BM em que o mês COMEÇA.
// BM de 03/10 a 03/11: cobra outubro (1×); novembro fica para o BM seguinte (que começa em 04/11). Antes contava os dois meses
// que o período tocava e descontava a locação em dobro. Se o corte cai no último dia do mês, o mês do corte é deste BM.
function bmMesesCobrados(ini, fim) {
  if (!ini || !fim || ini === '0000-01-01') return 1;
  const [ai, mi] = ini.split('-').map(Number), [af, mf, df] = fim.split('-').map(Number);
  let n = (af - ai) * 12 + (mf - mi) + 1;
  if (n > 1 && df < new Date(af, mf, 0).getDate()) n--;   // o mês do corte (incompleto) é cobrado pelo BM seguinte
  return Math.max(1, n);
}
function bmDesconsideraAbastecimentoMedicao(r) {
  const eq = ganNorm(r.equipamento), uso = ganNorm(r.uso);
  const ehAbastecimento = uso.includes('ABASTECIMENTO') || (r.litrosR || 0) > 0 || (r.combR || 0) > 0 || (r.litros || 0) > 0 || (r.custo_combustivel || 0) > 0;
  return ehAbastecimento && eq.includes('SANY');
}
// Equipamento mensal com responsável = locação já cobrada como desconto (valor × meses): os lançamentos de uso do MESMO equipamento pela
// mesma empresa não somam o custo de novo (só valem os de uso diário lançados nos demais equipamentos); abastecimento continua valendo.
function bmEquipamentosLocados(emp) {
  return bmTab('equipamentos').filter(e => e.cobranca === 'MENSAL' && (e.responsavel || '').toUpperCase() === emp.toUpperCase() && e.valor && e.situacao !== 'DESMOBILIZADO');
}
// ALIMENTAÇÃO por pessoa por dia (efetivo lançado em Gestão › Pessoal): seg a qui e sábado R$ 15,85 + R$ 6,65; sexta R$ 21,75 + R$ 6,65.
// Domingo não foi definido: usa o valor de seg a qui. GLOBO AÇOS não tem alimentação (nem valor nem desconto na medição).
const ALIM_CAFE = 6.65, ALIM_REFEICAO = 15.85, ALIM_REFEICAO_SEX = 21.75;
function alimValorDia(d) { return new Date(d + 'T12:00:00').getDay() === 5 ? ALIM_REFEICAO_SEX + ALIM_CAFE : ALIM_REFEICAO + ALIM_CAFE; }
const alimIsenta = emp => normEmp(emp) === 'GLOBO AÇOS';
function alimentacaoEmpresa(emp, ini, fim) {
  const out = { valor: 0, pessoasDia: 0, dias: new Map() };
  if (!emp || alimIsenta(emp)) return out;
  const e = normEmp(emp);
  (T.dp_efetivo || []).forEach(r => {
    if (!r.data || r.data < ini || r.data > fim || normEmp(r.empresa) !== e) return;
    const q = Number(r.quantidade) || 0;
    if (q > 0) out.dias.set(r.data, (out.dias.get(r.data) || 0) + q);
  });
  out.dias.forEach((q, d) => { out.pessoasDia += q; out.valor += Math.round(q * alimValorDia(d) * 100) / 100; });
  out.valor = Math.round(out.valor * 100) / 100;
  return out;
}

function bmDeducoes(emp, p, medido = 0) {
  let equip, comb, litros, usos = null, mensalEquip = 0, mesesLoc = 0, eqMensList = [], usosIgnoradosAbast = 0, usosIgnoradosLocacao = 0, alim = 0, alimPessoas = null;
  if (p.fechado && p.fech) {
    equip = p.fech.equip || 0; comb = p.fech.comb || 0; litros = p.fech.litros || 0; alim = p.fech.alim || 0;   // BM fechado antes da regra de alimentação: 0
  } else {
    // descontos só no mês de referência do BM (p.dIni a p.dFim, ver bmJanelasDescontos); a produção é que vai de p.ini a p.fim
    const dIni = p.dIni || p.ini, dFim = p.dFim || p.fim, vazio = !!p.dVazio;
    const al = vazio ? { valor: 0, pessoasDia: 0 } : alimentacaoEmpresa(emp, dIni, dFim);
    alim = al.valor; alimPessoas = al.pessoasDia;
    const rt0 = vazio ? [] : ratear(bmTab('usos').filter(u => u.data && u.data >= dIni && u.data <= dFim)).filter(r => r.empAjust === emp);
    usosIgnoradosAbast = rt0.filter(bmDesconsideraAbastecimentoMedicao).length;
    const locados = new Set(bmEquipamentosLocados(emp).map(e => ganNorm(e.equipamento)));
    const rt = rt0.map(r => {
      let x = bmDesconsideraAbastecimentoMedicao(r) ? { ...r, combR: 0, litrosR: 0 } : r;
      if (locados.has(ganNorm(r.equipamento)) && (x.custoR || 0) > 0) { x = { ...x, custoR: 0 }; usosIgnoradosLocacao++; }
      return x;
    });
    equip = soma0(rt, r => r.custoR); comb = soma0(rt, r => r.combR); litros = soma0(rt, r => r.litrosR); usos = rt.length;
    // Equipamentos mensais com empresa responsável — deduzidos automaticamente
    const meses = p.regraMes === undefined ? bmMesesCobrados(p.ini, p.fim) : (p.regraMes && p.locMes ? 1 : 0);   // locação: 1× o mês de referência
    mesesLoc = meses;
    if (meses) eqMensList = bmTab('equipamentos').filter(e =>
      e.cobranca === 'MENSAL' && (e.responsavel || '').toUpperCase() === emp.toUpperCase() &&
      e.valor && e.situacao !== 'DESMOBILIZADO');
    mensalEquip = soma0(eqMensList, e => (e.valor || 0) * meses);
    equip += mensalEquip;
  }
  // desconto lançado com o nº do BM vale nele; sem o nº, vale no BM cujo mês de referência contém a data
  const dmIni = p.dIni || p.ini, dmFim = p.dFim || p.fim;
  const manuaisLancados = bmTab('bm_deducoes').filter(d => d.empresa === emp && (d.bm != null && d.bm !== '' ? Number(d.bm) === p.n : (!p.dVazio && d.data && d.data >= dmIni && d.data <= dmFim)));
  const manuais = manuaisLancados.filter(d => ganNorm(d.tipo) !== 'SINAL DE CONTRATO' && ganNorm(d.tipo) !== 'ADITIVO');   // aditivo/transferência é só registro: não desconta do BM
  const sinalManualIgnorado = manuaisLancados.filter(d => ganNorm(d.tipo) === 'SINAL DE CONTRATO' && (d.percentual == null || d.percentual === '')).length;   // sinal com valor fixo (sem %) não vale: o sistema desconta o % × medido
  const sinalPerc = p.sinalPerc != null && isFinite(Number(p.sinalPerc)) ? Number(p.sinalPerc) : BM_SINAL_PERCENTUAL;   // vem de Períodos e deduções
  const sinalAuto = medido > 0 ? medido * sinalPerc / 100 : 0;
  const total = {};
  BM_CONTRATOS.forEach(c => {
    const descontoSinal = c === 'RÓTULA' ? sinalAuto : 0;
    total[c] = descontoSinal + (c === BM_DESCONTA_EQUIP ? equip + comb + alim : 0) + soma0(manuais.filter(d => d.contrato === c || d.contrato === 'AMBOS'), d => bmValorDeducao(d, medido));
  });
  const almocoManual = manuais.filter(d => /ALMO|ALIMENT|REFEI|CAFE/.test(ganNorm((d.tipo || '') + ' ' + (d.descricao || '')))).length;   // aviso: alimentação já é automática
  if (p.fechado && p.fech) mesesLoc = p.regraMes === false ? bmMesesCobrados(p.ini, p.fim) : (p.locMes ? 1 : 0);
  return { equip, comb, litros, alim, alimPessoas, almocoManual, mesesLoc, janela: { ini: dmIni, fim: dmFim, vazio: !!p.dVazio, refMes: p.refMes || '', txt: p.dIni ? bmJanelaTxt(p) : '' }, manuais: manuais.filter(d => d.contrato !== 'QPC'), total, usos, mensalEquip, eqMensList, sinalAuto, sinalPercentual: sinalPerc, sinalManualIgnorado, usosIgnoradosAbast, usosIgnoradosLocacao };
}

// BM fechado: valores congelados. BM aberto: dados vivos; o que foi corrigido em datas de períodos já fechados
// aparece como ajuste (diferença entre o realizado atual até o corte anterior e a foto daquele fechamento).
// saldo cedido a outra empresa (Transferir saldo): a empresa que cede fica com saldo zero nessas atividades
const bmTransfs = () => (M && M.bm_transferencias) || [];
// transferências antigas (sem ajustado) não tiravam a quantidade do catálogo: o saldo a medir desconta o valor delas
const bmTransfAtiv = (emp, cod) => soma0(bmTransfs().filter(t => t.de === emp && !t.ajustado).flatMap(t => t.linhas || []).filter(l => l.codigo_de === cod), l => l.valor_de);
const bmTransfItem = (emp, item) => soma0(bmTransfs().filter(t => t.de === emp && !t.ajustado).flatMap(t => t.linhas || []).filter(l => l.item === item), l => l.valor_de);
const bmTransfTotal = emp => soma0(bmTransfs().filter(t => t.de === emp && !t.ajustado), t => t.total_de);
function bmCalc(emp, p) {
  const ps = bmPeriodos(emp), i = ps.findIndex(x => x.chave === p.chave), prev = i > 0 ? ps[i - 1] : null;
  const fimIt = p.fechado ? bmItens(emp, null, bmFechAtiv(emp, p.n)) : bmItens(emp, p.fim);
  let antIt = null, ajuste = new Map();
  if (prev) {
    if (prev.fechado) {
      antIt = bmItens(emp, null, bmFechAtiv(emp, prev.n));
      if (!p.fechado) {
        const vivo = new Map(bmItens(emp, prev.fim).map(it => [it.item, it]));   // ajuste em R$: produção lançada depois do fechamento
        antIt.forEach(it => { const v = vivo.get(it.item), vf = it.valor['RÓTULA'] || 0; ajuste.set(it.item, vf > 0 ? ((v ? v.pct * (v.valor['RÓTULA'] || 0) : 0) - it.pct * vf) / vf : 0); });
      }
    } else antIt = bmItens(emp, prev.fim);
  }
  // medido até o BM anterior = o valor em R$ daquele BM (% × valor do item NAQUELE BM): se o item ganhou ou perdeu quantidade e valor
  // depois (transferência de saldo entre empresas, aditivo), o que já foi medido não muda; o % anterior é refeito sobre o valor atual
  const ant = new Map((antIt || []).map(it => [it.item, it]));
  const itens = fimIt.map(it => {
    const a = ant.get(it.item), antV = {}, ajV = {};
    BM_CONTRATOS.forEach(c => { antV[c] = a ? a.pct * (a.valor[c] || 0) : 0; ajV[c] = (ajuste.get(it.item) || 0) * (a ? a.valor[c] || 0 : 0); });
    const vR = it.valor['RÓTULA'] || 0, pctAnt = vR > 0 ? antV['RÓTULA'] / vR : (a ? a.pct : 0);
    const reaisAnt = a ? new Map(a.ats.map(x => [x.a.codigo, x.real])) : new Map();
    return { ...it, pctAnt, antV, pctPer: it.pct - pctAnt, pctAjuste: vR > 0 ? ajV['RÓTULA'] / vR : 0, ajV,
      ats: it.ats.map(x => ({ ...x, realAnt: reaisAnt.get(x.a.codigo) || 0 })) };
  });
  const tot = {};
  BM_CONTRATOS.forEach(c => {
    const contrato = soma0(itens, it => it.valor[c]);
    const acum = soma0(itens, it => it.pct * it.valor[c]);
    const antV = soma0(itens, it => it.antV[c]);
    tot[c] = { contrato, acum, ant: antV, per: acum - antV, ajuste: soma0(itens, it => it.ajV[c]),
      pctAcum: contrato ? acum / contrato : 0, pctPer: contrato ? (acum - antV) / contrato : 0 };
  });
  const ded = bmDeducoes(emp, p, tot['RÓTULA'].per);
  const faturar = {};
  BM_CONTRATOS.forEach(c => faturar[c] = tot[c].per - ded.total[c]);
  return { p, itens, tot, ded, faturar, prev };
}

function bmEvolucao(emp) {
  if (!bmAtiv(emp).length) return [];
  const datas = [];
  const e = empresa(emp);
  if (e) Object.keys(e.registros).forEach(d => datas.push(d));
  bmTab('bm_apontamentos').forEach(x => { if (x.empresa === emp && x.data) datas.push(x.data); });
  const validas = datas.filter(ehISO).sort();
  if (!validas.length) return [];
  const pts = [];
  for (let d = add(segunda(validas[0]), 6); d < ref; d = add(d, 7)) pts.push(d);
  pts.push(ref);
  return pts.map(dia => {
    const its = bmItens(emp, dia), o = { dia };
    BM_CONTRATOS.forEach(c => o[c] = soma0(its, it => it.pct * it.valor[c]));
    return o;
  });
}

function bmImprimir(r, emp, p) {
  const obraNome = (D.arquivo || 'OBRA 198').replace(/\s*·.*$/, '').trim();
  const R = 'RÓTULA', tot = r.tot[R], dd = r.ded, fat = r.faturar[R];
  const pc = v => nf(v * 100, 1) + '%';
  const anteriores = r.prev ? bmPeriodos(emp).filter(x => x.fechado && x.n < p.n) : [];
  const periodoStr = (p.ini === '0000-01-01' ? 'Início da obra' : fdA(p.ini)) + ' a ' + fdA(p.fim);

  let linhasItens = '';
  r.itens.forEach(it => {
    linhasItens += `<tr class="grupo"><td colspan="4"><b>${esc(it.item)}</b> ${esc(cap(it.desc))}</td>
      <td class="n">${pc(it.pctAnt)}</td><td class="n">${pc(it.pctPer)}</td><td class="n"><b>${pc(it.pct)}</b></td>
      <td class="n">${rs(it.pctAnt * it.valor[R])}</td><td class="n">${rs(it.pctPer * it.valor[R])}</td><td class="n"><b>${rs(it.pct * it.valor[R])}</b></td><td class="n"><b>${rs(it.valor[R] - it.pct * it.valor[R])}</b></td>
      <td class="n"><b>${rs2(it.valor[R])}</b></td><td></td></tr>`;
    it.ats.forEach(x => {
      const pr = bmPrecoAtividade(it, x.a, R);
      linhasItens += `<tr><td class="bm-ativ">${esc(x.a.atividade)}</td><td class="n">${nf(x.a.qtd, 2)} ${esc(x.a.unidade)}</td>
        <td class="n">${nf(x.real - x.realAnt, 2)}</td><td class="n">${nf(x.real, 2)}</td>
        <td class="n" colspan="3">${pc(x.pct)}</td><td colspan="3"></td><td class="n">${rs2(pr.total - x.pct * pr.total)}</td>
        <td class="n">${rs2(pr.total)}</td><td class="n">${rs2(pr.unit)}</td></tr>`;
    });
  });

  let linhasDesc = `<tr class="grupo"><td><b>Medição do BM${p.n}</b></td><td class="n"><b>${rs(tot.per)}</b></td></tr>`;
  const _dailyEquip = dd.equip - dd.mensalEquip;
  if (dd.sinalAuto) linhasDesc += `<tr class="bm-desc-tot"><td><b>(−) Sinal de contrato</b> <span class="sub">${nf(dd.sinalPercentual, 1)}% do valor medido no BM</span></td><td class="n"><b>${rs(-dd.sinalAuto)}</b></td></tr>`;
  let _eqDesc = '';
  if (typeof bmDescontoEquipLinhas === 'function') { try { _eqDesc = bmDescontoEquipLinhas(emp, p, dd); } catch (err) { console.error('Descontos por plataforma', err); } }
  if (_eqDesc) linhasDesc += _eqDesc;   // uma linha por máquina (equipamento + abastecimento) e o total
  else {
    if (_dailyEquip + dd.comb > 0) linhasDesc += `<tr><td>(−) Equipamentos${dd.comb ? ' + Combustível' : ''}</td><td class="n">${rs(-(_dailyEquip + dd.comb))}</td></tr>`;
    if (dd.mensalEquip) { const _m = dd.mesesLoc; dd.eqMensList.forEach(e => { linhasDesc += `<tr><td>(−) ${esc(e.equipamento)} — locação mensal (${_m}×)</td><td class="n">${rs(-(e.valor * _m))}</td></tr>`; }); }
  }
  if (dd.alim) linhasDesc += `<tr class="bm-desc-tot"><td><b>(−) Alimentação</b> <span class="sub">${dd.alimPessoas != null ? nf(dd.alimPessoas, 0) + ' pessoas·dia do efetivo · ' + esc(bmJanelaTxt(p)) + ' · ' : 'valor do fechamento · '}seg a qui e sáb R$ 22,50 · sex R$ 28,40 por pessoa</span></td><td class="n"><b>${rs(-dd.alim)}</b></td></tr>`;
  dd.manuais.forEach(d => {
    const v = bmValorDeducao(d, tot.per), pct = d.percentual != null && d.percentual !== '';
    linhasDesc += `<tr><td>(−) ${esc(cap(d.tipo || 'Outros'))}${d.descricao ? ': ' + esc(d.descricao.replace(/^\[planilha\]\s*/, '')) : ''}${pct ? ' (' + nf(d.percentual, 1) + '% do medido)' : ''}</td><td class="n">${rs(-v)}</td></tr>`;
  });
  linhasDesc += `<tr class="bm-fatura"><td><b>VALOR A FATURAR</b></td><td class="n"><b>${rs(fat)}</b></td></tr>`;

  // mesmo layout dos demais relatórios (capa Rótula, ficha da obra, rodapé) e mesmo PDF; o BM é da EMPRESA TERCEIRIZADA e isso aparece em destaque
  const card = (rot, val, sub, cls) => `<div class="card ${cls}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const situacao = p.fechado ? `BM FECHADO em ${fdA(p.fech.fechado_em)}` : 'BM EM ABERTO';
  let eqDetalhe = '';
  try { eqDetalhe = typeof bmEquipDetalheHtml === 'function' ? bmEquipDetalheHtml(emp, p, dd) : ''; } catch (err) { console.error('Detalhe de equipamentos do BM', err); eqDetalhe = '<p class="nota">Não foi possível montar o detalhe de equipamentos e combustível: ' + esc(String(err && err.message || err)) + '</p>'; }
  const corpo = `<section class="emp-sec"><div class="pag">
    <div class="bm-terc">
      <div class="bm-terc-rot">Empresa terceirizada · contratada pela RÓTULA</div>
      <div class="bm-terc-nome">${esc(emp)}</div>
      <div class="bm-terc-sub">Boletim de medição dos serviços executados pela empresa terceirizada <b>${esc(emp)}</b> na obra ${esc(obraNome)} · BM${p.n} · período ${esc(periodoStr)}</div>
      <span class="bm-terc-sit ${p.fechado ? 'f' : 'a'}">${esc(situacao)}</span>
    </div>
    <h2>Resumo do BM${p.n} da ${esc(emp)}</h2>
    <div class="cards">
      ${card('Contrato RÓTULA × ' + esc(emp), rs(tot.contrato), 'valor total contratado da empresa terceirizada', 'az')}
      ${card('Medição do BM' + p.n, rs(tot.per), pc(tot.pctPer) + ' do contrato neste período', 'nd')}
      ${card('Saldo a medir', rs(Math.max(0, tot.contrato - tot.acum - bmTransfTotal(emp))), 'contrato − medido acumulado' + (bmTransfTotal(emp) ? ' − ' + rs(bmTransfTotal(emp)) + ' transferido' : '') + ' · ' + pc(tot.contrato ? Math.max(0, tot.contrato - tot.acum - bmTransfTotal(emp)) / tot.contrato : 0) + ' do contrato', 'nd')}
      ${card('Descontos', rs(dd.total[R]), `sinal ${rs(dd.sinalAuto)}${dd.manuais.length ? ' + ' + dd.manuais.length + ' lançamento(s)' : ''}${dd.equip + dd.comb ? ' + equipamentos' : ''}${dd.alim ? ' + alimentação' : ''}`, 'am')}
      ${card('Valor a faturar pela ' + esc(emp), rs(fat), 'medição − descontos', 'vd')}
    </div>
    <h2>Medição por item e atividade — ${esc(emp)}</h2>
    <div class="bm-tab"><table><thead><tr>
      <th>Item / Atividade</th><th class="n">Qtd contratada</th><th class="n">Período (qtd)</th><th class="n">Acumulado (qtd)</th>
      <th class="n">% Já medido</th><th class="n">% Período</th><th class="n">% Acumulado</th>
      <th class="n">Já medido (R$)</th><th class="n">Período (R$)</th><th class="n">Acumulado (R$)</th><th class="n">Saldo (R$)</th>
      <th class="n">Valor total (R$)</th><th class="n">Valor unitário (R$)</th>
    </tr></thead><tbody>${linhasItens}</tbody>
    <tfoot><tr><th colspan="4">Total do contrato da ${esc(emp)}</th>
      <th class="n">${pc(tot.ant / (tot.contrato || 1))}</th><th class="n">${pc(tot.pctPer)}</th><th class="n">${pc(tot.pctAcum)}</th>
      <th class="n">${rs(tot.ant)}</th><th class="n">${rs(tot.per)}</th><th class="n">${rs(tot.acum)}</th><th class="n">${rs(tot.contrato - tot.acum)}</th>
      <th class="n">${rs2(tot.contrato)}</th><th></th>
    </tr></tfoot></table></div>
    ${bmEhAvanco(emp) ? bmAvancoFormulaHtml(emp, p, r, true).replace(/<div class="bloco"><div class="bloco-cab"><h2>([^<]+)<\/h2><\/div>/, '<h2>$1</h2>').replace(/<div class="tabela-rolagem"><table class="tabela-bm" data-sem-limite>/, '<div class="bm-tab"><table>').replace(/<\/table><\/div><\/div>$/, '</table></div>') : ''}
    <h2>Descontos e valor a faturar</h2>
    <table><thead><tr><th>Descrição</th><th class="n" style="width:170px">Valor (R$)</th></tr></thead>
    <tbody>${linhasDesc}</tbody></table>
    ${eqDetalhe}
    <div class="bm-assin">
      <div><span>Responsável pela medição</span><b>EMPRESA TERCEIRIZADA · ${esc(emp)}</b></div>
      <div><span>Fiscalização / Contratante</span><b>RÓTULA</b></div>
      <div><span>Aprovação</span><b>&nbsp;</b></div>
    </div>
  </div></section>`;
  const css = `<style>@page{size:A4 landscape}
    .bm-terc{border:2px solid #b3261e;background:#fdf1f0;border-radius:8px;padding:14px 18px;margin:0 0 14px;display:flex;flex-direction:column;gap:4px}
    .bm-terc-rot{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#b3261e}
    .bm-terc-nome{font-size:30px;font-weight:800;line-height:1.1;color:#1c1b18}
    .bm-terc-sub{font-size:12px;color:#444}
    .bm-terc-sit{align-self:flex-start;margin-top:4px;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:700}
    .bm-terc-sit.f{background:#dcf5e3;color:#15803d}.bm-terc-sit.a{background:#fdf3c4;color:#a16207}
    .bm-tab table{font-size:9.5px}.bm-tab th,.bm-tab td{padding:3px 5px}
    .bm-ativ{padding-left:18px!important;color:#444}
    .bm-valmes td{background:#eef4fb}
    .bm-desc-tot td{border-top:1px solid #c9d3e0}.bm-subl td{font-size:.92em;color:#333}.bm-subl td:first-child{padding-left:28px!important}
    tr.bm-fatura td{background:#dcf5e3;font-size:13px;color:#14532d}
    .bm-assin{display:grid;grid-template-columns:repeat(3,1fr);gap:34px;margin-top:46px}
    .bm-assin div{border-top:1px solid #1c1b18;padding-top:6px;text-align:center;font-size:10px;color:#444;display:flex;flex-direction:column;gap:2px}
    .bm-assin b{color:#1c1b18;font-size:11px}
  </style>`;
  const html = tplDocumento({ titulo: `Boletim de Medição · BM${p.n}`, subtitulo: `Empresa terceirizada: ${emp} · Contrato RÓTULA · período ${periodoStr}`,
    meta: `BM da empresa terceirizada ${emp} · ${situacao} · emitido em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, corpo, css, empresa: emp });
  // mesma visualização e mesmo PDF (Baixar PDF) dos demais relatórios
  reAbrirPrevia(html, `BM${p.n}-${emp}`, `Boletim de medição · BM${p.n} · ${emp} (empresa terceirizada)`);
}

function renderBM() {
  const emps = bmEmpresas();
  const box = $('#bmCorpo');
  if (!emps.length) {
    $('#segBmEmp').innerHTML = ''; $('#segBmSub').innerHTML = '';
    box.innerHTML = `<div class="bloco"><p class="vazio">O catálogo de atividades do BM ainda não foi carregado.</p>${(D.recursos || {}).online ? '' : '<button class="btn primario" data-bm-semear>Carregar catálogo inicial</button>'}</div>`;
    return;
  }
  if (!bmEmp || !emps.includes(bmEmp)) bmEmp = emps[0];
  $('#segBmEmp').innerHTML = emps.map(n => `<button data-bm-emp="${esc(n)}" class="${n === bmEmp ? 'ativa' : ''}">${esc(n)}</button>`).join('');
  const subsBm = subsVisiveis('bm', [['boletim', 'Boletim (BM)'], ['periodos', 'Períodos e deduções'], ['catalogo', 'Catálogo de atividades']]);
  if (!subsBm.some(([k]) => k === bmSub)) bmSub = subsBm[0][0];
  $('#segBmSub').innerHTML = subsBm
    .map(([k, r]) => `<button data-bm-sub="${k}" class="${k === bmSub ? 'ativa' : ''}">${r}</button>`).join('');
  ({ boletim: renderBMBoletim, periodos: renderBMPeriodos, catalogo: renderBMCatalogo })[bmSub](box);
}

function renderBMBoletim(box) {
  const emp = bmEmp, ps = bmPeriodos(emp);
  if (!ps.some(p => p.chave === bmPerSel)) bmPerSel = ps[ps.length - 1].chave;
  const p = ps.find(x => x.chave === bmPerSel), r = bmCalc(emp, p);
  const R = 'RÓTULA', tot = r.tot[R];
  const cc = corEmp(emp);
  const pc = v => nf(v * 100, 1) + '%';
  const idx = ps.findIndex(x => x.chave === p.chave);
  const podeFechar = p.cortado && !p.fechado && ps.slice(0, idx).every(x => x.fechado);
  const podeReabrir = p.fechado && !ps.some(x => x.fechado && x.n > p.n);
  const anteriores = ps.slice(0, idx).filter(x => x.fechado);

  // Calcular medição de cada atividade em cada BM
  const bmsAteMeusInclusos = ps.slice(0, idx + 1);
  const medicaoPorBm = new Map(); // {codigo}|{bm} -> realizado
  bmsAteMeusInclusos.forEach(pm => {
    const its = pm.fechado ? bmItens(emp, null, bmFechAtiv(emp, pm.n)) : bmItens(emp, pm.fim);
    its.forEach(it => {
      it.ats.forEach(x => {
        medicaoPorBm.set(`${x.a.codigo}|${pm.n}`, x.real);
      });
    });
  });

  let h = `<div class="barra-acoes"><label class="rot-sel">Medição <select id="selBmPer">${ps.map(x => `<option value="${x.chave}" ${x.chave === bmPerSel ? 'selected' : ''}>${esc(x.rot)}</option>`).join('')}</select></label>
    <span class="status-bm">${p.fechado ? `<span class="farol f-verde">FECHADO em ${fdA(p.fech.fechado_em)}</span>` : `<span class="farol f-amarelo">EM ABERTO</span>`}</span>
    <span class="nota">Período de ${p.ini === '0000-01-01' ? 'início da obra' : fdA(p.ini)} a ${fdA(p.fim)}. ${p.fechado ? 'Valores congelados no fechamento (já medido e pago).' : bmEhAvanco(emp) ? '<b>Fiscalização</b>: acumulado pelo avanço geral da obra (fórmula abaixo), menos o que já foi medido nos BMs anteriores.' : bmManual() ? '<b>BM manual</b>: abra o item e digite o acumulado de cada atividade (a produção lançada não entra na medição).' : 'Acumulado da produção lançada, menos o que já foi medido nos BMs anteriores.'} Descontos (equipamentos, combustível, alimentação): <b>${esc(bmJanelaTxt(p))}</b>.</span>
    <span class="acoes">${!p.cortado ? `<button class="btn" data-novo="bm_periodos" data-preset='${esc(JSON.stringify({ empresa: emp, bm: p.n, corte: p.fim }))}'>Definir corte do BM${p.n}</button>` : ''}${p.cortado && !p.fechado ? `<label class="edit-corte-inline">Corte <input type="date" value="${p.fim}" data-edit-corte="${parseInt(p.chave.slice(1))}" title="Editar data de corte do BM${p.n}"></label>` : ''}${podeFechar ? `<button class="btn primario" data-bm-fechar>Fechar BM${p.n}</button>` : ''}${p.fechado && D?.usuario?.perfil !== "leitura" && (D?.usuario?.papel !== "editor_sistema" || D.usuario.modulos_edicao?.includes("financeiro")) ? `<button class="btn" data-bm-competencia>Editar mês de referência</button>` : ""}${podeReabrir ? `<button class="btn" data-bm-reabrir>Reabrir BM${p.n}</button>` : ''}<button class="btn" data-bm-imprimir>⤓ Baixar BM${p.n}</button>${typeof reRedmineBotoes === 'function' ? reRedmineBotoes('rel_bm') : ''}</span></div>`;
  h += '<div class="tiles bm-contrato-total" data-bm-contrato-total>' + bmTile('Contrato total', rs2(tot.contrato), `${esc(emp)} · ${p.fechado ? 'contrato registrado no fechamento deste BM' : 'valor integral do contrato da empresa'}`, cc) + '</div>';
  h += bmResumoPeriodoHtml(emp, p, r, tot, cc) + '<details class="bloco bm-contrato"><summary><b>Contrato, acumulado e descontos do BM</b></summary><div class="tiles">' +
    bmTile('Contrato RÓTULA', rs(tot.contrato), `${esc(emp)} · medição só no contrato RÓTULA`, cc) +
    bmTile(p.fechado ? `Acumulado no BM${p.n}` : 'Acumulado da produção', rs(tot.acum), `<b>${pc(tot.pctAcum)}</b> do contrato`, 'var(--fg)') +
    bmTile('Já medido (BMs anteriores)', rs(tot.ant), anteriores.length ? anteriores.map(x => 'BM' + x.n).join(' + ') + ' · já pago' : 'nenhum BM anterior', 'var(--fg3)') +
    bmTile(`Medição do BM${p.n}`, rs(tot.per), `acumulado − já medido · ${pc(tot.pctPer)} do contrato`, 'var(--acento)') +
    bmTile('Saldo a medir', rs(Math.max(0, tot.contrato - tot.acum - bmTransfTotal(emp))), `contrato − medido acumulado${bmTransfTotal(emp) ? ' − ' + rs(bmTransfTotal(emp)) + ' transferido para outra empresa' : ''} · ${pc(tot.contrato ? Math.max(0, tot.contrato - tot.acum - bmTransfTotal(emp)) / tot.contrato : 0)} do contrato`, 'var(--fg)') +
    bmTile('Descontos', rs(r.ded.total[R]), `sinal ${rs(r.ded.sinalAuto)}${r.ded.manuais.length ? ' + ' + r.ded.manuais.length + ' lançamento(s)' : ''}${r.ded.equip + r.ded.comb ? ' + equipamentos' : ''}${r.ded.alim ? ' + alimentação' : ''}`, 'var(--vermelho)') +
    bmTile('Valor a faturar', rs(r.faturar[R]), 'medição − descontos', 'var(--verde)') + '</div></details>';

  const alertas = [];
  r.itens.filter(it => it.pesosAjustados).forEach(it => alertas.push(`Item ${it.item}: os pesos das atividades somam ${nf(it.somaPesos * 100, 1)}% (o sistema normaliza para 100%). Corrija no catálogo.`));
  r.itens.filter(it => it.excedeu).forEach(it => alertas.push(`Item ${it.item}: há atividade com realizado acima da quantidade contratada (limitado a 100% no cálculo).`));
  if (!p.cortado && p.ini === '0000-01-01') alertas.push('Nenhum BM anterior registrado para esta empresa: tudo o que foi produzido até a data aparece neste BM, sem descontar nada já medido. Se já houve medição paga, registre o corte do BM1 em "Períodos e deduções".' + (obraLegada() ? ' (EJ e CMM: o programa carrega o BM1 pago ao abrir).' : ''));
  if (Math.abs(tot.ajuste) > 0.5) {
    const its = r.itens.filter(it => Math.abs(it.pctAjuste) > 1e-9).map(it => it.item).join(', ');
    alertas.push(`A produção lançada até o corte do ${r.prev ? 'BM' + r.prev.n : 'BM anterior'} (${r.prev ? fdA(r.prev.fim) : ''}) difere do que foi medido nele em ${rs(tot.ajuste)} (itens ${its}). Essa diferença entra neste BM, porque a medição é o acumulado menos o que já foi medido.`);
  }
  if (bmEhAvanco(emp) && !p.fechado && tot.per < -0.5) {
    const its = r.itens.filter(it => it.pctPer < -1e-9).map(it => it.item).join(', ');
    alertas.push(`Fiscalização: o avanço lançado na obra está abaixo do que já foi medido nos BMs anteriores (itens ${its}), por isso a medição deste BM ficou negativa (${rs(tot.per)}). Confira se as montadoras lançaram toda a produção até ${fdA(p.fim)} em Lançamentos.`);
  }
  if (p.cortado && !p.fechado && !podeFechar) alertas.push(`Para fechar o BM${p.n}, feche antes os BMs anteriores.`);
  if (!p.fechado && p.regraMes) {
    // uso de equipamento e efetivo do período do BM que não cai na janela de descontos de NENHUM BM (mês sem BM de referência)
    const jan = ps.filter(x => x.dIni && !x.dVazio).map(x => [x.dIni, x.dFim]);
    const fora = d => d && d >= p.ini && d <= p.fim && !jan.some(([a, z]) => d >= a && d <= z);
    const usoFora = ratear(bmTab('usos').filter(u => fora(u.data))).filter(x => x.empAjust === emp);
    const vFora = soma0(usoFora, x => (x.custoR || 0) + (x.combR || 0)), aFora = (T.dp_efetivo || []).filter(x => fora(x.data) && normEmp(x.empresa) === normEmp(emp)).length;
    if (vFora > 0.005 || aFora) {
      const meses = [...new Set([...usoFora.map(x => x.data), ...(T.dp_efetivo || []).filter(x => fora(x.data) && normEmp(x.empresa) === normEmp(emp)).map(x => x.data)].map(d => d.slice(0, 7)))].sort().map(bmMesNome);
      alertas.push(`O período do BM${p.n} passa por mais de um mês, mas só ${bmMesNome(p.refMes)} entra nos descontos. ${meses.join(', ')} ainda não é mês de referência de nenhum BM (${rs2(vFora)} de equipamento/combustível${aFora ? ' e ' + aFora + ' dia(s) de efetivo' : ''} sem desconto). Cadastre um corte por mês em Períodos e deduções para cada mês ter o seu BM.`);
    }
  }
  if (alertas.length) h += `<div class="bloco"><div class="bloco-cab"><h2>Pontos de atenção</h2></div><ul class="alertas">${alertas.map(a => `<li><span class="farol f-amarelo">Atenção</span><span>${esc(a)}</span></li>`).join('')}</ul></div>`;

  if (bmEhAvanco(emp)) h += bmAvancoFormulaHtml(emp, p, r);
  h += `<div class="bloco"><div class="bloco-cab"><h2>Evolução da medição acumulada (RÓTULA)</h2></div><div class="grafico"><canvas id="gBM"></canvas></div></div>`;

  const colBms = bmsAteMeusInclusos.map(pm => `<th class="n">BM${pm.n}</th>`).join('');
  h += `<div class="bloco"><div class="bloco-cab"><h2>Medição por item e atividade</h2><span class="nota">Clique no item para ver as atividades.</span></div><div class="tabela-rolagem"><table class="tabela-bm"><thead><tr>
    <th>Item / atividade</th><th class="n">Contratado</th><th class="n">No período</th><th class="n">Acumulado</th><th class="n">Peso</th><th class="n" title="Valor total contratado (RÓTULA): do item e, por atividade, valor do item × peso">Valor total (R$)</th><th class="n" title="Valor total da atividade ÷ quantidade contratada">Valor unitário (R$)</th><th class="n">% já medido</th><th class="n">% período</th><th class="n">% acumulado</th><th class="n" title="Quanto já representa do valor total do contrato (igual à planilha de medição): % acumulado × valor ÷ contrato">% do contrato</th>
    <th class="n">Já medido (R$)</th><th class="n">Medição do período (R$)</th><th class="n">Acumulado (R$)</th><th class="n" title="Saldo a medir = valor total do contrato − medido acumulado">Saldo (R$)</th>${colBms}</tr></thead><tbody>`;
  r.itens.forEach(it => {
    const aberto = bmAbertos.has(it.item);
    h += `<tr class="linha-item" data-bm-item="${esc(it.item)}"><td><span class="seta">${aberto ? '▾' : '▸'}</span> <b>${esc(it.item)}</b> ${esc(cap(it.desc))}</td><td></td><td></td><td></td><td></td>
      <td class="n"><b>${rs2(it.valor[R])}</b></td><td></td>
      <td class="n">${pc(it.pctAnt)}</td><td class="n">${pc(it.pctPer)}</td><td class="n"><b>${pc(it.pct)}</b></td><td class="n"><b>${pc(tot.contrato ? it.pct * it.valor[R] / tot.contrato : 0)}</b></td>
      <td class="n">${rs(it.pctAnt * it.valor[R])}</td><td class="n">${rs(it.pctPer * it.valor[R])}</td><td class="n">${rs(it.pct * it.valor[R])}</td><td class="n"><b>${rs(Math.max(0, it.valor[R] - it.pct * it.valor[R] - bmTransfItem(emp, it.item)))}</b></td>${bmsAteMeusInclusos.map(pm => `<td></td>`).join('')}</tr>`;
    if (aberto) it.ats.forEach(x => {
      const colBmsAti = bmsAteMeusInclusos.map(pm => `<td class="n">${nf(medicaoPorBm.get(`${x.a.codigo}|${pm.n}`) || 0, 1)}</td>`).join('');
      const pr = bmPrecoAtividade(it, x.a, R);
      h += `<tr class="linha-ativ"><td class="sub-ativ">${esc(x.a.atividade)}</td><td class="n">${bmFmtQtdFinanceira(x.a, x.a.qtd, bmQtdContratadaUnd(x.a))}</td><td class="n">${bmFmtQtdFinanceira(x.a, x.real - x.realAnt, bmQtdProducaoBruta(x.a, p.ini, p.fim))}</td><td class="n">${bmManual() && !p.fechado && !document.body.classList.contains('somente-leitura') ? `<input type="number" step="any" min="0" style="width:90px;text-align:right" value="${x.real ? esc(String(+x.real.toFixed(4))) : ''}" placeholder="0" data-bm-manual="${esc(x.a.codigo)}" data-bm-n="${p.n}" title="BM manual: digite o acumulado executado até este BM e saia da célula"> ${esc(x.a.unidade || '')}` : bmFmtQtdFinanceira(x.a, x.real, bmManual() ? null : bmQtdProducaoBruta(x.a, '0000', p.fim))}</td>
        <td class="n">${pc((x.a.peso || 0) / it.somaPesos)}</td><td class="n">${rs2(pr.total)}</td><td class="n">${rs2(pr.unit)}</td><td colspan="2"></td><td class="n ${x.real > x.a.qtd ? 'valor-neg' : ''}">${pc(x.pct)}</td><td class="n">${pc(tot.contrato ? x.pct * pr.total / tot.contrato : 0)}</td><td colspan="3"></td><td class="n">${rs2(Math.max(0, pr.total - x.pct * pr.total - bmTransfAtiv(emp, x.a.codigo)))}${bmTransfAtiv(emp, x.a.codigo) ? '<div class="nota">saldo transferido</div>' : ''}</td>${colBmsAti}</tr>`;
    });
  });
  h += `</tbody><tfoot><tr><td><b>Total do contrato</b></td><td></td><td></td><td></td><td></td><td class="n"><b>${rs2(tot.contrato)}</b></td><td></td><td class="n">${pc(tot.ant / (tot.contrato || 1))}</td><td class="n">${pc(tot.pctPer)}</td><td class="n"><b>${pc(tot.pctAcum)}</b></td><td class="n"><b>${pc(tot.pctAcum)}</b></td>
    <td class="n">${rs(tot.ant)}</td><td class="n">${rs(tot.per)}</td><td class="n">${rs(tot.acum)}</td><td class="n"><b>${rs(Math.max(0, tot.contrato - tot.acum - bmTransfTotal(emp)))}</b></td></tr></tfoot></table></div></div>`;

  const dd = r.ded, med = tot.per;
  let linhasEquipamentos = "";
  if (typeof bmDescontoEquipLinhas === "function") {
    try { linhasEquipamentos = bmDescontoEquipLinhas(emp, p, dd); }
    catch (err) { console.error("Detalhamento de equipamentos no boletim", err); }
  }
  const linhaDesc = d => {
    const v = bmValorDeducao(d, med), pct = d.percentual != null && d.percentual !== '';
    return `<tr><td>(−) ${esc(cap(d.tipo || 'Outros'))}${d.descricao ? ': ' + esc(d.descricao.replace(/^\[planilha\]\s*/, '')) : ''} ${pct ? `<span class="nota">${nf(d.percentual, 1)}% do medido</span>` : ''}
      ${p.fechado ? '' : `<button class="link" data-editar-reg="bm_deducoes" data-linha="${d.linha}">Editar</button>`}</td><td class="n ${v < 0 ? 'valor-pos' : ''}">${rs(-v)}</td></tr>`;
  };
  h += `<div class="bloco"><div class="bloco-cab"><h2>Descontos e valor a faturar — BM${p.n}</h2>
      <div class="acoes"><button class="btn primario" data-novo="bm_deducoes" data-preset='${esc(JSON.stringify({ empresa: emp, bm: p.n, data: p.fim, contrato: R }))}'>+ Desconto</button></div></div>
    <p class="nota">O sinal de contrato entra automaticamente como ${nf(dd.sinalPercentual, 1)}% do valor medido neste BM; o % é editável na própria linha de sinal (e em Períodos e deduções) e fica registrado na lista de descontos do BM. Equipamento emprestado da Rótula, faturamento direto, diesel e medição antecipada podem continuar sendo lançados como descontos manuais. Lançamentos de "Uso de equipamentos", a locação mensal e a alimentação do efetivo (exceto GLOBO AÇOS) também entram sozinhos, <b>só do mês de referência do BM</b> (${esc(bmJanelaTxt(p))}): a produção pode passar do mês, os descontos não; o BM seguinte desconta o mês dele.</p>
    <div class="tabela-rolagem"><table><thead><tr><th>Descrição</th><th class="n">RÓTULA</th></tr></thead><tbody>
    <tr><td>Acumulado da produção${p.fechado ? '' : ' (até ' + fdA(p.fim) + ')'}</td><td class="n">${rs(tot.acum)}</td></tr>
    <tr><td>(−) Já medido em BMs anteriores${anteriores.length ? ' <span class="nota">' + anteriores.map(x => 'BM' + x.n).join(' + ') + '</span>' : ''}</td><td class="n">${rs(tot.ant)}</td></tr>
    <tr class="linha-total"><td><b>Medição do BM${p.n}</b></td><td class="n"><b>${rs(med)}</b></td></tr>` +
    (dd.sinalAuto || !p.fechado ? `<tr><td>(−) Sinal de contrato ${p.fechado ? `<b>${nf(dd.sinalPercentual, 1)}%</b>` : `<input type="number" class="sinal-cel" step="0.1" min="0" max="100" style="width:72px;text-align:right" value="${esc(String(dd.sinalPercentual))}" data-edit-sinal-bm="${p.n}" title="% de sinal de contrato deste BM: digite e saia da célula para gravar (vazio volta a repetir o do BM anterior)"${document.body.classList.contains('somente-leitura') ? ' disabled' : ''}> %`} <span class="nota">do valor medido no BM${p.sinalPropria ? '' : ' · repetido do BM anterior (padrão 10%)'}${p.fechado ? '' : ' · edite aqui ou em Períodos e deduções'}</span></td><td class="n">${rs(-dd.sinalAuto)}</td></tr>` : '') +
    (linhasEquipamentos || ((dd.equip - dd.mensalEquip > 0 ? `<tr><td>(−) Equipamentos <span class="nota">${dd.usos == null ? 'valor do fechamento' : dd.usos + ' lançamento(s) em Equipamentos, ' + bmJanelaTxt(p)}</span></td><td class="n">${rs(-(dd.equip - dd.mensalEquip))}</td></tr>` : '') +
    (dd.mensalEquip ? dd.eqMensList.map(e => `<tr><td>(−) ${esc(e.equipamento)} — locação mensal <span class="nota" title="Cada mês de locação é cobrado uma só vez, no BM que tem aquele mês como referência">${dd.mesesLoc}× ${rs2(e.valor)} · ${esc(bmMesNome(p.refMes))} · responsável ${esc(e.responsavel)}</span></td><td class="n">${rs(-(e.valor * dd.mesesLoc))}</td></tr>`).join('') : '') +
    (dd.comb ? `<tr><td>(−) Combustível <span class="nota">${nf(dd.litros, 1)} L</span></td><td class="n">${rs(-dd.comb)}</td></tr>` : '') +
      (dd.equip + dd.comb > 0 ? `<tr class="linha-total"><td><b>(−) Total de equipamentos e abastecimento</b></td><td class="n"><b>${rs(-(dd.equip + dd.comb))}</b></td></tr>` : ""))) +
    (dd.alim ? `<tr><td>(−) Alimentação <span class="nota">${dd.alimPessoas != null ? nf(dd.alimPessoas, 0) + ' pessoas·dia lançadas no efetivo (Gestão › Pessoal), ' + bmJanelaTxt(p) : 'valor do fechamento'} · seg a qui e sáb R$ 15,85 + R$ 6,65 · sex R$ 21,75 + R$ 6,65 por pessoa</span></td><td class="n">${rs(-dd.alim)}</td></tr>` : '') +
    (dd.almocoManual && dd.alim ? `<tr><td class="nota">Atenção: ${dd.almocoManual} desconto(s) manual(is) de almoço/alimentação neste BM <span class="nota">a alimentação já é descontada automaticamente pelo efetivo; exclua o lançamento manual para não descontar duas vezes</span></td><td class="n">—</td></tr>` : '') +
    (dd.usosIgnoradosLocacao ? `<tr><td class="nota">Uso de equipamento locado desconsiderado <span class="nota">${dd.usosIgnoradosLocacao} lançamento(s) de equipamento com locação mensal já descontada — só o uso diário dos demais equipamentos soma</span></td><td class="n">—</td></tr>` : '') +
    (dd.usosIgnoradosAbast ? `<tr><td class="nota">Abastecimento de SANY desconsiderado na medição <span class="nota">mantida apenas a diária/custo do equipamento</span></td><td class="n">—</td></tr>` : '') +
    (dd.sinalManualIgnorado ? `<tr><td class="nota">Sinal de contrato com valor fixo (sem %) ignorado para evitar duplicidade <span class="nota">o sistema já aplica ${nf(dd.sinalPercentual, 1)}% do medido; para mudar, edite o % na linha de sinal</span></td><td class="n">—</td></tr>` : '') +
    (dd.manuais.length ? dd.manuais.map(linhaDesc).join('') : (!dd.sinalAuto && !(dd.equip - dd.mensalEquip) && !dd.mensalEquip && !dd.comb && !dd.alim && !dd.sinalManualIgnorado ? '<tr><td class="vazio" colspan="2">Nenhum desconto lançado neste BM. Use "+ Desconto".</td></tr>' : '')) +
    `</tbody><tfoot><tr><td><b>Valor a faturar</b></td><td class="n"><b>${rs(r.faturar[R])}</b></td></tr></tfoot></table></div></div>`;
  box.innerHTML = h;
  box.querySelectorAll("tr.bm-subl > td:first-child").forEach(td => td.style.paddingLeft = "28px");
  box.querySelectorAll('[data-bm-manual]').forEach(inp => inp.addEventListener('change', async () => {
    try { await postar(API + 'bm/manual', { empresa: emp, codigo: inp.dataset.bmManual, bm: Number(inp.dataset.bmN), acumulado: inp.value.replace(',', '.') }); await carregar(); toast('Avanço do BM gravado'); }
    catch (err) { toast(err.message, true); }
  }));

  const ev = bmEvolucao(emp);
  if (ev.length) trocarGrafico('gBM', {
    type: 'line',
    data: { labels: ev.map(x => fd(x.dia)), datasets: [
      { label: 'RÓTULA', data: ev.map(x => +x['RÓTULA'].toFixed(2)), borderColor: corEmpHex(emp), backgroundColor: corEmpHex(emp), tension: .25, pointRadius: 2 }] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${rs(x.raw)}` } } },
      scales: eixos({ ticks: { color: cor('--fg2'), callback: v => rs2(v) } }) },
  });
}

function renderBMPeriodos(box) {
  const emp = bmEmp;
  setTimeout(() => {
    const bt = box.querySelector('[data-bm-transf]'); if (bt) bt.onclick = () => bmTransfAbrir(emp);
    box.querySelectorAll('[data-bm-transf-editar]').forEach(b => b.onclick = () => bmTransfEditar(+b.dataset.bmTransfEditar));
    box.querySelectorAll('[data-bm-transf-ver]').forEach(tr => { tr.onclick = ev => { if (ev.target.closest('button')) return; bmTransfVer(+tr.dataset.bmTransfVer); }; });
  });
  setTimeout(() => { const b = box.querySelector('[data-bm-zerar]'); if (b) b.onclick = async () => {
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = `Confirmar: apagar todos os BMs da ${emp}`; b.classList.add('perigo'); return; }
    try { await postar(API + 'bm/zerar', { empresa: emp }); await carregar(); toast(`BMs da ${emp} zerados: BM1 em aberto`); } catch (err) { toast(err.message, true); }
  }; });
  const ps = bmTab('bm_periodos').filter(p => p.empresa === emp).sort((a, b) => String(a.corte).localeCompare(String(b.corte)));
  const ds = bmTab('bm_deducoes').filter(d => d.empresa === emp).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  box.innerHTML = `<div class="grade-2">
    <div class="bloco"><div class="bloco-cab"><h2>Períodos de medição (BM)</h2><span class="acoes">${D?.usuario?.perfil === 'admin' || D?.usuario?.admin_obra ? `<button class="btn" data-bm-zerar>Recomeçar no BM1</button>` : ''}<button class="btn primario" data-novo="bm_periodos">+ Período</button></span></div>
      <p class="nota">O período de cada BM vai do dia seguinte ao corte anterior até a data de corte. O que for lançado depois do último corte fica no BM em aberto. <b>Mês de referência:</b> equipamentos, combustível, locação mensal, alimentação e descontos sem nº de BM contam só do dia 01 ao último dia do mês de referência do BM (ex.: BM de 06/11 a 05/12 = novembro), mesmo que o corte passe para o mês seguinte. <b>% sinal de contrato:</b> digite na coluna de cada BM (ou direto na linha de sinal do Boletim); o Boletim desconta esse % do valor medido automaticamente e a linha "Sinal de contrato" aparece em Descontos dos BMs. Célula vazia repete o % do BM anterior (padrão 10%); BM fechado trava o %.</p>
      <div class="tabela-rolagem"><table><thead><tr><th>BM</th><th>Data de corte</th><th class="n" title="Desconto de sinal de contrato = este % × valor medido no BM. Vazio = repete o do BM anterior (padrão 10%).">% sinal de contrato</th><th>Situação</th><th title="Mês cujos dias 01 a último dia entram nos descontos de equipamentos, combustível e alimentação deste BM">Mês de referência dos descontos</th><th>Observação</th><th></th></tr></thead><tbody>` +
    (ps.length ? ps.map(p => { const pp = bmPeriodos(emp).find(x => x.linha === p.linha); const f = bmFech(emp, pp ? pp.n : p.bm); const own = p.sinal_perc != null && p.sinal_perc !== ''; return `<tr><td><b>BM${pp ? pp.n : (p.bm ?? '')}</b></td><td>${fdA(p.corte)}</td><td class="n">${f ? `${nf(pp ? pp.sinalPerc : 10, 1)}%` : `<input type="number" class="sinal-cel" step="0.1" min="0" max="100" style="width:76px;text-align:right" value="${pp && pp.sinalPropria ? esc(String(pp.sinalPerc)) : ''}" placeholder="${nf(pp ? pp.sinalPerc : 10, 1)}" data-edit-sinal-bm="${pp ? pp.n : p.bm}"> %`}</td><td>${f ? `<span class="farol f-verde">Fechado ${fdA(f.fechado_em)}</span>` : '<span class="farol f-amarelo">Em aberto</span>'}</td><td class="sub">${pp ? esc(bmJanelaTxt(pp)) : '—'}</td><td class="sub">${esc(p.obs || '')}</td><td>${f ? '<span class="nota">reabra para editar</span>' : `<button class="link" data-editar-reg="bm_periodos" data-linha="${p.linha}">Editar</button>`}</td></tr>`; }).join('')
      : '<tr><td colspan="7" class="vazio">Nenhum corte cadastrado. Ex.: BM1 da EJ em 03/09/2026.</td></tr>') +
    `</tbody></table></div></div>
    <div class="bloco"><div class="bloco-cab"><h2>Descontos e aditivos</h2><span class="acoes">${D?.usuario?.perfil === 'admin' || D?.usuario?.admin_obra ? `<button class="btn" data-bm-transf>Transferir saldo para outra empresa</button>` : ''}<button class="btn primario" data-novo="bm_deducoes">+ Desconto</button></span></div>
      <p class="nota">Equipamento emprestado, faturamento direto, diesel, sinal de contrato (% do medido), medição antecipada, almoço... Valor negativo é crédito. Equipamentos lançados em Equipamentos entram sozinhos. <b>Aditivo</b> (transferência de saldo) é só registro: não desconta do BM; clique na linha para ver os detalhes. Em Ajustar, escolha saldo entre empresas ou crédito/desconto no BM.</p>
      <div class="tabela-rolagem"><table><thead><tr><th>Data</th><th>BM</th><th>Tipo</th><th>Descrição</th><th class="n">Valor / %</th><th></th></tr></thead><tbody>` +
    (ds.length ? ds.map(d => { const tn = ganNorm(d.tipo) === 'ADITIVO' && (String(d.descricao || '').match(/Transfer[eê]ncia nº (\d+)/) || [])[1]; return `<tr${tn ? ` data-bm-transf-ver="${tn}" style="cursor:pointer" title="Clique para ver o que foi transferido e os valores"` : ''}><td>${fdA(d.data)}</td><td>${d.bm != null ? 'BM' + d.bm : '—'}</td><td>${tn ? '<span class="farol f-verde">Aditivo</span>' : esc(cap(d.tipo || ''))}</td><td>${esc((d.descricao || '').replace(/^\[planilha\]\s*/, ''))}${tn ? ' <span class="link">ver detalhes</span>' : ''}</td><td class="n">${d.percentual != null ? nf(d.percentual, 1) + '%' : rs(d.valor)}</td>
      <td>${tn ? (D?.usuario?.perfil === 'admin' || D?.usuario?.admin_obra ? `<button class="link" data-bm-transf-editar="${tn}">Ajustar</button>` : '') : `<button class="link" data-editar-reg="bm_deducoes" data-linha="${d.linha}">Editar</button>`}</td></tr>`; }).join('')
      : '<tr><td colspan="6" class="vazio">Nenhum desconto lançado.</td></tr>') + `</tbody></table></div></div></div>`;
}

// ---- Transferência de saldo entre empresas (Períodos e deduções) ----
// Atividade igual na que recebe (mesmo código sem o prefixo e mesma unidade) = SOMADA; sem ela = atividade NOVA com o mesmo código.
function bmTransfDestino(l, r) {
  if (l.modo === 'somada') return `<span class="farol f-verde">SOMADA</span> <span class="nota">${esc(l.codigo_para)}${l.qtd_para_antes != null && l.qtd_para_antes !== '' ? ` · ${nf(+l.qtd_para_antes, 2)} → ${nf(+l.qtd_para_antes + +l.saldo, 2)} ${esc(l.unidade || '')}` : ''}</span>`;
  if (l.modo === 'nova') return `<span class="farol f-amarelo">NOVA</span>${l.execucao ? ' <span class="farol f-azul" title="Atividade de execução: lançada pela empresa, separada da fiscalização">EXECUÇÃO</span>' : ''} <span class="nota">${esc(l.codigo_para)}${l.item_para ? ' · item ' + esc(l.item_para) : ''}</span>`;
  return `<span class="nota">${esc(l.codigo_para || '—')}${r.item_para ? ' · item ' + esc(r.item_para) : ''}</span>`;   // transferência antiga (item ADT)
}
function bmTransfTabela(r, comCedente = true) {
  const un = l => esc(l.unidade || '');
  const linhas = r.linhas.map(l => `<tr><td class="nota" style="white-space:nowrap">${esc(l.codigo_de)}</td><td>${esc(l.atividade)}<div class="nota">${esc(l.item)} ${esc(cap(l.item_desc || ''))}</div></td><td class="n">${nf(l.qtd, 2)} ${un(l)}</td><td class="n">${nf(l.realizado, 2)}${l.ja_transferido ? `<div class="nota">já transferido antes: ${nf(l.ja_transferido, 2)}</div>` : ''}</td><td class="n"><b>${nf(l.saldo, 2)} ${un(l)}</b>${l.disponivel != null && l.disponivel - l.saldo > 1e-6 ? `<div class="nota">de ${nf(l.disponivel, 2)} disponível</div>` : ''}</td>
    ${comCedente ? `<td class="n">${rs2(l.unit_de)}</td><td class="n">${rs2(l.valor_de)}</td>` : ''}<td class="n">${rs2(l.unit_para)}${l.preco_de_cedente ? '<div class="nota">sem atividade igual: preço da cedente</div>' : ''}</td><td class="n"><b>${rs2(l.valor_para)}</b></td><td style="white-space:nowrap">${bmTransfDestino(l, r)}</td></tr>`).join('');
  return `<div class="tabela-rolagem" style="max-height:55vh"><table data-sem-ferramentas><thead><tr><th>Código</th><th>Atividade</th><th class="n">Contratado</th><th class="n">Realizado até o BM${r.bm}</th><th class="n">Quantidade transferida</th>${comCedente ? `<th class="n">Preço ${esc(r.de)}</th><th class="n">Valor ${esc(r.de)}</th>` : ''}<th class="n">Preço ${esc(r.para)}</th><th class="n">Valor ${esc(r.para)}</th><th>Na ${esc(r.para)}</th></tr></thead>
    <tbody>${linhas || '<tr><td colspan="10" class="vazio">Nenhuma atividade com saldo.</td></tr>'}</tbody>
    <tfoot><tr><th colspan="5">Total (${r.linhas.length} atividade(s))</th>${comCedente ? `<th></th><th class="n">${rs2(r.total_de)}</th>` : ''}<th></th><th class="n">${rs2(r.total_para)}</th><th></th></tr></tfoot></table></div>`;
}
// Prévia selecionável: marcar atividades (ou todas) e a quantidade de cada uma (padrão = todo o saldo disponível).
function bmTransfSelHtml(r) {
  const un = l => esc(l.unidade || '');
  const linhas = r.linhas.map((l, i) => `<tr data-bt-lin="${i}"><td><input type="checkbox" data-bt-chk checked aria-label="Transferir ${esc(l.codigo_de)}"></td><td class="nota" style="white-space:nowrap">${esc(l.codigo_de)}</td><td>${esc(l.atividade)}<div class="nota">${esc(l.item)} ${esc(cap(l.item_desc || ''))}</div></td><td class="n">${nf(l.qtd, 2)} ${un(l)}</td><td class="n">${nf(l.realizado, 2)}${l.ja_transferido ? `<div class="nota">já transferido: ${nf(l.ja_transferido, 2)}</div>` : ''}</td><td class="n"><b>${nf(l.disponivel, 2)}</b> ${un(l)}</td>
    <td class="n" style="white-space:nowrap"><input type="number" data-bt-qtd min="0" max="${l.disponivel}" step="any" value="${l.disponivel}" style="width:7.5em;text-align:right"> ${un(l)}</td>
    <td class="n">${rs2(l.unit_de)}</td><td class="n" data-bt-vde></td><td class="n">${rs2(l.unit_para)}${l.preco_de_cedente ? '<div class="nota">sem atividade igual: preço da cedente</div>' : ''}</td><td class="n"><b data-bt-vpara></b></td><td style="white-space:nowrap">${bmTransfDestino(l, r)}</td></tr>`).join('');
  return `<div class="bm-transf-sel"><button type="button" class="btn" data-bt-todas>Selecionar todas</button><button type="button" class="btn" data-bt-nenhuma>Limpar seleção</button><button type="button" class="btn" data-bt-restante>Quantidade = todo o saldo</button><span data-bt-resumo class="nota"></span></div>
    <div class="tabela-rolagem" style="max-height:52vh"><table data-sem-ferramentas><thead><tr><th><input type="checkbox" data-bt-chk-todas checked aria-label="Selecionar todas"></th><th>Código</th><th>Atividade</th><th class="n">Contratado</th><th class="n">Realizado até o BM${r.bm}</th><th class="n">Saldo disponível</th><th class="n">Quantidade a transferir</th><th class="n">Preço ${esc(r.de)}</th><th class="n">Valor ${esc(r.de)}</th><th class="n">Preço ${esc(r.para)}</th><th class="n">Valor ${esc(r.para)}</th><th>Na ${esc(r.para)}</th></tr></thead>
    <tbody>${linhas}</tbody><tfoot><tr><th colspan="8" data-bt-tot-rot>Total</th><th class="n" data-bt-tot-de></th><th></th><th class="n" data-bt-tot-para></th><th></th></tr></tfoot></table></div>`;
}
function bmTransfDialogo(html) {
  const dlg = document.createElement('dialog'); dlg.className = 'bm-copiar bm-transf-dlg'; dlg.innerHTML = html; document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove()); dlg.showModal(); return dlg;
}
function bmTransfAbrir(de) {
  const outras = (M.empresas || []).map(e => e.nome).filter(n => n !== de && !empInativa(n));
  const dlg = bmTransfDialogo(`<form method="dialog"><h2>Transferir saldo da ${esc(de)} para outra empresa</h2>
    <p class="nota">Escolha as atividades e a quantidade de cada uma (o padrão é todo o saldo: contratado − realizado no fechamento do último BM − o que já foi transferido antes). Na empresa escolhida, a <b>atividade igual</b> (mesmo código, ex.: 3.1.1-01, e mesma unidade) recebe a quantidade e o valor <b>somados</b>, no <b>preço unitário dela</b>; a atividade que ela não tem entra como <b>atividade nova</b> com o mesmo código (preço da ${esc(de)}). Na ${esc(de)}, a quantidade e o valor transferidos saem do catálogo; os BMs já fechados não mudam. Fica registrado em Descontos e aditivos das duas empresas.</p>
    <label class="rot-sel">Empresa que recebe <select data-bt-para>${outras.map(n => `<option>${esc(n)}</option>`).join('')}</select></label>
    <div data-bt-prev><p class="vazio">Calculando…</p></div>
    <div class="acoes"><button type="button" class="btn" data-bt-cancelar>Cancelar</button><button type="button" class="btn primario" data-bt-ok disabled>Transferir</button></div></form>`);
  let ultimo = null;
  const ok = dlg.querySelector('[data-bt-ok]');
  const selecao = () => [...dlg.querySelectorAll('[data-bt-lin]')].map(tr => {
    const l = ultimo.linhas[+tr.dataset.btLin], inp = tr.querySelector('[data-bt-qtd]'), v = Number(String(inp.value).replace(',', '.'));
    return { l, tr, inp, marcado: tr.querySelector('[data-bt-chk]').checked, qtd: isFinite(v) ? v : NaN };
  });
  const recalc = () => {
    let tDe = 0, tPara = 0, n = 0, erro = '';
    for (const s of selecao()) {
      const q = s.marcado ? s.qtd : 0, inval = s.marcado && (!(q > 0) || q > s.l.disponivel + 1e-6);
      s.inp.disabled = !s.marcado; s.inp.classList.toggle('tem-erro', inval); s.tr.style.opacity = s.marcado ? '' : '.45';
      if (inval) erro = `${s.l.codigo_de}: informe uma quantidade maior que 0 e até ${nf(s.l.disponivel, 2)}.`;
      const vde = s.marcado && !inval ? Math.round(q * s.l.unit_de * 100) / 100 : 0, vpara = s.marcado && !inval ? Math.round(q * s.l.unit_para * 100) / 100 : 0;
      s.tr.querySelector('[data-bt-vde]').textContent = s.marcado ? rs2(vde) : '—'; s.tr.querySelector('[data-bt-vpara]').textContent = s.marcado ? rs2(vpara) : '—';
      if (s.marcado && !inval) { tDe += vde; tPara += vpara; n++; }
    }
    dlg.querySelector('[data-bt-tot-rot]').textContent = `Total selecionado (${n} de ${ultimo.linhas.length} atividade(s))`;
    dlg.querySelector('[data-bt-tot-de]').textContent = rs2(tDe); dlg.querySelector('[data-bt-tot-para]').textContent = rs2(tPara);
    dlg.querySelector('[data-bt-resumo]').innerHTML = erro ? `<span class="valor-neg">${esc(erro)}</span>` : `${n} atividade(s) · ${esc(de)} cede ${rs2(tDe)} · ${esc(ultimo.para)} recebe ${rs2(tPara)}`;
    const todas = dlg.querySelector('[data-bt-chk-todas]'), marc = selecao().filter(s => s.marcado).length;
    todas.checked = marc === ultimo.linhas.length; todas.indeterminate = marc > 0 && marc < ultimo.linhas.length;
    ok.disabled = !n || !!erro; ok.dataset.conf = ''; ok.textContent = 'Transferir'; ok._tot = tPara;
  };
  const prev = async () => {
    const para = dlg.querySelector('[data-bt-para]').value, alvo = dlg.querySelector('[data-bt-prev]');
    ok.disabled = true; alvo.innerHTML = '<p class="vazio">Calculando…</p>';
    try {
      ultimo = await postar(API + 'bm/transferir', { de, para, simular: true });
      if (!ultimo.linhas.length) { alvo.innerHTML = `<p class="vazio">A ${esc(de)} não tem saldo para transferir depois do BM${ultimo.bm}.</p>`; return; }
      alvo.innerHTML = `<p><b>Após o BM${ultimo.bm} da ${esc(de)}:</b> ${ultimo.linhas.length} atividade(s) com saldo · todo o saldo = ${rs2(ultimo.total_de)} a preço da ${esc(de)} · ${rs2(ultimo.total_para)} a preço da ${esc(para)}</p>${bmEhAvanco(para) ? `<p class="aviso">A ${esc(para)} é medida pelo avanço da obra (fiscalização) e numera os itens de outro jeito: as atividades entram como <b>EXECUÇÃO</b> (lançadas por ela) no item dela ligado ao mesmo item da obra, a preço da ${esc(de)}, sem somar à fiscalização. Depois de transferir, ajuste quantidade e valores em Catálogo › Transferências de saldo.</p>` : ''}` + bmTransfSelHtml(ultimo);
      const marcarTodas = v => { dlg.querySelectorAll('[data-bt-chk]').forEach(c => { c.checked = v; }); recalc(); };
      alvo.querySelector('[data-bt-chk-todas]').onchange = ev => marcarTodas(ev.target.checked);
      alvo.querySelector('[data-bt-todas]').onclick = () => marcarTodas(true);
      alvo.querySelector('[data-bt-nenhuma]').onclick = () => marcarTodas(false);
      alvo.querySelector('[data-bt-restante]').onclick = () => { selecao().forEach(s => { s.inp.value = s.l.disponivel; }); recalc(); };
      alvo.querySelectorAll('[data-bt-chk], [data-bt-qtd]').forEach(e => { e.oninput = recalc; e.onchange = recalc; });
      recalc();
    } catch (err) { alvo.innerHTML = `<p class="aviso">${esc(err.message)}</p>`; }
  };
  dlg.querySelector('[data-bt-para]').onchange = prev;
  dlg.querySelector('[data-bt-cancelar]').onclick = () => dlg.close();
  ok.onclick = async () => {
    const linhas = selecao().filter(s => s.marcado).map(s => ({ codigo: s.l.codigo_de, qtd: s.qtd }));
    if (!linhas.length) return;
    if (ok.dataset.conf !== '1') { ok.dataset.conf = '1'; ok.textContent = `Confirmar: transferir ${linhas.length} atividade(s) · ${rs2(ok._tot)} para a ${ultimo.para}`; return; }
    try { const r = await postar(API + 'bm/transferir', { de, para: ultimo.para, linhas }); dlg.close(); await carregar(); toast(`Saldo da ${r.de} transferido para a ${r.para}: ${r.somadas} atividade(s) somada(s) e ${r.novas} nova(s) · ${rs2(r.total_para)}`); }
    catch (err) { toast(err.message, true); }
  };
  prev();
}
function bmTransfVer(id) {
  const r = bmTransfs().find(t => t.id === id);
  if (!r) return toast('Transferência não encontrada (recarregue a página).', true);
  const nSom = r.linhas.filter(l => l.modo === 'somada').length, nNov = r.linhas.filter(l => l.modo === 'nova').length;
  const dlg = bmTransfDialogo(`<form method="dialog"><h2>Aditivo — transferência nº ${r.id}</h2>
    <p>Saldo da <b>${esc(r.de)}</b> após o <b>BM${r.bm}</b> passado para a <b>${esc(r.para)}</b> em ${fdA(r.data)}${r.por ? ' por ' + esc(r.por) : ''}.${r.ajustado ? ` Na ${esc(r.para)}: <b>${nSom}</b> atividade(s) somada(s) às que ela já tinha e <b>${nNov}</b> atividade(s) nova(s); na ${esc(r.de)} a quantidade e o valor saíram do catálogo.${r.corrigida_em ? ` <span class="nota">(Refeita em ${fdA(String(r.corrigida_em).slice(0, 10))}: antes tinha ido para o item separado ${esc(r.item_antigo || 'ADT')}.)</span>` : ''}` : ` Item do aditivo na ${esc(r.para)}: <b>${esc(r.item_para || '')}</b>.`}</p>
    <div class="tiles">${bmTile('Atividades transferidas', nf(r.linhas.length, 0), r.ajustado ? `${nSom} somada(s) · ${nNov} nova(s)` : 'saldo depois do fechamento do BM' + r.bm, 'var(--acento)')}${bmTile(`Valor cedido pela ${r.de}`, rs2(r.total_de), `quantidade transferida a preço da ${r.de}`, 'var(--vermelho)')}${bmTile(`Recebido pela ${r.para}`, rs2(r.total_para), r.ajustado ? `somado no catálogo · preço da ${r.para}` : `item ${r.item_para || ''} · preço da ${r.para}`, 'var(--verde)')}${bmTile('Diferença de preço', rs2(r.total_para - r.total_de), `${r.para} − ${r.de}`, 'var(--fg3)')}</div>
    ${bmTransfTabela(r)}
    ${(r.alteracoes || []).length ? `<details><summary>Histórico de ajustes (${r.alteracoes.length})</summary>${r.alteracoes.map(h => `<p><b>${esc(h.modo === 'catalogo' ? 'Saldo entre empresas' : 'Crédito/desconto no BM')}</b> · ${esc(h.em || '')} · ${esc(h.por || '')}<br>${esc(h.motivo || '')}${h.modo === 'financeiro' ? `<br>${esc(h.empresa)} · BM${esc(String(h.bm))} · ${rs2(h.valor)}` : ''}</p>`).join('')}</details>` : ''}
    <div class="acoes">${bmTransfPodeAjustar(r) ? '<button type="button" class="btn" data-bt-ajustar>Ajustar quantidade e valores</button>' : ''}<button type="button" class="btn primario" data-bt-fechar>Fechar</button></div></form>`);
  dlg.querySelector('[data-bt-fechar]').onclick = () => dlg.close();
  const aj = dlg.querySelector('[data-bt-ajustar]'); if (aj) aj.onclick = () => { dlg.close(); bmTransfEditar(r.id); };
}
const bmTransfPodeAjustar = r => !!r && !!r.ajustado && (D?.usuario?.perfil === 'admin' || !!D?.usuario?.admin_obra);
// Catálogo: transferências de saldo em que a empresa cedeu ou recebeu atividades, com Ver e Ajustar (quantidade e valores).
function bmTransfCatalogoHtml(emp) {
  const ts = bmTransfs().filter(t => t.de === emp || t.para === emp);
  if (!ts.length) return '';
  return `<div class="bloco"><div class="bloco-cab"><h2>Transferências de saldo — ${esc(emp)}</h2></div>
    <p class="nota">Atividades que a ${esc(emp)} cedeu ou recebeu de outra empresa. <b>Ajustar quantidade e valores</b> muda o que foi transferido nos catálogos das duas empresas (os BMs fechados não mudam) e fica no histórico da transferência.</p>
    <div class="tabela-rolagem"><table data-sem-ferramentas><thead><tr><th>Nº</th><th>Data</th><th>De → para</th><th>Atividades (na empresa que recebe)</th><th class="n">Valor cedido</th><th class="n">Valor recebido</th><th></th></tr></thead><tbody>
    ${ts.map(t => `<tr><td>${esc(String(t.id))}</td><td>${fdA(t.data)}</td><td>${esc(t.de)} → ${esc(t.para)}${(t.alteracoes || []).length ? `<div class="nota">ajustada ${t.alteracoes.length}×</div>` : ''}</td>
      <td>${(t.linhas || []).map(l => `<div><span class="nota">${esc(l.codigo_para || l.codigo_de)}</span> ${esc(l.atividade_para || l.atividade)} · ${nf(+l.saldo || 0, 2)} ${esc(l.unidade || '')}</div>`).join('')}</td>
      <td class="n">${rs2(t.total_de)}</td><td class="n">${rs2(t.total_para)}</td>
      <td style="white-space:nowrap"><button class="link" data-bm-transf-ver="${t.id}">Ver</button>${bmTransfPodeAjustar(t) ? ` · <button class="link" data-bm-transf-editar="${t.id}">Ajustar quantidade e valores</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}


function bmTransfEditar(id, modo = 'catalogo') {
  const r = bmTransfs().find(t => +t.id === +id);
  if (!r) return toast('Transferência não encontrada. Recarregue a tela.', true);
  const emp = [r.de, r.para].includes(bmEmp) ? bmEmp : r.para;
  const num = v => Number.isFinite(+v) ? +v : 0;
  const token = window.crypto?.randomUUID ? window.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const dlg = bmTransfDialogo(`<form><h2>Ajustar transferência nº ${esc(String(r.id))}</h2>
    <div class="acoes"><button type="button" class="btn ${modo === 'catalogo' ? 'primario' : ''}" data-te-modo="catalogo">Saldo entre empresas</button><button type="button" class="btn ${modo === 'financeiro' ? 'primario' : ''}" data-te-modo="financeiro">Crédito ou desconto no BM</button></div>
    ${modo === 'catalogo' ? `<p class="nota">Altera a quantidade e os valores dos catálogos da ${esc(r.de)} e da ${esc(r.para)}. Os BMs fechados permanecem registrados. Não gera crédito ou desconto no BM.</p>
      <label>Como ajustar <select data-te-op><option value="definir">Definir valores finais</option><option value="adicionar">Adicionar ao transferido</option><option value="deduzir">Deduzir do transferido</option></select></label>
      <div class="tabela-rolagem" style="max-height:48vh"><table data-sem-ferramentas><thead><tr><th>Atividade</th><th>Quantidade</th><th>Valor cedido (R$) · ${esc(r.de)}</th><th>Valor recebido (R$) · ${esc(r.para)}</th><th>Após o ajuste</th></tr></thead><tbody>
      ${r.linhas.map((l, i) => `<tr data-te-linha="${i}"><td><b>${esc(l.codigo_de)}</b>${l.codigo_para ? ` <span class="nota">→ ${esc(l.codigo_para)}</span>` : ''}<br>${esc(l.atividade)}<div class="nota">Atual: ${nf(l.saldo, 4)} ${esc(l.unidade || '')} · ${rs2(l.valor_de)} / ${rs2(l.valor_para)}</div></td><td><input aria-label="Quantidade ${esc(l.codigo_de)}" type="number" min="0" step="0.0001" data-te-q value="${num(l.saldo)}" style="width:100px"> ${esc(l.unidade || '')}</td><td><input aria-label="Valor cedido ${esc(l.codigo_de)}" type="number" min="0" step="0.01" data-te-de value="${num(l.valor_de)}" style="width:120px"></td><td><input aria-label="Valor recebido ${esc(l.codigo_de)}" type="number" min="0" step="0.01" data-te-para value="${num(l.valor_para)}" style="width:120px"></td><td data-te-prev></td></tr>`).join('')}</tbody></table></div>`
      : `<p class="nota">Lança um ajuste financeiro separado em Descontos e aditivos. Crédito aumenta o valor a faturar; desconto reduz. Não altera a quantidade nem o valor transferidos nos catálogos.</p>
      <div class="grade-2"><label>Empresa<select data-te-empresa>${[r.de, r.para].map(e => `<option${e === emp ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select></label><label>BM em aberto<select data-te-bm></select></label>
      <label>Operação<select data-te-finop><option value="desconto">Deduzir — desconto no BM</option><option value="credito">Adicionar — crédito no BM</option></select></label><label>Quantidade<input type="number" min="0.0001" step="0.0001" value="1" data-te-quantidade required></label><label>Valor unitário (R$)<input type="number" min="0.000001" step="0.000001" data-te-unitario required></label></div>`}
    <label>Motivo do ajuste<textarea data-te-motivo required maxlength="500" rows="2"></textarea></label>
    <p data-te-resumo role="status"></p>
    <div class="acoes"><button type="button" class="btn" data-te-cancelar>Cancelar</button><button type="submit" class="btn primario" data-te-salvar>Conferir ajuste</button></div>
    <p class="nota">Fechar ou cancelar sem salvar mantém a transferência atual.</p></form>`);
  const form = dlg.querySelector('form'), salvar = dlg.querySelector('[data-te-salvar]'), resumo = dlg.querySelector('[data-te-resumo]');
  let confirmado = false, enviando = false, payload = null;
  dlg.querySelector('[data-te-cancelar]').onclick = () => dlg.close();
  dlg.querySelectorAll('[data-te-modo]').forEach(b => b.onclick = () => { dlg.close(); bmTransfEditar(id, b.dataset.teModo); });
  const numero = (tr, sel) => { const e = tr.querySelector(sel); return e.value.trim() === '' ? NaN : Number(e.value); };
  const opcoesBM = () => {
    const empresa = dlg.querySelector('[data-te-empresa]').value;
    const lista = bmPeriodos(empresa).filter(p => !p.fechado).map(p => +p.n);
    const proximo = Math.max(0, ...bmTab('bm_fechamentos').filter(f => f.empresa === empresa).map(f => +f.bm)) + 1;
    if (!lista.includes(proximo)) lista.push(proximo);
    dlg.querySelector('[data-te-bm]').innerHTML = [...new Set(lista)].sort((a, b) => a - b).map(n => `<option value="${n}">BM${n} — em aberto</option>`).join('');
  };
  if (modo === 'financeiro') { opcoesBM(); dlg.querySelector('[data-te-empresa]').onchange = () => { opcoesBM(); recalcular(); }; }
  const recalcular = () => {
    confirmado = false; salvar.textContent = 'Conferir ajuste'; let erro = '', mudou = modo === 'financeiro';
    payload = { id: r.id, modo, versao: r.edicao_versao || 0, token, motivo: dlg.querySelector('[data-te-motivo]').value.trim() };
    if (modo === 'catalogo') {
      const op = dlg.querySelector('[data-te-op]').value;
      let td = 0, tp = 0;
      payload.linhas = [...dlg.querySelectorAll('[data-te-linha]')].map(tr => {
        const l = r.linhas[+tr.dataset.teLinha], q = numero(tr, '[data-te-q]'), de = numero(tr, '[data-te-de]'), para = numero(tr, '[data-te-para]');
        const final = (atual, v) => op === 'definir' ? v : op === 'adicionar' ? num(atual) + v : num(atual) - v;
        const row = { codigo: l.codigo_de, qtd: Math.round(final(l.saldo, q) * 1e4) / 1e4, valor_de: Math.round(final(l.valor_de, de) * 100) / 100, valor_para: Math.round(final(l.valor_para, para) * 100) / 100 };
        const inval = [q, de, para, row.qtd, row.valor_de, row.valor_para].some(v => !Number.isFinite(v) || v < 0) || (row.qtd === 0 && (row.valor_de !== 0 || row.valor_para !== 0));
        if (inval) erro = 'Confira os campos: não podem ficar vazios ou negativos. Quantidade zero exige valores zero.';
        tr.querySelector('[data-te-prev]').textContent = inval ? 'Confira os valores' : `${nf(row.qtd, 4)} ${l.unidade || ''} · ${rs2(row.valor_de)} / ${rs2(row.valor_para)}`;
        mudou ||= row.qtd !== num(l.saldo) || row.valor_de !== num(l.valor_de) || row.valor_para !== num(l.valor_para);
        td += row.valor_de; tp += row.valor_para; return row;
      });
      resumo.textContent = erro || `Após o ajuste: ${r.de} cede ${rs2(td)}; ${r.para} recebe ${rs2(tp)}.`;
    } else {
      payload.empresa = dlg.querySelector('[data-te-empresa]').value; payload.bm = +dlg.querySelector('[data-te-bm]').value;
      payload.operacao = dlg.querySelector('[data-te-finop]').value; payload.quantidade = numero(dlg, '[data-te-quantidade]'); payload.unitario = numero(dlg, '[data-te-unitario]');
      const total = Math.round(payload.quantidade * payload.unitario * 100) / 100;
      if (!(total > 0) || !(payload.quantidade > 0) || !(payload.unitario > 0)) erro = 'Informe quantidade e valor unitário maiores que zero.';
      resumo.textContent = erro || `${payload.empresa} · BM${payload.bm}: ${payload.operacao === 'credito' ? 'adicionar crédito de' : 'deduzir desconto de'} ${rs2(total)} no valor a faturar.`;
    }
    if (!mudou && !erro) resumo.textContent = 'Nenhuma alteração nos valores.';
    salvar.disabled = !!erro || !mudou || !payload.motivo || enviando;
  };
  if (modo === 'catalogo') dlg.querySelector('[data-te-op]').onchange = () => {
    const definir = dlg.querySelector('[data-te-op]').value === 'definir';
    dlg.querySelectorAll('[data-te-linha]').forEach(tr => {
      const l = r.linhas[+tr.dataset.teLinha]; tr.querySelector('[data-te-q]').value = definir ? num(l.saldo) : 0; tr.querySelector('[data-te-de]').value = definir ? num(l.valor_de) : 0; tr.querySelector('[data-te-para]').value = definir ? num(l.valor_para) : 0;
    }); recalcular();
  };
  form.addEventListener('input', recalcular);
  form.addEventListener('change', () => { if (!enviando) recalcular(); });
  form.onsubmit = async ev => {
    ev.preventDefault(); if (enviando || salvar.disabled) return;
    if (!confirmado) { confirmado = true; salvar.textContent = 'Confirmar e salvar ajuste'; return; }
    enviando = true; salvar.disabled = true; salvar.textContent = 'Salvando…';
    try { await postar(API + 'bm/transferir', payload); dlg.close(); await carregar(); toast(modo === 'catalogo' ? 'Transferência ajustada nos dois catálogos.' : 'Crédito/desconto registrado no BM escolhido.'); }
    catch (err) { enviando = false; recalcular(); resumo.textContent = err.message; toast(err.message, true); }
  };
  recalcular();
}

function renderBMCatalogo(box) {
  const its = bmItens(bmEmp, ref);
  const contrato = soma0(its, it => it.valor['RÓTULA'] || 0), pc = v => (contrato ? nf(v / contrato * 100, 2) + '%' : '—');
  let h = `<div class="bloco"><div class="bloco-cab"><h2>Catálogo de atividades — ${esc(bmEmp)}</h2><div class="acoes">${bmEmpresasCatalogo().some(e => e !== bmEmp) ? `<button class="btn" data-bm-copiar>Copiar atividade de outra empresa</button>` : ''}<button class="btn primario" data-novo="bm_atividades">+ Atividade</button></div></div>
    <div class="tiles bm-contrato-total" data-bm-contrato-total>${bmTile('Contrato total', rs2(contrato), `${esc(bmEmp)} · soma dos itens do catálogo, sem repetir o valor por atividade`, corEmp(bmEmp))}</div>
    <p class="nota">Peso e quantidade vêm da memória de cálculo do BM. Atividades marcadas com "controle" são lançadas na grade de produção em und e podem ser convertidas para a unidade financeira do BM. Para forçar um fator, use na observação: m2_por_und=2,45. A coluna "% do contrato" é o valor de cada item/atividade sobre o valor total do contrato da empresa (${rs2(contrato)}).</p>
    <div class="tabela-rolagem"><table><thead><tr><th>Código</th><th>Atividade</th><th>Un. financeira</th><th class="n">Quantidade</th><th class="n">Peso</th><th class="n">Valor total (R$)</th><th class="n">% do contrato</th><th class="n">Valor unitário (R$)</th><th>Coluna no controle</th><th>Conversão</th><th></th></tr></thead><tbody>`;
  its.forEach(it => {
    h += `<tr class="grupo-item"><td colspan="3"><b>${esc(it.item)}</b> ${esc(cap(it.desc))}</td><td class="n" colspan="2">Valor do item</td><td class="n"><b>${rs2(it.valor['RÓTULA'])}</b></td><td class="n"><b>${pc(it.valor['RÓTULA'] || 0)}</b></td><td></td>
      <td colspan="3">${it.pesosAjustados ? `<span class="farol f-amarelo">pesos somam ${nf(it.somaPesos * 100, 1)}%</span>` : ''}</td></tr>`;
    it.ats.forEach(x => { const pr = bmPrecoAtividade(it, x.a), tn = (String(x.a.obs || '').match(/transferência nº (\d+)/) || [])[1]; h += `<tr><td class="nota">${esc(x.a.codigo)}</td><td>${esc(x.a.atividade)}${tn ? ` <span class="farol f-verde" title="Recebida na transferência de saldo nº ${tn}">transferência nº ${tn}</span>` : ''}${bmEhExecAv(x.a) ? ' <span class="farol f-azul" title="Lançada pela empresa (não é medida pelo avanço da obra)">execução</span>' : ''}</td><td>${bmLegendaUnidade(x.a)}</td><td class="n">${nf(x.a.qtd, 2)}</td><td class="n">${nf((x.a.peso || 0) * 100, 1)}%</td>
      <td class="n">${rs2(pr.total)}</td><td class="n">${pc(pr.total || 0)}</td><td class="n">${rs2(pr.unit)}</td>
      <td>${esc(x.a.controle || '')}</td><td>${x.a.controle ? (bmAtividadeUsaBaseFinanceira(x.a) ? `produção = catálogo (${esc(bmUnFinanceira(x.a) || '')})` : `1 ${esc(bmUnProducao(x.a))} = ${nf(bmFatorControle(x.a), 2)} ${esc(bmUnFinanceira(x.a) || '')}`) : '—'}</td><td><button class="link" data-editar-reg="bm_atividades" data-linha="${x.a.linha}">Editar</button></td></tr>`; });
  });
  h += `<tr class="grupo-item"><td colspan="5"><b>TOTAL DO CONTRATO — ${esc(bmEmp)}</b></td><td class="n"><b>${rs2(contrato)}</b></td><td class="n"><b>${contrato ? '100,00%' : '—'}</b></td><td colspan="4"></td></tr>`;
  box.innerHTML = h + '</tbody></table></div></div>' + bmTransfCatalogoHtml(bmEmp);
  const bc = box.querySelector('[data-bm-copiar]'); if (bc) bc.onclick = () => bmCopiarAbrir(bmEmp);
  box.querySelectorAll('[data-bm-transf-ver]').forEach(b => b.onclick = () => bmTransfVer(+b.dataset.bmTransfVer));
  box.querySelectorAll('[data-bm-transf-editar]').forEach(b => b.onclick = () => bmTransfEditar(+b.dataset.bmTransfEditar));
}
const bmEmpresasCatalogo = () => [...new Set(bmTab('bm_atividades').map(a => a.empresa).filter(Boolean))];
// Copiar atividades do catálogo de outra empresa (mesmo item e código, prefixo desta empresa). A coluna de produção ligada é criada junto,
// e a empresa passa a aparecer no Apontar montagem quando a atividade é de montagem apontada no mapa.
function bmCopiarAbrir(dest) {
  const todas = bmTab('bm_atividades'), minhas = todas.filter(a => a.empresa === dest);
  const ja = a => minhas.some(m => m.item === a.item && ganNorm(m.atividade) === ganNorm(a.atividade));
  const itensDest = new Set(minhas.map(a => a.item));
  const origens = bmEmpresasCatalogo().filter(e => e !== dest);
  const pref = (minhas.map(a => String(a.codigo)).find(c => c.includes('-')) || '').split('-')[0] || dest.split(' ')[0].normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
  const dlg = document.createElement('dialog'); dlg.className = 'bm-copiar';
  const lista = orig => {
    const ats = todas.filter(a => a.empresa === orig).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true }));
    const itens = [...new Set(ats.map(a => a.item))];
    return itens.map(it => { const g = ats.filter(a => a.item === it), novo = !itensDest.has(it);
      return `<tr class="grupo-item"><td colspan="4"><b>${esc(it)}</b> ${esc(cap(g[0].item_desc || ''))}${novo ? ` <span class="nota">· item novo para ${esc(dest)} — valor do item (R$): <input type="number" step="0.01" min="0" data-bmc-valor="${esc(it)}" placeholder="0,00" style="width:120px"></span>` : ''}</td></tr>`
        + g.map(a => `<tr${ja(a) ? ' class="nota"' : ''}><td><input type="checkbox" data-bmc-cod="${esc(a.codigo)}"${ja(a) ? ' disabled title="Já existe neste catálogo"' : ''}></td><td class="nota">${esc(a.codigo)}</td><td>${esc(a.atividade)}${a.controle ? `<br><span class="nota">coluna de produção: ${esc(a.controle)}</span>` : ''}${ja(a) ? ' <span class="nota">(já cadastrada)</span>' : ''}</td><td class="n"><input type="number" step="any" min="0" data-bmc-qtd="${esc(a.codigo)}" value="${a.qtd ?? ''}" style="width:100px"> ${esc(a.unidade || '')}</td></tr>`).join(''); }).join('');
  };
  dlg.innerHTML = `<form method="dialog"><h2>Copiar atividade de outra empresa para ${esc(dest)}</h2>
    <label>Catálogo de origem <select data-bmc-orig>${origens.map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
    <p class="nota">Marque as atividades e ajuste a quantidade contratada desta empresa. O código fica com o prefixo de ${esc(dest)} e o mesmo número (ex.: EJ-3.1.1-01 → ${esc(pref)}-3.1.1-01). Se a atividade tem coluna no controle de produção, a coluna é criada também e ${esc(dest)} passa a aparecer no Apontar montagem.</p>
    <div class="tabela-rolagem" style="max-height:52vh"><table data-sem-ferramentas><thead><tr><th></th><th>Código</th><th>Atividade</th><th class="n">Quantidade</th></tr></thead><tbody data-bmc-lista>${lista(origens[0])}</tbody></table></div>
    <div class="acoes"><button type="button" class="btn" data-bmc-cancelar>Cancelar</button><button type="button" class="btn primario" data-bmc-ok>Copiar selecionadas</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.querySelector('[data-bmc-orig]').onchange = e => { dlg.querySelector('[data-bmc-lista]').innerHTML = lista(e.target.value); };
  dlg.querySelector('[data-bmc-cancelar]').onclick = () => dlg.close();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-bmc-ok]').onclick = async () => {
    const codigos = [...dlg.querySelectorAll('[data-bmc-cod]:checked')].map(c => c.dataset.bmcCod);
    if (!codigos.length) return toast('Marque ao menos uma atividade.', true);
    const qtd = {}, valor_item = {};
    codigos.forEach(c => { const v = dlg.querySelector(`[data-bmc-qtd="${CSS.escape(c)}"]`)?.value; if (v !== '') qtd[c] = v; });
    dlg.querySelectorAll('[data-bmc-valor]').forEach(i => { if (i.value !== '') valor_item[i.dataset.bmcValor] = i.value; });
    try {
      const r = await postar(API + 'bm/copiar-atividade', { empresa: dest, codigos, qtd, valor_item });
      dlg.close(); await carregar();
      toast(`${r.criados.length} atividade(s) copiada(s) para ${dest}` + (r.servicos.length ? ` · coluna(s) criada(s): ${r.servicos.join(', ')}` : '') + (r.pulados.length ? ` · não copiadas: ${r.pulados.join('; ')}` : ''), !r.criados.length, 9000);
    } catch (err) { toast(err.message, true); }
  };
  dlg.showModal();
}

function bmEscolherCompetencia(p) {
  const dialogo = document.createElement('dialog');
  dialogo.innerHTML = `<form method="dialog">
    <h2>${p.fechado ? "Editar mês de referência do" : "Fechar"} BM${p.n}</h2>
    <label>Mês de referência <input type="month" name="competencia" value="${esc(p.fech?.competencia || p.refMes || p.fim.slice(0, 7))}" required></label>
    <p class="nota">${p.fechado ? 'Contas a pagar usará este mês. Os descontos já congelados no fechamento não mudam: para recalcular equipamentos, combustível e alimentação com outro mês, reabra e feche o BM de novo.' : `Equipamentos, combustível, locação mensal e alimentação são descontados só do dia 01 ao último dia deste mês (a produção vai até o corte, ${fdA(p.fim)}). O BM seguinte começa em ${fdA(add(p.fim, 1))} e desconta o mês dele. Contas a pagar também usa este mês.`}</p>
    <div class="acoes">
      <button type="button" class="btn" data-cancelar>Cancelar</button>
      <button type="submit" class="btn primario" value="salvar">${p.fechado ? "Salvar referência" : "Fechar BM"}</button>
    </div>
  </form>`;
  document.body.appendChild(dialogo);
  dialogo.querySelector('[data-cancelar]').onclick = () => dialogo.close();
  return new Promise(resolve => {
    dialogo.addEventListener('close', () => {
      const mes = dialogo.returnValue === 'salvar' ? dialogo.querySelector('input').value : '';
      dialogo.remove();
      resolve(mes);
    }, { once: true });
    dialogo.showModal();
  });
}

async function fecharBM() {
  const emp = bmEmp, p = bmPeriodos(emp).find(x => x.chave === bmPerSel);
  if (!p || !p.cortado || p.fechado) return;
  const competencia = await bmEscolherCompetencia(p);
  if (!competencia) return;
  const outro = bmPeriodos(emp).find(x => x.fechado && x.n !== p.n && x.fech && x.fech.desc_mes === competencia);
  if (outro) { toast(`O BM${outro.n} já usa ${bmMesNome(competencia)} como mês de referência dos descontos: escolha outro mês para não descontar duas vezes.`, true, 9000); return; }
  const pj = competencia === p.refMes ? p : { ...p, ...bmJanelaMes(p, competencia, p.prevDFim, p.prevLocMes) };   // descontos do mês escolhido
  const its = bmItens(emp, p.fim), d = bmDeducoes(emp, pj);
  const atividades = its.flatMap(it => it.ats.map(x => ({ codigo: x.a.codigo, item: it.item, realizado: x.real, qtd: x.a.qtd, peso: x.a.peso, valor_qpc: it.valor['QPC'], valor_rotula: it.valor['RÓTULA'] })));
  try {
    await postar(API + 'bm/fechar', { empresa: emp, bm: p.n, fechado_em: hoje(), competencia, desc_mes: competencia, equip: d.equip, comb: d.comb, litros: d.litros, alim: d.alim, atividades });
    await carregar();
    toast(`BM${p.n} fechado: valores congelados`);
  } catch (err) { toast(err.message, true); renderBM(); }
}

async function editarCompetenciaBM() {
  const emp = bmEmp, p = bmPeriodos(emp).find(x => x.chave === bmPerSel);
  if (!p?.fechado) return;
  const competencia = await bmEscolherCompetencia(p);
  if (!competencia || competencia === p.fech.competencia) return;
  try {
    await postar(API + 'bm/competencia', { empresa: emp, bm: p.n, competencia });
    await carregar();
    toast(`Mês de referência do BM${p.n} atualizado.`);
  } catch (err) { toast(err.message, true); }
}

async function reabrirBM() {
  const emp = bmEmp, p = bmPeriodos(emp).find(x => x.chave === bmPerSel);
  if (!p || !p.fechado) return;
  try {
    await postar(API + 'bm/reabrir', { empresa: emp, bm: p.n });
    await carregar();
    toast(`BM${p.n} reaberto`);
  } catch (err) { toast(err.message, true); renderBM(); }
}

async function semearBM() {
  try { const r = await postar(API + 'bm/semear', {}); await carregar(); toast(r.atividades ? `${r.atividades} atividades carregadas` : 'O catálogo já estava carregado'); }
  catch (err) { toast(err.message, true); }
}

async function semearMateriais() {
  try {
    const r = await postar(API + 'estoque/semear-materiais', {});
    await carregar();
    if (r.materiais_criados) toast(`${r.materiais_criados} materiais cadastrados: ${r.codigos.join(', ')}`, false, 5000);
    else toast(r.msg || 'Todos os materiais do IFC já estão cadastrados.');
  } catch (err) { toast(err.message, true); }
}

// lançamento por serviço (linha por atividade do BM dentro do Lançamentos)
function bmQtdSalva(emp, cod, d) {
  const ativ = bmTab('bm_atividades').find(x => x.empresa === emp && x.codigo === cod), esp = ativ && bmApontEfetivos(ativ);
  if (esp) return esp.has(d) ? String(esp.get(d)).replace('.', ',') : '';
  const r = bmTab('bm_apontamentos').find(x => x.empresa === emp && x.codigo === cod && x.data === d);
  return r && r.quantidade != null ? String(r.quantidade).replace('.', ',') : '';
}
function bmSomaSemana(a, ini, fim) {
  const esp = bmApontEfetivos(a);
  if (esp) return bmSomaEfetiva(esp, ini, fim);
  return soma0(bmTab('bm_apontamentos').filter(x => x.codigo === a.codigo && x.data >= ini && x.data <= fim), x => x.quantidade);
}

function renderLancServico(e) {
  const its = bmItens(e.nome, ref);
  // como na planilha de medição: % do contrato = % da atividade × (valor da atividade ÷ valor total do contrato da empresa)
  const contratoTotal = soma0(its, it => it.valor['RÓTULA'] || 0), pcC = v => nf(v * 100, 2) + '%';
  const contribAtiv = (it, a, pct) => contratoTotal ? pct * bmPrecoAtividade(it, a).total / contratoTotal : 0;
  if (!its.length) { $('#tabLanc').innerHTML = '<tbody><tr><td class="vazio">Não há atividades do BM cadastradas para esta empresa (aba Medição (BM) → Catálogo).</td></tr></tbody>'; return; }
  const s = segunda(ref), dias = [0, 1, 2, 3, 4, 5, 6].map(i => add(s, i)), noCal = new Set(M.datas);
  const fechados = bmPeriodos(e.nome).filter(p => p.fechado);
  const marca = d => { const f = fechados.find(p => d >= p.ini && d <= p.fim); return f ? `data-fechado="${f.n}" title="Período do BM${f.n}, já fechado: a correção entra como ajuste no BM em aberto"` : ''; };
  $('#tabLanc').className = 'por-servico';
  const avBanner = bmEhAvanco(e.nome) ? `<tr class="grupo-item"><td class="fixa" colspan="14" style="white-space:normal"><span class="farol f-azul">FISCALIZAÇÃO</span> <b>${esc(e.nome)}</b> não lança produção: o acumulado de cada atividade é o <b>avanço da obra</b> nas atividades de montagem ligadas (executado pelas montadoras ÷ quantidade delas) × a quantidade do contrato. A fórmula completa está em Financeiro › Medição (BM).</td></tr>` : '';
  let h = '<colgroup><col style="width:340px"><col style="width:64px"><col style="width:96px">' + '<col style="width:78px">'.repeat(7) + '<col style="width:84px"><col style="width:90px"><col style="width:70px"><col style="width:84px"></colgroup><thead><tr><th class="fixa">Serviço (atividade do BM)</th><th>Un. BM</th><th class="n">Contratado</th>' +
    dias.map((d, i) => `<th class="n ${i >= 5 ? 'fds' : ''} ${d === ref ? 'hoje' : ''}">${DIAS[i]}<br>${fd(d)}</th>`).join('') + '<th class="n">Semana</th><th class="n">Acumulado</th><th class="n" title="Avanço da atividade sobre a quantidade contratada">%</th><th class="n" title="Quanto a atividade já representa do valor total do contrato da empresa (igual à planilha de medição)">% do contrato</th></tr></thead><tbody>' + avBanner;
  its.forEach(it => {
    h += `<tr class="grupo-item"><td class="fixa" colspan="3" title="${esc(cap(it.desc))}"><b>${esc(it.item)}</b> ${esc(cap(it.desc).length > 110 ? cap(it.desc).slice(0, 110) + '…' : cap(it.desc))} ${it.pesosAjustados ? '<span class="farol f-amarelo" title="Os pesos das atividades não somam 100%">pesos ≠ 100%</span>' : ''}</td><td colspan="9"></td><td class="n" title="Avanço do próprio item">${nf(it.pct * 100, 1)}%</td><td class="n" title="Quanto este item já representa do contrato (soma das atividades × valor)"><b>${pcC(contratoTotal ? it.pct * (it.valor['RÓTULA'] || 0) / contratoTotal : 0)}</b></td></tr>`;
    it.ats.forEach(({ a, real, pct }) => {
      const ctl = a.controle ? colDe(e, a.controle) : null;
      const semanaUnd = ctl ? soma(e, ctl, s, add(s, 6)) : null;
      const acumUnd = ctl ? soma(e, ctl, '0000', ref) : null;
      const av = bmMedeAvanco(a);   // fiscalização: sem lançamento próprio, o avanço vem da obra (a execução recebida por transferência é lançada)
      const semana = av ? Math.max(0, bmRealizado(a, add(s, 6)) - bmRealizado(a, add(s, -1))) : ctl ? bmQtdFinanceira(a, semanaUnd) : bmSomaSemana(a, s, add(s, 6));
      const baseFin = bmAtividadeUsaBaseFinanceira(a);
      h += `<tr><td class="fixa sub-ativ">${esc(a.atividade)}${ctl ? (baseFin ? ' <span class="nota" title="Lançamento na mesma unidade financeira do catálogo">↔ catálogo</span>' : ` <span class="nota" title="Lançamento produtivo em und; financeiro convertido para a unidade do BM">↔ ${esc(bmUnProducao(a))}</span>`) : ''} ${typeof vcConsumoAbrir === 'function' && !av ? `<button type="button" class="link vc-cons-btn" data-cons-ativ="${esc(a.codigo)}" title="Vincular o consumo de material a esta atividade (baixa automática ao lançar a produção)">consumo${vcConsumoResumo(a.codigo)}</button>` : ''}</td><td>${bmLegendaUnidade(a)}</td><td class="n">${bmFmtQtdFinanceira(a, a.qtd, bmQtdContratadaUnd(a))}</td>`;
      dias.forEach((d, i) => {
        if (av) {
          h += `<td class="n nota" title="Medida pelo avanço da obra: não há lançamento próprio">—</td>`;
        } else if (ctl) {
          const k = chave(e.aba, d, ctl), v = pend.has(k) ? pend.get(k) : textoSalvo(e, d, ctl);
          h += `<td><input class="num ${pend.has(k) ? 'editado' : ''}" data-d="${d}" data-c="${ctl}" value="${esc(v)}" ${noCal.has(d) ? '' : 'disabled'} ${marca(d)} inputmode="decimal" aria-label="${esc(a.atividade)} ${DIAS[i]} ${fd(d)}"></td>`;
        } else {
          const k = bmChave(e.nome, a.codigo, d), v = bmPend.has(k) ? bmPend.get(k) : bmQtdSalva(e.nome, a.codigo, d);
          h += `<td><input class="num ${bmPend.has(k) ? 'editado' : ''}" data-bm="1" data-cod="${esc(a.codigo)}" data-d="${d}" value="${esc(v)}" ${marca(d)} inputmode="decimal" aria-label="${esc(a.atividade)} ${DIAS[i]} ${fd(d)}"></td>`;
        }
      });
      h += `<td class="n">${bmFmtQtdFinanceira(a, semana, semanaUnd)}</td><td class="n">${bmFmtQtdFinanceira(a, real, acumUnd)}</td><td class="n ${real > a.qtd ? 'valor-neg' : ''}">${nf(pct * 100, 1)}%</td><td class="n">${pcC(contribAtiv(it, a, pct))}</td></tr>`;
    });
  });
  const avancoContrato = contratoTotal ? soma0(its, it => it.pct * (it.valor['RÓTULA'] || 0)) / contratoTotal : 0;
  h += `<tr class="grupo-item"><td class="fixa" colspan="3"><b>TOTAL DO CONTRATO — ${esc(e.nome)}</b> <span class="nota">${rs2(contratoTotal)}</span></td><td colspan="10"></td><td class="n"><b>${pcC(avancoContrato)}</b></td></tr>`;
  $('#tabLanc').innerHTML = h + '</tbody>';
}

// ------------------------------------------------------------ FORMULÁRIO GENÉRICO (cadastros)
const FORMS = {
  materiais: { tit: 'material', campos: [
    ['codigo', 'TAG / Código (automático se vazio; fixador novo: FG### ou FJ###)', 'text'], ['material', 'Nome do material', 'text', 1], ['unidade', 'Unidade (pç, kg, m², m)', 'text', 1],
    ['tipo_material', 'Tipo de material', 'select:ESTRUTURA,FIXADOR,CONSUMO,OUTROS'], ['local', 'Local / grupo', 'text'], ['etapa', 'Etapa / aplicação', 'text'],
    ['servico', 'Serviço vinculado', 'servico'], ['empresa', 'Empresa (vazio = todas)', 'empresa'], ['coef', 'Consumo por unidade de serviço', 'num'],
    ['saldo_inicial', 'Quantidade planejada', 'num'], ['data_saldo', 'Data do saldo inicial', 'date'], ['minimo', 'Estoque mínimo', 'num'],
    ['fornecedor', 'Fornecedor', 'text'], ['prazo_reposicao', 'Prazo de reposição (dias úteis)', 'num'], ['obs', 'Observação', 'text', 0, 'largo']] },
  materiais_edit: { tit: 'material', base: 'materiais', sempreEditar: true, endpoint: 'estoque-planilha/material', recarregar: true,
    envelope: c => ({ tag: c.codigo, campos: c }), campos: [
    ['codigo', 'TAG / Código (não muda)', 'ro'], ['material', 'Nome do material', 'text', 1], ['produto', 'Produto / descrição', 'text'], ['unidade', 'Unidade (pç, kg, m², m)', 'text'],
    ['tipo_material', 'Tipo de material', 'select:ESTRUTURA,FIXADOR,CONSUMO,OUTROS'], ['local', 'Local / grupo', 'text'], ['etapa', 'Etapa / aplicação', 'text'],
    ['servico', 'Serviço vinculado', 'servico'], ['empresa', 'Empresa (vazio = todas)', 'empresa'], ['coef', 'Consumo por unidade de serviço', 'num'],
    ['saldo_inicial', 'Quantidade planejada', 'num'], ['data_saldo', 'Data do saldo inicial', 'date'], ['minimo', 'Estoque mínimo', 'num'],
    ['fornecedor', 'Fornecedor', 'text'], ['prazo_reposicao', 'Prazo de reposição (dias úteis)', 'num'], ['obs', 'Observação', 'text', 0, 'largo']] },
  movimentos: { tit: 'movimentação', campos: [
    ['data', 'Data', 'date', 1], ['codigo', 'Material', 'material', 1], ['tipo', 'Tipo', 'select:ENTRADA,SAÍDA,AJUSTE', 1],
    ['quantidade', 'Quantidade (ajuste aceita negativo)', 'num', 1], ['documento', 'Documento (NF / romaneio)', 'text'], ['empresa', 'Empresa', 'empresa'],
    ['obs', 'Observação', 'text', 0, 'largo']] },
  dp_efetivo: { tit: 'função / efetivo de pessoal', campos: [
    ['data', 'Data', 'date', 1], ['empresa', 'Empresa', 'empresa', 1], ['funcao', 'Função', 'text', 1],
    ['quantidade', 'Quantidade de pessoas', 'num', 1], ['obs', 'Observação', 'text', 0, 'largo']] },
  equipamentos: { tit: 'equipamento', campos: [
    ['equipamento', 'Equipamento', 'text', 1], ['tipo', 'Tipo (guindaste, PTA, munck…)', 'text'], ['locadora', 'Locadora / proprietário', 'text'],
    ['cobranca', 'Cobrança', 'select:,DIÁRIA,HORA,TURNO,MENSAL'], ['valor', 'Valor unitário (R$)', 'num'],
    ['responsavel', 'Empresa responsável (MENSAL → deduzido da medição automaticamente)', 'empresa'],
    ['consumo_lh', 'Consumo estimado (L/h)', 'num'],
    ['situacao', 'Situação', 'select:ATIVO,MANUTENÇÃO,DESMOBILIZADO'], ['obs', 'Observação', 'text', 0, 'largo']] },
  usos: { tit: 'uso / abastecimento', campos: [
    ['data', 'Data', 'date', 1], ['equipamento', 'Equipamento', 'equipamento', 1], ['empresa', 'Empresa (EJ/CMM ou CMM/GLOBO AÇOS divide o custo)', 'empresa', 1],
    ['uso', 'Uso', 'select:DIÁRIA,TURNO,MEIO TURNO,HORAS,ABASTECIMENTO,NÃO USO', 1], ['quantidade', 'Qtd (diárias ou horas)', 'num'],
    ['custo', 'Custo do equipamento (R$)', 'num'], ['litros', 'Combustível (L)', 'num'], ['preco_litro', 'Preço do litro (R$)', 'num'],
    ['custo_combustivel', 'Custo combustível (R$) — calculado se vazio', 'num'], ['operador', 'Operador', 'text'], ['obs', 'Observação', 'text', 0, 'largo']] },
  bm_periodos: { tit: 'período de medição (BM)', campos: [
    ['empresa', 'Empresa', 'empresa', 1], ['bm', 'Nº do BM', 'num', 1], ['corte', 'Data de corte', 'date', 1],['obs', 'Observação', 'text', 0, 'largo']] },
  bm_deducoes: { tit: 'desconto do BM', campos: [
    ['empresa', 'Empresa', 'empresa', 1], ['bm', 'Nº do BM (vazio = pela data)', 'num'], ['data', 'Data', 'date', 1],
    ['tipo', 'Tipo', 'select:EQUIPAMENTO EMPRESTADO,FATURAMENTO DIRETO,COMBUSTÍVEL,SINAL DE CONTRATO,MEDIÇÃO ANTECIPADA,REFEIÇÃO,ADIANTAMENTO,OUTROS', 1],
    ['valor', 'Valor a descontar (R$) — negativo = crédito', 'num'],
    ['percentual', '% do medido no período (ex.: 10 = sinal de contrato; vazio = usa o valor)', 'num'],
    ['contrato', 'Contrato', 'select:RÓTULA', 1], ['descricao', 'Descrição', 'text', 0, 'largo']] },
  bm_atividades: { tit: 'atividade do catálogo do BM', campos: [
    ['codigo', 'Código (único)', 'text', 1], ['empresa', 'Empresa', 'empresa', 1], ['item', 'Item do BM (ex.: 3.1.1)', 'text', 1],
    ['item_desc', 'Descrição do item', 'text', 1, 'largo'], ['atividade', 'Atividade (serviço)', 'text', 1, 'largo'], ['unidade', 'Unidade', 'text', 1],
    ['qtd', 'Quantidade contratada', 'num', 1], ['peso', 'Peso no item (0 a 1 — ex.: 0,25 = 25%)', 'num', 1], ['valor_qpc', 'Valor do item QPC (R$)', 'num'],
    ['valor_rotula', 'Valor do item (R$)', 'num'], ['controle', 'Coluna no controle de produção (nome do serviço)', 'text'],
    ['obs', 'Observação', 'text', 0, 'largo']] },
  estoque_eventos: { tit: 'evento de produção (baixa por IFC)', campos: [
    ['data', 'Data', 'date', 1],
    ['tipo', 'Tipo', 'select:VIGA_APOIO_MONTADA,VIGA_INTERM_MONTADA,VIGA_OITAO_MONTADA,JOIST_ICADA', 1],
    ['empresa', 'Empresa', 'empresa'],
    ['eixo', 'Eixo (para viga) — ex.: 11', 'text'],
    ['letra', 'Letra (A, B, BC, C, CD, D, DE, E, F, FG, G, H)', 'text'],
    ['rua', 'Rua (para joist) — ex.: 11-12', 'text'],
    ['faixa', 'Faixa (AB, BC, CD, DE, EF, FG, GH) — opcional (derivado da letra)', 'text'],
    ['n_joists', 'Qtd de joists (0 a 6, para JOIST_ICADA)', 'num'],
    ['viga_id', 'ID da viga (opcional, para VIGA_*)', 'text'],
    ['obs', 'Observação / nº RDO', 'text', 0, 'largo']] },
  estoque_remessas: { tit: 'remessa de material', campos: [
    ['data', 'Data', 'date', 1], ['codigo', 'Código do material (ex.: FG005)', 'text', 1],
    ['descricao', 'Descrição', 'text', 0, 'largo'], ['quantidade', 'Quantidade', 'num', 1],
    ['documento', 'Nº NF / romaneio', 'text'], ['fornecedor', 'Fornecedor', 'text'],
    ['obs', 'Observação', 'text', 0, 'largo']] },
  estoque_inventario: { tit: 'contagem de inventário', campos: [
    ['data', 'Data', 'date', 1], ['codigo', 'Código do material', 'text', 1],
    ['quantidade', 'Quantidade contada', 'num', 1], ['responsavel', 'Responsável', 'text'],
    ['obs', 'Observação', 'text', 0, 'largo']] },
  cliente: { tit: 'serviço do contrato', campos: [
    ['servico', 'Serviço', 'servico', 1],
    ['frente', 'Frente (Fase 1 = ECLUSA / GALPÃO F1 etc.; Fase 2 = GALPÃO F2)', 'text'],
    ['qtd', 'Quantidade contratada', 'num'],
    ['inicio_plan', 'Início planejado', 'date'],
    ['meta_dia', 'Meta cliente / dia', 'num'],
    ['du_semana', 'Dias úteis / semana', 'num'],
    ['prazo', 'Prazo', 'date'],
    ['peso', 'Peso (0–100)', 'num'],
    ['responsavel', 'Responsável', 'text'],
    ['obs', 'Observação', 'text', 0, 'largo']] }
};

function abrirDialogo(tabela, linha, preset = {}) {
  const def = FORMS[tabela];
  const reg = linha ? T[def.base || tabela].find(r => r.linha === linha) : null;
  const dados = { ...(reg || {}), ...preset };
  if (!reg && !dados.data && def.campos.some(c => c[0] === 'data')) dados.data = minD(ref, hoje());
  const dlg = $('#dlg');
  dlg.dataset.tabela = tabela; dlg.dataset.linha = linha || '';
  $('#dlgTit').textContent = (reg || def.sempreEditar ? 'Editar ' : 'Novo(a) ') + def.tit;
  $('#dlgCampos').innerHTML = def.campos.map(([k, rot, tipo, obrig, cls]) => {
    const v = dados[k] ?? '';
    const req = obrig ? 'required' : '';
    let inp;
    if (tipo === 'ro') inp = `<input name="${k}" type="text" value="${esc(v)}" readonly>`;
    else if (tipo.startsWith('select:')) inp = `<select name="${k}" ${req}>${[...new Set([...tipo.slice(7).split(','), ...(v ? [String(v)] : [])])].map(o => `<option ${String(v) === o ? 'selected' : ''} value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select>`;
    else if (tipo === 'material') inp = `<select name="${k}" ${req}>${T.materiais.map(m => `<option value="${esc(m.codigo)}" ${m.codigo === v ? 'selected' : ''}>${esc(m.codigo)} — ${esc(m.material)}</option>`).join('')}</select>`;
    else if (tipo === 'empresa' || tipo === 'equipamento') {   // escolha numa lista, como o campo "Uso" (o valor já gravado entra na lista mesmo que não esteja mais cadastrado)
      const base = tipo === 'empresa' ? [...document.querySelectorAll('#listaEmpresas option')].map(o => o.value) : T.equipamentos.map(e => e.equipamento);
      const ops = [...new Set([...base, ...(v ? [String(v)] : [])])].filter(Boolean);
      // efetivo de pessoal: também as empresas que só existem no DP (RÓTULA, empresa nova) e a opção de cadastrar outra empresa
      const novaEmp = tipo === 'empresa' && tabela === 'dp_efetivo' && !window.USUARIO_RESTRITO;
      if (novaEmp) dpEmpresas().forEach(n => { if (!ops.includes(n)) ops.push(n); });
      else if (tipo === 'empresa' && (tabela === 'usos' || tabela === 'equipamentos') && !window.USUARIO_RESTRITO) empresasDpExtras().forEach(n => { if (!ops.includes(n)) ops.push(n); });
      if (tipo === 'empresa') ops.sort((x, y) => x.localeCompare(y, 'pt-BR'));
      inp = `<select name="${k}" ${req} ${novaEmp ? 'data-emp-nova-sel' : ''}><option value="">${obrig ? 'Selecione…' : '—'}</option>${ops.map(o => `<option value="${esc(o)}" ${String(v) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}${novaEmp ? '<option value="__nova__">+ Nova empresa (digitar o nome)…</option>' : ''}</select>`
        + (novaEmp ? `<input name="${k}__nova" type="text" maxlength="40" placeholder="Nome da nova empresa" data-emp-nova hidden>` : '');
    }
    else {
      const lista = { servico: 'listaServicos', empresa: 'listaEmpresas', equipamento: 'listaEquip' }[tipo];
      const t = tipo === 'date' ? 'date' : 'text';
      inp = `<input name="${k}" type="${t}" ${lista ? `list="${lista}"` : ''} ${tipo === 'num' ? 'inputmode="decimal"' : ''} value="${esc(tipo === 'num' && v !== '' ? String(v).replace('.', ',') : v)}" ${req}>`;
    }
    return `<label class="${cls || ''}"><span class="${obrig ? 'obrig' : ''}">${rot}</span>${inp}</label>`;
  }).join('');
  $('#dlgCampos').querySelectorAll('[data-emp-nova-sel]').forEach(sel => {   // "+ Nova empresa": abre o campo para digitar o nome
    const txt = sel.parentElement.querySelector('[data-emp-nova]');
    sel.addEventListener('change', () => { const on = sel.value === '__nova__'; txt.hidden = !on; txt.required = on; if (on) txt.focus(); });
  });
  if (tabela === 'equipamentos') $('#dlgCampos').insertAdjacentHTML('beforeend', eqDocsBloco(reg));   // ART, laudos, planos: anexos do equipamento
  $('#dlgExcluir').hidden = !reg;
  $('#dlgExcluir').dataset.confirmar = '';
  $('#dlgExcluir').textContent = (def.base || tabela) === 'materiais' ? 'Excluir material' : 'Excluir';
  if (tabela === 'movimentos' && !T.materiais.length) { toast('Cadastre um material antes de movimentar.', true); return; }
  dlg.showModal();
  patchDatas();
}

// ------------------------------------------------------------ DOCUMENTOS DO EQUIPAMENTO (ART, laudos, plano de manutenção, plano de rigging…)
const EQ_DOC_TIPOS = ['ART', 'LAUDO', 'PLANO DE MANUTENÇÃO', 'PLANO DE RIGGING', 'CERTIFICADO / CALIBRAÇÃO', 'INSPEÇÃO / CHECKLIST', 'DOCUMENTO DO EQUIPAMENTO'];
const EQ_DOC_CHAVES = [['ART', 'ART'], ['LAUDO', 'Laudo'], ['MANUT', 'Manutenção'], ['RIGGING', 'Rigging']];   // os quatro que o cadastro acompanha
function eqDocChave(tipo) { const t = ganNorm(tipo || ''); return /(^|[^A-Z])ART([^A-Z]|$)/.test(t) ? 'ART' : t.includes('LAUDO') ? 'LAUDO' : t.includes('MANUT') ? 'MANUT' : t.includes('RIGGING') ? 'RIGGING' : ''; }
function eqDocSituacao(d) {   // validade: vencido, vence em 30 dias ou em dia
  if (!d.validade) return { cls: 'f-cinza', txt: 'sem validade', n: 0 };
  const dias = Math.round((new Date(d.validade + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 86400000);
  return dias < 0 ? { cls: 'f-vermelho', txt: `VENCIDO há ${-dias} dia(s)`, n: 2 } : dias <= 30 ? { cls: 'f-amarelo', txt: `vence em ${dias} dia(s)`, n: 1 } : { cls: 'f-verde', txt: `válido até ${fdA(d.validade)}`, n: 0 };
}
const eqDocsDe = equipId => (T.equipamento_docs || []).filter(d => d.equip_id === equipId).sort((a, b) => String(b.em || '').localeCompare(String(a.em || '')));
function eqDocTam(b) { return b >= 1048576 ? nf(b / 1048576, 1) + ' MB' : nf(Math.max(1, b / 1024), 0) + ' KB'; }
function eqDocsLista(equipId) {
  const docs = eqDocsDe(equipId), leitura = D && D.usuario && D.usuario.perfil === 'leitura';
  if (!docs.length) return '<p class="nota">Nenhum documento anexado ainda.</p>';
  return `<table class="eqdoc-tab"><thead><tr><th>Tipo</th><th>Descrição / arquivo</th><th>Validade</th><th></th></tr></thead><tbody>${docs.map(d => { const st = eqDocSituacao(d); return `<tr><td><b>${esc(d.tipo)}</b></td>
    <td>${esc(d.descricao || '')}${d.descricao ? '<br>' : ''}<span class="nota">${esc(d.nome)} · ${eqDocTam(d.tam || 0)} · ${esc(d.por || '')} ${d.em ? fdA(String(d.em).slice(0, 10)) : ''}</span></td>
    <td><span class="farol ${st.cls}">${esc(st.txt)}</span></td>
    <td class="acoes-linha"><a class="link" href="equip_doc.php?acao=ver&id=${d.linha}" target="_blank" rel="noopener">Abrir</a> · <a class="link" href="equip_doc.php?acao=ver&id=${d.linha}&baixar=1">Baixar</a>${leitura ? '' : ` · <button type="button" class="link" data-eqdoc-excluir="${d.linha}">Excluir</button>`}</td></tr>`; }).join('')}</tbody></table>`;
}
function eqDocsBloco(reg) {
  const leitura = D && D.usuario && D.usuario.perfil === 'leitura';
  if (!reg) return `<div class="eqdoc largo" id="eqDocs"><h3>Documentos do equipamento</h3><p class="nota">Salve o equipamento primeiro; depois, em <b>Editar</b>, anexe a ART, os laudos, o plano de manutenção e o plano de rigging.</p></div>`;
  return `<div class="eqdoc largo" id="eqDocs" data-equip="${reg.linha}"><h3>Documentos do equipamento</h3>
    <p class="nota">ART, laudos, plano de manutenção, plano de rigging e outros. PDF, imagem, Word, Excel, ZIP ou DWG, até 15 MB cada. O arquivo é gravado na hora, sem precisar clicar em Salvar.</p>
    <div id="eqDocsLista">${eqDocsLista(reg.linha)}</div>
    ${leitura ? '' : `<div class="eqdoc-novo"><label><span>Tipo</span><select id="eqDocTipo">${EQ_DOC_TIPOS.map(t => `<option>${esc(t)}</option>`).join('')}<option value="__outro">OUTRO (digitar)…</option></select></label>
      <label id="eqDocTipoOutroBox" hidden><span>Qual documento?</span><input id="eqDocTipoOutro" type="text" maxlength="60" placeholder="ex.: Certificado de cabo de aço"></label>
      <label><span>Descrição (opcional)</span><input id="eqDocDesc" type="text" maxlength="200" placeholder="ex.: ART nº 123 — içamento de joist"></label>
      <label><span>Validade (opcional)</span><input id="eqDocVal" type="date"></label>
      <label class="eqdoc-arq"><span>Arquivo</span><input id="eqDocArq" type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.zip,.dwg,.dxf,.txt"></label>
      <button type="button" class="btn primario" id="eqDocEnviar">Anexar documento</button><span class="nota" id="eqDocStatus"></span></div>`}</div>`;
}
async function eqDocEnviar() {
  const box = $('#eqDocs'); if (!box) return;
  const equip = +box.dataset.equip, arq = $('#eqDocArq').files[0], st = $('#eqDocStatus');
  let tipo = $('#eqDocTipo').value; if (tipo === '__outro') tipo = $('#eqDocTipoOutro').value.trim();
  if (!tipo) { toast('Digite o nome do documento.', true); return; }
  if (!arq) { toast('Escolha o arquivo.', true); return; }
  if (arq.size > 15 * 1048576) { toast('Arquivo maior que 15 MB.', true); return; }
  try {
    st.textContent = 'Enviando…';
    const q = new URLSearchParams({ acao: 'enviar', equip, tipo, descricao: $('#eqDocDesc').value.trim(), validade: $('#eqDocVal').value, nome: arq.name });
    const r = await fetch('equip_doc.php?' + q, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '', 'Content-Type': 'application/octet-stream' }, body: arq });
    const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
    if (!r.ok) throw new Error(j.erro || 'falha no envio');
    await carregar();
    const l = $('#eqDocsLista'); if (l) l.innerHTML = eqDocsLista(equip);
    ['#eqDocArq', '#eqDocDesc', '#eqDocVal', '#eqDocTipoOutro'].forEach(s => { const e = $(s); if (e) e.value = ''; });
    st.textContent = ''; toast(`${tipo} anexado ao equipamento.`);
  } catch (e) { st.textContent = ''; toast(`Não foi possível anexar: ${e.message}`, true); }
}
async function eqDocExcluir(btn) {
  if (!btn.dataset.confirmar) { btn.dataset.confirmar = '1'; btn.textContent = 'Confirmar exclusão'; return; }
  try {
    const r = await fetch(`equip_doc.php?acao=excluir&id=${btn.dataset.eqdocExcluir}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' } });
    const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
    if (!r.ok) throw new Error(j.erro || 'falha');
    await carregar();
    const box = $('#eqDocs'), l = $('#eqDocsLista'); if (box && l) l.innerHTML = eqDocsLista(+box.dataset.equip);
    toast('Documento excluído.');
  } catch (e) { toast(e.message, true); }
}
// resumo no cadastro: os quatro documentos principais (verde = em dia, amarelo = vence em 30 dias, vermelho = vencido, cinza = não anexado)
function eqDocsResumoHtml(equipId) {
  const docs = eqDocsDe(equipId); if (!docs.length) return '<span class="nota">nenhum documento</span>';
  const chips = EQ_DOC_CHAVES.map(([k, rot]) => {
    const ds = docs.filter(d => eqDocChave(d.tipo) === k);
    if (!ds.length) return `<span class="eqdoc-chip f-cinza" title="${rot} não anexado">${rot}</span>`;
    const pior = Math.max(...ds.map(d => eqDocSituacao(d).n)), cls = pior === 2 ? 'f-vermelho' : pior === 1 ? 'f-amarelo' : 'f-verde';
    return `<span class="eqdoc-chip ${cls}" title="${ds.length} documento(s) de ${rot}${pior === 2 ? ' — há vencido' : pior === 1 ? ' — vence em até 30 dias' : ''}">${rot}${ds.length > 1 ? ' ×' + ds.length : ''}</span>`;
  }).join('');
  const outros = docs.filter(d => !eqDocChave(d.tipo)).length;
  return chips + (outros ? `<span class="nota"> +${outros}</span>` : '');
}

function autoCustoUso(form) {
  if (form.closest('dialog').dataset.tabela !== 'usos') return;
  const eq = T.equipamentos.find(e => e.equipamento === form.elements.equipamento.value.trim().toUpperCase() || e.equipamento === form.elements.equipamento.value.trim());
  const uso = form.elements.uso.value;
  const custo = form.elements.custo;
  if (!eq || !eq.valor || custo.dataset.manual) return;
  const fator = { 'DIÁRIA': 1, 'TURNO': 1, 'MEIO TURNO': 0.5, 'HORAS': null, 'ABASTECIMENTO': 0, 'NÃO USO': 0 }[uso];
  const qtd = Number(String(form.elements.quantidade.value || '1').replace(',', '.')) || 1;
  let v = null;
  if (uso === 'HORAS' && eq.cobranca === 'HORA') v = eq.valor * qtd;
  else if (fator != null && eq.cobranca !== 'HORA') v = eq.valor * fator * (uso === 'DIÁRIA' ? qtd : 1);
  if (v != null) custo.value = String(+v.toFixed(2)).replace('.', ',');
}

async function salvarDialogo(ev) {
  ev.preventDefault();
  const dlg = $('#dlg'), f = $('#dlgForm');
  const tabela = dlg.dataset.tabela, linha = dlg.dataset.linha ? +dlg.dataset.linha : null;
  const campos = {};
  FORMS[tabela].campos.forEach(([k, , tipo]) => {
    let v = f.elements.namedItem(k).value.trim();   // namedItem: o campo "item" (BM) colidia com form.elements.item()
    if (tipo === 'empresa' && v === '__nova__') v = (f.elements.namedItem(k + '__nova')?.value || '').trim().replace(/\s+/g, ' ');   // empresa nova digitada
    if (tipo === 'num' && v && v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
    if (tipo === 'ro') { campos[k] = v; return; }
    if (['text', 'empresa', 'equipamento', 'servico'].includes(tipo) && !['obs', 'material', 'atividade', 'item_desc', 'descricao', 'unidade'].includes(k) && !(tabela === 'materiais_edit' && ['produto', 'local', 'etapa', 'fornecedor'].includes(k))) v = v.toUpperCase();
    campos[k] = v || null;
  });
  try {
    const def = FORMS[tabela];
    if (def.endpoint) {
      await postar(API + def.endpoint, def.envelope ? def.envelope(campos) : campos);
      dlg.close();
      if (def.recarregar) { await carregar(); toast(`Salvo ${ONDE}`); return; }
      const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
      if (j) EP = j;
      renderEstoquePlanilha();
    } else {
      if (tabela === 'dp_efetivo' && (!campos.empresa || campos.empresa.length < 2)) throw new Error('Informe o nome da empresa (ao menos 2 letras).');
      await postar(API + 'registro', { tabela, linha, campos });
      dlg.close();
      if (tabela === 'dp_efetivo' && campos.empresa) dpEmpSel = normEmp(campos.empresa);   // abre a aba da empresa do efetivo lançado (inclusive a nova)
      await carregar();
    }
    toast(`Salvo ${ONDE}`);
  } catch (err) { toast(err.message, true); }
}

async function excluirDialogo() {
  const b = $('#dlgExcluir'), dlg = $('#dlg');
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = 'Confirmar exclusão'; return; }
  try {
    await postar(API + 'registro', { tabela: FORMS[dlg.dataset.tabela]?.base || dlg.dataset.tabela, linha: +dlg.dataset.linha, excluir: true });
    dlg.close();
    await carregar();
    toast((FORMS[dlg.dataset.tabela]?.base || dlg.dataset.tabela) === 'materiais' ? 'Material excluído' : 'Registro excluído da planilha');
  } catch (err) { toast(err.message, true); }
}

// ------------------------------------------------------------ METAS
function renderMetas() {
  const navDate = metasNavDate || ref;
  const seg = segunda(navDate);
  const fimSem = add(seg, 4);

  const lbl = document.querySelector('#metasNavLabel');
  if (lbl) lbl.textContent = `${fd(seg)} – ${fd(fimSem)}`;

  const ms = M.metas.filter(m => m.inicio === seg);
  let h = `<thead><tr><th>Empresa</th><th>Serviço</th><th>Semana</th><th class="n">Meta/dia</th><th class="n">Dias úteis</th><th class="n">GAP anterior</th><th class="n">Meta ajustada</th><th class="n">Realizado</th><th>Farol</th></tr></thead><tbody>`;
  if (!ms.length) h += `<tr><td colspan="9" class="vazio">Sem metas cadastradas para a semana de ${fdA(seg)}.</td></tr>`;
  ms.forEach(m => {
    const p = metasPend.get(m.linha) || {};
    const md = p.meta_dia ?? m.meta_dia, du = p.du ?? m.du, gap = p.gap ?? m.gap;
    const k = kpi({ ...m, meta_dia: +md || 0, du: +du || 0, gap: +gap || 0 }, navDate);
    const inp = (campo, v, orig) => `<input class="metas-in ${String(v) !== String(orig) ? 'editado' : ''}" type="number" step="any" min="${campo === 'gap' ? '' : 0}" data-linha="${m.linha}" data-campo="${campo}" value="${esc(v)}">`;
    h += `<tr><td><span class="emp-tag" style="--c:${corEmp(m.empresa)}">${esc(m.empresa)}</span></td><td>${esc(cap(m.servico))}</td><td class="nota">${fd(m.inicio)} a ${fd(m.fim)}</td>
      <td class="n">${inp('meta_dia', md, m.meta_dia)}</td><td class="n">${inp('du', du, m.du)}</td><td class="n">${inp('gap', gap, m.gap)}</td>
      <td class="n"><b>${nf(k.semana, 1)}</b></td><td class="n">${nf(k.realSemana, 1)}</td><td>${farolHtml(k.pct, k.semana === 0)}</td></tr>`;
  });
  $('#tabMetas').innerHTML = h + '</tbody>';
  $('#btnSalvarMetas').disabled = !metasPend.size;

  // Histórico: todas as semanas com metas, ordenadas da mais recente para a mais antiga
  const histEl = document.querySelector('#tabMetasHist');
  if (!histEl) return;
  const semanas = [...new Set(M.metas.map(m => m.inicio))].sort().reverse();
  let hh = `<thead><tr><th>Semana</th><th>Empresa</th><th>Serviço</th><th class="n">Meta ajust.</th><th class="n">Realizado</th><th class="n">%</th><th>Farol</th></tr></thead><tbody>`;
  if (!semanas.length) { hh += `<tr><td colspan="7" class="vazio">Nenhuma meta cadastrada.</td></tr>`; }
  semanas.forEach(s => {
    M.metas.filter(m => m.inicio === s).forEach(m => {
      const corte = m.fim < ref ? m.fim : ref;
      const k = kpi(m, corte);
      const pct = k.semana > 0 ? k.realSemana / k.semana * 100 : null;
      hh += `<tr><td class="nota">${fd(m.inicio)} a ${fd(m.fim)}</td>
        <td><span class="emp-tag" style="--c:${corEmp(m.empresa)}">${esc(m.empresa)}</span></td>
        <td>${esc(cap(m.servico))}</td>
        <td class="n">${nf(k.semana, 1)}</td>
        <td class="n">${nf(k.realSemana, 1)}</td>
        <td class="n">${pct != null ? nf(pct, 1) + '%' : '—'}</td>
        <td>${farolHtml(pct, k.semana === 0)}</td></tr>`;
    });
  });
  histEl.innerHTML = hh + '</tbody>';
}

async function salvarMetas() {
  if (!metasPend.size) return;
  const alteracoes = [];
  const propagar = $('#propagar').checked;
  metasPend.forEach((p, linha) => {
    alteracoes.push({ linha, ...p });
    if (propagar) {
      const m = M.metas.find(x => x.linha === linha);
      const futuro = { ...p }; delete futuro.gap;
      if (Object.keys(futuro).length)
        M.metas.filter(x => x.empresa === m.empresa && x.servico === m.servico && x.inicio > m.inicio)
          .forEach(x => alteracoes.push({ linha: x.linha, ...futuro }));
    }
  });
  try {
    const r = await postar(API + 'metas', { alteracoes });
    metasPend.clear();
    await carregar();
    toast(`Metas salvas ${ONDE} (${r.celulas} célula(s))`);
  } catch (err) { toast(err.message, true); }
}


function impactoEmpresas(i) { return empresasDe(i.empresas || i.empresa || '').filter(Boolean); }
function impactoEmpresasTexto(i) { const xs = impactoEmpresas(i); return xs.length ? xs.join(' / ') : '—'; }
function periodoImpacto(i) {
  const ini = ehISO(i.data) ? i.data : per.ini;
  const fim = i.solucionado && ehISO(i.solucionado) ? i.solucionado : ref;
  return { ini, fim: fim < ini ? ini : fim };
}
function dataRemessaIso(v) {
  const t = String(v || '').trim();
  if (!t) return null;
  if (ehISO(t)) return t;
  return brParaIso(t);
}
function remessasAtrasadas() {
  const rem = estRemessasComCadastros ? estRemessasComCadastros() : (EP?.remessas || {});
  const datas = rem?.datas || {};
  return Object.entries(datas).map(([nome, dt]) => {
    const prevista = dataRemessaIso(dt?.prevista_chegada);
    const chegada = dataRemessaIso(dt?.chegada_obra);
    if (!prevista || !chegada || chegada <= prevista) return null;
    const dias = diasEntre(prevista, chegada);
    if (!Number.isFinite(dias)) return null;   // datas fora do padrão (ex.: duas datas no mesmo campo) não geram impacto automático com 'NaN dias'
    const diasUteis = contarDiasUteis(prevista, chegada);   // impacto = só dias de trabalho
    const itens = (rem.itens || []).map(it => ({ tag: it.tag, material: it.material || it.produto || it.tag, qtd: Number((it.qtd_por_remessa || {})[nome] || 0) })).filter(x => x.qtd > 0);
    const qtdTotal = soma0(itens, x => x.qtd);
    return { nome, prevista, chegada, dias, diasUteis, qtdTotal, itens };
  }).filter(Boolean).sort((a,b)=>String(b.chegada).localeCompare(String(a.chegada)) || String(a.nome).localeCompare(String(b.nome)));
}
// ------------------------------------------------------------ SETOR RESPONSÁVEL E RANKING DE IMPACTOS
// Setor que causou o impacto (campo da aba Impactos) → o relatório soma nº de impactos e dias úteis de impacto por setor
// e ordena quem mais impactou e quais empresas foram mais afetadas. 1 dia = 8 h (HORAS_POR_DIA).
const SETORES_IMPACTO = ['Suprimentos', 'Planejamento', 'Engenharia / Projeto', 'Produção / Montagem', 'Qualidade', 'SESMT', 'Equipamentos', 'Cliente', 'Fornecedor', 'Clima / Externo', 'Outro'];
// Setor "Fornecedor" exige dizer QUAL fornecedor (CMM, EJ, GLOBO AÇOS ou outro): fica gravado como "Fornecedor — CMM" e o ranking separa cada um.
const FORN_SEP = ' — ';
function fornecedorDeSetor(txt) {
  const m = String(txt || '').trim().match(/^fornecedor\s*(?:[—–-]\s*(.*))?$/i);
  return m ? { isForn: true, nome: (m[1] || '').trim() } : { isForn: false, nome: '' };
}
function fornecedoresImpacto() { return window.USUARIO_RESTRITO ? [...new Set((M?.empresas || []).map(e => e.nome))] : [...new Set([...(M?.empresas || []).map(e => e.nome), 'CMM', 'EJ', 'GLOBO AÇOS', ...empresasDpExtras()])]; }
function atualizarFornecedorImpacto(f) {
  const box = $('#impFornecedorBox'); if (!box) return;
  const fz = fornecedorDeSetor(f.elements.setor.value);
  box.hidden = !fz.isForn;
  f.elements.fornecedorOutro.hidden = !fz.isForn || f.elements.fornecedorSel.value !== '__outro';
  f.elements.fornecedorSel.required = fz.isForn;
}
const HORAS_POR_DIA = 8;   // jornada: só converte o campo "Tempo perdido" em dias úteis (nada aparece em horas)
const normSetor = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const _setorCanon = new Map(SETORES_IMPACTO.map(s => [normSetor(s), s]));   // 'suprimentos' e 'Suprimentos' viram o mesmo setor
function impactoSetor(i) {
  const t = String(i.setor || '').trim();
  if (!t) return 'Não informado';
  const k = normSetor(t);
  if (!_setorCanon.has(k)) _setorCanon.set(k, t);
  return _setorCanon.get(k);
}
// Dias de impacto = DIAS ÚTEIS (só hora de trabalho; fim de semana não conta e nada aparece em horas):
//  - remessa atrasada: dias úteis entre a data prevista e a chegada real;
//  - impacto lançado: o "Tempo perdido" informado convertido em dias úteis (8 h = 1 dia, 1 semana = 5 dias); sem tempo, a duração em
//    dias úteis da data do impacto até a solução (ou até a data de referência, se aberto).
function diasDoTempo(txt) {
  const t = String(txt || '').toLowerCase().replace(/,/g, '.'), semParenteses = t.replace(/\(.*?\)/g, ' ');
  const base = /\d/.test(semParenteses) ? semParenteses : t;
  let achou = false, d = 0;
  const soma = (re, fator) => { for (const m of base.matchAll(re)) { achou = true; d += parseFloat(m[1]) * fator; } };
  soma(/(\d+(?:\.\d+)?)\s*(?:semanas?|sem)\b/g, 5);
  soma(/(\d+(?:\.\d+)?)\s*(?:dias?|d)\b/g, 1);
  soma(/(\d+(?:\.\d+)?)\s*(?:horas?|hrs?|h)\b/g, 1 / HORAS_POR_DIA);
  soma(/(\d+(?:\.\d+)?)\s*(?:minutos?|min)\b/g, 1 / (60 * HORAS_POR_DIA));
  return achou ? d : null;
}
function diasUteisImpacto(i) {
  if (i.diasUteis != null) return i.diasUteis;
  const t = diasDoTempo(i.tempo);
  if (t != null) return t;
  if (!ehISO(i.data)) return 0;
  const fim = i.solucionado && ehISO(i.solucionado) ? i.solucionado : ref;
  return fim < i.data ? 0 : (diaUtil(i.data) ? 1 : 0) + contarDiasUteis(i.data, fim);
}
// MESMA ATIVIDADE COM VÁRIOS IMPACTOS: não vira outro registro, os dias são somados. Impactos em datas que se sobrepõem ou se seguem (o
// próximo começa até o dia útil seguinte ao fim do anterior) formam UM trecho, contado do início do primeiro ao fim do último; se há
// interrupção entre as datas, cada trecho conta à parte e os dias dos trechos se somam. Só dias úteis.
function proxDiaUtil(d) { let x = add(d, 1); while (!diaUtil(x)) x = add(x, 1); return x; }
function intervaloImpacto(i) {
  if (i._autoRemessa) return ehISO(i.data) ? { ini: add(i.data, 1), fim: i.diasUteis > 0 ? somarDiasUteis(i.data, Math.ceil(i.diasUteis)) : add(i.data, 1) } : null;
  if (!ehISO(i.data)) return null;
  const t = diasDoTempo(i.tempo);
  if (t != null) return { ini: i.data, fim: t > 1 ? somarDiasUteis(i.data, Math.ceil(t) - 1) : i.data };
  const fim = i.solucionado && ehISO(i.solucionado) ? i.solucionado : ref;
  return { ini: i.data, fim: fim < i.data ? i.data : fim };
}
// DIAS REAIS DO CALENDÁRIO: cada impacto vira os dias úteis em que ele valeu, limitados ao período do relatório (lim = {ini, fim}); o dia em
// que há mais de um impacto conta uma vez só (vários serviços parados no mesmo dia = 1 dia) e fração de dia (horas) vale a fração.
// Assim a soma nunca passa dos dias úteis do próprio período.
const _cacheDiasImp = new WeakMap();
function diasPorImpacto(i, lim) {
  const ck = ref + '|' + (lim ? lim.ini + '|' + lim.fim : '');
  let c = _cacheDiasImp.get(i); if (!c) { c = new Map(); _cacheDiasImp.set(i, c); }
  if (c.has(ck)) return c.get(ck);
  const m = new Map(), iv = intervaloImpacto(i);
  if (iv) {
    const t = i._autoRemessa ? null : diasDoTempo(i.tempo);
    let d = iv.ini; while (!diaUtil(d)) d = add(d, 1);
    const dias = []; for (let x = d; x <= iv.fim && dias.length < 1500; x = add(x, 1)) if (diaUtil(x)) dias.push(x);
    if (!dias.length) dias.push(d);
    const fr = t != null ? (t < 1 ? t : (t % 1 || 1)) : 1;
    dias.forEach((x, k) => { if ((!lim || (x >= lim.ini && x <= lim.fim))) m.set(x, k === dias.length - 1 ? fr : 1); });
  }
  c.set(ck, m);
  return m;
}
function unirMapas(maps) { const r = new Map(); maps.forEach(m => m.forEach((w, d) => r.set(d, Math.min(1, (r.get(d) || 0) + w)))); return r; }
const somaMapa = m => { let t = 0; m.forEach(w => { t += w; }); return t; };
const mapaImpactos = (lista, lim) => unirMapas(lista.map(i => diasPorImpacto(i, lim)));
// Sequências de dias úteis seguidos viram um trecho (início do primeiro ao fim do último); com interrupção entre as datas, outro trecho
function trechosDoMapa(m, lista, lim) {
  const tr = [];
  [...m.keys()].sort().forEach(d => {
    const t = tr[tr.length - 1];
    if (t && d <= proxDiaUtil(t.fim)) { t.fim = d; t.dias += m.get(d); } else tr.push({ ini: d, fim: d, dias: m.get(d) });
  });
  const mapas = lista.map(i => [...diasPorImpacto(i, lim).keys()]);
  tr.forEach(t => { t.n = mapas.filter(ds => ds.some(d => d >= t.ini && d <= t.fim)).length; });
  return tr;
}
const atividadeImpactoKey = i => ganNorm(i.servico) || 'SEM ATIVIDADE';
function agruparPor(lista, chave) { const m = new Map(); lista.forEach(x => { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; }
// Um registro por atividade: ocorrências, dias úteis perdidos (trechos unidos), setores, empresas e situação
function resumoImpactosPorAtividade(imp, lim = null) {
  return [...agruparPor(imp, atividadeImpactoKey).values()].map(lista => {
    const mapa = mapaImpactos(lista, lim), trechos = trechosDoMapa(mapa, lista, lim);
    const uniq = xs => [...new Set(xs.filter(Boolean))];
    return { servico: lista[0].servico || 'Sem atividade', data: (trechos[0] || {}).ini || lista[0].data, n: lista.length, dias: somaMapa(mapa), mapa, trechos,
      setores: uniq(lista.map(impactoSetor)), empresas: uniq(lista.flatMap(impactoEmpresas)), abertos: lista.filter(i => !i.solucionado).length, lista };
  }).filter(r => !lim || r.dias > 0).sort((a, b) => b.dias - a.dias || b.n - a.n || String(a.servico).localeCompare(String(b.servico)));
}
const trechosTexto = r => r.trechos.map(t => `${fdA(t.ini)}${t.fim > t.ini ? ' a ' + fdA(t.fim) : ''} (${fmtD(t.dias)}${t.n > 1 ? ', ' + t.n + ' ocorrências unidas' : ''})`).join(' + ');
const fmtD = d => `${nf(d, d % 1 ? 1 : 0)} ${d === 1 ? 'dia útil' : 'dias úteis'}`;
const SEM_EMPRESA = 'Todas / não informada';
// Ranking: setores responsáveis e empresas mais afetadas, em dias úteis de impacto. Efeito cascata: o impacto numa atividade atinge as
// POSTERIORES do fluxo (ex.: estrutura do fechamento → telhas do fechamento…); as empresas dessas atividades sofrem o impacto indireto.
function rankingImpactos(imp, empFiltro = [], lim = null) {
  const mp = lista => mapaImpactos(lista, lim), dd = lista => somaMapa(mp(lista));
  const empresas = new Map(), casc = [];
  const get = e => { let b = empresas.get(e); if (!b) { b = { nome: e, n: 0, dias: 0, indireto: 0, causas: new Map(), dir: new Map(), ind: new Map() }; empresas.set(e, b); } return b; };
  const lstSet = [...agruparPor(imp, impactoSetor).entries()].map(([nome, lista]) => {
    const a = { nome, n: lista.length, dias: dd(lista), abertos: lista.filter(i => !i.solucionado).length, atingidas: new Set() };
    agruparPor(lista, atividadeImpactoKey).forEach(l => {
      const c = impactoCascataDe(l[0]);
      if (c && c.posteriores.length && dd(l) > 0) c.posteriores.forEach(p => a.atingidas.add(p.rotulo || p.nome));
    });
    return a;
  });
  const pares = [];
  imp.forEach(i => { const xs = impactoEmpresas(i); (xs.length ? xs : [SEM_EMPRESA]).filter(e => e === SEM_EMPRESA || !empFiltro.length || empFiltro.includes(e)).forEach(e => pares.push({ e, i })); });
  agruparPor(pares, p => p.e).forEach((ps, e) => {
    const b = get(e), lista = ps.map(p => p.i);
    b.n = lista.length; b.dir = mp(lista); b.dias = somaMapa(b.dir);
    agruparPor(lista, impactoSetor).forEach((ls, st) => b.causas.set(st, { dias: dd(ls), n: ls.length }));
  });
  resumoImpactosPorAtividade(imp, lim).forEach(r => {   // cascata: uma vez por atividade, nos dias em que ela ficou impactada
    const c = impactoCascataDe(r.lista[0]);
    if (!c || !c.posteriores.length || r.dias <= 0) return;
    casc.push({ i: { servico: r.servico, data: r.data, setor: r.setores.join(' / '), empresas: r.empresas.join(' / '), n: r.n }, d: r.dias, c });
    const indiretas = new Set();
    c.posteriores.forEach(p => (p.empresas || []).forEach(e => indiretas.add(e)));
    [...indiretas].filter(e => !r.empresas.includes(e) && (!empFiltro.length || empFiltro.includes(e))).forEach(e => { const b = get(e); b.ind = unirMapas([b.ind, r.mapa]); });
  });
  empresas.forEach(b => { let t = 0; b.ind.forEach((w, d) => { t += Math.max(0, w - (b.dir.get(d) || 0)); }); b.indireto = t; });   // só os dias em que a empresa não estava já impactada diretamente
  const ordem = (x, y) => y.dias - x.dias || y.n - x.n || x.nome.localeCompare(y.nome);
  lstSet.sort(ordem);
  const lstEmp = [...empresas.values()].sort((x, y) => (x.nome === SEM_EMPRESA) - (y.nome === SEM_EMPRESA) || (y.dias + y.indireto) - (x.dias + x.indireto) || y.n - x.n || x.nome.localeCompare(y.nome));   // "sem empresa" é só um balde: fica por último
  lstEmp.forEach(b => {
    const top = [...b.causas.entries()].sort((p, q) => q[1].dias - p[1].dias || q[1].n - p[1].n)[0];
    b.causador = top ? top[0] : '—'; b.causadorDias = top ? top[1].dias : 0; b.causadorN = top ? top[1].n : 0;
  });
  const uteis = lim ? contarDiasUteis(add(lim.ini, -1), lim.fim) : 0;   // dias úteis do período do relatório
  return { setores: lstSet, empresas: lstEmp, cascata: casc, dias: dd(imp), n: imp.length, uteis, atividades: resumoImpactosPorAtividade(imp, lim) };
}
function htmlRankingImpactos(imp, empFiltro = [], lim = null) {
  if (!imp.length) return '<h2>Impacto por setor responsável</h2><p>Sem impactos no período.</p>';
  const r = rankingImpactos(imp, empFiltro, lim), topS = r.setores[0], topE = r.empresas.find(x => x.nome !== SEM_EMPRESA) || r.empresas[0];
  const pct = d => (r.uteis ? d / r.uteis * 100 : 0);   // proporção dos dias úteis do período
  const posic = k => `<span class="pos${k ? ' o' : ''}">${k + 1}</span>`;
  const barra = p => `<div class="bg"><div class="bar" style="width:${nf(Math.min(100, p), 0)}%"></div></div>`;
  const de = d => `${fmtD(d)}${r.uteis ? ' de ' + nf(r.uteis, 0) + ' do período (' + nf(pct(d), 0) + '%)' : ''}`;
  const linhasS = r.setores.map((x, k) => `<tr><td>${posic(k)}</td><td><b>${esc(x.nome)}</b></td><td class="n">${nf(x.n, 0)}</td><td class="n"><b>${fmtD(x.dias)}</b></td><td class="n">${x.atingidas.size ? nf(x.atingidas.size, 0) : '—'}</td><td class="n">${nf(x.abertos, 0)}</td><td>${barra(pct(x.dias))} ${nf(pct(x.dias), 0)}%</td></tr>`).join('');
  const linhasE = r.empresas.map((x, k) => `<tr><td>${x.nome === SEM_EMPRESA ? '—' : posic(k)}</td><td><b>${esc(x.nome)}</b></td><td class="n">${nf(x.n, 0)}</td><td class="n">${x.dias ? fmtD(x.dias) : '—'}</td><td class="n">${x.indireto ? fmtD(x.indireto) : '—'}</td><td class="n"><b>${fmtD(x.dias + x.indireto)}</b></td><td>${barra(pct(x.dias + x.indireto))} ${nf(pct(x.dias + x.indireto), 0)}%</td><td>${esc(x.causador)}${x.causadorDias ? ` (${fmtD(x.causadorDias)})` : ''}</td></tr>`).join('');
  const setsCols = r.setores.map(x => x.nome);
  const linhasM = r.empresas.filter(x => x.nome !== SEM_EMPRESA).map(x => `<tr><td><b>${esc(x.nome)}</b></td>${setsCols.map(n => { const c = x.causas.get(n); return `<td class="n">${c && c.dias ? fmtD(c.dias) : '—'}</td>`; }).join('')}<td class="n"><b>${fmtD(x.dias)}</b></td></tr>`).join('');
  const linhasA = r.atividades.map(x => `<tr><td><b>${esc(x.servico)}</b></td><td class="n">${nf(x.n, 0)}</td><td>${esc(trechosTexto(x))}</td><td class="n"><b>${fmtD(x.dias)}</b></td><td>${esc(x.setores.join(' / '))}</td><td>${esc(x.empresas.join(' / ') || '—')}</td></tr>`).join('');
  const dataNova = (ini, d) => (ini && d > 0 ? fdA(somarDiasUteis(ini, Math.ceil(d))) : '—');
  const linhasC = r.cascata.map(({ i, d, c }) => `<tr><td><b>${esc(i.servico)}</b><div class="nota-rel">${fdA(i.data)} · ${esc(impactoEmpresasTexto(i))} · setor: ${esc(impactoSetor(i))}${i.n > 1 ? ' · ' + i.n + ' ocorrências somadas' : ''}</div></td><td class="n">${fmtD(d)}</td>
      <td>${[...new Set(c.posteriores.map(p => p.etapa))].map(et => `<div><b>${esc(et)}:</b> ${c.posteriores.filter(p => p.etapa === et).map(p => `${esc(p.rotulo || p.nome)}${p.empresas.length ? ' <span class="nota-rel">(' + esc(p.empresas.join('/')) + ')</span>' : ''} ${p.ini ? fdA(p.ini) + ' → <b>' + dataNova(p.ini, d) + '</b>' : '—'}`).join(' · ')}</div>`).join('')}</td></tr>`).join('');
  return `<h2>Impacto por setor responsável — ranking</h2>
    <div class="cards"><div class="card"><div>Setor que mais impactou a obra</div><div class="val">${esc(topS.nome)}</div><div>${nf(topS.n, 0)} impacto(s) · ${de(topS.dias)}</div></div>
      <div class="card"><div>Empresa mais afetada</div><div class="val">${esc(topE.nome)}</div><div>${nf(topE.n, 0)} impacto(s) · ${de(topE.dias + topE.indireto)}${topE.indireto ? ' (' + fmtD(topE.dias) + ' direto + ' + fmtD(topE.indireto) + ' por cascata)' : ''}</div></div>
      <div class="card"><div>Dias do período com algum impacto</div><div class="val">${fmtD(r.dias)}</div><div>${r.uteis ? nf(pct(r.dias), 0) + '% dos ' + nf(r.uteis, 0) + ' dias úteis do período · ' : ''}${nf(r.n, 0)} registro(s)</div></div></div>
    <h3>Ranking dos setores responsáveis — dias do período em que cada setor impactou a obra</h3>
    <table><thead><tr><th>#</th><th>Setor responsável</th><th class="n">Impactos</th><th class="n">Dias úteis impactados</th><th class="n">Atividades atingidas em cascata</th><th class="n">Em aberto</th><th>% dos dias úteis do período</th></tr></thead><tbody>${linhasS}</tbody>
      <tfoot><tr><th colspan="2">Dias do período com algum impacto (sem repetir o mesmo dia)</th><th class="n">${nf(r.n, 0)}</th><th class="n">${fmtD(r.dias)}</th><th></th><th class="n">${nf(soma0(r.setores, x => x.abertos), 0)}</th><th>${r.uteis ? nf(pct(r.dias), 0) + '%' : ''}</th></tr></tfoot></table>
    <h3>Ranking de quem foi mais afetado — dias do período em que cada empresa ficou impactada</h3>
    <table><thead><tr><th>#</th><th>Empresa</th><th class="n">Impactos sofridos</th><th class="n">Dias úteis impactados (direto)</th><th class="n">Dias úteis por cascata</th><th class="n">Total</th><th>% dos dias úteis do período</th><th>Principal setor causador</th></tr></thead><tbody>${linhasE}</tbody></table>
    <h3>Empresa × setor — dias úteis do período em que o setor impactou a empresa</h3>
    <table><thead><tr><th>Empresa</th>${setsCols.map(n => `<th class="n">${esc(n)}</th>`).join('')}<th class="n">Total (sem repetir dia)</th></tr></thead><tbody>${linhasM}</tbody></table>
    <h3>Dias perdidos por atividade (consolidado)</h3>
    <table><thead><tr><th>Atividade</th><th class="n">Ocorrências</th><th>Trechos de impacto (datas · dias úteis)</th><th class="n">Dias úteis perdidos</th><th>Setor(es)</th><th>Empresa(s)</th></tr></thead><tbody>${linhasA}</tbody></table>
    <p class="nota-rel">A atividade com mais de um impacto aparece uma só vez: ocorrências em datas seguidas ou sobrepostas formam um trecho único (do início do primeiro ao fim do último); com interrupção entre as datas, os trechos se somam.</p>
    <h3>Efeito cascata registrado</h3>
    ${r.cascata.length ? `<table><thead><tr><th>Impacto (atividade impactada)</th><th class="n">Dias úteis</th><th>Atividades posteriores atingidas (por etapa do fluxo) · início previsto → início empurrado</th></tr></thead><tbody>${linhasC}</tbody></table>` : '<p>Nenhum impacto do período atinge atividades posteriores do fluxo (ou os serviços não estão mapeados no fluxo da obra).</p>'}
    <p class="nota-rel">Critério: dias ÚTEIS REAIS do calendário, limitados ao período do relatório${lim ? ' (' + fdA(lim.ini) + ' a ' + fdA(lim.fim) + ')' : ''}. Cada dia conta uma vez por setor e por empresa, mesmo que vários serviços tenham sido impactados no mesmo dia (por isso o total nunca passa dos dias úteis do período). Impacto lançado = “Tempo perdido” informado (8 h = 1 dia útil; horas valem a fração do dia) ou, sem tempo, os dias úteis até a solução/referência; remessa atrasada = dias úteis entre a data prevista e a chegada real. Cascata: o impacto numa atividade empurra as posteriores do fluxo pelos mesmos dias úteis; a empresa dessas atividades sofre o impacto indireto nos dias em que não estava já impactada diretamente. Impacto com mais de uma empresa conta integralmente para cada uma; “${SEM_EMPRESA}” reúne impactos sem empresa definida.</p>`;
}

function impactoDeRemessa(r) {
  const materiais = r.itens.slice(0, 5).map(i => `${i.tag} ${nf(i.qtd)}`).join(', ');
  return { _autoRemessa: true, linha: `REM-${r.nome}`, data: r.prevista, servico: 'SUPRIMENTOS', setor: 'Suprimentos', diasUteis: r.diasUteis, empresas: '', motivo: `Remessa ${r.nome} chegou ${r.dias} dia(s) corrido(s) após a data prevista (${r.diasUteis} dia(s) útil(eis))`, tempo: `${r.diasUteis} dia(s) útil(eis)`, quando: r.chegada, paralisacao: materiais ? `Materiais: ${materiais}${r.itens.length > 5 ? '...' : ''}` : 'Remessa com chegada real posterior à prevista', solucionado: r.chegada, _remessa: r };
}
function impactosComAutomaticos() {
  return [...(M.impactos || []), ...remessasAtrasadas().map(impactoDeRemessa)];
}
function efetivoEmpresaDia(emp, data) {
  const e = normEmp(emp);
  const regs = (T.dp_efetivo || []).filter(r => normEmp(r.empresa) === e && r.data === data);
  return { total: soma0(regs, r => r.quantidade || 0), regs };
}
function efetivoImpactoTexto(i) {
  const xs = impactoEmpresas(i);
  if (!xs.length || !ehISO(i.data)) return '—';
  return xs.map(emp => {
    const ef = efetivoEmpresaDia(emp, i.data);
    return `${emp}: ${nf(ef.total,0)}`;
  }).join(' / ');
}
function baixarHtml(nome, html) {
  if (typeof htmlDatasBR === 'function') html = htmlDatasBR(html);   // datas sempre em dd/mm/aaaa
  if (typeof tplProtegerImpressao === 'function') html = tplProtegerImpressao(html);   // sem URL/data/título impressos pelo navegador
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  if (window.navigator && typeof window.navigator.msSaveOrOpenBlob === 'function') {
    window.navigator.msSaveOrOpenBlob(blob, nome);
    return true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
let relImpactosCandidatos = [];
function opcoesRelImpacto(nomes) {
  return [...new Set(nomes.filter(Boolean))].sort((a, b) => a.localeCompare(b))
    .map(nome => `<option value="${esc(nome)}">${esc(nome)}</option>`).join('');
}
function atualizarItensRelImpacto() {
  const ini = $('#relImpIni').value, fim = $('#relImpFim').value;
  const valores = id => [...$('#' + id).selectedOptions].map(o => o.value).filter(Boolean);
  const empresas = valores('relImpEmpresas');
  const causadores = valores('relImpCausador'), servicos = valores('relImpServico').map(ganNorm);
  const situacoes = valores('relImpSituacao'), origens = valores('relImpOrigem');
  const busca = ganNorm($('#relImpBusca').value);
  relImpactosCandidatos = impactosComAutomaticos().filter(i => {
    const p = periodoImpacto(i);
    return p.ini <= fim && p.fim >= ini
      && (!empresas.length || impactoEmpresas(i).some(e => empresas.includes(e)))
      && (!causadores.length || causadores.includes(impactoSetor(i)))
      && (!servicos.length || servicos.includes(ganNorm(i.servico)))
      && (!situacoes.length || situacoes.includes(i.solucionado ? 'solucionado' : 'aberto'))
      && (!origens.length || origens.includes(i._autoRemessa ? 'auto' : 'manual'))
      && (!busca || ganNorm([i.motivo, i.paralisacao, i.solucao].join(' ')).includes(busca));
  }).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  $('#relImpItens').innerHTML = relImpactosCandidatos.map((i, idx) =>
    `<option value="${idx}">${esc([fdA(i.data), impactoSetor(i), i.servico, i.motivo].filter(Boolean).join(' · '))}</option>`).join('');
}
function abrirRelImpacto() {
  const pop = $('#modalRelImp');
  if (!pop) return;
  $('#relImpIni').value = per?.ini || ref;
  $('#relImpFim').value = per?.fim || ref;
  const impactos = impactosComAutomaticos();
  $('#relImpEmpresas').innerHTML = opcoesRelImpacto([...(M.empresas || []).map(e => e.nome), ...impactos.flatMap(impactoEmpresas)]);
  $('#relImpCausador').innerHTML = opcoesRelImpacto(impactos.map(impactoSetor));
  $('#relImpServico').innerHTML = opcoesRelImpacto(impactos.map(i => i.servico));
  for (const id of ['relImpSituacao', 'relImpOrigem', 'relImpBusca']) $('#' + id).value = '';
  atualizarItensRelImpacto();
  const hd = $('#relImpHD'); if (hd && !hd.value) hd.value = relImpValorHD() ? String(relImpValorHD()).replace('.', ',') : '';
  pop.hidden = false;
  document.body.classList.add('modal-aberto');
  setTimeout(() => $('#relImpIni')?.focus(), 50);
}
function fecharRelImpactoPopup() {
  const pop = $('#modalRelImp');
  if (pop) pop.hidden = true;
  document.body.classList.remove('modal-aberto');
}
function gerarRelImpactoPopup(tipo) {
  const ini = $('#relImpIni')?.value || per?.ini || ref;
  const fim = $('#relImpFim')?.value || per?.fim || ref;
  if (!ehISO(ini) || !ehISO(fim) || fim < ini) return toast('Informe um período válido para o relatório.', true);
  try {
    if (tipo === 'cliente') {
      const hd = Number(String($('#relImpHD')?.value || '0').replace(/\./g, '').replace(',', '.')) || 0;
      try { localStorage.setItem('relImpHD', String(hd)); } catch (e) {}
      baixarRelImpactoCliente(ini, fim, hd);
    } else {
      const selecionadas = [...($('#relImpEmpresas')?.selectedOptions || [])].map(o => o.value).filter(Boolean);
      const secoes = [...document.querySelectorAll('#relImpSecoes input:checked')].map(c => c.value);
      if (!secoes.length) return toast('Marque ao menos uma seção do relatório geral.', true);
      const semRemessa = !secoes.includes('remessas');
      const itens = [...$('#relImpItens').selectedOptions].map(o => relImpactosCandidatos[Number(o.value)]);
      const impactos = (itens.length ? itens : relImpactosCandidatos).filter(i => !(semRemessa && i._autoRemessa));
      if (!impactos.length) return toast('Nenhum impacto corresponde aos filtros.', true);
      baixarRelImpacto(ini, fim, selecionadas, { secoes, semRemessa, impactos });
    }
    fecharRelImpactoPopup();
  } catch (err) {
    console.error('Erro ao gerar relatório de impactos', err);
    toast(`Erro ao gerar relatório: ${err?.message || err}`, true, 7000);
  }
}
// Impacto "do cliente": setor Cliente ou fornecedor EXTERNO (setor "Fornecedor — X" em que X não é empresa da obra: EJ, CMM, GLOBO AÇOS…).
// Remessa atrasada (automática), suprimentos, produção, planejamento e as terceirizadas ficam de fora.
function impactoEhDoCliente(i) {
  if (i._autoRemessa) return false;
  const st = ganNorm(impactoSetor(i));
  if (st.includes('CLIENTE')) return true;
  const fz = fornecedorDeSetor(i.setor);
  if (!fz.isForn || !fz.nome) return false;
  const internas = new Set([...(M.empresas || []).map(e => ganNorm(e.nome)), 'EJ', 'CMM', 'GLOBO ACOS', 'ROTULA']);
  return !internas.has(ganNorm(fz.nome));
}
function relImpValorHD() { try { return Number(localStorage.getItem('relImpHD')) || 0; } catch (e) { return 0; } }
function baixarRelImpactoCliente(ini, fim, valorHD) {
  const lim = { ini, fim: minD(fim, ref) };
  const imp = impactosComAutomaticos().filter(impactoEhDoCliente).filter(i => { const p = periodoImpacto(i); return p.ini <= fim && p.fim >= ini; })
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const usos = ratear((T.usos || []).filter(u => u.data && u.data >= ini && u.data <= fim));
  const dp = (T.dp_efetivo || []).filter(d => d.data && d.data >= ini && d.data <= fim);
  const efet = (emp, d) => soma0(dp.filter(x => x.data === d && normEmp(x.empresa) === emp), x => x.quantidade || 0);
  const equip = (emp, d) => soma0(usos.filter(u => u.data === d && normEmp(u.empAjust) === emp), u => (u.custoR || 0) + (u.combR || 0));
  const porEmp = new Map();
  const linhas = imp.map(i => {
    const dias = diasPorImpacto(i, lim);
    const emps = impactoEmpresas(i).map(normEmp);
    const alvo = emps.length ? emps : [...new Set((M.empresas || []).map(e => normEmp(e.nome)))];
    let hd = 0, eq = 0;
    alvo.forEach(e => {
      let hdE = 0, eqE = 0;
      dias.forEach((f, d) => { hdE += efet(e, d) * f; eqE += equip(e, d) * f; });
      const mo = +(hdE * valorHD).toFixed(2), eqR = +eqE.toFixed(2);
      const o = porEmp.get(e) || { emp: e, n: 0, dias: 0, hd: 0, mo: 0, eq: 0 };
      if (hdE || eqE || emps.length) { o.n++; o.dias += somaMapa(dias); o.hd += hdE; o.mo += mo; o.eq += eqR; porEmp.set(e, o); }
      hd += hdE; eq += eqR;
    });
    const mo = +(hd * valorHD).toFixed(2);
    return { i, dias: somaMapa(dias), emps: emps.length ? emps.join(' / ') : 'Todas', hd, mo, eq: +eq.toFixed(2), tot: +(mo + eq).toFixed(2) };
  });
  const tDias = somaMapa(mapaImpactos(imp, lim)), tHD = soma0(linhas, l => l.hd), tMO = soma0(linhas, l => l.mo), tEq = soma0(linhas, l => l.eq);
  const causa = i => { const fz = fornecedorDeSetor(i.setor); return fz.isForn ? `Fornecedor externo — ${fz.nome}` : impactoSetor(i); };
  const nd = v => nf(v, v % 1 ? 1 : 0);
  const css = `<style>body{font-family:Arial,sans-serif;margin:28px;color:#111}h2{font-size:15px;margin:24px 0 8px;text-transform:uppercase}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:8px}th,td{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.card{border:1px solid #ddd;border-radius:8px;padding:10px}.val{font-size:18px;font-weight:700}.nota-rel{color:#555;font-size:11px}tfoot th{background:#e9edf3}</style>`;
  const rows = linhas.map(l => `<tr><td>${fdA(l.i.data)}</td><td>${esc(causa(l.i))}</td><td>${esc(l.i.servico || '')}</td><td>${esc(l.i.motivo || '')}${l.i.paralisacao ? `<div class="nota-rel">${esc(l.i.paralisacao)}</div>` : ''}</td><td>${esc(l.emps)}${(() => { const cc = impactoCascataDe(l.i); const c = cc && cc.posteriores.length ? cascataTexto(cc, 4) : ''; return c ? `<div class="nota-rel">em cascata: ${esc(c)}</div>` : ''; })()}</td><td class="n">${nd(l.dias)}</td><td class="n">${nd(l.hd)}</td><td class="n">${rs2(l.mo)}</td><td class="n">${rs2(l.eq)}</td><td class="n"><b>${rs2(l.tot)}</b></td><td>${l.i.solucionado ? `Solucionado ${fdA(l.i.solucionado)}` : 'Em aberto'}</td></tr>`).join('') || '<tr><td colspan="11">Nenhum impacto causado pelo cliente ou por fornecedor externo no período.</td></tr>';
  const rowsEmp = [...porEmp.values()].sort((a, b) => (b.mo + b.eq) - (a.mo + a.eq)).map(o => `<tr><td>${esc(o.emp)}</td><td class="n">${o.n}</td><td class="n">${nd(o.hd)}</td><td class="n">${rs2(o.mo)}</td><td class="n">${rs2(o.eq)}</td><td class="n"><b>${rs2(o.mo + o.eq)}</b></td></tr>`).join('') || '<tr><td colspan="6">—</td></tr>';
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="tpl-publico" content="cliente"><title>Relatório de impactos do cliente</title>${css}</head><body><h1>Relatório de impactos do cliente</h1><p class="sub">Período: <b>${fdA(ini)} a ${fdA(fim)}</b> · Impactos causados pelo cliente ou por fornecedores externos · Gerado em ${fdA(hoje())}</p>
<div class="cards"><div class="card"><div>Impactos</div><div class="val">${imp.length}</div></div><div class="card"><div>Dias úteis impactados</div><div class="val">${nd(tDias)}</div></div><div class="card"><div>Homem-dia parado</div><div class="val">${nd(tHD)}</div></div><div class="card"><div>Custo estimado</div><div class="val">${rs2(tMO + tEq)}</div></div></div>
<h2>Impactos e custos</h2><table><thead><tr><th>Data</th><th>Causado por</th><th>Serviço</th><th>Motivo / efeito</th><th>Quem sofreu</th><th class="n">Dias úteis</th><th class="n">Homem-dia</th><th class="n">Mão de obra</th><th class="n">Equipamentos</th><th class="n">Custo total</th><th>Situação</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="5">Total</th><th class="n">${nd(tDias)}</th><th class="n">${nd(tHD)}</th><th class="n">${rs2(tMO)}</th><th class="n">${rs2(tEq)}</th><th class="n">${rs2(tMO + tEq)}</th><th></th></tr></tfoot></table>
<h2>Custo por empresa que sofreu o impacto</h2><table><thead><tr><th>Empresa</th><th class="n">Impactos</th><th class="n">Homem-dia</th><th class="n">Mão de obra</th><th class="n">Equipamentos</th><th class="n">Total</th></tr></thead><tbody>${rowsEmp}</tbody></table>
<p class="nota-rel">Custo estimado nos dias úteis de cada impacto dentro do período: mão de obra = efetivo lançado no DP das empresas atingidas × ${rs2(valorHD)} por homem-dia; equipamentos = uso e abastecimento lançados por essas empresas nesses dias. Impacto de meio dia conta a fração. Dias com dois impactos ao mesmo tempo podem ser contados em ambos.</p></body></html>`;
  reAbrirPrevia(html, `relatorio_impactos_cliente_${ini}_${fim}.html`, `Relatório de impactos do cliente · ${fdA(ini)} a ${fdA(fim)}`);
}
// Perfilagem, instalação de telhas e fechamento (telhas) da Globo são medidos em m² pelo catálogo do BM. O relatório usa o mesmo previsto e realizado
// do Dashboard cliente e do Avanço físico (item do cronograma do cliente: contrato em m² ÷ dias úteis; realizado = lançamentos de produção).
function relItemCatalogoM2(serv) {
  const s = ganNorm(serv);
  const chave = s.includes('PERFILAG') || s.includes('PERFILAC') ? 'PERFILACAO' : ehTelhar(s) || s.includes('INSTALACAO DE TELHA') ? 'INSTALACAO DE TELHAS' : s === 'FECHAMENTO' || s.includes('FECHAMENTO LATERAL TELHA') ? 'FECHAMENTO' : null;
  if (!chave) return null;
  const achado = (M.cliente || []).map(clienteComFontes).find(c => c.fonte_catalogo && c.qtd > 0 && (clienteFonte(c)?.chave || ganNorm(c.servico)) === chave);
  if (achado) return achado;
  // cadastro do cliente com outro nome (ex.: "PERFILAGEM DE TELHAS"): aplica a mesma fonte do catálogo, com as datas e a meta da própria linha
  const c0 = (M.cliente || []).find(c => faseItem(c.frente) === '1' && (chave === 'PERFILACAO' ? /PERFILAG|PERFILAC/.test(ganNorm(c.servico)) : (clienteFonte(c)?.chave || ganNorm(c.servico)).includes(chave)));
  const it = c0 ? clienteComFontes({ ...c0, servico: chave }) : null;
  return it && it.fonte_catalogo && it.qtd > 0 ? it : null;
}
// Serviços de telha da Globo Aços (instalação de telhas, perfilagem, fechamento) no Painel, Faróis e Tendências: previsto e realizado em m²,
// iguais aos do Dashboard cliente / Avanço físico (contrato do catálogo do BM; realizado = maior entre lançamentos e BM). A meta semanal
// cadastrada é em telhas e não serve para comparar com o realizado em m². Devolve null para outro serviço ou empresa (usa a meta cadastrada).
function telharM2(empNome, serv, ini, fim) {
  if (ganNorm(empNome) !== 'GLOBO ACOS') return null;
  const it = relItemCatalogoM2(serv);
  if (!it || fim < ini) return null;
  return { prev: Math.max(0, prevCliente(it, fim) - prevCliente(it, add(ini, -1))), real: realizadoPeriodoItem(it, empNome, ini, fim), un: 'm²' };
}
// Previsto de UMA empresa numa atividade do cronograma do cliente: meta do cliente (contrato ÷ dias úteis) × dias úteis do período até a data
// limite (hoje), dividido pelo número de empresas que executam o serviço (Premontagem: EJ e CMM = metade cada). Sem item no cronograma
// do cliente (ou empresa que não executa o serviço): null e vale a meta cadastrada da empresa.
function previstoClienteDaEmpresa(serv, emp, ini, lim) {
  const alvo = ganNorm(serv);
  const exec = M.empresas.filter(e => (e.servicos || []).some(sv => ganNorm(sv.nome) === alvo)).map(e => e.nome);
  const doCat = relItemCatalogoM2(serv);
  if (doCat ? ganNorm(emp) !== 'GLOBO ACOS' : !exec.includes(emp)) return null;   // catálogo m² é só da Globo; os demais, só empresas que têm o serviço
  const donos = doCat ? [emp] : exec;
  let item = doCat;
  if (!item) {
    const itens = (M.cliente || []).map(clienteComFontes).filter(c => c.qtd > 0 && (ganNorm(c.servico) === alvo || (c.servico_exib && ganNorm(c.servico_exib) === alvo)));
    item = itens.find(c => faseItem(c.frente) === '1') || itens[0] || null;
  }
  if (!item || !item.meta_dia) return null;
  const total = lim < ini ? 0 : Math.max(0, prevCliente(item, lim) - prevCliente(item, add(ini, -1)));
  const n = Math.max(1, donos.length);
  return { item, m2: !!doCat, n, previsto: total / n };
}
function baixarRelImpacto(ini, fim, empFiltro = [], opc = {}) {
  const sec = k => !opc.secoes || opc.secoes.includes(k);   // seções escolhidas na janela (relatório geral editável)
  if (typeof PL !== 'undefined') PL._atv = null;   // efeito cascata usa o cronograma atual
  const modelo = M || { empresas: [], metas: [], impactos: [] };
  const tabelas = T || {};
  const empsBase = [...new Set((modelo.empresas || []).map(e => e.nome).filter(Boolean))];
  const empsRel = empFiltro.length ? empFiltro : empsBase;
  const imp = (opc.impactos || impactosComAutomaticos()).filter(i => !(opc.semRemessa && i._autoRemessa)).filter(i => {
    const p = periodoImpacto(i), xs = impactoEmpresas(i);
    const cruza = p.ini <= fim && p.fim >= ini;
    const empOk = !empFiltro.length || !xs.length || xs.some(e => empFiltro.includes(e));
    return cruza && empOk;
  }).sort((a,b)=>String(a.data).localeCompare(String(b.data)));
  const servicos = [...new Map(imp.map(i => i.servico).filter(Boolean).map(sv => [ganNorm(sv), sv])).values()];   // sem repetir o mesmo serviço escrito de outro jeito (caixa/acento)
  const prodRows = [];
  empsRel.forEach(emp => servicos.forEach(serv => {
    const cli = previstoClienteDaEmpresa(serv, emp, ini, minD(fim, ref));   // meta do cliente × dias úteis até hoje, dividida entre as empresas que executam o serviço
    if (cli) {
      const real = cli.m2 ? realizadoPeriodoItem(cli.item, emp, ini, fim) : prodServico(serv, emp, ini, fim);   // Globo em m² (catálogo), demais pela produção da própria empresa
      if (real || cli.previsto) prodRows.push({ emp, serv, real, previsto: cli.previsto, pct: cli.previsto ? real / cli.previsto * 100 : null, un: cli.m2 ? 'm²' : '', empresas: cli.n });
      return;
    }
    const real = prodServico(serv, emp, ini, fim);
    const metas = (modelo.metas || []).filter(m => m.empresa === emp && m.servico === serv && m.fim >= ini && m.inicio <= fim);
    const previsto = soma0(metas, m => prevMeta(m, ini, fim));
    if (real || previsto) prodRows.push({ emp, serv, real, previsto, pct: previsto ? real / previsto * 100 : null });
  }));
  const usos = ratear((tabelas.usos || []).filter(u => u.data && u.data >= ini && u.data <= fim)).filter(r => empsRel.includes(r.empAjust));
  const dp = (tabelas.dp_efetivo || []).filter(d => d.data && d.data >= ini && d.data <= fim && empsRel.includes(normEmp(d.empresa)));
  const css = `<style>body{font-family:Arial,sans-serif;margin:28px;color:#111}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px;text-transform:uppercase}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:8px}th,td{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}.sub{color:#555}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.card{border:1px solid #ddd;border-radius:8px;padding:10px}.val{font-size:18px;font-weight:700}.no-print{margin-bottom:12px}h3{font-size:13px;margin:16px 0 4px}.card .val{margin:2px 0}.bg{display:inline-block;vertical-align:middle;background:#e5e9f0;border-radius:5px;width:120px;height:10px}.bar{height:10px;border-radius:5px;background:#b91c1c}.pos{display:inline-block;width:22px;height:22px;border-radius:50%;background:#b91c1c;color:#fff;text-align:center;line-height:22px;font-weight:700;font-size:11px}.pos.o{background:#64748b}.nota-rel{color:#555;font-size:11px}tfoot th{background:#e9edf3}@media print{.no-print{display:none}body{margin:12mm}.bar,.pos,.bg{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style>`;
  const totalEquip = soma0(usos, u => (u.custoR || 0) + (u.combR || 0));
  const totalPessoasDia = soma0(dp, d => d.quantidade || 0);
  const remAtr = remessasAtrasadas().filter(r => r.chegada >= ini && r.chegada <= fim);
  const limRel = { ini, fim: minD(fim, ref) };   // período do relatório: os dias de impacto nunca passam dele
  const rowsImp = imp.map(i => `<tr><td>${fdA(i.data)}</td><td>${esc(impactoEmpresasTexto(i))}</td><td>${esc(i.servico)}</td><td>${esc(impactoSetor(i))}</td><td>${esc(i.motivo)}</td><td class="n"><b>${nf(somaMapa(diasPorImpacto(i, limRel)), somaMapa(diasPorImpacto(i, limRel)) % 1 ? 1 : 0)}</b></td><td>${esc(efetivoImpactoTexto(i))}</td><td>${esc(i.paralisacao || '')}</td><td>${esc(cascataTexto(impactoCascataDe(i), 4))}</td><td>${i.solucionado ? `${fdA(i.solucionado)}${i.solucionado_por ? `<br>por ${esc(i.solucionado_por)}` : ''}${i.solucao ? `<br><span class="nota-rel">${esc(i.solucao)}</span>` : ''}` : 'Em aberto'}</td></tr>`).join('') || '<tr><td colspan="10">Sem impactos no período.</td></tr>';
  const rowsRemAtr = remAtr.map(r => `<tr><td>${esc(r.nome)}</td><td>${fdA(r.prevista)}</td><td>${fdA(r.chegada)}</td><td class="n">${nf(r.dias,0)}</td><td class="n"><b>${nf(r.diasUteis,0)}</b></td><td class="n">${nf(r.qtdTotal,1)}</td><td>${esc(r.itens.slice(0,8).map(i => i.tag + ' (' + nf(i.qtd,1) + ')').join(', '))}${r.itens.length > 8 ? '...' : ''}</td></tr>`).join('') || '<tr><td colspan="7">Sem remessas em atraso no período.</td></tr>';
  const rowsProd = prodRows.map(r => `<tr><td>${esc(r.emp)}</td><td>${esc(cap(r.serv))}</td><td class="n">${nf(r.previsto,1)}${r.un ? ' ' + r.un : ''}</td><td class="n">${nf(r.real,1)}${r.un ? ' ' + r.un : ''}</td><td class="n">${r.pct == null ? '—' : nf(r.pct,1)+'%'}</td></tr>`).join('') || '<tr><td colspan="5">Sem produtividade para as atividades impactadas.</td></tr>';
  const empsEquip = [...new Set(usos.map(u => normEmp(u.empAjust)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const porEq = new Map();
  usos.forEach(u => {
    const emp = normEmp(u.empAjust);
    const eqNome = String(u.equipamento || 'NÃO INFORMADO').trim() || 'NÃO INFORMADO';
    const eqKey = ganNorm(eqNome);
    const o = porEq.get(eqKey) || { eq:eqNome.toUpperCase(), porEmp:{}, total:0 };
    const custo = (u.custoR || 0) + (u.combR || 0);
    o.porEmp[emp] = (o.porEmp[emp] || 0) + custo;
    o.total += custo;
    porEq.set(eqKey, o);
  });
  const headEqTot = `<tr><th>Equipamento</th>${empsEquip.map(e => `<th class="n">${esc(e)}</th>`).join('')}<th class="n">Total</th></tr>`;
  const rowsEqTot = [...porEq.values()].sort((a,b)=>b.total-a.total || a.eq.localeCompare(b.eq)).map(o => `<tr><td>${esc(o.eq)}</td>${empsEquip.map(e => `<td class="n">${rs(o.porEmp[e] || 0)}</td>`).join('')}<td class="n"><b>${rs(o.total)}</b></td></tr>`).join('') || `<tr><td colspan="${empsEquip.length + 2}">Sem totais de equipamento.</td></tr>`;
  const footEqTot = empsEquip.length ? `<tfoot><tr><th>Total por empresa</th>${empsEquip.map(e => `<th class="n">${rs(soma0([...porEq.values()], o => o.porEmp[e] || 0))}</th>`).join('')}<th class="n">${rs(soma0([...porEq.values()], o => o.total))}</th></tr></tfoot>` : '';
  const porDpDiaEmp = new Map(); dp.forEach(d => { const emp = normEmp(d.empresa); const k = `${d.data}|${emp}`; const o = porDpDiaEmp.get(k) || { data:d.data, empresa:emp, total:0 }; o.total += d.quantidade || 0; porDpDiaEmp.set(k, o); });
  // Pessoal por dia: uma linha por data, uma coluna por empresa (quantidade lançada no DP) e o total do efetivo no dia.
  const empsDP = empsRel.filter(e => [...porDpDiaEmp.values()].some(o => o.empresa === e));
  const diasDP = [...new Set([...porDpDiaEmp.values()].map(o => o.data))].sort();
  const efDiaEmp = (data, emp) => (porDpDiaEmp.get(`${data}|${emp}`) || {}).total || 0;
  const impNoDia = data => imp.filter(i => { const pi = periodoImpacto(i); return pi.ini <= data && pi.fim >= data; }).length;
  const totDia = data => soma0(empsDP, e => efDiaEmp(data, e));
  const DIAS_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const rowsDP = diasDP.map(dt => `<tr><td><b>${fdA(dt)}</b> <span class="nota-rel">${DIAS_CURTO[dU(dt).getUTCDay()]}</span></td>${empsDP.map(e => { const v = efDiaEmp(dt, e); return `<td class="n">${v ? nf(v, 0) : '—'}</td>`; }).join('')}<td class="n"><b>${nf(totDia(dt), 0)}</b></td><td class="n">${impNoDia(dt) || '—'}</td></tr>`).join('') || `<tr><td colspan="${empsDP.length + 3}">Sem pessoal lançado no período.</td></tr>`;
  const headDP = `<tr><th>Data</th>${empsDP.map(e => `<th class="n">${esc(e)}</th>`).join('')}<th class="n">Total do efetivo no dia</th><th class="n">Impactos em andamento</th></tr>`;
  const footDP = diasDP.length ? `<tfoot><tr><th>Total (homem-dia)</th>${empsDP.map(e => `<th class="n">${nf(soma0(diasDP, d => efDiaEmp(d, e)), 0)}</th>`).join('')}<th class="n">${nf(soma0(diasDP, totDia), 0)}</th><th></th></tr>
    <tr><th>Média por dia lançado</th>${empsDP.map(e => { const ds = diasDP.filter(d => efDiaEmp(d, e)); return `<th class="n">${ds.length ? nf(soma0(ds, d => efDiaEmp(d, e)) / ds.length, 1) : '—'}</th>`; }).join('')}<th class="n">${nf(soma0(diasDP, totDia) / diasDP.length, 1)}</th><th></th></tr>
    <tr><th>Pico no período</th>${empsDP.map(e => `<th class="n">${nf(Math.max(0, ...diasDP.map(d => efDiaEmp(d, e))), 0)}</th>`).join('')}<th class="n">${nf(Math.max(0, ...diasDP.map(totDia)), 0)}</th><th></th></tr></tfoot>` : '';
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de impactos</title>${css}</head><body><button class="no-print" onclick="window.print()">Imprimir / salvar PDF</button><h1>Relatório de impactos</h1><p class="sub">Período: <b>${fdA(ini)} a ${fdA(fim)}</b> · Empresas: <b>${esc(empsRel.join(' / '))}</b> · Gerado em ${fdA(hoje())}</p>${sec('cards') ? `<div class="cards"><div class="card"><div>Impactos</div><div class="val">${imp.length}</div></div><div class="card"><div>Atividades impactadas</div><div class="val">${servicos.length}</div></div><div class="card"><div>Custo equipamentos</div><div class="val">${rs(totalEquip)}</div></div><div class="card"><div>Efetivo lançado</div><div class="val">${nf(totalPessoasDia,0)}</div></div></div>` : ''}${sec('ranking') ? `${htmlRankingImpactos(imp, empFiltro, { ini, fim: minD(fim, ref) })}` : ''}${sec('impactos') ? `<h2>Impactos</h2><table><thead><tr><th>Data</th><th>Empresas</th><th>Serviço</th><th>Setor responsável</th><th>Motivo</th><th class="n">Dias úteis no período</th><th>Efetivo no dia</th><th>Efeito</th><th>Efeito cascata</th><th>Situação · como foi solucionado · por quem</th></tr></thead><tbody>${rowsImp}</tbody></table>` : ''}${sec('remessas') ? `<h2>Remessas em atraso</h2><table><thead><tr><th>Remessa</th><th>Prevista</th><th>Chegada real</th><th class="n">Dias corridos</th><th class="n">Dias úteis (impacto)</th><th class="n">Qtd.</th><th>Materiais</th></tr></thead><tbody>${rowsRemAtr}</tbody><tfoot><tr><th colspan="3">Dias úteis do período com remessa em atraso (sem repetir o mesmo dia)</th><th class="n">—</th><th class="n">${nf(somaMapa(mapaImpactos(remAtr.map(impactoDeRemessa), limRel)),0)}</th><th class="n">${nf(soma0(remAtr, r => r.qtdTotal),1)}</th><th></th></tr></tfoot></table>` : ''}${sec('produtividade') ? `<h2>Produtividade das empresas nas atividades impactadas</h2><table><thead><tr><th>Empresa</th><th>Atividade</th><th class="n">Previsto</th><th class="n">Realizado</th><th class="n">Ating.</th></tr></thead><tbody>${rowsProd}</tbody></table>${prodRows.some(r => r.un) ? '<p class="nota-rel">Atividades em m² (perfilagem, telhar e fechamento): previsto = cronograma do cliente no período (contrato do catálogo do BM ÷ dias úteis, limitado ao contrato) e realizado = maior entre lançamentos e BM — o mesmo critério do Dashboard cliente e do Avanço físico.</p>' : ''}` : ''}${sec('equipamentos') ? `<h2>Total de equipamentos no período</h2><table><thead>${headEqTot}</thead><tbody>${rowsEqTot}</tbody>${footEqTot}</table>` : ''}${sec('pessoal') ? `<h2>Pessoal por dia</h2><table><thead>${headDP}</thead><tbody>${rowsDP}</tbody>${footDP}</table><p class="nota-rel">Efetivo lançado no DP por empresa em cada data do período. “Impactos em andamento” = impactos abertos naquele dia (da data do impacto até a solução).</p>` : ''}</body></html>`;
  reAbrirPrevia(html, `relatorio_impactos_${ini}_${fim}.html`, `Relatório de impactos · ${fdA(ini)} a ${fdA(fim)}`);   // visualização antes de baixar
}
// empresas criadas só no lançamento do efetivo (Pessoal › + Nova empresa): entram também em Consumo e Impactos
function empresasDpExtras() {
  const cad = new Set((M.empresas || []).map(e => normEmp(e.nome)));
  const fixas = obraLegada() ? ['EJ', 'CMM', 'GLOBO AÇOS', ...Object.keys(bmAvancoCfg())].map(normEmp) : [];
  return [...new Set((T.dp_efetivo || []).map(r => normEmp(r.empresa)).filter(n => n && n !== 'RÓTULA' && !cad.has(n) && !fixas.includes(n)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
function dpEmpresas() {
  const nomes = new Set((M.empresas || []).map(e => e.nome).filter(Boolean));
  nomes.add('RÓTULA');
  (T.dp_efetivo || []).forEach(r => { if (r.empresa) nomes.add(normEmp(r.empresa)); });
  return [...nomes].sort((a,b)=>(COR_EMP[a] ? 0 : 1) - (COR_EMP[b] ? 0 : 1) || a.localeCompare(b));
}
function dpFuncoes(linhas) {
  return [...new Set(linhas.map(r => String(r.funcao || '').trim().toUpperCase()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}
function dpRegistros(emp, data, funcao) {
  return (T.dp_efetivo || []).filter(r => normEmp(r.empresa) === emp && r.data === data && String(r.funcao || '').trim().toUpperCase() === funcao);
}
function renderDP() {
  if (typeof dpSubAplicar === 'function') dpSubAplicar();   // sub-abas do SESMT (Colaboradores, ASO…) dentro de Pessoal
  const emps = dpEmpresas();
  const todas = T.dp_efetivo || [];
  if (!dpEmpSel || !emps.includes(dpEmpSel)) dpEmpSel = emps[0] || '';
  const seg = $('#segDpEmp');
  if (seg) seg.innerHTML = emps.map(n => {
    const total = soma0(todas.filter(r => normEmp(r.empresa) === n), r => r.quantidade || 0);
    return `<button data-dp-emp="${esc(n)}" class="${n === dpEmpSel ? 'ativa' : ''}" style="--c:${corEmp(n)}">${esc(n)}${total ? ` <span class="contador">${nf(total,0)}</span>` : ''}</button>`;
  }).join('');
  const linhasEmp = todas.filter(r => normEmp(r.empresa) === dpEmpSel && r.data);
  const funcoes = dpFuncoes(linhasEmp);
  const datas = datasMes(ref);
  const totalEmp = soma0(linhasEmp, r => r.quantidade || 0);
  const dias = datas.length;
  const resumo = $('#dpResumo'); if (resumo) resumo.textContent = dpEmpSel ? `${dpEmpSel}: ${nf(totalEmp,0)} pessoa(s) lançada(s) · mês ${fdA(inicioMes(ref))} a ${fdA(fimMes(ref))}` : 'Sem empresas cadastradas.';
  const titulo = $('#dpTitulo'); if (titulo) titulo.innerHTML = dpEmpSel ? `Pessoal — <span class="emp-tag" style="--c:${corEmp(dpEmpSel)}">${esc(dpEmpSel)}</span>` : 'Pessoal';
  if (!emps.length) { $('#tabDP').innerHTML = '<tbody><tr><td class="vazio">Nenhuma empresa cadastrada para lançar pessoal.</td></tr></tbody>'; return; }
  if (!funcoes.length) { $('#tabDP').innerHTML = '<tbody><tr><td class="vazio">Nenhuma função cadastrada para esta empresa. Use + Adicionar nova função para criar a primeira coluna.</td></tr></tbody>'; return; }
  const head = `<thead><tr><th>Dia</th>${funcoes.map(f => `<th class="n">${esc(cap(f))}</th>`).join('')}<th class="n">Total do dia</th><th>Obs. / registros</th></tr></thead>`;
  const body = datas.length ? datas.map(d => {
    let totalDia = 0;
    const obs = [];
    const cells = funcoes.map(f => {
      const regs = dpRegistros(dpEmpSel, d, f);
      const q = soma0(regs, r => r.quantidade || 0);
      totalDia += q;
      regs.forEach(r => { if (r.obs) obs.push(r.obs); });
      return `<td class="n"><input class="dp-qtd" type="text" inputmode="decimal" data-dp-data="${esc(d)}" data-dp-emp="${esc(dpEmpSel)}" data-dp-funcao="${esc(f)}" data-dp-linhas="${esc(regs.map(r => r.linha).join(','))}" value="${q ? esc(String(q).replace('.', ',')) : ''}" placeholder="0"></td>`;
    }).join('');
    return `<tr><td><b>${fdA(d)}</b><br><span class="nota">${diaSemana(d)}</span></td>${cells}<td class="n"><b>${nf(totalDia,0)}</b></td><td class="sub">${esc([...new Set(obs)].join(' · '))}</td></tr>`;
  }).join('') : `<tr><td colspan="${funcoes.length + 3}" class="vazio">Nenhuma função cadastrada para ${esc(dpEmpSel)}. Use + Adicionar nova função.</td></tr>`;
  $('#tabDP').innerHTML = head + '<tbody>' + body + '</tbody>';
}
async function salvarCelulaDP(inp) {
  const emp = inp.dataset.dpEmp, data = inp.dataset.dpData, funcao = inp.dataset.dpFuncao;
  let raw = String(inp.value || '').trim();
  if (raw && raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.');
  const q = raw === '' ? 0 : Number(raw);
  if (!data || !emp || !funcao || !isFinite(q) || q < 0) { toast('Informe uma quantidade válida de pessoal.', true); renderDP(); return; }
  const existentes = dpRegistros(emp, data, funcao);
  try {
    if (q > 0) {
      const primeiro = existentes[0];
      await postar(API + 'registro', { tabela: 'dp_efetivo', linha: primeiro?.linha || null, campos: { data, empresa: emp, funcao, quantidade: q, obs: primeiro?.obs || null } });
      for (const extra of existentes.slice(1)) await postar(API + 'registro', { tabela: 'dp_efetivo', linha: extra.linha, excluir: true });
    } else {
      for (const r of existentes) await postar(API + 'registro', { tabela: 'dp_efetivo', linha: r.linha, excluir: true });
    }
    await carregar();
    toast('Pessoal atualizado');
  } catch (err) { toast(err.message || 'Erro ao salvar pessoal.', true); renderDP(); }
}

// ------------------------------------------------------------ RELATÓRIO DP
let relDPConfirmar = null;
function abrirRelDP(aoConfirmar = null) {
  if (relDPConfirmar) relDPConfirmar(null);
  relDPConfirmar = typeof aoConfirmar === "function" ? aoConfirmar : null;
  const pop = $('#modalRelDP');
  if (!pop) {
    const cb = relDPConfirmar; relDPConfirmar = null;
    if (cb) { cb(null); toast("Não foi possível abrir o período. Atualize o sistema e tente novamente.", true); return; }
    return baixarRelDP(inicioMes(ref), fimMes(ref), []);
  }
  const avancar = $("#btnGerarRelDP");
  if (avancar) { avancar.dataset.rotuloRel ||= avancar.textContent; avancar.textContent = relDPConfirmar ? "Continuar para o Redmine" : avancar.dataset.rotuloRel; }
  pop.onkeydown = ev => { if (ev.key === "Escape" && relDPConfirmar) { ev.preventDefault(); fecharRelDPPopup(); } };
  $('#relDPIni').value = inicioMes(ref);
  $('#relDPFim').value = fimMes(ref);
  const sel = $('#relDPEmpresas');
  if (sel) {
    const nomes = dpEmpresas();
    sel.innerHTML = nomes.map(n => `<option value="${esc(n)}" selected>${esc(n)}</option>`).join('');
  }
  pop.hidden = false;
  document.body.classList.add('modal-aberto');
  setTimeout(() => $('#relDPIni')?.focus(), 50);
}
function fecharRelDPPopup() {
  const cb = relDPConfirmar; relDPConfirmar = null;
  const pop = $('#modalRelDP');
  if (pop) pop.hidden = true;
  document.body.classList.remove('modal-aberto');
  if (cb) cb(null);
}
function gerarRelDPPopup() {
  const ini = $('#relDPIni')?.value || inicioMes(ref);
  const fim = $('#relDPFim')?.value || fimMes(ref);
  if (!ehISO(ini) || !ehISO(fim) || fim < ini) return toast('Informe um período válido para o relatório.', true);
  const sel = $('#relDPEmpresas');
  const selecionadas = sel ? [...sel.selectedOptions].map(o => o.value).filter(Boolean) : [];
  const cb = relDPConfirmar;
  if (cb) { relDPConfirmar = null; fecharRelDPPopup(); cb({ ini, fim, empresas: selecionadas }); return; }
  try {
    baixarRelDP(ini, fim, selecionadas);
    fecharRelDPPopup();
    toast('Relatório de efetivo gerado. Verifique a pasta de downloads.');
  } catch (err) {
    console.error('Erro ao gerar relatório de efetivo', err);
    toast(`Erro ao gerar relatório: ${err?.message || err}`, true, 7000);
  }
}
function baixarRelDP(ini, fim, empFiltro = []) {
  const todas = T.dp_efetivo || [];
  const empsBase = dpEmpresas();
  const empsRel = empFiltro.length ? empFiltro : empsBase;
  const linhas = todas.filter(r => r.data && r.data >= ini && r.data <= fim && empsRel.includes(normEmp(r.empresa)));
  const obra = (window.OBRA_ATUAL && window.OBRA_ATUAL.nome) ? window.OBRA_ATUAL.nome : 'Obra';
  const css = `<style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{font-family:Arial,sans-serif;padding:12mm 15mm;color:#111;font-size:12px}h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;margin:20px 0 6px;text-transform:uppercase;border-bottom:2px solid #333;padding-bottom:4px}p.sub{margin:0 0 16px;color:#555;font-size:11px}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:6px}th,td{border:1px solid #ddd;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f2f2f2;font-weight:700}.n{text-align:right;white-space:nowrap}.emp-head{background:#e8eef8}.totrow td,.totrow th{background:#f8f8d8;font-weight:700}.semrow td{background:#fafafa;font-style:italic;color:#666}.cards{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px}.card{border:1px solid #ddd;border-radius:8px;padding:10px;min-width:140px}.val{font-size:20px;font-weight:700;display:block}.lbl{font-size:10px;color:#666;text-transform:uppercase}@media print{.no-print{display:none}}</style>`;
  // Montar dados por empresa → função → dia
  const porEmp = new Map();
  empsRel.forEach(e => porEmp.set(e, { funcoes: new Set(), dias: new Map() }));
  linhas.forEach(r => {
    const emp = normEmp(r.empresa);
    if (!porEmp.has(emp)) return;
    const o = porEmp.get(emp);
    const funcao = String(r.funcao || '').trim().toUpperCase();
    if (funcao) o.funcoes.add(funcao);
    const k = `${r.data}|${funcao}`;
    o.dias.set(k, (o.dias.get(k) || 0) + (r.quantidade || 0));
  });
  const datas = datasIntervalo(ini, fim);
  const totalGeral = soma0(linhas, r => r.quantidade || 0);
  const totalDias = new Set(linhas.filter(r => r.quantidade > 0).map(r => r.data)).size;
  const empsComDados = empsRel.filter(e => (porEmp.get(e)?.funcoes?.size || 0) > 0);
  // Alimentação por empresa (GLOBO AÇOS não tem): pessoas do dia × valor do dia (seg a qui e sáb R$ 22,50; sex R$ 28,40)
  const alimEmp = new Map(empsComDados.map(e => [e, alimentacaoEmpresa(e, ini, fim)]));
  const alimTotal = Math.round(soma0([...alimEmp.values()], a => a.valor) * 100) / 100;
  const alimTab = (() => {
    const rows = empsComDados.map(e => {
      const a = alimEmp.get(e);
      if (alimIsenta(e)) return `<tr><td>${esc(e)}</td><td class="n" colspan="4"><i>sem alimentação (não entra no valor nem no desconto da medição)</i></td></tr>`;
      let pNorm = 0, pSex = 0, vNorm = 0, vSex = 0;
      a.dias.forEach((q, d) => { const v = Math.round(q * alimValorDia(d) * 100) / 100; if (new Date(d + 'T12:00:00').getDay() === 5) { pSex += q; vSex += v; } else { pNorm += q; vNorm += v; } });
      return `<tr><td>${esc(e)}</td><td class="n">${nf(pNorm, 0)} · ${rs2(vNorm)}</td><td class="n">${nf(pSex, 0)} · ${rs2(vSex)}</td><td class="n">${nf(a.pessoasDia, 0)}</td><td class="n"><b>${rs2(a.valor)}</b></td></tr>`;
    }).join('');
    return `<h2>Alimentação por empresa</h2><table><thead><tr><th>Empresa</th><th class="n">Seg a qui, sáb e dom (R$ 15,85 + R$ 6,65) · pessoas · valor</th><th class="n">Sexta (R$ 21,75 + R$ 6,65) · pessoas · valor</th><th class="n">Pessoas·dia</th><th class="n">Valor total</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Sem lançamentos no período.</td></tr>'}</tbody><tfoot><tr class="totrow"><th colspan="4">TOTAL DA ALIMENTAÇÃO</th><td class="n">${rs2(alimTotal)}</td></tr></tfoot></table><p class="sub">Valor por pessoa por dia de efetivo lançado. O total de cada empresa entra sozinho nos descontos da Medição (BM) do período. GLOBO AÇOS não tem alimentação. Domingo usa o valor de seg a qui.</p>`;
  })();
  // KPI cards
  const cardsHtml = `<div class="cards">
    <div class="card"><span class="val">${empsComDados.length}</span><span class="lbl">Empresas</span></div>
    <div class="card"><span class="val">${nf(totalGeral,0)}</span><span class="lbl">Total pessoas·dia</span></div>
    <div class="card"><span class="val">${totalDias}</span><span class="lbl">Dias com lançamento</span></div>
    <div class="card"><span class="val">${totalGeral && totalDias ? nf(totalGeral/totalDias,1) : '—'}</span><span class="lbl">Média diária</span></div>
    <div class="card"><span class="val">${rs2(alimTotal)}</span><span class="lbl">Alimentação (sem GLOBO AÇOS)</span></div>
  </div>`;
  // Tabela por empresa
  let tabelasEmp = '';
  for (const emp of empsRel) {
    const o = porEmp.get(emp);
    if (!o || !o.funcoes.size) continue;
    const funcs = [...o.funcoes].sort((a,b)=>a.localeCompare(b));
    const temAlim = !alimIsenta(emp), aE = alimEmp.get(emp) || { dias: new Map(), valor: 0 };
    const alimDia = d => { const q = aE.dias.get(d) || 0; return q ? Math.round(q * alimValorDia(d) * 100) / 100 : 0; };
    let semAlim = 0;
    let semAcum = Array(funcs.length + 1).fill(0);
    let semIni = null;
    const rows = [];
    datas.forEach((d, idx) => {
      const ds = diaSemana(d);
      const cells = funcs.map((f, fi) => {
        const v = o.dias.get(`${d}|${f}`) || 0;
        semAcum[fi] += v;
        semAcum[funcs.length] += v;
        return `<td class="n">${v || ''}</td>`;
      });
      const totDia = funcs.reduce((s, f) => s + (o.dias.get(`${d}|${f}`) || 0), 0);
      const vAl = temAlim ? alimDia(d) : 0; semAlim += vAl;
      rows.push(`<tr><td><b>${fdA(d)}</b></td><td class="sub">${esc(ds)}</td>${cells.join('')}<td class="n"><b>${totDia || ''}</b></td>${temAlim ? `<td class="n">${vAl ? rs2(vAl) : ''}</td>` : ''}</tr>`);
      const isUltimoDaSemana = ds === 'Sáb' || ds === 'Dom' || idx === datas.length - 1;
      if (isUltimoDaSemana && semIni !== null) {
        const semFim = d;
        const semCells = funcs.map((f, fi) => `<td class="n">${semAcum[fi] || ''}</td>`);
        rows.push(`<tr class="semrow"><td colspan="2"><i>Subtotal semana ${fdA(semIni)}–${fdA(semFim)}</i></td>${semCells.join('')}<td class="n"><b>${semAcum[funcs.length] || ''}</b></td>${temAlim ? `<td class="n"><b>${semAlim ? rs2(semAlim) : ''}</b></td>` : ''}</tr>`);
        semAcum = Array(funcs.length + 1).fill(0); semAlim = 0;
        semIni = null;
      }
      if (semIni === null && ds !== 'Dom') semIni = d;
    });
    const totFuncs = funcs.map(f => soma0(linhas.filter(r => normEmp(r.empresa) === emp && String(r.funcao || '').trim().toUpperCase() === f), r => r.quantidade || 0));
    const totGEmp = soma0(totFuncs, v => v);
    const totRow = `<tr class="totrow"><th colspan="2">TOTAL ${esc(emp)}</th>${totFuncs.map(v => `<td class="n">${nf(v,0)}</td>`).join('')}<td class="n">${nf(totGEmp,0)}</td>${temAlim ? `<td class="n">${rs2(aE.valor)}</td>` : ''}</tr>`;
    tabelasEmp += `<h2>${esc(emp)}${temAlim ? ` · alimentação ${rs2(aE.valor)}` : ' · sem alimentação'}</h2>
    <table><thead><tr class="emp-head"><th>Data</th><th>Dia</th>${funcs.map(f => `<th class="n">${esc(cap(f))}</th>`).join('')}<th class="n">Total</th>${temAlim ? '<th class="n">Alimentação (R$)</th>' : ''}</tr></thead>
    <tbody>${rows.join('')}</tbody><tfoot>${totRow}</tfoot></table>`;
  }
  // Tabela resumo consolidado
  const funcGlobal = [...new Set(linhas.map(r => String(r.funcao || '').trim().toUpperCase()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  // Resumo = PICO por cargo: maior efetivo lançado em um único dia no período (não a soma dos dias). Total = soma dos picos dos cargos.
  const picoFuncao = (emp, f) => {
    const porDia = new Map();
    linhas.forEach(r => {
      if ((emp && normEmp(r.empresa) !== emp) || String(r.funcao || '').trim().toUpperCase() !== f) return;
      porDia.set(r.data, (porDia.get(r.data) || 0) + (r.quantidade || 0));
    });
    return Math.max(0, ...porDia.values());
  };
  // Resumo transposto: cargos nas linhas, empresas nas colunas (não estende a tabela para o lado quando há muitos cargos)
  const empsResumo = empsRel.filter(emp => funcGlobal.some(f => picoFuncao(emp, f) > 0));
  const picoMat = funcGlobal.map(f => empsResumo.map(emp => picoFuncao(emp, f)));
  const picosGeral = funcGlobal.map(f => picoFuncao('', f));
  const resumoRows = funcGlobal.map((f, i) => `<tr><td>${esc(cap(f))}</td>${picoMat[i].map(v => `<td class="n">${v || ''}</td>`).join('')}<td class="n"><b>${nf(picosGeral[i],0)}</b></td></tr>`).join('');
  const totEmpResumo = empsResumo.map((_, j) => picoMat.reduce((a, l) => a + l[j], 0));
  const resumoFoot = `<tfoot><tr class="totrow"><th>TOTAL</th>${totEmpResumo.map(v => `<td class="n">${nf(v,0)}</td>`).join('')}<td class="n">${nf(picosGeral.reduce((a, b) => a + b, 0),0)}</td></tr></tfoot>`;
  const resumoHtml = `<h2>Resumo consolidado por empresa — pico por cargo</h2><table><thead><tr><th>Cargo</th>${empsResumo.map(e => `<th class="n">${esc(e)}</th>`).join('')}<th class="n">Total geral</th></tr></thead><tbody>${resumoRows || '<tr><td colspan="'+(empsResumo.length+2)+'">Sem lançamentos no período.</td></tr>'}</tbody>${funcGlobal.length ? resumoFoot : ''}</table><p class="sub">Cada célula mostra o maior efetivo do cargo lançado em um único dia do período. A linha TOTAL de cada empresa é a soma dos picos dos cargos. O total geral do cargo é o maior efetivo do cargo somando todas as empresas no mesmo dia.</p>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Efetivo ${ini} a ${fim}</title>${css}</head><body>
  <h1>Relatório de Efetivo — ${esc(obra)}</h1>
  <p class="sub">Período: ${fdA(ini)} a ${fdA(fim)} · Empresas: ${empsComDados.length ? esc(empsComDados.join(', ')) : 'Nenhuma'} · Gerado em ${new Date().toLocaleString('pt-BR')}</p>
  <div class="no-print"><button onclick="window.print()">🖨️ Imprimir / Salvar PDF</button></div>
  ${cardsHtml}
  ${alimTab}
  ${resumoHtml}
  ${tabelasEmp || '<p>Nenhum lançamento no período para as empresas selecionadas.</p>'}
  </body></html>`;
  reAbrirPrevia(html, `efetivo_${ini}_${fim}.html`, `Relatório de efetivo · ${fdA(ini)} a ${fdA(fim)}`);   // visualização antes de baixar
}
function datasIntervalo(ini, fim) {
  const out = [];
  let d = new Date(ini + 'T00:00:00');
  const fimD = new Date(fim + 'T00:00:00');
  while (d <= fimD) {
    out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// ------------------------------------------------------------ IMPACTOS
function renderImpactos() {
  if (typeof PL !== 'undefined') PL._atv = null;   // efeito cascata usa o cronograma atual
  const todosImpactos = impactosComAutomaticos();
  const abertos = todosImpactos.filter(i => !i.solucionado).length;
  const solucionados = todosImpactos.length - abertos;
  const pctAberto = todosImpactos.length ? Math.round(abertos / todosImpactos.length * 100) : 0;
  const pctSol = todosImpactos.length ? 100 - pctAberto : 0;
  const graf = $('#impResumoGraf');
  if (graf) graf.innerHTML = `<div class="imp-pizza-card"><div class="imp-pizza" style="--aberto:${pctAberto}%"><div class="imp-pizza-miolo"><b>${todosImpactos.length}</b><span>total</span></div></div><div class="imp-pizza-info"><h2>Impactos</h2><p><span class="leg-dot aberto"></span>Em aberto: <b>${abertos}</b> (${pctAberto}%)</p><p><span class="leg-dot sol"></span>Solucionados: <b>${solucionados}</b> (${pctSol}%)</p></div></div>`;
  const lista = (filtroImp === 'todos' ? todosImpactos : todosImpactos.filter(i => !i.solucionado))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const vazioMsg = filtroImp === 'todos' ? 'Nenhum impacto registrado.' : 'Nenhum impacto em aberto.';
  $('#tabImp').innerHTML = `<thead><tr><th>Data</th><th>Empresas</th><th>Serviço</th><th>Setor responsável</th><th>Motivo</th><th>Tempo</th><th>Quando</th><th>Paralisação / efeito</th><th>Efeito cascata (atividades posteriores)</th><th>Situação</th><th></th></tr></thead><tbody>` +
    (lista.length ? lista.map(i => {
      const dias = ehISO(i.data) ? diasEntre(i.data, i.solucionado && ehISO(i.solucionado) ? i.solucionado : ref) : null;
      const acao = i._autoRemessa ? '<span class="nota">automático</span>' : `${i.solucionado ? '' : `<button class="link" data-resolver="${i.linha}">Solucionar hoje</button> · `}<button class="link" data-editar="${i.linha}">Editar</button>`;
      return `<tr><td>${fdA(i.data)}</td><td>${esc(impactoEmpresasTexto(i))}</td><td>${esc(i.servico)}</td><td>${i.setor ? `<b>${esc(i.setor)}</b>` : '<span class="nota">Não informado</span>'}</td><td class="motivo">${esc(i.motivo)}</td><td>${esc(i.tempo)}</td><td>${ehISO(i.quando) ? fdA(i.quando) : esc(i.quando)}</td>
        <td class="motivo">${esc(i.paralisacao)}</td>
        <td class="motivo">${esc(cascataTexto(impactoCascataDe(i)))}</td>
        <td>${i.solucionado ? `<span class="farol f-verde">SOLUCIONADO ${fd(i.solucionado)}</span>${i.solucionado_por ? `<div class="nota">por <b>${esc(i.solucionado_por)}</b></div>` : ''}${i.solucao ? `<div class="nota">${esc(i.solucao)}</div>` : ''}` : `<span class="farol f-vermelho">ABERTO${dias != null ? ` · ${dias}d` : ''}</span>`}</td>
        <td style="white-space:nowrap">${acao}</td></tr>`;
    }).join('') : `<tr><td colspan="11" class="vazio">${vazioMsg}</td></tr>`) + '</tbody>';
  const tAtiv = $('#tabImpAtiv');
  if (tAtiv) tAtiv.innerHTML = '<thead><tr><th>Atividade</th><th class="n">Ocorrências</th><th>Trechos de impacto (datas · dias úteis)</th><th class="n">Dias úteis perdidos</th><th>Setor(es)</th><th>Empresa(s)</th></tr></thead><tbody>'
    + (resumoImpactosPorAtividade(lista).map(x => `<tr><td><b>${esc(x.servico)}</b></td><td class="n">${x.n}</td><td>${esc(trechosTexto(x))}</td><td class="n"><b>${fmtD(x.dias)}</b></td><td>${esc(x.setores.join(' / '))}</td><td>${esc(x.empresas.join(' / ') || '—')}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum impacto.</td></tr>') + '</tbody>';
}

// ------------------------------------------------------------ SERVIÇO DO IMPACTO = serviço de cada empresa + EFEITO CASCATA
// O serviço do impacto só pode ser um serviço cadastrado na(s) empresa(s) marcada(s), escrito exatamente como no cadastro da empresa.
function frenteDoServico(servico, nomesEmp = []) {
  const emps = M.empresas.filter(e => !nomesEmp.length || nomesEmp.includes(e.nome));
  for (const e of emps) { const sv = (e.servicos || []).find(x => x.nome === servico); if (sv) return sv.frente || ''; }
  for (const e of M.empresas) { const sv = (e.servicos || []).find(x => x.nome === servico); if (sv) return sv.frente || ''; }
  return '';
}
// serviço do impacto: um serviço do cadastro da empresa ou "Outros…" (digitado à mão)
function servicoImpactoValor(f) {
  const v = f.elements.servico.value;
  return v === '__outro' ? (f.elements.servicoOutro?.value || '').trim() : v;
}
function atualizarServicoOutro(f) {
  const o = f.elements.servicoOutro; if (!o) return;
  const outro = f.elements.servico.value === '__outro';
  o.hidden = !outro; o.required = outro;
  if (!outro) o.value = '';
}
function preencherServicosImpacto(f, atual) {
  const emps = impEmpsMarcadas(f), sel = f.elements.servico;
  const grupos = emps.map(n => M.empresas.find(e => e.nome === n) || { nome: n, servicos: [] });   // empresa criada só no efetivo: sem serviços cadastrados (usa "Outros…")
  const eraOutro = sel.value === '__outro';
  const opt = v => `<option value="${esc(v)}">${esc(v)}</option>`;
  let h = grupos.length ? '<option value="">Selecione o serviço</option>' : '<option value="">Marque a empresa primeiro</option>';
  if (grupos.length === 1) h += (grupos[0].servicos || []).map(sv => opt(sv.nome)).join('');
  else h += grupos.map(e => `<optgroup label="${esc(e.nome)}">${(e.servicos || []).map(sv => opt(sv.nome)).join('')}</optgroup>`).join('');
  h += '<option value="__outro">Outros… (digitar o serviço)</option>';
  sel.innerHTML = h;
  if (atual) {
    if ([...sel.options].some(o => o.value === atual && o.value !== '__outro')) sel.value = atual;
    else { sel.value = '__outro'; f.elements.servicoOutro.value = atual; }   // serviço fora do cadastro da empresa
  }
  if (eraOutro && !atual) sel.value = '__outro';
  atualizarServicoOutro(f);
  atualizarCascataImpacto(f);
}
function cascataTexto(c, max = 3) {
  if (!c) return '—';
  if (!c.posteriores.length) return 'nenhuma atividade posterior';
  return `${c.posteriores.slice(0, max).map(x => x.rotulo || x.nome).join(' → ')}${c.posteriores.length > max ? ` … (+${c.posteriores.length - max})` : ''}`;
}
function atualizarCascataImpacto(f) {
  const box = $('#impCascata'), servico = servicoImpactoValor(f);
  if (!box) return;
  if (!servico) { box.hidden = true; return; }
  const emps = impEmpsMarcadas(f);
  const c = typeof impactoCascata === 'function' ? impactoCascata(servico, frenteDoServico(servico, emps)) : null;
  box.hidden = false;
  box.innerHTML = !c ? `<b>Efeito cascata:</b> este serviço não está mapeado no fluxo da obra; nenhuma atividade posterior foi calculada.`
    : `<b>Efeito cascata de ${esc(servico)}</b> (etapa “${esc(c.etapa)}”): ${c.posteriores.length ? 'se atrasar ou sofrer impacto, as atividades posteriores serão atingidas, nesta ordem — ' + c.posteriores.map(x => `<span class="chip-casc">${esc(x.rotulo || x.nome)}${x.ini ? ` <small>início ${fd(x.ini)}</small>` : ''}</span>`).join(' ') : 'não há atividade posterior pendente no cronograma.'}`;
}
function impactoCascataDe(i) {
  if (i._autoRemessa || !i.servico || typeof impactoCascata !== 'function') return null;
  return impactoCascata(i.servico, frenteDoServico(i.servico, impactoEmpresas(i)));
}

const impEmpsMarcadas = f => [...f.querySelectorAll('input[name="empresasSel"]:checked')].map(c => c.value);
function abrirFormImp(linha) {
  if (typeof PL !== 'undefined') PL._atv = null;   // recalcula as atividades do cronograma para o efeito cascata
  const f = $('#formImp');
  f.reset();
  f.dataset.linha = linha ?? '';
  $('#formImpTit').textContent = linha ? 'Editar impacto' : 'Novo impacto';
  $('#btnExcluirImp').hidden = !linha;
  $('#btnExcluirImp').dataset.confirmar = '';
  $('#btnExcluirImp').textContent = 'Excluir';
  const boxEmpImp = f.querySelector('#impEmpresas');
  if (boxEmpImp) boxEmpImp.innerHTML = [...M.empresas.map(e => e.nome), ...(window.USUARIO_RESTRITO ? [] : empresasDpExtras())].map(nome => `<label class="imp-emp"${empInativa(nome) ? ' hidden data-inativa' : ''}><input type="checkbox" name="empresasSel" value="${esc(nome)}"><span>${esc(nome)}</span></label>`).join('');
  f.elements.fornecedorSel.innerHTML = '<option value="">Selecione o fornecedor</option>' + fornecedoresImpacto().map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('') + '<option value="__outro">Outros…</option>';
  f.elements.fornecedorOutro.value = '';
  f.elements.servicoOutro.value = '';
  if (linha) {
    const i = M.impactos.find(x => x.linha === linha);
    for (const k of ['data', 'setor', 'motivo', 'tempo', 'quando', 'paralisacao', 'solucionado', 'solucao', 'solucionado_por']) {
      const v = i[k];
      if (f.elements[k].type === 'date') f.elements[k].value = ehISO(v) ? v : '';
      else f.elements[k].value = v ?? '';
    }
    const marcadas = impactoEmpresas(i);
    f.querySelectorAll('input[name="empresasSel"]').forEach(c => { c.checked = marcadas.includes(c.value); if (c.checked) c.closest('label').hidden = false; });
    preencherServicosImpacto(f, i.servico);
    const fz = fornecedorDeSetor(i.setor);   // "Fornecedor — CMM" volta como setor + fornecedor escolhido
    if (fz.isForn) {
      f.elements.setor.value = 'Fornecedor';
      if (fz.nome && [...f.elements.fornecedorSel.options].some(o => o.value === fz.nome)) f.elements.fornecedorSel.value = fz.nome;
      else if (fz.nome) { f.elements.fornecedorSel.value = '__outro'; f.elements.fornecedorOutro.value = fz.nome; }
    }
  } else {
    f.elements.data.value = ref;
    preencherServicosImpacto(f, '');
  }
  atualizarFornecedorImpacto(f);
  f.hidden = false;
  f.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function salvarImpacto(corpo, msg) {
  try {
    await postar(API + 'impacto', corpo);
    await carregar();
    toast(msg);
    return true;
  } catch (err) { toast(err.message, true); return false; }
}

// ------------------------------------------------------------ TENDÊNCIAS (empresas por serviço)
function renderTendencia() {
  const sel = $('#selServ');
  const servicos = [...new Set(M.metas.map(m => m.servico))];
  if (sel.options.length !== servicos.length) {
    const atual = sel.value;
    sel.innerHTML = servicos.map(s => `<option value="${esc(s)}">${esc(cap(s))}</option>`).join('');
    if (servicos.includes(atual)) sel.value = atual;
  }
  const serv = sel.value;
  const ate = segunda(ref);
  const emps = [...new Set(M.metas.filter(m => m.servico === serv).map(m => m.empresa))];
  const semanas = [...new Set(M.metas.filter(m => m.servico === serv && m.inicio <= ate).map(m => m.inicio))].sort()
    .filter(s => M.metas.some(m => m.servico === serv && m.inicio === s && (metaSemanaTotal(m) > 0 || kpi(m, minD(m.fim, ref)).realSemana > 0)));
  const todasEmps = [...new Set(M.metas.map(m => m.empresa))];
  $('#legTend').innerHTML = todasEmps.map(n => `<span><i style="--c:${corEmp(n)}"></i>${esc(n)}</span>`).join('');
  const emM2 = emps.some(n => telharM2(n, serv, ref, ref)) ? ' (m² · catálogo Globo Aços)' : '';
  $('#titAting').textContent = `Atingimento semanal por empresa — ${cap(serv)}`;
  $('#titProd').textContent = `Produção semanal por empresa — ${cap(serv)}${emM2}`;

  const linhaDe = (n, s) => M.metas.find(m => m.empresa === n && m.servico === serv && m.inicio === s);
  trocarGrafico('gAting', {
    type: 'line',
    data: {
      labels: semanas.map(fd),
      datasets: emps.map(n => ({
        label: n,
        data: semanas.map(s => {
          const m = linhaDe(n, s); if (!m) return null;
          const t = telharM2(n, serv, m.inicio, minD(m.fim, ref));
          if (t) return t.prev > 0 ? Math.round(t.real / t.prev * 100) : null;
          const k = kpi(m, minD(m.fim, ref)); return k.prevAte > 0 ? Math.round(k.real / k.prevAte * 100) : null;
        }),
        borderColor: corEmpHex(n), backgroundColor: corEmpHex(n), borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, tension: 0, spanGaps: true,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.raw == null ? 'sem meta' : c.raw + '%'}` } } },
      scales: eixos({ ticks: { color: cor('--fg2'), callback: v => v + '%' } }),
    },
  });

  trocarGrafico('gServ', {
    data: {
      labels: semanas.map(fd),
      datasets: [
        { type: 'line', label: 'Meta (soma das empresas)', data: semanas.map(s => soma0(emps.map(n => linhaDe(n, s) && { n, m: linhaDe(n, s) }).filter(Boolean), x => { const t = telharM2(x.n, serv, x.m.inicio, x.m.fim); return t ? t.prev : metaSemanaTotal(x.m); })), borderColor: cor('--fg2'), borderDash: [5, 4], borderWidth: 2, pointRadius: 0, stepped: 'middle', order: 0 },
        ...emps.map(n => ({ type: 'bar', label: n, data: semanas.map(s => { const m = linhaDe(n, s); if (!m) return 0; const t = telharM2(n, serv, m.inicio, m.fim); return t ? t.real : kpi(m, m.fim).realSemana; }), backgroundColor: corEmpHex(n), borderColor: cor('--card'), borderWidth: 1, borderRadius: 4, maxBarThickness: 22, order: 1 })),
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.raw, 1)}` } } },
      scales: eixos(),
    },
  });

  const c = corte();
  $('#notaComp').textContent = `Realizado ÷ previsto de ${fdA(per.ini)} a ${fdA(c)} (use a barra de período)`;
  trocarGrafico('gComp', {
    type: 'bar',
    data: {
      labels: servicos.map(cap),
      datasets: todasEmps.map(n => ({
        label: n,
        data: servicos.map(s => { if (!M.metas.some(m => m.empresa === n && m.servico === s)) return null; const t = telharM2(n, s, per.ini, minD(per.fim, c)); if (t && c >= per.ini) return t.prev > 0 ? Math.round(t.real / t.prev * 100) : null; const k = kpiPer(n, s, per.ini, per.fim, c); return k.pct == null ? null : Math.round(k.pct); }),
        backgroundColor: corEmpHex(n), borderColor: cor('--card'), borderWidth: 1, borderRadius: 4, maxBarThickness: 26,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${x.raw == null ? 'sem meta' : x.raw + '%'}` } } },
      scales: eixos({ ticks: { color: cor('--fg2'), callback: v => v + '%' } }),
    },
  });
}

// ------------------------------------------------------------ eventos
function ligarEventos() {
  $('#abas').addEventListener('click', ev => { const b = ev.target.closest('button[data-aba]'); if (b) { mudarAba(b.dataset.aba); const sb = document.getElementById('sidebar'); if (sb) sb.classList.remove('aberta'); } });
  const menuTopo = () => document.documentElement.dataset.menu === 'topo' && window.innerWidth > 900;
  const fecharAreasTopo = () => document.querySelectorAll('.top-aberto').forEach(x => x.classList.remove('top-aberto'));
  document.querySelectorAll('.sidebar-titulo').forEach(t => t.addEventListener('click', () => {
    const grp = document.getElementById('grp-' + t.dataset.grupo);
    if (menuTopo()) {   // menu na barra superior: abre só a lista da área clicada (e fecha as outras)
      const abrir = grp && !grp.classList.contains('top-aberto');
      fecharAreasTopo();
      if (abrir) { grp.classList.add('top-aberto'); t.classList.add('top-aberto'); }
      return;
    }
    if (grp) { grp.classList.toggle('aberto'); t.classList.toggle('aberto'); }
  }));
  document.addEventListener('click', ev => { if (menuTopo() && !ev.target.closest('.sidebar-titulo, .sidebar-itens')) fecharAreasTopo(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharAreasTopo(); });
  const sbToggle = document.getElementById('sidebarToggle');
  if (sbToggle) sbToggle.addEventListener('click', () => document.getElementById('sidebar').classList.toggle('aberta'));
  ['estMatFiltro', 'estMatLocal', 'estMatTipo', 'estMatEtapa', 'estMatStatus'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => renderEstMateriais());
  });
  const estRemF = document.getElementById('estRemFiltro');
  if (estRemF) estRemF.addEventListener('input', () => renderEstRemessas());
  const estConsF = document.getElementById('estConsFiltro');
  if (estConsF) estConsF.addEventListener('input', () => renderEstConsumo());
  ['estInvFiltro', 'estInvStatus'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => renderEstInventario());
  });
  ligarEdicaoEstoque();

  $('#segGanZoom').addEventListener('click', ev => { const b = ev.target.closest('[data-gan-zoom]'); if (b) { ganEst.zoom = b.dataset.ganZoom; ganEst.rolou = false; renderGantt(); } });
  $('#selGanFrente').addEventListener('change', ev => { ganEst.frente = ev.target.value; renderGantt(); });
  $('#chkGanEmp').addEventListener('change', ev => { ganEst.porEmp = ev.target.checked; renderGantt(); });
  const btnGanDatas = document.getElementById('btnGanDatas');
  if (btnGanDatas) btnGanDatas.addEventListener('click', ganAbrirPopupDatas);

  // Dashboard cliente: consolidar cadastro com as fontes
  $('#btnConsolidarCli').addEventListener('click', abrirConsolidacaoCliente);
  $('#cliConsolidar').addEventListener('click', ev => {
    if (ev.target.id === 'btnConfirmarConsCli') confirmarConsolidacaoCliente();
    if (ev.target.id === 'btnCancelarConsCli') $('#cliConsolidar').hidden = true;
  });

  $('#refData').addEventListener('change', ev => definirRef(ev.target.value));
  $('#semAnt').onclick = () => definirRef(add(ref, -7));
  $('#semProx').onclick = () => definirRef(add(ref, 7));
  $('#btnHoje').onclick = () => definirRef(hoje());
  $('#perIni').addEventListener('change', () => definirPeriodo($('#perIni').value, $('#perFim').value, null));
  $('#perFim').addEventListener('change', () => definirPeriodo($('#perIni').value, $('#perFim').value, null));
  $('#perAtalhos').addEventListener('click', ev => { const b = ev.target.closest('button[data-p]'); if (b) atalhoPeriodo(b.dataset.p); });

  document.addEventListener('click', ev => {
    const lanc = ev.target.closest('[data-ir-lanc]');
    if (lanc) { empSel = lanc.dataset.irLanc; mudarAba('lanc'); }
    const ir = ev.target.closest('[data-ir-aba]');
    if (ir) mudarAba(ir.dataset.irAba);
    const novo = ev.target.closest('[data-novo]');
    if (novo) {
      let preset = novo.dataset.novo.startsWith('bm_') && bmEmp ? { empresa: bmEmp } : {};
      if (novo.dataset.novo === 'dp_efetivo' && dpEmpSel) preset = { ...preset, empresa: dpEmpSel };
      if (novo.dataset.preset) { try { preset = { ...preset, ...JSON.parse(novo.dataset.preset) }; } catch { } }
      abrirDialogo(novo.dataset.novo, null, preset);
    }
    const ed = ev.target.closest('[data-editar-reg]');
    if (ed) abrirDialogo(ed.dataset.editarReg, +ed.dataset.linha);
    const mv = ev.target.closest('[data-mov]');
    if (mv) abrirDialogo('movimentos', null, { codigo: mv.dataset.mov, tipo: 'ENTRADA' });
    if (ev.target.id === 'btnSemearMat') semearMateriais();
  });

  $('#faseCaixaLista').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-fase]');
    if (!b) return;
    faseFiltro = b.dataset.fase;
    atualizarFaseCaixa();
    document.getElementById('faseCaixa').removeAttribute('open');
    renderAba();
  });

  document.getElementById('aba-avanco').addEventListener('click', ev => {
    const td = ev.target.closest('td[data-edit-campo]');
    if (!td || td.querySelector('input') || !td.dataset.editId) return;
    const campo = td.dataset.editCampo;
    const id = parseInt(td.dataset.editId);
    const valAtual = td.dataset.editVal;
    const isDate = campo === 'prazo';
    const inp = document.createElement('input');
    inp.type = isDate ? 'date' : 'number';
    inp.min = isDate ? undefined : '0';
    inp.step = isDate ? undefined : '1';
    inp.value = valAtual;
    inp.style.cssText = 'width:100%;border:0;background:var(--acento-suave);padding:3px 5px;border-radius:3px;font:inherit;text-align:right;outline:1px solid var(--acento);';
    td.textContent = '';
    td.appendChild(inp);
    inp.focus();
    if (!isDate) inp.select();
    let salvo = false;
    async function salvarEdicao() {
      if (salvo) return; salvo = true;
      const raw = inp.value.trim();
      const campos = {};
      if (isDate) { campos[campo] = raw || null; }
      else { const n = raw === '' ? null : parseFloat(raw); campos[campo] = n; }
      try {
        await postar(API + 'registro', { tabela: 'cliente', linha: id, campos });
        const idx = M.cliente.findIndex(c => c.linha === id);
        if (idx >= 0) Object.assign(M.cliente[idx], campos);
        renderAvanco();
      } catch (e) {
        salvo = false;
        renderAvanco();
        toast(e.message || 'Erro ao salvar.');
      }
    }
    inp.addEventListener('blur', salvarEdicao);
    inp.addEventListener('keydown', ke => {
      if (ke.key === 'Enter') { ke.preventDefault(); inp.blur(); }
      if (ke.key === 'Escape') { salvo = true; renderAvanco(); }
    });
  });

  document.getElementById('aba-cliente').addEventListener('click', ev => {   // contrato editável (previsto × realizado)
    const td = ev.target.closest('td[data-ctr-chave]');
    if (!td || td.querySelector('input')) return;
    const chave = td.dataset.ctrChave, inp = document.createElement('input');
    inp.type = 'number'; inp.min = '0'; inp.step = 'any'; inp.value = td.dataset.ctrVal; inp.placeholder = 'catálogo';
    inp.style.cssText = 'width:100%;border:0;background:var(--acento-suave);padding:3px 5px;border-radius:3px;font:inherit;text-align:right;outline:1px solid var(--acento);';
    td.textContent = ''; td.appendChild(inp); inp.focus(); inp.select();
    let salvo = false;
    const salvar = async () => {
      if (salvo) return; salvo = true;
      const raw = inp.value.trim(), n = raw === '' ? null : parseFloat(raw.replace(',', '.'));
      try {
        await postar(API + 'cliente-contrato', { chave, qtd: n });
        const m = { ...(M.contratos_cliente || {}) };
        if (n > 0) m[chave] = n; else delete m[chave];
        M.contratos_cliente = m;
        renderAba();
        toast(n > 0 ? `Contrato atualizado ${ONDE}` : `Contrato voltou ao catálogo ${ONDE}`);
      } catch (e) { salvo = false; renderAba(); toast(e.message || 'Erro ao salvar o contrato.', true); }
    };
    inp.addEventListener('blur', salvar);
    inp.addEventListener('keydown', ke => { if (ke.key === 'Enter') { ke.preventDefault(); inp.blur(); } if (ke.key === 'Escape') { salvo = true; renderAba(); } });
  });
  document.getElementById('aba-cliente').addEventListener('click', ev => {
    const td = ev.target.closest('td[data-edit-campo]');
    if (!td || td.querySelector('input') || !td.dataset.editId) return;
    const campo = td.dataset.editCampo;
    const id = parseInt(td.dataset.editId);
    const valAtual = td.dataset.editVal;
    const isDate = campo === 'prazo' || campo === 'inicio_plan';
    const inp = document.createElement('input');
    inp.type = isDate ? 'date' : 'number';
    inp.min = isDate ? undefined : '0';
    inp.step = isDate ? undefined : (campo === 'meta_dia' ? '0.1' : '1');
    inp.value = valAtual;
    inp.style.cssText = 'width:100%;border:0;background:var(--acento-suave);padding:3px 5px;border-radius:3px;font:inherit;text-align:right;outline:1px solid var(--acento);';
    td.textContent = '';
    td.appendChild(inp);
    inp.focus();
    if (!isDate) inp.select();
    let salvo = false;
    async function salvarEdicaoCli() {
      if (salvo) return; salvo = true;
      const raw = inp.value.trim();
      const campos = {};
      if (isDate) { campos[campo] = raw || null; }
      else { const n = raw === '' ? null : parseFloat(raw); campos[campo] = n; }
      try {
        await postar(API + 'registro', { tabela: 'cliente', linha: id, campos });
        const idx = M.cliente.findIndex(c => c.linha === id);
        if (idx >= 0) Object.assign(M.cliente[idx], campos);
        renderCliente();
      } catch (e) {
        salvo = false;
        renderCliente();
        toast(e.message || 'Erro ao salvar.');
      }
    }
    inp.addEventListener('blur', salvarEdicaoCli);
    inp.addEventListener('keydown', ke => {
      if (ke.key === 'Enter') { ke.preventDefault(); inp.blur(); }
      if (ke.key === 'Escape') { salvo = true; renderCliente(); }
    });
  });

  document.getElementById('btnNovoServico')?.addEventListener('click', () => {
    const preset = {};
    if (faseFiltro === '2') preset.frente = 'GALPÃO F2';
    abrirDialogo('cliente', null, preset);
  });

  document.getElementById('btnCriarFase2')?.addEventListener('click', async () => {
    if (!confirm('Criar serviços e planejamento GALPÃO F2 para eixos 01-10?\n• Escopos IFC: IÇAMENTO JOIST = 430, VIGAS = 130 (eixos 01-10, 10 ruas)\n• Demais serviços: quantidades e prazos copiados de F1 para edição posterior\nRegistros já existentes não serão duplicados.')) return;
    try {
      const [r1, r2] = await Promise.all([
        postar(API + 'popular-fase2-servicos', {}),
        postar(API + 'popular-cliente-fase2', {}),
      ]);
      toast(`Fase 2: ${r1.criados} coluna(s) de escopo + ${r2.criados} linha(s) de planejamento criados.`);
      await carregar();
      renderAvanco();
      renderCliente();
    } catch (e) {
      toast(e.message || 'Erro ao criar Fase 2.');
    }
  });

  // Atualizar datas do cronograma
  document.getElementById('btnAtualizarDatas')?.addEventListener('click', async () => {
    try {
      const r = await postar(API + 'atualizar-datas-cronograma', {});
      toast(`Datas atualizadas: ${r.atualizados} registro(s).`);
      await carregar(); renderCliente();
    } catch (e) { toast(e.message || 'Erro ao atualizar datas.'); }
  });
  document.getElementById('btnAtualizarDatasForce')?.addEventListener('click', async () => {
    if (!confirm('Forçar sobrescrita das datas existentes? Todos os registros serão atualizados.')) return;
    try {
      const r = await postar(API + 'atualizar-datas-cronograma', { force: true });
      toast(`Datas forçadas: ${r.atualizados} registro(s).`);
      await carregar(); renderCliente();
    } catch (e) { toast(e.message || 'Erro ao forçar datas.'); }
  });

  // Toggle de colunas nas Remessas
  const remColsHidden = new Set(JSON.parse(localStorage.getItem('remColsHidden') || '[]'));
  function aplicarRemCols() {
    const sec = document.getElementById('aba-estrem');
    if (!sec) return;
    ['tag', 'material', 'produto', 'etapa'].forEach(col => {
      sec.classList.toggle('rem-hide-' + col, remColsHidden.has(col));
    });
    document.querySelectorAll('#remColToggle .tag-toggle').forEach(btn => {
      btn.classList.toggle('ativo', !remColsHidden.has(btn.dataset.remCol));
    });
  }
  document.getElementById('remColToggle')?.addEventListener('click', ev => {
    const btn = ev.target.closest('.tag-toggle[data-rem-col]');
    if (!btn) return;
    const col = btn.dataset.remCol;
    remColsHidden.has(col) ? remColsHidden.delete(col) : remColsHidden.add(col);
    localStorage.setItem('remColsHidden', JSON.stringify([...remColsHidden]));
    aplicarRemCols();
  });
  aplicarRemCols();

  const trocarModoPainel = m => { painelModo = m; try { localStorage.setItem('painelModo', m); } catch (e) { /* sem armazenamento */ } renderPainel(); };
  $('#segPainelModo').addEventListener('click', ev => { const b = ev.target.closest('button[data-painel-modo]'); if (b) trocarModoPainel(b.dataset.painelModo); });
  $('#alertas').addEventListener('click', ev => {
    const b = ev.target.closest('[data-painel-modo-ir]'); if (b) return trocarModoPainel(b.dataset.painelModoIr);
    const li = ev.target.closest('li.al-l');   // formato reduzido: abre/fecha o texto inteiro (botões e links da linha continuam funcionando)
    if (li && !ev.target.closest('button, a')) li.classList.toggle('aberto');
  });
  $('#segPainelEmp').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-painel-emp]');
    if (!b) return;
    painelEmpFiltro = b.dataset.painelEmp || null;
    renderPainel();
  });

  $('#segEmpresas').addEventListener('click', ev => { const b = ev.target.closest('button[data-emp]'); if (b) { empSel = b.dataset.emp; renderLanc(); } });
  const tab = $('#tabLanc');
  tab.addEventListener('input', ev => { if (ev.target.matches('input')) aoEditarLanc(ev.target); });
  tab.addEventListener('keydown', ev => {
    const inp = ev.target;
    if (!inp.matches('input')) return;
    const passo = ev.key === 'Enter' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
    if (!passo) return;
    ev.preventDefault();
    const todos = [...tab.querySelectorAll(`input[data-d="${inp.dataset.d}"]:not(:disabled)`)];
    const prox = todos[todos.indexOf(inp) + passo];
    if (prox) { prox.focus(); prox.select(); }
  });
  $('#aba-bm').addEventListener('click', ev => {
    const emp = ev.target.closest('[data-bm-emp]'); if (emp) { bmEmp = emp.dataset.bmEmp; bmPerSel = null; return renderBM(); }
    const sub = ev.target.closest('[data-bm-sub]'); if (sub) { bmSub = sub.dataset.bmSub; return renderBM(); }
    const it = ev.target.closest('[data-bm-item]'); if (it) { const k = it.dataset.bmItem; bmAbertos.has(k) ? bmAbertos.delete(k) : bmAbertos.add(k); return renderBM(); }
    if (ev.target.closest('[data-bm-semear]')) return semearBM();
    const subPlan = ev.target.closest('[data-plan-sub]');
    if (subPlan) { planSub = subPlan.dataset.planSub; mudarAba('plan'); return; }
    if (ev.target.closest('[data-bm-competencia]')) { editarCompetenciaBM(); return; }
    const bf = ev.target.closest('[data-bm-fechar], [data-bm-reabrir]');
    if (bf) {
      if (!bf.dataset.confirmar) { bf.dataset.confirmar = '1'; bf.textContent = 'Confirmar ' + (bf.hasAttribute('data-bm-fechar') ? 'fechamento' : 'reabertura'); return; }
      bf.hasAttribute('data-bm-fechar') ? fecharBM() : reabrirBM();
    }
    if (ev.target.closest('[data-bm-imprimir]')) {
      const e2 = bmEmp, ps = bmPeriodos(e2);
      const p2 = ps.find(x => x.chave === bmPerSel) || ps[ps.length - 1];
      if (p2) bmImprimir(bmCalc(e2, p2), e2, p2);
    }
  });
  $('#aba-bm').addEventListener('change', async ev => {
    if (ev.target.id === 'selBmPer') { bmPerSel = ev.target.value; renderBM(); return; }
    const cs = ev.target.closest('[data-edit-sinal-bm]');
    if (cs) {   // % de sinal de contrato do BM: grava como linha "Sinal de contrato" nos descontos; vazio apaga a linha (volta a repetir o BM anterior)
      const v = cs.value.trim().replace(',', '.');
      if (v !== '' && (!isFinite(Number(v)) || Number(v) < 0 || Number(v) > 100)) { toast('Informe um % entre 0 e 100.', true); return; }
      cs.disabled = true;
      try {
        await bmSinalSalvar(bmEmp, parseInt(cs.dataset.editSinalBm), v === '' ? null : Number(v));
        await carregar();
        renderBM();
        toast(v === '' ? '% de sinal de contrato: repete o do BM anterior' : `% de sinal de contrato do BM: ${nf(Number(v), 1)}%`);
      } catch (e) { toast(e.message || 'Erro ao salvar o % de sinal.', true); cs.disabled = false; }
      return;
    }
    const ci = ev.target.closest('[data-edit-corte]');
    if (ci) {
      const id = parseInt(ci.dataset.editCorte);
      const val = ci.value;
      if (!val) return;
      ci.disabled = true;
      try {
        await postar(API + 'registro', { tabela: 'bm_periodos', linha: id, campos: { corte: val } });
        await carregar();
        renderBM();
      } catch (e) {
        toast(e.message || 'Erro ao salvar data de corte.');
        ci.disabled = false;
      }
    }
  });
  $('#btnSalvar').onclick = salvarLanc;
  $('#btnLancarProducao').onclick = () => abrirLancProducao();
  $('#lancCartoes').addEventListener('click', ev => {
    const b = ev.target.closest('[data-lanc-atividade]');
    if (b) abrirLancProducao(b.dataset.lancAtividade);
  });
  $('#lancProducaoAtividade').onchange = lancAtualizarCampos;
  $('#lancProducaoData').addEventListener('change', lancAtualizarCampos);
  $('#formLancProducao').onsubmit = salvarLancProducao;
  $('#dlgLancProducao').querySelectorAll('[data-lanc-fechar]').forEach(b => b.onclick = () => $('#dlgLancProducao').close());
  $('#dlgLancProducao').addEventListener('cancel', ev => { if ($('#dlgLancProducao').dataset.salvando) ev.preventDefault(); });
  $('#btnDescartar').onclick = () => { pend.clear(); bmPend.clear(); atualizarPendentes(); renderLanc(); verificarVersao(); };
  document.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's' && !$('#dlg').open && !$('#dlgLancProducao').open) {
      ev.preventDefault();
      if (abaAtual === 'metas') salvarMetas(); else salvarLanc();
    }
  });
  window.addEventListener('beforeunload', ev => { if (pend.size || bmPend.size || metasPend.size || planoPend.size) { ev.preventDefault(); ev.returnValue = ''; } });

  $('#tabMetas').addEventListener('change', ev => {
    const inp = ev.target; if (!inp.dataset.linha) return;
    const linha = +inp.dataset.linha, m = M.metas.find(x => x.linha === linha);
    const p = { ...(metasPend.get(linha) || {}) };
    const v = inp.value === '' ? 0 : Number(inp.value);
    if (v === m[inp.dataset.campo]) delete p[inp.dataset.campo]; else p[inp.dataset.campo] = v;
    if (Object.keys(p).length) metasPend.set(linha, p); else metasPend.delete(linha);
    renderMetas();
  });
  $('#btnSalvarMetas').onclick = salvarMetas;
  document.getElementById('metasPrevSem')?.addEventListener('click', () => {
    metasNavDate = add(segunda(metasNavDate || ref), -7);
    renderMetas();
  });
  document.getElementById('metasHojeSem')?.addEventListener('click', () => {
    metasNavDate = null;
    renderMetas();
  });
  document.getElementById('metasNextSem')?.addEventListener('click', () => {
    metasNavDate = add(segunda(metasNavDate || ref), 7);
    renderMetas();
  });

  $('#tabPlanoAcao').addEventListener('input', ev => {
    const inp = ev.target.closest('.plano-in'); if (!inp) return;
    const emp = inp.dataset.emp, serv = inp.dataset.serv, fase = inp.dataset.fase;
    const v = inp.value === '' ? null : Math.max(0, Number(inp.value));
    const sel = f => document.querySelector(`input.plano-in[data-emp="${CSS.escape(emp)}"][data-serv="${CSS.escape(serv)}"][data-fase="${f}"]`);

    if (fase === 'T') {
      // Total editado: F2 = Total - F1, F1 fica
      const f1Val = +(sel('1')?.value || 0);
      const f2Val = v !== null ? Math.max(0, v - f1Val) : null;
      planoPend.set(_pKey(emp, serv, 'T'), v);
      planoPend.set(_pKey(emp, serv, '2'), f2Val);
      const f2Inp = sel('2'); if (f2Inp) f2Inp.value = f2Val !== null ? f2Val : '';
    } else {
      // F1 ou F2 editado: Total = F1 + F2
      planoPend.set(_pKey(emp, serv, fase), v);
      const otherFase = fase === '1' ? '2' : '1';
      const otherVal = +(sel(otherFase)?.value || 0);
      const totVal = (v || 0) + otherVal;
      planoPend.set(_pKey(emp, serv, 'T'), totVal);
      const totInp = sel('T'); if (totInp) totInp.value = totVal;
    }

    const nPend = [...planoPend].filter(([k]) => !k.endsWith('\x1FT')).length;
    $('#btnSalvarPlano').disabled = !nPend;
    $('#planoTxt').textContent = nPend
      ? `${nPend} meta(s) pendente(s) — clique em "Salvar" para registrar`
      : '';
  });
  $('#btnSalvarPlano').onclick = salvarPlanoAcao;

  const filtroImpEl = $('#filtroImp');
  if (filtroImpEl) filtroImpEl.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-f]'); if (!b) return;
    filtroImp = b.dataset.f;
    document.querySelectorAll('#filtroImp button').forEach(x => x.classList.toggle('ativa', x === b));
    renderImpactos();
  });
  $('#btnNovoImp').onclick = () => abrirFormImp(null);
  $('#formImp').addEventListener('input', ev => { if (['setor', 'fornecedorSel'].includes(ev.target.name)) atualizarFornecedorImpacto($('#formImp')); else if (ev.target.name === 'servicoOutro') atualizarCascataImpacto($('#formImp')); });   // mostra "Qual fornecedor?" assim que o setor vira Fornecedor
  $('#formImp').addEventListener('change', ev => {
    const f = $('#formImp');
    if (['setor', 'fornecedorSel'].includes(ev.target.name)) atualizarFornecedorImpacto(f);
    if (ev.target.name === 'empresasSel') preencherServicosImpacto(f, servicoImpactoValor(f));   // só os serviços das empresas marcadas
    else if (ev.target.name === 'servico') { atualizarServicoOutro(f); if (f.elements.servico.value === '__outro') f.elements.servicoOutro.focus(); atualizarCascataImpacto(f); }
  });
  const btnRelImp = $('#btnRelImp'); if (btnRelImp) btnRelImp.onclick = abrirRelImpacto;
  $('#modalRelImp')?.addEventListener('input', ev => {
    if (ev.target.matches('#relImpIni, #relImpFim, #relImpEmpresas, #relImpCausador, #relImpServico, #relImpSituacao, #relImpOrigem, #relImpBusca')) atualizarItensRelImpacto();
  });
  const btnGerarRelImp = $('#btnGerarRelImp'); if (btnGerarRelImp) btnGerarRelImp.onclick = () => gerarRelImpactoPopup('geral');
  const btnRelImpCli = $('#btnRelImpCliente'); if (btnRelImpCli) btnRelImpCli.onclick = () => gerarRelImpactoPopup('cliente');
  const modalRelImp = $('#modalRelImp'); if (modalRelImp) modalRelImp.querySelectorAll('[data-fechar-rel-imp]').forEach(x => x.addEventListener('click', fecharRelImpactoPopup));
  $('#btnCancelarImp').onclick = () => $('#formImp').hidden = true;
  const btnRelDP = $('#btnRelDP'); if (btnRelDP) btnRelDP.onclick = abrirRelDP;
  const btnGerarRelDP = $('#btnGerarRelDP'); if (btnGerarRelDP) btnGerarRelDP.onclick = gerarRelDPPopup;
  const modalRelDP = $('#modalRelDP'); if (modalRelDP) modalRelDP.querySelectorAll('[data-fechar-rel-dp]').forEach(x => x.addEventListener('click', fecharRelDPPopup));
  const segDpEmp = $('#segDpEmp'); if (segDpEmp) segDpEmp.addEventListener('click', ev => { const b = ev.target.closest('button[data-dp-emp]'); if (b) { dpEmpSel = b.dataset.dpEmp; renderDP(); } });
  const tabDP = $('#tabDP'); if (tabDP) {
    tabDP.addEventListener('change', ev => { if (ev.target.matches('.dp-qtd')) salvarCelulaDP(ev.target); });
    tabDP.addEventListener('keydown', ev => { if (ev.target.matches('.dp-qtd') && ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); } });
    tabDP.addEventListener('focusin', ev => { if (ev.target.matches('.dp-qtd')) ev.target.select(); });
  }
  $('#tabImp').addEventListener('click', async ev => {
    const ed = ev.target.closest('[data-editar]');
    if (ed) abrirFormImp(+ed.dataset.editar);
    const rsv = ev.target.closest('[data-resolver]');
    if (rsv) {   // solucionar pede COMO foi solucionado e POR QUEM: abre o formulário já com a data de hoje
      abrirFormImp(+rsv.dataset.resolver);
      const f = $('#formImp');
      f.elements.solucionado.value = hoje();
      if (!f.elements.solucionado_por.value) f.elements.solucionado_por.value = D?.usuario?.nome || '';
      f.elements.solucao.focus();
    }
  });
  $('#formImp').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, corpo = {};
    for (const k of ['data', 'servico', 'setor', 'motivo', 'tempo', 'quando', 'paralisacao', 'solucionado', 'solucao', 'solucionado_por']) corpo[k] = f.elements[k].value.trim() || null;   // serviço: exatamente como no cadastro da empresa
    if (f.elements.servico.value === '__outro') {   // "Outros": serviço digitado à mão
      corpo.servico = servicoImpactoValor(f) || null;
      if (!corpo.servico) { toast('Digite qual é o serviço.', true); f.elements.servicoOutro.focus(); return; }
    }
    if (corpo.solucionado) {   // impacto solucionado: como e por quem
      if (!corpo.solucao) { toast('Informe como o impacto foi solucionado.', true); f.elements.solucao.focus(); return; }
      if (!corpo.solucionado_por) { toast('Informe quem solucionou o impacto.', true); f.elements.solucionado_por.focus(); return; }
    }
    corpo.empresas = impEmpsMarcadas(f).join(' / ') || null;
    const fz = fornecedorDeSetor(f.elements.setor.value);
    if (fz.isForn) {   // setor Fornecedor: precisa dizer qual (CMM, EJ, GLOBO AÇOS ou outro)
      const escolhido = f.elements.fornecedorSel.value, nomeForn = escolhido === '__outro' ? f.elements.fornecedorOutro.value.trim() : (escolhido || fz.nome);
      if (!nomeForn) { toast('Selecione qual fornecedor causou o impacto (CMM, EJ, GLOBO AÇOS ou outros).', true); return; }
      corpo.setor = 'Fornecedor' + FORN_SEP + nomeForn;
    }
    if (f.dataset.linha) corpo.linha = +f.dataset.linha;
    if (await salvarImpacto(corpo, f.dataset.linha ? `Impacto atualizado ${ONDE}` : `Impacto registrado ${ONDE}`)) f.hidden = true;
  });
  $('#btnExcluirImp').onclick = async ev => {
    const b = ev.currentTarget;
    if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = 'Confirmar exclusão'; return; }
    if (await salvarImpacto({ linha: +$('#formImp').dataset.linha, excluir: true }, 'Impacto excluído')) $('#formImp').hidden = true;
  };

  $('#dlgForm').addEventListener('submit', salvarDialogo);
  $('#dlgFechar').onclick = $('#dlgCancelar').onclick = () => $('#dlg').close();
  $('#dlgExcluir').onclick = excluirDialogo;
  $('#dlgCampos').addEventListener('click', ev => {   // documentos do equipamento
    if (ev.target.closest('#eqDocEnviar')) { ev.preventDefault(); eqDocEnviar(); return; }
    const x = ev.target.closest('[data-eqdoc-excluir]'); if (x) { ev.preventDefault(); eqDocExcluir(x); }
  });
  $('#dlgCampos').addEventListener('change', ev => { if (ev.target.id === 'eqDocTipo') { const o = $('#eqDocTipoOutroBox'); if (o) o.hidden = ev.target.value !== '__outro'; } });
  $('#dlgCampos').addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.closest('.eqdoc-novo')) ev.preventDefault(); });
  $('#dlg').addEventListener('close', () => setTimeout(() => { document.activeElement?.blur(); document.querySelectorAll('.tabela-rolagem').forEach(e => e.scrollLeft = 0); document.querySelectorAll('.scroll-topo').forEach(e => e.scrollLeft = 0); }));
  $('#dlgForm').addEventListener('input', ev => {
    if (ev.target.name === 'custo') ev.target.dataset.manual = ev.target.value ? '1' : '';
    if (['equipamento', 'uso', 'quantidade'].includes(ev.target.name)) autoCustoUso(ev.currentTarget);
  });
  $('#btnImportarEq').onclick = importarEquip;
  const btnRelEquip = $('#btnRelEquip'); if (btnRelEquip) btnRelEquip.onclick = abrirRelEquipPopup;
  const btnRelCons = $('#btnRelConsumo'); if (btnRelCons) btnRelCons.onclick = abrirRelConsumo;
  const btnDatas = $('#btnConsDatas'); if (btnDatas) btnDatas.onclick = abrirConsDatas;
  const mcd = $('#modalConsDatas');
  if (mcd) { mcd.querySelectorAll('[data-fechar-cons-datas]').forEach(x => x.addEventListener('click', fecharConsDatas)); $('#btnConsDatasSalvar').onclick = salvarConsDatas; }
  const tabCons = $('#tabEstCons'); if (tabCons) tabCons.addEventListener('click', ev => { const b = ev.target.closest('[data-cons-col]'); if (b) abrirConsSemana(b.dataset.consCol); });
  const mcs = $('#modalConsSemana');
  if (mcs) {
    mcs.querySelectorAll('[data-fechar-cons-sem]').forEach(x => x.addEventListener('click', fecharConsSemana));
    $('#btnConsSemSalvar').onclick = salvarConsSemana;
    $('#btnConsSemExcluir').onclick = excluirConsSemana;
    $('#consSemBusca').addEventListener('input', consSemDesenhar);
    $('#tabConsSemana').addEventListener('input', ev => {
      const t = ev.target, tag = t.dataset.csTag; if (!tag) return;
      const txt = t.value.trim(), q = txt === '' ? 0 : edNum(txt);
      const n = consSem.novos.get(tag) || {}; n[t.dataset.csEmp] = q >= 0 ? q : 0;
      consSem.novos.set(tag, n);
    });
  }
  const mrc = $('#modalRelCons');
  if (mrc) {
    mrc.querySelectorAll('[data-fechar-rel-cons]').forEach(x => x.addEventListener('click', fecharRelConsumo));
    $('#btnGerarRelCons').onclick = gerarRelConsumo;
    mrc.addEventListener('change', ev => {
      const sm = ev.target.dataset.rcSem, it = ev.target.dataset.rcIt;
      if (sm != null) { ev.target.checked ? relCons.sem.add(sm) : relCons.sem.delete(sm); }
      if (it != null) { ev.target.checked ? relCons.it.add(it) : relCons.it.delete(it); relConsDesenhar(); }
    });
    $('#relConsBusca').addEventListener('input', relConsDesenhar);
    $('#relConsSemTodas').onclick = () => { relCons.sem = new Set(estConsumoComCadastros().semanas); relConsDesenhar(); };
    $('#relConsSemNenhuma').onclick = () => { relCons.sem = new Set(); relConsDesenhar(); };
    const visiveis = () => { const f = ganNorm($('#relConsBusca').value || ''); return estConsumoComCadastros().itens.filter(m => !f || ganNorm(m.tag + ' ' + (m.produto || '')).includes(f)); };
    $('#relConsItTodos').onclick = () => { visiveis().forEach(m => relCons.it.add(m.tag)); relConsDesenhar(); };
    $('#relConsItNenhum').onclick = () => { visiveis().forEach(m => relCons.it.delete(m.tag)); relConsDesenhar(); };
    $('#relConsItComConsumo').onclick = () => { relCons.it = new Set(estConsumoComCadastros().itens.filter(m => m.total_consumo > 0).map(m => m.tag)); relConsDesenhar(); };
  }
  const btnGerarRelEquip = $('#btnGerarRelEquip'); if (btnGerarRelEquip) btnGerarRelEquip.onclick = gerarRelEquipPopup;
  const modalRelEquip = $('#modalRelEquip'); if (modalRelEquip) modalRelEquip.querySelectorAll('[data-fechar-rel-equip]').forEach(x => x.addEventListener('click', fecharRelEquipPopup));
  const _eqFE = $('#eqFiltroEmp'); if (_eqFE) _eqFE.addEventListener('change', e => { eqFiltroEmp = e.target.value; renderEquip(); });
  const _eqFN = $('#eqFiltroNome'); if (_eqFN) _eqFN.addEventListener('input', e => { eqFiltroNome = e.target.value.trim(); renderEquip(); });
  const _eqFU = $('#eqFiltroUso'); if (_eqFU) _eqFU.addEventListener('change', e => { eqFiltroUso = e.target.value; renderEquip(); });
  const _eqAg = $('#segEqAgrup'); if (_eqAg) _eqAg.addEventListener('click', e => { const b = e.target.closest('[data-eq-agrup]'); if (b) { eqAgrup = b.dataset.eqAgrup; graficoEquip(eqRtGrafico); } });
  const _eqFC = $('#eqFiltroClear'); if (_eqFC) _eqFC.addEventListener('click', () => { eqFiltroEmp = ''; eqFiltroNome = ''; eqFiltroUso = 'todos'; renderEquip(); });
  $('#btnCopiarCli').onclick = copiarResumo;

  $('#selServ').addEventListener('change', renderTendencia);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderAba);
  ligarApontamento();
  vigiarScrollTopo();
}

// ------------------------------------------------------------ início
(async function iniciar() {
  ref = hoje();
  ligarEventos();
  // Se a navegação veio do Dashboard (?aba=...), essa aba tem prioridade.
  // Caso contrário, restaura a última aba usada pelo usuário.
  // A aba de Tarefas é fixa: ao entrar no sistema ela é sempre a primeira tela (só um link com ?aba=... a troca).
  const abaUrl = new URLSearchParams(window.location.search).get('aba');
  let aba = abaUrl || 'tarefas';
  if (aba === 'estoque') aba = 'estmat';   // a aba única de estoque virou uma aba por assunto
  $('#refData').value = ref;
  const s = segunda(ref);
  per = { ini: s, fim: add(s, 6) };
  try { await carregar(); definirRef(ref); }
  catch (err) { console.error('Erro ao carregar', err); $('#pontoSync').className = 'ponto erro'; $('#arquivoTxt').textContent = err.message; toast('Erro ao carregar os dados: ' + (err && err.message || err), true, 20000); try { definirRef(ref); } catch { } }
  patchDatas();
  atualizarBotoesSegFase();
  mudarAba(document.getElementById('aba-' + aba) && !UI_OCULTOS.abas.includes(aba) ? aba : (document.querySelector('#abas .sidebar-grupo:not([hidden]) button[data-aba]')?.dataset.aba || 'tarefas'));   // aba ocultada pelo administrador não abre nem pelo endereço
  if (typeof tfCarregar === 'function') tfCarregar(true).then(() => { tfAvisoAoAbrir(); if (abaAtual === 'tarefas') renderTarefas(); });
  if (typeof plAvisoNovos === 'function') plAvisoNovos().catch(e => console.warn('aviso de plano novo', e));   // tarefas.js pode não ter chegado (rede/cache): a aba busca o arquivo de novo ao ser aberta   // contador do menu, alertas e aviso ao abrir
  // consulta de versão: a cada 10 s e só com a aba visível (aba em segundo plano não consulta; ao voltar, confere na hora). Antes era a cada 4 s em toda aba aberta.
  setInterval(() => { if (!document.hidden) verificarVersao(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarVersao(); });
  mostrarAtualizacao();   // o sistema online está sempre na versão publicada: uma consulta basta (a repetição a cada 20 s só pesava no servidor)
  $('#btnAtualizar').onclick = verificarAtualizacaoAgora;
})();


// Dashboard v8: ao abrir um indicador, leva a tela ao primeiro ponto de atenção correspondente.
(function(){
  function focoDashboard(){
    const qs=new URLSearchParams(location.search), foco=qs.get('foco');
    if(!foco) return;
    let seletores=[];
    if(foco==='critico') seletores=['.f-vermelho','.valor-neg','tr .farol'];
    else if(foco==='falta-semana') seletores=['.f-vermelho','.valor-neg'];
    else if(foco==='acima-media') seletores=['.f-vermelho','.valor-neg'];
    else if(foco==='aberto') seletores=['.f-vermelho','tbody tr'];
    else seletores=['.f-vermelho','.valor-neg','.farol'];
    let el=null; for(const sel of seletores){ el=document.querySelector(sel); if(el) break; }
    if(!el) return;
    const alvo=el.closest('tr,.bloco,.card')||el; alvo.classList.add('foco-dashboard');
    setTimeout(()=>alvo.scrollIntoView({behavior:'smooth',block:'center'}),180);
  }
  window.addEventListener('load',()=>setTimeout(focoDashboard,900));
  const obs=new MutationObserver(()=>{ if(new URLSearchParams(location.search).get('foco')) setTimeout(focoDashboard,80); });
  const app=document.querySelector('#app,.conteudo,main'); if(app) obs.observe(app,{childList:true,subtree:true});
  setTimeout(()=>obs.disconnect(),5000);
})();



// Efetivo do cronograma por atividade catalogada. Equipes compartilhadas não são somadas em duplicidade.
const GAN_REC={dados:{rev:0,itens:{}},carregada:false,carregando:false,erro:'',inicio:'',fim:'',periodo:0,linhas:[]};
function ganRecChave(a){return JSON.stringify([String(a.empresa||'').trim(),String(a.codigo||'').trim()]);}
function ganRecPadrao(a){const n=ganNorm(a.atividade||a.servico).replace(/[^A-Z0-9]/g,'');
 if(n.includes('PREMONT'))return {pessoas:12,equipe:'Pré-montagem',constante:true};
 if(/CHECKLIST/.test(n))return {pessoas:2,equipe:'Checklist',constante:false};
 if((/JOIST|VIGA/.test(n))&&/ICAM|MONT|INSTAL/.test(n))return {pessoas:5,equipe:'Içamento e montagem',constante:false};
 return {pessoas:null,equipe:'',constante:false};}
function ganRecConfig(a){const k=ganRecChave(a),salvo=GAN_REC.dados.itens?.[k];const r=salvo||ganRecPadrao(a),compartilhar=typeof r.compartilhar==='boolean'?r.compartilhar:!!String(r.equipe||'').trim();return {...r,equipe:compartilhar?(r.equipe||''):'',compartilhar,personalizado:!!salvo};}
async function ganRecCarregar(){if(GAN_REC.carregada)return GAN_REC.dados;if(GAN_REC.promessa)return GAN_REC.promessa;
 GAN_REC.carregando=true;GAN_REC.promessa=(async()=>{try{const r=await fetch(API+'cronograma-equipes',{cache:'no-store'}),j=await lerJson(r,'ao ler o efetivo do cronograma');if(!r.ok)throw Error(j.erro||'Falha ao ler equipes.');GAN_REC.dados=j;GAN_REC.carregada=true;GAN_REC.erro='';return j;}catch(e){GAN_REC.erro=e.message;throw e;}finally{GAN_REC.carregando=false;GAN_REC.promessa=null;}})();return GAN_REC.promessa;}
function ganRecAlocacoes(linhas){const mapa=new Map();for(const l of linhas){for(const a of l.it._ganAtividades||[]){const k=ganRecChave(a);if(!mapa.has(k))mapa.set(k,{a,k,atividadeChave:ganDataKey(l.it),inicio:l.ini,fim:l.fimPrev,...ganRecConfig(a)});}}return [...mapa.values()];}
function ganRecGrupo(r){return r.compartilhar&&r.equipe.trim()?'equipe:'+ganNorm(r.equipe.trim()).replace(/\s+/g,' '):'atividade:'+r.k;}
function ganRecHistDados(linhas,inicio,fim){if(!ehISO(inicio)||!ehISO(fim)||fim<inicio||diasEntre(inicio,fim)>3660)throw Error('Escolha um período válido de até 10 anos.');
 const todos=ganRecAlocacoes(linhas),itens=todos.filter(r=>ehISO(r.inicio)&&ehISO(r.fim)&&r.fim>=r.inicio),grupos=new Map();
 for(const r of itens){if(r.pessoas==null)continue;const k=ganRecGrupo(r);if(!grupos.has(k))grupos.set(k,{k,nome:r.equipe||r.a.atividade,itens:[],diario:new Map(),cor:['#1765b3','#149781','#a56516','#8754b5','#c14c5a','#467889'][grupos.size%6]});grupos.get(k).itens.push(r);}
 const dias=[];for(let d=inicio;d<=fim;d=add(d,1)){if(!diaUtil(d))continue;let total=0,conflitos=0;const valores=[];
  for(const g of grupos.values()){const ativos=g.itens.filter(r=>r.inicio<=d&&r.fim>=d);const constantes=g.itens.filter(r=>r.constante);const continua=constantes.length&&constantes.map(r=>r.inicio).sort()[0]<=d&&constantes.map(r=>r.fim).sort().at(-1)>=d;
   const usados=continua?[...ativos,...constantes.filter(r=>!ativos.includes(r))]:ativos;const q=usados.length?Math.max(...usados.map(r=>Number(r.pessoas)||0)):0;total+=q;g.diario.set(d,q);valores.push(q);
   if(new Set(ativos.filter(r=>Number(r.pessoas)>0).map(r=>r.atividadeChave)).size>1)conflitos++;}
  dias.push({data:d,total,valores,conflitos,pendentes:itens.filter(r=>r.pessoas==null&&r.inicio<=d&&r.fim>=d).length});}
 return{dias,grupos:[...grupos.values()],itens:todos,pico:Math.max(0,...dias.map(d=>d.total)),semEquipe:todos.filter(r=>r.pessoas==null).length,semDatas:todos.filter(r=>!ehISO(r.inicio)||!ehISO(r.fim)||r.fim<r.inicio).length,diasConflito:dias.filter(d=>d.conflitos).length,pessoasDia:dias.reduce((s,d)=>s+d.total,0)};}
function ganRecResumoLinha(l){const rs=(l.it._ganAtividades||[]).map(ganRecConfig),grupos=new Map();let indef=0;rs.forEach((r,i)=>{if(r.pessoas==null){indef++;return;}const k=r.equipe.trim()?ganNorm(r.equipe):'item:'+i;grupos.set(k,Math.max(grupos.get(k)||0,Number(r.pessoas)));});const n=[...grupos.values()].reduce((s,v)=>s+v,0);return (indef?(n?n+' + a definir':'A definir'):nf(n,0)+' pessoas')+(rs.some(r=>r.equipe)?' · equipe compartilhada':'');}
function ganRecHistHtml(linhas,inicio,fim,diario=false,relatorio=false){const h=ganRecHistDados(linhas,inicio,fim),passo=diario?1:7,cols=[];for(let d=inicio;d<=fim;d=add(d,passo)){const f=minD(fim,add(d,passo-1)),ds=h.dias.filter(x=>x.data>=d&&x.data<=f);const pico=ds.reduce((p,x)=>!p||x.total>p.total?x:p,null);cols.push({d,f,pico});}
 const tamanho=Math.max(1,Math.ceil(cols.length/26)),blocos=[];for(let i=0;i<cols.length;i+=tamanho){const cs=cols.slice(i,i+tamanho),v=cs.reduce((p,x)=>!p.pico||x.pico&&x.pico.total>p.pico.total?x:p,cs[0]);blocos.push({d:cs[0].d,f:cs.at(-1).f,pico:v.pico});}
 const W=1200,H=245,L=60,C=(W-L-15)/Math.max(1,blocos.length),max=Math.max(1,h.pico);let svg='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Histograma de pessoas por atividade e equipe" viewBox="0 0 '+W+' '+H+'" style="width:100%;min-width:650px">';
 for(let i=0;i<=4;i++){const q=Math.ceil(max*i/4),y=185-145*q/max;svg+='<line x1="50" x2="1190" y1="'+y+'" y2="'+y+'" stroke="#dbe2eb"/><text x="42" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="#64748b">'+nf(q,0)+'</text>';}
 blocos.forEach((b,i)=>{let y=185;const x=L+i*C;h.grupos.forEach((g,j)=>{const q=b.pico?.valores[j]||0,alt=q/max*145;if(q)svg+='<rect x="'+(x+3)+'" y="'+(y-alt)+'" width="'+Math.max(2,C-6)+'" height="'+alt+'" fill="'+g.cor+'"><title>'+esc(g.nome+': '+q+' pessoas · '+fdA(b.pico.data))+'</title></rect>';y-=alt;});svg+='<text x="'+(x+C/2)+'" y="'+(y-5)+'" text-anchor="middle" font-size="11" font-weight="bold" fill="#0a2c57">'+(b.pico?.total||0)+(b.pico?.pendentes?'+?':'')+'</text><text x="'+(x+C/2)+'" y="202" text-anchor="middle" font-size="9" fill="#64748b">'+fdA(b.d).slice(0,5)+'</text>'+(b.f!==b.d?'<text x="'+(x+C/2)+'" y="214" text-anchor="middle" font-size="9" fill="#64748b">a '+fdA(b.f).slice(0,5)+'</text>':'');});svg+='</svg>';
 const legenda=h.grupos.map(g=>'<span style="display:inline-block;margin:4px 14px 4px 0"><i style="display:inline-block;width:10px;height:10px;background:'+g.cor+'"></i> '+esc(g.nome)+'</span>').join('');
 return '<section class="bloco gan-efetivo" style="break-inside:avoid"><h2>Histograma de pessoas por atividade</h2><p><b>Pico '+(h.semEquipe||h.semDatas?'mínimo informado: ':'previsto: ')+nf(h.pico,0)+' pessoas</b> · '+nf(h.pessoasDia,0)+' pessoas-dia · '+h.semEquipe+' atividade(s) com equipe a definir · '+h.semDatas+' sem datas</p><p class="nota">'+fdA(inicio)+' a '+fdA(fim)+'. Segunda a sexta. '+(diario?'Valores diários.':'Barras = pico diário de cada período, sem somar pessoas de dias diferentes.')+' '+(tamanho>1?'Períodos agrupados para manter a leitura. ':'')+'A composição colorida é a do dia do pico. Equipes com o mesmo nome contam uma vez pelo maior efetivo informado. Pré-montagem constante entre o primeiro início e o último fim planejado da equipe.</p><div style="overflow:auto">'+svg+'</div><div class="nota">'+legenda+'</div>'+(h.diasConflito?'<p class="aviso">'+h.diasConflito+' dia(s) com atividades simultâneas para a mesma equipe. O histograma evita duplicação, mas é necessário conferir a sequência e a capacidade de atendimento.</p>':'')+(relatorio?'':'<details><summary>Conferir efetivo por data</summary><div class="tabela-rolagem" style="max-height:350px;overflow:auto"><table><thead><tr><th>Data</th>'+h.grupos.map(g=>'<th>'+esc(g.nome)+'</th>').join('')+'<th>Total de pessoas</th><th>A definir</th></tr></thead><tbody>'+h.dias.map(d=>'<tr><td>'+fdA(d.data)+'</td>'+d.valores.map(q=>'<td>'+nf(q,0)+'</td>').join('')+'<td><b>'+nf(d.total,0)+'</b></td><td>'+d.pendentes+'</td></tr>').join('')+'</tbody></table></div></details>')+'</section>';}
function ganRecRender(linhas){GAN_REC.linhas=linhas;let box=document.getElementById('ganHistograma');if(!box){box=document.createElement('div');box.id='ganHistograma';document.getElementById('ganGrafico').closest('.bloco').after(box);}
 if(!GAN_REC.carregada){box.innerHTML='<p class="nota">'+esc(GAN_REC.erro||'Carregando equipes do cronograma...')+'</p>';if(!GAN_REC.carregando&&!GAN_REC.erro)ganRecCarregar().then(()=>renderGantt()).catch(()=>ganRecRender(GAN_REC.linhas));return;}
 if(!GAN_REC.inicio){GAN_REC.inicio=segunda(corte());GAN_REC.fim=add(GAN_REC.inicio,27);}const toolbar='<div class="bloco barra-acoes"><label>De <input type="date" data-gr-inicio value="'+GAN_REC.inicio+'"></label><label>Até <input type="date" data-gr-fim value="'+GAN_REC.fim+'"></label><label><input type="checkbox" data-gr-diario'+(GAN_REC.diario?' checked':'')+'> Por dia</label><button class="btn" data-gr-aplicar>Aplicar período</button><button class="btn" data-gr-equipes>Equipes por atividade</button></div>';
 try{box.innerHTML=toolbar+ganRecHistHtml(linhas,GAN_REC.inicio,GAN_REC.fim,GAN_REC.diario);}catch(e){box.innerHTML=toolbar+'<p class="aviso">'+esc(e.message)+'</p>';}}
async function ganRecAbrir(){try{await ganRecCarregar();}catch(e){return toast(e.message,true);}const lista=ganRecAlocacoes(GAN_REC.linhas);const equipes=[...new Set(['Pré-montagem','Içamento e montagem','Checklist',...lista.map(r=>r.equipe)].filter(Boolean))];const dlg=document.createElement('dialog');dlg.className='bm-copiar';dlg.style.cssText='width:min(1200px,95vw);max-height:90vh;overflow:auto';const pode=!document.body.classList.contains('somente-leitura')&&D?.usuario?.perfil!=='leitura';dlg.innerHTML='<form><h2>Equipe por atividade do catálogo</h2><p class="nota">Padrões: pré-montagem 12; içamento de joists e vigas 5 (mesma equipe); checklist 2. Marque Compartilhar equipe na atividade e escolha a equipe. Desmarcada, a equipe é exclusiva e seu efetivo é somado separadamente. Em branco = a definir; zero = não utiliza equipe. Constante mantém a equipe mobilizada nos intervalos entre suas atividades. A janela abaixo segue o filtro atual do Gantt.</p><input type="search" data-gr-busca placeholder="Buscar código, atividade ou empresa" style="width:100%"><div style="overflow:auto;max-height:55vh"><table><thead><tr><th>Empresa / código</th><th>Atividade / local</th><th>Pessoas</th><th>Compartilhar equipe</th><th>Qual equipe?</th><th>Constante</th></tr></thead><tbody>'+lista.map((r,i)=>'<tr data-gr-row="'+i+'"><td>'+esc(r.a.empresa)+'<br>'+esc(r.a.codigo)+'</td><td>'+esc(r.a.atividade)+'<small style="display:block">'+esc(r.a.item_desc||'')+'</small></td><td><input type="number" min="0" max="10000" step="1" data-gr-pessoas value="'+(r.pessoas??'')+'" style="width:80px"'+(!pode?' disabled':'')+'></td><td><label><input type="checkbox" data-gr-compartilhar'+(r.compartilhar?' checked':'')+(!pode?' disabled':'')+'> Compartilhar</label></td><td><input data-gr-equipe list="ganRecEquipesOpcoes" maxlength="100" value="'+esc(r.equipe)+'" placeholder="Escolha ou nomeie a equipe"'+(!pode||!r.compartilhar?' disabled':'')+'><small>'+(!r.personalizado?'Padrão informado':'Personalizado')+'</small></td><td><input type="checkbox" data-gr-constante'+(r.constante?' checked':'')+(!pode?' disabled':'')+'></td></tr>').join('')+'</tbody></table></div><datalist id="ganRecEquipesOpcoes">'+equipes.map(e=>'<option value="'+esc(e)+'"></option>').join('')+'</datalist><p data-gr-erro role="status"></p><div class="acoes"><button type="button" class="btn" data-gr-fechar>Fechar</button>'+(pode?'<button type="submit" class="btn primario">Salvar equipes</button>':'')+'</div></form>';document.body.appendChild(dlg);dlg.showModal();dlg.addEventListener('close',()=>dlg.remove());dlg.querySelector('[data-gr-fechar]').onclick=()=>dlg.close();dlg.querySelector('[data-gr-busca]').oninput=e=>{const q=ganNorm(e.target.value);dlg.querySelectorAll('[data-gr-row]').forEach(tr=>tr.hidden=!ganNorm(tr.textContent).includes(q));};
 dlg.addEventListener('change',ev=>{if(!ev.target.matches('[data-gr-compartilhar]'))return;const row=ev.target.closest('[data-gr-row]'),inp=row.querySelector('[data-gr-equipe]');inp.disabled=!ev.target.checked;if(ev.target.checked)inp.focus();});
 dlg.querySelector('form').onsubmit=async ev=>{ev.preventDefault();if(!pode)return;const erro=dlg.querySelector('[data-gr-erro]'),btn=dlg.querySelector('[type=submit]');const itens=[];for(const tr of dlg.querySelectorAll('[data-gr-row]')){const r=lista[Number(tr.dataset.grRow)],v=tr.querySelector('[data-gr-pessoas]').value,n=v===''?null:Number(v),compartilhar=tr.querySelector('[data-gr-compartilhar]').checked,equipe=compartilhar?tr.querySelector('[data-gr-equipe]').value.trim():'',constante=tr.querySelector('[data-gr-constante]').checked;if(n!==null&&(!Number.isInteger(n)||n<0||n>10000)){erro.textContent='Informe pessoas em número inteiro entre 0 e 10000.';return;}if(compartilhar&&!equipe){erro.textContent='Escolha a equipe compartilhada para '+r.a.codigo+'.';return;}if(n!==r.pessoas||equipe!==r.equipe||compartilhar!==r.compartilhar||constante!==r.constante||!r.personalizado)itens.push({empresa:r.a.empresa,codigo:r.a.codigo,pessoas:n,equipe,compartilhar,constante});}if(!itens.length){dlg.close();return;}btn.disabled=true;try{const j=await postar(API+'cronograma-equipes',{rev:GAN_REC.dados.rev,itens});GAN_REC.dados=j.config;dlg.close();renderGantt();toast('Equipes do cronograma salvas.');}catch(e){erro.textContent=e.message;}finally{btn.disabled=false;}};}
document.addEventListener('click',ev=>{const t=ev.target;if(t.closest('[data-gr-equipes]'))ganRecAbrir();if(t.closest('[data-gr-aplicar]')){const b=document.getElementById('ganHistograma');GAN_REC.inicio=b.querySelector('[data-gr-inicio]').value;GAN_REC.fim=b.querySelector('[data-gr-fim]').value;GAN_REC.diario=b.querySelector('[data-gr-diario]').checked;ganRecRender(GAN_REC.linhas);}});
