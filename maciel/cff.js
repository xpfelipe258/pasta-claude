'use strict';
// ------------------------------------------------------------------------------------------------
// CRONOGRAMA FÍSICO-FINANCEIRO (menu Financeiro)
// Quanto o avanço físico PREVISTO e o REALIZADO geram (ou vão gerar) em reais, atividade por atividade do catálogo do BM:
//   valor da atividade = valor do item do contrato RÓTULA × peso da atividade (o mesmo da Medição — bmPrecoAtividade);
//   previsto           = datas do cronograma do cliente (as do Gantt): avanço LINEAR por dia útil entre o início e o prazo da(s) linha(s)
//                        do cronograma ligadas à atividade (pjAtividadesBm) × valor da atividade;
//   realizado          = o que foi lançado/apontado até a data de referência (grade + apontamentos do BM, bmRealizado) ÷ quantidade × valor;
//   projetado          = realizado até a referência + o que o cronograma ainda prevê depois dela (o atraso acumulado não é recuperado), limitado ao valor.
// Módulos: GERAL (soma de todas as atividades dos catálogos das empresas) e um por empresa. Atividade do catálogo sem linha no cronograma
// entra no valor e no realizado, mas fica "sem cronograma" (nada previsto) — aparece destacada para ser ligada ao cronograma.
// Depende de app.js e projecao.js: M, ref, bmTab, bmItens, bmPrecoAtividade, bmQtdFinanceira, ganBmDatasAtividade, ganItensCliente,
// pjAtividadesBm, faseFiltro, segunda, add, diaUtil, contarDiasUteis, trocarGrafico, eixos, cor, rs, rs2, nf, fd, fdA, esc, cap, soma0.
// ------------------------------------------------------------------------------------------------
const CFF = { mod: '', vista: 'semana', ini: '', fim: '', dados: null };   // ini/fim = período desejado ('' = o cronograma inteiro)
const CFF_R = 'RÓTULA';

function cffDiasEixo(a, b) { const l = []; for (let d = a; d <= b; d = add(d, 1)) l.push(d); return l; }

// avanço linear por dia útil da linha do cronograma em cada dia do eixo (0 antes do início, 1 a partir do prazo)
function cffFracLinha(it, dias) {
  const tot = Math.max(1, contarDiasUteis(add(it.inicio_plan, -1), it.prazo));
  let n = 0;
  return dias.map(d => {
    if (d < it.inicio_plan) return 0;
    if (d >= it.prazo) return 1;
    if (diaUtil(d)) n++;
    return Math.min(1, n / tot);
  });
}

function cffCalcCliente() {   // obra sem catálogo de atividades: linhas do cronograma do cliente ligadas pelo nome (forma antiga)
  const base = ref;
  // linhas do cronograma do cliente (todas as fases, sem o filtro de fase da tela)
  let linhas = [];
  const fa = faseFiltro;
  faseFiltro = '';
  try { linhas = ganItensCliente().filter(it => it.inicio_plan && it.prazo && it.qtd); } finally { faseFiltro = fa; }
  // catálogo: valor de cada atividade (item × peso)
  const cat = bmTab('bm_atividades').filter(a => a.empresa && a.codigo);
  const empresasCat = [...new Set(cat.map(a => a.empresa))];
  const valor = new Map();   // 'EMP|CODIGO' → { total, itemDesc, item }
  empresasCat.forEach(emp => {
    bmItens(emp, base).forEach(bi => bi.ats.forEach(x => valor.set(emp + '|' + x.a.codigo, { total: bmPrecoAtividade(bi, x.a, CFF_R).total, itemDesc: bi.desc, item: bi.item })));
  });
  // ligação linha do cronograma → atividades do catálogo
  const ligadas = new Map();   // 'EMP|CODIGO' → [linhas]
  linhas.forEach(it => {
    const ats = pjAtividadesBm(it) || [];
    ats.forEach(a => { const k = a.empresa + '|' + a.codigo; if (!ligadas.has(k)) ligadas.set(k, []); ligadas.get(k).push(it); });
  });
  // eixo de dias: do primeiro início/lançamento até o último prazo (ou a referência)
  const reais = new Map();
  let dMin = null, dMax = base;
  linhas.forEach(it => { if (!dMin || it.inicio_plan < dMin) dMin = it.inicio_plan; if (it.prazo > dMax) dMax = it.prazo; });
  cat.forEach(a => {
    const ds = ganBmDatasAtividade(a, base).map(([d, v]) => [d, a.controle ? bmQtdFinanceira(a, v) : v]);
    reais.set(a.empresa + '|' + a.codigo, ds);
    ds.forEach(([d]) => { if (!dMin || d < dMin) dMin = d; });
  });
  if (!dMin) dMin = base;
  const ini = segunda(dMin), fim = add(segunda(dMax), 6);
  const dias = cffDiasEixo(ini, fim), n = dias.length, ib = Math.min(n - 1, Math.max(0, dias.indexOf(base)));
  const idx = new Map(dias.map((d, i) => [d, i]));
  const fracLinha = new Map(linhas.map(it => [it, cffFracLinha(it, dias)]));

  const atividades = cat.map(a => {
    const k = a.empresa + '|' + a.codigo, v = valor.get(k) || { total: 0, itemDesc: a.item_desc, item: a.item }, rows = ligadas.get(k) || [];
    // previsto: média das linhas do cronograma ligadas, ponderada pela quantidade da linha
    let pf = new Array(n).fill(0);
    if (rows.length) {
      const pesos = rows.map(it => (it.bm_percentual ? 1 : Number(it.qtd) || 1)), pt = soma0(pesos, x => x) || 1;
      rows.forEach((it, j) => { const f = fracLinha.get(it); for (let i = 0; i < n; i++) pf[i] += f[i] * pesos[j] / pt; });
    }
    // realizado: acumulado por dia (limitado a 100% da quantidade)
    const rf = new Array(n).fill(0), porDia = new Map();
    (reais.get(k) || []).forEach(([d, q]) => porDia.set(d, (porDia.get(d) || 0) + q));
    let ac = 0;
    for (let i = 0; i <= ib; i++) { ac += porDia.get(dias[i]) || 0; rf[i] = a.qtd > 0 ? Math.min(1, ac / a.qtd) : 0; }
    for (let i = ib + 1; i < n; i++) rf[i] = rf[ib];
    const V = v.total;
    const prev = pf.map(f => f * V), real = rf.map(f => f * V);
    const proj = real.map((r, i) => (i <= ib ? r : Math.min(V, real[ib] + Math.max(0, prev[i] - prev[ib]))));
    const iniRows = rows.length ? rows.map(it => it.inicio_plan).sort()[0] : null, fimRows = rows.length ? rows.map(it => it.prazo).sort().pop() : null;
    return { a, emp: a.empresa, item: v.item || a.item, itemDesc: v.itemDesc || a.item_desc, V, prev, real, proj, semCrono: !rows.length, iniCrono: iniRows, fimCrono: fimRows,
      linhasCrono: rows.map(it => it.servico + (it.frente ? ' (' + it.frente + ')' : '')), pctPrev: V ? prev[ib] / V : 0, pctReal: V ? real[ib] / V : 0 };
  });
  // módulos: GERAL + empresas
  const somar = lista => {
    const t = { V: 0, prev: new Array(n).fill(0), real: new Array(n).fill(0), proj: new Array(n).fill(0), semCronoV: 0, semCronoN: 0, n: lista.length };
    lista.forEach(x => {
      t.V += x.V;
      for (let i = 0; i < n; i++) { t.prev[i] += x.prev[i]; t.real[i] += x.real[i]; t.proj[i] += x.proj[i]; }
      if (x.semCrono) { t.semCronoV += x.V; t.semCronoN++; }
    });
    return t;
  };
  const ordem = M.empresas.map(e => e.nome).filter(nm => empresasCat.includes(nm)).concat(empresasCat.filter(nm => !M.empresas.some(e => e.nome === nm)));
  const modulos = { '': somar(atividades) };
  ordem.forEach(nm => { modulos[nm] = somar(atividades.filter(x => x.emp === nm)); });
  return { base, dias, idx, ib, atividades, modulos, empresas: ordem, linhas };
}

// Cronograma físico-financeiro a partir do CRONOGRAMA (Gantt) montado pelo catálogo de atividades (31/12/2026):
//   cada linha do Gantt = uma atividade da obra com as atividades das empresas que a executam (mesmo código na numeração da obra);
//   previsto  = datas da linha no Gantt, linear por dia útil, × valor de cada atividade (item × peso, como na Medição);
//   realizado = a série lançada da atividade (grade/BM, a mesma do Gantt), ajustada para fechar com o realizado da MEDIÇÃO na data de referência;
//   fiscalização (empresa medida pelo avanço da obra) = valor dela na linha da atividade que acompanha; realizado = avanço da obra nessa atividade.
function cffCalc() {
  const base = ref;
  let gl = null;
  const fa = faseFiltro;
  faseFiltro = '';
  try { gl = typeof ganCatalogoLinhas === 'function' ? ganCatalogoLinhas(base, 'geral') : null; } finally { faseFiltro = fa; }
  if (!gl || !gl.length) return cffCalcCliente();
  const cat = bmTab('bm_atividades').filter(a => a.empresa && a.codigo);
  const empresasCat = [...new Set(cat.map(a => a.empresa))];
  const valor = new Map();
  empresasCat.forEach(emp => {
    bmItens(emp, base).forEach(bi => bi.ats.forEach(x => valor.set(emp + '|' + x.a.codigo, { total: bmPrecoAtividade(bi, x.a, CFF_R).total, itemDesc: bi.desc, item: bi.item })));
  });
  const fisc = a => typeof ganEhFiscalizacao === 'function' && ganEhFiscalizacao(a);
  // linha do Gantt de cada atividade (execução) e linhas acompanhadas por cada atividade de fiscalização
  const linhaDe = new Map(), porChave = new Map();
  gl.forEach(l => {
    (l.it._ganAtividades || []).forEach(a => linhaDe.set(a.empresa + '|' + a.codigo, l));
    (porChave.get(l.it._ganCodigo) || porChave.set(l.it._ganCodigo, []).get(l.it._ganCodigo)).push(l);
  });
  const linhasDe = a => {
    if (!fisc(a)) { const l = linhaDe.get(a.empresa + '|' + a.codigo); return l ? [l] : []; }
    return [...new Set(bmAvancoFontes(a).flatMap(k => porChave.get(k) || []))];
  };
  // eixo de dias
  let dMin = null, dMax = base;
  gl.forEach(l => { const it = l.it; if (it.inicio_plan && (!dMin || it.inicio_plan < dMin)) dMin = it.inicio_plan; if (it.prazo && it.prazo > dMax) dMax = it.prazo; if (l.ri && (!dMin || l.ri < dMin)) dMin = l.ri; });
  if (!dMin) dMin = base;
  const ini = segunda(dMin), fim = add(segunda(dMax), 6);
  const dias = cffDiasEixo(ini, fim), n = dias.length, ib = Math.min(n - 1, Math.max(0, dias.indexOf(base)));
  const idx = new Map(dias.map((d, i) => [d, i]));
  const comDatas = l => l.it.inicio_plan && l.it.prazo;
  const fracLinha = new Map(gl.filter(comDatas).map(l => [l, cffFracLinha(l.it, dias)]));
  // fração realizada acumulada por dia de uma atividade de execução (série do Gantt), fechando com a Medição na referência
  const serieFrac = new Map();
  const fracExec = a => {
    const k = a.empresa + '|' + a.codigo;
    if (serieFrac.has(k)) return serieFrac.get(k);
    const q = Number(a.qtd) || 0, rf = new Array(n).fill(0), porDia = new Map();
    (ganCatSerie(a, base) || []).forEach(([d, v]) => porDia.set(d, (porDia.get(d) || 0) + v));
    let ac = 0;
    for (let i = 0; i <= ib; i++) { ac += porDia.get(dias[i]) || 0; rf[i] = ac; }
    const alvo = q > 0 ? Math.min(q, bmRealizado(a, base)) : 0;
    if (rf[ib] > 1e-9) { const f = alvo / rf[ib]; for (let i = 0; i <= ib; i++) rf[i] *= f; }
    else if (alvo > 0) rf[ib] = alvo;   // medido sem série diária (lançamento manual da medição): entra na referência
    for (let i = 0; i <= ib; i++) rf[i] = q > 0 ? Math.min(1, rf[i] / q) : 0;
    for (let i = ib + 1; i < n; i++) rf[i] = rf[ib];
    const out = { rf, q };
    serieFrac.set(k, out);
    return out;
  };
  const execs = cat.filter(a => !fisc(a));
  const fracFisc = a => {   // avanço da obra nas atividades de execução que a fiscalização acompanha (ponderado pela quantidade)
    const alvo = new Set(bmAvancoFontes(a)), ms = execs.filter(x => Number(x.qtd) > 0 && alvo.has(ganCatCodigo(x)));
    const Q = soma0(ms, x => Number(x.qtd) || 0), rf = new Array(n).fill(0);
    if (Q > 0) ms.forEach(x => { const s = fracExec(x); for (let i = 0; i < n; i++) rf[i] += s.rf[i] * s.q / Q; });
    const meta = Math.min(1, (Number(a.qtd) || 0) > 0 ? bmRealizado(a, base) / Number(a.qtd) : 0);
    if (rf[ib] > 1e-9) { const f = meta / rf[ib]; for (let i = 0; i < n; i++) rf[i] = Math.min(1, rf[i] * f); }
    else if (meta > 0) for (let i = ib; i < n; i++) rf[i] = meta;
    return rf;
  };
  const atividades = cat.map(a => {
    const k = a.empresa + '|' + a.codigo, v = valor.get(k) || { total: 0, itemDesc: a.item_desc, item: a.item }, rows = linhasDe(a).filter(comDatas);
    let pf = new Array(n).fill(0);
    if (rows.length) {
      const pesos = rows.map(l => Number(l.it.qtd) || 1), pt = soma0(pesos, x => x) || 1;
      rows.forEach((l, j) => { const f = fracLinha.get(l); for (let i = 0; i < n; i++) pf[i] += f[i] * pesos[j] / pt; });
    }
    const rf = fisc(a) ? fracFisc(a) : fracExec(a).rf;
    const V = v.total, prev = pf.map(f => f * V), real = rf.map(f => f * V);
    const proj = real.map((r, i) => (i <= ib ? r : Math.min(V, real[ib] + Math.max(0, prev[i] - prev[ib]))));
    const todas = linhasDe(a);
    return { a, emp: a.empresa, item: v.item || a.item, itemDesc: v.itemDesc || a.item_desc, V, prev, real, proj, semCrono: !rows.length, fiscal: fisc(a),
      iniCrono: rows.length ? rows.map(l => l.it.inicio_plan).sort()[0] : null, fimCrono: rows.length ? rows.map(l => l.it.prazo).sort().pop() : null,
      linhasCrono: todas.map(l => `${cap(l.it.servico)} · ${l.it._ganCodigo} (${cap(l.it._ganBaseFrente || l.it.frente)})`), linhasRef: todas,
      pctPrev: V ? prev[ib] / V : 0, pctReal: V ? real[ib] / V : 0 };
  }).filter(x => x.V > 0 || (Number(x.a.qtd) || 0) > 0);
  const somar = lista => {
    const t = { V: 0, prev: new Array(n).fill(0), real: new Array(n).fill(0), proj: new Array(n).fill(0), semCronoV: 0, semCronoN: 0, n: lista.length };
    lista.forEach(x => {
      t.V += x.V;
      for (let i = 0; i < n; i++) { t.prev[i] += x.prev[i]; t.real[i] += x.real[i]; t.proj[i] += x.proj[i]; }
      if (x.semCrono && x.V > 0) { t.semCronoV += x.V; t.semCronoN++; }
    });
    return t;
  };
  const ordem = M.empresas.map(e => e.nome).filter(nm => empresasCat.includes(nm)).concat(empresasCat.filter(nm => !M.empresas.some(e => e.nome === nm)));
  const modulos = { '': somar(atividades) };
  ordem.forEach(nm => { modulos[nm] = somar(atividades.filter(x => x.emp === nm)); });
  // cumprimento de cada linha do cronograma (físico do Gantt + financeiro das atividades da linha, inclusive a fiscalização que a acompanha)
  const fin = new Map();
  atividades.forEach(x => x.linhasRef.forEach(l => { const f = fin.get(l) || { V: 0, prev: 0, real: 0 }; const p = 1 / x.linhasRef.length; f.V += x.V * p; f.prev += x.prev[ib] * p; f.real += x.real[ib] * p; fin.set(l, f); }));
  const cumprimento = gl.map(l => ({ l, ...cffSituacao(l, base), fin: fin.get(l) || { V: 0, prev: 0, real: 0 } }));
  return { base, dias, idx, ib, atividades, modulos, empresas: ordem, linhas: gl.map(l => l.it), cumprimento, porGantt: true };
}

// Situação de cumprimento de uma linha do cronograma na data de referência (físico: realizado × previsto pelas datas do Gantt)
function cffSituacao(l, base) {
  const it = l.it, pr = Math.min(1, l.pctPrev || 0), re = Math.min(1, l.pctReal || 0);
  let k, rot;
  if (re >= 0.999) { k = it.prazo && l.rf && l.rf > it.prazo ? 'concl-atraso' : 'concl'; rot = k === 'concl' ? 'CONCLUÍDA' : 'CONCLUÍDA COM ATRASO'; }
  else if (!it.inicio_plan || !it.prazo) { k = 'sem-datas'; rot = 'SEM DATAS'; }
  else if (base < it.inicio_plan) { k = re > 0 ? 'adiantada' : 'a-iniciar'; rot = re > 0 ? 'INICIADA ANTES' : 'A INICIAR'; }
  else if (base >= it.prazo) { k = 'vencida'; rot = 'PRAZO VENCIDO'; }
  else if (re <= 0) { k = 'nao-iniciada'; rot = 'NÃO INICIADA'; }
  else if (re >= pr - 1e-9) { k = 'no-prazo'; rot = 'NO PRAZO'; }
  else if (re >= pr * 0.9) { k = 'atencao'; rot = 'ATENÇÃO'; }
  else { k = 'atrasada'; rot = 'ATRASADA'; }
  const cor = { concl: 'verde', 'concl-atraso': 'verde', 'no-prazo': 'verde', adiantada: 'verde', atencao: 'amarelo', atrasada: 'vermelho', vencida: 'vermelho', 'nao-iniciada': 'vermelho', 'a-iniciar': 'pendente', 'sem-datas': 'pendente' }[k];
  return { sit: k, rot, cor, pr, re, desvio: re - pr };
}
// ---------------------------------------------------------------- cumprimento do cronograma (gestão visual)
// Cada atividade do cronograma (Gantt): barra cinza = % previsto pelas datas, barra colorida = % realizado (produção lançada), situação e o R$ da medição.
const CFF_SIT_ORDEM = ['vencida', 'nao-iniciada', 'atrasada', 'atencao', 'no-prazo', 'adiantada', 'concl-atraso', 'concl', 'a-iniciar', 'sem-datas'];
const CFF_SIT_COR = { verde: '#1f9254', amarelo: '#d48806', vermelho: '#c0392b', pendente: '#8a94a3' };
function cffCumprimentoLista(D, mod, filtro) {
  return (D.cumprimento || []).filter(c => (!mod || (c.l.it._ganAtividades || []).some(a => a.empresa === mod)) && (!filtro || filtro === 'todas' || (filtro === 'atencao' ? ['vencida', 'nao-iniciada', 'atrasada', 'atencao'].includes(c.sit) : c.sit === filtro)));
}
function cffCumprimentoHtml(D, mod, rel, filtro) {
  const todas = cffCumprimentoLista(D, mod, 'todas');
  if (!todas.length) return '';
  const lista = rel ? todas : cffCumprimentoLista(D, mod, filtro || 'todas');
  const cont = k => todas.filter(c => c.sit === k).length;
  const atras = cont('vencida') + cont('nao-iniciada') + cont('atrasada');
  const finPrev = soma0(todas, c => c.fin.prev), finReal = soma0(todas, c => c.fin.real);
  const pesoF = c => Math.max(c.fin.V, 0) || 1, fisPrev = soma0(todas, c => c.pr * pesoF(c)), fisReal = soma0(todas, c => Math.min(c.re, 1) * pesoF(c));
  const idxF = fisPrev > 0 ? fisReal / fisPrev : null, idxR = finPrev > 0 ? finReal / finPrev : null;
  const corIdx = v => (v == null ? 'pendente' : v >= 0.98 ? 'verde' : v >= 0.9 ? 'amarelo' : 'vermelho');
  const card = (rot, val, sub, c) => rel ? `<div class="card ${{ verde: 'vd', amarelo: 'am', vermelho: 'vm', pendente: 'nd' }[c]}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`
    : `<div class="tile" style="--c:var(--${c === 'pendente' ? 'fg3' : c})"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const cards = card('Índice de cumprimento físico', idxF == null ? '—' : nf(idxF * 100, 0) + '%', 'realizado ÷ previsto pelas datas do Gantt (ponderado pelo valor)', corIdx(idxF)) +
    card('Índice de cumprimento financeiro', idxR == null ? '—' : nf(idxR * 100, 0) + '%', `medido ${rs(finReal)} de ${rs(finPrev)} previstos até ${fdA(D.base)}`, corIdx(idxR)) +
    card('Concluídas', cont('concl') + cont('concl-atraso'), `${cont('concl-atraso')} com atraso · de ${todas.length} atividades`, 'verde') +
    card('No prazo', cont('no-prazo') + cont('adiantada'), `${cont('adiantada')} iniciada(s) antes do previsto`, 'verde') +
    card('Atenção', cont('atencao'), 'realizado entre 90% e 100% do previsto', cont('atencao') ? 'amarelo' : 'verde') +
    card('Atrasadas', atras, `${cont('vencida')} com prazo vencido · ${cont('nao-iniciada')} sem início`, atras ? 'vermelho' : 'verde') +
    card('A iniciar / sem datas', cont('a-iniciar') + cont('sem-datas'), `${cont('sem-datas')} sem datas no cronograma`, 'pendente');
  // faixa proporcional por situação
  const faixa = CFF_SIT_ORDEM.map(k => { const n = cont(k); if (!n) return ''; const c = todas.find(x => x.sit === k); return `<span class="cff-fx" style="flex:${n};background:${CFF_SIT_COR[c.cor]}" title="${esc(c.rot)}: ${n}">${n > 1 || todas.length < 30 ? n : ''}</span>`; }).join('');
  const leg = CFF_SIT_ORDEM.filter(k => cont(k)).map(k => { const c = todas.find(x => x.sit === k); return `<span class="cff-leg"><i style="background:${CFF_SIT_COR[c.cor]}"></i>${esc(c.rot)} ${cont(k)}</span>`; }).join('');
  const barra = c => `<div class="cff-bar" title="previsto ${nf(c.pr * 100, 0)}% · realizado ${nf(c.re * 100, 0)}%"><i class="p" style="width:${Math.min(100, c.pr * 100).toFixed(1)}%"></i><i class="r" style="width:${Math.min(100, c.re * 100).toFixed(1)}%;background:${CFF_SIT_COR[c.cor]}"></i><b style="left:${Math.min(100, c.pr * 100).toFixed(1)}%"></b></div>`;
  const porFrente = new Map();
  lista.forEach(c => { const f = c.l.it._ganBaseFrente || c.l.it.frente || '—'; (porFrente.get(f) || porFrente.set(f, []).get(f)).push(c); });
  let tb = '';
  [...porFrente].sort((a, b) => a[0].localeCompare(b[0])).forEach(([f, cs]) => {
    const fp = soma0(cs, c => c.fin.prev), fr = soma0(cs, c => c.fin.real);
    tb += `<tr class="grupo"><td colspan="6"><b>${esc(cap(f))}</b> <span class="nota">${cs.length} atividade(s)</span></td><td class="n">${rs(fp)}</td><td class="n">${rs(fr)}</td><td class="n ${fr - fp < -0.5 ? 'valor-neg' : ''}">${rs(fr - fp)}</td><td colspan="2"></td></tr>`;
    cs.sort((a, b) => CFF_SIT_ORDEM.indexOf(a.sit) - CFF_SIT_ORDEM.indexOf(b.sit) || String(a.l.it.inicio_plan || '9').localeCompare(String(b.l.it.inicio_plan || '9'))).forEach(c => {
      const it = c.l.it, emps = [...new Set((it._ganAtividades || []).map(a => a.empresa))].join(' / ');
      tb += `<tr><td><b>${esc(cap(it.servico))}</b><div class="nota">${esc(it._ganCodigo || '')} · ${esc(emps)}</div></td><td class="nowrap">${it.inicio_plan ? fd(it.inicio_plan) + ' a ' + fd(it.prazo) : '—'}</td>
        <td style="min-width:150px">${barra(c)}</td><td class="n">${nf(c.pr * 100, 0)}%</td><td class="n"><b>${nf(c.re * 100, 0)}%</b><div class="nota">${nf(c.l.realAc || 0, 1)} de ${nf(Number(it.qtd) || 0, 1)} ${esc(it.unidade || '')}</div></td>
        <td class="n ${c.desvio < -0.005 ? 'valor-neg' : ''}">${c.desvio >= 0 ? '+' : '−'}${nf(Math.abs(c.desvio) * 100, 0)} p.p.</td><td class="n">${rs(c.fin.prev)}</td><td class="n">${rs(c.fin.real)}</td><td class="n ${c.fin.real - c.fin.prev < -0.5 ? 'valor-neg' : ''}">${rs(c.fin.real - c.fin.prev)}</td>
        <td><span class="farol f-${c.cor}">${esc(c.rot)}</span></td><td class="nowrap">${c.sit.startsWith('concl') ? (c.l.rf ? 'concluída ' + fd(c.l.rf) : '') : c.l.projecao ? fd(c.l.projecao) + (it.prazo && c.l.projecao > it.prazo ? ' <span class="valor-neg">(após o prazo)</span>' : '') : (c.re > 0 ? 'sem ritmo recente' : '—')}</td></tr>`;
    });
  });
  const tab = `<table class="cff-cump"><thead><tr><th>Atividade do cronograma</th><th>Início a prazo (Gantt)</th><th>Previsto × realizado</th><th class="n">% previsto</th><th class="n">% realizado</th><th class="n">Desvio</th><th class="n">R$ previsto</th><th class="n">R$ medido</th><th class="n">Desvio R$</th><th>Situação</th><th>Término projetado</th></tr></thead><tbody>${tb || '<tr><td colspan="11" class="vazio">Nenhuma atividade nesta situação.</td></tr>'}</tbody></table>`;
  const explica = `Barra cinza = % que o cronograma (Gantt) previa até ${fdA(D.base)} · barra colorida = % realizado pela produção lançada · traço = onde deveria estar. R$ previsto/medido = valor das atividades do catálogo da linha (inclui a fiscalização que acompanha a atividade), como na Medição.`;
  if (rel) return `<h2>Cumprimento do cronograma — planejado × realizado</h2><p class="sub-cab">${explica}</p><div class="cards">${cards}</div><div class="cff-faixa">${faixa}</div><div class="cff-legs">${leg}</div>${tab}`;
  return `<div class="bloco" id="cffCumprimento"><div class="bloco-cab"><h2>Cumprimento do cronograma — planejado × realizado</h2><span class="nota">${explica}</span></div>
    <div class="tiles">${cards}</div><div class="cff-faixa">${faixa}</div><div class="cff-legs">${leg}</div>
    <div class="barra-acoes"><label class="rot-sel">Mostrar <select id="cffCumpFiltro"><option value="todas" ${filtro === 'todas' || !filtro ? 'selected' : ''}>Todas as atividades</option><option value="atencao" ${filtro === 'atencao' ? 'selected' : ''}>Só as que pedem ação (atrasadas e atenção)</option>${CFF_SIT_ORDEM.filter(k => cont(k)).map(k => `<option value="${k}" ${filtro === k ? 'selected' : ''}>${esc(todas.find(x => x.sit === k).rot)} (${cont(k)})</option>`).join('')}</select></label></div>
    <div class="tabela-rolagem" id="cffCumpTab">${tab}</div></div>`;
}
const CFF_CUMP_CSS = '.cff-bar{position:relative;height:12px;background:#eef1f5;border-radius:6px;overflow:hidden}.cff-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px}.cff-bar i.p{background:repeating-linear-gradient(45deg,#c9d1dc 0 4px,#dde3ea 4px 8px)}.cff-bar i.r{top:3px;bottom:3px}.cff-bar b{position:absolute;top:-1px;bottom:-1px;width:2px;background:#1f2937;margin-left:-1px}.cff-faixa{display:flex;height:20px;border-radius:6px;overflow:hidden;margin:8px 0 4px}.cff-fx{display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;min-width:3px}.cff-legs{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;margin-bottom:8px}.cff-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}.cff-cump .nowrap{white-space:nowrap}';

const cffChave = (d, vista) => (vista === 'mes' ? d.slice(0, 7) : segunda(d));
const cffRotuloPer = (k, vista) => {
  if (vista === 'mes') { const [a, m] = k.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m - 1] + '/' + a.slice(2); }
  return fd(k);
};

// período desejado → índices do eixo (iI..iF). Sem datas, vale o cronograma inteiro.
function cffJanela(D) {
  const n = D.dias.length, primeiro = D.dias[0], ultimo = D.dias[n - 1];
  let iI = 0, iF = n - 1;
  if (ehISO(CFF.ini)) iI = CFF.ini <= primeiro ? 0 : CFF.ini > ultimo ? n - 1 : D.idx.get(CFF.ini);
  if (ehISO(CFF.fim)) iF = CFF.fim >= ultimo ? n - 1 : CFF.fim < primeiro ? 0 : D.idx.get(CFF.fim);
  if (iF < iI) iF = iI;
  return { iI, iF, ini: D.dias[iI], fim: D.dias[iF] };
}
// valor no período [iI, iF] de uma série acumulada (R$ acumulado − acumulado na véspera)
const cffNaJanela = (arr, J) => arr[J.iF] - (J.iI > 0 ? arr[J.iI - 1] : 0);

// períodos (semanas/meses) que cabem no período desejado: primeiro e último índice do eixo de cada um (cortados nas pontas do período)
function cffPeriodos(D, vista) {
  const J = cffJanela(D), mapa = new Map();
  for (let i = J.iI; i <= J.iF; i++) { const k = cffChave(D.dias[i], vista); const p = mapa.get(k); if (p) p.i1 = i; else mapa.set(k, { k, i0: i, i1: i }); }
  return [...mapa.values()];
}
const cffNoPer = (arr, p) => arr[p.i1] - (p.i0 > 0 ? arr[p.i0 - 1] : 0);

function cffTabelaAtividades(D, mod, comPer = false) {
  const lista = D.atividades.filter(x => (!mod || x.emp === mod) && (x.V > 0 || x.pctReal > 0)).sort((a, b) => a.emp.localeCompare(b.emp) || String(a.item).localeCompare(String(b.item), 'pt', { numeric: true }) || String(a.a.codigo).localeCompare(String(b.a.codigo), 'pt', { numeric: true }));
  const ib = D.ib, J = cffJanela(D), naJ = (x, arr) => (arr === x.real ? (J.iI > ib ? 0 : x.real[Math.min(J.iF, ib)] - (J.iI > 0 ? x.real[J.iI - 1] : 0)) : cffNaJanela(arr, J));
  let h = `<thead><tr><th>Atividade (catálogo do BM)</th><th>Cronograma</th><th class="n">Valor</th>${comPer ? '<th class="n">Previsto no período</th><th class="n">Realizado no período</th>' : ''}<th class="n">% previsto</th><th class="n">R$ previsto</th><th class="n">% realizado</th><th class="n">R$ realizado</th><th class="n">Desvio R$</th><th class="n">Saldo a medir</th><th class="n">Projeção no fim</th></tr></thead><tbody>`;
  let empAtual = null, itemAtual = null;
  const totEmp = nm => { const l = lista.filter(x => x.emp === nm); return { V: soma0(l, x => x.V), pv: soma0(l, x => x.prev[ib]), rl: soma0(l, x => x.real[ib]), pj: soma0(l, x => x.proj[x.proj.length - 1]), pp: soma0(l, x => naJ(x, x.prev)), rp: soma0(l, x => naJ(x, x.real)) }; };
  lista.forEach(x => {
    if (!mod && x.emp !== empAtual) {
      empAtual = x.emp; itemAtual = null;
      const t = totEmp(x.emp);
      h += `<tr class="grupo"><td colspan="2"><b>${esc(x.emp)}</b></td><td class="n"><b>${rs(t.V)}</b></td>${comPer ? `<td class="n">${rs(t.pp)}</td><td class="n">${rs(t.rp)}</td>` : ''}<td class="n">${t.V ? nf(t.pv / t.V * 100, 1) : 0}%</td><td class="n">${rs(t.pv)}</td><td class="n">${t.V ? nf(t.rl / t.V * 100, 1) : 0}%</td><td class="n">${rs(t.rl)}</td><td class="n ${t.rl - t.pv < 0 ? 'valor-neg' : ''}">${rs(t.rl - t.pv)}</td><td class="n">${rs(Math.max(0, t.V - t.rl))}</td><td class="n">${rs(t.pj)}</td></tr>`;
    }
    if (x.item !== itemAtual) {
      itemAtual = x.item;
      h += `<tr class="grupo"><td colspan="${comPer ? 12 : 10}"><b>${esc(x.item)}</b> ${esc(cap(x.itemDesc || ''))}</td></tr>`;
    }
    const fimProj = x.proj[x.proj.length - 1], desv = x.real[ib] - x.prev[ib];
    h += `<tr><td>${esc(x.a.atividade)}<div class="nota">${esc(x.a.codigo)}${x.fiscal ? ' · fiscalização (acompanha o avanço da obra)' : ''}</div></td>
      <td>${x.semCrono ? '<span class="farol f-amarelo" title="Esta atividade do catálogo não tem datas no cronograma (Gantt): entra no valor e no realizado, mas não tem previsto.">SEM CRONOGRAMA</span>' : `${fd(x.iniCrono)} a ${fd(x.fimCrono)}<div class="nota">${esc(x.linhasCrono.slice(0, 2).join(' · '))}${x.linhasCrono.length > 2 ? ' …' : ''}</div>`}</td>
      <td class="n">${rs(x.V)}</td>${comPer ? `<td class="n">${rs(naJ(x, x.prev))}</td><td class="n">${rs(naJ(x, x.real))}</td>` : ''}<td class="n">${nf(x.pctPrev * 100, 1)}%</td><td class="n">${rs(x.prev[ib])}</td><td class="n">${nf(x.pctReal * 100, 1)}%</td><td class="n"><b>${rs(x.real[ib])}</b></td>
      <td class="n ${desv < -0.5 ? 'valor-neg' : ''}">${rs(desv)}</td><td class="n">${rs(Math.max(0, x.V - x.real[ib]))}</td><td class="n">${rs(fimProj)}</td></tr>`;
  });
  if (!lista.length) h += '<tr><td colspan="${comPer ? 12 : 10}" class="vazio">Nenhuma atividade com valor no catálogo.</td></tr>';
  return h + '</tbody>';
}

// as 10 linhas da matriz (previsto/realizado/projetado no período e acumulado, % e desvio) para uma série T = {V, prev[], real[], proj[]}
function cffLinhasMatriz(T, V, per, ib, curto = false) {
  const cls = p => (p.i1 <= ib ? 'pj-real' : p.i0 > ib ? 'pj-proj' : 'pj-misto');
  const v = V || 1, b = t => (curto ? t : `<b>${t}</b>`);
  const linha = (rot, fn) => `<tr><td>${rot}</td>${per.map(p => `<td class="n ${cls(p)}">${fn(p)}</td>`).join('')}</tr>`;
  let h = '';
  h += linha(b('Previsto no período (R$)'), p => rs(cffNoPer(T.prev, p)));
  h += linha(b('Realizado no período (R$)'), p => (p.i0 > ib ? '—' : rs(T.real[Math.min(p.i1, ib)] - (p.i0 > 0 ? T.real[p.i0 - 1] : 0))));
  h += linha('Projetado no período (R$)', p => (p.i1 < ib ? '—' : rs(cffNoPer(T.proj, p))));
  h += linha('Previsto acumulado (R$)', p => rs(T.prev[p.i1]));
  h += linha('Realizado acumulado (R$)', p => (p.i0 > ib ? '—' : rs(T.real[Math.min(p.i1, ib)])));
  h += linha('Projetado acumulado (R$)', p => (p.i1 < ib ? '—' : rs(T.proj[p.i1])));
  h += linha('% previsto acumulado', p => nf(T.prev[p.i1] / v * 100, 1) + '%');
  h += linha('% realizado acumulado', p => (p.i0 > ib ? '—' : nf(T.real[Math.min(p.i1, ib)] / v * 100, 1) + '%'));
  h += linha('% projetado acumulado', p => (p.i1 < ib ? '—' : nf(T.proj[p.i1] / v * 100, 1) + '%'));
  h += linha(b('Desvio acumulado (R$)'), p => { if (p.i0 > ib) return '—'; const i = Math.min(p.i1, ib), d = T.real[i] - T.prev[i]; return `<span class="${d < -0.5 ? 'valor-neg' : ''}">${rs(d)}</span>`; });
  return h;
}

function cffMatriz(D, T, vista) {
  const per = cffPeriodos(D, vista), ib = D.ib;
  const pb = per.find(p => p.i0 <= ib && ib <= p.i1);
  const cls = p => (p.i1 <= ib ? 'pj-real' : p.i0 > ib ? 'pj-proj' : 'pj-misto');
  const h = `<thead><tr><th>${vista === 'mes' ? 'Mês' : 'Semana de'}</th>${per.map(p => `<th class="n ${cls(p)}">${cffRotuloPer(p.k, vista)}</th>`).join('')}</tr></thead><tbody>` + cffLinhasMatriz(T, T.V, per, ib);
  return { html: h + '</tbody>', per, pb };
}

// Atividades que entram na matriz por atividade. filtro: 'todas' | 'mov' (têm previsto/realizado/projetado dentro do período) | 'recuperar' (realizado abaixo do previsto na referência)
function cffAtividadesMatriz(D, mod, filtro) {
  const ib = D.ib, J = cffJanela(D);
  const real = x => (J.iI > ib ? 0 : x.real[Math.min(J.iF, ib)] - (J.iI > 0 ? x.real[J.iI - 1] : 0));
  return D.atividades
    .filter(x => (!mod || x.emp === mod) && (x.V > 0 || x.pctReal > 0))
    .filter(x => {
      if (filtro === 'recuperar') return x.real[ib] - x.prev[ib] < -0.5;
      if (filtro === 'mov') return Math.abs(cffNaJanela(x.prev, J)) > 0.5 || Math.abs(real(x)) > 0.5 || Math.abs(cffNaJanela(x.proj, J)) > 0.5;
      return true;
    })
    .sort((a, b) => a.emp.localeCompare(b.emp) || String(a.item).localeCompare(String(b.item), 'pt', { numeric: true }) || String(a.a.codigo).localeCompare(String(b.a.codigo), 'pt', { numeric: true }));
}

// Matriz por atividade: o mesmo quadro do cronograma (semana/mês nas colunas), um bloco de linhas para cada atividade do catálogo
function cffMatrizAtividades(D, mod, vista, filtro) {
  const per = cffPeriodos(D, vista), ib = D.ib, lista = cffAtividadesMatriz(D, mod, filtro);
  const cls = p => (p.i1 <= ib ? 'pj-real' : p.i0 > ib ? 'pj-proj' : 'pj-misto');
  let h = `<thead><tr><th>${vista === 'mes' ? 'Mês' : 'Semana de'}</th>${per.map(p => `<th class="n ${cls(p)}">${cffRotuloPer(p.k, vista)}</th>`).join('')}</tr></thead><tbody>`;
  let empAtual = null;
  lista.forEach(x => {
    if (x.emp !== empAtual) { empAtual = x.emp; h += `<tr class="grupo cff-emp"><td colspan="${per.length + 1}"><b>${esc(x.emp)}</b></td></tr>`; }
    const desv = x.real[ib] - x.prev[ib], rec = desv < -0.5;
    const estado = x.semCrono ? '<span class="farol f-amarelo">SEM CRONOGRAMA</span>' : rec ? `<span class="farol f-vermelho">A RECUPERAR ${rs(-desv)}</span>` : '<span class="farol f-verde">NO PRAZO</span>';
    h += `<tr class="grupo cff-ativ"><td class="cff-ativ-nome"><b>${esc(x.item)} · ${esc(x.a.atividade)}</b> ${estado}<div class="nota">${esc(x.a.codigo)} · valor ${rs(x.V)} · ${x.semCrono ? 'sem datas no cronograma' : fd(x.iniCrono) + ' a ' + fd(x.fimCrono)}</div></td><td colspan="${per.length}"></td></tr>`;
    h += cffLinhasMatriz(x, x.V, per, ib, true);
  });
  if (!lista.length) h += `<tr><td colspan="${per.length + 1}" class="vazio">Nenhuma atividade neste filtro.</td></tr>`;
  return { html: h + '</tbody>', n: lista.length, rec: lista.filter(x => x.real[ib] - x.prev[ib] < -0.5).length };
}

function cffRenderMatrizAtiv() {
  const D = CFF.dados, tb = document.getElementById('tabCffMatrizAtiv'), sel = document.getElementById('cffAtivFiltro');
  if (!D || !tb || !sel) return;
  tb.innerHTML = cffMatrizAtividades(D, '', CFF.vista, sel.value).html;
}

function renderCff() {
  const box = document.getElementById('cffCorpo');
  if (!box) return;
  let D;
  try { D = CFF.dados = cffCalc(); } catch (e) { console.error(e); box.innerHTML = `<div class="bloco"><p class="aviso">Não foi possível montar o cronograma físico-financeiro: ${esc(e.message || e)}</p></div>`; return; }
  CFF.mod = ''; CFF.ini = ''; CFF.fim = '';   // na tela só o GERAL do cronograma inteiro; módulo e período são escolhidos ao gerar o relatório
  const T = D.modulos[''], ib = D.ib, base = D.base, V = T.V || 0;
  const prevHoje = T.prev[ib], realHoje = T.real[ib], fimProj = T.proj[T.proj.length - 1], desv = realHoje - prevHoje;
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const m = cffMatriz(D, T, CFF.vista);
  let h = `<div class="bloco"><div class="bloco-cab"><h2>Cronograma físico-financeiro — Geral</h2><span class="nota">Valor = catálogo de atividades (contrato ${CFF_R}, o mesmo da Medição) · previsto = datas de cada atividade no cronograma (Gantt), linear por dia útil · realizado = produção lançada, fechando com a Medição em ${fdA(base)}</span></div>
    <div class="barra-acoes">
      <label class="rot-sel">Colunas <select id="cffVista"><option value="semana" ${CFF.vista === 'semana' ? 'selected' : ''}>Por semana</option><option value="mes" ${CFF.vista === 'mes' ? 'selected' : ''}>Por mês</option></select></label>
      <button class="btn primario" id="cffRel">Relatório (PDF)</button><button class="btn" id="cffCsv">Exportar CSV</button></div></div>`;
  h += '<div class="tiles">' +
    tile('Valor do módulo', rs(V), `${T.n} atividade(s) do catálogo de ${D.empresas.length} empresa(s)`, 'var(--acento)') +
    tile('Previsto até hoje', rs(prevHoje), `${V ? nf(prevHoje / V * 100, 1) : 0}% do valor · cronograma (Gantt)`, 'var(--fg3)') +
    tile('Realizado até hoje', rs(realHoje), `${V ? nf(realHoje / V * 100, 1) : 0}% · desvio ${desv >= 0 ? '+' : '−'}${rs(Math.abs(desv))}`, desv < -0.05 * Math.max(prevHoje, 1) ? 'var(--vermelho)' : desv < 0 ? 'var(--amarelo)' : 'var(--verde)') +
    tile('Projeção no fim do cronograma', rs(fimProj), `${V ? nf(fimProj / V * 100, 0) : 0}% do valor · ${V - fimProj > 0.5 ? rs(V - fimProj) + ' não gerados no cronograma' : 'fecha no prazo'}`, V - fimProj > 0.5 ? 'var(--vermelho)' : 'var(--verde)') +
    tile('Saldo a medir', rs(Math.max(0, V - realHoje)), `${V ? nf(Math.max(0, V - realHoje) / V * 100, 1) : 0}% do valor ainda não realizado`, 'var(--acento)') + '</div>';
  if (T.semCronoN) h += `<div class="faixa">${T.semCronoN} atividade(s) do catálogo (${rs(T.semCronoV)}) <b>não têm datas no cronograma (Gantt)</b>: entram no valor e no realizado, mas não têm previsto. Aparecem como “SEM CRONOGRAMA” na tabela abaixo.</div>`;
  try { h += cffCumprimentoHtml(D, '', false, CFF.cump || 'todas'); } catch (e) { console.error('Cumprimento do cronograma', e); }
  try { if (typeof plContratosHtml === 'function') h += plContratosHtml(base); } catch (e) { }
  try { if (typeof plAuditoriaContratos === 'function') { const pend = plAuditoriaContratos(); if (pend.length) { const nA = pend.filter(i => i.sev === 'alta').length; h += `<div class="faixa">Auditoria dos dados: <b>${pend.length} pendência(s)</b> de contrato, datas ou lançamento (${nA} de gravidade alta) podem distorcer este cronograma. <button class="btn-link" data-pl-ir-qual>Ver em Planejamento › Qualidade dos dados</button></div>`; } } } catch (e) { }
  h += `<div class="bloco"><div class="bloco-cab"><h2>Curva S financeira (R$ acumulado)</h2><span class="nota">Cinza tracejada = previsto · verde = realizado · amarela pontilhada = projeção (realizado + o que o cronograma ainda prevê)</span></div><div class="grafico" style="height:320px"><canvas id="gCff"></canvas></div></div>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>Cronograma físico-financeiro por ${CFF.vista === 'mes' ? 'mês' : 'semana'}</h2><span class="nota"><i class="pj-leg pj-real"></i>realizado <i class="pj-leg pj-proj"></i>projetado · a coluna que contém ${fdA(base)} mistura realizado e projeção</span></div>
    <div class="tabela-rolagem"><table class="pj-matriz" id="tabCffMatriz">${m.html}</table></div></div>`;
  const nRec = cffAtividadesMatriz(D, '', 'recuperar').length, nAtv = cffAtividadesMatriz(D, '', 'todas').length;
  h += `<details class="bloco" id="cffAtivDet"><summary><b>Matriz por atividade</b> — previsto × realizado × projetado de cada atividade do catálogo · ${nAtv} atividades, <span class="${nRec ? 'valor-neg' : ''}">${nRec} a recuperar</span> (clique para abrir)</summary>
    <div class="barra-acoes"><label class="rot-sel">Mostrar <select id="cffAtivFiltro"><option value="recuperar">Só as que precisam recuperar</option><option value="mov">Todas com movimento</option><option value="todas">Todas as atividades</option></select></label><span class="nota">Mesmas colunas do quadro acima; “A recuperar” = realizado abaixo do previsto até ${fdA(base)}.</span></div>
    <div class="tabela-rolagem"><table class="pj-matriz" id="tabCffMatrizAtiv" data-sem-ferramentas></table></div></details>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>Por atividade</h2><span class="nota">R$ previsto/realizado = % físico × valor da atividade (item × peso) na data ${fdA(base)}.</span></div><div class="tabela-rolagem"><table id="tabCffAtiv">${cffTabelaAtividades(D, '')}</table></div></div>`;
  box.innerHTML = h;
  // curva S (um ponto por período)
  const per = m.per, rot = per.map(p => cffRotuloPer(p.k, CFF.vista));
  trocarGrafico('gCff', {
    type: 'line',
    data: { labels: rot, datasets: [
      { label: 'Previsto (acumulado)', data: per.map(p => Math.round(T.prev[p.i1])), borderColor: cor('--fg3'), borderDash: [6, 4], pointRadius: 0, tension: .2 },
      { label: 'Realizado (acumulado)', data: per.map(p => (p.i0 > ib ? null : Math.round(T.real[Math.min(p.i1, ib)]))), borderColor: cor('--verde'), backgroundColor: cor('--verde'), pointRadius: 2, tension: .2 },
      { label: 'Projetado (acumulado)', data: per.map(p => (p.i1 < ib ? null : Math.round(T.proj[p.i1]))), borderColor: cor('--amarelo'), borderDash: [2, 3], pointRadius: 0, tension: .2 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: eixos({ ticks: { color: cor('--fg2'), callback: v => rs(v) } }), plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${rs(c.parsed.y)}` } } } },
  });
}

// ---------------------------------------------------------------- relatório (fluxo: botão → informa módulo e período → visualiza → baixa o PDF)
// Curva S do relatório: gráfico fora da tela (módulo e período do relatório), convertido em imagem
function cffCurvaImagem(D, T, per) {
  const ib = D.ib, cv = document.createElement('canvas');
  cv.width = 1300; cv.height = 360; cv.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(cv);
  let ch = null;
  try {
    ch = new Chart(cv, {
      type: 'line',
      data: { labels: per.map(p => cffRotuloPer(p.k, CFF.vista)), datasets: [
        { label: 'Previsto (acumulado)', data: per.map(p => Math.round(T.prev[p.i1])), borderColor: '#7a8794', borderDash: [6, 4], pointRadius: 0, tension: .2 },
        { label: 'Realizado (acumulado)', data: per.map(p => (p.i0 > ib ? null : Math.round(T.real[Math.min(p.i1, ib)]))), borderColor: '#1a8a4a', backgroundColor: '#1a8a4a', pointRadius: 2, tension: .2 },
        { label: 'Projetado (acumulado)', data: per.map(p => (p.i1 < ib ? null : Math.round(T.proj[p.i1]))), borderColor: '#d99a00', borderDash: [2, 3], pointRadius: 0, tension: .2 },
      ] },
      options: { responsive: false, animation: false, scales: { y: { beginAtZero: true, ticks: { callback: v => rs(v) } } }, plugins: { legend: { position: 'top' } } },
      plugins: [{ id: 'fundo', beforeDraw: c => { c.ctx.save(); c.ctx.fillStyle = '#fff'; c.ctx.fillRect(0, 0, c.width, c.height); c.ctx.restore(); } }],
    });
    return ch.toBase64Image('image/png', 1);
  } catch (e) { console.error(e); return ''; } finally { if (ch) ch.destroy(); cv.remove(); }
}

function cffAbrirPeriodo() {
  const D = CFF.dados; if (!D) return;
  document.getElementById('cffDlg')?.remove();
  const primeiro = D.dias[0], ultimo = D.dias[D.dias.length - 1];
  const dlg = document.createElement('dialog');
  dlg.id = 'cffDlg'; dlg.className = 'obra-dialog';
  dlg.style.cssText = 'width:min(520px,calc(100vw - 24px));padding:20px 22px;border:1px solid var(--linha-forte,#ccc);border-radius:14px;background:var(--card,#fff);color:var(--fg,#111)';
  dlg.innerHTML = `<h3 style="margin:0 0 4px">Relatório do cronograma físico-financeiro</h3><p class="nota" style="margin:0 0 14px">Informe o módulo e o período. Depois você visualiza o relatório e só então baixa o PDF.</p>
    <div class="campos" style="display:grid;gap:12px">
      <label>Módulo<select id="cffDlgMod"><option value="">Geral (todas as empresas)</option>${D.empresas.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('')}</select></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label>Período — de<input type="date" id="cffDlgIni" value="${primeiro}" min="${primeiro}" max="${ultimo}"></label><label>até<input type="date" id="cffDlgFim" value="${ultimo}" min="${primeiro}" max="${ultimo}"></label></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-cff-atalho="tudo">Todo o cronograma</button><button type="button" class="btn" data-cff-atalho="mes">Mês da referência</button><button type="button" class="btn" data-cff-atalho="hoje">Até a referência</button></div>
      <label>Matriz por atividade<select id="cffDlgAtiv"><option value="mov">Todas as atividades com movimento no período</option><option value="recuperar">Só as atividades a recuperar</option><option value="todas">Todas as atividades do catálogo</option><option value="nao">Não incluir</option></select></label>
      <label>Colunas da matriz<select id="cffDlgVista"><option value="semana" ${CFF.vista === 'semana' ? 'selected' : ''}>Por semana</option><option value="mes" ${CFF.vista === 'mes' ? 'selected' : ''}>Por mês</option></select></label>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px"><button type="button" class="btn" data-cff-cancelar>Cancelar</button><button type="button" class="btn primario" data-cff-visualizar>Visualizar relatório</button></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', ev => {
    const t = ev.target;
    if (t === dlg || t.closest('[data-cff-cancelar]')) return dlg.close();
    const at = t.closest('[data-cff-atalho]');
    if (at) {
      const ini = dlg.querySelector('#cffDlgIni'), fim = dlg.querySelector('#cffDlgFim');
      if (at.dataset.cffAtalho === 'tudo') { ini.value = primeiro; fim.value = ultimo; }
      else if (at.dataset.cffAtalho === 'hoje') { ini.value = primeiro; fim.value = D.base > ultimo ? ultimo : D.base; }
      else { const r = D.base, prox = new Date(+r.slice(0, 4), +r.slice(5, 7), 1); ini.value = r.slice(0, 8) + '01'; fim.value = add(prox.getFullYear() + '-' + String(prox.getMonth() + 1).padStart(2, '0') + '-01', -1); }
      return;
    }
    if (t.closest('[data-cff-visualizar]')) {
      const ini = dlg.querySelector('#cffDlgIni').value, fim = dlg.querySelector('#cffDlgFim').value;
      if (!ehISO(ini) || !ehISO(fim)) { toast('Informe as datas inicial e final do período.', true); return; }
      if (fim < ini) { toast('A data final não pode ser anterior à data inicial.', true); return; }
      const op = { mod: dlg.querySelector('#cffDlgMod').value, ini, fim, vista: dlg.querySelector('#cffDlgVista').value === 'mes' ? 'mes' : 'semana', ativ: dlg.querySelector('#cffDlgAtiv').value };
      dlg.close();
      cffRelatorio(op);
    }
  });
  dlg.showModal();
}

async function cffRelatorio(op) {
  const D = CFF.dados; if (!D) return;
  const btn = document.getElementById('cffRel'), rot = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Montando…'; }
  const guarda = { ini: CFF.ini, fim: CFF.fim, vista: CFF.vista, mod: CFF.mod };
  try {
    await tplLogosCarregar();
    Object.assign(CFF, { ini: op.ini, fim: op.fim, vista: op.vista, mod: op.mod });   // as funções de montagem leem o período/colunas daqui; restaurado no finally
    const mod = op.mod, T = D.modulos[mod], ib = D.ib, V = T.V || 0, nome = mod || 'Geral (todas as empresas)', J = cffJanela(D);
    const prevHoje = T.prev[ib], realHoje = T.real[ib], fimProj = T.proj[T.proj.length - 1], desv = realHoje - prevHoje;
    const pPrev = cffNaJanela(T.prev, J), pReal = J.iI > ib ? 0 : T.real[Math.min(J.iF, ib)] - (J.iI > 0 ? T.real[J.iI - 1] : 0), pProj = cffNaJanela(T.proj, J);
    const card = (r, v, sub, c) => `<div class="card ${c}"><div class="rot">${r}</div><div class="val">${v}</div><div class="sub">${sub}</div></div>`;
    const m = cffMatriz(D, T, op.vista);
    const ma = op.ativ === 'nao' ? null : cffMatrizAtividades(D, mod, op.vista, op.ativ || 'mov');
    const img = cffCurvaImagem(D, T, m.per);
    const resumoEmp = mod ? '' : `<h2>Resumo por empresa</h2><table><thead><tr><th>Empresa</th><th class="n">Valor</th><th class="n">Previsto até hoje</th><th class="n">% previsto</th><th class="n">Realizado até hoje</th><th class="n">% realizado</th><th class="n">Desvio</th><th class="n">Projeção no fim</th><th class="n">Saldo a medir</th></tr></thead><tbody>${D.empresas.map(e => { const t = D.modulos[e], pv = t.prev[ib], rl = t.real[ib]; return `<tr><td><b>${esc(e)}</b></td><td class="n">${rs(t.V)}</td><td class="n">${rs(pv)}</td><td class="n">${t.V ? nf(pv / t.V * 100, 1) : 0}%</td><td class="n">${rs(rl)}</td><td class="n">${t.V ? nf(rl / t.V * 100, 1) : 0}%</td><td class="n ${rl - pv < -0.5 ? 'valor-neg' : ''}">${rs(rl - pv)}</td><td class="n">${rs(t.proj[t.proj.length - 1])}</td><td class="n">${rs(Math.max(0, t.V - rl))}</td></tr>`; }).join('')}</tbody><tfoot><tr><th>Total</th><th class="n">${rs(V)}</th><th class="n">${rs(prevHoje)}</th><th class="n">${V ? nf(prevHoje / V * 100, 1) : 0}%</th><th class="n">${rs(realHoje)}</th><th class="n">${V ? nf(realHoje / V * 100, 1) : 0}%</th><th class="n">${rs(desv)}</th><th class="n">${rs(fimProj)}</th><th class="n">${rs(Math.max(0, V - realHoje))}</th></tr></tfoot></table>`;
    const css = `<style>@page{size:A4 landscape}${CFF_CUMP_CSS}.pj-real{background:#e3f1e8}.pj-proj{background:#fbf0d9}.pj-misto{background:linear-gradient(90deg,#e3f1e8 50%,#fbf0d9 50%)}.cff-mat table{font-size:9px}.cff-mat th,.cff-mat td{padding:3px 4px;white-space:nowrap}.valor-neg{color:#b42318}.cff-curva{width:100%;max-height:330px;object-fit:contain}.cff-ativ-mat tr.cff-emp td{background:#1f3b5c;color:#fff;font-weight:700}.cff-ativ-mat tr.cff-ativ td{background:#eef1f5;white-space:normal;padding-top:5px}.cff-ativ-mat .nota{font-weight:400;font-size:8px;color:#555}</style>`;
    const corpo = `<section class="emp-sec"><div class="pag">
      <p class="sub-cab"><b>Período do relatório:</b> ${fdA(J.ini)} a ${fdA(J.fim)} — ${J.iF < ib ? 'período já realizado' : J.iI > ib ? 'período futuro (só previsto/projetado)' : 'inclui a data de referência ' + fdA(D.base)}.</p>
      <div class="cards">${card('Valor do módulo', rs(V), `${T.n} atividade(s) do catálogo (contrato RÓTULA)`, 'az')}${card('Previsto até hoje', rs(prevHoje), `${V ? nf(prevHoje / V * 100, 1) : 0}% · cronograma do cliente`, 'nd')}${card('Realizado até hoje', rs(realHoje), `${V ? nf(realHoje / V * 100, 1) : 0}% · desvio ${desv >= 0 ? '+' : '−'}${rs(Math.abs(desv))}`, desv < -0.05 * Math.max(prevHoje, 1) ? 'vm' : desv < 0 ? 'am' : 'vd')}${card('Projeção no fim do cronograma', rs(fimProj), `${V ? nf(fimProj / V * 100, 0) : 0}% do valor${V - fimProj > 0.5 ? ' · ' + rs(V - fimProj) + ' ficam para depois' : ' · fecha no prazo'}`, V - fimProj > 0.5 ? 'vm' : 'vd')}${card('Saldo a medir', rs(Math.max(0, V - realHoje)), 'valor ainda não realizado', 'az')}</div>
      <div class="cards">${card('Previsto no período', rs(pPrev), `${V ? nf(pPrev / V * 100, 1) : 0}% do valor do módulo`, 'nd')}${card('Realizado no período', J.iI > ib ? '—' : rs(pReal), J.iI > ib ? 'o período ainda não começou' : `${V ? nf(pReal / V * 100, 1) : 0}% do valor · ${J.iF > ib ? 'até ' + fdA(D.base) : 'período fechado'}`, 'vd')}${card('Projetado no período', rs(pProj), 'realizado + o que o cronograma ainda prevê', 'am')}${card('Acumulado ao fim do período', rs(T.proj[J.iF]), `${V ? nf(T.proj[J.iF] / V * 100, 1) : 0}% do valor (previsto ${rs(T.prev[J.iF])})`, 'az')}</div>
      ${T.semCronoN ? `<p class="aviso">${T.semCronoN} atividade(s) do catálogo (${rs(T.semCronoV)}) não têm datas no cronograma (Gantt): entram no valor e no realizado, mas não têm previsto (“SEM CRONOGRAMA”).</p>` : ''}
      ${resumoEmp}
      ${(() => { try { return cffCumprimentoHtml(D, mod, true); } catch (e) { return ''; } })()}
      ${img ? `<h2>Curva S financeira (R$ acumulado)</h2><p class="sub-cab">Cinza tracejada = previsto · verde = realizado · amarela pontilhada = projeção (realizado + o que o cronograma ainda prevê). Acumulado desde o início do cronograma.</p><img class="cff-curva" src="${img}" alt="Curva S">` : ''}
      <h2>Cronograma físico-financeiro por ${op.vista === 'mes' ? 'mês' : 'semana'}</h2><p class="sub-cab">Colunas verdes = realizado · amarelas = projetado · a que contém ${fdA(D.base)} mistura os dois. Os acumulados contam desde o início do cronograma.</p>
      <div class="cff-mat"><table>${m.html}</table></div>
      ${ma ? `<h2>Cronograma físico-financeiro por atividade</h2><p class="sub-cab">${ma.n} atividade(s) · ${ma.rec} a recuperar (realizado abaixo do previsto em ${fdA(D.base)}) · mesmas colunas e cores do quadro acima; os acumulados contam desde o início do cronograma.</p>
      <div class="cff-mat cff-ativ-mat"><table>${ma.html}</table></div>` : ''}
      <h2>Por atividade</h2><p class="sub-cab">R$ previsto/realizado = % físico × valor da atividade (valor do item × peso no catálogo do BM) em ${fdA(D.base)}; “no período” = só o que cai entre ${fdA(J.ini)} e ${fdA(J.fim)}.</p>
      <table>${cffTabelaAtividades(D, mod, true)}</table>
    </div></section>`;
    const html = tplDocumento({ titulo: 'Cronograma físico-financeiro', subtitulo: `${nome} — período de ${fdA(J.ini)} a ${fdA(J.fim)} · posição em ${fdA(D.base)}`, meta: 'Previsto = datas do cronograma (Gantt), linear por dia útil · valor = catálogo de atividades (Medição) · realizado = produção lançada, fechando com a Medição', corpo, css, empresa: mod || '' });
    reAbrirPrevia(html, `cronograma-fisico-financeiro-${(mod || 'geral').replace(/\s+/g, '-')}-${J.ini}_a_${J.fim}`, `Cronograma físico-financeiro · ${nome}`);
  } catch (e) { console.error(e); toast('Não foi possível montar o relatório: ' + (e.message || e), true); }
  finally { Object.assign(CFF, guarda); if (btn) { btn.disabled = false; btn.textContent = rot; } }
}

function cffCsv() {
  const D = CFF.dados; if (!D) return;
  const T = D.modulos[CFF.mod], m = cffMatriz(D, T, CFF.vista), ib = D.ib;
  const per = m.per, num = v => String(Math.round(v * 100) / 100).replace('.', ',');
  const J = cffJanela(D), linhas = [['Módulo', CFF.mod || 'GERAL'], ['Período', J.ini + ' a ' + J.fim], ['Referência', D.base], [], ['Linha', ...per.map(p => cffRotuloPer(p.k, CFF.vista))]];
  const add2 = (rot, fn) => linhas.push([rot, ...per.map(fn)]);
  add2('Previsto no período', p => num(cffNoPer(T.prev, p)));
  add2('Realizado no período', p => (p.i0 > ib ? '' : num(T.real[Math.min(p.i1, ib)] - (p.i0 > 0 ? T.real[p.i0 - 1] : 0))));
  add2('Projetado no período', p => (p.i1 < ib ? '' : num(cffNoPer(T.proj, p))));
  add2('Previsto acumulado', p => num(T.prev[p.i1]));
  add2('Realizado acumulado', p => (p.i0 > ib ? '' : num(T.real[Math.min(p.i1, ib)])));
  add2('Projetado acumulado', p => (p.i1 < ib ? '' : num(T.proj[p.i1])));
  linhas.push([], ['Empresa', 'Item', 'Código', 'Atividade', 'Início cronograma', 'Fim cronograma', 'Valor', 'Previsto no período', 'Realizado no período', 'R$ previsto até a referência', 'R$ realizado até a referência', 'Projeção no fim']);
  D.atividades.filter(x => (!CFF.mod || x.emp === CFF.mod) && (x.V > 0 || x.pctReal > 0)).forEach(x =>
    linhas.push([x.emp, x.item, x.a.codigo, x.a.atividade, x.iniCrono || 'SEM CRONOGRAMA', x.fimCrono || '', num(x.V), num(cffNaJanela(x.prev, J)), num(J.iI > ib ? 0 : x.real[Math.min(J.iF, ib)] - (J.iI > 0 ? x.real[J.iI - 1] : 0)), num(x.prev[ib]), num(x.real[ib]), num(x.proj[x.proj.length - 1])]));
  const csv = '﻿' + dataBR(linhas.map(l => l.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `cronograma-fisico-financeiro-${(CFF.mod || 'geral').replace(/\s+/g, '-')}-${D.base}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

document.addEventListener('click', ev => {
  const t = ev.target && ev.target.closest ? ev.target : null;
  if (!t) return;
  if (t.closest('#cffCsv')) return cffCsv();
  if (t.closest('#cffRel')) return cffAbrirPeriodo();
});
document.addEventListener('toggle', ev => { if (ev.target && ev.target.id === 'cffAtivDet' && ev.target.open) cffRenderMatrizAtiv(); }, true);
document.addEventListener('change', ev => { if (ev.target && ev.target.id === 'cffAtivFiltro') cffRenderMatrizAtiv(); });
document.addEventListener('change', ev => {
  if (ev.target && ev.target.id === 'cffVista') { CFF.vista = ev.target.value === 'mes' ? 'mes' : 'semana'; renderCff(); }
});
document.addEventListener('change', ev => {
  if (!ev.target || ev.target.id !== 'cffCumpFiltro' || !CFF.dados) return;
  CFF.cump = ev.target.value;
  const box = document.getElementById('cffCumprimento');
  if (box) { box.outerHTML = cffCumprimentoHtml(CFF.dados, '', false, CFF.cump); }
});
