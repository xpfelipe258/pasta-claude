// SESMT › Ocorrências › Equipamentos: lista dos equipamentos da obra com os documentos (sem valores e sem uso),
// checklist de inspeção mensal de cada equipamento (OK / não conforme / não se aplica, observação e fotos)
// e os relatórios: equipamentos e documentos, checklist de um equipamento, checklists do mês e checklist em branco para imprimir.
(function () {
  'use strict';
  const CFG = window.SEQ_CFG || {};
  const API = 'sesmt_equip.php';
  const app = document.getElementById('seqApp');
  const P = (window.parent && window.parent !== window && typeof window.parent.tplDocumento === 'function') ? window.parent : null;
  const ST = { comp: CFG.comp || new Date().toISOString().slice(0, 7), lista: [], cat: {}, pe: false, insp: [], inspPadrao: '', hoje: '', busca: '', aberto: {}, ck: null, sujo: false };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = iso => /^\d{4}-\d{2}-\d{2}/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : (iso || '');
  const dois = n => String(n).padStart(2, '0');
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mesTxt = c => /^\d{4}-\d{2}$/.test(c || '') ? MESES[+c.slice(5) - 1] + ' de ' + c.slice(0, 4) : c;
  const SIT = { apto: ['APTO', 'vd'], nao_apto: ['NÃO APTO', 'vm'], preenchimento: ['EM PREENCHIMENTO', 'am'] };
  const DOC_CHIPS = [['ART', /^ART/], ['Laudo', /LAUDO/], ['Manutenção', /MANUTEN/], ['Rigging', /RIGGING/]];
  function aviso(msg, erro) { if (P && typeof P.toast === 'function') P.toast(msg, !!erro); else alert(msg); }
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
  async function dataUri(url) {
    try {
      const r = await fetch(url, { cache: 'force-cache', credentials: 'same-origin' });
      if (!r.ok) return '';
      const b = await r.blob();
      return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(''); fr.readAsDataURL(b); });
    } catch { return ''; }
  }
  const docSit = d => d.situacao === 'vencido' ? ['vencido há ' + Math.abs(d.dias) + ' dia(s)', 'vm'] : d.situacao === 'a_vencer' ? ['vence em ' + d.dias + ' dia(s)', 'am'] : d.situacao === 'valido' ? ['válido até ' + br(d.validade), 'vd'] : ['sem validade', 'cz'];
  function chips(e) {
    const usados = new Set();
    const out = DOC_CHIPS.map(([rot, re]) => {
      const ds = e.docs.filter(d => re.test((d.tipo || '').toUpperCase()));
      ds.forEach(d => usados.add(d.id));
      if (!ds.length) return `<span class="seq-chip cz" title="${esc(rot)}: não anexado">${esc(rot)}</span>`;
      const c = ds.some(d => d.situacao === 'vencido') ? 'vm' : ds.some(d => d.situacao === 'a_vencer') ? 'am' : 'vd';
      return `<span class="seq-chip ${c}" title="${esc(ds.map(d => d.tipo + ' — ' + docSit(d)[0]).join('\n'))}">${esc(rot)}</span>`;
    });
    const outros = e.docs.filter(d => !usados.has(d.id)).length;
    return out.join('') + (outros ? `<span class="seq-chip cz">+${outros}</span>` : '');
  }

  // ---------------------------------------------------------------- lista
  async function carregar() {
    app.innerHTML = '<div class="nota">Carregando os equipamentos…</div>';
    try {
      const j = await api('lista', { comp: ST.comp });
      ST.lista = j.equipamentos; ST.cat = j.catalogo; ST.pe = !!j.pode_editar; ST.insp = j.inspetores || []; ST.inspPadrao = j.inspetor_padrao || ''; ST.hoje = j.hoje; ST.emp = j.empresa; ST.tiposDoc = j.tipos_doc || [];
      desenharLista();
    } catch (e) { app.innerHTML = `<div class="faixa">${esc(e.message)}</div>`; }
  }
  function docsHtml(e) {
    const lista = e.docs.length ? `<table class="sv-tabela-pequena"><thead><tr><th>Tipo</th><th>Descrição</th><th>Validade</th><th>Arquivo</th><th>Enviado</th><th></th></tr></thead><tbody>
      ${e.docs.map(d => { const [t, c] = docSit(d); return `<tr><td><b>${esc(d.tipo)}</b></td><td>${esc(d.descricao || '—')}</td><td><span class="seq-sel ${c}">${esc(t)}</span></td><td>${esc(d.nome)}</td>
        <td class="nota">${esc([d.por, br(String(d.em || '').slice(0, 10))].filter(Boolean).join(' · ') || '—')}</td>
        <td class="seq-acoes"><a class="btn" href="${API}?acao=doc&id=${d.id}" target="_blank" rel="noopener">Abrir</a> <a class="btn" href="${API}?acao=doc&id=${d.id}&baixar=1">Baixar</a>${ST.pe ? ` <button type="button" class="btn seq-x" data-q="doc-x" data-doc="${d.id}">Excluir</button>` : ''}</td></tr>`; }).join('')}</tbody></table>`
      : '<div class="nota">Nenhum documento anexado a este equipamento.</div>';
    return lista;
  }
  // Inserir documento: botão na linha do equipamento abre esta janela.
  function docDlg() {
    let d = document.getElementById('seqDocDlg');
    if (d) return d;
    d = document.createElement('dialog'); d.id = 'seqDocDlg'; d.className = 'seq-docdlg';
    document.body.appendChild(d);
    d.addEventListener('change', ev => {
      if (ev.target.dataset.df === 'tipo') { const o = d.querySelector('.seq-df-outro'); o.hidden = ev.target.value !== '__outro'; if (!o.hidden) o.querySelector('input').focus(); }
    });
    d.addEventListener('click', ev => {
      const b = ev.target.closest('[data-q]');
      if (ev.target === d || (b && b.dataset.q === 'doc-fechar')) { d.close(); return; }
      if (b && b.dataset.q === 'doc-enviar') enviarDoc(b);
    });
    return d;
  }
  function abrirDocDlg(id) {
    const e = equipDe(id); if (!e) return;
    const d = docDlg();
    d.innerHTML = `<form method="dialog" class="seq-docform" data-eq="${e.id}" onsubmit="return false">
      <div class="seq-docdlg-cab"><b>Inserir documento</b><span class="nota">${esc(e.nome)}${e.tipo ? ' · ' + esc(e.tipo) : ''}</span><button type="button" class="btn" data-q="doc-fechar" aria-label="Fechar">×</button></div>
      <label>Tipo<select data-df="tipo"><option value="">Selecione…</option>${(ST.tiposDoc || []).map(t => `<option>${esc(t)}</option>`).join('')}<option value="__outro">OUTRO (digitar)</option></select></label>
      <label class="seq-df-outro" hidden>Qual documento?<input type="text" data-df="outro" maxlength="60" placeholder="ex.: ATESTADO DE CAPACIDADE"></label>
      <label>Descrição<input type="text" data-df="descricao" maxlength="200" placeholder="opcional"></label>
      <label>Validade<input type="date" data-df="validade"></label>
      <label class="seq-df-arq">Arquivo<input type="file" data-df="arquivo" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.zip,.dwg,.dxf,.txt"></label>
      <div class="nota" style="flex-basis:100%">PDF, imagem, Word, Excel, ZIP, DWG/DXF ou texto, até 15 MB.</div>
      <div class="seq-docdlg-rod"><span class="nota seq-df-st"></span><button type="button" class="btn" data-q="doc-fechar">Cancelar</button><button type="button" class="btn primario" data-q="doc-enviar" data-id="${e.id}">Inserir documento</button></div></form>`;
    d.showModal();
    d.querySelector('[data-df="tipo"]').focus();
  }
  async function enviarDoc(b) {
    const box = b.closest('.seq-docform'), v = k => box.querySelector(`[data-df="${k}"]`);
    let tipo = v('tipo').value;
    if (tipo === '__outro') tipo = v('outro').value.trim().toUpperCase();
    const arq = v('arquivo').files[0], st = box.querySelector('.seq-df-st');
    const erro = m => { st.textContent = m; st.style.color = '#b42318'; };
    if (!tipo) { erro('Escolha o tipo do documento (ART, laudo, plano…).'); v('tipo').focus(); return; }
    if (!arq) { erro('Escolha o arquivo do documento.'); return; }
    if (arq.size > 15 * 1048576) { erro('Arquivo maior que 15 MB.'); return; }
    b.disabled = true; st.style.color = ''; st.textContent = 'Enviando…';
    try {
      await api('doc_enviar', { equip: b.dataset.id, tipo, descricao: v('descricao').value.trim(), validade: v('validade').value, nome: arq.name }, arq, 'application/octet-stream');
      box.closest('dialog').close();
      aviso('Documento inserido: ' + tipo + '.');
      const j = await api('lista', { comp: ST.comp });
      ST.lista = j.equipamentos; ST.aberto[b.dataset.id] = true; desenharLista();
    } catch (e) { erro(e.message); b.disabled = false; }
  }
  function desenharLista() {
    ST.ck = null;
    const b = ST.busca.toLowerCase();
    const L = ST.lista.filter(e => !b || (e.nome + ' ' + e.tipo + ' ' + e.locadora + ' ' + e.responsavel).toLowerCase().includes(b));
    const feitos = ST.lista.filter(e => e.checklist && e.checklist.situacao !== 'preenchimento').length;
    const naoAptos = ST.lista.filter(e => e.checklist && e.checklist.situacao === 'nao_apto').length;
    const venc = ST.lista.reduce((s, e) => s + e.docs.filter(d => d.situacao === 'vencido').length, 0);
    const aVenc = ST.lista.reduce((s, e) => s + e.docs.filter(d => d.situacao === 'a_vencer').length, 0);
    const semDoc = ST.lista.filter(e => !e.docs.length).length;
    const tile = (r, v, s, c) => `<div class="tile" style="--c:${c}"><div class="rot"><span>${r}</span></div><div class="val">${v}</div><div class="sub">${s}</div></div>`;
    app.innerHTML = `<div class="bloco-cab"><div><h2>Equipamentos — documentos e checklist de inspeção</h2>
        <span class="nota">Equipamentos ativos da obra (cadastro de Consumo › Equipamentos), só com os documentos: sem valores e sem uso.${ST.emp ? ' Você vê os equipamentos de que a ' + esc(ST.emp) + ' é responsável.' : ''} Cada equipamento tem um checklist de inspeção por mês, com fotos.</span></div></div>
      <div class="seq-barra"><label>Mês do checklist<input type="month" id="seqComp" value="${esc(ST.comp)}"></label>
        <label>Buscar<input type="search" id="seqBusca" value="${esc(ST.busca)}" placeholder="Equipamento, tipo, locadora…" autocomplete="off"></label>
        <span class="seq-esp"></span>
        <button type="button" class="btn" data-q="rel-docs">Relatório de equipamentos e documentos</button>
        <button type="button" class="btn" data-q="rel-mes">Relatório dos checklists de ${esc(mesTxt(ST.comp))}</button></div>
      <div class="tiles seq-tiles">${tile('Equipamentos', ST.lista.length, 'ativos na obra', '#2563eb')}
        ${tile('Checklists do mês', feitos + ' / ' + ST.lista.length, mesTxt(ST.comp), feitos === ST.lista.length && ST.lista.length ? '#16a34a' : '#d97706')}
        ${tile('Não aptos', naoAptos, 'com item não conforme no mês', naoAptos ? '#dc2626' : '#16a34a')}
        ${tile('Documentos vencidos', venc, aVenc + ' vencem em 30 dias' + (semDoc ? ' · ' + semDoc + ' sem documento' : ''), venc ? '#dc2626' : aVenc ? '#d97706' : '#16a34a')}</div>
      ${L.length ? `<div class="tabela-rolagem"><table class="sv-tabela-pequena seq-tab" data-sem-ferramentas><thead><tr><th>Equipamento</th><th>Empresa responsável</th><th>Situação</th><th>Documentos</th><th>Checklist de ${esc(mesTxt(ST.comp))}</th><th></th></tr></thead><tbody>
        ${L.map(e => {
          const ck = e.checklist, s = ck ? SIT[ck.situacao] || ['—', 'cz'] : null;
          return `<tr><td><b>${esc(e.nome)}</b><div class="nota">${esc([e.tipo, e.locadora].filter(Boolean).join(' · ') || ST.cat[e.categoria].nome)}</div></td>
            <td>${esc(e.responsavel || '—')}</td><td>${esc(e.situacao)}</td>
            <td><div class="seq-chips">${chips(e)}</div>${e.docs.length ? `<button type="button" class="seq-link" data-q="docs" data-id="${e.id}">${ST.aberto[e.id] ? 'Ocultar' : 'Ver'} ${e.docs.length} documento(s)</button>` : '<div class="nota">Nenhum documento anexado</div>'}${ST.pe ? `<div><button type="button" class="btn seq-docbtn" data-q="doc-novo" data-id="${e.id}">+ Inserir documento</button></div>` : ''}</td>
            <td>${ck ? `<span class="seq-sel ${s[1]}">${s[0]}</span><div class="nota">${esc(br(ck.data))}${ck.inspetor ? ' · ' + esc(ck.inspetor) : ''}</div>` : '<span class="seq-sel cz">PENDENTE</span>'}</td>
            <td><div class="seq-acoes">${ck ? `<button type="button" class="btn${ST.pe ? ' primario' : ''}" data-q="abrir" data-ck="${ck.id}">${ST.pe ? 'Abrir checklist' : 'Ver checklist'}</button><button type="button" class="btn" data-q="rel-ck" data-ck="${ck.id}">Relatório</button>`
              : (ST.pe ? `<button type="button" class="btn primario" data-q="novo" data-id="${e.id}">Preencher checklist</button>` : '')}
              <button type="button" class="btn" data-q="branco" data-id="${e.id}" title="Checklist em branco para imprimir e preencher no campo">Checklist em branco</button></div></td></tr>
            ${ST.aberto[e.id] && e.docs.length ? `<tr class="seq-docs"><td colspan="6">${docsHtml(e)}</td></tr>` : ''}`;
        }).join('')}</tbody></table></div>` : `<div class="faixa" style="margin:0">${ST.lista.length ? 'Nenhum equipamento com essa busca.' : 'Nenhum equipamento ativo cadastrado' + (ST.emp ? ' para a sua empresa' : '') + '. O cadastro e os documentos ficam em Consumo › Equipamentos.'}</div>`}
      <p class="nota">Documentos (ART, laudo, plano de manutenção, plano de rigging…): ${ST.pe ? 'insira em “+ Inserir documento”, na linha do equipamento, ou no cadastro, em Consumo › Equipamentos › Editar. É o mesmo cadastro: o que entra num lugar aparece no outro.' : 'consulte e baixe aqui.'}</p>`;
  }

  // ---------------------------------------------------------------- checklist (editor)
  function equipDe(id) { return ST.lista.find(e => e.id === +id); }
  function novoCk(e) {
    return { id: 0, equip_id: e.id, equipamento: e.nome, competencia: ST.comp, data: ST.comp === (ST.hoje || '').slice(0, 7) ? ST.hoje : ST.comp + '-01', inspetor: ST.inspPadrao || '', situacao: 'preenchimento',
      dados: { itens: {}, obs: '', acoes: '', horimetro: '', operador: '' }, categoria: e.categoria, fotos: [] };
  }
  function desenharCk() {
    const ck = ST.ck, e = equipDe(ck.equip_id) || { nome: ck.equipamento, tipo: '', locadora: '', responsavel: '' };
    const itens = (ST.cat[ck.categoria] || ST.cat.geral).itens, pe = ST.pe, ro = pe ? '' : ' disabled';
    const r = ck.dados.itens || (ck.dados.itens = {});
    const nFotos = k => ck.fotos.filter(f => f.item === k).length;
    const btn = (k, v, rot) => `<button type="button" class="seq-st ${v}${(r[k] || {}).st === v ? ' on' : ''}" data-st="${v}" data-k="${k}"${ro}>${rot}</button>`;
    const resp = itens.filter(it => ['ok', 'nc', 'na'].includes((r[it.k] || {}).st)).length;
    app.innerHTML = `<div class="bloco-cab"><div><h2>Checklist de inspeção · ${esc(e.nome)}</h2><span class="nota">${esc(ST.cat[ck.categoria].nome)} · ${esc(mesTxt(ck.competencia))}${ck.atualizado_em ? ' · salvo em ' + esc(br(ck.atualizado_em.slice(0, 10)) + ' ' + ck.atualizado_em.slice(11, 16)) + (ck.atualizado_por ? ' por ' + esc(ck.atualizado_por) : '') : ''}</span></div>
        <button type="button" class="btn" data-q="voltar">&larr; Voltar à lista</button></div>
      <div class="seq-ficha">
        <label>Mês<input type="month" data-a="competencia" value="${esc(ck.competencia)}"${ro}></label>
        <label>Data da inspeção<input type="date" data-a="data" value="${esc(ck.data)}" max="${esc(ST.hoje)}"${ro}></label>
        <label>Inspetor (SESMT)<input data-a="inspetor" list="seqInspLst" value="${esc(ck.inspetor)}" maxlength="160"${ro}></label>
        <label>Operador do equipamento<input data-d="operador" value="${esc(ck.dados.operador || '')}" maxlength="160"${ro}></label>
        <label>Horímetro / km<input data-d="horimetro" value="${esc(ck.dados.horimetro || '')}" maxlength="40"${ro}></label>
        <div class="seq-ficha-inf"><b>${esc(e.responsavel || '—')}</b><span class="nota">empresa responsável${e.locadora ? ' · locadora ' + esc(e.locadora) : ''}</span></div>
      </div>
      <datalist id="seqInspLst">${ST.insp.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <div class="seq-itens-cab"><b>Itens de inspeção</b><span class="nota">${resp} de ${itens.length} respondidos</span>${pe ? '<button type="button" class="btn" data-q="todos-ok">Marcar restantes como OK</button>' : ''}</div>
      <div class="seq-itens">${itens.map((it, i) => { const v = r[it.k] || {};
        return `<div class="seq-item ${v.st || ''}"><div class="seq-item-t"><span class="n">${dois(i + 1)}</span><div><b>${esc(it.t)}</b><span class="nota">${esc(it.nr)}</span></div></div>
          <div class="seq-item-r">${btn(it.k, 'ok', 'OK')}${btn(it.k, 'nc', 'Não conf.')}${btn(it.k, 'na', 'N/A')}
            ${pe ? `<label class="btn seq-cam" title="Foto deste item">📷${nFotos(it.k) ? ' ' + nFotos(it.k) : ''}<input type="file" accept="image/*" multiple hidden data-foto="${it.k}"></label>` : (nFotos(it.k) ? `<span class="nota">📷 ${nFotos(it.k)}</span>` : '')}</div>
          <input class="seq-obs" data-obs="${it.k}" value="${esc(v.obs || '')}" maxlength="600" placeholder="${v.st === 'nc' ? 'O que foi encontrado e o que precisa ser corrigido' : 'Observação (opcional)'}"${ro}></div>`; }).join('')}</div>
      <div class="seq-ficha seq-txt"><label>Observações gerais<textarea data-d="obs" rows="2" maxlength="3000"${ro}>${esc(ck.dados.obs || '')}</textarea></label>
        <label>Ações corretivas / encaminhamentos<textarea data-d="acoes" rows="2" maxlength="3000"${ro}>${esc(ck.dados.acoes || '')}</textarea></label></div>
      <div class="seq-fotos-cab"><b>Registro fotográfico</b>${pe ? `<label class="btn" style="cursor:pointer">📷 Foto geral do equipamento<input type="file" accept="image/*" multiple hidden data-foto="geral"></label>` : ''}<span class="nota" id="seqFotoSt"></span></div>
      ${ck.fotos.length ? `<div class="seq-fotos">${ck.fotos.map(f => { const it = itens.find(x => x.k === f.item);
        return `<div class="seq-foto" data-f="${f.id}"><a href="${API}?acao=ver&id=${f.id}" target="_blank" rel="noopener"><img src="${API}?acao=ver&id=${f.id}" alt="" loading="lazy"></a>
          <span class="nota">${it ? esc(it.t) : 'Foto geral'}</span>
          <input data-fl="legenda" value="${esc(f.legenda || '')}" placeholder="Legenda" maxlength="400"${ro}><input type="time" data-fl="hora" value="${esc(f.hora || '')}"${ro}>
          ${pe ? `<button type="button" class="btn" data-q="foto-x" data-f="${f.id}">Excluir</button>` : ''}</div>`; }).join('')}</div>`
        : `<p class="nota">${ck.id ? 'Nenhuma foto anexada.' : 'Salve o checklist para anexar fotos (o botão de foto salva sozinho).'}</p>`}
      <div class="seq-rodape"><span id="seqSt" class="nota">${ck.id ? '' : 'Ainda não salvo.'}</span>
        ${pe ? '<button type="button" class="btn primario" data-q="salvar">Salvar checklist</button>' : ''}
        ${ck.id ? '<button type="button" class="btn" data-q="rel-ck-atual">Relatório do checklist</button>' : ''}
        <button type="button" class="btn" data-q="branco" data-id="${ck.equip_id}">Checklist em branco</button>
        ${pe && ck.id ? '<button type="button" class="btn" data-q="excluir">Excluir checklist</button>' : ''}</div>`;
  }
  async function salvar(silencioso) {
    const ck = ST.ck;
    const st = document.getElementById('seqSt'); if (st) st.textContent = 'Salvando…';
    try {
      const j = await api('salvar', {}, { id: ck.id, equip_id: ck.equip_id, competencia: ck.competencia, data: ck.data, inspetor: ck.inspetor, dados: ck.dados });
      ST.ck = j.checklist; ST.sujo = false;
      const e = equipDe(ck.equip_id);
      if (e && ST.ck.competencia === ST.comp) e.checklist = { id: ST.ck.id, competencia: ST.ck.competencia, data: ST.ck.data, inspetor: ST.ck.inspetor, situacao: ST.ck.situacao };
      if (!silencioso) aviso('Checklist salvo · ' + (SIT[ST.ck.situacao] || [''])[0] + '.');
      desenharCk();
      return true;
    } catch (e) { aviso(e.message, true); if (st) st.textContent = 'Não salvo: ' + e.message; return false; }
  }
  async function enviarFotos(item, arqs) {
    if (!ST.ck.id && !(await salvar(true))) return;
    let n = 0;
    for (const arq of arqs) {
      try {
        const s = document.getElementById('seqFotoSt'); if (s) s.textContent = `Enviando foto ${n + 1} de ${arqs.length}…`;
        const blob = await reduzir(arq), t = new Date(arq.lastModified || Date.now());
        const j = await api('foto', { id: ST.ck.id, item, hora: dois(t.getHours()) + ':' + dois(t.getMinutes()) }, blob, 'image/jpeg');
        ST.ck.fotos = j.fotos; n++;
      } catch (e) { aviso(`${arq.name}: ${e.message}`, true); }
    }
    if (n) aviso(n + (n > 1 ? ' fotos anexadas.' : ' foto anexada.'));
    desenharCk();
  }

  // ---------------------------------------------------------------- relatórios
  const CSS_REL = `<style>
    .eq-sel{display:inline-block;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:800;white-space:nowrap}
    .eq-sel.vd{background:#dcfce7;color:#166534}.eq-sel.vm{background:#fee2e2;color:#991b1b}.eq-sel.am{background:#fef3c7;color:#92400e}.eq-sel.cz{background:#eef1f5;color:#475467}
    .eq-ficha{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 18px;background:#f4f6fa;border:1px solid #dde3ec;border-radius:6px;padding:10px 14px;margin:6px 0 12px}
    .eq-ficha small{display:block;font-size:9.5px;font-weight:700;color:#5b6573;text-transform:uppercase;letter-spacing:.04em}.eq-ficha b{font-size:12px}
    .eq-itens td.res{text-align:center;white-space:nowrap}.eq-itens td.n{text-align:center;width:28px}
    .eq-box{display:inline-block;width:12px;height:12px;border:1.5px solid #344054;margin:0 3px -2px 8px}
    .eq-linha{border-bottom:1px solid #98a2b3;height:22px}
    .eq-grade{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 0 14px}
    figure.eq-ev{margin:0;border:1px solid #d6e0ee;border-radius:6px;background:#f8fafd;padding:8px;break-inside:avoid}
    figure.eq-ev img{display:block;width:100%;max-height:300px;object-fit:contain;background:#fff;border-radius:4px}
    figure.eq-ev figcaption{font-size:10.5px;line-height:1.4;margin-top:6px;color:#334155}
    .eq-fotovazia{height:150px;border:1.5px dashed #98a2b3;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#98a2b3;font-size:11px}
    .eq-ass{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin:40px 10px 10px}
    .eq-ass div{text-align:center;font-size:11px;font-weight:700;color:#334155}.eq-ass span{display:block;border-top:1px solid #334155;margin-bottom:6px}
    .eq-bloco{break-inside:avoid}
  </style>`;
  function abrirDoc(titulo, subtitulo, meta, corpo, nomeArq) {
    if (!P) { aviso('Abra esta tela dentro do sistema para gerar o relatório.', true); return; }
    P.reAbrirPrevia(P.tplDocumento({ titulo, subtitulo, meta, corpo, css: CSS_REL }), nomeArq, titulo);
  }
  async function ckCorpo(ck, comFotos = true) {
    const e = equipDe(ck.equip_id) || { nome: ck.equipamento };
    const itens = (ST.cat[ck.categoria] || ST.cat.geral).itens, r = (ck.dados || {}).itens || {};
    const s = SIT[ck.situacao] || ['—', 'cz'];
    const res = v => v === 'ok' ? '<span class="eq-sel vd">OK</span>' : v === 'nc' ? '<span class="eq-sel vm">NÃO CONFORME</span>' : v === 'na' ? '<span class="eq-sel cz">N/A</span>' : '<span class="eq-sel am">SEM RESPOSTA</span>';
    let fotos = '';
    if (comFotos && ck.fotos && ck.fotos.length) {
      const fs = [];
      for (const [i, f] of ck.fotos.entries()) {
        const it = itens.find(x => x.k === f.item), src = await dataUri(`${API}?acao=ver&id=${f.id}`);
        fs.push(`<figure class="eq-ev">${src ? `<img src="${src}" alt="">` : '<div class="eq-fotovazia">foto não carregou</div>'}<figcaption><b>Foto ${dois(i + 1)}${f.hora ? ' · ' + esc(f.hora) : ''}</b> — ${esc(it ? it.t : 'Foto geral do equipamento')}${f.legenda ? '. ' + esc(f.legenda) : ''}</figcaption></figure>`);
      }
      fotos = `<h3>Registro fotográfico</h3><div class="eq-grade">${fs.join('')}</div>`;
    }
    const nc = itens.filter(it => (r[it.k] || {}).st === 'nc');
    return `<div class="eq-bloco"><h2>${esc(e.nome)} — checklist de ${esc(mesTxt(ck.competencia))}</h2>
      <div class="eq-ficha"><div><small>Equipamento</small><b>${esc(e.nome)}</b></div><div><small>Tipo</small><b>${esc(e.tipo || ST.cat[ck.categoria].nome)}</b></div><div><small>Locadora</small><b>${esc(e.locadora || '—')}</b></div>
        <div><small>Empresa responsável</small><b>${esc(e.responsavel || '—')}</b></div><div><small>Data da inspeção</small><b>${esc(br(ck.data))}</b></div><div><small>Inspetor</small><b>${esc(ck.inspetor || '—')}</b></div>
        <div><small>Operador</small><b>${esc(ck.dados.operador || '—')}</b></div><div><small>Horímetro / km</small><b>${esc(ck.dados.horimetro || '—')}</b></div><div><small>Resultado</small><b><span class="eq-sel ${s[1]}">${s[0]}</span></b></div></div></div>
      <table class="eq-itens"><thead><tr><th class="n">#</th><th>Item de inspeção</th><th>NR</th><th>Resultado</th><th>Observação</th></tr></thead><tbody>
      ${itens.map((it, i) => `<tr><td class="n">${dois(i + 1)}</td><td>${esc(it.t)}</td><td>${esc(it.nr)}</td><td class="res">${res((r[it.k] || {}).st)}</td><td>${esc((r[it.k] || {}).obs || '')}</td></tr>`).join('')}</tbody></table>
      ${nc.length ? `<p><b>Itens não conformes (${nc.length}):</b> ${esc(nc.map(it => it.t).join('; '))}. O equipamento só volta a operar depois da correção.</p>` : ''}
      ${ck.dados.obs ? `<p><b>Observações:</b> ${esc(ck.dados.obs)}</p>` : ''}${ck.dados.acoes ? `<p><b>Ações corretivas:</b> ${esc(ck.dados.acoes)}</p>` : ''}
      ${fotos}
      <div class="eq-ass"><div><span></span>${esc(ck.inspetor || 'Inspetor (SESMT)')}<br>Inspetor de segurança</div><div><span></span>${esc(ck.dados.operador || 'Operador / responsável')}<br>Responsável pelo equipamento</div></div>`;
  }
  async function relChecklist(id, botao) {
    const t = botao && botao.textContent; if (botao) { botao.disabled = true; botao.textContent = 'Montando…'; }
    try {
      const ck = ST.ck && ST.ck.id === +id ? ST.ck : (await api('abrir', { id })).checklist;
      const e = equipDe(ck.equip_id) || { nome: ck.equipamento };
      abrirDoc('Checklist de inspeção de equipamento', `${e.nome} · ${mesTxt(ck.competencia)}`, `Inspeção de ${br(ck.data)}${ck.inspetor ? ' · ' + ck.inspetor : ''}`, await ckCorpo(ck),
        `checklist_${String(e.nome).replace(/[^\w]+/g, '_')}_${ck.competencia}.pdf`);
    } catch (e) { aviso(e.message, true); } finally { if (botao) { botao.disabled = false; botao.textContent = t; } }
  }
  async function relMes(botao) {
    const t = botao && botao.textContent; if (botao) { botao.disabled = true; botao.textContent = 'Montando…'; }
    try {
      const { checklists } = await api('mes', { comp: ST.comp });
      const resumo = `<h2>Resumo de ${esc(mesTxt(ST.comp))}</h2><table><thead><tr><th>Equipamento</th><th>Empresa responsável</th><th>Data</th><th>Inspetor</th><th>Não conformes</th><th>Resultado</th></tr></thead><tbody>
        ${ST.lista.map(e => { const ck = checklists.find(c => c.equip_id === e.id); const itens = (ST.cat[e.categoria] || ST.cat.geral).itens;
          const nc = ck ? itens.filter(it => ((ck.dados.itens || {})[it.k] || {}).st === 'nc').length : 0; const s = ck ? SIT[ck.situacao] : ['PENDENTE', 'cz'];
          return `<tr><td><b>${esc(e.nome)}</b></td><td>${esc(e.responsavel || '—')}</td><td>${ck ? esc(br(ck.data)) : '—'}</td><td>${ck ? esc(ck.inspetor || '—') : '—'}</td><td>${ck ? nc : '—'}</td><td><span class="eq-sel ${s[1]}">${s[0]}</span></td></tr>`; }).join('')}</tbody></table>`;
      const partes = [];
      for (const ck of checklists) partes.push(await ckCorpo(ck));
      abrirDoc('Checklists de inspeção de equipamentos', mesTxt(ST.comp), `${checklists.length} de ${ST.lista.length} equipamento(s) inspecionado(s)`, resumo + partes.join(''), `checklists_equipamentos_${ST.comp}.pdf`);
    } catch (e) { aviso(e.message, true); } finally { if (botao) { botao.disabled = false; botao.textContent = t; } }
  }
  function relDocs() {
    const venc = ST.lista.reduce((s, e) => s + e.docs.filter(d => d.situacao === 'vencido').length, 0);
    const corpo = `<h2>Equipamentos e documentos</h2>
      <p>${ST.lista.length} equipamento(s) ativo(s) na obra · ${venc} documento(s) vencido(s) · checklist de ${esc(mesTxt(ST.comp))}: ${ST.lista.filter(e => e.checklist).length} feito(s).</p>
      <table><thead><tr><th>Equipamento</th><th>Tipo / locadora</th><th>Empresa responsável</th><th>Situação</th><th>Documentos</th><th>Checklist de ${esc(mesTxt(ST.comp))}</th></tr></thead><tbody>
      ${ST.lista.map(e => { const ck = e.checklist, s = ck ? SIT[ck.situacao] : ['PENDENTE', 'cz'];
        return `<tr><td><b>${esc(e.nome)}</b></td><td>${esc([e.tipo, e.locadora].filter(Boolean).join(' · ') || '—')}</td><td>${esc(e.responsavel || '—')}</td><td>${esc(e.situacao)}</td>
          <td>${e.docs.length ? e.docs.map(d => { const [t, c] = docSit(d); return `${esc(d.tipo)} <span class="eq-sel ${c}">${esc(t)}</span>`; }).join('<br>') : '<span class="eq-sel vm">NENHUM DOCUMENTO</span>'}</td>
          <td><span class="eq-sel ${s[1]}">${s[0]}</span>${ck ? ' ' + esc(br(ck.data)) : ''}</td></tr>`; }).join('')}</tbody></table>
      <p class="nota">Sem valores e sem uso dos equipamentos (ficam em Consumo › Equipamentos). Documentos anexados no cadastro do equipamento.</p>`;
    abrirDoc('Equipamentos e documentos', 'Segurança do trabalho · documentos e inspeção mensal', `Posição em ${br(ST.hoje)}`, corpo, `equipamentos_documentos_${ST.hoje}.pdf`);
  }
  function relBranco(id) {
    const e = equipDe(id); if (!e) return;
    const itens = (ST.cat[e.categoria] || ST.cat.geral).itens;
    const corpo = `<div class="eq-bloco"><h2>${esc(e.nome)} — checklist de inspeção mensal</h2>
      <div class="eq-ficha"><div><small>Equipamento</small><b>${esc(e.nome)}</b></div><div><small>Tipo</small><b>${esc(e.tipo || ST.cat[e.categoria].nome)}</b></div><div><small>Locadora</small><b>${esc(e.locadora || '—')}</b></div>
        <div><small>Empresa responsável</small><b>${esc(e.responsavel || '—')}</b></div><div><small>Mês</small><b>${esc(mesTxt(ST.comp))}</b></div><div><small>Data da inspeção</small><b>____/____/________</b></div>
        <div><small>Inspetor</small><b>______________________</b></div><div><small>Operador</small><b>______________________</b></div><div><small>Horímetro / km</small><b>____________</b></div></div></div>
      <table class="eq-itens"><thead><tr><th class="n">#</th><th>Item de inspeção</th><th>NR</th><th>Resultado</th><th style="width:30%">Observação</th></tr></thead><tbody>
      ${itens.map((it, i) => `<tr><td class="n">${dois(i + 1)}</td><td>${esc(it.t)}</td><td>${esc(it.nr)}</td><td class="res"><span class="eq-box"></span>OK<span class="eq-box"></span>NC<span class="eq-box"></span>N/A</td><td></td></tr>`).join('')}</tbody></table>
      <h3>Observações e ações corretivas</h3>${'<div class="eq-linha"></div>'.repeat(5)}
      <h3>Registro fotográfico</h3><p class="nota">Tire as fotos no campo e anexe no sistema (SESMT › Ocorrências › Equipamentos › checklist do mês).</p>
      <div class="eq-grade"><div class="eq-fotovazia">Foto 01</div><div class="eq-fotovazia">Foto 02</div></div>
      <div class="eq-ass"><div><span></span>Inspetor de segurança</div><div><span></span>Responsável pelo equipamento</div></div>`;
    abrirDoc('Checklist de inspeção de equipamento', `${e.nome} · ${mesTxt(ST.comp)} · para preencher`, 'Marque OK, NC (não conforme) ou N/A em cada item', corpo, `checklist_em_branco_${String(e.nome).replace(/[^\w]+/g, '_')}_${ST.comp}.pdf`);
  }

  // ---------------------------------------------------------------- eventos
  app.addEventListener('input', ev => {
    const el = ev.target;
    if (el.id === 'seqBusca') { ST.busca = el.value; const pos = el.selectionStart; desenharLista(); const n = document.getElementById('seqBusca'); n.focus(); n.setSelectionRange(pos, pos); return; }
    const ck = ST.ck; if (!ck) return;
    if (el.dataset.a) { ck[el.dataset.a] = el.value; ST.sujo = true; }
    if (el.dataset.d) { ck.dados[el.dataset.d] = el.value; ST.sujo = true; }
    if (el.dataset.obs) { (ck.dados.itens[el.dataset.obs] = ck.dados.itens[el.dataset.obs] || {}).obs = el.value; ST.sujo = true; }
  });
  app.addEventListener('change', async ev => {
    const el = ev.target;
    if (el.id === 'seqComp' && /^\d{4}-\d{2}$/.test(el.value)) { ST.comp = el.value; carregar(); return; }
    if (el.matches('input[data-foto]')) { const a = [...el.files]; el.value = ''; if (a.length) enviarFotos(el.dataset.foto, a); return; }
    const card = el.closest('.seq-foto[data-f]');
    if (card && el.dataset.fl) {
      const c = {}; card.querySelectorAll('[data-fl]').forEach(x => { c[x.dataset.fl] = x.value; });
      try { const j = await api('foto_editar', { foto: card.dataset.f }, c); ST.ck.fotos = j.fotos; } catch (e) { aviso(e.message, true); }
    }
  });
  app.addEventListener('click', async ev => {
    const st = ev.target.closest('button[data-st]');
    if (st && ST.ck) {
      const it = ST.ck.dados.itens[st.dataset.k] = ST.ck.dados.itens[st.dataset.k] || {};
      it.st = it.st === st.dataset.st ? '' : st.dataset.st; ST.sujo = true; desenharCk(); return;
    }
    const b = ev.target.closest('[data-q]');
    if (!b) return;
    const q = b.dataset.q;
    if (q === 'docs') { ST.aberto[b.dataset.id] = !ST.aberto[b.dataset.id]; desenharLista(); return; }
    if (q === 'doc-novo') { abrirDocDlg(b.dataset.id); return; }
    if (q === 'doc-x') {
      if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar exclusão'; return; }
      try { await api('doc_excluir', { id: b.dataset.doc }, {}); aviso('Documento excluído.'); const j = await api('lista', { comp: ST.comp }); ST.lista = j.equipamentos; desenharLista(); } catch (e) { aviso(e.message, true); } return;
    }
    if (q === 'novo') { const e = equipDe(b.dataset.id); if (e) { ST.ck = novoCk(e); ST.sujo = true; desenharCk(); window.scrollTo(0, 0); } return; }
    if (q === 'abrir') { try { ST.ck = (await api('abrir', { id: b.dataset.ck })).checklist; ST.sujo = false; desenharCk(); window.scrollTo(0, 0); } catch (e) { aviso(e.message, true); } return; }
    if (q === 'voltar') { if (ST.sujo && ST.pe && !confirm('Sair sem salvar as alterações do checklist?')) return; carregar(); return; }
    if (q === 'salvar') { salvar(); return; }
    if (q === 'todos-ok') { (ST.cat[ST.ck.categoria] || ST.cat.geral).itens.forEach(it => { const v = ST.ck.dados.itens[it.k] = ST.ck.dados.itens[it.k] || {}; if (!v.st) v.st = 'ok'; }); ST.sujo = true; desenharCk(); return; }
    if (q === 'excluir') {
      if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar: excluir o checklist e as fotos'; return; }
      try { await api('excluir', { id: ST.ck.id }, {}); aviso('Checklist excluído.'); carregar(); } catch (e) { aviso(e.message, true); } return;
    }
    if (q === 'foto-x') {
      if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar'; return; }
      try { const j = await api('foto_excluir', { foto: b.dataset.f }, {}); ST.ck.fotos = j.fotos; desenharCk(); } catch (e) { aviso(e.message, true); } return;
    }
    if (q === 'rel-docs') { relDocs(); return; }
    if (q === 'rel-mes') { relMes(b); return; }
    if (q === 'rel-ck') { relChecklist(b.dataset.ck, b); return; }
    if (q === 'rel-ck-atual') { if (ST.sujo && ST.pe && !(await salvar(true))) return; relChecklist(ST.ck.id, b); return; }
    if (q === 'branco') { relBranco(b.dataset.id); return; }
  });
  carregar();
})();
