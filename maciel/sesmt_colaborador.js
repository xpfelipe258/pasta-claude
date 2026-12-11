'use strict';
// O cadastro usa a ficha existente; a ocorrência nunca é enviada nem recarregada.
(() => {
  const select=document.querySelector('select[data-sv-novo-colaborador]');
  if(!select)return;
  const status=document.getElementById('svNovoColaboradorStatus'),retry=document.getElementById('svNovoColaboradorTentar');
  let anterior=select.value,janela=null,token='',processando=false;
  const avisar=texto=>{status.textContent=texto;};
  function abrir(){
    if(janela&&!janela.closed){janela.focus();return;}
    token=[...crypto.getRandomValues(new Uint8Array(16))].map(v=>v.toString(16).padStart(2,'0')).join('');
    const url=new URL(select.dataset.svNovoColaborador,location.href);
    url.searchParams.set('retorno_colaborador',token);url.searchParams.set('cadastro_obra_id',select.dataset.svObra);
    const empresa=select.form?.elements.empresa?.value?.trim();if(empresa)url.searchParams.set('empresa',empresa);
    janela=window.open(url.href,'svColaborador_'+token,'popup,width=1120,height=820');
    retry.hidden=!!janela;
    avisar(janela?'Informe apenas nome e empresa na janela aberta e salve. Os dados desta ocorrência serão mantidos.':'O navegador bloqueou a janela. Clique em “Abrir cadastro” para tentar novamente.');
  }
  select.addEventListener('change',()=>{
    if(select.value==='__novo_colaborador'){select.value=anterior;abrir();}
    else anterior=select.value;
  });
  retry.addEventListener('click',abrir);
  window.addEventListener('message',async ev=>{
    const d=ev.data;
    if(ev.origin!==location.origin||ev.source!==janela||!d||d.tipo!=='sesmt-colaborador-criado'||d.token!==token||Number(d.obra_id)!==Number(select.dataset.svObra)||!Number.isInteger(d.id)||d.id<=0||processando)return;
    processando=true;avisar('Atualizando a lista de colaboradores…');
    try{
      const url=new URL(select.dataset.svOpcoes,location.href),r=await fetch(url,{credentials:'same-origin',cache:'no-store'}),body=await r.json();
      if(!r.ok||Number(body.obra_id)!==Number(select.dataset.svObra)||!Array.isArray(body.colaboradores))throw Error('Não foi possível atualizar a lista desta obra.');
      const novos=body.colaboradores.filter(x=>Number.isInteger(x.id)&&x.id>0&&typeof x.rotulo==='string');
      if(!novos.some(x=>x.id===d.id))throw Error('O colaborador foi salvo, mas não está disponível para esta empresa/obra. Confira o vínculo antes de continuar.');
      const fragment=document.createDocumentFragment();fragment.append(new Option('—',''));
      novos.forEach(x=>fragment.append(new Option(x.rotulo,String(x.id))));fragment.append(new Option('+ Adicionar novo colaborador…','__novo_colaborador'));
      select.replaceChildren(fragment);select.value=String(d.id);anterior=select.value;
      select.dispatchEvent(new Event('change',{bubbles:true}));avisar('Colaborador cadastrado e selecionado. Continue preenchendo a ocorrência.');retry.hidden=true;
    }catch(e){avisar(e.message||'O cadastro foi salvo, mas a lista não pôde ser atualizada.');}
    finally{processando=false;}
  });
})();
