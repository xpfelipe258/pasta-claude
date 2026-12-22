'use strict';
// ------------------------------------------------------------------------------------------------
// RELATÓRIO DAS EMPRESAS (botão da aba Painel)
// Documento HTML (abre em qualquer navegador; Ctrl+P salva em PDF), uma seção por empresa, para o período escolhido:
// produção, atividades que deveriam ter começado, meta da semana, plano 5W2H, avanço físico (catálogo do BM), previsto × realizado,
// financeiro (medido e projeção), custos de equipamento e abastecimento (projeção), impactos, tendência de efetivo e suprimentos
// (material retirado × joists realizados, com semáforo de perda).
// Depende de app.js, planos.js, planos_doc.js e projecao.js (funções globais).
// ------------------------------------------------------------------------------------------------

const RE_PESSOAS_POR_ATIVIDADE = 4, RE_PESSOAS_PREMONTAGEM = 8;   // efetivo médio por atividade em execução; pré-montagem exige no mínimo 8
const RE_PERDA_VERDE = 3, RE_PERDA_AMARELO = 6;                    // perda de material: até 3% verde · 3 a 6% amarelo · acima de 6% vermelho

// atividades que usam guindaste/plataforma (custo de equipamento por unidade produzida)
const RE_RELAC_EQUIP = /ICAMENTO|VIGA|MONTAGEM|TELHA|FECHAMENTO|MARQUISE|CALHA|PERFILAGEM/;
const reMediana = xs => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) return 0; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const reTry = (fn, rot) => { try { return fn(); } catch (e) { console.error('Relatório das empresas —', rot, e); return { erro: `${rot}: ${e.message || e}` }; } };
const reSm = (cls, txt) => `<span class="sm ${cls}"><i></i>${txt}</span>`;
const reMoeda = v => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const rePct = (v, d = 0) => (v == null || isNaN(v) ? '—' : nf(v, d) + '%');
function reFarolPct(p, semMeta) {
  if (semMeta || p == null) return ['nd', 'sem meta'];
  return p >= 100 ? ['vd', 'meta atingida'] : p >= 90 ? ['am', 'no limite'] : ['vm', 'abaixo da meta'];
}
const reSemFase = fn => { const f = faseFiltro; faseFiltro = ''; try { return fn(); } finally { faseFiltro = f; } };   // o relatório ignora o filtro de fase do topo
const reLinhas = c => reSemFase(() => ganLinhas(c));
const reSemanas = (ini, fim) => { const s = new Set(); for (let d = ini; d <= fim; d = add(d, 1)) s.add(segunda(d)); return [...s].sort().map(sg => ({ ini: maxD(ini, sg), fim: minD(fim, add(sg, 6)), seg: sg })); };
const reSomaJan = (m, a, b) => { let t = 0; m.forEach((v, d) => { if (d >= a && d <= b) t += v; }); return t; };   // soma de uma série por dia dentro da janela
// o acumulado (medido, saldo, % acumulado) só aparece quando o relatório vai do INÍCIO DA OBRA até a data atual; fora disso vale só o período
const reDesdeInicio = (ini, fim) => ini <= ((M.datas && M.datas[0]) || '0000-01-01') && fim >= ref;
const reUnTxt = (v, un) => `${nf(v, un === '%' ? 1 : 1)}${un ? ' ' + esc(un) : ''}`;

// ---------------------------------------------------------------- planos 5W2H = base do resumo do período
// Cada atividade dos planos ativos que cruzam o período, já na parte da empresa (atividade dividida entre EJ e CMM conta metade para cada uma),
// com a série planejada e a série lançada por dia.
const rePlanosDoPeriodo = (ini, fim) => (PL.dados?.planos || []).filter(p => !['rascunho', 'arquivado'].includes(p.status) && p.inicio && p.fim && Array.isArray(p.itens) && p.inicio <= fim && p.fim >= ini);
function rePlanoItens(emp, ini, fim) {
  const out = [];
  rePlanosDoPeriodo(ini, fim).forEach(p => {
    const pc = plPlanoCombinado([p], emp);
    if (!pc) return;
    const ce = emp ? pjDaEmpresa(plCalc(pc), emp, pc) : plCalc(pc);   // sem empresa = relatório geral: a obra inteira, sem dividir as atividades
    ce.itens.forEach(x => out.push({ plano: p, c: ce, x }));
  });
  return out;
}
// Fase 1 e Fase 2 não são mais referência: o mesmo serviço do galpão (ou do mesmo anexo) vira UMA linha com o somatório.
const reFrenteBase = f => (ehFrenteAnexa(f) ? ganNorm(f) : /FECHAMENTO/.test(ganNorm(f)) ? 'GALPAO FECHAMENTO' : 'GALPAO');
const reChaveItem = x => `${ganNorm(x.ativ?.it?.servico || x.it.atividade)}|${reFrenteBase(x.it.frente || x.ativ?.it?.frente || '')}`;
const reFrenteTxt = f => cap(String(f || '').replace(/\s*\bF[12]\b\s*/i, ' ').replace(/\s+/g, ' ').trim());
const reStatusPior = sts => ['ATRASADO', 'NO LIMITE', 'NO PRAZO', 'ADIANTADO', 'A INICIAR', 'CONCLUÍDO'].find(st => sts.includes(st)) || sts[0] || '';

// ---------------------------------------------------------------- 1. produção do período
// Meta do período = o planejado no 5W2H entre a data inicial e a final; previsto até o corte = do início do período até a última data
// mencionada (ou a data de referência, se vier antes); realizado = o lançado no mesmo trecho. Entram todas as atividades do plano e todas as executadas.
function reProducao(emp, ini, fim, c, ls) {
  const its = rePlanoItens(emp, ini, fim), porChave = new Map();
  its.forEach(({ x }) => {
    const meta = reSomaJan(x.mapaPlan, ini, fim), prev = reSomaJan(x.mapaPlan, ini, c), real = Math.min(reSomaJan(x.real, ini, c), Number(x.it.qtd) || Infinity);   // nunca passa de 100% do que o plano prevê
    if (!(meta > 0 || prev > 0 || real > 0)) return;
    const k = reChaveItem(x), o = porChave.get(k) || { serv: x.it.atividade, un: x.it.unidade, fonte: 'plano 5W2H', servNorm: ganNorm(x.ativ?.it?.servico || x.it.atividade), meta: 0, prev: 0, real: 0 };
    o.meta += meta; o.prev += prev; o.real += real; porChave.set(k, o);
  });
  const linhas = [...porChave.values()];
  const cobertos = new Set(its.map(({ x }) => ganNorm(x.ativ?.it?.servico || x.it.atividade)));
  // atividades executadas que não estão em nenhum plano: meta cadastrada (aba Metas) quando houver
  const kpis = reSemFase(() => paresMeta()).filter(([e]) => e === emp).map(([e, sv]) => kpiPer(e, sv, ini, fim, c));
  const extras = new Map();
  ls.forEach(l => {
    const meu = (l.porEmp || []).find(y => y.nome === emp);
    const per = meu ? soma0(meu.ds.filter(([d]) => d >= ini && d <= c), ([, v]) => v) : 0;
    if (!(per > 0)) return;
    const nome = cap(l.it.servico_exib || l.it.servico), sn = ganNorm(l.it.servico_exib || l.it.servico);
    if (cobertos.has(ganNorm(l.it.servico)) || cobertos.has(sn)) return;
    const o = extras.get(sn) || { serv: nome, un: plUnidade(l.it), fonte: 'cronograma', servNorm: sn, meta: null, prev: null, real: 0 };
    o.real += per; extras.set(sn, o);
  });
  extras.forEach(o => {
    const k = kpis.find(y => ganNorm(y.serv) === o.servNorm);
    if (k && k.prevTotal > 0) { o.meta = k.prevTotal; o.prev = k.prev; o.real = Math.max(o.real, k.real); o.fonte = 'meta cadastrada'; }
    linhas.push(o);
  });
  if (!its.length) kpis.filter(k => (k.prevTotal > 0 || k.real > 0) && !linhas.some(o => o.servNorm === ganNorm(k.serv)))
    .forEach(k => linhas.push({ serv: k.serv, un: k.un || '', fonte: 'meta cadastrada', servNorm: ganNorm(k.serv), meta: k.prevTotal, prev: k.prev, real: k.real }));
  linhas.forEach(o => { o.desvio = o.prev == null ? null : o.real - o.prev; o.pct = o.prev > 0 ? o.real / o.prev * 100 : null; });
  linhas.sort((a, b) => (b.real > 0) - (a.real > 0) || a.serv.localeCompare(b.serv));
  const comMeta = linhas.filter(o => o.meta > 0), prev = soma0(comMeta, o => o.prev), realTot = soma0(comMeta, o => o.real);
  return { linhas, prev, real: realTot, total: soma0(comMeta, o => o.meta), pct: prev > 0 ? realTot / prev * 100 : null,
    atingidas: comMeta.filter(o => o.real >= o.meta * .999).length, comMeta: comMeta.length, base: its.length ? 'plano 5W2H' : 'metas cadastradas' };
}

// ---------------------------------------------------------------- 2. meta de cada semana (atividades do plano 5W2H)
function reMetaSemanal(emp, ini, fim, c) {
  const its = rePlanoItens(emp, ini, fim);
  const pares = its.length ? [] : reSemFase(() => paresMeta()).filter(([e]) => e === emp);
  return reSemanas(ini, fim).map(w => {
    let ks;
    if (its.length) {
      const m = new Map();
      its.forEach(({ x }) => {
        const meta = reSomaJan(x.mapaPlan, w.ini, w.fim);
        if (!(meta > 0)) return;
        const k = reChaveItem(x), o = m.get(k) || { serv: cap(x.it.atividade), un: x.it.unidade, prevTotal: 0, real: 0 };
        o.prevTotal += meta; o.real += Math.min(reSomaJan(x.real, w.ini, minD(w.fim, c)), Number(x.it.qtd) || Infinity); m.set(k, o);
      });
      ks = [...m.values()];
    } else ks = pares.map(([e, sv]) => kpiPer(e, sv, w.ini, w.fim, c)).filter(k => k.prevTotal > 0);
    const atingidas = ks.filter(k => k.real >= k.prevTotal * .999).length;
    const encerrada = w.fim <= c, noPeriodo = w.ini <= c;
    return { ...w, ks, atingidas, total: ks.length, encerrada, noPeriodo, plano: its.length > 0,
      ok: ks.length ? atingidas === ks.length : null, pct: soma0(ks, k => k.prevTotal) > 0 ? soma0(ks, k => Math.min(k.real, k.prevTotal)) / soma0(ks, k => k.prevTotal) * 100 : null };
  });
}

// ---------------------------------------------------------------- 3. atividades que a empresa precisava iniciar
// Quantidade, realizado acumulado e % acumulada vêm do CATÁLOGO DE ATIVIDADES do BM (aba Financeiro › Medição) da própria empresa.
function reBmDaLinha(emp, it, ate) {
  let ats;
  if (it._eclusa) { const cod = (ECLUSA_VJ.find(e => e[0] === it._eclusa) || [])[2] || []; ats = bmAtiv(emp).filter(a => cod.includes(a.codigo)); }
  else {
    ats = ganBmAtividades(it).filter(a => a.empresa === emp);
    if (ehFrenteAnexa(it.frente)) {   // anexo: só o item do catálogo do próprio anexo (a marquise do galpão é o item 3.1.x)
      const fr = ganNorm(it.frente), K = (fr.match(/ECLUSA|PORTARIA|REFEITORIO|VESTIARIO|VIVENCIA|PASSARELA|MARQUISE|QDF|HVAC/) || [])[0];
      ats = ats.filter(a => K && ganNorm(`${a.item_desc || ''} ${a.atividade || ''}`).includes(K) && (!/GALPAO/.test(fr) || String(a.item).startsWith('3.1.')));
    }
  }
  if (!ats.length) return null;
  const itens = bmMontarItens(ats.map(a => ({ a, real: bmRealizado(a, ate) })));
  const valor = soma0(itens, i => i.valor['RÓTULA'] || 0), pct = valor > 0 ? soma0(itens, i => i.pct * (i.valor['RÓTULA'] || 0)) / valor : soma0(itens, i => i.pct) / itens.length;
  const unidades = [...new Set(ats.map(a => a.unidade || '').filter(Boolean))];
  const misto = unidades.length > 1;   // atividades em unidades diferentes (vão, un, checklist…) não se somam: fica só o % da medição
  return { qtd: misto ? null : soma0(ats, a => Number(a.qtd) || 0), real: misto ? null : soma0(itens, i => soma0(i.ats, x => x.real)), pct: pct * 100, un: unidades.join(' / '), cods: ats.map(a => a.codigo), n: ats.length };
}
function reAtividades(emp, ini, fim, c, ls) {
  const brutas = [];
  ls.forEach(l => {
    const it = l.it, emps = plEmpresasDe(it), meu = (l.porEmp || []).find(x => x.nome === emp);
    if (!emps.includes(emp) && !meu) return;
    if (!l.ini || l.ini > fim) return;                               // ainda não era para começar
    if (l.status === 'CONCLUÍDO' && l.rf && l.rf < ini) return;       // já encerrada antes do período
    const bm = reBmDaLinha(emp, it, c);
    if (!bm && !it._eclusa && ganBmAtividades(it).length) return;      // o catálogo existe, mas é de outra empresa (ex.: telhas da Globo no relatório da EJ)
    const ds = meu ? meu.ds : [];
    brutas.push({ l, it, bm, ate: soma0(ds.filter(([d]) => d <= c), ([, v]) => v), per: soma0(ds.filter(([d]) => d >= ini && d <= fim && d <= c), ([, v]) => v), primeira: ds.length ? ds[0][0] : null });
  });
  // Fase 1 + Fase 2 do mesmo serviço = uma linha só (somatório); o catálogo do BM cobre o galpão inteiro, então é lido uma vez
  const grupos = new Map();
  brutas.forEach(b => { const k = `${ganNorm(b.it.servico_exib || b.it.servico)}|${reFrenteBase(b.it.frente)}`; (grupos.get(k) || grupos.set(k, []).get(k)).push(b); });
  const linhas = [...grupos.values()].map(g => {
    const p = g[0], bm = (g.find(x => x.bm) || {}).bm || null, primeiras = g.map(x => x.primeira).filter(Boolean).sort();
    const iniG = g.map(x => x.l.ini).sort()[0], prazoG = g.map(x => x.l.prazo).filter(Boolean).sort().pop() || null, ate = soma0(g, x => x.ate);
    const bmIniciou = !!(bm && bm.pct > 0);
    return { nome: cap(p.it.servico_exib || p.it.servico), frente: reFrenteTxt(p.it.frente), ini: iniG, prazo: prazoG, un: plUnidade(p.it), qtd: soma0(g, x => Number(x.it.qtd) || 0), bm,
      ate, per: soma0(g, x => x.per), primeira: primeiras[0] || null, iniciada: ate > 0 || bmIniciou, noPeriodo: iniG >= ini,
      status: reStatusPior(g.map(x => x.l.status)), atrasadaDeInicio: iniG < c && !(ate > 0 || bmIniciou) };
  });
  linhas.sort((a, b) => (a.iniciada - b.iniciada) || a.ini.localeCompare(b.ini) || a.nome.localeCompare(b.nome));
  return { linhas, naoIniciadas: linhas.filter(x => !x.iniciada).length, iniciadas: linhas.filter(x => x.iniciada).length };
}

// ---------------------------------------------------------------- 4. previsto × realizado nas atividades da empresa
// Produção da coluna com o MESMO nome do serviço (sem casar por trecho de texto): "Marquise – Vigas Principais" não soma as "Vigas" do galpão.
function reProdExata(emp, nome, ini, fim) {
  const e = empresa(emp);
  return soma0((e?.servicos || []).filter(s => ganNorm(s.nome) === ganNorm(nome)), s => producaoServicoValor(e, s, ini, fim));
}
function rePrevistoRealizado(emp, ini, fim, c) {
  const e = empresa(emp), nomes = [...new Map((e?.servicos || []).map(s => [ganNorm(s.nome), s.nome])).values()];
  const rows = [];
  nomes.forEach(serv => {
    const cli = previstoClienteDaEmpresa(serv, emp, ini, c);
    let previsto, real, un = '', n = 1, base = 'cronograma do cliente';
    if (cli) { previsto = cli.previsto; un = cli.m2 ? 'm²' : ''; n = cli.n; real = cli.m2 ? realizadoPeriodoItem(cli.item, emp, ini, fim) : prodServico(serv, emp, ini, fim); }
    else {
      const ms = (M.metas || []).filter(m => m.empresa === emp && m.servico === serv && m.fim >= ini && m.inicio <= fim);
      previsto = soma0(ms, m => prevMeta(m, ini, c)); real = reProdExata(emp, serv, ini, fim); base = 'meta cadastrada';
    }
    const acum = cli ? prodServico(serv, emp, '0000-01-01', c) : reProdExata(emp, serv, '0000-01-01', c);
    if (previsto || real || acum) rows.push({ serv, previsto, real, un, n, base, pct: previsto ? real / previsto * 100 : null, acum });
  });
  return { rows };
}

// ---------------------------------------------------------------- 5. planos 5W2H (atingimento do plano)
// Tudo na parte da empresa (pjDaEmpresa): o realizado é o que a própria empresa lançou; o resumo junta todos os planos do período.
function rePctItens(itens) {
  const pesoTot = soma0(itens, x => x.it.peso || 1) || 1;
  const pctPlan = soma0(itens, x => (x.it.peso || 1) / pesoTot * (x.it.qtd ? Math.min(1, x.planAc / x.it.qtd) : 0)) * 100;
  const pctReal = soma0(itens, x => (x.it.peso || 1) / pesoTot * (x.it.qtd ? Math.min(1, x.realAc / x.it.qtd) : 0)) * 100;
  return { pctPlan, pctReal, desvio: pctReal - pctPlan };
}
function rePlanos(emp, ini, fim, c) {
  const rows = [], todos = [];
  rePlanosDoPeriodo(ini, fim).forEach(p => {
    const pc = plPlanoCombinado([p], emp);
    if (!pc) return;
    const c0 = plCalc(pc), ce = emp ? pjDaEmpresa(c0, emp, pc) : c0, v = rePctItens(ce.itens), st = plStatusPlano({ ...c0, ...v, itens: ce.itens, concl: ce.itens.filter(x => x.status === 'CONCLUÍDO').length });
    const encerrado = p.fim <= c, atingido = v.pctReal >= 99.5;
    const veredito = atingido ? ['vd', 'PLANO ATINGIDO'] : encerrado ? ['vm', 'PLANO NÃO ATINGIDO'] : v.desvio >= -1 ? ['vd', 'NO RITMO DO PLANO'] : v.desvio >= -5 ? ['am', 'ABAIXO DO PLANEJADO'] : ['vm', 'MUITO ABAIXO DO PLANEJADO'];
    rows.push({ plano: p, c: { ...c0, ...v }, st, veredito, itens: ce.itens });
    todos.push(...ce.itens);
  });
  const geral = todos.length ? (() => {
    const v = rePctItens(todos), encerrado = rows.every(r => r.plano.fim <= c), atingido = v.pctReal >= 99.5;
    return { ...v, n: rows.length, atividades: todos.length, veredito: atingido ? ['vd', 'PLANO ATINGIDO'] : encerrado ? ['vm', 'PLANO NÃO ATINGIDO'] : v.desvio >= -1 ? ['vd', 'NO RITMO DO PLANO'] : v.desvio >= -5 ? ['am', 'ABAIXO DO PLANEJADO'] : ['vm', 'MUITO ABAIXO DO PLANEJADO'] };
  })() : null;
  return { rows, geral };
}

// ---------------------------------------------------------------- 6. avanço físico × catálogo do BM e resumo financeiro (medido)
function reBM(emp, ini, fim, c) {
  const R = 'RÓTULA', ats = bmAtiv(emp);
  if (!ats.length) return { sem: true };
  const fimIt = bmItens(emp, c), antIt = bmItens(emp, add(ini, -1)), ant = new Map(antIt.map(it => [it.item, it]));
  const itens = fimIt.map(it => {
    const a = ant.get(it.item), pctAnt = a ? a.pct : 0, valor = it.valor[R] || 0;
    const reaisAnt = a ? new Map(a.ats.map(x => [x.a.codigo, x.real])) : new Map();
    return { item: it.item, desc: it.desc, valor, pct: it.pct, pctAnt, pctPer: it.pct - pctAnt, medido: it.pct * valor, medidoPer: (it.pct - pctAnt) * valor,
      ats: it.ats.map(x => ({ a: x.a, real: x.real, pct: x.pct, realPer: x.real - (reaisAnt.get(x.a.codigo) || 0) })) };
  });
  const contrato = soma0(itens, i => i.valor), acum = soma0(itens, i => i.medido), per = soma0(itens, i => i.medidoPer);
  const bms = bmPeriodos(emp).slice(-8).map(p => { const cc = bmCalc(emp, p), t = cc.tot[R]; return { p, medidoPer: t.per, pctPer: t.pctPer, pctAcum: t.pctAcum, faturar: cc.faturar[R], fechado: p.fechado }; });
  return { itens, contrato, acum, per, pctAcum: contrato ? acum / contrato : 0, pctPer: contrato ? per / contrato : 0, saldo: contrato - acum, bms, desdeInicio: reDesdeInicio(ini, fim) };
}

// ---------------------------------------------------------------- 7. projeção financeira (planos 5W2H ativos × preço do BM)
function reProjecao(emp, bm) {
  const pl = plPlanoCombinado(pjPlanosAtivos(), emp);
  if (pl) {
    const c0 = plCalc(pl), c = emp ? pjDaEmpresa(c0, emp, pl) : c0, r = pjCalc(pl, c, 1, 'RÓTULA');
    const semanas = new Map();
    r.itens.forEach(i => i.proj.forEach((v, d) => { if (d > r.base) semanas.set(segunda(d), (semanas.get(segunda(d)) || 0) + v * i.p); }));
    const brutas = r.itens.map(i => {
      let ac = Math.min(i.qtd, i.x.realAc);
      i.proj.forEach((v, d) => { if (d <= r.fimPlano) ac += v; });
      return { chave: reChaveItem(i.x), atividade: i.x.it.atividade, un: i.x.it.unidade, qtd: i.qtd, preco: i.p, valor: i.valor, exec: Math.min(i.x.realAc, i.qtd) * i.p, fis: Math.min(i.x.realAc, i.qtd),
        noFim: Math.min(ac, i.qtd) * i.p, saldo: Math.max(0, i.qtd - i.x.realAc) * i.p, termina: i.termina, fim: i.x.it.fim, semValor: i.pr.origem === 'sem' };
    });
    const gr = new Map();
    brutas.forEach(b => (gr.get(b.chave) || gr.set(b.chave, []).get(b.chave)).push(b));
    const linhas = [...gr.values()].map(bs => {   // Fase 1 + Fase 2 = uma linha
      const qtd = soma0(bs, b => b.qtd), valor = soma0(bs, b => b.valor);
      return { atividade: bs[0].atividade, un: bs[0].un, qtd, preco: qtd ? valor / qtd : bs[0].preco, valor, exec: soma0(bs, b => b.exec), pctFis: qtd ? soma0(bs, b => b.fis) / qtd * 100 : 0,
        noFim: soma0(bs, b => b.noFim), saldo: soma0(bs, b => b.saldo), termina: bs.map(b => b.termina).filter(Boolean).sort().pop() || null, fim: bs.map(b => b.fim).sort().pop(), semValor: bs.some(b => b.semValor) };
    });
    return { base: 'planos', totalPlano: r.totalPlano, planoAteHoje: r.planoAteHoje, exec: r.exec, aoFim: r.aoFimPlano, termina: r.termina, fimPlano: r.fimPlano,
      semanas: [...semanas.entries()].sort().slice(0, 8), linhas, semValor: r.semValor.length };
  }
  if (!bm || bm.sem) return { base: 'nenhuma' };
  // sem plano 5W2H: ritmo financeiro dos últimos 14 dias de calendário → quando o saldo do catálogo seria medido
  const c = minD(ref, M.referencia || ref), nomes = emp ? [emp] : (M.empresas || []).map(e => e.nome).filter(Boolean);
  const v14 = soma0(nomes, n => soma0(bmItens(n, c), i => i.pct * (i.valor.RÓTULA || 0)) - soma0(bmItens(n, add(c, -14)), i => i.pct * (i.valor.RÓTULA || 0))), porDia = v14 / 14;
  const dias = porDia > 0 ? Math.ceil(bm.saldo / porDia) : null;
  return { base: 'catalogo', saldo: bm.saldo, porDia, termina: dias != null && dias < 1500 ? add(c, dias) : null, v14 };
}

// ---------------------------------------------------------------- 8. equipamentos e abastecimento: período, histórico dos BMs e projeção
function reAbastecimento(emp, c, horizonteSemanas) {
  const us = ratear((T.usos || []).filter(u => u.data && u.data <= c && (ganNorm(u.uso).includes('ABASTECIMENTO') || (u.litros || 0) > 0 || (u.custo_combustivel || 0) > 0))).filter(r => !emp || r.empAjust === emp);
  const porDia = new Map();
  us.forEach(r => {
    const o = porDia.get(r.data) || { data: r.data, litros: 0, valor: 0 };
    o.litros += r.litrosR || 0;
    o.valor += r.combR > 0 ? r.combR : (r.litrosR || 0) * (Number(r.preco_litro) || 0);
    porDia.set(r.data, o);
  });
  const dias = [...porDia.values()].filter(x => x.litros > 0).sort((a, b) => a.data.localeCompare(b.data)).slice(-8);   // últimos abastecimentos
  if (!dias.length) return { sem: true };
  const med = reMediana(dias.map(x => x.litros));
  const validos = dias.filter(x => x.litros >= med * .4 && x.litros <= med * 2.5), descartados = dias.length - validos.length;   // corta lançamentos atípicos
  const pesos = validos.map((_, k) => k + 1), soma = soma0(pesos, w => w);
  const litrosMedio = validos.reduce((s, x, k) => s + x.litros * pesos[k], 0) / soma;   // média ponderada: o mais recente pesa mais
  const precos = validos.filter(x => x.valor > 0).map(x => x.valor / x.litros).slice(-5);
  const preco = reMediana(precos);
  const span = Math.max(7, diasEntre(validos[0].data, c) + 1);
  const porSemana = validos.length / (span / 7);   // abastecimentos por semana (período ocioso reduz a frequência)
  const litrosSemana = litrosMedio * porSemana, custoSemana = litrosSemana * preco;
  return { dias, validos, descartados, litrosMedio, preco, porSemana, litrosSemana, custoSemana, quatro: custoSemana * 4, horizonte: custoSemana * horizonteSemanas, horizonteSemanas };
}
// Histórico dos últimos BMs: custo de equipamento por dia útil (o BM mais recente pesa mais) e por unidade produzida nas atividades relacionadas a equipamento.
function reHistoricoEquip(emp, c, iniPadrao) {
  const relac = RE_RELAC_EQUIP;
  const e = empresa(emp), servRel = [...new Map((e?.servicos || []).filter(s => relac.test(ganNorm(s.nome))).map(s => [ganNorm(s.nome), s.nome])).values()];
  const primeiroUso = (T.usos || []).filter(u => empresasDe(u.empresa).includes(emp) && u.data).map(u => u.data).sort()[0] || iniPadrao || c;
  const bms = bmPeriodos(emp).slice(-3).map(p => {
    const pIni = p.ini === '0000-01-01' ? primeiroUso : p.ini, pFim = minD(p.fim, c);
    if (pFim < pIni) return null;
    const dd = bmDeducoes(emp, { ...p, ini: p.ini }, 0), du = Math.max(1, contarDiasUteis(add(pIni, -1), pFim));
    const un = soma0(servRel, s => prodServico(s, emp, pIni, pFim));
    return { p, equip: dd.equip, comb: dd.comb, litros: dd.litros, du, un, ini: pIni, fim: pFim };
  }).filter(Boolean);
  const pesos = bms.map((_, k) => k + 1), sp = soma0(pesos, w => w) || 1;
  const diaEquip = bms.length ? bms.reduce((s, b, k) => s + (b.equip / b.du) * pesos[k], 0) / sp : null;
  const comUn = bms.filter(b => b.un > 0 && b.equip > 0);
  const porUn = comUn.length ? soma0(comUn, b => b.equip) / soma0(comUn, b => b.un) : null;
  return { relac, bms, diaEquip, porUn };
}
// Projeção de equipamentos: só a janela seguinte ao período, com a MESMA quantidade de dias úteis do período (uma semana = 5).
// Considera apenas a plataforma (PTA, uma diária por dia útil) e o guindaste (só nos dias de içamento previstos, no máximo 2 diárias por semana).
function reProjEquip(emp, ini, fim, c, ls) {
  const du = Math.max(1, contarDiasUteis(add(ini, -1), fim)), de = add(fim, 1), dias = [];
  for (let d = de; dias.length < du && d < add(de, 400); d = add(d, 1)) if (diaUtil(d)) dias.push(d);
  const ateJan = dias[dias.length - 1];
  const disp = pjEquipDisponiveis(), kit = pjKitSelecionado(disp).map(n => disp.find(d => d.nome === n)).filter(Boolean);
  const classe = cl => { const eq = kit.filter(k => k.classe === cl); return { nomes: eq.map(k => k.nome), diaria: soma0(eq, k => k.dia.v), origem: eq.map(k => `${k.nome}: ${k.dia.origem}`).join(' · ') }; };
  const pta = classe('plataforma'), gui = classe('guindaste');
  // dias de içamento previstos (joist e vigas do galpão): série planejada dos planos 5W2H da empresa e saldo redistribuído; sem plano, as atividades ativas do cronograma
  const prev = new Set(), ehIc = x => { const n = ganNorm(x.ativ?.it?.servico || x.it.atividade); return (/ICAMENTO/.test(n) || n === 'VIGAS') && !ehFrenteAnexa(x.ativ?.it?.frente); };
  const its = rePlanoItens(emp, ini, ateJan).filter(({ x }) => ehIc(x));
  its.forEach(({ x }) => { dias.forEach(d => { if ((x.mapaPlan.get(d) || 0) > 0 || (x.redistrib && (x.redistrib.get(d) || 0) > 0) || (x.falta > 0 && d > x.it.fim)) prev.add(d); }); });   // plano ou saldo ainda pendente depois do fim do plano
  let fonte = 'plano 5W2H';
  if (!its.length) {
    fonte = 'cronograma';
    ls.filter(l => { const n = ganNorm(l.it.servico); return (/ICAMENTO/.test(n) || n === 'VIGAS') && !ehFrenteAnexa(l.it.frente) && l.status !== 'CONCLUÍDO' && (!emp || plEmpresasDe(l.it).includes(emp) || (l.porEmp || []).some(y => y.nome === emp)); })
      .forEach(l => dias.forEach(d => { if (l.ini && l.ini <= d && (l.prazo || '9999-12-31') >= d) prev.add(d); }));
  }
  const prevDias = [...prev].sort(), maxGui = Math.min(du, Math.max(1, Math.round(du * 2 / 5)));
  const diasGui = prevDias.slice(0, maxGui);
  const custoPta = pta.diaria * dias.length, custoGui = gui.diaria * diasGui.length;
  return { du, de, ate: ateJan, dias, pta, gui, ptaDias: dias.length, guiDias: diasGui, guiPrevistos: prevDias.length, maxGui, custoPta, custoGui, total: custoPta + custoGui, fonte };
}
function reEquipamentos(emp, ini, fim, c, atv, ls) {
  const dados = relEquipDados(emp, ini, fim, 'todos'), vazio = { custo: 0, litros: 0, comb: 0, total: 0, dias: new Set() };
  const tot = emp ? (dados.empresas.find(x => x.empresa === emp) || vazio)
    : { custo: soma0(dados.empresas, x => x.custo), litros: soma0(dados.empresas, x => x.litros), comb: soma0(dados.empresas, x => x.comb), total: soma0(dados.empresas, x => x.total), dias: new Set(dados.empresas.flatMap(x => [...x.dias])) };
  const proj = reProjEquip(emp, ini, fim, c, ls);
  const abast = reAbastecimento(emp, c, 1);
  if (!abast.sem) { abast.janela = abast.custoSemana * proj.du / 5; abast.janelaLitros = abast.litrosSemana * proj.du / 5; }   // abastecimento da semana seguinte (proporcional aos dias úteis do período)
  return { dados, tot, abast, proj };
}

// ---------------------------------------------------------------- 9. impactos gerados e sofridos
// Fornecedor mencionado no impacto: o nome do setor ("Fornecedor — EJ") ou, quando o setor é só "Fornecedor", as empresas citadas no texto do registro.
function reFornecedorMencionado(i) {
  const f = fornecedorDeSetor(impactoSetor(i));
  if (!f.isForn) return [];
  const nomes = fornecedoresImpacto(), acha = txt => nomes.filter(n => { const b = ganNorm(n); return b && new RegExp(`(^| )${b}( |$)`).test(ganNorm(txt)); });
  if (f.nome) { const a = acha(f.nome); return a.length ? a : [f.nome]; }
  return acha([i.motivo, i.paralisacao, i.obs, i.descricao, i.quando].filter(Boolean).join(' '));
}
// REGRA: setor Fornecedor + fornecedor mencionado = o impacto é GERADO pelo fornecedor mencionado (para a empresa citada é GERADO e NUNCA sofrido,
// mesmo quando ela própria é a afetada na montagem). Impacto de outro setor que atinge a empresa = SOFRIDO; com fornecedor de outra empresa, SOFRIDO por quem foi afetado.
function reImpactos(emp, ini, fim, c) {
  const lim = { ini, fim: c };
  const todos = impactosComAutomaticos().filter(i => { const p = periodoImpacto(i); return p.ini <= fim && p.fim >= ini; });
  const forn = new Map(todos.map(i => [i, reFornecedorMencionado(i)]));
  const gerou = i => (emp ? forn.get(i).some(n => ganNorm(n) === ganNorm(emp)) : forn.get(i).length > 0);   // geral: todo impacto com fornecedor mencionado é GERADO
  const gerados = todos.filter(gerou);
  const sofridos = todos.filter(i => (!emp || impactoEmpresas(i).includes(emp)) && !gerou(i));
  const semEmpresa = todos.filter(i => !impactoEmpresas(i).length).length;
  const rk = emp ? rankingImpactos(sofridos, [emp], lim) : null, me = rk && rk.empresas.find(x => x.nome === emp);
  const linha = (i, tipo) => ({ tipo, i, forn: forn.get(i), dias: somaMapa(diasPorImpacto(i, lim)) });
  const linhas = [...sofridos.map(i => linha(i, 'SOFRIDO')), ...gerados.map(i => linha(i, 'GERADO'))].sort((a, b) => String(a.i.data).localeCompare(String(b.i.data)));
  const comForn = todos.filter(i => fornecedorDeSetor(impactoSetor(i)).isForn);
  return { linhas, sofridos: sofridos.length, gerados: gerados.length, diasDiretos: emp ? (me ? me.dias : 0) : somaMapa(mapaImpactos(sofridos, lim)), diasCascata: me ? me.indireto : 0, diasGerados: somaMapa(mapaImpactos(gerados, lim)), semEmpresa, lim,
    fornTotal: comForn.length, fornOutra: comForn.filter(i => forn.get(i).length && !gerou(i)).length, fornSemNome: comForn.filter(i => !forn.get(i).length).length };
}

// ---------------------------------------------------------------- 10. tendência de efetivo
function reEfetivo(emp, ini, fim, c, ls) {
  const efDia = d => (emp ? efetivoEmpresaDia(emp, d).total : soma0((T.dp_efetivo || []).filter(r => r.data === d), r => r.quantidade || 0));   // sem empresa = efetivo total da obra
  const semAt = w => ls.filter(l => (!emp || plEmpresasDe(l.it).includes(emp) || (l.porEmp || []).some(x => x.nome === emp)) && l.ini && l.ini <= w.fim && (l.prazo || '9999-12-31') >= w.ini && l.status !== 'CONCLUÍDO');
  const media = w => { const ds = []; for (let d = w.ini; d <= w.fim && d <= c; d = add(d, 1)) if (diaUtil(d)) { const t = efDia(d); if (t > 0) ds.push(t); } return ds.length ? soma0(ds, x => x) / ds.length : null; };
  const segAtual = segunda(c), hist = [];
  for (let k = 5; k >= 0; k--) { const sg = add(segAtual, -7 * k); const w = { ini: sg, fim: add(sg, 6), seg: sg }; hist.push({ ...w, m: media(w) }); }
  const pts = hist.map((h, k) => [k, h.m]).filter(p => p[1] != null);
  let a = pts.length ? pts[pts.length - 1][1] : 0, b = 0;
  if (pts.length >= 2) {
    const n = pts.length, sx = soma0(pts, p => p[0]), sy = soma0(pts, p => p[1]), sxx = soma0(pts, p => p[0] * p[0]), sxy = soma0(pts, p => p[0] * p[1]), den = n * sxx - sx * sx;
    b = den ? (n * sxy - sx * sy) / den : 0; a = (sy - b * sx) / n;
  }
  const proj = k => Math.max(0, a + b * k);   // k = índice da semana na série (5 = semana atual)
  const semanas = [];
  const semsRel = reSemanas(ini, fim).map(w => w.seg);
  const todas = [...new Set([...semsRel, ...Array.from({ length: 4 }, (_, k) => add(segAtual, 7 * (k + 1)))])].sort();
  todas.forEach(sg => {
    const w = { ini: sg, fim: add(sg, 6), seg: sg }, atv = semAt(w);
    const lancado = sg <= segAtual ? media(w) : null;
    const k = 5 + Math.round(diasEntre(segAtual, sg) / 7);
    const distintas = [...new Map(atv.map(l => [ganNorm(l.it.servico_exib || l.it.servico), l])).values()];   // Fase 1 e Fase 2 do mesmo serviço contam uma só vez
    const necessario = soma0(distintas, l => (/PREMONT|PRE MONT/.test(ganNorm(l.it.servico)) ? RE_PESSOAS_PREMONTAGEM : RE_PESSOAS_POR_ATIVIDADE));
    const efetivo = lancado != null ? lancado : proj(k);
    semanas.push({ ...w, lancado, projetado: lancado == null, efetivo, atv: distintas.map(l => cap(l.it.servico_exib || l.it.servico)), necessario, saldo: efetivo - necessario });
  });
  const regs = (T.dp_efetivo || []).filter(r => (!emp || normEmp(r.empresa) === emp) && r.data && r.data >= ini && r.data <= fim);
  const dias = new Set(regs.map(r => r.data)), hd = soma0(regs, r => r.quantidade || 0);
  const pico = Math.max(0, ...[...dias].map(efDia));
  return { hist, semanas, tendencia: b, base: pts.length, homemDia: hd, mediaDia: dias.size ? hd / dias.size : null, pico };
}

// ---------------------------------------------------------------- 11. suprimentos: material retirado × joists previstos × realizados
// Retirada da SEMANA ANTECEDENTE ao período (mesma quantidade de semanas do período) × o que foi produzido no período. O consumo é informado por semana
// nomeada; a data de cada semana vem de Estoque › Consumo físico (✎ Editar coluna) ou, se faltar, do intervalo escrito no nome.
function reSuprimentos(emp, ini, fim, c) {
  const cf = estConsumoComCadastros(), regras = M.estoque_ifc?.regras || {}, servs = regras.consumo_por_servico || {};
  const emps = emp ? [emp] : (cf.empresas || []);   // sem empresa = relatório geral: soma das empresas com consumo físico
  if (!emps.length || (emp && !(cf.empresas || []).includes(emp))) return { sem: 'O consumo físico de material só é lançado para ' + (cf.empresas || []).join(' e ') + '.' };
  const mats = new Map(estMateriaisComCadastros().map(m => [ganNorm(m.tag), m]));
  const datas = consSemanasDatas(cf), nSem = reSemanas(ini, fim).length, alvoFim = add(segunda(ini), -1), alvoIni = add(segunda(ini), -7 * nSem);
  const alvo = (cf.semanas || []).filter(n => { const d = datas.get(n); return d && d.data >= alvoIni && d.data <= alvoFim; });
  const modo = alvo.length ? 'semana' : 'acumulado';   // sem semana datada antes do período: cai no acumulado e avisa
  const de = modo === 'semana' ? ini : '0000-01-01';
  const prodCache = new Map(), prod = nome => { if (!prodCache.has(nome)) prodCache.set(nome, soma0(emps.filter(e => temServ(nome, e)), e => prodServico(nome, e, de, c))); return prodCache.get(nome); };
  const temServ = (nome, e0) => !nome.startsWith('_') && M.empresas.some(e => (e0 ? e.nome === e0 : emps.includes(e.nome)) && e.servicos.some(s => s.nome === nome));
  // Ø1/2": 8 parafusos + 8 porcas + 8 arruelas por joist içada; o parafuso (FG005/FG006/FG007) é o específico da posição da joist (criterio_por_letra) e vem do apontamento
  const crit = (window._regras_baixa || {}).criterio_por_letra || regras.criterio_por_letra || {};
  const apJ = (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'JOIST' && emps.includes(a.empresa) && (!a.data || (a.data <= c && a.data >= de)));
  const joistsAp = soma0(apJ, a => a.qtd || 0), parafusoAp = new Map();
  apJ.forEach(a => { const cod = (crit[String(a.letra || '').toUpperCase()] || {}).parafuso; if (cod) parafusoAp.set(cod, (parafusoAp.get(cod) || 0) + 8 * (a.qtd || 0)); });
  const itens = [];
  (cf.itens || []).forEach(m => {
    const retirado = soma0(Object.entries(m.consumo_semanas || {}).filter(([n]) => modo === 'acumulado' || alvo.includes(n)), ([, d]) => soma0(emps, e => Number(d?.[e]) || 0));
    if (!(retirado > 0)) return;
    const refs = Object.entries(servs).filter(([nome, conf]) => temServ(nome, null) && (conf.itens || []).some(x => ganNorm(x.codigo) === ganNorm(m.tag)))
      .map(([nome, conf]) => ({ nome, por: Number(conf.itens.find(x => ganNorm(x.codigo) === ganNorm(m.tag)).por_unidade) || 0, real: prod(nome) })).filter(x => x.por > 0);
    let esperado = soma0(refs, x => x.por * x.real), exato = false;
    const realizadas = soma0(refs, x => x.real), refIc = refs.find(x => /ICAMENTO/.test(ganNorm(x.nome)));
    if (refIc && joistsAp > 0 && /^FG00[567]$/i.test(m.tag)) {   // parafuso específico: apontado por posição + o que passou do apontamento pela média do serviço
      esperado = (parafusoAp.get(String(m.tag).toUpperCase()) || 0) + Math.max(0, refIc.real - joistsAp) * refIc.por; exato = true;
    }
    const previstas = refs.length ? (esperado > 0 ? retirado * realizadas / esperado : retirado / refs[0].por) : null;   // unidades do serviço que o material retirado permitiria montar
    const perda = refs.length ? (retirado - esperado) / retirado * 100 : null;
    const sem = perda == null ? ['nd', 'SEM REFERÊNCIA'] : perda < 0 ? ['am', 'ATENÇÃO — retirada abaixo do necessário'] : perda <= RE_PERDA_VERDE ? ['vd', 'CONFORME — perda até 3%'] : perda <= RE_PERDA_AMARELO ? ['am', 'ATENÇÃO — perda de 3 a 6%'] : ['vm', 'NÃO CONFORME — perda acima de 6%'];
    const mat = mats.get(ganNorm(m.tag));
    itens.push({ tag: m.tag, produto: m.produto || mat?.produto || m.tag, material: mat?.material || '', retirado, refs, esperado, previstas, realizadas, perda, sem, exato });
  });
  itens.sort((a, b) => (b.perda ?? -999) - (a.perda ?? -999));
  const conta = cls => itens.filter(i => i.sem[0] === cls).length;
  return { itens, verdes: conta('vd'), amarelos: conta('am'), vermelhos: conta('vm'), semBase: conta('nd'), modo, alvo: alvo.map(n => ({ nome: n, ...datas.get(n) })), alvoIni, alvoFim,
    semData: (cf.semanas || []).filter(n => !datas.has(n)), semanasTotal: (cf.semanas || []).length };
}

// ---------------------------------------------------------------- mapa pintado da montagem (joists, vigas e contraventamentos)
// Mesma planta dos apontamentos de montagem, em SVG estático: cada peça é pintada pelo que foi apontado até a data de corte —
// cor forte da empresa = montada por ela NO PERÍODO; cor clara = montada por ela antes do período; cinza = montada por outra empresa; branco = pendente.
const RE_COR_OUTRA = '#b8c2cc';
const reEstadoPeca = (row, emp, ini, validas) => (!row ? 'pend' : (emp ? row.empresa === emp : (!validas || validas.has(row.empresa))) ? (row.data >= ini ? 'per' : 'ant') : 'outra');   // geral: só empresas com montagem (validas) pintam a peça; as demais ficam em cinza   // sem empresa (geral): toda peça apontada é das empresas, na cor de quem montou
const reCorPeca = (cores, row) => (cores.porEmp && row && row.empresa ? ((cores.corEmp || corEmpHex)(row.empresa) || cores.forte) : cores.forte);
const rePinta = (est, cores, row) => { const f = reCorPeca(cores, row); return ({ pend: cores.pend ? `fill="${cores.pend}" stroke="${cores.pendTr || '#c4cdd8'}"` : 'fill="#ffffff" stroke="#c4cdd8"',
  ant: cores.ant ? `fill="${cores.ant}" stroke="${cores.antTr || cores.ant}"` : `fill="${f}" fill-opacity=".35" stroke="${f}" stroke-opacity=".6"`,
  per: `fill="${f}" stroke="#14202b" stroke-width="1.2"`, outra: `fill="${RE_COR_OUTRA}" stroke="#94a3b8"` })[est]; };
const reTxt = (x, y, t, o = '') => `<text x="${x}" y="${y}" font-size="9" fill="#51606f" font-family="Arial,Helvetica,sans-serif" ${o}>${esc(t)}</text>`;

function reMapaPlanta(ctx, emp, ini, cores) {
  const eixos = ctx.cfg.eixos, passo = 10, mEsq = 70, mTop = 44, pad = 5, n = ctx.layout.length, colW = passo * 7 + 6, barH = passo - 2;
  const posL = {};
  let acum = 0;
  Object.entries(ctx.pos).forEach(([f, ps]) => {
    const qtd = ctx.layout.filter(q => q.faixa === f).length;
    posL[ps[0]] = acum; posL[ps[ps.length - 1]] = acum + qtd;
    ps.slice(1, -1).forEach(l => { posL[l] = acum + qtd / 2; });
    acum += qtd;
  });
  const yEst = l => mTop + posL[l] * passo;
  const ANC = [['A', 0], ['B', 4], ['C', 7], ['D', 10], ['E', 13], ['F', 16], ['G', 19], ['H', 23]];
  const yOitao = m => { for (let i = 1; i < ANC.length; i++) if (m <= ANC[i][1]) { const [l0, i0] = ANC[i - 1], [l1, i1] = ANC[i]; return yEst(l0) + (yEst(l1) - yEst(l0)) * (m - i0) / (i1 - i0); } return yEst('H'); };
  const xEixo = e => mEsq + eixos.indexOf(e) * colW, yFim = mTop + n * passo;
  const larg = mEsq + (eixos.length - 1) * colW + 24, alt = yFim + 40;
  const out = [`<svg viewBox="0 0 ${larg} ${alt}" style="width:100%;height:auto" role="img" aria-label="Mapa pintado de joists e vigas">`];
  Object.entries(ctx.pos).forEach(([f, ps]) => {
    const y0 = yEst(ps[0]), y1 = yEst(ps[ps.length - 1]);
    out.push(`<rect x="${mEsq}" y="${y0}" width="${(eixos.length - 1) * colW}" height="${y1 - y0}" fill="#f4f7fb"/>`, reTxt(10, (y0 + y1) / 2 + 3, f, 'font-weight="700"'));
  });
  eixos.forEach(e => { const x = xEixo(e); out.push(`<line x1="${x}" x2="${x}" y1="${mTop}" y2="${yFim}" stroke="#d3dbe4" stroke-width=".8"/>`, reTxt(x, mTop - 14, e, 'text-anchor="middle" font-weight="700"')); });
  ctx.letras.forEach(l => out.push(reTxt(mEsq - 8, yEst(l) + 3, l, 'text-anchor="end"')));
  const nJ = { per: 0, ant: 0, outra: 0, pend: 0 }, nV = { per: 0, ant: 0, outra: 0, pend: 0 };
  eixos.slice(0, -1).forEach((e, i) => {
    const rua = `${e}-${eixos[i + 1]}`, xl = xEixo(e) + pad, xr = xEixo(eixos[i + 1]) - pad;
    for (let k = 1; k <= n; k++) {
      const row = ctx.slotRow.get(`${rua}|${k}`), st = reEstadoPeca(row, emp, ini, cores.validas); nJ[st]++;
      out.push(`<rect x="${xl}" y="${mTop + (k - 1) * passo + 1}" width="${xr - xl}" height="${barH}" rx="2" ${rePinta(st, cores, row)} stroke-width=".7"/>`);
    }
    out.push(reTxt((xEixo(e) + xEixo(eixos[i + 1])) / 2, yFim + 18, `${ctx.totalRua.get(rua) || 0}/${ctx.limRua}`, 'text-anchor="middle"'));
  });
  out.push(reTxt(mEsq - 8, yFim + 18, 'joists/rua', 'text-anchor="end"'));
  eixos.forEach(e => ctx.letrasEixo(e).forEach(l => {
    const c = ctx.crit[l], m = ctx.vigaMontada.get(ctx.vigaId(e, l)), st = reEstadoPeca(m, emp, ini, cores.validas); nV[st]++;
    const yv = c.oitao ? yOitao(c.posicao_estacao) : yEst(l), tam = c.oitao || c.evento_viga === 'VIGA_INTERM_MONTADA' ? 7 : 11;
    out.push(`<rect x="${xEixo(e) - tam / 2}" y="${yv - tam / 2}" width="${tam}" height="${tam}" rx="1.5" ${rePinta(st, cores, m)} stroke-width="1"/>`);
  }));
  return { svg: out.join('') + '</svg>', nJ, nV };
}

function reMapaContrav(emp, ini, cores, feitas) {
  const fr = ((window._frentes || {}).frentes || {}).contraventamento, el = fr && fr.elevacao;
  if (!el) return null;
  const malha = (window._frentes || {}).malha || {}, eixosMm = malha.eixos_mm || {}, estMm = malha.estacoes_mm || {}, temMalha = Object.keys(eixosMm).length > 0;
  const mmPx = APC_MM_PX.grande, mEsq = 54, mTop = 40, mBase = 28;
  const ruas = malha.ruas && malha.ruas.length ? malha.ruas : el.ruas, comCth = new Set(el.ruas), est = el.estacoes;
  const eixos = [...new Set(ruas.flatMap(r => r.split('-')))].sort();
  const xEixo = e => (temMalha ? mEsq + (eixosMm[e] || 0) / mmPx : mEsq + eixos.indexOf(e) * (560 / mmPx) * 14);
  const yEst = e => (temMalha ? mTop + (estMm[e] || 0) / mmPx : mTop + est.indexOf(e) * (560 / mmPx) * 14);
  const larg = xEixo(eixos[eixos.length - 1]) - mEsq, alt = yEst(est[est.length - 1]) - mTop, W = mEsq + larg + 24, H = mTop + alt + mBase;
  const o = [`<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Mapa pintado do contraventamento">`];
  let ultimoY = -99;
  est.forEach(e => { const y = yEst(e); o.push(`<line x1="${mEsq}" y1="${y}" x2="${mEsq + larg}" y2="${y}" stroke="#e5eaf0" stroke-width=".6"/>`); if (y - ultimoY >= 9 || /^[A-H]$/.test(e)) { o.push(reTxt(mEsq - 7, y + 3, e, 'text-anchor="end"')); ultimoY = y; } });
  let ultimoX = -99;
  ruas.forEach(r => {
    const [a, b] = r.split('-'), x0 = xEixo(a), x1 = xEixo(b), tem = comCth.has(r);
    if (tem) o.push(`<rect x="${x0}" y="${mTop}" width="${x1 - x0}" height="${alt}" fill="#f4f7fb"/>`);
    o.push(`<line x1="${x0}" y1="${mTop}" x2="${x0}" y2="${mTop + alt}" stroke="#d3dbe4" stroke-width=".8"/>`);
    if (tem || x0 - ultimoX >= 22) { o.push(reTxt(x0, mTop - 8, a, `text-anchor="middle"${tem ? ' font-weight="700"' : ''}`)); ultimoX = x0; }
  });
  const fimX = xEixo(eixos[eixos.length - 1]);
  o.push(`<line x1="${fimX}" y1="${mTop}" x2="${fimX}" y2="${mTop + alt}" stroke="#d3dbe4" stroke-width=".8"/>`, reTxt(fimX, mTop - 8, eixos[eixos.length - 1], 'text-anchor="middle"'));
  const n = { per: 0, ant: 0, outra: 0, pend: 0 };
  el.paineis.forEach(p => {
    if (!comCth.has(p.rua) || !(p.de in estMm || !temMalha)) return;
    const [a, b] = p.rua.split('-'), x0 = xEixo(a), x1 = xEixo(b), y0 = yEst(p.de), y1 = yEst(p.ate), h = Math.max(y1 - y0, 3);
    const row = feitas.get(apcChave(p.marca, p.rua, `${p.de}-${p.ate}`)), st = reEstadoPeca(row, emp, ini, cores.validas); n[st]++;
    const traco = st === 'pend' ? (cores.pendTr || '#64748b') : st === 'outra' ? '#7b8794' : st === 'per' ? '#14202b' : st === 'ant' && cores.antTr ? cores.antTr : reCorPeca(cores, row);
    o.push(`<rect x="${x0 + 1}" y="${y0}" width="${Math.max(x1 - x0 - 2, 3)}" height="${h}" ${st === 'pend' && !cores.pend ? 'fill="#f8fafc" stroke="#94a3b8"' : rePinta(st, cores, row)} stroke-width=".6"/>`,
      `<line x1="${x0 + 1.5}" y1="${y0}" x2="${x1 - 1.5}" y2="${y0 + h}" stroke="${traco}" stroke-width=".9"/><line x1="${x1 - 1.5}" y1="${y0}" x2="${x0 + 1.5}" y2="${y0 + h}" stroke="${traco}" stroke-width=".9"/>`);
  });
  return { svg: o.join('') + '</svg>', n, total: el.paineis.filter(p => comCth.has(p.rua)).length };
}

// Telhas e perfilagem da Globo Aços: uma faixa por telha (0,485 m de largura, do eixo A ao H), do eixo 01 ao 20, pintada pelo apontamento
// (tipo TELHA ou PERFILAGEM). Dois desenhos, como no mapa das joists: Fase 2 (eixos 01 ao 11) e Fase 1 (eixos 11 ao 20).
function reMapaTelhas(emp, ini, cores, ate, chave, tipo) {
  const fr = ((window._frentes || {}).frentes || {})[chave];
  if (!fr) return null;
  const t = fr.telha || {}, n = fr.total, lar = t.largura_mm || 485, malha = (window._frentes || {}).malha || {}, em = malha.eixos_mm || {}, estMm = malha.estacoes_mm || {};
  const px = 3, mEsq = 52, mTop = 40, alto = 190, largMm = malha.largura_mm || 175980;
  const feitas = new Map(ate.filter(a => (a.tipo || '').toUpperCase() === tipo).map(a => [String(a.rua), a]));
  const primeiraF1 = Math.floor((t.fase1_ini_mm || 225000) / lar + 0.5) + 1, cont = { per: 0, ant: 0, outra: 0, pend: 0 };
  const desenho = (de, atei, nome) => {
    const nv = atei - de + 1, W = mEsq + nv * px + 20, H = mTop + alto + 36, X = i => mEsq + (i - de) * px;
    const o = [`<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="${esc(nome)}">`];
    Object.entries(estMm).filter(([l]) => /^[A-H]$/.test(l)).forEach(([l, y]) => { const yy = mTop + y / largMm * alto; o.push(`<line x1="${mEsq}" x2="${mEsq + nv * px}" y1="${yy}" y2="${yy}" stroke="#e5eaf0" stroke-width=".6" stroke-dasharray="3 3"/>`, reTxt(mEsq - 6, yy + 3, l, 'text-anchor="end"')); });
    for (let i = de; i <= atei; i++) {
      const row = feitas.get(String(i).padStart(4, '0')), st = reEstadoPeca(row, emp, ini); cont[st]++;
      o.push(`<rect x="${X(i)}" y="${mTop}" width="${px - .5}" height="${alto}" ${rePinta(st, cores, row)} stroke-width=".2" shape-rendering="crispEdges"/>`);
    }
    Object.keys(em).filter(k => k.length === 2).sort().forEach(e => { const i = em[e] / lar + 1; if (i >= de && i <= atei + 1) { const x = X(i); o.push(`<line x1="${x}" x2="${x}" y1="${mTop - 8}" y2="${mTop + alto + 4}" stroke="#94a3b8" stroke-width=".8"/>`, reTxt(x, mTop - 12, e, 'text-anchor="middle" font-weight="700"')); } });
    return { nome, svg: o.join('') + '</svg>' };
  };
  const fases = [desenho(1, Math.min(n, primeiraF1 - 1), 'Fase 2 (eixos 01 ao 11)'), desenho(primeiraF1, n, 'Fase 1 (eixos 11 ao 20)')];
  return { fases, n: cont, total: n, m2: (t.comprimento_m || 177.32) * lar / 1000 };
}

// Telhas do fechamento lateral (Globo Aços): cada trecho (vão dos lados A/H ou faixa do oitão) tem as telhas do IFC; apontar o trecho lança todas elas.
// Devolve, em telhas, o que foi feito no período, antes dele, por outra empresa e o que falta, no total e por parte (lado A, lado H, oitões).
function reTelhasFech(emp, ini, ate) {
  const fr = ((window._frentes || {}).frentes || {}).telha_fechamento;
  if (!fr) return null;
  const feitas = new Map(ate.filter(a => (a.tipo || '').toUpperCase() === 'TELHAFECH').map(a => [`${a.faixa}|${a.rua}`, a]));
  const n = { per: 0, ant: 0, outra: 0, pend: 0 }, m2n = { per: 0, ant: 0, outra: 0, pend: 0 };
  const partes = fr.partes.map(p => {
    const o = { nome: p.nome, total: p.total, per: 0, ant: 0, outra: 0, pend: 0, m2: { per: 0, ant: 0, outra: 0, pend: 0 } };
    p.celulas.forEach(c => {
      const st = reEstadoPeca(feitas.get(`${p.id}|${c.trecho}`) || (c.pai && feitas.get(`${p.id}|${c.pai}`)) || feitas.get(`${p.id}|${c.vao}`), emp, ini), m2 = c.m2 || apTelhaM2(fr);   // cada telha vale o m² do comprimento dela
      o[st] += c.total || 0; n[st] += c.total || 0; o.m2[st] += m2; m2n[st] += m2;
    });
    return o;
  });
  return { n, m2n, partes, total: fr.total, m2: apTelhaM2(fr), m2Contrato: (fr.telha || {}).m2_total_contrato || 0 };
}

// Fechamento lateral — estrutura (terças e espaçadores): uma célula por trecho, em cada parte (Lado A, Lado H, Oitão 01, Oitão 20)
// mesma elevação do Apontar montagem (desenho do IFC: pilares, terças, espaçadores e ST), com cada vão pintado pela situação
function reMapaFechElev(fr, feitas, emp, ini, cores, validas) {
  const n = { per: 0, ant: 0, outra: 0, pend: 0 }, W = 1000, H = 90, mE = 8, mT = 16, mB = 20;
  let svg = '';
  const partes = fr.partes.filter(p => p.elev).map(p => {
    const e = p.elev, o = { nome: p.nome, per: 0, ant: 0, outra: 0, pend: 0 };
    const sx = W / (e.fim - e.ini), X = v => mE + (v - e.ini) * sx, Z = z => mT + (e.zmax - z) / ((e.zmax - e.zmin) || 1) * H;
    let g = `<svg viewBox="0 0 ${W + mE * 2} ${H + mT + mB}" style="width:100%;height:auto" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(p.nome)}">`;
    p.celulas.forEach(c => {
      const r = e.cel[c.trecho]; if (!r) return;
      const row = feitas.get(`${p.id}|${c.trecho}`) || (c.pai && feitas.get(`${p.id}|${c.pai}`)), st = reEstadoPeca(row, emp, ini, validas);
      o[st]++; n[st]++;
      g += `<rect x="${X(r[0])}" y="${mT - 3}" width="${(r[1] - r[0]) * sx}" height="${H + 6}" ${rePinta(st, cores, row)} stroke-width="0.6"/>` + ((r[1] - r[0]) * sx >= 34 ? reTxt(X((r[0] + r[1]) / 2), H + mT + 15, c.trecho, 'text-anchor="middle" font-weight="700"') : '');
    });
    e.eixos.forEach(([nm, v, pr]) => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${mT - 4}" y2="${mT + H + 3}" stroke="${pr ? '#344054' : '#98a2b3'}" stroke-width="${pr ? 1.6 : 0.8}" ${pr ? '' : 'stroke-dasharray="3 3"'}/>` + (pr ? reTxt(X(v), mT - 6, nm, 'text-anchor="middle" font-weight="700"') : ''); });
    e.esp.forEach(([v, z1, z2]) => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${Z(z2)}" y2="${Z(z1)}" stroke="#7a5af8" stroke-width="0.5"/>`; });
    e.tercas.forEach(([a, b, z]) => { g += `<line x1="${X(a)}" x2="${X(b)}" y1="${Z(z)}" y2="${Z(z)}" stroke="#0b6bcb" stroke-width="1.3"/>`; });
    e.sup.forEach(([v, z]) => { g += `<rect x="${X(v) - 1.5}" y="${Z(z) - 1.5}" width="3" height="3" fill="#f79009"/>`; });
    svg += `<p class="nota"><b>${esc(p.nome)}</b> — ${e.vista === 'frontal' ? 'vista frontal' : 'vista lateral'} · ${o.per} ${cores.rotPer || 'no período'} · ${o.ant} antes · ${o.pend} pendente(s) de ${p.celulas.length}</p>` + g + '</svg>';
    return o;
  });
  return { svg, n, partes, total: soma0(fr.partes, p => p.celulas.length), elev: true };
}
function reMapaFech(emp, ini, cores, ate, validas) {
  const fr = ((window._frentes || {}).frentes || {}).fechamento;
  if (!fr || !(fr.partes || []).length) return null;
  const feitas = new Map(ate.filter(a => (a.tipo || '').toUpperCase() === 'FECHAMENTO').map(a => [`${a.faixa}|${a.rua}`, a]));
  if (fr.partes.some(p => p.elev)) return reMapaFechElev(fr, feitas, emp, ini, cores, validas);
  const n = { per: 0, ant: 0, outra: 0, pend: 0 }, cw = 40, ch = 26, gap = 3, mEsq = 92, mTop = 8;
  const maxC = Math.max(...fr.partes.map(p => p.celulas.length));
  const larg = mEsq + maxC * (cw + gap) + 6, alt = mTop + fr.partes.length * (ch + 16) + 4;
  let svg = `<svg viewBox="0 0 ${larg} ${alt}" style="width:100%;height:auto" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Fechamento lateral">`;
  const partes = fr.partes.map((p, i) => {
    const y = mTop + i * (ch + 16), o = { nome: p.nome, per: 0, ant: 0, outra: 0, pend: 0 };
    svg += reTxt(4, y + ch / 2 + 3, p.nome, 'font-weight="700"');
    p.celulas.forEach((c, j) => {
      const row = feitas.get(`${p.id}|${c.trecho}`), st = reEstadoPeca(row, emp, ini, validas), x = mEsq + j * (cw + gap);
      o[st]++; n[st]++;
      svg += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="3" ${rePinta(st, cores, row)}/><text x="${x + cw / 2}" y="${y + ch / 2 + 3}" text-anchor="middle" font-size="8" fill="${st === 'per' ? '#fff' : '#14202b'}" font-family="Arial,Helvetica,sans-serif">${esc(c.trecho)}</text>`;
    });
    return o;
  });
  return { svg: svg + '</svg>', n, partes, total: soma0(fr.partes, p => p.celulas.length) };
}

function reMapa(emp, ini, c, opc) {   // opc: cores próprias (RDO: dia / já feito / falta em cores fixas, sem cor por empresa)
  const regras = window._regras_baixa, es = emp ? [empresa(emp)].filter(Boolean) : (M.empresas || []);   // sem empresa = geral: vale o catálogo de qualquer empresa
  const cfgAp = (regras && regras.apontamento) || {};
  const temJoist = !!(regras && es.some(e => e.servicos.some(s => s.nome === cfgAp.servico_joist || s.nome === cfgAp.servico_viga)));
  const temTelha = es.some(e => e.servicos.some(s => ehTelhar(ganNorm(s.nome)))), temPerfil = es.some(e => e.servicos.some(s => ganNorm(s.nome).includes('PERFILAGEM')));
  const temTFech = es.some(e => e.servicos.some(s => ganNorm(s.nome) === 'FECHAMENTO'));
  if (!temJoist && !temTelha && !temPerfil && !temTFech) return null;   // sem montagem em mapa no catálogo da empresa: a seção não aparece
  const todos = T.apontamentos || [], ate = todos.filter(a => !a.data || a.data <= c);
  // geral: montagem de joist, viga e contraventamento é só das empresas que têm esse serviço (EJ e CMM); apontamento de outra empresa não pinta o mapa
  const validas = !emp && temJoist ? new Set(es.filter(e => e.servicos.some(sv => sv.nome === cfgAp.servico_joist || sv.nome === cfgAp.servico_viga)).map(e => e.nome)) : null;
  const forte = (emp && corEmpHex(emp)) || '#2563eb', cores = { forte, porEmp: !emp, validas, ...(opc || {}) }, out = { cores };
  const tipo = t => ate.filter(a => (a.tipo || '').toUpperCase() === t);
  const tipoOk = t => tipo(t).filter(a => !validas || validas.has(a.empresa));   // total da obra só com as empresas que montam
  const meus = (t, de) => tipo(t).filter(a => (emp ? a.empresa === emp : (!validas || t === 'TELHA' || t === 'PERFILAGEM' || validas.has(a.empresa))) && (de ? a.data >= ini : a.data < ini));
  const qJ = lista => soma0(lista, a => a.qtd || 0);
  if (validas) {
    out.legEmp = [...validas];
    out.foraMontagem = ate.filter(a => ['JOIST', 'VIGA', 'CONTRAVENTAMENTO'].includes((a.tipo || '').toUpperCase()) && !validas.has(a.empresa));
  }
  if (temJoist) {   // joists, vigas e contraventamentos (catálogo da EJ e da CMM)
    if (!regras.apontamento) return { sem: 'As regras de montagem (mapa de apontamento) não estão disponíveis.' };
    let ctx;
    T.apontamentos = ate;   // o mapa mostra só o que foi apontado até a data de corte
    try { ctx = apContexto(regras); } finally { T.apontamentos = todos; }
    const feitas = new Map(tipo('CONTRAVENTAMENTO').map(a => [apcChave(a.faixa, a.rua, a.letra || ''), a]));
    const pl = reMapaPlanta(ctx, emp, ini, cores), cv = reMapaContrav(emp, ini, cores, feitas);
    if (cv && typeof apContravSvgRel === 'function') { const v = apContravSvgRel(c); if (v) { cv.svg = v; cv.vistaAp = true; } }   // mesma vista do Apontar montagem (T, C e kits em X), na cor de quem montou
    Object.assign(out, { planta: pl, contrav: cv, ctx,
      joist: { per: qJ(meus('JOIST', true)), ant: qJ(meus('JOIST', false)), total: ctx.limGalpao, feitas: qJ(tipoOk('JOIST')) },
      viga: { per: meus('VIGA', true).length, ant: meus('VIGA', false).length, total: soma0(ctx.cfg.eixos, x => ctx.letrasEixo(x).length), feitas: tipoOk('VIGA').length },
      cont: { per: meus('CONTRAVENTAMENTO', true).length, ant: meus('CONTRAVENTAMENTO', false).length, total: cv ? cv.total : 0, feitas: tipoOk('CONTRAVENTAMENTO').length } });
  }
  [[temTelha, 'telha', 'TELHA'], [temPerfil, 'perfilagem', 'PERFILAGEM']].forEach(([tem, chave, tp]) => {   // telhas e perfilagem (catálogo da Globo Aços)
    if (!tem) return;
    const tl = reMapaTelhas(emp, ini, cores, ate, chave, tp);
    if (tl) out[chave === 'telha' ? 'telha' : 'perfil'] = { ...tl, per: meus(tp, true).length, ant: meus(tp, false).length, feitas: tipo(tp).length };
  });
  if (temJoist || es.some(e => e.servicos.some(s => /FECH.*ESTRUT/.test(ganNorm(s.nome)))) || bmTab('bm_atividades').some(a => (!emp || a.empresa === emp) && ganNorm(a.item_desc || '') === 'FECHAMENTO LATERAL')) {   // fechamento lateral — estrutura
    const fe = reMapaFech(emp, ini, cores, ate, null);
    if (fe) out.fech = fe;
  }
  if (temTFech) {   // telhas do fechamento lateral (catálogo da Globo Aços)
    const tf = reTelhasFech(emp, ini, ate);
    if (tf && typeof apTFechSvgRel === 'function') tf.svg = apTFechSvgRel(c);   // desenho das telhas do fechamento (mesma vista do Apontar montagem)
    if (tf) out.tfech = { ...tf, per: tf.n.per, ant: tf.n.ant, feitas: tf.n.per + tf.n.ant + tf.n.outra, m2Per: tf.m2n.per, m2Feitas: tf.m2n.per + tf.m2n.ant + tf.m2n.outra };
  }
  return out;
}

// ---------------------------------------------------------------- montagem dos dados e do documento
function reDados(emp, ini, fim, ls) {
  const c = minD(fim, ref), d = { emp, ini, fim, corte: c };
  d.producao = reTry(() => reProducao(emp, ini, fim, c, ls), 'produção');
  d.mapa = reTry(() => reMapa(emp, ini, c), 'mapa de montagem');
  d.semanas = reTry(() => reMetaSemanal(emp, ini, fim, c), 'meta semanal');
  d.atividades = reTry(() => reAtividades(emp, ini, fim, c, ls), 'atividades');
  d.previstoReal = reTry(() => rePrevistoRealizado(emp, ini, fim, c), 'previsto × realizado');
  d.planos = reTry(() => rePlanos(emp, ini, fim, c), 'planos');
  d.bm = reTry(() => reBM(emp, ini, fim, c), 'avanço físico e financeiro');
  d.proj = reTry(() => reProjecao(emp, d.bm), 'projeção financeira');
  d.equip = reTry(() => reEquipamentos(emp, ini, fim, c, d.atividades.erro ? { linhas: [] } : d.atividades, ls), 'equipamentos');
  d.impactos = reTry(() => reImpactos(emp, ini, fim, c), 'impactos');
  d.efetivo = reTry(() => reEfetivo(emp, ini, fim, c, ls), 'efetivo');
  d.sup = reTry(() => reSuprimentos(emp, ini, fim, c), 'suprimentos');
  return d;
}

// ---------------------------------------------------------------- relatório GERAL: todas as empresas num único documento, sem dividir por empresa
// Produção, meta semanal, atividades a iniciar, previsto × realizado e BM são calculados por empresa e SOMADOS por serviço/atividade/item;
// planos 5W2H, projeção, equipamentos, impactos, efetivo, suprimentos e mapa são calculados direto sobre a obra inteira (emp = '').
const RE_GERAL = 'Geral — todas as empresas';
const reValidos = xs => xs.filter(x => x && !x.erro && !x.sem);
const reErroDe = xs => xs.find(x => x && x.erro) || null;
function reMesclarProducao(ps) {
  const ok = ps.filter(p => p && !p.erro);
  if (!ok.length) return reErroDe(ps) || { linhas: [], prev: 0, real: 0, total: 0, pct: null, atingidas: 0, comMeta: 0, base: 'metas cadastradas' };
  const m = new Map();
  ok.forEach(p => p.linhas.forEach(k => {
    const o = m.get(k.servNorm);
    if (!o) { m.set(k.servNorm, { ...k, fontes: new Set([k.fonte]) }); return; }
    o.fontes.add(k.fonte); o.real += k.real;
    ['meta', 'prev'].forEach(f => { if (k[f] != null) o[f] = (o[f] == null ? 0 : o[f]) + k[f]; });
    if (!o.un) o.un = k.un;
  }));
  const linhas = [...m.values()].map(o => ({ ...o, fonte: [...o.fontes].join(' / '), desvio: o.prev == null ? null : o.real - o.prev, pct: o.prev > 0 ? o.real / o.prev * 100 : null }));
  linhas.sort((a, b) => (b.real > 0) - (a.real > 0) || a.serv.localeCompare(b.serv));
  const comMeta = linhas.filter(o => o.meta > 0), prev = soma0(comMeta, o => o.prev), real = soma0(comMeta, o => o.real);
  return { linhas, prev, real, total: soma0(comMeta, o => o.meta), pct: prev > 0 ? real / prev * 100 : null,
    atingidas: comMeta.filter(o => o.real >= o.meta * .999).length, comMeta: comMeta.length, base: ok.some(p => p.base === 'plano 5W2H') ? 'plano 5W2H' : 'metas cadastradas' };
}
function reMesclarSemanas(ss) {
  const ok = ss.filter(Array.isArray);
  if (!ok.length) return reErroDe(ss) || [];
  return ok[0].map((w, i) => {
    const m = new Map();
    ok.forEach(s => ((s[i] || {}).ks || []).forEach(k => { const key = ganNorm(k.serv), o = m.get(key); if (o) { o.prevTotal += k.prevTotal; o.real += k.real; } else m.set(key, { ...k }); }));
    const ks = [...m.values()], atingidas = ks.filter(k => k.real >= k.prevTotal * .999).length, tot = soma0(ks, k => k.prevTotal);
    return { ...w, ks, atingidas, total: ks.length, plano: ok.some(s => s[i] && s[i].plano), ok: ks.length ? atingidas === ks.length : null,
      pct: tot > 0 ? soma0(ks, k => Math.min(k.real, k.prevTotal)) / tot * 100 : null };
  });
}
function reMesclarAtividades(as) {
  const ok = as.filter(a => a && !a.erro);
  if (!ok.length) return reErroDe(as) || { linhas: [], naoIniciadas: 0, iniciadas: 0 };
  const m = new Map();
  ok.forEach(a => a.linhas.forEach(x => {
    const k = `${ganNorm(x.nome)}|${ganNorm(x.frente)}`, o = m.get(k);
    if (!o) { m.set(k, { ...x, bm: x.bm ? { ...x.bm, cods: [...x.bm.cods] } : null, _pct: x.bm && x.bm.qtd != null ? [[x.bm.pct, x.bm.qtd]] : [] }); return; }
    o.ate += x.ate; o.per += x.per; o.qtd = Math.max(o.qtd, x.qtd);
    if (x.ini < o.ini) o.ini = x.ini;
    if (x.prazo && (!o.prazo || x.prazo > o.prazo)) o.prazo = x.prazo;
    if (x.primeira && (!o.primeira || x.primeira < o.primeira)) o.primeira = x.primeira;
    o.iniciada = o.iniciada || x.iniciada; o.noPeriodo = o.noPeriodo && x.noPeriodo;
    o.status = reStatusPior([o.status, x.status]); o.atrasadaDeInicio = !o.iniciada && (o.atrasadaDeInicio || x.atrasadaDeInicio);
    if (x.bm) {   // catálogos das empresas se somam (cada empresa tem o seu); % = média ponderada pela quantidade
      if (!o.bm) o.bm = { ...x.bm, cods: [...x.bm.cods] };
      else {
        const a1 = o.bm, b1 = x.bm, igual = a1.qtd != null && b1.qtd != null && a1.un === b1.un;
        o.bm = { qtd: igual ? a1.qtd + b1.qtd : null, real: igual ? a1.real + b1.real : null, pct: a1.pct, un: a1.un === b1.un ? a1.un : [a1.un, b1.un].filter(Boolean).join(' / '), cods: [...a1.cods, ...b1.cods], n: a1.n + b1.n };
      }
      if (x.bm.qtd != null) o._pct.push([x.bm.pct, x.bm.qtd]);
    }
  }));
  const linhas = [...m.values()].map(o => {
    if (o.bm && o._pct.length > 1) { const q = soma0(o._pct, y => y[1]); if (q > 0) o.bm.pct = soma0(o._pct, y => y[0] * y[1]) / q; }
    delete o._pct;
    o.iniciada = o.iniciada || !!(o.bm && o.bm.pct > 0);
    return o;
  });
  linhas.sort((a, b) => (a.iniciada - b.iniciada) || a.ini.localeCompare(b.ini) || a.nome.localeCompare(b.nome));
  return { linhas, naoIniciadas: linhas.filter(x => !x.iniciada).length, iniciadas: linhas.filter(x => x.iniciada).length };
}
function reMesclarPrevisto(ps) {
  const ok = ps.filter(p => p && !p.erro);
  if (!ok.length) return reErroDe(ps) || { rows: [] };
  const m = new Map();
  ok.forEach(p => p.rows.forEach(r => {
    const k = ganNorm(r.serv), o = m.get(k);
    if (!o) m.set(k, { ...r }); else { o.previsto += r.previsto; o.real += r.real; o.acum += r.acum; if (!o.un) o.un = r.un; }
  }));
  const rows = [...m.values()].map(o => ({ ...o, pct: o.previsto ? o.real / o.previsto * 100 : null }));
  rows.sort((a, b) => a.serv.localeCompare(b.serv));
  return { rows };
}
function reMesclarBM(bs) {
  const ok = reValidos(bs);
  if (!ok.length) return reErroDe(bs) || { sem: true };
  const itens = new Map();
  ok.forEach(b => b.itens.forEach(it => {
    const o = itens.get(it.item);
    if (!o) { itens.set(it.item, { ...it, ats: [...it.ats], _ant: it.pctAnt * it.valor }); return; }
    o.valor += it.valor; o.medido += it.medido; o.medidoPer += it.medidoPer; o._ant += it.pctAnt * it.valor; o.ats.push(...it.ats);
  }));
  // a mesma atividade em empresas diferentes (mesmo número do código, qualquer prefixo: EJ-, CMM-, GLO-, copiada…) vira uma linha só
  const chaveAt = c => String(c || '').replace(/^[A-Za-z][A-Za-z0-9]*-(?=\d)/, '');
  itens.forEach(o => {
    const m = new Map();
    o.ats.forEach(x => {
      const k = chaveAt(x.a.codigo), y = m.get(k);
      if (!y) { m.set(k, { ...x, a: { ...x.a }, _emps: [x.a.empresa] }); return; }
      y.a.qtd = (Number(y.a.qtd) || 0) + (Number(x.a.qtd) || 0); y.real += x.real || 0; y.realPer += x.realPer || 0;
      if (!y._emps.includes(x.a.empresa)) y._emps.push(x.a.empresa);
    });
    o.ats = [...m.values()].map(y => { if (y._emps.length > 1) { y.a.codigo = chaveAt(y.a.codigo) + ' · ' + y._emps.join(' + '); y.pct = y.a.qtd ? Math.min(1, y.real / y.a.qtd) : y.pct; } delete y._emps; return y; });
  });
  const lista = [...itens.values()].map(o => { const pctAnt = o.valor ? o._ant / o.valor : 0, pct = o.valor ? o.medido / o.valor : 0; delete o._ant; return { ...o, pctAnt, pct, pctPer: pct - pctAnt }; });
  lista.sort((a, b) => String(a.item).localeCompare(String(b.item), 'pt-BR', { numeric: true }));
  const contrato = soma0(ok, b => b.contrato), acum = soma0(ok, b => b.acum), per = soma0(ok, b => b.per);
  const bms = new Map();
  ok.forEach(b => b.bms.forEach(x => {
    const o = bms.get(x.p.n);
    if (!o) bms.set(x.p.n, { p: x.p, medidoPer: x.medidoPer, faturar: x.faturar, acumV: x.pctAcum * b.contrato, fechado: x.fechado });
    else { o.medidoPer += x.medidoPer; o.faturar += x.faturar; o.acumV += x.pctAcum * b.contrato; o.fechado = o.fechado && x.fechado; }
  }));
  return { itens: lista, contrato, acum, per, pctAcum: contrato ? acum / contrato : 0, pctPer: contrato ? per / contrato : 0, saldo: contrato - acum, desdeInicio: ok[0].desdeInicio,
    bms: [...bms.values()].sort((a, b) => a.p.n - b.p.n).map(o => ({ p: o.p, medidoPer: o.medidoPer, pctPer: contrato ? o.medidoPer / contrato : 0, pctAcum: contrato ? o.acumV / contrato : 0, faturar: o.faturar, fechado: o.fechado })) };
}
function reDadosGeral(emps, ini, fim, ls) {
  const c = minD(fim, ref), g = { emp: RE_GERAL, geral: true, emps, ini, fim, corte: c };
  const cada = fn => emps.map(e => reTry(() => fn(e), e));
  g.producao = reTry(() => reMesclarProducao(cada(e => reProducao(e, ini, fim, c, ls))), 'produção');
  g.mapa = reTry(() => reMapa('', ini, c), 'mapa de montagem');
  g.semanas = reTry(() => reMesclarSemanas(cada(e => reMetaSemanal(e, ini, fim, c))), 'meta semanal');
  g.atividades = reTry(() => reMesclarAtividades(cada(e => reAtividades(e, ini, fim, c, ls))), 'atividades');
  g.previstoReal = reTry(() => reMesclarPrevisto(cada(e => rePrevistoRealizado(e, ini, fim, c))), 'previsto × realizado');
  g.planos = reTry(() => rePlanos('', ini, fim, c), 'planos');
  g.bm = reTry(() => reMesclarBM(cada(e => reBM(e, ini, fim, c))), 'avanço físico e financeiro');
  g.proj = reTry(() => reProjecao('', g.bm), 'projeção financeira');
  g.equip = reTry(() => reEquipamentos('', ini, fim, c, g.atividades.erro ? { linhas: [] } : g.atividades, ls), 'equipamentos');
  g.impactos = reTry(() => reImpactos('', ini, fim, c), 'impactos');
  g.efetivo = reTry(() => reEfetivo('', ini, fim, c, ls), 'efetivo');
  g.sup = reTry(() => reSuprimentos('', ini, fim, c), 'suprimentos');
  return g;
}
const reErro = x => (x && x.erro ? `<p class="aviso">Não foi possível montar esta parte: ${esc(x.erro)}</p>` : '');
const reTab = (cab, linhas, rodape = '') => `<table><thead><tr>${cab.map(h => `<th${/^(#n)/.test(h) ? ' class="n"' : ''}>${h.replace(/^#n/, '')}</th>`).join('')}</tr></thead><tbody>${linhas.join('') || `<tr><td colspan="${cab.length}" class="vazio">Sem registros no período.</td></tr>`}</tbody>${rodape}</table>`;

function reSecResumo(d) {
  const card = (rot, val, sub, cls) => `<div class="card ${cls || ''}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const p = d.producao, pl = d.planos, bm = d.bm, im = d.impactos, ef = d.efetivo, su = d.sup, at = d.atividades;
  const fp = p.erro ? ['nd', ''] : reFarolPct(p.pct, !(p.prev > 0));
  const planoGeral = !pl.erro && pl.geral ? pl.geral : null;
  return `<div class="cards">
    ${card('Produção no período', p.erro ? '—' : rePct(p.pct), p.erro ? '' : `${nf(p.real, 1)} realizados de ${nf(p.prev, 1)} previstos até ${fd(d.corte)}`, fp[0])}
    ${card('Metas dos serviços', p.erro ? '—' : `${p.atingidas}/${p.comMeta}`, 'serviços com a meta do período atingida', p.erro || !p.comMeta ? 'nd' : p.atingidas === p.comMeta ? 'vd' : p.atingidas ? 'am' : 'vm')}
    ${card('Atividades a iniciar', at.erro ? '—' : `${at.naoIniciadas} não iniciada(s)`, at.erro ? '' : `${at.iniciadas} iniciada(s) de ${at.linhas.length}`, at.erro ? 'nd' : at.naoIniciadas ? 'vm' : 'vd')}
    ${card('Plano 5W2H', planoGeral ? planoGeral.veredito[1] : 'sem plano', planoGeral ? `${rePct(planoGeral.pctReal)} realizado × ${rePct(planoGeral.pctPlan)} planejado · ${planoGeral.atividades} atividade(s) em ${planoGeral.n} plano(s)` : (d.geral ? 'nenhum plano no período' : 'nenhum plano da empresa no período'), planoGeral ? planoGeral.veredito[0] : 'nd')}
    ${card('Avanço físico (catálogo BM)', !bm.erro && !bm.sem ? rePct(bm.pctAcum * 100, 1) : '—', !bm.erro && !bm.sem ? `${rePct(bm.pctPer * 100, 1)} no período` : 'sem catálogo de atividades', 'az')}
    ${card('Previsão de medição do período', !bm.erro && !bm.sem ? reMoeda(bm.per) : '—', !bm.erro && !bm.sem ? `${rePct(bm.pctPer * 100, 1)} do contrato${bm.desdeInicio ? ` · acumulado ${reMoeda(bm.acum)} (${rePct(bm.pctAcum * 100, 1)}) · saldo ${reMoeda(bm.saldo)}` : ''}` : '', 'az')}
    ${card('Impactos', im.erro ? '—' : `${fmtD(im.diasDiretos + im.diasCascata)} sofridos`, im.erro ? '' : `${im.sofridos} sofrido(s) · ${im.gerados} gerado(s)${im.diasGerados ? ' (' + fmtD(im.diasGerados) + ' gerados)' : ''}`, !im.erro && (im.diasDiretos + im.diasCascata + im.diasGerados) > 0 ? 'am' : 'vd')}
    ${card('Efetivo médio no período', ef.erro || ef.mediaDia == null ? '—' : nf(ef.mediaDia, 1), ef.erro ? '' : `pico ${nf(ef.pico, 0)} · ${nf(ef.homemDia, 0)} homem-dia`, 'az')}
    ${card('Perda de material', su.erro || su.sem ? '—' : su.vermelhos ? `${su.vermelhos} NÃO CONFORME` : su.amarelos ? `${su.amarelos} em ATENÇÃO` : 'CONFORME', su.erro || su.sem ? 'material retirado × joists realizados' : `${su.verdes} conforme(s) · ${su.amarelos} atenção · ${su.vermelhos} não conforme(s)${su.itens[0] && su.itens[0].perda != null ? ` · maior perda ${esc(su.itens[0].tag)} ${su.itens[0].perda > 0 ? '+' : ''}${nf(su.itens[0].perda, 1)}%` : ''}`, su.erro || su.sem ? 'nd' : su.vermelhos ? 'vm' : su.amarelos ? 'am' : 'vd')}
  </div>`;
}

// Produção realizada no período: TODA atividade do catálogo (BM) que teve avanço entre as datas, com a quantidade do período (mesma conta do Relatório de produção de Lançamentos).
function reSecProdPeriodo(d) {
  if (typeof lcDados !== 'function') return '<p class="aviso">Cálculo de produção do período indisponível (recarregue a página).</p>';
  const emps = d.geral ? (d.emps || []) : [d.emp], pc = v => nf(v * 100, 1) + '%';
  const blocos = emps.map(emp => {
    let q;
    try { q = lcDados(emp, d.ini, d.fim); } catch (e) { console.error('produção do período', emp, e); return `<h3>${esc(emp)}</h3><p class="aviso">Não foi possível calcular a produção desta empresa.</p>`; }
    if (!q.itens.length) return `<h3>${esc(emp)}</h3><p class="nota">Nenhuma atividade teve avanço entre ${fdA(d.ini)} e ${fdA(d.fim)}.</p>`;
    let linhas = '';
    q.itens.forEach(x => {
      linhas += `<tr class="grupo"><td colspan="8"><b>${esc(x.it.item)}</b> ${esc(cap(x.it.desc))}</td></tr>`;
      x.ats.forEach(t => {
        const a = t.a, ds = t.dias.map(z => z[0]).sort(), nDias = new Set(ds).size;
        linhas += `<tr><td>${esc(a.atividade)}</td><td>${bmLegendaUnidade(a)}</td><td class="n">${bmFmtQtdFinanceira(a, a.qtd, a.controle ? bmQtdContratadaUnd(a) : null)}</td>
          <td class="n"><b>${bmFmtQtdFinanceira(a, t.per, t.und)}</b></td><td class="n">${bmFmtQtdFinanceira(a, t.real, t.undAc)}</td>
          <td class="n">+${pc(a.qtd ? t.per / a.qtd : 0)}</td><td class="n">${pc(t.pct)}</td>
          <td class="nota">${nDias} dia(s)${ds.length ? ` · ${fdA(ds[0])}${ds[ds.length - 1] !== ds[0] ? ' a ' + fdA(ds[ds.length - 1]) : ''}` : ''}</td></tr>`;
      });
    });
    return `<h3>${esc(emp)} <span class="nota">· ${nf(q.nAtiv)} atividade(s) com avanço em ${nf(q.itens.length)} item(ns)</span></h3>
      <table><thead><tr><th>Atividade (catálogo do BM)</th><th>Un.</th><th class="n">Contratado</th><th class="n">No período</th><th class="n">Acumulado</th><th class="n">% da atividade no período</th><th class="n">% acumulado</th><th>Lançado em</th></tr></thead><tbody>${linhas}</tbody></table>`;
  }).join('');
  return `<p class="nota">Período de ${fdA(d.ini)} a ${fdA(d.fim)}. Só aparecem as atividades que tiveram avanço; a coluna "No período" é a quantidade produzida entre as duas datas.</p>${blocos}`;
}

function reSecProducao(d) {
  const p = d.producao;
  if (p.erro) return reErro(p);
  const linhas = p.linhas.map(k => { const f = reFarolPct(k.pct, !(k.prev > 0)); return `<tr><td>${esc(cap(k.serv))}${k.un ? ` <span class="nota">(${esc(k.un)})</span>` : ''}<div class="nota">${esc(k.fonte)}</div></td><td class="n">${k.meta == null ? '—' : nf(k.meta, 1)}</td><td class="n">${k.prev == null ? '—' : nf(k.prev, 1)}</td><td class="n"><b>${nf(k.real, 1)}</b></td><td class="n ${k.desvio != null && k.desvio < 0 ? 'neg' : 'pos'}">${k.desvio == null ? '—' : (k.desvio > 0 ? '+' : '') + nf(k.desvio, 1)}</td><td class="n">${rePct(k.pct)}</td><td>${reSm(f[0], f[1])}</td></tr>`; });
  return reTab(['Atividade', `#nMeta do período (${fd(d.ini)} a ${fd(d.fim)})`, `#nPrevisto de ${fd(d.ini)} a ${fd(d.corte)}`, '#nRealizado', '#nDesvio', '#n% do previsto', 'Situação'], linhas)
    + `<p class="nota">Total das atividades com meta: ${nf(p.real, 1)} realizados de ${nf(p.prev, 1)} previstos até ${fdA(d.corte)} (${rePct(p.pct)}); ${p.atingidas} de ${p.comMeta} atividade(s) com a meta do período atingida. Base da meta: ${esc(p.base)}; atividades executadas fora do plano aparecem com a meta cadastrada (ou “sem meta”).</p>` + (d.opc && d.opc.mapa === false ? '' : reMapaHtml(d));
}
function reMapaHtml(d) {
  const m = d.mapa;
  if (!m) return '';
  if (m.erro) return reErro(m);
  if (m.sem) return `<p class="nota">${esc(m.sem)}</p>`;
  const quem = d.geral ? 'todas as empresas' : d.emp;
  const card = (rot, o, un) => `<div class="card az"><div class="rot">${rot}</div><div class="val">${nf(o.per, 0)}</div><div class="sub">montad${un === 'joists' || un === 'telhas' ? 'as' : 'os'} por ${esc(quem)} no período · antes: ${nf(o.ant, 0)} · obra: ${nf(o.feitas, 0)} de ${nf(o.total, 0)}</div></div>`;
  const leg = (cor, txt, st = '') => `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:14px"><i style="width:14px;height:10px;border-radius:2px;display:inline-block;background:${cor};border:1px solid #6b7886;${st}"></i>${txt}</span>`;
  const f = m.cores.forte;
  let h = `<h3>Mapa de montagem — o que foi montado</h3><div class="cards">${m.planta ? card('Joists', m.joist, 'joists') + card('Vigas', m.viga, 'vigas') + card('Contraventamentos (kits)', m.cont, 'kits') : ''}${[['Telhas', m.telha], ['Perfilagem', m.perfil], ['Telhas do fechamento lateral', m.tfech && { ...m.tfech, total: m.tfech.total, n: m.tfech.n }]].map(([rot, x]) => x ? card(rot, { per: x.per, ant: x.ant, feitas: x.feitas, total: x.total }, 'telhas').replace('</div></div>', ` · ≈ ${nf(x.m2Per !== undefined ? x.m2Per : x.per * x.m2, 0)} m² no período · ${nf(x.m2Feitas !== undefined ? x.m2Feitas : x.feitas * x.m2, 0)} m² na obra</div></div>`) : '').join('')}</div>
    <p class="nota mapa-leg">${d.geral
      ? `${[...(m.legEmp || (M.empresas || []).map(e => e.nome)), ...((m.telha || m.perfil) ? (M.empresas || []).filter(e => e.servicos.some(sv => ehTelhar(ganNorm(sv.nome)) || ganNorm(sv.nome).includes('PERFILAGEM'))).map(e => e.nome) : [])].filter((n, i, a) => n && a.indexOf(n) === i).map(n => leg(corEmpHex(n) || f, `montado por ${esc(n)}`)).join('')}${m.foraMontagem && m.foraMontagem.length ? leg(RE_COR_OUTRA, 'apontado por empresa sem montagem') : ''}${leg('#fff', 'pendente')}<br>${m.foraMontagem && m.foraMontagem.length ? `<b class="neg">${nf(soma0(m.foraMontagem, a => a.qtd || 1), 0)} peça(s) de joist/viga/contraventamento apontada(s) por empresa que não tem esse serviço (${esc([...new Set(m.foraMontagem.map(a => a.empresa || 'sem empresa'))].join(', '))}) — não entram nos totais; corrija em Apontar montagem › conciliação.</b><br>` : ''}Cor forte = montado no período (${fd(d.ini)} a ${fd(d.corte)}) · cor clara = montado antes do período.`
      : `${leg(f, `montado por ${esc(d.emp)} no período (${fd(d.ini)} a ${fd(d.corte)})`, 'border-color:#14202b')}${leg(f, `montado por ${esc(d.emp)} antes do período`, 'opacity:.4')}${leg(RE_COR_OUTRA, 'montado por outra empresa')}${leg('#fff', 'pendente')}`}</p>`;
  if (m.planta) {
    h += `<h3>Joists e vigas (planta do galpão)</h3><div class="mapa-fig">${m.planta.svg}</div>
    <p class="nota">Cada retângulo é uma joist (43 por rua, da estação A no topo à H na base); os quadrados nos eixos são as vigas. Embaixo de cada rua: joists apontadas/${m.ctx.limRua}. Peças deste período: ${nf(m.planta.nJ.per, 0)} joists e ${nf(m.planta.nV.per, 0)} vigas ${d.geral ? 'das empresas' : 'desta empresa'}.</p>
    ${m.contrav ? `<h3>Contraventamento (vista elevada)</h3><div class="mapa-fig">${m.contrav.svg}</div>
    <p class="nota">Cada X é um kit de contraventamento; ${nf(m.contrav.n.per, 0)} kit(s) montado(s) por ${d.geral ? 'as empresas' : 'esta empresa'} no período, ${nf(m.contrav.n.ant, 0)} antes, ${nf(m.contrav.n.outra, 0)} por outra empresa e ${nf(m.contrav.n.pend, 0)} pendente(s). Fonte: apontamentos de montagem.</p>` : ''}`;
  }
  [['Telhas da cobertura', m.telha, 'telha'], ['Perfilagem das telhas', m.perfil, 'perfilagem']].forEach(([tit, t, kind]) => {
    if (!t) return;
    h += `<h3>${tit} (do eixo 01 ao 20)</h3>` + t.fases.map(f => `<p class="nota"><b>${esc(f.nome)}</b></p><div class="mapa-fig">${f.svg}</div>`).join('') +
      `<p class="nota">Cada faixa é ${kind === 'telha' ? 'uma telha' : 'uma fiada de perfilagem'} (177,32 m do eixo A ao H × 0,485 m de largura = ${nf(t.m2, 2)} m²), numerada a partir do eixo 01: ${nf(t.n.per, 0)} feita(s) por ${d.geral ? 'as empresas' : 'esta empresa'} no período (≈ ${nf(t.n.per * t.m2, 0)} m²), ${nf(t.n.ant, 0)} antes, ${nf(t.n.outra, 0)} por outra empresa e ${nf(t.n.pend, 0)} pendente(s) de ${nf(t.total, 0)}. Fonte: apontamentos de montagem (lançados em m² em Lançamentos e no BM).</p>`;
  });
  if (m.fech) {
    const f = m.fech;
    h += `<h3>Fechamento lateral — estrutura (terças e espaçadores)</h3><div class="mapa-fig">${f.svg}</div><p class="nota">${nf(f.n.per, 0)} trecho(s) no período, ${nf(f.n.ant, 0)} antes, ${nf(f.n.outra, 0)} por outra empresa e ${nf(f.n.pend, 0)} pendente(s) de ${nf(f.total, 0)}. Fonte: apontamentos de montagem.</p>`;
  }
  if (m.tfech) {
    const t = m.tfech, lin = t.partes.map(p => `<tr><td><b>${esc(p.nome)}</b></td><td class="n">${nf(p.total, 0)}</td><td class="n"><b>${nf(p.per, 0)}</b></td><td class="n">${nf(p.ant, 0)}</td><td class="n">${nf(p.outra, 0)}</td><td class="n">${nf(p.pend, 0)}</td><td class="n">${nf(p.m2.per + p.m2.ant + p.m2.outra, 0)} m²</td></tr>`);
    h += '<h3>Telhas do fechamento lateral (lados A e H e oitões 01 e 20)</h3>' + reTab(['Parte do fechamento', '#nTelhas do projeto', '#nNo período', '#nAntes', '#nOutra empresa', '#nPendentes', '#nFeito (m²)'], lin)
      + `<p class="nota">Telhas contadas no IFC (família TELHA FECHAMENTO). Cada telha vale ${nf(t.m2, 2)} m² (${nf(t.m2Contrato, 1)} m² da atividade "Instalação das telhas" do catálogo do BM ÷ ${nf(t.total, 0)} telhas): ${nf(t.per, 0)} telha(s) no período (≈ ${nf(t.per * t.m2, 0)} m²) e ${nf(t.feitas, 0)} na obra (≈ ${nf(t.feitas * t.m2, 0)} m²). Fonte: apontamentos de montagem.</p>`;
  }
  return h;
}
function reSecSemanas(d) {
  const s = d.semanas;
  if (s.erro) return reErro(s);
  const linhas = s.map(w => {
    const st = w.ok == null ? reSm('nd', 'sem meta') : !w.noPeriodo ? reSm('nd', 'semana futura') : w.ok ? reSm('vd', w.encerrada ? 'ATINGIDA' : 'atingida até agora') : reSm(w.encerrada ? 'vm' : 'am', w.encerrada ? 'NÃO ATINGIDA' : 'em andamento');
    const det = w.ks.map(k => `${k.real >= k.prevTotal * .999 ? '✓' : '✗'} ${esc(cap(k.serv))}: ${nf(k.real, 1)}/${nf(k.prevTotal, 1)}${k.un ? ' ' + esc(k.un) : ''}`).join('<br>');
    return `<tr><td>${fd(w.ini)} a ${fd(w.fim)}</td><td class="n">${w.total ? `${w.atingidas} de ${w.total}` : '—'}</td><td class="n">${rePct(w.pct)}</td><td>${st}</td><td class="nota">${det || '—'}</td></tr>`;
  });
  return reTab(['Semana', '#nAtividades com meta atingida', '#nMeta cumprida', 'Atingimento', 'Atividades do plano 5W2H (realizado/meta)'], linhas)
    + `<p class="nota">${s.some(w => w.plano) ? 'A meta de cada semana é o planejado no 5W2H para as atividades que a empresa executa na semana.' : 'Sem plano 5W2H da empresa no período: a meta de cada semana vem das metas cadastradas.'}</p>`;
}
function reSecAtividades(d) {
  const a = d.atividades;
  if (a.erro) return reErro(a);
  const linhas = a.linhas.map(x => {
    const st = x.iniciada ? reSm('vd', `INICIADA${x.primeira ? ' em ' + fd(x.primeira) : ''}`) : reSm('vm', x.atrasadaDeInicio ? 'NÃO INICIADA (atrasada)' : 'NÃO INICIADA');
    const b = x.bm;
    const acum = b ? (b.qtd == null ? `<span class="nota">${b.n} atividades do catálogo, em unidades diferentes</span><div class="nota">${esc(b.cods.join(', '))}</div>` : `${nf(b.real, 1)} ${esc(b.un)}<div class="nota">de ${nf(b.qtd, 1)} ${esc(b.un)} · catálogo ${esc(b.cods.join(', '))}</div>`)
      : `${nf(x.ate, 1)} ${esc(x.un)}<div class="nota">${x.qtd ? `de ${nf(x.qtd, 1)} ${esc(x.un)} · cronograma (sem atividade no catálogo)` : 'sem atividade no catálogo'}</div>`;
    return `<tr><td><b>${esc(x.nome)}</b><div class="nota">${esc(cap(x.frente))}</div></td><td>${fdA(x.ini)}${x.noPeriodo ? '' : '<div class="nota">anterior ao período</div>'}</td><td>${fdA(x.prazo)}</td><td>${st}</td>
      <td class="n">${nf(x.per, 1)} ${esc(x.un)}</td><td class="n">${acum}</td><td class="n">${b ? '<b>' + rePct(b.pct, 1) + '</b>' : '—'}</td></tr>`;
  });
  return `<p>${a.naoIniciadas ? `<b class="neg">${a.naoIniciadas} atividade(s) que ${d.geral ? 'deveria(m) ter sido iniciada(s)' : 'a empresa deveria ter iniciado'} ainda não foi(ram) iniciada(s).</b>` : '<b class="pos">Todas as atividades previstas para iniciar já foram iniciadas.</b>'} ${a.iniciadas} iniciada(s).</p>`
    + reTab(['Atividade', 'Início previsto', 'Prazo', 'Situação', '#nRealizado no período', '#nAcumulado (catálogo de atividades)', '#n% acumulada (medição)'], linhas)
    + `<p class="nota">Acumulado, quantidade contratada e % acumulada vêm do catálogo de atividades do BM (Financeiro › Medição) ${d.geral ? 'de cada empresa (somados)' : 'da própria empresa'}. Fase 1 e Fase 2 do mesmo serviço aparecem somadas numa única linha (a Fase 2 só começa depois do saldo da Fase 1).</p>`;
}
function reSecPrevisto(d) {
  const p = d.previstoReal;
  if (p.erro) return reErro(p);
  const linhas = p.rows.map(r => { const f = reFarolPct(r.pct, !r.previsto); return `<tr><td>${esc(cap(r.serv))}</td><td class="n">${nf(r.previsto, 1)}${r.un ? ' ' + r.un : ''}</td><td class="n"><b>${nf(r.real, 1)}${r.un ? ' ' + r.un : ''}</b></td><td class="n">${rePct(r.pct)}</td><td>${reSm(f[0], f[1].replace('meta ', ''))}</td><td class="n">${nf(r.acum, 1)}${r.un ? ' ' + r.un : ''}</td></tr>`; });
  return reTab(['Atividade', '#nPrevisto no período', '#nRealizado no período', '#n% atingido', 'Situação', '#nAcumulado da obra'], linhas);
}
// itens do plano com o mesmo serviço (Fase 1 + Fase 2) somados numa linha: quantidade, planejado, realizado (limitado ao plano) e falta
function reItensSomados(itens) {
  const g = new Map();
  itens.forEach(x => { const k = reChaveItem(x); (g.get(k) || g.set(k, []).get(k)).push(x); });
  return [...g.values()].map(xs => {
    const qtd = soma0(xs, x => Number(x.it.qtd) || 0), realAc = soma0(xs, x => Math.min(x.realAc, Number(x.it.qtd) || Infinity));
    const ini = xs.map(x => x.it.inicio).filter(Boolean).sort()[0] || '', fim = xs.map(x => x.it.fim).filter(Boolean).sort().pop() || '';
    const como = [...new Set(xs.map(x => String(x.it.como || '').trim()).filter(Boolean))].join(' / ');
    return { nome: xs[0].it.atividade, un: xs[0].it.unidade, qtd, ini, fim, como, planAc: soma0(xs, x => x.planAc), realAc, falta: Math.max(0, qtd - realAc),
      status: realAc >= qtd - 1e-9 ? 'CONCLUÍDO' : reStatusPior(xs.map(x => x.status)) };
  });
}
function reSecPlanos(d) {
  const p = d.planos;
  if (p.erro) return reErro(p);
  if (!p.rows.length) return `<p class="nota">Nenhum plano 5W2H ${d.geral ? '' : 'da empresa '}cruza este período.</p>`;
  const g = p.geral;
  return `<p><b>Resumo dos planos${d.geral ? '' : ' da empresa'}:</b> ${reSm(g.veredito[0], g.veredito[1])} — realizado ${rePct(g.pctReal, 1)} × planejado até hoje ${rePct(g.pctPlan, 1)} (desvio ${g.desvio >= 0 ? '+' : ''}${nf(g.desvio, 1)} p.p.) em ${g.atividades} atividade(s) de ${g.n} plano(s).</p>`
    + p.rows.map(r => `<h3>${esc(r.plano.nome)} <span class="nota">${fdA(r.plano.inicio)} a ${fdA(r.plano.fim)}</span> ${reSm(r.veredito[0], r.veredito[1])}</h3>
    <p class="nota">Realizado ${rePct(r.c.pctReal, 1)} × planejado até hoje ${rePct(r.c.pctPlan, 1)} (desvio ${r.c.desvio >= 0 ? '+' : ''}${nf(r.c.desvio, 1)} p.p.) · situação ${esc(r.st)}${r.c.terminaEm ? ` · no ritmo atual termina em ${fdA(r.c.terminaEm)}` : ''}.</p>`
    + reTab(['Atividade (How)', 'Quando (When)', '#nPlano', '#nPlanejado até hoje', '#nRealizado', '#nFalta', 'Situação'], reItensSomados(r.itens).map(x => `<tr><td>${esc(x.nome)}${x.como ? `<div class="nota">Como: ${esc(x.como)}</div>` : ''}</td><td>${x.ini ? fdA(x.ini) + ' a ' + fdA(x.fim) : '—'}</td><td class="n">${plFmt(x.qtd, x.un)} ${esc(x.un)}</td><td class="n">${plFmt(x.planAc, x.un)}</td><td class="n"><b>${plFmt(x.realAc, x.un)}</b></td><td class="n">${plFmt(x.falta, x.un)}</td><td><span class="nota">${esc(x.status)}</span></td></tr>`))).join('');
}
function reSecBM(d) {
  const b = d.bm;
  if (b.erro) return reErro(b);
  if (b.sem) return '<p class="nota">Nenhuma empresa tem catálogo de atividades no BM.</p>';
  const linhas = [];
  b.itens.forEach(it => {
    linhas.push(`<tr class="grupo"><td colspan="6"><b>${esc(it.item)} · ${esc(cap(it.desc || ''))}</b> — contrato ${reMoeda(it.valor)} · avanço ${rePct(it.pct * 100, 1)} (período ${it.pctPer >= 0 ? '+' : ''}${nf(it.pctPer * 100, 1)} p.p.) · medido ${reMoeda(it.medido)}</td></tr>`);
    it.ats.forEach(x => linhas.push(`<tr><td>${esc(x.a.atividade || x.a.codigo)}<div class="nota">${esc(x.a.codigo)}</div></td><td class="n">${nf(x.a.qtd, 1)} ${esc(x.a.unidade || '')}</td><td class="n">${nf(x.realPer, 1)}</td><td class="n"><b>${nf(x.real, 1)}</b></td><td class="n">${rePct(x.pct * 100, 0)}</td><td><div class="bg"><div class="bar" style="width:${nf(Math.min(100, x.pct * 100), 0)}%"></div></div></td></tr>`));
  });
  return `<div class="cards"><div class="card az"><div class="rot">Avanço físico acumulado</div><div class="val">${rePct(b.pctAcum * 100, 1)}</div><div class="sub">do catálogo, ponderado pelo valor</div></div>
    <div class="card az"><div class="rot">Avanço no período</div><div class="val">${rePct(b.pctPer * 100, 1)}</div><div class="sub">${fdA(d.ini)} a ${fdA(d.corte)}</div></div></div>`
    + reTab(['Item / atividade do catálogo', '#nContrato', '#nRealizado no período', '#nRealizado acumulado', '#n% do catálogo', 'Avanço'], linhas);
}
function reSecFinanceiro(d) {
  const b = d.bm, pj = d.proj;
  if (b.erro) return reErro(b);
  if (b.sem) return '<p class="nota">Sem catálogo do BM: não há valores medidos.</p>';
  let h = `<div class="cards"><div class="card"><div class="rot">Contrato</div><div class="val">${reMoeda(b.contrato)}</div><div class="sub">valor do catálogo (RÓTULA)</div></div>
    <div class="card az"><div class="rot">Previsão de medição do período</div><div class="val">${reMoeda(b.per)}</div><div class="sub">${rePct(b.pctPer * 100, 1)} do contrato · ${fdA(d.ini)} a ${fdA(d.corte)}</div></div>
    ${b.desdeInicio ? `<div class="card az"><div class="rot">Medido acumulado</div><div class="val">${reMoeda(b.acum)}</div><div class="sub">${rePct(b.pctAcum * 100, 1)} do contrato</div></div>
    <div class="card"><div class="rot">Saldo a medir</div><div class="val">${reMoeda(b.saldo)}</div><div class="sub">${rePct((1 - b.pctAcum) * 100, 1)} do contrato</div></div>` : ''}</div>
    ${b.desdeInicio ? '' : '<p class="nota">O medido acumulado e o saldo só aparecem quando o período vai do início da obra até a data atual.</p>'}`;
  h += '<h3>Medições (BM)</h3>' + reTab(['BM', '#nMedido no período (R$)', '#n% do contrato no período', ...(b.desdeInicio ? ['#n% acumulado'] : []), '#nA faturar (R$)', 'Situação'],
    b.bms.map(x => `<tr><td>BM${x.p.n} <span class="nota">${x.p.cortado ? 'corte ' + fdA(x.p.fim) : 'até ' + fdA(x.p.fim)}</span></td><td class="n">${reMoeda(x.medidoPer)}</td><td class="n">${rePct(x.pctPer * 100, 1)}</td>${b.desdeInicio ? `<td class="n">${rePct(x.pctAcum * 100, 1)}</td>` : ''}<td class="n">${reMoeda(x.faturar)}</td><td>${x.fechado ? 'fechado' : 'em aberto'}</td></tr>`));
  h += '<h3>Projeção financeira</h3>';
  if (pj.erro) h += reErro(pj);
  else if (pj.base === 'planos') {
    h += `<div class="cards"><div class="card"><div class="rot">Valor dos planos</div><div class="val">${reMoeda(pj.totalPlano)}</div><div class="sub">atividades da empresa nos planos 5W2H ativos</div></div>
      <div class="card"><div class="rot">Planejado até hoje</div><div class="val">${reMoeda(pj.planoAteHoje)}</div><div class="sub">executado ${reMoeda(pj.exec)}</div></div>
      <div class="card az"><div class="rot">Projeção no fim do plano</div><div class="val">${reMoeda(pj.aoFim)}</div><div class="sub">no ritmo atual (média dos últimos 5 dias úteis)</div></div>
      <div class="card"><div class="rot">Término projetado</div><div class="val">${pj.termina ? fdA(pj.termina) : '—'}</div><div class="sub">fim do plano ${fdA(pj.fimPlano)}</div></div></div>`
      + reTab(['Atividade', '#nQtd', '#nPreço unit.', '#nValor', '#nExecutado (R$)', '#n% físico', '#nProjeção no fim', '#nSaldo', 'Termina em'], pj.linhas.map(l => `<tr><td>${esc(l.atividade)}</td><td class="n">${plFmt(l.qtd, l.un)} ${esc(l.un)}</td><td class="n">${l.semValor ? '<span class="neg">sem valor no BM</span>' : reMoeda(l.preco)}</td><td class="n">${reMoeda(l.valor)}</td><td class="n"><b>${reMoeda(l.exec)}</b></td><td class="n">${rePct(l.pctFis)}</td><td class="n">${reMoeda(l.noFim)}</td><td class="n">${reMoeda(l.saldo)}</td><td>${l.termina ? fdA(l.termina) : '—'}${l.termina && l.termina > l.fim ? '<div class="nota neg">passa do prazo</div>' : ''}</td></tr>`));
    if (pj.semanas.length) h += '<h3>Faturamento projetado por semana (R$)</h3>' + reTab(['Semana', '#nProjetado'], pj.semanas.map(([sg, v]) => `<tr><td>${fd(sg)} a ${fd(add(sg, 6))}</td><td class="n">${reMoeda(v)}</td></tr>`));
  } else if (pj.base === 'catalogo') {
    h += `<p>Sem plano 5W2H ativo para a empresa: projeção pelo ritmo de medição dos últimos 14 dias — <b>${reMoeda(pj.porDia * 7)} por semana</b>${pj.termina ? `; o saldo de ${reMoeda(pj.saldo)} seria medido por volta de <b>${fdA(pj.termina)}</b>` : '; sem produção recente, não há como projetar o término'}.</p>`;
  } else h += '<p class="nota">Sem dados para projetar.</p>';
  return h;
}
function reSecEquip(d) {
  const q = d.equip;
  if (q.erro) return reErro(q);
  const ab = q.abast, tot = q.tot, pj = q.proj;
  const jan = `${fd(pj.de)} a ${fd(pj.ate)}`;
  let h = `<div class="cards"><div class="card"><div class="rot">Equipamentos no período</div><div class="val">${reMoeda(tot.custo)}</div><div class="sub">${nf(tot.dias.size || 0, 0)} dia(s) com uso</div></div>
    <div class="card"><div class="rot">Abastecimento no período</div><div class="val">${reMoeda(tot.comb)}</div><div class="sub">${nf(tot.litros, 0)} litros</div></div>
    <div class="card az"><div class="rot">Projeção de equipamentos · ${jan}</div><div class="val">${reMoeda(pj.total)}</div><div class="sub">PTA ${pj.ptaDias} diária(s) + guindaste ${pj.guiDias.length} diária(s)</div></div>
    <div class="card az"><div class="rot">Projeção de abastecimento · ${jan}</div><div class="val">${ab.sem ? '—' : reMoeda(ab.janela)}</div><div class="sub">${ab.sem ? 'sem registros de abastecimento' : `${nf(ab.janelaLitros, 0)} litros em ${pj.du} dia(s) útil(eis)`}</div></div></div>`;
  h += '<h3>Equipamentos usados no período</h3>' + reTab(['Equipamento', 'Responsável', '#nDias', '#nCusto equip.', '#nLitros', '#nCombustível'],
    q.dados.equipamentos.filter(x => d.geral || x.emps.has(d.emp)).map(x => `<tr><td>${esc(x.equipamento)}</td><td>${esc(x.resp)}</td><td class="n">${x.dias.size}</td><td class="n">${reMoeda(x.custo)}</td><td class="n">${nf(x.litros, 0)}</td><td class="n">${reMoeda(x.comb)}</td></tr>`));
  h += `<h3>Projeção de equipamentos — semana seguinte (${jan})</h3>`;
  h += reTab(['Equipamento', '#nDiária (R$)', '#nDiárias', '#nCusto (R$)', 'Quando'], [
    `<tr><td><b>Plataforma (PTA)</b><div class="nota">${esc(pj.pta.nomes.join(' + ') || 'nenhuma plataforma no conjunto de equipamentos')}</div></td><td class="n">${reMoeda(pj.pta.diaria)}</td><td class="n">${pj.ptaDias}</td><td class="n"><b>${reMoeda(pj.custoPta)}</b></td><td>todos os dias úteis da janela</td></tr>`,
    `<tr><td><b>Guindaste</b><div class="nota">${esc(pj.gui.nomes.join(' + ') || 'nenhum guindaste no conjunto de equipamentos')}</div></td><td class="n">${reMoeda(pj.gui.diaria)}</td><td class="n">${pj.guiDias.length}</td><td class="n"><b>${reMoeda(pj.custoGui)}</b></td><td>${pj.guiDias.length ? pj.guiDias.map(x => fd(x)).join(', ') : 'sem içamento previsto na janela'}</td></tr>`],
    `<tfoot><tr><th>Total</th><th></th><th></th><th class="n">${reMoeda(pj.total)}</th><th></th></tr></tfoot>`);
  h += `<p class="nota">Método: a projeção cobre só a janela seguinte ao período, com a mesma quantidade de dias úteis (${pj.du}). Plataforma = uma diária por dia útil; guindaste = diária só nos dias de içamento previstos (${pj.fonte}: ${pj.guiPrevistos} dia(s) previsto(s) na janela), no máximo ${pj.maxGui} por semana. Diárias do cadastro de Equipamentos (mensal ÷ 30 ou diária cadastrada; sem valor, a média lançada) — conjunto escolhido em Projeção › Gasto com equipamento. Valores integrais, sem rateio entre empresas.${pj.pta.diaria > 0 ? '' : ' <b class="neg">Plataforma sem valor no cadastro.</b>'}${pj.gui.diaria > 0 ? '' : ' <b class="neg">Guindaste sem valor no cadastro.</b>'}</p>`;
  h += '<h3>Projeção de abastecimento (média inteligente dos últimos registros)</h3>';
  if (ab.sem) h += '<p class="nota">Sem registros de abastecimento da empresa para calcular a média.</p>';
  else h += reTab(['Data', '#nLitros', '#nValor (R$)', '#nR$ / litro', 'Considerado'], ab.dias.map(x => `<tr><td>${fdA(x.data)}</td><td class="n">${nf(x.litros, 0)}</td><td class="n">${reMoeda(x.valor)}</td><td class="n">${x.valor > 0 ? nf(x.valor / x.litros, 2) : '—'}</td><td>${ab.validos.includes(x) ? 'sim' : '<span class="nota">atípico — descartado</span>'}</td></tr>`))
    + `<p class="nota">Método: dos últimos ${ab.dias.length} abastecimentos, descartam-se os atípicos (menos de 40% ou mais de 250% da mediana)${ab.descartados ? ` — ${ab.descartados} descartado(s)` : ''}; litros por abastecimento = média ponderada (os mais recentes pesam mais) = <b>${nf(ab.litrosMedio, 0)} L</b>; preço = mediana dos últimos 5 = <b>R$ ${nf(ab.preco, 2)}/L</b>; frequência = <b>${nf(ab.porSemana, 1)} abastecimento(s)/semana</b> (considera o tempo parado até ${fd(d.corte)}). Semana = ${nf(ab.litrosSemana, 0)} L × preço = ${reMoeda(ab.custoSemana)}; projeção da janela seguinte (${jan}, ${pj.du} dia(s) útil(eis)) = <b>${reMoeda(ab.janela)}</b>.</p>`;
  return h;
}
function reSecImpactos(d) {
  const m = d.impactos;
  if (m.erro) return reErro(m);
  const linhas = m.linhas.map(x => `<tr><td>${fdA(x.i.data)}</td><td>${reSm(x.tipo === 'GERADO' ? 'am' : 'vm', x.tipo)}</td><td>${esc(x.i.servico || '—')}</td><td>${esc(impactoSetor(x.i))}${x.forn.length ? `<div class="nota">fornecedor mencionado: ${esc(x.forn.join(' / '))}</div>` : ''}</td><td>${esc(impactoEmpresasTexto(x.i))}</td><td>${esc(x.i.motivo || '')}</td><td class="n"><b>${fmtD(x.dias)}</b></td><td>${x.i.solucionado ? 'solucionado ' + fdA(x.i.solucionado) : '<b class="neg">em aberto</b>'}</td></tr>`);
  if (d.geral) return `<p><b>${m.sofridos + m.gerados}</b> impacto(s) no período (${m.sofridos} de setores internos/externos e ${m.gerados} com fornecedor mencionado). Dias úteis com algum impacto: <b>${fmtD(m.diasDiretos)}</b>${m.gerados ? `; dias úteis com impacto de fornecedor: <b>${fmtD(m.diasGerados)}</b>` : ''}.${m.semEmpresa ? ` ${m.semEmpresa} deles sem empresa específica definida (valem para a obra toda).` : ''}</p>`
    + reTab(['Data', 'Tipo', 'Atividade', 'Setor responsável', 'Empresa(s) afetada(s)', 'Motivo', '#nDias úteis no período', 'Situação'], linhas)
    + `<p class="nota">Tipo GERADO = setor Fornecedor com fornecedor mencionado; os demais são SOFRIDOS pelas empresas afetadas. Dias úteis reais do calendário dentro de ${fdA(m.lim.ini)} a ${fdA(m.lim.fim)}; cada dia conta uma vez, mesmo com vários impactos. O efeito cascata por empresa está nos relatórios de cada empresa.</p>`;
  return `<p><b>${m.sofridos}</b> impacto(s) sofrido(s) e <b>${m.gerados}</b> gerado(s) pela empresa (setor “Fornecedor — ${esc(d.emp)}”) no período. Dias úteis sofridos: <b>${fmtD(m.diasDiretos)}</b> direto${m.diasCascata ? ` + <b>${fmtD(m.diasCascata)}</b> por efeito cascata (atividades anteriores do fluxo atrasaram o início)` : ''}; dias úteis gerados: <b>${fmtD(m.diasGerados)}</b>.${m.semEmpresa ? ` Há ${m.semEmpresa} impacto(s) sem empresa definida (não entram nesta lista).` : ''} Impactos do período com setor Fornecedor: ${m.fornTotal} (${m.gerados} mencionando ${esc(d.emp)}, ${m.fornOutra} mencionando outra empresa${m.fornSemNome ? `, ${m.fornSemNome} sem fornecedor identificado` : ''}).</p>`
    + reTab(['Data', 'Tipo', 'Atividade', 'Setor responsável', 'Empresa(s) afetada(s)', 'Motivo', '#nDias úteis no período', 'Situação'], linhas)
    + `<p class="nota">Regra: setor Fornecedor + fornecedor mencionado = impacto GERADO pela empresa mencionada (e não sofrido, mesmo quando ela própria é a afetada na montagem); o fornecedor vem do setor (“Fornecedor — ${esc(d.emp)}”) ou, se o setor for só “Fornecedor”, do nome da empresa citado no motivo; os demais impactos que atingem a empresa são SOFRIDOS. Dias úteis reais do calendário dentro de ${fdA(m.lim.ini)} a ${fdA(m.lim.fim)}; cada dia conta uma vez, mesmo com vários impactos.</p>`;
}
function reSecEfetivo(d) {
  const e = d.efetivo;
  if (e.erro) return reErro(e);
  const linhas = e.semanas.map(w => {
    const f = w.necessario ? (w.efetivo >= w.necessario ? ['vd', 'suficiente'] : w.efetivo >= w.necessario * .8 ? ['am', 'apertado'] : ['vm', 'déficit']) : ['nd', 'sem atividades'];
    return `<tr><td>${fd(w.ini)} a ${fd(w.fim)}</td><td class="n">${w.efetivo ? nf(w.efetivo, 1) : '—'}${w.projetado ? ' <span class="nota">(projetado)</span>' : ''}</td><td class="n">${nf(w.necessario, 0)}</td><td class="n ${w.saldo < 0 ? 'neg' : 'pos'}">${w.necessario ? (w.saldo > 0 ? '+' : '') + nf(w.saldo, 1) : '—'}</td><td>${reSm(f[0], f[1])}</td><td class="nota">${esc(w.atv.join(' · ')) || '—'}</td></tr>`;
  });
  return `<p>Efetivo médio no período: <b>${e.mediaDia != null ? nf(e.mediaDia, 1) : '—'}</b> · pico <b>${nf(e.pico, 0)}</b> · <b>${nf(e.homemDia, 0)}</b> homem-dia. Tendência das últimas semanas: <b>${e.base < 2 ? 'sem dados suficientes' : e.tendencia > 0.05 ? 'subindo (+' + nf(e.tendencia, 1) + ' pessoa/semana)' : e.tendencia < -0.05 ? 'caindo (' + nf(e.tendencia, 1) + ' pessoa/semana)' : 'estável'}</b>.</p>`
    + reTab(['Semana', '#nEfetivo médio/dia', '#nNecessário', '#nSaldo', 'Situação', 'Atividades em execução'], linhas)
    + `<p class="nota">Necessário = ${RE_PESSOAS_POR_ATIVIDADE} pessoas por atividade em execução (pré-montagem: no mínimo ${RE_PESSOAS_PREMONTAGEM}). Efetivo projetado = reta de tendência das últimas 6 semanas lançadas no DP (${e.base} semana(s) com dados).</p>`;
}
function reSecSuprimentos(d) {
  const s = d.sup;
  if (s.erro) return reErro(s);
  if (s.sem) return `<p class="nota">${esc(s.sem)}</p>`;
  const linhas = s.itens.map(i => `<tr><td><b>${esc(i.tag)}</b><div class="nota">${esc(i.produto)}</div></td><td class="n">${nf(i.retirado, 1)}</td><td class="n">${i.refs.length ? nf(i.esperado, 1) : '—'}</td><td class="n">${i.previstas != null ? nf(i.previstas, 1) : '—'}</td><td class="n"><b>${i.refs.length ? nf(i.realizadas, 1) : '—'}</b></td><td class="n">${i.perda != null ? (i.perda > 0 ? '+' : '') + nf(i.perda, 1) + '%' : '—'}</td><td>${reSm(i.sem[0], i.sem[1])}</td><td class="nota">${i.exato ? 'por apontamento: 8 por joist, parafuso da posição' : i.refs.map(r => `${esc(cap(r.nome))}: ${nf(r.por, 2)}/un`).join(' · ') || '—'}</td></tr>`);
  const aviso = s.modo === 'semana'
    ? `<p><b>Retirada da semana antecedente:</b> ${s.alvo.map(a => `${esc(a.nome)} <span class="nota">(semana de ${fd(a.data)}${a.origem === 'cadastrada' ? '' : ' · ' + esc(a.origem)})</span>`).join(' + ')} × produção de ${fd(d.ini)} a ${fd(d.corte)}.</p>`
    : `<p class="aviso">Nenhuma semana de consumo datada entre ${fd(s.alvoIni)} e ${fd(s.alvoFim)} (semana antecedente ao período). Mostrando o consumo ACUMULADO × produção acumulada. Informe a data de cada semana em Estoque › Consumo físico (✎ Editar coluna).</p>`;
  const semDt = s.semData.length && s.modo === 'semana' ? `<p class="nota">${s.semData.length} semana(s) do consumo ainda sem data e fora desta conta: ${s.semData.map(esc).join(', ')}.</p>` : '';
  return aviso + semDt + `<p>Material retirado do estoque pela empresa (consumo físico) comparado com o que as unidades realizadas exigiriam. <b>${s.verdes}</b> conforme(s) · <b>${s.amarelos}</b> em atenção · <b>${s.vermelhos}</b> não conforme(s)${s.semBase ? ` · ${s.semBase} sem referência de consumo por unidade` : ''}.</p>`
    + reTab(['Material (TAG)', '#nRetirado', '#nNecessário p/ o realizado', '#nUnidades previstas pelo material retirado', '#nUnidades realizadas', '#nPerda', 'Situação', 'Consumo por unidade'], linhas)
    + `<p class="nota">Unidades previstas = quanto o material retirado permitiria montar (retirado ÷ consumo por unidade do serviço); realizadas = produção lançada da empresa ${s.modo === 'semana' ? `no período (${fd(d.ini)} a ${fd(d.corte)})` : `acumulada até ${fdA(d.corte)}`}. Perda = (retirado − necessário) ÷ retirado. Situação: <b>CONFORME</b> até ${RE_PERDA_VERDE}% de perda · <b>ATENÇÃO</b> de ${RE_PERDA_VERDE} a ${RE_PERDA_AMARELO}% (ou retirada menor que o necessário — conferir lançamentos) · <b>NÃO CONFORME</b> acima de ${RE_PERDA_AMARELO}%; “sem referência” = serviço sem consumo por unidade cadastrado.${s.modo === 'semana' ? ' O consumo retirado numa semana é o material para a produção da semana seguinte.' : ''}</p>`;
}

const RE_CSS = `<style>
*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;margin:0;color:#14202b;font-size:12.5px;background:#fff}
.pag{max-width:1100px;margin:0 auto;padding:26px 28px}
h1{font-size:23px;margin:0 0 4px}h2{font-size:15px;margin:26px 0 8px;padding:6px 10px;background:#1f3a5f;color:#fff;border-radius:4px;text-transform:uppercase;letter-spacing:.03em}
h3{font-size:13px;margin:16px 0 6px;color:#1f3a5f}.sub-cab{color:#51606f;margin:0 0 14px}
table{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:11.5px}th,td{border:1px solid #d3dbe4;padding:4px 7px;text-align:left;vertical-align:top}
th{background:#eef2f7}td.n,th.n{text-align:right;white-space:nowrap}tr.grupo td{background:#f4f7fb}td.vazio{color:#7b8794;text-align:center}
.nota{color:#6b7886;font-size:10.5px}.neg{color:#b42318}.pos{color:#15803d}.aviso{background:#fff4e5;border:1px solid #f5c36b;padding:6px 10px;border-radius:4px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin:8px 0 12px}
.card{border:1px solid #d3dbe4;border-left:5px solid #94a3b8;border-radius:5px;padding:7px 10px;background:#fafbfd}.card .rot{font-size:10px;text-transform:uppercase;color:#51606f;letter-spacing:.03em}
.card .val{font-size:19px;font-weight:700;margin:2px 0}.card .sub{font-size:10.5px;color:#51606f}
.card.vd{border-left-color:#16a34a}.card.am{border-left-color:#eab308}.card.vm{border-left-color:#dc2626}.card.az{border-left-color:#2563eb}.card.nd{border-left-color:#94a3b8}
.sm{display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:10.5px;white-space:nowrap}.sm i{width:11px;height:11px;border-radius:50%;background:#94a3b8;display:inline-block}
.sm.vd i{background:#16a34a}.sm.am i{background:#eab308}.sm.vm i{background:#dc2626}
.mapa-fig{border:1px solid #d3dbe4;border-radius:4px;padding:6px;background:#fff;margin:6px 0;break-inside:avoid}.mapa-leg{margin:6px 0}
.bg{background:#e5eaf0;border-radius:3px;height:8px;min-width:80px}.bar{background:#2563eb;height:8px;border-radius:3px}
.emp-sec{page-break-before:always}.emp-sec:first-of-type{page-break-before:auto}
.topo-acoes{position:sticky;top:0;background:#fff;padding:8px 28px;border-bottom:1px solid #d3dbe4}.topo-acoes button{padding:6px 14px;border:0;background:#1f3a5f;color:#fff;border-radius:4px;cursor:pointer}
@media print{.topo-acoes{display:none}.pag{padding:10px}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}}
</style>`;

function reSecao(titulo, html) { return `<h2>${titulo}</h2>${html}`; }
// Seções do relatório (a pessoa escolhe quais entram; a numeração acompanha as escolhidas)
// Painel de produtividade (mesma conta da aba): previsto do Planejamento de montagem × realizado no período, com farol
function reSecPainelProd(d) {
  if (typeof painelProdDados !== 'function') return '<p class="aviso">Painel de produtividade indisponível (recarregue a página).</p>';
  let ks = painelProdDados(d.ini, d.fim, d.corte);
  if (!d.geral) ks = ks.filter(k => normEmp(k.emp) === normEmp(d.emp));
  if (!ks.length) return '<p class="nota">Nenhuma atividade planejada ou executada no período.</p>';
  const comPrev = ks.filter(k => k.pct != null), media = comPrev.length ? soma0(comPrev, k => Math.min(100, k.pct)) / comPrev.length : null;
  const cor = { verde: '#16a34a', amarelo: '#d97706', vermelho: '#dc2626', pendente: '#64748b' };
  const sit = k => { const [c, t] = farol(k.pct, k.prevTotal === 0); return `<b style="color:${cor[c] || '#334155'}">${t}</b>`; };
  let ult = null, linhas = [];
  ks.forEach(k => {
    if (d.geral && k.emp !== ult) { ult = k.emp; linhas.push(`<tr class="grupo"><td colspan="7"><b>${esc(k.emp)}</b></td></tr>`); }
    linhas.push(`<tr><td>${esc(cap(k.serv))}${k.un ? ` <span class="nota">(${esc(k.un)})</span>` : ''}${k.foraPlano ? ' <span class="nota">· fora do plano</span>' : k.fontePrev ? ' <span class="nota">· previsto do cronograma</span>' : ''}</td><td class="n">${nf(k.prevTotal, 1)}</td><td class="n">${nf(k.prev, 1)}</td><td class="n"><b>${nf(k.real, 1)}</b></td><td class="n">${k.prevTotal ? nf(k.real - k.prev, 1) : '—'}</td><td class="n">${k.pct == null ? '—' : nf(k.pct, 0) + '%'}</td><td>${sit(k)}</td></tr>`);
  });
  return `<p class="nota">Previsto = Planejamento de montagem: plano 5W2H da atividade ou, sem plano, o cronograma da atividade no período de ${fdA(d.ini)} a ${fdA(d.fim)}; realizado = tudo o que foi lançado no período (grade de produção e BM). ${comPrev.length ? `Atingimento médio: <b>${nf(media, 0)}%</b> em ${comPrev.length} atividade(s) planejada(s).` : ''}</p>
    <table><thead><tr><th>Atividade</th><th class="n">Planejado no período</th><th class="n">Previsto até ${fdA(d.corte)}</th><th class="n">Realizado</th><th class="n">Desvio</th><th class="n">%</th><th>Farol</th></tr></thead><tbody>${linhas.join('')}</tbody></table>`;
}

const RE_SECOES = [
  ['resumo', 'Resumo executivo (cartões)', () => 'Resumo executivo', reSecResumo, false],
  ['painelprod', 'Painel de produtividade — previsto (planejamento de montagem) × realizado', () => 'Painel de produtividade — previsto × realizado no período', reSecPainelProd, true],
  ['prodperiodo', 'Produção realizada no período — atividades com avanço e quantidade', () => 'Produção realizada no período — atividades com avanço', reSecProdPeriodo, true],
  ['producao', 'Resumo de produção do período', () => 'Resumo de produção do período', reSecProducao, true],
  ['semanas', 'Meta da semana — atingimento', () => 'Meta da semana — atingimento', reSecSemanas, true],
  ['atividades', 'Atividades que precisavam ser iniciadas', d => d.geral ? 'Atividades que precisavam ser iniciadas' : 'Atividades que a empresa precisava iniciar', reSecAtividades, true],
  ['planos', 'Plano 5W2H — atingimento', () => 'Plano 5W2H — atingimento', reSecPlanos, true],
  ['bm', 'Avanço físico × catálogo de atividades (BM)', () => 'Avanço físico × catálogo de atividades (BM)', reSecBM, true],
  ['previsto', 'Previsto × realizado nas atividades', d => d.geral ? 'Previsto × realizado nas atividades' : 'Previsto × realizado nas atividades da empresa', reSecPrevisto, true],
  ['financeiro', 'Resumo financeiro e projeção', () => 'Resumo financeiro e projeção', reSecFinanceiro, true],
  ['equip', 'Equipamentos e abastecimento — custos e projeção', () => 'Equipamentos e abastecimento — custos e projeção', reSecEquip, true],
  ['impactos', 'Impactos gerados e sofridos', () => 'Impactos gerados e sofridos', reSecImpactos, true],
  ['efetivo', 'Tendência de efetivo (pessoal)', () => 'Tendência de efetivo (pessoal)', reSecEfetivo, true],
  ['suprimentos', 'Suprimentos — retirada da semana antecedente × joists realizados', () => 'Suprimentos — retirada da semana antecedente × joists realizados', reSecSuprimentos, true],
];
function reHtmlEmpresa(d) {
  const sel = (d.opc && d.opc.secoes) || {};
  let n = 0;
  const corpo = RE_SECOES.filter(([k]) => sel[k] !== false).map(([k, , tit, fn, numera]) => reSecao(numera ? `${++n}. ${tit(d)}` : tit(d), fn(d))).join('\n    ');
  return `<section class="emp-sec"><div class="pag">
    <h1>${esc(d.emp)}</h1><p class="sub-cab">${d.geral ? `Relatório geral da obra (${esc(d.emps.join(' · '))})` : 'Relatório da empresa'} · ${fdA(d.ini)} a ${fdA(d.fim)} · dados até ${fdA(d.corte)} (fim do período)</p>
    ${corpo}
  </div></section>`;
}
async function reHtml(ini, fim, emps, geral = false, opc = null) {
  if (typeof PL !== 'undefined') PL._atv = null;
  await plCarregar(true).catch(() => {});
  if (!window._regras_baixa) { regrasBaixa(() => {}); await window._regras_pend; }   // regras e IFC do mapa de montagem
  if (!window._frentes) { frentesMontagem(() => {}); await window._frentes_pend; }
  await tplLogosCarregar();
  // O relatório segue SÓ o período escolhido ao lado do botão: a data de referência do topo é só de visualização e não pode limitar nem mudar os números.
  // Por isso, enquanto o documento é montado (tudo síncrono daqui em diante), a referência vale o fim do período e depois volta ao que era.
  const refOriginal = ref;
  ref = fim;
  if (typeof PL !== 'undefined') PL._atv = null;
  try {
    const c = fim, ls = reLinhas(c);
    const dados = geral ? [reDadosGeral(emps, ini, fim, ls)] : emps.map(emp => reDados(emp, ini, fim, ls));
    if (opc) dados.forEach(d => { d.opc = opc; });   // geral = um documento só, sem seção por empresa
    return tplDocumento({ titulo: geral ? 'Relatório geral da obra' : 'Relatório das empresas', subtitulo: `Período de ${fdA(ini)} a ${fdA(fim)}`, meta: geral ? RE_GERAL : emps.join(' · '), corpo: dados.map(reHtmlEmpresa).join(''), empresa: !geral && emps.length === 1 ? emps[0] : '' });
  } finally {
    ref = refOriginal;
    if (typeof PL !== 'undefined') PL._atv = null;
  }
}

// ---------------------------------------------------------------- tela: botão do Painel (empresa do painel + período ao lado do botão)
// O botão vale para o painel escolhido (Geral = todas as empresas; EJ, CMM… = só a empresa) e para o período das caixas de data ao lado dele.
let reBarPer = '';
function reSincronizarBarra() {   // chamada a cada desenho do Painel: as datas acompanham o período do Painel até serem editadas
  const a = document.getElementById('reBarIni'), b = document.getElementById('reBarFim');
  if (!a || !b) return;
  const k = `${per.ini}|${per.fim}`;
  if (reBarPer !== k) { reBarPer = k; a.value = per.ini; b.value = per.fim; }
  const btn = document.getElementById('btnRelEmpresas');
  if (btn) btn.textContent = painelEmpFiltro ? `Relatório · ${painelEmpFiltro}` : 'Relatório geral';
}
// Antes de baixar, abre uma janela com a visualização do relatório (o próprio HTML, rolável); dali se baixa, imprime/salva em PDF ou fecha.
let reUltimo = null;
function reAbrirPrevia(html, nomeArq, titulo, opcoes = {}) {   // opcoes: { rotuloBaixar, baixar: fn } — baixar personalizado (PDF no servidor, PNG do mapa…)
  document.getElementById('reDlgPrevia')?.remove();
  const bruto = html;
  if (typeof htmlDatasBR === 'function') html = htmlDatasBR(html);   // datas sempre em dd/mm/aaaa
  if (!opcoes.semTemplate && typeof tplAdaptarRelatorio === 'function') html = tplAdaptarRelatorio(html, titulo);   // todo relatório sai no template Rótula × QPC
  if (typeof htmlSemG200 === 'function') html = htmlSemG200(html);   // obra nova: sem os nomes da G200
  // Botão "Enviar ao Redmine" de uma aba: o relatório montado vai direto para o Redmine, sem abrir a visualização.
  const mail = RE_EMAIL; RE_EMAIL = null;   // botão "Enviar por e-mail" de uma aba: abre direto a janela do e-mail com este relatório
  if (mail && Date.now() - mail.t < 5 * 60e3 && mail.aba === (typeof abaAtual !== 'undefined' ? abaAtual : '')) {
    RE_ENVIO = null;
    reUltimo = { html, nomeArq, titulo, baixar: opcoes.baixar || null, bruto, opcoes, modulo: mail.modulo };
    return reEmailAbrir(reUltimo);
  }
  const env = RE_ENVIO; RE_ENVIO = null;
  if (env && Date.now() - env.t < 5 * 60e3 && env.aba === (typeof abaAtual !== 'undefined' ? abaAtual : '')) {
    reUltimo = { html, nomeArq, titulo, baixar: opcoes.baixar || null };
    return reRedmineEnviarPronto(env, { html, nomeArq, titulo, bruto, opcoes });
  }
  const dlg = document.createElement('dialog');
  dlg.id = 'reDlgPrevia'; dlg.className = 're-previa';
  dlg.innerHTML = `<div class="re-previa-topo"><b>${esc(titulo)}</b><span class="nota">Visualização do relatório — confira antes de baixar</span>
      <span class="re-previa-acoes"><button type="button" class="btn primario" data-re-baixar>${esc(opcoes.rotuloBaixar || 'Baixar PDF')}</button><button type="button" class="btn" data-re-imprimir>Imprimir</button>${reRedmineVisivel() ? '<button type="button" class="btn" data-re-email title="Envia este relatório em PDF anexo por e-mail">Enviar por e-mail</button>' : ''}${reRedmineVisivel() ? '<button type="button" class="btn re-btn-redmine" data-re-redmine title="Cria uma tarefa no Redmine com este relatório em PDF anexo">Enviar ao Redmine</button>' : ''}<button type="button" class="btn" data-re-fechar>Fechar</button></span></div>
    <iframe class="re-previa-quadro" title="Visualização do relatório"></iframe>`;
  document.body.appendChild(dlg);
  dlg.querySelector('iframe').srcdoc = typeof tplProtegerImpressao === 'function' ? tplProtegerImpressao(html) : html;
  reUltimo = { html, nomeArq, titulo, baixar: opcoes.baixar || null, bruto, opcoes };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}
// ---------------------------------------------------------------- Enviar ao Redmine (todo relatório que passa pela visualização)
// Gera o mesmo PDF do "Baixar PDF" e cria uma tarefa no Redmine (relatorio_redmine.php) no destino que a pessoa configurou.
function reRedmineVisivel() {
  try { return !(typeof D !== 'undefined' && D && D.usuario && D.usuario.perfil === 'leitura'); } catch (e) { return true; }
}
async function reRedmineChamar(acao, dados = {}) {
  const r = await fetch('relatorio_redmine.php', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: JSON.stringify({ acao, ...dados }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || 'Falha ao falar com o servidor (' + r.status + ').');
  return j;
}
const reRRChamar = modulo => (acao, dados = {}) => reRedmineChamar(acao, { ...dados, modulo });
function reTelaAtual() {
  try {
    const b = typeof abaAtual !== 'undefined' && document.querySelector(`.sidebar-itens [data-aba="${abaAtual}"]`);
    const g = b && b.closest('.sidebar-grupo'), gt = g && g.querySelector('.sidebar-titulo');
    const lim = el => el ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim() : '';
    return [lim(gt), lim(b)].filter(Boolean).join(' › ');
  } catch (e) { return ''; }
}
async function reRedmineConfigurar(modulo = 'relatorio', agora = false) {
  if (typeof redmineConfiguracao !== 'function') { toast('Atualize o sistema (Ctrl+F5) para carregar o envio ao Redmine.', true); return null; }
  const tela = RR_TELAS[modulo];
  return redmineConfiguracao({ chamar: reRRChamar(modulo), agora,
    titulo: agora ? `Definir o envio agora${tela ? ' · ' + tela.nome : ''}` : tela ? `Envio automático ao Redmine · ${tela.nome}` : 'Configurar envio dos relatórios ao Redmine',
    padroes: { assunto: '{titulo} · {obra} · {data}', descricao: 'Relatório "{titulo}" da obra {obra}, gerado no sistema Gestão de Obras. Consulte o PDF anexo.', prazo: 7,
      ajuda: tela ? `Use {titulo}, {obra} e {data}. ${agora ? 'Escolha o destino deste envio.' : `${tela.periodoPrimeiro ? `Em ${tela.nome}, escolha o período e confirme o envio para este destino.` : `Com o envio automático, o botão "Enviar ao Redmine" de ${tela.nome} manda o relatório direto para este destino, sem perguntar.`}`}`
        : 'Use {titulo}, {obra} e {data}. Vale para todos os relatórios que você enviar pela visualização (RDO e solicitações têm configuração própria).' } });
}
/** Gera o PDF do relatório e cria a tarefa. env = { modulo, cfg (destino salvo, com hash) | destino (definido agora) }. */
async function reRedminePost(env, u, obs, progresso) {
  const { blob } = await relPdfGerar(u.html, u.nomeArq, u.titulo, (n, t) => progresso(`Gerando o PDF… página ${n} de ${t}`), { blob: true });
  if (!(blob instanceof Blob) || blob.size < 100) throw new Error('Não foi possível gerar o PDF do relatório.');
  if (blob.size > 15 * 1024 * 1024) throw new Error('O PDF passou de 15 MB. Escolha menos seções ou um período menor.');
  progresso('Anexando o PDF e criando a tarefa…');
  const f = new FormData();
  f.set('acao', 'enviar'); f.set('modulo', env.modulo || 'relatorio'); f.set('titulo', u.titulo || 'Relatório'); f.set('arquivo', u.nomeArq || u.titulo || 'relatorio');
  f.set('aba', reTelaAtual()); f.set('obs', obs || '');
  if (env.cfg) f.set('config_hash', env.cfg.hash || ''); else f.set('destino', JSON.stringify(env.destino || {}));
  f.set('pdf', blob, String(u.nomeArq || 'relatorio').replace(/\.(html?|png)$/i, '') + '.pdf');
  const r = await fetch('relatorio_redmine.php', { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: f });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(j.erro || 'O Redmine não confirmou a tarefa (' + r.status + ').');
  return j;
}
const reRedmineOk = j => `${j.existente ? 'Este relatório já tinha sido enviado:' : 'Tarefa criada no Redmine:'} <a href="${esc(j.url)}" target="_blank" rel="noopener"><b>#${j.id}</b></a>${j.projeto ? ' · ' + esc(j.projeto) : ''}`;
const reDestinoTxt = c => c ? `${esc(c.projeto_caminho || c.projeto_nome || '')}<br><b>Responsável:</b> ${esc(c.responsavel_nome || '')} · <b>Tipo:</b> ${esc(c.tracker_id_nome || '')} · <b>Prioridade:</b> ${esc(c.priority_id_nome || '')} · <b>Prazo:</b> ${esc(String(c.prazo ?? ''))} dia(s)` : '';
async function reRedmineEnviar(btn) {
  if (btn.disabled) return;
  const u = reUltimo; if (!u) return;
  btn.disabled = true;
  let cfg;
  try {
    const est = await reRedmineChamar('estado');
    if (!est.conectado) throw new Error(est.leitura ? 'Seu usuário só consulta e não envia relatórios ao Redmine.' : 'Sua conta não está conectada ao Redmine. Conecte em Configurações › Conexão com o Redmine (chave de acesso da API) e tente de novo.');
    cfg = (await reRedmineChamar('config')).config;
    if (!cfg) cfg = await reRedmineConfigurar();
  } catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; }
  if (!cfg) return;
  const titulo = u.titulo || 'Relatório', obra = (typeof D !== 'undefined' && D && D.obra && D.obra.nome) || '';
  const assunto = typeof redmineAplicarModelo === 'function' ? redmineAplicarModelo(cfg.assunto, { titulo, obra, data: fdA(hoje()) }) : titulo;
  document.getElementById('reDlgRedmine')?.remove();
  const dlg = document.createElement('dialog'); dlg.id = 'reDlgRedmine'; dlg.className = 'sol-dlg';
  dlg.innerHTML = `<form class="sol-dlg-f"><h3>Enviar ao Redmine</h3>
    <p><b>Relatório:</b> ${esc(titulo)}${reTelaAtual() ? ` <small>(${esc(reTelaAtual())})</small>` : ''}</p>
    <p><b>Destino:</b> ${reDestinoTxt(cfg)}</p>
    <p><b>Título da tarefa:</b> ${esc(assunto)}</p>
    <label>Observação para a tarefa (opcional)<textarea name="obs" rows="2" maxlength="2000" placeholder="ex.: favor conferir as pendências da seção 3"></textarea></label>
    <p class="nota">O PDF é o mesmo do botão "Baixar PDF" e vai anexo na tarefa.</p>
    <p data-rr-st class="sol-aviso" hidden></p>
    <div class="sol-acoes"><button type="submit" class="btn primario">Enviar ao Redmine</button><button type="button" class="btn" data-rr-cfg>Alterar configuração</button><button type="button" class="btn" data-rr-fechar>Fechar</button></div></form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form'), st = dlg.querySelector('[data-rr-st]'), ok = form.querySelector('[type="submit"]');
  let ocupado = false;
  dlg.addEventListener('close', () => dlg.remove());
  dlg.oncancel = ev => { if (ocupado) ev.preventDefault(); };
  dlg.querySelector('[data-rr-fechar]').onclick = () => { if (!ocupado) dlg.close(); };
  dlg.querySelector('[data-rr-cfg]').onclick = async () => { if (ocupado) return; dlg.close(); if (await reRedmineConfigurar()) reRedmineEnviar(btn); };
  form.onsubmit = async ev => {
    ev.preventDefault(); if (ocupado) return;
    ocupado = true; ok.disabled = true; st.hidden = false; st.className = 'sol-aviso';
    try {
      const j = await reRedminePost({ modulo: 'relatorio', cfg }, u, form.elements.obs.value, t => { st.textContent = t; });
      st.className = 'sol-aviso ok'; st.innerHTML = reRedmineOk(j);
      ok.hidden = true; dlg.querySelector('[data-rr-cfg]').hidden = true;
      toast(`Relatório enviado ao Redmine · tarefa #${j.id}.`);
    } catch (e) { st.className = 'sol-aviso erro'; st.textContent = e.message; ok.disabled = false; }
    finally { ocupado = false; }
  };
  dlg.showModal();
}

// ---------------------------------------------------------------- Botão "Enviar ao Redmine" das abas (Medição, Equipamentos, Impactos, Pessoal, Inspeção de frentes)
// Destino salvo por aba (envio automático = 1 clique, sem perguntar) ou definido na hora (só daquele envio). O relatório é o mesmo
// do botão de relatório da aba: o período/opções são escolhidos na janela de sempre e o PDF vai direto ao Redmine.
const RR_TELAS = {
  rel_bm: { nome: 'Medição (BM)', disparar: () => document.querySelector('#aba-bm [data-bm-imprimir]')?.click() },
  rel_equip: { nome: 'Equipamentos', periodoPrimeiro: true, disparar: () => document.getElementById('btnRelEquip')?.click(), aviso: 'Escolha o tipo e o período do relatório: ao gerar, ele vai direto para o Redmine.' },
  rel_impactos: { nome: 'Impactos', disparar: () => document.getElementById('btnRelImp')?.click(), aviso: 'Escolha o período e o relatório: ao gerar, ele vai direto para o Redmine.' },
  rel_dp: { nome: 'Pessoal (efetivo)', periodoPrimeiro: true, disparar: () => document.getElementById('btnRelDP')?.click(), aviso: 'Escolha o período do relatório: ao gerar, ele vai direto para o Redmine.' },
  rel_inspecao: { nome: 'Inspeção de frentes' },
};
let RE_ENVIO = null;
function reRedmineBotoes(modulo) {
  if (!reRedmineVisivel()) return '';
  return `<span class="rr-grupo"><button type="button" class="btn rr-btn" data-rr-envio="${modulo}" title="${RR_TELAS[modulo]?.periodoPrimeiro ? 'Escolha o período do relatório e depois o envio ao Redmine' : 'Envia o relatório desta aba ao Redmine (com o destino do envio automático)'}">Enviar ao Redmine</button><button type="button" class="btn rr-op" data-rr-opcoes="${modulo}" title="Configurar o envio automático ou definir o envio agora" aria-label="Opções do envio ao Redmine">⚙</button></span>`;
}
async function reRedmineConectado() {
  const e = await reRedmineChamar('estado');
  if (!e.conectado) throw new Error(e.leitura ? 'Seu usuário só consulta e não envia relatórios ao Redmine.' : 'Sua conta não está conectada ao Redmine. Conecte em Configurações › Conexão com o Redmine (chave de acesso da API) e tente de novo.');
}
// Pessoal e Equipamentos: os mesmos filtros do relatório, antes de escolher o envio ao Redmine.
function reRedmineEscolherPeriodo(modulo) {
  return new Promise(resolve => {
    if (modulo === 'rel_equip' && typeof abrirRelEquipPopup === 'function') {
      abrirRelEquipPopup(opc => {
        if (!opc) return resolve(null);
        const gerar = () => baixarRelEquip(opc.tipo, opc.ini, opc.fim, opc.usoFiltro);
        gerar.periodo = { ini: opc.ini, fim: opc.fim }; resolve(gerar);
      });
    } else if (modulo === 'rel_dp' && typeof abrirRelDP === 'function') {
      abrirRelDP(opc => {
        if (!opc) return resolve(null);
        const gerar = () => baixarRelDP(opc.ini, opc.fim, opc.empresas);
        gerar.periodo = { ini: opc.ini, fim: opc.fim }; resolve(gerar);
      });
    } else { toast('Não foi possível abrir o período do relatório. Atualize o sistema e tente novamente.', true); resolve(null); }
  });
}
/** Pessoal/Equipamentos: período → tela de envio; demais abas mantêm o envio configurado. */
async function reRedmineClique(modulo, disparar) {
  try {
    if (RR_TELAS[modulo]?.periodoPrimeiro) {
      RE_ENVIO = null;
      const aba = typeof abaAtual !== 'undefined' ? abaAtual : '';
      const gerar = await reRedmineEscolherPeriodo(modulo);
      if (!gerar) return;
      if (aba !== (typeof abaAtual !== 'undefined' ? abaAtual : '')) { toast('A tela mudou. Abra o envio novamente para escolher o relatório desta aba.', true); return; }
      return reRedmineOpcoes(modulo, gerar);
    }
    await reRedmineConectado();
    const cfg = (await reRRChamar(modulo)('config')).config;
    if (cfg) return reRedmineIniciar(modulo, { cfg }, disparar);
    return reRedmineOpcoes(modulo, disparar, null);
  } catch (e) { toast(e.message, true); }
}
async function reRedmineOpcoes(modulo, disparar, cfg) {
  try {
    await reRedmineConectado();
    if (cfg === undefined) cfg = (await reRRChamar(modulo)('config')).config;
  } catch (e) { return toast(e.message, true); }
  const tela = RR_TELAS[modulo] || { nome: 'esta aba' };
  document.getElementById('reDlgRROp')?.remove();
  const dlg = document.createElement('dialog'); dlg.id = 'reDlgRROp'; dlg.className = 'sol-dlg';
  dlg.innerHTML = `<div class="sol-dlg-f"><h3>Enviar ao Redmine · ${esc(tela.nome)}</h3>
    ${disparar?.periodo ? `<p><b>Período do relatório:</b> ${esc(fdA(disparar.periodo.ini))} a ${esc(fdA(disparar.periodo.fim))}</p>` : ''}
    ${cfg ? `<p class="sol-aviso ok"><b>${tela.periodoPrimeiro ? 'Destino salvo para este relatório.' : 'Envio automático ligado.'}</b> ${tela.periodoPrimeiro ? 'Confira o destino e clique em Enviar agora:' : 'O botão "Enviar ao Redmine" manda direto para:'}<br>${reDestinoTxt(cfg)}</p>`
      : '<p class="nota">Nenhum envio automático configurado nesta aba: escolha uma das opções.</p>'}
    <div class="rr-opcoes">
      <button type="button" class="btn primario" data-rr="auto">${cfg ? 'Enviar agora (envio automático)' : 'Configurar envio automático'}</button>
      ${cfg ? '<button type="button" class="btn" data-rr="cfg">Alterar envio automático</button>' : ''}
      <button type="button" class="btn" data-rr="agora">Definir o envio agora (só desta vez)</button>
      ${cfg ? '<button type="button" class="btn perigo" data-rr="desligar">Desligar envio automático</button>' : ''}
      <button type="button" class="btn" data-rr="fechar">Fechar</button></div>
    <p class="nota">${tela.periodoPrimeiro ? 'O período e os filtros do relatório já foram escolhidos. O PDF será gerado ao confirmar o envio. O destino salvo pode ser usado ou alterado abaixo.' : 'Envio automático: o destino fica salvo para você nesta aba e o botão envia com um clique.'} Definir agora: escolhe o destino só para este envio, sem salvar.</p></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-rr]'); if (!b) return;
    const a = b.dataset.rr; dlg.close();
    try {
      if (a === 'auto' && cfg) return reRedmineIniciar(modulo, { cfg }, disparar);
      if (a === 'auto' || a === 'cfg') { const c = await reRedmineConfigurar(modulo, false); if (c) { toast('Envio automático salvo. Enviando o relatório…'); reRedmineIniciar(modulo, { cfg: c }, disparar); } return; }
      if (a === 'agora') { const d = await reRedmineConfigurar(modulo, true); if (d) reRedmineIniciar(modulo, { destino: d }, disparar); return; }
      if (a === 'desligar') { await reRRChamar(modulo)('config_excluir'); toast('Envio automático desligado nesta aba.'); }
    } catch (e) { toast(e.message, true); }
  });
  dlg.showModal();
}
function reRedmineIniciar(modulo, envio, disparar) {
  const tela = RR_TELAS[modulo] || {};
  RE_ENVIO = { modulo, ...envio, t: Date.now(), aba: typeof abaAtual !== 'undefined' ? abaAtual : '' };
  if (tela.aviso && !tela.periodoPrimeiro) toast(tela.aviso);
  try { const r = (disparar || tela.disparar)(); if (r && r.catch) r.catch(e => { RE_ENVIO = null; toast(e.message || String(e), true); }); }
  catch (e) { RE_ENVIO = null; toast('Não foi possível montar o relatório: ' + (e.message || e), true); }
}
/** O relatório da aba ficou pronto: gera o PDF e cria a tarefa, mostrando o andamento e o resultado. */
async function reRedmineEnviarPronto(env, u) {
  document.getElementById('reDlgRedmine')?.remove();
  const dlg = document.createElement('dialog'); dlg.id = 'reDlgRedmine'; dlg.className = 'sol-dlg';
  const c = env.cfg || env.destino;
  dlg.innerHTML = `<div class="sol-dlg-f"><h3>Enviando ao Redmine</h3><p><b>Relatório:</b> ${esc(u.titulo)}</p>
    <p><b>${env.cfg ? 'Envio automático' : 'Destino deste envio'}:</b> ${reDestinoTxt(c)}</p>
    <p data-rr-st class="sol-aviso">Preparando…</p>
    <div class="sol-acoes"><button type="button" class="btn" data-rr-ver hidden>Ver o relatório</button><button type="button" class="btn" data-rr-fechar disabled>Fechar</button></div></div>`;
  document.body.appendChild(dlg);
  const st = dlg.querySelector('[data-rr-st]'), fechar = dlg.querySelector('[data-rr-fechar]'), ver = dlg.querySelector('[data-rr-ver]');
  let ocupado = true;
  dlg.oncancel = ev => { if (ocupado) ev.preventDefault(); };
  dlg.addEventListener('close', () => dlg.remove());
  fechar.onclick = () => { if (!ocupado) dlg.close(); };
  ver.onclick = () => { dlg.close(); reAbrirPrevia(u.bruto, u.nomeArq, u.titulo, u.opcoes); };
  dlg.showModal();
  try {
    const j = await reRedminePost(env, u, '', t => { st.textContent = t; });
    st.className = 'sol-aviso ok'; st.innerHTML = reRedmineOk(j);
    toast(`Relatório enviado ao Redmine · tarefa #${j.id}.`);
  } catch (e) { st.className = 'sol-aviso erro'; st.textContent = e.message; }
  finally { ocupado = false; fechar.disabled = false; ver.hidden = false; }
}
// ---------------------------------------------------------------- Enviar por e-mail (Planejamento, Qualidade e toda visualização de relatório)
// O PDF é o mesmo do "Baixar PDF"; sai pela caixa de envio do sistema em nome de quem envia (relatorio_email.php).
let RE_EMAIL = null;
/** Botão de uma aba: monta o relatório (disparar) e, quando ele fica pronto, abre a janela do e-mail em vez da visualização. */
function reEmailIniciar(modulo, disparar) {
  RE_EMAIL = { modulo, t: Date.now(), aba: typeof abaAtual !== 'undefined' ? abaAtual : '' };
  try { const r = disparar(); if (r && r.catch) r.catch(e => { RE_EMAIL = null; toast(e.message || String(e), true); }); }
  catch (e) { RE_EMAIL = null; toast('Não foi possível montar o relatório: ' + (e.message || e), true); }
}
function reEmailCancelarPendente() { RE_EMAIL = null; }
function reEmailLembrar(chave, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem('reEmail:' + chave) || '{}') || {}; localStorage.setItem('reEmail:' + chave, JSON.stringify(v)); } catch (e) { return {}; } }
function reEmailAbrir(u) {
  if (!u) return;
  document.getElementById('reDlgPrevia')?.close();
  document.getElementById('reDlgEmail')?.remove();
  const chave = u.modulo || (typeof abaAtual !== 'undefined' ? abaAtual : 'geral');
  const mem = reEmailLembrar(chave);
  const obra = (typeof D !== 'undefined' && D && D.obra && D.obra.nome) || '';
  const quem = (typeof D !== 'undefined' && D && D.usuario && D.usuario.nome) || '';
  const dlg = document.createElement('dialog'); dlg.id = 'reDlgEmail'; dlg.className = 'sol-dlg re-email-dlg';
  dlg.innerHTML = `<form method="dialog" class="sol-dlg-f" novalidate><h3>Enviar por e-mail</h3>
    <p class="nota"><b>Relatório:</b> ${esc(u.titulo || 'Relatório')} · vai em <b>PDF anexo</b> (o mesmo do "Baixar PDF").</p>
    <label>Para (até 10 e-mails, separados por vírgula ou um por linha)<textarea name="para" rows="2" required placeholder="cliente@empresa.com.br">${esc(mem.para || '')}</textarea></label>
    <label>Cópia (opcional)<textarea name="cc" rows="1">${esc(mem.cc || '')}</textarea></label>
    <label class="re-email-copia"><input type="checkbox" name="copia" ${mem.copia === false ? '' : 'checked'}> Receber uma cópia no meu e-mail</label>
    <label>Assunto<input name="assunto" maxlength="180" value="${esc((u.titulo || 'Relatório') + (obra ? ' · ' + obra : ''))}"></label>
    <label>Mensagem<textarea name="mensagem" rows="7" maxlength="3000">${esc(`Prezados,\n\nSegue em anexo o relatório "${u.titulo || 'Relatório'}"${obra ? ' da obra ' + obra : ''}.\n\nAtenciosamente,\n${quem}`)}</textarea></label>
    <p class="nota">Sai pela caixa de envio do sistema em seu nome; quem responder fala direto com você. A caixa da gestão recebe cópia oculta.</p>
    <p data-em-st class="sol-aviso" hidden></p>
    <div class="sol-acoes"><button type="button" class="btn" data-em-ver>Ver o relatório</button><button type="button" class="btn" data-em-fechar>Fechar</button><button type="submit" class="btn primario re-email-ok" data-em-enviar>Enviar e-mail</button></div></form>`;
  document.body.appendChild(dlg);
  const f = dlg.querySelector('form'), st = dlg.querySelector('[data-em-st]'), btn = dlg.querySelector('[data-em-enviar]');
  let ocupado = false;
  const aviso = (txt, tipo) => { st.hidden = false; st.className = 'sol-aviso' + (tipo ? ' ' + tipo : ''); st.innerHTML = txt; };
  dlg.oncancel = ev => { if (ocupado) ev.preventDefault(); };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-em-fechar]').onclick = () => { if (!ocupado) dlg.close(); };
  dlg.querySelector('[data-em-ver]').onclick = () => { if (ocupado) return; dlg.close(); RE_EMAIL = null; RE_ENVIO = null; reAbrirPrevia(u.bruto || u.html, u.nomeArq, u.titulo, u.opcoes || {}); };
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (ocupado) return;
    const lista = t => String(t || '').split(/[\s,;]+/).filter(Boolean);
    const ruim = [...lista(f.para.value), ...lista(f.cc.value)].filter(e => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (!lista(f.para.value).length) return aviso('Informe ao menos um e-mail de destino.', 'erro');
    if (ruim.length) return aviso('E-mail inválido: ' + esc(ruim.slice(0, 3).join(', ')) + '. Confira os endereços.', 'erro');
    if (lista(f.para.value).length > 10 || lista(f.cc.value).length > 10) return aviso('No máximo 10 destinatários e 10 cópias.', 'erro');
    ocupado = true; btn.disabled = true;
    try {
      aviso('Gerando o PDF…');
      const { blob } = await relPdfGerar(u.html, u.nomeArq, u.titulo, (n, t) => aviso(`Gerando o PDF… página ${n} de ${t}`), { blob: true });
      if (!(blob instanceof Blob) || blob.size < 100) throw new Error('Não foi possível gerar o PDF do relatório.');
      if (blob.size > 14 * 1024 * 1024) throw new Error('O PDF passou de 14 MB. Escolha menos seções ou um período menor.');
      aviso('Enviando o e-mail…');
      const fd = new FormData();
      fd.set('modulo', u.modulo || ''); fd.set('titulo', u.titulo || 'Relatório'); fd.set('arquivo', u.nomeArq || u.titulo || 'relatorio');
      fd.set('para', f.para.value); fd.set('cc', f.cc.value); fd.set('copia', f.copia.checked ? '1' : '');
      fd.set('assunto', f.assunto.value); fd.set('mensagem', f.mensagem.value);
      fd.set('pdf', blob, String(u.nomeArq || 'relatorio').replace(/\.(html?|png|pdf)$/i, '') + '.pdf');
      const r = await fetch('relatorio_email.php', { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Falha ao enviar o e-mail (' + r.status + ').');
      reEmailLembrar(chave, { para: f.para.value, cc: f.cc.value, copia: f.copia.checked });
      aviso(`✔ E-mail enviado para ${esc(j.enviados.join(', '))}${j.cc && j.cc.length ? ' · cópia: ' + esc(j.cc.join(', ')) : ''}${j.falhas && j.falhas.length ? ` · <b>não aceito:</b> ${esc(j.falhas.join(', '))}` : ''}${j.responder ? `<br>Respostas vão para ${esc(j.responder)}.` : '<br><b>Atenção:</b> seu usuário não tem e-mail cadastrado; as respostas vão para a caixa de envio.'}`, 'ok');
      toast('Relatório enviado por e-mail.');
      btn.hidden = true;
    } catch (e) { aviso(esc(e.message || String(e)), 'erro'); }
    finally { ocupado = false; btn.disabled = false; }
  });
  dlg.showModal();
  (f.para.value ? f.assunto : f.para).focus();
}
function reRedmineCancelarPendente() { RE_ENVIO = null; }   // usado pela inspeção de frentes (quadro interno)
function reRRPreencher() { document.querySelectorAll('[data-rr-slot]').forEach(el => { if (!el.dataset.rrFeito) { el.innerHTML = reRedmineBotoes(el.dataset.rrSlot); el.dataset.rrFeito = '1'; } }); }
{ const t = setInterval(() => { if (typeof D !== 'undefined' && D && D.usuario) { clearInterval(t); reRRPreencher(); } }, 400); }
document.addEventListener('click', ev => {
  const t = ev.target;
  if (!t.closest) return;
  // clique de verdade no botão de relatório da aba = relatório para ver na tela (cancela um envio que ficou pendente)
  if (ev.isTrusted && t.closest('#btnRelEquip, #btnRelImp, #btnRelDP, [data-bm-imprimir], #btnRelLanc, #btnRelEmpresas, [data-rel-suprim], #qualRel, #qualRelGeral, [data-pl-doc]')) { RE_ENVIO = null; RE_EMAIL = null; }
  const e = t.closest('[data-rr-envio]'), o = t.closest('[data-rr-opcoes]');
  if (e) { ev.preventDefault(); reRedmineClique(e.dataset.rrEnvio); }
  else if (o) { ev.preventDefault(); reRedmineOpcoes(o.dataset.rrOpcoes); }
}, true);
// Todo relatório baixado sai em PDF (pdf_relatorio.js): gera a partir do mesmo documento da visualização
async function reBaixarPdf(btn) {
  const u = reUltimo, rot = btn ? btn.textContent : '';
  if (btn) { if (btn.disabled) return; btn.disabled = true; }
  try {
    await relPdfGerar(u.html, u.nomeArq, u.titulo || 'Relatório', (n, t) => { if (btn) btn.textContent = `Gerando PDF… ${n}/${t}`; });
    toast('PDF baixado.');
  } catch (e) { console.error(e); toast('Não foi possível gerar o PDF: ' + (e.message || e), true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = rot; } }
}
// Antes de montar, a pessoa escolhe o que entra no relatório (seções e mapa de montagem); a escolha fica lembrada no navegador.
function reOpcPadrao() {
  let salvo = {};
  try { salvo = JSON.parse(localStorage.getItem('reSecoes') || '{}') || {}; } catch (e) { salvo = {}; }
  return { secoes: Object.fromEntries(RE_SECOES.map(([k]) => [k, salvo.secoes ? salvo.secoes[k] !== false : true])), mapa: salvo.mapa !== false };
}
const RE_ATALHOS = {
  tudo: null,
  soprod: ['prodperiodo'],
  producao: ['resumo', 'painelprod', 'prodperiodo', 'producao', 'semanas', 'atividades', 'planos', 'previsto'],
  financeiro: ['resumo', 'bm', 'financeiro', 'equip'],
  pessoas: ['resumo', 'efetivo', 'suprimentos', 'impactos'],
};
function reFiltroAbrir(ini, fim) {
  document.getElementById('dlgRelEmp')?.remove();
  const f = reOpcPadrao(), dlg = document.createElement('dialog');
  dlg.id = 'dlgRelEmp'; dlg.className = 'rs-dialog';
  const geral = !painelEmpFiltro;
  dlg.innerHTML = `<form method="dialog"><div class="bloco-cab"><h2>${geral ? 'Relatório geral' : 'Relatório · ' + esc(painelEmpFiltro)} — o que entra</h2></div>
    <div class="rs-filtro">
      <p class="nota" style="margin:0 0 8px">Período de ${fdA(ini)} a ${fdA(fim)}. Marque o que quer ver; a numeração acompanha as seções escolhidas.</p>
      <fieldset><legend>Atalhos</legend>
        <button type="button" class="btn" data-re-atalho="soprod">Só produção do período</button>
        <button type="button" class="btn" data-re-atalho="tudo">Relatório completo</button>
        <button type="button" class="btn" data-re-atalho="producao">Produção e metas</button>
        <button type="button" class="btn" data-re-atalho="financeiro">Financeiro e custos</button>
        <button type="button" class="btn" data-re-atalho="pessoas">Pessoal, suprimentos e impactos</button>
        <button type="button" class="btn" data-re-atalho="nenhuma">Limpar</button></fieldset>
      <fieldset><legend>Seções do relatório</legend><div class="rs-grade">${RE_SECOES.map(([k, t]) => `<label><input type="checkbox" data-re-sec="${k}" ${f.secoes[k] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
        <div class="rs-sub"><label><input type="checkbox" data-re-mapa ${f.mapa ? 'checked' : ''}> Mapas de montagem pintados (dentro do resumo de produção)</label></div></fieldset>
    </div>
    <div class="acoes"><span class="espaco"></span><button type="button" class="btn" data-re-cancelar>Cancelar</button><button type="submit" class="btn primario">Visualizar relatório</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', e => {
    if (e.target.closest('[data-re-cancelar]')) return dlg.close();
    const at = e.target.closest('[data-re-atalho]');
    if (at) {
      const k = at.dataset.reAtalho, lista = RE_ATALHOS[k];
      dlg.querySelectorAll('[data-re-sec]').forEach(c => { c.checked = k === 'nenhuma' ? false : !lista || lista.includes(c.dataset.reSec); });
      dlg.querySelector('[data-re-mapa]').checked = k === 'tudo' || k === 'producao';
    }
  });
  dlg.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const opc = { secoes: {}, mapa: dlg.querySelector('[data-re-mapa]').checked };
    dlg.querySelectorAll('[data-re-sec]').forEach(c => { opc.secoes[c.dataset.reSec] = c.checked; });
    if (!Object.values(opc.secoes).some(Boolean)) { toast('Marque ao menos uma seção.', true); return; }
    try { localStorage.setItem('reSecoes', JSON.stringify(opc)); } catch (err) { /* sem armazenamento */ }
    dlg.close();
    reGerarComOpc(ini, fim, opc);
  });
  dlg.showModal();
}
function reGerar() {
  const ini = document.getElementById('reBarIni').value, fim = document.getElementById('reBarFim').value;
  if (!ehISO(ini) || !ehISO(fim) || fim < ini) { toast('Informe um período válido ao lado do botão.', true); return; }
  reFiltroAbrir(ini, fim);
}
async function reGerarComOpc(ini, fim, opc) {
  const btn = document.getElementById('btnRelEmpresas');
  const emps = painelEmpFiltro ? [painelEmpFiltro] : (M.empresas || []).map(e => e.nome).filter(Boolean);
  const rot = btn.textContent; btn.disabled = true; btn.textContent = 'Montando…';
  try {
    const html = await reHtml(ini, fim, emps, !painelEmpFiltro, opc);
    reAbrirPrevia(html, `relatorio-${painelEmpFiltro ? painelEmpFiltro.replace(/\s+/g, '-') : 'geral'}-${ini}_a_${fim}.html`,
      `${painelEmpFiltro || 'Geral — todas as empresas'} · ${fdA(ini)} a ${fdA(fim)}`);
  } catch (e) { console.error(e); toast('Não foi possível gerar: ' + (e.message || e), true); }
  finally { btn.disabled = false; btn.textContent = rot; }
}
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest && t.closest('#btnRelEmpresas')) return reGerar();
  if (t.closest && t.closest('[data-re-baixar]') && reUltimo) { if (reUltimo.baixar) { reUltimo.baixar(); return; } return reBaixarPdf(t.closest('[data-re-baixar]')); }
  if (t.closest && t.closest('[data-re-redmine]') && reUltimo) return reRedmineEnviar(t.closest('[data-re-redmine]'));
  if (t.closest && t.closest('[data-re-email]') && reUltimo) return reEmailAbrir(reUltimo);
  if (t.closest && t.closest('[data-re-imprimir]')) { const f = document.querySelector('#reDlgPrevia iframe'); return f && f.contentWindow && f.contentWindow.print(); }
  if (t.closest && t.closest('#reDlgPrevia [data-re-fechar]')) return document.getElementById('reDlgPrevia')?.close();
});
