(function (global) {
'use strict';
const PC = { data:null, loading:null, loaded:0, empresa:'', situacao:'ativos', busca:'', dataRef:'', erro:'', dialog:null, edit:null, dirty:false, selected:0 };
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2});
const num=(v,n=1)=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:n});
const round=v=>Math.round((Number(v)+1e-9)*100)/100;
const fmt=d=>d?String(d).slice(0,10).split('-').reverse().join('/'):'—';
const integerUnit=u=>['UN','UND','UNIDADE','UNIDADES','VAO','VAOS','RUA','RUAS','PECA','PECAS'].includes(norm(u));
const dateAdd=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
function days(ini,fim,cal='uteis'){if(!ini||!fim||fim<ini)return 0;const start=Date.parse(ini+'T12:00:00Z'),end=Date.parse(fim+'T12:00:00Z'),nd=Math.floor((end-start)/864e5)+1;if(!Number.isFinite(nd)||nd<1)return 0;if(cal==='corridos')return nd;let n=Math.floor(nd/7)*(cal==='seg_sab'?6:5),w=new Date(start).getUTCDay();for(let i=0;i<nd%7;i++){const d=(w+i)%7;if(d!==0&&(cal==='seg_sab'||d!==6))n++;}return n;}
function quote(p,ate=null){
 const out={equipe:0,equipamentos:0,total:0,pessoas:0,dias_trabalho:days(p.inicio,p.fim,p.calendario),dias_corridos:days(p.inicio,p.fim,'corridos'),recursos:{}};
 for(const tipo of ['equipe','equipamentos'])for(const r of p[tipo]||[]){
  const fim=ate&&ate<r.fim?ate:r.fim,dias=days(r.inicio,fim,r.cobranca==='mensal'?'corridos':r.calendario);
  const un=r.cobranca==='mensal'?dias/30:r.cobranca==='hora'?dias*r.horas_dia:dias;
  const total=round(r.quantidade*r.valor*un*r.dedicacao/100);out[tipo]+=total;out.recursos[r.id]={dias,unidades:un,total};
  if(tipo==='equipe')out.pessoas+=Number(r.quantidade);
 }
 out.equipe=round(out.equipe);out.equipamentos=round(out.equipamentos);out.total=round(out.equipe+out.equipamentos);return out;
}
function empName(e){const a=(PC.data?.catalogo||[]).find(a=>norm(a.empresa)===norm(e)||norm(a.empresa_nome)===norm(e));return a?.empresa_nome||e;}
function sameEmp(a,b){return norm(a)===norm(b)||norm(empName(a))===norm(empName(b));}
function sourceSeries(p){
 try{
  if(typeof M==='undefined'||!M||typeof ganCatSerie!=='function')return null;
  const a=(typeof bmTab==='function'?bmTab('bm_atividades'):[]).find(a=>a.codigo===p.codigo_atividade&&sameEmp(a.empresa,p.empresa));
  if(!a)return null;
  return ganCatSerie(a,PC.dataRef).map(([data,q])=>[data,Number(q)||0]);
 }catch(e){return null;}
}

function dailyRate(r){return r.cobranca==='mensal'?round(Number(r.valor||0)/30):r.cobranca==='diaria'?Number(r.valor||0):null;}
function finance(p,b,row=null,catalogBase=undefined){
 const a=(PC.data?.catalogo||[]).find(a=>a.codigo===p.codigo_atividade&&sameEmp(a.empresa,p.empresa));
 const current=catalogBase===undefined?a?.receita_base:catalogBase;
 const frozen=!!row?.aprovado&&Object.prototype.hasOwnProperty.call(p,'receita_prevista');
 const base=frozen?p.receita_prevista:current;
 const valid=base&&norm(base.unidade)===norm(p.unidade)&&Number.isFinite(Number(base.valor_unitario));
 const receita=valid?(frozen?Number(base.total):round(Number(base.valor_unitario)*Number(p.quantidade))):null;
 const resultado=receita===null?null:round(receita-b.total);
 const alterada=frozen&&(!!base!==!!current||(!!base&&!!current&&(norm(current.unidade)!==norm(base.unidade)||['valor_item','peso_atividade','soma_pesos','qtd_catalogo','valor_unitario'].some(k=>Math.abs(Number(current[k])-Number(base[k]))>.0000001))));
 return {base:valid?base:null,receita,resultado,margem:receita>0?resultado/receita*100:null,legado:!!row?.aprovado&&!frozen,congelada:frozen,alterada};
}
function financeTotals(rows,provided=null){
 const ms=provided||rows.filter(r=>r.aprovado&&r.situacao!=='arquivado').map(r=>metrics(r)),known=ms.filter(m=>m.finance.receita!==null);
 const receita=ms.length&&known.length===ms.length?round(known.reduce((s,m)=>s+m.finance.receita,0)):null;
 return {receita,resultado:receita===null?null:round(receita-ms.reduce((s,m)=>s+m.b.total,0)),conhecidos:known.length,total:ms.length};
}
function financeStrip(row,m){
 const f=m.finance;
 return '<div class="pca-finance-strip"><div><small>Receita bruta prevista · meta do período</small><strong>'+money(f.receita)+'</strong><span>'+(f.base?'Meta: '+num(m.p.quantidade,2)+' '+esc(m.p.unidade)+' · unitário: '+money(f.base.valor_unitario):'Valor contratual indisponível no catálogo')+'</span></div><div><small>Custos previstos · equipe + equipamentos</small><strong>'+money(m.b.total)+'</strong><span>Recursos orçados para o período</span></div><div class="'+(f.resultado<0?'pca-text-red':'pca-finance-positive')+'"><small>Resultado previsto da atividade</small><strong>'+money(f.resultado)+'</strong><span>'+(f.margem===null?'Receita prevista − custos orçados':num(f.margem,2)+'% da receita prevista')+'</span></div></div>'+
 (f.legado?'<p class="pca-help">Receita estimada pelo catálogo atual. Para fixar esta base no orçamento antigo, salve e aprove uma revisão.</p>':'')+
 (f.alterada?'<p class="pca-help">A base financeira do catálogo mudou. O orçamento aprovado foi preservado; aprove uma revisão para atualizar a receita prevista.</p>':'');
}

function metrics(row,series=null){
 const p=row.aprovado||row.rascunho;if(!p)return null;
 const atual=(PC.data?.catalogo||[]).find(a=>a.codigo===p.codigo_atividade&&sameEmp(a.empresa,p.empresa));const catalogoAlterado=!!row.aprovado&&(!atual||Number(atual.qtd)!==Number(p.catalogo_qtd)||atual.unidade!==p.unidade);
 const b=quote(p),ref=PC.dataRef||PC.data?.hoje||p.inicio,cut=ref<p.fim?ref:p.fim;
 const ds=series===null?sourceSeries(p):series;
 const real=ds===null?null:ds.filter(([d])=>d>=p.inicio&&d<=cut).reduce((s,[,q])=>s+q,0);
 const acumulado=ds===null?null:ds.filter(([d])=>d<=ref).reduce((s,[,q])=>s+q,0);
 const pct=real===null?null:Math.max(0,Math.min(1,real/p.quantidade));
 const prevPct=Math.min(1,days(p.inicio,cut,p.calendario)/Math.max(1,b.dias_trabalho));
 const aps=(row.apontamentos||[]).filter(a=>a.data<=ref),ap=round(aps.reduce((s,a)=>s+a.total,0));
 const esperado=new Set();for(let d=p.inicio;row.aprovado&&d<=cut;d=dateAdd(d,1)){
  if(days(d,d,p.calendario))esperado.add(d);
  for(const r of p.equipamentos||[])if(r.cobranca==='mensal'&&d>=r.inicio&&d<=r.fim)esperado.add(d);
 }
 const cobertos=new Set(aps.map(a=>a.data)),pendentes=[...esperado].filter(d=>!cobertos.has(d)).length;
 const proj=aps.length&&ap>0&&pct>0?round(ap/pct):null;
 return {p,b,real,acumulado,pct,prevPct,ap,aps,proj,catalogoAlterado,desvio:proj===null?null:round(proj-b.total),pendentes,prevAte:quote(p,ref).total,finance:finance(p,b,row)};
}
const icon=(name)=>{const paths={plus:'<path d="M12 5v14M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',people:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v3"/>',equipment:'<path d="M3 17h18M6 17V9h6l3 3h4v5M9 9V5h4l3 7"/><circle cx="7" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>',budget:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h3M14 15h2M8 18h3M14 18h2"/>',trend:'<path d="m3 17 6-6 4 4 8-10M15 5h6v6"/>',check:'<path d="m5 12 4 4 10-10"/>'};return paths[name]?'<svg class="pca-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>':name==='close'?'×':esc(name);};
function statusLabel(s){return ({rascunho:'Rascunho',aprovado:'Aprovado',em_revisao:'Em revisão',arquivado:'Arquivado'})[s]||s;}
function statusPill(s){return '<span class="pca-pill pca-'+s+'">'+esc(statusLabel(s))+'</span>';}
function planRows(){return(PC.data?.planos||[]).filter(r=>(!PC.empresa||sameEmp(r.empresa,PC.empresa))&&(PC.situacao==='todos'||(PC.situacao==='ativos'?r.situacao!=='arquivado':r.situacao===PC.situacao))&&(!PC.busca||norm((r.aprovado||r.rascunho)?.titulo+' '+r.codigo+' '+(r.aprovado||r.rascunho)?.local).includes(norm(PC.busca))));}
async function request(body=null){
 const opt={credentials:'same-origin',cache:'no-store'};
 if(body){opt.method='POST';opt.headers={'Content-Type':'application/json','X-CSRF-Token':global.CSRF_TOKEN||''};opt.body=JSON.stringify(body);}
 const r=await fetch(global.PCA_API_URL||'custos_atividades.php',opt),text=await r.text();let j;try{j=JSON.parse(text);}catch{throw Error(r.status===401?'Faça login novamente.':r.status===400?'O formulário expirou. Atualize a tela para renovar sua sessão.':'Não foi possível ler o planejamento de custos. Atualize o sistema.');}
 if(!r.ok||j.erro)throw Error(j.erro||'Não foi possível concluir a operação.');return j;
}
async function load(force=false){
 if(PC.loading)return PC.loading;if(!force&&PC.data&&Date.now()-PC.loaded<30000)return;
 PC.loading=request().then(d=>{PC.data=d;PC.loaded=Date.now();PC.erro='';if(!PC.dataRef)PC.dataRef=typeof ref==='string'?ref:d.hoje;}).catch(e=>{PC.erro=e.message;throw e;}).finally(()=>PC.loading=null);
 return PC.loading;
}
function notify(message,error=false){if(typeof toast==='function')toast(message,error);else PC.erro=error?message:'';}
async function action(acao,row,extra={}){
 const r=await request({acao,id:row?.id||0,versao:row?.versao||0,...extra});await load(true);render();return r;
}
function costGraph(rows){
 const ms=rows.filter(r=>r.aprovado&&r.situacao!=='arquivado').map(r=>metrics(r));if(!ms.length)return '<div class="pca-empty">Aprove um planejamento para acompanhar a curva de custos.</div>';
 let ini=ms.map(m=>m.p.inicio).sort()[0],fim=ms.map(m=>m.p.fim).sort().pop(),totalDias=days(ini,fim,'corridos');
 const points=[];for(let i=0;i<=24;i++){const d=dateAdd(ini,Math.round((days(ini,fim,'corridos')-1)*i/24));if(!points.some(x=>x.d===d))points.push({d,prev:round(ms.reduce((s,m)=>s+quote(m.p,d).total,0)),ap:round(ms.reduce((s,m)=>s+m.aps.filter(a=>a.data<=d).reduce((t,a)=>t+a.total,0),0))});}
 const max=Math.max(1,...points.flatMap(x=>[x.prev,x.ap])),x=d=>55+Math.max(0,Math.min(1,days(ini,d,'corridos')-1)/Math.max(1,totalDias-1))*690;
 const xx=d=>55+(Math.max(0,Math.min(totalDias-1,days(ini,d,'corridos')-1))/Math.max(1,totalDias-1))*690,y=v=>185-v/max*148;
 const path=(campo,clip)=>points.filter(p=>!clip||p.d<=PC.dataRef).map((p,i)=>(i?'L':'M')+xx(p.d).toFixed(1)+','+y(p[campo]).toFixed(1)).join(' ');
 const refX=xx(PC.dataRef),leg=(v)=>money(v);
 return '<svg class="pca-chart" viewBox="0 0 780 230" role="img" aria-label="Curva acumulada de custos planejados e recursos apontados">'+[0,.5,1].map(k=>'<line x1="55" x2="745" y1="'+y(max*k)+'" y2="'+y(max*k)+'" stroke="currentColor" opacity=".1"/><text x="49" y="'+(y(max*k)+4)+'" text-anchor="end" class="pca-svg-note">'+esc(leg(max*k))+'</text>').join('')+'<path d="'+path('prev',false)+'" fill="none" stroke="#2563eb" stroke-width="3"/><path d="'+path('ap',true)+'" fill="none" stroke="#dc2626" stroke-width="3"/><line x1="'+refX+'" x2="'+refX+'" y1="25" y2="190" stroke="currentColor" stroke-dasharray="4 4" opacity=".5"/><text x="'+Math.min(670,Math.max(70,refX))+'" y="15" class="pca-svg-note">Referência '+esc(fmt(PC.dataRef))+'</text>'+[ini,dateAdd(ini,Math.round((totalDias-1)/2)),fim].map(d=>'<text x="'+xx(d)+'" y="216" text-anchor="middle" class="pca-svg-note">'+esc(fmt(d))+'</text>').join('')+'</svg>';
}
function render(){
 const root=document.getElementById('pcaRoot');if(!root)return;
 if(!PC.data){root.innerHTML=PC.erro?'<div class="bloco pca-error">'+esc(PC.erro)+' <button class="btn" data-pca="refresh">Tentar novamente</button></div>':'<div class="bloco pca-empty">Carregando catálogo, equipe e equipamentos…</div>';bind(root);return;}
 const rows=planRows(),ms=rows.filter(r=>r.aprovado&&r.situacao!=='arquivado').map(r=>metrics(r)),orc=round(ms.reduce((s,m)=>s+m.b.total,0)),ap=round(ms.reduce((s,m)=>s+m.ap,0)),estim=ms.filter(m=>m.proj!==null),proj=estim.length?round(estim.reduce((s,m)=>s+m.proj,0)):null,des=estim.length?round(estim.reduce((s,m)=>s+m.desvio,0)):null;
 const gains=financeTotals(rows,ms);
 const tipos={equipe:round(ms.reduce((s,m)=>s+m.b.equipe,0)),equipamentos:round(ms.reduce((s,m)=>s+m.b.equipamentos,0))},draft=rows.filter(r=>!r.aprovado&&r.situacao!=='arquivado').length;
 const empresas=[...new Set((PC.data.catalogo||[]).map(a=>a.empresa))].sort((a,b)=>empName(a).localeCompare(empName(b),'pt-BR'));
 const card=(label,val,nota,ico,cls='')=>'<div class="pca-card '+cls+'"><span class="pca-card-icon" aria-hidden="true">'+icon(ico)+'</span><div class="pca-k-label">'+label+'</div><strong>'+val+'</strong><small>'+nota+'</small></div>';
 root.innerHTML='<header class="pca-head"><div><div class="pca-eyebrow">FINANCEIRO · GESTÃO DE CUSTOS</div><h2>Planejamento de custos por atividade</h2><p>Equipe e equipamentos por período, com avanço vinculado aos lançamentos.</p></div><div class="pca-head-actions"><button class="btn" data-pca="compare" title="Comparar planejamentos aprovados">Comparar planos</button><button class="btn" data-pca="report">Relatório (PDF)</button><button class="btn" data-pca="refresh" title="Atualizar catálogo, RH, usos e planejamentos">↻ Atualizar fontes</button>'+(PC.data.editar?'<button class="btn primario" data-pca="new">＋ Novo planejamento</button>':'<span class="pca-pill">Somente leitura</span>')+'</div></header>'+
 '<div class="pca-filters"><label>Empresa<select id="pcaEmpresa"><option value="">Todas as empresas</option>'+empresas.map(e=>'<option value="'+esc(e)+'"'+(PC.empresa===e?' selected':'')+'>'+esc(empName(e))+'</option>').join('')+'</select></label><label>Referência<input type="date" id="pcaRef" value="'+esc(PC.dataRef)+'" max="'+esc(PC.data.hoje)+'"></label><label>Situação<select id="pcaSituacao">'+[['ativos','Todos os ativos'],['aprovado','Aprovados'],['rascunho','Rascunhos'],['em_revisao','Em revisão'],['arquivado','Arquivados'],['todos','Todos']].map(([k,v])=>'<option value="'+k+'"'+(PC.situacao===k?' selected':'')+'>'+v+'</option>').join('')+'</select></label><label class="pca-filter-search">Buscar atividade<input type="search" id="pcaBusca" value="'+esc(PC.busca)+'" placeholder="Atividade, local ou código"></label><span class="pca-filter-count">'+rows.length+' planejamento(s)</span></div>'+
 (PC.erro?'<div class="pca-alert pca-alert-red">'+esc(PC.erro)+'</div>':'')+
 '<div class="pca-cards pca-cards-finance">'+card('Receita prevista da meta',money(gains.receita),gains.total?gains.conhecidos+' de '+gains.total+' aprovado(s) com valor no catálogo':'Aguardando orçamento aprovado','trend')+card('Orçamento aprovado',money(orc),ms.length+' aprovado(s) · '+draft+' rascunho(s) fora do total','budget')+card('Resultado previsto',money(gains.resultado),'Receita prevista − equipe − equipamentos','budget',gains.resultado<0?'pca-k-danger':'pca-k-positive')+card('Custo apontado',money(ap),'Recursos registrados até '+fmt(PC.dataRef),'people')+card('Previsão final indicativa',money(proj),estim.length?'Produtividade · '+estim.length+' de '+ms.length+' · '+estim.filter(m=>m.pendentes).length+' parcial(is)':'Aguardando avanço e apontamentos','trend')+card('Desvio projetado',des===null?'—':(des>0?'+ ':'')+money(des),des===null?'Sem base para projetar':des>0?'Acima do orçamento nas projeções disponíveis':'Dentro do orçamento nas projeções disponíveis','clock',des>0?'pca-k-danger':'')+'</div>'+
 '<div class="pca-panels"><section class="bloco pca-curve"><div class="pca-panel-head"><h3>Custos ao longo do período</h3><div class="pca-legend"><span><i style="background:#2563eb"></i>Planejado</span><span><i style="background:#dc2626"></i>Apontado</span></div></div>'+costGraph(rows)+'</section><section class="bloco pca-composition"><h3>Composição do orçamento</h3>'+[['equipe','Equipe','people'],['equipamentos','Equipamentos','equipment']].map(([k,l,i])=>'<div class="pca-split-row"><span class="pca-split-icon">'+icon(i)+'</span><div><span>'+l+'</span><strong>'+money(tipos[k])+'</strong><div class="pca-mini-track"><i style="width:'+(orc?tipos[k]/orc*100:0)+'%;background:'+(k==='equipe'?'#2563eb':'#e09a16')+'"></i></div></div><b>'+num(orc?tipos[k]/orc*100:0,1)+'%</b></div>').join('')+'<p class="pca-mini-note">Equipe: custo completo por hora.<br>Mensais: valor ÷ 30 × dias corridos.<br>Tarifas ficam registradas na aprovação.</p></section></div>'+
 '<section class="bloco pca-list"><div class="pca-panel-head"><h3>Atividades e orçamento</h3><span class="nota">Abra uma atividade para ver recursos, revisar ou apontar custos.</span></div><div class="tabela-rolagem"><table class="pca-table"><thead><tr><th>Empresa / atividade</th><th>Período / meta</th><th>Avanço no período</th><th class="n">Equipe</th><th class="n">Receita / custos previstos</th><th class="n">Apontado</th><th class="n">Previsão final</th><th>Situação</th><th></th></tr></thead><tbody>'+
 (rows.length?rows.map(r=>{const m=metrics(r);return '<tr><td><small class="pca-company">'+esc(empName(r.empresa))+' · '+esc(r.codigo)+'</small><strong class="pca-activity">'+esc(m.p.titulo)+'</strong><small>'+esc(m.p.local)+' · '+esc(m.p.codigo_atividade)+'</small></td><td><span>'+fmt(m.p.inicio)+' → '+fmt(m.p.fim)+'</span><small><b>'+num(m.p.quantidade,2)+' '+esc(m.p.unidade)+'</b> · '+m.b.dias_trabalho+' dia(s) de trabalho</small></td><td class="pca-progress-cell">'+(m.pct===null?'<span class="pca-pill">Fonte indisponível</span>':'<div class="pca-pct-label"><b>'+num(m.pct*100,1)+'%</b><small>meta até a data: '+num(m.prevPct*100,1)+'%</small></div><div class="pca-progress"><i class="pca-prev" style="width:'+(m.prevPct*100)+'%"></i><i class="pca-real" style="width:'+(m.pct*100)+'%"></i></div><small>'+num(m.real,2)+' de '+num(m.p.quantidade,2)+' '+esc(m.p.unidade)+'</small>')+'</td><td class="n"><strong>'+m.b.pessoas+'</strong><small>pessoa(s)</small></td><td class="n"><small>Receita: '+money(m.finance.receita)+'</small><b>Custo: '+money(m.b.total)+'</b><small class="'+(m.finance.resultado<0?'pca-text-red':'')+'">Resultado: '+money(m.finance.resultado)+'</small>'+(!r.aprovado?'<small>Rascunho</small>':'')+'</td><td class="n">'+money(m.ap)+(m.catalogoAlterado?'<small class="pca-text-amber">Catálogo alterado</small>':'')+(m.pendentes?'<small class="pca-text-amber">'+m.pendentes+' dia(s) sem apontamento</small>':'<small>Até a referência</small>')+'</td><td class="n '+(m.desvio>0?'pca-text-red':'')+'"><b>'+money(m.proj)+'</b><small>'+(m.proj===null?'Aguardando dados':(m.pendentes?'Base parcial · ':'')+(m.desvio>0?'+ ':'')+money(m.desvio))+'</small></td><td>'+statusPill(r.situacao)+'</td><td><span style="display:inline-flex;gap:6px;white-space:nowrap"><button class="btn" data-pca="detail" data-id="'+r.id+'">Abrir</button><button class="btn" data-pca="report-one" data-id="'+r.id+'" title="Relatório PDF deste planejamento">PDF</button></span></td></tr>';}).join(''):'<tr><td colspan="9"><div class="pca-empty">Nenhum planejamento neste filtro. Crie um planejamento para vincular a atividade, a equipe e os equipamentos.</div></td></tr>')+
 '</tbody></table></div><p class="pca-table-note">Avanço = quantidade lançada no período ÷ meta planejada. O custo apontado é gerencial e não representa pagamento. Projeção = custo apontado ÷ avanço; apontamentos incompletos são sinalizados. Não altera BM, folha nem contas a pagar.</p></section>';
 bind(root);
}

function reportModel(rows,options={}){
 if(!rows.length)throw Error('Selecione pelo menos um planejamento.');
 const selected=rows.map(row=>({row,m:metrics(row)})),approved=selected.filter(x=>x.row.aprovado);
 const totals={previsto:0,previstoAte:0,realizado:0,equipe:0,equipamentos:0,rascunho:0,pendentes:0};
 for(const {row,m}of selected){
  if(!row.aprovado){totals.rascunho=round(totals.rascunho+m.b.total);continue;}
  totals.previsto=round(totals.previsto+m.b.total);totals.previstoAte=round(totals.previstoAte+m.prevAte);totals.realizado=round(totals.realizado+m.ap);
  totals.equipe=round(totals.equipe+m.b.equipe);totals.equipamentos=round(totals.equipamentos+m.b.equipamentos);totals.pendentes+=m.pendentes;
 }
 const detail=({row,m})=>{
  const actual=new Map();
  for(const a of m.aps)for(const r of a.recursos||[]){
   const key=r.tipo+'|'+r.id,old=actual.get(key)||{id:r.id,tipo:r.tipo,nome:r.nome,total:0,revisoes:new Set()};
   old.total=round(old.total+r.custo);old.revisoes.add(a.revisao_orcamento||1);actual.set(key,old);
  }
  const resourceRows=tipo=>{
   const out=(m.p[tipo]||[]).map(r=>({base:r,previsto:m.b.recursos[r.id]?.total||0,previstoAte:quote(m.p,PC.dataRef).recursos[r.id]?.total||0,realizado:actual.get(tipo+'|'+r.id)?.total||0,historico:false}));
   const ids=new Set((m.p[tipo]||[]).map(r=>r.id));
   for(const a of actual.values())if(a.tipo===tipo&&!ids.has(a.id))out.push({base:{id:a.id,nome:a.nome},previsto:0,previstoAte:0,realizado:a.total,historico:true});
   return out;
  };
  return {row,m,equipe:resourceRows('equipe'),equipamentos:resourceRows('equipamentos')};
 };
 return {selected,approved,totals,gains:financeTotals(approved.map(x=>x.row),approved.map(x=>x.m)),details:selected.map(detail),options:{equipe:options.equipe!==false,equipamentos:options.equipamentos!==false,apontamentos:options.apontamentos!==false},ref:PC.dataRef,
  inicio:selected.map(x=>x.m.p.inicio).sort()[0],fim:selected.map(x=>x.m.p.fim).sort().pop()};
}
function reportHtml(data){
 if(typeof tplDocumento!=='function')throw Error('Atualize o sistema para carregar o padrão de relatórios.');
 const {selected,approved,totals,gains,details,options,ref}=data;
 const status=r=>statusLabel(r.situacao)+(r.aprovado?' · RV-'+String(r.aprovado.revisao||1).padStart(2,'0'):'');
 const realLabel=(row,m,value)=>!row.aprovado?'Não aprovado':!m.aps.length?'Sem apontamento':money(value);
 const cards=[['Receita bruta prevista · meta',money(gains.receita)],['Custo previsto aprovado',money(totals.previsto)],['Resultado previsto · receita − custos',money(gains.resultado)],['Previsto até '+fmt(ref),money(totals.previstoAte)],['Custo realizado apontado',approved.some(x=>x.m.aps.length)?money(totals.realizado):'Sem apontamento'],['Diferença até a referência',approved.some(x=>x.m.aps.length)?money(round(totals.realizado-totals.previstoAte)):'Sem base apontada']];
 const summary='<div class="pca-doc-cards">'+cards.map(([l,v])=>'<div><small>'+esc(l)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+
 '<p class="pca-doc-note">Previsto = orçamento aprovado. Realizado = recursos apontados até a referência; não representa pagamento. Equipamento mensal = valor mensal ÷ 30 × dias corridos, com o rateio informado. Ausência de apontamento não comprova custo zero. Receita prevista = meta × valor unitário do contrato da executora. Resultado previsto considera apenas equipe e equipamentos deste orçamento. Totais usam a precisão do catálogo e da tarifa mensal, antes do arredondamento para centavos.</p>'+
 (totals.pendentes?'<div class="pca-doc-alert">'+totals.pendentes+' dia(s) sem apontamento nos planejamentos aprovados. A leitura do realizado é parcial.</div>':'')+
 (selected.length>approved.length?'<p class="pca-doc-note">'+(selected.length-approved.length)+' rascunho(s) listado(s) separadamente, fora dos totais aprovados: '+money(totals.rascunho)+'.</p>':'')+
 (selected.length>1?'<h2>Resumo das atividades selecionadas</h2><table class="pca-doc-table"><colgroup><col style="width:29%"><col style="width:15%"><col style="width:10%"><col style="width:11%"><col style="width:12%"><col style="width:12%"><col style="width:11%"></colgroup><thead><tr><th>Empresa / atividade</th><th>Período / meta</th><th>Avanço físico</th><th>Previsto total</th><th>Previsto até referência</th><th>Realizado apontado</th><th>Situação</th></tr></thead><tbody>'+
 selected.map(({row,m})=>'<tr><td><b>'+esc(empName(row.empresa))+' · '+esc(row.codigo)+'</b><br>'+esc(m.p.titulo)+'<small>'+esc(m.p.codigo_atividade)+' · '+esc(m.p.local)+'</small></td><td>'+fmt(m.p.inicio)+' a '+fmt(m.p.fim)+'<small>'+num(m.p.quantidade,2)+' '+esc(m.p.unidade)+'</small></td><td>'+esc(m.pct==null?'Fonte indisponível':num(m.pct*100,2)+'%')+'<small>'+esc(m.real==null?'—':num(m.real,2)+' '+m.p.unidade)+'</small></td><td class="n">'+money(m.b.total)+(row.aprovado?'':'<small>Rascunho</small>')+'</td><td class="n">'+money(m.prevAte)+'</td><td class="n">'+realLabel(row,m,m.ap)+'</td><td>'+esc(status(row))+'</td></tr>').join('')+'</tbody></table>':'');
 const recurso=(d,tipo)=>{
  const rs=d[tipo],titulo=tipo==='equipe'?'Equipe':'Equipamentos',m=d.m,row=d.row;
  if(!options[tipo])return '';
  if(!rs.length)return '<h3>'+titulo+'</h3><p class="pca-doc-note">Nenhum recurso deste tipo.</p>';
  const subtotal=rs.reduce((a,r)=>({previsto:round(a.previsto+r.previsto),previstoAte:round(a.previstoAte+r.previstoAte),realizado:round(a.realizado+r.realizado)}),{previsto:0,previstoAte:0,realizado:0});
  return '<h3>'+titulo+'</h3><table class="pca-doc-table"><colgroup>'+[24,17,6,10,11,7,9,8,8].map(v=>'<col style="width:'+v+'%">').join('')+'</colgroup><thead><tr><th>Recurso</th><th>Período</th><th>Qtd.</th><th>Uso / cobrança</th><th>Tarifa</th><th>Dedicação</th><th>Previsto total</th><th>Previsto até ref.</th><th>Realizado</th></tr></thead><tbody>'+rs.map(r=>{
   const b=r.base;
   return '<tr><td><b>'+esc(b.nome)+'</b>'+(r.historico?'<small>Recurso de revisão anterior</small>':'<small>'+esc(({rh:'Base RH · custo completo',cadastro:'Cadastro de equipamentos',manual:'Tarifa informada'})[b.origem]||'Tarifa aprovada')+'</small>')+'</td><td>'+esc(r.historico?'Histórico preservado':fmt(b.inicio)+' a '+fmt(b.fim))+'</td><td class="n">'+(r.historico?'—':num(b.quantidade,0))+'</td><td>'+esc(r.historico?'Conforme apontado':({hora:'Hora',diaria:'Diária',mensal:'Mensal ÷ 30'})[b.cobranca])+(b.cobranca==='hora'?'<small>'+num(b.horas_dia,2)+' h/dia</small>':'')+'</td><td class="n">'+(r.historico?'—':money(b.valor))+(b.cobranca==='mensal'?'<small>Diária: '+money(dailyRate(b))+'</small>':'')+'</td><td class="n">'+(r.historico?'—':num(b.dedicacao,2)+'%')+'</td><td class="n">'+money(r.previsto)+'</td><td class="n">'+money(r.previstoAte)+'</td><td class="n"><b>'+realLabel(row,m,r.realizado)+'</b></td></tr>';
  }).join('')+'</tbody><tfoot><tr><th colspan="6">Total de '+titulo.toLowerCase()+'</th><th class="n">'+money(subtotal.previsto)+'</th><th class="n">'+money(subtotal.previstoAte)+'</th><th class="n">'+realLabel(row,m,subtotal.realizado)+'</th></tr></tfoot></table>';
 };
 const body=summary+details.map(d=>{
  const {row,m}=d,p=m.p,primeiro=options.equipe&&d.equipe.length?'equipe':options.equipamentos&&d.equipamentos.length?'equipamentos':null;
  return '<section class="pca-doc-atividade'+(selected.length===1?' pca-doc-atividade-single':'')+'"><figure class="pca-doc-intro"><h2>'+esc(row.codigo)+' · '+esc(p.titulo)+'</h2><p class="pca-doc-meta"><b>'+esc(empName(row.empresa))+'</b> · '+esc(p.codigo_atividade)+' · '+esc(p.atividade)+'<br>'+esc(p.local)+' · Planejado: '+fmt(p.inicio)+' a '+fmt(p.fim)+' · '+esc(calendarName(p.calendario))+'<br>Meta: '+num(p.quantidade,2)+' '+esc(p.unidade)+' de '+num(p.catalogo_qtd,2)+' '+esc(p.unidade)+' do catálogo · '+esc(status(row))+'</p>'+
  '<div class="pca-doc-finance"><span>Receita prevista da meta <b>'+money(m.finance.receita)+'</b></span><span>Custos previstos <b>'+money(m.b.total)+'</b></span><span>Resultado previsto <b>'+money(m.finance.resultado)+'</b></span></div>'+
  (m.finance.legado?'<p class="pca-doc-note">Receita estimada pelo catálogo atual; aprove uma revisão para fixar esta base no orçamento.</p>':'')+
  (row.situacao==='em_revisao'?'<div class="pca-doc-alert">Revisão em rascunho não incluída: este documento usa o orçamento aprovado.</div>':'')+
  (m.catalogoAlterado?'<div class="pca-doc-alert">O catálogo mudou após a aprovação. A base do orçamento foi preservada.</div>':'')+
  (primeiro?recurso(d,primeiro):'')+'</figure>'+['equipe','equipamentos'].filter(k=>k!==primeiro).map(k=>recurso(d,k)).join('')+
  '<div class="pca-doc-total"><span>Custo previsto '+money(m.b.total)+'</span><strong>Realizado até '+fmt(ref)+': '+realLabel(row,m,m.ap)+'</strong></div>'+
  (options.apontamentos?'<h3>Apontamentos de recursos até '+fmt(ref)+'</h3><table class="pca-doc-table"><thead><tr><th>Data</th><th>Equipe</th><th>Equipamentos</th><th>Total realizado</th><th>Registro / observações</th></tr></thead><tbody>'+(m.aps.length?m.aps.map(a=>'<tr><td>'+fmt(a.data)+'</td><td class="n">'+money(a.equipe)+'</td><td class="n">'+money(a.equipamentos)+'</td><td class="n"><b>'+money(a.total)+'</b></td><td>'+esc(a.por||'—')+' · RV-'+String(a.revisao_orcamento||1).padStart(2,'0')+(a.sem_uso?' · Sem utilização':'')+'<small>'+esc(a.observacoes||'')+'</small></td></tr>').join(''):'<tr><td colspan="5">Sem apontamentos de recursos neste corte.</td></tr>')+'</tbody></table>':'')+
  (p.observacoes?'<h3>Premissas do orçamento</h3><p class="pca-doc-pre">'+esc(p.observacoes)+'</p>':'')+'</section>';
 }).join('');
 const css='<style>@page{size:A4 landscape}.tpl-pagina{max-width:1400px}.tpl-corpo{padding-bottom:0}.pca-doc-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 12px}.pca-doc-cards>div{background:#f0f4fa;border-left:4px solid #0a2c57;padding:12px}.pca-doc-cards small{display:block;font-size:10px;color:#52647d}.pca-doc-cards strong{display:block;font-size:19px;color:#0a2c57;margin-top:5px}.pca-doc-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}.pca-doc-table th,.pca-doc-table td{padding:4px 6px;overflow-wrap:anywhere;vertical-align:top;border-bottom:1px solid #d9e1ec}.pca-doc-table thead th{background:#0a2c57;color:#fff;text-align:left;font-size:9px}.pca-doc-table tbody tr:nth-child(even){background:#f4f7fc}.pca-doc-table .n{text-align:right}.pca-doc-table small{display:block;font-size:9px;color:#52647d;margin-top:3px}.pca-doc-table tfoot th{background:#e7eef7;color:#0a2c57}.pca-doc-table thead{display:table-header-group}.pca-doc-table tfoot{display:table-row-group}.pca-doc-table tr{break-inside:avoid}.pca-doc-atividade{margin-top:24px;break-before:page}.pca-doc-atividade-single{break-before:auto}.pca-doc-intro{margin:0;break-inside:avoid}.pca-doc-meta{font-size:11px;line-height:1.4;margin:6px 0}.pca-doc-note{font-size:10px;color:#52647d;line-height:1.5}.pca-doc-alert{font-size:11px;background:#fff5dc;border-left:3px solid #d58a00;padding:8px 10px;margin:8px 0}.pca-doc-total{display:flex;justify-content:space-between;gap:12px;background:#e7eef7;padding:10px;color:#0a2c57;margin-top:10px;font-size:12px}.pca-doc-finance{display:flex;justify-content:space-between;gap:10px;background:#eef4fb;padding:8px;font-size:11px;margin:8px 0}.pca-doc-finance b{display:block;font-size:14px}.pca-doc-pre{white-space:pre-wrap;font-size:11px;margin:6px 0}.pca-doc-atividade h3{margin:8px 0 5px}h2,h3{break-after:avoid}h2{font-size:17px;color:#0a2c57}h3{font-size:13px;color:#0a2c57;margin:15px 0 7px}@media print{.pca-doc-table{font-size:9px}.pca-doc-table th,.pca-doc-table td{padding:5px}.pca-doc-cards strong{font-size:16px}}</style>';
 const empresa=selected.length&&selected.every(x=>sameEmp(x.row.empresa,selected[0].row.empresa))?selected[0].row.empresa:'';
 return tplDocumento({titulo:'Planejamento de custos por atividade',subtitulo:'Período planejado: '+fmt(data.inicio)+' a '+fmt(data.fim)+' | Referência dos custos realizados: '+fmt(ref),meta:selected.length+' planejamento(s) selecionado(s) · '+approved.length+' aprovado(s). Valores gerenciais, sujeitos à atualização dos apontamentos.',corpo:body,css,empresa});
}
function openReport(ids=null){
 const rows=ids?PC.data.planos.filter(r=>ids.includes(r.id)):planRows();
 if(!rows.length)throw Error('Nenhum planejamento disponível neste filtro.');
 const body='<form id="pcaReportForm"><p class="pca-help">O relatório respeita a empresa, a situação e a busca da tela. O realizado será considerado até <b>'+fmt(PC.dataRef)+'</b>. Escolha os planejamentos e o conteúdo.</p>'+
 '<fieldset class="pca-report-options"><legend>Conteúdo</legend>'+[['equipe','Equipe'],['equipamentos','Equipamentos'],['apontamentos','Apontamentos diários']].map(([k,l])=>'<label style="display:inline-flex;align-items:center;gap:5px;margin:6px 16px 6px 0"><input type="checkbox" name="'+k+'"'+(k==='apontamentos'?'':' checked')+'> '+l+'</label>').join('')+'</fieldset>'+
 '<div class="tabela-rolagem"><table class="pca-table"><thead><tr><th><input type="checkbox" data-pca-report-all checked aria-label="Selecionar todos"></th><th>Planejamento</th><th>Empresa</th><th>Situação</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><input type="checkbox" name="plano" value="'+r.id+'" checked aria-label="Selecionar '+esc(r.codigo)+'"></td><td><b>'+esc(r.codigo)+'</b> · '+esc((r.aprovado||r.rascunho).titulo)+'</td><td>'+esc(empName(r.empresa))+'</td><td>'+statusPill(r.situacao)+'</td></tr>').join('')+'</tbody></table></div><p class="pca-help">Rascunhos ficam identificados e não entram no total aprovado. Revisões ainda não aprovadas não substituem a base aprovada no relatório.</p></form>';
 const d=dialog('Relatório de custos por atividade','Prévia no padrão dos relatórios da obra, com opção de baixar PDF.',body,'<button class="btn" data-pca-cancel>Cancelar</button><button class="btn primario" form="pcaReportForm" type="submit">Visualizar relatório</button>','pca-dialog-wide');if(!d)return;
 d.querySelector('[data-pca-report-all]').onchange=e=>d.querySelectorAll('[name=plano]').forEach(x=>x.checked=e.target.checked);
 const f=d.querySelector('form');f.onsubmit=e=>{e.preventDefault();try{
  const ids=[...f.querySelectorAll('[name=plano]:checked')].map(x=>Number(x.value)),selected=rows.filter(r=>ids.includes(r.id));
  if(typeof reAbrirPrevia!=='function')throw Error('Atualize o sistema para carregar a visualização padrão dos relatórios.');
  const data=reportModel(selected,{equipe:f.elements.equipe.checked,equipamentos:f.elements.equipamentos.checked,apontamentos:f.elements.apontamentos.checked}),html=reportHtml(data),file='planejamento_custos_'+(selected.length===1?selected[0].codigo+'_':'')+PC.dataRef+'.html';
  closeDialog(true);reAbrirPrevia(html,file,'Planejamento de custos por atividade');
 }catch(err){dialogError(err);}};
}

function bind(root){
 root.onclick=async ev=>{const b=ev.target.closest('[data-pca]');if(!b)return;try{
  if(b.dataset.pca==='new')openEditor();
  if(b.dataset.pca==='report')openReport();
  if(b.dataset.pca==='report-one')openReport([Number(b.dataset.id)]);
  if(b.dataset.pca==='compare')openCompare();
  if(b.dataset.pca==='detail')openDetail(Number(b.dataset.id));
  if(b.dataset.pca==='refresh'){b.disabled=true;await load(true);if(typeof API==='string'&&typeof M!=='undefined'){const raw=await fetch(API+'dados',{credentials:'same-origin',cache:'no-store'});const dados=await raw.json();if(!raw.ok||!dados.modelo)throw Error(dados.erro||'Não foi possível atualizar os lançamentos.');M=dados.modelo;T=M.tabelas||{};}render();}
 }catch(e){notify(e.message,true);b.disabled=false;}};
 root.querySelector('#pcaEmpresa')?.addEventListener('change',e=>{PC.empresa=e.target.value;render();});
 root.querySelector('#pcaSituacao')?.addEventListener('change',e=>{PC.situacao=e.target.value;render();});
 root.querySelector('#pcaRef')?.addEventListener('change',e=>{if(e.target.value&&e.target.value<=PC.data.hoje){PC.dataRef=e.target.value;render();}});
 root.querySelector('#pcaBusca')?.addEventListener('input',e=>{PC.busca=e.target.value;const start=e.target.selectionStart;render();const n=document.getElementById('pcaBusca');n?.focus();if(n?.type==='search')n.setSelectionRange(start,start);});
}
async function renderCustosAtividades(){
 if(!document.getElementById('pcaRoot'))return;
 if(!PC.data)render();try{await load();render();}catch{render();}
}
function closeDialog(force=false){
 if(!PC.dialog)return true;if(PC.dirty&&!force&&!confirm('Descartar as alterações que ainda não foram salvas?'))return false;
 const d=PC.dialog;PC.dialog=null;PC.edit=null;PC.dirty=false;d.close();d.remove();return true;
}
function dialog(title,subtitle,body,footer,cls=''){
 if(!closeDialog())return null;
 const d=document.createElement('dialog');d.className='pca-dialog '+cls;
 d.innerHTML='<div class="pca-dialog-head"><div><small>PLANEJAMENTO DE CUSTOS</small><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><button type="button" class="pca-x" data-pca-close aria-label="Fechar">×</button></div><div class="pca-dialog-body">'+body+'</div><div class="pca-dialog-error" id="pcaDialogError" role="alert" hidden></div><div class="pca-dialog-footer">'+footer+'</div>';
 document.body.appendChild(d);PC.dialog=d;d.querySelector('[data-pca-close]').onclick=()=>closeDialog();
 d.querySelectorAll('[data-pca-cancel]').forEach(b=>b.onclick=()=>closeDialog());
 d.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});d.showModal();return d;
}
function dialogError(e){const el=PC.dialog?.querySelector('#pcaDialogError');if(el){el.hidden=false;el.textContent=e.message||String(e);}}
function calendarName(k){return({uteis:'Segunda a sexta',seg_sab:'Segunda a sábado',corridos:'Todos os dias'})[k]||k;}
function openDetail(id){
 const row=PC.data.planos.find(r=>r.id===id);if(!row)return;const m=metrics(row),p=m.p;
 const gastoId={};m.aps.forEach(a=>(a.recursos||[]).forEach(r=>gastoId[r.id]=round((gastoId[r.id]||0)+r.custo)));
 const resourceTable=tipo=>'<div class="tabela-rolagem"><table class="pca-table pca-resource-detail"><thead><tr><th>'+(tipo==='equipe'?'Função':'Equipamento')+'</th><th>Período do recurso</th><th class="n">Qtd.</th><th>Cobrança</th><th class="n">Tarifa</th><th class="n">Dedicação</th><th class="n">Planejado</th><th class="n">Apontado</th></tr></thead><tbody>'+(p[tipo].map(r=>'<tr><td><b>'+esc(r.nome)+'</b><small>'+esc(({rh:'RH · custo completo',cadastro:'Cadastro de equipamentos',manual:'Tarifa informada'})[r.origem]||'Tarifa informada')+'</small></td><td>'+fmt(r.inicio)+' → '+fmt(r.fim)+'</td><td class="n">'+num(r.quantidade,0)+'</td><td>'+esc(({hora:'Hora',diaria:'Diária',mensal:'Mensal ÷ 30'})[r.cobranca])+(r.cobranca==='hora'?'<small>'+num(r.horas_dia)+' h/dia</small>':'')+'</td><td class="n">'+money(r.valor)+(r.cobranca==='mensal'?'<small>Diária: '+money(dailyRate(r))+'</small>':'')+'</td><td class="n">'+num(r.dedicacao)+'%</td><td class="n"><b>'+money(m.b.recursos[r.id]?.total)+'</b></td><td class="n">'+money(gastoId[r.id]||0)+'</td></tr>').join('')||'<tr><td colspan="8" class="pca-empty">Nenhum recurso deste tipo.</td></tr>')+'</tbody></table></div>';
 const body='<div class="pca-detail-meta">'+statusPill(row.situacao)+'<span>'+esc(empName(row.empresa))+' · '+esc(row.codigo)+'</span><span>'+esc(p.codigo_atividade)+' · '+esc(p.local)+'</span></div>'+
 '<div class="pca-detail-grid"><div><small>Período planejado</small><b>'+fmt(p.inicio)+' a '+fmt(p.fim)+'</b><span>'+m.b.dias_trabalho+' dia(s) · '+calendarName(p.calendario)+'</span></div><div><small>Meta do período</small><b>'+num(p.quantidade,2)+' '+esc(p.unidade)+'</b><span>'+num(p.quantidade/p.catalogo_qtd*100,2)+'% do catálogo · '+num(p.catalogo_qtd,2)+' '+esc(p.unidade)+'</span></div><div><small>Avanço dos lançamentos</small><b>'+(m.pct==null?'Fonte indisponível':num(m.pct*100,1)+'%')+'</b><span>'+(m.real==null?'Atualize os dados de produção':num(m.real,2)+' '+esc(p.unidade)+' no período')+'</span></div><div><small>Orçamento aprovado</small><b>'+money(m.b.total)+'</b><span>'+(row.aprovado?'Revisão '+p.revisao+' · '+fmt(p.aprovado_em):'Rascunho · ainda não aprovado')+'</span></div></div>'+
 (m.catalogoAlterado?'<div class="pca-alert">O catálogo mudou desde a aprovação. A base do orçamento foi preservada; confira quantidade e unidade antes de criar uma revisão.</div>':'')+
 (row.situacao==='em_revisao'?'<div class="pca-alert">Existe uma revisão em rascunho. O painel mantém o orçamento aprovado até aprovar a nova revisão.</div>':'')+
 (m.pendentes?'<div class="pca-alert">'+m.pendentes+' dia(s) do período decorrido sem apontamento de recursos. A projeção de custo é parcial.</div>':'')+
 financeStrip(row,m)+'<div class="pca-unit-costs"><span>Custo unitário planejado <b>'+money(m.b.total/p.quantidade)+' / '+esc(p.unidade)+'</b></span><span>Custo unitário apontado <b>'+money(m.real>0&&m.aps.length?m.ap/m.real:null)+' / '+esc(p.unidade)+'</b></span><span>Previsão final indicativa <b>'+money(m.proj)+'</b></span></div><h3 class="pca-section-title">Equipe planejada</h3>'+resourceTable('equipe')+'<h3 class="pca-section-title">Equipamentos planejados</h3>'+resourceTable('equipamentos')+
 '<div class="pca-detail-totals"><span>Equipe <b>'+money(m.b.equipe)+'</b></span><span>Equipamentos <b>'+money(m.b.equipamentos)+'</b></span><span>Total planejado <strong>'+money(m.b.total)+'</strong></span></div>'+
 '<h3 class="pca-section-title">Recursos apontados até '+fmt(PC.dataRef)+'</h3><div class="tabela-rolagem"><table class="pca-table"><thead><tr><th>Data</th><th class="n">Equipe</th><th class="n">Equipamentos</th><th class="n">Total</th><th>Registrado por</th><th></th></tr></thead><tbody>'+
 (m.aps.length?m.aps.map(a=>'<tr><td>'+fmt(a.data)+(a.sem_uso?'<small>Sem utilização</small>':'')+'</td><td class="n">'+money(a.equipe)+'</td><td class="n">'+money(a.equipamentos)+'</td><td class="n"><b>'+money(a.total)+'</b></td><td>'+esc(a.por||'—')+'<small>Orçamento RV-'+String(a.revisao_orcamento||1).padStart(2,'0')+'</small><small>'+esc(a.observacoes||'')+'</small></td><td>'+(PC.data.editar&&row.situacao!=='arquivado'?'<button class="btn" data-pca-edit-point="'+a.data+'">Editar</button>':'')+'</td></tr>').join(''):'<tr><td colspan="6" class="pca-empty">Ainda não há recursos apontados. A produção já lançada não gera custo automaticamente.</td></tr>')+'</tbody></table></div>'+
 (p.observacoes?'<h3 class="pca-section-title">Premissas do orçamento</h3><p class="pca-pre">'+esc(p.observacoes)+'</p>':'')+
 (row.revisoes.length?'<details class="pca-history"><summary>Histórico · '+row.revisoes.length+' orçamento(s) anterior(es)</summary>'+row.revisoes.map(r=>'<p>Revisão '+r.revisao+' · '+fmt(r.aprovado_em)+' · '+money(quote(r).total)+' · '+esc(r.aprovado_por)+'</p>').join('')+'</details>':'');
 const edit=PC.data.editar,arch=row.situacao==='arquivado';
 const footer='<div class="pca-footer-left">'+(edit?'<button class="btn pca-btn-muted" data-pca-archive>'+(arch?'Restaurar':'Arquivar')+'</button>':'')+'</div><button class="btn" data-pca-report>Relatório (PDF)</button><button class="btn" data-pca-cancel>Fechar</button>'+
 (edit&&!arch?'<button class="btn" data-pca-edit>'+(row.aprovado?'Editar / criar revisão':'Editar planejamento')+'</button>':'')+
 (edit&&!arch&&row.rascunho?'<button class="btn primario" data-pca-approve>✓ Aprovar orçamento</button>':edit&&!arch&&row.aprovado?'<button class="btn primario" data-pca-point>＋ Apontar recursos</button>':'');
 const d=dialog(p.titulo,'Catálogo, orçamento e recursos da atividade',body,footer,'pca-dialog-wide');if(!d)return;
 d.querySelector('[data-pca-report]')?.addEventListener('click',()=>openReport([row.id]));
 d.querySelector('[data-pca-edit]')?.addEventListener('click',()=>openEditor(row.id));
 d.querySelector('[data-pca-point]')?.addEventListener('click',()=>openPoint(row.id));
 d.querySelectorAll('[data-pca-edit-point]').forEach(b=>b.onclick=()=>openPoint(row.id,b.dataset.pcaEditPoint));
 d.querySelector('[data-pca-approve]')?.addEventListener('click',async e=>{if(!confirm('Aprovar o orçamento e registrar as tarifas desta revisão? O aprovado anterior fica no histórico.'))return;e.target.disabled=true;try{await action('aprovar',row);closeDialog(true);openDetail(row.id);notify('Orçamento aprovado.');}catch(err){dialogError(err);e.target.disabled=false;}});
 d.querySelector('[data-pca-archive]')?.addEventListener('click',async e=>{if(!confirm(arch?'Restaurar este planejamento?':'Arquivar este planejamento sem apagar seu histórico?'))return;e.target.disabled=true;try{await action(arch?'restaurar':'arquivar',row);closeDialog(true);notify(arch?'Planejamento restaurado.':'Planejamento arquivado.');}catch(err){dialogError(err);e.target.disabled=false;}});
}
const rid=()=>('r_'+Math.random().toString(36).slice(2,11));
function initialPlan(){
 const cat=PC.data.catalogo.filter(a=>!PC.empresa||sameEmp(a.empresa,PC.empresa)),a=cat[0];
 if(!a)throw Error('Não há atividades com quantidade no catálogo da sua empresa.');
 const ini=PC.dataRef||PC.data.hoje,fim=dateAdd(ini,13);
 return {titulo:a.atividade,empresa:a.empresa,codigo_atividade:a.codigo,atividade:a.atividade,local:a.item_desc,unidade:a.unidade,catalogo_qtd:a.qtd,inicio:ini,fim,quantidade:a.qtd,calendario:'uteis',observacoes:'',equipe:[],equipamentos:[]};
}
function resourcesHTML(p,tipo){
 const equipe=tipo==='equipe',rows=p[tipo],rq=quote(p),head=equipe?['Função / base de custo','Pessoas','Custo/hora (R$)','Horas/dia','Dedicação','Período do recurso','Subtotal']:['Equipamento / cobrança','Qtd.','Tarifa (R$)','Horas/dia','Rateio','Período do recurso','Subtotal'];
 const inp=(r,k,type='number',extra='')=>'<input type="'+type+'" data-rid="'+r.id+'" data-field="'+k+'" value="'+esc(k==='valor'?Number(r[k]||0).toFixed(2):(r[k]??''))+'" '+extra+'>';
 const row=r=>'<tr data-pca-resource="'+r.id+'"><td>'+(equipe?inp(r,'nome','text','list="pcaFuncoes" placeholder="Função" aria-label="Função"')+'<small data-origin="'+r.id+'">'+(r.origem==='rh'?'RH · média do custo completo':'Custo informado')+'</small>':'<select data-rid="'+r.id+'" data-field="equipamento_id" aria-label="Equipamento"><option value="0">Informar equipamento</option>'+PC.data.fontes.equipamentos.map(e=>'<option value="'+e.id+'"'+(Number(r.equipamento_id)===e.id?' selected':'')+'>'+esc(e.nome)+'</option>').join('')+'</select>'+inp(r,'nome','text','aria-label="Nome do equipamento" placeholder="Nome do equipamento"')+'<select data-rid="'+r.id+'" data-field="cobranca" aria-label="Cobrança">'+[['hora','Hora'],['diaria','Diária'],['mensal','Mensal ÷ 30']].map(([k,l])=>'<option value="'+k+'"'+(r.cobranca===k?' selected':'')+'>'+l+'</option>').join('')+'</select>')+'</td><td>'+inp(r,'quantidade','number','min="1" step="1" max="10000" aria-label="Quantidade de '+(equipe?'pessoas':'equipamentos')+'"')+'</td><td>'+(!equipe?'<small>'+esc(({hora:'Valor por hora',diaria:'Valor diário',mensal:'Valor mensal'})[r.cobranca])+'</small>':'')+inp(r,'valor','number','min="0" step=".01" aria-label="Tarifa"')+(!equipe&&r.cobranca==='mensal'?'<small class="pca-daily-rate" data-monthly-daily="'+r.id+'">Diária base: '+money(dailyRate(r))+'</small>':'')+'</td><td>'+inp(r,'horas_dia','number','min=".01" max="24" step="any" aria-label="Horas por dia" '+(!equipe&&r.cobranca!=='hora'?'disabled':''))+'</td><td>'+inp(r,'dedicacao','number','min=".01" max="100" step=".01" aria-label="Dedicação ou rateio em percentual"')+'<small>%</small></td><td><div class="pca-resource-dates">'+inp(r,'inicio','date','required aria-label="Início do recurso"')+inp(r,'fim','date','required aria-label="Fim do recurso"')+'</div>'+(!equipe?(r.cobranca==='mensal'?'<small>Dias corridos (mensal)</small>':'<select data-rid="'+r.id+'" data-field="calendario" aria-label="Dias de cobrança">'+[['uteis','Seg. a sex.'],['seg_sab','Seg. a sáb.'],['corridos','Dias corridos']].map(([k,l])=>'<option value="'+k+'"'+(r.calendario===k?' selected':'')+'>'+l+'</option>').join('')+'</select>'):'')+'</td><td class="n"><b data-resource-total="'+r.id+'">'+money(rq.recursos[r.id]?.total)+'</b><small data-resource-days="'+r.id+'">'+(rq.recursos[r.id]?.dias||0)+' dia(s)</small></td><td><button type="button" class="pca-resource-remove" data-remove-resource="'+r.id+'" aria-label="Remover '+esc(r.nome)+'">×</button></td></tr>';
 return '<div class="pca-resource-block"><div class="pca-panel-head"><h3>'+icon(equipe?'people':'equipment')+' '+(equipe?'Equipe desejada':'Equipamentos previstos')+'</h3><button type="button" class="btn" data-add-resource="'+tipo+'">＋ '+(equipe?'Adicionar função':'Adicionar equipamento')+'</button></div><div class="tabela-rolagem"><table class="pca-table pca-resource-table"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'<th></th></tr></thead><tbody>'+(rows.length?rows.map(row).join(''):'<tr><td colspan="8" class="pca-empty">'+(equipe?'Adicione as funções e a quantidade de pessoas desejadas.':'Inclua os equipamentos que serão utilizados nesta atividade.')+'</td></tr>')+'</tbody></table></div></div>';
}
function editorHTML(p,locked){
 const opts=[...new Set(PC.data.catalogo.map(a=>a.empresa))].filter(e=>e===p.empresa||!(typeof empInativa==='function'&&empInativa(e))),cats=PC.data.catalogo.filter(a=>a.empresa===p.empresa),cat=cats.find(a=>a.codigo===p.codigo_atividade);
 const fi=(k,label,type='text',extra='')=>'<label>'+label+'<input name="'+k+'" type="'+type+'" value="'+esc(p[k])+'" '+extra+'></label>';
 return '<form id="pcaEditorForm"><div class="pca-editor-intro"><span class="pca-step">1 · Atividade e período</span><span>2 · Equipe e equipamentos</span><span>3 · Conferir e salvar</span></div>'+
 '<div class="pca-form-grid">'+
 '<label>Empresa<select name="empresa"'+(locked?' disabled':'')+'>'+opts.map(e=>'<option value="'+esc(e)+'"'+(e===p.empresa?' selected':'')+'>'+esc(empName(e))+'</option>').join('')+'</select></label>'+
 '<label class="pca-span-3">Atividade do catálogo<select name="codigo_atividade"'+(locked?' disabled':'')+'>'+cats.map(a=>'<option value="'+esc(a.codigo)+'"'+(a.codigo===p.codigo_atividade?' selected':'')+'>'+esc(a.codigo+' · '+a.atividade+' · '+a.item_desc)+'</option>').join('')+'</select></label>'+
 fi('inicio','Início planejado','date','required')+fi('fim','Fim planejado','date','required')+'<label>Calendário da equipe<select name="calendario">'+[['uteis','Segunda a sexta'],['seg_sab','Segunda a sábado'],['corridos','Todos os dias']].map(([k,l])=>'<option value="'+k+'"'+(p.calendario===k?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
 '<label>Meta do período ('+esc(p.unidade||cat?.unidade||'un')+')<input name="quantidade" type="number" value="'+esc(p.quantidade)+'" min=".000001" max="'+esc(p.catalogo_qtd)+'" step="any" required></label>'+
 '<label class="pca-span-2">Título do planejamento<input name="titulo" value="'+esc(p.titulo)+'" maxlength="160" required></label>'+
 '<label>Parcela do catálogo (%)<input name="percentual_catalogo" type="number" value="'+round(p.quantidade/p.catalogo_qtd*100)+'" min=".000001" max="100" step="any"></label>'+
 '<div class="pca-catalog-box"><small>Quantidade do catálogo</small><b>'+num(p.catalogo_qtd,2)+' '+esc(p.unidade)+'</b><small>'+esc(p.local)+'</small></div></div>'+
 '<datalist id="pcaFuncoes">'+PC.data.fontes.funcoes.filter(f=>sameEmp(f.empresa,p.empresa)).map(f=>'<option value="'+esc(f.funcao)+'"></option>').join('')+'</datalist>'+
 '<p class="pca-help">O RH sugere o custo completo médio por função ÷ '+num(PC.data.fontes.horas_mes,0)+' horas/mês. Você pode informar outra tarifa. Cada recurso pode ter seu próprio período e percentual de dedicação. Ao informar percentual, metas em unidades inteiras são arredondadas para cima.</p>'+
 resourcesHTML(p,'equipe')+resourcesHTML(p,'equipamentos')+
 '<div class="pca-quote-grid" id="pcaEditorQuote"></div>'+
 '<div class="pca-alert pca-alert-blue">Locação mensal: valor mensal ÷ 30 × dias corridos. Para equipamento compartilhado, o rateio dos períodos sobrepostos não pode ultrapassar 100%.</div>'+
 '<label class="pca-label-wide">Premissas e observações<textarea name="observacoes" rows="2" maxlength="3000" placeholder="Ex.: equipe exclusiva da frente; equipamento reservado para içamento.">'+esc(p.observacoes||'')+'</textarea></label></form>';
}
function collectEditor(){
 const d=PC.dialog,p=PC.edit.plano,form=d.querySelector('#pcaEditorForm');
 for(const k of ['titulo','empresa','codigo_atividade','inicio','fim','calendario','observacoes'])if(form.elements[k])p[k]=form.elements[k].value;
 p.quantidade=Number(form.elements.quantidade.value);
 for(const tipo of ['equipe','equipamentos'])for(const r of p[tipo])for(const el of d.querySelectorAll('[data-rid="'+r.id+'"]')){
  const k=el.dataset.field;r[k]=['quantidade','valor','horas_dia','dedicacao','equipamento_id'].includes(k)?Number(el.value):el.value;
 }
 for(const r of p.equipe)r.calendario=p.calendario;
 return p;
}
function updateQuote(){
 if(!PC.edit||!PC.dialog)return;const p=collectEditor(),box=PC.dialog.querySelector('#pcaEditorQuote');
 try{
  const q=quote(p),f=finance(p,q);const foot=PC.dialog.querySelector('#pcaEditorFooterTotal');if(foot)foot.textContent=money(q.total);
  box.innerHTML='<div class="pca-quote-receita"><small>Receita bruta prevista · meta do período</small><strong id="pcaEditorRevenue">'+money(f.receita)+'</strong><span>'+(f.base?'Meta: '+num(p.quantidade,2)+' '+esc(p.unidade)+' · valor unitário: '+money(f.base.valor_unitario)+' por '+esc(p.unidade)+' · contrato da executora. O total usa a precisão do catálogo.':'Preencha o valor e os pesos do item no catálogo da executora para calcular a receita.')+'</span></div><div><small>Equipe · '+q.pessoas+' pessoa(s)</small><strong>'+money(q.equipe)+'</strong></div><div><small>Equipamentos</small><strong>'+money(q.equipamentos)+'</strong></div><div class="pca-quote-total"><small>Custos previstos do período</small><strong>'+money(q.total)+'</strong><span>'+q.dias_trabalho+' dia(s) de trabalho · '+q.dias_corridos+' corridos</span></div><div class="pca-quote-resultado '+(f.resultado<0?'pca-text-red':'pca-finance-positive')+'"><small>Resultado previsto · receita da meta − custos</small><strong id="pcaEditorResult">'+money(f.resultado)+'</strong><span>Considera os custos de equipe e equipamentos deste planejamento.</span></div>';
  PC.dialog.querySelector('[name=percentual_catalogo]').value=round(p.quantidade/p.catalogo_qtd*100);
  for(const [id,v]of Object.entries(q.recursos)){const total=PC.dialog.querySelector('[data-resource-total="'+id+'"]'),dias=PC.dialog.querySelector('[data-resource-days="'+id+'"]');if(total)total.textContent=money(v.total);if(dias)dias.textContent=v.dias+' dia(s)';const eq=p.equipamentos.find(r=>r.id===id),diaria=PC.dialog.querySelector('[data-monthly-daily="'+id+'"]');if(diaria&&eq)diaria.textContent='Diária base: '+money(dailyRate(eq));const origin=PC.dialog.querySelector('[data-origin="'+id+'"]'),res=p.equipe.find(r=>r.id===id);if(origin&&res)origin.textContent=res.origem==='rh'?'RH · média do custo completo':'Custo informado';}
 }catch{box.innerHTML='<p class="pca-help">Confira as datas e as quantidades dos recursos.</p>';}
}
function drawEditor(){
 const state=PC.edit;if(!state?.plano||PC.editorQueued)return;PC.editorQueued=true;
 queueMicrotask(()=>{PC.editorQueued=false;if(PC.edit!==state||!PC.dialog)return;PC.editorDrawing=true;try{PC.dialog.querySelector('.pca-dialog-body').innerHTML=editorHTML(state.plano,!!state.row?.aprovado);wireEditor();updateQuote();}finally{PC.editorDrawing=false;}});
}
function openEditor(id=0){
 if(!PC.data.editar)return;const row=PC.data.planos.find(r=>r.id===id),p=row?JSON.parse(JSON.stringify(row.rascunho||row.aprovado)):initialPlan();
 const d=dialog(row?(row.aprovado?'Revisar orçamento':'Editar planejamento'):'Novo planejamento','Defina a meta, a equipe e os equipamentos para o período.',editorHTML(p,!!row?.aprovado),'<div class="pca-footer-left pca-footer-budget"><small>Orçamento do período</small><strong id="pcaEditorFooterTotal">—</strong></div><button type="button" class="btn" data-pca-cancel>Cancelar</button><button type="submit" form="pcaEditorForm" class="btn primario" id="pcaEditorSave">Salvar rascunho</button>','pca-dialog-editor');
 if(!d)return;PC.edit={row,plano:p};PC.dirty=false;wireEditor();updateQuote();
}
function wireEditor(){
 const d=PC.dialog,f=d.querySelector('#pcaEditorForm');if(!f)return;
 f.addEventListener('input',e=>{if(PC.editorDrawing)return;PC.dirty=true;if(e.target.name==='percentual_catalogo'){const q=Number(e.target.value)*PC.edit.plano.catalogo_qtd/100;f.elements.quantidade.value=integerUnit(PC.edit.plano.unidade)?Math.ceil(q-1e-9):q;}if(e.target.dataset.field==='valor'){const p=PC.edit.plano,r=[...p.equipe,...p.equipamentos].find(r=>r.id===e.target.dataset.rid);if(r)r.origem='manual';}updateQuote();});
 f.addEventListener('change',e=>{
  if(PC.editorDrawing)return;
  const oldIni=PC.edit.plano.inicio,oldFim=PC.edit.plano.fim,p=collectEditor();PC.dirty=true;
  if(e.target.name==='empresa'){
   p.equipe=[];p.equipamentos=[];const a=PC.data.catalogo.find(a=>a.empresa===p.empresa);if(a){p.codigo_atividade=a.codigo;p.titulo=a.atividade;p.quantidade=a.qtd;}
  }
  if(['empresa','codigo_atividade'].includes(e.target.name)){
   const a=PC.data.catalogo.find(a=>a.codigo===p.codigo_atividade&&a.empresa===p.empresa);if(a){p.atividade=a.atividade;p.local=a.item_desc;p.unidade=a.unidade;p.catalogo_qtd=a.qtd;p.titulo=a.atividade;p.quantidade=Math.min(p.quantidade,a.qtd);}drawEditor();return;
  }
  if(['inicio','fim'].includes(e.target.name)){
   for(const r of [...p.equipe,...p.equipamentos]){if(r.inicio===oldIni||r.inicio<p.inicio)r.inicio=p.inicio;if(r.fim===oldFim||r.fim>p.fim)r.fim=p.fim;if(r.fim<r.inicio){r.inicio=p.inicio;r.fim=p.fim;}}drawEditor();return;
  }
  const rid=e.target.dataset.rid,r=[...p.equipe,...p.equipamentos].find(r=>r.id===rid);
  if(r&&e.target.dataset.field==='nome'&&p.equipe.includes(r)){
   const base=PC.data.fontes.funcoes.find(x=>sameEmp(x.empresa,p.empresa)&&norm(x.funcao)===norm(r.nome));if(base){r.valor=base.custo_hora;r.origem='rh';drawEditor();return;}
  }
  if(r&&e.target.dataset.field==='equipamento_id'){
   const base=PC.data.fontes.equipamentos.find(x=>x.id===r.equipamento_id);if(base){r.nome=base.nome;r.valor=base.valor;r.cobranca=base.cobranca;r.quantidade=1;r.origem='cadastro';}else r.origem='manual';drawEditor();return;
  }
  if(r&&e.target.dataset.field==='cobranca'){drawEditor();return;}updateQuote();
 });
 f.addEventListener('click',e=>{
  const add=e.target.closest('[data-add-resource]'),del=e.target.closest('[data-remove-resource]');
  if(add){const p=collectEditor(),tipo=add.dataset.addResource,equipe=tipo==='equipe',base=equipe?PC.data.fontes.funcoes.find(x=>sameEmp(x.empresa,p.empresa)):PC.data.fontes.equipamentos[0];
   p[tipo].push({id:rid(),nome:equipe?(base?.funcao||'Montador'):(base?.nome||''),quantidade:1,valor:equipe?(base?.custo_hora||0):(base?.valor||0),dedicacao:100,inicio:p.inicio,fim:p.fim,horas_dia:8,cobranca:equipe?'hora':(base?.cobranca||'diaria'),calendario:p.calendario,origem:base?(equipe?'rh':'cadastro'):'manual',...(!equipe?{equipamento_id:base?.id||0}:{})});PC.dirty=true;drawEditor();
  }
  if(del){const p=collectEditor();for(const t of ['equipe','equipamentos'])p[t]=p[t].filter(r=>r.id!==del.dataset.removeResource);PC.dirty=true;drawEditor();}
 });
 f.onsubmit=async e=>{e.preventDefault();if(!f.reportValidity())return;const b=PC.dialog.querySelector('#pcaEditorSave');b.disabled=true;try{const p=collectEditor();const r=await action('salvar',PC.edit.row,{plano:p});PC.dirty=false;closeDialog(true);openDetail(r.id);notify('Rascunho salvo. Confira os recursos antes de aprovar.');}catch(err){dialogError(err);b.disabled=false;}};
}
function pointRows(p,date,existing){
 const prior=new Map((existing?.recursos||[]).map(r=>[r.id,r]));
 return ['equipe','equipamentos'].flatMap(tipo=>p[tipo].map(r=>{const a=prior.get(r.id),ativo=date>=r.inicio&&date<=r.fim&&(r.cobranca==='mensal'||days(date,date,r.calendario));return {id:r.id,tipo,base:r,quantidade:a?.quantidade??(ativo?r.quantidade:0),horas:a?.horas??r.horas_dia,dedicacao:a?.dedicacao??r.dedicacao,uso_id:a?.uso_id||0};}));
}
function openPoint(id,date=null){
 const row=PC.data.planos.find(r=>r.id===id);if(!row?.aprovado||!PC.data.editar)return;const p=row.aprovado;if(p.inicio>PC.data.hoje)throw Error('O período aprovado ainda não começou. Não é possível apontar recursos futuros.');
 const dt=date||(PC.dataRef<p.inicio?p.inicio:PC.dataRef>p.fim?p.fim:PC.dataRef),existing=row.apontamentos.find(a=>a.data===dt),rs=pointRows(p,dt,existing);
 const body='<form id="pcaPointForm"><div class="pca-point-top"><label>Data dos recursos<input type="date" name="data" value="'+dt+'" min="'+p.inicio+'" max="'+(p.fim<PC.data.hoje?p.fim:PC.data.hoje)+'" required></label><div><small>Atividade / empresa</small><strong>'+esc(p.atividade)+'</strong><span>'+esc(empName(p.empresa))+' · '+esc(row.codigo)+'</span></div><label class="pca-checkbox"><input type="checkbox" name="sem_uso"'+(existing?.sem_uso?' checked':'')+'> Sem utilização nesta data</label></div>'+
 '<div class="pca-alert pca-alert-blue">O avanço físico continua vindo dos lançamentos. Aqui você registra apenas os recursos consumidos pela atividade. A tarifa é a do orçamento aprovado; usos de equipamentos podem ser vinculados aos lançamentos de Consumo.</div>'+
 (existing?'<p class="pca-help">Já há recursos registrados nesta data. Salvar substitui este apontamento pela tarifa da revisão vigente, sem duplicar os valores.</p>':'')+
 '<div class="tabela-rolagem"><table class="pca-table pca-point-table"><thead><tr><th>Recurso</th><th>Qtd. utilizada</th><th>Horas</th><th>Rateio (%)</th><th>Origem do custo</th><th class="n">Custo do dia</th></tr></thead><tbody>'+
 rs.map(r=>'<tr data-point-row="'+r.id+'"><td><strong>'+esc(r.base.nome)+'</strong><small>'+(r.tipo==='equipe'?'Equipe · '+money(r.base.valor)+'/h':({hora:'Hora',diaria:'Diária',mensal:'Mensal estimado ÷ 30'})[r.base.cobranca]+' · '+money(r.base.valor))+'</small></td><td><input data-point-id="'+r.id+'" data-point-field="quantidade" type="number" min="0" step="1" value="'+r.quantidade+'" aria-label="Quantidade utilizada"></td><td><input data-point-id="'+r.id+'" data-point-field="horas" type="number" min=".01" max="24" step="any" value="'+r.horas+'" aria-label="Horas utilizadas" '+(r.base.cobranca!=='hora'?'disabled':'')+'></td><td><input data-point-id="'+r.id+'" data-point-field="dedicacao" type="number" min=".01" max="100" step=".01" value="'+r.dedicacao+'" aria-label="Rateio percentual"></td><td>'+(r.tipo==='equipamentos'?'<select data-point-id="'+r.id+'" data-point-field="uso_id" aria-label="Vincular uso de Consumo"><option value="0">Apontamento gerencial</option>'+PC.data.fontes.usos.filter(u=>u.data===dt&&String(u.empresa).split(/[\/;,+|]+/).some(e=>sameEmp(e,p.empresa))&&norm(u.equipamento)===norm(r.base.nome)).map(u=>'<option value="'+u.id+'"'+(r.uso_id===u.id?' selected':'')+'>Consumo #'+u.id+' · '+money(u.custo+(u.custo_combustivel||0))+'</option>').join('')+'</select>':'Tarifa aprovada')+'</td><td class="n"><b data-point-cost="'+r.id+'"></b></td></tr>').join('')+
 '</tbody></table></div><div class="pca-point-total">Total deste apontamento <strong id="pcaPointTotal">—</strong></div><label class="pca-label-wide">Observações<textarea name="observacoes" rows="2" maxlength="2000" placeholder="Ex.: equipe remanejada no período da tarde.">'+esc(existing?.observacoes||'')+'</textarea></label></form>';
 const d=dialog('Apontar recursos da atividade','Registro gerencial de equipe e equipamentos, separado dos pagamentos.',body,'<span class="pca-footer-left pca-help">Não altera os lançamentos de produção, BM, RH ou Consumo.</span><button class="btn" data-pca-cancel>Cancelar</button><button class="btn primario" type="submit" form="pcaPointForm" id="pcaPointSave">Salvar apontamento</button>','pca-dialog-point');if(!d)return;
 PC.edit={row,point:rs};PC.dirty=false;const f=d.querySelector('form');
 function calc(){
  let total=0;for(const r of rs){for(const el of d.querySelectorAll('[data-point-id="'+r.id+'"]'))r[el.dataset.pointField]=Number(el.value);const source=PC.data.fontes.usos.find(u=>u.id===r.uso_id),c=r.quantidade>0?round((source?source.custo+(source.custo_combustivel||0):r.quantidade*r.base.valor*(r.base.cobranca==='mensal'?1/30:r.base.cobranca==='hora'?r.horas:1))*r.dedicacao/100):0;d.querySelector('[data-point-cost="'+r.id+'"]').textContent=money(c);total+=c;}d.querySelector('#pcaPointTotal').textContent=money(round(total));
 }
 f.oninput=()=>{PC.dirty=true;calc();};
 f.onchange=e=>{if(e.target.name==='data'){PC.dirty=false;closeDialog(true);openPoint(id,e.target.value);return;}if(e.target.name==='sem_uso'&&e.target.checked){d.querySelectorAll('[data-point-field=quantidade]').forEach(el=>el.value=0);}PC.dirty=true;calc();};
 f.onsubmit=async e=>{e.preventDefault();if(!f.reportValidity())return;calc();const b=d.querySelector('#pcaPointSave');b.disabled=true;try{await action('apontar',row,{apontamento:{data:f.elements.data.value,sem_uso:f.elements.sem_uso.checked,observacoes:f.elements.observacoes.value,recursos:rs.map(r=>({id:r.id,quantidade:r.quantidade,horas:r.horas,dedicacao:r.dedicacao,uso_id:r.uso_id}))}});PC.dirty=false;closeDialog(true);openDetail(id);notify('Recursos apontados e custos atualizados.');}catch(err){dialogError(err);b.disabled=false;}};
 calc();
}
// ===== Comparação de planos aprovados (custo, serviço, pessoas, produção, custo e ganho por tempo) =====
const CMP_CORES=['#2563eb','#e09a16','#16a34a','#9333ea','#dc2626','#0891b2'];
const CMP_MAX=6;
const CMP_TEMPO={dia:{nome:'dia de trabalho',curto:'dia'},semana:{nome:'semana (7 dias corridos)',curto:'semana'},mes:{nome:'mês (30 dias corridos)',curto:'mês'}};
function cmpAprovados(){return (PC.data?.planos||[]).filter(r=>r.aprovado&&r.situacao!=='arquivado');}
function cmpPorTempo(v,trab,corr,tempo){
 if(v===null||v===undefined||!Number.isFinite(Number(v)))return null;
 if(tempo==='dia')return trab>0?Number(v)/trab:null;
 return corr>0?Number(v)/corr*(tempo==='semana'?7:30):null;
}
const cmpDiv=(a,b)=>a===null||a===undefined||b===null||b===undefined||!(Number(b)>0)?null:Number(a)/Number(b);
function cmpPlano(row,tempo,i){
 const m=metrics(row),p=m.p,b=m.b,f=m.finance,ref=PC.dataRef||PC.data.hoje,iniciou=ref>=p.inicio,cut=ref<p.fim?ref:p.fim;
 const dT=b.dias_trabalho,dC=b.dias_corridos,eT=iniciou?days(p.inicio,cut,p.calendario):0,eC=iniciou?days(p.inicio,cut,'corridos'):0;
 const t=(v,a,c)=>cmpPorTempo(v,a,c,tempo);
 let hd=0,hh=0,eqUn=0;
 for(const r of p.equipe||[]){const d=days(r.inicio,r.fim,r.calendario);hd+=r.quantidade*d*r.dedicacao/100;hh+=r.quantidade*d*(Number(r.horas_dia)||0)*r.dedicacao/100;}
 for(const r of p.equipamentos||[])eqUn+=Number(r.quantidade)||0;
 let hdR=0;for(const a of m.aps)for(const r of a.recursos||[])if(r.tipo==='equipe')hdR+=Number(r.quantidade||0)*Number(r.dedicacao||100)/100;
 const unit=f.base?Number(f.base.valor_unitario):null,temAp=m.aps.length>0,real=m.real;
 const recReal=real!==null&&unit!==null?round(real*unit):null,ganhoReal=recReal!==null&&temAp?round(recReal-m.ap):null;
 const metaPct=p.quantidade>0?100:null,realPct=real!==null&&p.quantidade>0?real/p.quantidade*100:null;
 return {i,cor:CMP_CORES[i%CMP_CORES.length],row,m,p,b,f,unidade:p.unidade,dT,dC,eT,eC,iniciou,cut,temAp,
  pessoas:b.pessoas,hd,hh,eqUn,hdR,
  custo:b.total,equipe:b.equipe,equipamentos:b.equipamentos,pctEquipe:b.total>0?b.equipe/b.total*100:null,
  custoT:t(b.total,dT,dC),custoUn:cmpDiv(b.total,p.quantidade),custoHd:cmpDiv(b.equipe,hd),
  ap:temAp?m.ap:null,apT:temAp?t(m.ap,eT,eC):null,apUn:temAp?cmpDiv(m.ap,real):null,desvio:m.desvio,
  meta:p.quantidade,prodT:t(p.quantidade,dT,dC),prodHd:cmpDiv(p.quantidade,hd),metaPctT:t(metaPct,dT,dC),
  real,prodRT:t(real,eT,eC),prodRHd:temAp?cmpDiv(real,hdR):null,realPctT:t(realPct,eT,eC),pct:m.pct===null?null:m.pct*100,
  ritmo:cmpDiv(t(real,eT,eC),t(p.quantidade,dT,dC)),
  receita:f.receita,ganho:f.resultado,margem:f.margem,receitaT:t(f.receita,dT,dC),ganhoT:t(f.resultado,dT,dC),
  ganhoUn:cmpDiv(f.resultado,p.quantidade),ganhoHd:cmpDiv(f.resultado,hd),
  recReal,ganhoReal,ganhoRT:t(ganhoReal,eT,eC),pendentes:m.pendentes};
}
function cmpModelo(ids,tempo){
 const rows=ids.map(id=>cmpAprovados().find(r=>r.id===id)).filter(Boolean);
 if(rows.length<2)throw Error('Selecione pelo menos dois planejamentos aprovados para comparar.');
 if(rows.length>CMP_MAX)throw Error('Compare no máximo '+CMP_MAX+' planejamentos por vez.');
 const xs=rows.map((r,i)=>cmpPlano(r,tempo,i)),unidades=[...new Set(xs.map(x=>norm(x.unidade)))],mesmaUn=unidades.length===1;
 const T=CMP_TEMPO[tempo].curto,un=mesmaUn?' '+xs[0].unidade:'',porT=' por '+T;
 const R=[
  {g:'Serviço',l:'Empresa',tx:x=>empName(x.row.empresa)},
  {g:'Serviço',l:'Atividade do catálogo',tx:x=>x.p.codigo_atividade+' · '+x.p.atividade},
  {g:'Serviço',l:'Local',tx:x=>x.p.local||'—'},
  {g:'Serviço',l:'Período planejado',tx:x=>fmt(x.p.inicio)+' a '+fmt(x.p.fim)+' · '+calendarName(x.p.calendario)},
  {g:'Serviço',l:'Duração',v:x=>x.dT,k:'dias',nota:x=>x.dC+' dia(s) corridos'},
  {g:'Serviço',l:'Meta do período',v:x=>x.meta,k:'qtd',u:1},
  {g:'Serviço',l:'Avanço até a referência',v:x=>x.pct,k:'pct',best:'max'},
  {g:'Pessoas e recursos',l:'Pessoas na equipe',v:x=>x.pessoas,k:'int'},
  {g:'Pessoas e recursos',l:'Homem-dia planejado',v:x=>x.hd,k:'num'},
  {g:'Pessoas e recursos',l:'Homem-hora planejado',v:x=>x.hh,k:'num'},
  {g:'Pessoas e recursos',l:'Equipamentos previstos (unidades)',v:x=>x.eqUn,k:'int'},
  {g:'Pessoas e recursos',l:'Homem-dia apontado até a referência',v:x=>x.temAp?x.hdR:null,k:'num'},
  {g:'Custo',l:'Custo total previsto',v:x=>x.custo,k:'money'},
  {g:'Custo',l:'Equipe',v:x=>x.equipe,k:'money',nota:x=>x.pctEquipe===null?'':num(x.pctEquipe,1)+'% do custo'},
  {g:'Custo',l:'Equipamentos',v:x=>x.equipamentos,k:'money'},
  {g:'Custo',l:'Custo previsto'+porT,v:x=>x.custoT,k:'money',best:'min',chave:'custoT'},
  {g:'Custo',l:'Custo previsto por unidade',v:x=>x.custoUn,k:'money',u:1,best:'min',sufixo:x=>' / '+x.unidade,chave:'custoUn'},
  {g:'Custo',l:'Custo da equipe por homem-dia',v:x=>x.custoHd,k:'money',best:'min'},
  {g:'Custo',l:'Custo apontado até a referência',v:x=>x.ap,k:'money',vazio:'Sem apontamento'},
  {g:'Custo',l:'Custo apontado'+porT+' decorrido',v:x=>x.apT,k:'money',best:'min',vazio:'Sem apontamento',chave:'apT'},
  {g:'Custo',l:'Custo apontado por unidade produzida',v:x=>x.apUn,k:'money',u:1,best:'min',sufixo:x=>' / '+x.unidade,vazio:'Sem base'},
  {g:'Custo',l:'Desvio projetado no fim',v:x=>x.desvio,k:'money',best:'min',vazio:'Sem base'},
  {g:'Produção',l:'Produção planejada'+porT,v:x=>x.prodT,k:'qtd',u:1,best:'max',chave:'prodT'},
  {g:'Produção',l:'Produção planejada por pessoa-dia',v:x=>x.prodHd,k:'qtd',u:1,best:'max',chave:'prodHd'},
  {g:'Produção',l:'Meta (% do total)'+porT,v:x=>x.metaPctT,k:'pct',best:'max'},
  {g:'Produção',l:'Produção realizada até a referência',v:x=>x.real,k:'qtd',u:1,vazio:'Fonte indisponível'},
  {g:'Produção',l:'Produção realizada'+porT+' decorrido',v:x=>x.prodRT,k:'qtd',u:1,best:'max',vazio:'Sem produção',chave:'prodRT'},
  {g:'Produção',l:'Realizado (% da meta)'+porT+' decorrido',v:x=>x.realPctT,k:'pct',best:'max',vazio:'Sem produção'},
  {g:'Produção',l:'Produção realizada por pessoa-dia apontado',v:x=>x.prodRHd,k:'qtd',u:1,best:'max',vazio:'Sem apontamento'},
  {g:'Produção',l:'Ritmo realizado ÷ planejado',v:x=>x.ritmo===null?null:x.ritmo*100,k:'pct',best:'max',vazio:'Sem produção'},
  {g:'Ganho',l:'Receita prevista da meta',v:x=>x.receita,k:'money',vazio:'Sem valor no catálogo'},
  {g:'Ganho',l:'Ganho previsto (receita − custos)',v:x=>x.ganho,k:'money',best:'max',vazio:'Sem valor no catálogo'},
  {g:'Ganho',l:'Margem prevista',v:x=>x.margem,k:'pct',best:'max',vazio:'Sem valor no catálogo',chave:'margem'},
  {g:'Ganho',l:'Receita prevista'+porT,v:x=>x.receitaT,k:'money',best:'max'},
  {g:'Ganho',l:'Ganho previsto'+porT,v:x=>x.ganhoT,k:'money',best:'max',chave:'ganhoT'},
  {g:'Ganho',l:'Ganho previsto por unidade',v:x=>x.ganhoUn,k:'money',u:1,best:'max',sufixo:x=>' / '+x.unidade},
  {g:'Ganho',l:'Ganho previsto por homem-dia',v:x=>x.ganhoHd,k:'money',best:'max',chave:'ganhoHd'},
  {g:'Ganho',l:'Receita realizada (produção × valor unitário)',v:x=>x.recReal,k:'money',vazio:'Sem base'},
  {g:'Ganho',l:'Ganho realizado até a referência',v:x=>x.ganhoReal,k:'money',best:'max',vazio:'Sem apontamento'},
  {g:'Ganho',l:'Ganho realizado'+porT+' decorrido',v:x=>x.ganhoRT,k:'money',best:'max',vazio:'Sem apontamento',chave:'ganhoRT'}
 ];
 for(const r of R){
  if(!r.v)continue;
  r.vals=xs.map(x=>{const v=r.v(x);return v===null||v===undefined||!Number.isFinite(Number(v))?null:Number(v);});
  r.comparavel=!r.u||mesmaUn;
  const ok=r.vals.filter(v=>v!==null);
  if(r.best&&r.comparavel&&ok.length>=2&&Math.max(...ok)!==Math.min(...ok)){
   const melhor=r.best==='max'?Math.max(...ok):Math.min(...ok),pior=r.best==='max'?Math.min(...ok):Math.max(...ok);
   r.melhor=melhor;r.pior=pior;r.dif=Math.abs(melhor-pior);r.difPct=pior>0&&melhor>0?r.dif/pior*100:null;
  }
 }
 return {xs,R,tempo,T,mesmaUn,unidades:xs.map(x=>x.unidade),comuns:cmpRecursos(xs,tempo),ref:PC.dataRef||PC.data.hoje,insights:cmpLeitura(xs,R,T)};
}
function cmpFmt(r,v,x){
 if(v===null)return r.vazio||'—';
 if(r.k==='money')return money(round(v))+(r.sufixo?r.sufixo(x):'');
 if(r.k==='pct')return num(v,1)+'%';
 if(r.k==='int')return num(v,0);
 if(r.k==='dias')return num(v,0)+' dia(s)';
 if(r.k==='qtd')return num(v,2)+' '+x.unidade;
 return num(v,2);
}
function cmpRecursos(xs,tempo){
 const map=new Map();
 xs.forEach((x,i)=>{for(const tipo of ['equipe','equipamentos'])for(const r of x.p[tipo]||[]){
  const key=tipo+'|'+(tipo==='equipamentos'&&Number(r.equipamento_id)?'#'+r.equipamento_id:norm(r.nome));
  if(!map.has(key))map.set(key,{tipo,nome:r.nome,por:xs.map(()=>null)});
  const e=map.get(key),c=e.por[i]||{qtd:0,custo:0,tarifas:new Set(),cobranca:r.cobranca};
  const tot=x.b.recursos[r.id]?.total||0;c.qtd+=Number(r.quantidade)||0;c.custo=round(c.custo+tot);c.tarifas.add(Number(r.valor));c.cobranca=r.cobranca;
  c.custoT=cmpPorTempo(c.custo,x.dT,x.dC,tempo);e.por[i]=c;
 }});
 const todos=[...map.values()].map(e=>{const ts=e.por.map(c=>c?Math.min(...c.tarifas):null),ok=ts.filter(v=>v!==null);e.qtdPlanos=ok.length;e.menorTarifa=ok.length>1&&Math.max(...ok)!==Math.min(...ok)?Math.min(...ok):null;e.tarifas=ts;return e;});
 const ord=(a,b)=>a.tipo.localeCompare(b.tipo)||a.nome.localeCompare(b.nome,'pt-BR');
 return {comuns:todos.filter(e=>e.qtdPlanos>=2).sort(ord),exclusivos:todos.filter(e=>e.qtdPlanos<2).sort(ord)};
}
function cmpLeitura(xs,R,T){
 const out=[],por=k=>R.find(r=>r.chave===k),cod=x=>x.row.codigo+' · '+x.p.titulo;
 const item=(k,titulo,texto)=>{const r=por(k);if(!r||r.melhor===undefined)return;const i=r.vals.indexOf(r.melhor),x=xs[i],j=r.vals.indexOf(r.pior),y=xs[j];
  out.push({titulo,cor:x.cor,plano:cod(x),valor:cmpFmt(r,r.melhor,x),texto:texto(cmpFmt(r,r.pior,y),y,r)});};
 item('ganhoT','Maior ganho previsto por '+T,(p,y,r)=>'Contra '+p+' em '+y.row.codigo+' · diferença de '+money(round(r.dif))+(r.difPct!==null?' ('+num(r.difPct,1)+'%)':'')+' por '+T+'.');
 item('ganhoRT','Maior ganho realizado por '+T,(p,y,r)=>'Contra '+p+' em '+y.row.codigo+' até a referência · diferença de '+money(round(r.dif))+' por '+T+'.');
 item('custoUn','Menor custo por unidade',(p,y,r)=>'Contra '+p+' em '+y.row.codigo+' · '+(r.difPct!==null?num(r.difPct,1)+'% mais barato.':''));
 item('custoT','Menor custo previsto por '+T,(p,y,r)=>'Contra '+p+' em '+y.row.codigo+' · diferença de '+money(round(r.dif))+' por '+T+'.');
 item('prodHd','Maior produção por pessoa-dia',(p,y,r)=>'Contra '+p+' em '+y.row.codigo+(r.difPct!==null?' · '+num(r.difPct,1)+'% mais produtivo.':'.'));
 item('prodRT','Maior produção realizada por '+T,(p,y)=>'Contra '+p+' em '+y.row.codigo+' até a referência.');
 item('margem','Maior margem prevista',(p,y)=>'Contra '+p+' em '+y.row.codigo+'.');
 item('ganhoHd','Maior ganho por homem-dia',(p,y)=>'Contra '+p+' em '+y.row.codigo+'.');
 return out;
}
function cmpAvisos(md){
 const a=[];
 if(!md.mesmaUn)a.push('Unidades diferentes ('+[...new Set(md.unidades)].join(', ')+'): linhas em quantidade física não são comparadas entre si. Use os valores em R$ e o % da meta.');
 const semRec=md.xs.filter(x=>x.receita===null);if(semRec.length)a.push(semRec.map(x=>x.row.codigo).join(', ')+' sem valor no catálogo: receita e ganho não calculados.');
 const pend=md.xs.filter(x=>x.pendentes);if(pend.length)a.push(pend.map(x=>x.row.codigo+' ('+x.pendentes+' dia(s))').join(', ')+' com dias sem apontamento: o realizado é parcial.');
 const sem=md.xs.filter(x=>!x.iniciou);if(sem.length)a.push(sem.map(x=>x.row.codigo).join(', ')+' ainda não começou na data de referência: só há números previstos.');
 return a;
}
function cmpBarras(md,titulo,kP,kR,fmtV,unidadeTexto){
 const vals=md.xs.flatMap(x=>[x[kP],kR?x[kR]:null]).filter(v=>v!==null&&Number.isFinite(v)),max=Math.max(1e-9,...vals.map(Math.abs));
 const bar=(v,x,real)=>'<div class="pca-cmp-bar'+(real?' pca-cmp-bar-real':'')+'"><span class="pca-cmp-bar-track"><i style="width:'+(v===null?0:Math.max(1,Math.abs(v)/max*100))+'%;background:'+(v!==null&&v<0?'#dc2626':x.cor)+'"></i></span><b>'+(v===null?'—':fmtV(v,x))+'</b></div>';
 return '<div class="pca-cmp-chart"><h4>'+esc(titulo)+'</h4>'+(unidadeTexto?'<small class="pca-cmp-chart-note">'+esc(unidadeTexto)+'</small>':'')+md.xs.map(x=>'<div class="pca-cmp-chart-row"><span class="pca-cmp-tag" style="--c:'+x.cor+'">'+esc(x.row.codigo)+'</span><div>'+bar(x[kP],x,false)+(kR?bar(x[kR],x,true):'')+'</div></div>').join('')+'</div>';
}
function cmpHtml(md,doc=false){
 const xs=md.xs,T=md.T;
 const head='<tr><th>Indicador</th>'+xs.map(x=>'<th class="n"><span class="pca-cmp-tag" style="--c:'+x.cor+'">'+esc(x.row.codigo)+'</span><small>'+esc(x.p.titulo)+'</small><small>'+esc(empName(x.row.empresa))+'</small></th>').join('')+'<th class="n">Diferença melhor × pior</th></tr>';
 let g='';const linhas=md.R.map(r=>{
  const grupo=r.g!==g?'<tr class="pca-cmp-grupo"><td colspan="'+(xs.length+2)+'">'+esc(r.g)+'</td></tr>':'';g=r.g;
  const cel=xs.map((x,i)=>{
   if(r.tx)return '<td>'+esc(r.tx(x))+'</td>';
   const v=r.vals[i],cls=r.melhor!==undefined&&v!==null?(v===r.melhor?' pca-cmp-best':v===r.pior?' pca-cmp-worst':''):'';
   return '<td class="n'+cls+'">'+esc(cmpFmt(r,v,x))+(r.nota&&v!==null&&r.nota(x)?'<small>'+esc(r.nota(x))+'</small>':'')+'</td>';
  }).join('');
  const dif=r.tx?'<td></td>':r.melhor!==undefined?'<td class="n"><b>'+esc(r.k==='pct'?num(r.dif,1)+' p.p.':r.k==='money'?money(round(r.dif)):num(r.dif,2)+(md.mesmaUn?' '+xs[0].unidade:''))+'</b>'+(r.difPct!==null&&r.k!=='pct'?'<small>'+num(r.difPct,1)+'% sobre o pior</small>':'')+'</td>':'<td class="n"><small>'+(r.u&&!r.comparavel?'Unidades diferentes':r.best?'Sem diferença ou sem base':'Informativo')+'</small></td>';
  return grupo+'<tr><td>'+esc(r.l)+'</td>'+cel+dif+'</tr>';
 }).join('');
 const avisos=cmpAvisos(md);
 const leitura=md.insights.length?'<div class="pca-cmp-insights">'+md.insights.map(n=>'<div style="--c:'+n.cor+'"><small>'+esc(n.titulo)+'</small><strong>'+esc(n.valor)+'</strong><span>'+esc(n.plano)+'</span><p>'+esc(n.texto)+'</p></div>').join('')+'</div>':'<p class="pca-help">Sem diferenças suficientes para indicar o melhor plano. Confira valores do catálogo e apontamentos.</p>';
 const fm=v=>money(round(v)),fq=(v,x)=>num(v,2)+' '+x.unidade,fp=v=>num(v,1)+'%';
 const graficos='<div class="pca-cmp-charts">'+cmpBarras(md,'Custo por '+T,'custoT','apT',fm,'Barra cheia = previsto · barra clara = apontado no período decorrido')+
  (md.mesmaUn?cmpBarras(md,'Produção por '+T+' ('+xs[0].unidade+')','prodT','prodRT',fq,'Barra cheia = planejado · barra clara = realizado'):cmpBarras(md,'Produção por '+T+' (% da meta)','metaPctT','realPctT',fp,'Unidades diferentes: produção em % da meta de cada plano'))+
  cmpBarras(md,'Ganho por '+T,'ganhoT','ganhoRT',fm,'Barra cheia = previsto · barra clara = realizado (vermelho = prejuízo)')+'</div>';
 const rc=md.comuns,cTipo=t=>t==='equipe'?'Equipe':'Equipamento',cob=c=>({hora:'/h',diaria:'/dia',mensal:'/mês'})[c.cobranca]||'';
 const comuns=rc.comuns.length?'<div class="tabela-rolagem"><table class="pca-table pca-cmp-table"><thead><tr><th>Recurso em comum</th>'+xs.map(x=>'<th class="n"><span class="pca-cmp-tag" style="--c:'+x.cor+'">'+esc(x.row.codigo)+'</span></th>').join('')+'</tr></thead><tbody>'+rc.comuns.map(e=>'<tr><td><b>'+esc(e.nome)+'</b><small>'+cTipo(e.tipo)+'</small></td>'+e.por.map((c,i)=>!c?'<td class="n"><small>Não usa</small></td>':'<td class="n'+(e.menorTarifa!==null&&e.tarifas[i]===e.menorTarifa?' pca-cmp-best':'')+'">'+num(c.qtd,0)+' × '+[...c.tarifas].map(v=>money(v)).join(' / ')+cob(c)+'<small>Total '+money(c.custo)+'</small><small>'+money(round(c.custoT||0))+' por '+T+'</small></td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="pca-help">Os planos selecionados não têm função nem equipamento em comum.</p>';
 const excl=rc.exclusivos.length?'<p class="pca-cmp-excl"><b>Só em um plano:</b> '+rc.exclusivos.map(e=>{const i=e.por.findIndex(Boolean);return esc(e.nome)+' ('+esc(xs[i].row.codigo)+')';}).join(' · ')+'</p>':'';
 return (avisos.length?'<div class="pca-alert">'+avisos.map(esc).join('<br>')+'</div>':'')+
  '<h3 class="pca-section-title">Leitura para decisão</h3>'+leitura+
  '<h3 class="pca-section-title">Custo, produção e ganho por '+esc(T)+'</h3>'+graficos+
  '<h3 class="pca-section-title">Comparação completa</h3><div class="tabela-rolagem"><table class="pca-table pca-cmp-table"><thead>'+head+'</thead><tbody>'+linhas+'</tbody></table></div>'+
  '<h3 class="pca-section-title">Recursos em comum</h3>'+comuns+excl+
  '<p class="pca-table-note">Tempo do período = '+esc(CMP_TEMPO[md.tempo].nome)+'. Por dia de trabalho usa o calendário de cada plano; semana e mês usam dias corridos. Previsto = orçamento aprovado no período inteiro. Realizado = lançamentos de produção e recursos apontados do início do plano até '+fmt(md.ref)+'. Ganho = receita da meta (valor unitário do contrato da executora) − equipe − equipamentos; não é lucro líquido. Verde = melhor, vermelho = pior em cada linha.</p>';
}
function openCompare(){
 const ap=cmpAprovados();
 if(ap.length<2)throw Error('São necessários pelo menos dois planejamentos aprovados para comparar.');
 const visiveis=new Set(planRows().map(r=>r.id));
 let sel=ap.filter(r=>visiveis.has(r.id)).slice(0,CMP_MAX).map(r=>r.id);if(sel.length<2)sel=ap.slice(0,2).map(r=>r.id);
 let tempo='dia';
 const lista=ap.map(r=>{const p=r.aprovado;return '<label class="pca-cmp-op"><input type="checkbox" name="plano" value="'+r.id+'"'+(sel.includes(r.id)?' checked':'')+'><span><b>'+esc(r.codigo)+' · '+esc(p.titulo)+'</b><small>'+esc(empName(r.empresa))+' · '+fmt(p.inicio)+' a '+fmt(p.fim)+' · '+num(p.quantidade,2)+' '+esc(p.unidade)+'</small></span></label>';}).join('');
 const body='<form id="pcaCmpForm"><div class="pca-cmp-top"><fieldset class="pca-cmp-planos"><legend>Planejamentos aprovados (2 a '+CMP_MAX+')</legend>'+lista+'</fieldset><label>Tempo do período<select name="tempo">'+Object.entries(CMP_TEMPO).map(([k,v])=>'<option value="'+k+'">Por '+v.nome+'</option>').join('')+'</select><small class="pca-help">Referência do realizado: '+fmt(PC.dataRef)+'</small></label></div></form><div id="pcaCmpOut"></div>';
 const d=dialog('Comparar planejamentos aprovados','Custo, serviço, pessoas, produção, custo e ganho por tempo do período.',body,'<button class="btn" data-pca-cancel>Fechar</button><button class="btn primario" data-pca-cmp-pdf>Relatório da comparação (PDF)</button>','pca-dialog-wide pca-dialog-compare');if(!d)return;
 const f=d.querySelector('#pcaCmpForm'),out=d.querySelector('#pcaCmpOut');
 const draw=()=>{
  sel=[...f.querySelectorAll('[name=plano]:checked')].map(x=>Number(x.value));tempo=f.elements.tempo.value;
  f.querySelectorAll('[name=plano]').forEach(x=>{x.disabled=!x.checked&&sel.length>=CMP_MAX;});
  const err=d.querySelector('#pcaDialogError');if(err)err.hidden=true;
  try{out.innerHTML=cmpHtml(cmpModelo(sel,tempo));}catch(e){out.innerHTML='<div class="pca-empty">'+esc(e.message)+'</div>';}
 };
 f.addEventListener('change',draw);draw();
 d.querySelector('[data-pca-cmp-pdf]').onclick=()=>{try{
  if(typeof reAbrirPrevia!=='function'||typeof tplDocumento!=='function')throw Error('Atualize o sistema para carregar a visualização padrão dos relatórios.');
  const md=cmpModelo(sel,tempo),html=cmpRelatorio(md),file='comparacao_custos_'+md.xs.map(x=>x.row.codigo).join('_')+'_'+md.ref+'.html';
  closeDialog(true);reAbrirPrevia(html,file,'Comparação de planejamentos de custos');
 }catch(e){dialogError(e);}};
}
function cmpRelatorio(md){
 const css='<style>@page{size:A4 landscape}.tpl-pagina{max-width:1400px}'+
 '.pca-cmp-table{width:100%;border-collapse:collapse;font-size:9.5px}.pca-cmp-table th,.pca-cmp-table td{border-bottom:1px solid #dfe4ea;padding:4px 6px;vertical-align:top;text-align:left}.pca-cmp-table .n{text-align:right}.pca-cmp-table small{display:block;color:#5b6b80;font-size:8.5px}.pca-cmp-table thead th{background:#0a2c57;color:#fff}.pca-cmp-table thead small{color:#dbe5f3}'+
 '.pca-cmp-grupo td{background:#eef2f7;font-weight:700;color:#0a2c57;text-transform:uppercase;letter-spacing:.04em}.pca-cmp-best{background:#e7f6ec;color:#166534;font-weight:700}.pca-cmp-worst{background:#fdecec;color:#b91c1c}'+
 '.pca-cmp-tag{display:inline-block;border-left:4px solid var(--c);padding-left:5px;font-weight:700}'+
 '.pca-cmp-insights{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:6px 0 12px}.pca-cmp-insights>div{border-left:4px solid var(--c);background:#f3f6fa;padding:8px}.pca-cmp-insights small{display:block;font-size:8.5px;color:#52647d;text-transform:uppercase}.pca-cmp-insights strong{display:block;font-size:15px;color:#0a2c57}.pca-cmp-insights span{display:block;font-size:9px;font-weight:700}.pca-cmp-insights p{margin:3px 0 0;font-size:8.5px;color:#52647d}'+
 '.pca-cmp-charts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.pca-cmp-chart{border:1px solid #dfe4ea;padding:8px}.pca-cmp-chart h4{margin:0 0 2px;font-size:11px;color:#0a2c57}.pca-cmp-chart-note{display:block;font-size:8px;color:#5b6b80;margin-bottom:5px}.pca-cmp-chart-row{display:grid;grid-template-columns:70px 1fr;gap:6px;align-items:center;margin:4px 0}.pca-cmp-bar{display:grid;grid-template-columns:1fr 92px;gap:5px;align-items:center;font-size:8.5px}.pca-cmp-bar b{text-align:right}.pca-cmp-bar-track{height:8px;background:#eef1f5;display:block}.pca-cmp-bar-track i{display:block;height:100%}.pca-cmp-bar-real .pca-cmp-bar-track i{opacity:.45}'+
 '.pca-alert{border-left:4px solid #e09a16;background:#fff7e6;padding:7px 9px;font-size:9.5px;margin:0 0 10px}.pca-help,.pca-table-note,.pca-cmp-excl{font-size:9px;color:#52647d}.pca-section-title{font-size:13px;color:#0a2c57;margin:14px 0 6px}.tabela-rolagem{overflow:visible}tr{break-inside:avoid}</style>';
 const empresa=md.xs.every(x=>sameEmp(x.row.empresa,md.xs[0].row.empresa))?md.xs[0].row.empresa:'';
 return tplDocumento({titulo:'Comparação de planejamentos de custos',subtitulo:md.xs.length+' planejamentos aprovados · por '+CMP_TEMPO[md.tempo].nome+' · realizado até '+fmt(md.ref),meta:md.xs.map(x=>x.row.codigo+' · '+x.p.titulo).join(' | '),corpo:cmpHtml(md,true),css,empresa});
}
// O atalho de salvar desta subaba nunca deve disparar um lançamento de produção.
if (typeof document!=='undefined') document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&typeof abaAtual!=='undefined'&&abaAtual==='custosativ'){e.preventDefault();e.stopImmediatePropagation();const f=document.querySelector('#pcaEditorForm,#pcaPointForm');if(f)f.requestSubmit();}},true);
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(PC.dirty){e.preventDefault();e.returnValue='';}});
global.renderCustosAtividades=renderCustosAtividades;
if(typeof module==='object'&&module.exports)module.exports={days,quote,metrics,norm,round,dailyRate,finance,cmpModelo,cmpPorTempo,_pc:PC};
})(typeof window!=='undefined'?window:globalThis);
