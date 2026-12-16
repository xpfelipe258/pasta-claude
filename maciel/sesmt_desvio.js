// SESMT › Ocorrências › Desvios e incidentes:
//  • editor das "Medidas adotadas" (data, título e descrição) dentro do formulário do desvio;
//  • fotos do desvio (anexar, legenda, data, hora, etapa) e as fotos da inspeção de frentes que gerou o desvio;
//  • "Relatório" na linha da lista e no formulário: Relatório de desvio de segurança no modelo da Rótula
//    (cabeçalho, ficha, 01 Registro da ocorrência, 02 Medidas adotadas, 03 Acompanhamento, assinaturas e anexo fotográfico),
//    paginado em folhas A4 e baixado em PDF.
(function () {
  'use strict';
  const CFG = window.SDV_CFG || {};
  const API = 'sesmt_desvio.php';
  const P = (window.parent && window.parent !== window && typeof window.parent.reAbrirPrevia === 'function') ? window.parent : null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = iso => /^\d{4}-\d{2}-\d{2}/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : (iso || '');
  const dois = n => String(n).padStart(2, '0');
  const horaTxt = h => /^\d{2}:\d{2}/.test(h || '') ? h.slice(0, 2) + 'h' + h.slice(3, 5) : '';
  function aviso(msg, erro) {
    if (P && typeof P.toast === 'function') { P.toast(msg, !!erro); return; }
    alert(msg);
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

  // ---------------------------------------------------------------- medidas adotadas (formulário)
  const txMed = document.querySelector('textarea[data-sdv-medidas]');
  const boxMed = document.getElementById('sdvMedidas');
  if (txMed && boxMed) {
    let med = [];
    try { med = JSON.parse(txMed.value || '[]') || []; } catch { med = []; }
    if (!Array.isArray(med)) med = [];
    const ro = !CFG.pode_editar;
    const grava = () => { txMed.value = JSON.stringify(med.filter(m => (m.titulo || '').trim() || (m.descricao || '').trim())); };
    const desenha = () => {
      boxMed.innerHTML = (med.length ? med.map((m, i) => `<div class="sdv-med" data-i="${i}">
          <label>Data<input type="date" data-k="data" value="${esc(m.data || '')}"${ro ? ' disabled' : ''}></label>
          <label class="t">Título<input data-k="titulo" maxlength="160" value="${esc(m.titulo || '')}" placeholder="ex.: Paralisação imediata"${ro ? ' disabled' : ''}></label>
          ${ro ? '' : `<button type="button" class="btn sdv-med-x" data-sdv-med-x="${i}" title="Tirar esta medida" aria-label="Tirar esta medida">×</button>`}
          <label class="d">Descrição<textarea data-k="descricao" rows="2" maxlength="2000" placeholder="O que foi feito"${ro ? ' disabled' : ''}>${esc(m.descricao || '')}</textarea></label>
        </div>`).join('') : '<p class="nota">Nenhuma medida registrada. No relatório, sem medidas, aparecem as "Ações a serem realizadas".</p>')
        + (ro ? '' : '<button type="button" class="btn" data-sdv-med-add>+ Adicionar medida</button>');
    };
    boxMed.addEventListener('input', ev => {
      const el = ev.target, linha = el.closest('.sdv-med');
      if (!linha || !el.dataset.k) return;
      med[+linha.dataset.i][el.dataset.k] = el.value; grava();
    });
    boxMed.addEventListener('click', ev => {
      if (ev.target.closest('[data-sdv-med-add]')) {
        const ult = med[med.length - 1];
        const data = (ult && ult.data) || (document.getElementById('f_data') || {}).value || CFG.hoje || '';
        med.push({ data, titulo: '', descricao: '' }); desenha(); grava();
        const ins = boxMed.querySelectorAll('input[data-k="titulo"]'); if (ins.length) ins[ins.length - 1].focus();
      }
      const x = ev.target.closest('[data-sdv-med-x]');
      if (x) { med.splice(+x.dataset.sdvMedX, 1); desenha(); grava(); }
    });
    desenha();
  }

  // ---------------------------------------------------------------- fotos do desvio (formulário)
  const boxFotos = document.getElementById('sdvFotos');
  const FT = { fotos: [], insp: null, pe: false };
  async function fotosCarregar() {
    if (!boxFotos) return;
    try { const j = await api('fotos', { id: boxFotos.dataset.id }); FT.fotos = j.fotos || []; FT.insp = j.inspecao; FT.pe = !!j.pode_editar; fotosDesenhar(); }
    catch (e) { boxFotos.querySelector('.sdv-fotos-corpo').innerHTML = `<p class="nota">${esc(e.message)}</p>`; }
  }
  function fotosDesenhar() {
    const corpo = boxFotos.querySelector('.sdv-fotos-corpo'), id = boxFotos.dataset.id;
    const ins = FT.insp;
    corpo.innerHTML = `${FT.pe ? `<label class="btn primario" style="cursor:pointer">📷 Anexar fotos<input type="file" accept="image/*" multiple hidden data-sdv-foto></label> <span class="nota" id="sdvFotoSt"></span>` : ''}
      ${FT.fotos.length ? `<div class="sdv-fotos">${FT.fotos.map(f => `<div class="sdv-foto" data-f="${f.id}">
          <a href="${API}?acao=ver&id=${f.id}" target="_blank" rel="noopener"><img src="${API}?acao=ver&id=${f.id}" alt="" loading="lazy"></a>
          <label>Legenda<input data-c="legenda" maxlength="400" value="${esc(f.legenda || '')}" placeholder="O que a foto mostra"${FT.pe ? '' : ' disabled'}></label>
          <div class="sdv-foto-lin"><label>Data<input type="date" data-c="data" value="${esc(f.data || '')}"${FT.pe ? '' : ' disabled'}></label><label>Hora<input type="time" data-c="hora" value="${esc(f.hora || '')}"${FT.pe ? '' : ' disabled'}></label></div>
          <label>Etapa (título do grupo no anexo)<input data-c="grupo" maxlength="120" value="${esc(f.grupo || '')}" placeholder="ex.: Reorientação em campo"${FT.pe ? '' : ' disabled'}></label>
          ${FT.pe ? `<button type="button" class="btn sdv-foto-x" data-sdv-foto-x="${f.id}">Excluir foto</button>` : ''}
        </div>`).join('')}</div>` : '<p class="nota">Nenhuma foto anexada a este desvio.</p>'}
      ${ins ? `<h4 class="sdv-insp-tit">Fotos da inspeção de frentes ${esc(ins.codigo)} (${esc(br(ins.data))})${ins.item ? ' · ' + esc(ins.item) : ''}</h4>
        ${ins.fotos.length ? `<p class="nota">Entram sozinhas no anexo fotográfico do relatório. Para mudar a legenda, edite a inspeção.</p><div class="sdv-fotos">${ins.fotos.map(f => `<div class="sdv-foto insp">
          <a href="${API}?acao=ver_insp&desvio=${id}&id=${f.id}" target="_blank" rel="noopener"><img src="${API}?acao=ver_insp&desvio=${id}&id=${f.id}" alt="" loading="lazy"></a>
          <span class="nota">${f.tipo === 'depois' ? 'Correção (depois)' : 'Registro (antes)'}${f.hora ? ' · ' + esc(f.hora) : ''}</span>${f.legenda ? `<span>${esc(f.legenda)}</span>` : ''}</div>`).join('')}</div>`
          : '<p class="nota">A inspeção não tem foto deste item.</p>'}` : ''}`;
  }
  if (boxFotos) {
    boxFotos.addEventListener('change', async ev => {
      const el = ev.target;
      if (el.matches('input[data-sdv-foto]')) {
        const arqs = [...el.files]; el.value = '';
        const st = document.getElementById('sdvFotoSt');
        let n = 0;
        for (const arq of arqs) {
          try {
            if (st) st.textContent = `Enviando foto ${n + 1} de ${arqs.length}…`;
            const blob = await reduzir(arq);
            const t = new Date(arq.lastModified || Date.now());
            const j = await api('foto', { id: boxFotos.dataset.id, hora: dois(t.getHours()) + ':' + dois(t.getMinutes()),
              data: t.getFullYear() + '-' + dois(t.getMonth() + 1) + '-' + dois(t.getDate()) }, blob, 'image/jpeg');
            FT.fotos = j.fotos; n++;
          } catch (e) { aviso(`${arq.name}: ${e.message}`, true); }
        }
        if (n) aviso(n + (n > 1 ? ' fotos anexadas.' : ' foto anexada.'));
        fotosDesenhar();
        return;
      }
      const card = el.closest('.sdv-foto[data-f]');
      if (card && el.dataset.c) {
        const c = {}; card.querySelectorAll('[data-c]').forEach(x => { c[x.dataset.c] = x.value; });
        try { const j = await api('foto_editar', { foto: card.dataset.f }, c); FT.fotos = j.fotos; } catch (e) { aviso(e.message, true); }
      }
    });
    boxFotos.addEventListener('click', async ev => {
      const x = ev.target.closest('[data-sdv-foto-x]');
      if (!x) return;
      if (x.dataset.conf !== '1') { x.dataset.conf = '1'; x.textContent = 'Confirmar exclusão'; return; }
      try { const j = await api('foto_excluir', { foto: x.dataset.sdvFotoX }, {}); FT.fotos = j.fotos; fotosDesenhar(); aviso('Foto excluída.'); } catch (e) { aviso(e.message, true); }
    });
    fotosCarregar();
  }

  // ---------------------------------------------------------------- relatório de desvio de segurança
  const CSS = `<style>
  @page{size:A4 portrait;margin:0}
  *{box-sizing:border-box}html,body{margin:0;padding:0;background:#e9edf2;font-family:Arial,Helvetica,sans-serif;color:#2b3340;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .folhas{padding:16px 0;display:flex;flex-direction:column;align-items:center;gap:16px}
  .pg{width:794px;height:1123px;background:#fff;position:relative;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 2px 10px rgba(0,0,0,.18)}
  .pg-linha{height:8px;background:#c8282d;flex:none}
  .pg-cab{display:flex;justify-content:space-between;align-items:center;padding:20px 56px 14px 44px;height:106px;flex:none}
  .pg-logo{width:176px;height:66px;display:flex;align-items:center;justify-content:center;border:1px solid #e3e6eb;background:#fff}
  .pg-logo img{max-width:160px;max-height:54px}
  .pg-emp{width:320px;font-size:13px;color:#5b6573;line-height:1.7}.pg-emp b{display:block;color:#16325c;font-size:13.5px;letter-spacing:.02em}
  .pg-banda{background:#12305a;color:#fff;height:72px;display:flex;align-items:center;padding-left:56px;position:relative;flex:none}
  .pg-banda:before{content:'';position:absolute;left:0;top:0;bottom:0;width:17px;background:#c8282d}
  .pg-banda h1{margin:0;font-size:26px;font-weight:700}
  .pg-corpo{flex:1;padding:22px 55px 0 55px;display:flex;flex-direction:column;overflow:hidden}
  .pg-rod{height:41px;display:flex;align-items:center;background:#12305a;color:#fff;font-size:12px;flex:none}
  .pg-rod .a{background:#c8282d;height:100%;width:244px;display:flex;align-items:center;padding-left:56px;font-weight:700;letter-spacing:.03em}
  .pg-rod .b{flex:1;padding-left:24px}.pg-rod .c{padding-right:44px;font-weight:700}
  h2.tit{margin:0 0 14px;font-size:21px;color:#16325c}
  .ficha{background:#eef1f5;display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;padding:12px 16px 10px;margin-bottom:24px}
  .ficha small{display:block;font-size:10px;font-weight:700;color:#3d4757;letter-spacing:.04em;text-transform:uppercase;margin-bottom:3px}
  .ficha b{font-size:13px;color:#2b3340}.ficha b.verm{color:#c8282d}
  .sec{background:#12305a;color:#fff;height:31px;display:flex;align-items:center;padding-left:20px;font-weight:700;font-size:14px;position:relative;margin:4px 0 14px}
  .sec:before{content:'';position:absolute;left:0;top:0;bottom:0;width:7px;background:#c8282d}.sec span{margin-right:14px}
  .txt{font-size:13.5px;line-height:1.62;margin:0 6px 22px;white-space:pre-line}
  .med{display:grid;grid-template-columns:128px 1fr;margin:0 6px 20px;font-size:13.5px}
  .med .d{color:#c8282d;font-weight:700;padding-top:1px}.med b{display:block;color:#16325c;margin-bottom:4px}.med p{margin:0;line-height:1.55;white-space:pre-line}
  .ass{display:grid;grid-template-columns:1fr 1fr;gap:80px;padding:0 14px 26px;margin-top:auto;text-align:center;font-size:13px}
  .ass div{border-top:1px solid #16325c;padding-top:12px}.ass b{display:block;color:#16325c;margin-bottom:6px}
  .grp{background:#12305a;color:#fff;height:35px;display:flex;align-items:center;padding-left:20px;font-weight:700;font-size:14px;position:relative;margin:8px 0 18px}
  .grp:before{content:'';position:absolute;left:0;top:0;bottom:0;width:7px;background:#c8282d}
  .fotos{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:22px}
  .fotos.um{grid-template-columns:1fr;justify-items:center}
  .foto img{width:100%;height:262px;object-fit:cover;display:block;background:#f1f3f6}
  .fotos.um .foto{width:500px}.fotos.um .foto img{height:375px}
  .foto .leg{font-size:12.5px;margin-top:9px;line-height:1.6}.foto .leg b{color:#16325c;margin-right:6px}
  .fotos.um .foto .leg{display:flex;gap:18px}
  .vazio{color:#8a94a3;font-size:13px;margin:0 6px 20px}
  @media print{html,body{background:#fff}.folhas{padding:0;gap:0}.pg{box-shadow:none;page-break-after:always}}
  </style>`;

  async function logoDataUri() {
    try {
      const em = P && typeof P.tplEmissor === 'function' ? P.tplEmissor('') : null;
      const tmp = document.createElement('div'); tmp.innerHTML = em ? em.marca : '';
      const img = tmp.querySelector('img'); if (img) return { src: img.getAttribute('src'), nome: em.nome };
      const sv = tmp.querySelector('svg');
      if (!sv) return { src: '', nome: em ? em.nome : '' };
      sv.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const vb = (sv.getAttribute('viewBox') || '0 0 250 64').split(/\s+/).map(Number);
      const im = new Image();
      await new Promise((ok, er) => { im.onload = ok; im.onerror = er; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(sv)); });
      const c = document.createElement('canvas'); c.width = vb[2] * 3; c.height = vb[3] * 3;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      return { src: c.toDataURL('image/png'), nome: em.nome };
    } catch { return { src: '', nome: '' }; }
  }
  async function dataUri(url) {
    try {
      const r = await fetch(url, { cache: 'force-cache', credentials: 'same-origin' });
      if (!r.ok) return '';
      const b = await r.blob();
      return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(''); fr.readAsDataURL(b); });
    } catch { return ''; }
  }

  // Monta as folhas: cada bloco vai para a folha atual; se não couber, começa uma folha nova (mesmo cabeçalho e rodapé).
  async function montarFolhas(dv, logo, fotos) {
    const ob = dv.obra || {};
    const obraCurta = (ob.codigo || ob.nome || 'OBRA').toUpperCase();
    const obraRot = /^OBRA\b/i.test(obraCurta) ? obraCurta : 'OBRA ' + obraCurta;
    const empNome = logo.nome === 'RÓTULA' ? 'RÓTULA METALÚRGICA LTDA.' : (logo.nome || '');
    const ref = (dv.referencia || '').split('|')[0].trim() || ('Desvio nº ' + dv.id);
    const cab = `<div class="pg-linha"></div><div class="pg-cab"><div class="pg-logo">${logo.src ? `<img src="${logo.src}" alt="">` : ''}</div>
      <div class="pg-emp"><b>${esc(empNome)}</b>Segurança e Saúde no Trabalho&nbsp; | &nbsp;${esc(ob.codigo || ob.nome || '')}</div></div>`;
    const rod = (n, t) => `<div class="pg-rod"><div class="a">${esc(obraRot)}&nbsp;&nbsp;/&nbsp;&nbsp;SST</div><div class="b">${esc(ref)}&nbsp;&nbsp;&nbsp; | &nbsp;&nbsp;&nbsp;Emissão em ${esc(br(dv.emissao))}</div><div class="c">${n} / ${t}</div></div>`;
    const titulo = dv.titulo || (dv.descricao || '').split(/[.\n]/)[0].slice(0, 90) || (dv.ocorrencia || 'Desvio');
    const grav = dv.gravidade || '—';
    const ocorr = br(dv.data) + (dv.hora ? ' às ' + horaTxt(dv.hora) : '');
    const blocosTxt = [];
    blocosTxt.push(`<h2 class="tit">${esc(titulo)}</h2><div class="ficha">
      <div><small>Obra</small><b>${esc([ob.nome, ob.cidade].filter(Boolean).join('  |  ') || '—')}</b></div>
      <div><small>Fiscalização</small><b>${esc(dv.fiscalizacao || '—')}</b></div>
      <div><small>Empresa executante</small><b>${esc([dv.empresa, dv.atividade].filter(Boolean).join('  |  ') || '—')}</b></div>
      <div><small>Ocorrência</small><b>${esc(ocorr || '—')}</b></div>
      <div><small>Referência</small><b>${esc(dv.referencia || '—')}</b></div>
      <div><small>Gravidade</small><b class="${/alta|cr[ií]tica/i.test(grav) ? 'verm' : ''}">${esc(grav)}</b></div></div>`);
    let n = 1;
    const sec = t => `<div class="sec"><span>${dois(n++)}</span>${esc(t)}</div>`;
    const colab = dv.colaborador ? `Colaborador envolvido: ${dv.colaborador.nome}${dv.colaborador.funcao ? ' (' + dv.colaborador.funcao + ')' : ''}${dv.colaborador.empresa ? ', ' + dv.colaborador.empresa : ''}.` : '';
    blocosTxt.push(sec('Registro da ocorrência') + `<p class="txt">${esc(dv.descricao || '—')}${colab ? '\n' + esc(colab) : ''}</p>`);
    const med = (dv.medidas || []).filter(m => m.titulo || m.descricao);
    if (med.length) {
      med.forEach((m, i) => blocosTxt.push((i === 0 ? sec('Medidas adotadas') : '') + `<div class="med"><div class="d">${esc(br(m.data) || '')}</div><div><b>${esc(m.titulo || '')}</b><p>${esc(m.descricao || '')}</p></div></div>`));
    } else {
      blocosTxt.push(sec('Medidas adotadas') + (dv.acoes ? `<p class="txt">${esc(dv.acoes)}</p>` : '<p class="vazio">Nenhuma medida registrada.</p>'));
    }
    const sit = dv.conclusao ? `Ação concluída em ${br(dv.conclusao)}.` : (dv.prazo ? `Prazo para conclusão da ação: ${br(dv.prazo)}.` : '');
    if (dv.acompanhamento || sit) blocosTxt.push(sec('Acompanhamento recomendado') + `<p class="txt">${esc([dv.acompanhamento, sit].filter(Boolean).join('\n'))}</p>`);
    const assin = `<div class="ass"><div><b>${esc(dv.resp_eng || ' ')}</b>Engenheiro da obra</div><div><b>${esc(dv.resp_sst || ' ')}</b>Responsável de SST</div></div>`;

    // anexo fotográfico: grupos por data + etapa; duas fotos por linha (uma só no grupo = centralizada e maior)
    const grupos = [];
    fotos.forEach(f => {
      const k = f.data + '|' + f.grupo;
      let g = grupos.find(x => x.k === k);
      if (!g) { g = { k, data: f.data, grupo: f.grupo, fotos: [] }; grupos.push(g); }
      g.fotos.push(f);
    });
    const blocosFoto = [];
    let num = 0;
    grupos.forEach(g => {
      const titG = `<div class="grp">${esc(br(g.data))}${g.grupo ? `&nbsp;&nbsp;&nbsp; | &nbsp;&nbsp;&nbsp;${esc(g.grupo)}` : ''}</div>`;
      const card = f => { num++; return `<div class="foto">${f.src ? `<img src="${f.src}" alt="">` : '<div style="height:262px;background:#f1f3f6"></div>'}<div class="leg"><b>Foto ${dois(num)}${f.hora ? '&nbsp; | &nbsp;' + esc(horaTxt(f.hora)) : ''}</b>${esc(f.legenda || '')}</div></div>`; };
      if (g.fotos.length === 1) { blocosFoto.push(titG + `<div class="fotos um">${card(g.fotos[0])}</div>`); return; }
      for (let i = 0; i < g.fotos.length; i += 2) blocosFoto.push((i === 0 ? titG : '') + `<div class="fotos">${g.fotos.slice(i, i + 2).map(card).join('')}</div>`);
    });

    // paginação num quadro escondido com o mesmo CSS
    const ifr = document.createElement('iframe');
    ifr.style.cssText = 'position:fixed;left:-20000px;top:0;width:820px;height:1200px;border:0;visibility:hidden';
    document.body.appendChild(ifr);
    try {
      await new Promise(ok => { ifr.onload = ok; ifr.srcdoc = `<!doctype html><html><head><meta charset="utf-8">${CSS}</head><body><div class="folhas"></div></body></html>`; });
      const doc = ifr.contentDocument, folhas = doc.querySelector('.folhas');
      await Promise.all([...doc.images].map(i => i.decode ? i.decode().catch(() => { }) : 0));
      const paginas = [];
      const nova = banda => {
        const pg = doc.createElement('div'); pg.className = 'pg';
        pg.innerHTML = cab + `<div class="pg-banda"><h1>${esc(banda)}</h1></div><div class="pg-corpo"></div><div class="pg-rod"></div>`;
        folhas.appendChild(pg); paginas.push(pg); return pg.querySelector('.pg-corpo');
      };
      const cabe = async (corpo, html) => {
        const w = doc.createElement('div'); w.innerHTML = html;
        const nos = [...w.childNodes]; nos.forEach(x => corpo.appendChild(x));
        await Promise.all([...corpo.querySelectorAll('img')].map(i => i.decode ? i.decode().catch(() => { }) : 0));
        if (corpo.scrollHeight <= corpo.clientHeight + 1) return true;
        nos.forEach(x => x.remove()); return false;
      };
      const encher = async (blocos, banda, bandaCont) => {
        let corpo = nova(banda), vazio = true;
        for (const b of blocos) {
          if (await cabe(corpo, b)) { vazio = false; continue; }
          if (vazio) { const w = doc.createElement('div'); w.innerHTML = b; [...w.childNodes].forEach(x => corpo.appendChild(x)); continue; }   // bloco maior que a folha
          corpo = nova(bandaCont); vazio = false;
          if (!(await cabe(corpo, b))) { const w = doc.createElement('div'); w.innerHTML = b; [...w.childNodes].forEach(x => corpo.appendChild(x)); }
        }
        return corpo;
      };
      const ultimo = await encher(blocosTxt, 'Relatório de desvio de segurança', 'Relatório de desvio de segurança (continuação)');
      if (!(await cabe(ultimo, assin))) { const c = nova('Relatório de desvio de segurança (continuação)'); await cabe(c, assin); }
      if (blocosFoto.length) await encher(blocosFoto, 'Anexo fotográfico', 'Anexo fotográfico (continuação)');
      paginas.forEach((pg, i) => { pg.querySelector('.pg-rod').outerHTML = rod(i + 1, paginas.length); });
      return { html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc('Relatório de desvio de segurança — ' + titulo)}</title>${CSS}</head><body><div class="folhas">${folhas.innerHTML}</div></body></html>`, titulo, paginas: paginas.length };
    } finally { ifr.remove(); }
  }

  // PDF: uma imagem por folha (A4 inteira), sem o rodapé genérico dos outros relatórios (a folha já tem o dela)
  async function baixarPdf(html, nomeArq) {
    const W = P || window;
    if (typeof W.relPdfLibs !== 'function') throw new Error('Atualize o sistema (Ctrl+F5) para gerar o PDF.');
    await W.relPdfLibs();
    const ifr = W.document.createElement('iframe');
    ifr.style.cssText = 'position:fixed;left:-20000px;top:0;width:820px;height:1200px;border:0;visibility:hidden';
    W.document.body.appendChild(ifr);
    try {
      await new Promise(ok => { ifr.onload = ok; ifr.srcdoc = html; });
      const doc = ifr.contentDocument;
      const st = doc.createElement('style'); st.textContent = 'html,body{background:#fff!important}.folhas{padding:0!important;gap:0!important}.pg{box-shadow:none!important}'; doc.head.appendChild(st);
      await Promise.all([...doc.images].map(i => i.decode ? i.decode().catch(() => { }) : 0));
      const pgs = [...doc.querySelectorAll('.pg')];
      ifr.style.height = (pgs.length * 1123 + 40) + 'px';
      await new Promise(r => setTimeout(r, 150));
      const pdf = new W.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      for (let i = 0; i < pgs.length; i++) {
        const c = await W.html2canvas(pgs[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, width: 794, height: 1123 });
        if (i) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }
      pdf.save(nomeArq);
    } finally { ifr.remove(); }
  }

  async function gerarRelatorio(id, botao) {
    const t = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Montando…'; }
    try {
      const { desvio: dv } = await api('relatorio', { id });
      const logo = await logoDataUri();
      const fotos = [];
      const med = (dv.medidas || []);
      const etapaPadrao = data => { const m = med.find(x => x.data === data && x.titulo); return m ? m.titulo : (data === dv.data ? 'Registro da ocorrência' : ''); };
      if (dv.inspecao) for (const f of dv.inspecao.fotos) {
        fotos.push({ data: f.data, hora: f.hora, legenda: f.legenda || (f.tipo === 'depois' ? 'Correção registrada na inspeção.' : 'Registro do desvio na inspeção.'),
          grupo: f.tipo === 'depois' ? `Correção (inspeção ${dv.inspecao.codigo})` : `Registro da ocorrência (inspeção ${dv.inspecao.codigo})`, src: await dataUri(`${API}?acao=ver_insp&desvio=${id}&id=${f.id}`) });
      }
      for (const f of dv.fotos) fotos.push({ data: f.data || dv.data, hora: f.hora, legenda: f.legenda, grupo: f.grupo || etapaPadrao(f.data || dv.data), src: await dataUri(`${API}?acao=ver&id=${f.id}`) });
      fotos.sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.hora || '').localeCompare(b.hora || ''));
      const r = await montarFolhas(dv, logo, fotos);
      const nomeArq = `Relatorio_desvio_${(dv.data || '').replace(/-/g, '')}_${String(dv.empresa || '').replace(/[^\w]+/g, '_')}_${dv.id}.pdf`;
      if (!P) { const w = window.open('', '_blank'); if (w) { w.document.write(r.html); w.document.close(); } return; }
      P.reAbrirPrevia(r.html, nomeArq, 'Relatório de desvio de segurança', { semTemplate: true, rotuloBaixar: 'Baixar PDF',
        baixar: async () => { try { await baixarPdf(r.html, nomeArq); } catch (e) { aviso(e.message, true); } } });
    } catch (e) { aviso(e.message, true); }
    finally { if (botao) { botao.disabled = false; botao.textContent = t; } }
  }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-sdv-rel]');
    if (!b) return;
    ev.preventDefault();
    gerarRelatorio(b.dataset.sdvRel, b);
  });
  window.sdvGerarRelatorio = gerarRelatorio;
})();
