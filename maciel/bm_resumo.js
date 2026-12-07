'use strict';
// ------------------------------------------------------------------------------------------------
// FINANCEIRO › MEDIÇÃO (BM) — resumo do período (gasto × ganho produtivo) e painel de projeção
// (próxima semana ou próximo plano 5W2H ativo da empresa). Usado por renderBMBoletim (app.js).
// Depende de app.js, planos.js, projecao.js e rel_empresa.js (reHistoricoEquip, reAbastecimento).
// ------------------------------------------------------------------------------------------------

let bmProjModo = 'semana';   // 'semana' | 'plano'
const BM_R = 'RÓTULA';

const bmPrimeiraData = emp => {
  const e = empresa(emp), ds = Object.keys(e?.registros || {});
  bmTab('bm_apontamentos').forEach(x => { if (x.empresa === emp && x.data) ds.push(x.data); });
  return ds.sort()[0] || ref;
};

// ---------------------------------------------------------------- BM impresso: uso de equipamento + combustível POR MÁQUINA da empresa
// Mesma regra do desconto do BM (bmDeducoes): equipamento locado por mês já é descontado como locação (o uso lançado dele não soma custo de novo);
// abastecimento da SANY não entra na medição. As linhas dessas regras aparecem marcadas e não somam no total descontado.
// Plataforma elevatória (PTA, tesoura, lança): pelo tipo do cadastro ou pelo nome da máquina
function bmEhPlataforma(nome) {
  const q = (bmTab('equipamentos') || []).find(e => ganNorm(e.equipamento) === ganNorm(nome));
  const t = ganNorm((q?.tipo || '') + ' ' + nome);
  return /PLATAFORMA|\bPTA\b|SKYJACK|GENIE|\bJLG\b|TESOURA|ELEVATORIA|MANITOU|HAULOTTE/.test(t);
}
// Máquinas do período da empresa, com o mesmo critério do desconto do BM (locação mensal × meses; uso lançado do locado e abastecimento da SANY não somam de novo)
// Janela dos descontos do BM: só o mês de referência (p.dIni a p.dFim, bmJanelasDescontos em app.js); BM fechado na regra antiga = início a corte.
function bmJanelaDesc(emp, p) {
  const i0 = p.dIni || p.ini, ini = i0 === '0000-01-01' ? bmPrimeiraData(emp) : i0, fim = p.dFim || p.fim;
  return { ini, fim, vazio: !!p.dVazio };
}
function bmEquipMaquinas(emp, p, dd) {
  const J = bmJanelaDesc(emp, p), ini = J.ini, fim = J.fim;
  const dados = J.vazio ? { linhas: [], equipamentos: [] } : relEquipDados(emp, ini, fim, 'todos');
  const locados = new Set((typeof bmEquipamentosLocados === 'function' ? bmEquipamentosLocados(emp) : (dd.eqMensList || [])).map(e => ganNorm(e.equipamento)));
  const meses = dd.mesesLoc != null ? dd.mesesLoc : bmMesesCobrados(p.ini, p.fim);
  const maq = new Map();
  const pega = (nome, resp) => { if (!maq.has(nome)) maq.set(nome, { nome, resp: resp || '—', cobranca: '', valorCad: 0, linhas: [], dias: new Set(), diasCusto: new Set(), custo: 0, litros: 0, comb: 0, mensal: 0, mesesMensal: 0, valorMes: 0 }); const m = maq.get(nome); if (resp && m.resp === '—') m.resp = resp; return m; };
  dados.linhas.forEach(l => {
    const m = pega(l.equipamento, l.resp);
    const eAbast = ganNorm(l.uso).includes('ABASTECIMENTO') || l.litros > 0 || l.comb > 0;
    const locado = locados.has(ganNorm(l.equipamento)) && l.custo > 0;
    const semComb = ganNorm(l.equipamento).includes('SANY') && eAbast && (l.litros > 0 || l.comb > 0);
    const c = locado ? 0 : l.custo, lt = semComb ? 0 : l.litros, cb = semComb ? 0 : l.comb;
    const nota = [locado ? 'coberto pela locação mensal' : '', semComb ? 'abastecimento não entra na medição' : '', l.rateio || ''].filter(Boolean).join(' · ');
    m.linhas.push({ ...l, c, lt, cb, nota });
    m.custo += c; m.litros += lt; m.comb += cb; if (l.data) { m.dias.add(l.data); if (c > 0) m.diasCusto.add(l.data); }
  });
  const mensais = (dd.eqMensList || []).length ? dd.eqMensList : (p.fechado && meses > 0 && typeof bmEquipamentosLocados === 'function' ? bmEquipamentosLocados(emp) : []);
  mensais.forEach(e => { const m = pega(e.equipamento, e.responsavel || emp); m.cobranca = 'MENSAL'; m.mensal = (e.valor || 0) * meses; m.mesesMensal = meses; m.valorMes = e.valor || 0; });
  (bmTab('equipamentos') || []).forEach(e => { const m = maq.get(e.equipamento); if (!m) return; if (!m.cobranca) m.cobranca = e.cobranca || ''; if (!m.valorCad) m.valorCad = Number(e.valor) || 0; });
  maq.forEach(m => { m.plataforma = bmEhPlataforma(m.nome); m.equipTot = m.custo + m.mensal; m.total = m.custo + m.comb + m.mensal; });
  const lista = [...maq.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  return { lista, meses, gEq: soma0(lista, m => m.equipTot), gLt: soma0(lista, m => m.litros), gCb: soma0(lista, m => m.comb), gTot: soma0(lista, m => m.total) };
}
// Valor do equipamento no período, pela forma de cobrança do cadastro (mensal × meses, diária × dias de uso, hora × horas)
function bmValorEquipTxt(m) {
  const cob = ganNorm(m.cobranca || '');
  if (m.mensal) return { txt: `${rs2(m.valorMes)} por mês × ${m.mesesMensal} mês(es)`, v: m.mensal };
  const dias = m.diasCusto.size, horas = soma0(m.linhas.filter(l => l.c > 0), l => Number(l.qtd) || 0);
  const bate = q => Math.abs(m.valorCad * q - m.custo) < 1;   // o lançado confere com o cadastro: mostra a conta; senão diz que vale o lançado
  if (m.valorCad && cob.includes('DIARIA')) return { txt: bate(dias) ? `${rs2(m.valorCad)} por dia × ${dias} dia(s) de uso no período` : `diária do cadastro ${rs2(m.valorCad)} · ${dias} dia(s) com uso · vale o custo lançado em cada uso`, v: m.custo };
  if (m.valorCad && cob.includes('HORA')) return { txt: bate(horas) ? `${rs2(m.valorCad)} por hora × ${nf(horas, 1)} h no período` : `hora do cadastro ${rs2(m.valorCad)} · ${nf(horas, 1)} h · vale o custo lançado em cada uso`, v: m.custo };
  if (m.valorCad) return { txt: `${rs2(m.valorCad)} (${esc(m.cobranca || 'cobrança não informada')})`, v: m.custo };
  return { txt: 'sem valor no cadastro de Equipamentos — vale o custo lançado no uso', v: m.custo };
}
// Descontos e valor a faturar: uma linha por máquina (equipamento + abastecimento dela), plataformas identificadas, e o total no fim.
// O total bate com o desconto do boletim (dd); em BM fechado (valores congelados) a diferença para o uso lançado hoje vira uma linha de ajuste.
function bmDescontoEquipLinhas(emp, p, dd) {
  const E = bmEquipMaquinas(emp, p, dd), totalBm = Math.round((dd.equip + dd.comb) * 100) / 100;
  if (!(totalBm > 0)) return p.fechado && E.gTot > 0 ? '<tr><td colspan="2" class="sub">Equipamentos e abastecimento: nenhum desconto congelado no fechamento deste BM.</td></tr>' : '';
  // linha principal em negrito com o total; os custos de cada equipamento vêm logo abaixo como sublinhas
  let h = `<tr class="bm-desc-tot"><td><b>(−) Total de equipamentos e abastecimento</b> <span class="sub">equipamentos ${rs2(dd.equip)} + abastecimento ${rs2(dd.comb)}${dd.litros ? ' (' + nf(dd.litros, 1) + ' L)' : ''}${p.fechado ? ' · detalhe pelos lançamentos e cadastro atuais; total do fechamento preservado' : ''}</span></td><td class="n"><b>${rs(-totalBm)}</b></td></tr>`;
  E.lista.filter(m => m.total > 0).forEach(m => {
    const partes = [];
    if (m.mensal) partes.push(`locação mensal ${m.mesesMensal}× ${rs2(m.valorMes)}`);
    else if (m.custo > 0) partes.push(`${m.diasCusto.size} dia(s) de uso${m.valorCad && ganNorm(m.cobranca).includes('DIARIA') && Math.abs(m.valorCad * m.diasCusto.size - m.custo) < 1 ? ' × ' + rs2(m.valorCad) + '/dia' : ''} = ${rs2(m.custo)}`);
    if (m.comb > 0) partes.push(`abastecimento ${rs2(m.comb)} (${nf(m.litros, 1)} L)`);
    h += `<tr class="bm-subl"><td>${m.plataforma ? 'Plataforma ' : ''}${esc(m.nome)} <span class="sub">— ${partes.join(' + ')}</span></td><td class="n">${rs(-m.total)}</td></tr>`;
  });
  const dif = Math.round((totalBm - E.gTot) * 100) / 100;
  if (Math.abs(dif) >= 0.01) h += `<tr class="bm-subl"><td>Ajuste ${p.fechado ? 'do fechamento do BM (valores congelados × lançamentos e cadastro atuais)' : 'de arredondamento'}</td><td class="n">${rs(-dif)}</td></tr>`;
  return h;
}

function bmEquipDetalheHtml(emp, p, dd) {
  const E = bmEquipMaquinas(emp, p, dd), lista = E.lista, metodo2 = true;   // detalhe por máquina sempre com o valor do equipamento e o total geral
  if (!lista.length) return `<h2>Equipamentos e combustível do período — ${esc(emp)}</h2><p class="nota">Nenhum uso de equipamento nem abastecimento lançado para ${esc(emp)} neste período.</p>`;
  const resumo = lista.map(m => `<tr><td><b>${esc(m.nome)}</b>${m.plataforma ? ' <span class="sub">plataforma</span>' : ''}</td><td>${esc(m.resp)}</td><td>${esc(m.cobranca || '—')}</td><td class="n">${m.dias.size || (m.mensal ? '—' : 0)}</td><td class="n">${rs2(m.equipTot)}</td><td class="n">${nf(m.litros, 1)}</td><td class="n">${rs2(m.comb)}</td><td class="n"><b>${rs2(m.total)}</b></td></tr>`).join('');
  const detalhe = lista.map(m => {
    const linhas = m.linhas.slice().sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const cab = `<tr class="grupo"><td colspan="9"><b>${esc(m.nome)}</b>${m.plataforma ? ' (plataforma)' : ''} · responsável ${esc(m.resp)}${m.cobranca ? ' · cobrança ' + esc(m.cobranca) : ''}</td></tr>`;
    const ve = bmValorEquipTxt(m);
    const valorMes = metodo2 ? `<tr class="bm-valmes"><td colspan="4"><b>Valor do equipamento no período</b> <span class="sub">${ve.txt}</span></td><td class="n"><b>${rs2(m.equipTot)}</b></td><td class="n">—</td><td class="n">—</td><td class="n"><b>${rs2(m.equipTot)}</b></td><td class="sub">${m.mensal ? 'valor mensal do cadastro' : m.valorCad ? 'valor do cadastro' : ''}</td></tr>` : '';
    const mens = !metodo2 && m.mensal ? `<tr><td colspan="4">Locação mensal <span class="nota">${m.mesesMensal}× ${rs2(m.valorMes)}</span></td><td class="n">${rs2(m.mensal)}</td><td class="n">—</td><td class="n">—</td><td class="n"><b>${rs2(m.mensal)}</b></td><td></td></tr>` : '';
    const rows = linhas.map(l => `<tr><td>${fdA(l.data)}</td><td>${esc(l.uso || '—')}</td><td>${esc(l.operTxt || '—')}</td><td class="n">${l.qtd ? nf(l.qtd, 1) : '—'}</td><td class="n">${rs2(l.c)}</td><td class="n">${l.lt ? nf(l.lt, 1) : '—'}</td><td class="n">${rs2(l.cb)}</td><td class="n"><b>${rs2(l.c + l.cb)}</b></td><td class="sub">${esc(l.nota)}</td></tr>`).join('');
    const sub = `<tr class="linha-total"><td colspan="4"><b>Total ${esc(m.nome)}</b>${metodo2 ? ' <span class="sub">equipamento + combustível</span>' : ''}</td><td class="n"><b>${rs2(m.equipTot)}</b></td><td class="n"><b>${nf(m.litros, 1)}</b></td><td class="n"><b>${rs2(m.comb)}</b></td><td class="n"><b>${rs2(m.total)}</b></td><td></td></tr>`;
    return cab + valorMes + mens + rows + sub;
  }).join('');
  const rodape = metodo2 ? `<tfoot><tr><th colspan="4">TOTAL GERAL — ${lista.length} máquina(s) · equipamentos + combustível da ${esc(emp)}</th><th class="n">${rs2(E.gEq)}</th><th class="n">${nf(E.gLt, 1)}</th><th class="n">${rs2(E.gCb)}</th><th class="n">${rs2(E.gTot)}</th><th></th></tr></tfoot>` : '';
  const dif = Math.abs(E.gTot - (dd.equip + dd.comb)) > 1
    ? `<p class="nota">${p.fechado ? 'BM fechado: o desconto do boletim usa os valores congelados no fechamento (' + rs2(dd.equip + dd.comb) + '); esta tabela mostra o uso lançado hoje no período.' : 'Atenção: o total listado difere do desconto do boletim (' + rs2(dd.equip + dd.comb) + ').'}</p>` : '';
  return `<h2>Equipamentos e combustível do período — ${esc(emp)}</h2>
    <p class="nota">Uso de equipamento e combustível por máquina, lançados para ${esc(emp)} — ${esc(typeof bmJanelaTxt === 'function' && p.dIni ? bmJanelaTxt(p) : (p.ini === '0000-01-01' ? 'início da obra' : fdA(p.ini)) + ' a ' + fdA(p.fim))}. Só o mês de referência entra nos descontos (a produção pode passar do mês). Locação mensal entra como desconto do mês; uso lançado do equipamento locado e abastecimento da SANY não somam de novo.</p>
    <table><thead><tr><th>Máquina / equipamento</th><th>Responsável</th><th>Cobrança</th><th class="n">Dias de uso</th><th class="n">Equipamento (R$)</th><th class="n">Litros</th><th class="n">Combustível (R$)</th><th class="n">Total descontado (R$)</th></tr></thead><tbody>${resumo}</tbody>
      <tfoot><tr><th colspan="4">Total de equipamentos + combustível</th><th class="n">${rs2(E.gEq)}</th><th class="n">${nf(E.gLt, 1)}</th><th class="n">${rs2(E.gCb)}</th><th class="n">${rs2(E.gTot)}</th></tr></tfoot></table>${dif}
    <h2>Detalhe por máquina — ${esc(emp)}</h2>
    <table><thead><tr><th>Data</th><th>Uso</th><th>Operador / abastecido por</th><th class="n">Qtd</th><th class="n">Equipamento (R$)</th><th class="n">Litros</th><th class="n">Combustível (R$)</th><th class="n">Total (R$)</th><th>Observação</th></tr></thead><tbody>${detalhe}</tbody>${rodape}</table>`;
}

// ---------------------------------------------------------------- resumo do período: o que foi gasto e o ganho produtivo
function bmResumoPeriodoHtml(emp, p, r, tot, cc) {
  const dd = r.ded, ini = p.ini === '0000-01-01' ? bmPrimeiraData(emp) : p.ini, fim = p.fim, J = bmJanelaDesc(emp, p);
  const ganho = Math.round((tot.per || 0) * 100) / 100, equip = dd.equip, comb = dd.comb, gasto = equip + comb, resultado = ganho - gasto;
  const du = Math.max(1, contarDiasUteis(add(ini, -1), fim));
  const pctGasto = ganho >= 0.01 ? gasto / ganho * 100 : null;
  const card = (rot, val, sub, cls) => `<div class="tile" style="--c:${cls}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const dados = J.vazio ? { linhas: [], equipamentos: [] } : relEquipDados(emp, J.ini, J.fim, 'todos');   // gasto = mês de referência dos descontos
  const locados = new Set((typeof bmEquipamentosLocados === 'function' ? bmEquipamentosLocados(emp) : (dd.eqMensList || [])).map(e => ganNorm(e.equipamento)));
  const eqs = dados.equipamentos.filter(q => q.emps.has(emp)).map(q => locados.has(ganNorm(q.equipamento)) ? { ...q, custo: 0 } : q);   // a locação mensal (linha abaixo) já cobre o equipamento
  const linhasEq = eqs.map(q => `<tr><td>${esc(q.equipamento)}</td><td>${esc(q.resp)}</td><td class="n">${q.dias.size}</td><td class="n">${rs(q.custo)}</td><td class="n">${nf(q.litros, 0)}</td><td class="n">${rs(q.comb)}</td><td class="n"><b>${rs(q.custo + q.comb)}</b></td></tr>`);
  (dd.eqMensList || []).forEach(e => linhasEq.push(`<tr><td>${esc(e.equipamento)} <span class="nota">locação mensal</span></td><td>${esc(e.responsavel || '')}</td><td class="n">—</td><td class="n">${rs(e.valor * (dd.mesesLoc != null ? dd.mesesLoc : 1))}</td><td class="n">—</td><td class="n">—</td><td class="n"><b>${rs(e.valor * (dd.mesesLoc != null ? dd.mesesLoc : 1))}</b></td></tr>`));
  const linhasIt = r.itens.filter(it => Math.abs(it.pctPer) > 1e-9).map(it => `<tr><td><b>${esc(it.item)}</b> ${esc(cap(it.desc || ''))}</td><td class="n">${nf(it.pctPer * 100, 1)}%</td><td class="n"><b>${rs(it.pctPer * it.valor[BM_R])}</b></td><td class="n">${nf(it.pct * 100, 1)}%</td></tr>`);
  return `<div class="bloco" id="bmResumoPer"><div class="bloco-cab"><h2>Resumo do período — gasto × ganho produtivo</h2><span class="nota">BM${p.n} · ${fdA(ini)} a ${fdA(fim)} · ${du} dias úteis${p.fechado ? ' · valores congelados no fechamento' : ''}</span></div>
    <div class="tiles">
      ${card('Ganho produtivo', rs(ganho), `medição do período · ${nf(tot.pctPer * 100, 1)}% do contrato · ${rs(ganho / du)} por dia útil`, 'var(--verde)')}
      ${card('Gasto no período', rs(gasto), `equipamentos ${rs(equip)} + combustível ${rs(comb)} (${nf(dd.litros, 0)} L) · ${esc(typeof bmJanelaTxt === 'function' && p.dIni ? bmJanelaTxt(p) : '')}`, 'var(--vermelho)')}
      ${card('Resultado do período', rs(resultado), 'ganho produtivo − gasto com equipamentos e combustível', resultado < 0 ? 'var(--vermelho)' : 'var(--acento)')}
      ${card('Gasto por R$ ganho', pctGasto == null ? '—' : nf(pctGasto, 1) + '%', pctGasto == null ? 'sem medição no período' : `a cada R$ 100,00 medidos, ${rs2(pctGasto)} foram para equipamento e combustível`, 'var(--fg3)')}
      ${card('Valor a faturar', rs(r.faturar[BM_R]), `medição − descontos (${rs(dd.total[BM_R])})`, 'var(--fg)')}
      ${(() => { const tr = typeof bmTransfTotal === 'function' ? bmTransfTotal(emp) : 0, sd = Math.max(0, tot.contrato - tot.acum - tr); return card('Saldo a medir', rs(sd), `contrato ${rs(tot.contrato)} − medido acumulado ${rs(tot.acum)}${tr ? ' − transferido ' + rs(tr) : ''} · ${nf(tot.contrato ? sd / tot.contrato * 100 : 0, 1)}% do contrato`, 'var(--acento)'); })()}
    </div>
    <div class="grade-2"><div><h3>Onde foi gasto</h3><div class="tabela-rolagem"><table><thead><tr><th>Equipamento</th><th>Responsável</th><th class="n">Dias</th><th class="n">Equip.</th><th class="n">Litros</th><th class="n">Combustível</th><th class="n">Total</th></tr></thead><tbody>${linhasEq.join('') || '<tr><td colspan="7" class="vazio">Sem uso de equipamento no período.</td></tr>'}</tbody></table></div></div>
      <div><h3>De onde veio o ganho</h3><div class="tabela-rolagem"><table><thead><tr><th>Item do catálogo</th><th class="n">Avanço no período</th><th class="n">Medido no período</th><th class="n">Acumulado</th></tr></thead><tbody>${linhasIt.join('') || '<tr><td colspan="4" class="vazio">Sem avanço medido no período.</td></tr>'}</tbody></table></div></div></div>
    ${p.fechado ? '<p class="nota">BM fechado: equipamento e combustível vêm do fechamento; a tabela “Onde foi gasto” mostra o uso lançado no período.</p>' : ''}
    ${bmProjecaoPainelHtml(emp)}</div>`;
}

// ---------------------------------------------------------------- projeção: próxima semana ou próximo plano ativo
function bmJanelaProj(emp, modo) {
  if (modo === 'plano') {
    const planos = pjPlanosAtivos().filter(pl => pl.fim > plBase()).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
    for (const pl of planos) {
      const pc = plPlanoCombinado([pl], emp);
      if (pc) return { modo: 'plano', plano: pl, pc, ini: maxD(add(plBase(), 1), pl.inicio), fim: pl.fim, rot: `Plano “${pl.nome}”` };
    }
    return null;
  }
  const seg = add(segunda(plBase()), 7);
  return { modo: 'semana', ini: seg, fim: add(seg, 4), rot: 'Próxima semana' };
}
// Ganho projetado: no plano, o que o plano ativo faz no ritmo atual (pjCalc); na semana, o ritmo dos últimos 14 dias de cada atividade do catálogo
function bmProjGanho(emp, j) {
  const base = plBase(), duJan = Math.max(0, contarDiasUteis(add(j.ini, -1), j.fim));
  if (j.modo === 'plano') {
    const r = pjCalc(j.pc, pjDaEmpresa(plCalc(j.pc), emp, j.pc), 1, BM_R);
    let proj = 0, plan = 0, unidades = 0;
    const linhas = r.itens.map(i => {
      let a = 0, b = 0;
      i.proj.forEach((v, d) => { if (d >= j.ini && d <= j.fim) { a += v * i.p; if (RE_RELAC_EQUIP.test(ganNorm(i.x.it.atividade))) unidades += v; } });
      i.plan.forEach((v, d) => { if (d >= j.ini && d <= j.fim) b += v * i.p; });
      proj += a; plan += b;
      return { nome: i.x.it.atividade, proj: a, plan: b };
    });
    return { proj, plan, linhas, duJan, unidades, origem: 'ritmo atual dos planos 5W2H (média dos últimos 5 dias úteis) × preço do BM' };
  }
  const a0 = add(base, -14), atual = bmItens(emp, base), ant = new Map(bmItens(emp, a0).flatMap(it => it.ats.map(x => [x.a.codigo, x.real]))), duHist = Math.max(1, contarDiasUteis(a0, base));
  let proj = 0;
  const linhas = [];
  atual.forEach(it => {
    let v = 0;
    it.ats.forEach(x => {
      const taxa = Math.max(0, x.real - (ant.get(x.a.codigo) || 0)) / duHist, saldo = Math.max(0, (x.a.qtd || 0) - x.real);
      const q = Math.min(saldo, taxa * duJan), tot = bmPrecoAtividade(it, x.a, BM_R).total;
      v += x.a.qtd ? q / x.a.qtd * tot : 0;
    });
    if (v > 0) { linhas.push({ nome: `${it.item} · ${cap(it.desc || '')}`, proj: v }); proj += v; }
  });
  return { proj, plan: null, linhas, duJan, origem: 'ritmo dos últimos 14 dias de cada atividade do catálogo, limitado ao saldo' };
}
function bmProjCusto(emp, duJan, unidades) {
  const base = plBase(), h = reHistoricoEquip(emp, base, null), ab = reAbastecimento(emp, base, 4);
  // no plano, o equipamento acompanha o que será produzido (R$ por unidade dos últimos BMs); na semana, o custo por dia útil
  const porUn = unidades > 0 && h.porUn != null;
  return { equip: porUn ? h.porUn * unidades : h.diaEquip != null ? h.diaEquip * duJan : null, base: porUn ? 'unidade' : 'dia', porUn: h.porUn, unidades,
    comb: ab.sem ? null : ab.custoSemana * duJan / 5, diaEquip: h.diaEquip, ab, bms: h.bms };
}
function bmProjecaoPainelHtml(emp) {
  const botoes = `<div class="seg" id="bmProjModo"><button data-bm-proj="semana" class="${bmProjModo === 'semana' ? 'ativa' : ''}">Próxima semana</button><button data-bm-proj="plano" class="${bmProjModo === 'plano' ? 'ativa' : ''}">Próximo plano ativo</button></div>`;
  let j = bmJanelaProj(emp, bmProjModo), aviso = '';
  if (!j) { aviso = `<p class="nota">Nenhum plano 5W2H ativo da empresa a partir de ${fdA(plBase())}: mostrando a próxima semana.</p>`; j = bmJanelaProj(emp, 'semana'); }
  let g, c, erro = '';
  try { g = bmProjGanho(emp, j); c = bmProjCusto(emp, g.duJan, g.unidades); } catch (e) { console.error(e); erro = e.message || String(e); }
  if (erro) return `<div class="bloco-cab"><h2>Projeção</h2>${botoes}</div><p class="aviso">Não foi possível calcular a projeção: ${esc(erro)}</p>`;
  const gasto = (c.equip || 0) + (c.comb || 0), resultado = g.proj - gasto;
  const card = (rot, val, sub, cor) => `<div class="tile" style="--c:${cor}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const linhas = g.linhas.filter(l => l.proj > 0 || l.plan > 0).sort((a, b) => b.proj - a.proj).map(l => `<tr><td>${esc(l.nome)}</td>${g.plan != null ? `<td class="n">${rs(l.plan)}</td>` : ''}<td class="n"><b>${rs(l.proj)}</b></td></tr>`);
  return `<div class="bloco-cab" style="margin-top:14px"><h2>Projeção — ${esc(j.rot)}</h2>${botoes}</div>${aviso}
    <p class="nota">${fdA(j.ini)} a ${fdA(j.fim)} · ${g.duJan} dia(s) útil(eis)${j.modo === 'plano' ? ` · plano de ${fdA(j.plano.inicio)} a ${fdA(j.plano.fim)}` : ''}. Ganho: ${esc(g.origem)}.</p>
    <div class="tiles">
      ${card('Ganho projetado', rs(g.proj), g.plan != null ? `planejado no período: ${rs(g.plan)} (${g.plan ? nf(g.proj / g.plan * 100, 0) : '—'}% do planejado)` : 'no ritmo atual', 'var(--verde)')}
      ${card('Gasto projetado', rs(gasto), `equipamentos ${c.equip != null ? rs(c.equip) : '—'} + combustível ${c.comb != null ? rs(c.comb) : '—'}`, 'var(--vermelho)')}
      ${card('Resultado projetado', rs(resultado), 'ganho projetado − gasto projetado', resultado < 0 ? 'var(--vermelho)' : 'var(--acento)')}
      ${card('Gasto por R$ ganho', g.proj >= 0.01 ? nf(gasto / g.proj * 100, 1) + '%' : '—', g.proj >= 0.01 ? 'projetado' : 'sem ganho projetado (sem produção recente)', 'var(--fg3)')}
    </div>
    <div class="tabela-rolagem"><table><thead><tr><th>Atividade / item</th>${g.plan != null ? '<th class="n">Planejado (R$)</th>' : ''}<th class="n">Ganho projetado (R$)</th></tr></thead><tbody>${linhas.join('') || `<tr><td colspan="${g.plan != null ? 3 : 2}" class="vazio">Sem produção projetada (nenhuma atividade com ritmo recente).</td></tr>`}</tbody></table></div>
    <p class="nota">Custos: equipamentos = ${c.base === 'unidade' ? `R$ por unidade produzida nos últimos BMs = ${rs(c.porUn)} × ${nf(c.unidades, 1)} unid. projetadas nas atividades de içamento/montagem` : `R$ por dia útil dos últimos BMs (o mais recente pesa mais) = ${c.diaEquip != null ? rs(c.diaEquip) : '—'} × ${g.duJan} dia(s)`}; combustível = ${c.ab.sem ? 'sem registros de abastecimento' : `${rs(c.ab.custoSemana)}/semana (média inteligente dos últimos abastecimentos: ${nf(c.ab.litrosSemana, 0)} L/semana a R$ ${nf(c.ab.preco, 2)}/L)`}. É uma estimativa para decisão, não um lançamento.</p>`;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-bm-proj]');
  if (!b) return;
  bmProjModo = b.dataset.bmProj;
  if (typeof renderBM === 'function') renderBM();
});
