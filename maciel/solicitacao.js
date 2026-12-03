'use strict';
// Suprimentos › Solicitação de material.
// Rascunho editável (itens do cadastro de Materiais, marcas do IFC ou o que falta numa área do Modelo 3D) → "Enviar ao Redmine"
// cria a tarefa e trava a solicitação → lista das registradas com o código ROT-SOL-AAAANN e o número da tarefa.

const SOL = {
  lista: null, carregando: false, erro: '', sub: 'edicao', atual: null, ver: 0, salvoVer: 0, salvando: false, timer: 0, salvoEm: '',
  podeEditar: false, podeEnviar: false, filtro: { txt: '', tipo: '', origem: '', falta: true }, buscaReg: '', dlg: null,
};
const SOL_URL = 'solicitacao.php';

async function solApi(acao, dados = {}) {
  const r = await fetch(SOL_URL, {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.CSRF_TOKEN || '' },
    body: JSON.stringify({ acao, ...dados }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.erro || 'Não foi possível falar com o servidor.');
  return j;
}

async function solCarregar() {
  if (SOL.carregando) return;
  SOL.carregando = true; SOL.erro = '';
  try {
    const j = await solApi('listar');
    SOL.lista = j.solicitacoes || []; SOL.podeEditar = !!j.pode_editar; SOL.podeEnviar = !!j.pode_enviar;
    if (SOL.atual && SOL.atual.id) {   // o rascunho aberto foi enviado/excluído em outro aparelho
      const s = SOL.lista.find(x => x.id === SOL.atual.id);
      if (!s || s.situacao !== 'rascunho') SOL.atual = null;
    }
  } catch (e) { SOL.erro = e.message; }
  SOL.carregando = false;
  solContador();
}

function solContador() {
  const c = document.getElementById('solCont');
  if (!c) return;
  const n = (SOL.lista || []).filter(s => s.situacao === 'rascunho').length;
  c.hidden = !n; c.textContent = n; c.title = n + ' solicitação(ões) em rascunho';
}

const solNum = v => { if (typeof v === 'number') return v; let t = String(v ?? '').trim(); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const n = Number(t); return isFinite(n) ? n : NaN; };
const solChave = it => String(it.tag || '').trim().toUpperCase() + '|' + String(it.nome || '').trim().toUpperCase();
const solKg = v => (Number(v) || 0) ? nf(v, 2) : '—';
const solData = s => s ? `${fdA(String(s).slice(0, 10))}${String(s).length > 10 ? ' ' + String(s).slice(11, 16) : ''}` : '—';

// Nome legível: produto + material/perfil (VIGA COBERTURA CH16X240; PARAF. Ø1/2" X 1 3/4" A307), sem repetir.
function solNomeItem(produto, material) {
  const p = String(produto || '').trim(), m = String(material || '').trim();
  if (!p) return m;
  if (!m || p.toUpperCase().includes(m.toUpperCase())) return p;
  if (m.toUpperCase().includes(p.toUpperCase())) return m;
  return p + ' ' + m;
}
/** Catálogo: todos os itens do cadastro de Materiais + marcas do IFC que não estão no cadastro + fixadores do projeto sem TAG. */
function solCatalogo() {
  const out = [], vistos = new Set();
  const base = typeof estMateriaisComCadastros === 'function' ? estMateriaisComCadastros() : [];
  const ehFix = m => (typeof ehFixador === 'function' ? ehFixador(m) : /FIXADOR/i.test(m.tipo_material || ''));
  base.forEach(m => {
    const tag = String(m.tag || '').trim();
    if (!tag) return;
    const k = tag.toUpperCase();
    if (vistos.has(k)) return;
    vistos.add(k);
    const plan = Number(m.planejado) || 0, ch = Number(m.chegou) || 0;
    out.push({ tag, nome: solNomeItem(m.produto, m.material) || tag, produto: m.produto || '', local: m.local || '', tipo: ehFix(m) ? 'fixador' : 'estrutura',
      origem: m.planejado_ifc || m.planejado_estr ? 'cadastro + IFC' : 'cadastro', peso_unit: Number(m.peso_unitario) || 0, planejado: plan, chegou: ch,
      falta: Math.max(0, plan - ch), un: m.unidade || 'un' });
  });
  (typeof vcEstruturaItens === 'function' ? vcEstruturaItens() : []).forEach(e => {
    const tag = String(e.tag || '').trim();
    if (!tag || vistos.has(tag.toUpperCase())) return;
    vistos.add(tag.toUpperCase());
    const plan = Number(e.planejado) || 0;
    out.push({ tag, nome: [e.produto, e.peca].filter(Boolean).join(' ') || tag, produto: e.produto || '', local: e.local || '', tipo: 'estrutura',
      origem: 'só IFC', peso_unit: Number(e.peso_unit) || 0, planejado: plan, chegou: 0, falta: plan, un: 'un' });
  });
  if (typeof vcProjetoItens === 'function' && typeof vcCadProjeto === 'function' && typeof vcAcharProjeto === 'function') {
    const cad = vcCadProjeto(base);
    vcProjetoItens().forEach(it => {
      if (vcAcharProjeto(it, cad)) return;   // já está no cadastro com TAG
      const plan = Number(it.planejado) || 0;
      out.push({ tag: '', nome: String(it.nome || ''), produto: 'FIXADOR', local: Object.keys(it.por_escopo || {}).slice(0, 2).join(' · '), tipo: 'fixador',
        origem: 'só IFC', peso_unit: Number(it.peso_unit) || 0, planejado: plan, chegou: 0, falta: plan, un: 'un' });
    });
  }
  return out;
}

function solCatPorChave() {
  const m = new Map();
  solCatalogo().forEach(c => { if (c.tag) m.set(c.tag.toUpperCase(), c); });
  return m;
}

function solNovaLocal(titulo = '') {
  return { id: 0, codigo: '', titulo, prazo: '', local_entrega: '', obs: '', itens: [], situacao: 'rascunho' };
}

function solMudou(redesenhar = false) {
  SOL.ver++;
  clearTimeout(SOL.timer);
  SOL.timer = setTimeout(() => solSalvar().catch(() => {}), 1200);
  if (redesenhar) renderSolicitacao(); else solStatusSalvo();
}

async function solSalvar() {
  clearTimeout(SOL.timer);
  const a = SOL.atual;
  if (!a || !SOL.podeEditar) return a;
  if (SOL.salvando) { await new Promise(r => setTimeout(r, 300)); return solSalvar(); }
  if (a.id && SOL.ver === SOL.salvoVer) return a;
  const v = SOL.ver;
  SOL.salvando = true; solStatusSalvo();
  try {
    const j = await solApi('salvar', { id: a.id || 0, titulo: a.titulo, prazo: a.prazo, local_entrega: a.local_entrega, obs: a.obs, itens: a.itens });
    const s = j.solicitacao;
    const novo = !a.id;
    a.id = s.id; a.codigo = s.codigo; a.criado_por = s.criado_por; a.criado_em = s.criado_em;
    if (SOL.ver === v) a.itens = s.itens;   // a lista limpa e somada pelo servidor (quando nada mudou durante a gravação)
    SOL.salvoVer = v; SOL.salvoEm = new Date().toTimeString().slice(0, 5); SOL.erroSalvar = '';
    const i = (SOL.lista || []).findIndex(x => x.id === s.id);
    if (SOL.lista) { if (i >= 0) SOL.lista[i] = s; else SOL.lista.unshift(s); }
    solContador();
    if (novo) { toast(`Solicitação ${s.codigo} criada (rascunho).`); if (abaAtual === 'estsol') renderSolicitacao(); }
  } catch (e) {
    SOL.erroSalvar = e.message; toast(e.message, true);
  } finally { SOL.salvando = false; solStatusSalvo(); }
  return a;
}

function solStatusSalvo() {
  const el = document.getElementById('solSalvo');
  if (!el || !SOL.atual) return;
  const pend = SOL.ver !== SOL.salvoVer || !SOL.atual.id;
  el.className = 'sol-salvo' + (SOL.erroSalvar ? ' erro' : pend ? ' pend' : '');
  el.textContent = SOL.salvando ? 'Salvando…' : SOL.erroSalvar ? 'Não salvo: ' + SOL.erroSalvar : pend ? 'Alterações ainda não salvas…' : `Rascunho salvo${SOL.salvoEm ? ' às ' + SOL.salvoEm : ''}`;
  solTotais();
}

/** Acrescenta itens ao rascunho aberto (cria um se não houver). Usado pelo catálogo e pelo Modelo 3D (mapeamento). */
async function solAdicionarItens(itens, origemTxt) {
  if (SOL.lista === null) await solCarregar();
  if (!SOL.podeEditar) { toast('Seu usuário só consulta Suprimentos: não pode montar solicitação.', true); return; }
  if (!SOL.atual) {
    SOL.atual = solNovaLocal(origemTxt && /mapeamento/.test(origemTxt) ? `Mapeamento 3D — ${fdA(hoje())}` : '');
    SOL.ver = SOL.salvoVer = 0;
  }
  const cat = solCatPorChave(), mapa = new Map(SOL.atual.itens.map((x, k) => [solChave(x), k]));
  let novos = 0, somados = 0;
  itens.forEach(it => {
    const c = it.tag ? cat.get(String(it.tag).toUpperCase()) : null;
    const linha = { tag: it.tag || '', nome: c ? c.nome : (it.nome || ''), un: it.un || c?.un || 'un', peso_unit: Number(it.peso_unit) || c?.peso_unit || 0,
      qtd: Number(it.qtd) || 1, origem: it.origem || (c ? 'cadastro' : 'manual'), local: it.local || c?.local || '', area: it.area || '', obs: it.obs || '' };
    const k = solChave(linha);
    if (mapa.has(k)) {
      const o = SOL.atual.itens[mapa.get(k)];
      o.qtd = Math.round((Number(o.qtd) + linha.qtd) * 1000) / 1000;
      if (!o.peso_unit && linha.peso_unit) o.peso_unit = linha.peso_unit;
      if (linha.area && !String(o.area || '').includes(linha.area)) o.area = [o.area, linha.area].filter(Boolean).join(' · ').slice(0, 200);
      somados++;
    } else { mapa.set(k, SOL.atual.itens.length); SOL.atual.itens.push(linha); novos++; }
  });
  SOL.sub = 'edicao';
  solMudou(false);
  if (abaAtual !== 'estsol') mudarAba('estsol'); else renderSolicitacao();
  toast(`${novos} item(ns) novo(s)${somados ? `, ${somados} somado(s) ao que já estava` : ''} na solicitação${origemTxt ? ' (' + origemTxt + ')' : ''}.`);
  solSalvar().catch(() => {});
}

function solTotais() {
  const a = SOL.atual, el = document.getElementById('solTotais');
  if (!a || !el) return;
  const kg = a.itens.reduce((s, x) => s + (Number(x.peso_unit) || 0) * (Number(x.qtd) || 0), 0);
  const pc = a.itens.reduce((s, x) => s + (Number(x.qtd) || 0), 0);
  el.innerHTML = `<b>${a.itens.length}</b> item(ns) · <b>${nf(pc, 2)}</b> peça(s)/unidade(s) · peso estimado <b>${kg >= 1000 ? nf(kg / 1000, 2) + ' t' : nf(kg, 1) + ' kg'}</b>`;
}

function renderSolicitacao() {
  const box = document.getElementById('solCorpo');
  if (!box) return;
  if (SOL.lista === null) {
    box.innerHTML = `<div class="bloco"><p class="vazio">${SOL.erro ? esc(SOL.erro) : 'Carregando as solicitações…'}</p></div>`;
    if (!SOL.carregando) solCarregar().then(() => { if (abaAtual === 'estsol') renderSolicitacao(); });
    return;
  }
  const subs = (typeof subsVisiveis === 'function' ? subsVisiveis('estsol', [['edicao', 'Solicitação em edição'], ['registradas', 'Solicitações registradas']]) : [['edicao'], ['registradas']]).map(x => x[0]);
  if (!subs.includes(SOL.sub)) SOL.sub = subs[0];
  const nReg = SOL.lista.filter(s => s.situacao !== 'rascunho').length, nRasc = SOL.lista.filter(s => s.situacao === 'rascunho').length;
  const rot = { edicao: `Solicitação em edição${nRasc ? ` (${nRasc} rascunho${nRasc > 1 ? 's' : ''})` : ''}`, registradas: `Solicitações registradas (${nReg})` };
  let h = `<div class="bloco-cab sol-topo"><h2>Solicitação de material</h2>
    <div class="seg">${subs.map(k => `<button type="button" data-sol-sub="${k}" class="${k === SOL.sub ? 'ativa' : ''}">${rot[k]}</button>`).join('')}</div></div>`;
  if (SOL.erro) h += `<p class="sol-aviso erro">${esc(SOL.erro)}</p>`;
  try {
    h += SOL.sub === 'registradas' ? solRegistradasHtml() : solEdicaoHtml();
  } catch (e) { h += `<div class="bloco"><p class="vazio">Erro ao montar a tela: ${esc(e.message)}</p></div>`; }
  box.innerHTML = h;
  solStatusSalvo();
  if (!box._sol) { box._sol = true; solLigar(box); }
}

function solEdicaoHtml() {
  const a = SOL.atual;
  if (!a) {
    const rasc = SOL.lista.filter(s => s.situacao === 'rascunho');
    return `<div class="bloco"><p class="sol-intro">Monte o pedido de material para a fábrica: escolha itens do <b>cadastro de Materiais e do IFC</b> ou marque uma área no <b>Modelo 3D</b>
      e traga só o que ainda não foi enviado. A solicitação fica em <b>rascunho</b> (pode editar e acrescentar itens) até você apertar <b>Enviar ao Redmine</b>:
      aí ela recebe a tarefa do Redmine e entra em "Solicitações registradas".</p>
      ${SOL.podeEditar ? `<div class="sol-acoes"><button type="button" class="btn primario" data-sol="nova">+ Nova solicitação</button>
        <button type="button" class="btn" data-sol="mapear">Adicionar por mapeamento (3D)</button></div>` : '<p class="nota">Seu usuário só consulta Suprimentos.</p>'}
      ${rasc.length ? `<h3 class="sol-h3">Rascunhos em aberto</h3><div class="tabela-rolagem"><table data-sem-ferramentas><thead><tr><th>Código</th><th>Título</th><th>Itens</th><th>Peso</th><th>Atualizado</th><th></th></tr></thead><tbody>
        ${rasc.map(s => `<tr><td><b>${esc(s.codigo)}</b></td><td>${esc(s.titulo || '(sem título)')}</td><td>${s.itens.length}</td><td>${solPesoTxt(s)}</td>
          <td>${esc(s.atualizado_por)} · ${solData(s.atualizado_em)}</td><td><button type="button" class="btn" data-sol="abrir" data-id="${s.id}">Continuar editando</button></td></tr>`).join('')}
        </tbody></table></div>` : ''}</div>`;
  }
  const ro = !SOL.podeEditar;
  const dis = ro ? ' disabled' : '';
  let h = `<div class="bloco sol-cab">
    <div class="sol-cab-l"><div class="sol-cod">${a.codigo ? esc(a.codigo) : '<span class="nota">código gerado ao salvar</span>'}<span class="sol-selo rasc">RASCUNHO</span></div>
      <span id="solSalvo" class="sol-salvo"></span></div>
    <div class="sol-campos">
      <label class="sol-tit">Título<input id="solTitulo" maxlength="200" value="${esc(a.titulo)}" placeholder="Ex.: Vigas e terças do eixo 05 ao 08"${dis}></label>
      <label>Necessário na obra até<input type="date" id="solPrazo" value="${esc(a.prazo)}"${dis}></label>
      <label>Local de entrega<input id="solLocal" maxlength="200" value="${esc(a.local_entrega)}" placeholder="Ex.: canteiro — portão 2"${dis}></label>
      <label class="sol-obs">Observações<textarea id="solObs" rows="2" maxlength="4000"${dis}>${esc(a.obs)}</textarea></label>
    </div>
    <div class="sol-acoes">
      ${ro ? '' : `<button type="button" class="btn" data-sol="mapear" title="Abre o Modelo 3D para marcar a área">Adicionar por mapeamento (3D)</button>
      <button type="button" class="btn" data-sol="manual">+ Item avulso</button>`}
      ${SOL.podeEnviar ? `<button type="button" class="btn primario" data-sol="enviar"${a.itens.length ? '' : ' disabled'}>Enviar ao Redmine</button>`
        : ro ? '' : '<span class="nota sol-nota-env">Só a conta conectada ao Redmine envia. Monte e salve o rascunho; ela envia depois.</span>'}
      <span class="sol-sep"></span>
      <button type="button" class="btn" data-sol="fechar">Fechar</button>
      ${!ro && a.id ? `<button type="button" class="btn perigo" data-sol="excluir">${SOL.confExcluir ? 'Confirmar: excluir o rascunho' : 'Excluir rascunho'}</button>` : ''}
    </div></div>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>Itens da solicitação</h2><span id="solTotais" class="sol-totais"></span></div>
    ${a.itens.length ? `<div class="tabela-rolagem"><table class="sol-itens" data-sem-ferramentas data-sem-limite><thead><tr><th>#</th><th>TAG</th><th>Nome</th><th>Origem</th><th>Área / local</th>
      <th class="num">Peso unit. (kg)</th><th class="num">Quantidade</th><th class="num">Peso total (kg)</th><th>Observação</th><th></th></tr></thead><tbody>
      ${a.itens.map((x, k) => `<tr data-k="${k}"><td>${k + 1}</td><td><b>${esc(x.tag || '—')}</b></td><td>${esc(x.nome)}</td><td><span class="sol-org ${esc(x.origem)}">${esc(solOrigemTxt(x.origem))}</span></td>
        <td class="sol-area">${esc([x.area, x.local].filter(Boolean).join(' · ') || '—')}</td>
        <td class="num">${ro ? solKg(x.peso_unit) : `<input class="sol-in num" data-sol-campo="peso_unit" value="${x.peso_unit ? nf(x.peso_unit, 3) : ''}" inputmode="decimal">`}</td>
        <td class="num">${ro ? nf(x.qtd, 3) : `<input class="sol-in num sol-qtd" data-sol-campo="qtd" value="${nf(x.qtd, 3)}" inputmode="decimal">`} <small>${esc(x.un || 'un')}</small></td>
        <td class="num" data-sol-ptot>${solKg((Number(x.peso_unit) || 0) * (Number(x.qtd) || 0))}</td>
        <td>${ro ? esc(x.obs || '') : `<input class="sol-in" data-sol-campo="obs" value="${esc(x.obs || '')}" maxlength="300">`}</td>
        <td>${ro ? '' : `<button type="button" class="btn sol-x" data-sol="rem" title="Tirar da solicitação">✕</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhum item ainda. Adicione pelo catálogo abaixo ou por mapeamento no 3D.</p>'}</div>`;
  if (!ro) h += solCatalogoHtml();
  return h;
}

const solOrigemTxt = o => ({ cadastro: 'Cadastro', ifc: 'IFC', mapeamento: 'Mapeamento 3D', manual: 'Avulso' }[o] || o || '—');
function solPesoTxt(s) {
  const kg = (s.itens || []).reduce((t, x) => t + (Number(x.peso_unit) || 0) * (Number(x.qtd) || 0), 0);
  return kg ? (kg >= 1000 ? nf(kg / 1000, 2) + ' t' : nf(kg, 1) + ' kg') : '—';
}

function solCatalogoHtml() {
  const f = SOL.filtro, cat = solCatalogo();
  const naSol = new Map((SOL.atual?.itens || []).map(x => [solChave(x), Number(x.qtd) || 0]));
  const t = f.txt.trim().toUpperCase();
  const lista = cat.filter(c => (!f.tipo || c.tipo === f.tipo) && (!f.origem || (f.origem === 'ifc' ? c.origem === 'só IFC' : c.origem !== 'só IFC'))
    && (!f.falta || c.falta > 0) && (!t || `${c.tag} ${c.nome} ${c.produto} ${c.local}`.toUpperCase().includes(t)));
  const nIfc = cat.filter(c => c.origem === 'só IFC').length;
  return `<div class="bloco"><div class="bloco-cab"><h2>Adicionar itens — cadastro de Materiais e IFC</h2>
      <span class="nota">${cat.length.toLocaleString('pt-BR')} itens (${(cat.length - nIfc).toLocaleString('pt-BR')} do cadastro · ${nIfc.toLocaleString('pt-BR')} só no IFC)</span></div>
    <div class="sol-filtros">
      <input id="solBusca" placeholder="Buscar TAG, nome, produto ou local" value="${esc(f.txt)}">
      <select id="solTipo"><option value="">Todos os tipos</option><option value="estrutura"${f.tipo === 'estrutura' ? ' selected' : ''}>Estrutura</option><option value="fixador"${f.tipo === 'fixador' ? ' selected' : ''}>Fixadores</option></select>
      <select id="solOrigem"><option value="">Cadastro e IFC</option><option value="cad"${f.origem === 'cad' ? ' selected' : ''}>Só do cadastro</option><option value="ifc"${f.origem === 'ifc' ? ' selected' : ''}>Só no IFC (fora do cadastro)</option></select>
      <label class="sol-chk"><input type="checkbox" id="solFalta"${f.falta ? ' checked' : ''}> só o que falta chegar</label>
      <span class="nota">${lista.length.toLocaleString('pt-BR')} na lista</span>
      ${lista.some(c => c.falta > 0) ? `<button type="button" class="btn" data-sol="addtodos" title="Adiciona cada item da lista com a quantidade que falta chegar">Adicionar todos da lista (o que falta)</button>` : ''}
    </div>
    <div class="tabela-rolagem"><table id="solCat" data-sem-ferramentas><thead><tr><th>TAG</th><th>Nome</th><th>Local</th><th>Tipo</th><th>Origem</th>
      <th class="num">Peso unit. (kg)</th><th class="num">Planejado</th><th class="num">Chegou</th><th class="num">Falta</th><th class="num">Na solicitação</th><th>Quantidade</th></tr></thead><tbody>
      ${lista.map(c => { const q = naSol.get(solChave(c)) || 0; return `<tr data-cat="${esc(c.tag || c.nome)}"><td><b>${esc(c.tag || '(sem TAG)')}</b></td><td>${esc(c.nome)}</td><td class="sol-area">${esc(c.local || '—')}</td>
        <td>${c.tipo === 'fixador' ? 'Fixador' : 'Estrutura'}</td><td>${esc(c.origem)}</td><td class="num">${solKg(c.peso_unit)}</td>
        <td class="num">${nf(c.planejado, 2)}</td><td class="num">${nf(c.chegou, 2)}</td><td class="num ${c.falta > 0 ? 'sol-falta' : ''}">${nf(c.falta, 2)}</td>
        <td class="num">${q ? `<b>${nf(q, 3)}</b>` : '—'}</td>
        <td class="sol-add"><input class="sol-in num" data-sol-catq value="${c.falta > 0 ? nf(c.falta, 3) : 1}" inputmode="decimal"><button type="button" class="btn" data-sol="add">+ Adicionar</button></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}

function solRegistradasHtml() {
  const t = SOL.buscaReg.trim().toUpperCase();
  const lista = SOL.lista.filter(s => !t || `${s.codigo} ${s.titulo} ${s.redmine_id} ${s.criado_por} ${s.enviado_por} ${s.itens.map(x => x.tag + ' ' + x.nome).join(' ')}`.toUpperCase().includes(t));
  const env = lista.filter(s => s.situacao !== 'rascunho'), rasc = lista.filter(s => s.situacao === 'rascunho');
  const linha = s => {
    const enviada = s.situacao === 'enviada';
    return `<tr class="${enviada ? '' : 'sol-l-rasc'}"><td><b>${esc(s.codigo)}</b></td><td>${esc(s.titulo || '(sem título)')}</td>
      <td><span class="sol-selo ${enviada ? 'env' : 'rasc'}">${enviada ? 'ENVIADA' : s.situacao === 'enviando' ? 'ENVIANDO' : 'RASCUNHO'}</span></td>
      <td class="num">${s.itens.length}</td><td class="num">${solPesoTxt(s)}</td><td>${s.prazo ? fdA(s.prazo) : '—'}</td>
      <td>${esc(s.criado_por)}<br><small>${solData(s.criado_em)}</small></td>
      <td>${enviada ? `${esc(s.enviado_por)}<br><small>${solData(s.enviado_em)}</small>` : '—'}</td>
      <td>${s.redmine_id ? `<a class="sol-tarefa" href="${esc(s.redmine_url)}" target="_blank" rel="noopener">Tarefa #${s.redmine_id}</a><br><small>${esc(s.redmine_projeto || '')}</small>` : '—'}</td>
      <td>${enviada ? '' : SOL.podeEditar ? `<button type="button" class="btn" data-sol="abrir" data-id="${s.id}">Continuar editando</button>` : ''}</td></tr>
      <tr class="sol-det"><td colspan="10"><details><summary>Ver os ${s.itens.length} item(ns)${s.local_entrega ? ' · entrega: ' + esc(s.local_entrega) : ''}${s.obs ? ' · ' + esc(s.obs.slice(0, 80)) : ''}</summary>
        <table class="sol-itens" data-sem-ferramentas data-sem-limite><thead><tr><th>#</th><th>TAG</th><th>Nome</th><th>Origem</th><th>Área / local</th><th class="num">Peso unit. (kg)</th><th class="num">Qtd</th><th class="num">Peso total (kg)</th><th>Obs.</th></tr></thead><tbody>
        ${s.itens.map((x, k) => `<tr><td>${k + 1}</td><td><b>${esc(x.tag || '—')}</b></td><td>${esc(x.nome)}</td><td>${esc(solOrigemTxt(x.origem))}</td><td class="sol-area">${esc([x.area, x.local].filter(Boolean).join(' · ') || '—')}</td>
          <td class="num">${solKg(x.peso_unit)}</td><td class="num">${nf(x.qtd, 3)} ${esc(x.un || 'un')}</td><td class="num">${solKg((Number(x.peso_unit) || 0) * (Number(x.qtd) || 0))}</td><td>${esc(x.obs || '')}</td></tr>`).join('')}
        </tbody></table></details></td></tr>`;
  };
  return `<div class="bloco"><div class="sol-filtros"><input id="solBuscaReg" placeholder="Buscar código, título, tarefa, TAG…" value="${esc(SOL.buscaReg)}">
      <span class="nota">${env.length} enviada(s) ao Redmine${rasc.length ? ` · ${rasc.length} em rascunho` : ''}</span>
      <button type="button" class="btn" data-sol="recarregar">Atualizar</button></div>
    ${lista.length ? `<div class="tabela-rolagem"><table class="sol-reg" data-sem-ferramentas data-sem-limite><thead><tr><th>Código</th><th>Título</th><th>Situação</th><th class="num">Itens</th><th class="num">Peso</th>
      <th>Necessário até</th><th>Criada por</th><th>Enviada por</th><th>Tarefa no Redmine</th><th></th></tr></thead><tbody>${[...env, ...rasc].map(linha).join('')}</tbody></table></div>`
      : '<p class="vazio">Nenhuma solicitação registrada ainda.</p>'}</div>`;
}

function solLigar(box) {
  box.addEventListener('click', async ev => {
    const sub = ev.target.closest('[data-sol-sub]');
    if (sub) { SOL.sub = sub.dataset.solSub; renderSolicitacao(); return; }
    const b = ev.target.closest('[data-sol]');
    if (!b || b.disabled) return;
    const ac = b.dataset.sol, a = SOL.atual;
    if (ac !== 'excluir') SOL.confExcluir = false;
    if (ac === 'nova') { SOL.atual = solNovaLocal(); SOL.ver = 1; SOL.salvoVer = 0; renderSolicitacao(); document.getElementById('solTitulo')?.focus(); }
    else if (ac === 'abrir') {
      const s = SOL.lista.find(x => x.id === +b.dataset.id);
      if (s) { SOL.atual = JSON.parse(JSON.stringify(s)); SOL.ver = SOL.salvoVer = 0; SOL.salvoEm = ''; SOL.sub = 'edicao'; renderSolicitacao(); }
    } else if (ac === 'fechar') { if (a && (a.id || a.itens.length || a.titulo.trim())) await solSalvar(); SOL.atual = null; renderSolicitacao(); }
    else if (ac === 'recarregar') { await solCarregar(); renderSolicitacao(); }
    else if (ac === 'mapear') {
      if (a && (a.id || a.itens.length || a.titulo.trim())) await solSalvar();
      if (typeof M3 !== 'undefined') { M3.solModo = true; }
      mudarAba('m3d');
      toast('Modo solicitação: selecione a área no 3D e aperte "Adicionar à solicitação".');
      if (typeof m3dPainelSel === 'function' && typeof M3 !== 'undefined' && M3.d) { m3dDefinirCores('real'); m3dPainelSel(); }
    } else if (ac === 'manual') {
      if (!a) return;
      a.itens.push({ tag: '', nome: 'ITEM AVULSO', un: 'un', peso_unit: 0, qtd: 1, origem: 'manual', local: '', area: '', obs: '' });
      solMudou(true);
      const ins = box.querySelectorAll('.sol-itens tbody tr');
      ins[ins.length - 1]?.scrollIntoView({ block: 'center' });
      solEditarNome(a.itens.length - 1);
    } else if (ac === 'rem') {
      const k = +b.closest('tr').dataset.k;
      a.itens.splice(k, 1); solMudou(true);
    } else if (ac === 'add') {
      const tr = b.closest('tr'), q = solNum(tr.querySelector('[data-sol-catq]').value);
      if (!(q > 0)) { toast('Informe uma quantidade maior que zero.', true); return; }
      const c = solCatalogo().find(x => (x.tag || x.nome) === tr.dataset.cat);
      if (c) solAddDoCatalogo([[c, q]]);
    } else if (ac === 'addtodos') {
      const f = SOL.filtro, t = f.txt.trim().toUpperCase();
      const lista = solCatalogo().filter(c => c.falta > 0 && (!f.tipo || c.tipo === f.tipo) && (!f.origem || (f.origem === 'ifc' ? c.origem === 'só IFC' : c.origem !== 'só IFC'))
        && (!t || `${c.tag} ${c.nome} ${c.produto} ${c.local}`.toUpperCase().includes(t)));
      if (lista.length > 300 && !b.dataset.conf) { b.dataset.conf = '1'; b.textContent = `Confirmar: adicionar ${lista.length} itens`; return; }
      solAddDoCatalogo(lista.map(c => [c, c.falta]));
    } else if (ac === 'excluir') {
      if (!SOL.confExcluir) { SOL.confExcluir = true; renderSolicitacao(); return; }
      SOL.confExcluir = false;
      try { await solApi('excluir', { id: a.id }); SOL.lista = SOL.lista.filter(x => x.id !== a.id); SOL.atual = null; solContador(); toast('Rascunho excluído.'); renderSolicitacao(); }
      catch (e) { toast(e.message, true); }
    } else if (ac === 'enviar') solEnvioAbrir();
  });
  box.addEventListener('input', ev => {
    const el = ev.target, a = SOL.atual;
    if (el.id === 'solBusca') { SOL.filtro.txt = el.value; solRefazerCatalogo(); return; }
    if (el.id === 'solBuscaReg') { SOL.buscaReg = el.value; const p = el.selectionStart; renderSolicitacao(); const n = document.getElementById('solBuscaReg'); n.focus(); n.setSelectionRange(p, p); return; }
    if (!a) return;
    if (el.id === 'solTitulo') { a.titulo = el.value; solMudou(); }
    else if (el.id === 'solLocal') { a.local_entrega = el.value; solMudou(); }
    else if (el.id === 'solObs') { a.obs = el.value; solMudou(); }
    else if (el.dataset.solCampo) {
      const tr = el.closest('tr'), x = a.itens[+tr.dataset.k];
      if (!x) return;
      if (el.dataset.solCampo === 'obs') x.obs = el.value;
      else if (el.dataset.solCampo === 'nome') x.nome = el.value;
      else if (el.dataset.solCampo === 'tag') x.tag = el.value.toUpperCase();
      else {
        const v = solNum(el.value);
        el.classList.toggle('sol-inval', !(v >= 0) || (el.dataset.solCampo === 'qtd' && !(v > 0)));
        if (!(v >= 0)) return;
        x[el.dataset.solCampo] = v;
        const pt = tr.querySelector('[data-sol-ptot]');
        if (pt) pt.textContent = solKg((Number(x.peso_unit) || 0) * (Number(x.qtd) || 0));
      }
      solMudou();
    }
  });
  box.addEventListener('change', ev => {
    const el = ev.target, a = SOL.atual;
    if (el.id === 'solTipo') { SOL.filtro.tipo = el.value; solRefazerCatalogo(); }
    else if (el.id === 'solOrigem') { SOL.filtro.origem = el.value; solRefazerCatalogo(); }
    else if (el.id === 'solFalta') { SOL.filtro.falta = el.checked; solRefazerCatalogo(); }
    else if (el.id === 'solPrazo' && a) { a.prazo = el.value; solMudou(); }
  });
}

function solEditarNome(k) {   // item avulso: TAG e nome viram campos
  const tr = document.querySelector(`.sol-itens tbody tr[data-k="${k}"]`), x = SOL.atual?.itens[k];
  if (!tr || !x) return;
  tr.children[1].innerHTML = `<input class="sol-in" data-sol-campo="tag" value="${esc(x.tag)}" placeholder="TAG" maxlength="60">`;
  tr.children[2].innerHTML = `<input class="sol-in sol-nome" data-sol-campo="nome" value="${esc(x.nome)}" maxlength="200">`;
  tr.querySelector('.sol-nome').select();
}

function solRefazerCatalogo() {
  const atual = document.getElementById('solCat')?.closest('.bloco');
  if (!atual) return;
  const foco = document.activeElement?.id, pos = document.activeElement?.selectionStart;
  const tmp = document.createElement('div');
  tmp.innerHTML = solCatalogoHtml();
  atual.replaceWith(tmp.firstElementChild);
  if (foco) { const el = document.getElementById(foco); if (el) { el.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos); } }
}

function solAddDoCatalogo(pares) {
  const itens = pares.map(([c, q]) => ({ tag: c.tag, nome: c.nome, un: c.un, peso_unit: c.peso_unit, qtd: Math.round(q * 1000) / 1000,
    origem: c.origem === 'só IFC' ? 'ifc' : 'cadastro', local: c.local }));
  solAdicionarItens(itens, pares.length > 1 ? 'catálogo' : '');
}

// ---------------------------------------------------------------- envio ao Redmine
async function solEnvioAbrir() {
  const a = SOL.atual;
  if (!a) return;
  if (!a.titulo.trim()) { toast('Dê um título à solicitação antes de enviar.', true); document.getElementById('solTitulo')?.focus(); return; }
  if (a.itens.some(x => !(Number(x.qtd) > 0))) { toast('Há item com quantidade zerada ou inválida.', true); return; }
  await solSalvar();
  if (!a.id || SOL.erroSalvar) return;
  let dlg = document.getElementById('solDlg');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'solDlg'; dlg.className = 'sol-dlg'; document.body.appendChild(dlg); }
  const kg = a.itens.reduce((s, x) => s + (Number(x.peso_unit) || 0) * (Number(x.qtd) || 0), 0);
  dlg.innerHTML = `<form method="dialog" class="sol-dlg-f"><h3>Enviar ${esc(a.codigo)} ao Redmine</h3>
    <p class="nota">Cria uma tarefa no Redmine com a lista dos ${a.itens.length} item(ns) (${kg >= 1000 ? nf(kg / 1000, 2) + ' t' : nf(kg, 1) + ' kg'}).
      Depois do envio a solicitação fica <b>travada</b> e vai para "Solicitações registradas" com o número da tarefa.</p>
    <label>Projeto no Redmine<select id="solProj" required><option value="">Carregando projetos…</option></select></label>
    <div class="sol-dlg-g"><label>Tipo<select id="solTipoR"><option value="">padrão do projeto</option></select></label>
      <label>Prioridade<select id="solPri"><option value="">padrão</option></select></label>
      <label>Responsável<select id="solResp"><option value="">ninguém</option></select></label></div>
    <p class="sol-dlg-prev"><b>Título da tarefa:</b> ${esc(a.codigo + ' · Solicitação de material · ' + a.titulo)}${a.prazo ? `<br><b>Data prevista:</b> ${fdA(a.prazo)}` : ''}</p>
    <p id="solDlgErro" class="sol-aviso erro" hidden></p>
    <div class="sol-acoes"><button type="button" class="btn primario" id="solEnviarOk" disabled>Enviar e registrar</button><button type="button" class="btn" id="solEnviarCanc">Cancelar</button></div></form>`;
  dlg.showModal();
  const $d = id => dlg.querySelector('#' + id), erro = m => { const e = $d('solDlgErro'); e.hidden = !m; e.textContent = m || ''; };
  $d('solEnviarCanc').onclick = () => dlg.close();
  const opcoes = async pid => {
    $d('solEnviarOk').disabled = true;
    ['solTipoR', 'solPri', 'solResp'].forEach(id => { $d(id).length = 1; });
    if (!pid) return;
    try {
      const o = await solApi('redmine_opcoes', { projeto_id: pid });
      o.tipos.forEach(t => $d('solTipoR').add(new Option(t.nome, t.id)));
      o.prioridades.forEach(t => { const op = new Option(t.nome, t.id); if (t.padrao) op.selected = true; $d('solPri').add(op); });
      o.responsaveis.forEach(t => $d('solResp').add(new Option(t.nome, t.id)));
      const ult = (() => { try { return JSON.parse(localStorage.getItem('solRedmineUlt') || '{}'); } catch (e) { return {}; } })();
      if (ult.projeto == pid) { if (ult.tipo) $d('solTipoR').value = ult.tipo; if (ult.resp) $d('solResp').value = ult.resp; }
      $d('solEnviarOk').disabled = false; erro('');
    } catch (e) { erro(e.message); }
  };
  $d('solProj').onchange = () => opcoes($d('solProj').value);
  try {
    const p = await solApi('redmine_projetos');
    const sel = $d('solProj');
    sel.length = 0; sel.add(new Option('Escolha o projeto…', ''));
    p.projetos.forEach(x => sel.add(new Option((x.pai ? x.pai + ' › ' : '') + x.nome, x.id)));
    const ult = (() => { try { return JSON.parse(localStorage.getItem('solRedmineUlt') || '{}'); } catch (e) { return {}; } })();
    if (ult.projeto && p.projetos.some(x => x.id == ult.projeto)) { sel.value = ult.projeto; opcoes(ult.projeto); }
  } catch (e) { erro(e.message); }
  $d('solEnviarOk').onclick = async () => {
    const btn = $d('solEnviarOk');
    btn.disabled = true; btn.textContent = 'Enviando…'; erro('');
    const dados = { id: a.id, projeto_id: $d('solProj').value, tipo_id: $d('solTipoR').value, prioridade_id: $d('solPri').value, responsavel_id: $d('solResp').value };
    try {
      const j = await solApi('enviar', dados);
      try { localStorage.setItem('solRedmineUlt', JSON.stringify({ projeto: dados.projeto_id, tipo: dados.tipo_id, resp: dados.responsavel_id })); } catch (e) {}
      dlg.close();
      const s = j.solicitacao;
      SOL.lista = SOL.lista.map(x => x.id === s.id ? s : x);
      SOL.atual = null; SOL.sub = 'registradas'; solContador();
      toast(`Solicitação ${s.codigo} registrada no Redmine · tarefa #${s.redmine_id}.`);
      renderSolicitacao();
    } catch (e) { erro(e.message); btn.disabled = false; btn.textContent = 'Enviar e registrar'; }
  };
}
