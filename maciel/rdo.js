'use strict';
// ------------------------------------------------------------------------------------------------
// RELATÓRIO DIÁRIO DE OBRA (RDO): fotos do dia com comentário, observações e dois relatórios.
//   RDO para o CLIENTE: produção por empresa e atividade (sem valores), efetivo, máquinas usadas (sem valores), remessas que chegaram (só o número) e fotos.
//   RDO para a GESTÃO: tudo isso + produzido e gasto em R$ (medição estimada, equipamentos e combustível) + impactos em aberto (só a informação).
// Nada de Suprimentos no RDO além do número da remessa que chegou no dia. Depende de app.js, rel_empresa.js, rel_lanc.js e template_doc.js.
// ------------------------------------------------------------------------------------------------

const RDO = { dia: '' };
const RDO_FOTO = 'rdo_foto.php';

function rdoDia() {
  if (!RDO.dia) { try { RDO.dia = sessionStorage.getItem('rdoDia') || ''; } catch { } }   // lembra o dia ao recarregar a página
  if (!RDO.dia || (M.datas.length && !M.datas.includes(RDO.dia))) {
    const h = hoje();
    RDO.dia = M.datas.includes(ref) ? ref : (M.datas.includes(h) ? h : (M.datas.filter(d => d <= h).pop() || M.datas[0] || h));
  }
  return RDO.dia;
}
function rdoIrParaDia(d) { RDO.dia = d; try { sessionStorage.setItem('rdoDia', d); } catch { } renderRdo(); }
const rdoFotos = d => (T.rdo_fotos || []).filter(f => f.data === d).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.linha - b.linha);
const rdoInfo = d => (T.rdo_dias || []).find(x => x.data === d) || null;
const rdoDiaTxt = d => `${diaSemanaLonga(d)}, ${fdA(d)}`;
function diaSemanaLonga(s) { return ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'][dow(s)] || ''; }
// RDO validado pelo administrador = travado (clima, observações, fotos e comentários). Só o administrador valida e retira a validação.
const rdoValidacao = d => (M.rdo_validados || {})[d] || null;
const rdoEhAdmin = () => !!(D && D.usuario && (D.usuario.perfil === 'admin' || D.usuario.admin_obra));
const rdoPodeEditar = (d = rdoDia()) => !document.body.classList.contains('somente-leitura') && !rdoValidacao(d);
const rdoTxtValidacao = v => `Validado por ${v.por || '—'} em ${fdA(String(v.em || '').slice(0, 10))} às ${String(v.em || '').slice(11, 16)}`;

// ---------------------------------------------------------------- dados do dia
// Mesmas fontes da grade de Lançamentos: coluna de controle OU apontamento da atividade.
// Não usa o aumento financeiro do BM: corte, transferência ou modo manual não apagam a produção do dia.
function rdoSerieAtividade(a, e) {
  const ds = new Map();
  const somar = (d, q) => { const n = Number(q); if (d && Number.isFinite(n)) ds.set(d, (ds.get(d) || 0) + n); };
  if (a.controle) {
    const col = colDe(e, a.controle);
    if (col) Object.entries(e.registros || {}).forEach(([d, r]) => somar(d, r.v?.[col]));
  } else {
    const espelho = bmApontEfetivos(a);
    if (espelho) espelho.forEach((q, d) => somar(d, q));
    else (T.bm_apontamentos || []).forEach(x => {
      if (x.empresa === a.empresa && x.codigo === a.codigo) somar(x.data, x.quantidade);
    });
  }
  return [...ds.entries()].sort((x, y) => x[0].localeCompare(y[0]));
}
function rdoProducao(ini, fim = ini) {
  const out = [];
  (M.empresas || []).forEach(e => {
    const itens = [];
    bmItens(e.nome, fim).forEach(it => {
      const ats = [];
      it.ats.forEach(({ a }) => {
        const ctl = a.controle ? colDe(e, a.controle) : null;
        const ds = rdoSerieAtividade(a, e).filter(([d]) => d <= fim);
        const bruto = soma0(ds.filter(([d]) => d >= ini), x => x[1]);
        const acumulado = soma0(ds, x => x[1]);
        const per = ctl ? bmQtdFinanceira(a, bruto) : bruto;
        if (!(per > 1e-9)) return;
        const real = ctl ? bmQtdFinanceira(a, acumulado) : acumulado;
        ats.push({ a, per, real, ra: real - per, pct: a.qtd ? Math.min(1, real / a.qtd) : 0,
          und: ctl ? bruto : null, undAc: ctl ? acumulado : null,
          dias: ds.filter(([d]) => d >= ini).map(([d, v]) => [d, ctl ? bmQtdFinanceira(a, v) : v]), preco: bmPrecoAtividade(it, a) });
      });
      if (!ats.length) return;
      itens.push({ it, ats, valor: soma0(ats, t => t.per * t.preco.unit) });
    });
    if (itens.length) out.push({ emp: e.nome, itens, medicao: soma0(itens, x => x.valor) });
  });
  return out;
}
// Cada empresa + atividade é uma linha, mesmo com o mesmo número de catálogo de outra empresa.
// Vários lançamentos da mesma atividade no período são somados sem aumentar a contagem de atividades.
function rdoProducaoSomada(dia, prod) {
  const atividades = new Map();
  prod.forEach(p => p.itens.forEach(x => x.ats.forEach(t => {
    if (!(t.per > 1e-9)) return;
    const k = JSON.stringify([p.emp, x.it.item, t.a.codigo || t.a.atividade, t.a.unidade || '']);
    const o = atividades.get(k) || { k, item: x.it.item, desc: x.it.desc, atividade: t.a.atividade,
      unidade: t.a.unidade || '', per: 0, real: t.real, qtd: Number(t.a.qtd) || 0, emps: [p.emp] };
    o.per += t.per; atividades.set(k, o);
  })));
  const porItem = new Map();
  atividades.forEach(o => { const g = porItem.get(o.item) || { item: o.item, desc: o.desc, ats: [] }; g.ats.push(o); porItem.set(o.item, g); });
  const itens = [...porItem.values()].sort((a, b) => String(a.item).localeCompare(String(b.item), 'pt', { numeric: true }));
  itens.forEach(g => g.ats.sort((a, b) => a.k.localeCompare(b.k, 'pt', { numeric: true })));
  return { itens, n: atividades.size };
}
function rdoEfetivo(dia) {
  const por = new Map();
  (T.dp_efetivo || []).filter(r => r.data === dia && (r.quantidade || 0) > 0).forEach(r => {
    const e = normEmp(r.empresa) || 'SEM EMPRESA';
    if (!por.has(e)) por.set(e, []);
    por.get(e).push({ funcao: String(r.funcao || '—').trim(), qtd: r.quantidade || 0, obs: r.obs || '' });
  });
  return [...por.entries()].map(([emp, l]) => ({ emp, linhas: l.sort((a, b) => a.funcao.localeCompare(b.funcao, 'pt')), total: soma0(l, x => x.qtd) })).sort((a, b) => a.emp.localeCompare(b.emp, 'pt'));
}
// Remessas que chegaram na obra no dia: a data "Obra" da aba Remessas é digitada como dd/mm/aaaa (ou aaaa-mm-dd), então
// as duas formas são convertidas para ISO antes de comparar com o dia do RDO. Só o número da remessa (nunca os itens).
function rdoRemessas(dia) {
  const dt = (typeof estRemessasComCadastros === 'function' ? estRemessasComCadastros()?.datas : (EP && EP.remessas && EP.remessas.datas)) || {};
  return Object.entries(dt).filter(([, v]) => v && dataRemessaIso(v.chegada_obra) === dia).map(([nome]) => nome).sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
}
function rdoMaquinas(dia) {
  try { return relEquipDados('geral', dia, dia, 'todos').linhas; } catch (e) { console.error('RDO máquinas', e); return []; }
}
// Controle de máquinas do dia: ATIVAS = equipamentos do cadastro que não estão desmobilizados (ATIVO ou em MANUTENÇÃO);
// USADAS = as que tiveram uso lançado no dia (abastecimento sozinho não conta como uso). Ativa e sem uso = PARADA.
function rdoMaquinasUsadasNomes(maq) {
  return new Set(maq.filter(m => !ganNorm(m.uso).includes('ABASTECIMENTO') || (m.custo || 0) > 0).map(m => ganNorm(m.equipamento)));
}
// Regra da perfiladeira (pedido do usuário, 2026-10-30): se a PERFILAGEM DE TELHAS teve avanço no dia (produção lançada na grade/BM
// ou apontamento de perfilagem que lança produção), a perfiladeira conta automaticamente como USADA; sem avanço fica PARADA
// (a regra de locação mensal não vale para ela: depende só do avanço).
const rdoEhPerfiladeira = e => /PERFILAD/.test(ganNorm(`${e.equipamento || ''} ${e.tipo || ''}`));
function rdoPerfilagemAvanco(dia) {
  try { if (prodServico('PERFILAGEM DE TELHAS', '', dia, dia) > 0) return true; } catch (err) { console.error('RDO perfilagem', err); }
  return (T.apontamentos || []).some(a => a.data === dia && (a.tipo || '').toUpperCase() === 'PERFILAGEM' && (a.lanca_producao || '').toUpperCase() !== 'NAO');
}
function rdoMaquinasControle(maq, dia) {
  const perfAvanco = dia ? rdoPerfilagemAvanco(dia) : false;
  const usadas = rdoMaquinasUsadasNomes(maq);
  const soAbast = new Set(maq.map(m => ganNorm(m.equipamento)).filter(n => !usadas.has(n)));
  const cad = ((T && T.equipamentos) || []).filter(e => e.equipamento && ganNorm(e.situacao || '') !== 'DESMOBILIZADO');
  const linhas = cad.map(e => {
    const n = ganNorm(e.equipamento), manut = ganNorm(e.situacao || '').startsWith('MANUT');
    const usos = maq.filter(m => ganNorm(m.equipamento) === n);
    const emps = [...new Set(usos.map(m => m.empresa).filter(Boolean))];
    const perf = rdoEhPerfiladeira(e);   // perfiladeira: em uso só quando a perfilagem de telhas teve avanço no dia
    const mensal = !perf && ganNorm(e.cobranca || '') === 'MENSAL';   // locação mensal: sempre em uso (só diária/hora/turno pode ficar parada)
    const auto = perf && perfAvanco && !usadas.has(n);
    const no = manut ? 'MANUTENÇÃO' : usadas.has(n) || mensal || auto ? 'USADA' : soAbast.has(n) ? 'SÓ ABASTECIDA' : 'PARADA';
    return { mensal, auto, perf, lancada: usadas.has(n), nome: e.equipamento, tipo: e.tipo || '', resp: String(e.responsavel || '').trim() || emps.join(' / '), cobranca: e.cobranca || '', situacao: manut ? 'Em manutenção' : 'Ativa', no };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt', { numeric: true }));
  const cadNomes = new Set(cad.map(e => ganNorm(e.equipamento)));
  return {
    linhas, nAtivas: linhas.filter(l => l.situacao === 'Ativa').length, nManut: linhas.filter(l => l.situacao !== 'Ativa').length,
    nUsadas: new Set([...usadas, ...linhas.filter(l => l.no === 'USADA').map(l => ganNorm(l.nome))]).size, nParadas: linhas.filter(l => l.no === 'PARADA').length,
    foraCadastro: [...usadas].filter(n => !cadNomes.has(n)).length,   // usada no dia, mas sem cadastro em Equipamentos
  };
}
function rdoApontamentos(dia) {
  const por = new Map();
  (T.apontamentos || []).filter(a => a.data === dia && (a.lanca_producao || '').toUpperCase() !== 'NAO').forEach(a => {
    const k = `${a.empresa || '—'}|${(a.tipo || '').toUpperCase()}`;
    por.set(k, (por.get(k) || 0) + (a.qtd || 1));
  });
  const rot = { JOIST: 'joists içadas', VIGA: 'vigas montadas', FECHAMENTO: 'trechos de fechamento lateral', MARQUISE: 'trechos de marquise', CONTRAVENTAMENTO: 'kits de contraventamento', TELHA: 'telhas instaladas', PERFILAGEM: 'faixas perfiladas', TELHAFECH: 'telhas de fechamento lateral instaladas', PECA: 'peças montadas (mapa)' };
  return [...por.entries()].map(([k, q]) => { const [emp, tipo] = k.split('|'); return { emp, texto: `${nf(q, 0)} ${rot[tipo] || tipo.toLowerCase()}` }; })
    .sort((a, b) => a.emp.localeCompare(b.emp, 'pt'));
}
function rdoImpactosAbertos(dia) {
  return (M.impactos || []).filter(i => !i.solucionado && (!i.data || !ehISO(i.data) || i.data <= dia)).sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
}

// ---------------------------------------------------------------- tela da aba
let RDO_EP_PEDIDO = false;
function renderRdo() {
  if (!EP && !RDO_EP_PEDIDO) {   // remessas ainda não chegaram do servidor: busca uma vez e refaz a tela
    RDO_EP_PEDIDO = true;
    fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { if (j) { EP = j; if (abaAtual === 'rdo') renderRdo(); } }).catch(() => {});
  }
  const ae = document.activeElement;   // quem está digitando não é interrompido: o modelo já foi atualizado e a tela é refeita ao sair do campo
  if (ae && ae.closest && ae.closest('#rdoCorpo') && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && ae.type !== 'date' && !ae.classList.contains('data-br-txt')) return;
  const dia = rdoDia(), fotos = rdoFotos(dia), info = rdoInfo(dia) || {}, pode = rdoPodeEditar(dia), val = rdoValidacao(dia);
  const efet = rdoEfetivo(dia), prod = rdoProducao(dia), rem = rdoRemessas(dia), maq = rdoMaquinas(dia);
  const tile = (rot, val, sub, cc) => `<div class="tile" style="--c:${cc}"><div class="rot"><span>${rot}</span></div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const nAtiv = rdoProducaoSomada(dia, prod).n;
  $('#rdoCorpo').innerHTML = `
    <style>
      .rdo-acoes-topo{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .rdo-acoes-topo .rdo-barra{margin:0}.rdo-status{padding-left:12px;border-left:1px solid currentColor}.rdo-menus{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .rdo-menu{position:relative}
      .rdo-menu>summary{cursor:pointer;list-style:none}
      .rdo-menu>summary::-webkit-details-marker{display:none}
      .rdo-menu-painel{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:min(340px,78vw);padding:12px;display:grid;gap:8px}
      .rdo-menu-painel .btn{width:100%;text-align:left;margin-top:4px}.rdo-menu-painel .rdo-escopo{display:flex;gap:6px;margin-bottom:4px}.rdo-escopo label{flex:1;text-align:center;cursor:pointer}.rdo-escopo label:has(:checked){background:var(--acento);color:white}.rdo-menus>[data-rdo-validar],.rdo-menus>[data-rdo-retirar]{width:145px}#rdoRedmineResultado:empty{display:none}#rdoRedmineLog:empty{display:none}#rdoRedmineLog{margin-top:6px}.rdo-rm-ok{color:#15803d;font-weight:700}.rdo-rm-ok a{color:#15803d}.rdo-rm-falha{color:#b42318;font-weight:600;white-space:normal;line-height:1.4}
      .rdo-menu-painel [hidden]{display:none}
      .rdo-menu-painel .rdo-envio{margin:0;padding:8px;display:block}
      .rdo-menu-painel .rdo-envio-botoes{display:grid;gap:6px;margin-top:8px}
      @media(max-width:560px){.rdo-menu{position:static}.rdo-menus{position:relative}.rdo-menu-painel{right:auto;left:0}}
    </style>
    <div class="bloco rdo-acoes-topo">
    <div class="barra-acoes rdo-barra">
      <button class="btn" data-rdo-dia="-1" title="Dia anterior">‹</button>
      <label class="rot-sel">Data do relatório <input type="date" id="rdoData" value="${esc(dia)}" ${M.datas.length ? `min="${esc(M.datas[0])}" max="${esc(M.datas[M.datas.length - 1])}"` : ''}></label>
      <button class="btn" data-rdo-dia="1" title="Próximo dia">›</button>
      <b class="rdo-dia-txt">${esc(rdoDiaTxt(dia))}</b>
    </div>

      <span class="rdo-status"><b>${val ? '✓ RDO validado' : 'RDO em rascunho'}</b> · Envio automático ${rdoEmail()?.auto || rdoEmail()?.cfg?.auto ? 'ligado' : 'desligado'}</span>
      <div class="rdo-menus">
        ${rdoEhAdmin() ? `<button class="btn primario" ${val ? 'data-rdo-retirar' : 'data-rdo-validar'}="${esc(dia)}">${val ? 'Retirar validação' : 'Validar RDO'}</button>` : ''}
        <details class="rdo-menu" name="rdo-menu"><summary class="btn">Relatórios ▾</summary>
          <div class="bloco rdo-menu-painel">
            <div class="rdo-escopo" role="group" aria-label="Abrangência"><label class="btn"><input type="radio" name="rdoAbrangencia" value="dia" checked> Dia selecionado</label><label class="btn"><input type="radio" name="rdoAbrangencia" value="periodo"> Período</label></div>
            <div id="rdoRelDia">
              <button class="btn" id="btnRdoCliente"><span aria-hidden="true">📄</span> PDF do cliente</button>
              <button class="btn" id="btnRdoGestao"><span aria-hidden="true">📄</span> PDF da gestão</button>
            </div>
            <div id="rdoRelPeriodo" hidden>
        <label class="rot-sel">De <input type="date" id="rdoPerIni" value="${esc(RDO.pIni || add(dia, -6))}"></label>
        <label class="rot-sel">Até <input type="date" id="rdoPerFim" value="${esc(RDO.pFim || dia)}"></label>
              <button class="btn" id="btnRdoPerCliente"><span aria-hidden="true">📄</span> PDF do cliente</button>
              <button class="btn" id="btnRdoPerGestao"><span aria-hidden="true">📄</span> PDF da gestão</button>
              <p class="nota">Até ${RDO_PER_MAX} dias por relatório.</p>
            </div>
          </div>
        </details>
        <details class="rdo-menu" name="rdo-menu"><summary class="btn">Envio ▾</summary>
          <div class="bloco rdo-menu-painel">
            ${rdoEnvioHtml(dia, val)}
            ${rdoEhAdmin() ? '<button class="btn" id="btnRdoRedmine"><span aria-hidden="true">↗</span> Enviar à gestão pelo Redmine</button><button class="btn" id="btnRdoRedmineCfg"><span aria-hidden="true">⚙</span> Configurar Redmine</button>' : ''}
            ${rdoEhAdmin() ? `<div id="rdoRedmineLog" data-sem-data-br>${rdoRedmineLogHtml(dia)}</div>` : ''}
          </div>
        </details>
      </div>
      <span id="rdoRedmineResultado" aria-live="polite"></span>
    </div>
    <div class="tiles">
      ${tile('Fotos do dia', nf(fotos.length, 0), fotos.length ? `${nf(fotos.filter(f => (f.legenda || '').trim()).length, 0)} com comentário` : 'nenhuma ainda', 'var(--acento)')}
      ${tile('Atividades com produção', nf(nAtiv, 0), `${nf(prod.length, 0)} empresa(s)`, 'var(--verde)')}
      ${tile('Efetivo no dia', nf(soma0(efet, e => e.total), 0), `${nf(efet.length, 0)} empresa(s)`, 'var(--amarelo)')}
      ${(() => { const mc = rdoMaquinasControle(maq, dia); return tile('Máquinas usadas / ativas', `${nf(mc.nUsadas, 0)} / ${nf(mc.nAtivas, 0)}`, `${nf(mc.nParadas, 0)} parada(s)${mc.nManut ? ` · ${nf(mc.nManut, 0)} em manutenção` : ''}`, 'var(--acento)'); })()}
      ${tile('Remessas que chegaram', nf(rem.length, 0), rem.length ? 'Remessa ' + rem.map(esc).join(', ') : 'sem remessa no dia', 'var(--acento)')}
    </div>
    <div class="bloco">
      <div class="bloco-cab"><h2>Observações do dia</h2><span class="nota">${pode ? 'Gravam sozinhas ao sair do campo.' : val ? 'Travado: RDO validado.' : 'Somente leitura.'}</span></div>
      <div class="rdo-obs">
        <div class="rdo-clima">
        <label>Clima — manhã<input type="text" id="rdoClimaManha" list="rdoClimas" maxlength="120" value="${esc(info.clima_manha || '')}" placeholder="ex.: ensolarado" ${pode ? '' : 'disabled'}></label>
        <label>Clima — tarde<input type="text" id="rdoClimaTarde" list="rdoClimas" maxlength="120" value="${esc(info.clima_tarde || '')}" placeholder="ex.: chuva fraca" ${pode ? '' : 'disabled'}></label>
        ${info.clima && !info.clima_manha && !info.clima_tarde ? `<p class="nota">Clima registrado antes da divisão por período: “${esc(info.clima)}”. Informe manhã e tarde acima.</p>` : ''}
        </div>
        <datalist id="rdoClimas"><option value="Ensolarado"><option value="Nublado"><option value="Chuva fraca"><option value="Chuva forte"><option value="Chuva — serviços paralisados"></datalist>
        <label>Observações para o RDO do cliente<textarea id="rdoObsCli" rows="4" placeholder="O que o cliente deve saber do dia (ocorrências, visitas, liberações…)" ${pode ? '' : 'disabled'}>${esc(info.obs_cliente || '')}</textarea></label>
        <label>Observações só para o RDO da gestão<textarea id="rdoObsGes" rows="4" placeholder="Anotações internas (aparecem apenas no RDO da gestão)" ${pode ? '' : 'disabled'}>${esc(info.obs_gestao || '')}</textarea></label>
      </div>
    </div>
    <div class="bloco">
      <div class="bloco-cab"><h2>Fotos do dia</h2>
        ${pode ? `<label class="btn primario rdo-up">+ Anexar fotos<input type="file" id="rdoArq" accept="image/*" multiple hidden></label>` : ''}</div>
      <p class="nota" id="rdoUpStatus">${fotos.length ? 'Escreva o comentário embaixo de cada foto: ele sai impresso no RDO.' : 'Anexe as fotos do dia (as imagens são reduzidas antes do envio).'}</p>
      <div class="rdo-galeria">
        ${fotos.map((f, i) => `<figure class="rdo-foto"><a href="${RDO_FOTO}?acao=ver&id=${f.linha}" target="_blank" rel="noopener"><img src="${RDO_FOTO}?acao=ver&id=${f.linha}" loading="lazy" alt="Foto ${i + 1}"></a>
          <figcaption><b>Foto ${i + 1}</b>${pode ? ` <button type="button" class="link" data-rdo-del="${f.linha}">excluir</button>` : ''}
            <textarea rows="2" data-rdo-leg="${f.linha}" placeholder="Comentário da foto" ${pode ? '' : 'disabled'}>${esc(f.legenda || '')}</textarea></figcaption></figure>`).join('') || '<p class="vazio">Sem fotos neste dia.</p>'}
      </div>
    </div>`;
}

// clima do dia: manhã e tarde (registro antigo só tinha um campo único, `clima`)
function rdoClimaTxt(info) {
  if (!info) return '';
  const m = (info.clima_manha || '').trim(), t = (info.clima_tarde || '').trim();
  if (m || t) return `Manhã: ${m || 'não informado'} · Tarde: ${t || 'não informado'}`;
  return (info.clima || '').trim();
}

// ---------------------------------------------------------------- fotos e observações
function rdoReduzir(arq, max = 1600, qualidade = 0.82) {   // reduz e converte para JPEG antes de enviar (foto de celular tem vários MB)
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
async function rdoEnviar(lista) {
  const dia = rdoDia(), st = $('#rdoUpStatus');
  if (rdoValidacao(dia)) { toast('RDO validado: envio de fotos travado.', true); return; }
  let n = 0;
  for (const arq of lista) {
    try {
      if (st) st.textContent = `Enviando ${n + 1} de ${lista.length}: ${arq.name}…`;
      const blob = await rdoReduzir(arq);
      const r = await fetch(`${RDO_FOTO}?acao=enviar&data=${encodeURIComponent(dia)}&nome=${encodeURIComponent(arq.name)}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '', 'Content-Type': 'image/jpeg' }, body: blob });
      const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
      if (!r.ok) throw new Error(j.erro || 'falha no envio');
      n++;
    } catch (e) { toast(`Não foi possível enviar "${arq.name}": ${e.message}`, true); }
  }
  await carregar();
  if (n) toast(`${n} foto(s) anexada(s) ao RDO de ${fdA(dia)}.`);
}
let rdoFila = Promise.resolve();   // gravações em fila: duas edições seguidas não podem criar duas linhas para o mesmo dia
function rdoSalvarObs() {
  const dia = rdoDia();
  if (rdoValidacao(dia)) return;
  rdoFila = rdoFila.then(async () => {
    if (rdoDia() !== dia || !$('#rdoClimaManha') || rdoValidacao(dia)) return;
    const campos = { data: dia, clima_manha: $('#rdoClimaManha').value.trim(), clima_tarde: $('#rdoClimaTarde').value.trim(), obs_cliente: $('#rdoObsCli').value.trim(), obs_gestao: $('#rdoObsGes').value.trim(), por: (D.usuario && D.usuario.nome) || '' };
    const info = rdoInfo(dia);   // relido a cada vez: a gravação anterior já recarregou o modelo
    if (info && (info.clima_manha || '') === campos.clima_manha && (info.clima_tarde || '') === campos.clima_tarde && (info.obs_cliente || '') === campos.obs_cliente && (info.obs_gestao || '') === campos.obs_gestao) return;
    if (!info && !campos.clima_manha && !campos.clima_tarde && !campos.obs_cliente && !campos.obs_gestao) return;
    try { await postar(API + 'registro', { tabela: 'rdo_dias', linha: info ? info.linha : null, campos }); }
    catch (e) { toast('Não foi possível gravar as observações: ' + msgAmigavel(e.message), true, 9000); return; }
    // gravou: se só a atualização da tela falhar, avisa sem dizer que perdeu o texto
    try { await carregar(); } catch (e) { toast('Observações gravadas. A tela não conseguiu se atualizar agora; toque em Atualizar se precisar.', true, 9000); }
  });
  return rdoFila;
}
async function rdoSalvarLegenda(ta) {
  const id = +ta.dataset.rdoLeg, f = (T.rdo_fotos || []).find(x => x.linha === id);
  if (!f || rdoValidacao(f.data) || (f.legenda || '') === ta.value.trim()) return;
  try { await postar(API + 'registro', { tabela: 'rdo_fotos', linha: id, campos: { legenda: ta.value.trim() } }); }
  catch (e) { toast('Não foi possível gravar o comentário da foto: ' + msgAmigavel(e.message), true, 9000); return; }
  try { await carregar(); } catch (e) { toast('Comentário gravado. A tela não conseguiu se atualizar agora; toque em Atualizar se precisar.', true, 9000); }
}
async function rdoExcluirFoto(id) {
  const fx = (T.rdo_fotos || []).find(x => x.linha === id);
  if (fx && rdoValidacao(fx.data)) { toast('RDO validado: exclusão de fotos travada.', true); return; }
  if (!confirm('Excluir esta foto do RDO?')) return;
  const r = await fetch(`${RDO_FOTO}?acao=excluir&id=${id}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.erro || 'Não foi possível excluir a foto.', true); return; }
  await carregar();
}

// ---------------------------------------------------------------- relatório
async function rdoFotoDataUri(id) {   // a foto vai embutida no relatório (assim a visualização, a impressão e o PDF não dependem da sessão)
  const r = await fetch(`${RDO_FOTO}?acao=ver&id=${id}`);
  if (!r.ok) throw new Error('foto indisponível');
  const b = await r.blob();
  return new Promise((ok, erro) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => erro(fr.error); fr.readAsDataURL(b); });
}

const RDO_CSS = `<style>
.rdo-selo{margin:0 0 14px;padding:7px 12px;border:1px dashed #b54708;background:#fffaeb;color:#93370d;font-weight:700;border-radius:4px}.rdo-selo.ok{border:1px solid #067647;background:#ecfdf3;color:#05603a}
.rdo-fotos{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.farol{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}.f-verde{background:#ecfdf3;color:#05603a}.f-vermelho{background:#fef3f2;color:#b42318}.f-amarelo{background:#fffaeb;color:#93370d}
.rdo-fotos figure{margin:0;border:3px solid #1f3a5f;border-radius:8px;background:#fff;padding:8px;box-shadow:0 2px 6px rgba(16,24,40,.18);break-inside:avoid}
.rdo-fotos .rdo-quadro{border:1px solid #98a2b3;background:#f1f5f9;display:flex;align-items:center;justify-content:center;min-height:150px;padding:4px}
.rdo-fotos img{max-width:100%;max-height:300px;width:auto;height:auto;display:block}
.rdo-fotos figcaption{padding:8px 4px 2px;font-size:12px;color:#344054;display:flex;gap:8px;align-items:flex-start}
.rdo-fotos figcaption b{background:#1f3a5f;color:#fff;border-radius:3px;padding:1px 7px;white-space:nowrap;font-size:11px}
.rdo-fotos figcaption span{flex:1}
.rdo-sem{color:#667085;font-style:italic}
.rdo-leg{margin:6px 0 8px;font-size:11px}.rdo-leg span{display:inline-flex;align-items:center;gap:5px;margin-right:16px}
.rdo-leg i{width:16px;height:11px;border-radius:2px;display:inline-block;border:1px solid #6b7886}
.rdo-barra-emp{display:flex;height:11px;min-width:150px;border:1px solid #98a2b3;border-radius:3px;overflow:hidden;background:#fecaca}
.rdo-barra-emp i{display:block;height:100%}
.mapa-fig{border:1px solid #d3dbe4;border-radius:4px;padding:6px;background:#fff;margin:6px 0;break-inside:avoid}
</style>`;

// ---------------------------------------------------------------- mapas de montagem do dia
// Três estados, sempre nas mesmas cores: FEITO NO DIA (verde), JÁ TINHA (azul: apontado antes do dia) e FALTA (rosa: ainda não apontado).
const RDO_COR = { dia: '#16a34a', ant: '#60a5fa', antTr: '#2563eb', falta: '#fecaca', faltaTr: '#f87171' };
const RDO_COR_MAPA = { rotPer: 'no dia', forte: RDO_COR.dia, porEmp: false, ant: RDO_COR.ant, antTr: RDO_COR.antTr, pend: RDO_COR.falta, pendTr: RDO_COR.faltaTr };
const rdoLegenda = (extra = '') => `<div class="rdo-leg"><span><i style="background:${RDO_COR.dia};border-color:#14202b"></i><b>Produção</b> (feito no dia)</span><span><i style="background:${RDO_COR.ant};border-color:${RDO_COR.antTr}"></i><b>Acumulado anterior</b> (apontado antes do dia)</span><span><i style="background:${RDO_COR.falta};border-color:${RDO_COR.faltaTr}"></i><b>Saldo</b> (ainda não apontado)</span>${extra}</div>`;
const rdoBarraEmp = (n, tot) => tot > 0 ? `<div class="rdo-barra-emp" title="verde = produção do dia · azul = acumulado anterior · rosa = saldo"><i style="width:${n.ant / tot * 100}%;background:${RDO_COR.ant}"></i><i style="width:${n.per / tot * 100}%;background:${RDO_COR.dia}"></i></div>` : '';

// uma linha da tabela-resumo; n = {per, ant, pend, outra?}
function rdoLinhaMapa(rot, n, un = '', fator = 1) {
  const tot = n.per + n.ant + n.pend + (n.outra || 0), acu = n.per + n.ant, f = v => nf(v * fator, 0) + (un ? ' ' + un : '');
  return `<tr><td><b>${esc(rot)}</b></td><td class="n">${f(tot)}</td><td class="n"><b style="color:#15803d">${f(n.per)}</b></td><td class="n">${f(n.ant)}</td><td class="n"><b>${f(acu)}</b></td><td class="n"><b style="color:#b42318">${f(n.pend)}</b></td><td class="n">${tot ? nf(acu / tot * 100, 1) + '%' : '—'}</td><td>${rdoBarraEmp(n, tot)}</td></tr>`;
}

// obra antiga (G200): reaproveita os mapas do relatório das empresas, com data de corte = o próprio dia
function rdoMapasLegado(dia) {
  const m = reMapa('', dia, dia, RDO_COR_MAPA);
  if (!m) return null;
  if (m.sem) return { aviso: m.sem };
  const linhas = [], figs = [];
  if (m.planta) {
    linhas.push(rdoLinhaMapa('Joists', m.planta.nJ), rdoLinhaMapa('Vigas', m.planta.nV));
    figs.push(`<h3>Joists e vigas (planta do galpão)</h3><div class="mapa-fig">${m.planta.svg}</div><p class="nota">Cada retângulo é uma joist (43 por rua); os quadrados nos eixos são as vigas.</p>`);
    if (m.contrav) { linhas.push(rdoLinhaMapa('Contraventamento (kits)', m.contrav.n)); figs.push(`<h3>Contraventamento (vista elevada)</h3><div class="mapa-fig">${m.contrav.svg}</div><p class="nota">${m.contrav.vistaAp ? 'Mesma vista do Apontar montagem: T = tirante (TP), C = CTH06, X = kit CTH; colorido = montado (cor da empresa), cinza = pendente.' : 'Cada X é um kit de contraventamento.'}</p>`); }
  }
  [['Telhas da cobertura (m²)', m.telha], ['Perfilagem das telhas (m²)', m.perfil]].forEach(([rot, t]) => {
    if (!t) return;
    linhas.push(rdoLinhaMapa(rot, t.n, 'm²', t.m2));
    figs.push(`<h3>${esc(rot.replace(' (m²)', ''))} (do eixo 01 ao 20)</h3>` + t.fases.map(f => `<p class="nota"><b>${esc(f.nome)}</b></p><div class="mapa-fig">${f.svg}</div>`).join('') + `<p class="nota">Cada faixa é ${rot.startsWith('Telhas') ? 'uma telha' : 'uma fiada de perfilagem'} (${nf(t.m2, 2)} m²), numerada a partir do eixo 01.</p>`);
  });
  if (m.fech) {
    linhas.push(rdoLinhaMapa('Fechamento lateral — estrutura (trechos)', m.fech.n));
    figs.push(`<h3>Fechamento lateral — estrutura (terças e espaçadores)</h3><div class="mapa-fig">${m.fech.svg}</div><p class="nota">${m.fech.elev ? 'Desenho do IFC: pilares dos eixos (linha cheia) e intermediários (tracejado), terças em azul, espaçadores em roxo e suportes de terça (ST) em laranja; cada vão é pintado pela situação do trecho.' : 'Cada célula é um trecho entre eixos (lados A e H) ou uma faixa do oitão (eixos 01 e 20).'}</p>`);
  }
  if (m.tfech) {
    linhas.push(rdoLinhaMapa('Telhas do fechamento lateral (m²)', m.tfech.m2n, 'm²', 1));
    if (m.tfech.svg) figs.push(`<h3>Telhas do fechamento lateral (lados A e H e oitões 01 e 20)</h3><div class="mapa-fig">${m.tfech.svg}</div><p class="nota">Cada faixa é uma telha; colorida = instalada (cor da empresa), cinza = pendente. Embaixo de cada trecho: instaladas / total.</p>`);
  }
  const fora = m.foraMontagem && m.foraMontagem.length ? `<p class="nota"><b>${nf(soma0(m.foraMontagem, a => a.qtd || 1), 0)} peça(s)</b> de joist/viga/contraventamento apontada(s) por empresa que não tem esse serviço ficam em cinza e fora dos totais.</p>` : '';
  const cinza = [m.planta && m.planta.nJ.outra, m.planta && m.planta.nV.outra, m.contrav && m.contrav.n.outra].some(v => v > 0);
  return { linhas, figs, fora, extraLeg: cinza ? `<span><i style="background:${RE_COR_OUTRA}"></i>Apontado por empresa sem esse serviço</span>` : '' };
}

// obra criada pela importação (mapa por peça do IFC): cada peça é "feita" quando tem apontamento em alguma atividade
function rdoMapaPecas(dia) {
  if (typeof moIndice !== 'function' || !MO.dados || !(MO.dados.pecas || []).length) return null;
  const ix = moIndice(), prim = new Map();
  (T.apontamentos || []).filter(a => (a.tipo || '').toUpperCase() === 'PECA' && (!a.data || a.data <= dia)).forEach(a => { const d = a.data || ''; if (!prim.has(a.letra) || d < prim.get(a.letra)) prim.set(a.letra, d); });
  const est = p => (!prim.has(p.guid) ? 'pend' : prim.get(p.guid) === dia ? 'per' : 'ant');
  const fases = MO.dados.fases.filter(f => ix.porFase.has(f.fase)).map(f => {
    const pecas = ix.porFase.get(f.fase), n = { per: 0, ant: 0, pend: 0 };
    pecas.forEach(p => n[est(p)]++);
    return { fase: f.fase, pecas, n };
  });
  const tot = { per: 0, ant: 0, pend: 0 };
  fases.forEach(f => ['per', 'ant', 'pend'].forEach(k => { tot[k] += f.n[k]; }));
  const W = 22, Hh = 18, ML = 44, MT = 30, nx = ix.eixosV.length * 2 - 1, ny = ix.eixosH.length * 2 - 1;
  const svgFase = f => {
    const cel = new Map(), sp = new Map();
    f.pecas.forEach(p => {   // peça sem posição na malha do modelo: uma caixa por produto (serve tanto à versão antiga, semPos, quanto à nova, posicionada)
      const pos = p.posicionada !== undefined ? p.posicionada : !p.semPos, k = pos ? `${p.cx},${p.cy}` : 'SP|' + p.produto, m = pos ? cel : sp;
      if (!m.has(k)) m.set(k, []); m.get(k).push(p);
    });
    const LS = 150, porL = Math.max(1, Math.floor((ML + nx * W - 10) / LS)), altSP = sp.size ? 26 + Math.ceil(sp.size / porL) * 24 : 0;
    const larg = ML + nx * W + 10, alt = MT + ny * Hh + 10 + altSP, yT = cy => MT + (ny - 1 - cy) * Hh;
    let o = `<svg viewBox="0 0 ${larg} ${alt}" style="width:100%;height:auto;font:10px Arial,Helvetica,sans-serif" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(f.fase)}">`;
    ix.eixosV.forEach((e, i) => { const x = ML + i * 2 * W; o += `<line x1="${x + W / 2}" x2="${x + W / 2}" y1="${MT - 6}" y2="${MT + ny * Hh}" stroke="#d0d5dd" stroke-dasharray="2 3"/><text x="${x + W / 2}" y="${MT - 12}" text-anchor="middle" fill="#475467">${esc(e)}</text>`; });
    ix.eixosH.forEach((e, j) => { const y = yT(j * 2); o += `<line x1="${ML - 6}" x2="${larg - 6}" y1="${y + Hh / 2}" y2="${y + Hh / 2}" stroke="#d0d5dd" stroke-dasharray="2 3"/><text x="${ML - 10}" y="${y + Hh / 2 + 4}" text-anchor="end" fill="#475467">${esc(e)}</text>`; });
    // a célula mostra a proporção: rosa = falta (fundo), azul = já tinha (de baixo para cima), verde = feito no dia (em cima do azul)
    const caixa = (x, y, w, h, ps, rot) => {
      const n = { per: 0, ant: 0, pend: 0 }; ps.forEach(p => n[est(p)]++);
      const hA = h * n.ant / ps.length, hP = h * n.per / ps.length;
      return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${RDO_COR.falta}"/>` +
        (hA ? `<rect x="${x}" y="${y + h - hA}" width="${w}" height="${hA}" fill="${RDO_COR.ant}"/>` : '') + (hP ? `<rect x="${x}" y="${y + h - hA - hP}" width="${w}" height="${hP}" fill="${RDO_COR.dia}"/>` : '') +
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="${n.per ? '#14202b' : n.pend ? RDO_COR.faltaTr : RDO_COR.antTr}" stroke-width="${n.per ? 1.6 : 1}"/>${rot}</g>`;
    };
    cel.forEach((ps, k) => { const [cx, cy] = k.split(',').map(Number), x = ML + cx * W, y = yT(cy); o += caixa(x, y, W - 2, Hh - 2, ps, `<text x="${x + (W - 2) / 2}" y="${y + Hh / 2 + 3}" text-anchor="middle" font-size="8" fill="#101828">${ps.length > 99 ? '99+' : ps.length}</text>`); });
    if (sp.size) {
      const y0 = MT + ny * Hh + 22;
      o += `<text x="${ML}" y="${y0 - 6}" fill="#475467" font-weight="600">Sem posição na malha do modelo</text>`;
      [...sp.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt')).forEach(([k, ps], i) => { const x = ML + (i % porL) * LS, y = y0 + Math.floor(i / porL) * 24; o += caixa(x, y, LS - 6, 20, ps, `<text x="${x + 6}" y="${y + 14}" font-size="10" fill="#101828">${esc(ps[0].produto.slice(0, 18))} · ${ps.length}</text>`); });
    }
    return o + '</svg>';
  };
  return { fases, tot, svgFase };
}

async function rdoMapasHtml(dia) {
  if (!window._regras_baixa && typeof regrasBaixa === 'function') { regrasBaixa(() => {}); await window._regras_pend; }   // regras e IFC do mapa de montagem
  if (!window._frentes && typeof frentesMontagem === 'function') { frentesMontagem(() => {}); await window._frentes_pend; }
  let linhas = [], figs = [], notas = '', extraLeg = '';
  if (M.mapa_obra && typeof moCarregar === 'function') {   // obra gerada pela importação: mapa por peça
    if (!moCarregar(() => {})) await MO.pend;
    const mp = rdoMapaPecas(dia);
    if (!mp) return '';
    mp.fases.forEach(f => linhas.push(rdoLinhaMapa(f.fase, f.n)));
    linhas.push(rdoLinhaMapa('TOTAL DE PEÇAS', mp.tot));
    const dia_ = mp.fases.filter(f => f.n.per > 0);
    figs = dia_.map(f => `<h3>${esc(f.fase)} — ${nf(f.n.per, 0)} peça(s) no dia</h3><div class="mapa-fig">${mp.svgFase(f)}</div>`);
    notas = `<p class="nota">Peça "feita" = com apontamento em alguma atividade (mapa de apontamento por peça). Cada célula do mapa agrupa as peças do mesmo ponto da malha de eixos e mostra a proporção: verde = produção do dia, azul = acumulado anterior, rosa = saldo.${dia_.length ? '' : ' Nenhuma peça foi apontada neste dia, por isso só o resumo é mostrado.'}</p>`;
  } else {
    const lg = (() => { try { return rdoMapasLegado(dia); } catch (e) { console.error('RDO mapas', e); return { aviso: 'Não foi possível montar os mapas: ' + (e.message || e) }; } })();
    if (!lg) return '';
    if (lg.aviso) return `<h2>Mapas de montagem</h2><p class="nota">${esc(lg.aviso)}</p>`;
    ({ linhas, figs } = lg); extraLeg = lg.extraLeg; notas = lg.fora;
  }
  return `<h2>Mapas de montagem — situação em ${esc(fdA(dia))}</h2>
    ${rdoLegenda(extraLeg)}
    <table><thead><tr><th>Frente</th><th class="n">Total</th><th class="n">Produção</th><th class="n">Acumulado anterior</th><th class="n">Acumulado total</th><th class="n">Saldo</th><th class="n">% concluído</th><th>Situação</th></tr></thead><tbody>${linhas.join('') || '<tr><td colspan="8" class="vazio">Sem peças mapeadas.</td></tr>'}</tbody></table>
    ${notas}${figs.join('')}`;
}

/** Inspeções de frentes do SESMT feitas no dia (RDO da gestão e do cliente): só código, status e quem fez, nas Observações;
 *  as fotos da inspeção entram no Registro fotográfico. */
async function rdoInspecoesDia(dia) {
  try {
    const r = await fetch(`sesmt_inspecao.php?rdo=1&acao=dia&data=${encodeURIComponent(dia)}`, { cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { lista: [], fotos: [], erro: j?.erro || 'não foi possível ler as inspeções do dia' };
    const lista = j.inspecoes || [], fotos = [];
    lista.forEach(i => i.fotos.forEach(f => fotos.push({ ...f, codigo: i.codigo })));
    const uris = new Map(), fila = fotos.slice(0, 30);
    const um = async f => { for (let t = 0; t < 3; t++) { try { const x = await fetch(`sesmt_inspecao.php?rdo=1&acao=foto&id=${f.id}`); if (x.status === 404) return; if (!x.ok) throw 0; const b = await x.blob(); uris.set(f.id, await new Promise((ok, er) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = er; fr.readAsDataURL(b); })); return; } catch (e) { await new Promise(ok => setTimeout(ok, 400 * (t + 1))); } } };
    for (let k = 0; k < fila.length; k += 3) await Promise.all(fila.slice(k, k + 3).map(um));
    return { lista, fotos: fila.map(f => ({ ...f, uri: uris.get(f.id) || '' })) };
  } catch (e) { return { lista: [], fotos: [], erro: 'não foi possível ler as inspeções do dia' }; }
}
/** Tópico "Inspeções de frentes de serviço": só código, responsável e status (o relatório fica no SESMT). */
function rdoInspecoesHtml(r) {
  const tit = '<h2>Inspeções de frentes de serviço</h2>';
  if (r.erro) return tit + `<p class="rdo-sem">Inspeções não consultadas: ${esc(r.erro)}.</p>`;
  if (!r.lista.length) return tit + '<p class="rdo-sem">Nenhuma inspeção de frentes registrada neste dia.</p>';
  const st = s => s === 'liberada' ? '<span class="farol f-verde">LIBERADA</span>' : '<span class="farol f-vermelho">NÃO LIBERADA</span>';
  const linhas = r.lista.map(i => `<tr><td><b>${esc(i.codigo || '—')}</b></td><td>${esc(i.feito_por || '—')}</td><td>${st(i.situacao)}</td></tr>`).join('');
  return tit + `<table><thead><tr><th>Código da inspeção</th><th>Responsável pela inspeção</th><th>Status da inspeção</th></tr></thead><tbody>${linhas}</tbody></table>
    ${r.fotos.length ? '<p class="nota">As fotos das inspeções estão no Registro fotográfico, com o código de cada uma.</p>' : ''}`;
}

/** Checklist de montagem (Qualidade › Checklist) executado no dia: onde, o que e por quem (RDO da gestão e do cliente). */
async function rdoChecklistDia(dia) {
  try {
    const r = await fetch(`checklist.php?rdo=1&dia=${encodeURIComponent(dia)}`, { cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { lista: [], erro: j?.erro || 'não foi possível ler o checklist do dia' };
    return { lista: j.lista || [] };
  } catch (e) { return { lista: [], erro: 'não foi possível ler o checklist do dia' }; }
}
function rdoChecklistHtml(r) {
  const tit = '<h2>Checklist montagem</h2>';
  if (r.erro) return tit + `<p class="rdo-sem">Checklist não consultado: ${esc(r.erro)}.</p>`;
  if (!r.lista.length) return tit + '<p class="rdo-sem">Nenhuma execução de checklist de montagem registrada neste dia.</p>';
  const sit = s => s === 'liberado' ? '<span class="farol f-verde">LIBERADO</span>' : s === 'andamento' ? '<span class="farol f-amarelo">EM ANDAMENTO</span>' : '<span class="farol f-vermelho">NÃO INICIADO</span>';
  const linhas = r.lista.map(x => `<tr><td><b>${esc(x.local_nome)}</b><br><small>${esc(x.mapa)}${x.grupo_desc ? ' · ' + esc(x.grupo + ' ' + x.grupo_desc) : ''}</small></td>
    <td>${x.itens.map(i => `<b>${esc(i.item)}</b> — ${esc(i.evento)}`).join('<br>')}</td>
    <td>${esc(x.executor || '—')}${x.resposta_empresa ? `<br><small>resposta da ${esc(x.resposta_empresa)}</small>` : ''}</td><td>${sit(x.situacao)}</td><td>${esc(x.observacao || '—')}</td></tr>`).join('');
  return tit + `<table><thead><tr><th>Onde (local)</th><th>O que foi executado no dia</th><th>Executado por</th><th>Situação do local</th><th>Observação</th></tr></thead><tbody>${linhas}</tbody></table>
    <p class="nota">Fixação, torque e pintura registrados em Qualidade › Checklist, pelas datas reais de cada item. A rua é liberada quando os três itens estão OK nos quatro limites.</p>`;
}

/** Solicitações de material/fixadores ENVIADAS ao Redmine no dia (só para o RDO da gestão). */
async function rdoSolicitacoesEnviadas(dia) {
  try {
    const r = await fetch('solicitacao.php?rdo=1', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: JSON.stringify({ acao: 'rdo', dia }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { erro: j?.erro || 'não foi possível ler as solicitações do dia' };
    return { lista: j.solicitacoes || [] };
  } catch (e) { return { erro: 'não foi possível ler as solicitações do dia' }; }
}
function rdoSolicitacoesHtml(r) {
  const tit = '<h2>Solicitações enviadas ao Redmine</h2>';
  if (r.erro) return tit + `<p class="rdo-sem">Solicitações não consultadas: ${esc(r.erro)}.</p>`;
  if (!r.lista.length) return tit + '<p class="rdo-sem">Nenhuma solicitação de material ou de fixadores foi enviada ao Redmine neste dia.</p>';
  const hora = v => /\d{2}:\d{2}/.test(v || '') ? String(v).slice(11, 16) : '—';
  const linhas = r.lista.map(s => `<tr><td><b>${esc(s.codigo)}</b></td><td>${esc(s.titulo || '—')}<br><small>${s.tipo === 'fixadores' ? 'Fixadores' : 'Material'} · ${nf(s.itens, 0)} item(ns) · ${nf(s.qtd, 0)} un${s.peso > 0 ? ' · ' + nf(s.peso, 2) + ' kg' : ''}${s.prazo ? ' · necessário até ' + esc(fdA(s.prazo)) : ''}</small></td>
    <td>${s.redmine_id ? (s.redmine_url ? `<a href="${esc(s.redmine_url)}">Tarefa #${s.redmine_id}</a>` : `Tarefa #${s.redmine_id}`) : '—'}${s.redmine_projeto ? `<br><small>${esc(s.redmine_projeto)}</small>` : ''}</td>
    <td>${esc(s.redmine_situacao || '—')}${s.situacao === 'cancelada' ? `<br><b style="color:#b91c1c">CANCELADA${s.cancelado_em ? ' em ' + esc(fdA(String(s.cancelado_em).slice(0, 10))) : ''}</b>` : ''}</td><td>${esc(s.enviado_por || '—')}<br><small>às ${hora(s.enviado_em)}</small></td></tr>`).join('');
  return tit + `<table><thead><tr><th>Código</th><th>Solicitação</th><th>Tarefa no Redmine</th><th>Situação no Redmine</th><th>Enviada por</th></tr></thead><tbody>${linhas}</tbody></table>
    <p class="nota">Solicitações de Suprimentos com situação ENVIADA neste dia. A situação no Redmine é a do momento do envio.</p>`;
}
async function rdoHtml(dia, modo) {
  await tplLogosCarregar();
  try { const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(r => r.ok ? r.json() : null); if (j) EP = j; } catch (e) { /* segue com o que já está na tela */ }   // remessa lançada agora há pouco entra no relatório
  const gestao = modo === 'gestao', info = rdoInfo(dia) || {};
  const prod = rdoProducao(dia), efet = rdoEfetivo(dia), rem = rdoRemessas(dia), maq = rdoMaquinas(dia), fotos = rdoFotos(dia), aps = rdoApontamentos(dia);
  const card = (rot, val, sub, cls) => `<div class="card ${cls}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  const vazio = (n, t = 'Sem registros neste dia.') => `<tr><td colspan="${n}" class="vazio">${t}</td></tr>`;
  const nAtiv = rdoProducaoSomada(dia, prod).n;
  const totEfet = soma0(efet, e => e.total);
  const maquinas = new Set(maq.filter(m => !ganNorm(m.uso).includes('ABASTECIMENTO') || (m.custo || 0) > 0).map(m => m.equipamento));
  const eq = gestao ? (() => { try { return relEquipDados('geral', dia, dia, 'todos'); } catch (e) { return { empresas: [] }; } })() : null;
  const produzido = soma0(prod, p => p.medicao), gastoEq = eq ? soma0(eq.empresas, e => e.custo) : 0, gastoComb = eq ? soma0(eq.empresas, e => e.comb) : 0;

  // 1. Produção do dia por empresa + atividade, igual à grade de Lançamentos.
  let tProd = '', cabProd = '';
  const pc = v => nf(v * 100, 1) + '%';
  if (!gestao) {
    const som = rdoProducaoSomada(dia, prod);
    cabProd = '<th>Atividade</th><th>Un.</th><th class="n">Produção</th><th class="n">Acumulado anterior</th><th class="n">Acumulado total</th><th class="n">Contratado</th><th class="n">Saldo</th><th class="n">% do total acumulado</th>';
    som.itens.forEach(g => {
      tProd += `<tr class="grupo2"><td colspan="8"><b>${esc(g.item)}</b> ${esc(cap(g.desc))}</td></tr>`;
      g.ats.forEach(o => {
        tProd += `<tr><td>${esc(o.atividade)}${o.emps.length ? ` <span class="nota">(${esc(o.emps.join(' + '))})</span>` : ''}</td><td>${esc(o.unidade)}</td><td class="n"><b>${nf(o.per, 2)}</b></td><td class="n">${nf(Math.max(0, o.real - o.per), 2)}</td><td class="n">${nf(o.real, 2)}</td><td class="n">${o.qtd ? nf(o.qtd, 2) : '—'}</td><td class="n">${o.qtd ? nf(Math.max(0, o.qtd - o.real), 2) : '—'}</td><td class="n"><b>${o.qtd ? pc(Math.min(o.real / o.qtd, 1)) : '—'}</b></td></tr>`;
      });
    });
  } else {
    cabProd = '<th>Atividade</th><th>Un.</th><th class="n">Contratado</th><th class="n">Produção</th><th class="n">% da produção</th><th class="n">Acumulado anterior</th><th class="n">Acumulado total</th><th class="n">Saldo</th><th class="n">% executada (acumulado total)</th><th class="n">Produzido (R$)</th>';
    prod.forEach(p => {
      tProd += `<tr class="grupo"><td colspan="10"><b>${esc(p.emp)}</b> <span class="nota">· contratado de cada atividade da empresa</span></td></tr>`;
      p.itens.forEach(x => {
        tProd += `<tr class="grupo2"><td colspan="10"><b>${esc(x.it.item)}</b> ${esc(cap(x.it.desc))}</td></tr>`;
        x.ats.forEach(t => {
          const qtd = Number(t.a.qtd) || 0;
          tProd += `<tr><td>${esc(t.a.atividade)}</td><td>${esc(t.a.unidade || '')}</td><td class="n">${qtd ? nf(qtd, 2) : '—'}</td><td class="n"><b>${nf(t.per, 2)}</b></td><td class="n">${qtd ? pc(t.per / qtd) : '—'}</td><td class="n">${nf(Math.max(0, t.real - t.per), 2)}</td><td class="n">${nf(t.real, 2)}</td><td class="n">${qtd ? nf(Math.max(0, qtd - t.real), 2) : '—'}</td><td class="n"><b>${pc(t.pct)}</b></td><td class="n">${rs2(t.per * t.preco.unit)}</td></tr>`;
        });
      });
    });
  }
  const apHtml = aps.length ? `<h3>Apontamentos de montagem</h3><table><thead><tr><th>Empresa</th><th>Apontado no mapa</th></tr></thead><tbody>${aps.map(a => `<tr><td>${esc(a.emp)}</td><td>${esc(a.texto)}</td></tr>`).join('')}</tbody></table>` : '';

  const mapasHtml = await rdoMapasHtml(dia).catch(e => { console.error('RDO mapas', e); return ''; });

  // 2. efetivo
  const tEfet = efet.map(e => `<tr class="grupo"><td colspan="2"><b>${esc(e.emp)}</b></td><td class="n"><b>${nf(e.total, 0)}</b></td></tr>${e.linhas.map(l => `<tr><td></td><td>${esc(l.funcao)}${l.obs ? ` <span class="nota">${esc(l.obs)}</span>` : ''}</td><td class="n">${nf(l.qtd, 0)}</td></tr>`).join('')}`).join('');

  // 3. máquinas
  const linhasMaq = maq.filter(m => gestao || !ganNorm(m.uso).includes('ABASTECIMENTO') || (m.custo || 0) > 0);
  const tMaq = linhasMaq.map(m => `<tr><td><b>${esc(m.equipamento)}</b></td><td>${esc(m.empresa || '—')}</td><td>${esc(m.uso || '—')}</td><td class="n">${m.qtd ? nf(m.qtd, 2) : '—'}</td><td>${esc(m.operTxt || '—')}</td>${gestao ? `<td class="n">${m.litros ? nf(m.litros, 1) + ' L' : '—'}</td><td class="n">${rs2((m.custo || 0) + (m.comb || 0))}</td>` : ''}</tr>`).join('');

  const mctl = rdoMaquinasControle(maq, dia);
  const mensaisSemLanc = mctl.linhas.filter(l => (l.mensal || l.auto) && l.no === 'USADA' && !l.lancada);   // locação mensal ou perfiladeira com avanço, em uso sem lançamento no dia
  const tMensais = mensaisSemLanc.map(l => `<tr><td><b>${esc(l.nome)}</b></td><td>${esc(l.resp || '—')}</td><td>${l.auto ? 'USO AUTOMÁTICO (perfilagem de telhas com avanço)' : 'LOCAÇÃO MENSAL (em uso)'}</td><td class="n">—</td><td>—</td>${gestao ? '<td class="n">—</td><td class="n">—</td>' : ''}</tr>`).join('');
  const corNo = { 'USADA': 'vd', 'PARADA': 'vm', 'SÓ ABASTECIDA': 'am', 'MANUTENÇÃO': 'am' };
  const tAtivas = mctl.linhas.map(l => `<tr><td><b>${esc(l.nome)}</b></td><td>${esc(l.tipo || '—')}</td><td>${esc(l.resp || '—')}</td>${gestao ? `<td>${esc(l.cobranca || '—')}</td>` : ''}<td>${esc(l.situacao)}</td><td><span class="farol f-${corNo[l.no] === 'vd' ? 'verde' : corNo[l.no] === 'vm' ? 'vermelho' : 'amarelo'}">${esc(l.no)}</span></td></tr>`).join('');

  // 4. fotos (embutidas)
  const uris = await Promise.all(fotos.map(f => rdoFotoDataUri(f.linha).catch(() => '')));
  const chk = await rdoChecklistDia(dia), insp = await rdoInspecoesDia(dia), nFotos = fotos.length + insp.fotos.length;
  const tFotos = fotos.map((f, i) => `<figure><div class="rdo-quadro">${uris[i] ? `<img src="${uris[i]}" alt="Foto ${i + 1}">` : '<div class="rdo-sem" style="padding:30px">foto indisponível</div>'}</div><figcaption><b>Foto ${i + 1} de ${nFotos}</b><span>${f.legenda ? esc(f.legenda) : '<i class="rdo-sem">sem comentário</i>'}</span></figcaption></figure>`).join('')
    + insp.fotos.map((f, k) => `<figure><div class="rdo-quadro">${f.uri ? `<img src="${f.uri}" alt="Foto ${fotos.length + k + 1}">` : '<div class="rdo-sem" style="padding:30px">foto indisponível</div>'}</div><figcaption><b>Foto ${fotos.length + k + 1} de ${nFotos}</b><span>Inspeção de frentes ${esc(f.codigo)}${f.legenda || f.desc ? ' · ' + esc(f.legenda || f.desc) : ''}</span></figcaption></figure>`).join('');

  // gestão: impactos em aberto (só a informação)
  const imp = gestao ? rdoImpactosAbertos(dia) : [];
  const sols = gestao ? await rdoSolicitacoesEnviadas(dia) : null;
  const tImp = imp.map(i => `<tr><td>${esc(i.data ? fdA(i.data) : '—')}</td><td>${esc(i.servico || '—')}</td><td>${esc(i.empresas || '—')}</td><td>${esc(i.setor || '—')}</td><td>${esc(i.motivo || '—')}${i.paralisacao ? `<br><span class="nota">${esc(i.paralisacao)}</span>` : ''}</td><td>${esc(i.tempo || '—')}${i.quando ? ` · ${esc(i.quando)}` : ''}</td></tr>`).join('');

  const corpo = `${RDO_CSS}<section class="emp-sec"><div class="pag">
    <h1>${esc((D.obra && D.obra.nome) || '')}</h1><p class="sub-cab">${esc(rdoDiaTxt(dia))}${rdoClimaTxt(info) ? ` · Clima: ${esc(rdoClimaTxt(info))}` : ''}</p>
    ${(() => { const v = rdoValidacao(dia); return v ? `<p class="rdo-selo ok">✔ RDO VALIDADO — ${esc(rdoTxtValidacao(v))}</p>` : '<p class="rdo-selo">RASCUNHO — este RDO ainda não foi validado pelo administrador.</p>'; })()}
    <div class="cards">
      ${card('Atividades com produção', nf(nAtiv, 0), `${nf(prod.length, 0)} empresa(s)`, 'vd')}
      ${card('Efetivo no dia', nf(totEfet, 0), `${nf(efet.length, 0)} empresa(s)`, 'az')}
      ${card('Máquinas usadas / ativas', `${nf(mctl.nUsadas, 0)} / ${nf(mctl.nAtivas, 0)}`, `${nf(mctl.nParadas, 0)} ativa(s) parada(s)${mctl.nManut ? ` · ${nf(mctl.nManut, 0)} em manutenção` : ''} · mensais sempre em uso`, 'am')}
      ${card('Fotos', nf(fotos.length, 0), rem.length ? `${nf(rem.length, 0)} remessa(s) chegaram` : 'sem chegada de remessa', 'vm')}
      ${gestao ? card('Produzido no dia', rs2(produzido), 'medição estimada (qtd × preço do BM)', 'vd') : ''}
      ${gestao ? card('Gasto no dia', rs2(gastoEq + gastoComb), `equipamentos ${rs2(gastoEq)} + combustível ${rs2(gastoComb)}`, 'vm') : ''}
    </div>
    ${(gestao ? info.obs_cliente || info.obs_gestao : info.obs_cliente) ? `<h2>Observações do dia</h2>${info.obs_cliente ? `<p>${esc(info.obs_cliente).replace(/\n/g, '<br>')}</p>` : ''}${gestao && info.obs_gestao ? `<p><b>Gestão:</b> ${esc(info.obs_gestao).replace(/\n/g, '<br>')}</p>` : ''}` : ''}
    <h2>${gestao ? 'Produção do dia por empresa e atividade' : 'Produção do dia e avanço acumulado por empresa'}</h2>
    <table><thead><tr>${cabProd}</tr></thead><tbody>${tProd || vazio(gestao ? 10 : 8, 'Nenhuma produção lançada neste dia.')}</tbody>
      ${gestao && prod.length ? `<tfoot><tr><th colspan="9">Total produzido no dia (medição estimada)</th><th class="n">${rs2(produzido)}</th></tr></tfoot>` : ''}</table>
    ${gestao ? '' : '<p class="nota">Cada linha identifica a atividade e a empresa que teve avanço no dia. A contagem usa as mesmas quantidades salvas em Lançamentos; atividades de empresas diferentes são contadas separadamente.</p>'}
    ${gestao ? apHtml : ''}
    ${mapasHtml}
    <h2>Efetivo</h2>
    <table><thead><tr><th>Empresa</th><th>Função</th><th class="n">Pessoas</th></tr></thead><tbody>${tEfet || vazio(3, 'Sem efetivo lançado neste dia.')}</tbody>${efet.length ? `<tfoot><tr><th colspan="2">Total do dia</th><th class="n">${nf(totEfet, 0)}</th></tr></tfoot>` : ''}</table>
    <h2>Máquinas ativas na obra</h2>
    <table><thead><tr><th>Equipamento</th><th>Tipo</th><th>Empresa</th>${gestao ? '<th>Cobrança</th>' : ''}<th>Situação</th><th>No dia</th></tr></thead><tbody>${tAtivas || vazio(gestao ? 6 : 5, 'Nenhum equipamento ativo no cadastro de Equipamentos.')}</tbody>
      <tfoot><tr><th colspan="${gestao ? 4 : 3}">Ativas: ${nf(mctl.nAtivas, 0)} · em manutenção: ${nf(mctl.nManut, 0)}</th><th colspan="2">Usadas no dia: ${nf(mctl.nUsadas, 0)} · paradas: ${nf(mctl.nParadas, 0)}</th></tr></tfoot></table>
    ${mctl.foraCadastro ? `<p class="nota">${nf(mctl.foraCadastro, 0)} máquina(s) usada(s) no dia não está(ão) no cadastro de Equipamentos (aparecem só na lista de usadas).</p>` : ''}
    <h2>Máquinas usadas no dia</h2>
    <table><thead><tr><th>Equipamento</th><th>Empresa</th><th>Uso</th><th class="n">Qtd.</th><th>Operador</th>${gestao ? '<th class="n">Litros</th><th class="n">Gasto (R$)</th>' : ''}</tr></thead><tbody>${tMaq + tMensais || vazio(gestao ? 7 : 5, 'Nenhum equipamento com uso lançado neste dia.')}</tbody>
      ${gestao && linhasMaq.length ? `<tfoot><tr><th colspan="6">Gasto de equipamentos e combustível lançado no dia</th><th class="n">${rs2(gastoEq + gastoComb)}</th></tr></tfoot>` : ''}</table>
    <p class="nota">Equipamento de cobrança MENSAL conta sempre como em uso; só os de cobrança diária ou por hora aparecem como parados. A perfiladeira conta como em uso quando a perfilagem de telhas teve avanço no dia e como parada quando não teve.${gestao ? ' A locação mensal não é rateada por dia: só entram os usos e abastecimentos lançados no dia.' : ''}</p>
    <h2>Chegada de material</h2>
    ${rem.length ? `<p>Remessa(s) que chegaram na obra neste dia: <b>${rem.map(esc).join('</b>, <b>')}</b>.</p>` : '<p class="rdo-sem">Nenhuma remessa chegou na obra neste dia.</p>'}
    ${rdoChecklistHtml(chk)}
    ${rdoInspecoesHtml(insp)}
    ${gestao ? rdoSolicitacoesHtml(sols) : ''}
    ${gestao ? `<h2>Impactos em aberto</h2>
    <table><thead><tr><th>Data</th><th>Serviço</th><th>Empresa(s)</th><th>Setor</th><th>Motivo</th><th>Tempo</th></tr></thead><tbody>${tImp || vazio(6, 'Nenhum impacto em aberto.')}</tbody></table>` : ''}
    <h2>Registro fotográfico</h2>
    ${nFotos ? `<div class="rdo-fotos">${tFotos}</div>` : '<p class="rdo-sem">Sem fotos neste dia.</p>'}
  </div></section>`;
  return tplDocumento({ titulo: gestao ? 'RDO — Gestão' : 'Relatório Diário de Obra (RDO)', subtitulo: `${(D.obra && D.obra.nome) || ''} — ${rdoDiaTxt(dia)}`,
    meta: gestao ? 'Uso interno: produção, efetivo, máquinas ativas e usadas, financeiro do dia, inspeção de frentes, solicitações enviadas, impactos em aberto e fotos' : 'Produção, efetivo, máquinas, remessas, inspeção de frentes e fotos do dia', corpo, publico: gestao ? 'gestao' : 'cliente' });
}

// ------------------------------------------------------------ REGISTRO DO ENVIO DO RDO DA GESTÃO AO REDMINE
const rdoRedmineDados = () => (M && M.rdo_redmine) || null;
function rdoRedmineLogHtml(dia) {   // só o resultado: "Tarefa #N" em verde ou "Falha no envio: erro" em vermelho
  const R = rdoRedmineDados();
  if (!R) return '';
  const lista = ((R.envios || {})[dia] || []), legado = (R.tarefas || {})[dia];
  let ok = null; lista.forEach(x => { if (x.ok && x.tarefa) ok = x; });
  if (!ok && legado) ok = { tarefa: legado, url: R.base ? R.base + '/issues/' + legado : '' };
  if (ok) {
    const t = `Tarefa #${esc(ok.tarefa)}`;
    return `<div class="rdo-rm-ok">✔ ${ok.url && /^https:\/\/[^\s"'<>]+\/issues\/\d+$/.test(ok.url) ? `<a href="${esc(ok.url)}" target="_blank" rel="noopener noreferrer">${t}</a>` : t}</div>`;
  }
  const ult = lista[lista.length - 1];
  if (ult && !ult.ok) return `<div class="rdo-rm-falha">✖ Falha no envio: ${esc(String(ult.erro || 'erro não informado pelo servidor').slice(0, 220))}</div>`;
  return '';
}
function rdoRedmineLogAnotar(dia, log) {   // guarda a tentativa na tela sem recarregar os dados
  if (!log || !M) return;
  const R = M.rdo_redmine = M.rdo_redmine || { envios: {}, tarefas: {}, base: '' };
  const env = R.envios = R.envios || {};
  (env[dia] = env[dia] || []).push(log);
  const el = document.getElementById('rdoRedmineLog');
  if (el && rdoDia() === dia) el.innerHTML = rdoRedmineLogHtml(dia);
}

const RDO_REDMINE_CONFIG = 'rdo-redmine-of198-09-montagem-v1'; // apenas para preencher a configuração antiga na primeira abertura
function rdoLerConfigRedmine() {
  try { return JSON.parse(localStorage.getItem(RDO_REDMINE_CONFIG)) || {}; } catch { return {}; }
}
async function rdoRedmineChamar(acao, dados = {}) {
  const r = await fetch('rdo_redmine.php', { method:'POST', cache:'no-store', headers:{ 'Content-Type':'application/json', 'X-CSRF-Token':window.CSRF_TOKEN || '' }, body:JSON.stringify({ acao, ...dados }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || 'Não foi possível consultar o Redmine.'); return j;
}
async function rdoEnviarRedmineConfigurado(btn) {
  if (btn.disabled) return; btn.disabled = true;
  try {
    const cfg = (await rdoRedmineChamar('config')).config;
    if (!cfg) { await rdoConfigurarRedmine(); return; }
    const dados = new FormData(); dados.set('config_hash', cfg.hash);
    await rdoEnviarRedmine(btn, rdoDia(), dados);
  } catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; }
}
async function rdoConfigurarRedmine() {
  if (typeof redmineConfiguracao !== 'function') { toast('Atualize o sistema para carregar a configuração do Redmine.', true); return null; }
  const cfg = await redmineConfiguracao({ chamar:rdoRedmineChamar, titulo:'Configurar envio do RDO ao Redmine', legado:rdoLerConfigRedmine(), padroes: {
    projeto_identificador:'of198-09-montagem', assunto:'RDO Gestão · {data}', descricao:'Relatório Diário de Obra de {data}. Consulte o PDF anexo.', prazo:1,
    ajuda:'Use {data} e {obra}. Escolha o projeto e, se necessário, o subprojeto para os próximos RDOs. Tarefas já enviadas mantêm o destino original.',
  } });
  if (cfg) toast('Configuração de envio do RDO salva.'); return cfg;
}

async function rdoEnviarRedmine(btn, dia, formulario) {
  btn.disabled = true;
  let anotado = false;
  try {
    const html = await rdoHtml(dia, 'gestao');
    const pdf = await relPdfGerar(html, `RDO-gestao-${dia}.html`, `RDO Gestão · ${fdA(dia)}`, undefined, { blob: true });
    formulario.set('pdf', pdf.blob, `RDO-gestao-${dia}.pdf`);
    const resposta = await fetch(`rdo_redmine.php?data=${encodeURIComponent(dia)}`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' },
      body: formulario
    });
    const dados = await resposta.json().catch(() => ({ erro: 'Resposta inválida do servidor (HTTP ' + resposta.status + ').' }));
    if (dados.log) { rdoRedmineLogAnotar(dia, dados.log); anotado = true; }
    if (!resposta.ok) throw new Error(dados.erro || 'Falha ao enviar o RDO ao Redmine.');
    if (!/^https:\/\/redmine\.rotula\.com\.br\/issues\/\d+$/.test(dados.url)) throw new Error('O Redmine retornou um endereço inválido.');
    toast(dados.existente ? 'Este RDO já tem tarefa no Redmine.' : 'Enviado ao Redmine.');
    const det = document.querySelector('details.rdo-menu:has(#rdoRedmineLog)');
    if (det && rdoDia() === dia) det.open = true;
  } catch (e) {
    toast(e.message, true);
    if (!anotado) rdoRedmineLogAnotar(dia, { ok: false, erro: msgAmigavel(e.message) });   // falha antes do servidor registrar (PDF, rede…)
    const det = document.querySelector('details.rdo-menu:has(#rdoRedmineLog)');
    if (det && rdoDia() === dia) det.open = true;
  } finally {
    btn.disabled = false;
  }
}

async function rdoGerar(modo) {
  const dia = rdoDia(), btn = document.getElementById(modo === 'gestao' ? 'btnRdoGestao' : 'btnRdoCliente'), rot = btn.textContent;
  btn.disabled = true; btn.textContent = 'Montando…';
  try {
    reAbrirPrevia(await rdoHtml(dia, modo), `RDO-${modo === 'gestao' ? 'gestao' : 'cliente'}-${dia}.html`, `RDO ${modo === 'gestao' ? 'da gestão' : 'do cliente'} · ${fdA(dia)}`);
  } catch (e) { console.error(e); toast('Não foi possível gerar o RDO: ' + (e.message || e), true); }
  finally { btn.disabled = false; btn.textContent = rot; }
}

// ------------------------------------------------------------ REGISTRO POR PERÍODO (vários dias num só relatório)
const RDO_PER_MAX = 62;
function rdoDiasEntre(ini, fim) { const l = []; for (let d = ini; d <= fim && l.length < RDO_PER_MAX; d = add(d, 1)) l.push(d); return l; }
async function rdoFotosEmLote(fotos) {   // 3 por vez, para o servidor não recusar dezenas de pedidos simultâneos
  const out = new Array(fotos.length).fill('');
  let i = 0;
  const trab = async () => { while (i < fotos.length) { const k = i++; for (let t = 0; t < 3 && !out[k]; t++) { try { out[k] = await rdoFotoDataUri(fotos[k].linha); } catch (e) { await new Promise(r => setTimeout(r, 400 * (t + 1))); } } } };
  await Promise.all([trab(), trab(), trab()]);
  return out;
}
async function rdoPeriodoHtml(ini, fim, modo) {
  await tplLogosCarregar();
  try { const j = await fetch(API + 'estoque-planilha', { cache: 'no-store' }).then(r => r.ok ? r.json() : null); if (j) EP = j; } catch (e) { /* segue */ }
  const gestao = modo === 'gestao', dias = rdoDiasEntre(ini, fim), pc = v => nf(v * 100, 1) + '%';
  const card = (rot, val, sub, cls) => `<div class="card ${cls}"><div class="rot">${rot}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;
  // produção total do período
  const prod = rdoProducao(ini, fim);
  let tProd = '', cabProd;
  if (!gestao) {
    const som = rdoProducaoSomada(fim, prod);
    cabProd = '<th>Atividade</th><th>Un.</th><th class="n">Produção</th><th class="n">Acumulado anterior</th><th class="n">Acumulado total</th><th class="n">Contratado</th><th class="n">Saldo</th><th class="n">% do total acumulado</th>';
    som.itens.forEach(g => {
      tProd += `<tr class="grupo2"><td colspan="8"><b>${esc(g.item)}</b> ${esc(cap(g.desc))}</td></tr>`;
      g.ats.forEach(o => { tProd += `<tr><td>${esc(o.atividade)}${o.emps.length ? ` <span class="nota">(${esc(o.emps.join(' + '))})</span>` : ''}</td><td>${esc(o.unidade)}</td><td class="n"><b>${nf(o.per, 2)}</b></td><td class="n">${nf(Math.max(0, o.real - o.per), 2)}</td><td class="n">${nf(o.real, 2)}</td><td class="n">${o.qtd ? nf(o.qtd, 2) : '—'}</td><td class="n">${o.qtd ? nf(Math.max(0, o.qtd - o.real), 2) : '—'}</td><td class="n"><b>${o.qtd ? pc(Math.min(o.real / o.qtd, 1)) : '—'}</b></td></tr>`; });
    });
  } else {
    cabProd = '<th>Atividade</th><th>Un.</th><th class="n">Contratado</th><th class="n">Produção</th><th class="n">% da produção</th><th class="n">Acumulado anterior</th><th class="n">Acumulado total</th><th class="n">Saldo</th><th class="n">% executada (acumulado total)</th><th class="n">Produzido (R$)</th>';
    prod.forEach(p => {
      tProd += `<tr class="grupo"><td colspan="10"><b>${esc(p.emp)}</b></td></tr>`;
      p.itens.forEach(x => {
        tProd += `<tr class="grupo2"><td colspan="10"><b>${esc(x.it.item)}</b> ${esc(cap(x.it.desc))}</td></tr>`;
        x.ats.forEach(t => { const q = Number(t.a.qtd) || 0; tProd += `<tr><td>${esc(t.a.atividade)}</td><td>${esc(t.a.unidade || '')}</td><td class="n">${q ? nf(q, 2) : '—'}</td><td class="n"><b>${nf(t.per, 2)}</b></td><td class="n">${q ? pc(t.per / q) : '—'}</td><td class="n">${nf(Math.max(0, t.real - t.per), 2)}</td><td class="n">${nf(t.real, 2)}</td><td class="n">${q ? nf(Math.max(0, q - t.real), 2) : '—'}</td><td class="n"><b>${pc(t.pct)}</b></td><td class="n">${rs2(t.per * t.preco.unit)}</td></tr>`; });
      });
    });
  }
  const produzido = soma0(prod, p => p.medicao);
  const eq = gestao ? (() => { try { return relEquipDados('geral', ini, fim, 'todos'); } catch (e) { return { empresas: [] }; } })() : null;
  const gasto = eq ? soma0(eq.empresas, e => (e.custo || 0) + (e.comb || 0)) : 0;
  // dia a dia
  const porDia = dias.map(d => ({ d, info: rdoInfo(d) || {}, efet: soma0(rdoEfetivo(d), e => e.total), rem: rdoRemessas(d), fotos: rdoFotos(d), val: rdoValidacao(d) }));
  const todasFotos = porDia.flatMap(x => x.fotos), uris = await rdoFotosEmLote(todasFotos), uriDe = new Map(todasFotos.map((f, i) => [f.linha, uris[i]]));
  const efetDias = porDia.filter(x => x.efet > 0), pico = efetDias.reduce((m, x) => Math.max(m, x.efet), 0);
  const remPer = [...new Set(porDia.flatMap(x => x.rem))];
  const nVal = porDia.filter(x => x.val).length, falhas = todasFotos.filter(f => !uriDe.get(f.linha)).length;
  const tDias = porDia.map(x => `<tr><td><b>${esc(fdA(x.d))}</b> <span class="nota">${esc(diaSemanaLonga(x.d))}</span></td><td>${esc(rdoClimaTxt(x.info) || '—')}</td><td class="n">${x.efet ? nf(x.efet, 0) : '—'}</td><td class="n">${x.fotos.length || '—'}</td><td>${x.rem.length ? esc(x.rem.join(', ')) : '—'}</td><td>${x.val ? '<span class="farol f-verde">VALIDADO</span>' : '<span class="farol f-amarelo">RASCUNHO</span>'}</td></tr>`).join('');
  const secDias = porDia.filter(x => x.info.obs_cliente || (gestao && x.info.obs_gestao) || x.fotos.length || rdoClimaTxt(x.info)).map(x => {
    const figs = x.fotos.map((f, i) => { const u = uriDe.get(f.linha); return `<figure><div class="rdo-quadro">${u ? `<img src="${u}" alt="Foto ${i + 1}">` : '<div class="rdo-sem" style="padding:30px">foto não carregou — gere o relatório de novo</div>'}</div><figcaption><b>Foto ${i + 1} de ${x.fotos.length}</b><span>${f.legenda ? esc(f.legenda) : '<i class="rdo-sem">sem comentário</i>'}</span></figcaption></figure>`; }).join('');
    return `<h2>${esc(rdoDiaTxt(x.d))}</h2>
      <p class="sub-cab">${rdoClimaTxt(x.info) ? `Clima: ${esc(rdoClimaTxt(x.info))} · ` : ''}Efetivo: ${nf(x.efet, 0)}${x.rem.length ? ` · Remessa(s): ${esc(x.rem.join(', '))}` : ''} · ${x.val ? '✔ ' + esc(rdoTxtValidacao(x.val)) : 'rascunho (não validado)'}</p>
      ${x.info.obs_cliente ? `<p>${esc(x.info.obs_cliente).replace(/\n/g, '<br>')}</p>` : ''}
      ${gestao && x.info.obs_gestao ? `<p><b>Gestão:</b> ${esc(x.info.obs_gestao).replace(/\n/g, '<br>')}</p>` : ''}
      ${!x.info.obs_cliente && !(gestao && x.info.obs_gestao) ? '<p class="rdo-sem">Sem observações neste dia.</p>' : ''}
      ${figs ? `<div class="rdo-fotos">${figs}</div>` : ''}`;
  }).join('');
  const per = `${fdA(ini)} a ${fdA(fim)}`;
  const corpo = `${RDO_CSS}<section class="emp-sec"><div class="pag">
    <h1>${esc((D.obra && D.obra.nome) || '')}</h1><p class="sub-cab">Registro do período: ${esc(per)} · ${nf(dias.length, 0)} dia(s)</p>
    <p class="rdo-selo ${nVal === dias.length ? 'ok' : ''}">${nVal === dias.length ? '✔ Todos os RDOs do período estão validados.' : `${nf(nVal, 0)} de ${nf(dias.length, 0)} dia(s) com RDO validado; os demais saem como rascunho.`}</p>
    ${falhas ? `<p class="rdo-selo">${nf(falhas, 0)} foto(s) não carregaram. Gere o relatório de novo.</p>` : ''}
    <div class="cards">
      ${card('Atividades com produção', nf(rdoProducaoSomada(fim, prod).n, 0), `${nf(prod.length, 0)} empresa(s)`, 'vd')}
      ${card('Efetivo médio por dia', efetDias.length ? nf(soma0(efetDias, x => x.efet) / efetDias.length, 1) : '—', `pico ${nf(pico, 0)} · ${nf(efetDias.length, 0)} dia(s) com lançamento`, 'az')}
      ${card('Fotos', nf(todasFotos.length, 0), `${nf(porDia.filter(x => x.fotos.length).length, 0)} dia(s) com foto`, 'vm')}
      ${card('Remessas que chegaram', nf(remPer.length, 0), remPer.length ? esc(remPer.join(', ')) : 'nenhuma no período', 'am')}
      ${gestao ? card('Produzido no período', rs2(produzido), 'medição estimada (qtd × preço do BM)', 'vd') : ''}
      ${gestao ? card('Gasto no período', rs2(gasto), 'equipamentos + combustível lançados', 'vm') : ''}
    </div>
    <h2>Produção total do período</h2>
    <table><thead><tr>${cabProd}</tr></thead><tbody>${tProd || `<tr><td colspan="${gestao ? 8 : 6}" class="vazio">Nenhuma produção lançada no período.</td></tr>`}</tbody>
      ${gestao && prod.length ? `<tfoot><tr><th colspan="7">Total produzido no período (medição estimada)</th><th class="n">${rs2(produzido)}</th></tr></tfoot>` : ''}</table>
    <h2>Resumo dia a dia</h2>
    <table><thead><tr><th>Dia</th><th>Clima</th><th class="n">Efetivo</th><th class="n">Fotos</th><th>Remessas</th><th>RDO</th></tr></thead><tbody>${tDias}</tbody></table>
    ${secDias || '<p class="rdo-sem">Nenhum dia do período tem observação ou foto.</p>'}
  </div></section>`;
  return tplDocumento({ titulo: gestao ? 'Registro do período — Gestão' : 'Registro do período (RDO)', subtitulo: `${(D.obra && D.obra.nome) || ''} — ${per}`,
    meta: gestao ? 'Uso interno: produção total, financeiro, observações e fotos de cada dia' : 'Produção total do período, observações e fotos de cada dia', corpo, publico: gestao ? 'gestao' : 'cliente' });
}
async function rdoGerarPeriodo(modo) {
  const ini = $('#rdoPerIni').value, fim = $('#rdoPerFim').value;
  if (!ehISO(ini) || !ehISO(fim)) { toast('Informe as datas de início e fim do período.', true); return; }
  if (fim < ini) { toast('A data final é anterior à inicial.', true); return; }
  if (add(ini, RDO_PER_MAX - 1) < fim) { toast(`O período pode ter no máximo ${RDO_PER_MAX} dias.`, true); return; }
  RDO.pIni = ini; RDO.pFim = fim;
  const btn = document.getElementById(modo === 'gestao' ? 'btnRdoPerGestao' : 'btnRdoPerCliente'), rot = btn.textContent;
  btn.disabled = true; btn.textContent = 'Montando…';
  try { reAbrirPrevia(await rdoPeriodoHtml(ini, fim, modo), `RDO-periodo-${modo}-${ini}_${fim}.html`, `Registro do período ${modo === 'gestao' ? 'da gestão' : 'do cliente'} · ${fdA(ini)} a ${fdA(fim)}`); }
  catch (e) { console.error(e); toast('Não foi possível gerar o registro do período: ' + (e.message || e), true); }
  finally { btn.disabled = false; btn.textContent = rot; }
}
document.addEventListener('change', ev => { if (ev.target.id === 'rdoPerIni') RDO.pIni = ev.target.value; else if (ev.target.id === 'rdoPerFim') RDO.pFim = ev.target.value; });
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('#btnRdoPerCliente, #btnRdoPerGestao');
  if (t) rdoGerarPeriodo(t.id === 'btnRdoPerGestao' ? 'gestao' : 'cliente');
});

// ------------------------------------------------------------ ENVIO DO RDO AO CLIENTE POR E-MAIL (depois de validado)
const rdoEmail = () => (M && M.rdo_email) || null;
function rdoEmailEnvios(dia) { const e = rdoEmail(); return e && e.admin ? ((e.envios || {})[dia] || []) : []; }
function rdoEnvioHtml(dia, val) {
  const e = rdoEmail(), admin = rdoEhAdmin();
  if (!e) return '';
  const cfg = e.admin ? e.cfg : null, dest = cfg ? cfg.destinatarios : [], cc = (cfg && cfg.copias) || [], auto = e.admin ? cfg.auto : e.auto;
  const env = rdoEmailEnvios(dia), ult = [...env].reverse().find(x => x.ok);
  const status = !auto && !(dest && dest.length) ? '<b>Envio ao cliente não configurado</b> <span>Informe o e-mail do cliente para receber o RDO assim que for validado.</span>'
    : auto ? `<b>✉ Envio automático LIGADO</b> <span>Ao validar o RDO, o relatório do cliente (PDF) é enviado para <b>${esc((dest || []).join(', ') || (e.n + ' destinatário(s)'))}</b>${cc.length ? ` · Cópias: ${esc(cc.join(', '))}` : ''}.</span>`
    : `<b>Envio automático desligado</b> <span>O RDO só vai ao cliente quando você clicar em “Enviar ao cliente agora”. Destino: <b>${esc((dest || []).join(', '))}</b>${cc.length ? ` · Cópias: ${esc(cc.join(', '))}` : ''}.</span>`;
  // histórico enxuto: só a última tentativa, em uma linha curta; as anteriores ficam recolhidas
  const quando = x => `${esc(fdA(String(x.em).slice(0, 10)).slice(0, 5))} às ${esc(String(x.em).slice(11, 16))}`;
  const motCurto = x => {
    const m = x.motivos && typeof x.motivos === 'object' ? Object.values(x.motivos).join(' ') : String(x.motivos || '');
    if (/535|login recusado|authentication/i.test(m)) return 'senha da caixa recusada';
    if (/timed? ?out|tempo esgotado|conectar|connect/i.test(m)) return 'sem conexão com o servidor de e-mail';
    const t = m.replace(/\s+/g, ' ').trim();
    return t ? (t.length > 70 ? t.slice(0, 70) + '…' : t) : 'erro no envio';
  };
  const linhaEnv = x => {
    const nPara = (x.para || []).length, nCc = (x.cc || []).length, nF = (x.falhas || []).length;
    return `<li class="${x.ok ? 'ok' : 'falha'}" title="${esc([...(x.para || []), ...(x.cc || [])].join(', '))}">${x.ok ? '✔ Enviado' : '✖ Falhou'} ${quando(x)}${x.por ? ` · ${esc(String(x.por).split(' ')[0])}` : ''}${x.auto ? ' (automático)' : ''}`
      + (x.ok ? ` · ${nPara} destinatário(s)${nCc ? ` + ${nCc} cópia(s)` : ''}${nF ? ` · ${nF} recusado(s)` : ''}${x.via === 'smtp' ? '' : ' · envio simples'}` : ` · ${esc(motCurto(x))}`) + '</li>';
  };
  const ultEnv = env.length ? env[env.length - 1] : null, antes = env.slice(0, -1).reverse();
  const hist = ultEnv ? `<ul class="rdo-envios">${linhaEnv(ultEnv)}</ul>${antes.length ? `<details class="rdo-envios-ant"><summary>${antes.length} tentativa(s) anterior(es)</summary><ul class="rdo-envios">${antes.slice(0, 8).map(linhaEnv).join('')}</ul></details>` : ''}` : '';
  const avisoSmtp = e.admin && !e.smtp ? `<div class="rdo-smtp-aviso"><b>⚠ Os e-mails estão saindo pelo envio simples do servidor (remetente ${esc(e.remetente || 'no-reply@')})</b>. Esse remetente não é uma caixa de e-mail real e os servidores de e-mail das empresas costumam barrar ou mandar para a quarentena, mesmo com o sistema mostrando “Enviado”. Crie uma caixa (ex.: rdo@mtecengenharia.net) em hPanel › E-mails e informe o e-mail e a senha dela em ${e.admin_geral ? '<a href="sistema.php?v=config#smtp">Painel administrativo › Configurações › E-mail de envio</a>' : 'Painel administrativo › Configurações › E-mail de envio (administrador geral)'}. Depois use “Reenviar vários dias”.</div>` : '';
  // última tentativa recusada pelo login da caixa (senha trocada no hPanel): mostra onde atualizar a senha
  const ultT = env.length ? env[env.length - 1] : null, txtMot = ultT && !ultT.ok ? JSON.stringify(ultT.motivos || '') : '';
  const avisoSenha = e.admin && ultT && !ultT.ok && /535|login recusado|authentication/i.test(txtMot) ? `<div class="rdo-smtp-aviso"><b>⚠ Senha da caixa ${esc(e.remetente || 'rdo@')} recusada.</b> ${e.admin_geral ? '<a class="btn primario" href="sistema.php?v=config#smtp">Atualizar a senha</a>' : 'Peça ao administrador geral para atualizar.'}</div>` : '';
  const resp = e.admin ? `<span class="nota" style="display:block;margin-top:4px">Sai pela caixa <b>${esc(e.remetente || '')}</b> em nome de <b>${esc(e.responsavel || '')}</b>; ${e.responder ? `quando o cliente clicar em “Responder”, a resposta vai para <b>${esc(e.responder)}</b>.` : '<b class="ruim-t">seu usuário não tem e-mail cadastrado: as respostas voltariam para a caixa de envio. Cadastre em Configurações › Meu perfil.</b>'}</span>` : '';
  return `<div class="bloco rdo-envio">
    <div class="rdo-valid-txt">${status}${resp}${avisoSmtp}${avisoSenha}${hist}</div>
    ${admin && e.admin ? `<div class="rdo-envio-botoes"><button class="btn" id="btnRdoEmailCfg"><span aria-hidden="true">⚙</span> Configurar e-mail</button>
      <button class="btn primario" id="btnRdoEmailEnviar" ${val ? '' : 'disabled title="Valide o RDO primeiro"'}><span aria-hidden="true">✉</span> ${ult ? 'Reenviar ao cliente' : 'Enviar ao cliente agora'}</button>
      <button class="btn" id="btnRdoEmailLote" ${(dest || []).length ? '' : 'disabled'}><span aria-hidden="true">✉</span> Reenviar vários dias</button></div>`
      : '<span class="nota">Só o administrador configura e envia.</span>'}
  </div>`;
}
function rdoResumoDia(dia) {   // números que aparecem no e-mail (nada de valores em R$)
  const info = rdoInfo(dia) || {}, prod = rdoProducao(dia), efet = rdoEfetivo(dia), maq = rdoMaquinas(dia);
  return { atividades: rdoProducaoSomada(dia, prod).n, efetivo: soma0(efet, e => e.total), maquinas: rdoMaquinasControle(maq, dia).nUsadas, remessas: rdoRemessas(dia).length, fotos: rdoFotos(dia).length, clima: rdoClimaTxt(info) };
}
async function rdoEmailPost(acao, corpo, extra = '', tipo = 'application/json') {
  const r = await fetch(`rdo_email.php?acao=${acao}${extra}`, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '', 'Content-Type': tipo }, body: corpo });
  const j = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
  if (!r.ok) throw new Error(j.erro || 'falha');
  return j;
}
let RDO_EMAIL_ENVIANDO = false;
async function rdoEnviarCliente(dia, auto, lote) {
  if (RDO_EMAIL_ENVIANDO && !lote) return false;
  RDO_EMAIL_ENVIANDO = true;
  let sucesso = false;
  const btn = document.getElementById('btnRdoEmailEnviar');
  if (btn) { btn.disabled = true; btn.textContent = 'Montando o PDF…'; }
  try {
    toast(auto ? 'RDO validado. Montando o PDF e enviando ao cliente… (alguns segundos)' : 'Montando o PDF do RDO…');
    const html = await rdoHtml(dia, 'cliente');
    const g = await relPdfGerar(html, `RDO-cliente-${dia}.html`, `RDO do cliente · ${fdA(dia)}`, (n, t) => { const b = document.getElementById('btnRdoEmailEnviar'); if (b) b.textContent = `Montando o PDF… ${n}/${t}`; }, { blob: true });
    const j = await rdoEmailPost('enviar', g.blob, `&data=${encodeURIComponent(dia)}&resumo=${encodeURIComponent(JSON.stringify(rdoResumoDia(dia)))}${auto ? '&auto=1' : ''}`, 'application/pdf');
    sucesso = true;
    if (lote) return { ok: true, j };
    await carregar();
    toast(`RDO enviado ao cliente: ${j.enviados.join(', ')}${(j.cc || []).length ? ` · cópia para ${j.cc.join(', ')}` : ''}${j.falhas.length ? ` (não aceito: ${j.falhas.join(', ')})` : ''}${j.via === 'smtp' ? '' : ' · ATENÇÃO: saiu pelo envio simples do servidor (sem caixa de e-mail configurada), pode ser barrado'}.`);
  } catch (e) { console.error(e); if (lote) return { ok: false, erro: e.message || String(e) }; toast('Não foi possível enviar o RDO ao cliente: ' + (e.message || e) + (auto ? ' Use “Enviar ao cliente agora” para tentar de novo.' : ''), true); }
  finally { if (!lote) { RDO_EMAIL_ENVIANDO = false; try { await carregar(); } catch (e) { /* tela já atualizada */ } } }
  return sucesso;
}

// Reenviar vários dias de uma vez (ex.: depois de configurar a caixa de e-mail de envio): só dias com RDO validado
function rdoEmailLoteAbrir() {
  const e = rdoEmail(); if (!e || !e.admin) return;
  const dias = Object.keys(M.rdo_validados || {}).filter(ehISO).sort().reverse();
  if (!dias.length) { toast('Nenhum RDO validado para enviar.', true); return; }
  let d = document.getElementById('dlgRdoEmailLote');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlgRdoEmailLote'; d.className = 'rdo-em-dlg'; document.body.appendChild(d); }
  const linha = dia => {
    const env = rdoEmailEnvios(dia), ult = [...env].reverse()[0];
    const sit = !ult ? 'nunca enviado' : `${ult.ok ? 'enviado' : 'falhou'} em ${fdA(String(ult.em).slice(0, 10))} ${String(ult.em).slice(11, 16)}${ult.via === 'smtp' ? ' (caixa de e-mail)' : ult.ok ? ' (envio simples — pode não ter chegado)' : ''}`;
    const marcar = !ult || ult.via !== 'smtp' || !ult.ok;
    return `<label class="rdo-lote-l"><input type="checkbox" value="${esc(dia)}" ${marcar ? 'checked' : ''}> <b>${esc(rdoDiaTxt(dia))}</b> <small>${esc(sit)}</small></label>`;
  };
  d.innerHTML = `<form method="dialog"><div class="bloco-cab"><h2>Reenviar RDOs ao cliente</h2><button type="button" class="btn-icone" data-lote-fechar aria-label="Fechar">×</button></div>
    <p class="nota">Cada dia marcado gera o PDF do RDO do cliente e envia UM e-mail para <b>${esc((e.cfg.destinatarios || []).join(', '))}</b>${(e.cfg.copias || []).length ? ` com cópia para <b>${esc(e.cfg.copias.join(', '))}</b>` : ''}. Vêm marcados os dias que nunca foram enviados ou que saíram pelo envio simples do servidor. ${e.smtp ? '' : '<b style="color:#b42318">A caixa de e-mail de envio ainda não está configurada: os e-mails podem continuar sendo barrados.</b>'}</p>
    <div class="rdo-lote-acoes"><button type="button" class="btn" data-lote-todos>Marcar todos</button> <button type="button" class="btn" data-lote-nenhum>Desmarcar todos</button></div>
    <div class="rdo-lote-lista">${dias.map(linha).join('')}</div>
    <div id="rdoLoteProg" class="nota"></div>
    <div class="acoes"><span class="espaco"></span><button type="button" class="btn" data-lote-fechar>Fechar</button><button type="button" class="btn primario" data-lote-enviar>Enviar os dias marcados</button></div></form>`;
  d.showModal();
}
async function rdoEmailLoteEnviar() {
  const d = document.getElementById('dlgRdoEmailLote'); if (!d || RDO_EMAIL_ENVIANDO) return;
  const dias = [...d.querySelectorAll('.rdo-lote-lista input:checked')].map(i => i.value).sort();
  if (!dias.length) { toast('Marque ao menos um dia.', true); return; }
  if (!confirm(`Enviar ${dias.length} RDO(s) ao cliente agora? Cada um leva alguns segundos.`)) return;
  const prog = d.querySelector('#rdoLoteProg'), btn = d.querySelector('[data-lote-enviar]');
  btn.disabled = true; RDO_EMAIL_ENVIANDO = true;
  const ok = [], falha = [];
  try {
    for (let i = 0; i < dias.length; i++) {
      prog.textContent = `Enviando ${i + 1} de ${dias.length}: ${fdA(dias[i])}…`;
      const r = await rdoEnviarCliente(dias[i], false, true);
      if (r && r.ok) ok.push(dias[i]); else falha.push(`${fdA(dias[i])} (${(r && r.erro) || 'falha'})`);
    }
  } finally { RDO_EMAIL_ENVIANDO = false; btn.disabled = false; }
  prog.innerHTML = `<b>${ok.length} enviado(s)</b>${falha.length ? ` · <b style="color:#b42318">${falha.length} falhou(aram):</b> ${esc(falha.join('; '))}` : ''}.`;
  toast(`${ok.length} RDO(s) enviado(s) ao cliente${falha.length ? `, ${falha.length} falhou(aram)` : ''}.`, !!falha.length);
  try { await carregar(); } catch (e) { /* segue */ }
}
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('#btnRdoEmailLote, [data-lote-fechar], [data-lote-todos], [data-lote-nenhum], [data-lote-enviar]');
  if (!t) return;
  const d = document.getElementById('dlgRdoEmailLote');
  if (t.id === 'btnRdoEmailLote') rdoEmailLoteAbrir();
  else if (t.dataset.loteFechar !== undefined) { if (!RDO_EMAIL_ENVIANDO && d) d.close(); }
  else if (t.dataset.loteTodos !== undefined) d.querySelectorAll('.rdo-lote-lista input').forEach(i => { i.checked = true; });
  else if (t.dataset.loteNenhum !== undefined) d.querySelectorAll('.rdo-lote-lista input').forEach(i => { i.checked = false; });
  else if (t.dataset.loteEnviar !== undefined) rdoEmailLoteEnviar();
});
function rdoEmailAbrirCfg() {
  const e = rdoEmail(); if (!e || !e.admin) return;
  const c = e.cfg, d = $('#dlgRdoEmail');
  $('#rdoEmDest').value = (c.destinatarios || []).join('\n');
  $('#rdoEmCc').value = (c.copias || []).join('\n');
  $('#rdoEmAuto').checked = !!c.auto; $('#rdoEmCopia').checked = !!c.copia;
  $('#rdoEmAssunto').value = c.assunto; $('#rdoEmMsg').value = c.mensagem;
  $('#rdoEmPrevia').innerHTML = '<p class="nota">Clique em “Ver como o cliente recebe” para visualizar o e-mail.</p>';
  d.showModal();
}
async function rdoEmailSalvar(ev) {
  if (ev) ev.preventDefault();
  try {
    await rdoEmailPost('config', JSON.stringify({ destinatarios: $('#rdoEmDest').value, copias: $('#rdoEmCc').value, auto: $('#rdoEmAuto').checked, copia: $('#rdoEmCopia').checked, assunto: $('#rdoEmAssunto').value, mensagem: $('#rdoEmMsg').value }));
    $('#dlgRdoEmail').close(); await carregar(); toast('Envio do RDO ao cliente configurado.');
  } catch (e) { toast(e.message, true); }
}
async function rdoEmailPrevia() {
  const box = $('#rdoEmPrevia'); box.innerHTML = '<p class="nota">Montando…</p>';
  try {
    const j = await rdoEmailPost('previa', JSON.stringify({ data: rdoDia(), resumo: rdoResumoDia(rdoDia()), assunto: $('#rdoEmAssunto').value, mensagem: $('#rdoEmMsg').value }));
    const dest = $('#rdoEmDest').value.split(/[\s,;]+/).filter(Boolean);
    box.innerHTML = `<div class="rdo-em-cab"><div><b>Para:</b> ${esc(dest.join(', ') || '— informe o e-mail do cliente —')}</div>${(() => { const cc = $('#rdoEmCc').value.split(/[\s,;]+/).filter(Boolean); return cc.length ? `<div><b>Cc:</b> ${esc(cc.join(', '))}</div>` : ''; })()}<div><b>Assunto:</b> ${esc(j.assunto)}</div><div><b>De:</b> ${esc(j.de_nome || '')} &lt;${esc(rdoEmail()?.remetente || 'caixa de envio')}&gt;</div><div><b>Responder para:</b> ${esc(j.replyto || 'a caixa de envio (cadastre seu e-mail em Configurações › Meu perfil)')}</div><div><b>Anexo:</b> RDO-${esc(rdoDia())}.pdf</div></div><iframe class="rdo-em-frame" id="rdoEmFrame" title="Pré-visualização do e-mail"></iframe>`;
    $('#rdoEmFrame').srcdoc = j.html;
  } catch (e) { box.innerHTML = `<p class="nota" style="color:#b42318">${esc(e.message)}</p>`; }
}

async function rdoValidar(dia, retirar) {
  const msg = retirar ? `Retirar a validação do RDO de ${fdA(dia)}? O dia volta a aceitar envio e edição de informações.`
    : `Validar o RDO de ${fdA(dia)}? Clima, observações e fotos ficarão TRAVADOS (envio e edição) até o administrador retirar a validação.`;
  if (!confirm(msg)) return;
  try {
    const j = await postar(API + 'rdo/validar', { acao: retirar ? 'retirar' : 'validar', data: dia });
    M.rdo_validados = j.rdo_validados || {};
    await carregar();
    toast(retirar ? 'Validação retirada: o RDO pode ser editado de novo.' : 'RDO validado e travado.');
    const em = rdoEmail();
    if (!retirar && em && em.admin && em.cfg.auto && (em.cfg.destinatarios || []).length) rdoEnviarCliente(dia, true);   // envio automático ao cliente depois da validação
  } catch (e) { toast(e.message, true); }
}

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('#btnRdoEmailCfg, #btnRdoEmailEnviar, #btnRdoCliente, #btnRdoGestao, #btnRdoRedmine, #btnRdoRedmineCfg, [data-rdo-dia], [data-rdo-del], [data-rdo-validar], [data-rdo-retirar]');
  if (!t) return;
  if (t.dataset.rdoValidar) { rdoValidar(t.dataset.rdoValidar, false); return; }
  if (t.dataset.rdoRetirar) { rdoValidar(t.dataset.rdoRetirar, true); return; }
  if (t.id === 'btnRdoEmailCfg') rdoEmailAbrirCfg();
  else if (t.id === 'btnRdoEmailEnviar') { if (confirm(`Enviar o RDO de ${fdA(rdoDia())} (PDF) para o e-mail do cliente agora?`)) rdoEnviarCliente(rdoDia(), false); }
  else if (t.id === 'btnRdoCliente') rdoGerar('cliente');
  else if (t.id === 'btnRdoRedmineCfg') rdoConfigurarRedmine();
  else if (t.id === 'btnRdoRedmine') rdoEnviarRedmineConfigurado(t);
  else if (t.id === 'btnRdoGestao') rdoGerar('gestao');
  else if (t.dataset.rdoDia) rdoIrParaDia(add(rdoDia(), +t.dataset.rdoDia));
  else if (t.dataset.rdoDel) rdoExcluirFoto(+t.dataset.rdoDel);
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'rdoData' && ehISO(ev.target.value)) rdoIrParaDia(ev.target.value);
  else if (ev.target.id === 'rdoArq') { const l = [...ev.target.files]; ev.target.value = ''; if (l.length) rdoEnviar(l); }
  else if (['rdoClimaManha', 'rdoClimaTarde'].includes(ev.target.id)) rdoSalvarObs();
});
document.addEventListener('focusout', ev => {
  if (ev.target.id === 'rdoObsCli' || ev.target.id === 'rdoObsGes') rdoSalvarObs();
  else if (ev.target.dataset && ev.target.dataset.rdoLeg) rdoSalvarLegenda(ev.target);
});

document.addEventListener('submit', ev => { if (ev.target.id === 'rdoEmailForm') rdoEmailSalvar(ev); });
document.addEventListener('click', ev => {
  if (ev.target.closest('#rdoEmFechar, #rdoEmCancelar')) $('#dlgRdoEmail').close();
  else if (ev.target.closest('#rdoEmVer')) rdoEmailPrevia();
});
document.addEventListener('change', ev => {
  if (ev.target.name !== 'rdoAbrangencia') return;
  const periodo = ev.target.value === 'periodo';
  document.getElementById('rdoRelDia').hidden = periodo;
  document.getElementById('rdoRelPeriodo').hidden = !periodo;
});
document.addEventListener('click', ev => {
  for (const menu of document.querySelectorAll('.rdo-menu[open]')) {
    if (!menu.contains(ev.target)) menu.open = false;
  }
});
