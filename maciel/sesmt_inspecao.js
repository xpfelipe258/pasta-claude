// SESMT › Ocorrências › Inspeção de frentes de serviço.
// O técnico preenche a inspeção do dia (equipamentos de guindar e frentes), marca cada item como OK / não conforme / não se aplica,
// anexa as fotos e o relatório técnico de conformidades em SST e liberação de atividades sai montado sozinho
// (textos, numeração das evidências, quadro de conformidade por NR e encerramento), no template padrão dos relatórios.
(function () {
  'use strict';
  const CFG = window.INSP_CFG || {};
  const API = 'sesmt_inspecao.php';
  const ST = { apoio: null, lista: [], atual: null, fotos: [], sujo: false, timer: null, salvando: null, excluir: 0, ncs: {}, desvios: {} };
  const GRAV = { baixa: 'Baixa', media: 'Média', alta: 'Alta', critica: 'Crítica' };
  const TIPOS_DESVIO = ['EPI', 'Ferramenta', 'Comportamental', 'Treinamentos', 'Máquinas', 'Ambiente'];
  const SIT_NC = { aberta: 'Aguardando resposta', andamento: 'Em andamento', respondida: 'Respondida', concluida: 'Concluída' };
  const app = document.getElementById('inspApp');
  const P = (window.parent && window.parent !== window && typeof window.parent.tplDocumento === 'function') ? window.parent : null;

  // ---------------------------------------------------------------- utilidades
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : (iso || '');
  const dois = n => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(16).slice(2, 10);
  const lista = arr => { const a = arr.filter(Boolean); return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; };
  const minusc = t => !t ? '' : /^[A-ZÀ-Ú]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
  const ponto = t => { t = String(t || '').trim(); return !t ? '' : /[.!?]$/.test(t) ? t : t + '.'; };
  function aviso(msg, erro) {
    let t = document.getElementById('inspToast');
    if (!t) { t = document.createElement('div'); t.id = 'inspToast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = 'insp-toast' + (erro ? ' erro' : '') + ' vis';
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('vis'), erro ? 6000 : 3200);
  }
  async function api(acao, q = {}, corpo, tipo) {
    const url = API + '?' + new URLSearchParams(Object.assign({ acao }, q)).toString();
    const op = { cache: 'no-store', headers: {} };
    if (corpo !== undefined) {
      op.method = 'POST'; op.headers['X-CSRF-Token'] = CFG.csrf || '';
      if (tipo) { op.headers['Content-Type'] = tipo; op.body = corpo; } else { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    }
    const r = await fetch(url, op);
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok || !j || j.erro) throw new Error((j && j.erro) || ('Falha no servidor (' + r.status + ').'));
    return j;
  }
  const podeEditar = () => !!(ST.apoio && ST.apoio.pode_editar);
  // Enviar ao Redmine (envio automático com destino salvo, ou definido na hora): usa o mesmo relatório do botão Relatório, montado no sistema
  const rrBotoes = id => P && typeof P.reRedmineClique === 'function' && P.reRedmineVisivel() ? ` <span class="rr-grupo"><button type="button" class="btn rr-btn" data-i="rr" data-id="${id}" title="Envia o relatório desta inspeção ao Redmine">Enviar ao Redmine</button><button type="button" class="btn rr-op" data-i="rr-op" data-id="${id}" title="Configurar o envio automático ou definir o envio agora" aria-label="Opções do envio ao Redmine">⚙</button></span>` : '';
  function rrDisparo(id) {
    return async () => {
      if (!id) { if (ST.sujo || !ST.atual.id) { if (!(await salvar(true))) throw new Error('Salve a inspeção antes de enviar.'); } return gerarRelatorio(ST.atual, ST.fotos, ST.ncs); }
      const j = await api('abrir', { id }); return gerarRelatorio(normalizar(j.inspecao), j.fotos || [], j.ncs || {});
    };
  }
  const cat = g => (ST.apoio && ST.apoio.catalogo && ST.apoio.catalogo[g]) || [];
  const visiveis = (g, b) => cat(g).filter(it => it.ativo !== 0 || (b && b.itens && b.itens[it.k]));

  // ---------------------------------------------------------------- estilo da tela
  const css = document.createElement('style');
  css.textContent = `
  #inspApp .insp-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px}
  #inspApp .insp-sit{display:inline-block;padding:2px 9px;border-radius:12px;font-size:.74rem;font-weight:800;letter-spacing:.03em;white-space:nowrap}
  .insp-sit.liberada{background:#dcfce7;color:#166534}.insp-sit.nao_liberada{background:#fee2e2;color:#991b1b}.insp-sit.rascunho{background:#e5e7eb;color:#374151}
  #inspApp .insp-blk{border:1px solid var(--linha,#d8dee6);border-radius:10px;padding:12px 14px;margin:0 0 14px;background:var(--card,#fff)}
  #inspApp .insp-blk > h3{margin:0 0 10px;font-size:1rem;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  #inspApp .insp-blk h3 .nota{font-weight:400}
  #inspApp .insp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px 14px}
  #inspApp .insp-grid .full{grid-column:1/-1}
  #inspApp label.cp{display:flex;flex-direction:column;gap:3px;font-size:.76rem;font-weight:700;color:var(--fg2,#556)}
  #inspApp label.cp input,#inspApp label.cp select,#inspApp label.cp textarea,#inspApp .insp-nc input,#inspApp .insp-nc textarea,#inspApp .insp-nc select,#inspApp .insp-obs input{font:inherit;font-size:.9rem;font-weight:400;padding:7px 9px;border:1px solid var(--linha-forte,#c3ccd8);border-radius:6px;background:var(--bg,#fff);color:var(--fg,#111);width:100%;box-sizing:border-box;min-width:0}
  #inspApp textarea{min-height:58px;resize:vertical}
  #inspApp .insp-card{border:1px solid var(--linha,#d8dee6);border-left:5px solid var(--marca,#d97706);border-radius:8px;padding:10px 12px;margin:0 0 12px;background:var(--bg,#fff)}
  #inspApp .insp-card-cab{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:space-between;margin-bottom:8px}
  #inspApp .insp-card-cab b{font-size:.98rem}
  #inspApp .insp-cod{font-family:ui-monospace,Consolas,monospace;color:var(--azul,#1f3a68);white-space:nowrap;margin-left:6px}
  #inspApp .insp-itens{margin-top:10px;border-top:1px dashed var(--linha,#d8dee6)}
  #inspApp .insp-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:8px 0;border-bottom:1px dashed var(--linha,#e2e8f0)}
  #inspApp .insp-item .nome{font-size:.9rem}
  #inspApp .insp-nr{display:inline-block;font-size:.66rem;font-weight:700;color:#1e3a8a;background:#e0e7ff;border-radius:8px;padding:1px 6px;margin-left:4px;white-space:nowrap}
  #inspApp .insp-bt{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
  #inspApp .insp-bt button{min-width:44px;min-height:34px;padding:4px 10px;border:1px solid var(--linha-forte,#c3ccd8);border-radius:7px;background:var(--bg,#fff);color:var(--fg,#111);font-weight:700;cursor:pointer;font-size:.8rem}
  #inspApp .insp-bt button.ok.on{background:#16a34a;border-color:#16a34a;color:#fff}
  #inspApp .insp-bt button.nc.on{background:#dc2626;border-color:#dc2626;color:#fff}
  #inspApp .insp-bt button.na.on{background:#6b7280;border-color:#6b7280;color:#fff}
  #inspApp .insp-bt button.foto{font-weight:600}
  #inspApp .insp-bt button:disabled{opacity:.55;cursor:default}
  #inspApp .insp-sub{grid-column:1/-1}
  #inspApp .insp-nc{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px;margin-top:4px}
  #inspApp .insp-nc .full{grid-column:1/-1}
  #inspApp .insp-lanc{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:.8rem}
  #inspApp .insp-lanc .sel{display:inline-block;padding:2px 9px;border-radius:12px;font-weight:800;font-size:.72rem}
  #inspApp .insp-lanc .sel.dv{background:#fff7ed;color:#9a3412;border:1px solid #fdba74}
  #inspApp .insp-lanc .sel.nc{background:#eef2ff;color:#3730a3;border:1px solid #a5b4fc}
  #inspApp .insp-lanc .sel.pend{background:#f3f4f6;color:#4b5563;border:1px dashed #9ca3af}
  #inspApp .insp-reg{border:1px solid var(--linha,#d8dee6);border-left:5px solid #f97316;border-radius:8px;padding:10px 12px;margin:0 0 12px;background:var(--bg,#fff)}
  #inspApp .insp-reg.nc{border-left-color:#4f46e5}
  #inspApp .insp-reg .insp-nc{background:transparent;border:0;padding:0}
  #inspApp .insp-nc label{display:flex;flex-direction:column;gap:3px;font-size:.74rem;font-weight:700;color:#7f1d1d}
  #inspApp .insp-nc label.chk{flex-direction:row;align-items:center;gap:6px}
  #inspApp .insp-nc label.chk input{width:auto}
  #inspApp .insp-obs input{margin-top:2px}
  #inspApp .insp-respnovo{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;font-weight:400}
  #inspApp .insp-respnovo input{flex:1 1 140px}
  #inspApp .insp-resp-lst{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}
  #inspApp .insp-resp-lst span{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--linha-forte,#c3ccd8);border-radius:14px;padding:3px 4px 3px 10px;font-size:.84rem}
  #inspApp .insp-resp-lst button{border:0;background:none;color:#b91c1c;font-weight:800;cursor:pointer;padding:0 6px}
  #inspApp .insp-logo{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;border:1px dashed var(--linha-forte,#c3ccd8);border-radius:8px;padding:8px 10px}
  #inspApp .insp-logo .rot{font-size:.76rem;font-weight:700;color:var(--fg2,#556)}
  #inspApp .insp-logo input{font:inherit;font-size:.9rem;padding:6px 8px;border:1px solid var(--linha-forte,#c3ccd8);border-radius:6px;background:var(--bg,#fff);color:var(--fg,#111)}
  #inspApp .insp-logo img{max-height:46px;max-width:200px;background:#fff;border-radius:4px;padding:3px}
  #inspApp table.insp-cat input,#inspApp table.insp-cat textarea{width:100%;box-sizing:border-box;font:inherit;font-size:.85rem;padding:5px 7px;border:1px solid var(--linha-forte,#c3ccd8);border-radius:5px;background:var(--bg,#fff);color:var(--fg,#111);min-height:0}
  #inspApp table.insp-cat td{vertical-align:top}
  #inspApp table.insp-cat td:nth-child(2){min-width:240px}#inspApp table.insp-cat td:nth-child(3){min-width:150px}#inspApp table.insp-cat td:nth-child(5){min-width:280px}
  #inspApp table.insp-cat input[type=checkbox]{width:auto}
  #inspApp table.insp-cat tr.off td{opacity:.55}
  #inspApp .insp-lnk{border:0;background:none;color:var(--fg2,#556);font-size:.76rem;padding:0;cursor:pointer;text-decoration:underline}
  #inspApp .insp-nc label.btn,#inspApp label.btn.anexar{display:inline-flex;flex-direction:row;width:auto;align-items:center;color:var(--fg,#111)}
  #inspApp .insp-fotos{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
  #inspApp .insp-foto{width:150px;border:1px solid var(--linha,#d8dee6);border-radius:8px;overflow:hidden;background:var(--bg,#fff);font-size:.72rem}
  #inspApp .insp-foto img{width:150px;height:110px;object-fit:cover;display:block;cursor:zoom-in}
  #inspApp .insp-foto .tag{padding:2px 6px;font-weight:700;color:#fff;background:#334155}
  #inspApp .insp-foto .tag.a{background:#dc2626}.insp-foto .tag.d{background:#16a34a}
  #inspApp .insp-foto input{width:100%;box-sizing:border-box;border:0;border-top:1px solid var(--linha,#e2e8f0);padding:4px 6px;font:inherit;font-size:.74rem;background:transparent;color:var(--fg,#111)}
  #inspApp .insp-foto .rod{display:flex;align-items:center;gap:4px;border-top:1px solid var(--linha,#e2e8f0)}
  #inspApp .insp-foto .rod input{border:0;width:96px;min-width:96px}
  #inspApp .insp-foto .rod button{margin-left:auto;border:0;background:none;color:#b91c1c;cursor:pointer;font-weight:800;padding:2px 8px}
  #inspApp .insp-res{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:.86rem;margin:6px 0 0}
  #inspApp .insp-res b{font-size:1.05rem}
  #inspApp .insp-barra{position:sticky;bottom:0;z-index:4;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;margin:0 -2px;background:var(--card,#fff);border-top:2px solid var(--linha-forte,#c3ccd8);box-shadow:0 -4px 14px rgba(0,0,0,.08)}
  #inspApp .insp-barra .st{font-size:.82rem;color:var(--fg2,#556);margin-right:auto}
  #inspApp table.insp-lista td,#inspApp table.insp-lista th{white-space:nowrap}
  #inspApp table.insp-lista td.t{white-space:normal;min-width:180px}
  #inspApp .vazio{padding:18px;text-align:center;color:var(--fg2,#556)}
  .insp-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:#111827;color:#fff;padding:10px 16px;border-radius:8px;opacity:0;transition:.25s;z-index:99;max-width:92vw;font-size:.9rem}
  .insp-toast.vis{opacity:1;transform:translateX(-50%)}.insp-toast.erro{background:#b91c1c}
  .insp-zoom{position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:98;cursor:zoom-out}
  .insp-zoom img{max-width:94vw;max-height:92vh;border-radius:6px}
  @media (max-width:700px){#inspApp .insp-item{grid-template-columns:1fr}#inspApp .insp-bt{justify-content:flex-start}}
  `;
  document.head.appendChild(css);

  // ---------------------------------------------------------------- lista
  async function iniciar() {
    try {
      ST.apoio = await api('apoio');
      await carregarLista();
      if (CFG.abrir) await abrir(CFG.abrir); else desenharLista();
    } catch (e) { app.innerHTML = `<div class="faixa">${esc(e.message)}</div>`; }
  }
  async function carregarLista() {
    const j = await api('listar'); ST.lista = j.inspecoes || [];
    if (j.nc_novas > 0) aviso(`${j.nc_novas} não conformidade(s) das inspeções já gravadas entraram como NOVAS em Qualidade › Não conformidades.`);
  }

  const SIT = { liberada: 'LIBERADA', nao_liberada: 'NÃO LIBERADA', rascunho: 'EM PREENCHIMENTO' };
  function desenharLista() {
    ST.atual = null;
    const pe = podeEditar(), L = ST.lista;
    app.innerHTML = `
      <div class="insp-top"><div><h2 style="margin:0">Inspeção de frentes de serviço${ST.apoio.escopo ? ' — ' + esc(ST.apoio.escopo) : ''}</h2>
        <span class="nota">Marque cada item como <b>OK</b>, <b>não conforme</b> ou <b>não se aplica</b>, anexe as fotos e gere o relatório técnico de SST e liberação das frentes. O texto, a numeração das evidências e o quadro das NRs saem sozinhos.</span></div>
        <div class="insp-bt">${ST.apoio.pode_catalogo ? '<button type="button" data-i="catalogo">Itens do checklist</button>' : ''}${pe ? '<button type="button" class="btn primario" data-i="novo">+ Nova inspeção</button>' : ''}</div></div>
      ${L.length ? `<div class="tabela-rolagem"><table class="insp-lista" data-sem-ferramentas><thead><tr><th>Código</th><th>Data</th><th>Empresa executante</th><th>Título</th><th class="n">Equip.</th><th class="n">Frentes</th><th class="n">Itens OK</th><th class="n">Não conf.</th><th class="n">Fotos</th><th>Situação</th><th></th></tr></thead><tbody>
        ${L.map(r => `<tr><td><b class="insp-cod">${esc(r.codigo || '—')}</b></td><td>${br(r.data)}</td><td>${esc(r.empresa)}</td><td class="t">${esc(r.titulo || 'Relatório técnico de SST')}</td><td class="n">${r.equipamentos}</td><td class="n">${r.frentes}</td>
          <td class="n">${r.ok}</td><td class="n">${r.nc ? `${r.nc}${r.nc_abertas ? ` <span style="color:#b91c1c">(${r.nc_abertas} aberta${r.nc_abertas > 1 ? 's' : ''})</span>` : ' (sanada' + (r.nc > 1 ? 's' : '') + ')'}` : '0'}</td><td class="n">${r.fotos}</td>
          <td><span class="insp-sit ${esc(r.situacao)}">${SIT[r.situacao] || esc(r.situacao)}</span></td>
          <td><button type="button" class="btn" data-i="abrir" data-id="${r.id}">${pe ? 'Abrir' : 'Ver'}</button> <button type="button" class="btn" data-i="rel" data-id="${r.id}">Relatório</button>${rrBotoes(r.id)}
          ${pe ? ` <button type="button" class="btn" data-i="copiar" data-id="${r.id}" title="Nova inspeção com os mesmos equipamentos e frentes, sem as marcações e as fotos">Copiar</button> <button type="button" class="btn" data-i="excluir" data-id="${r.id}" style="color:#b91c1c">${ST.excluir === r.id ? 'Confirmar exclusão' : 'Excluir'}</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : `<div class="vazio">Nenhuma inspeção registrada ainda.${pe ? ' Clique em <b>+ Nova inspeção</b> para começar.' : ''}</div>`}`;
  }

  // ---------------------------------------------------------------- inspeção nova / aberta
  function blocoEquip(o = {}) { return Object.assign({ uid: uid(), nome: '', prefixo: '', fornecedor: '', formulario: '', hora: '', frente: '', itens: {} }, o); }
  function blocoFrente(n, o = {}) { return Object.assign({ uid: uid(), nome: 'Frente ' + dois(n), atividade: '', local: '', encarregado: '', operador: '', rigger: '', outros: '', hora: '', itens: {} }, o); }
  function nova(base) {
    const d = base ? JSON.parse(JSON.stringify(base.dados)) : {};
    if (base) {   // cópia: mesmos equipamentos e frentes, sem marcações nem fotos
      (d.equipamentos || []).forEach(e => { e.itens = {}; e.hora = ''; });
      (d.frentes || []).forEach(f => { f.itens = {}; f.hora = ''; });
      d.observacoes = ''; d.registros = [];
      delete d._desvios; delete d._ncs; delete d._ncfotos;
    }
    ST.atual = {
      id: 0, codigo: '', data: CFG.hoje, empresa: base ? base.empresa : (ST.apoio.escopo || padrao().empresa || ''), situacao: 'rascunho',
      dados: Object.assign({ titulo: '', subtitulo: '', apoio: padrao().apoio || '', contratante: capa().cliente_nome || CFG.cliente || '', local: '',
        resp_sesmt: ultimoResp('sesmt'), resp_eng: ultimoResp('eng'), observacoes: '',
        equipamentos: [blocoEquip()], frentes: [blocoFrente(1)], registros: [] }, d)
    };
    ST.ncs = {}; ST.desvios = {};
    ST.fotos = []; ST.sujo = !!base;
    desenharEditor();
    if (base) agendar(10);
  }
  // o servidor devolve lista vazia como [] (e não {}): itens precisam ser objeto, senão as marcações se perdem ao salvar
  function normalizar(insp) {
    const d = insp.dados = (insp.dados && !Array.isArray(insp.dados)) ? insp.dados : {};
    d.equipamentos = Array.isArray(d.equipamentos) ? d.equipamentos : [];
    d.frentes = Array.isArray(d.frentes) ? d.frentes : [];
    d.registros = Array.isArray(d.registros) ? d.registros : [];
    [...d.equipamentos, ...d.frentes].forEach(b => { if (!b.itens || Array.isArray(b.itens)) b.itens = {}; if (!b.uid) b.uid = uid(); });
    return insp;
  }
  async function abrir(id) {
    const j = await api('abrir', { id });
    ST.atual = normalizar(j.inspecao); ST.fotos = j.fotos || []; ST.sujo = false; ST.ncs = j.ncs || {}; ST.desvios = (j.inspecao.dados || {})._desvios || {};
    desenharEditor();
  }

  function datalists() {
    const A = ST.apoio;
    return `<datalist id="inspEquipLst">${A.equipamentos.map(e => `<option value="${esc(e.nome)}">${esc([e.tipo, e.locadora].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>
      <datalist id="inspColabLst">${A.colaboradores.map(c => `<option value="${esc(c.nome)}">${esc([c.funcao, c.empresa].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>
      <datalist id="inspEmpLst">${A.empresas.filter(e => { try { return !(P && P.eval('typeof empInativa === "function" ? empInativa : null')?.(e)); } catch { return true; } }).map(e => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
  }
  const ro = () => podeEditar() ? '' : ' disabled';
  function campo(rot, path, val, extra = '', cls = '') { return `<label class="cp ${cls}">${rot}<input data-p="${path}" value="${esc(val)}"${extra}${ro()}></label>`; }

  function desenharEditor() {
    const a = ST.atual, d = a.dados, pe = podeEditar();
    const res = resumo(d);
    app.innerHTML = `${datalists()}
      <div class="insp-top"><div><button type="button" class="btn" data-i="voltar">← Inspeções</button> <b class="insp-cod" id="inspCod">${a.codigo ? esc(a.codigo) : 'código gerado ao salvar'}</b></div>
        <div class="insp-res"><span><b>${res.ok}</b> OK</span><span><b style="color:${res.nc ? '#b91c1c' : 'inherit'}">${res.nc}</b> não conforme${res.nc !== 1 ? 's' : ''}${res.nc ? ` (${res.nc_abertas} aberta${res.nc_abertas !== 1 ? 's' : ''})` : ''}</span><span><b>${res.na}</b> não se aplica</span><span><b>${res.pend}</b> sem marcar</span><span><b>${ST.fotos.length}</b> foto${ST.fotos.length !== 1 ? 's' : ''}</span>
          <span class="insp-sit ${situacaoDe(d)}">${SIT[situacaoDe(d)]}</span></div></div>

      <section class="insp-blk"><h3>1. Dados da inspeção</h3><div class="insp-grid">
        <label class="cp">Data da inspeção e liberação<input type="date" data-a="data" value="${esc(a.data)}" max="${esc(CFG.hoje)}"${ro()}></label>
        <label class="cp">Empresa executante<input data-a="empresa" list="inspEmpLst" value="${esc(a.empresa)}"${ST.apoio.escopo ? ' disabled' : ro()}></label>
        ${campo('Apoio operacional (locadoras, terceiros)', 'apoio', d.apoio)}
        ${campo('Contratante / fiscalização', 'contratante', d.contratante)}
        ${campo('Local da inspeção', 'local', d.local, ' placeholder="ex.: Galpão G200 – eixos 05 a 12"')}
        ${respHtml('sesmt', 'Responsável técnico SESMT', d.resp_sesmt)}
        ${respHtml('eng', 'Responsável técnico engenharia', d.resp_eng)}
        ${campo('Título do relatório (opcional)', 'titulo', d.titulo, ' placeholder="Relatório técnico de conformidades em SST e liberação de atividades"', 'full')}
        <div class="full insp-logo">${capaHtml()}</div>
      </div></section>

      <section class="insp-blk"><h3>2. Equipamentos de guindar <span class="nota">checklist pré-operacional de cada equipamento (NR-11 e NR-12)</span></h3>
        ${ST.apoio.equipamentos.length ? '' : '<div class="faixa">Nenhum equipamento ativo no cadastro. Cadastre os equipamentos em Consumo › Equipamentos para inspecioná-los aqui.</div>'}
        ${d.equipamentos.map((e, i) => cartaoEquip(e, i)).join('') || '<div class="vazio">Nenhum equipamento nesta inspeção.</div>'}
        ${pe ? '<button type="button" class="btn" data-i="add-eq">+ Equipamento</button>' : ''}</section>

      <section class="insp-blk"><h3>3. Frentes de serviço e equipes <span class="nota">liberação da frente: isolamento, sinalização, rigging, EPI…</span></h3>
        ${d.frentes.map((f, i) => cartaoFrente(f, i)).join('') || '<div class="vazio">Nenhuma frente nesta inspeção.</div>'}
        ${pe ? '<button type="button" class="btn" data-i="add-fr">+ Frente</button>' : ''}</section>

      <section class="insp-blk"><h3>4. Desvios e não conformidades <span class="nota">fora do checklist: o desvio vai para SESMT › Ocorrências; a não conformidade entra como NOVA em Qualidade › Não conformidades</span></h3>
        ${(d.registros || []).map((r, i) => registroHtml(r, i)).join('') || '<div class="vazio">Nenhum desvio ou não conformidade avulso nesta inspeção.</div>'}
        ${pe ? `<button type="button" class="btn" data-i="add-reg" data-t="desvio">+ Desvio</button> <button type="button" class="btn" data-i="add-reg" data-t="nc"${ncBloq() ? ' disabled title="Só a gestão lança não conformidades na Qualidade"' : ''}>+ Não conformidade</button>` : ''}</section>

      <section class="insp-blk"><h3>5. Fotos complementares e encerramento</h3>
        ${fotosHtml('geral', 'Fotos gerais (registro complementar)')}
        <label class="cp" style="margin-top:10px">Observações finais (entram no encerramento do relatório)<textarea data-p="observacoes"${ro()}>${esc(d.observacoes)}</textarea></label>
      </section>

      <div class="insp-barra"><span class="st" id="inspSt">${a.id ? 'Salvo' + (a.atualizado_em ? ' em ' + esc(br(a.atualizado_em.slice(0, 10)) + ' ' + a.atualizado_em.slice(11, 16)) : '') : (pe ? 'Preencha a data e a empresa para salvar.' : '')}</span>
        ${pe ? '<button type="button" class="btn" data-i="salvar">Salvar</button>' : ''}
        <button type="button" class="btn primario" data-i="gerar">Gerar relatório</button>${rrBotoes(0)}</div>`;
  }

  const capa = () => ST.apoio.capa || { cliente_nome: '', cliente_logo: '' };
  // ---- responsáveis técnicos: escolhidos de listas cadastradas (SESMT e engenharia separadas)
  const RESP = { sesmt: { campo: 'resp_sesmt', cargo: 'Técnico em Segurança do Trabalho (SESMT)' }, eng: { campo: 'resp_eng', cargo: 'Engenheiro Civil' } };
  const respLista = t => ((ST.apoio.responsaveis || {})[t]) || [];
  const padrao = () => ST.apoio.padrao || {};
  function ultimoResp(t) {   // padrão gravado no servidor (vale em qualquer aparelho); depois o último deste aparelho; depois o único da lista
    const l = respLista(t), p = padrao()[RESP[t].campo] || '';
    if (l.includes(p)) return p;
    let v = ''; try { v = localStorage.getItem('inspResp_' + t) || ''; } catch { }
    return l.includes(v) ? v : (l.length === 1 ? l[0] : '');
  }
  function respHtml(t, rot, val) {
    const l = respLista(t), pe = podeEditar();
    const fora = val && !l.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)} (não cadastrado)</option>` : '';
    return `<label class="cp">${rot}<select data-resp="${t}"${ro()}><option value="">Selecione…</option>${l.map(n => `<option value="${esc(n)}"${n === val ? ' selected' : ''}>${esc(n)}</option>`).join('')}${fora}${pe ? '<option value="__novo">+ Cadastrar novo…</option>' : ''}</select>
      ${ST.respNovo === t ? `<span class="insp-respnovo"><input data-rn="nome" placeholder="Nome" autocomplete="off"><input data-rn="cargo" value="${esc(RESP[t].cargo)}" placeholder="Cargo / registro"><button type="button" class="btn primario" data-i="resp-salvar" data-t="${t}">Salvar</button><button type="button" class="btn" data-i="resp-cancelar">Cancelar</button></span>` : ''}</label>`;
  }
  function capaHtml() {
    const c = capa(), ed = !!ST.apoio.pode_catalogo;
    if (ST.apoio.obra_logo) return `<span class="rot">Capa do relatório</span><span class="nota">Gestão: <b>RÓTULA</b></span><span class="nota">Cliente:</span>
      <img src="${ST.apoio.obra_logo}" alt="logo do cliente"><span class="nota">o mesmo logo do RDO e dos demais relatórios para o cliente (Configurações › Logos dos relatórios desta obra)</span>`;
    return `<span class="rot">Capa do relatório</span><span class="nota">Gestão: <b>RÓTULA</b></span><span class="nota">Cliente:</span>
      ${ed ? `<input data-capa="cliente_nome" value="${esc(c.cliente_nome)}" placeholder="ex.: LYON" style="width:150px">` : `<b>${esc(c.cliente_nome || '—')}</b>`}
      ${c.cliente_logo ? `<img src="${c.cliente_logo}" alt="logo do cliente">` : '<span class="nota">sem logo do cliente (a capa mostra o nome)</span>'}
      ${ed ? `<label class="btn anexar" style="cursor:pointer">${c.cliente_logo ? 'Trocar logo do cliente' : 'Enviar logo do cliente'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-logo="1"></label>${c.cliente_logo ? '<button type="button" class="btn" data-i="logo-tirar">Remover logo</button>' : ''}<span class="nota">vale para todas as inspeções desta obra</span>` : ''}`;
  }
  function logoReduzir(arq) {
    return new Promise((ok, erro) => {
      const url = URL.createObjectURL(arq), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 480 / img.naturalWidth, 160 / img.naturalHeight), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL(arq.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9));
      };
      img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('arquivo de imagem inválido')); };
      img.src = url;
    });
  }
  async function capaSalvar(campos, msg) {
    try { const j = await api('capa', {}, campos); ST.apoio.capa = j.capa; if (msg) aviso(msg); desenharEditor(); }
    catch (e) { aviso(e.message, true); }
  }

  // ---------------------------------------------------------------- itens do checklist (editados pela gestão)
  function desenharCatalogo() {
    ST.atual = null;
    const c = ST.catEd;
    const linha = (g, it, i) => `<tr${it.ativo === 0 ? ' class="off"' : ''}><td><input type="checkbox" data-c="${g}.${i}.ativo"${it.ativo !== 0 ? ' checked' : ''} title="Ativo nas inspeções novas"></td>
      <td><input data-c="${g}.${i}.nome" value="${esc(it.nome)}" placeholder="Item que o técnico marca"></td>
      <td><input data-c="${g}.${i}.tit" value="${esc(it.tit || '')}" placeholder="Título curto"></td>
      <td><input data-c="${g}.${i}.nr" value="${esc((it.nr || []).join(', '))}" placeholder="NR-11, NR-12" style="width:120px"></td>
      <td><textarea data-c="${g}.${i}.txt" rows="2" placeholder="Texto que vai para o relatório">${esc(it.txt || '')}</textarea></td></tr>`;
    const tab = (g, tit) => `<section class="insp-blk"><h3>${tit} <span class="nota">desmarque para tirar das inspeções novas (as já feitas continuam com o item)</span></h3>
      <div class="tabela-rolagem"><table class="insp-cat" data-sem-ferramentas><thead><tr><th>Ativo</th><th>Item (o que o técnico verifica)</th><th>Título no relatório</th><th>NRs</th><th>Texto do relatório (quando OK)</th></tr></thead>
      <tbody>${c[g].map((it, i) => linha(g, it, i)).join('')}</tbody></table></div>
      <button type="button" class="btn" data-i="cat-add" data-g="${g}">+ Item</button></section>`;
    app.innerHTML = `<div class="insp-top"><div><button type="button" class="btn" data-i="voltar-lista">← Inspeções</button></div>
        <span class="nota">Itens do checklist desta obra. Valem para todas as empresas.</span></div>
      ${tab('equipamento', 'Itens dos equipamentos de guindar')}${tab('frente', 'Itens das frentes de serviço')}
      <section class="insp-blk"><h3>Responsáveis técnicos cadastrados <span class="nota">aparecem para escolha na inspeção; cadastre novos pela própria inspeção ("+ Cadastrar novo")</span></h3>
        ${['sesmt', 'eng'].map(t => `<div><b>${t === 'sesmt' ? 'SESMT' : 'Engenharia'}</b><div class="insp-resp-lst">${respLista(t).map(n => `<span>${esc(n)}<button type="button" data-i="resp-tirar" data-t="${t}" data-n="${esc(n)}" title="Tirar da lista">×</button></span>`).join('') || '<span class="nota" style="border:0">nenhum cadastrado</span>'}</div></div>`).join('')}</section>
      <div class="insp-barra"><span class="st">As inspeções já feitas não mudam: o relatório delas usa o texto atual dos itens.</span>
        <button type="button" class="btn" data-i="cat-padrao">${ST.catPadrao ? 'Confirmar: voltar aos itens padrão' : 'Voltar aos itens padrão'}</button>
        <button type="button" class="btn primario" data-i="cat-salvar">Salvar itens</button></div>`;
  }

  function cabBloco(tipo, b, i) {
    const pe = podeEditar(), alvo = (tipo === 'eq' ? 'e-' : 'f-') + b.uid;
    return `<div class="insp-card-cab"><b>${tipo === 'eq' ? 'Equipamento ' + dois(i + 1) + (b.nome ? ' – ' + esc(b.nome) : '') : esc(b.nome || 'Frente ' + dois(i + 1))}</b>
      <span class="insp-bt">${pe ? `<button type="button" data-i="todos-ok" data-t="${tipo}" data-k="${i}" title="Marca como OK os itens ainda sem marcação">Marcar restantes como OK</button>
      <label class="btn" style="margin:0;cursor:pointer">📷 Foto geral<input type="file" accept="image/*" multiple hidden data-foto="${alvo}"></label>
      <button type="button" data-i="rem" data-t="${tipo}" data-k="${i}" style="color:#b91c1c">${ST.remover === tipo + i ? 'Confirmar remoção' : 'Remover'}</button>` : ''}</span></div>`;
  }
  function cartaoEquip(e, i) {
    const fr = ST.atual.dados.frentes;
    return `<div class="insp-card">${cabBloco('eq', e, i)}
      <div class="insp-grid">
        <label class="cp">Equipamento (cadastro de Consumo › Equipamentos)<select data-p="equipamentos.${i}.nome"${ro()}><option value="">Selecione…</option>${ST.apoio.equipamentos.map(x => `<option value="${esc(x.nome)}"${x.nome === e.nome ? ' selected' : ''}>${esc(x.nome + (x.tipo ? ' — ' + x.tipo : ''))}</option>`).join('')}${e.nome && !ST.apoio.equipamentos.some(x => x.nome === e.nome) ? `<option value="${esc(e.nome)}" selected>${esc(e.nome)} (fora do cadastro)</option>` : ''}</select></label>
        ${campo('Prefixo / TAG', `equipamentos.${i}.prefixo`, e.prefixo, ' placeholder="ex.: PJD-7915"')}
        ${campo('Locadora / fornecedor', `equipamentos.${i}.fornecedor`, e.fornecedor)}
        ${campo('Formulário do checklist', `equipamentos.${i}.formulario`, e.formulario, ' placeholder="ex.: F-PO-GT-01"')}
        <label class="cp">Hora da inspeção<input type="time" data-p="equipamentos.${i}.hora" value="${esc(e.hora)}"${ro()}></label>
        <label class="cp">Opera na frente<select data-p="equipamentos.${i}.frente"${ro()}><option value="">—</option>${fr.map(f => `<option value="${esc(f.uid)}"${f.uid === e.frente ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></label>
      </div>
      ${fotosHtml('e-' + e.uid, '', true)}
      <div class="insp-itens">${visiveis('equipamento', e).map(it => itemHtml('equipamentos', i, e, it, 'e')).join('')}</div></div>`;
  }
  function cartaoFrente(f, i) {
    return `<div class="insp-card" style="border-left-color:#2563eb">${cabBloco('fr', f, i)}
      <div class="insp-grid">
        ${campo('Nome da frente', `frentes.${i}.nome`, f.nome)}
        ${campo('Atividade', `frentes.${i}.atividade`, f.atividade, ' placeholder="ex.: Montagem estrutural / movimentação de carga"')}
        ${campo('Local', `frentes.${i}.local`, f.local)}
        ${campo('Encarregado', `frentes.${i}.encarregado`, f.encarregado, ' list="inspColabLst"')}
        ${campo('Operador', `frentes.${i}.operador`, f.operador, ' list="inspColabLst"')}
        ${campo('Rigger / sinaleiro', `frentes.${i}.rigger`, f.rigger, ' list="inspColabLst"')}
        ${campo('Demais membros da equipe', `frentes.${i}.outros`, f.outros)}
        <label class="cp">Hora da liberação<input type="time" data-p="frentes.${i}.hora" value="${esc(f.hora)}"${ro()}></label>
      </div>
      ${fotosHtml('f-' + f.uid, '', true)}
      <div class="insp-itens">${visiveis('frente', f).map(it => itemHtml('frentes', i, f, it, 'f')).join('')}</div></div>`;
  }
  function itemHtml(lista, i, b, it, pre) {
    const v = b.itens[it.k] || {}, st = v.st || '', alvo = `${pre}-${b.uid}-${it.k}`, pe = podeEditar();
    const path = `${lista}.${i}.itens.${it.k}`;
    const nFotos = ST.fotos.filter(f => f.alvo === alvo).length;
    return `<div class="insp-item"><div class="nome">${esc(it.nome)}${it.nr.map(n => `<span class="insp-nr">${esc(n)}</span>`).join('')}</div>
      <div class="insp-bt" data-item="${path}">
        <button type="button" class="ok${st === 'ok' ? ' on' : ''}" data-st="ok"${pe ? '' : ' disabled'}>OK</button>
        <button type="button" class="nc${st === 'nc' ? ' on' : ''}" data-st="nc" title="Não conforme"${pe ? '' : ' disabled'}>Não conf.</button>
        <button type="button" class="na${st === 'na' ? ' on' : ''}" data-st="na" title="Não se aplica"${pe ? '' : ' disabled'}>N/A</button>
        ${pe ? `<label class="btn foto" style="margin:0;cursor:pointer" title="Anexar foto (evidência) deste item">📷${nFotos ? ' ' + nFotos : ''}<input type="file" accept="image/*" multiple hidden data-foto="${alvo}"></label>` : ''}</div>
      ${st && st !== 'nc' ? (v.obs || ST.obsAberta === path ? `<div class="insp-sub insp-obs"><input data-p="${path}.obs" value="${esc(v.obs || '')}" placeholder="Observação (opcional, entra no relatório)"${ro()}></div>` : pe ? `<div class="insp-sub"><button type="button" class="insp-lnk" data-obs="${path}">+ observação</button></div>` : '') : ''}
      ${st === 'nc' ? `<div class="insp-sub insp-nc">
        <label class="full">O que foi encontrado (não conformidade)<textarea data-p="${path}.descricao"${ro()} placeholder="ex.: dormente da patola com avaria lateral, comprometendo o apoio">${esc(v.descricao || '')}</textarea></label>
        <label>Hora em que foi identificada<input type="time" data-p="${path}.hora" value="${esc(v.hora || '')}"${ro()}></label>
        <label class="chk"><input type="checkbox" data-p="${path}.paralisou"${v.paralisou ? ' checked' : ''}${ro()}> Atividade paralisada pelo SESMT</label>
        <label class="full">Ação corretiva executada<textarea data-p="${path}.acao"${ro()} placeholder="ex.: patola recolhida e dormente substituído por peça íntegra; nova inspeção pelo SESMT">${esc(v.acao || '')}</textarea></label>
        <label>Situação<select data-p="${path}.corrigida"${ro()}><option value="nao"${v.corrigida !== 'sim' ? ' selected' : ''}>Pendente — frente NÃO liberada</option><option value="sim"${v.corrigida === 'sim' ? ' selected' : ''}>Corrigida — liberada após nova inspeção</option></select></label>
        ${lancarComoHtml(path, v, alvo)}
        <div class="full">${fotosHtml(alvo + '-a', 'Foto da não conformidade (antes)', false, 'a')}${fotosHtml(alvo + '-d', 'Foto da correção (depois)', false, 'd')}</div>
      </div>` : ''}
      ${st !== 'nc' && nFotos ? `<div class="insp-sub">${fotosHtml(alvo, '', true)}</div>` : ''}</div>`;
  }
  // ---- desvio (SESMT) e não conformidade (Qualidade)
  const ncBloq = () => !!(ST.apoio && ST.apoio.escopo);   // usuário de empresa não lança NC (a gestão lança; a empresa responde)
  const prazoPadrao = () => { const a = ST.atual, t = a && /^\d{4}-\d{2}-\d{2}$/.test(a.data) ? new Date(a.data + 'T12:00:00') : new Date(); t.setDate(t.getDate() + 3); return t.toISOString().slice(0, 10); };
  function seloLanc(chave, desvio, nc) {
    const n = ST.ncs[chave], dv = ST.desvios[chave];
    const ps = [];
    if (desvio) ps.push(dv ? '<span class="sel dv">DESVIO registrado em SESMT › Ocorrências</span>' : '<span class="sel pend">desvio: registrado ao salvar</span>');
    if (nc) ps.push(n ? `<span class="sel nc">${esc(n.codigo)} · Qualidade · ${esc(SIT_NC[n.situacao] || n.situacao)}</span>` : ncBloq() ? '<span class="sel pend">não conformidade: só a gestão lança na Qualidade</span>' : '<span class="sel pend">não conformidade: entra como NOVA na Qualidade ao salvar</span>');
    return `<span class="insp-lanc" data-lanc="${esc(chave)}" data-ldv="${desvio ? 1 : 0}" data-lnc="${nc ? 1 : 0}">${ps.join('')}</span>`;
  }
  const regItem = r => (r === 'nc' || r === 'so_desvio') ? r : 'ambos';   // padrão (e o antigo "desvio"): desvio + não conformidade
  const empresaGrupo = nome => { const n=String(nome||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');return n.startsWith('ROTULA')?'rotula':n.startsWith('CMM')?'cmm':n.startsWith('GLOBOACOS')?'globo':''; };
  function atribuicaoHtml(path, v, chave) {
    const empresas = ST.apoio.empresas_responsaveis || [];
    const grupo = empresaGrupo(v.empresa), pessoas = (ST.apoio.colaboradores||[]).filter(c=>grupo && empresaGrupo(c.empresa)===grupo);
    const legado = !v.empresa && !v.colaborador_id && !!(ST.ncs[chave] || ST.desvios[chave]);
    return '<label>Empresa responsável *<select data-p="'+path+'.empresa"'+ro()+'><option value="">Selecione a empresa</option>'+empresas.map(e=>'<option value="'+esc(e.valor)+'"'+(e.grupo===grupo?' selected':'')+'>'+esc(e.nome)+'</option>').join('')+'</select></label>'+
      '<label>Colaborador responsável *<select data-p="'+path+'.colaborador_id"'+ro()+(!grupo?' disabled':'')+'><option value="">'+(grupo?'Selecione o colaborador':'Selecione primeiro a empresa')+'</option>'+pessoas.map(c=>'<option value="'+c.id+'"'+(+v.colaborador_id===+c.id?' selected':'')+'>'+esc(c.nome)+(c.funcao?' · '+esc(c.funcao):'')+'</option>').join('')+(podeEditar()?'<option value="__novo">＋ Adicionar novo colaborador…</option>':'')+'</select></label>'+
      (legado?'<p class="nota full">Registro anterior: '+esc(v.responsavel||'responsável não informado')+'. Para alterar a atribuição, selecione empresa e colaborador.</p>':grupo&&!pessoas.length?'<p class="nota full">Nenhum colaborador ativo desta empresa. Escolha “Adicionar novo colaborador” na lista para cadastrar apenas o nome e a empresa.</p>':'');
  }
  function adicionarColaborador(path, v) {
    if (!podeEditar()) return;
    document.getElementById('inspNovoColaborador')?.remove();
    const atual=ST.atual, dlg=document.createElement('dialog');dlg.id='inspNovoColaborador';
    dlg.style.cssText='width:min(500px,92vw);padding:22px;border:1px solid var(--linha,#dbe1ea);border-radius:12px;background:var(--cartao,#fff);color:var(--texto,#172b45)';
    const empresas=ST.apoio.empresas_responsaveis||[];
    dlg.innerHTML='<form><h3 style="margin:0 0 16px">Adicionar colaborador responsável</h3><p class="nota">Informe apenas nome e empresa. Os demais dados e documentos podem ser incluídos depois na ficha.</p><label style="display:grid;gap:6px;margin:14px 0">Nome completo *<input name="nome" maxlength="255" minlength="2" required autocomplete="off" style="padding:9px"></label><label style="display:grid;gap:6px;margin:14px 0">Empresa *<select name="empresa" required style="padding:9px"><option value="">Selecione</option>'+empresas.map(e=>'<option value="'+esc(e.valor)+'"'+(empresaGrupo(e.valor)===empresaGrupo(v.empresa)?' selected':'')+'>'+esc(e.nome)+'</option>').join('')+'</select></label><p data-erro role="alert" style="color:#b91c1c"></p><footer style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-cancelar>Cancelar</button><button type="submit" class="btn primario">Salvar e selecionar</button></footer></form>';
    document.body.appendChild(dlg);
    dlg.querySelector('[data-cancelar]').onclick=()=>dlg.close();
    dlg.addEventListener('close',()=>{dlg.remove();if(ST.atual===atual)desenharEditor();});
    dlg.querySelector('form').onsubmit=async ev=>{
      ev.preventDefault();const form=ev.currentTarget,b=form.querySelector('[type=submit]');if(b.disabled||!form.reportValidity())return;
      b.disabled=true;form.querySelector('[data-erro]').textContent='';
      try{
        const j=await api('colaborador_criar',{}, {nome:form.elements.nome.value.trim(),empresa:form.elements.empresa.value,obra_id:ST.apoio.obra_id});
        const c=j.colaborador;if(!c?.id)throw Error('O cadastro não foi confirmado.');
        if(ST.atual!==atual)throw Error('Colaborador cadastrado. Reabra a inspeção para selecioná-lo.');
        const pessoas=ST.apoio.colaboradores||[];ST.apoio.colaboradores=pessoas.filter(p=>+p.id!==+c.id).concat(c).sort((a,b)=>a.nome.localeCompare(b.nome,'pt'));
        v.empresa=c.empresa;v.colaborador_id=+c.id;v.responsavel=c.nome;
        agendar(300);dlg.close();aviso(c.existente?'Cadastro existente selecionado, sem duplicar.':'Colaborador salvo e selecionado. Complete os documentos depois na ficha.');
      }catch(e){form.querySelector('[data-erro]').textContent=e.message;}finally{b.disabled=false;}
    };
    dlg.showModal();dlg.querySelector('[name=nome]').focus();
  }
  function atribuicaoPendente() {
    const d=ST.atual.dados, values=[];
    for(const [lista,pre] of [['equipamentos','e'],['frentes','f']])for(const b of d[lista]||[])for(const [k,v] of Object.entries(b.itens||{}))if(v.st==='nc')values.push([v,pre+'-'+b.uid+'-'+k]);
    for(const r of d.registros||[])values.push([r,'r-'+r.uid]);
    return values.some(([v,k])=>{const legado=!v.empresa&&!v.colaborador_id&&!!(ST.ncs[k]||ST.desvios[k]);return !legado&&(!v.empresa||!v.colaborador_id);});
  }
  function lancarComoHtml(path, v, chave) {
    const reg = regItem(v.registro), nc = reg !== 'so_desvio';
    return `${atribuicaoHtml(path, v, chave)}<label>Lançar como<select data-p="${path}.registro"${ro()}>
        <option value="ambos"${reg === 'ambos' ? ' selected' : ''}>Desvio e não conformidade (padrão)</option>
        <option value="nc"${reg === 'nc' ? ' selected' : ''}>Só não conformidade (Qualidade)</option>
        <option value="so_desvio"${reg === 'so_desvio' ? ' selected' : ''}>Só desvio (SESMT › Ocorrências)</option></select></label>
      ${nc ? `<label>Prazo para a empresa responder<input type="date" data-p="${path}.prazo_nc" value="${esc(v.prazo_nc || prazoPadrao())}"${ro()}></label>` : ''}
      <div class="full">${seloLanc(chave, reg !== 'nc', nc)}</div>`;
  }
  function registroHtml(r, i) {
    const pe = podeEditar(), p = `registros.${i}`, nc = r.tipo === 'nc', chave = 'r-' + r.uid, fr = ST.atual.dados.frentes;
    return `<div class="insp-reg${nc ? ' nc' : ''}"><div class="insp-card-cab"><b>${nc ? 'Não conformidade' : 'Desvio'} ${dois(i + 1)}${r.titulo ? ' – ' + esc(r.titulo) : ''}</b>
        <span class="insp-bt">${pe ? `<button type="button" data-i="rem-reg" data-k="${i}" style="color:#b91c1c">${ST.remover === 'reg' + i ? 'Confirmar remoção' : 'Remover'}</button>` : ''}</span></div>
      <div class="insp-nc">
        ${seloLanc(chave, !nc, nc)}
        ${atribuicaoHtml(p, r, chave)}
        <label class="full">${nc ? 'Resumo da não conformidade' : 'Resumo do desvio'}<input data-p="${p}.titulo" value="${esc(r.titulo || '')}" maxlength="200" placeholder="${nc ? 'ex.: solda da mão francesa sem acabamento' : 'ex.: colaborador sem trava-quedas ancorado'}"${ro()}></label>
        <label>Frente<select data-p="${p}.frente"${ro()}><option value="">—</option>${fr.map(f => `<option value="${esc(f.uid)}"${f.uid === r.frente ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></label>
        <label>Local<input data-p="${p}.local" value="${esc(r.local || '')}" placeholder="ex.: eixo 07 / H"${ro()}></label>
        <label>Gravidade<select data-p="${p}.gravidade"${ro()}>${Object.entries(GRAV).map(([k, t]) => `<option value="${k}"${(r.gravidade || 'media') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        ${nc ? '' : `<label>Tipo do desvio<select data-p="${p}.tipo_desvio"${ro()}>${TIPOS_DESVIO.map(t => `<option${(r.tipo_desvio || 'Ambiente') === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`}
        <label>${nc ? 'Prazo para a empresa responder' : 'Prazo da ação'}<input type="date" data-p="${p}.prazo" value="${esc(r.prazo || prazoPadrao())}"${ro()}></label>
        <label>Hora<input type="time" data-p="${p}.hora" value="${esc(r.hora || '')}"${ro()}></label>
        <label class="full">O que foi encontrado<textarea data-p="${p}.descricao"${ro()}>${esc(r.descricao || '')}</textarea></label>
        <label class="full">${nc ? 'Ação imediata / o que a empresa deve corrigir' : 'Ação tomada'}<textarea data-p="${p}.acao"${ro()}>${esc(r.acao || '')}</textarea></label>
        <div class="full">${fotosHtml(chave + '-a', nc ? 'Fotos da não conformidade (vão também para a Qualidade)' : 'Fotos do desvio', false, 'a')}</div>
      </div></div>`;
  }
  function atualizarSelos() {   // depois de salvar: troca só os selos (não redesenha a tela enquanto a pessoa digita)
    app.querySelectorAll('[data-lanc]').forEach(el => { el.outerHTML = seloLanc(el.dataset.lanc, el.dataset.ldv === '1', el.dataset.lnc === '1'); });
  }
  function fotosHtml(alvo, titulo, soLista, tag) {
    const fs = ST.fotos.filter(f => f.alvo === alvo), pe = podeEditar();
    if (soLista && !fs.length) return '';
    return `<div style="margin-top:6px">${titulo ? `<div style="font-size:.78rem;font-weight:700;margin-bottom:2px">${esc(titulo)} ${pe ? `<label class="btn anexar" style="margin:0 0 0 6px;padding:2px 8px;cursor:pointer;font-size:.76rem">📷 Anexar<input type="file" accept="image/*" multiple hidden data-foto="${alvo}"></label>` : ''}</div>` : ''}
      <div class="insp-fotos">${fs.map(f => `<div class="insp-foto">${tag ? `<div class="tag ${tag}">${tag === 'a' ? 'ANTES' : 'DEPOIS'}</div>` : ''}<img src="${API}?acao=ver&id=${f.id}" alt="" loading="lazy" data-zoom="${f.id}">
        <input data-fl="${f.id}" value="${esc(f.legenda || '')}" placeholder="Legenda (opcional)"${ro()}>
        <div class="rod"><input type="time" data-fh="${f.id}" value="${esc(f.hora || '')}" title="Hora da foto"${ro()}>${pe ? `<button type="button" data-fx="${f.id}" title="Excluir foto">${ST.fotoExcluir === f.id ? 'confirmar' : '×'}</button>` : ''}</div></div>`).join('')}</div></div>`;
  }

  // ---------------------------------------------------------------- contagens
  function blocos(d) { return [...(d.equipamentos || []).map(b => ['equipamento', b]), ...(d.frentes || []).map(b => ['frente', b])]; }
  function resumo(d) {
    const r = { ok: 0, nc: 0, nc_abertas: 0, na: 0, pend: 0, aval: 0 };
    blocos(d).forEach(([g, b]) => visiveis(g, b).forEach(it => {
      const v = b.itens[it.k] || {};
      if (!v.st) { r.pend++; return; }
      r.aval++;
      if (v.st === 'ok') r.ok++; else if (v.st === 'na') r.na++; else { r.nc++; if (v.corrigida !== 'sim') r.nc_abertas++; }
    }));
    return r;
  }
  function situacaoDe(d) { const r = resumo(d); return !r.aval ? 'rascunho' : r.nc_abertas ? 'nao_liberada' : 'liberada'; }

  // ---------------------------------------------------------------- gravação
  function setPath(obj, path, val) {
    const ps = path.split('.'); let o = obj;
    for (let i = 0; i < ps.length - 1; i++) { const k = ps[i]; if (o[k] === undefined || o[k] === null || Array.isArray(o[k]) && !/^\d+$/.test(ps[i + 1])) o[k] = {}; o = o[k]; }
    o[ps[ps.length - 1]] = val;
  }
  function agendar(ms = 1200) {
    ST.sujo = true;
    const s = document.getElementById('inspSt'); if (s) s.textContent = 'Alterações não salvas…';
    clearTimeout(ST.timer); ST.timer = setTimeout(() => salvar(false), ms);
  }
  async function salvar(avisar) {
    clearTimeout(ST.timer);
    const a = ST.atual;
    if (!a || !podeEditar()) return true;
    if (!a.data || !String(a.empresa || '').trim()) { if (avisar) aviso('Informe a data e a empresa executante para salvar.', true); const s = document.getElementById('inspSt'); if (s) s.textContent = 'Preencha a data e a empresa para salvar.'; return false; }
    if (atribuicaoPendente()) { const msg='Selecione empresa e colaborador responsável nos desvios e não conformidades.'; const s=document.getElementById('inspSt');if(s)s.textContent='Não salvo: '+msg;if(avisar)aviso(msg,true);return false; }
    if (ST.salvando) await ST.salvando.catch(() => { });
    const p = api('salvar', {}, { id: a.id, data: a.data, empresa: a.empresa, dados: a.dados });
    ST.salvando = p;
    try {
      const j = await p;
      a.id = j.id; a.situacao = j.situacao; a.atualizado_em = j.atualizado_em; ST.sujo = false;
      const antesNc = Object.keys(ST.ncs).length;
      ST.ncs = j.ncs || {}; ST.desvios = j.desvios || {}; atualizarSelos();
      const novasNc = Object.keys(ST.ncs).length - antesNc;
      if (novasNc > 0) aviso(`${novasNc} não conformidade(s) lançada(s) como NOVA em Qualidade › Não conformidades.`);
      if (j.codigo && a.codigo !== j.codigo) { a.codigo = j.codigo; const c = document.getElementById('inspCod'); if (c) c.textContent = j.codigo; }
      const pd = ST.apoio.padrao = Object.assign({}, padrao());   // igual ao servidor: o preenchido vira o padrão das próximas
      [['resp_sesmt', a.dados.resp_sesmt], ['resp_eng', a.dados.resp_eng], ['empresa', a.empresa], ['apoio', a.dados.apoio]].forEach(([k, v]) => { if (String(v || '').trim()) pd[k] = v; });
      const s = document.getElementById('inspSt'); if (s) s.textContent = 'Salvo em ' + br(j.atualizado_em.slice(0, 10)) + ' ' + j.atualizado_em.slice(11, 16);
      if (avisar) aviso('Inspeção salva.');
      return true;
    } catch (e) { aviso(e.message, true); const s = document.getElementById('inspSt'); if (s) s.textContent = 'Não salvo: ' + e.message; return false; }
    finally { ST.salvando = null; }
  }
  function reduzir(arq, max = 1600, q = 0.82) {
    return new Promise((ok, erro) => {
      const url = URL.createObjectURL(arq), img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); c.toBlob(b => b ? ok(b) : erro(new Error('não consegui reduzir a foto')), 'image/jpeg', q);
      };
      img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('arquivo de imagem inválido')); };
      img.src = url;
    });
  }
  async function enviarFotos(alvo, arquivos) {
    const a = ST.atual;
    if (!a.id && !(await salvar(true))) return;
    let n = 0;
    for (const arq of arquivos) {
      try {
        const s = document.getElementById('inspSt'); if (s) s.textContent = `Enviando foto ${n + 1} de ${arquivos.length}…`;
        const blob = await reduzir(arq);
        const t = new Date(arq.lastModified || Date.now()), hora = dois(t.getHours()) + ':' + dois(t.getMinutes());
        const j = await api('foto', { id: a.id, alvo, hora }, blob, 'image/jpeg');
        ST.fotos = j.fotos; n++;
      } catch (e) { aviso(`${arq.name}: ${e.message}`, true); }
    }
    if (n) aviso(n + (n > 1 ? ' fotos anexadas.' : ' foto anexada.'));
    desenharEditor();
  }

  // ---------------------------------------------------------------- eventos
  app.addEventListener('input', ev => {
    const el = ev.target, a = ST.atual;
    if (el.dataset.c && ST.catEd) { const [g, i, k] = el.dataset.c.split('.'); ST.catEd[g][+i][k] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value; return; }
    if (!a) return;
    if (el.dataset.a) { a[el.dataset.a] = el.value; agendar(); return; }
    if (el.dataset.p && el.type !== 'checkbox' && el.tagName !== 'SELECT') { setPath(a.dados, el.dataset.p, el.value); agendar(); }
  });
  app.addEventListener('change', async ev => {
    const el = ev.target, a = ST.atual;
    if (!a) return;
    if (el.dataset.logo && el.files && el.files[0]) { const f = el.files[0]; el.value = ''; try { await capaSalvar({ cliente_logo: await logoReduzir(f) }, 'Logo do cliente gravado.'); } catch (e) { aviso(e.message, true); } return; }
    if (el.dataset.resp) {
      const t = el.dataset.resp;
      if (el.value === '__novo') { ST.respNovo = t; desenharEditor(); const n = app.querySelector('[data-rn=nome]'); if (n) n.focus(); return; }
      a.dados[RESP[t].campo] = el.value; try { if (el.value) localStorage.setItem('inspResp_' + t, el.value); } catch { }
      agendar(300); return;
    }
    if (el.dataset.capa) { await capaSalvar({ [el.dataset.capa]: el.value }, 'Cliente da capa gravado.'); return; }
    if (el.dataset.foto && el.files && el.files.length) { const fs = [...el.files]; el.value = ''; await enviarFotos(el.dataset.foto, fs); return; }
    if (el.dataset.p && /\.(empresa|colaborador_id)$/.test(el.dataset.p)) {
      const ps=el.dataset.p.split('.'), campo=ps.pop();let v=a.dados;for(const p of ps)v=v[p];
      if(campo==='colaborador_id'&&el.value==='__novo'){adicionarColaborador(ps.join('.'),v);return;}
      if(campo==='empresa'){v.empresa=el.value;v.colaborador_id=0;v.responsavel='';}
      else {const c=(ST.apoio.colaboradores||[]).find(c=>+c.id===+el.value&&empresaGrupo(c.empresa)===empresaGrupo(v.empresa));v.colaborador_id=c?+c.id:0;v.responsavel=c?c.nome:'';}
      agendar(300);desenharEditor();return;
    }
    if (el.dataset.p && (el.type === 'checkbox' || el.tagName === 'SELECT')) {
      setPath(a.dados, el.dataset.p, el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value);
      agendar(300);
      if (/^equipamentos\.\d+\.nome$/.test(el.dataset.p)) {   // equipamento do cadastro: a locadora vem junto
        const b = a.dados.equipamentos[+el.dataset.p.split('.')[1]], eq = ST.apoio.equipamentos.find(x => x.nome === el.value);
        if (eq) b.fornecedor = eq.locadora || b.fornecedor;
      }
      if (/\.corrigida$/.test(el.dataset.p) || /\.frente$/.test(el.dataset.p) || /\.registro$/.test(el.dataset.p) || /^equipamentos\.\d+\.nome$/.test(el.dataset.p)) desenharEditor();
      return;
    }
    if (el.dataset.a === 'data' || el.dataset.a === 'empresa' || (el.dataset.p && /\.nome$/.test(el.dataset.p))) {
      if (el.dataset.p && /^equipamentos\.\d+\.nome$/.test(el.dataset.p)) {   // equipamento do cadastro: preenche a locadora
        const i = +el.dataset.p.split('.')[1], eq = ST.apoio.equipamentos.find(x => x.nome === el.value), b = a.dados.equipamentos[i];
        if (eq && !b.fornecedor && eq.locadora) b.fornecedor = eq.locadora;
      }
      agendar(300); desenharEditor();
    }
    if (el.dataset.fl || el.dataset.fh) {
      const id = +(el.dataset.fl || el.dataset.fh), f = ST.fotos.find(x => +x.id === id);
      if (!f) return;
      if (el.dataset.fl) f.legenda = el.value; else f.hora = el.value;
      try { ST.fotos = (await api('foto_editar', { foto: id }, { legenda: f.legenda || '', hora: f.hora || '' })).fotos; } catch (e) { aviso(e.message, true); }
    }
  });
  app.addEventListener('click', async ev => {
    const ob = ev.target.closest('[data-obs]');
    if (ob) { ST.obsAberta = ob.dataset.obs; desenharEditor(); const i = app.querySelector(`input[data-p="${ob.dataset.obs}.obs"]`); if (i) i.focus(); return; }
    const z = ev.target.closest('[data-zoom]');
    if (z) { const d = document.createElement('div'); d.className = 'insp-zoom'; d.innerHTML = `<img src="${API}?acao=ver&id=${z.dataset.zoom}" alt="">`; d.onclick = () => d.remove(); document.body.appendChild(d); return; }
    const stb = ev.target.closest('.insp-bt[data-item] button[data-st]');
    if (stb) {
      const path = stb.parentElement.dataset.item, ps = path.split('.'), b = ST.atual.dados[ps[0]][+ps[1]], k = ps[3];
      const v = b.itens[k] || {};
      b.itens[k] = v.st === stb.dataset.st ? {} : Object.assign(v, { st: stb.dataset.st });
      if (!b.itens[k].st) delete b.itens[k];
      agendar(400); desenharEditor(); return;
    }
    const fx = ev.target.closest('[data-fx]');
    if (fx) {
      const id = +fx.dataset.fx;
      if (ST.fotoExcluir !== id) { ST.fotoExcluir = id; desenharEditor(); return; }
      ST.fotoExcluir = 0;
      try { ST.fotos = (await api('foto_excluir', { foto: id }, {})).fotos; aviso('Foto excluída.'); } catch (e) { aviso(e.message, true); }
      desenharEditor(); return;
    }
    const b = ev.target.closest('[data-i]');
    if (!b) return;
    const i = b.dataset.i, id = +b.dataset.id || 0;
    try {
      if (i === 'novo') nova();
      else if (i === 'catalogo') { ST.catEd = JSON.parse(JSON.stringify(ST.apoio.catalogo)); ST.catPadrao = false; desenharCatalogo(); }
      else if (i === 'cat-add') { ST.catEd[b.dataset.g].push({ k: '', nome: '', tit: '', nr: [], txt: '', ativo: 1 }); desenharCatalogo(); }
      else if (i === 'cat-salvar' || i === 'cat-padrao') {
        if (i === 'cat-padrao' && !ST.catPadrao) { ST.catPadrao = true; desenharCatalogo(); return; }
        const j = await api('catalogo', {}, i === 'cat-padrao' ? { padrao: 1 } : { catalogo: ST.catEd });
        ST.apoio.catalogo = j.catalogo; ST.catEd = null; ST.catPadrao = false; aviso(i === 'cat-padrao' ? 'Itens padrão restaurados.' : 'Itens do checklist salvos.'); desenharLista();
      }
      else if (i === 'voltar-lista') { ST.catEd = null; desenharLista(); }
      else if (i === 'resp-cancelar') { ST.respNovo = ''; desenharEditor(); }
      else if (i === 'resp-salvar') {
        const t = b.dataset.t, nome = (app.querySelector('[data-rn=nome]').value || '').trim(), cargo = (app.querySelector('[data-rn=cargo]').value || '').trim();
        if (nome.length < 3) { aviso('Informe o nome do responsável.', true); return; }
        const valor = cargo ? `${nome} – ${cargo}` : nome;
        const j = await api('resp', {}, { tipo: t, nome: valor });
        ST.apoio.responsaveis = j.responsaveis; if (j.padrao) ST.apoio.padrao = j.padrao; ST.respNovo = '';
        if (ST.atual) { ST.atual.dados[RESP[t].campo] = valor; try { localStorage.setItem('inspResp_' + t, valor); } catch { } agendar(300); desenharEditor(); }
        aviso('Responsável cadastrado: ' + valor);
      }
      else if (i === 'resp-tirar') {
        const j = await api('resp', {}, { tipo: b.dataset.t, nome: b.dataset.n, remover: 1 });
        ST.apoio.responsaveis = j.responsaveis; desenharCatalogo(); aviso('Responsável tirado da lista.');
      }
      else if (i === 'logo-tirar') await capaSalvar({ cliente_logo: '' }, 'Logo do cliente removido.');
      else if (i === 'abrir') await abrir(id);
      else if (i === 'copiar') { const j = await api('abrir', { id }); nova(normalizar(j.inspecao)); aviso('Cópia criada com os mesmos equipamentos e frentes. Marque os itens e anexe as fotos de hoje.'); }
      else if (i === 'rr' || i === 'rr-op') { if (!P) return; (i === 'rr' ? P.reRedmineClique : P.reRedmineOpcoes)('rel_inspecao', rrDisparo(id)); }
      else if (i === 'rel') { if (ev.isTrusted && P && P.reRedmineCancelarPendente) P.reRedmineCancelarPendente(); b.disabled = true; const t = b.textContent; b.textContent = 'Montando…'; try { const j = await api('abrir', { id }); await gerarRelatorio(normalizar(j.inspecao), j.fotos || [], j.ncs || {}); } finally { b.disabled = false; b.textContent = t; } }
      else if (i === 'excluir') {
        if (ST.excluir !== id) { ST.excluir = id; desenharLista(); return; }
        ST.excluir = 0; await api('excluir', { id }, {}); await carregarLista(); desenharLista(); aviso('Inspeção excluída.');
      }
      else if (i === 'voltar') { if (ST.sujo && !(await salvar(true))) return; await carregarLista(); desenharLista(); }
      else if (i === 'salvar') await salvar(true);
      else if (i === 'add-eq') { ST.atual.dados.equipamentos.push(blocoEquip()); agendar(); desenharEditor(); }
      else if (i === 'add-reg') { ST.atual.dados.registros.push({ uid: uid(), tipo: b.dataset.t === 'nc' ? 'nc' : 'desvio', titulo: '', descricao: '', frente: '', local: '', gravidade: 'media', tipo_desvio: 'Ambiente', prazo: prazoPadrao(), acao: '', empresa: '', colaborador_id: 0, responsavel: '', hora: '' }); agendar(); desenharEditor(); }
      else if (i === 'rem-reg') {
        if (ST.remover !== 'reg' + b.dataset.k) { ST.remover = 'reg' + b.dataset.k; desenharEditor(); return; }
        ST.remover = ''; ST.atual.dados.registros.splice(+b.dataset.k, 1); agendar(); desenharEditor();
      }
      else if (i === 'add-fr') { const fr = ST.atual.dados.frentes; fr.push(blocoFrente(fr.length + 1)); agendar(); desenharEditor(); }
      else if (i === 'rem') {
        const chave = b.dataset.t + b.dataset.k;
        if (ST.remover !== chave) { ST.remover = chave; desenharEditor(); return; }
        ST.remover = ''; ST.atual.dados[b.dataset.t === 'eq' ? 'equipamentos' : 'frentes'].splice(+b.dataset.k, 1); agendar(); desenharEditor();
      }
      else if (i === 'todos-ok') {
        const bl = ST.atual.dados[b.dataset.t === 'eq' ? 'equipamentos' : 'frentes'][+b.dataset.k];
        visiveis(b.dataset.t === 'eq' ? 'equipamento' : 'frente').forEach(it => { if (!bl.itens[it.k] || !bl.itens[it.k].st) bl.itens[it.k] = { st: 'ok' }; });
        agendar(400); desenharEditor();
      }
      else if (i === 'gerar') {
        if (ev.isTrusted && P && P.reRedmineCancelarPendente) P.reRedmineCancelarPendente();
        if (ST.sujo || !ST.atual.id) { if (!(await salvar(true))) return; }
        b.disabled = true; const t = b.textContent; b.textContent = 'Montando o relatório…';
        try { await gerarRelatorio(ST.atual, ST.fotos, ST.ncs); } finally { b.disabled = false; b.textContent = t; }
      }
    } catch (e) { aviso(e.message, true); }
  });

  // ---------------------------------------------------------------- relatório
  async function fotoData(id) {
    for (let t = 0; t < 3; t++) {
      try {
        const r = await fetch(`${API}?acao=ver&id=${id}`, { cache: 'no-store' });
        if (r.status === 404) return '';
        if (!r.ok) throw new Error(r.status);
        const bl = await r.blob();
        return await new Promise((ok, er) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = er; fr.readAsDataURL(bl); });
      } catch { await new Promise(ok => setTimeout(ok, 400 * (t + 1))); }
    }
    return '';
  }
  async function fotosData(ids) {
    const m = new Map(); let i = 0;
    await Promise.all(Array.from({ length: Math.min(3, ids.length) }, async () => { while (i < ids.length) { const id = ids[i++]; m.set(id, await fotoData(id)); } }));
    return m;
  }
  // "01 a 05, 07 e 09"
  function faixas(nums) {
    const n = [...new Set(nums)].sort((a, b) => a - b), out = [];
    for (let i = 0; i < n.length;) { let j = i; while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++; out.push(j - i >= 2 ? dois(n[i]) + ' a ' + dois(n[j]) : j > i ? dois(n[i]) + ', ' + dois(n[j]) : dois(n[i])); i = j + 1; }
    return lista(out.join(', ').split(', '));
  }

  // Toda foto vinculada ao UID da frente permanece no tópico dessa frente,
  // inclusive itens sem marcação, não conformidades e itens retirados do catálogo.
  function fotosFrenteRelatorio(frente, fotos, itens) {
    const base = 'f-' + frente.uid, vistos = new Set(), out = [];
    const incluir = (alvo, item, tipo) => fotos.filter(f => f.alvo === alvo).forEach(foto => {
      if (vistos.has(String(foto.id))) return;
      vistos.add(String(foto.id)); out.push({ foto, item, tipo });
    });
    incluir(base, null, 'geral');
    itens.forEach(item => {
      const alvo = base + '-' + item.k;
      incluir(alvo + '-a', item, 'antes');
      incluir(alvo + '-d', item, 'depois');
      incluir(alvo, item, 'item');
    });
    fotos.filter(f => typeof f.alvo === 'string' && f.alvo.startsWith(base + '-') && !vistos.has(String(f.id))).forEach(foto => {
      vistos.add(String(foto.id)); out.push({ foto, item: null, tipo: 'complementar' });
    });
    return out;
  }

  async function gerarRelatorio(insp, fotos, ncInfo = {}) {
    const d = insp.dados || {}, eqs = d.equipamentos || [], frs = d.frentes || [], data = br(insp.data), NRS = ST.apoio.nrs || {};
    const frPorUid = Object.fromEntries(frs.map(f => [f.uid, f]));
    const fotosFrentes = new Map(frs.map(f => [f.uid, fotosFrenteRelatorio(f, fotos, cat('frente'))]));
    // Numeração na ordem de exibição: equipamentos, intervenções dos equipamentos,
    // registros avulsos, cada frente (com suas NCs), complementares.
    const ordem = [], num = new Map();
    const pegar = alvo => fotos.filter(f => f.alvo === alvo);
    const registrar = arr => arr.forEach(f => { if (!num.has(f.id)) { num.set(f.id, ordem.length + 1); ordem.push(f); } });
    const ncs = [];
    eqs.forEach(e => { registrar(pegar('e-' + e.uid)); cat('equipamento').forEach(it => { const v = e.itens[it.k]; if (v && v.st === 'nc') ncs.push({ tipo: 'e', b: e, it, v }); else registrar(pegar(`e-${e.uid}-${it.k}`)); }); });
    frs.forEach(f => cat('frente').forEach(it => { const v = f.itens[it.k]; if (v && v.st === 'nc') ncs.push({ tipo: 'f', b: f, it, v }); }));
    ncs.filter(n => n.tipo === 'e').forEach(n => { const a = `${n.tipo}-${n.b.uid}-${n.it.k}`; registrar(pegar(a + '-a')); registrar(pegar(a + '-d')); registrar(pegar(a)); });
    const regs = d.registros || [];
    regs.forEach(r => registrar(pegar('r-' + r.uid + '-a')));
    frs.forEach(f => registrar(fotosFrentes.get(f.uid).map(x => x.foto)));
    registrar(pegar('geral'));
    const imgs = await fotosData(ordem.map(f => f.id));
    const faltou = ordem.filter(f => !imgs.get(f.id)).length;

    const nomeEq = (e, i) => `Equipamento ${dois(i + 1)} – ${e.nome || 'sem nome'}${e.prefixo || e.fornecedor ? ` (${[e.prefixo, e.fornecedor].filter(Boolean).join(' | ')})` : ''}`;
    const equipe = f => [f.encarregado && 'Encarregado ' + f.encarregado, f.operador && 'Operador ' + f.operador, f.rigger && 'Rigger ' + f.rigger, f.outros].filter(Boolean).join(' / ');
    const fig = (f, titulo, leg) => `<figure class="in-ev">${imgs.get(f.id) ? `<img src="${imgs.get(f.id)}" alt="">` : '<div class="in-semfoto">foto não carregou — gere o relatório de novo</div>'}
      <figcaption><b>Evidência ${dois(num.get(f.id))} – ${esc(titulo)}${f.hora ? ` (${esc(f.hora)})` : ''}:</b> ${esc(leg)}</figcaption></figure>`;
    const grade = figs => figs.length ? `<div class="in-grade${figs.length === 1 ? ' um' : ''}">${figs.join('')}</div>` : '';
    const evid = nums => nums.length ? (nums.length === 1 ? 'Evid. ' : 'Evid. ') + faixas(nums) : '';

    // NR → itens avaliados, situação e evidências
    const porNr = {};
    const anotar = (b, it, v, pre) => {
      if (!v || !v.st || v.st === 'na') return;
      const alvo = `${pre}-${b.uid}-${it.k}`, ns = fotos.filter(f => f.alvo === alvo || f.alvo === alvo + '-a' || f.alvo === alvo + '-d' || (v.st === 'ok' && f.alvo === `${pre}-${b.uid}`)).map(f => num.get(f.id));
      it.nr.forEach(nr => {
        const x = porNr[nr] || (porNr[nr] = { req: [], aberta: 0, sanada: 0, ev: [] });
        const rq = it.tit || it.nome; if (!x.req.includes(rq)) x.req.push(rq);
        if (v.st === 'nc') { if (v.corrigida === 'sim') x.sanada++; else x.aberta++; }
        x.ev.push(...ns);
      });
    };
    eqs.forEach(e => cat('equipamento').forEach(it => anotar(e, it, e.itens[it.k], 'e')));
    frs.forEach(f => cat('frente').forEach(it => anotar(f, it, f.itens[it.k], 'f')));
    const sit = situacaoDe(d), res = resumo(d);
    const abertas = ncs.filter(n => n.v.corrigida !== 'sim'), sanadas = ncs.filter(n => n.v.corrigida === 'sim');

    // ---- ficha
    const ficha = [
      ['Código da inspeção', insp.codigo],
      ['Empresa executante', insp.empresa + (d.apoio ? ` (apoio operacional: ${d.apoio})` : '')],
      ['Contratante / fiscalização', d.contratante],
      ['Local', d.local],
      ['Data da inspeção e liberação', data],
      [`Equipamentos mobilizados (total: ${dois(eqs.length)})`, eqs.map(e => [e.nome, e.prefixo && `(${e.prefixo})`].filter(Boolean).join(' ')).join(' • ')],
      ['Frentes e equipes', frs.map(f => `${f.nome}: ${equipe(f) || 'equipe não informada'}`).join(' • ')],
      ['Responsável técnico SESMT', d.resp_sesmt],
      ['Responsável técnico engenharia', d.resp_eng],
      ['Situação das frentes', sit === 'liberada' ? 'LIBERADAS para execução segura' : sit === 'nao_liberada' ? `NÃO LIBERADA(S) – ${abertas.length} não conformidade(s) pendente(s)` : 'inspeção em preenchimento'],
    ].filter(([, v]) => v && String(v).trim());
    let corpo = `<table class="in-ficha"><tbody>${ficha.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;
    if (faltou) corpo += `<p class="aviso">${faltou} foto(s) não carregaram; gere o relatório de novo.</p>`;
    if (!res.aval) corpo += `<p class="aviso">Nenhum item foi marcado ainda: o relatório sai sem conformidades verificadas.</p>`;

    let s = 1;
    // ---- 1. objetivo
    corpo += `<h2>${s++}. Objetivo e escopo da liberação operacional (${data})</h2>
      <p>Este relatório técnico consolida as inspeções de Segurança e Saúde no Trabalho (SST)${eqs.length ? `, as verificações pré-operacionais de ${dois(eqs.length)} (${extenso(eqs.length)}) equipamento${eqs.length > 1 ? 's' : ''} de guindar` : ''}${ncs.length ? ', as ações corretivas imediatas' : ''} e a liberação das frentes de serviço realizadas em ${data}${d.local ? ' – ' + esc(d.local) : ''}${frs.length ? `, contemplando ${frs.length > 1 ? 'as frentes' : 'a frente'} ${esc(lista(frs.map(f => f.nome + (f.atividade ? ' (' + minusc(f.atividade) + ')' : ''))))}` : ''}. Os critérios técnicos e controles preventivos foram avaliados em conformidade com as Normas Regulamentadoras (NRs) do Ministério do Trabalho e Emprego (MTE)${d.contratante ? ' e os padrões de segurança da contratante (' + esc(d.contratante) + ')' : ''}.</p>`;

    // ---- 2. equipamentos
    if (eqs.length) {
      corpo += `<h2>${s++}. Inspeção pré-operacional e checklists dos equipamentos (${data})</h2>
        <p>Antes do início das operações de movimentação de cargas, foram executadas e auditadas pelo SESMT as inspeções diárias pré-uso (checklists operacionais) dos equipamentos mobilizados, atendendo à NR-11 (Transporte, Movimentação, Armazenagem e Manuseio de Materiais) e à NR-12 (Segurança no Trabalho em Máquinas e Equipamentos):</p><ul class="in-ul">`;
      const figsEq = [];
      eqs.forEach((e, i) => {
        const ok = cat('equipamento').filter(it => (e.itens[it.k] || {}).st === 'ok'), nc = cat('equipamento').filter(it => (e.itens[it.k] || {}).st === 'nc'), na = cat('equipamento').filter(it => (e.itens[it.k] || {}).st === 'na');
        const fr = frPorUid[e.frente];
        const obs = ok.map(it => (e.itens[it.k].obs || '').trim()).filter(Boolean);
        corpo += `<li><b>${esc(nomeEq(e, i))}:</b> ${e.formulario ? 'Formulário ' + esc(e.formulario) : 'Checklist pré-operacional'} preenchido em ${data}${e.hora ? ' (' + esc(e.hora) + ')' : ''}${fr ? `, operando na ${esc(fr.nome)}${fr.encarregado ? ' do encarregado ' + esc(fr.encarregado) : ''}` : ''}${ok.length ? `, com avaliação positiva dos itens: ${esc(lista(ok.map(it => it.txt)))}` : ', ainda sem itens avaliados'}.${nc.length ? ` <span class="in-vm">Não conformidade: ${esc(lista(nc.map(it => minusc(it.nome))))} (ver item ${eqs.length ? 3 : 2}).</span>` : ''}${na.length ? ` Não se aplicam: ${esc(lista(na.map(it => minusc(it.nome))))}.` : ''}${obs.length ? ' ' + esc(obs.map(ponto).join(' ')) : ''}</li>`;
        pegar('e-' + e.uid).forEach(f => figsEq.push(fig(f, `${nomeEq(e, i)}`, f.legenda || `registro do equipamento e do checklist pré-operacional em ${data}.`)));
        cat('equipamento').forEach(it => { const v = e.itens[it.k]; if (!v || v.st === 'nc') return; pegar(`e-${e.uid}-${it.k}`).forEach(f => figsEq.push(fig(f, `${e.nome || 'Equipamento'} – ${it.nome}`, f.legenda || (v.st === 'ok' ? 'item verificado e conforme' + (v.obs ? ' (' + v.obs + ')' : '') + '.' : 'item não aplicável.')))); });
      });
      corpo += `</ul>${figsEq.length ? '<p class="in-legev">Evidências fotográficas dos equipamentos:</p>' : ''}${grade(figsEq)}`;
    }

    // ---- 3. não conformidades
    const sNc = s++;
    corpo += `<h2>${sNc}. Intervenções preventivas e correção de não conformidades</h2>`;
    if (!ncs.length) corpo += `<p>Nenhuma não conformidade foi identificada nas inspeções de ${data}: todos os itens avaliados estavam conformes.</p>`;
    ncs.forEach((n, i) => {
      const fr = n.tipo === 'f' ? n.b : frPorUid[n.b.frente], onde = n.tipo === 'e' ? nomeEq(n.b, eqs.indexOf(n.b)) : n.b.nome + (n.b.atividade ? ' – ' + n.b.atividade : '');
      const nrs = n.it.nr.join(', '), alvo = `${n.tipo}-${n.b.uid}-${n.it.k}`;
      corpo += `<h3>${sNc}.${i + 1} ${esc(n.it.nome)} — ${esc(onde)}</h3>${fr && equipe(fr) ? `<p class="in-eq"><b>Frente de serviço:</b> ${esc(fr.nome)} • ${esc(equipe(fr))}</p>` : ''}
        <ul class="in-ul"><li><b>Identificação de condição insegura${n.v.paralisou ? ' e paralisação imediata pelo SESMT' : ''} (${esc(nrs)}):</b> ${esc(ponto(n.v.descricao || 'Item "' + n.it.nome + '" não conforme'))}${n.v.hora ? ` Registro às ${esc(n.v.hora)} do dia ${data}.` : ''}${n.v.paralisou ? ' O serviço foi formalmente interrompido pelo SESMT até a correção.' : ''}</li>
        <li><b>Ação corretiva${n.v.corrigida === 'sim' ? ' e liberação condicionada' : ''} (${esc(nrs)}):</b> ${n.v.acao ? esc(ponto(n.v.acao)) : 'ação corretiva não informada.'} ${n.v.corrigida === 'sim' ? 'Após nova inspeção visual e validação das condições pelo SESMT, a atividade foi liberada para continuidade segura.' : '<span class="in-vm">PENDENTE: a atividade permanece NÃO LIBERADA até a correção e nova inspeção pelo SESMT.</span>'}</li></ul>
        ${n.tipo === 'f' ? '<p class="in-ref-fotos">Evidências fotográficas: ver o tópico de liberação da frente ' + esc(n.b.nome) + (evid([...pegar(alvo + '-a'), ...pegar(alvo + '-d'), ...pegar(alvo)].map(f => num.get(f.id))) ? ' (' + evid([...pegar(alvo + '-a'), ...pegar(alvo + '-d'), ...pegar(alvo)].map(f => num.get(f.id))) + ')' : '') + '.</p>' : grade([...pegar(alvo + '-a').map(f => fig(f, 'Não conformidade identificada', f.legenda || n.v.descricao || n.it.nome)), ...pegar(alvo + '-d').map(f => fig(f, 'Ação corretiva executada', f.legenda || n.v.acao || 'correção executada.')), ...pegar(alvo).map(f => fig(f, n.it.nome, f.legenda || 'registro da não conformidade.'))])}`;
    });

    // ---- desvios e não conformidades lançados (checklist + avulsos)
    const lanc = [
      ...ncs.map(n => ({ chave: `${n.tipo}-${n.b.uid}-${n.it.k}`, reg: regItem(n.v.registro), titulo: n.it.nome, onde: n.tipo === 'e' ? nomeEq(n.b, eqs.indexOf(n.b)) : n.b.nome, grav: n.v.paralisou ? 'alta' : 'media', prazo: n.v.prazo_nc || '', origem: 'checklist', empresa: n.v.empresa || insp.empresa, responsavel: n.v.responsavel || '' })),
      ...regs.map(r => ({ chave: 'r-' + r.uid, reg: r.tipo === 'nc' ? 'nc' : 'desvio', titulo: r.titulo || (r.tipo === 'nc' ? 'Não conformidade' : 'Desvio'), onde: (frPorUid[r.frente] || {}).nome || r.local || '—', grav: r.gravidade || 'media', prazo: r.prazo || '', origem: 'avulso', empresa: r.empresa || insp.empresa, responsavel: r.responsavel || '', r })),
    ];
    if (lanc.length) {
      const sReg = s++;
      const tipoTxt = x => x.reg === 'ambos' ? 'Desvio e não conformidade' : x.reg === 'nc' ? 'Não conformidade' : 'Desvio';
      const ondeTxt = x => [x.reg !== 'nc' ? 'SESMT › Ocorrências (desvio)' : '', !['desvio', 'so_desvio'].includes(x.reg) ? (ncInfo[x.chave] ? `Qualidade: ${ncInfo[x.chave].codigo} (${SIT_NC[ncInfo[x.chave].situacao] || ncInfo[x.chave].situacao})` : 'Qualidade (não lançada)') : ''].filter(Boolean).join(' · ');
      corpo += `<h2>${sReg}. Desvios e não conformidades registrados</h2>
        <p>Os registros abaixo foram lançados a partir desta inspeção: os desvios em SESMT › Ocorrências e as não conformidades em Qualidade, onde a empresa executante responde e a gerenciadora valida.</p>
        <table class="in-nr"><thead><tr><th>#</th><th>Registro</th><th>Tipo</th><th>Onde</th><th>Empresa / colaborador responsável</th><th>Gravidade</th><th>Prazo</th><th>Lançado em</th></tr></thead><tbody>
        ${lanc.map((x, i) => `<tr><td>${dois(i + 1)}</td><td><b>${esc(x.titulo)}</b>${x.origem === 'avulso' ? '' : '<br><small>item do checklist</small>'}</td><td>${tipoTxt(x)}</td><td>${esc(x.onde)}</td><td>${esc(x.empresa)}<br>${esc(x.responsavel||'—')}</td><td>${esc(GRAV[x.grav] || x.grav)}</td><td>${x.prazo ? esc(br(x.prazo)) : '—'}</td><td>${esc(ondeTxt(x))}</td></tr>`).join('')}</tbody></table>`;
      lanc.filter(x => x.origem === 'avulso').forEach((x, i) => {
        const r = x.r;
        corpo += `<h3>${sReg}.${i + 1} ${esc(tipoTxt(x))}: ${esc(x.titulo)}</h3><ul class="in-ul">
          <li><b>Onde:</b> ${esc(x.onde)}${r.local && (frPorUid[r.frente] || {}).nome ? ' – ' + esc(r.local) : ''}${r.hora ? ' · ' + esc(r.hora) : ''}${r.responsavel ? ' · responsável/envolvido: ' + esc(r.responsavel) : ''}</li>
          ${r.descricao ? `<li><b>O que foi encontrado:</b> ${esc(ponto(r.descricao))}</li>` : ''}
          ${r.acao ? `<li><b>${x.reg === 'nc' ? 'Ação exigida' : 'Ação tomada'}:</b> ${esc(ponto(r.acao))}</li>` : ''}</ul>
          ${grade(pegar(x.chave + '-a').map(f => fig(f, x.titulo, f.legenda || r.descricao || x.titulo)))}`;
      });
    }

    // ---- 4. frentes
    frs.forEach(f => {
      corpo += `<h2>${s++}. Liberação da ${esc(f.nome)}${f.atividade ? ' – ' + esc(f.atividade) : ''}</h2>${equipe(f) ? `<p class="in-eq">${esc(equipe(f))}${f.local ? ' • Local: ' + esc(f.local) : ''}${f.hora ? ' • Liberação às ' + esc(f.hora) : ''}</p>` : ''}`;
      const its = cat('frente').filter(it => (f.itens[it.k] || {}).st && f.itens[it.k].st !== 'na');
      const eqsDaFrente = eqs.filter(e => e.frente === f.uid);
      corpo += its.length || eqsDaFrente.length ? `<ul class="in-ul">${eqsDaFrente.length ? `<li><b>Equipamento${eqsDaFrente.length > 1 ? 's' : ''} da frente:</b> ${esc(lista(eqsDaFrente.map(e => [e.nome, e.prefixo && `(${e.prefixo})`].filter(Boolean).join(' '))))}, com checklist pré-operacional validado (item 2).</li>` : ''}${its.map(it => {
        const v = f.itens[it.k];
        return v.st === 'nc' ? `<li><b>${esc(it.tit || it.nome)} (${esc(it.nr.join(', '))}):</b> <span class="in-vm">não conforme${v.corrigida === 'sim' ? ', corrigido durante a inspeção' : ' — pendente'} (ver item ${sNc}).</span></li>`
          : `<li><b>${esc(it.tit || it.nome)} (${esc(it.nr.join(', '))}):</b> ${esc(ponto(it.txt))}${v.obs ? ' ' + esc(ponto(v.obs)) : ''}</li>`;
      }).join('')}</ul>` : '<p>Itens da frente ainda não avaliados.</p>';
      const nAb = cat('frente').filter(it => (f.itens[it.k] || {}).st === 'nc' && f.itens[it.k].corrigida !== 'sim').length + eqsDaFrente.reduce((t, e) => t + cat('equipamento').filter(it => (e.itens[it.k] || {}).st === 'nc' && e.itens[it.k].corrigida !== 'sim').length, 0);
      corpo += its.length ? `<p class="${nAb ? 'in-st vm' : 'in-st vd'}">${nAb ? `FRENTE NÃO LIBERADA — ${nAb} não conformidade(s) pendente(s).` : `FRENTE LIBERADA para execução segura em ${data}${f.hora ? ' às ' + esc(f.hora) : ''}.`}</p>` : '';
      const figs = fotosFrentes.get(f.uid).map(({ foto, item, tipo }) => {
        const v = item ? (f.itens[item.k] || {}) : {};
        const titulo = f.nome + (item ? ' – ' + item.nome : (f.atividade ? ' – ' + f.atividade : '')) +
          (tipo === 'antes' ? ' · Antes da correção' : tipo === 'depois' ? ' · Após a correção' : '');
        const padrao = tipo === 'antes' ? (v.descricao || 'Registro da condição identificada.') :
          tipo === 'depois' ? (v.acao || 'Registro anexado à correção.') :
          item && v.st === 'ok' ? ponto(item.txt) :
          item && v.st === 'nc' ? (v.descricao || 'Registro do item não conforme.') :
          item && v.st === 'na' ? 'Registro anexado ao item marcado como não aplicável.' :
          item ? 'Evidência anexada ao item, ainda sem avaliação.' : 'Frente de serviço inspecionada.';
        return fig(foto, titulo, foto.legenda || padrao);
      });
      corpo += '<section class="in-frente-fotos" data-frente-uid="' + esc(f.uid) + '">' +
        (figs.length ? '<p class="in-legev">Evidências fotográficas da frente ' + esc(f.nome) + ':</p>' : '') +
        grade(figs) + '</section>';

    });
    const gerais = pegar('geral');
    if (gerais.length) corpo += `<h2>${s++}. Registro fotográfico complementar</h2>${grade(gerais.map(f => fig(f, 'Registro complementar', f.legenda || `registro da inspeção de ${data}.`)))}`;

    // ---- quadro NR
    const nrsOrd = Object.keys(porNr).sort();
    corpo += `<h2>${s++}. Quadro resumo de conformidade às Normas Regulamentadoras (MTE)</h2>` + (nrsOrd.length ? `<table class="in-nr"><thead><tr><th>Norma regulamentadora</th><th>Requisito aplicável e controle verificado</th><th>Status / evidência</th></tr></thead><tbody>
      ${nrsOrd.map(nr => { const x = porNr[nr], ev = evid(x.ev); const st = x.aberta ? ['vm', 'NÃO CONFORME'] : x.sanada ? ['am', 'CONFORME APÓS CORREÇÃO'] : ['vd', 'CONFORME']; return `<tr><td><b>${esc(NRS[nr] || nr)}</b></td><td>${esc(lista(x.req.map((r, i) => i ? minusc(r) : r)))}.</td><td class="in-${st[0]}"><b>${st[1]}</b>${ev ? ' (' + ev + ')' : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p>Nenhum item avaliado.</p>');

    // ---- encerramento
    corpo += `<h2>${s++}. Encerramento e validação técnica</h2><p>${eqs.length ? `Atestamos que ${eqs.length > 1 ? 'os ' + dois(eqs.length) + ' (' + extenso(eqs.length) + ') equipamentos mobilizados foram submetidos' : 'o equipamento mobilizado foi submetido'} às inspeções pré-operacionais em ${data}` : `Atestamos que as frentes de serviço foram inspecionadas em ${data}`}${sanadas.length ? `, tendo sido sanada${sanadas.length > 1 ? 's' : ''} de imediato ${sanadas.length > 1 ? 'as ' + sanadas.length + ' não conformidades identificadas' : 'a não conformidade identificada'} (${esc(lista(sanadas.map(n => minusc(n.it.nome))))})` : ''}${frs.some(f => (f.itens.fr_isolamento || {}).st === 'ok' || (f.itens.fr_sinalizacao || {}).st === 'ok') ? ' e verificadas as barreiras de isolamento e sinalização' : ''}${abertas.length ? `. <span class="in-vm">Permanece${abertas.length > 1 ? 'm' : ''} pendente${abertas.length > 1 ? 's' : ''} ${abertas.length} não conformidade${abertas.length > 1 ? 's' : ''} (${esc(lista(abertas.map(n => minusc(n.it.nome))))}); as frentes afetadas ficam NÃO LIBERADAS até a correção e nova inspeção pelo SESMT.</span>` : res.aval ? ', encontrando-se as frentes de serviço devidamente liberadas para execução segura.' : '.'}</p>
      ${d.observacoes ? `<p>${esc(d.observacoes).replace(/\n/g, '<br>')}</p>` : ''}
      <div class="in-ass">${[d.resp_sesmt || 'Responsável técnico SESMT', d.resp_eng || 'Responsável técnico engenharia'].map(n => `<div><span></span>${esc(n)}</div>`).join('')}</div>
      ${insp.codigo ? `<p style="text-align:center;font-size:10.5px;color:#475569;margin-top:14px">Relatório de inspeção <b>${esc(insp.codigo)}</b> · gravado no sistema${insp.criado_em ? ' em ' + esc(br(String(insp.criado_em).slice(0, 10))) : ''}</p>` : ''}`;

    const titulo = d.titulo || 'Relatório técnico de conformidades em SST e liberação de atividades';
    const subtitulo = d.subtitulo || `Inspeção pré-operacional${eqs.length ? ` de ${dois(eqs.length)} equipamento${eqs.length > 1 ? 's' : ''}` : ''}${ncs.length ? ', intervenção preventiva' : ''} e liberação de frentes – Normas Regulamentadoras (MTE)`;
    const cssRel = `<style>
      .in-ficha th{width:34%;background:#f1f5fb;color:var(--tae);font-weight:700;border-bottom:1px solid #dbe5f3}
      .in-ficha td{font-weight:600}
      .in-ul{margin:6px 0 10px 0;padding-left:18px}.in-ul li{margin:0 0 6px;line-height:1.45}
      p{line-height:1.5;margin:6px 0}
      .in-eq{color:var(--tae);font-weight:700}
      .in-legev{font-weight:700;color:var(--tae);margin-top:10px}
      .in-vm{color:#b91c1c;font-weight:700}
      .in-st{padding:7px 12px;border-radius:2px 10px 2px 10px;font-weight:800;margin:8px 0}
      .in-st.vd{background:#dcfce7;color:#166534;border-left:5px solid #16a34a}.in-st.vm{background:#fee2e2;color:#991b1b;border-left:5px solid #dc2626}
      .in-grade{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0 14px}
      .in-grade.um{grid-template-columns:1fr}.in-grade.um img{max-height:430px}
      figure.in-ev{margin:0;border:1px solid #d6e0ee;border-radius:6px;background:#f8fafd;padding:8px;break-inside:avoid}
      figure.in-ev img{display:block;width:100%;max-height:330px;object-fit:contain;background:#fff;border-radius:4px}
      figure.in-ev figcaption{font-size:10.5px;line-height:1.4;margin-top:6px;color:#334155}
      figure.in-ev figcaption b{color:var(--tae)}
      .in-frente-fotos{break-inside:auto}.in-frente-fotos .in-legev{break-after:avoid}.in-ref-fotos{font-size:11px;color:#475569}
      .in-semfoto{height:120px;display:flex;align-items:center;justify-content:center;color:#b91c1c;font-weight:700}
      .in-nr td.in-vd{color:#15803d}.in-nr td.in-am{color:#b45309}.in-nr td.in-vm{color:#b91c1c}
      .in-ass{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin:46px 10px 10px}
      .in-ass div{text-align:center;font-size:11px;font-weight:700;color:#334155}.in-ass span{display:block;border-top:1px solid #334155;margin-bottom:6px}
    </style>`;
    const nomeArq = `${insp.codigo ? insp.codigo + '_' : 'inspecao_sst_'}${insp.data}_${String(insp.empresa || '').replace(/[^\w]+/g, '_')}.html`;
    if (P) {
      let html = P.tplDocumento({ titulo, subtitulo, meta: `${insp.codigo ? insp.codigo + ' · ' : ''}Inspeção de ${data} · empresa executante: ${insp.empresa}${d.local ? ' · ' + d.local : ''}`, corpo, css: cssRel, publico: 'cliente' });
      // capa igual à dos demais relatórios para o cliente (Configurações › Logos dos relatórios desta obra); só sem logo do cliente no sistema vale o nome/logo informado nesta tela
      const cp = capa();
      // nome em SVG: o gerador de PDF pinta as marcas da capa como imagem (texto solto no chip some no PDF)
      const nomeChip = t => { const n = String(t).toUpperCase(), w = Math.round(n.length * 15.5 + 12);
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="34" viewBox="0 0 ${w} 34" style="display:block"><text x="6" y="25" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="21" letter-spacing="1" fill="#1f3a68">${esc(n)}</text></svg>`; };
      if (!ST.apoio.obra_logo && (cp.cliente_logo || cp.cliente_nome))
        html = html.replace(/(<div class="tpl-marca" style="text-align:right"><small>Cliente<\/small><span class="tpl-chip">)[\s\S]*?(<\/span><\/div>\s*<\/div>\s*<div class="tpl-titulos">)/,
          (m, a1, a2) => a1 + (cp.cliente_logo ? `<img src="${cp.cliente_logo}" alt="${esc(cp.cliente_nome || 'Cliente')}" style="height:44px;max-width:240px;display:block">` : nomeChip(cp.cliente_nome)) + a2);
      P.reAbrirPrevia(html, nomeArq, titulo);
    } else {
      const w = window.open('', '_blank');
      if (!w) { aviso('Permita as janelas deste site para ver o relatório.', true); return; }
      w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>${cssRel}</head><body style="font-family:Arial,sans-serif;max-width:1000px;margin:20px auto"><h1>${esc(titulo)}</h1><p>${esc((insp.codigo ? insp.codigo + ' · ' : '') + subtitulo)}</p>${corpo}</body></html>`);
      w.document.close();
    }
  }
  function extenso(n) { return ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze'][n] || String(n); }

  iniciar();
})();
