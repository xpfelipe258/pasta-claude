'use strict';
// Caminho de telas da obra: abas e sub-abas; não registra filtros nem ações de gravação.
(() => {
  const botao = document.querySelector('[data-obra-voltar]');
  if (!botao) return;
  const base = new URL('.', document.currentScript?.src || location.href);
  const chave = 'obra-voltar-telas-v1:' + base.pathname + ':' + (botao.dataset.obraId || window.OBRA_ATUAL?.id || '');
  const atributoNav = nome => /^data-[a-z0-9_-]*(?:sub|aba)$/.test(nome) || ['data-pl-vista', 'data-rem-tipo'].includes(nome);
  const parametros = ['aba', 'sub', 'tab', 't', 'mod', 'p', 'mes', 'lista', 'todas'];
  const paginasNegadas = new Set(['sair.php', 'login.php', 'instalar.php', 'api.php', 'solicitacao.php', 'solicitacao_pdf.php']);
  let pilha = [], pendente = null, retorno = null, limiteRetorno = null;
  const estaNoIndex = () => typeof mudarAba === 'function' && typeof abaAtual === 'string';
  const permitida = el => !!el && !el.disabled && !el.closest('[hidden]');
  const visivel = el => permitida(el) && el.getClientRects().length > 0;
  const secaoAtual = () => estaNoIndex() ? document.getElementById('aba-' + abaAtual) : document.querySelector('main');
  function validar(e) {
    return e && /^[a-zA-Z0-9_-]+\.php$/.test(e.pagina || '') && !paginasNegadas.has(e.pagina)
      && (e.aba === null || /^[a-z0-9_-]+$/.test(e.aba || '')) && Array.isArray(e.subabas) && e.subabas.length <= 24
      && e.subabas.every(s => atributoNav(s.atributo) && typeof s.valor === 'string' && s.valor.length <= 512 && typeof s.grupo === 'string')
      && Array.isArray(e.parametros) && e.parametros.every(p => Array.isArray(p) && parametros.includes(p[0]) && typeof p[1] === 'string' && p[1].length <= 256);
  }
  function ler() {
    const secao = secaoAtual(), vistos = new Set(), subabas = [];
    for (const b of secao?.querySelectorAll('button.ativa,button[aria-selected="true"]') || []) {
      if (!visivel(b) || b.closest('dialog')) continue;
      for (const a of b.attributes) {
        if (!atributoNav(a.name)) continue;
        const grupo = b.closest('.seg,[role="tablist"]')?.id || '', k = a.name + ':' + grupo;
        if (vistos.has(k)) continue;
        vistos.add(k); subabas.push({ atributo: a.name, valor: a.value, grupo, rotulo: b.textContent.trim() });
      }
    }
    const u = new URL(location.href), pagina = estaNoIndex() ? 'index.php' : u.pathname.split('/').pop();
    return { pagina, aba: estaNoIndex() ? abaAtual : null, subabas,
      parametros: [...u.searchParams].filter(([k, v]) => parametros.includes(k) && k !== 'aba' && v.length <= 256),
      x: window.scrollX || 0, y: window.scrollY || 0,
      rolagens: [...(secao?.querySelectorAll('[id]') || [])].filter(el => el.scrollLeft || el.scrollTop).map(el => ({ id: el.id, x: el.scrollLeft, y: el.scrollTop })) };
  }
  const assinatura = e => JSON.stringify([e.pagina, e.aba, e.parametros, e.subabas.map(s => [s.atributo, s.valor, s.grupo])]);
  const rota = e => JSON.stringify([e.pagina, e.aba, e.parametros]);
  function salvar(atual = ler(), destino = null) {
    try { sessionStorage.setItem(chave, JSON.stringify({ atual, pilha, destino })); } catch { /* segue em memória */ }
  }
  function guardar(antes) {
    if (validar(antes) && (!pilha.length || assinatura(pilha[pilha.length - 1]) !== assinatura(antes))) pilha.push(antes);
    if (pilha.length > 60) pilha.shift();
  }
  function podeAbrir(e) {
    if (!validar(e)) return false;
    if (e.pagina !== 'index.php') return true;
    return permitida([...document.querySelectorAll('#abas [data-aba]')].find(b => b.dataset.aba === e.aba));
  }
  function botoesDoGrupo(s, secao = secaoAtual()) {
    return [...(secao?.querySelectorAll('button') || [])].filter(b => b.hasAttribute(s.atributo)
      && (!s.grupo || b.closest('.seg,[role="tablist"]')?.id === s.grupo));
  }
  function paiPadrao(atual) {
    for (let i = atual.subabas.length - 1; i >= 0; i--) {
      const s = atual.subabas[i], primeiro = botoesDoGrupo(s).find(visivel);
      if (primeiro && primeiro.getAttribute(s.atributo) !== s.valor) return { ...atual, subabas: [...atual.subabas.slice(0, i), { ...s, valor: primeiro.getAttribute(s.atributo), rotulo: primeiro.textContent.trim() }] };
    }
    if (atual.pagina !== 'index.php') return { pagina: 'index.php', aba: 'tarefas', parametros: [], subabas: [], x: 0, y: 0 };
    return null;
  }
  function destino() {
    const atual = ler();
    for (let i = pilha.length - 1; i >= 0; i--) if (podeAbrir(pilha[i]) && assinatura(pilha[i]) !== assinatura(atual)) return { estado: pilha[i], indice: i };
    const pai = paiPadrao(atual); return pai && podeAbrir(pai) ? { estado: pai, indice: -1 } : null;
  }
  function atualizarBotao() {
    const d = destino(); botao.disabled = !!retorno || !d;
    const nome = d?.estado.subabas.at(-1)?.rotulo || (d?.estado.aba ? [...document.querySelectorAll('#abas [data-aba]')].find(b => b.dataset.aba === d.estado.aba)?.textContent.trim() : 'tela anterior');
    botao.title = retorno ? 'Voltando à tela anterior…' : d ? 'Voltar para ' + nome : 'Nenhuma tela anterior nesta obra';
  }
  function conferir() {
    if (!pendente || retorno) return;
    const depois = ler();
    if (assinatura(pendente.estado) !== assinatura(depois)) {
      guardar(pendente.estado); pendente = null; salvar(depois); atualizarBotao();
    } else if (Date.now() > pendente.ate) pendente = null;
  }
  function restaurar() {
    if (!retorno) return;
    const e = retorno.estado;
    if (e.pagina !== ler().pagina) return;
    if (e.pagina === 'index.php' && (!estaNoIndex() || abaAtual !== e.aba)) return;
    const secao = secaoAtual(); if (!secao || secao.hidden) return;
    while (retorno.passo < e.subabas.length) {
      const s = e.subabas[retorno.passo], candidatos = botoesDoGrupo(s, secao);
      const alvo = candidatos.find(b => b.getAttribute(s.atributo) === s.valor);
      if (!alvo) return; // sub-aba ainda está sendo carregada
      if (visivel(alvo) && !alvo.classList.contains('ativa') && alvo.getAttribute('aria-selected') !== 'true') {
        if (retorno.aguardando !== retorno.passo) { retorno.aguardando = retorno.passo; alvo.click(); }
        if (!alvo.classList.contains('ativa') && alvo.getAttribute('aria-selected') !== 'true') return;
      }
      retorno.aguardando = null; retorno.passo++;
    }
    for (const p of e.rolagens || []) { const el = document.getElementById(p.id); if (el) { el.scrollLeft = p.x; el.scrollTop = p.y; } }
    window.scrollTo(e.x || 0, e.y || 0);
    retorno = null; clearTimeout(limiteRetorno); salvar(); atualizarBotao();
  }
  function voltar() {
    if (retorno) return;
    const d = destino(); if (!d) return;
    if (d.indice >= 0) pilha.splice(d.indice);
    pendente = null;
    if (d.estado.pagina === 'index.php' && estaNoIndex()) {
      retorno = { estado: d.estado, passo: 0 }; atualizarBotao();
      mudarAba(d.estado.aba); restaurar();
      if (retorno) limiteRetorno = setTimeout(() => { retorno = null; salvar(); atualizarBotao(); }, 15000);
    } else {
      const u = new URL(d.estado.pagina, base);
      for (const [k, v] of d.estado.parametros) u.searchParams.set(k, v);
      if (d.estado.aba) u.searchParams.set('aba', d.estado.aba);
      retorno = { estado: d.estado, passo: 0 };
      salvar(ler(), d.estado); atualizarBotao(); location.assign(u.href);
    }
  }
  let salvo = null;
  try { salvo = JSON.parse(sessionStorage.getItem(chave) || 'null'); } catch { }
  pilha = Array.isArray(salvo?.pilha) ? salvo.pilha.filter(validar).slice(-60) : [];
  if (validar(salvo?.destino) && salvo.destino.pagina === ler().pagina) retorno = { estado: salvo.destino, passo: 0 };
  else if (validar(salvo?.atual) && rota(salvo.atual) === rota(ler()) && assinatura(salvo.atual) !== assinatura(ler())) retorno = { estado: salvo.atual, passo: 0 };
  else if (validar(salvo?.atual) && rota(salvo.atual) !== rota(ler())) guardar(salvo.atual);
  else if (!salvo?.atual && document.referrer) {
    try {
      const u = new URL(document.referrer), pagina = u.pathname.split('/').pop() || 'index.php';
      if (u.origin === base.origin && new URL('.', u).pathname === base.pathname
          && ['obras.php', 'index.php', 'dashboard_admin.php', 'sesmt.php'].includes(pagina)) {
        const anterior = { pagina, aba: pagina === 'index.php' ? u.searchParams.get('aba') || 'tarefas' : null, subabas: [],
          parametros: [...u.searchParams].filter(([k, v]) => parametros.includes(k) && k !== 'aba' && v.length <= 256), x: 0, y: 0 };
        if (rota(anterior) !== rota(ler())) guardar(anterior);
      }
    } catch { }
  }
  if (estaNoIndex()) {
    const mudarOriginal = mudarAba;
    mudarAba = function (...args) {
      const antes = ler(), resultado = mudarOriginal.apply(this, args), depois = ler();
      if (!retorno && assinatura(antes) !== assinatura(depois)) { guardar(antes); pendente = null; salvar(depois); }
      atualizarBotao(); return resultado;
    };
  }
  document.addEventListener('click', ev => {
    if (retorno) return;
    const b = ev.target.closest('button');
    if (!permitida(b) || !secaoAtual()?.contains(b) || b.closest('dialog')) return;
    if ([...b.attributes].some(a => atributoNav(a.name))) {
      pendente = { estado: ler(), ate: Date.now() + 20000 }; queueMicrotask(conferir);
    }
  }, true);
  botao.addEventListener('click', voltar);
  window.addEventListener('beforeunload', () => salvar(ler(), retorno?.estado || null));
  const observador = new MutationObserver(() => { if (retorno) restaurar(); else conferir(); atualizarBotao(); });
  observador.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-selected'] });
  if (retorno) {
    limiteRetorno = setTimeout(() => { retorno = null; salvar(); atualizarBotao(); }, 15000);
    restaurar();
  } else salvar();
  atualizarBotao();
})();
