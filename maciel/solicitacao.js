'use strict';
// Suprimentos › Solicitação de material.
// Situações: CRIADA (em edição, interna 'rascunho') → FINALIZADA (PDF registrado, interna 'criada') → ENVIADA (tarefa no Redmine) · CANCELADA.
// Só a FINALIZADA vai ao Redmine; cancelar uma ENVIADA abre nova tarefa no mesmo destino pedindo o cancelamento.
// O olho abre o documento para visualizar, baixar ou enviar por e-mail. Redmine recebe o mesmo PDF e muda para Enviada.

const SOL = {
  lista: null, carregando: false, erro: '', sub: 'edicao', atual: null, ver: 0, salvoVer: 0, salvando: false, timer: 0, salvoEm: '',
  itensAvulsos: [], materiaisCadastro: null, buscaAvulsos: '', podeEditar: false, podeEnviar: false, filtro: { txt: '', tipo: '', origem: '', falta: false }, buscaReg: '', dlg: null,
};
const SOL_URL = 'solicitacao.php';

const SOL_SIT = {
  rascunho: ['CRIADA', 'rasc', 'Criada: em edição. Finalize para registrar o PDF e liberar o envio.'],
  alteracao: ['EM ALTERAÇÃO', 'rasc', 'Alterações salvas. Finalize o novo PDF e reenvie na mesma tarefa do Redmine.'],
  criada: ['FINALIZADA', 'fin', 'Finalizada: PDF registrado. Já pode ser enviada ao Redmine.'],
  enviando: ['EM ENVIO', 'conf', 'O Redmine ainda não confirmou o envio. Confira a tarefa antes de reenviar.'],
  enviada: ['ENVIADA', 'env', 'Enviada ao Redmine.'],
  cancelando: ['CANCELAMENTO EM ENVIO', 'conf', 'O Redmine ainda não confirmou o pedido de cancelamento.'],
  cancelada: ['CANCELADA', 'canc', 'Cancelada.'],
};
function solSitSelo(s) {
  const situacao = typeof s === 'object' && s ? (s.situacao === 'rascunho' && s.redmine_id ? 'alteracao' : s.situacao) : s;
  const [rot, cls, dica] = SOL_SIT[situacao] || [String(situacao || '').toUpperCase(), 'rasc', ''];
  return `<span class="sol-selo ${cls}" title="${esc(dica)}">${esc(rot)}</span>`;
}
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
    SOL.lista = j.solicitacoes || []; SOL.itensAvulsos = j.itens_avulsos || []; SOL.materiaisCadastro = j.materiais_cadastro || null; SOL.podeEditar = !!j.pode_editar; SOL.podeEnviar = !!j.pode_enviar;
    if (SOL.atual && SOL.atual.id) {   // o rascunho aberto foi enviado/excluído em outro aparelho
      const s = SOL.lista.find(x => x.id === SOL.atual.id);
      if (!s || !['rascunho', 'criada', 'enviada'].includes(s.situacao)) SOL.atual = null;
    }
  } catch (e) { SOL.erro = e.message; }
  SOL.carregando = false;
  solContador();
}

function solContador() {
  const c = document.getElementById('solCont');
  if (!c) return;
  const n = (SOL.lista || []).filter(s => s.situacao === 'rascunho').length;
  c.hidden = !n; c.textContent = n; c.title = n + ' solicitação(ões) CRIADA(s), ainda não finalizada(s)';
}

const solNum = v => { if (typeof v === 'number') return v; let t = String(v ?? '').trim(); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const n = Number(t); return isFinite(n) ? n : NaN; };
const solChave = it => String(it.tag || '').trim().toUpperCase() + '|' + String(it.nome || '').trim().toUpperCase() + '|' + solUnidade(it.un);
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

const SOL_UNIDADES=[['un','Unidade (UND)'],['L','Litros'],['kg','Quilogramas'],['pct','Pacote (PCT)'],['cx','Caixa'],['m','Metros'],['m²','Metros quadrados'],['m³','Metros cúbicos'],['g','Gramas'],['t','Toneladas'],['par','Par'],['rolo','Rolo'],['saco','Saco'],['gal','Galão'],['jogo','Jogo'],['h','Horas']];
function solUnidade(v){
  const u=String(v||'un').trim().toLowerCase().replace(/\.+$/,''),aliases={pc:'un',pcs:'un','pç':'un','pçs':'un','peça':'un','peças':'un',peca:'un',pecas:'un',und:'un',unid:'un',unidade:'un',unidades:'un',lt:'L',lts:'L',l:'L',litro:'L',litros:'L',kgs:'kg',quilo:'kg',quilos:'kg',quilograma:'kg',quilogramas:'kg',pcte:'pct',pacote:'pct',pacotes:'pct',caixa:'cx',caixas:'cx',pares:'par',m2:'m²',m3:'m³',metro:'m',metros:'m',ton:'t',tonelada:'t',toneladas:'t',grama:'g',gramas:'g'};
  return aliases[u]||u||'un';
}
function solUnidadeOpcoes(un){
  const atual=solUnidade(un),lista=SOL_UNIDADES.some(([v])=>v===atual)?SOL_UNIDADES:[[atual,atual],...SOL_UNIDADES];
  return lista.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===atual?' selected':'')+'>'+esc(t)+'</option>').join('');
}
function solBuscaItem(c,txt){
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const campos=norm([c.tag,c.nome,c.produto,c.local].join(' '));
  return String(txt||'').trim().split(/\s+/).filter(Boolean).every(t=>campos.includes(norm(t)));
}
function solTipoItemRot(c){return ({fixador:'Fixador',avulso:'Item de canteiro',material:'Insumo / material',estrutura:'Estrutura'})[c.tipo]||'Material';}
function solAvulsosHtml(){
  const itens=solCatalogo().filter(c=>c.avulso_id&&solBuscaItem(c,SOL.buscaAvulsos||''));
  return `<div class="bloco"><div class="bloco-cab"><h2>Itens para solicitar — canteiro de obras</h2>${SOL.podeEditar?'<button type="button" class="btn primario" data-sol="manual">+ Novo item de canteiro</button>':''}</div>
    <p class="nota">Cadastro reutilizável desta obra. Adicionar ao pedido não altera o estoque. A quantidade é informada em cada solicitação.</p>
    <div class="sol-filtros"><input id="solBuscaAvulsos" placeholder="Buscar código, nome ou local" value="${esc(SOL.buscaAvulsos||'')}"><span class="nota">${itens.length} item(ns)</span></div>
    <div class="tabela-rolagem"><table id="solAvulsosCat" data-sem-ferramentas><thead><tr><th>Código</th><th>Item</th><th>Unidade</th><th>Local</th><th>Quantidade a solicitar</th><th></th></tr></thead><tbody>
    ${itens.map(c=>`<tr data-cat="${esc(c.tag)}"><td><b>${esc(c.tag)}</b></td><td>${esc(c.nome)}</td><td>${esc(c.un)}</td><td>${esc(c.local||'—')}</td><td>${SOL.podeEditar?'<input class="sol-in num" data-sol-catq value="1" inputmode="decimal">':'—'}</td><td>${SOL.podeEditar?'<button type="button" class="btn" data-sol="add">+ Adicionar</button> <button type="button" class="btn" data-sol="avulso-editar" data-avulso="'+c.avulso_id+'">Editar item</button>':''}</td></tr>`).join('')||'<tr><td colspan="6" class="vazio">Nenhum item salvo. Cadastre o primeiro item de canteiro.</td></tr>'}</tbody></table></div></div>`;
}
function solAvulsoAbrir(id=0){
  if(!SOL.podeEditar)return;
  const registro=(SOL.itensAvulsos||[]).find(i=>i.id===Number(id));
  if(id&&!registro)return toast('Item não encontrado. Atualize a lista.',true);
  const adicionar=!id&&SOL.sub!=='avulsos',tipo=registro?.tipo||solTipo(SOL.atual);
  let dlg=document.getElementById('solDlgAvulso');
  if(!dlg){dlg=document.createElement('dialog');dlg.id='solDlgAvulso';dlg.className='sol-dlg';document.body.appendChild(dlg);}
  dlg.innerHTML=`<form class="sol-dlg-f"><h3>${id?'Editar item de canteiro':'Novo item avulso — canteiro'}</h3>
    <p class="nota">O item fica salvo em “Itens para solicitar”, nesta obra, para reutilizar em novos pedidos.</p>
    <label>Nome do item<input name="nome" required maxlength="200" value="${esc(registro?.nome||'')}" placeholder="Ex.: Óleo hidráulico, disco de corte, saco de cimento"></label>
    <label>Unidade<select name="un">${solUnidadeOpcoes(registro?.un||'un')}<option value="_outra">Outra unidade…</option></select></label>
    <label id="solAvulsoOutra" hidden>Outra unidade<input name="outra" maxlength="12" placeholder="Até 12 caracteres"></label>
    ${adicionar?'<label>Quantidade neste pedido<input name="qtd" value="1" inputmode="decimal" required></label>':''}
    <label>Peso por unidade (kg, opcional)<input name="peso_unit" value="${registro?.peso_unit?nf(registro.peso_unit,3):''}" inputmode="decimal"></label>
    <label>Local (opcional)<input name="local" maxlength="120" value="${esc(registro?.local||'')}"></label>
    <p class="sol-aviso erro" id="solAvulsoErro" hidden></p><div class="sol-acoes"><button type="submit" class="btn primario">${adicionar?'Salvar e adicionar ao pedido':'Salvar item'}</button><button type="button" class="btn" data-avulso-fechar>Cancelar</button></div></form>`;
  const form=dlg.querySelector('form'),campo=n=>form.elements.namedItem(n);let ocupado=false;
  campo('un').onchange=()=>{dlg.querySelector('#solAvulsoOutra').hidden=campo('un').value!=='_outra';};
  dlg.querySelector('[data-avulso-fechar]').onclick=()=>{if(!ocupado)dlg.close();};
  dlg.oncancel=e=>{if(ocupado)e.preventDefault();};
  form.onsubmit=async e=>{
    e.preventDefault();if(ocupado)return;
    const nome=campo('nome').value.trim(),un=solUnidade(campo('un').value==='_outra'?campo('outra').value:campo('un').value);
    const q=adicionar?solNum(campo('qtd').value):1,peso=solNum(campo('peso_unit').value||0),erro=dlg.querySelector('#solAvulsoErro');
    erro.hidden=true;
    if(!nome||nome.toUpperCase()==='ITEM AVULSO'||!(q>0)||!Number.isFinite(q)||!Number.isFinite(peso)||peso<0||(tipo==='fixadores'&&!Number.isInteger(q))||(campo('un').value==='_outra'&&!campo('outra').value.trim())){
      erro.textContent='Informe o nome, a unidade e uma quantidade válida (fixadores: inteira).';erro.hidden=false;return;
    }
    ocupado=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      const j=await solApi('avulso_salvar',{id,nome,un,peso_unit:peso,local:campo('local').value,tipo});
      SOL.itensAvulsos=j.itens_avulsos||[];if(j.materiais_cadastro)SOL.materiaisCadastro=j.materiais_cadastro;dlg.close();
      if(adicionar){const c=solCatalogo().find(c=>c.avulso_id===j.item.id);await solAdicionarItens([{...c,origem:'manual',qtd:q}], 'item de canteiro');}
      else{renderSolicitacao();toast('Item salvo para reutilizar nas próximas solicitações.');}
    }catch(err){erro.textContent=err.message;erro.hidden=false;}
    finally{ocupado=false;form.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };
  dlg.showModal();campo('nome').focus();
}

function solCatalogo() {
  const out = [], vistos = new Set();
  const cadastrados=SOL.materiaisCadastro||((typeof T !== 'undefined' && T?.materiais)||[]);
  const cadastro = new Map(cadastrados.map(m=>[String(m.codigo||'').trim().toUpperCase(),m]));
  const base = typeof estMateriaisComCadastros === 'function' ? estMateriaisComCadastros().map(m=>({...m})) : [];
  const tagsBase=new Set(base.map(m=>String(m.tag||'').trim().toUpperCase()));
  cadastrados.forEach(m=>{const tag=String(m.codigo||'').trim();if(tag&&!tagsBase.has(tag.toUpperCase())){base.push({tag,material:m.material,unidade:m.unidade,tipo_material:m.tipo_material,local:m.local,etapa:m.etapa,planejado:Number(m.saldo_inicial)||0,chegou:0});tagsBase.add(tag.toUpperCase());}});
  const ehFix = m => (typeof ehFixador === 'function' ? ehFixador(m) : /FIXADOR/i.test(m.tipo_material || ''));
  base.forEach(m => {
    const tag = String(m.tag || '').trim();
    if (!tag) return;
    const k = tag.toUpperCase();
    if (vistos.has(k)) return;
    vistos.add(k);
    const plan = Number(m.planejado) || 0, ch = Number(m.chegou) || 0, cad=cadastro.get(k)||{};
    out.push({ tag, nome: solNomeItem(m.produto, cad.material || m.material) || tag, produto: m.produto || '', local: m.local || '', tipo: ehFix(m) ? 'fixador' : /ESTRUT|JOIST/.test(String(m.tipo_material||cad.tipo_material||'ESTRUTURA').toUpperCase()) ? 'estrutura' : 'material',
      origem: m.planejado_ifc || m.planejado_estr ? 'cadastro + IFC' : 'cadastro', peso_unit: Number(m.peso_unitario) || 0, planejado: plan, chegou: ch,
      falta: Math.max(0, plan - ch), un: solUnidade(cad.unidade || m.unidade || 'un') });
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

  (SOL.itensAvulsos||[]).forEach(m=>{
    out.push({tag:m.tag,nome:m.nome,produto:m.nome,local:m.local||'',tipo:m.tipo==='fixadores'?'fixador':'avulso',origem:'item de canteiro',
      avulso_id:m.id,peso_unit:Number(m.peso_unit)||0,planejado:0,chegou:0,falta:0,un:solUnidade(m.un)});
  });
  return out;
}

function solCatPorChave() {
  const m = new Map();
  solCatalogo().forEach(c => { if (c.tag) m.set(c.tag.toUpperCase(), c); });
  return m;
}

function solNovaLocal(titulo = '', tipo = 'materiais') {
  return { id: 0, codigo: '', titulo, prazo: '', local_entrega: '', obs: '', itens: [], situacao: 'rascunho', tipo, fixadores: null };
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
    const j = await solApi('salvar', { id: a.id || 0, titulo: a.titulo, prazo: a.prazo, local_entrega: a.local_entrega, obs: a.obs, itens: a.itens, tipo: solTipo(a) });
    const s = j.solicitacao;
    const novo = !a.id;
    a.id = s.id; a.codigo = s.codigo; a.criado_por = s.criado_por; a.criado_em = s.criado_em;
    a.situacao = s.situacao; a.pdf_disponivel = s.pdf_disponivel; a.tipo = s.tipo || 'materiais'; a.fixadores = s.fixadores || null; a.mapas = s.mapas || [];
    if (SOL.ver === v) a.itens = s.itens;   // a lista limpa e somada pelo servidor (quando nada mudou durante a gravação)
    SOL.salvoVer = v; SOL.salvoEm = new Date().toTimeString().slice(0, 5); SOL.erroSalvar = '';
    const i = (SOL.lista || []).findIndex(x => x.id === s.id);
    if (SOL.lista) { if (i >= 0) SOL.lista[i] = s; else SOL.lista.unshift(s); }
    solContador();
    if (novo) { toast(`Solicitação ${s.codigo} criada. Finalize quando terminar para liberar o envio ao Redmine.`); if (abaAtual === 'estsol') renderSolicitacao(); }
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
  el.textContent = SOL.salvando ? 'Salvando…' : SOL.erroSalvar ? 'Não salvo: ' + SOL.erroSalvar : pend ? 'Alterações ainda não salvas…' : SOL.atual.situacao === 'enviada' ? 'Enviada: sem alterações. O PDF e o envio anterior permanecem válidos.' : SOL.atual.situacao === 'criada' ? 'Finalizada: PDF registrado e pronto para envio ao Redmine.' : SOL.atual.redmine_id ? 'Em alteração · salva · finalize o PDF e reenvie na mesma tarefa.' : `Criada · salva${SOL.salvoEm ? ' às ' + SOL.salvoEm : ''} · finalize para liberar o envio`;
  const selo = document.querySelector('.sol-cab .sol-selo');
  if (selo) selo.outerHTML = solSitSelo(SOL.atual);
  const env = document.querySelector('.sol-cab [data-sol="enviar"]');
  if (env) { const ok = solEnviavel(SOL.atual) && !pend; env.disabled = !ok; env.title = ok ? 'Envia a solicitação FINALIZADA ao Redmine' : 'Finalize a solicitação para liberar o envio ao Redmine'; }
  const finalizar = document.querySelector('.sol-cab [data-sol="criar"]');
  if (finalizar) finalizar.disabled = !SOL.podeEditar || !SOL.atual.itens.length || !!SOL.pdfOcupado || (SOL.atual.situacao === 'enviada' && !pend);
  solTotais();
}

/** Acrescenta itens ao rascunho aberto (cria um se não houver). Usado pelo catálogo e pelo Modelo 3D (mapeamento).
 *  mapa = fotos da seleção no 3D (vista 3D e de cima), anexadas à solicitação e impressas no PDF. */
async function solAdicionarItens(itens, origemTxt, mapa3d = null) {
  if (SOL.lista === null) await solCarregar();
  if (!SOL.podeEditar) { toast('Seu usuário só consulta Suprimentos: não pode montar solicitação.', true); return; }
  if (SOL.atual && solTipo(SOL.atual) === 'fixadores' && /mapeamento/i.test(origemTxt || '')) { await solSalvar(); if (SOL.erroSalvar) return; SOL.atual = null; }
  if (!SOL.atual) {
    SOL.atual = solNovaLocal(origemTxt && /mapeamento/.test(origemTxt) ? `Mapeamento 3D — ${fdA(hoje())}` : '');
    SOL.ver = SOL.salvoVer = 0;
  }
  const cat = solCatPorChave(), mapa = new Map(SOL.atual.itens.map((x, k) => [solChave(x), k]));
  let novos = 0, somados = 0;
  itens.forEach(it => {
    const c = it.tag ? cat.get(String(it.tag).toUpperCase()) : null;
    const linha = { tag: it.tag || '', nome: c ? c.nome : (it.nome || ''), un: solUnidade(it.un || c?.un || 'un'), peso_unit: Number(it.peso_unit) || c?.peso_unit || 0,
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
  const salvo = solSalvar().catch(() => {});
  if (mapa3d) { await salvo; await solAnexarMapa(mapa3d); }
}
async function solAnexarMapa(mapa) {
  const a = SOL.atual;
  if (!a?.id || SOL.erroSalvar) { toast('O mapa 3D não foi anexado: a solicitação ainda não foi salva.', true); return; }
  try {
    const j = await solApi('mapa', { id: a.id, mapa });
    solAplicarMapas(j.solicitacao);
    toast(`Mapa 3D da seleção anexado à ${a.codigo}: entra no PDF ao criar a solicitação.`);
  } catch (e) { toast('Mapa 3D não anexado: ' + e.message, true); }
}
function solAplicarMapas(s) {
  const a = SOL.atual;
  if (a && a.id === s.id) { a.mapas = s.mapas || []; a.situacao = s.situacao; a.pdf_disponivel = s.pdf_disponivel; }
  const i = (SOL.lista || []).findIndex(x => x.id === s.id);
  if (i >= 0) SOL.lista[i] = s;
  if (abaAtual === 'estsol') renderSolicitacao();
}
function solMapasHtml(a, ro) {
  const ms = a.mapas || [];
  if (!ms.length) return '';
  return `<div class="bloco"><div class="bloco-cab"><h2>Mapas 3D da seleção (${ms.length})</h2><span class="nota">Entram no PDF ao criar a solicitação: vista 3D e vista de cima com eixos e TAGs.</span></div>
    <div class="sol-mapas">${ms.map((m, k) => `<figure class="sol-mapa">${m.mini ? `<img src="${esc(m.mini)}" alt="Mapa 3D ${k + 1}">` : ''}
      <figcaption><b>Mapa ${k + 1}</b> · ${nf(m.n || 0, 0)} peça(s) · ${solKg(m.kg || 0)} kg · ${nf(m.tags || 0, 0)} TAG(s)
        ${m.obra !== undefined ? `<br><span class="sol-mleg"><i style="background:#facc15"></i>${nf(m.n || 0, 0)} solicitadas <i style="background:#2563eb"></i>${nf(m.obra, 0)} na obra <i style="background:#16a34a"></i>${nf(m.montadas || 0, 0)} içadas/torqueadas <i style="background:#dc2626"></i>${nf(m.atraso || 0, 0)} atrasadas</span>` : ''}
        ${m.eixos ? `<br>Eixos ${esc(m.eixos)}` : ''}${m.area ? `<br><span class="nota">${esc(m.area)}</span>` : ''}
        <br><small>${esc(m.por || '')} · ${solData(m.em)}</small>
        ${ro ? '' : `<br><button type="button" class="btn sol-x" data-sol="mapa-rem" data-mapa="${esc(m.id)}">Tirar este mapa</button>`}</figcaption></figure>`).join('')}</div></div>`;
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
  const subs = (typeof subsVisiveis === 'function' ? subsVisiveis('estsol', [['edicao', 'Solicitação em edição'], ['registradas', 'Solicitações registradas'], ['avulsos', 'Itens para solicitar']]) : [['edicao'], ['registradas'], ['avulsos']]).map(x => x[0]);
  if (!subs.includes(SOL.sub)) SOL.sub = subs[0];
  const nReg = SOL.lista.filter(s => s.situacao !== 'rascunho').length, nRasc = SOL.lista.filter(s => s.situacao === 'rascunho').length;
  const rot = { avulsos: 'Itens para solicitar ('+(SOL.itensAvulsos||[]).length+')', edicao: `Solicitação em edição${nRasc ? ` (${nRasc} criada${nRasc > 1 ? 's' : ''})` : ''}`, registradas: `Solicitações registradas (${nReg})` };
  let h = `<div class="bloco-cab sol-topo"><h2>Solicitações de materiais e fixadores</h2>
    <div class="seg">${subs.map(k => `<button type="button" data-sol-sub="${k}" class="${k === SOL.sub ? 'ativa' : ''}">${rot[k]}</button>`).join('')}</div>${SOL.podeEnviar ? '<button type="button" class="btn" data-sol="redmine-config">Configurar envio ao Redmine</button>' : ''}</div>`;
  if (SOL.erro) h += `<p class="sol-aviso erro">${esc(SOL.erro)}</p>`;
  try {
    h += SOL.sub === 'registradas' ? solRegistradasHtml() : SOL.sub === 'avulsos' ? solAvulsosHtml() : solEdicaoHtml();
  } catch (e) { h += `<div class="bloco"><p class="vazio">Erro ao montar a tela: ${esc(e.message)}</p></div>`; }
  box.innerHTML = h;
  solStatusSalvo(); solErroFinalizar();
  if (!box._sol) { box._sol = true; solLigar(box); }
}

function solEdicaoHtml() {
  const a = SOL.atual;
  if (!a) {
    const rasc = SOL.lista.filter(s => s.situacao === 'rascunho');   // CRIADAS (em edição)
    return `<div class="bloco"><p class="sol-intro">Monte o pedido de material para a fábrica: escolha itens do <b>cadastro de Materiais e do IFC</b> ou marque uma área no <b>Modelo 3D</b>
      e traga só o que ainda não foi enviado. A solicitação nasce <b>CRIADA</b> e pode ser editada; <b>Finalizar solicitação</b> registra o PDF e a deixa <b>FINALIZADA</b>.
      Abrir e fechar uma ENVIADA sem mudanças mantém o envio. Ao salvar uma mudança, passa a <b>EM ALTERAÇÃO</b>; finalize novamente; o reenvio atualiza a mesma tarefa com uma revisão e novo PDF. Só a FINALIZADA vai ao Redmine (<b>Enviar Redmine</b> na lista ou aqui) e passa a <b>ENVIADA</b>. <b>Cancelar</b> deixa a solicitação <b>CANCELADA</b>; se já tinha sido enviada, abre uma nova tarefa no Redmine, no mesmo destino, pedindo o cancelamento do pedido.</p>
      ${SOL.podeEditar ? `<div class="sol-acoes"><button type="button" class="btn primario" data-sol="nova">+ Nova solicitação de material</button>
        <button type="button" class="btn" data-sol="fixadores-nova">+ Solicitação de fixadores</button>
        <button type="button" class="btn" data-sol="mapear">Adicionar por mapeamento (3D)</button></div>` : '<p class="nota">Seu usuário só consulta Suprimentos.</p>'}
      ${rasc.length ? `<h3 class="sol-h3">Solicitações em edição, ainda não finalizadas</h3><div class="tabela-rolagem"><table data-sem-ferramentas><thead><tr><th>Código</th><th>Título</th><th>Itens</th><th>Peso</th><th>Atualizado</th><th></th></tr></thead><tbody>
        ${rasc.map(s => `<tr><td><b>${esc(s.codigo)}</b></td><td>${esc(s.titulo || '(sem título)')}</td><td>${s.itens.length}</td><td>${solPesoTxt(s)}</td>
          <td>${esc(s.atualizado_por)} · ${solData(s.atualizado_em)}</td><td><button type="button" class="btn" data-sol="abrir" data-id="${s.id}">Continuar editando</button></td></tr>`).join('')}
        </tbody></table></div>` : ''}</div>`;
  }
  const ro = !SOL.podeEditar, fixadores = solTipo(a) === 'fixadores';
  const dis = ro ? ' disabled' : '';
  let h = `<div class="bloco sol-cab">
    <div class="sol-cab-l"><small>${fixadores ? 'SOLICITAÇÃO DE FIXADORES' : 'SOLICITAÇÃO DE MATERIAL'}</small><div class="sol-cod">${a.codigo ? esc(a.codigo) : '<span class="nota">código gerado ao salvar</span>'}${solSitSelo(a)}</div>
      <span id="solSalvo" class="sol-salvo"></span></div>
    ${a.redmine_id ? `<p class="sol-aviso">Revisão da <b>tarefa #${a.redmine_id}</b>. Finalize e reenvie para comunicar as alterações. A versão anterior permanece no Histórico.</p>` : ''}
    <div class="sol-campos">
      <label class="sol-tit">Título<input id="solTitulo" maxlength="200" value="${esc(a.titulo)}" placeholder="Ex.: Vigas e terças do eixo 05 ao 08"${dis}></label>
      <label>Necessário na obra até<input type="date" id="solPrazo" value="${esc(a.prazo)}"${dis}></label>
      <label>Local de entrega<input id="solLocal" maxlength="200" value="${esc(a.local_entrega)}" placeholder="Ex.: canteiro — portão 2"${dis}></label>
      <label class="sol-obs">Observações<textarea id="solObs" rows="2" maxlength="4000"${dis}>${esc(a.obs)}</textarea></label>
    </div>
    <div class="sol-acoes">
      ${ro ? '' : `${fixadores ? '' : '<button type="button" class="btn" data-sol="mapear" title="Abre o Modelo 3D para marcar a área">Adicionar por mapeamento (3D)</button>'}<button type="button" class="btn" data-sol="manual">+ Item avulso</button>`}
      ${a.situacao === 'rascunho' && a.itens.length ? `<button type="button" class="btn" data-sol="previa-pdf" title="Mostra como o PDF vai ficar, com o alerta de pendente de finalização (não registra nem envia)">Ver prévia do PDF</button>` : ''}
      ${ro ? '' : `<button type="button" class="btn" data-sol="criar" title="Salva a solicitação, registra o PDF, marca como FINALIZADA e volta para a lista"${a.itens.length && !SOL.pdfOcupado ? '' : ' disabled'}>Finalizar solicitação</button>`}
      ${SOL.podeEnviar ? `<button type="button" class="btn primario" data-sol="enviar"${solEnviavel(a) ? ' title="Envia a solicitação FINALIZADA ao Redmine"' : ' disabled title="Finalize a solicitação para liberar o envio ao Redmine"'}>${a.redmine_id ? 'Reenviar na mesma tarefa' : 'Enviar ao Redmine'}</button>`
        : ro ? '' : '<span class="nota sol-nota-env">Só a conta conectada ao Redmine envia. Finalize a solicitação; ela envia depois.</span>'}
      ${!ro && a.id && a.situacao === 'criada' ? `<button type="button" class="btn" data-sol="reabrir" data-id="${a.id}" title="Volta para CRIADA (o PDF registrado deixa de valer)" aria-label="Voltar para CRIADA" style="padding:5px 9px;vertical-align:middle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block"><path d="M3 10a9 9 0 1 1 2.7 8.3"/><path d="M3 4v6h6"/></svg></button>` : ''}
      <span class="sol-sep"></span>
      <button type="button" class="btn" data-sol="fechar">Fechar</button>
      ${!ro && a.id && !a.redmine_id ? `<button type="button" class="btn perigo" data-sol="excluir">${SOL.confExcluir ? 'Confirmar: excluir a solicitação' : 'Excluir'}</button>` : ''}
    </div></div>`;
  h += `<div class="bloco"><div class="bloco-cab"><h2>Itens da solicitação</h2><span id="solTotais" class="sol-totais"></span></div>
    ${fixadores ? solFixTabela(a.itens, false) : a.itens.length ? `<div class="tabela-rolagem"><table class="sol-itens" data-sem-ferramentas data-sem-limite><thead><tr><th>#</th><th>TAG</th><th>Nome</th><th>Origem</th><th>Área / local</th>
      <th class="num">Peso unit. (kg)</th><th class="num">Quantidade</th><th class="num">Peso total (kg)</th><th>Observação</th><th></th></tr></thead><tbody>
      ${a.itens.map((x, k) => `<tr data-k="${k}"><td>${k + 1}</td><td><b>${esc(x.tag || '—')}</b></td><td>${esc(x.nome)}</td><td><span class="sol-org ${esc(x.origem)}">${esc(solOrigemTxt(x.origem))}</span></td>
        <td class="sol-area">${esc([x.area, x.local].filter(Boolean).join(' · ') || '—')}</td>
        <td class="num">${ro ? solKg(x.peso_unit) : `<input class="sol-in num" data-sol-campo="peso_unit" value="${x.peso_unit ? nf(x.peso_unit, 3) : ''}" inputmode="decimal">`}</td>
        <td class="num">${ro ? nf(x.qtd, 3) : `<input class="sol-in num sol-qtd" data-sol-campo="qtd" value="${nf(x.qtd, 3)}" inputmode="decimal">`} ${!ro&&x.origem==='manual'?'<select class="sol-in" data-sol-campo="un" aria-label="Unidade do item">'+solUnidadeOpcoes(x.un)+'</select>':'<small>'+esc(x.un||'un')+'</small>'}</td>
        <td class="num" data-sol-ptot>${solKg((Number(x.peso_unit) || 0) * (Number(x.qtd) || 0))}</td>
        <td>${ro ? esc(x.obs || '') : `<input class="sol-in" data-sol-campo="obs" value="${esc(x.obs || '')}" maxlength="300">`}</td>
        <td>${ro ? '' : `<button type="button" class="btn sol-x" data-sol="rem" title="Tirar da solicitação">✕</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhum item ainda. Adicione pelo catálogo abaixo ou por mapeamento no 3D.</p>'}</div>`;
  h += solMapasHtml(a, ro);
  if (fixadores) h += `<p class="nota">Planejado e recebido vêm de Suprimentos (Materiais e Remessas). Utilizado = consumo físico lançado ou, sem ele, a baixa automática pela produção. Saldo = planejado − recebido (negativo = chegou acima do planejado). Saldo disponível = recebido − utilizado. Informe a quantidade em Solicitação. O pedido não baixa nem reserva estoque. ${esc(SOL.posicaoErro || '')}</p>`;
  if (!ro) h += solCatalogoHtml();
  return h;
}

const solOrigemTxt = o => ({ regra: 'Regra de fixadores', cadastro: 'Cadastro', ifc: 'IFC', mapeamento: 'Mapeamento 3D', manual: 'Avulso' }[o] || o || '—');
function solPesoTxt(s) {
  const kg = (s.itens || []).reduce((t, x) => t + (Number(x.peso_unit) || 0) * (Number(x.qtd) || 0), 0);
  return kg ? (kg >= 1000 ? nf(kg / 1000, 2) + ' t' : nf(kg, 1) + ' kg') : '—';
}

// ---------------------------------------------------------------- documento PDF da solicitação (o mesmo gerador usado no anexo do Redmine)
const solPdfTexto = v => String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[–—−]/g, '-').replace(/\u00a0/g, ' ');

function solRvRotulo(rv) { const n=Math.max(0,Number(rv)||0);return n?'RV-'+String(n).padStart(2,'0'):'Original'; }
function solRvPdf(documento) {
  if(documento.rv!==undefined)return Math.max(0,Number(documento.rv)||0);
  const s=documento.solicitacao||{};
  if(s.pdf_rv!==null&&s.pdf_rv!==undefined)return Math.max(0,Number(s.pdf_rv)||0);
  return s.redmine_id ? Math.max(0,Number(s.revisao||1)-(s.situacao==='enviada'?1:0)) : 0;
}

function solPdfNome(documento) { return String(documento.arquivo || (documento.solicitacao.codigo + (solRvPdf(documento) ? '-' + solRvRotulo(solRvPdf(documento)) : '') + '.pdf')).replace(/[^a-zA-Z0-9_.-]/g, '_'); }
const solTagRelatorio = v => String(v || '').trim().toUpperCase();
const solUnRelatorio = v => { const u=solUnidade(v);return u==='m²'?'m2':u.toLowerCase(); };
const solQtdRelatorio = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;

// A descrição impressa é somente o nome. TAG, quantidade e peso têm colunas próprias.
function solNomeRelatorio(item, material) {
  const produto = String(material?.produto || '').trim();
  let nome = item.origem === 'regra' && item.nome ? String(item.nome) : produto && !/^(?:ESTRUTURA|ESTRUTURAL|FIXADOR|MATERIAL|PEÇA|PECA)$/i.test(produto) ? produto : String(item.nome || material?.material || item.tag || 'Item');
  nome = nome.split(/\r?\n/)[0]
    .replace(/\([^)]*(?:\bmm\b|\bkg\b|comprimento|peso|local\s*:)[^)]*\)/gi, '')
    .replace(/(?:\s*[|;]\s*|\s+[-–—]\s+)(?:local|eixos?|trecho|área|area|comprimento|comp\.?|peso|massa|c\s*=|l\s*=)\b.*$/i, '')
    .replace(/\b(?:comprimento|comp\.?|peso|massa)\s*[:=]?\s*[\d.,]+\s*(?:mm|kg|m)?/gi, '')
    .replace(/\b[CL]\s*=\s*[\d.,]+\s*(?:mm|m)\b/gi, '')
    .replace(/\b[\d.,]+\s*(?:mm|kg)\b/gi, '')
    .replace(/\b(?:local|eixos?|trecho|área|area)\s*:\s*.*$/i, '')
    .replace(/(?:\s*[-–—|;,:]\s*)+$/g, '').replace(/\s+/g, ' ').trim();
  return nome || String(item.tag || 'Item');
}

/** Normaliza a posição consultada sem inventar zero para TAG sem vínculo ou unidade divergente. */
function solDadosRelatorio(documento, posicao = documento.posicao || {}) {
  const s = documento.solicitacao, fixadores = solTipo(s) === 'fixadores', materiais = new Map(), historico = new Map();
  (posicao.materiais || []).forEach(m => {
    const k = solTagRelatorio(m.tag); if (!k) return;
    // A conciliação segue as TAGs de Suprimentos. Duplicidades não são somadas às cegas.
    if (materiais.has(k)) materiais.set(k, null); else materiais.set(k, m);
  });
  (posicao.solicitacoes || []).filter(p => Number(p.id) !== Number(s.id) && (['criada', 'enviada'].includes(p.situacao) || (p.redmine_id && ['rascunho','enviando'].includes(p.situacao)))).forEach(p => {
    (p.itens_enviados || p.itens || []).forEach(it => {
      const tag = solTagRelatorio(it.tag); if (!tag) return;
      const chave = tag + '|' + solUnRelatorio(it.un);
      // Linhas diferentes da mesma TAG no pedido ainda representam quantidades distintas.
      const qtd = solQtdRelatorio(it.qtd); if (qtd === null) return;
      const anterior = historico.get(chave) || { qtd: 0, pedidos: new Set() };
      anterior.qtd += qtd; anterior.pedidos.add(p.codigo); historico.set(chave, anterior);
    });
  });
  const linhas = (s.itens || []).map(it => {
    const material = materiais.get(solTagRelatorio(it.tag));
    const vinculado = !!material && (!material.un || solUnRelatorio(material.un) === solUnRelatorio(it.un));
    const plan = vinculado ? solQtdRelatorio(material.plan) : null, recebido = vinculado ? solQtdRelatorio(material.chegou) : null;
    const saldoAntigo = vinculado ? solQtdRelatorio(material.saldo) : null;
    // Documento registrado antes do campo "utilizado": deduz pelo saldo gravado (saldo = recebido − utilizado).
    const utilizado = vinculado ? solQtdRelatorio(material.utilizado) ?? (recebido !== null && saldoAntigo !== null ? recebido - saldoAntigo : null) : null;
    const saldo = recebido !== null && utilizado !== null ? recebido - utilizado : saldoAntigo;
    const necessario = null;
    const falta = plan !== null && recebido !== null ? (fixadores ? plan - recebido : Math.max(0, plan - recebido)) : null;
    const qtd = solQtdRelatorio(it.qtd), anterior = historico.get(solTagRelatorio(it.tag) + '|' + solUnRelatorio(it.un));
    const peso = solQtdRelatorio(it.peso_unit);
    const locais = [...new Map([it.local, it.area].map(v => String(v || '').trim()).filter(Boolean).map(v => [v.toLocaleUpperCase('pt-BR'), v])).values()];
    return { tag: it.tag || '—', nome: solNomeRelatorio(it, material), local: locais.join(' · ') || '—', un: it.un || 'un', plan, necessario, recebido, utilizado, saldo, falta,
      pedido: qtd, anteriores: posicao.solicitacoes ? (anterior?.qtd || 0) : null,
      apos: falta === null || qtd === null ? null : Math.max(0, falta - qtd),
      peso: peso > 0 && qtd !== null ? peso * qtd : null, obs: it.obs || '', semVinculo: !vinculado,
      excesso: falta !== null && qtd > Math.max(0, falta) + .0005, pedidosAnteriores: [...(anterior?.pedidos || [])] };
  });
  return { linhas, fixadores, consultado_em: posicao.consultado_em || documento.emitido_em, aviso: posicao.aviso || '',
    peso: linhas.reduce((t, l) => t + (l.peso || 0), 0), semVinculo: linhas.filter(l => l.semVinculo).length,
    semSaldo: linhas.filter(l => l.saldo !== null && l.saldo <= 0).length, semRecebimento: linhas.filter(l => l.recebido === 0).length,
    comHistorico: linhas.filter(l => l.anteriores > 0).length, excesso: linhas.filter(l => l.excesso).length };
}

async function solConsultarPosicao(documento) {
  if (typeof rsItens !== 'function' || typeof API === 'undefined') throw new Error('Atualize o sistema para carregar a biblioteca de Suprimentos.');
  const ler = async rota => { const r = await fetch(API + rota, { cache: 'no-store' }); const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error(j?.erro || 'Não foi possível atualizar a posição de materiais.'); return j; };
  // Não altera a aba, o período nem os dados em edição. Só consulta as mesmas fontes das telas.
  const [dados, estoque, frentes, pedidos] = await Promise.all([ler('dados'), ler('estoque-planilha'), ler('frentes-montagem'), solApi('listar')]);
  if (!dados.modelo || !Array.isArray(estoque.materiais) || !Array.isArray(pedidos.solicitacoes)) throw new Error('A posição de materiais está incompleta. Tente atualizar o sistema.');
  if (dados.obra?.id && documento.obra?.id && Number(dados.obra.id) !== Number(documento.obra.id)) throw new Error('A obra foi alterada durante a consulta. Abra novamente a solicitação.');
  const anterior = { D, M, T, EP, frentes: window._frentes };
  try {
    D = dados; M = dados.modelo; T = M.tabelas || {}; EP = estoque; window._frentes = frentes;
    const regras = M.estoque_ifc?.regras;
    if (!regras || !frentes.frentes) throw new Error('As regras de estoque ainda não carregaram. Atualize e tente novamente.');
    // Saldo = planejado − recebido (falta chegar). Saldo disponível = recebido − utilizado (consumo físico lançado ou, sem ele, a baixa automática).
    const materiais = rsItens(regras).map(m => {
      const chegou = Number(m.chegou) || 0, utilizado = Number(m.consumo) || 0;
      return { tag: m.tag, produto: m.produto, material: m.material, plan: m.plan, chegou, utilizado, saldo: chegou - utilizado };
    });
    // Mantém a unidade do cadastro para não comparar metros ou kg com unidades.
    const unidades = new Map((T.materiais || []).map(m => [solTagRelatorio(m.codigo), m.unidade || 'un']));
    materiais.forEach(m => { m.un = unidades.get(solTagRelatorio(m.tag)) || 'un'; });
    const consulta = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    return { materiais, solicitacoes: pedidos.solicitacoes, consultado_em: consulta };
  } finally { D = anterior.D; M = anterior.M; T = anterior.T; EP = anterior.EP; window._frentes = anterior.frentes; }
}

function solMontarPdf(documento, opcoes = {}) {
  const s = documento.solicitacao, dados = solDadosRelatorio(documento, opcoes.posicao), fixadores = dados.fixadores;
  const rv=solRvPdf(documento), codigoDocumento=s.codigo+(rv?'-'+solRvRotulo(rv):'');
  const tipoTitulo = fixadores ? 'Solicitação de fixadores' : 'Solicitação de material';
  if (!s.codigo || !s.titulo || !dados.linhas.length) throw new Error('Salve o título e os itens antes de criar a solicitação.');
  const Pdf = opcoes.jsPDF || window.jspdf?.jsPDF;
  if (!Pdf || typeof relPdfCabecalhoTabela !== 'function' || typeof relPdfRodape !== 'function') throw new Error('Atualize o sistema para carregar a biblioteca de relatórios.');
  const pdf = new Pdf({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: (opcoes.pendente ? 'PRÉVIA (pendente de finalização) - ' : '') + tipoTitulo + ' - ' + codigoDocumento, subject: s.titulo, author: s.criado_por || '', creator: 'MTEC Engenharia - Biblioteca de relatórios' });
  const azul = [10, 44, 87], cinza = [92, 106, 122], tinta = [23, 38, 57], borda = [221, 228, 237];
  const margem = 13, largura = 271, limite = 194;
  const qtd = v => v === null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const peso = v => v === null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const data = v => /^\d{4}-\d{2}-\d{2}/.test(v || '') ? String(v).slice(0, 10).split('-').reverse().join('/') : (v || 'Não informado');
  const texto = (t, x, yy, tam = 8, bold = false, cor = tinta, opt = {}) => { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(tam); pdf.setTextColor(...cor); pdf.text(Array.isArray(t) ? t.map(solPdfTexto) : solPdfTexto(t), x, yy, opt); };
  const quebra = (t, w, tam = 8, bold = false) => { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(tam); return pdf.splitTextToSize(solPdfTexto(t), w); };
  let y, emTabela = false;
  const cab = continua => { y = relPdfCabecalhoTabela(pdf, { titulo: tipoTitulo, codigo: codigoDocumento, emissor: opcoes.emissor, logo: opcoes.logo, cores: opcoes.cores, continuacao: continua }) + 5; };
  const colunas = [
    // Solicitação logo depois da unidade (coluna em destaque). Larguras somam 271 mm.
    ['tag', 'TAG', fixadores ? 16 : 17], ['nome', 'Descrição do item', fixadores ? 42 : 60], ['local', 'Local', 60], ['un', 'Un.', fixadores ? 7 : 8], ['pedido', 'Solicitação', 18],
    ['plan', 'Planejado', fixadores ? 15 : 17], ['recebido', 'Recebido', fixadores ? 15 : 18],
    ...(fixadores ? [['utilizado', 'Utilizado', 15], ['falta', 'Saldo\n(plan. − rec.)', 17], ['saldo', 'Saldo disp.\n(rec. − util.)', 17]] : [['falta', 'Saldo', 17]]), ['anteriores', 'Já solicitado\n(anterior)', 17], ['apos', 'Saldo após a\nsolicitação', 17], ['peso', fixadores ? 'Peso\n(kg)' : 'Peso da\nsolicitação (kg)', fixadores ? 15 : 22],
  ];
  /** Cabe numa linha só: reduz a letra até o mínimo legível; só quebra se nem no mínimo couber. */
  const ajusta = (v, w, base, min, bold) => {
    const t = solPdfTexto(v); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(base);
    const wd = pdf.getTextWidth(t); if (wd <= w) return { l: [t], fs: base };
    const fs = Math.max(min, Math.floor(base * w / wd * 10) / 10); pdf.setFontSize(fs);
    // Nem no mínimo coube: quebra numa letra um pouco maior, que continua legível.
    const fq = Math.max(min, 5.6);
    return pdf.getTextWidth(t) <= w ? { l: [t], fs } : { l: quebra(t, w, fq, bold), fs: fq };
  };
  const PT = 0.3528, FS = 7, MIN = { nome: 5.8, local: 5 }, ambar = [245, 158, 11];
  const widths = colunas.map(c => c[2]), pedidoCol = colunas.findIndex(c => c[0] === 'pedido'), saldoCol = colunas.findIndex(c => c[0] === 'saldo'), xs = [margem]; widths.forEach(w => xs.push(xs.at(-1) + w));
  const cabTabela = () => {
    pdf.setFillColor(...azul); pdf.rect(margem, y, largura, 8.6, 'F');
    pdf.setFillColor(...ambar); pdf.rect(xs[pedidoCol], y, widths[pedidoCol], 8.6, 'F');
    colunas.forEach((c, i) => {
      const dest = i === pedidoCol, ps = c[1].split('\n'), fs = Math.min(...ps.map(t => ajusta(t, widths[i] - 2.4, dest ? 7.4 : 6.6, 5, true).fs));
      texto(ps, xs[i] + 1.2, y + (ps.length > 1 ? 3.3 : 5.1), fs, true, dest ? [69, 26, 3] : [255, 255, 255], { lineHeightFactor: 1.15 });
    }); y += 8.6;
  };
  const nova = () => { pdf.addPage(); cab(true); if (emTabela) cabTabela(); };
  const precisa = h => { if (y + h > limite) nova(); };
  cab(false);
  const titulo = quebra(s.titulo, largura, 10, true); texto(titulo, margem, y, 10, true); y += titulo.length * 4 + 3;
  if (opcoes.pendente) {
    // Prévia de solicitação CRIADA: alerta em destaque na primeira página (o PDF não é registrado nem enviado).
    const vermelho = [185, 28, 28], msg = quebra('Prévia gerada em ' + (opcoes.pendente.em || '') + (opcoes.pendente.por ? ' por ' + opcoes.pendente.por : '') + '. Este documento ainda não foi finalizado: não está registrado, não foi enviado ao Redmine e pode mudar até a finalização. Não use para compra, fabricação ou envio.', largura - 12, 7.6);
    const ha = 9 + msg.length * 3.3;
    pdf.setFillColor(254, 242, 242); pdf.rect(margem, y, largura, ha, 'F');
    pdf.setFillColor(...vermelho); pdf.rect(margem, y, 2.2, ha, 'F');
    pdf.setDrawColor(...vermelho); pdf.setLineWidth(.4); pdf.rect(margem, y, largura, ha, 'S');
    texto('ATENÇÃO: SOLICITAÇÃO CRIADA - PENDENTE DE FINALIZAÇÃO', margem + 6, y + 5.2, 9.5, true, vermelho);
    texto(msg, margem + 6, y + 9.4, 7.6, false, [127, 29, 29], { lineHeightFactor: 1.15 }); y += ha + 3;
  }
  const info = [
    ['Obra', documento.obra?.nome || 'Obra', 92], ['Solicitante', s.criado_por || 'Não informado', 74],
    ['Necessário até', data(s.prazo), 42], ['Situação', ({ rascunho: s.redmine_id ? 'Em alteração - pendente de finalização' : opcoes.pendente ? 'Criada - pendente de finalização' : 'Criada', criada: 'Finalizada', enviada: 'Enviada', cancelada: 'Cancelada' })[s.situacao] || 'Finalizada', 63],
  ];
  let xx = margem; const alturas = info.map(([k, v, w]) => quebra(v, w - 5, 8)); const hi = 8 + Math.max(...alturas.map(l => l.length)) * 3.4;
  pdf.setFillColor(243, 246, 250); pdf.rect(margem, y, largura, hi, 'F');
  info.forEach(([k, v, w], i) => { texto(k.toUpperCase(), xx + 2, y + 4, 6, true, cinza); texto(alturas[i], xx + 2, y + 8, 8, false); xx += w; }); y += hi + 3;
  const cards = [
    ['Itens nesta solicitação', String(dados.linhas.length), 'TAGs / linhas solicitadas'],
    ['Peso desta solicitação', peso(dados.peso) + ' kg', 'estimativa com pesos cadastrados'],
    fixadores ? ['Itens sem saldo', String(dados.semSaldo), 'posição disponível igual a zero ou negativa'] : ['Sem recebimento', String(dados.semRecebimento), 'itens desta solicitação ainda não recebidos'],
    ['Com pedido anterior', String(dados.comHistorico), 'conferir o histórico antes de repetir'],
  ];
  cards.forEach(([k, v, sub], i) => { const x = margem + i * 68.5; pdf.setFillColor(246, 248, 252); pdf.rect(x, y, 65.5, 15, 'F'); pdf.setFillColor(...(i === 2 && (fixadores ? dados.semSaldo : dados.semRecebimento) ? [200, 30, 40] : azul)); pdf.rect(x, y, 1, 15, 'F'); texto(k.toUpperCase(), x + 3, y + 4, 6.2, true, cinza); texto(v, x + 3, y + 9, 11, true, azul); texto(sub, x + 3, y + 12.8, 5.7, false, cinza); }); y += 19;
  emTabela = true; cabTabela();
  dados.linhas.forEach((l, k) => {
    const vals = colunas.map(([campo]) => campo === 'peso' ? peso(l.peso) : ['tag', 'nome', 'local', 'un'].includes(campo) ? l[campo] : qtd(l[campo]));
    const cs = vals.map((v, i) => ajusta(v, widths[i] - 2.4, i === pedidoCol ? 8 : FS, MIN[colunas[i][0]] || 5.4, i === 0 || i === pedidoCol));
    const alt = c => c.l.length * c.fs * PT * 1.15, h = Math.max(4.9, Math.max(...cs.map(alt)) + 1.9);
    precisa(h); pdf.setFillColor(...(k % 2 ? [247, 249, 252] : [255, 255, 255])); pdf.rect(margem, y, largura, h, 'F');
    pdf.setDrawColor(...borda); pdf.setLineWidth(.15); pdf.line(margem, y + h, 284, y + h);
    // Coluna da Solicitação em destaque: fundo âmbar claro com bordas laterais âmbar.
    pdf.setFillColor(254, 243, 199); pdf.rect(xs[pedidoCol], y, widths[pedidoCol], h, 'F');
    pdf.setDrawColor(...ambar); pdf.setLineWidth(.5); pdf.line(xs[pedidoCol], y, xs[pedidoCol], y + h); pdf.line(xs[pedidoCol + 1], y, xs[pedidoCol + 1], y + h);
    cs.forEach((c, i) => {
      const direita = !['tag', 'nome', 'local', 'un'].includes(colunas[i][0]), cor = i === saldoCol && l.saldo < 0 || i === pedidoCol && l.excesso ? [182, 36, 36] : i === pedidoCol ? [69, 26, 3] : tinta;
      // Centraliza na altura da linha, para letras de tamanhos diferentes ficarem alinhadas.
      const base = y + (h - alt(c)) / 2 + c.fs * PT * 0.86;
      texto(c.l, direita ? xs[i + 1] - 1.2 : xs[i] + 1.2, base, c.fs, i === 0 || i === pedidoCol, cor, { ...(direita ? { align: 'right' } : {}), lineHeightFactor: 1.15 });
    }); y += h;
  });
  emTabela = false; precisa(9); pdf.setFillColor(235, 240, 248); pdf.rect(margem, y, largura, 7, 'F'); texto('PESO TOTAL ESTIMADO DESTA SOLICITAÇÃO', margem + 2, y + 4.6, 7.5, true); texto(peso(dados.peso) + ' kg', 282, y + 4.6, 9, true, azul, { align: 'right' }); y += 11;
  const secao = (rotulo, conteudo) => {
    if (!conteudo) return; precisa(11); texto(rotulo.toUpperCase(), margem, y, 8, true, azul); y += 4;
    for (const l of quebra(conteudo, largura, 7)) { precisa(4); texto(l, margem, y, 7); y += 3.2; } y += 1.5;
  };
  secao('Leitura das quantidades', fixadores ? 'Planejado e recebido conforme Suprimentos (Materiais e Remessas). Utilizado = consumo físico lançado ou, sem ele, a baixa automática pela produção. Saldo = planejado − recebido (negativo = recebido acima do planejado). Saldo disponível = recebido − utilizado. Solicitação = quantidade informada pelo solicitante, sem cálculo por regras e sem baixar ou reservar estoque. Saldo após a solicitação = saldo menos solicitação, se entregue.' : 'Solicitação = quantidade pedida neste documento (coluna em destaque). Recebido = recebido acumulado na obra. Saldo = planejado menos recebido (mínimo zero). Saldo após a solicitação = saldo menos a solicitação, se ela for entregue.');
  secao('Histórico de solicitações', 'Já solicitado (anterior) soma outras solicitações Finalizadas e Enviadas da mesma TAG e unidade; exclui esta solicitação, as ainda em edição (Criadas) e as Canceladas. É histórico, pode conter material já recebido e não foi abatido do saldo.');
  if (s.local_entrega) secao('Entrega', s.local_entrega);
  secao('Observações', s.obs || 'Nenhuma observação informada.');
  const obsItens = dados.linhas.filter(l => l.obs).map(l => l.tag + ': ' + l.obs).join(' | '); if (obsItens) secao('Observações dos itens', obsItens);
  const avisos = [dados.semVinculo ? dados.semVinculo + ' item(ns) sem conciliação de estoque: campos indicados por traço, sem presumir zero.' : '', dados.excesso ? dados.excesso + ' item(ns) com quantidade pedida acima da necessidade atual: conferir antes do envio.' : '', dados.linhas.some(l => l.peso === null) ? 'Itens sem peso cadastrado não compõem o peso total.' : '', dados.aviso].filter(Boolean).join(' ');
  if (avisos) secao('Conferência', avisos);
  secao('Posição consultada', String(dados.consultado_em || '') + '. Quantidades de estoque e histórico registradas na geração deste PDF.');
  solPdfMapas(pdf, documento.mapas || [], { margem, largura, limite, texto, quebra, azul, cinza, cab: () => cab(true), y: () => y, setY: v => { y = v; } });
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i); relPdfRodape(pdf, 297, 210, codigoDocumento, i, paginas, (documento.obra?.nome || 'OBRA') + ' | ' + (opcoes.emissor || 'GESTÃO'));
    if (opcoes.previa) texto('PRÉVIA - DADOS DE EXEMPLO', margem, 198, 6.5, true, cinza);
    if (opcoes.pendente) {
      // Marca d'água em todas as páginas + aviso no rodapé: a prévia não pode passar por documento finalizado.
      const gs = pdf.GState ? pdf.setGState.bind(pdf) : null;
      if (gs) gs(new pdf.GState({ opacity: 0.1 }));
      texto('PENDENTE DE FINALIZAÇÃO', 148.5, 150, 44, true, [185, 28, 28], { align: 'center', angle: 18 });
      if (gs) gs(new pdf.GState({ opacity: 1 }));
      texto('PRÉVIA - SOLICITAÇÃO CRIADA, PENDENTE DE FINALIZAÇÃO (NÃO REGISTRADA E NÃO ENVIADA)', margem, 198, 6.8, true, [185, 28, 28]);
    }
  }
  return { blob: new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' }), paginas, dados };
}

/** Uma página por mapa 3D anexado pelo mapeamento: vista 3D e vista de cima lado a lado, legenda e TAGs da seleção. */
function solPdfMapas(pdf, mapas, o) {
  const { margem, largura, texto, quebra, azul, cinza } = o;
  mapas.forEach((m, k) => {
    if (!m.img3d || !m.imgTopo) return;
    pdf.addPage(); o.cab();
    let y = o.y();
    const dt = /^\d{4}-\d{2}-\d{2}/.test(m.em || '') ? String(m.em).slice(0, 10).split('-').reverse().join('/') + ' ' + String(m.em).slice(11, 16) : '';
    texto(`MAPA 3D DA SELEÇÃO ${k + 1} DE ${mapas.length}`, margem, y, 10, true, azul); y += 4.6;
    const resumo = `${Number(m.n || 0).toLocaleString('pt-BR')} peça(s) a solicitar (${Number(m.cinzas || 0).toLocaleString('pt-BR')} na fábrica/sem carga e ${Number(m.atrasadas || 0).toLocaleString('pt-BR')} atrasada(s)) · `
      + `${Number(m.kg || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg · ${m.tags || 0} TAG(s)`
      + (m.eixos ? ` · eixos ${m.eixos}` : '') + (m.area ? ` · ${m.area}` : '') + (dt ? ` · selecionado no Modelo 3D em ${dt}${m.por ? ' por ' + m.por : ''}` : '');
    const lr = quebra(resumo, largura, 7.5); texto(lr, margem, y, 7.5, false); y += lr.length * 3.3 + 1.5;
    const w = (largura - 5) / 2, h = w * 860 / 1400;
    [[m.img3d, margem], [m.imgTopo, margem + w + 5]].forEach(([img, x]) => {
      try { pdf.addImage(img, 'JPEG', x, y, w, h, undefined, 'FAST'); } catch (_) { texto('Imagem indisponível', x + 4, y + 8, 8, true, cinza); }
      pdf.setDrawColor(200, 208, 218); pdf.setLineWidth(.3); pdf.rect(x, y, w, h);
    });
    y += h + 4;
    texto('LEGENDA DAS CORES (QUANTIDADE DE PEÇAS NA ÁREA SELECIONADA)', margem, y, 7, true, azul); y += 4;
    const novo = m.obra !== undefined, nf0 = v => Number(v || 0).toLocaleString('pt-BR');
    const leg = novo ? [
      ['#facc15', 'Solicitada nesta seleção', m.n], ['#2563eb', 'Já na obra (no canteiro)', m.obra], ['#16a34a', 'Içada ou torqueada', m.montadas],
      ['#dc2626', 'Atrasada, ainda fora da obra', m.atraso], ['#c7ced6', 'Na fábrica, a caminho ou sem dado', m.outras],
      ...(m.solicitadas_antes ? [['#fde68a', 'Já em outra solicitação', m.solicitadas_antes]] : []),
    ] : [['#ea580c', 'Solicitada nesta seleção', m.n], ['#60a5fa', 'Selecionada, já fora da fábrica', null], ['#d3d8df', 'Restante do modelo', null]];
    const lw = largura / leg.length;
    leg.forEach(([cor, t, q], k) => {
      const x = margem + k * lw, c = cor.match(/\w\w/g).map(v => parseInt(v, 16));
      pdf.setFillColor(246, 248, 252); pdf.rect(x, y - 3.4, lw - 2, 9.5, 'F');
      pdf.setFillColor(...c); pdf.rect(x + 1.5, y - 2, 5, 6.5, 'F');
      texto(t, x + 8, y, 6.6, true); if (q !== null) texto(nf0(q) + ' peça(s)', x + 8, y + 3.5, 6.6, false, cinza);
    });
    y += 9.5;
    texto('Todo o modelo é pintado pela situação atual (remessas e apontamentos); fora da área selecionada as mesmas cores aparecem mais claras. Na área, as peças já na obra e as atrasadas são desenhadas por cima,', margem, y, 6.4, false, cinza); y += 3.2;
    texto('mesmo quando ficam debaixo das telhas ou vigas solicitadas. Peças acima da área ficam ocultas para não cobrir a seleção.', margem, y, 6.4, false, cinza); y += 3.2;
    texto('Pontos azuis marcam cada peça já na obra e pontos vermelhos cada atrasada (peças pequenas, como grapas e rufos, não aparecem na escala da obra). Eixos em linhas tracejadas.', margem, y, 6.4, false, cinza); y += 3.2;
    texto('Na vista de cima, etiqueta amarela = TAG solicitada e etiqueta azul = TAG já na obra, com quantas peças dela estão naquele ponto.', margem, y, 6.4, false, cinza); y += 5;
    const tags = (rot, lista) => {
      if (!lista?.length || y > o.limite) return;
      texto(rot, margem, y, 7, true, azul); y += 3.8;
      const l = quebra(lista.map(([t, q]) => `${t} (${Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 })})`).join(' · '), largura, 6.8);
      for (const linha of l) { if (y > o.limite) break; texto(linha, margem, y, 6.8, false); y += 3.1; }
      y += 1.5;
    };
    tags('TAGS SOLICITADAS NESTA SELEÇÃO (QUANTIDADE)', m.itens);
    tags('TAGS JÁ NA OBRA NESTA ÁREA (QUANTIDADE)', m.itens_obra);
    o.setY(y);
  });
}

async function solPdfMarca() {
  const emissor = typeof tplEmissor === 'function' ? tplEmissor() : null;
  if (!emissor?.marca) return { emissor: emissor?.nome || 'GESTÃO DE OBRAS' };
  try {
    const div = document.createElement('div'); div.innerHTML = emissor.marca;
    const original = div.querySelector('img'), svg = div.querySelector('svg');
    const src = original?.src || (svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)) : '');
    if (!src) return { emissor: emissor.nome };
    const img = await new Promise((ok, erro) => { const i = new Image(), limite = setTimeout(() => erro(new Error('Logo indisponível.')), 8000); i.onload = () => { clearTimeout(limite); ok(i); }; i.onerror = e => { clearTimeout(limite); erro(e); }; i.crossOrigin = 'anonymous'; i.src = src; });
    const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 180;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 600, 180);
    const r = Math.min(580 / img.naturalWidth, 160 / img.naturalHeight), w = img.naturalWidth * r, h = img.naturalHeight * r;
    ctx.drawImage(img, (600 - w) / 2, (180 - h) / 2, w, h);
    return { emissor: emissor.nome, logo: canvas.toDataURL('image/png') };
  } catch (_) { return { emissor: emissor.nome }; }
}
async function solDocumentoAtual(id) {
  if (!id) {
    const a = SOL.atual;
    if (!a || !a.itens?.length) throw new Error('Inclua ao menos um item antes de finalizar.');
    if (!a.titulo?.trim()) { solFaltaTitulo(); throw new Error('Falta o título: digite o título no campo em destaque e finalize de novo.'); }
    if (SOL.podeEditar) await solSalvar();
    if (!a.id || SOL.erroSalvar || (SOL.podeEditar && SOL.ver !== SOL.salvoVer)) throw new Error('Aguarde a gravação das alterações antes de criar o PDF.');
    id = a.id;
  }
  const j = await solApi('documento', { id });
  if (!j.documento?.hash || !j.documento?.solicitacao?.codigo) throw new Error('Não foi possível conferir a versão salva da solicitação.');
  return j.documento;
}
// Toda nova solicitação usa o layout atual da biblioteca ao criar e registrar seu PDF.
async function solGerarPdf(documento, extra = {}) {
  if (typeof relPdfLibs !== 'function') throw new Error('Atualize o sistema para carregar o gerador de PDF.');
  await relPdfLibs();
  const [marcas, posicao] = await Promise.all([solPdfMarca(), solConsultarPosicao(documento)]);
  const identidade = typeof tplIdentidade === 'function' ? tplIdentidade() : null;
  return solMontarPdf(documento, { ...marcas, posicao, cores: { cor: identidade?.cor, cor2: identidade?.cor2 }, ...extra });
}
async function solCriarSolicitacaoPdf(botao, voltar = true) {
  if (SOL.pdfOcupado || !SOL.podeEditar) return;
  SOL.pdfOcupado = true;
  const rotulo = botao?.textContent;
  if (botao) { botao.disabled = true; botao.textContent = 'Finalizando…'; }
  try {
    clearTimeout(SOL.timer);
    const documento = await solDocumentoAtual();
    const versao = SOL.ver, id = documento.solicitacao.id;
    const { blob } = await solGerarPdf({ ...documento, solicitacao: { ...documento.solicitacao, situacao: 'criada' } });
    if (SOL.atual?.id !== id || SOL.ver !== versao) throw new Error('A solicitação mudou durante a geração. Confira e crie novamente.');
    if (!(blob instanceof Blob) || blob.type !== 'application/pdf' || blob.size < 100 || blob.size > 15 * 1024 * 1024) throw new Error('Não foi possível gerar um PDF válido.');
    const form = new FormData(); form.set('acao', 'criar'); form.set('id', String(id)); form.set('documento_hash', documento.hash); form.set('documento_rv', String(solRvPdf(documento))); form.set('pdf', blob, solPdfNome(documento));
    const r = await fetch(SOL_URL, { method: 'POST', headers: { 'X-CSRF-Token': window.CSRF_TOKEN || '' }, body: form });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.solicitacao) throw new Error(j.erro || 'Não foi possível finalizar a solicitação com o PDF.');
    const s = j.solicitacao;
    SOL.lista = (SOL.lista || []).map(x => x.id === s.id ? s : x);
    if (SOL.atual?.id === id && SOL.ver === versao) {
      SOL.atual = voltar ? null : JSON.parse(JSON.stringify(s));
      if (voltar) SOL.sub = 'registradas';
      solContador(); renderSolicitacao();
    } else {
      // Alterações feitas enquanto o arquivo era gravado serão salvas como novo rascunho.
      throw new Error('A versão criada foi registrada, mas há alterações posteriores. Salve e crie novamente para atualizar o PDF.');
    }
    SOL.erroFinalizar = '';
    toast('Solicitação FINALIZADA. Use "Enviar Redmine" na lista para enviar, ou o olho para ver o PDF.');
    return s;
  } catch (e) { SOL.erroFinalizar = e.message || 'Não foi possível finalizar a solicitação.'; toast(SOL.erroFinalizar, true); solErroFinalizar(); return null; }
  finally {
    SOL.pdfOcupado = false;
    if (botao?.isConnected) { botao.textContent = rotulo; botao.disabled = false; }
    document.querySelectorAll('[data-sol="criar"]').forEach(b => { b.disabled = !SOL.atual?.itens?.length; });
  }
}

function solFaltaTitulo() {
  const t = document.getElementById('solTitulo');
  if (t) { t.classList.add('sol-inval'); t.focus(); t.addEventListener('input', () => t.classList.remove('sol-inval'), { once: true }); }
  toast('Falta o título: digite o título da solicitação e aperte Finalizar de novo.', true);
}
/** Mostra na tela (não só no aviso que some) por que a finalização falhou, para quem usar contar o motivo exato. */
function solErroFinalizar() {
  const cab = document.querySelector('#aba-estsol .sol-cab');
  if (!cab) return;
  let el = document.getElementById('solErroFin');
  if (!SOL.erroFinalizar) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'solErroFin'; el.className = 'sol-aviso erro'; cab.appendChild(el); }
  el.textContent = 'Não foi possível finalizar: ' + SOL.erroFinalizar;
}

/** CRIADA (rascunho) com título e itens: o olho mostra a prévia gerada na hora, com o alerta de pendente de finalização. */
function solPreviaPossivel(s) { return !!s && s.situacao === 'rascunho' && !!(s.itens || []).length && !!String(s.titulo || '').trim(); }
async function solVerPrevia(botao, id) {
  if (SOL.previaOcupada) return;
  SOL.previaOcupada = true;
  const rotulo = botao?.innerHTML;
  if (botao) { botao.disabled = true; if (!botao.querySelector('svg')) botao.textContent = 'Gerando prévia…'; }
  let urlBlob = '';
  try {
    if (!id) {
      // Na edição: grava o que foi digitado antes, para a prévia mostrar a versão atual.
      const a = SOL.atual;
      if (!a?.itens?.length) throw new Error('Inclua ao menos um item para ver a prévia do PDF.');
      if (!a.titulo?.trim()) { solFaltaTitulo(); throw new Error('Falta o título: digite o título para ver a prévia do PDF.'); }
      clearTimeout(SOL.timer);
      if (SOL.podeEditar) await solSalvar();
      if (!a.id || SOL.erroSalvar) throw new Error('Aguarde a gravação das alterações e tente de novo.');
      id = a.id;
    }
    const j = await solApi('documento', { id });
    const documento = j.documento;
    if (!documento?.solicitacao?.codigo) throw new Error('Não foi possível ler a solicitação.');
    if (documento.solicitacao.situacao !== 'rascunho') { SOL.previaOcupada = false; return solVerPdf(botao, id); }
    toast('Gerando a prévia do PDF…');
    const quem = documento.emitido_por || '';
    const em = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const { blob } = await solGerarPdf(documento, { pendente: { em, por: quem } });
    urlBlob = URL.createObjectURL(blob);
    const nome = 'PREVIA_' + solPdfNome(documento), dlg = document.createElement('dialog');
    dlg.className = 'sol-dlg'; dlg.style.cssText = 'width:min(1100px,95vw);max-width:95vw';
    dlg.innerHTML = `<div class="sol-dlg-f"><div class="sol-acoes"><h3 style="flex:1;margin:0">${esc(documento.solicitacao.codigo)} · prévia</h3>
      <a class="btn" download="${esc(nome)}" href="${urlBlob}">Baixar prévia (PDF)</a>
      <button type="button" class="btn" data-sol-fechar-pdf>Fechar</button></div>
      <p class="sol-aviso erro" style="margin:10px 0 0"><b>CRIADA · pendente de finalização.</b> Esta é uma prévia gerada agora: não fica registrada e não pode ser enviada ao Redmine nem por e-mail. Para registrar o PDF, use “Finalizar”.</p>
      <iframe title="Prévia do PDF da solicitação" style="display:block;width:100%;height:64vh;margin-top:12px;border:1px solid #ddd" src="${urlBlob}"></iframe>
      <p class="nota">Se o visualizador não abrir neste aparelho, use “Baixar prévia (PDF)”.</p></div>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { dlg.remove(); URL.revokeObjectURL(urlBlob); }, { once: true });
    dlg.querySelector('[data-sol-fechar-pdf]').onclick = () => dlg.close();
    dlg.showModal();
  } catch (e) { if (urlBlob) URL.revokeObjectURL(urlBlob); toast(e.message || 'Não foi possível gerar a prévia do PDF.', true); }
  finally {
    SOL.previaOcupada = false;
    if (botao?.isConnected) { botao.disabled = false; if (rotulo !== undefined) botao.innerHTML = rotulo; }
  }
}

async function solVerPdf(botao, id) {
  if (botao) botao.disabled = true;
  try {
    const j = await solApi('pdf_info', { id });
    if (!j.arquivo) throw new Error('O PDF da solicitação não está disponível.');
    // O endpoint entrega Content-Disposition com o código, inclusive ao baixar pelo visualizador.
    const url = 'solicitacao_pdf.php?id=' + encodeURIComponent(id), dlg = document.createElement('dialog');
    dlg.className = 'sol-dlg'; dlg.style.cssText = 'width:min(1100px,95vw);max-width:95vw';
    dlg.innerHTML = `<div class="sol-dlg-f"><div class="sol-acoes"><h3 style="flex:1;margin:0">${esc(j.arquivo)}</h3>
      <a class="btn" data-sol-baixar download="${esc(j.arquivo)}" href="${esc(url + '&baixar=1')}">Baixar PDF</a>
      ${SOL.podeEditar ? '<button type="button" class="btn" data-sol-email>Abrir envio por e-mail</button>' : ''}
      <button type="button" class="btn" data-sol-fechar-pdf>Fechar</button></div>
      <form data-sol-email-form hidden style="margin:12px 0;border:1px solid #ddd;padding:12px;border-radius:6px">
        <label>Destinatários (separe por vírgula ou ponto e vírgula)<input name="destinatarios" required maxlength="2500" placeholder="nome@empresa.com.br"></label>
        <label>Assunto<input name="assunto" maxlength="180" value="${esc(j.arquivo.replace(/\.pdf$/i, ''))}"></label>
        <label>Mensagem<textarea name="mensagem" maxlength="4000" rows="2">Segue em anexo a solicitação.</textarea></label>
        <p class="nota">O PDF registrado vai em anexo. O envio por e-mail mantém a situação atual da solicitação.</p>
        <button class="btn primario" type="submit">Enviar e-mail com PDF</button><p data-sol-email-retorno role="status"></p>
      </form>
      <iframe title="PDF da solicitação" style="display:block;width:100%;height:66vh;margin-top:12px;border:1px solid #ddd" src="${esc(url)}"></iframe>
      <p class="nota">Se o visualizador não abrir neste aparelho, use “Baixar PDF”.</p></div>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove(), { once: true });
    dlg.querySelector('[data-sol-fechar-pdf]').onclick = () => dlg.close();
    dlg.querySelector('[data-sol-email]')?.addEventListener('click', () => {
      const form = dlg.querySelector('form'); form.hidden = !form.hidden;
      if (!form.hidden) form.elements.destinatarios.focus();
    });
    dlg.querySelector('form').onsubmit = async ev => {
      ev.preventDefault();
      const form = ev.currentTarget, btn = form.querySelector('[type="submit"]'), retorno = form.querySelector('[data-sol-email-retorno]');
      if (btn.disabled) return;
      btn.disabled = true; retorno.textContent = 'Enviando…';
      try {
        const d = Object.fromEntries(new FormData(form).entries());
        const r = await solApi('email', { id, ...d });
        retorno.textContent = 'Envio aceito pelo servidor para: ' + r.envio.aceitos.join(', ') + (r.envio.falhas.length ? '. Falha para: ' + r.envio.falhas.join(', ') + '. Confira antes de reenviar.' : '.');
      } catch (e) { retorno.textContent = e.message; }
      finally { btn.disabled = false; }
    };
    dlg.showModal();
  } catch (e) { toast(e.message || 'Não foi possível abrir o PDF.', true); }
  finally { if (botao?.isConnected) botao.disabled = false; }
}

async function solEnviarComPdf(dados, documento) {
  // O servidor carrega o PDF já registrado. A tarefa recebe exatamente esse arquivo.
  return solApi('enviar', { ...dados, documento_hash: documento.hash });
}

function solCatalogoHtml() {
  if (solTipo(SOL.atual) === 'fixadores') return solFixCatalogoHtml();
  const f = SOL.filtro, cat = solCatalogo();
  const naSol = new Map((SOL.atual?.itens || []).map(x => [solChave(x), Number(x.qtd) || 0]));
  const t = f.txt.trim();
  const lista = cat.filter(c => (!f.tipo || c.tipo === f.tipo) && (!f.origem || (f.origem === 'ifc' ? c.origem === 'só IFC' : c.origem !== 'só IFC'))
    && (!f.falta || c.falta > 0) && (!t || solBuscaItem(c,t)));
  const nIfc = cat.filter(c => c.origem === 'só IFC').length;
  return `<div class="bloco"><div class="bloco-cab"><h2>Adicionar itens — Materiais, IFC e canteiro</h2>
      <span class="nota">${cat.length.toLocaleString('pt-BR')} itens (${(cat.length - nIfc).toLocaleString('pt-BR')} do cadastro · ${nIfc.toLocaleString('pt-BR')} só no IFC)</span></div>
    <div class="sol-filtros">
      <input id="solBusca" placeholder="Buscar TAG, nome, produto ou local" value="${esc(f.txt)}">
      <select id="solTipo"><option value="">Todos os tipos</option><option value="estrutura"${f.tipo === 'estrutura' ? ' selected' : ''}>Estrutura</option><option value="fixador"${f.tipo === 'fixador' ? ' selected' : ''}>Fixadores</option><option value="material"${f.tipo === 'material' ? ' selected' : ''}>Insumos / materiais</option><option value="avulso"${f.tipo === 'avulso' ? ' selected' : ''}>Itens de canteiro</option></select>
      <select id="solOrigem"><option value="">Todos os cadastros</option><option value="cad"${f.origem === 'cad' ? ' selected' : ''}>Só do cadastro</option><option value="ifc"${f.origem === 'ifc' ? ' selected' : ''}>Só no IFC (fora do cadastro)</option></select>
      <label class="sol-chk"><input type="checkbox" id="solFalta"${f.falta ? ' checked' : ''}> só o que falta chegar</label><button type="button" class="btn" data-sol="limpar-filtros">Limpar filtros</button>
      <span class="nota">${lista.length.toLocaleString('pt-BR')} na lista</span>
      ${lista.some(c => c.falta > 0) ? `<button type="button" class="btn" data-sol="addtodos" title="Adiciona cada item da lista com a quantidade que falta chegar">Adicionar todos da lista (o que falta)</button>` : ''}
    </div>
    <div class="tabela-rolagem"><table id="solCat" data-sem-ferramentas><thead><tr><th>TAG</th><th>Nome</th><th>Local</th><th>Tipo</th><th>Origem</th>
      <th class="num">Peso unit. (kg)</th><th class="num">Planejado</th><th class="num">RECEBIDO</th><th class="num">PENDENTE</th><th class="num">Na solicitação</th><th>Quantidade</th></tr></thead><tbody>
      ${lista.map(c => { const q = naSol.get(solChave(c)) || 0; return `<tr data-cat="${esc(c.tag || c.nome)}"><td><b>${esc(c.tag || '(sem TAG)')}</b></td><td>${esc(c.nome)}</td><td class="sol-area">${esc(c.local || '—')}</td>
        <td>${solTipoItemRot(c)}</td><td>${esc(c.origem)}</td><td class="num">${solKg(c.peso_unit)}</td>
        <td class="num">${nf(c.planejado, 2)}</td><td class="num">${nf(c.chegou, 2)}</td><td class="num ${c.falta > 0 ? 'sol-falta' : ''}">${nf(c.falta, 2)}</td>
        <td class="num">${q ? `<b>${nf(q, 3)}</b>` : '—'}</td>
        <td class="sol-add"><input class="sol-in num" data-sol-catq value="${c.falta > 0 ? nf(c.falta, 3) : 1}" inputmode="decimal"><small>${esc(c.un)}</small><button type="button" class="btn" data-sol="add">+ Adicionar</button></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}

function solRegistradasHtml() {
  const t = SOL.buscaReg.trim().toUpperCase();
  const lista = SOL.lista.filter(s => !t || `${s.codigo} ${s.titulo} ${s.redmine_id} ${s.criado_por} ${s.enviado_por} ${s.itens.map(x => x.tag + ' ' + x.nome).join(' ')}`.toUpperCase().includes(t));
  const de = sit => lista.filter(s => s.situacao === sit);
  const env = de('enviada'), criadas = de('criada'), pendentes = [...de('enviando'), ...de('cancelando')], rasc = de('rascunho'), canc = de('cancelada');
  const linha = s => {
    const enviada = s.redmine_id && s.enviado_em, editavel = ['rascunho', 'criada'].includes(s.situacao), cn = s.cancelamento;
    const podeEnv = solEnviavel(s), podeCanc = ['rascunho', 'criada', 'enviada'].includes(s.situacao);
    return `<tr class="${s.situacao === 'rascunho' ? 'sol-l-rasc' : s.situacao === 'cancelada' ? 'sol-l-canc' : ''}"><td><b>${esc(s.codigo)}</b></td><td>${esc(s.titulo || '(sem título)')}<br><small>${solTipo(s) === 'fixadores' ? 'Fixadores' : 'Material'}</small></td>
      <td>${solSitSelo(s)}${s.situacao === 'criada' && s.finalizada_em ? `<br><small>${s.finalizada_por ? 'por ' + esc(s.finalizada_por) + ' · ' : ''}em ${solData(s.finalizada_em)}</small>` : ''}${cn ? `<br><small title="${esc(cn.motivo || '')}">por ${esc(cn.por || '')} · ${solData(cn.em)}</small>` : ''}</td>
      <td class="num">${s.itens.length}</td><td class="num">${solPesoTxt(s)}</td><td>${s.prazo ? fdA(s.prazo) : '—'}</td>
      <td>${esc(s.criado_por)}<br><small>${solData(s.criado_em)}</small></td>
      <td>${enviada ? `${esc(s.enviado_por)}<br><small>${solData(s.enviado_em)}</small>` : '—'}</td>
      <td>${s.redmine_id ? `<a class="sol-tarefa" href="${esc(s.redmine_url)}" target="_blank" rel="noopener">Tarefa #${s.redmine_id}</a><br><small>${esc(s.redmine_projeto || '')} · ${solRvRotulo(Math.max(0,(s.revisao || 1)-1))}${['rascunho','criada'].includes(s.situacao) ? ' · revisão pendente' : ''}</small>` : '—'}
        ${cn && cn.redmine_id ? `<br><a class="sol-tarefa canc" href="${esc(cn.redmine_url)}" target="_blank" rel="noopener" title="Tarefa que pede o cancelamento do pedido">Cancelamento #${cn.redmine_id}</a>` : ''}</td>
      <td class="sol-acoes-cel"><div class="sol-acoes-lin">
        ${editavel && SOL.podeEditar ? `<button type="button" class="btn" data-sol="abrir" data-id="${s.id}">Editar</button>` : ''}
        ${s.situacao === 'enviada' && SOL.podeEditar ? `<button type="button" class="btn" data-sol="revisar" data-id="${s.id}" title="Editar e reenviar na mesma tarefa do Redmine">Editar</button>` : ''}
        ${s.redmine_id && SOL.podeEditar && s.reenvio_pendente && s.situacao === 'enviando' && SOL.podeEnviar ? `<button type="button" class="btn" data-sol="conferir-reenvio" data-id="${s.id}">Conferir reenvio</button>` : ''}
        ${s.redmine_id ? `<button type="button" class="btn" data-sol="historico" data-id="${s.id}">Histórico</button>` : ''}
        ${s.situacao === 'criada' && SOL.podeEditar ? `<button type="button" class="btn" data-sol="reabrir" data-id="${s.id}" title="Volta para CRIADA para editar de novo (o PDF registrado deixa de valer; finalize de novo depois)" aria-label="Voltar para CRIADA" style="padding:5px 9px;vertical-align:middle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block"><path d="M3 10a9 9 0 1 1 2.7 8.3"/><path d="M3 4v6h6"/></svg></button>` : ''}
        ${s.situacao === 'rascunho' && SOL.podeEditar ? `<button type="button" class="btn" data-sol="finalizar-lista" data-id="${s.id}" title="Gera o PDF e marca como FINALIZADA (qualquer usuário com edição em Suprimentos pode finalizar, não só quem criou)"${s.itens.length ? '' : ' disabled'}>Finalizar</button>` : ''}
        <button type="button" class="btn${solPreviaPossivel(s) ? ' sol-olho-previa' : ''}" data-sol="ver-pdf" data-id="${s.id}" title="${s.pdf_disponivel ? 'Visualizar PDF, baixar ou enviar por e-mail' : solPreviaPossivel(s) ? 'Ver a prévia do PDF (CRIADA: pendente de finalização)' : s.situacao === 'rascunho' ? 'Inclua o título e ao menos um item para ver a prévia do PDF' : 'PDF não registrado: finalize a solicitação'}" aria-label="Visualizar PDF de ${esc(s.codigo)}"${s.pdf_disponivel || solPreviaPossivel(s) ? '' : ' disabled'} style="padding:5px 9px;vertical-align:middle">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" style="display:block"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
        ${SOL.podeEnviar && ['rascunho', 'criada'].includes(s.situacao) ? `<button type="button" class="btn primario sol-env-lista" data-sol="enviar-lista" data-id="${s.id}"${podeEnv ? ' title="Enviar a solicitação FINALIZADA ao Redmine"' : ' disabled title="Finalize a solicitação para liberar o envio ao Redmine"'}>${s.redmine_id ? 'Reenviar na mesma tarefa' : 'Enviar Redmine'}</button>` : ''}
        ${SOL.podeEditar && podeCanc ? `<button type="button" class="btn perigo" data-sol="cancelar" data-id="${s.id}"${s.redmine_id && !SOL.podeEnviar ? ' disabled title="Só a conta conectada ao Redmine cancela uma solicitação já enviada"' : ' title="Cancelar a solicitação' + (s.redmine_id ? ' e pedir o cancelamento no Redmine' : '') + '"'}>Cancelar</button>` : ''}</div></td></tr>
      <tr class="sol-det"><td colspan="10"><details><summary>Ver os ${s.itens.length} item(ns)${s.local_entrega ? ' · entrega: ' + esc(s.local_entrega) : ''}${s.obs ? ' · ' + esc(s.obs.slice(0, 80)) : ''}</summary>
        ${cn ? `<p class="sol-canc-mot"><b>Motivo do cancelamento:</b> ${esc(cn.motivo || '')}</p>` : ''}
        <table class="sol-itens" data-sem-ferramentas data-sem-limite><thead><tr><th>#</th><th>TAG</th><th>Nome</th><th>Origem</th><th>Área / local</th><th class="num">Peso unit. (kg)</th><th class="num">Qtd</th><th class="num">Peso total (kg)</th><th>Obs.</th></tr></thead><tbody>
        ${s.itens.map((x, k) => `<tr><td>${k + 1}</td><td><b>${esc(x.tag || '—')}</b></td><td>${esc(x.nome)}</td><td>${esc(solOrigemTxt(x.origem))}</td><td class="sol-area">${esc([x.area, x.local].filter(Boolean).join(' · ') || '—')}</td>
          <td class="num">${solKg(x.peso_unit)}</td><td class="num">${nf(x.qtd, 3)} ${esc(x.un || 'un')}</td><td class="num">${solKg((Number(x.peso_unit) || 0) * (Number(x.qtd) || 0))}</td><td>${esc(x.obs || '')}</td></tr>`).join('')}
        </tbody></table></details></td></tr>`;
  };
  return `<div class="bloco"><div class="sol-filtros"><input id="solBuscaReg" placeholder="Buscar código, título, tarefa, TAG…" value="${esc(SOL.buscaReg)}">
      <span class="nota">${criadas.length} finalizada(s) · ${env.length} enviada(s) ao Redmine${rasc.length ? ` · ${rasc.length} criada(s), em edição` : ''}${canc.length ? ` · ${canc.length} cancelada(s)` : ''}${pendentes.length ? ` · ${pendentes.length} aguardando o Redmine` : ''}</span>
      <button type="button" class="btn" data-sol="recarregar">Atualizar</button></div>
    ${lista.length ? `<div class="tabela-rolagem"><table class="sol-reg" data-sem-ferramentas data-sem-limite><thead><tr><th>Código</th><th>Título</th><th>Situação</th><th class="num">Itens</th><th class="num">Peso</th>
      <th>Necessário até</th><th>Criada por</th><th>Enviada por</th><th>Tarefa no Redmine</th><th></th></tr></thead><tbody>${[...criadas, ...rasc, ...pendentes, ...env, ...canc].map(linha).join('')}</tbody></table></div>`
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
    if (ac === 'nova') { if (a && SOL.ver !== SOL.salvoVer) { await solSalvar(); if (SOL.erroSalvar) return; } SOL.atual = solNovaLocal(); SOL.ver = 1; SOL.salvoVer = 0; renderSolicitacao(); document.getElementById('solTitulo')?.focus(); }
    else if (ac === 'abrir' || ac === 'finalizar-lista') {
      if (a && a.id !== +b.dataset.id && SOL.ver !== SOL.salvoVer) { await solSalvar(); if (SOL.erroSalvar) return; }
      SOL.atual = null; SOL.erroFinalizar = '';
      await solCarregar();   // versão atual do servidor: pode ter sido criada ou alterada por outro usuário
      const s = SOL.lista.find(x => x.id === +b.dataset.id);
      if (!s || !['rascunho', 'criada'].includes(s.situacao)) { toast('Esta solicitação mudou de situação. Confira a lista.', true); renderSolicitacao(); return; }
      SOL.atual = JSON.parse(JSON.stringify(s)); SOL.ver = SOL.salvoVer = 0; SOL.salvoEm = ''; SOL.sub = 'edicao'; if (solTipo(s) === 'fixadores') await solFixAtualizarPosicao(); renderSolicitacao();
      if (ac === 'finalizar-lista') {
        if (!SOL.atual.titulo?.trim()) { solFaltaTitulo(); return; }
        solCriarSolicitacaoPdf(document.querySelector('#aba-estsol [data-sol="criar"]'));
      }
    } else if (ac === 'fechar') { if (a && (a.id || a.itens.length || a.titulo.trim())) { await solSalvar(); if (SOL.erroSalvar) return; } SOL.atual = null; SOL.erroFinalizar = ''; renderSolicitacao(); }
    else if (ac === 'recarregar') { await solCarregar(); renderSolicitacao(); }
    else if (ac === 'mapear') {
      if (a && (a.id || a.itens.length || a.titulo.trim())) await solSalvar();
      if (typeof M3 !== 'undefined') { M3.solModo = true; }
      mudarAba('m3d');
      toast('Modo solicitação: selecione a área no 3D e aperte "Adicionar à solicitação".');
      if (typeof m3dPainelSel === 'function' && typeof M3 !== 'undefined' && M3.d) { m3dDefinirCores('real'); m3dPainelSel(); }

    } else if (ac === 'manual') {
      solAvulsoAbrir();
    } else if (ac === 'avulso-editar') {
      solAvulsoAbrir(+b.dataset.avulso);
    } else if (ac === 'limpar-filtros') {
      SOL.filtro={txt:'',tipo:'',origem:'',falta:false};solRefazerCatalogo();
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
        && (!t || solBuscaItem(c,t)));
      if (lista.length > 300 && !b.dataset.conf) { b.dataset.conf = '1'; b.textContent = `Confirmar: adicionar ${lista.length} itens`; return; }
      solAddDoCatalogo(lista.map(c => [c, c.falta]));
    } else if (ac === 'excluir') {
      if (!SOL.confExcluir) { SOL.confExcluir = true; renderSolicitacao(); return; }
      SOL.confExcluir = false;
      try { await solApi('excluir', { id: a.id }); SOL.lista = SOL.lista.filter(x => x.id !== a.id); SOL.atual = null; solContador(); toast('Solicitação excluída.'); renderSolicitacao(); }
      catch (e) { toast(e.message, true); }
    } else if (ac === 'fixadores-nova') {
      if (a && SOL.ver !== SOL.salvoVer) { await solSalvar(); if (SOL.erroSalvar) return; }
      SOL.atual = solNovaLocal('Solicitação de fixadores', 'fixadores'); SOL.ver = 1; SOL.salvoVer = 0; SOL.sub = 'edicao'; SOL.filtro.txt = '';
      await solFixAtualizarPosicao(); renderSolicitacao(); document.getElementById('solTitulo')?.focus();
    }
    else if (ac === 'mapa-rem') {
      if (!a?.id) return;
      if (!b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar: tirar o mapa'; return; }
      try { const j = await solApi('mapa_excluir', { id: a.id, mapa: b.dataset.mapa }); solAplicarMapas(j.solicitacao); toast('Mapa 3D retirado da solicitação.'); }
      catch (e) { toast(e.message, true); }
    }
    else if (ac === 'criar') solCriarSolicitacaoPdf(b);
    else if (ac === 'ver-pdf') {
      const s = (SOL.lista || []).find(x => x.id === +b.dataset.id);
      if (s && !s.pdf_disponivel && solPreviaPossivel(s)) solVerPrevia(b, s.id); else solVerPdf(b, +b.dataset.id);
    }
    else if (ac === 'previa-pdf') solVerPrevia(b, 0);
    else if (ac === 'redmine-config') solConfigurarRedmine();
    else if (ac === 'enviar') solEnvioAbrir();
    else if (ac === 'enviar-lista') solEnvioAbrir(+b.dataset.id);
    else if (ac === 'cancelar') solCancelarAbrir(+b.dataset.id);
    else if (ac === 'historico') solHistoricoAbrir(+b.dataset.id);
    else if (ac === 'conferir-reenvio') {
      b.disabled=true;
      try {const j=await solApi('conferir_reenvio',{id:+b.dataset.id});SOL.lista=SOL.lista.map(x=>x.id===j.solicitacao.id?j.solicitacao:x);toast('Reenvio confirmado na tarefa #'+j.solicitacao.redmine_id);}catch(e){toast(e.message,true);}renderSolicitacao();
    }
    else if (ac === 'reabrir' || ac === 'revisar') {
      if (a && a.id !== +b.dataset.id && SOL.ver !== SOL.salvoVer) { await solSalvar(); if (SOL.erroSalvar) return; }
      if (!b.dataset.conf && ac !== 'revisar') { b.dataset.conf = '1'; b.title = ac === 'revisar' ? 'Confirmar edição da solicitação enviada (clique novamente)' : 'Confirmar: voltar para CRIADA (clique novamente)'; b.setAttribute('aria-label', b.title); b.classList.add('perigo'); return; }
      b.disabled = true;
      try {
        const id = +b.dataset.id, j = await solApi('reabrir', { id }), s = j.solicitacao;
        SOL.lista = (SOL.lista || []).map(x => x.id === s.id ? s : x);
        if (SOL.atual?.id === id) Object.assign(SOL.atual, s);
        if(ac==='revisar'){if(SOL.timer)clearTimeout(SOL.timer);SOL.atual=JSON.parse(JSON.stringify(s));SOL.ver=SOL.salvoVer=0;SOL.salvoEm='';SOL.erroSalvar='';SOL.sub='edicao';}
        SOL.erroFinalizar = ''; solContador();
        toast(s.situacao === 'enviada' ? `${s.codigo} aberta para edição. Sem mudanças, continua ENVIADA.` : `${s.codigo} em edição. Finalize para registrar o PDF.`);
      } catch (e) { toast(e.message, true); }
      renderSolicitacao();
    }
  });
  box.addEventListener('input', ev => {
    const el = ev.target, a = SOL.atual;
    if (el.id === 'solBuscaAvulsos') { SOL.buscaAvulsos=el.value;const p=el.selectionStart;renderSolicitacao();const n=document.getElementById('solBuscaAvulsos');n.focus();n.setSelectionRange(p,p);return; }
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
      else if (el.dataset.solCampo === 'un') x.un=solUnidade(el.value);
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
    origem: c.avulso_id ? 'manual' : c.origem === 'só IFC' ? 'ifc' : 'cadastro', local: c.local }));
  solAdicionarItens(itens, pares.length > 1 ? 'catálogo' : '');
}

// ---------------------------------------------------------------- configuração e envio ao Redmine
function solRedmineChamar(acao, dados = {}) { return solApi('redmine_' + acao, dados); }
async function solConfigurarRedmine() {
  if (!SOL.podeEnviar) return null;
  if (typeof redmineConfiguracao !== 'function') { toast('Atualize o sistema para carregar a configuração do Redmine.', true); return null; }
  const c = await redmineConfiguracao({ chamar: solRedmineChamar, titulo: 'Configurar envio das solicitações ao Redmine', padroes: {
    assunto: '{codigo} · Solicitação de {tipo} · {titulo}', descricao: 'Solicitação da obra {obra}. Consulte os itens e o PDF anexo.', prazo: 7,
    ajuda: 'Use {codigo}, {titulo}, {tipo}, {obra} e {data}. A data necessária da solicitação prevalece sobre o prazo padrão. Os itens serão incluídos na descrição. Esta configuração vale para materiais e fixadores, separada do RDO. Tarefas já enviadas não mudam de destino.',
  } });
  if (c) toast('Configuração de envio das solicitações salva.'); return c;
}

function solEnviavel(s) { return !!s && s.situacao === 'criada' && !!s.pdf_disponivel; }   // só a FINALIZADA vai ao Redmine

/** Envio ao Redmine. Sem id = a solicitação aberta na edição; com id = a linha da lista. Só vale para a FINALIZADA. */

async function solEnvioAbrir(id) {
  if (!SOL.podeEnviar) return;
  let a = id ? SOL.lista.find(x => x.id === id) : SOL.atual;
  if (!a) return;
  if (!id) {
    if (SOL.ver !== SOL.salvoVer) { toast('Há alterações não finalizadas. Finalize a solicitação antes de enviar.', true); return; }
    a = SOL.lista.find(x => x.id === a.id) || a;
  }
  if (!solEnviavel(a)) { toast('Finalize a solicitação antes de enviar ao Redmine.', true); return; }
  const reenvio=!!a.redmine_id;
  let cfg=null,tarefa=null;
  try {
    if(reenvio)tarefa=(await solApi('reenvio_destino',{id:a.id})).tarefa;
    else cfg=(await solRedmineChamar('config')).config;
  } catch(e){toast(e.message,true);return;}
  if(!reenvio&&!cfg){if(await solConfigurarRedmine())solEnvioAbrir(id);return;}
  let dlg=document.getElementById('solDlg');
  if(!dlg){dlg=document.createElement('dialog');dlg.id='solDlg';dlg.className='sol-dlg';document.body.appendChild(dlg);}
  const valores={codigo:a.codigo,titulo:a.titulo,tipo:solRotuloTipo(a),obra:typeof D!=='undefined'?D?.obra?.nome||'':'',data:fdA(hoje())};
  const assunto=reenvio?a.titulo:redmineAplicarModelo(cfg.assunto,valores);
  const destino=reenvio ? `<p><b>Mesma tarefa #${tarefa.id}</b> · ${tarefa.rv_rotulo || solRvRotulo(tarefa.revisao-1)}<br><b>Projeto:</b> ${esc(tarefa.projeto)}<br><b>Responsável atual:</b> ${esc(tarefa.responsavel)} · <b>Situação:</b> ${esc(tarefa.situacao)}</p>`
    : `<p><b>Destino:</b> ${esc(cfg.projeto_caminho||cfg.projeto_nome)}</p><p><b>Responsável:</b> ${esc(cfg.responsavel_nome)}<br><b>Tipo:</b> ${esc(cfg.tracker_id_nome)} · <b>Situação:</b> ${esc(cfg.status_id_nome)} · <b>Prioridade:</b> ${esc(cfg.priority_id_nome)}</p>`;
  const textoBotao=reenvio?'Reenviar na mesma tarefa':'Enviar ao Redmine';
  dlg.innerHTML=`<div class="sol-dlg-f"><h3>${reenvio?'Reenviar':'Enviar'} ${esc(a.codigo)} ao Redmine</h3>${destino}
    <p><b>Título do pedido:</b> ${esc(assunto)}<br><b>Necessário até:</b> ${a.prazo?esc(fdA(a.prazo)):reenvio?'Não informado':esc(String(cfg.prazo))+' dia(s) após o envio'}</p>
    <p class="nota">${reenvio?'Anexa o PDF revisado e registra os itens, quantidades, prazo e observações no histórico da mesma tarefa. Mantém os anexos anteriores e o projeto, responsável, situação e prazo da tarefa. Nenhuma nova tarefa será criada.':'Cria uma tarefa com a descrição configurada, os itens e o PDF registrado em anexo.'}</p>
    <p id="solDlgErro" class="sol-aviso erro" hidden></p><div class="sol-acoes"><button type="button" class="btn primario" id="solEnviarOk">${textoBotao}</button>
    ${reenvio?'':'<button type="button" class="btn" id="solEnviarConfig">Alterar configuração</button>'}<button type="button" class="btn" id="solEnviarCanc">Fechar</button></div></div>`;
  dlg.showModal();const $=k=>dlg.querySelector('#'+k);let enviando=false;
  dlg.oncancel=ev=>{if(enviando)ev.preventDefault();};
  $('solEnviarCanc').onclick=()=>{if(!enviando)dlg.close();};
  if($('solEnviarConfig'))$('solEnviarConfig').onclick=async()=>{dlg.close();if(await solConfigurarRedmine())solEnvioAbrir(id);};
  $('solEnviarOk').onclick=async()=>{
    const btn=$('solEnviarOk');if(btn.disabled)return;
    enviando=true;btn.disabled=true;btn.textContent='Anexando PDF e enviando…';
    if($('solEnviarConfig'))$('solEnviarConfig').disabled=true;$('solEnviarCanc').disabled=true;
    const erro=$('solDlgErro');erro.hidden=true;
    try{
      const documento=await solDocumentoAtual(a.id);
      const j=await solEnviarComPdf({id:a.id,...(cfg?{config_hash:cfg.hash}:{})},documento),s=j.solicitacao;
      dlg.close();SOL.lista=SOL.lista.map(x=>x.id===s.id?s:x);if(SOL.atual?.id===s.id)SOL.atual=null;
      SOL.sub='registradas';solContador();toast(`${s.codigo}: ${reenvio?solRvRotulo(s.revisao-1)+' reenviada na mesma tarefa':'enviada ao Redmine'} #${s.redmine_id}.`);renderSolicitacao();
    }catch(e){
      erro.hidden=false;erro.textContent=e.message;btn.disabled=false;btn.textContent=textoBotao;
      if($('solEnviarConfig'))$('solEnviarConfig').disabled=false;$('solEnviarCanc').disabled=false;enviando=false;
      if(reenvio){await solCarregar();renderSolicitacao();if(SOL.lista.find(x=>x.id===a.id)?.reenvio_pendente)btn.disabled=true;}
    }
  };
}
async function solHistoricoAbrir(id){
  try{
    const j=await solApi('historico',{id}),s=SOL.lista.find(x=>x.id===id);
    const dlg=document.createElement('dialog');dlg.className='sol-dlg';
    dlg.innerHTML=`<div class="sol-dlg-f"><h3>Histórico de ${esc(s?.codigo||'solicitação')}</h3><p class="nota">Versões enviadas ao Redmine. Os PDFs preservam os itens e as quantidades de cada envio.</p>
      ${j.versoes.length?`<div class="tabela-rolagem"><table><thead><tr><th>Versão</th><th>Enviada por</th><th>Quando</th><th>PDF</th></tr></thead><tbody>${j.versoes.map(v=>`<tr><td>${esc(v.rv_rotulo||solRvRotulo(v.revisao-1))}</td><td>${esc(v.enviado_por)}</td><td>${solData(v.enviado_em)}</td><td>${v.pdf_disponivel?`<a class="btn" target="_blank" rel="noopener" href="solicitacao_pdf.php?id=${id}&amp;revisao=${v.revisao}" title="Ver PDF ${esc(v.rv_rotulo||solRvRotulo(v.revisao-1))}">Ver PDF</a>`:'Não disponível'}</td></tr>`).join('')}</tbody></table></div>`:'<p>O histórico deste envio antigo será preservado ao iniciar a primeira revisão.</p>'}
      <div class="sol-acoes"><button class="btn" data-hist-fechar>Fechar</button></div></div>`;
    document.body.appendChild(dlg);dlg.querySelector('[data-hist-fechar]').onclick=()=>dlg.close();dlg.onclose=()=>dlg.remove();dlg.showModal();
  }catch(e){toast(e.message,true);}
}
/** Cancelar: pede o motivo. Enviada = nova tarefa no Redmine, no mesmo destino do envio, pedindo o cancelamento do pedido. */
function solCancelarAbrir(id) {
  const a = SOL.lista.find(x => x.id === id);
  if (!a || !SOL.podeEditar) return;
  const enviada = !!a.redmine_id;
  if (enviada && !SOL.podeEnviar) { toast('Só a conta conectada ao Redmine cancela uma solicitação já enviada.', true); return; }
  let dlg = document.getElementById('solDlgCanc');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'solDlgCanc'; dlg.className = 'sol-dlg'; document.body.appendChild(dlg); }
  dlg.innerHTML = `<form class="sol-dlg-f"><h3>Cancelar ${esc(a.codigo)}</h3>
    <p>${esc(a.titulo || '')} · ${a.itens.length} item(ns) · situação atual ${solSitSelo(a)}</p>
    ${enviada ? `<p class="sol-aviso">Esta solicitação já foi enviada${a.redmine_id ? ` na <b>tarefa #${a.redmine_id}</b>` : ''}${a.redmine_projeto ? ` (${esc(a.redmine_projeto)})` : ''}.
      Ao confirmar, o sistema cria <b>uma nova tarefa no Redmine, no mesmo projeto, tipo, prioridade e responsável do envio</b>, pedindo o CANCELAMENTO do pedido, com o PDF anexo e a referência à tarefa original.</p>`
      : '<p class="nota">A solicitação ainda não foi enviada ao Redmine: ela só passa a CANCELADA (nada é enviado).</p>'}
    <label>Motivo do cancelamento<textarea name="motivo" rows="3" maxlength="1000" required minlength="5" placeholder="ex.: peças já recebidas em outra remessa; área replanejada…"></textarea></label>
    <p class="nota">A solicitação cancelada sai do "Já solicitado" e as peças dela deixam de aparecer em amarelo no Modelo 3D. Não dá para desfazer.</p>
    <p data-canc-erro class="sol-aviso erro" hidden></p>
    <div class="sol-acoes"><button type="submit" class="btn perigo">${enviada ? 'Confirmar e pedir o cancelamento no Redmine' : 'Confirmar o cancelamento'}</button><button type="button" class="btn" data-canc-fechar>Voltar</button></div></form>`;
  const form = dlg.querySelector('form'), erro = dlg.querySelector('[data-canc-erro]'), btn = form.querySelector('[type="submit"]');
  let ocupado = false;
  dlg.oncancel = ev => { if (ocupado) ev.preventDefault(); };
  dlg.querySelector('[data-canc-fechar]').onclick = () => { if (!ocupado) dlg.close(); };
  form.onsubmit = async ev => {
    ev.preventDefault(); if (ocupado || !form.reportValidity()) return;
    ocupado = true; btn.disabled = true; btn.textContent = enviada ? 'Enviando o pedido de cancelamento…' : 'Cancelando…'; erro.hidden = true;
    try {
      const j = await solApi('cancelar', { id, motivo: form.elements.motivo.value });
      const s = j.solicitacao; SOL.lista = SOL.lista.map(x => x.id === s.id ? s : x);
      if (SOL.atual?.id === s.id) SOL.atual = null;
      dlg.close(); solContador(); renderSolicitacao();
      toast(`Solicitação ${s.codigo} CANCELADA${s.cancelamento?.redmine_id ? ` · pedido de cancelamento na tarefa #${s.cancelamento.redmine_id}` : ''}.`);
      if (typeof m3dLerSolicitadas === 'function') m3dLerSolicitadas().catch(() => {});
    } catch (e) { erro.hidden = false; erro.textContent = e.message; btn.disabled = false; btn.textContent = enviada ? 'Confirmar e pedir o cancelamento no Redmine' : 'Confirmar o cancelamento'; ocupado = false; }
  };
  dlg.showModal(); form.elements.motivo.focus();
}

function solTipo(s) { return s?.tipo === 'fixadores' ? 'fixadores' : 'materiais'; }
function solRotuloTipo(s) { return solTipo(s) === 'fixadores' ? 'fixadores' : 'material'; }

async function solFixAtualizarPosicao() {
  SOL.posicao = null; SOL.posicaoErro = '';
  try {
    // A ficha da obra (D.obra) não traz o id; a consulta usa a obra aberta na sessão.
    SOL.posicao = await solConsultarPosicao({ obra: { id: typeof D !== 'undefined' ? D?.obra?.id || 0 : 0 } });
  } catch (e) { SOL.posicaoErro = 'Saldos não consultados: ' + e.message; }
}
function solFixPosicao(it) {
  const encontrados = (SOL.posicao?.materiais || []).filter(m => solTagRelatorio(m.tag) === solTagRelatorio(it.tag));
  const m = it.tag && encontrados.length === 1 ? encontrados[0] : null;
  if (!m || solUnRelatorio(m.un) !== solUnRelatorio(it.un)) return { plan: null, recebido: null, utilizado: null, falta: null, saldo: null };
  const recebido = solQtdRelatorio(m.chegou), plan = solQtdRelatorio(m.plan);
  const utilizado = solQtdRelatorio(m.utilizado) ?? (recebido !== null && solQtdRelatorio(m.saldo) !== null ? recebido - solQtdRelatorio(m.saldo) : null);
  return { plan, recebido, utilizado, falta: plan === null || recebido === null ? null : plan - recebido, saldo: recebido === null || utilizado === null ? null : recebido - utilizado };
}
function solFixTabela(itens, catalogo) {
  if (!itens.length) return '<p class="vazio">Nenhum fixador nesta lista. Escolha os itens no catálogo ou inclua um item avulso.</p>';
  const numero = v => v === null || v === undefined ? '—' : nf(v, 3), ro = !SOL.podeEditar;
  const pedidos = new Map((SOL.atual?.itens || []).map(x => [solChave(x), x.qtd]));
  return `<div class="tabela-rolagem"><table ${catalogo ? 'id="solCat"' : 'class="sol-itens"'} data-sem-ferramentas data-sem-limite><thead><tr><th>#</th><th>TAG</th><th>Nome</th><th>Planejado</th><th>Recebido</th><th>Utilizado</th><th title="Planejado − recebido">Saldo<br><small>planejado − recebido</small></th><th title="Recebido − utilizado">Saldo disponível<br><small>recebido − utilizado</small></th><th>Solicitação</th><th>Peso unit. (kg)</th><th>Peso total (kg)</th><th>Observação</th><th></th></tr></thead><tbody>${itens.map((it, k) => {
    const p = solFixPosicao(it), q = catalogo ? pedidos.get(solChave(it)) || 0 : it.qtd;
    return `<tr ${catalogo ? `data-cat="${esc(it.tag || it.nome)}"` : `data-k="${k}"`}><td>${k + 1}</td><td><b>${esc(it.tag || '—')}</b></td><td>${esc(it.nome)}</td><td class="num">${numero(p.plan)}</td><td class="num">${numero(p.recebido)}</td><td class="num">${numero(p.utilizado)}</td><td class="num${p.falta < 0 ? ' sol-neg' : ''}">${numero(p.falta)}</td><td class="num${p.saldo !== null && p.saldo <= 0 ? ' sol-neg' : ''}">${numero(p.saldo)}</td>
      <td class="num">${catalogo ? `<input class="sol-in num" data-sol-catq value="1" inputmode="numeric" aria-label="Quantidade a solicitar de ${esc(it.tag || it.nome)}"><small>${q ? nf(q, 0) + ' no pedido · ' : ''}${esc(it.un || 'un')}</small>` : `${ro ? nf(q, 0) : `<input class="sol-in num sol-qtd" data-sol-campo="qtd" value="${nf(q, 0)}" inputmode="numeric">`} <small>${esc(it.un || 'un')}</small>`}</td>
      <td class="num">${catalogo || ro ? solKg(it.peso_unit) : `<input class="sol-in num" data-sol-campo="peso_unit" value="${nf(it.peso_unit || 0, 3)}" inputmode="decimal">`}</td><td class="num" data-sol-ptot>${solKg((Number(it.peso_unit) || 0) * q)}</td>
      <td>${catalogo ? '—' : ro ? esc(it.obs || '') : `<input class="sol-in" data-sol-campo="obs" value="${esc(it.obs || '')}" maxlength="300">`}</td><td>${ro ? '' : catalogo ? '<button class="btn" type="button" data-sol="add">+ Adicionar</button>' : '<button class="btn sol-x" type="button" data-sol="rem" title="Tirar da solicitação">✕</button>'}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function solFixCatalogoHtml() {
  const t = SOL.filtro.txt.trim().toUpperCase();
  const itens = solCatalogo().filter(c => c.tipo === 'fixador' && (!t || solBuscaItem(c,t)));
  return `<div class="bloco"><div class="bloco-cab"><h2>Adicionar fixadores — catálogo</h2><span class="nota">Informe a quantidade que precisa solicitar.</span></div><div class="sol-filtros"><input id="solBusca" placeholder="Buscar TAG ou nome" value="${esc(SOL.filtro.txt)}"><span class="nota">${itens.length} item(ns)</span></div>${solFixTabela(itens, true)}${!itens.length ? '<table id="solCat" hidden></table>' : ''}</div>`;
}

function solFixPreparar(calculo, posicao, descontar = true) {
  const estoque = new Map();
  (posicao.materiais || []).forEach(m => { const k = solTagRelatorio(m.tag); estoque.set(k, estoque.has(k) ? null : m); });
  return calculo.itens.map(it => {
    const m = estoque.get(solTagRelatorio(it.tag));
    const saldo = m && solUnRelatorio(m.un) === solUnRelatorio(it.un) ? solQtdRelatorio(m.saldo) : null;
    const necessario = Number(it.necessario), pedir = descontar && saldo === null ? null : Math.max(0, Math.ceil(necessario - (descontar ? Math.max(0, saldo) : 0) - .0000001));
    return { ...it, saldo, pedido: pedir };
  });
}

async function solFixAbrir(nova = false) {
  if (!SOL.podeEditar) return;
  if (SOL.atual && SOL.ver !== SOL.salvoVer) { await solSalvar(); if (SOL.erroSalvar) return; }
  const origem = SOL.atual;
  const bases = !nova && solTipo(origem) === 'fixadores' ? structuredClone(origem.fixadores?.bases || []) : [];
  const dlg = document.createElement('dialog'); dlg.className = 'sol-dlg'; dlg.style.cssText = 'width:min(1060px,95vw);max-width:95vw';
  dlg.innerHTML = `<div class="sol-dlg-f"><h3>Solicitação de fixadores por regras</h3>
    <p class="nota">Escolha as atividades ou peças que serão montadas e suas quantidades. A composição vem das regras da obra e não altera o estoque.</p>
    <div data-fix-bases></div><div class="sol-acoes"><button class="btn" type="button" data-fix-add>+ Adicionar regra</button>
    <label><input type="checkbox" data-fix-descontar checked> Descontar saldo disponível</label>
    <button class="btn" type="button" data-fix-calcular>Calcular fixadores</button></div>
    <p data-fix-erro role="alert"></p><div data-fix-previa></div>
    <div class="sol-acoes"><button class="btn primario" type="button" data-fix-confirmar disabled>Usar na solicitação</button><button class="btn" type="button" data-fix-cancelar>Cancelar</button></div></div>`;
  document.body.appendChild(dlg); dlg.addEventListener('close', () => dlg.remove(), { once: true }); dlg.showModal();
  const $ = q => dlg.querySelector(q); let regras = [], resultado = null, linhas = [], posicao = null, ocupado = false, revisao = 0;
  const erro = m => { $('[data-fix-erro]').textContent = m || ''; };
  const invalidar = () => { revisao++; resultado = null; $('[data-fix-confirmar]').disabled = true; $('[data-fix-previa]').innerHTML = ''; };
  const desenhar = () => {
    $('[data-fix-bases]').innerHTML = bases.map((b, i) => `<div data-fix-base="${i}" style="display:grid;grid-template-columns:1fr 140px 38px;gap:8px;margin:8px 0">
      <label>Regra da obra<select data-fix-regra><option value="">Escolha a regra…</option>${regras.map(r => `<option value="${r.id}"${r.id === b.regra ? ' selected' : ''}>${esc(r.nome)} (${esc(r.un)})${r.estimado ? ' - estimativa cadastrada' : ''}</option>`).join('')}</select></label>
      <label>Quantidade base<input data-fix-quantidade inputmode="decimal" value="${esc(b.quantidade || '')}" placeholder="Ex.: 12"></label><button class="btn" type="button" data-fix-rem="${i}" aria-label="Remover regra">×</button></div>`).join('');
  };
  const mostrar = () => {
    linhas = solFixPreparar(resultado, posicao, $('[data-fix-descontar]').checked);
    const semSaldo = linhas.some(l => l.pedido === null);
    $('[data-fix-previa]').innerHTML = `<div class="tabela-rolagem"><table><thead><tr><th>TAG</th><th>Fixador</th><th>Necessário pela regra</th><th>Saldo disponível</th><th>A solicitar</th></tr></thead><tbody>${linhas.map(l => `<tr><td><b>${esc(l.tag)}</b></td><td>${esc(solNomeRelatorio(l))}</td><td>${nf(l.necessario, 3)}</td><td>${l.saldo === null ? 'Não conciliado' : nf(l.saldo, 3)}</td><td><b>${l.pedido === null ? 'Conferir saldo' : nf(l.pedido, 3)}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="nota">Necessidade = soma dos coeficientes das regras × quantidades base, arredondada para peças inteiras após somar. ${$('[data-fix-descontar]').checked ? 'A solicitar = necessário menos o saldo positivo disponível. Saldo negativo não aumenta o pedido.' : 'Pedido pela necessidade bruta, sem desconto do saldo.'} Pedidos anteriores são histórico e não são abatidos automaticamente.</p>`;
    $('[data-fix-confirmar]').disabled = semSaldo || !linhas.some(l => l.pedido > 0);
    erro(semSaldo ? 'Há fixadores sem saldo conciliado. Confira o cadastro ou desmarque o desconto para solicitar pela necessidade bruta.' : !linhas.some(l => l.pedido > 0) ? 'O saldo atende à necessidade calculada. Nenhum fixador precisa ser solicitado.' : '');
  };
  $('[data-fix-cancelar]').onclick = () => dlg.close();
  $('[data-fix-add]').onclick = () => { bases.push({ regra: '', quantidade: '' }); invalidar(); desenhar(); };
  $('[data-fix-bases]').addEventListener('click', ev => { const b = ev.target.closest('[data-fix-rem]'); if (b) { bases.splice(+b.dataset.fixRem, 1); invalidar(); desenhar(); } });
  $('[data-fix-bases]').addEventListener('input', ev => { const el = ev.target, row = el.closest('[data-fix-base]'); if (!row) return; const b = bases[+row.dataset.fixBase]; if (el.matches('[data-fix-regra]')) b.regra = el.value; if (el.matches('[data-fix-quantidade]')) b.quantidade = solNum(el.value); invalidar(); });
  $('[data-fix-descontar]').onchange = () => { if (resultado) mostrar(); };
  $('[data-fix-calcular]').onclick = async () => {
    if (ocupado) return; ocupado = true; const versao = revisao; erro(''); $('[data-fix-confirmar]').disabled = true; $('[data-fix-calcular]').disabled = true;
    try {
      if (!bases.length || bases.some(b => !b.regra || !(Number(b.quantidade) > 0))) throw new Error('Escolha as regras e informe suas quantidades base.');
      const [c, p] = await Promise.all([solApi('fixadores_calcular', { bases }), solConsultarPosicao({ obra: { id: typeof D !== 'undefined' ? D?.obra?.id : 0 } })]);
      if (versao !== revisao || !dlg.open) return;
      resultado = c.calculo; posicao = p; mostrar();
    } catch (e) { erro(e.message); } finally { ocupado = false; if (dlg.isConnected) $('[data-fix-calcular]').disabled = false; }
  };
  $('[data-fix-confirmar]').onclick = async () => {
    if (!resultado || !linhas.some(l => l.pedido > 0) || linhas.some(l => l.pedido === null)) return;
    if (SOL.atual !== origem) { erro('A solicitação aberta mudou. Feche e abra novamente o cálculo.'); return; }
    const a = !nova && solTipo(origem) === 'fixadores' ? origem : solNovaLocal('Fixadores para montagem', 'fixadores');
    a.fixadores = { bases: resultado.bases, hash: resultado.hash, memoria: resultado.memoria, composicao: resultado.itens };
    a.itens = linhas.filter(l => l.pedido > 0).map(l => ({ tag: l.tag, nome: l.nome, qtd: l.pedido, necessario_regra: l.necessario, peso_unit: l.peso_unit, un: l.un, origem: 'regra', area: '', local: '', obs: '' }));
    SOL.atual = a; SOL.sub = 'edicao'; if (a !== origem) { SOL.ver = 0; SOL.salvoVer = -1; } solMudou();
    dlg.close(); renderSolicitacao(); await solSalvar();
  };
  try { const r = await solApi('fixadores_opcoes'); if (!dlg.open) return; regras = r.regras || []; if (!bases.length) bases.push({ regra: '', quantidade: '' }); desenhar(); if (!regras.length) erro('A obra não tem regras de fixadores cadastradas. Configure-as em Suprimentos antes de calcular.'); }
  catch (e) { erro(e.message); }
}
