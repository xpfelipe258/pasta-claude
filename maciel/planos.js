'use strict';
// ------------------------------------------------------------------------------------------------
// PLANEJAMENTO 5W2H (aba Planejamento)
// Fluxo: Novo planejamento > período da execução > atividades (todas as do cronograma) > 5W2H de cada uma > painel.
// O plano guarda só o que foi planejado (período, atividades, 5W2H, quantidade e datas). O realizado, a curva S,
// o que falta e a divisão por dia são calculados aqui, ao abrir a tela, a partir da produção lançada.
// Depende de app.js: M, T, ref, ganLinhas, ganDataKey, ehFrenteAnexa, servicosDaFrente, ganBmPercentual,
// ganBmAtividadesEspecificas, diaUtil, add, contarDiasUteis, trocarGrafico, eixos, cor, nf, fd, fdA, esc, cap, toast, postar.
// ------------------------------------------------------------------------------------------------
const PL = { dados: null, carregando: false, sub: 'sug', qual: { tipo: '' }, sug: { preset: 'semana', ini: null, fim: null, grupo: 'atividade', concl: false, sel: null }, sel: null, vista: 'resumo', atv: '', dia: 'original', wiz: null, _atv: null };
const PL_ABAS = [['resumo', 'Resumo'], ['dia', 'Dia a dia'], ['gantt', 'Gantt'], ['linha', 'Linha do tempo'], ['w5', '5W2H'], ['efetivo', 'Histograma'], ['lib', 'Liberação do fluxo']];
const PL_COR_STATUS = { 'CONCLUÍDO': 'verde', 'NO PRAZO': 'verde', 'ADIANTADO': 'verde', 'NO LIMITE': 'amarelo', 'ATRASADO': 'vermelho', 'A INICIAR': 'pendente' };
const PL_HEX = { verde: '--verde', amarelo: '--amarelo', vermelho: '--vermelho', pendente: '--fg3' };

// ---------------------------------------------------------------- utilidades de datas e quantidades
const plBase = () => (typeof ref === 'string' && ref) || hoje();
function plDias(ini, fim) {              // dias úteis de ini a fim (inclusive); se não houver, o próprio dia inicial
  const l = [];
  for (let d = ini; d <= fim; d = add(d, 1)) if (diaUtil(d)) l.push(d);
  return l.length ? l : [ini];
}
function plDistribuir(qtd, n, inteiro) { // divide qtd em n dias; em unidades inteiras usa arredondamento acumulado
  const r = [];
  let acum = 0;
  for (let i = 1; i <= n; i++) {
    const alvo = qtd * i / n, v = inteiro ? Math.round(alvo) - Math.round(acum) : alvo - acum;
    r.push(v);
    acum += v;
  }
  return r;
}
// divide qtd em dias consecutivos à razão de `taxa` por dia útil (a meta ou o ritmo); sem taxa válida, divide por igual
function plDistribuirTaxa(qtd, n, taxa, inteiro) {
  if (!(taxa > 0)) return plDistribuir(qtd, n, inteiro);
  const r = [];
  let ant = 0;
  for (let i = 1; i <= n; i++) {
    const alvo = Math.min(qtd, taxa * i), v = inteiro ? Math.round(alvo) - Math.round(ant) : alvo - ant;
    r.push(Math.max(0, v));
    ant = alvo;
  }
  return r;
}
// meta/dia em vigor: a digitada no plano; em branco, a meta atual do cadastro (cronograma); sem nenhuma, quantidade ÷ dias do período
function plMeta(it, ativ, nDias) {
  const av = ativ && typeof plAtivDaEmpresas === 'function' ? plAtivDaEmpresas(ativ, plEmpresasDoItem(it, ativ)) || ativ : ativ;   // meta do cronograma só das empresas do item
  const m = Number(it.meta_dia) > 0 ? Number(it.meta_dia) : Number(av?.it?.meta_dia) > 0 ? Number(av.it.meta_dia) : 0;
  return m > 0 ? m : it.qtd / Math.max(1, nDias);
}
const plInteiro = un => ['un', 'vão', 'RUA'].includes(plUnidadeCatalogo(un));
const plFmtTaxa = v => nf(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);   // taxas por dia: sempre com casas, mesmo em unidades inteiras
const plFmt = (v, un) => { if (Math.abs(v) < 0.005) v = 0; return nf(v, plInteiro(un) && Number.isInteger(v) ? 0 : 2); };
const plDiaSemana = d => DIAS[dow(d)].slice(0, 1);
function plSegunda(d) { return add(d, -dow(d)); }

// ---------------------------------------------------------------- Eclusa – Vigas e Joists (dois itens do cronograma, em unidades)
// Vigas (9 un) e Joists (18 un): o realizado é o acumulado lançado nas colunas de vigas / de joists da Eclusa (eclusaSerie, app.js), inteiro,
// mesmo o que saiu antes do início do período. Planos salvos com o item antigo (27 un juntos) são divididos ao abrir (plMigrarEclusa).
// ---------------------------------------------------------------- atividades (todas as do cronograma)
function plFechamentoEmVaos(it) {
  return /FECH(?:AMENTO)? LATERAL ESTRUTURA/.test(ganNorm(it.servico));
}
function plEscopoVaos(it) {
  const quantidades = ganBmAtividades(it).filter(a => ['VAO', 'VAOS'].includes(ganNorm(a.unidade))).map(a => Number(a.qtd) || 0);
  return Math.max(0, ...quantidades);
}
function plUnidade(it) {
  if (plFechamentoEmVaos(it) && plEscopoVaos(it) > 0) return 'vão';
  if (it._bmAt) return it._bmAt.unidade || 'un';   // atividade do catálogo do BM: a unidade é a do catálogo
  if (it._eclusa) return 'un';
  if (it.bm_percentual || it.fonte_pct || plUnidadePercentual(it.unidade)) return '%';
  const s = ganNorm(it.servico);
  if (typeof servicoUsaCatalogoM2 === 'function' && servicoUsaCatalogoM2(it.servico)) return 'm²';
  if (/RUFO|CALHA|LINHA DE VIDA/.test(s)) return 'm';
  return 'un';
}

function plUnidadePercentual(unidade) {
  return String(unidade || '').trim() === '%' || /^(PERCENTUAL|POR CENTO|PCT)$/.test(ganNorm(unidade));
}

function plUnidadeCatalogo(unidade) {
  const chave = ganNorm(unidade);
  if (/^(UN|UND|UNID|UNIDADE|UNIDADES|PC|PCS|P C|PECA|PECAS)$/.test(chave)) return 'un';
  if (/^(VAO|VAOS)$/.test(chave)) return 'vão';
  if (/^(M2|M 2|METRO QUADRADO|METROS QUADRADOS)$/.test(chave) || String(unidade).trim() === 'm²') return 'm²';
  return chave;
}

// Vínculos explícitos do cronograma e do catálogo têm prioridade sobre nomes parecidos.
function plCatalogoFisico(it) {
  const especiais = ganBmAtividadesEspecificas(it);
  const candidatos = especiais.length ? especiais : ganBmAtividades(it);
  const unicos = new Map(candidatos.filter(a => a.codigo && a.unidade && Number(a.qtd) > 0)
    .map(a => [a.empresa + '|' + a.codigo, a]));
  const itens = [...unicos.values()];
  return itens.length && itens.every(a => !plUnidadePercentual(a.unidade)) ? itens : [];
}

function plLancamentosCatalogo(at, ate) {
  if (!at.controle) return ganBmDatasAtividade(at, ate);
  const emp = empresa(at.empresa), coluna = colDe(emp, at.controle);
  if (!emp || !coluna) return [];
  return Object.entries(emp.registros).filter(([data]) => data <= ate)
    .map(([data, reg]) => [data, Number(reg.v[coluna]) || 0]).filter(([, qtd]) => qtd > 0);
}

function plLinhaQuantidade(linha, itens, base, vaos) {
  const original = linha.it;
  const qtd = vaos ? plEscopoVaos(original) : soma0(itens, a => Number(a.qtd));
  const unidade = vaos ? 'vão' : (itens[0]?.unidade || '');
  const inicio = linha.ini || original.inicio_plan;
  const prazo = linha.prazo || linha.fimPrev || original.prazo;
  const dias = inicio && prazo ? Math.max(1, contarDiasUteis(add(inicio, -1), prazo)) : 0;
  const escala = qtd / (Number(original.qtd) || 100);
  const it = { ...original, qtd, inicio_plan: inicio, prazo, bm_percentual: false, fonte_pct: false,
    meta_dia: Number(original.meta_dia) > 0 ? Number(original.meta_dia) * escala : (dias ? qtd / dias : 0) };
  const dsReal = vaos ? ganProducao(it, null, true).filter(([data]) => data <= base)
    : itens.flatMap(a => plLancamentosCatalogo(a, base));
  const realAc = soma0(dsReal, ([, valor]) => valor), prevAc = prevCliente(it, base);
  const status = realAc >= qtd * (1 - PL_TOL_CONCLUSAO) ? 'CONCLUÍDO' : !prevAc && !realAc ? 'NÃO INICIADO'
    : realAc >= prevAc ? 'ADIANTADO' : realAc >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
  return { ...linha, it, qtd, unidade, realAc, prevAc, status, dsReal, quantidadeFisica: true };
}

const plChaveNome = n => ganNorm(n).replace(/[^A-Z0-9]/g, '').replace(/PREMONTAGEM|PREMONT/g, 'PM');   // "PRÉ-MONT. TERÇAS" = "PREMONTAGEM TERÇAS"
function plEmpresasDe(it) {
  const nomes = [], fr = ganNorm(it.frente), sv = plChaveNome(it.servico);
  M.empresas.forEach(e => {
    let ok = ehFrenteAnexa(it.frente) ? servicosDaFrente(e, it).length > 0 : e.servicos.some(s => servicoCompat(s.nome, it.servico) && servicoLancadoPermitido(s, it.servico, it.frente));
    if (!ok) ok = e.servicos.some(s => ganNorm(s.frente) === fr && (plChaveNome(s.nome) === sv || plChaveNome(s.nome).endsWith(sv) || sv.endsWith(plChaveNome(s.nome))));   // mesmo serviço com outro nome no cronograma
    if (ok) nomes.push(e.nome);
  });
  return nomes;
}
// Todas as atividades do planejamento = as ATIVIDADES DO CATÁLOGO DO BM, com o mesmo nome, código, unidade e quantidade de Produção (Lançamentos)
// e da Medição. Cada linha do cronograma (Gantt) vira as atividades do catálogo que ela contém e empresta as datas (início e prazo); a mesma
// atividade em mais de uma empresa (EJ-3.1.1-02 e CMM-3.1.1-02: mesmo número) é UMA atividade do plano com as duas empresas, e o que cada
// empresa lançou fica separado (porEmp), para o plano de uma empresa só contar o realizado dela. Atividades do catálogo sem linha no cronograma
// entram com as datas do item/prédio; só as linhas sem nenhuma atividade no catálogo (ex.: fechamento em ACM, não contratado) ficam como linha.
const plCodigoCurto = c => String(c || '').replace(/^[A-Z]+-/, '');
function plDatasPredio(ls, pr) {
  const tok = { P: /PORTARIA/, R: /REFEITORIO/, V: /VESTIARIO/, PD: /PEDESTRE|PASSARELA|VIVENCIA/, AV: /VIVENCIA|PASSARELA/, E: /ECLUSA/ }[pr];
  const doPredio = ls.filter(l => ehFrenteAnexa(l.it.frente) && !ganNorm(l.it.frente).includes('GALPAO') && l.ini && (l.prazo || l.fimPrev) && (!tok || tok.test(ganNorm(l.it.frente + ' ' + l.it.servico))));
  const l = doPredio.length ? doPredio : ls.filter(x => ehFrenteAnexa(x.it.frente) && !ganNorm(x.it.frente).includes('GALPAO') && x.ini && (x.prazo || x.fimPrev));
  if (!l.length) return { ini: null, prazo: null };
  return { ini: l.map(x => x.ini).sort()[0], prazo: l.map(x => x.prazo || x.fimPrev).sort().pop() };
}
// Item de planejamento de uma atividade do catálogo; modelo = linha do cronograma (ou só as datas do prédio).
function plItemDoCatalogo(at, modelo, base, somenteLancamentos = false) {
  const ini = modelo.ini || null, prazo = modelo.prazo || modelo.fimPrev || null;
  const nDias = ini && prazo ? Math.max(1, contarDiasUteis(add(ini, -1), prazo)) : 0, qtd = Number(at.qtd) || 0;
  const pr = anexoPredio(`${at.atividade} ${/ANEXOS \(/i.test(at.item_desc || '') ? '' : at.item_desc}`) || (/REFEITORIO/.test(ganNorm(at.item_desc)) && /VESTIARIO/.test(ganNorm(at.item_desc)) ? 'R' : null);
  const frente = modelo.it?._ganBaseFrente || modelo.it?.frente || ANEXO_FRENTE[pr] || ANEXO_FRENTE.C;   // linha do Gantt pelo catálogo: a frente, sem o item
  const it = { ...(modelo.it || {}), frente, fase: modelo.it?.fase || '1', servico: `${at.atividade} · ${plCodigoCurto(at.codigo)}`, qtd, peso: qtd || 1, meta_dia: nDias ? qtd / nDias : 0,
    inicio_plan: ini, prazo, fontes: [], _bmAt: at, bm_percentual: false, virtual_gantt: true, _eclusa: undefined, servico_exib: undefined, responsavel: at.empresa };
  const brutos = somenteLancamentos ? plLancamentosCatalogo(at, base) : ganBmDatasAtividade(at, base);
  const tot = soma0(brutos, ([, v]) => v);
  const real = somenteLancamentos ? tot : bmRealizado(at, base), fator = tot > 0 ? real / tot : 0;
  const ds = brutos.map(([d, v]) => [d, v * fator]).filter(([, v]) => v > 0).sort((x, y) => x[0].localeCompare(y[0]));
  const prevAc = prevCliente(it, base), status = qtd > 0 && real >= qtd * (1 - PL_TOL_CONCLUSAO) ? 'CONCLUÍDO' : prevAc === 0 && real === 0 ? 'NÃO INICIADO' : real >= prevAc ? 'ADIANTADO' : real >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
  const linha = { it, ini, fimPrev: prazo, prazo, ri: ds.length ? ds[0][0] : null, rf: status === 'CONCLUÍDO' && ds.length ? ds[ds.length - 1][0] : (ds.length ? base : null), ultimo: ds.length ? ds[ds.length - 1][0] : null,
    realAc: real, prevAc, pctReal: qtd ? Math.min(1, real / qtd) : 0, pctPrev: qtd ? Math.min(1, prevAc / qtd) : 0, projecao: null, status, porEmp: ds.length ? [{ nome: at.empresa, ds }] : [], dsReal: ds };
  return { chave: 'BM|' + at.codigo, nome: cap(it.servico), frente, fase: ganFaseNumero(it), unidade: at.unidade || 'un', qtd, ini, prazo, status, realAc: real, prevAc,
    empresas: [at.empresa], it, linha, codigo: at.codigo, codigos: [at.codigo], itemBm: at.item, itemDesc: at.item_desc };
}
// Atividades do catálogo (com quantidade) que uma linha do cronograma contém: as mesmas que o Gantt, a Projeção e o Pronto para iniciar usam.
function plCatalogoDaLinha(l) {
  const it = l.it;
  if (it._bmAt) return [];
  let ats = it._ganAtividades ? it._ganAtividades.filter(a => !ganEhFiscalizacao(a)) : ganBmAnexoLinha(it);   // linha do Gantt pelo catálogo: as atividades dela
  if (!ats) {
    try { ats = typeof pjAtividadesBm === 'function' ? pjAtividadesBm(it) : plCatalogoFisico(it); } catch (err) { ats = []; }
  }
  const unicos = new Map((ats || []).filter(a => a.codigo && Number(a.qtd) > 0 && !plUnidadePercentual(a.unidade)).map(a => [a.empresa + '|' + a.codigo, a]));
  return [...unicos.values()];
}
const plChaveGrupo = at => (typeof ganCatCodigo === 'function' ? ganCatCodigo(at) : bmSufixo(at.codigo)) + '|' + plUnidadeCatalogo(at.unidade);   // mesma atividade em empresas diferentes (numeração da obra, com as transferências de saldo)
// Uma atividade do plano feita por várias empresas (mesmo número no catálogo): soma das quantidades e do realizado, realizado de cada empresa separado.
function plItemDoGrupo(ats, modelo, base, somente, alt) {
  const partes = ats.map(at => plItemDoCatalogo(at, modelo, base, somente));
  let g = partes[0];
  if (partes.length > 1) {
    const suf = typeof ganCatCodigo === 'function' ? ganCatCodigo(ats[0]) : bmSufixo(ats[0].codigo), nomes = [...new Set(ats.map(a => String(a.atividade || '').trim()).filter(Boolean))];
    const qtd = soma0(partes, p => p.qtd), real = soma0(partes, p => p.realAc);
    const it = { ...g.it, servico: `${nomes.join(' / ')} · ${suf}`, qtd, peso: qtd || 1, meta_dia: soma0(partes, p => Number(p.it.meta_dia) || 0), responsavel: [...new Set(ats.map(a => a.empresa))].join(' / ') };
    const porDia = new Map();
    partes.forEach(p => (p.linha.dsReal || []).forEach(([d, v]) => porDia.set(d, (porDia.get(d) || 0) + v)));
    const ds = [...porDia].sort((x, y) => x[0].localeCompare(y[0]));
    const porEmp = new Map();
    partes.forEach(p => (p.linha.porEmp || []).forEach(pe => { const o = porEmp.get(pe.nome) || { nome: pe.nome, ds: [] }; o.ds = o.ds.concat(pe.ds); porEmp.set(pe.nome, o); }));
    const prevAc = prevCliente(it, base);
    const status = qtd > 0 && real >= qtd * (1 - PL_TOL_CONCLUSAO) ? 'CONCLUÍDO' : prevAc === 0 && real === 0 ? 'NÃO INICIADO' : real >= prevAc ? 'ADIANTADO' : real >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
    const linha = { ...g.linha, it, realAc: real, prevAc, pctReal: qtd ? Math.min(1, real / qtd) : 0, pctPrev: qtd ? Math.min(1, prevAc / qtd) : 0, status, porEmp: [...porEmp.values()], dsReal: ds,
      ri: ds.length ? ds[0][0] : null, rf: status === 'CONCLUÍDO' && ds.length ? ds[ds.length - 1][0] : (ds.length ? base : null), ultimo: ds.length ? ds[ds.length - 1][0] : null };
    g = { ...g, chave: 'BMS|' + suf, nome: cap(it.servico), qtd, status, realAc: real, prevAc, empresas: [...new Set(ats.map(a => a.empresa))], it: { ...it, _bmAts: ats }, linha: { ...linha, it: { ...it, _bmAts: ats } }, codigos: ats.map(a => a.codigo) };
  }
  // A linha do cronograma pode ter lançamentos que não estão no catálogo (ex.: colunas da Eclusa na grade): vale a fonte maior, nunca a soma.
  if (alt && alt.real > g.realAc + 1e-9 && alt.ds && alt.ds.length) {
    const real = Math.min(alt.real, g.qtd || alt.real), ds = alt.ds.slice().sort((x, y) => x[0].localeCompare(y[0]));
    const status = g.qtd > 0 && real >= g.qtd * (1 - PL_TOL_CONCLUSAO) ? 'CONCLUÍDO' : g.prevAc === 0 && real === 0 ? 'NÃO INICIADO' : real >= g.prevAc ? 'ADIANTADO' : real >= g.prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
    g = { ...g, realAc: real, status, linha: { ...g.linha, realAc: real, status, dsReal: ds, porEmp: alt.porEmp && alt.porEmp.length ? alt.porEmp : g.linha.porEmp, pctReal: g.qtd ? Math.min(1, real / g.qtd) : 0, ri: ds[0][0], ultimo: ds[ds.length - 1][0] } };
  }
  return g;
}
function plAtividades(forcar) {
  if (PL._atv && !forcar) return PL._atv;
  const f = faseFiltro;
  faseFiltro = '';
  let ls = [];
  try { ls = ganLinhas(plBase()); } finally { faseFiltro = f; }   // até a data de referência (não o fim do período da barra), senão lançamentos recentes ficam de fora
  const base = plBase(), usados = new Set(), migra = new Map(), lista = [], grupos = new Map(), datasItem = new Map();
  // 1) linhas do cronograma: viram as atividades do catálogo que contêm (agrupadas por número entre as empresas)
  ls.forEach(original => {
    let l = original;
    const vaos = plFechamentoEmVaos(l.it) && plEscopoVaos(l.it) > 0;
    const percentual = l.it.bm_percentual || l.it.fonte_pct || plUnidadePercentual(l.it.unidade);
    const cat = plCatalogoDaLinha(l).filter(at => !usados.has(at.codigo));
    if (!cat.length) {
      if (vaos || (percentual && new Set(plCatalogoFisico(l.it).map(a => plUnidadeCatalogo(a.unidade))).size === 1)) l = plLinhaQuantidade(l, plCatalogoFisico(l.it), base, vaos);
      const a = { chave: ganDataKey(l.it), nome: cap(l.it.servico_exib || l.it.servico), frente: l.it.frente || 'SEM FRENTE', fase: ganFaseNumero(l.it),
        unidade: l.unidade || plUnidade(l.it), qtd: Number(l.it.qtd) || 0, ini: l.ini || null, prazo: l.prazo || l.fimPrev || null, status: l.status,
        realAc: l.realAc || 0, prevAc: l.prevAc || 0, empresas: plEmpresasDe(l.it), it: l.it, linha: l };
      if (l.it._eclusa) a.acumulado = true;   // Eclusa vigas/joists: realizado = acumulado lançado, em unidades
      lista.push(a);
      return;
    }
    const chaves = [];
    const porGrupo = new Map();
    cat.forEach(at => { usados.add(at.codigo); const k = plChaveGrupo(at); if (!porGrupo.has(k)) porGrupo.set(k, []); porGrupo.get(k).push(at); });
    porGrupo.forEach((ats, k) => {
      if (!grupos.has(k)) { const g = { ats: [], modelo: l, somente: percentual && !vaos && cat.length > 1, alt: null, pos: lista.length }; grupos.set(k, g); lista.push(g); }
      const g = grupos.get(k);
      ats.forEach(at => { if (!g.ats.includes(at)) g.ats.push(at); });
      if (porGrupo.size === 1 && !percentual && !vaos && !l.it.bm_percentual) g.alt = { real: l.realAc || 0, ds: l.dsReal || [], porEmp: l.porEmp || [] };
      chaves.push(k);
      ats.forEach(at => { const d = datasItem.get(at.item) || { ini: null, prazo: null, it: l.it };
        const pr = l.prazo || l.fimPrev;
        if (l.ini && (!d.ini || l.ini < d.ini)) d.ini = l.ini;
        if (pr && (!d.prazo || pr > d.prazo)) d.prazo = pr;
        datasItem.set(at.item, d); });
    });
    migra.set(ganDataKey(l.it), chaves);   // plano salvo com a linha antiga passa para as atividades do catálogo
  });
  // 2) atividades do catálogo que nenhuma linha do cronograma contém (contraventamento, checklists, facefelt, linha de vida, calhas, escadas, QDF, aditivos…)
  bmTab('bm_atividades').filter(a => a.codigo && !usados.has(a.codigo) && Number(a.qtd) > 0 && !plUnidadePercentual(a.unidade) && !ganEhFiscalizacao(a)).forEach(at => {
    usados.add(at.codigo);
    const k = plChaveGrupo(at);
    if (grupos.has(k)) { grupos.get(k).ats.push(at); return; }
    let modelo = null;
    const di = datasItem.get(at.item) || [...datasItem].find(([item]) => String(item).split('.').slice(0, 2).join('.') === String(at.item).split('.').slice(0, 2).join('.') && /^3\.[12]\./.test(String(at.item)))?.[1];
    if (/^3\.(3|4)\./.test(String(at.item))) {   // anexos: período e frente do prédio (como antes)
      const pr = anexoPredio(`${at.atividade} ${/ANEXOS \(/i.test(at.item_desc || '') ? '' : at.item_desc}`) || (/REFEITORIO/.test(ganNorm(at.item_desc)) && /VESTIARIO/.test(ganNorm(at.item_desc)) ? 'R' : null);
      modelo = { ...plDatasPredio(ls, pr), it: { frente: ANEXO_FRENTE[pr] || ANEXO_FRENTE.C, fase: '1' } };
    } else if (di) modelo = { ini: di.ini, prazo: di.prazo, it: { frente: di.it.frente, fase: '1' } };
    else modelo = { ini: null, prazo: null, it: { frente: String(at.item_desc || 'Catálogo de atividades').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 60), fase: '1' } };
    const g = { ats: [at], modelo, somente: false, alt: null, pos: lista.length };
    grupos.set(k, g); lista.push(g);
  });
  // 3) monta os itens (grupo de atividades do catálogo → uma atividade do plano)
  const chaveDe = new Map();
  const final = lista.map(x => {
    if (!x.ats) return x;
    const a = plItemDoGrupo(x.ats, x.modelo, base, x.somente, x.ats.length && x.alt ? x.alt : null);
    grupos.forEach((g, k) => { if (g === x) chaveDe.set(k, a.chave); });
    // plano salvo com a atividade de uma empresa só (BM|EJ-3.1.3-01) passa para a atividade do plano que reúne as empresas
    if (a.codigos.length > 1) a.codigos.forEach(c => migra.set('BM|' + c, [a.chave]));
    return a;
  });
  // plano salvo antes da auditoria de 31/12/2026: o grupo antigo juntava a fiscalização da ESTRUTURA MONTAGENS (BMS|3.3.6-01 = escada da CMM +
  // vigas da SE) e linhas casadas pelo nome. A chave antiga passa para a atividade do catálogo que ficou com o mesmo número; atividade de
  // fiscalização (BM|SE-…) passa para a atividade de execução da obra que ela acompanha.
  const chavesFinais = new Set(final.map(x => x.chave));
  final.forEach(x => (x.codigos || []).forEach(c => {
    [`BMS|${bmSufixo(c)}`, `BMS|${typeof ganCatCodigo === 'function' ? ganCatCodigo({ codigo: c, empresa: (x.it._bmAts || [x.it._bmAt]).find(y => y && y.codigo === c)?.empresa }) : bmSufixo(c)}`, 'BM|' + c].forEach(k => {
      if (k !== x.chave && !chavesFinais.has(k) && !migra.has(k)) migra.set(k, [x.chave]);
    });
  }));
  bmTab('bm_atividades').filter(ganEhFiscalizacao).forEach(at => {
    const k = 'BM|' + at.codigo;
    if (chavesFinais.has(k) || migra.has(k)) return;
    const alvo = new Set(bmAvancoFontes(at)), dest = final.find(x => (x.it._bmAts || (x.it._bmAt ? [x.it._bmAt] : [])).some(y => y && alvo.has(ganCatCodigo(y))));
    if (dest) migra.set(k, [dest.chave]);
  });
  const migraEmp = new Map();
  // saldo transferido para outra empresa (Medição › Períodos e deduções): plano salvo com a atividade da empresa que cedeu (que ficou sem
  // saldo e saiu da lista) passa para a atividade que recebeu a quantidade (somada à que ela já tinha ou nova com o mesmo código)
  ((typeof M !== 'undefined' && M && M.bm_transferencias) || []).filter(t => t.ajustado).forEach(t => (t.linhas || []).forEach(l => {
    const ant = 'BM|' + l.codigo_de, dest = final.find(x => (x.codigos || []).includes(l.codigo_para));
    if (dest && ant !== dest.chave && !migra.has(ant)) { migra.set(ant, [dest.chave]); migraEmp.set(ant, { de: t.de, para: t.para }); }
  }));
  PL._migraEmp = migraEmp;
  migra.forEach((ks, chave) => migra.set(chave, [...new Set(ks.map(k => chaveDe.get(k) || k))]));
  PL._migra = migra;
  PL._atvEmp = new Map();
  PL._atv = final.sort((a, b) => a.frente.localeCompare(b.frente) || (a.ini || '').localeCompare(b.ini || '') || (a.it._bmAt?.linha || 0) - (b.it._bmAt?.linha || 0) || a.nome.localeCompare(b.nome));
  return PL._atv;
}
const plAtivPorChave = chave => plAtividades().find(a => a.chave === chave);
// Recorte da atividade para as empresas executoras do plano: quantidade e preço do catálogo SÓ dessas empresas e realizado SÓ do que elas
// lançaram. emps vazio = todas as empresas (a atividade inteira). Devolve null quando nenhuma das empresas executa a atividade.
function plAtivDaEmpresas(a, emps) {
  if (!a || !emps || !emps.length) return a;
  const sel = new Set(emps.map(normEmp)), da = (a.empresas || []).filter(e => sel.has(normEmp(e)));
  if (!da.length) return null;
  if (da.length === a.empresas.length) return a;
  PL._atvEmp ||= new Map();
  const ck = a.chave + '|' + [...sel].sort().join(',');
  if (PL._atvEmp.has(ck)) return PL._atvEmp.get(ck);
  const base = plBase(), ats0 = a.it._bmAts || (a.it._bmAt ? [a.it._bmAt] : []), ats = ats0.filter(x => sel.has(normEmp(x.empresa)));
  const qtd = ats.length ? soma0(ats, x => Number(x.qtd) || 0) : (Number(a.qtd) || 0) * da.length / a.empresas.length;
  const pe = (a.linha.porEmp || []), tudo = soma0(plSerieReal(a), ([, v]) => v), somaPe = soma0(pe, x => soma0(x.ds, ([, v]) => v)), k = somaPe > 0 ? Math.min(1, tudo / somaPe) : 1;
  const porDia = new Map();
  pe.filter(x => sel.has(normEmp(x.nome))).forEach(x => x.ds.forEach(([d, v]) => porDia.set(d, (porDia.get(d) || 0) + v * k)));
  const ds = [...porDia].sort((x, y) => x[0].localeCompare(y[0])), real = soma0(ds.filter(([d]) => d <= base), ([, v]) => v);
  const f = Number(a.qtd) > 0 ? qtd / Number(a.qtd) : 1;
  const it = { ...a.it, qtd, peso: qtd || 1, meta_dia: (Number(a.it.meta_dia) || 0) * f, responsavel: da.join(' / '), ...(ats.length ? { _bmAt: ats[0], _bmAts: ats.length > 1 ? ats : undefined } : {}) };
  const prevAc = prevCliente(it, base);
  const status = qtd > 0 && real >= qtd * (1 - PL_TOL_CONCLUSAO) ? 'CONCLUÍDO' : prevAc === 0 && real === 0 ? 'NÃO INICIADO' : real >= prevAc ? 'ADIANTADO' : real >= prevAc * 0.95 ? 'NO LIMITE' : 'ATRASADO';
  const r = { ...a, _serie: undefined, qtd, realAc: real, prevAc, status, empresas: da, it, codigos: ats.length ? ats.map(x => x.codigo) : a.codigos,
    nome: ats.length && new Set(ats.map(x => x.atividade)).size === 1 ? cap(`${ats[0].atividade} · ${bmSufixo(ats[0].codigo)}`) : a.nome,
    linha: { ...a.linha, it, realAc: real, prevAc, status, dsReal: ds, porEmp: pe.filter(x => sel.has(normEmp(x.nome))), pctReal: qtd ? Math.min(1, real / qtd) : 0 } };
  PL._atvEmp.set(ck, r);
  return r;
}
const plAtividadesDe = emps => plAtividades().map(a => plAtivDaEmpresas(a, emps)).filter(Boolean);
const plWizEmps = () => (PL.wiz && Array.isArray(PL.wiz.empresas) ? PL.wiz.empresas : []);
const plAtivWiz = chave => plAtivDaEmpresas(plAtivPorChave(chave), plWizEmps());
// empresas executoras que podem ser escolhidas no plano: as que têm atividade no catálogo/cronograma
const plEmpresasExecutoras = () => M.empresas.map(e => e.nome).filter(n => !empInativa(n) && plAtividades().some(a => (a.empresas || []).some(e => normEmp(e) === normEmp(n))));

// Realizado por dia da atividade: vem do que foi lançado. Frentes anexas (Eclusa, Portaria...) usam só as colunas da própria
// frente e, na Eclusa, o avanço do BM; as demais usam a série do Gantt (produção, BM e apontamentos, a fonte maior).
function plSerieReal(a) {
  const it = a.it;
  if (a.linha.quantidadeFisica) return a.linha.dsReal;
  if (it._bmAt) return a.linha.dsReal || [];   // atividade do catálogo: o que foi lançado (grade ou BM) nessa atividade
  if (a.acumulado) return a.linha.dsReal || [];   // Eclusa – Vigas e Joists: só o que foi lançado, acumulado
  if (it.bm_percentual) return a.linha.dsReal || [];   // linha em % (Eclusa etc.): só o avanço do BM, nunca unidades da grade
  if (ehFrenteAnexa(it.frente)) {
    const grade = [];
    M.empresas.forEach(e => servicosDaFrente(e, it).forEach(s => Object.keys(e.registros).forEach(d => {
      const v = e.registros[d].v[s.col];
      if (typeof v === 'number' && v > 0) grade.push([d, v]);
    })));
    let bm = [];
    if (ganBmAtividadesEspecificas(it).length) {
      const r = ganBmPercentual(it, '9999-12-31');
      if (r) bm = r.ds.map(([d, v]) => [d, it.bm_percentual ? v : v / 100 * (Number(it.qtd) || 0)]);
    }
    return (soma0(bm, ([, v]) => v) > soma0(grade, ([, v]) => v) ? bm : grade).sort((x, y) => x[0].localeCompare(y[0]));
  }
  return a.linha.dsReal || [];
}

// ---------------------------------------------------------------- cálculo do plano
// Realizado do item do plano: só o que as empresas escolhidas no 5W2H (Who) lançaram. Plano da EJ numa atividade feita por EJ e CMM
// conta só a produção da EJ (e o contrato da EJ para "atividade encerrada"). Sem empresa escolhida, ou com todas, vale a atividade inteira.
function plSerieDoItem(it, ativ) {
  if (!ativ) return { serie: [], contrato: 0, restrito: false };
  if (plFechamentoEmVaos(ativ.it) && !ativ.it._bmAt) return { serie: plEmpresasDoItem(it, ativ).flatMap(emp => plSerieLancamentos(ativ, emp)), contrato: Number(ativ.qtd) || 0, restrito: false };
  const tudo = plSerieReal(ativ), inteiro = { serie: tudo, contrato: Number(ativ.qtd) || 0, restrito: false };
  const pe = ativ.linha?.porEmp || [], emps = plEmpresasDoItem(it, ativ);
  if (ativ.it.bm_percentual || !emps.length) return inteiro;
  const doItem = new Set(emps.map(normEmp)), daAtiv = new Set([...(ativ.empresas || []), ...pe.map(x => x.nome)].map(normEmp));
  if (![...daAtiv].some(e => !doItem.has(e))) return inteiro;   // o plano cobre todas as empresas da atividade
  const ats = ativ.it._bmAts || (ativ.it._bmAt ? [ativ.it._bmAt] : []);
  const somaPe = soma0(pe, x => soma0(x.ds, ([, v]) => v)), tot = soma0(tudo, ([, v]) => v), k = somaPe > 0 ? Math.min(1, tot / somaPe) : 1;   // grade + BM do mesmo trabalho não contam em dobro
  const serie = pe.filter(x => doItem.has(normEmp(x.nome))).flatMap(x => x.ds.map(([d, v]) => [d, v * k]));
  const contrato = ats.length ? soma0(ats.filter(a => doItem.has(normEmp(a.empresa))), a => Number(a.qtd) || 0) : 0;
  return { serie, contrato, restrito: true, empresas: emps };
}
const PL_TOL_CONCLUSAO = 0.002;   // 0,2%: arredondamento de m²/telhas não deixa atividade terminada como "em andamento"
function plCalcItem(pl0, it0, base) {
  const pl = it0._plano || pl0;   // item vindo de outro plano (visão combinada no Painel): vale a janela do plano dele
  const ativ = plAtivPorChave(it0.chave);
  // Realizado = só o produzido dentro do período do plano (início e fim do plano): nada do que foi feito antes entra, nem na Eclusa
  const it = it0, r0 = 0;
  const dias = plDias(it.inicio, it.fim), inteiro = plInteiro(it.unidade);
  const restante = Math.max(0, it.qtd - r0);
  const meta = plMeta(it, ativ, dias.length);
  const plan = plDistribuirTaxa(restante, dias.length, meta, inteiro);
  const mapaPlan = new Map(dias.map((d, i) => [d, plan[i]]));
  const cabeNoPeriodo = meta * dias.length >= restante - 1e-9;   // false: a meta atual não fecha a quantidade no período
  const real = new Map();
  const sd = plSerieDoItem(it, ativ), serie = sd.serie;
  serie.forEach(([d, v]) => {
    if (d >= pl.inicio && d <= pl.fim && d <= base) real.set(d, (real.get(d) || 0) + v);
  });
  const realAc = r0 + soma0([...real.values()], v => v);
  let planAc = r0;
  mapaPlan.forEach((v, d) => { if (d <= base) planAc += v; });
  // Atividade já encerrada na obra (acumulado de toda a obra até a data de referência ≥ contrato) conta como concluída no plano,
  // mesmo que parte tenha sido produzida antes do início do plano. Tolerância de 0,2% para sobra de arredondamento (ex.: 99,9% em m²).
  const contrato = sd.contrato;
  const acObra = ativ ? soma0((sd.restrito ? serie : plSerieReal(ativ)).filter(([d]) => d <= plBase()), ([, v]) => v) : 0;
  const fechouObra = contrato > 0 && acObra >= contrato * (1 - PL_TOL_CONCLUSAO);
  const fechouPlano = it.qtd > 0 && realAc >= it.qtd * (1 - PL_TOL_CONCLUSAO);
  const falta = fechouObra || fechouPlano ? 0 : Math.max(0, it.qtd - realAc);
  const diasRest = base < it.fim ? contarDiasUteis(maxD(base, add(it.inicio, -1)), it.fim) : 0;
  const ultimos = [];
  for (let d = base, n = 0; n < 5 && d >= pl.inicio; d = add(d, -1)) if (diaUtil(d)) { ultimos.push(d); n++; }
  const ritmoAtual = ultimos.length ? soma0(ultimos, d => real.get(d) || 0) / ultimos.length : 0;
  const ritmoNec = diasRest > 0 ? falta / diasRest : null;
  const ratio = planAc > 0 ? realAc / planAc : null;
  let status;
  if (fechouObra || fechouPlano) status = 'CONCLUÍDO';
  else if (base < it.inicio && realAc <= 0) status = 'A INICIAR';
  else if (ratio === null) status = realAc > 0 ? 'ADIANTADO' : 'A INICIAR';
  else status = ratio >= 1.05 ? 'ADIANTADO' : ratio >= 1 ? 'NO PRAZO' : ratio >= .95 ? 'NO LIMITE' : 'ATRASADO';
  if (status === 'NO PRAZO' && base > it.fim && falta > 0) status = 'ATRASADO';
  const datasReais = [...real.keys()].sort();
  let acum = r0, concluiu = null;
  datasReais.forEach(d => { acum += real.get(d); if (!concluiu && acum >= it.qtd - 1e-9) concluiu = d; });
  // projeção do saldo a partir da data de referência, no ritmo atual (sem lançamentos recentes, na meta)
  const taxaProj = ritmoAtual > 0 ? ritmoAtual : meta;
  const futuros = plDias(add(base, 1), maxD(pl.fim, add(base, 1))).filter(d => d > base && d <= pl.fim);
  const redistrib = new Map();
  if (falta > 0 && futuros.length) plDistribuirTaxa(falta, futuros.length, taxaProj, inteiro).forEach((v, i) => redistrib.set(futuros[i], v));
  const termina = (qtd, taxa, de) => (taxa > 0 && qtd > 0 && Math.ceil(qtd / taxa) <= 400 ? somarDiasUteis(de, Math.ceil(qtd / taxa)) : null);
  const terminaMeta = termina(restante, meta, add(it.inicio, -1));           // pela meta, a partir do início planejado
  const terminaRitmo = falta <= 1e-9 ? (concluiu || base) : termina(falta, taxaProj, maxD(base, add(it.inicio, -1)));   // pelo ritmo (ou meta), a partir de agora
  return { it, ativ, r0, acObra, contrato, fechouObra, soEmpresas: sd.restrito ? sd.empresas : null, dias, mapaPlan, real, realAc, planAc, falta, diasRest, ritmoAtual, ritmoNec, status, meta, cabeNoPeriodo, taxaProj, terminaMeta, terminaRitmo,
    pctPlan: it.qtd ? Math.min(1, planAc / it.qtd) : 0, pctReal: fechouObra || fechouPlano ? 1 : it.qtd ? Math.min(1, realAc / it.qtd) : 0,
    primeiro: datasReais[0] || null, ultimo: datasReais[datasReais.length - 1] || null, concluiu, redistrib };
}
// emp: visão de UMA empresa (Painel com filtro de empresa, plano aberto com "Empresa"): só as atividades em que ela está no Who, com a parte dela
// (divisão do 5W2H ou partes iguais) e só o que ELA lançou; a curva S e os cartões passam a ser dela.
function plCalc(pl, emp) {
  const baseRef = plBase();
  const base = baseRef < pl.inicio ? add(pl.inicio, -1) : minD(baseRef, pl.fim);
  let itens = pl.itens.map(it => plCalcItem(pl, it, base));
  if (emp && typeof pjDaEmpresa === 'function')
    itens = pjDaEmpresa({ itens, base }, emp, pl).itens.filter(x => plEmpresasDoItem(x.it, x.ativ).some(e => normEmp(e) === normEmp(emp)));
  const pesoTot = soma0(itens, c => c.it.peso || 1) || 1;
  const diasPlano = plDias(pl.inicio, pl.fim);
  const planPct = [], realPct = [];
  diasPlano.forEach(d => {
    let p = 0, r = 0;
    itens.forEach(c => {
      const w = (c.it.peso || 1) / pesoTot;
      let pa = c.r0 || 0, ra = c.r0 || 0;
      c.mapaPlan.forEach((v, dd) => { if (dd <= d) pa += v; });
      c.real.forEach((v, dd) => { if (dd <= d) ra += v; });
      p += w * Math.min(1, pa / c.it.qtd);
      r += w * Math.min(1, ra / c.it.qtd);
    });
    planPct.push(p * 100);
    realPct.push(d <= base ? r * 100 : null);
  });
  const iBase = diasPlano.filter(d => d <= base).length - 1;
  const pctPlan = iBase >= 0 ? planPct[iBase] : 0, pctReal = iBase >= 0 ? realPct[iBase] : 0;
  const diasRest = base < pl.fim ? contarDiasUteis(base, pl.fim) : 0;
  const decorridos = Math.max(1, iBase + 1);
  const janela = Math.min(7, decorridos);
  const antes = iBase - janela >= 0 ? realPct[iBase - janela] : 0;
  const ritmo = iBase >= 0 ? (pctReal - antes) / janela : 0;      // pontos percentuais por dia útil
  const proj = diasPlano.map((d, i) => (i <= iBase ? null : iBase >= 0 ? Math.min(100, pctReal + ritmo * (i - iBase)) : null));
  const nec = diasPlano.map((d, i) => (i < iBase ? null : i === iBase ? pctReal : Math.min(100, pctReal + (100 - pctReal) * (i - iBase) / Math.max(1, diasPlano.length - 1 - iBase))));
  const atrasadas = itens.filter(c => c.status === 'ATRASADO').length, concl = itens.filter(c => c.status === 'CONCLUÍDO').length;
  return { base, baseRef, itens, emp: emp || '', pesoTot, diasPlano, planPct, realPct, proj, nec, pctPlan, pctReal, desvio: pctReal - pctPlan, diasRest, ritmo, atrasadas, concl,
    falta: Math.max(0, 100 - pctReal), terminaEm: ritmo > 0.05 && pctReal < 100 && Math.ceil((100 - pctReal) / ritmo) <= 250 ? somarDiasUteis(base, Math.ceil((100 - pctReal) / ritmo)) : null };
}
function plStatusPlano(c) {
  if (c.itens.length && c.concl === c.itens.length) return 'CONCLUÍDO';
  if (c.baseRef < c.itens.map(i => i.it.inicio).sort()[0] && c.pctReal <= 0) return 'A INICIAR';
  return c.desvio >= 5 ? 'ADIANTADO' : c.desvio >= -1 ? 'NO PRAZO' : c.desvio >= -5 ? 'NO LIMITE' : 'ATRASADO';
}
const plFarol = st => `<span class="farol f-${PL_COR_STATUS[st] || 'pendente'}">${esc(st)}</span>`;

// ---------------------------------------------------------------- dados (servidor)
async function plCarregar(forcar) {
  if (PL.dados && !forcar) return PL.dados;
  try {
    const r = await fetch(API + 'planos', { cache: 'no-store' });
    PL.dados = r.ok ? await r.json() : { planos: [] };
  } catch { PL.dados = { planos: [] }; }
  if (!Array.isArray(PL.dados.planos)) PL.dados = { planos: [] };
  if (window.USUARIO_RESTRITO) {   // usuário de empresa só vê os planos que têm atividade da própria empresa (os itens ficam inteiros, para salvar sem perder as outras)
    const minha = normEmp(window.USUARIO_RESTRITO);
    const doItem = it => [it.empresa, it.quem, ...(it.divisao || []).map(d => d.empresa)].some(t => String(t || '').split(/[,;\/+]|\be\b/i).map(normEmp).includes(minha));
    PL.dados.planos = PL.dados.planos.filter(p => (p.itens || []).some(doItem));
  }
  // Fase 2 do galpão não é usada: itens "GALPÃO F2…" de planos antigos saem da tela (o contrato total fica na linha da cobertura, Fase 1)
  PL.dados.planos.forEach(p => { if (Array.isArray(p.itens)) p.itens = p.itens.filter(i => !ehGalpaoFase2(i.frente)); });
  plMigrarEclusa(PL.dados.planos);
  for (const plano of PL.dados.planos) for (const item of plano.itens || []) {
    const atividade = plAtivPorChave(item.chave);
    if (!atividade?.linha.quantidadeFisica) continue;
    if (plUnidadePercentual(item.unidade)) plConverterItemPercentual(item, atividade);
    item.unidade = atividade.unidade;
    item.qtd_contrato = atividade.qtd;
  }
  try { plMigrarAnexos(PL.dados.planos); } catch (e) { console.warn('migração dos anexos', e); }
  return PL.dados;
}
// Planos salvos com "ECLUSA – VIGAS E JOISTS" (27 un juntos) passam a ter dois itens, vigas (9) e joists (18), na proporção do contratado.
// A mudança vale na tela; é gravada quando o plano for salvo de novo.
function plMigrarEclusa(planos) {
  let novos = null;
  planos.forEach(p => {
    if (!(p.itens || []).some(i => /ECLUSA/.test(ganNorm(i.chave)) && /VIGAS E JOISTS/.test(ganNorm(i.chave + ' ' + (i.atividade || ''))))) return;
    novos ||= ECLUSA_VJ.map(e => plAtividades().find(a => a.it._eclusa === e[0] || (a.codigos || []).some(c => (e[2] || []).includes(c)))).filter(Boolean);
    if (novos.length < 2) return;
    const tot = soma0(novos, a => a.qtd) || 1;
    p.itens = p.itens.flatMap(i => {
      if (!(/ECLUSA/.test(ganNorm(i.chave)) && /VIGAS E JOISTS/.test(ganNorm(i.chave + ' ' + (i.atividade || ''))))) return [i];
      return novos.map(a => { const f = a.qtd / tot; return { ...i, chave: a.chave, atividade: a.nome, unidade: 'un', qtd_contrato: a.qtd, qtd: +(Number(i.qtd) * f).toFixed(1), peso: (Number(i.peso) || 1) * f, meta_dia: i.meta_dia ? +(Number(i.meta_dia) * f).toFixed(3) : null }; });
    });
  });
}
// Planos salvos com as linhas antigas dos anexos (ex.: "Portaria – Vigas e Terças", em peças do IFC) passam a ter as atividades do catálogo do BM que a linha contém,
// na mesma proporção do que estava planejado. A linha sem atividade no catálogo (ex.: fechamento em ACM, não contratado) sai do plano. Vale na tela; é gravada ao salvar o plano de novo.

function plConverterItemPercentual(item, atividade) {
  const fator = atividade.qtd / 100;
  const converter = x => plInteiro(atividade.unidade)
    ? Math.round((Number(x) || 0) * fator)
    : +((Number(x) || 0) * fator).toFixed(4);
  item.qtd = converter(item.qtd);
  if (item.meta_dia != null && item.meta_dia !== '') item.meta_dia = +((Number(item.meta_dia) || 0) * fator).toFixed(4);
  if (Array.isArray(item.divisao)) {
    let anterior = 0;
    let convertido = 0;
    item.divisao = item.divisao.map(d => {
      anterior += Number(d.qtd) || 0;
      const acumulado = converter(anterior);
      const qtd = +(acumulado - convertido).toFixed(4);
      convertido = acumulado;
      return { ...d, qtd };
    });
  }
}

function plMigrarAnexos(planos) {
  const vivas = new Set(plAtividades().map(a => a.chave)), mapa = PL._migra;
  if (!mapa || !mapa.size) return;
  planos.forEach(p => {
    if (!(p.itens || []).some(i => !vivas.has(i.chave) && mapa.has(i.chave))) return;
    const troca = PL._migraEmp || new Map();
    p.itens = p.itens.flatMap(i => {
      if (vivas.has(i.chave) || !mapa.has(i.chave)) return [i];
      const tr = troca.get(i.chave);
      if (tr) {   // saldo transferido: quem executa passa a ser a empresa que recebeu
        const tem = e => String(e || '').split(/\s*\/\s*/).filter(Boolean);
        const sub = e => [...new Set(tem(e).map(x => x === tr.de ? tr.para : x))].join(' / ');
        i = { ...i, empresa: i.empresa ? sub(i.empresa) : tr.para, quem: i.quem && i.quem === i.empresa ? sub(i.quem) : i.quem,
          divisao: Array.isArray(i.divisao) ? i.divisao.map(d => d.empresa === tr.de ? { ...d, empresa: tr.para } : d) : i.divisao };
        if (Array.isArray(p.empresas) && p.empresas.length && p.empresas.includes(tr.de) && !p.empresas.includes(tr.para)) p.empresas = [...p.empresas, tr.para];
      }
      const destinos = mapa.get(i.chave).map(plAtivPorChave).filter(Boolean);
      const f = Number(i.qtd_contrato) > 0 ? Math.min(1, Math.max(0, Number(i.qtd) / Number(i.qtd_contrato))) : 1;
      return destinos.map(a => {
        if (plUnidadePercentual(i.unidade) && !plUnidadePercentual(a.unidade)) {
          const item = { ...i, chave: a.chave, atividade: a.nome, unidade: a.unidade, qtd_contrato: a.qtd };
          plConverterItemPercentual(item, a);
          return item;
        }
        // mesma unidade e um destino só (linha do galpão → atividade do catálogo, atividade de uma empresa → atividade das empresas):
        // a quantidade planejada, a meta e a empresa escolhida (Who) não mudam
        if (destinos.length === 1 && plUnidadeCatalogo(i.unidade) === plUnidadeCatalogo(a.unidade))
          return { ...i, chave: a.chave, atividade: a.nome, unidade: a.unidade, qtd_contrato: a.qtd, qtd: Math.min(Number(i.qtd) || 0, a.qtd || Number(i.qtd) || 0), empresa: i.empresa || a.empresas.join(' / ') };
        return ({ ...i, chave: a.chave, atividade: a.nome, unidade: a.unidade, qtd_contrato: a.qtd,
        qtd: plInteiro(a.unidade) ? Math.max(1, Math.round(a.qtd * f)) : +(a.qtd * f).toFixed(1), meta_dia: null, empresa: i.empresa || a.empresas.join(' / '), o_que: `Executar ${a.nome}` });
      });
    });
    // duas atividades antigas (EJ e CMM) que viraram a mesma atividade do plano: um item só, com a divisão por empresa
    const porChave = new Map();
    p.itens = p.itens.filter(i => {
      const j = porChave.get(i.chave);
      if (!j) { porChave.set(i.chave, i); return true; }
      const div = (Array.isArray(j.divisao) && j.divisao.length ? j.divisao : [{ empresa: j.empresa, qtd: Number(j.qtd) || 0, valor: 0, como: j.como || '', inicio: j.inicio, fim: j.fim }]);
      div.push({ empresa: i.empresa, qtd: Number(i.qtd) || 0, valor: 0, como: i.como || '', inicio: i.inicio, fim: i.fim });
      j.divisao = div.filter(d => d.empresa);
      j.qtd = +((Number(j.qtd) || 0) + (Number(i.qtd) || 0)).toFixed(4);
      j.peso = (Number(j.peso) || 1) + (Number(i.peso) || 1);
      if (j.meta_dia || i.meta_dia) j.meta_dia = +((Number(j.meta_dia) || 0) + (Number(i.meta_dia) || 0)).toFixed(4);
      j.empresa = [...new Set([j.empresa, i.empresa].flatMap(e => String(e || '').split(/\s*\/\s*/)).filter(Boolean))].join(' / ');
      if (i.inicio && (!j.inicio || i.inicio < j.inicio)) j.inicio = i.inicio;
      if (i.fim && (!j.fim || i.fim > j.fim)) j.fim = i.fim;
      if (j.divisao.length < 2) delete j.divisao;
      return false;
    });
  });
}
const plPlano = id => (PL.dados?.planos || []).find(p => p.id === id);


// ---------------------------------------------------------------- sugestão a partir do cronograma
// Para um período [ini, fim]: o que o cronograma previa × o que foi realizado, quanto precisa ser realizado e quem executa.
function plRealAte(a, ate) {
  if (!a._serie) a._serie = plSerieReal(a);
  let t = 0;
  a._serie.forEach(([d, v]) => { if (d <= ate) t += v; });
  return t;
}
// Ritmo real da atividade: média por dia útil lançada na SEMANA ANTERIOR ao período (5 dias úteis imediatamente antes do início, só o que já
// foi lançado, ou seja, até a data de referência). Sem produção nessa semana, vale o ritmo dos últimos 5 dias úteis até a referência.
function plRitmoJanela(a, fimJanela) {
  const dias = [];
  for (let d = fimJanela, n = 0; dias.length < 5 && n < 40; d = add(d, -1), n++) if (diaUtil(d)) dias.push(d);
  if (!dias.length) return { v: 0, de: null, ate: null };
  if (!a._serie) a._serie = plSerieReal(a);
  const conj = new Set(dias);
  let t = 0;
  a._serie.forEach(([d, v]) => { if (conj.has(d)) t += v; });
  return { v: t / dias.length, de: dias[dias.length - 1], ate: dias[0] };
}
function plRitmoSugestao(a, ini, base) {
  const fimJ = minD(add(ini, -1), base);
  let j = plRitmoJanela(a, fimJ), origem = 'semana anterior';
  if (!(j.v > 0) && fimJ < base) { j = plRitmoJanela(a, base); origem = 'últimos 5 dias úteis até a referência'; }
  return { ...j, origem: j.v > 0 ? origem : 'sem produção na semana anterior' };
}
function plSugestao(a, ini, fim) {
  const base = plBase(), it = a.it, qtd = a.qtd, veI = add(ini, -1);
  const prevRef = prevCliente(it, base), P0 = prevCliente(it, veI), P1 = prevCliente(it, fim);
  const Rb = plRealAte(a, base), R0 = plRealAte(a, minD(veI, base));
  // Só o que está DENTRO do período: do início ao fim escolhidos (limitado à data de referência); o acumulado da obra fica só para o cálculo do saldo
  const fimPer = minD(fim, base), Rper = ini > base ? 0 : Math.max(0, plRealAte(a, fimPer) - R0);
  const prevPerRef = ini > base ? 0 : Math.max(0, prevCliente(it, fimPer) - P0);
  const precisa = Math.max(0, Math.min(qtd - Rb, P1 - Rb));
  const diasRest = fim > base ? contarDiasUteis(maxD(base, veI), fim) : 0;
  const rit = plRitmoSugestao(a, ini, base), porDia = diasRest > 0 ? precisa / diasRest : null;
  const fator = porDia > 1e-9 ? rit.v / porDia : null;   // ritmo real ÷ ritmo necessário (≥ 100% = o ritmo atual cobre o saldo)
  return { base, prevRef, P0, P1, Rb, R0, qtd, precisa, desvio: Rb - prevRef, atraso: Math.max(0, P0 - R0),
    previstoPeriodo: Math.max(0, P1 - P0), realPeriodo: Rper, prevPerRef, desvioPer: Rper - prevPerRef, metaPeriodo: Math.max(0, Math.min(qtd - R0, P1 - R0)),
    diasRest, porDia, concluida: Rb >= qtd - 1e-9,
    ritmo: rit.v, ritmoOrigem: rit.origem, ritmoDe: rit.de, ritmoAte: rit.ate, fator,
    reforcoPct: porDia > 1e-9 ? (rit.v > 0 ? Math.max(0, porDia / rit.v - 1) : Infinity) : 0,   // quanto o ritmo precisa subir
    diasExtra: precisa > 1e-9 && rit.v > 0 && diasRest > 0 ? Math.max(0, Math.ceil(precisa / rit.v - 1e-9) - diasRest) : null };   // dias úteis a mais no ritmo atual
}
function plSugPeriodo() {
  const g = PL.sug, b = plBase();
  if (g.preset !== 'livre' || !g.ini || !g.fim) {
    const seg = plSegunda(b);
    const ult = (() => { const [y, m] = b.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); })();
    const mapa = { semana: [seg, add(seg, 4)], prox: [add(seg, 7), add(seg, 11)], duas: [seg, add(seg, 11)], mes: [seg, ult >= seg ? ult : add(seg, 4)] };
    [g.ini, g.fim] = mapa[g.preset] || mapa.semana;
  }
  return [g.ini, g.fim];
}
function plSugLinhas(ini, fim) {
  const g = PL.sug;
  return plAtividadesDe(g.emp ? [g.emp] : []).map(a => ({ a, s: plSugestao(a, ini, fim) }))
    .filter(({ a, s }) => (g.concl || !s.concluida) && (!a.ini || a.ini <= fim) && (s.concluida ? (a.prazo || fim) >= ini : true))
    .sort((x, y) => (y.s.precisa > 1e-9) - (x.s.precisa > 1e-9) || (x.s.desvio / (x.a.qtd || 1)) - (y.s.desvio / (y.a.qtd || 1)) || x.a.frente.localeCompare(y.a.frente));
}
const plQuem = a => a.empresas.join(' / ') || a.it.responsavel || 'Sem empresa definida';
// Mini-curva do saldo: previsto no cronograma (cinza tracejado), realizado (cheio), rumo necessário (amarelo pontilhado) e ritmo real mantido (cor do semáforo).
function plSugSpark(a, s, ini, fim) {
  const dias = plDias(ini, fim), n = dias.length, W = 96, H = 28;
  if (n < 2) return '';
  // tudo medido a partir do início do período (zero no 1º dia): só o que acontece dentro do período
  const q = Math.max(s.metaPeriodo, s.previstoPeriodo, s.realPeriodo, 1e-9);
  const y = v => (H - 2 - Math.min(1, Math.max(0, v / q)) * (H - 4)).toFixed(1), x = i => ((i / (n - 1)) * W).toFixed(1);
  const iB = dias.filter(d => d <= s.base).length - 1;
  const prev = dias.map((d, i) => `${x(i)},${y(Math.max(0, prevCliente(a.it, d) - s.P0))}`);
  const real = dias.filter(d => d <= s.base).map((d, i) => `${x(i)},${y(Math.max(0, plRealAte(a, d) - s.R0))}`);
  const p0 = iB >= 0 ? s.realPeriodo : 0;
  const rumo = [], rit = [];
  dias.forEach((d, i) => {
    if (i < Math.max(iB, 0)) return;
    const k = i - Math.max(iB, 0), rest = Math.max(1, n - 1 - Math.max(iB, 0));
    rumo.push(`${x(i)},${y(p0 + (s.metaPeriodo - p0) * k / rest)}`);
    rit.push(`${x(i)},${y(Math.min(q, p0 + s.ritmo * k))}`);
  });
  const c = s.fator == null ? 'fg3' : s.fator >= 1 ? 'verde' : s.fator >= .8 ? 'amarelo' : 'vermelho';
  const linha = (pts, est, extra = '') => (pts.length > 1 ? `<polyline points="${pts.join(' ')}" fill="none" style="${est}" ${extra}/>` : '');
  return `<svg class="pl-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"><title>cinza = cronograma · verde = realizado · amarelo pontilhado = rumo necessário · ${s.fator == null ? 'cor' : 'linha colorida'} = ritmo real mantido</title>
    ${linha(prev, 'stroke:var(--fg3)', 'stroke-width="1" stroke-dasharray="3 2" opacity=".7"')}${linha(real, 'stroke:var(--verde)', 'stroke-width="2.4" stroke-linecap="round"')}
    ${linha(rumo, 'stroke:var(--amarelo)', 'stroke-width="1.8" stroke-dasharray="1.5 3" stroke-linecap="round"')}${linha(rit, `stroke:var(--${c})`, 'stroke-width="1.6" opacity=".9"')}</svg>`;
}
function plSugRitmoCelulas(a, s, ini, fim) {
  const un = a.unidade, temAcao = s.precisa > 1e-9, f = s.fator;
  const cls = !temAcao ? '' : f == null ? '' : f >= 1 ? 'f-verde' : f >= .8 ? 'f-amarelo' : 'f-vermelho';
  const orig = `${s.ritmoOrigem}${s.ritmoDe ? ' (' + fd(s.ritmoDe) + ' a ' + fd(s.ritmoAte) + ')' : ''}`;
  const reforco = !temAcao ? '—' : s.porDia == null ? '<span class="valor-neg">prazo vencido</span>'
    : s.ritmo <= 0 ? '<span class="valor-neg">sem produção na semana anterior</span>'
    : s.reforcoPct <= 1e-9 ? '<span class="valor-pos">ritmo atual cobre</span>'
    : `<b>+${nf(s.reforcoPct * 100, 0)}%</b> no ritmo${s.diasExtra ? `<div class="nota">ou +${s.diasExtra} dia(s) útil(eis) no ritmo atual</div>` : ''}`;
  return `<td class="n" title="${esc('Média por dia útil — ' + orig)}">${s.ritmo > 0 ? plFmtTaxa(s.ritmo) + ' ' + esc(un) + '/dia' : '<span class="nota">—</span>'}<div class="nota">${esc(s.ritmoOrigem)}</div></td>
    <td class="n">${temAcao && f != null ? `<span class="farol ${cls}">${nf(f * 100, 0)}%</span>` : '—'}</td><td class="n">${reforco}</td><td>${temAcao ? plSugSpark(a, s, ini, fim) : ''}</td>`;
}
function plSugLinhaHtml({ a, s }, g) {
  const un = a.unidade, marca = g.sel.has(a.chave), temAcao = s.precisa > 1e-9;
  const st = s.concluida ? 'CONCLUÍDO' : a.status;
  return `<tr class="${marca ? 'marcada' : ''}"><td><input type="checkbox" data-pl-sug-marca="${esc(a.chave)}" ${marca ? 'checked' : ''} ${temAcao ? '' : 'disabled title="Nada a realizar neste período"'}></td>
    <td><b>${esc(a.nome)}</b><div class="nota">${esc(cap(a.frente))}${a.itemDesc ? ` · ${esc(String(a.itemDesc).slice(0, 80))}` : ''} · cronograma ${fd(a.ini)} a ${fd(a.prazo)}</div>${plExcessoHtml(a)}</td><td>${esc(plQuem(a))}</td>
    <td class="n">${plFmt(a.qtd, un)} ${esc(un)}</td><td class="n">${plFmt(s.prevPerRef, un)}</td><td class="n"><button class="btn-link pl-audit-val" data-pl-audit="${esc(a.chave)}" data-ini="${g.ini}" data-fim="${g.fim}" data-emp="${esc(PL.sug.emp || '')}" title="Ver de onde vem este número">${plFmt(s.realPeriodo, un)}</button></td>
    <td class="n ${s.desvioPer < -1e-9 ? 'valor-neg' : ''}">${s.desvioPer > 0 ? '+' : ''}${plFmt(s.desvioPer, un)}</td><td class="n">${plFmt(s.previstoPeriodo, un)}</td>
    <td class="n pl-precisa ${temAcao ? '' : 'ok'}" title="Saldo para cumprir o cronograma até ${fdA(PL.sug.fim)}: previsto acumulado ${plFmt(s.P1, un)} − realizado acumulado na obra ${plFmt(s.Rb, un)}${s.atraso > 1e-9 ? ' (inclui atraso anterior ao período: ' + plFmt(s.atraso, un) + ')' : ''}">${temAcao ? `<b>${plFmt(s.precisa, un)}</b> ${esc(un)}${s.atraso > 1e-9 ? `<div class="nota">inclui ${plFmt(s.atraso, un)} de atraso anterior</div>` : ''}` : '—'}</td>
    <td class="n">${s.porDia != null && temAcao ? plFmtTaxa(s.porDia) + ' ' + esc(un) + '/dia' : temAcao ? '<span class="valor-neg">prazo do período vencido</span>' : '—'}</td>
    ${plSugRitmoCelulas(a, s, g.ini, g.fim)}<td>${plFarol(st)}</td></tr>`;
}
function plSugCurva(linhas, ini, fim) {
  const itens = linhas.map(l => l.a), dias = plDias(ini, fim), base = plBase();
  const pesoTot = soma0(itens, a => a.it.peso || 1) || 1;
  const pct = (fn, d) => soma0(itens, a => (a.it.peso || 1) * Math.min(1, fn(a, d) / (a.qtd || 1))) / pesoTot * 100;
  // curvas medidas só dentro do período: zero no dia anterior ao início, % do contrato de cada atividade
  const veI = add(ini, -1);
  const prev = dias.map(d => pct((a, x) => Math.max(0, prevCliente(a.it, x) - prevCliente(a.it, veI)), d));
  const real = dias.map(d => (d <= base ? pct((a, x) => Math.max(0, plRealAte(a, x) - plRealAte(a, minD(veI, base))), d) : null));
  const iB = dias.filter(d => d <= base).length - 1, rB = iB >= 0 ? real[iB] : 0, pF = prev[prev.length - 1];
  const alvo = linhas.length ? soma0(linhas, l => (l.a.it.peso || 1) * Math.min(1, l.s.metaPeriodo / (l.a.qtd || 1))) / pesoTot * 100 : pF;   // previsto no período + atraso anterior
  const meta = dias.map((d, i) => (i < iB ? null : iB < 0 ? (i === dias.length - 1 ? alvo : null) : i === iB ? rB : rB + (alvo - rB) * (i - iB) / Math.max(1, dias.length - 1 - iB)));
  const n = v => (v == null ? null : +v.toFixed(1));
  trocarGrafico('gSugCurva', {
    type: 'line',
    data: { labels: dias.map(fd), datasets: [
      { label: 'Previsto no cronograma', data: prev.map(n), borderColor: cor('--acento'), backgroundColor: cor('--acento'), borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: .2 },
      { label: 'Realizado', data: real.map(n), borderColor: cor('--verde'), backgroundColor: cor('--verde'), borderWidth: 3, pointRadius: 2, tension: .2 },
      { label: 'Precisa realizar (rumo ao previsto)', data: meta.map(n), borderColor: cor('--amarelo'), backgroundColor: cor('--amarelo'), borderDash: [2, 3], borderWidth: 2, pointRadius: 0, tension: 0 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: true, labels: { color: cor('--fg2'), usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${x.raw == null ? '—' : nf(x.raw, 1) + '%'}` } } },
      scales: eixos({ max: 100, ticks: { color: cor('--fg2'), callback: v => v + '%' } }, { ticks: { color: cor('--fg2'), maxTicksLimit: 14 } }) },
  });
  return { prevRef: iB >= 0 ? prev[iB] : 0, realRef: rB, prevFim: pF, alvo };
}
function renderSugestao(box) {
  PL._atv = null;
  const g = PL.sug, [ini, fim] = plSugPeriodo();
  g.ini = ini; g.fim = fim;
  const linhas = plSugLinhas(ini, fim);
  if (!g.sel) g.sel = new Set(linhas.filter(l => l.s.precisa > 1e-9).map(l => l.a.chave));
  [...g.sel].forEach(k => { if (!linhas.some(l => l.a.chave === k)) g.sel.delete(k); });
  const base = plBase(), acao = linhas.filter(l => l.s.precisa > 1e-9), atras = linhas.filter(l => !l.s.concluida && l.a.status === 'ATRASADO');
  const quems = new Set(); acao.forEach(l => (l.a.empresas.length ? l.a.empresas : [plQuem(l.a)]).forEach(e => quems.add(e)));
  const presets = [['semana', 'Semana da referência'], ['prox', 'Próxima semana'], ['duas', 'Esta + próxima'], ['mes', 'Até o fim do mês'], ['livre', 'Escolher datas']];
  let h = plRascunhoBanner() + `<div class="pl-topo"><div><h2 class="pl-titulo">Sugestão de planejamento</h2><p class="nota">Montada sozinha a partir do cronograma: o que estava previsto, o que já foi realizado, o que precisa ser realizado no período e quem executa. Confira, marque o que entra e crie o planejamento 5W2H.</p></div>
    <button class="btn primario" data-pl-sug-criar ${g.sel.size ? '' : 'disabled'}>Criar planejamento com ${g.sel.size} selecionada(s)</button></div>
    <div class="bloco pl-sug-per"><div class="acoes"><b>Período</b><div class="seg" id="plSugPreset">${presets.map(([k, r]) => `<button data-pl-sug-preset="${k}" class="${g.preset === k ? 'ativa' : ''}">${r}</button>`).join('')}</div>
      <label class="rot-sel">de <input type="date" data-pl-sug-data="ini" value="${ini}"></label><label class="rot-sel">até <input type="date" data-pl-sug-data="fim" value="${fim}"></label>
      <label class="rot-sel" title="Só as atividades, quantidades e o realizado da empresa escolhida">Empresa executora <select data-pl-sug-emp><option value="">Todas as empresas</option>${plEmpresasExecutoras().map(n => `<option ${n === g.emp ? 'selected' : ''} value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label>
      <span class="nota">${plDias(ini, fim).length} dias úteis · realizado até ${fdA(base)} (data de referência)</span></div></div>`;
  if (!linhas.length) {
    box.innerHTML = h + '<div class="bloco pl-vazio"><h3>Nada previsto para este período</h3><p>Nenhuma atividade do cronograma cai nestas datas. Escolha outro período.</p></div>';
    return;
  }
  h += `<div class="tiles" id="plSugTiles"></div>
    <div class="bloco"><div class="bloco-cab"><h2>Cronograma: previsto × realizado × o que precisa realizar</h2><span class="nota">Curva ponderada pelo peso das atividades listadas, só dentro do período: começa em zero no primeiro dia e soma apenas o que foi previsto e realizado a partir dele.</span></div><div class="grafico pl-grafico"><canvas id="gSugCurva"></canvas></div></div>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>O que fazer e quem faz</h2><div class="acoes">
    <div class="seg" id="plSugGrupo"><button data-pl-sug-grupo="atividade" class="${g.grupo === 'atividade' ? 'ativa' : ''}">Por atividade</button><button data-pl-sug-grupo="quem" class="${g.grupo === 'quem' ? 'ativa' : ''}">Por quem executa</button></div>
    <label class="check"><input type="checkbox" data-pl-sug-concl ${g.concl ? 'checked' : ''}> mostrar concluídas</label>
    <button class="btn" data-pl-sug-todas>Marcar as que precisam</button><button class="btn" data-pl-sug-nenhuma>Limpar</button></div></div>
    <p class="nota"><b>Realizado no período</b> = só a produção lançada de ${fdA(ini)} a ${fdA(minD(fim, base))} (início e fim do período escolhido); o que foi feito antes não entra. <b>Previsto no período</b> = o que o cronograma pedia dentro dessas mesmas datas. <b>Precisa realizar</b> = quanto o cronograma prevê acumulado até ${fdA(fim)} menos o que já foi realizado (nunca mais que o saldo do contrato); inclui o atraso acumulado. <b>Taxa necessária</b> = precisa realizar ÷ dias úteis que restam no período. <b>Ritmo real</b> = média por dia útil lançada na semana anterior ao período (sem produção nela, os últimos 5 dias úteis até a referência). <b>Ritmo ÷ necessário</b> mostra se o ritmo atual fecha o saldo; <b>Reforço</b> = quanto o ritmo precisa subir (ou quantos dias úteis a mais seriam necessários no ritmo atual).</p>
    <div class="tabela-rolagem"><table class="pl-tab pl-sug"><thead><tr><th></th><th>Atividade</th><th>Quem</th><th class="n">Contrato</th><th class="n" title="Previsto no cronograma entre ${fd(ini)} e ${fd(minD(fim, base))}">Previsto no período até ${fd(minD(fim, base))}</th><th class="n" title="Produção lançada de ${fd(ini)} a ${fd(minD(fim, base))} — só dentro do período">Realizado no período</th><th class="n">Desvio no período</th><th class="n" title="Previsto no cronograma entre ${fd(ini)} e ${fd(fim)}">Previsto no período todo</th><th class="n">Precisa realizar</th><th class="n" title="Precisa realizar ÷ dias úteis que restam no período">Taxa necessária</th><th class="n" title="Média por dia útil lançada na semana anterior ao período">Ritmo real (sem. anterior)</th><th class="n" title="Ritmo real ÷ taxa necessária: verde ≥ 100%, amarelo 80–100%, vermelho < 80%">Ritmo ÷ necessário</th><th class="n">Reforço necessário</th><th>Curva do saldo</th><th>Situação</th></tr></thead><tbody>`;
  if (g.grupo === 'quem') {
    const grupos = new Map();
    linhas.forEach(l => { const k = plQuem(l.a); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(l); });
    [...grupos.entries()].sort((x, y) => y[1].filter(l => l.s.precisa > 1e-9).length - x[1].filter(l => l.s.precisa > 1e-9).length).forEach(([k, ls]) => {
      const n = ls.filter(l => l.s.precisa > 1e-9).length, at = ls.filter(l => !l.s.concluida && l.a.status === 'ATRASADO').length;
      h += `<tr class="pl-grp"><td colspan="15"><b>${esc(k)}</b> · ${ls.length} atividade(s) · ${n} com algo a realizar${at ? ` · <span class="valor-neg">${at} atrasada(s)</span>` : ''}</td></tr>` + ls.map(l => plSugLinhaHtml(l, g)).join('');
    });
  } else h += linhas.map(l => plSugLinhaHtml(l, g)).join('');
  h += '</tbody></table></div></div>';
  box.innerHTML = h;
  const r = plSugCurva(linhas, ini, fim), dev = r.realRef - r.prevRef;
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  $('#plSugTiles').innerHTML = tile('Previsto no período até a referência', nf(r.prevRef, 1) + '%', `do contrato, entre ${fd(ini)} e ${fd(minD(fim, base))}`, 'var(--prev, var(--fg3))')
    + tile('Realizado no período', nf(r.realRef, 1) + '%', `só ${fd(ini)} a ${fd(minD(fim, base))} · desvio ${dev >= 0 ? '+' : ''}${nf(dev, 1)} p.p.`, dev < -5 ? 'var(--vermelho)' : dev < -1 ? 'var(--amarelo)' : 'var(--verde)')
    + tile('Previsto no período todo', nf(r.prevFim, 1) + '%', `faltam ${nf(Math.max(0, r.alvo - r.realRef), 1)} p.p. para a meta do período (com atraso anterior)`, 'var(--acento)')
    + tile('Com algo a realizar', `${acao.length}/${linhas.length}`, `${atras.length} atrasada(s)`, atras.length ? 'var(--vermelho)' : 'var(--verde)')
    + tile('Ritmo cobre o saldo', `${acao.filter(l => l.s.fator != null && l.s.fator >= 1).length}/${acao.length}`, `${acao.filter(l => l.s.fator != null && l.s.fator < .8).length} abaixo de 80% do necessário`, acao.some(l => l.s.fator != null && l.s.fator < .8) ? 'var(--vermelho)' : 'var(--verde)')
    + tile('Quem executa', String(quems.size), [...quems].join(' · ') || 'nenhuma empresa definida', 'var(--ga, var(--acento))');
}
function plCriarDaSugestao() {
  const g = PL.sug, [ini, fim] = plSugPeriodo();
  const w = { id: '', passo: 3, nome: `Planejamento ${fdA(ini)} a ${fdA(fim)}`, inicio: ini, fim, responsavel: '',
    objetivo: `Recuperar o atraso e cumprir o previsto no cronograma até ${fdA(fim)}.`, status: 'ativo', empresas: g.emp ? [g.emp] : [], sel: new Map(), busca: '', frente: '' };
  PL.wiz = w;
  plAtividadesDe(w.empresas).filter(a => g.sel.has(a.chave)).forEach(a => w.sel.set(a.chave, plItemPadrao(a, w)));
  if (!w.sel.size) { PL.wiz = null; return toast('Marque ao menos uma atividade.', true); }
  plWizRender();
}

// ---------------------------------------------------------------- tela principal
async function renderPlanejamento() {
  const box = $('#planoNovo');
  if (!box) return;
  if (!PL._rascTentado) { PL._rascTentado = true; const r = plRascunhoLer(); if (r && Date.now() - r.ts < 6 * 3600 * 1000) setTimeout(() => plRascunhoRetomar(true), 200); }   // reabriu a página no meio da edição: retoma o rascunho
  const subsPl = subsVisiveis('plan', [['sug', 'Sugestão do cronograma'], ['planos', 'Planos 5W2H'], ['qual', 'Qualidade dos dados'], ['fluxo', 'Fluxo da obra']]);
  if (!subsPl.some(([k]) => k === PL.sub)) PL.sub = subsPl[0][0];   // sub-aba ocultada pelo administrador: abre a primeira visível
  $('#segPlanSub').innerHTML = subsPl
    .map(([k, r]) => `<button data-pl-sub="${k}" class="${k === PL.sub ? 'ativa' : ''}">${r}</button>`).join('');
  box.hidden = false;
  if (PL.sub === 'sug') { await plCarregar(); return renderSugestao(box); }
  if (PL.sub === 'qual') return renderQualidadeDados(box);
  if (PL.sub === 'fluxo') return renderFluxoObra(box);
  if (!PL.dados) { box.innerHTML = '<p class="vazio">Carregando planejamentos…</p>'; await plCarregar(); }
  PL._atv = null;
  const planos = PL.dados.planos.slice().sort((a, b) => (b.inicio || '').localeCompare(a.inicio || ''));
  if (PL.sel && !plPlano(PL.sel)) PL.sel = null;
  if (!PL.sel && planos.length) PL.sel = planos[0].id;
  let h = plRascunhoBanner() + `<div class="pl-topo"><div><h2 class="pl-titulo">Planejamento 5W2H</h2><p class="nota">Escolha o período, as atividades e preencha o 5W2H: o painel mostra a curva S planejado × realizado, o que falta, a divisão por dia, o Gantt e a linha do tempo.</p></div>
    <button class="btn primario" data-pl-novo>+ Novo planejamento</button></div>`;
  if (!planos.length) {
    h += `<div class="bloco pl-vazio"><h3>Nenhum planejamento ainda</h3><p>Crie o primeiro: período da execução, atividades a executar e o 5W2H de cada uma.</p><button class="btn primario" data-pl-novo>+ Novo planejamento</button></div>`;
    box.innerHTML = h;
    return;
  }
  h += '<div class="pl-cartoes">' + planos.map(p => {
    if (p.status === 'rascunho' || !p.inicio || !p.fim || !Array.isArray(p.itens)) return `<button class="pl-cartao ${p.id === PL.sel ? 'sel' : ''}" data-pl-abrir="${esc(p.id)}"><div class="pl-cartao-topo"><b>${esc(p.nome)}</b><span class="farol f-pendente">RASCUNHO</span></div><div class="nota">${p.inicio ? fdA(p.inicio) : '—'} a ${p.fim ? fdA(p.fim) : '—'} · ${(p.itens || []).length} atividade(s)</div><div class="nota">Não entra nos painéis até ser publicado.</div></button>`;
    const c = plCalc(p), st = plStatusPlano(c);
    return `<button class="pl-cartao ${p.id === PL.sel ? 'sel' : ''}" data-pl-abrir="${esc(p.id)}">
      <div class="pl-cartao-topo"><b>${esc(p.nome)}</b>${plFarol(st)}</div>
      <div class="nota">${fdA(p.inicio)} a ${fdA(p.fim)} · ${p.itens.length} atividade(s)${p.status && p.status !== 'ativo' ? ' · ' + esc(p.status) : ''}</div>
      <div class="pl-mini"><span style="width:${Math.min(100, c.pctPlan)}%" class="plan"></span><span style="width:${Math.min(100, c.pctReal)}%" class="real"></span></div>
      <div class="nota">planejado ${nf(c.pctPlan, 0)}% · realizado ${nf(c.pctReal, 0)}%</div></button>`;
  }).join('') + '</div>';
  h += '<div id="plPainel"></div>';
  box.innerHTML = h;
  plRenderPainel();
}

function plRenderPainel() {
  const pl = plPlano(PL.sel), box = $('#plPainel');
  if (!pl || !box) return;
  if (pl.status === 'rascunho' || !pl.inicio || !pl.fim || !Array.isArray(pl.itens)) {
    box.innerHTML = `<div class="bloco pl-cab"><div><h3>${esc(pl.nome)} <span class="farol f-pendente">RASCUNHO</span></h3><p class="nota">${pl.inicio ? fdA(pl.inicio) : '—'} a ${pl.fim ? fdA(pl.fim) : '—'} · ${(pl.itens || []).length} atividade(s)${pl.atualizado_em ? ' · salvo em ' + new Date(pl.atualizado_em).toLocaleString('pt-BR') : ''}${pl.atualizado_por ? ' por ' + esc(pl.atualizado_por) : ''}</p>
      <p class="nota">Planejamento ainda em preparo: não aparece no Painel nem na Projeção e não calcula curva S. Continue a edição e publique quando estiver pronto.</p></div>
      <div class="acoes"><button class="btn primario" data-pl-editar>Continuar editando</button><button class="btn perigo" data-pl-excluir>Excluir</button></div></div>`;
    return;
  }
  const vis = plVistaDoPlano(pl), c = vis.c, st = plStatusPlano(c), emps = plEmpresasDoPlano(pl);
  PL._vistaEmp = vis.emp || '';   // auditoria do realizado do plano aberto: só a empresa escolhida
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const dRest = c.diasRest;
  const selEmp = emps.length > 1 && !window.USUARIO_RESTRITO ? `<label class="rot-sel pl-emp-sel" title="Só as atividades em que a empresa está no Who, com a parte e o realizado dela">Empresa <select id="plEmpPl"><option value="">Todas as empresas</option>${emps.map(e => `<option value="${esc(e)}" ${e === vis.emp ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>` : '';
  let h = `<div class="bloco pl-cab"><div><h3>${esc(pl.nome)} ${plFarol(st)}</h3>
      <p class="nota">${fdA(pl.inicio)} a ${fdA(pl.fim)} · ${plDias(pl.inicio, pl.fim).length} dias úteis · ${pl.itens.length} atividade(s) · empresa executora: <b>${esc(emps.join(' / ') || 'todas as empresas')}</b>${pl.responsavel ? ' · responsável: ' + esc(pl.responsavel) : ''} · realizado só dentro do período (${fdA(pl.inicio)} a ${fdA(minD(pl.fim, c.baseRef))})</p>
      ${pl.objetivo ? `<p class="pl-objetivo">${esc(pl.objetivo)}</p>` : ''}
      ${selEmp || vis.emp ? `<div class="barra-acoes">${selEmp}${vis.emp ? `<span class="nota">plano e realizado só da <b>${esc(vis.emp)}</b> · ${c.itens.length} de ${pl.itens.length} atividade(s)</span>` : ''}</div>` : ''}</div>
    <div class="acoes"><button class="btn" data-pl-editar>Editar planejamento</button><details class="pl-doc-menu"><summary class="btn primario">Baixar planejamento ▾</summary><div class="pl-doc-opcoes"><button type="button" class="btn" data-pl-doc="gestao">Cronograma e equipes — gestão</button><button type="button" class="btn" data-pl-doc="cliente">Cronograma e equipes — cliente</button></div></details>${typeof reRedmineVisivel === 'function' && reRedmineVisivel() ? '<details class="pl-doc-menu"><summary class="btn" title="Envia o documento do planejamento em PDF anexo por e-mail">Enviar por e-mail ▾</summary><div class="pl-doc-opcoes"><button type="button" class="btn" data-pl-email="gestao">Cronograma e equipes — gestão</button><button type="button" class="btn" data-pl-email="cliente">Cronograma e equipes — cliente</button></div></details>' : ''}<button class="btn" data-pl-csv>Exportar CSV</button>
      <button class="btn" data-pl-status="${pl.status === 'concluido' ? 'ativo' : 'concluido'}">${pl.status === 'concluido' ? 'Reabrir' : 'Marcar concluído'}</button>
      <button class="btn perigo" data-pl-excluir>Excluir</button></div></div>`;
  h += '<div class="tiles">' +
    tile('Planejado até hoje', nf(c.pctPlan, 1) + '%', 'curva S do plano', 'var(--prev, var(--fg3))') +
    tile('Realizado no período', nf(c.pctReal, 1) + '%', `desvio ${c.desvio >= 0 ? '+' : ''}${nf(c.desvio, 1)} p.p.`, c.desvio < -5 ? 'var(--vermelho)' : c.desvio < -1 ? 'var(--amarelo)' : 'var(--verde)') +
    tile('Falta', nf(c.falta, 1) + '%', dRest ? `${nf(c.falta / dRest, 1)} p.p. por dia útil (${dRest} dias úteis)` : 'prazo do plano encerrado', 'var(--acento)') +
    tile('Ritmo atual', nf(c.ritmo, 1) + ' p.p./dia', c.terminaEm ? `no ritmo, termina em ${fdA(c.terminaEm)}` : c.pctReal >= 100 ? 'plano concluído' : c.ritmo > 0 ? 'ritmo baixo demais para fechar o plano' : 'sem lançamentos recentes para projetar', (c.terminaEm && c.terminaEm <= pl.fim) || c.pctReal >= 100 ? 'var(--verde)' : 'var(--vermelho)') +
    tile('Atividades', `${c.concl}/${c.itens.length}`, `${c.atrasadas} atrasada(s)`, c.atrasadas ? 'var(--vermelho)' : 'var(--verde)') + '</div>';
  h += `<div class="seg pl-abas" id="plAbas">${PL_ABAS.map(([k, r]) => `<button data-pl-vista="${k}" class="${k === PL.vista ? 'ativa' : ''}">${r}</button>`).join('')}</div><div id="plCorpo"></div>`;
  box.innerHTML = h;
  plRenderCorpo(vis.pl, c);
}
// Empresas do plano (Who de cada atividade) e a visão escolhida no plano aberto ("Empresa": só a parte e o realizado dela).
function plEmpresasDoPlano(pl) {
  if (Array.isArray(pl.empresas) && pl.empresas.length) return pl.empresas.slice();   // plano de empresas escolhidas
  return [...new Set((pl.itens || []).flatMap(it => plEmpresasDoItem(it, plAtivPorChave(it.chave))))].filter(Boolean);
}
function plVistaDoPlano(pl) {
  // usuário de empresa: sempre só a parte e o realizado da própria empresa
  const minha = window.USUARIO_RESTRITO ? plEmpresasDoPlano(pl).find(e => normEmp(e) === normEmp(window.USUARIO_RESTRITO)) : '';
  const emp = minha || (PL.empPl && plEmpresasDoPlano(pl).includes(PL.empPl) ? PL.empPl : '');
  const c = plCalc(pl, emp);
  return { pl: emp ? { ...pl, itens: c.itens.map(x => x.it) } : pl, c, emp };
}

function plRenderCorpo(pl, c) {
  const box = $('#plCorpo');
  if (!box) return;
  ({ resumo: plResumo, dia: plDiaADia, gantt: plGantt, linha: plLinha, w5: plW5, efetivo: plEfetivoVista, lib: plLiberacao })[PL.vista](pl, c, box);
  requestAnimationFrame(syncScrollTopo);
}

// ---------------------------------------------------------------- resumo: curva S + o que falta
function plResumo(pl, c, box) {
  const opts = pl.itens.map(i => `<option value="${esc(i.chave)}" ${PL.atv === i.chave ? 'selected' : ''}>${esc(i.atividade)} · ${esc(cap(i.frente))}</option>`).join('');
  let h = `<div class="bloco"><div class="bloco-cab"><h2>Curva S — planejado × realizado</h2>
    <label class="rot-sel">Atividade <select id="plAtv"><option value="">Todo o plano (ponderado)</option>${opts}</select></label></div>
    <div class="grafico pl-grafico"><canvas id="gPlanoCurva"></canvas></div>
    <p class="nota">Linha cheia = realizado; tracejada longa = planejado (divisão por dia na meta/dia de cada atividade); pontilhada = projeção no ritmo atual; cinza = ritmo necessário para fechar no prazo.</p></div>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>O que falta executar</h2><span class="nota">Necessário/dia = falta ÷ dias úteis até o fim da atividade. “Fecha em” usa a meta atual desde o início planejado e o ritmo atual (média dos últimos 5 dias úteis; sem lançamentos, a meta) a partir de hoje. Vermelho = passa do prazo.</span></div>
    <div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Atividade</th><th>Frente</th><th class="n">Plano</th><th class="n" title="Produção lançada dentro do período do plano">Realizado no período</th><th class="n">Falta</th><th class="n">Dias úteis</th>
      <th class="n">Meta/dia</th><th class="n">Necessário/dia</th><th class="n">Ritmo atual/dia</th><th class="n">Fecha em (meta)</th><th class="n">Fecha em (ritmo)</th><th class="pl-prog">Avanço</th><th>Situação</th></tr></thead><tbody>` +
    c.itens.map(x => `<tr data-pl-linha="${esc(x.it.chave)}"><td><b>${esc(x.it.atividade)}</b><div class="nota">${fd(x.it.inicio)} a ${fd(x.it.fim)}</div>${x.ativ ? plExcessoHtml(x.ativ) : ''}</td><td>${esc(cap(x.it.frente))}</td>
      <td class="n">${plFmt(x.it.qtd, x.it.unidade)} ${esc(x.it.unidade)}</td><td class="n"><button class="btn-link pl-audit-val" data-pl-audit="${esc(x.it.chave)}" data-ini="${pl.inicio}" data-fim="${pl.fim}" data-emp="${esc(plAuditEmps(x.it, x.ativ, PL._vistaEmp))}" title="Ver de onde vem este número">${plFmt(x.realAc, x.it.unidade)}</button></td><td class="n"><b>${plFmt(x.falta, x.it.unidade)}</b></td>
      <td class="n">${x.diasRest}</td><td class="n ${x.cabeNoPeriodo ? '' : 'valor-neg'}" title="${x.cabeNoPeriodo ? '' : 'A meta atual não fecha a quantidade do plano no período'}">${plFmtTaxa(x.meta)}</td><td class="n ${x.ritmoNec != null && x.ritmoAtual < x.ritmoNec ? 'valor-neg' : ''}">${x.ritmoNec == null ? '—' : plFmtTaxa(x.ritmoNec)}</td><td class="n">${plFmtTaxa(x.ritmoAtual)}</td>
      <td class="n ${x.terminaMeta && x.terminaMeta > x.it.fim ? 'valor-neg' : ''}">${x.terminaMeta ? fdA(x.terminaMeta) : '—'}</td><td class="n ${x.terminaRitmo && x.terminaRitmo > x.it.fim ? 'valor-neg' : ''}">${x.terminaRitmo ? fdA(x.terminaRitmo) : '—'}</td>
      <td class="pl-prog"><div class="pl-barra"><span class="plan" style="width:${nf(x.pctPlan * 100, 0)}%"></span><span class="real f-${PL_COR_STATUS[x.status] || 'pendente'}" style="width:${nf(x.pctReal * 100, 0)}%"></span></div>
        <div class="nota">${nf(x.pctReal * 100, 0)}% de ${nf(x.pctPlan * 100, 0)}% previsto</div></td><td>${plFarol(x.status)}</td></tr>`).join('') +
    '</tbody></table></div></div>';
  box.innerHTML = h;
  plDesenharCurva(pl, c);
}
function plDesenharCurva(pl, c, canvasId = 'gPlanoCurva', atv = PL.atv) {
  let planPct = c.planPct, realPct = c.realPct, proj = c.proj, nec = c.nec;
  if (atv) {
    const x = c.itens.find(i => i.it.chave === atv);
    if (x) {
      const pa = [], ra = [];
      let pAc = x.r0 || 0, rAc = x.r0 || 0;
      c.diasPlano.forEach(d => {
        pAc += x.mapaPlan.get(d) || 0; rAc += x.real.get(d) || 0;
        pa.push(Math.min(100, pAc / x.it.qtd * 100));
        ra.push(d <= c.base ? Math.min(100, rAc / x.it.qtd * 100) : null);
      });
      planPct = pa; realPct = ra;
      const iB = c.diasPlano.filter(d => d <= c.base).length - 1, rit = iB >= 0 ? (x.taxaProj / x.it.qtd) * 100 : 0;
      proj = c.diasPlano.map((d, i) => (i <= iB || iB < 0 ? null : Math.min(100, realPct[iB] + rit * (i - iB))));
      nec = c.diasPlano.map((d, i) => (i < iB ? null : i === iB ? realPct[iB] : Math.min(100, realPct[iB] + (100 - realPct[iB]) * (i - iB) / Math.max(1, c.diasPlano.length - 1 - iB))));
    }
  }
  const n = v => v == null ? null : +v.toFixed(1);
  trocarGrafico(canvasId, {
    type: 'line',
    data: { labels: c.diasPlano.map(fd), datasets: [
      { label: 'Planejado', data: planPct.map(n), borderColor: cor('--acento'), backgroundColor: cor('--acento'), borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: .25 },
      { label: 'Realizado', data: realPct.map(n), borderColor: cor('--verde'), backgroundColor: cor('--verde'), borderWidth: 3, pointRadius: 2, tension: .25 },
      { label: 'Projeção (ritmo atual)', data: proj.map(n), borderColor: cor('--amarelo'), backgroundColor: cor('--amarelo'), borderDash: [2, 3], borderWidth: 2, pointRadius: 0, tension: 0 },
      { label: 'Necessário para fechar no prazo', data: nec.map(n), borderColor: cor('--fg3'), backgroundColor: cor('--fg3'), borderDash: [1, 4], borderWidth: 1.5, pointRadius: 0, tension: 0 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: true, labels: { color: cor('--fg2'), usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${x.raw == null ? '—' : nf(x.raw, 1) + '%'}` } } },
      scales: eixos({ max: 100, ticks: { color: cor('--fg2'), callback: v => v + '%' } }, { ticks: { color: cor('--fg2'), maxTicksLimit: 14 } }) },
  });
}

// ---------------------------------------------------------------- dia a dia (divisão automática)
function plDiaADia(pl, c, box) {
  const dias = c.diasPlano, semanal = PL.dia === 'semana' || (PL.dia !== 'dia' && PL.dia !== 'original' && false);
  const vista = PL.vista === 'dia' ? (PL._diaVista || (dias.length > 45 ? 'semana' : 'dia')) : 'dia';
  PL._diaVista = vista;
  const replan = PL.dia === 'replan';
  const colunas = vista === 'semana'
    ? [...new Set(dias.map(plSegunda))].map(s => ({ rot: `${fd(s)}`, dias: dias.filter(d => plSegunda(d) === s) }))
    : dias.map(d => ({ rot: `${fd(d)}<br><span class="nota">${plDiaSemana(d)}</span>`, dias: [d] }));
  const valorPlan = (x, d) => (replan && d > c.base ? (x.redistrib.get(d) || 0) : (x.mapaPlan.get(d) || 0));
  const cel = (x, col) => {
    const p = soma0(col.dias, d => valorPlan(x, d)), r = soma0(col.dias, d => x.real.get(d) || 0);
    const passado = col.dias[col.dias.length - 1] <= c.base, hoje = col.dias.includes(c.base);
    const cls = passado ? (r >= p - 1e-9 ? 'ok' : (p > 0 ? 'baixo' : '')) : '';
    return `<td class="n pl-cel ${cls} ${hoje ? 'hoje' : ''}">${p ? `<span class="plan">${plFmt(p, x.it.unidade)}</span>` : ''}${passado || r ? `<span class="real">${r ? plFmt(r, x.it.unidade) : (p ? '0' : '')}</span>` : ''}</td>`;
  };
  let h = `<div class="bloco"><div class="bloco-cab"><h2>Divisão por ${vista === 'semana' ? 'semana' : 'dia útil'} — ${replan ? 'ritmo atual' : 'meta atual'}</h2>
    <div class="acoes"><div class="seg" id="plDiaModo"><button data-pl-diamodo="original" class="${!replan ? 'ativa' : ''}">Pela meta atual</button><button data-pl-diamodo="replan" class="${replan ? 'ativa' : ''}">Pelo ritmo atual (a partir de hoje)</button></div>
    <div class="seg" id="plDiaVista"><button data-pl-diavista="dia" class="${vista === 'dia' ? 'ativa' : ''}">Por dia</button><button data-pl-diavista="semana" class="${vista === 'semana' ? 'ativa' : ''}">Por semana</button></div></div></div>
    <p class="nota">Em cada célula: <span class="pl-leg plan">planejado</span> e <span class="pl-leg real">realizado</span>. Verde = meta do dia cumprida, vermelho = abaixo da meta. ${replan ? 'Até a data de referência vale a meta; dos dias seguintes em diante aparece o saldo ainda não executado, distribuído no ritmo atual de cada atividade (média dos últimos 5 dias úteis; sem lançamentos, na meta).' : 'Cada atividade recebe, a cada dia útil a partir do início, a sua meta/dia atual (cadastro do cronograma ou a digitada no 5W2H) até completar a quantidade do plano; o último dia leva só o que falta.'} A quantidade que passar do fim do período fica fora das colunas — veja “Fecha em” no Resumo.</p>
    <div class="tabela-rolagem"><table class="pl-tab pl-dias"><thead><tr><th class="fixa">Atividade</th>${colunas.map(col => `<th class="n ${col.dias.includes(c.base) ? 'hoje' : ''}">${col.rot}</th>`).join('')}<th class="n">Total</th><th class="n">Falta</th></tr></thead><tbody>` +
    c.itens.map(x => `<tr><td class="fixa"><b>${esc(x.it.atividade)}</b><div class="nota">${esc(x.it.unidade)} · ${fd(x.it.inicio)} a ${fd(x.it.fim)}</div><div class="nota ${x.cabeNoPeriodo ? '' : 'valor-neg'}">meta ${plFmtTaxa(x.meta)}/dia · ritmo ${plFmtTaxa(x.ritmoAtual)}/dia${x.cabeNoPeriodo ? '' : ' · meta não fecha no período'}</div></td>${colunas.map(col => cel(x, col)).join('')}
      <td class="n"><span class="plan">${plFmt(x.it.qtd, x.it.unidade)}</span><span class="real">${plFmt(x.realAc, x.it.unidade)}</span></td><td class="n"><b>${plFmt(x.falta, x.it.unidade)}</b></td></tr>`).join('') +
    `</tbody><tfoot><tr><td class="fixa"><b>Avanço do plano (ponderado)</b></td>${colunas.map(col => {
      const d = col.dias[col.dias.length - 1], i = dias.indexOf(d);
      return `<td class="n">${nf(c.planPct[i], 0)}%${d <= c.base ? `<br><b>${nf(c.realPct[i], 0)}%</b>` : ''}</td>`;
    }).join('')}<td class="n">${nf(c.pctPlan, 0)}%<br><b>${nf(c.pctReal, 0)}%</b></td><td class="n"><b>${nf(c.falta, 0)}%</b></td></tr></tfoot></table></div></div>`;
  box.innerHTML = h;
}

// ---------------------------------------------------------------- Gantt do plano
function plGantt(pl, c, box) {
  const ini = pl.inicio, fim = pl.fim, nDias = Math.max(1, Math.round((dU(fim) - dU(ini)) / 86400000) + 1);
  const esq = 270, topo = 46, lin = 34, larg = Math.min(34, Math.max(9, Math.floor(1000 / nDias)));
  const W = esq + nDias * larg + 24, H = topo + c.itens.length * lin + 16;
  const X = d => esq + Math.round((dU(d) - dU(ini)) / 86400000) * larg;
  let s = `<svg class="pl-gantt" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gantt do planejamento">`;
  for (let d = ini, i = 0; d <= fim; d = add(d, 1), i++) {
    const x = X(d);
    if (!diaUtil(d)) s += `<rect x="${x}" y="${topo - 6}" width="${larg}" height="${H - topo + 6}" class="pl-g-fds"/>`;
    if (dow(d) === 0 || d === ini) s += `<line x1="${x}" y1="${topo - 22}" x2="${x}" y2="${H - 10}" class="pl-g-sem"/><text x="${x + 3}" y="${topo - 10}" class="pl-g-rot">${fd(d)}</text>`;
  }
  c.itens.forEach((x, i) => {
    const y = topo + i * lin, it = x.it, cor1 = cor(PL_HEX[PL_COR_STATUS[x.status] || 'pendente']);
    const x1 = X(it.inicio), x2 = X(it.fim) + larg, w = Math.max(larg, x2 - x1);
    s += `<g class="pl-g-lin ${PL.atv === it.chave ? 'sel' : ''}" data-pl-gantt="${esc(it.chave)}"><rect x="0" y="${y}" width="${W}" height="${lin}" class="pl-g-fundo"/>
      <text x="8" y="${y + 15}" class="pl-g-nome">${esc(it.atividade.length > 34 ? it.atividade.slice(0, 33) + '…' : it.atividade)}</text><text x="8" y="${y + 28}" class="pl-g-sub">${esc(cap(it.frente).slice(0, 30))} · ${plFmt(it.qtd, it.unidade)} ${esc(it.unidade)}</text>
      <rect x="${x1}" y="${y + 6}" width="${w}" height="12" rx="4" class="pl-g-plan"><title>Planejado: ${fdA(it.inicio)} a ${fdA(it.fim)}</title></rect>
      <rect x="${x1}" y="${y + 6}" width="${Math.max(0, w * x.pctReal)}" height="12" rx="4" fill="${cor1}" opacity=".9"><title>Realizado: ${nf(x.pctReal * 100, 0)}%</title></rect>`;
    if (x.primeiro) {
      const r1 = X(x.primeiro), r2 = X(x.ultimo) + larg;
      s += `<rect x="${r1}" y="${y + 21}" width="${Math.max(4, r2 - r1)}" height="5" rx="2" fill="${cor1}"><title>Lançamentos: ${fdA(x.primeiro)} a ${fdA(x.ultimo)}</title></rect>`;
    }
    s += `<text x="${x2 + 6}" y="${y + 16}" class="pl-g-pct">${nf(x.pctReal * 100, 0)}%</text></g>`;
  });
  if (c.baseRef >= ini && c.baseRef <= fim) s += `<line x1="${X(c.baseRef) + larg / 2}" y1="${topo - 22}" x2="${X(c.baseRef) + larg / 2}" y2="${H - 10}" class="pl-g-hoje"/><text x="${X(c.baseRef) + larg / 2 + 4}" y="${topo - 26}" class="pl-g-hojet">referência ${fd(c.baseRef)}</text>`;
  const hj = hoje();
  if (hj !== c.baseRef && hj >= ini && hj <= fim) s += `<line x1="${X(hj) + larg / 2}" y1="${topo - 22}" x2="${X(hj) + larg / 2}" y2="${H - 10}" class="pl-g-hoje2"/>`;
  s += '</svg>';
  box.innerHTML = `<div class="bloco"><div class="bloco-cab"><h2>Gantt do planejamento</h2><span class="nota">Barra clara = período planejado; preenchimento = avanço realizado (cor da situação); barra fina = do primeiro ao último lançamento. Clique numa linha para destacar na curva S.</span></div>
    <div class="tabela-rolagem pl-gantt-caixa">${s}</div></div>`;
}

// ---------------------------------------------------------------- linha do tempo
function plLinha(pl, c, box) {
  const ev = [];
  const base = c.baseRef, hj = hoje();
  ev.push({ d: pl.inicio, tipo: 'marco', rot: 'Início do período do planejamento', det: pl.nome });
  ev.push({ d: pl.fim, tipo: 'marco', rot: 'Fim do período do planejamento', det: `${nf(c.pctReal, 0)}% realizado até a referência` });
  c.itens.forEach(x => {
    const it = x.it, atr = it.fim < base && x.status !== 'CONCLUÍDO';
    ev.push({ d: it.inicio, tipo: 'plan', rot: `Início previsto · ${it.atividade}`, det: `${plFmt(it.qtd, it.unidade)} ${it.unidade} em ${plDias(it.inicio, it.fim).length} dias úteis · ${it.quem || it.empresa || ''}` });
    ev.push({ d: it.fim, tipo: atr ? 'atraso' : 'plan', rot: `Fim previsto · ${it.atividade}`, det: atr ? `não concluída: falta ${plFmt(x.falta, it.unidade)} ${it.unidade}` : '' });
    if (x.primeiro) ev.push({ d: x.primeiro, tipo: 'real', rot: `1º lançamento · ${it.atividade}`, det: '' });
    if (x.concluiu) ev.push({ d: x.concluiu, tipo: 'ok', rot: `Concluída · ${it.atividade}`, det: `${plFmt(x.realAc, it.unidade)} ${it.unidade} lançados` });
    else if (x.ultimo && x.ultimo !== x.primeiro) ev.push({ d: x.ultimo, tipo: 'real', rot: `Último lançamento · ${it.atividade}`, det: `${plFmt(x.realAc, it.unidade)} de ${plFmt(it.qtd, it.unidade)} ${it.unidade}` });
  });
  ev.push({ d: base, tipo: 'ref', rot: 'Data de referência dos dados', det: 'o realizado considera os lançamentos até aqui' });
  if (hj !== base) ev.push({ d: hj, tipo: 'hoje', rot: 'Hoje', det: '' });
  ev.sort((a, b) => a.d.localeCompare(b.d) || ({ marco: 0, plan: 1, real: 2, ok: 3, atraso: 4, ref: 5, hoje: 6 }[a.tipo] - { marco: 0, plan: 1, real: 2, ok: 3, atraso: 4, ref: 5, hoje: 6 }[b.tipo]));
  const rel = d => { const n = Math.round((dU(d) - dU(base)) / 86400000); return n === 0 ? 'referência' : n > 0 ? `D+${n}` : `D${n}`; };
  let ultimo = null;
  const itens = ev.map(e => {
    const novoDia = e.d !== ultimo; ultimo = e.d;
    return `<li class="pl-ev ${e.tipo} ${e.d <= base ? 'passado' : 'futuro'}">${novoDia ? `<div class="pl-ev-data"><b>${fdA(e.d)}</b> <span class="nota">${plDiaSemana(e.d) ? DIAS[dow(e.d)] : ''} · ${rel(e.d)}</span></div>` : ''}
      <div class="pl-ev-corpo"><span class="pl-ev-ponto"></span><div><b>${esc(e.rot)}</b>${e.det ? `<div class="nota">${esc(e.det)}</div>` : ''}</div></div></li>`;
  }).join('');
  box.innerHTML = `<div class="bloco"><div class="bloco-cab"><h2>Linha do tempo da execução</h2><span class="nota">Marcos do plano, início/fim previstos e o que já foi lançado, em ordem de data. Cor de destaque = previsto, verde = realizado, vermelho = atrasado.</span></div><ol class="pl-linha">${itens}</ol></div>`;
}

// ---------------------------------------------------------------- 5W2H (leitura)
function plW5(pl, c, box) {
  box.innerHTML = `<div class="bloco"><div class="bloco-cab"><h2>5W2H das atividades</h2><button class="btn" data-pl-editar>Editar 5W2H</button></div>
    <div class="tabela-rolagem"><table class="pl-tab pl-w5"><thead><tr><th>Atividade</th><th>O quê <span class="nota">(What)</span></th><th>Por quê <span class="nota">(Why)</span></th><th>Onde <span class="nota">(Where)</span></th><th>Quando <span class="nota">(When)</span></th>
      <th>Quem <span class="nota">(Who)</span></th><th>Como <span class="nota">(How)</span></th><th class="n">Quanto <span class="nota">(How much)</span></th><th>Situação</th></tr></thead><tbody>` +
    c.itens.map(x => { const it = x.it; return `<tr><td><b>${esc(it.atividade)}</b> ${plPrioridadeBadge(it)}</td><td>${esc(it.o_que || '—')}</td><td>${esc(it.por_que || '—')}</td><td>${esc(it.onde || it.frente || '—')}</td>
      <td>${fdA(it.inicio)} a ${fdA(it.fim)}<div class="nota">${plDias(it.inicio, it.fim).length} dias úteis</div></td><td>${esc(it.quem || it.empresa || '—')}<div class="nota">Pessoas/dia: ${it.pessoas == null || it.pessoas === '' ? 'não informado' : nf(Number(it.pessoas),0)}</div>${Array.isArray(it.divisao) && it.divisao.length >= 2 ? it.divisao.map(d => `<div class="nota"><b>${esc(d.empresa)}</b>: ${plFmt(d.qtd, it.unidade)} ${esc(it.unidade)}${d.valor != null ? ' · ' + rs(d.valor) : ''}<br>${fdA(d.inicio || it.inicio)} a ${fdA(d.fim || it.fim)}${d.como ? ' · ' + esc(d.como) : ''}</div>`).join('') : ''}</td><td>${esc(it.como || '—')}</td>
      <td class="n"><b>${plFmt(it.qtd, it.unidade)} ${esc(it.unidade)}</b><div class="nota">${plFmt(it.qtd / plDias(it.inicio, it.fim).length, it.unidade)} ${esc(it.unidade)}/dia útil${it.custo ? ' · ' + rs(it.custo) : ''}</div></td><td>${plFarol(x.status)}</td></tr>`; }).join('') +
    '</tbody></table></div></div>';
}

// ---------------------------------------------------------------- assistente: novo planejamento / editar
function plWizNovo() {
  const hj = plBase(), ini = diaUtil(hj) ? hj : somarDiasUteis(hj, 1);
  const minha = window.USUARIO_RESTRITO ? plEmpresasExecutoras().filter(n => normEmp(n) === normEmp(window.USUARIO_RESTRITO)) : [];
  PL.wiz = { id: '', passo: 1, nome: '', inicio: ini, fim: somarDiasUteis(ini, 19), responsavel: '', objetivo: '', status: 'ativo', empresas: minha, sel: new Map(), busca: '', frente: '' };
  plWizRender();
}
function plWizEditar(pl) {
  PL.wiz = { id: pl.id, passo: 1, nome: pl.nome, inicio: pl.inicio, fim: pl.fim, responsavel: pl.responsavel || '', objetivo: pl.objetivo || '', status: pl.status || 'ativo', empresas: Array.isArray(pl.empresas) ? pl.empresas.slice() : [],
    sel: new Map(pl.itens.map(i => [i.chave, { ...i }])), busca: '', frente: '' };
  plWizRender();
}
function plItemPadrao(a, w) {
  const sg = plSugestao(a, w.inicio, w.fim);
  let ini = maxD(w.inicio, a.ini || w.inicio);
  if (ini > w.fim) ini = w.inicio;
  const semAtraso = sg.atraso <= 1e-9 && sg.precisa <= sg.previstoPeriodo + 1e-9;
  const fim = semAtraso && a.prazo && a.prazo >= ini && a.prazo < w.fim ? a.prazo : w.fim;   // atrasada ou sem prazo no período: vai até o fim do período
  const dias = plDias(ini, fim).length, saldo = Math.max(0, a.qtd - a.realAc);
  const meta = Number(a.it.meta_dia) || (a.qtd / Math.max(1, contarDiasUteis(add(a.ini || w.inicio, -1), a.prazo || w.fim)));
  let q = sg.metaPeriodo > 1e-9 ? sg.metaPeriodo : Math.min(saldo > 0 ? saldo : a.qtd, meta * dias);   // meta do período = previsto + atraso (o que já saiu no período conta)
  q = plInteiro(a.unidade) ? Math.max(1, Math.round(q)) : +Math.max(.1, q).toFixed(1);
  const quem = plQuem(a) === 'Sem empresa definida' ? '' : plQuem(a);
  return { chave: a.chave, atividade: a.nome, frente: a.frente, empresa: quem, unidade: a.unidade, qtd_contrato: a.qtd, qtd: q, peso: dias, inicio: ini, fim,
    meta_dia: meta * dias >= q - 1e-9 ? null : +(q / dias).toFixed(3),   // em branco = acompanha a meta atual do cronograma
    o_que: `Executar ${a.nome}`,
    por_que: `Cronograma previa ${plFmt(sg.prevPerRef, a.unidade)} ${a.unidade} de ${fd(w.inicio)} até ${fd(minD(w.fim, sg.base))}; realizado no período ${plFmt(sg.realPeriodo, a.unidade)} (desvio ${sg.desvioPer >= 0 ? '+' : ''}${plFmt(sg.desvioPer, a.unidade)}${sg.atraso > 1e-9 ? '; atraso anterior ao período ' + plFmt(sg.atraso, a.unidade) : ''}). Previsto no período todo: ${plFmt(sg.previstoPeriodo, a.unidade)}.`,
    onde: cap(a.frente), quem, como: '', custo: null, obs: '', pessoas: null, prioridade: 'normal' };
}
function plWizRender() {
  const w = PL.wiz;
  let m = document.getElementById('plModal');
  if (!m) { m = document.createElement('div'); m.id = 'plModal'; m.className = 'pl-modal-fundo'; document.body.appendChild(m); }
  const passos = ['Período', 'Atividades', '5W2H'];
  const titulo = w.id ? 'Editar planejamento' : 'Novo planejamento';
  let corpo = '';
  if (w.passo === 1) {
    corpo = `<div class="pl-form"><label class="largo">Nome do planejamento<input data-pl-w="nome" value="${esc(w.nome)}" placeholder="Ex.: Semana 12 a 23/10 — Cobertura e Eclusa" maxlength="120"></label>
      <label>Início da execução<input type="date" data-pl-w="inicio" value="${w.inicio}"></label><label>Fim da execução<input type="date" data-pl-w="fim" value="${w.fim}"></label>
      <label>Responsável pelo plano<input data-pl-w="responsavel" value="${esc(w.responsavel)}" maxlength="120"></label>
      <div class="largo pl-quem pl-wemp"><span class="pl-quem-rot"><b>Empresa executora</b> <span class="pl-obrig">obrigatório</span> <span class="nota">as atividades, quantidades, preços e o realizado vêm só do catálogo e da produção das empresas escolhidas</span></span>
        <div class="pl-quem-chips"><label class="pl-chip ${(w.empresas && w.empresas.length) || w._semEmp ? '' : 'on'}"><input type="checkbox" data-pl-wemp-todas ${(w.empresas && w.empresas.length) || w._semEmp ? '' : 'checked'}> Todas as empresas</label>
        ${plEmpresasExecutoras().map(n => `<label class="pl-chip ${(w.empresas || []).includes(n) ? 'on' : ''}"><input type="checkbox" data-pl-wemp="${esc(n)}" ${(w.empresas || []).includes(n) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>
      <label class="largo">Objetivo do período (por quê)<textarea data-pl-w="objetivo" rows="2" maxlength="800" placeholder="O que precisa estar pronto ao fim do período e por quê">${esc(w.objetivo)}</textarea></label></div>
      <p class="nota">${w.inicio && w.fim && w.fim >= w.inicio ? `${plDias(w.inicio, w.fim).length} dias úteis no período.` : 'Informe um período válido.'} ${w.empresas && w.empresas.length ? `Plano de <b>${esc(w.empresas.join(' / '))}</b>: ${plAtividadesDe(w.empresas).length} atividade(s) no catálogo.` : `Plano de todas as empresas: ${plAtividades().length} atividade(s).`}</p>`;
  } else if (w.passo === 2) {
    plWizAjustarEmpresas();
    const ats = plAtividadesDe(plWizEmps()), frentes = [...new Set(ats.map(a => a.frente))];
    const f = w.busca.toUpperCase();
    const vis = ats.filter(a => (!w.frente || a.frente === w.frente) && (!f || ganNorm(a.nome + ' ' + a.frente + ' ' + a.empresas.join(' ')).includes(ganNorm(f))));
    const sobrepoe = a => plSugestao(a, w.inicio, w.fim).precisa > 1e-9;
    corpo = `<div class="pl-barra-sel"><input type="search" class="input-filtro" data-pl-busca placeholder="Buscar atividade, frente ou empresa…" value="${esc(w.busca)}">
      <select data-pl-frente><option value="">Todas as frentes</option>${frentes.map(x => `<option ${x === w.frente ? 'selected' : ''} value="${esc(x)}">${esc(cap(x))}</option>`).join('')}</select>
      <button class="btn" data-pl-sugerir>Sugerir pelo cronograma</button><button class="btn" data-pl-todas>Marcar visíveis</button><button class="btn" data-pl-nenhuma>Limpar</button>
      <span class="nota"><b>${w.sel.size}</b> selecionada(s) · ${ats.length} atividades ${plWizEmps().length ? 'de ' + esc(plWizEmps().join(' / ')) + ' (catálogo e produção só dela' + (plWizEmps().length > 1 ? 's' : '') + ')' : 'do catálogo (todas as empresas)'}</span></div>
      <div class="tabela-rolagem pl-lista"><table class="pl-tab"><thead><tr><th></th><th>Atividade</th><th>Frente</th><th>Empresa</th><th class="n">Contrato</th><th class="n" title="Produção lançada dentro do período do planejamento (início e fim escolhidos)">Realizado no período</th><th class="n">Precisa realizar</th><th>Cronograma</th><th>Situação</th></tr></thead><tbody>` +
      (vis.length ? vis.map(a => `<tr class="${w.sel.has(a.chave) ? 'marcada' : ''} ${sobrepoe(a) ? '' : 'fora'}"><td><input type="checkbox" data-pl-marca="${esc(a.chave)}" ${w.sel.has(a.chave) ? 'checked' : ''}></td>
        <td><b title="${esc(a.itemDesc || '')}">${esc(a.nome)}</b></td><td>${esc(cap(a.frente))}</td><td>${esc(a.empresas.join(' / ') || '—')}</td><td class="n">${plFmt(a.qtd, a.unidade)} ${esc(a.unidade)}</td><td class="n">${plFmt(plSugestao(a, w.inicio, w.fim).realPeriodo, a.unidade)}</td>
        <td class="n"><b>${plFmt(plSugestao(a, w.inicio, w.fim).precisa, a.unidade)}</b></td><td>${fd(a.ini)} a ${fd(a.prazo)}</td><td>${plFarol(a.status)}</td></tr>`).join('') : '<tr><td colspan="9" class="vazio">Nenhuma atividade encontrada.</td></tr>') +
      '</tbody></table></div><p class="nota">Linhas esmaecidas não têm nada a realizar no período (em dia ou concluídas); dá para marcá-las mesmo assim.</p>';
  } else {
    const itens = [...w.sel.values()];
    itens.forEach(plDivisaoSync);   // 2 ou mais empresas: abre a divisão por empresa (produção e financeiro)
    corpo = `<p class="nota">Preencha o 5W2H de cada atividade. O quê, onde, quem e a quantidade já vêm sugeridos do cronograma. A divisão por dia usa a meta/dia atual de cada atividade (ou a que você digitar) e, no painel, também o ritmo real.</p>
      <div class="barra-acoes"><button class="btn" data-pl-aplicar-periodo>Aplicar o período do plano a todas</button><span class="nota">${itens.length} atividade(s)</span></div><div class="pl-cartoes5">` +
      itens.map(it => { const a = plAtivWiz(it.chave), k = esc(it.chave); const campo = (nome, rot, tipo = 'text', extra = '') => `<label>${rot}<input ${tipo === 'num' ? 'type="number" step="any" min="0"' : tipo === 'date' ? 'type="date"' : 'type="text" maxlength="500"'} data-pl-i="${nome}" data-k="${k}" value="${esc(it[nome] ?? '')}" ${extra}></label>`;
        return `<div class="pl-w5card" data-k="${k}"><div class="pl-w5cab"><b>${esc(it.atividade)}</b><span class="nota">${esc(cap(it.frente))}${a ? ` · contrato ${plFmt(a.qtd, a.unidade)} ${esc(a.unidade)} · realizado no período ${plFmt(plSugestao(a, PL.wiz.inicio, PL.wiz.fim).realPeriodo, a.unidade)}` : ' · atividade não está mais no cronograma'}</span>
            <button class="btn-link" data-pl-remover="${k}" title="Tirar do planejamento">remover</button></div>
          <div class="pl-form5">${campo('o_que', '<span><b>What</b> — O quê</span>')}${campo('por_que', '<span><b>Why</b> — Por quê</span>')}${campo('onde', '<span><b>Where</b> — Onde</span>')}
            <div class="pl-quando"><label><span><b>When</b> — Início</span><input type="date" data-pl-i="inicio" data-k="${k}" value="${it.inicio}"></label><label><span>Fim</span><input type="date" data-pl-i="fim" data-k="${k}" value="${it.fim}"></label></div>
            ${plQuemSelect(it, a, k)}${plPrioridadeEditor(it,k)}<label><span>Pessoas necessárias por dia</span><input type="number" min="0" max="10000" step="1" data-pl-i="pessoas" data-k="${k}" value="${it.pessoas ?? ''}" placeholder="Não informado"><small>Equipe total desta atividade, durante suas datas. Em branco = efetivo ainda não definido.</small></label><div data-pl-div-slot="${k}">${plDivisaoHtml(it, it.chave)}</div>${campo('como', '<span><b>How</b> — Como</span>')}
            <div class="pl-quanto"><label><span><b>How much</b> — Quantidade (${esc(it.unidade)})</span><input type="number" step="any" min="0" data-pl-i="qtd" data-k="${k}" value="${it.qtd}"></label>
              <label><span>Custo estimado (R$)</span><input type="number" step="any" min="0" data-pl-i="custo" data-k="${k}" value="${it.custo ?? ''}"></label><label><span>Meta/dia (${esc(it.unidade)}) <span class="nota">em branco = meta atual${a?.it?.meta_dia ? ': ' + plFmtTaxa(a.it.meta_dia) : ''}</span></span><input type="number" step="any" min="0" data-pl-i="meta_dia" data-k="${k}" value="${it.meta_dia ?? ''}"></label>${plTaxaSelect(it, a, k)}<label><span>Peso na curva S</span><input type="number" step="any" min="0.1" data-pl-i="peso" data-k="${k}" value="${it.peso ?? 1}"></label></div></div>
          ${plEquipEditor(it)}<div class="pl-prev nota" data-pl-prev="${k}">${plPrevTexto(it)}</div></div>`; }).join('') + '</div>';
  }
  // Mantém a rolagem ao redesenhar o mesmo passo (marcar uma atividade não pode jogar a lista para o topo)
  const rolaSel = '.pl-modal, .pl-modal-corpo, .tabela-rolagem, .scroll-topo';
  const rolagem = m.dataset.passo === String(w.passo) ? [m.scrollTop, m.scrollLeft, ...[...m.querySelectorAll(rolaSel)].map(e => [e.scrollTop, e.scrollLeft])] : null;
  m.dataset.passo = String(w.passo);
  m.innerHTML = `<div class="pl-modal" role="dialog" aria-modal="true" aria-label="${titulo}"><div class="pl-modal-cab"><h2>${titulo}</h2><button class="btn" data-pl-fechar>Fechar</button></div>
    <div class="pl-passos">${passos.map((p, i) => `<button data-pl-passo="${i + 1}" class="${w.passo === i + 1 ? 'ativo' : ''} ${w.passo > i + 1 ? 'feito' : ''}"><span>${i + 1}</span> ${p}</button>`).join('')}</div>
    <div class="pl-modal-corpo">${corpo}</div>
    <div class="pl-modal-pe"><span class="nota" id="plWizMsg"></span><div class="acoes">${w.passo > 1 ? '<button class="btn" data-pl-voltar>Voltar</button>' : ''}
      <button class="btn" data-pl-rascunho-salvar title="Guarda o que já foi preenchido no sistema, sem exigir quantidades e empresas; não entra nos painéis até ser publicado">Salvar como rascunho</button>
      ${w.passo < 3 ? '<button class="btn primario" data-pl-proximo>Próximo</button>' : `<button class="btn primario" data-pl-criar>${w.status === 'rascunho' ? 'Publicar planejamento' : w.id ? 'Salvar alterações' : 'Criar planejamento'}</button>`}</div></div></div>`;
  const alvo = m.querySelector('[data-pl-w="nome"]');
  if (alvo && !w.nome) alvo.focus();
  if (rolagem) {
    const volta = () => { m.scrollTop = rolagem[0]; m.scrollLeft = rolagem[1]; [...m.querySelectorAll(rolaSel)].forEach((e, i) => { const r = rolagem[i + 2]; if (r) { e.scrollTop = r[0]; e.scrollLeft = r[1]; } }); };
    volta(); requestAnimationFrame(volta);   // de novo depois que a barra de rolagem de cima é recriada
  }
  plRascunhoSalvar();
}
// Taxa por dia do item: escolher entre a taxa NECESSÁRIA para fechar a quantidade no período, o RITMO REAL (semana anterior) e a META do cronograma.
// Who — empresa(s) que executam a atividade (seleção obrigatória): uma ou mais das empresas da obra + "outra" (texto livre).
function plQuemLista(it) {
  const todas0 = plWizEmps().length ? plWizEmps().slice() : M.empresas.map(e => e.nome), txt = ganNorm(it.empresa || '');
  const todas = todas0.filter(n => !empInativa(n) || txt.includes(ganNorm(n)));   // empresa inativa só aparece no item que já é dela
  const marcadas = todas.filter(n => txt.includes(ganNorm(n)));
  let resto = String(it.empresa || '');
  marcadas.forEach(n => { resto = resto.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ''); });
  resto = resto.replace(/[\/,;+&]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { todas, marcadas, outra: it._outra != null ? it._outra : resto };
}
function plQuemSelect(it, a, k) {
  const q = plQuemLista(it), sugeridas = a?.empresas || [];
  return `<div class="pl-quem" data-k="${k}"><span class="pl-quem-rot"><b>Who</b> — Empresa que executa <span class="pl-obrig">obrigatório</span></span>
    <div class="pl-quem-chips">${q.todas.map(n => `<label class="pl-chip ${q.marcadas.includes(n) ? 'on' : ''}" title="${sugeridas.includes(n) ? 'Executa esta atividade na grade de lançamentos' : ''}"><input type="checkbox" data-pl-quem="${esc(n)}" data-k="${k}" ${q.marcadas.includes(n) ? 'checked' : ''}> ${esc(n)}${sugeridas.includes(n) ? ' <span class="nota">•</span>' : ''}</label>`).join('')}
      ${plWizEmps().length ? '' : `<label class="pl-chip-outra">outra: <input type="text" maxlength="60" data-pl-quem-outra data-k="${k}" value="${esc(q.outra)}" placeholder="empresa/equipe"></label>`}</div></div>`;
}
function plQuemAplicar(it, antes) {   // grava no item a escolha (empresa e quem); antes = valor anterior de empresa
  const q = plQuemLista(it), nomes = [...q.marcadas, ...(it._outra ? [it._outra.trim()] : [])].filter(Boolean);
  it.empresa = nomes.join(' / ');
  if (!it.quem || it.quem === antes) it.quem = it.empresa;   // "quem" acompanha a empresa enquanto não foi personalizado
}
// Divisão da atividade por empresa: com 2 ou mais empresas no Who, cada uma recebe a sua quantidade (produção) e o seu valor estimado (financeiro).
// O valor sugerido é a quantidade × preço unitário do catálogo do BM; ao digitar o valor ele passa a ser manual. it.custo = soma dos valores.
const plEmpresasMarcadas = it => { const q = plQuemLista(it), o = String(q.outra || '').trim(); return [...q.marcadas, ...(o ? [o] : [])]; };
function plPrecoUnit(it, emp) {   // preço unitário do catálogo do BM; com `emp`, o da própria empresa (cada uma tem o seu valor)
  try { const a = plAtivPorChave(it.chave); if (a && typeof pjPreco === 'function') return pjPreco(a, 'RÓTULA', new Map(), emp || (plWizEmps().length === 1 ? plWizEmps()[0] : ''), it).unit || 0; } catch { /* sem preço */ }
  return 0;
}
const plArred = (v, inteiro) => (inteiro ? Math.round(v) : +v.toFixed(3));
function plDivisaoSomaCusto(it) {
  const v = (it.divisao || []).map(d => d.valor).filter(x => x !== '' && x != null && Number.isFinite(Number(x)));
  if (v.length) it.custo = +v.reduce((t, x) => t + Number(x), 0).toFixed(2);
}
function plDivisaoSync(it) {
  const emps = plEmpresasMarcadas(it);
  if (emps.length < 2) { delete it.divisao; return; }
  const mesmas = Array.isArray(it.divisao) && it.divisao.length === emps.length && emps.every(e => it.divisao.some(d => ganNorm(d.empresa) === ganNorm(e)));
  if (mesmas) return;
  const qtd = Number(it.qtd) || 0, inteiro = plInteiro(it.unidade), n = emps.length;
  const parte = plArred(qtd / n, inteiro);
  const antigas = new Map((it.divisao || []).map(d => [ganNorm(d.empresa), d]));   // quem já estava mantém o How e o When
  it.divisao = emps.map((e, i) => { const q = i === 0 ? plArred(qtd - parte * (n - 1), inteiro) : parte; const ant = antigas.get(ganNorm(e)); const pu = plPrecoUnit(it, e); return { empresa: e, qtd: q, valor: pu > 0 ? +(q * pu).toFixed(2) : null, valor_manual: false, como: ant?.como || '', inicio: ant?.inicio || it.inicio || '', fim: ant?.fim || it.fim || '', quando_manual: !!ant?.quando_manual }; });
  plDivisaoSomaCusto(it);
}
function plDivisaoRescalar(it) {   // a quantidade do item mudou: mantém as proporções entre as empresas
  if (!Array.isArray(it.divisao) || it.divisao.length < 2) return;
  const qtd = Number(it.qtd) || 0, soma = it.divisao.reduce((t, d) => t + (Number(d.qtd) || 0), 0), inteiro = plInteiro(it.unidade);
  if (!(soma > 0) || !(qtd > 0)) return;
  const f = qtd / soma;
  let acum = 0;
  it.divisao.forEach((d, i) => {
    const q = i === it.divisao.length - 1 ? plArred(qtd - acum, inteiro) : plArred((Number(d.qtd) || 0) * f, inteiro);
    acum += q;
    const pu = plPrecoUnit(it, d.empresa);
    d.valor = d.valor_manual && d.valor !== '' && d.valor != null ? +(Number(d.valor) * f).toFixed(2) : (pu > 0 ? +(q * pu).toFixed(2) : d.valor);
    d.qtd = q;
  });
  plDivisaoSomaCusto(it);
}
function plDivisaoQuando(it) {   // início/fim do item mudaram: as empresas que não tiveram data própria acompanham
  (it.divisao || []).forEach(d => { if (!d.quando_manual) { d.inicio = it.inicio || ''; d.fim = it.fim || ''; } });
}
function plDivisaoResumo(it) {
  const d = it.divisao || [], qtd = Number(it.qtd) || 0, soma = d.reduce((t, x) => t + (Number(x.qtd) || 0), 0), dif = qtd - soma, un = esc(it.unidade);
  const ok = Math.abs(dif) <= Math.max(0.01, qtd * 0.005), val = d.reduce((t, x) => t + (Number(x.valor) || 0), 0);
  return `Soma das empresas: <b>${plFmt(soma, it.unidade)}</b> de ${plFmt(qtd, it.unidade)} ${un} · ${ok ? '<span class="pl-ok">fecha com a quantidade</span>' : `<span class="pl-erro">${dif > 0 ? 'faltam' : 'sobram'} ${plFmt(Math.abs(dif), it.unidade)} ${un}</span>`} · valor total <b>${rs(val)}</b>`;
}
function plDivisaoHtml(it, k) {
  const d = it.divisao;
  if (!Array.isArray(d) || d.length < 2) return '';
  const un = esc(it.unidade), ek = esc(k);
  return `<div class="pl-div"><span class="pl-quem-rot"><b>Divisão por empresa</b> — produção e financeiro de cada uma</span>
    <table class="pl-tab"><thead><tr><th>Empresa</th><th class="n">Produção (${un})</th><th class="n">Valor estimado (R$)</th><th><b>When</b> — Início</th><th>Fim</th><th><b>How</b> — Como esta empresa executa</th></tr></thead><tbody>${d.map(x => `<tr><td><b>${esc(x.empresa)}</b></td>
      <td class="n"><input type="number" step="any" min="0" data-pl-div="qtd" data-k="${ek}" data-emp="${esc(x.empresa)}" value="${x.qtd ?? ''}"></td>
      <td class="n"><input type="number" step="any" min="0" data-pl-div="valor" data-k="${ek}" data-emp="${esc(x.empresa)}" value="${x.valor ?? ''}" title="${x.valor_manual ? 'Valor digitado' : 'Sugerido: produção × preço do catálogo do BM'}"></td>
      <td><input type="date" data-pl-div="inicio" data-k="${ek}" data-emp="${esc(x.empresa)}" value="${esc(x.inicio || it.inicio || '')}"></td>
      <td><input type="date" data-pl-div="fim" data-k="${ek}" data-emp="${esc(x.empresa)}" value="${esc(x.fim || it.fim || '')}"></td>
      <td><input type="text" maxlength="300" data-pl-div="como" data-k="${ek}" data-emp="${esc(x.empresa)}" value="${esc(x.como || '')}" placeholder="ex.: fase 1 montada pela ${esc(x.empresa)}"></td></tr>`).join('')}</tbody></table>
    <div class="nota" data-pl-div-resumo="${ek}">${plDivisaoResumo(it)}</div></div>`;
}
function plDivisaoAtualizarSlot(it, k) {
  const slot = [...document.querySelectorAll('[data-pl-div-slot]')].find(x => x.dataset.plDivSlot === k);
  if (slot) slot.innerHTML = plDivisaoHtml(it, k);
  const campo = [...document.querySelectorAll('[data-pl-i="custo"]')].find(x => x.dataset.k === k);
  if (campo && it.divisao) campo.value = it.custo ?? '';
}

function plTaxasItem(it, a) {
  const n = it.inicio && it.fim && it.fim >= it.inicio ? plDias(it.inicio, it.fim).length : 0;
  const nec = n && it.qtd > 0 ? it.qtd / n : 0;
  const rit = a && it.inicio ? plRitmoSugestao(a, it.inicio, plBase()) : { v: 0, origem: '' };
  const meta = a ? (Number(a.it.meta_dia) || a.qtd / Math.max(1, contarDiasUteis(add(a.ini || it.inicio, -1), a.prazo || it.fim))) : 0;
  return { nec, rit: rit.v, ritOrigem: rit.origem, meta };
}
function plTaxaSelect(it, a, k) {
  const t = plTaxasItem(it, a), un = esc(it.unidade);
  const atual = Number(it.meta_dia) > 0 ? Number(it.meta_dia) : null;
  const sel = v => (atual != null && Math.abs(atual - v) < 0.0005 ? 'selected' : '');
  return `<label><span>Taxa por dia — escolher</span><select data-pl-taxa data-k="${k}">
    <option value="">Escolher…</option>
    <option value="nec" ${sel(t.nec)} ${t.nec > 0 ? '' : 'disabled'}>Necessária para fechar: ${plFmtTaxa(t.nec)} ${un}/dia</option>
    <option value="rit" ${sel(t.rit)} ${t.rit > 0 ? '' : 'disabled'}>Ritmo real (${esc(t.ritOrigem || 'sem produção')}): ${t.rit > 0 ? plFmtTaxa(t.rit) : '—'} ${un}/dia</option>
    <option value="meta" ${atual == null ? 'selected' : ''} ${t.meta > 0 ? '' : 'disabled'}>Meta do cronograma: ${plFmtTaxa(t.meta)} ${un}/dia</option></select></label>`;
}
function plPrevTexto(it) {
  const n = it.inicio && it.fim && it.fim >= it.inicio ? plDias(it.inicio, it.fim).length : 0;
  if (!(n && it.qtd > 0)) return 'Informe datas e quantidade válidas.';
  const meta = plMeta(it, plAtivPorChave(it.chave), n), dias = Math.ceil(it.qtd / meta - 1e-9), un = esc(it.unidade);
  const fecha = meta * n >= it.qtd - 1e-9;
  return `Divisão por dia: <b>${plFmtTaxa(meta)} ${un} por dia útil</b> (${Number(it.meta_dia) > 0 ? 'meta digitada' : 'meta atual do cronograma'}) → ${plFmt(it.qtd, it.unidade)} ${un} em <b>${dias} dia(s) útil(eis)</b>; período tem ${n}. `
    + (fecha ? 'Cabe no período.' : `<span class="pl-erro">Não fecha: faltam ${plFmt(it.qtd - meta * n, it.unidade)} ${un}; precisa de ${plFmt(it.qtd / n, it.unidade)} ${un}/dia.</span>`);
}
function plWizMsg(t, erro) { const el = document.getElementById('plWizMsg'); if (el) { el.textContent = t || ''; el.className = 'nota' + (erro ? ' pl-erro' : ''); } }
// Rascunho do assistente: o que está sendo digitado fica guardado neste navegador até salvar ou descartar de propósito;
// recarregar a página (ex.: versão nova do programa) não perde mais o trabalho.
const PL_RASC = 'obra198_plano_rascunho';
function plRascunhoSalvar() {
  clearTimeout(plRascunhoSalvar._t);
  plRascunhoSalvar._t = setTimeout(() => {
    const w = PL.wiz;
    if (!w) return;
    try { localStorage.setItem(PL_RASC, JSON.stringify({ ts: Date.now(), w: { ...w, sel: [...w.sel.entries()] } })); } catch { /* sem armazenamento */ }
  }, 300);
}
function plRascunhoLer() {
  try {
    const r = JSON.parse(localStorage.getItem(PL_RASC) || 'null');
    if (!r || !r.w || !Array.isArray(r.w.sel) || !r.w.sel.length) return null;
    return r;
  } catch { return null; }
}
function plRascunhoLimpar() { clearTimeout(plRascunhoSalvar._t); try { localStorage.removeItem(PL_RASC); } catch { /* sem armazenamento */ } }
function plRascunhoRetomar(auto) {
  const r = plRascunhoLer();
  if (!r || PL.wiz) return false;
  PL.wiz = { ...r.w, sel: new Map(r.w.sel), _sujo: true };
  plWizRender();
  toast(auto ? 'Planejamento em edição retomado (rascunho não salvo).' : 'Rascunho retomado.', false, 5000);
  return true;
}
function plRascunhoBanner() {
  const r = plRascunhoLer();
  if (!r || PL.wiz) return '';
  return `<div class="faixa pl-rascunho"><b>Planejamento em edição não salvo</b> — “${esc(r.w.nome || 'sem nome')}”, ${r.w.sel.length} atividade(s), guardado em ${new Date(r.ts).toLocaleString('pt-BR')}.
    <button class="btn" data-pl-rasc-retomar>Retomar</button> <button class="btn" data-pl-rasc-descartar>Descartar rascunho</button></div>`;
}
// fecha o assistente; com alterações pede confirmação (nunca perde o que foi digitado por clique acidental)
function plWizFechar(forcar) {
  const w = PL.wiz;
  if (w && w._sujo && !forcar && !confirm('Fechar o planejamento sem salvar? O que você preencheu fica guardado como rascunho neste navegador.')) return false;
  if (forcar || !(w && w._sujo)) plRascunhoLimpar();
  document.getElementById('plModal')?.remove(); PL.wiz = null;
  return true;
}
function plWizValidar(passo) {
  const w = PL.wiz;
  if (passo >= 1) {
    if (!w.nome.trim()) return 'Dê um nome ao planejamento.';
    if (!ehISO(w.inicio) || !ehISO(w.fim)) return 'Informe o início e o fim da execução.';
    if (w.fim < w.inicio) return 'O fim da execução não pode ser antes do início.';
    if (w._semEmp && !(w.empresas || []).length) return 'Escolha a empresa executora (ou "Todas as empresas").';
  }
  if (passo >= 2 && !w.sel.size) return 'Marque ao menos uma atividade.';
  if (passo >= 3) {
    for (const it of w.sel.values()) {
      if (it.pessoas !== '' && it.pessoas != null && (!Number.isInteger(Number(it.pessoas)) || Number(it.pessoas) < 0 || Number(it.pessoas) > 10000)) return `${it.atividade}: informe pessoas em número inteiro entre 0 e 10000.`;
      const erroEquip = plEquipValidar(it); if (erroEquip) return `${it.atividade}: ${erroEquip}`;
      if (!(Number(it.qtd) > 0)) return `${it.atividade}: informe a quantidade (How much).`;
      if (!ehISO(it.inicio) || !ehISO(it.fim) || it.fim < it.inicio) return `${it.atividade}: confira o início e o fim (When).`;
      if (!String(it.empresa || '').trim()) return `${it.atividade}: selecione a empresa que irá executar (Who).`;
      if (plWizEmps().length) { const fora = String(it.empresa).split(/\s*\/\s*/).filter(e => e && !plWizEmps().some(x => normEmp(x) === normEmp(e))); if (fora.length) return `${it.atividade}: ${fora.join(', ')} não é empresa executora deste plano (${plWizEmps().join(' / ')}).`; }
      if (Array.isArray(it.divisao) && it.divisao.length >= 2) {
        const soma = it.divisao.reduce((t, d) => t + (Number(d.qtd) || 0), 0), dif = Number(it.qtd) - soma;
        for (const d of it.divisao) {
          const di = d.inicio || it.inicio, df = d.fim || it.fim;
          if (!ehISO(di) || !ehISO(df) || df < di) return `${it.atividade} — ${d.empresa}: confira o início e o fim (When) da empresa.`;
          if (di < it.inicio || df > it.fim) return `${it.atividade} — ${d.empresa}: o período da empresa (${fdA(di)} a ${fdA(df)}) precisa ficar dentro do período da atividade (${fdA(it.inicio)} a ${fdA(it.fim)}).`;
        }
        if (Math.abs(dif) > Math.max(0.01, Number(it.qtd) * 0.005)) return `${it.atividade}: a divisão por empresa soma ${plFmt(soma, it.unidade)} ${it.unidade} e a quantidade é ${plFmt(it.qtd, it.unidade)} ${it.unidade} — ajuste a produção de cada empresa.`;
      }
    }
  }
  return '';
}
// rascunho = true: salva no sistema o que já foi preenchido (só nome e período são obrigatórios) com status "rascunho"; fora dos painéis até ser publicado.
async function plWizSalvar(rascunho) {
  const w = PL.wiz, erro = rascunho ? plWizValidar(1) : plWizValidar(3);
  if (erro) return plWizMsg(erro, true);
  const status = rascunho ? 'rascunho' : (w.status === 'rascunho' ? 'ativo' : w.status);   // publicar um rascunho o torna ativo
  const plano = { id: w.id || '', nome: w.nome.trim(), inicio: w.inicio, fim: w.fim, responsavel: w.responsavel.trim(), objetivo: w.objetivo.trim(), status, empresas: plWizEmps().slice(),
    itens: [...w.sel.values()].map(i => ({ ...i, prioridade: plPrioridade(i).valor, equipamentos: Array.isArray(i.equipamentos) ? i.equipamentos.map(e => ({...e, quantidade:Number(e.quantidade),inicio:e.periodo_manual?e.inicio:i.inicio,fim:e.periodo_manual?e.fim:i.fim})) : null, pessoas: i.pessoas === '' || i.pessoas == null ? null : Number(i.pessoas), qtd: Number(i.qtd) || 0, peso: Number(i.peso) > 0 ? Number(i.peso) : 1, custo: i.custo === '' || i.custo == null ? null : Number(i.custo), meta_dia: Number(i.meta_dia) > 0 ? Number(i.meta_dia) : null,
      divisao: Array.isArray(i.divisao) && i.divisao.length >= 2 ? i.divisao.map(d => ({ empresa: d.empresa, qtd: Number(d.qtd) || 0, valor: d.valor === '' || d.valor == null ? null : Number(d.valor), valor_manual: !!d.valor_manual, como: d.como || '', inicio: d.inicio || i.inicio || '', fim: d.fim || i.fim || '', quando_manual: !!d.quando_manual })) : [] })) };
  try {
    const r = await postar(API + 'planos', { plano });
    await plCarregar(true);
    PL.sel = r.id || w.id; PL.vista = 'resumo'; PL.atv = ''; PL.sub = 'planos';
    plWizFechar(true);
    toast(rascunho ? 'Rascunho salvo ' + ONDE + ' — continue quando quiser em Planos 5W2H.' : 'Planejamento salvo ' + ONDE);
    renderPlanejamento();
  } catch (e) { plWizMsg(e.message || 'Erro ao salvar.', true); }
}

// ---------------------------------------------------------------- exportação
function plCsv(pl) {
  const c = plCalc(pl), q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, linhas = [];
  linhas.push(['Planejamento', pl.nome, 'Período', `${fdA(pl.inicio)} a ${fdA(pl.fim)}`, 'Referência', fdA(c.baseRef)].map(q).join(';'));
  linhas.push(['Atividade', 'Frente', 'O quê', 'Por quê', 'Onde', 'Início', 'Fim', 'Quem', 'Como', 'Un', 'Qtd plano', 'Realizado', 'Falta', 'Custo (R$)', 'Situação', 'Pessoas/dia', 'Equipamentos', 'Prioridade'].map(q).join(';'));
  c.itens.forEach(x => { const it = x.it; linhas.push([it.atividade, it.frente, it.o_que, it.por_que, it.onde, fdA(it.inicio), fdA(it.fim), it.quem, it.como, it.unidade, nf(it.qtd, 2), nf(x.realAc, 2), nf(x.falta, 2), it.custo ?? '', x.status, it.pessoas ?? '', typeof plEquipResumo === 'function' ? plEquipResumo(it) : '', plPrioridade(it).nome].map(q).join(';')); });
  linhas.push('');
  linhas.push(['Divisão por dia útil', ...c.diasPlano.map(fdA)].map(q).join(';'));
  c.itens.forEach(x => {
    linhas.push([x.it.atividade + ' (planejado)', ...c.diasPlano.map(d => nf(x.mapaPlan.get(d) || 0, 2))].map(q).join(';'));
    linhas.push([x.it.atividade + ' (realizado)', ...c.diasPlano.map(d => d <= c.base ? nf(x.real.get(d) || 0, 2) : '')].map(q).join(';'));
  });
  const blob = new Blob(['﻿' + dataBR(linhas.join('\r\n'))], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `planejamento-${pl.nome.replace(/[^\w\-]+/g, '_')}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------- auditoria: de onde vem o realizado
// Clicar no número "Realizado no período" abre uma janela com a origem dele: colunas lançadas na grade (empresa, coluna, frente), atividades e
// apontamentos do catálogo do BM, os dias com lançamento e a regra que o sistema aplicou. Só mostra o que está DENTRO do período.
function plOrigemRealizado(a, ini, fim, todas, emps) {
  const it = a.it, base = plBase(), lim = minD(fim, base), dentro = d => d >= ini && d <= lim;
  const sel = emps && emps.length ? new Set(emps.map(normEmp)) : null, daSel = n => !sel || sel.has(normEmp(n));
  const fontes = ganServicosFonte(it), grade = [], bm = [];
  const atsCat = it._bmAt ? (it._bmAts || [it._bmAt]) : null;   // atividade do catálogo: a coluna da grade é a do campo controle de cada empresa
  M.empresas.filter(e => daSel(e.nome)).forEach(e => {
    const cols = atsCat ? [...new Map(atsCat.filter(at => normEmp(at.empresa) === normEmp(e.nome)).flatMap(at => {   // coluna da grade da atividade: campo controle ou a coluna que o Gantt lê (ganCatControle)
        if (at.controle) { const col = colDe(e, at.controle), sv = col && (e.servicos || []).find(x => x.col === col); return sv ? [sv] : []; }
        const ctl = typeof ganCatControle === 'function' ? ganCatControle(at) : '';
        return ctl ? (e.servicos || []).filter(x => ganNorm(x.nome) === ganNorm(ctl)) : [];
      }).map(sv => [sv.col, sv])).values()]
      : it._eclusa || ehFrenteAnexa(it.frente) ? servicosDaFrente(e, it)
      : (e.servicos || []).filter(s => fontes.some(f => ganServicoCombina(f, s.nome) && servicoLancadoPermitido(s, f, it.frente)));
    cols.forEach(s => {
      const f = it._eclusa && eclusaTipoServico(s.nome) === 'junta' ? eclusaFracao(it._eclusa) : 1;
      let per = 0, ac = 0;
      const dias = [];
      Object.keys(e.registros || {}).sort().forEach(d => {
        const v = e.registros[d].v[s.col];
        if (typeof v !== 'number' || !(v > 0) || d > base) return;
        ac += v * f;
        if (dentro(d)) { per += v * f; dias.push(d); }
      });
      if (per || ac || todas) grade.push({ empresa: e.nome, coluna: s.nome, col: s.col, frente: s.frente, per, ac, dias, junta: f !== 1 });
    });
  });
  const ats = it._bmAt ? (it._bmAts || [it._bmAt]) : it._eclusa ? bmTab('bm_atividades').filter(x => eclusaCodigos(it._eclusa).includes(x.codigo))
    : ehFrenteAnexa(it.frente) || ganBmAtividadesEspecificas(it).length ? ganBmAtividadesEspecificas(it) : ganBmAtividades(it);   // anexo: só as atividades do BM da própria frente (como plSerieReal)
  ats.filter(at => daSel(at.empresa)).forEach(at => {
    let per = 0, ac = 0;
    const dias = [];
    bmTab('bm_apontamentos').forEach(x => {
      if (x.empresa !== at.empresa || x.codigo !== at.codigo || !x.data || x.data > base || !((Number(x.quantidade) || 0) > 0)) return;
      ac += Number(x.quantidade);
      if (dentro(x.data)) { per += Number(x.quantidade); dias.push(x.data); }
    });
    if (per || ac || todas) bm.push({ empresa: at.empresa, codigo: at.codigo, atividade: `${at.item_desc || ''} — ${at.atividade || ''}`, un: at.unidade || '', per, ac, dias: dias.sort() });
  });
  const so = sel ? plSerieDoItem({ empresa: emps.join(' / ') }, a) : null, serie = so && so.restrito ? so.serie : plSerieReal(a);   // mesmo número que o plano mostra para a empresa
  const usado = soma0(serie.filter(([d]) => dentro(d)), ([, v]) => v);
  const regra = it._eclusa ? 'Eclusa – vigas/joists: vale o MAIOR entre as colunas de vigas/joists lançadas na grade e os apontamentos do catálogo do BM (EJ-3.3.1-01 / -03); nunca a soma das duas fontes.'
    : it.bm_percentual ? 'Item em %: vale o avanço das atividades do BM da frente (Eclusa), ponderado pelo peso de cada atividade.'
    : ehFrenteAnexa(it.frente) ? 'Frente anexa: só contam colunas da própria frente (e atividades do BM dela). Produção do galpão ou de outro anexo com nome parecido NÃO entra.'
    : 'Galpão: vale a maior fonte entre lançamentos da grade + BM por atividade, resumo do BM e apontamentos de montagem (nunca a soma entre fontes). Colunas e atividades do BM de anexos (Eclusa, Portaria, Marquise…) NÃO entram.';
  return { a, ini, lim, grade, bm, usado, regra, gradeTot: soma0(grade, g => g.per), bmTot: soma0(bm, b => b.per) };
}
// Lançado acima do contrato: a série das fases corta no contrato (o excedente some), então o excesso só aparece olhando o lançamento bruto
// (grade e BM) de toda a obra. Compara com o contrato somado das fases do mesmo serviço (fase 1 + fase 2); itens em % ficam de fora.
function plExcessos() {
  const ats = plAtividades();
  if (PL._exc && PL._exc.atv === ats) return PL._exc.mapa;
  const grupos = new Map(), mapa = new Map();
  ats.filter(a => !a.it.bm_percentual).forEach(a => {
    const k = (ehFrenteAnexa(a.it.frente) ? ganNorm(a.frente) + '|' : '') + ganNorm(a.it.servico);
    const g = grupos.get(k) || { qtd: 0, itens: [] };
    g.qtd += a.qtd; g.itens.push(a); grupos.set(k, g);
  });
  grupos.forEach(g => {
    const os = g.itens.map(a => plOrigemRealizado(a, '2000-01-01', '2099-12-31'));
    const grade = Math.max(...os.map(o => o.gradeTot)), bm = Math.max(...os.map(o => o.bmTot));
    const lanc = Math.max(grade, bm);
    if (g.qtd > 0 && lanc > g.qtd * 1.02 + 1e-9) g.itens.forEach(a => mapa.set(a.chave, { lancado: lanc, contrato: g.qtd, fonte: grade >= bm ? 'grade' : 'BM', fases: g.itens.length > 1 }));
  });
  PL._exc = { atv: ats, mapa };
  return mapa;
}
const plExcessoHtml = (a, ini = '2000-01-01', fim = '2099-12-31') => {
  const e = plExcessos().get(a.chave);
  return e ? `<div class="nota valor-neg"><button class="btn-link pl-audit-val" data-pl-audit="${esc(a.chave)}" data-ini="${ini}" data-fim="${fim}" title="Ver de onde vem o lançamento">⚠ lançado ${plFmt(e.lancado, a.unidade)} ${esc(a.unidade)} (${e.fonte}) > contrato ${plFmt(e.contrato, a.unidade)}${e.fases ? ' (fases somadas)' : ''}</button></div>` : '';
};
// ---------------------------------------------------------------- qualidade dos dados
// Reúne o que costuma quebrar o realizado: lançado acima do contrato, grade × BM divergentes, colunas lançadas que não alimentam nenhuma atividade,
// atividades sem nenhuma fonte de lançamento ligada e apontamentos do BM sem atividade no cronograma.
function plQualidade() {
  const ats = plAtividades(), itens = [], usadasGrade = new Set(), usadasBm = new Set(), grupos = new Map();
  const origens = ats.map(a => ({ a, o: plOrigemRealizado(a, '2000-01-01', '2099-12-31', true) }));
  origens.forEach(({ a, o }) => {
    o.grade.forEach(g => usadasGrade.add(g.empresa + '|' + g.col));
    o.bm.forEach(b => usadasBm.add(b.empresa + '|' + b.codigo));
    if (a.it.bm_percentual) return;
    const k = (ehFrenteAnexa(a.it.frente) ? ganNorm(a.frente) + '|' : '') + ganNorm(a.it.servico);
    const g = grupos.get(k) || { qtd: 0, grade: 0, bm: 0, itens: [] };
    g.qtd += a.qtd; g.grade = Math.max(g.grade, o.gradeTot); g.bm = Math.max(g.bm, o.bmTot); g.itens.push(a); grupos.set(k, g);
  });
  const sev = { alta: 0, media: 1, baixa: 2 };
  grupos.forEach(g => {
    const a = g.itens[0], un = a.unidade, lanc = Math.max(g.grade, g.bm), nome = g.itens.map(x => x.nome + ' · ' + cap(x.frente)).join(' + ');
    if (g.qtd > 0 && lanc > g.qtd * 1.02 + 1e-9)
      itens.push({ sev: 'alta', tipo: 'Lançado acima do contrato', alvo: nome, chave: a.chave, chaves: g.itens.map(x => x.chave), det: `lançado ${plFmt(lanc, un)} ${un} (${g.grade >= g.bm ? 'grade' : 'BM'}) > contrato ${plFmt(g.qtd, un)} ${un}${g.itens.length > 1 ? ' (fases somadas)' : ''}; o sistema corta no contrato`, como: 'Conferir lançamentos duplicados, unidade (m² × telhas) ou o contrato do cronograma.' });
    if (g.grade > 1e-9 && g.bm > 1e-9 && Math.abs(g.grade - g.bm) / Math.max(g.grade, g.bm) > .10)
      itens.push({ sev: 'alta', tipo: 'Grade × BM divergentes', alvo: nome, chave: a.chave, chaves: g.itens.map(x => x.chave), det: `grade ${plFmt(g.grade, un)} ${un} × BM ${plFmt(g.bm, un)} ${un} (${nf(Math.abs(g.grade - g.bm) / Math.max(g.grade, g.bm) * 100, 0)}% de diferença); vale o maior, nunca a soma`, como: 'Alinhar o apontamento do BM com o lançamento da grade.' });
  });
  origens.forEach(({ a, o }) => {
    if (!o.grade.length && !o.bm.length && !a.it.bm_percentual)
      itens.push({ sev: 'baixa', tipo: 'Atividade sem fonte de lançamento', alvo: `${a.nome} · ${cap(a.frente)}`, chave: a.chave, chaves: [a.chave], det: 'nenhuma coluna da grade nem atividade do catálogo do BM está ligada: nunca receberá realizado', como: 'Criar/renomear a coluna da empresa ou ligar a atividade ao catálogo do BM.' });
  });
  const base = plBase();
  M.empresas.forEach(e => (e.servicos || []).forEach(sv => {
    if (usadasGrade.has(e.nome + '|' + sv.col)) return;
    let t = 0;
    Object.keys(e.registros || {}).forEach(d => { const v = e.registros[d].v[sv.col]; if (typeof v === 'number' && v > 0 && d <= base) t += v; });
    if (t > 0) itens.push({ sev: 'media', tipo: 'Coluna lançada sem atividade', alvo: `${e.nome} · ${sv.nome}`, det: `${plFmt(t, '')} lançados na frente ${cap(sv.frente || '—')} não alimentam nenhuma atividade do cronograma`, como: 'Se for produção de cronograma, ligar à atividade (nome da coluna); se for apoio, ignorar.' });
  }));
  bmTab('bm_atividades').forEach(at => {
    if (usadasBm.has(at.empresa + '|' + at.codigo) || ganEhFiscalizacao(at)) return;
    let t = 0;
    bmTab('bm_apontamentos').forEach(x => { if (x.empresa === at.empresa && x.codigo === at.codigo && x.data && x.data <= base) t += Number(x.quantidade) || 0; });
    if (t > 0) itens.push({ sev: 'media', tipo: 'Apontamento do BM sem atividade', alvo: `${at.empresa} · ${at.codigo} — ${at.item_desc || ''} ${at.atividade || ''}`, det: `${plFmt(t, '')} ${at.unidade || ''} apontados no BM não entram em nenhuma atividade do cronograma`, como: 'Ligar a atividade do catálogo ao cronograma (nome do serviço).' });
  });
  try { plAuditoriaContratos().forEach(i => itens.push(i)); } catch (err) { console.error('Auditoria de contratos', err); }
  return itens.sort((x, y) => sev[x.sev] - sev[y.sev] || x.tipo.localeCompare(y.tipo) || x.alvo.localeCompare(y.alvo));
}
// Auditoria de CONTRATOS e da coerência catálogo × cronograma × produção (31/12/2026). Cada pendência traz as chaves das atividades do plano afetadas.
//  • contrato das montadoras (EJ + CMM + Globo, numeração da obra) × contrato da fiscalização da mesma atividade (empresa medida pelo avanço);
//  • realizado acima do contratado na atividade de uma empresa (a medição corta em 100%);
//  • produção lançada antes do início previsto no cronograma (datas do Gantt desatualizadas) e atividade com produção sem datas;
//  • atividade com quantidade e sem valor no catálogo (não entra no físico-financeiro).
function plAuditoriaContratos() {
  const base = plBase(), out = [], ats = plAtividades();
  const chaveDoPlano = cod => { const a = ats.find(x => (x.codigos || []).includes(cod)); return a ? a.chave : null; };
  const cat = bmTab('bm_atividades').filter(a => a.codigo);
  const mont = new Map(), fisc = new Map();
  cat.forEach(a => {
    if (ganEhFiscalizacao(a)) {
      const f = bmAvancoFontes(a);
      if (f.length === 1) { const k = f[0] + '|' + ganCatUn(a.unidade); (fisc.get(k) || fisc.set(k, []).get(k)).push(a); }
      return;
    }
    const k = ganCatCodigo(a) + '|' + ganCatUn(a.unidade); (mont.get(k) || mont.set(k, []).get(k)).push(a);
  });
  fisc.forEach((fs, k) => {
    const ms = mont.get(k); if (!ms) return;
    const qm = soma0(ms, a => Number(a.qtd) || 0), qf = soma0(fs, a => Number(a.qtd) || 0);
    if (qf > 0 && Math.abs(qm - qf) > Math.max(0.5, qf * 0.01)) {
      const un = ms[0].unidade || '';
      out.push({ sev: 'media', tipo: 'Contrato das montadoras × fiscalização', alvo: `${ms[0].atividade} · ${k.split('|')[0]} (${cap(ms[0].item_desc || '').slice(0, 50)})`, chave: chaveDoPlano(ms[0].codigo), chaves: ms.map(a => chaveDoPlano(a.codigo)).filter(Boolean),
        det: `montadoras ${ms.map(a => `${a.empresa} ${plFmt(Number(a.qtd) || 0, un)}`).join(' + ')} = ${plFmt(qm, un)} ${un} × fiscalização ${fs.map(a => a.empresa + ' ' + plFmt(Number(a.qtd) || 0, un)).join(' + ')} ${un}`,
        como: 'Conferir a quantidade contratada no catálogo de atividades (Medição › Catálogo) das montadoras ou da fiscalização; o planejamento e o cronograma usam a soma das montadoras.' });
    }
  });
  const cache = new Map();
  cat.filter(a => !ganEhFiscalizacao(a) && Number(a.qtd) > 0).forEach(a => {
    const r = bmRealizado(a, base), q = Number(a.qtd) || 0, un = a.unidade || '', ch = chaveDoPlano(a.codigo);
    if (r > q * 1.005 + 1e-9) out.push({ sev: 'alta', tipo: 'Realizado acima do contratado', alvo: `${a.empresa} · ${a.codigo} — ${a.atividade}`, chave: ch, chaves: [ch].filter(Boolean),
      det: `lançado ${plFmt(r, un)} ${un} > contratado ${plFmt(q, un)} ${un} (${nf(r / q * 100, 0)}%); a medição corta em 100%`, como: 'Conferir lançamentos em duplicidade, a unidade ou ajustar a quantidade da atividade (aditivo ou transferência de saldo).' });
    let v = 0; try { v = pjValorCatalogo([a], 'RÓTULA', cache).total; } catch (e) { v = 1; }
    if (!(v > 0)) out.push({ sev: 'baixa', tipo: 'Atividade sem valor no catálogo', alvo: `${a.empresa} · ${a.codigo} — ${a.atividade}`, chave: ch, chaves: [ch].filter(Boolean), det: `${plFmt(q, un)} ${un} contratados com valor R$ 0,00 (peso ou valor do item zerado): não gera previsto nem medido no físico-financeiro`, como: 'Informar o peso da atividade e o valor do item em Medição › Catálogo de atividades.' });
  });
  let gl = []; const fa = faseFiltro; faseFiltro = '';
  try { gl = ganCatalogoLinhas(base, 'geral') || []; } catch (e) { gl = []; } finally { faseFiltro = fa; }
  gl.forEach(l => {
    const it = l.it, nome = `${cap(it.servico)} · ${it._ganCodigo} (${cap(it._ganBaseFrente || it.frente)})`, chs = [...new Set((it._ganAtividades || []).map(a => chaveDoPlano(a.codigo)).filter(Boolean))];
    if (l.realAc > 0 && (!it.inicio_plan || !it.prazo)) out.push({ sev: 'media', tipo: 'Produção sem datas no cronograma', alvo: nome, chave: chs[0] || null, chaves: chs, det: `${plFmt(l.realAc, it.unidade)} ${it.unidade} lançados, mas a atividade não tem início e prazo no cronograma: fica sem previsto no planejamento e no físico-financeiro`, como: 'Informar as datas em Cronograma (Gantt) › Alterar datas ou importar o cronograma.' });
    else if (l.ri && it.inicio_plan && l.ri < add(it.inicio_plan, -7)) out.push({ sev: 'baixa', tipo: 'Produção antes do início previsto', alvo: nome, chave: chs[0] || null, chaves: chs, det: `primeiro lançamento em ${fd(l.ri)} e início previsto em ${fd(it.inicio_plan)} (prazo ${fd(it.prazo)}); ${nf(l.pctReal * 100, 0)}% executado`, como: 'Atualizar as datas do cronograma para refletir o que já foi executado.' });
  });
  return out;
}
// Contratos por empresa (catálogo de atividades): valor, atividades com quantidade, medido até a data e saldo.
function plContratosEmpresas(base = plBase()) {
  const emps = [...new Set(bmTab('bm_atividades').map(a => a.empresa).filter(Boolean))];
  return emps.map(emp => {
    let V = 0, med = 0, nAt = 0;
    try { bmItens(emp, base).forEach(bi => { const vi = Number(bi.valor && bi.valor['RÓTULA']) || 0; V += vi; med += (bi.pct || 0) * vi; nAt += (bi.ats || []).filter(x => Number(x.a.qtd) > 0).length; }); } catch (e) { }
    return { emp, V, med, saldo: Math.max(0, V - med), nAt, fisc: typeof bmEhAvanco === 'function' && bmEhAvanco(emp) };
  }).sort((a, b) => b.V - a.V);
}
// Pendências que afetam as atividades dos planos informados (as de coluna/apontamento sem atividade não têm chave e ficam de fora)
function plQualidadeDosPlanos(planos) {
  const ch = new Set((planos || []).flatMap(p => (p.itens || []).map(i => i.chave)));
  return plQualidade().filter(i => (i.chaves || []).some(k => ch.has(k)));
}
function plSeloQualidade(itens, comLink) {
  const n = s => itens.filter(i => i.sev === s).length;
  const ver = comLink ? ' <button class="btn-link pl-audit-val" data-pl-ir-qual>ver pendências</button>' : '';
  if (!itens.length) return `<span class="farol f-verde" title="Nenhuma pendência de dados nas atividades deste plano">DADOS CONSISTENTES</span>${comLink ? ver : ''}`;
  return `<span class="farol f-${n('alta') ? 'vermelho' : n('media') ? 'amarelo' : 'pendente'}" title="Pendências de dados que afetam estas atividades">${itens.length} PENDÊNCIA(S) DE DADOS</span> <span class="nota">${n('alta')} alta(s) · ${n('media')} média(s) · ${n('baixa')} baixa(s)</span>${ver}`;
}
// Conferência do que foi LANÇADO × o que aparece como avanço no plano (Planejamento). Para cada atividade do catálogo do BM com apontamento e para cada coluna da grade com produção:
// diz se o lançamento entra no plano, em qual atividade/linha ele conta, e quando NÃO conta (sem atividade no plano, lançado depois da data de referência, plano mostra menos que o lançado).
function plConferirLancamentos() {
  const ats = plAtividades(), base = plBase(), tol = 0.005, linhas = [];
  const donosBm = new Map(), usadasGrade = new Set();
  ats.forEach(a => {
    const o = plOrigemRealizado(a, '2000-01-01', '2099-12-31', true);
    o.bm.forEach(b => { const k = b.empresa + '|' + b.codigo; (donosBm.get(k) || donosBm.set(k, []).get(k)).push(a); });
    o.grade.forEach(g => usadasGrade.add(g.empresa + '|' + g.col));
  });
  const nomeDono = a => `${a.nome} · ${cap(a.frente || '')}${a.it && a.it.bm_percentual ? ' (linha em %)' : ''}`;
  bmTab('bm_atividades').filter(at => !ganEhFiscalizacao(at)).forEach(at => {   // fiscalização acompanha o avanço da obra: não é lançamento de execução
    let tot = 0, ate = 0, fut = 0, ultima = '';
    bmTab('bm_apontamentos').forEach(x => {
      if (x.empresa !== at.empresa || x.codigo !== at.codigo || !x.data) return;
      const q = Number(x.quantidade) || 0;
      if (!(q > 0)) return;
      tot += q;
      if (x.data <= base) { ate += q; if (x.data > ultima) ultima = x.data; } else fut += q;
    });
    if (!(tot > 0)) return;
    const un = at.unidade || '', rot = `${at.empresa} · ${at.codigo} — ${at.item_desc || ''} ${at.atividade || ''}`.replace(/\s+/g, ' ').trim();
    const donos = donosBm.get(at.empresa + '|' + at.codigo) || [], proprio = ats.find(a => (a.codigos || [a.codigo]).includes(at.codigo));
    const linha = (sev, situ, onde, plano, como) => linhas.push({ sev, origem: 'BM', alvo: rot, lancado: ate, un, plano, situ, onde, como, chave: proprio ? proprio.chave : (donos[0] ? donos[0].chave : '') });
    if (!donos.length) {
      if (ate > 0) linha('alta', 'NÃO CONTA', 'nenhuma atividade do plano', 0, 'A atividade não está em nenhum planejamento. Inclua a atividade (ou a linha do cronograma que a cobre) no plano; enquanto isso o avanço não aparece.');
    } else if (proprio) {
      const esperado = Math.min(ate, proprio.qtd > 0 ? proprio.qtd : ate);
      if (ate > 0 && proprio.realAc + tol < esperado) linha('alta', 'PLANO MOSTRA MENOS', nomeDono(proprio), proprio.realAc, 'O plano mostra menos que o lançado. Confira se a data do lançamento é anterior à data de referência e se a atividade/empresa está correta.');
      else if (ate > 0 && donos.length > 1) linha('media', 'CONTA TAMBÉM EM OUTRA LINHA', donos.map(nomeDono).join(' + '), proprio.realAc, 'Além da atividade, o mesmo lançamento alimenta outra linha do plano (em %). Está certo se a linha em % representa o conjunto.');
    } else if (ate > 0) {
      linha('media', 'CONTA SÓ EM OUTRA LINHA', donos.map(nomeDono).join(' + '), donos.every(d => d.it && d.it.bm_percentual) ? `${nf(Math.max(...donos.map(d => d.realAc)), 1)} % da linha` : soma0(donos, d => d.realAc), 'O lançamento alimenta a linha acima, mas esta atividade não é um item do plano (por isso não mostra avanço próprio). Se quer vê-la individualmente, inclua-a no planejamento.');
    }
    if (fut > 0) linhas.push({ sev: 'media', origem: 'BM', alvo: rot, lancado: fut, un, plano: 0, situ: 'LANÇADO DEPOIS DA REFERÊNCIA', onde: `data de referência ${fdA(base)}`, como: `${plFmt(fut, un)} ${un} têm data posterior à data de referência e só entram no avanço quando a referência chegar nessa data.`, chave: proprio ? proprio.chave : '' });
  });
  M.empresas.forEach(e => (e.servicos || []).forEach(sv => {
    let ate = 0, fut = 0;
    Object.keys(e.registros || {}).forEach(d => { const v = e.registros[d].v[sv.col]; if (typeof v === 'number' && v > 0) { if (d <= base) ate += v; else fut += v; } });
    if (ate > 0 && !usadasGrade.has(e.nome + '|' + sv.col))
      linhas.push({ sev: 'alta', origem: 'Grade', alvo: `${e.nome} · ${sv.nome} (${cap(sv.frente || '—')})`, lancado: ate, un: '', plano: 0, situ: 'NÃO CONTA', onde: 'nenhuma atividade do plano', como: 'A coluna da grade não está ligada a nenhuma atividade do plano. Lance na atividade do catálogo do BM correspondente (ou ligue o serviço ao cronograma).', chave: '' });
    if (fut > 0) linhas.push({ sev: 'media', origem: 'Grade', alvo: `${e.nome} · ${sv.nome} (${cap(sv.frente || '—')})`, lancado: fut, un: '', plano: 0, situ: 'LANÇADO DEPOIS DA REFERÊNCIA', onde: `data de referência ${fdA(base)}`, como: 'Há produção com data posterior à data de referência: só entra no avanço quando a referência chegar nessa data.', chave: '' });
  }));
  const ordem = { alta: 0, media: 1, baixa: 2 };
  return linhas.sort((x, y) => ordem[x.sev] - ordem[y.sev] || x.situ.localeCompare(y.situ) || x.alvo.localeCompare(y.alvo));
}
function plConferenciaHtml() {
  const L = plConferirLancamentos(), n = s => L.filter(x => x.sev === s).length, base = plBase();
  const cor = s => s === 'alta' ? 'vermelho' : 'amarelo';
  const corpo = L.length ? `<div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Situação</th><th>Origem</th><th>Atividade / coluna lançada</th><th class="n">Lançado (até a referência)</th><th class="n">Avanço no plano</th><th>Onde conta</th><th>O que fazer</th><th></th></tr></thead><tbody>` +
    L.map(x => `<tr><td><span class="farol f-${cor(x.sev)}">${esc(x.situ)}</span></td><td>${x.origem}</td><td><b>${esc(x.alvo)}</b></td><td class="n">${plFmt(x.lancado, x.un)} ${esc(x.un)}</td><td class="n">${typeof x.plano === 'string' ? esc(x.plano) : plFmt(x.plano, x.un) + ' ' + esc(x.un)}</td><td>${esc(x.onde)}</td><td class="nota">${esc(x.como)}</td>
      <td>${x.chave ? `<button class="btn" data-pl-audit="${esc(x.chave)}" data-ini="2000-01-01" data-fim="2099-12-31">Ver origem</button>` : ''}</td></tr>`).join('') + '</tbody></table></div>'
    : '<p class="vazio">Tudo o que foi lançado até a data de referência aparece no avanço do plano.</p>';
  return `<div class="bloco"><div class="bloco-cab"><div><h2>Lançado × avanço no plano — conferência</h2><span class="nota">Compara tudo o que foi lançado (grade de Lançamentos e apontamentos do BM) até a data de referência (${fdA(base)}) com o avanço que o plano mostra. Só aparece o que NÃO fecha.</span></div>
    <span class="nota">${n('alta')} não conta(m) ou diferente(s) · ${n('media')} para conferir</span></div>${corpo}</div>`;
}
// Quadro "Contratos por empresa" (Qualidade dos dados e Cronograma físico-financeiro)
function plContratosHtml(base) {
  let cs = []; try { cs = plContratosEmpresas(base); } catch (e) { return ''; }
  if (!cs.length) return '';
  const T = cs.reduce((t, c) => ({ V: t.V + c.V, med: t.med + c.med, saldo: t.saldo + c.saldo, nAt: t.nAt + c.nAt }), { V: 0, med: 0, saldo: 0, nAt: 0 });
  return `<div class="bloco"><div class="bloco-cab"><h2>Contratos por empresa</h2><span class="nota">Valor do catálogo de atividades (contrato RÓTULA) e o que já foi medido até ${fdA(base || plBase())}. Empresa de fiscalização é medida pelo avanço da obra e não tem quantidade física própria.</span></div>
    <div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Empresa</th><th>Tipo</th><th class="n">Atividades com quantidade</th><th class="n">Valor do contrato</th><th class="n">Medido acumulado</th><th class="n">% medido</th><th class="n">Saldo a medir</th></tr></thead><tbody>` +
    cs.map(c => `<tr><td><b>${esc(c.emp)}</b></td><td>${c.fisc ? 'Fiscalização (avanço da obra)' : 'Execução'}</td><td class="n">${c.nAt}</td><td class="n">${rs2(c.V)}</td><td class="n">${rs2(c.med)}</td><td class="n">${c.V ? nf(c.med / c.V * 100, 1) : 0}%</td><td class="n">${rs2(c.saldo)}</td></tr>`).join('') +
    `<tr class="total"><td><b>TOTAL</b></td><td></td><td class="n"><b>${T.nAt}</b></td><td class="n"><b>${rs2(T.V)}</b></td><td class="n"><b>${rs2(T.med)}</b></td><td class="n"><b>${T.V ? nf(T.med / T.V * 100, 1) : 0}%</b></td><td class="n"><b>${rs2(T.saldo)}</b></td></tr></tbody></table></div></div>`;
}
function renderQualidadeDados(box) {
  PL._atv = null;
  const itens = plQualidade(), n = s => itens.filter(i => i.sev === s).length, tipos = [...new Set(itens.map(i => i.tipo))];
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const filtro = PL.qual.tipo, vis = itens.filter(i => !filtro || i.tipo === filtro);
  box.innerHTML = plRascunhoBanner() + `<div class="pl-topo"><div><h2 class="pl-titulo">Qualidade dos dados</h2><p class="nota">Tudo que pode distorcer o realizado e o planejamento, reunido num lugar só. Corrija a origem (lançamento, BM ou cronograma) antes de decidir. Dados até ${fdA(plBase())} (data de referência).</p></div></div>
    <div class="tiles">${tile('Gravidade alta', n('alta'), 'acima do contrato e grade × BM', n('alta') ? 'var(--vermelho)' : 'var(--verde)')}${tile('Gravidade média', n('media'), 'contratos divergentes, produção sem datas, lançamentos sem atividade', n('media') ? 'var(--amarelo)' : 'var(--verde)')}${tile('Gravidade baixa', n('baixa'), 'sem fonte, sem valor, datas antes do previsto', n('baixa') ? 'var(--fg3)' : 'var(--verde)')}</div>
    ${plContratosHtml()}
    <div class="bloco"><div class="bloco-cab"><h2>Pendências (${vis.length})</h2><label class="rot-sel">Tipo <select data-pl-qual-tipo><option value="">Todos</option>${tipos.map(t => `<option ${t === filtro ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>` +
    (vis.length ? `<div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Gravidade</th><th>Tipo</th><th>Onde</th><th>O que acontece</th><th>Como corrigir</th><th></th></tr></thead><tbody>` +
      vis.map(i => `<tr><td><span class="farol f-${i.sev === 'alta' ? 'vermelho' : i.sev === 'media' ? 'amarelo' : 'pendente'}">${i.sev.toUpperCase()}</span></td><td>${esc(i.tipo)}</td><td><b>${esc(i.alvo)}</b></td><td>${esc(i.det)}</td><td class="nota">${esc(i.como)}</td>
        <td>${i.chave ? `<button class="btn" data-pl-audit="${esc(i.chave)}" data-ini="2000-01-01" data-fim="2099-12-31">Ver origem</button>` : ''}</td></tr>`).join('') + '</tbody></table></div>'
      : '<p class="vazio">Nenhuma pendência. Os dados estão consistentes.</p>') + '</div>';
  try { const tl = box.querySelector('.tiles'); if (tl) tl.insertAdjacentHTML('afterend', plConferenciaHtml()); }   // conferência lançado × avanço no plano, logo abaixo dos cartões
  catch (err) { console.error('Conferência de lançamentos', err); }
}

// ---------------------------------------------------------------- fluxo da obra: dependências entre as etapas (editável)
// O relatório do planejamento, a cascata de impactos e as perguntas de liberação seguem estas dependências (padrão em planos_doc.js).
function renderFluxoObra(box) {
  const nome = (f, id) => pldEtapa(f, id).nome;
  const bloco = fluxo => {
    const et = PLD_FLUXOS[fluxo].etapas, lay = pldLayout(fluxo, et.map(e => e.id));
    const linhas = et.map((e, k) => {
      const deps = pldDeps(fluxo, e.id), pers = pldDepsPersonalizadas(fluxo, e.id), suc = pldSuc(fluxo, e.id);
      const chips = et.filter(o => o.id !== e.id).map(o => {
        const ciclo = pldAnc(fluxo, o.id).includes(e.id);   // o já depende desta etapa: marcar criaria um ciclo
        return `<label class="pl-chip ${deps.includes(o.id) ? 'on' : ''}" title="${ciclo ? 'Criaria um ciclo: esta etapa já espera por ' + esc(e.nome) : esc(o.nome)}"><input type="checkbox" data-fx-dep data-fluxo="${fluxo}" data-id="${e.id}" data-dep="${o.id}" ${deps.includes(o.id) ? 'checked' : ''} ${ciclo ? 'disabled' : ''}> ${esc(o.nome)}</label>`;
      }).join('');
      const diretos = et.filter(o => pldDeps(fluxo, o.id).includes(e.id)).map(o => o.nome);
      return `<tr><td class="n">${k + 1}</td><td><b>${esc(e.nome)}</b><div class="nota">${lay.main.includes(e.id) ? 'cadeia principal' : '<b>ramo independente</b>'}</div></td><td><div class="pl-chips">${chips}</div></td>
        <td class="nota">${diretos.length ? esc(diretos.join(' · ')) : '—'}${suc.length > diretos.length ? `<div class="nota">+ ${suc.length - diretos.length} indireta(s)</div>` : ''}</td>
        <td>${pers ? `<span class="farol f-amarelo">PERSONALIZADA</span> <button class="btn" data-fx-reset data-fluxo="${fluxo}" data-id="${e.id}">Restaurar padrão</button>` : '<span class="nota">padrão</span>'}</td></tr>`;
    }).join('');
    const ramos = lay.grupos.map(g => g.ids.map(id => nome(fluxo, id)).join(' › ')).join(' | ') || 'nenhum';
    return `<div class="bloco"><div class="bloco-cab"><h2>${esc(PLD_FLUXOS[fluxo].nome)}</h2><button class="btn" data-fx-reset-tudo data-fluxo="${fluxo}">Restaurar o padrão deste fluxo</button></div>
      <p class="nota"><b>Cadeia principal:</b> ${esc(lay.main.map(id => nome(fluxo, id)).join(' › '))}<br><b>Ramos independentes:</b> ${esc(ramos)}</p>
      <div class="tabela-rolagem"><table class="pl-tab pl-fluxo"><thead><tr><th>#</th><th>Etapa</th><th>Depende de (marque o que ela espera)</th><th>Empurra diretamente</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div></div>`;
  };
  box.innerHTML = plRascunhoBanner() + `<div class="pl-topo"><div><h2 class="pl-titulo">Fluxo da obra</h2><p class="nota">Defina de quais etapas cada etapa depende. Etapa que depende só de chegada e descarga do material vira ramo independente: não espera checklist nem cobertura, não é empurrada pela cadeia principal e só empurra o que depende dela. A mudança vale para todos e já é aplicada no relatório do planejamento, nas perguntas de liberação e no efeito cascata dos impactos.</p></div></div>` + bloco('galpao') + bloco('anexo');
}
async function fxSalvar(fluxo, id, deps) {   // deps = lista nova, ou null para restaurar o padrão da etapa; id vazio = restaura o fluxo todo
  const cfg = JSON.parse(JSON.stringify(M.fluxo_config || {}));
  if (!id) delete cfg[fluxo];
  else {
    cfg[fluxo] = cfg[fluxo] || {};
    const pad = (PLD_DEP_PADRAO[fluxo][id] || []).slice().sort().join(',');
    if (deps === null || deps.slice().sort().join(',') === pad) delete cfg[fluxo][id];
    else cfg[fluxo][id] = { dep: deps };
    if (!Object.keys(cfg[fluxo]).length) delete cfg[fluxo];
  }
  try {
    const r = await postar(API + 'fluxo-config', { config: cfg });
    M.fluxo_config = r.config || {};
    toast('Fluxo atualizado.');
  } catch (e) { toast(e.message || 'Não foi possível salvar o fluxo.', true); }
  const y = window.scrollY;
  renderPlanejamento();
  setTimeout(() => window.scrollTo(0, y), 60);
}
document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.dataset || t.dataset.fxDep === undefined) return;
  const { fluxo, id, dep } = t.dataset, atuais = pldDeps(fluxo, id);
  fxSalvar(fluxo, id, t.checked ? [...new Set([...atuais, dep])] : atuais.filter(d => d !== dep));
});
document.addEventListener('click', ev => {
  const t = ev.target, r = t.closest && t.closest('[data-fx-reset]'), rt = t.closest && t.closest('[data-fx-reset-tudo]');
  if (r) fxSalvar(r.dataset.fluxo, r.dataset.id, null);
  else if (rt) fxSalvar(rt.dataset.fluxo, '', null);
});

function plDiasTxt(dias) { return dias.length ? dias.slice(0, 10).map(fd).join(', ') + (dias.length > 10 ? ` … +${dias.length - 10}` : '') : '—'; }
// Empresas da auditoria: a escolhida na tela (plano aberto, Painel, Projeção) ou o Who do item; usuário de empresa vê sempre só a dele.
function plAuditEmps(it, ativ, emp) {
  if (window.USUARIO_RESTRITO) return window.USUARIO_RESTRITO;
  if (emp) return emp;
  const who = plEmpresasDoItem(it, ativ), da = (ativ?.empresas || []).map(normEmp);
  return da.length && who.length && da.some(e => !who.map(normEmp).includes(e)) ? who.join('|') : '';   // Who = todas as empresas da atividade: atividade inteira
}
function plAuditoriaAbrir(chave, ini, fim, empTxt) {
  const a0 = plAtivPorChave(chave);
  if (!a0) return toast('Atividade não encontrada no cronograma.', true);
  const emps = (window.USUARIO_RESTRITO ? [window.USUARIO_RESTRITO] : String(empTxt || '').split('|')).map(x => x.trim()).filter(Boolean);
  const a = emps.length ? (plAtivDaEmpresas(a0, emps) || a0) : a0;
  const o = plOrigemRealizado(a0, ini, fim, false, emps), un = a.unidade;
  const tG = o.grade.length ? `<div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Empresa</th><th>Coluna lançada na grade</th><th>Frente</th><th class="n">No período</th><th class="n">Acumulado na obra</th><th>Dias com lançamento no período</th></tr></thead><tbody>` +
      o.grade.map(g => `<tr><td>${esc(g.empresa)}</td><td>${esc(g.coluna)}${g.junta ? '<div class="nota">coluna única “Vigas e Joists”: parte proporcional ao contrato</div>' : ''}</td><td>${esc(cap(g.frente || ''))}</td><td class="n"><b>${plFmt(g.per, un)}</b></td><td class="n">${plFmt(g.ac, un)}</td><td class="nota">${plDiasTxt(g.dias)}</td></tr>`).join('') +
      `</tbody><tfoot><tr><th colspan="3">Total da grade</th><th class="n">${plFmt(o.gradeTot, un)}</th><th class="n">${plFmt(soma0(o.grade, g => g.ac), un)}</th><th></th></tr></tfoot></table></div>`
    : '<p class="nota">Nenhuma coluna da grade de lançamentos alimenta esta atividade.</p>';
  const tB = o.bm.length ? `<div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Empresa</th><th>Código</th><th>Atividade do catálogo do BM</th><th class="n">No período</th><th class="n">Acumulado na obra</th><th>Dias apontados no período</th></tr></thead><tbody>` +
      o.bm.map(b => `<tr><td>${esc(b.empresa)}</td><td>${esc(b.codigo)}</td><td>${esc(b.atividade)}</td><td class="n"><b>${plFmt(b.per, b.un || un)}</b> ${esc(b.un)}</td><td class="n">${plFmt(b.ac, b.un || un)} ${esc(b.un)}</td><td class="nota">${plDiasTxt(b.dias)}</td></tr>`).join('') +
      '</tbody></table></div><p class="nota">Quantidades do BM na unidade da própria atividade do catálogo.</p>'
    : '<p class="nota">Nenhuma atividade do catálogo do BM está ligada a esta atividade (ou não há apontamentos).</p>';
  let m = document.getElementById('plAudit');
  if (!m) { m = document.createElement('div'); m.id = 'plAudit'; m.className = 'pl-modal-fundo'; document.body.appendChild(m); }
  m.innerHTML = `<div class="pl-modal" role="dialog" aria-modal="true" aria-label="De onde vem o realizado"><div class="pl-modal-cab"><h2>De onde vem o realizado</h2><button class="btn" data-pl-audit-fechar>Fechar</button></div>
    <div class="pl-modal-corpo"><h3>${esc(a.nome)} <span class="nota">${esc(cap(a.frente))}</span></h3>
      ${emps.length ? `<p class="nota"><b>Só da empresa ${esc(emps.join(' / '))}:</b> lançamentos, apontamentos, contrato e realizado desta empresa. As outras empresas da atividade não entram.</p>` : ''}
      <div class="tiles"><div class="tile" style="--c:var(--verde)"><div class="rot"><span>Realizado no período</span></div><div class="val">${plFmt(o.usado, un)} ${esc(un)}</div><div class="sub">${fdA(ini)} a ${fdA(o.lim)}${o.lim < fim ? ' (limitado à data de referência)' : ''}</div></div>
        <div class="tile" style="--c:var(--fg3)"><div class="rot"><span>Contrato</span></div><div class="val">${plFmt(a.qtd, un)} ${esc(un)}</div><div class="sub">acumulado na obra: ${plFmt(a.realAc, un)} ${esc(un)}</div></div></div>
      <p class="nota"><b>Regra aplicada:</b> ${esc(o.regra)}</p>
      ${plExcessoHtml(a, ini, fim) ? '<p class="nota valor-neg">Atenção: o lançamento total desta atividade (toda a obra) passa do contrato — o sistema corta no contrato. Confira lançamentos duplicados, unidade ou contrato desatualizado.</p>' : ''}
      <h4>Lançamentos na grade — dentro do período</h4>${tG}
      <h4>Catálogo de atividades do BM (Medição) — dentro do período</h4>${tB}
      ${o.gradeTot > 0 && o.bmTot > 0 && Math.abs(o.usado - Math.max(o.gradeTot, o.bmTot)) > 1e-6 && Math.abs(o.usado - o.gradeTot - o.bmTot) > 1e-6 ? '<p class="nota">O número usado pelo sistema não é a soma das duas tabelas: ele toma a maior fonte e aplica os limites de fase/contrato.</p>' : ''}</div></div>`;
}
const plAuditoriaFechar = () => document.getElementById('plAudit')?.remove();
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') plAuditoriaFechar(); });

// ---------------------------------------------------------------- eventos
document.addEventListener('click', async ev => {
  const t = ev.target;
  if (t.closest('[data-pl-ir-qual]')) { PL.sub = 'qual'; return mudarAba('plan'); }
  const au = t.closest('[data-pl-audit]');
  if (au) return plAuditoriaAbrir(au.dataset.plAudit, au.dataset.ini, au.dataset.fim, au.dataset.emp);
  if (t.closest('[data-pl-audit-fechar]') || (t.id === 'plAudit' && PL._md === t)) return plAuditoriaFechar();
  const sub = t.closest('[data-pl-sub]');
  if (sub) { PL.sub = sub.dataset.plSub; return renderPlanejamento(); }
  const sp = t.closest('[data-pl-sug-preset]');
  if (sp) { PL.sug.preset = sp.dataset.plSugPreset; PL.sug.sel = null; return renderPlanejamento(); }
  const sg = t.closest('[data-pl-sug-grupo]');
  if (sg) { PL.sug.grupo = sg.dataset.plSugGrupo; return renderPlanejamento(); }
  if (t.closest('[data-pl-sug-todas]')) { PL.sug.sel = null; return renderPlanejamento(); }
  if (t.closest('[data-pl-sug-nenhuma]')) { PL.sug.sel = new Set(); return renderPlanejamento(); }
  if (t.closest('[data-pl-sug-criar]')) return plCriarDaSugestao();
  if (t.closest('[data-pl-novo]')) return plWizNovo();
  const abrir = t.closest('[data-pl-abrir]');
  if (abrir) { PL.sel = abrir.dataset.plAbrir; PL.atv = ''; return renderPlanejamento(); }
  const vista = t.closest('[data-pl-vista]');
  if (vista) { PL.vista = vista.dataset.plVista; return plRenderPainel(); }
  const pl = plPlano(PL.sel);
  if (t.closest('[data-pl-editar]') && pl) return plWizEditar(pl);
  if (t.closest('[data-pl-csv]') && pl) return plCsv(pl);
  const dm = t.closest('[data-pl-diamodo]');
  if (dm) { PL.dia = dm.dataset.plDiamodo; return plRenderPainel(); }
  const dv = t.closest('[data-pl-diavista]');
  if (dv) { PL._diaVista = dv.dataset.plDiavista; return plRenderPainel(); }
  const g = t.closest('[data-pl-gantt]');
  if (g) { PL.atv = PL.atv === g.dataset.plGantt ? '' : g.dataset.plGantt; PL.vista = 'resumo'; return plRenderPainel(); }
  const lin = t.closest('tr[data-pl-linha]');
  if (lin && !t.closest('button')) { PL.atv = lin.dataset.plLinha; const s = $('#plAtv'); if (s) { s.value = PL.atv; const v = plVistaDoPlano(pl); plDesenharCurva(v.pl, v.c); } return; }
  const st = t.closest('[data-pl-status]');
  if (st && pl) {
    try { await postar(API + 'planos', { plano: { ...pl, status: st.dataset.plStatus } }); await plCarregar(true); toast('Planejamento atualizado ' + ONDE); renderPlanejamento(); } catch (e) { toast(e.message, true); }
    return;
  }
  if (t.closest('[data-pl-excluir]') && pl) {
    if (!confirm(`Excluir o planejamento "${pl.nome}"? Isso não apaga produção nem cronograma.`)) return;
    try { await postar(API + 'planos', { excluir: pl.id }); await plCarregar(true); PL.sel = null; toast('Planejamento excluído ' + ONDE); renderPlanejamento(); } catch (e) { toast(e.message, true); }
    return;
  }
  if (t.closest('[data-pl-rasc-retomar]')) return plRascunhoRetomar(false);
  if (t.closest('[data-pl-rasc-descartar]')) { plRascunhoLimpar(); return renderPlanejamento(); }
  // assistente
  const w = PL.wiz;
  if (!w) return;
  if (t.classList?.contains('pl-modal-fundo')) {   // clique no fundo escuro: só fecha se começou E terminou nele e nada foi alterado
    if (PL._md === t && !w._sujo && plWizFechar()) renderPlanejamento();
    return;
  }
  if (t.closest('[data-pl-fechar]')) { if (plWizFechar()) renderPlanejamento(); return; }   // volta à tela já mostrando o banner do rascunho, se houver
  const passo = t.closest('[data-pl-passo]');
  if (passo) {
    const alvo = +passo.dataset.plPasso;
    const erro = alvo > w.passo ? plWizValidar(w.passo) : '';
    if (erro) return plWizMsg(erro, true);
    if (alvo === 3 && w.passo !== 3 && !plWizValidar(2)) plWizPrepararItens();
    w.passo = alvo; plRascunhoSalvar(); return plWizRender();
  }
  if (t.closest('[data-pl-voltar]')) { w.passo = Math.max(1, w.passo - 1); plRascunhoSalvar(); return plWizRender(); }
  if (t.closest('[data-pl-proximo]')) {
    const erro = plWizValidar(w.passo);
    if (erro) return plWizMsg(erro, true);
    if (w.passo === 1) { plAtividades(true); }
    w.passo++;
    if (w.passo === 3) plWizPrepararItens();
    return plWizRender();
  }
  if (t.closest('[data-pl-rascunho-salvar]')) return plWizSalvar(true);
  if (t.closest('[data-pl-criar]')) return plWizSalvar();
  const marca = t.closest('[data-pl-marca]');
  if (marca) { const a = plAtivWiz(marca.dataset.plMarca); if (marca.checked) { if (a && !w.sel.has(a.chave)) w.sel.set(a.chave, plItemPadrao(a, w)); } else w.sel.delete(marca.dataset.plMarca); return plWizRender(); }
  if (t.closest('[data-pl-sugerir]')) {
    plAtividadesDe(plWizEmps()).filter(a => plSugestao(a, w.inicio, w.fim).precisa > 1e-9).forEach(a => { if (!w.sel.has(a.chave)) w.sel.set(a.chave, plItemPadrao(a, w)); });
    return plWizRender();
  }
  if (t.closest('[data-pl-todas]')) {
    const f = w.busca;
    plAtividadesDe(plWizEmps()).filter(a => (!w.frente || a.frente === w.frente) && (!f || ganNorm(a.nome + ' ' + a.frente + ' ' + a.empresas.join(' ')).includes(ganNorm(f)))).forEach(a => { if (!w.sel.has(a.chave)) w.sel.set(a.chave, plItemPadrao(a, w)); });
    return plWizRender();
  }
  if (t.closest('[data-pl-nenhuma]')) { w.sel.clear(); return plWizRender(); }
  const rem = t.closest('[data-pl-remover]');
  if (rem) { w.sel.delete(rem.dataset.plRemover); if (!w.sel.size) w.passo = 2; return plWizRender(); }
  if (t.closest('[data-pl-aplicar-periodo]')) {
    w.sel.forEach(it => { it.inicio = w.inicio; it.fim = w.fim; it.peso = plDias(w.inicio, w.fim).length; });
    return plWizRender();
  }
});
function plWizPrepararItens() {   // itens novos recebem as datas dentro do período do plano
  const w = PL.wiz;
  w.sel.forEach((it, k) => { if (!it.inicio || !it.fim) { const a = plAtivWiz(k); if (a) w.sel.set(k, plItemPadrao(a, w)); } });
}
// Empresas executoras mudaram: sai a atividade que nenhuma delas executa; a que tinha empresa de fora no Who é refeita com as do plano
// (quantidade, contrato e realizado só delas).
function plWizAjustarEmpresas() {
  const w = PL.wiz, emps = plWizEmps();
  if (!w || !emps.length) return;
  [...w.sel.entries()].forEach(([k, it]) => {
    const a = plAtivWiz(k);
    if (!a) { w.sel.delete(k); return; }
    const fora = String(it.empresa || '').split(/\s*\/\s*/).filter(e => e && !emps.some(x => normEmp(x) === normEmp(e)));
    if (fora.length || !String(it.empresa || '').trim()) w.sel.set(k, { ...plItemPadrao(a, w), inicio: it.inicio || '', fim: it.fim || '', como: it.como || '', obs: it.obs || '', portoes: it.portoes });
  });
}
document.addEventListener('input', ev => {
  const w = PL.wiz, t = ev.target;
  if (!w) return;
  if (t.closest && t.closest('#plModal')) { w._sujo = true; plRascunhoSalvar(); }
  if (t.dataset.plQuemOutra !== undefined) {
    const it = w.sel.get(t.dataset.k);
    if (it) { const q = plQuemLista(it), antes = it.empresa || ''; it._outra = t.value; it.empresa = q.marcadas.join(' / '); plQuemAplicar(it, antes); }
    return;
  }
  if (t.dataset.plW) { w[t.dataset.plW] = t.value; return; }
  if (t.dataset.plBusca !== undefined) { w.busca = t.value; clearTimeout(plWizRender._t); plWizRender._t = setTimeout(() => { plWizRender(); const i = document.querySelector('[data-pl-busca]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); return; }
  if (t.dataset.plDiv) {   // produção ou valor de uma empresa na divisão
    const it = w.sel.get(t.dataset.k), d = it?.divisao?.find(x => x.empresa === t.dataset.emp);
    if (!d) return;
    if (['inicio', 'fim', 'como'].includes(t.dataset.plDiv)) {   // When / How da empresa (texto e datas)
      d[t.dataset.plDiv] = t.value;
      if (t.dataset.plDiv !== 'como') d.quando_manual = true;
      return;
    }
    const v = t.value === '' ? '' : Number(t.value);
    if (t.dataset.plDiv === 'qtd') {
      d.qtd = v;
      const pu = plPrecoUnit(it, d.empresa);
      if (!d.valor_manual && pu > 0) {
        d.valor = +((Number(v) || 0) * pu).toFixed(2);
        const campo = [...document.querySelectorAll('[data-pl-div="valor"]')].find(x => x.dataset.k === t.dataset.k && x.dataset.emp === t.dataset.emp);
        if (campo) campo.value = d.valor;
      }
    } else { d.valor = v; d.valor_manual = v !== ''; }
    plDivisaoSomaCusto(it);
    const campoCusto = [...document.querySelectorAll('[data-pl-i="custo"]')].find(x => x.dataset.k === t.dataset.k);
    if (campoCusto) campoCusto.value = it.custo ?? '';
    const res = [...document.querySelectorAll('[data-pl-div-resumo]')].find(x => x.dataset.plDivResumo === t.dataset.k);
    if (res) res.innerHTML = plDivisaoResumo(it);
    return;
  }
  if (t.dataset.plI) {
    const it = w.sel.get(t.dataset.k);
    if (!it) return;
    it[t.dataset.plI] = t.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.value;
    if (t.dataset.plI === 'qtd' && Array.isArray(it.divisao)) { plDivisaoRescalar(it); plDivisaoAtualizarSlot(it, t.dataset.k); }
    if ((t.dataset.plI === 'inicio' || t.dataset.plI === 'fim') && Array.isArray(it.divisao)) { plDivisaoQuando(it); plDivisaoAtualizarSlot(it, t.dataset.k); }
    const prev = document.querySelector(`[data-pl-prev="${CSS.escape(t.dataset.k)}"]`);
    if (prev) prev.innerHTML = plPrevTexto(it);
  }
});
document.addEventListener('change', ev => {
  const w = PL.wiz, t = ev.target;
  if (w && t.closest && t.closest('#plModal')) { w._sujo = true; plRascunhoSalvar(); }
  if (t.dataset.plSugEmp !== undefined) { PL.sug.emp = t.value; PL.sug.sel = null; renderPlanejamento(); return; }   // Sugestão: empresa executora
  if ((t.dataset.plWemp !== undefined || t.dataset.plWempTodas !== undefined) && w) {   // empresa executora do plano (passo 1)
    if (t.dataset.plWempTodas !== undefined) { w.empresas = []; w._semEmp = !t.checked; }   // desmarcar "Todas" sem escolher nenhuma: pede a empresa
    else { const set = new Set(w.empresas || []); t.checked ? set.add(t.dataset.plWemp) : set.delete(t.dataset.plWemp); w.empresas = plEmpresasExecutoras().filter(n => set.has(n)); w._semEmp = !w.empresas.length; }
    plWizRender();
    return;
  }
  if (t.dataset.plQuem !== undefined && w) {   // marcar/desmarcar empresa que executa
    const it = w.sel.get(t.dataset.k);
    if (!it) return;
    const q = plQuemLista(it), set = new Set(q.marcadas), antes = it.empresa || '';
    t.checked ? set.add(t.dataset.plQuem) : set.delete(t.dataset.plQuem);
    it._outra = q.outra;
    it.empresa = [...set].join(' / ');
    plQuemAplicar(it, antes);
    const chip = t.closest('.pl-chip'); if (chip) chip.classList.toggle('on', t.checked);
    plDivisaoSync(it); plDivisaoAtualizarSlot(it, t.dataset.k);
    return;
  }
  if (t.dataset.plQuemOutra !== undefined && w) {   // empresa digitada em "outra": ao sair do campo
    const it = w.sel.get(t.dataset.k);
    if (it) { plDivisaoSync(it); plDivisaoAtualizarSlot(it, t.dataset.k); }
    return;
  }
  if (t.dataset.plTaxa !== undefined && w) {   // escolher a taxa por dia do item no assistente 5W2H
    const it = w.sel.get(t.dataset.k);
    if (!it || !t.value) return;
    const tx = plTaxasItem(it, plAtivWiz(it.chave));
    it.meta_dia = t.value === 'nec' ? +tx.nec.toFixed(3) : t.value === 'rit' ? +tx.rit.toFixed(3) : '';   // meta do cronograma = em branco (acompanha a meta atual)
    const campo = [...document.querySelectorAll('[data-pl-i="meta_dia"]')].find(x => x.dataset.k === t.dataset.k);
    if (campo) campo.value = it.meta_dia;
    const prev = [...document.querySelectorAll('[data-pl-prev]')].find(x => x.dataset.plPrev === t.dataset.k);
    if (prev) prev.innerHTML = plPrevTexto(it);
    return;
  }
  if (t.dataset.plQualTipo !== undefined) { PL.qual.tipo = t.value; return renderPlanejamento(); }
  if (t.dataset.plSugData) {
    PL.sug.preset = 'livre'; PL.sug[t.dataset.plSugData] = t.value;
    if (ehISO(PL.sug.ini) && ehISO(PL.sug.fim) && PL.sug.fim >= PL.sug.ini) { PL.sug.sel = null; renderPlanejamento(); }
    return;
  }
  if (t.dataset.plSugMarca !== undefined) { t.checked ? PL.sug.sel.add(t.dataset.plSugMarca) : PL.sug.sel.delete(t.dataset.plSugMarca); return renderPlanejamento(); }
  if (t.dataset.plSugConcl !== undefined) { PL.sug.concl = t.checked; return renderPlanejamento(); }
  if (t.id === 'plAtv') { PL.atv = t.value; const pl = plPlano(PL.sel); if (pl) { const v = plVistaDoPlano(pl); plDesenharCurva(v.pl, v.c); } return; }
  if (t.id === 'plEmpPl') { PL.empPl = t.value; PL.atv = ''; plRenderPainel(); return; }
  if (!w) return;
  if (t.dataset.plFrente !== undefined) { w.frente = t.value; plWizRender(); }
  if (t.dataset.plW && (t.dataset.plW === 'inicio' || t.dataset.plW === 'fim')) plWizRender();
});
document.addEventListener('mousedown', ev => { PL._md = ev.target; }, true);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && PL.wiz && !PL.wiz._sujo) plWizFechar(); });   // Esc não descarta o que já foi preenchido

// ---------------------------------------------------------------- PLANEJAMENTO DENTRO DO PAINEL (dashboard)
// O que foi planejado (planos 5W2H ativos que cruzam o período do Painel) × o que foi executado: curva S, % executado e situação por atividade.
// Também alimenta a coluna "Plano 5W2H" do Farol do período e os pontos de atenção.
PL.pp = { plano: '', atv: '' };
const plPlanosPainel = () => (PL.dados?.planos || []).filter(p => !['concluido', 'rascunho', 'arquivado'].includes(p.status) && p.inicio && p.fim && Array.isArray(p.itens) && p.inicio <= per.fim && p.fim >= per.ini);
// Empresas que executam o item NO PLANO (escolhidas no 5W2H, campo empresa); sem escolha, as da atividade na grade.
function plEmpresasDoItem(it, a) {
  const nomes = M.empresas.map(e => e.nome).filter(n => ganNorm(it.empresa || '').includes(ganNorm(n)));
  if (nomes.length) return nomes;
  const outras = empresasDe(it.empresa || '');   // empresa fora do cadastro (digitada em "outra")
  return outras.length ? outras : (a?.empresas || []);
}
function plItemDaEmpresa(it, emp) {
  if (!emp) return true;
  const a = plAtivPorChave(it.chave);
  return plEmpresasDoItem(it, a).includes(emp);
}
function plPlanoCombinado(planos, emp) {
  const itens = planos.flatMap(p => p.itens.filter(it => plItemDaEmpresa(it, emp)).map(it => ({ ...it, _plano: { inicio: p.inicio, fim: p.fim }, _planoNome: p.nome })));
  if (!itens.length) return null;
  return { id: 'combinado', nome: planos.length > 1 ? 'Todos os planos ativos' : planos[0].nome, inicio: planos.map(p => p.inicio).sort()[0], fim: planos.map(p => p.fim).sort().pop(), itens };
}
// uma passada por renderização: calcula os planos ativos (cada um com a sua janela) e indexa as atividades
function plSerieLancamentos(atividade, emp) {
  if (!atividade) return [];
  const it = atividade.it;
  if (!it._bmAt) return ganSerieFase(it, ganProducao(it, emp, true));
  // a mesma atividade na empresa pedida (mesmo número do código, qualquer prefixo: EJ-, CMM-, GLO-, copiada…)
  const at = normEmp(it._bmAt.empresa) === normEmp(emp) ? it._bmAt
    : bmTab('bm_atividades').find(a => normEmp(a.empresa) === normEmp(emp) && bmSufixo(a.codigo) === bmSufixo(it._bmAt.codigo));
  if (!at) return [];
  if (at.controle) {
    const e = empresa(emp), col = colDe(e, at.controle);
    if (col) return Object.entries(e.registros).map(([dia, reg]) => [dia, Number(reg.v[col]) || 0]);
  }
  return ganBmDatasAtividade(at, '9999-12-31', true);   // atividade só no catálogo: lançamentos do BM (inclui fechamento lateral, telhas, anexos)
}

function plFarolSemanal(inicio, fim, corte) {
  const linhas = new Map();
  const restrita = window.USUARIO_RESTRITO;
  for (const plano of PL.dados?.planos || []) {
    if (['rascunho', 'arquivado'].includes(plano.status) || !plano.inicio || !plano.fim ||
        plano.inicio > fim || plano.fim < inicio || !Array.isArray(plano.itens)) continue;
    for (const item of plano.itens) {
      if (!item.inicio || !item.fim || item.inicio > fim || item.fim < inicio) continue;
      const atividade = plAtivPorChave(item.chave);
      const dias = plDias(item.inicio, item.fim);
      const previsto = plDistribuirTaxa(item.qtd, dias.length, plMeta(item, atividade, dias.length), plInteiro(item.unidade));
      const empresas = [...new Set(plEmpresasDoItem(item, atividade))];
      for (const emp of empresas) {
        if (restrita && normEmp(emp) !== normEmp(restrita)) continue;
        const chave = JSON.stringify([normEmp(emp), item.chave]);
        const linha = linhas.get(chave) || {
          emp, serv: item.atividade + (empresas.length > 1 ? ' (previsão compartilhada)' : ''),
          un: item.unidade, previsto: new Map(), diasReal: new Set(), atividade
        };
        dias.forEach((dia, i) => {
          if (dia >= inicio && dia <= fim && dia >= plano.inicio && dia <= plano.fim) {
            linha.previsto.set(dia, Math.max(linha.previsto.get(dia) || 0, previsto[i]));
          }
        });
        for (let dia = maxD(inicio, plano.inicio); dia <= minD(corte, plano.fim); dia = add(dia, 1)) linha.diasReal.add(dia);
        linhas.set(chave, linha);
      }
    }
  }
  return [...linhas.values()].map(linha => {
    const { emp, serv, un, previsto, diasReal, atividade } = linha;
    const prevTotal = soma0([...previsto.values()], qtd => qtd);
    const prev = soma0([...previsto].filter(([dia]) => dia <= corte), ([, qtd]) => qtd);
    const real = soma0(plSerieLancamentos(atividade, emp).filter(([dia]) => dia >= inicio && dia <= minD(fim, corte)), ([, qtd]) => qtd);   // executado no período escolhido
    return { emp, serv, un, prevTotal, prev, real, pct: prev > 0 ? real / prev * 100 : null, ativ: atividade };
  }).sort((a, b) => a.emp.localeCompare(b.emp) || a.serv.localeCompare(b.serv));
}

function plIndicePainel() {
  PL._atv = null;   // o cronograma depende do período/referência atuais
  const lista = [];
  plPlanosPainel().forEach(p => { const c = plCalc(p); c.itens.forEach(x => lista.push({ p, x, emps: plEmpresasDoItem(x.it, x.ativ) })); });
  PL._ix = lista;
  return lista;
}
function plCasaLinha(e, k) {   // atividade do plano ↔ linha de meta do Farol (empresa + serviço)
  const a = e.x.ativ;
  if (!a || !e.emps.includes(k.emp)) return false;
  const sa = ganNorm(a.it.servico), sk = ganNorm(k.serv);
  if (sa === sk || (ehTelhar(sa) && ehTelhar(sk))) return true;
  // atividade do catálogo: casa pela coluna de produção ligada (controle) ou pelo nome da atividade
  const ats = a.it._bmAts || (a.it._bmAt ? [a.it._bmAt] : []);
  if (ats.length) return ats.some(x => (x.controle && ganNorm(x.controle) === sk) || ganNorm(x.atividade) === sk || (ehTelhar(ganNorm(x.atividade)) && ehTelhar(sk)));
  if (ehFrenteAnexa(a.it.frente)) return false;
  return servicoCompat(a.it.servico, k.serv);
}
function plResumoFarol(k) {   // célula "Plano 5W2H" da linha do Farol; null = serviço fora dos planos ativos
  const es = (PL._ix || []).filter(e => plCasaLinha(e, k));
  if (!es.length) return null;
  const qtd = soma0(es, e => e.x.it.qtd), plan = soma0(es, e => e.x.planAc), real = soma0(es, e => e.x.realAc);
  const ordem = ['ATRASADO', 'NO LIMITE', 'NO PRAZO', 'ADIANTADO', 'A INICIAR', 'CONCLUÍDO'];
  const st = es.map(e => e.x.status).sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b))[0];
  return { n: es.length, qtd, plan, real, un: es[0].x.it.unidade, pctPlano: qtd ? real / qtd * 100 : 0, pctPrev: plan > 0 ? real / plan * 100 : null, st };
}
function plAlertasPainel() {
  const al = [];
  (PL._ix || []).filter(e => !painelEmpFiltro || e.emps.includes(painelEmpFiltro)).forEach(({ p, x }) => {
    if (x.status !== 'ATRASADO' && x.status !== 'NO LIMITE') return;
    const nivel = x.status === 'ATRASADO' ? 'vermelho' : 'amarelo';
    al.push([nivel, `<b>Plano ${esc(p.nome)} · ${esc(x.it.atividade)}</b>: executado ${nf(x.pctReal * 100, 0)}% do plano, previsto ${nf(x.pctPlan * 100, 0)}% até hoje (${x.status.toLowerCase()}). Falta ${plFmt(x.falta, x.it.unidade)} ${esc(x.it.unidade)}${x.ritmoNec != null ? ` — precisa de ${plFmtTaxa(x.ritmoNec)}/dia, ritmo atual ${plFmtTaxa(x.ritmoAtual)}/dia` : ''}.`]);
  });
  return al;
}
async function renderPainelPlanos() {
  const box = document.getElementById('painelPlanos');
  if (!box) return;
  const tk = PL._ppTk = (PL._ppTk || 0) + 1;
  if (!PL.dados || Date.now() - (PL._ts || 0) > 60000) {
    const antes = JSON.stringify(PL.dados?.planos || []);
    await plCarregar(true); PL._ts = Date.now();
    if (tk !== PL._ppTk) return;
    if (JSON.stringify(PL.dados.planos) !== antes) { renderPainel(); return; }   // planos mudaram: refaz Farol e alertas também
  }
  const planos = plPlanosPainel(), emp = painelEmpFiltro || window.USUARIO_RESTRITO || '';   // usuário de empresa: só a parte e o realizado dela
  const selo = planos.length ? `<div class="nota">Qualidade dos dados dos planos: ${plSeloQualidade(plQualidadeDosPlanos(PL.pp.plano ? planos.filter(p => p.id === PL.pp.plano) : planos), true)}</div>` : '';
  const cab = `<div class="bloco-cab"><h2>Planejamento 5W2H — planejado × executado</h2><button class="btn" data-ir-aba="plan">Abrir Planejamento</button></div>${selo}`;
  if (!planos.length) {
    box.innerHTML = `${cab}<p class="nota">Nenhum planejamento 5W2H ativo no período de ${fdA(per.ini)} a ${fdA(per.fim)}. Crie em Planejamento → Sugestão do cronograma → “Criar planejamento”: a curva S e o % executado aparecem aqui.</p>`;
    return;
  }
  if (PL.pp.plano && !planos.some(p => p.id === PL.pp.plano)) PL.pp.plano = '';
  const sel = PL.pp.plano ? planos.filter(p => p.id === PL.pp.plano) : planos;
  const pl = plPlanoCombinado(sel, emp);
  const optsPl = `<option value="">Todos os planos ativos (${planos.length})</option>` + planos.map(p => `<option value="${esc(p.id)}" ${p.id === PL.pp.plano ? 'selected' : ''}>${esc(p.nome)} · ${fd(p.inicio)} a ${fd(p.fim)}</option>`).join('');
  if (!pl) { box.innerHTML = `${cab}<div class="barra-acoes"><label class="rot-sel">Plano <select id="ppPlano">${optsPl}</select></label></div><p class="nota">Nenhuma atividade de ${esc(emp)} nos planos ativos.</p>`; return; }
  const c = plCalc(pl, emp), st = plStatusPlano(c);   // com empresa no filtro: só a parte e o realizado dela
  if (PL.pp.atv && !pl.itens.some(i => i.chave === PL.pp.atv)) PL.pp.atv = '';
  const optsAt = `<option value="">Todo o plano (ponderado)</option>` + pl.itens.map(i => `<option value="${esc(i.chave)}" ${PL.pp.atv === i.chave ? 'selected' : ''}>${esc(i.atividade)} · ${esc(cap(i.frente))}</option>`).join('');
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  let h = `${cab}<div class="barra-acoes"><label class="rot-sel">Plano <select id="ppPlano">${optsPl}</select></label>
      <label class="rot-sel">Atividade <select id="ppAtv">${optsAt}</select></label>${plFarol(st)}
      <span class="nota">${fdA(pl.inicio)} a ${fdA(pl.fim)} · ${pl.itens.length} atividade(s) · executado até ${fdA(c.baseRef)}${emp ? ' · ' + esc(emp) : ''}</span></div>`;
  const xa = PL.pp.atv ? c.itens.find(i => i.it.chave === PL.pp.atv) : null;   // atividade escolhida: os cartões passam a ser dela
  const pPlan = xa ? xa.pctPlan * 100 : c.pctPlan, pReal = xa ? xa.pctReal * 100 : c.pctReal, desv = pReal - pPlan, falta = Math.max(0, 100 - pReal);
  const dRest = xa ? xa.diasRest : c.diasRest;
  h += '<div class="tiles">' +
    tile('Planejado até hoje', nf(pPlan, 1) + '%', xa ? esc(xa.it.atividade) : 'curva S do plano', 'var(--acento)') +
    tile('Executado', nf(pReal, 1) + '%', `desvio ${desv >= 0 ? '+' : ''}${nf(desv, 1)} p.p. sobre o planejado`, desv < -5 ? 'var(--vermelho)' : desv < -1 ? 'var(--amarelo)' : 'var(--verde)') +
    tile('Falta executar', nf(falta, 1) + '%', dRest ? `${nf(falta / dRest, 1)} p.p. por dia útil (${dRest} dias úteis)` : 'prazo encerrado', 'var(--fg3)') +
    (xa ? tile('Situação', plFarol(xa.status), `${plFmt(xa.realAc, xa.it.unidade)} de ${plFmt(xa.it.qtd, xa.it.unidade)} ${esc(xa.it.unidade)}`, 'var(--fg3)')
        : tile('Atividades', `${c.concl}/${pl.itens.length}`, `${c.atrasadas} atrasada(s)${c.terminaEm ? ' · no ritmo, termina em ' + fdA(c.terminaEm) : ''}`, c.atrasadas ? 'var(--vermelho)' : 'var(--verde)')) + '</div>';
  h += `<div class="grafico pl-grafico"><canvas id="gPainelPlano"></canvas></div>
    <p class="nota">Curva S: linha cheia = executado; tracejada = planejado (meta/dia de cada atividade); pontilhada = projeção no ritmo atual; cinza = ritmo necessário para fechar no prazo.</p>
    <div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Atividade</th><th>Quem</th><th class="n">Plano</th><th class="n">Previsto até hoje</th><th class="n">Executado</th><th class="pl-prog">% do plano executado</th><th class="n">Meta/dia</th><th class="n">Necessário/dia</th><th>Situação</th></tr></thead><tbody>` +
    c.itens.map(x => `<tr><td><b>${esc(x.it.atividade)}</b><div class="nota">${fd(x.it.inicio)} a ${fd(x.it.fim)}${pl.id === 'combinado' && x.it._planoNome ? ' · ' + esc(x.it._planoNome) : ''}</div></td><td>${esc(plEmpresasDoItem(x.it, x.ativ).join(' / ') || x.it.empresa || '—')}</td>
      <td class="n">${plFmt(x.it.qtd, x.it.unidade)} ${esc(x.it.unidade)}</td><td class="n">${plFmt(x.planAc, x.it.unidade)}</td><td class="n"><button class="btn-link pl-audit-val" data-pl-audit="${esc(x.it.chave)}" data-ini="${(x.it._plano || pl).inicio}" data-fim="${(x.it._plano || pl).fim}" data-emp="${esc(plAuditEmps(x.it, x.ativ, painelEmpFiltro || ''))}" title="Ver de onde vem este número">${plFmt(x.realAc, x.it.unidade)}</button></td>
      <td class="pl-prog"><div class="pl-barra"><span class="plan" style="width:${nf(x.pctPlan * 100, 0)}%"></span><span class="real f-${PL_COR_STATUS[x.status] || 'pendente'}" style="width:${nf(x.pctReal * 100, 0)}%"></span></div><div class="nota">${nf(x.pctReal * 100, 0)}% executado de ${nf(x.pctPlan * 100, 0)}% previsto</div></td>
      <td class="n">${plFmtTaxa(x.meta)}</td><td class="n ${x.ritmoNec != null && x.ritmoAtual < x.ritmoNec ? 'valor-neg' : ''}">${x.ritmoNec != null ? plFmtTaxa(x.ritmoNec) : '—'}</td><td>${plFarol(x.status)}</td></tr>`).join('') + '</tbody></table></div>';
  box.innerHTML = h;
  plDesenharCurva(pl, c, 'gPainelPlano', PL.pp.atv);
}
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'ppPlano') { PL.pp.plano = t.value; PL.pp.atv = ''; renderPainelPlanos(); }
  else if (t.id === 'ppAtv') { PL.pp.atv = t.value; renderPainelPlanos(); }
});


// ---------------------------------------------------------------- ALERTA DE PLANO NOVO (usuário da empresa executora)
// Plano 5W2H publicado (ou alterado) que tem atividade da empresa aparece como alerta em Tarefas a fazer e num aviso ao entrar,
// até o usuário abrir o plano ou marcar como visto. O "visto" fica no navegador (por usuário).
const plVistosChave = () => 'planosVistos_' + ((window.D && D.usuario && D.usuario.nome) || '') + '_' + ((window.D && D.obra && D.obra.id) || '');
function plVistosLer() { try { return JSON.parse(localStorage.getItem(plVistosChave()) || '{}') || {}; } catch { return {}; } }
function plVistosGravar(v) { try { localStorage.setItem(plVistosChave(), JSON.stringify(v)); } catch { /* sem armazenamento: o alerta volta ao recarregar */ } }
function plNovosDaEmpresa() {
  if (!window.USUARIO_RESTRITO || !PL.dados) return [];
  const v = plVistosLer();
  return (PL.dados.planos || []).filter(p => p.status === 'ativo' && v[p.id] !== (p.atualizado_em || '1'));
}
function plMarcarVisto(ids) {
  const v = plVistosLer();
  (PL.dados.planos || []).filter(p => ids.includes(p.id)).forEach(p => { v[p.id] = p.atualizado_em || '1'; });
  plVistosGravar(v);
}
function plAlertaTarefasHtml() {
  const l = plNovosDaEmpresa();
  if (!l.length) return '';
  return `<div class="tf-alertas tf-plano"><div class="tf-alerta-tit"><span>📋 ${l.length === 1 ? 'Novo planejamento' : l.length + ' planejamentos novos ou atualizados'} para a ${esc(window.USUARIO_RESTRITO)}</span>
    <button type="button" class="btn" data-pl-visto="*">Marcar como visto</button></div><ul>` +
    l.slice(0, 8).map(p => `<li><button type="button" class="btn primario" data-pl-ver="${esc(p.id)}">Ver plano</button> <b>${esc(p.nome)}</b>
      <span class="nota">· ${p.inicio ? fdA(p.inicio) : '—'} a ${p.fim ? fdA(p.fim) : '—'} · ${(p.itens || []).length} atividade(s) da empresa${p.atualizado_por ? ' · por ' + esc(p.atualizado_por) : ''}</span></li>`).join('') + '</ul></div>';
}
const PL_AVISADOS = new Set();
async function plAvisoNovos() {
  if (!window.USUARIO_RESTRITO) return;
  if (!PL._avisoTimer) PL._avisoTimer = setInterval(() => { if (!document.hidden) plAvisoNovos().catch(() => {}); }, 180000);   // plano criado com o usuário online chega em até 3 min
  await plCarregar(true);
  PL._atv = null;
  const l = plNovosDaEmpresa().filter(p => !PL_AVISADOS.has(p.id + '|' + p.atualizado_em));
  l.forEach(p => PL_AVISADOS.add(p.id + '|' + p.atualizado_em));
  if (l.length) toast(`📋 ${l.length === 1 ? 'Novo planejamento: ' + l[0].nome : l.length + ' planejamentos novos ou atualizados'}. Veja em Tarefas a fazer.`);
  if (typeof abaAtual !== 'undefined' && abaAtual === 'tarefas' && typeof renderTarefas === 'function') renderTarefas();
}
document.addEventListener('click', ev => {
  const ver = ev.target.closest && ev.target.closest('[data-pl-ver]');
  const vis = ev.target.closest && ev.target.closest('[data-pl-visto]');
  if (ver) { const id = ver.dataset.plVer; plMarcarVisto([id]); PL.sub = 'planos'; PL.sel = id; mudarAba('plan'); }
  else if (vis) { plMarcarVisto(plNovosDaEmpresa().map(p => p.id)); if (typeof renderTarefas === 'function') renderTarefas(); }
});

// Efetivo necessário: soma de alocações simultâneas, sem inventar equipe para itens antigos.
function plEfetivoNumero(v) { return v === '' || v == null || !Number.isInteger(Number(v)) || Number(v) < 0 ? null : Number(v); }
function plEfetivoDados(pl, ini, fim) {
  if (!ehISO(ini) || !ehISO(fim) || fim < ini || (Date.parse(fim) - Date.parse(ini)) / 86400000 > 3660) throw new Error('Escolha um período válido de até 10 anos.');
  const itens = (pl.itens || []).filter(it => it.inicio <= fim && it.fim >= ini);
  const dias = plDias(ini, fim).filter(d => diaUtil(d)).map(data => {
    const ativos = itens.filter(it => it.inicio <= data && it.fim >= data);
    return { data, pessoas: ativos.reduce((s,it) => s + (plEfetivoNumero(it.pessoas) || 0), 0), pendentes: ativos.filter(it => plEfetivoNumero(it.pessoas) == null).length, atividades: ativos.length };
  });
  return { itens, dias, pico: Math.max(0, ...dias.map(d => d.pessoas)), pessoasDias: dias.reduce((s,d) => s + d.pessoas, 0), semEquipe: itens.filter(it => plEfetivoNumero(it.pessoas) == null).length };
}
function plEfetivoHtml(pl, ini, fim, semanal) {
  const e = plEfetivoDados(pl, ini, fim), grupos = [];
  if (semanal) {
    const mapa = new Map();
    e.dias.forEach(d => { const k = plSegunda(d.data); let g = mapa.get(k); if (!g) { g = {data:d.data, fim:d.data, pessoas:0, soma:0, pendentes:0, atividades:0}; mapa.set(k,g); } g.fim=d.data; g.soma+=d.pessoas; g.pessoas=Math.max(g.pessoas,d.pessoas); g.pendentes=Math.max(g.pendentes,d.pendentes); g.atividades=Math.max(g.atividades,d.atividades); });
    grupos.push(...mapa.values());
  } else grupos.push(...e.dias.map(d => ({ ...d, soma: d.pessoas })));
  const pdIt = it => { const n = plEfetivoNumero(it.pessoas); return n == null ? null : e.dias.filter(d => d.data >= it.inicio && d.data <= it.fim).length * n; };
  return '<section class="bloco"><h2>Efetivo necessário por período</h2><p><b>Pico diário: ' + nf(e.pico,0) + ' pessoas</b> · ' + nf(e.pessoasDias,0) + ' pessoas-dia · ' + nf(e.semEquipe,0) + ' atividade(s) sem equipe informada.</p>' +
    '<p class="nota">' + fdA(ini) + ' a ' + fdA(fim) + '. Soma das equipes das atividades simultâneas deste plano, de segunda a sexta, conforme os dias úteis do planejamento. Não representa pessoas únicas: ajuste as alocações se uma equipe for compartilhada. Campos em branco ficam como pendentes; os totais são parciais enquanto houver pendências. A semana mostra o maior total diário, sem somar pessoas de dias diferentes.</p>' +
    '<div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Período</th><th>Pessoas/dia' + (semanal ? ' (pico)' : '') + '</th><th>Atividades simultâneas' + (semanal ? ' (máximo)' : '') + '</th><th>Sem equipe' + (semanal ? ' (máximo)' : '') + '</th><th>Pessoas-dia</th></tr></thead><tbody>' +
    grupos.map(d => '<tr><td>' + fdA(d.data) + (d.fim ? ' a ' + fdA(d.fim) : '') + '</td><td><b>' + nf(d.pessoas,0) + '</b></td><td>' + nf(d.atividades,0) + '</td><td>' + (d.pendentes ? nf(d.pendentes,0) + ' pendente(s)' : '—') + '</td><td>' + nf(d.soma,0) + '</td></tr>').join('') + '</tbody><tfoot><tr><th>TOTAL DO HISTOGRAMA</th><th>Pico ' + nf(e.pico,0) + '</th><th></th><th></th><th>' + nf(e.pessoasDias,0) + ' pessoas-dia</th></tr></tfoot></table></div>' +
    '<h3>Alocação por atividade</h3><div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Atividade / local</th><th>Empresa</th><th>Início</th><th>Fim</th><th>Pessoas/dia</th><th>Pessoas-dia</th></tr></thead><tbody>' +
    e.itens.map(it => '<tr><td><b>' + esc(it.atividade) + '</b><div class="nota">' + esc(it.frente || it.onde || '') + '</div></td><td>' + esc(it.empresa || it.quem || '—') + '</td><td>' + fdA(it.inicio) + '</td><td>' + fdA(it.fim) + '</td><td>' + (plEfetivoNumero(it.pessoas) == null ? 'Não informado' : nf(Number(it.pessoas),0)) + '</td><td>' + (pdIt(it) == null ? '—' : nf(pdIt(it),0)) + '</td></tr>').join('') + '</tbody><tfoot><tr><th colspan="5">TOTAL (' + nf(e.itens.length,0) + ' atividades)' + (e.semEquipe ? ' · ' + nf(e.semEquipe,0) + ' sem equipe' : '') + '</th><th>' + nf(e.pessoasDias,0) + '</th></tr></tfoot></table></div></section>';
}
function plEfetivoDocumento(pl) {
  try { return plEfetivoHtml(pl, pl.inicio, pl.fim, true); }
  catch(e) { return '<p class="nota">Efetivo: '+esc(e.message)+'</p>'; }
}
function plEfetivoVista(pl, c, box) {
  if (PL.efetivoPlano !== pl.id) { PL.efetivoPlano = pl.id; PL.efetivoFiltro = {inicio:pl.inicio,fim:pl.fim,semanal:true}; }
  const f = PL.efetivoFiltro;
  let html; try { html = plEfetivoHtml(pl,f.inicio,f.fim,f.semanal); } catch(e) { html='<p class="aviso">'+esc(e.message)+'</p>'; }
  box.innerHTML = '<div class="bloco"><div class="barra-acoes"><label>De <input type="date" data-pl-ef-inicio value="' + esc(f.inicio) + '"></label><label>Até <input type="date" data-pl-ef-fim value="' + esc(f.fim) + '"></label><label>Agrupar <select data-pl-ef-grupo><option value="semana"' + (f.semanal?' selected':'') + '>Semana (pico diário)</option><option value="dia"' + (!f.semanal?' selected':'') + '>Dia</option></select></label><button class="btn" data-pl-ef-aplicar>Aplicar período</button><button class="btn" data-pl-editar>Editar equipes</button></div></div>' + html;
  box.querySelector('[data-pl-ef-aplicar]').onclick = () => { PL.efetivoFiltro = {inicio:box.querySelector('[data-pl-ef-inicio]').value,fim:box.querySelector('[data-pl-ef-fim]').value,semanal:box.querySelector('[data-pl-ef-grupo]').value==='semana'}; plEfetivoVista(pl,c,box); };
  box.insertAdjacentHTML('beforeend', plEquipHistHtml(pl,f.inicio,f.fim,f.semanal));
}


function plEquipChave(s){return String(s||'').trim().replace(/\s+/g,' ').toLocaleUpperCase('pt-BR');}
function plEquipOpcoes(){const nomes=['Munck','PTA','Guindaste',...((typeof T!=='undefined'&&T?.equipamentos)||[]).map(e=>e.equipamento).filter(Boolean)];return [...new Map(nomes.map(n=>[plEquipChave(n),n])).values()];}
function plEquipValidar(it){if(it.equipamentos==null)return '';if(!Array.isArray(it.equipamentos)||it.equipamentos.length>30)return 'Informe até 30 equipamentos.';const vistos=new Set();for(const e of it.equipamentos){const k=plEquipChave(e.equipamento);if(!k||vistos.has(k))return 'Não repita o mesmo equipamento; ajuste a quantidade.';vistos.add(k);if(!Number.isInteger(Number(e.quantidade))||Number(e.quantidade)<1||Number(e.quantidade)>999)return 'A quantidade de equipamentos deve ser inteira, entre 1 e 999.';const a=e.periodo_manual?e.inicio:it.inicio,b=e.periodo_manual?e.fim:it.fim;if(!ehISO(a)||!ehISO(b)||b<a||a<it.inicio||b>it.fim)return 'Confira as datas do equipamento, dentro do período da atividade.';}return '';}
function plEquipEditor(it){const lista=Array.isArray(it.equipamentos)?it.equipamentos:[],k=esc(it.chave);return '<section data-pl-equip-editor data-k="'+k+'" style="border:1px solid var(--linha,#dbe2eb);border-radius:8px;padding:12px;margin:10px 0"><b>Equipamentos previstos</b><p class="nota">Selecione um ou vários recursos. Quantidade = unidades simultâneas por dia. Escolha o tipo ou o equipamento cadastrado, evitando repetir o mesmo recurso.</p><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label>Equipamento <select data-pl-eq-select><option value="">Selecione...</option>'+plEquipOpcoes().map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('')+'</select></label><button type="button" class="btn" data-pl-eq-add>+ Adicionar equipamento</button><label><input type="checkbox" data-pl-eq-none'+(Array.isArray(it.equipamentos)&&!lista.length?' checked':'')+'> Não utiliza equipamentos</label></div>'+(it.equipamentos==null?'<p class="nota" style="color:#a46a09">Equipamentos ainda não informados.</p>':'')+lista.map((e,i)=>'<div data-pl-eq-row="'+i+'" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #e5eaf0"><b style="min-width:110px">'+esc(e.equipamento)+'</b><label>Quantidade <input style="width:75px" type="number" min="1" max="999" step="1" data-pl-eq-i="quantidade" value="'+esc(e.quantidade)+'"></label><label><input type="checkbox" data-pl-eq-manual'+(e.periodo_manual?' checked':'')+'> Período próprio</label><label>Início <input type="date" data-pl-eq-i="inicio" value="'+esc(e.periodo_manual?e.inicio:it.inicio)+'"'+(!e.periodo_manual?' disabled':'')+'></label><label>Fim <input type="date" data-pl-eq-i="fim" value="'+esc(e.periodo_manual?e.fim:it.fim)+'"'+(!e.periodo_manual?' disabled':'')+'></label><button type="button" class="btn" data-pl-eq-remove="'+i+'">Remover</button></div>').join('')+'</section>';}
function plEquipDados(pl,ini,fim){const base=plEfetivoDados(pl,ini,fim),grupos=new Map();for(const it of base.itens){for(const e of Array.isArray(it.equipamentos)?it.equipamentos:[]){if(!(Number(e.quantidade)>0))continue;const k=plEquipChave(e.equipamento);let g=grupos.get(k);if(!g){g={equipamento:e.equipamento,diario:new Map(),pico:0,unidadesDias:0};grupos.set(k,g);}const a=e.periodo_manual?e.inicio:it.inicio,b=e.periodo_manual?e.fim:it.fim;for(const d of base.dias){if(d.data<it.inicio||d.data>it.fim||d.data<a||d.data>b)continue;g.diario.set(d.data,(g.diario.get(d.data)||0)+Number(e.quantidade));}}}for(const g of grupos.values()){g.pico=Math.max(0,...g.diario.values());g.unidadesDias=[...g.diario.values()].reduce((s,n)=>s+n,0);}return {dias:base.dias,grupos:[...grupos.values()].sort((a,b)=>a.equipamento.localeCompare(b.equipamento,'pt')),semInfo:base.itens.filter(it=>!Array.isArray(it.equipamentos)).length};}
function plEquipHistHtml(pl,ini,fim,semanal){let e;try{e=plEquipDados(pl,ini,fim);}catch{return '';}const linhas=new Map();for(const d of e.dias){const k=semanal?plSegunda(d.data):d.data;let l=linhas.get(k);if(!l){l={inicio:d.data,fim:d.data,valores:e.grupos.map(()=>0)};linhas.set(k,l);}l.fim=d.data;e.grupos.forEach((g,i)=>l.valores[i]=Math.max(l.valores[i],g.diario.get(d.data)||0));}return '<section class="bloco"><h2>Histograma de equipamentos</h2><p class="nota">Necessidade por recurso e data; na semana, pico diário de cada equipamento. '+e.semInfo+' atividade(s) sem definição de equipamentos. As alocações não confirmam disponibilidade nem reserva.</p><div class="tabela-rolagem"><table class="pl-tab"><thead><tr><th>Período</th>'+e.grupos.map(g=>'<th>'+esc(g.equipamento)+'<br><small>Pico: '+nf(g.pico,0)+'</small></th>').join('')+'</tr></thead><tbody>'+[...linhas.values()].map(l=>'<tr><td>'+fdA(l.inicio)+(semanal?' a '+fdA(l.fim):'')+'</td>'+l.valores.map(v=>'<td>'+nf(v,0)+'</td>').join('')+'</tr>').join('')+'</tbody><tfoot><tr><th>TOTAL (unidade-dia)</th>'+e.grupos.map(g=>'<th>'+nf(g.unidadesDias,0)+'</th>').join('')+'</tr></tfoot></table></div></section>';}
document.addEventListener('click',ev=>{const b=ev.target.closest?.('[data-pl-eq-add],[data-pl-eq-remove]');if(!b||!PL.wiz)return;const box=b.closest('[data-pl-equip-editor]'),it=PL.wiz.sel.get(box.dataset.k);if(!it)return;ev.preventDefault();if(b.hasAttribute('data-pl-eq-add')){const nome=box.querySelector('[data-pl-eq-select]').value;if(!nome)return toast('Selecione o equipamento.',true);if((it.equipamentos||[]).some(e=>plEquipChave(e.equipamento)===plEquipChave(nome)))return toast('Equipamento já incluído; ajuste a quantidade.',true);it.equipamentos=[...(it.equipamentos||[]),{equipamento:nome,quantidade:1,inicio:it.inicio,fim:it.fim,periodo_manual:false}];}else it.equipamentos.splice(Number(b.dataset.plEqRemove),1);plRascunhoSalvar();plWizRender();});
document.addEventListener('change',ev=>{const t=ev.target,box=t.closest?.('[data-pl-equip-editor]');if(!box||!PL.wiz)return;const it=PL.wiz.sel.get(box.dataset.k);if(!it)return;if(t.hasAttribute('data-pl-eq-none')){it.equipamentos=t.checked?[]:null;plRascunhoSalvar();plWizRender();return;}const row=t.closest('[data-pl-eq-row]'),e=row&&it.equipamentos?.[Number(row.dataset.plEqRow)];if(!e)return;if(t.hasAttribute('data-pl-eq-manual')){e.periodo_manual=t.checked;if(!t.checked){e.inicio=it.inicio;e.fim=it.fim;}plWizRender();}else if(t.dataset.plEqI)e[t.dataset.plEqI]=t.dataset.plEqI==='quantidade'?Number(t.value):t.value;plRascunhoSalvar();});
document.addEventListener('input',ev=>{const t=ev.target;if(!PL.wiz)return;const box=t.closest?.('[data-pl-equip-editor]'),row=t.closest?.('[data-pl-eq-row]');if(box&&row&&t.dataset.plEqI){const it=PL.wiz.sel.get(box.dataset.k),e=it?.equipamentos?.[Number(row.dataset.plEqRow)];if(e)e[t.dataset.plEqI]=t.dataset.plEqI==='quantidade'?Number(t.value):t.value;plRascunhoSalvar();}if(t.dataset.plI==='inicio'||t.dataset.plI==='fim'){const it=PL.wiz.sel.get(t.dataset.k);if(!it)return;for(const e of it.equipamentos||[])if(!e.periodo_manual){e.inicio=it.inicio;e.fim=it.fim;}const editor=[...document.querySelectorAll('[data-pl-equip-editor]')].find(b=>b.dataset.k===t.dataset.k);if(editor)editor.outerHTML=plEquipEditor(it);}});

// Prioridade por atividade; planos antigos mantêm o nível Normal.
function plPrioridade(it){const m={baixa:{nome:'Baixa',cor:'#64748b'},normal:{nome:'Normal',cor:'#1765b3'},alta:{nome:'Alta',cor:'#b45309'},urgente:{nome:'Urgente',cor:'#c53030'}};const valor=Object.hasOwn(m,it?.prioridade)?it.prioridade:'normal';return {...m[valor],valor};}
function plPrioridadeEditor(it,k){const p=plPrioridade(it);return '<label><span>Prioridade</span><select data-pl-i="prioridade" data-k="'+k+'">'+['baixa','normal','alta','urgente'].map(v=>'<option value="'+v+'"'+(p.valor===v?' selected':'')+'>'+plPrioridade({prioridade:v}).nome+'</option>').join('')+'</select></label>';}
function plPrioridadeBadge(it){const p=plPrioridade(it);return '<span style="display:inline-block;border:1px solid '+p.cor+';color:'+p.cor+';border-radius:4px;padding:2px 6px;font-size:11px;font-weight:700">'+p.nome+'</span>';}
