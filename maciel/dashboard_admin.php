<?php
// Meu Dashboard / Dashboard geral: visão da obra por área (Produção, Suprimentos, Consumo, Financeiro, Gestão, Qualidade e SESMT).
// Cada cartão mostra o indicador principal da área, os números que pedem ação e leva direto à aba correspondente (index.php?aba=…).
// Só aparecem as áreas liberadas para o usuário; usuário de empresa vê só os dados da própria empresa. A tela só lê: não altera nada.
require __DIR__.'/inc/nucleo.php';
require __DIR__.'/inc/modelo.php';
require __DIR__.'/inc/menu_paginas.php';
require_once __DIR__.'/inc/dash_obras.php';
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
$eu=exigir_login_pagina(); $obra=exigir_obra_pagina();
$pode=fn($m)=>usuario_pode_modulo($eu,$m);
$tz=new DateTimeZone('America/Sao_Paulo'); $agora=new DateTimeImmutable('now',$tz); $hoje=$agora->format('Y-m-d');
$comp=(string)($_GET['comp']??''); if(!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/',$comp)) $comp=$agora->format('Y-m');
$iniComp=$comp.'-01'; $fimComp=(new DateTimeImmutable($iniComp,$tz))->modify('last day of this month')->format('Y-m-d');
$ateComp=min($fimComp,$hoje); $fimMesAnt=(new DateTimeImmutable($iniComp,$tz))->modify('-1 day')->format('Y-m-d');
$daqui7=$agora->modify('+7 days')->format('Y-m-d'); $daqui30=$agora->modify('+30 days')->format('Y-m-d');
$emp=usuario_empresa_restrita($eu);   // '' = vê todas as empresas
$MESES=['','janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
$compNome=$MESES[(int)substr($comp,5,2)].' de '.substr($comp,0,4);

// ---------------------------------------------------------------- utilitários
function dsh_norm($v){ return function_exists('oe_norm') ? oe_norm($v) : strtoupper(trim((string)$v)); }
function dsh_emps($v){ return array_values(array_filter(array_map('dsh_norm',preg_split('/[\/;,+|]+/',(string)$v)))); }
function dsh_da_emp($v,$emp){ return $emp==='' || in_array(dsh_norm($emp),dsh_emps($v),true); }
// data ISO (aaaa-mm-dd) a partir de ISO ou dd/mm/aaaa; com várias datas no campo vale a última
function dsh_iso($v){
  $t=trim((string)$v); if($t==='') return '';
  if(preg_match('/^\d{4}-\d{2}-\d{2}/',$t)) return substr($t,0,10);
  if(preg_match_all('/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/',$t,$m,PREG_SET_ORDER)){ $u=end($m); $a=(int)$u[3]; if($a<100)$a+=2000; if(checkdate((int)$u[2],(int)$u[1],$a)) return sprintf('%04d-%02d-%02d',$a,$u[2],$u[1]); }
  return '';
}
function dsh_br($iso){ return $iso? substr($iso,8,2).'/'.substr($iso,5,2).'/'.substr($iso,0,4) : '—'; }
function dsh_rs($v){ return 'R$ '.number_format((float)$v,2,',','.'); }
function dsh_n($v,$c=0){ return number_format((float)$v,$c,',','.'); }
function dsh_p($v){ return number_format((float)$v,(abs($v)<10&&$v!=0&&floor($v)!=$v)?1:0,',','.').'%'; }
function dsh_url($aba,array $extra=[]){ return 'index.php?'.http_build_query(array_merge(['aba'=>$aba],$extra)); }
function dsh_dias($de,$ate){ return (int)round((strtotime($ate)-strtotime($de))/86400); }

// ---------------------------------------------------------------- material (mesma conta de antes: por peso quando >= 80% dos itens têm peso)
function dash_agrega(array $itens): array {
  $r=['nPlan'=>0,'nPeso'=>0,'n'=>0,'qp'=>0.0,'qc'=>0.0,'qk'=>0.0,'qkp'=>0.0,'qcon'=>0.0,'wp'=>0.0,'wc'=>0.0,'wk'=>0.0,'wkp'=>0.0,'wcon'=>0.0,'semPeso'=>0,'falta'=>0];
  foreach($itens as $x){
    $pl=max(0,(float)($x['planejado']??0)); $ch=max(0,(float)($x['chegou']??0)); $co=max(0,(float)($x['consumido']??0)); $pu=(float)($x['peso_unitario']??0);
    $r['n']++; if($pl>0 && $ch+1e-9<$pl) $r['falta']++;
    $r['qp']+=$pl; $r['qc']+=min($ch,$pl); $r['qcon']+=$ch; $r['qk']+=$co; $r['qkp']+=min($co,$pl);
    if($pl>0){ $r['nPlan']++; if($pu>0) $r['nPeso']++; }
    if($pu>0){ $r['wp']+=$pu*$pl; $r['wc']+=$pu*min($ch,$pl); $r['wcon']+=$pu*$ch; $r['wk']+=$pu*$co; $r['wkp']+=$pu*min($co,$pl); }
    elseif($pl>0){ $r['semPeso']++; }
  }
  return $r;
}
function dash_metricas(array $itens): array {
  $a=dash_agrega($itens); $peso=$a['wp']>0 && $a['nPlan']>0 && $a['nPeso']/$a['nPlan']>=0.8;
  $pl=$peso?$a['wp']:$a['qp']; $ch=$peso?$a['wc']:$a['qc']; $chRaw=$peso?$a['wcon']:$a['qcon']; $co=$peso?$a['wk']:$a['qk']; $cop=$peso?$a['wkp']:$a['qkp'];
  return ['n'=>$a['n'],'falta'=>$a['falta'],'base'=>$peso?'peso':'quantidade','semPeso'=>$peso?($a['nPlan']-$a['nPeso']):0,
    'planejado'=>$pl,'chegou'=>$ch,'chegouTotal'=>$chRaw,'consumido'=>$co,
    'pctChegou'=>$pl>0?min(100,$ch/$pl*100):0,'consChegou'=>$chRaw>0?min(100,$co/$chRaw*100):0,'consPlan'=>$pl>0?min(100,$cop/$pl*100):0,
    'saldo'=>max(0,$chRaw-$co),'falta_q'=>max(0,$pl-$ch)];
}
function dash_fmt(float $v,string $base): string { return $base==='peso' ? number_format($v/1000,$v>=1000?0:1,',','.').' t' : number_format($v,0,',','.').' un'; }
function dash_barra(string $rot,float $pct,string $cls=''): string { $p=max(0,min(100,$pct)); return '<div class="dm-lin"><div><span>'.h($rot).'</span><b>'.dsh_p($pct).'</b></div><div class="dm-bar"><i class="'.$cls.'" style="width:'.round($p,1).'%"></i></div></div>'; }


// ---------------------------------------------------------------- gráficos (SVG no servidor, uma série por cartão, dica ao passar o mouse)
function dsh_meses($comp,$n){ $tz=new DateTimeZone('America/Sao_Paulo'); $out=[]; $d=new DateTimeImmutable($comp.'-01',$tz); for($i=$n-1;$i>=0;$i--){ $m=$d->modify("-$i months"); $out[]=$m->format('Y-m'); } return $out; }
function dsh_mesrot($ym){ $r=['','jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez']; return $r[(int)substr($ym,5,2)].'/'.substr($ym,2,2); }
// colunas verticais: $pts = [[rótulo, valor, dica], …]; destaque = índice da coluna em cor cheia (as outras ficam mais claras)
function dsh_colunas(array $pts,$fmt,$titulo,$destaque=null){
  if(!$pts || max(array_map(fn($p)=>(float)$p[1],$pts))<=0) return '<p class="db-gvazio">Sem lançamentos no período.</p>';
  $W=300; $H=104; $base=84; $topo=16; $n=count($pts); $max=max(array_map(fn($p)=>(float)$p[1],$pts)); $gap=$n>20?2:6; $bw=($W-($n-1)*$gap)/$n;
  $svg='<svg class="db-graf" viewBox="0 0 '.$W.' '.$H.'" role="img" aria-label="'.h($titulo).'"><line x1="0" x2="'.$W.'" y1="'.$base.'" y2="'.$base.'" class="g-base"/>';
  $passo=$n>12?(int)ceil($n/8):1; $rotMax=false;
  foreach($pts as $i=>$p){
    $v=(float)$p[1]; $hh=$max>0?($v/$max)*($base-$topo):0; $x=$i*($bw+$gap); $y=$base-$hh; $forte=$destaque===null || $destaque===$i;
    $svg.='<g><title>'.h($p[2]).'</title><rect x="'.round($x,1).'" y="'.$topo.'" width="'.round($bw,1).'" height="'.($base-$topo).'" fill="transparent"/>';
    if($hh>0.5){ $r=min(4,$bw/2,$hh); $svg.='<path class="g-bar'.($forte?'':' g-fraca').'" d="M'.round($x,1).' '.$base.'V'.round($y+$r,1).'Q'.round($x,1).' '.round($y,1).' '.round($x+$r,1).' '.round($y,1).'H'.round($x+$bw-$r,1).'Q'.round($x+$bw,1).' '.round($y,1).' '.round($x+$bw,1).' '.round($y+$r,1).'V'.$base.'Z"/>'; }
    if($i%$passo===0 || $i===$n-1) $svg.='<text x="'.round($x+$bw/2,1).'" y="'.($base+13).'" class="g-eixo">'.h($p[0]).'</text>';
    if(($destaque===$i || ($destaque===null && $v===$max && empty($rotMax) && ($rotMax=true))) && $v>0) { $cx=$x+$bw/2; $anc=$cx>$W*0.7?'end':($cx<$W*0.3?'start':'middle'); $tx=$anc==='end'?$x+$bw:($anc==='start'?$x:$cx); $svg.='<text x="'.round($tx,1).'" y="'.round(max(11,$y-4),1).'" class="g-val" text-anchor="'.$anc.'">'.h($fmt($v)).'</text>'; }
    $svg.='</g>';
  }
  return $svg.'</svg>';
}
// colunas verticais com o valor em cima de CADA coluna (para poucas categorias: empresas, tipos, situações)
// $pts = [[rótulo, valor, dica, cor opcional], …]; $max = topo da escala (null = maior valor); $rotulos = mostrar o nome embaixo
function dsh_vcat(array $pts,$fmt,$titulo,$max=null,$rotulos=true){
  if(!$pts) return '<p class="db-gvazio">Sem lançamentos no período.</p>';
  $n=count($pts); $W=300; $H=$rotulos?112:96; $topo=14; $base=$rotulos?90:88;
  $mx=$max!==null?(float)$max:max(array_map(fn($p)=>(float)$p[1],$pts)); if($mx<=0) $mx=1;
  $gap=$n>6?6:14; $bw=min(54,($W-($n-1)*$gap)/$n); $larg=$n*$bw+($n-1)*$gap; $x0=($W-$larg)/2;
  $svg='<svg class="db-graf" viewBox="0 0 '.$W.' '.$H.'" role="img" aria-label="'.h($titulo).'"><line x1="0" x2="'.$W.'" y1="'.$base.'" y2="'.$base.'" class="g-base"/>';
  foreach($pts as $i=>$p){
    $v=(float)$p[1]; $hh=max(0,min(1,$v/$mx))*($base-$topo); $x=$x0+$i*($bw+$gap); $y=$base-$hh; $cor=$p[3]??null;
    $svg.='<g><title>'.h($p[2]).'</title><rect x="'.round($x,1).'" y="'.$topo.'" width="'.round($bw,1).'" height="'.($base-$topo).'" fill="transparent"/>';
    if($max!==null) $svg.='<rect x="'.round($x,1).'" y="'.$topo.'" width="'.round($bw,1).'" height="'.($base-$topo).'" class="g-trilho" rx="3"/>';
    if($hh>0.5){ $r=min(4,$bw/2,$hh); $svg.='<path class="g-bar"'.($cor?' style="fill:'.h($cor).'"':'').' d="M'.round($x,1).' '.$base.'V'.round($y+$r,1).'Q'.round($x,1).' '.round($y,1).' '.round($x+$r,1).' '.round($y,1).'H'.round($x+$bw-$r,1).'Q'.round($x+$bw,1).' '.round($y,1).' '.round($x+$bw,1).' '.round($y+$r,1).'V'.$base.'Z"/>'; }
    $svg.='<text x="'.round($x+$bw/2,1).'" y="'.round(max(10,$y-4),1).'" class="g-val" text-anchor="middle">'.h($fmt($v)).'</text>';
    if($rotulos){ $rot=(string)$p[0]; $lim=max(5,(int)floor(($bw+$gap)/5.2)); if(mb_strlen($rot)>$lim) $rot=mb_substr($rot,0,$lim-1).'…'; $svg.='<text x="'.round($x+$bw/2,1).'" y="'.($base+13).'" class="g-eixo">'.h($rot).'</text>'; }
    $svg.='</g>';
  }
  return $svg.'</svg>';
}
// percentuais em colunas verticais (0 a 100%): $linhas = [[rótulo, %, dica], …]
function dsh_barras(array $linhas){
  return dsh_vcat(array_map(fn($l)=>[$l[0],max(0,(float)$l[1]),$l[2]],$linhas),fn($v)=>dsh_p($v),'Percentual por categoria',100);
}
// quantidade por situação em colunas verticais coloridas, com legenda: $partes = [[rótulo, n, cor], …]
function dsh_pilha(array $partes){
  $tot=array_sum(array_map(fn($p)=>$p[1],$partes)); if($tot<=0) return '';
  $o=dsh_vcat(array_map(fn($p)=>[$p[0],(int)$p[1],$p[0].': '.(int)$p[1],$p[2]],$partes),fn($v)=>dsh_n($v),'Quantidade por situação',null,false);
  $o.='<div class="db-leg">'; foreach($partes as $p){ $o.='<span><i style="background:'.$p[2].'"></i>'.h($p[0]).' <b>'.(int)$p[1].'</b></span>'; } return $o.'</div>';
}

$areas=[];      // cartões por área
$atencao=[];    // pontos de atenção (só o que pede ação)
$falhas=[];     // área que não pôde ser lida (não derruba a tela)
$add=function($area,$titulo,$txt,$n,$tom,$href) use (&$atencao){ if($n>0) $atencao[]=compact('area','titulo','txt','n','tom','href'); };

$M=null; try { $M=montar_modelo(); } catch(Throwable $e) { $falhas[]='dados da obra'; }
$T=$M['tabelas']??[];

// ================================================================ PRODUÇÃO (% físico da obra pelos lançamentos das empresas)
// % físico de cada empresa = avanço lançado de cada atividade do catálogo (limitado a 100%) × peso, ponderado pelo valor de cada item
// no contrato dela (a mesma conta da linha "TOTAL DO CONTRATO" de Lançamentos e da Medição). Média geral = média simples das empresas;
// junto aparece a média ponderada pelo valor de contrato de cada uma.
if($pode('producao')) try {
  $medP=dashobras_medicao(obra_atual_id(),array_values(array_unique([$ateComp,$fimMesAnt])));
  if(!empty($medP['vazio'])) throw new RuntimeException('sem catálogo');
  $avP=function_exists('bm_avanco_cfg')?bm_avanco_cfg():[];   // fiscalização (ESTRUTURA MONTAGENS) é medida pelo avanço das montadoras: não entra na média do % físico (contaria duas vezes)
  $pe=function($dt) use ($medP,$emp,$avP){ $o=[]; foreach(($medP['por_data'][$dt]['por_empresa']??[]) as $k=>$v){ if((float)($v['contrato']??0)<=0) continue; if(isset($avP[$k])) continue; if($emp!=='' && dsh_norm($k)!==dsh_norm($emp)) continue; $o[$k]=$v; } return $o; };
  $agoraP=$pe($ateComp); $antP=$pe($fimMesAnt);
  // Empresa que cedeu saldo para outra (Medição › Transferir saldo): o catálogo dela encolheu, então o % sobre o contrato atual sobe sem
  // ela ter feito mais. Vale o contrato dela antes da transferência = contrato atual + valor cedido (pelo preço dela).
  $transfP=json_decode((string)sistema_ler('bm_transferencias','[]'),true); if(!is_array($transfP)) $transfP=[];
  $cedido=function($k,$v) use ($transfP){ $t=0.0; $fb=(int)($v['foto_bm']??0);
    foreach($transfP as $r){ if(empty($r['ajustado'])||dsh_norm($r['de']??'')!==dsh_norm($k)) continue; if($fb>0 && (int)($r['bm']??0)>=$fb) continue;
      $vd=0.0; foreach(($r['linhas']??[]) as $l) $vd+=(float)($l['valor_de']??0); $t+=$vd>0?$vd:(float)($r['total_de']??0); }
    return $t; };
  $baseE=fn($k,$v)=>(float)$v['contrato']+$cedido($k,$v);
  $pctE=fn($k,$v)=>$baseE($k,$v)>0?(float)$v['medido']/$baseE($k,$v)*100:0.0;
  $listaP=[]; foreach($agoraP as $k=>$v){ $listaP[$k]=['pct'=>$pctE($k,$v),'ant'=>isset($antP[$k])?$pctE($k,$antP[$k]):0.0,'v'=>$v,'ced'=>$cedido($k,$v)]; }
  uasort($listaP,fn($a,$b)=>$b['pct']<=>$a['pct']);
  $nP=count($listaP);
  $media=$nP?array_sum(array_column($listaP,'pct'))/$nP:0.0; $mediaAnt=$nP?array_sum(array_column($listaP,'ant'))/$nP:0.0;
  $somaC=array_sum(array_map(fn($x)=>(float)$x['v']['contrato'],$listaP)); $somaM=array_sum(array_map(fn($x)=>(float)$x['v']['medido'],$listaP));
  $pond=$somaC>0?$somaM/$somaC*100:0.0;
  $atv=array_sum(array_map(fn($x)=>(int)($x['v']['ativ']??0),$listaP)); $atvOk=array_sum(array_map(fn($x)=>(int)($x['v']['ativ_ok']??0),$listaP)); $atvIni=array_sum(array_map(fn($x)=>(int)($x['v']['ativ_ini']??0),$listaP));
  $pp=fn($v)=>($v>=0?'+':'').number_format($v,1,',','.').' p.p.';
  $linP=[];
  if($emp===''){ $linP[]=['Ponderado pelo valor do contrato de cada empresa',dsh_p($pond),dsh_url('lanc'),'']; }
  $linP[]=['Avanço físico em '.$compNome,$pp($media-$mediaAnt),dsh_url('lanc'),''];
  $linP[]=['Atividades concluídas · em andamento · total',dsh_n($atvOk).' · '.dsh_n(max(0,$atvIni-$atvOk)).' · '.dsh_n($atv),dsh_url('lanc'),''];
  foreach($listaP as $k=>$x){ if($x['ced']>0) $linP[]=[$k.': cedeu '.dsh_rs($x['ced']).' do contrato (transferência de saldo)','contrato considerado '.dsh_rs((float)$x['v']['contrato']+$x['ced']),dsh_url('bm'),'']; }
  if($nP>1){ $ult=array_key_last($listaP); $linP[]=['Empresa com menor avanço',$ult.' · '.dsh_p($listaP[$ult]['pct']),dsh_url('lanc'),'']; }
  $areas[]=['id'=>'prod','nome'=>'Produção','sub'=>'Avanço físico pelos lançamentos','ico'=>'▲','aba'=>'lanc',
    'prin'=>['rot'=>$emp!==''?'% físico da empresa '.$emp:'% físico da obra · média geral das empresas','val'=>dsh_p($media),'barra'=>$media,
      'sub'=>$emp!==''?'lançamentos até '.dsh_br($ateComp):'média de '.$nP.' empresa(s) · lançamentos até '.dsh_br($ateComp),'href'=>dsh_url('lanc')],
    'lin'=>$linP,
    'graf'=>$listaP?['tit'=>'% físico por empresa','html'=>dsh_barras(array_map(fn($k,$x)=>[$k,$x['pct'],$k.': '.dsh_p($x['pct']).' físico · '.(int)($x['v']['ativ_ok']??0).' de '.(int)($x['v']['ativ']??0).' atividades concluídas · '.$pp($x['pct']-$x['ant']).' em '.$compNome],array_keys($listaP),array_values($listaP)))]:null,
    'nota'=>'% físico de cada empresa = avanço lançado em cada atividade do catálogo (Lançamentos e apontamentos, até 100%) pesado pelo valor da atividade no contrato dela, igual à linha "TOTAL DO CONTRATO" de Lançamentos. Empresa que transferiu saldo para outra é medida sobre o contrato de antes da transferência (contrato atual + valor cedido), para o saldo que saiu não aumentar o % dela. A média geral dá o mesmo peso a cada empresa.',
    'links'=>[['Lançamentos',dsh_url('lanc')],['Apontar montagem',dsh_url('apont')],['Painel de produtividade',dsh_url('painel')]]];
} catch(Throwable $e) { if($e->getMessage()==='sem catálogo') $areas[]=['id'=>'prod','nome'=>'Produção','sub'=>'Avanço físico pelos lançamentos','ico'=>'▲','aba'=>'lanc','prin'=>['rot'=>'% físico da obra','val'=>'—','sub'=>'catálogo de atividades ainda não cadastrado','href'=>dsh_url('lanc')],'lin'=>[],'graf'=>null,'nota'=>'O % físico usa o catálogo de atividades de cada empresa (Medição › Catálogo).','links'=>[['Lançamentos',dsh_url('lanc')]]]; else $falhas[]='Produção'; }

// ================================================================ SUPRIMENTOS
$porTipo=[]; $geralMat=null; $mj=null; $naoJoist=[];
if($pode('suprimentos')) try {
  $EP=estoque_planilha_ler() ?: [];
  $materiais=array_values(array_filter($EP['materiais']??[],'is_array'));
  require_once __DIR__.'/inc/fixadores_conciliacao.php'; require_once __DIR__.'/inc/estrutura_conciliacao.php';
  $materiais=fxc_aplicar_materiais($materiais,carregar_fixadores_projeto());
  $materiais=est_aplicar_materiais($materiais,carregar_estrutura_projeto());
  $tipos=[]; foreach($materiais as $x){ $t=strtoupper(trim((string)($x['tipo_material']??''))) ?: 'OUTROS'; $tipos[$t][]=$x; }
  $geralMat=dash_metricas($materiais); $mj=dash_metricas($tipos['JOIST']??[]);
  foreach($tipos as $t=>$its){ $porTipo[$t]=dash_metricas($its); } uasort($porTipo,fn($a,$b)=>$b['planejado']<=>$a['planejado']);
  $naoJoist=array_filter($porTipo,fn($k)=>$k!=='JOIST',ARRAY_FILTER_USE_KEY);
  // remessas: prevista vencida sem chegada; a chegar em 7 dias; chegadas na competência
  $remVenc=[]; $remSemana=0; $remMes=0;
  foreach(($EP['remessas']['datas']??[]) as $nome=>$dt){
    $prev=dsh_iso($dt['prevista_chegada']??''); $cheg=dsh_iso($dt['chegada_obra']??'');
    if($cheg!==''){ if($cheg>=$iniComp && $cheg<=$fimComp) $remMes++; continue; }
    if($prev!=='' && $prev<$hoje) $remVenc[]=['nome'=>$nome,'dias'=>dsh_dias($prev,$hoje)];
    elseif($prev!=='' && $prev<=$daqui7) $remSemana++;
  }
  usort($remVenc,fn($a,$b)=>$b['dias']<=>$a['dias']);
  // solicitações de material (Redmine): criada = em edição; finalizada = pronta, falta enviar
  $sol=['rascunho'=>0,'criada'=>0,'enviada_mes'=>0];
  try { foreach(q_global('SELECT situacao, enviado_em FROM sup_solicitacoes WHERE obra_id = ?',[obra_atual_id()])->fetchAll() as $s){
    if($s['situacao']==='rascunho') $sol['rascunho']++; elseif($s['situacao']==='criada') $sol['criada']++;
    elseif($s['situacao']==='enviada' && substr((string)$s['enviado_em'],0,7)===$comp) $sol['enviada_mes']++; } } catch(Throwable $e) { /* tabela ainda não criada: sem solicitações */ }
  $piorRem=$remVenc? ' (maior atraso: '.$remVenc[0]['nome'].', '.$remVenc[0]['dias'].' dia(s))' : '';
  $add('Suprimentos','Remessas atrasadas',count($remVenc).' remessa(s) com chegada prevista vencida e sem registro na obra'.$piorRem,count($remVenc),'vm',dsh_url('estrem'));
  $add('Suprimentos','Solicitações sem envio',$sol['criada'].' solicitação(ões) finalizada(s) aguardando envio ao Redmine',$sol['criada'],'am',dsh_url('estsol'));
  $areas[]=['id'=>'sup','nome'=>'Suprimentos','sub'=>'Materiais, remessas e solicitações','ico'=>'▤','aba'=>'estmat',
    'prin'=>$materiais?['rot'=>'Material recebido do planejado','val'=>dsh_p($geralMat['pctChegou']),'barra'=>$geralMat['pctChegou'],'sub'=>dash_fmt($geralMat['chegou'],$geralMat['base']).' de '.dash_fmt($geralMat['planejado'],$geralMat['base']).' (por '.$geralMat['base'].')','href'=>dsh_url('estmat')]
      :['rot'=>'Materiais cadastrados','val'=>'0','sub'=>'cadastre ou importe os materiais da obra','href'=>dsh_url('estmat')],
    'lin'=>[
      ['Itens com material faltando',dsh_n($geralMat['falta']??0).' de '.dsh_n($geralMat['n']??0),dsh_url('estmat'),($geralMat['falta']??0)>0?'am':''],
      ['Remessas atrasadas (sem chegada)',dsh_n(count($remVenc)),dsh_url('estrem'),$remVenc?'vm':''],
      ['Remessas previstas nos próximos 7 dias',dsh_n($remSemana),dsh_url('estrem'),''],
      ['Remessas que chegaram em '.$compNome,dsh_n($remMes),dsh_url('estrem'),''],
      ['Solicitações: em edição · finalizadas sem envio',$sol['rascunho'].' · '.$sol['criada'],dsh_url('estsol'),$sol['criada']?'am':''],
    ],
    'graf'=>$porTipo?['tit'=>'Material recebido por tipo','html'=>dsh_barras(array_map(fn($t,$m)=>[ucfirst(strtolower($t)),$m['pctChegou'],ucfirst(strtolower($t)).': '.dash_fmt($m['chegou'],$m['base']).' de '.dash_fmt($m['planejado'],$m['base']).' ('.$m['n'].' itens)'],array_slice(array_keys($porTipo),0,5),array_slice(array_values($porTipo),0,5)))]:null,
    'nota'=>'“Recebido” é limitado ao planejado de cada item; remessa atrasada = data prevista já passou e não há data de chegada na obra.',
    'links'=>[['Materiais',dsh_url('estmat')],['Remessas',dsh_url('estrem')],['Solicitação',dsh_url('estsol')]]];
} catch(Throwable $e) { $falhas[]='Suprimentos'; }

// ================================================================ CONSUMO (equipamentos e combustível)
if($pode('consumo') && $M) try {
  $usos=array_values(array_filter($T['usos']??[],fn($u)=>dsh_da_emp($u['empresa']??'',$emp) || $emp==='' ));
  $custo=0.0; $comb=0.0; $litros=0.0; $usados=[]; $diasUso=0; $porEq=[];
  foreach($usos as $u){
    $d=dsh_iso($u['data']??''); if($d<$iniComp || $d>$fimComp) continue;
    $c=(float)($u['custo']??0); $cb=(float)($u['custo_combustivel']??0);
    $custo+=$c; $comb+=$cb; $litros+=(float)($u['litros']??0);
    $eqN=trim((string)($u['equipamento']??'')); if($eqN!==''){ $usados[$eqN]=true; $porEq[$eqN]=($porEq[$eqN]??0)+$c+$cb; }
  }
  $meses=dsh_meses($comp,6); $porMes=array_fill_keys($meses,0.0);
  foreach($usos as $u){ $ym=substr(dsh_iso($u['data']??''),0,7); if(isset($porMes[$ym])) $porMes[$ym]+=(float)($u['custo']??0)+(float)($u['custo_combustivel']??0); }
  $grafCons=dsh_colunas(array_map(fn($ym)=>[dsh_mesrot($ym),$porMes[$ym],dsh_mesrot($ym).': '.dsh_rs($porMes[$ym])],$meses),fn($v)=>dsh_rs($v),"Equipamentos e combustível por mês",5);
  arsort($porEq); $topEq=$porEq? array_key_first($porEq) : '';
  $eqs=array_values(array_filter($T['equipamentos']??[],fn($e)=>strtoupper(trim((string)($e['situacao']??'')))!=='DESMOBILIZADO' && ($emp==='' || dsh_da_emp($e['responsavel']??'',$emp) || isset($usados[trim((string)($e['equipamento']??''))]))));
  $manut=count(array_filter($eqs,fn($e)=>strtoupper(trim((string)($e['situacao']??'')))==='MANUTENÇÃO' || strtoupper(trim((string)($e['situacao']??'')))==='MANUTENCAO'));
  $idsEq=array_flip(array_map(fn($e)=>(int)$e['linha'],$eqs)); $docVenc=0; $docAVencer=0;
  foreach(($T['equipamento_docs']??[]) as $d){ if(!isset($idsEq[(int)($d['equip_id']??0)])) continue; $v=dsh_iso($d['validade']??''); if($v==='') continue; if($v<$hoje)$docVenc++; elseif($v<=$daqui30)$docAVencer++; }
  $add('Consumo','Documentos de equipamento vencidos',$docVenc.' documento(s) (ART, laudo, plano de rigging…) com validade vencida',$docVenc,'vm',dsh_url('equip'));
  $total=$custo+$comb;
  $areas[]=['id'=>'cons','nome'=>'Consumo','sub'=>'Equipamentos e combustível','ico'=>'⚙','aba'=>'equip',
    'prin'=>['rot'=>'Equipamentos + combustível em '.$compNome,'val'=>dsh_rs($total),'sub'=>$topEq!==''?'maior custo: '.$topEq.' ('.dsh_rs($porEq[$topEq]).')':'sem lançamentos de uso na competência','href'=>dsh_url('equip')],
    'lin'=>[
      ['Custo de equipamentos',dsh_rs($custo),dsh_url('equip'),''],
      ['Combustível',dsh_n($litros,1).' L · '.dsh_rs($comb),dsh_url('equip'),''],
      ['Equipamentos usados no mês · ativos na obra',count($usados).' · '.count($eqs),dsh_url('equip'),''],
      ['Em manutenção',dsh_n($manut),dsh_url('equip'),$manut?'am':''],
      ['Documentos vencidos · a vencer em 30 dias',$docVenc.' · '.$docAVencer,dsh_url('equip'),$docVenc?'vm':($docAVencer?'am':'')],
    ],
    'graf'=>['tit'=>'Equipamentos + combustível — últimos 6 meses','html'=>$grafCons],
    'nota'=>'Valores lançados em Uso de equipamentos (custo + abastecimento). A locação mensal fixa entra no desconto da Medição, não aqui.',
    'links'=>[['Equipamentos',dsh_url('equip')],['Consumo físico',dsh_url('estcons')]]];
} catch(Throwable $e) { $falhas[]='Consumo'; }

// ================================================================ FINANCEIRO (medição e contas a pagar)
if($pode('financeiro')) try {
  $lin=[]; $prin=null;
  $mesesF=dsh_meses($comp,6); $datasF=[]; foreach($mesesF as $ym){ $datasF[$ym]=min($hoje,(new DateTimeImmutable($ym.'-01',$tz))->modify('last day of this month')->format('Y-m-d')); }
  $antes6=(new DateTimeImmutable($mesesF[0].'-01',$tz))->modify('-1 day')->format('Y-m-d');
  $med=dashobras_medicao(obra_atual_id(),array_values(array_unique(array_merge([$ateComp,$fimMesAnt,$antes6],array_values($datasF))))); $grafFin='';
  if(empty($med['vazio'])){
    $pick=function($pd) use ($emp){ if($emp==='') return ['m'=>(float)$pd['medido'],'c'=>null];
      foreach($pd['por_empresa'] as $k=>$v){ if(dsh_norm($k)===dsh_norm($emp)) return ['m'=>(float)$v['medido'],'c'=>(float)$v['contrato']]; } return ['m'=>0.0,'c'=>0.0]; };
    $a=$pick($med['por_data'][$ateComp]); $b=$pick($med['por_data'][$fimMesAnt]);
    $contrato=$a['c']??(float)$med['contrato']; $noMes=max(0,round($a['m']-$b['m'],2)); $pct=$contrato>0?$a['m']/$contrato*100:0;
    $prin=['rot'=>'Produção medida em '.$compNome,'val'=>dsh_rs($noMes),'sub'=>'acumulado '.dsh_rs($a['m']).' · '.dsh_p($pct).' do contrato','barra'=>$pct,'href'=>dsh_url('bm')];
    $ptsF=[]; $prev=$pick($med['por_data'][$antes6])['m']; foreach($datasF as $ym=>$dt){ $cur=$pick($med['por_data'][$dt])['m']; $v=max(0,round($cur-$prev,2)); $ptsF[]=[dsh_mesrot($ym),$v,dsh_mesrot($ym).': '.dsh_rs($v).' medidos']; $prev=$cur; }
    $grafFin=dsh_colunas($ptsF,fn($v)=>dsh_rs($v),'Produção medida por mês',5);
    $lin[]=['Contrato do catálogo da medição',dsh_rs($contrato),dsh_url('bm'),''];
    $lin[]=['Saldo a medir',dsh_rs(max(0,$contrato-$a['m'])),dsh_url('bm'),''];
  }
  $fech=array_values(array_filter($T['bm_fechamentos']??[],fn($f)=>substr(dsh_iso($f['fechado_em']??''),0,7)===$comp));
  $lin[]=['BMs fechados na competência',dsh_n(count($fech)).($fech?' ('.implode(', ',array_map(fn($f)=>$f['empresa'].' BM'.(int)$f['bm'],$fech)).')':''),dsh_url('bm'),''];
  // contas a pagar (dados internos da gestão: usuário de empresa não vê)
  $cpVenc=0; $cpPago=0.0; $cpPagas=0; $cpAVencer=0;
  if($emp==='') { try {
    $contas=q('SELECT * FROM contas_pagar WHERE ativo = 1')->fetchAll(); $pagas=[];
    foreach(q('SELECT conta_id, competencia, valor_pago FROM contas_pagar_baixas')->fetchAll() as $bx){ $pagas[(int)$bx['conta_id'].'|'.$bx['competencia']]=true; if($bx['competencia']===$comp){ $cpPago+=(float)$bx['valor_pago']; $cpPagas++; } }
    foreach($contas as $c){
      $ini=(string)$c['comp_inicio']; $fimC=(string)($c['comp_fim']??''); $unica=strtoupper((string)$c['recorrencia'])!=='MENSAL';
      for($m=new DateTimeImmutable($ini.'-01',$tz),$n=0; $m->format('Y-m')<=$comp && $n<120; $m=$m->modify('first day of next month'),$n++){
        $ym=$m->format('Y-m'); if($fimC!=='' && $ym>$fimC) break; if($unica && $ym!==$ini) break;
        if(isset($pagas[(int)$c['id'].'|'.$ym])) continue;
        $vm=(int)$c['venc_mes_seguinte']?$m->modify('first day of next month'):$m; $dia=min(max(1,(int)$c['dia_venc']),(int)$vm->format('t'));
        $venc=$vm->format('Y-m-').sprintf('%02d',$dia);
        if($venc<$hoje) $cpVenc++; elseif($venc<=$daqui7) $cpAVencer++;
      }
    }
  } catch(Throwable $e) { /* sem contas cadastradas */ }
    $lin[]=['Contas a pagar vencidas sem baixa',dsh_n($cpVenc),dsh_url('contaspagar'),$cpVenc?'vm':''];
    $lin[]=['Vencem nos próximos 7 dias',dsh_n($cpAVencer),dsh_url('contaspagar'),$cpAVencer?'am':''];
    $lin[]=['Pagamentos da competência',$cpPagas.' · '.dsh_rs($cpPago),dsh_url('contaspagar'),''];
    $add('Financeiro','Contas vencidas',$cpVenc.' conta(s) a pagar com vencimento passado e sem baixa',$cpVenc,'vm',dsh_url('contaspagar'));
  }
  $areas[]=['id'=>'fin','nome'=>'Financeiro','sub'=>'Medição (BM) e contas a pagar','ico'=>'R$','aba'=>'bm',
    'prin'=>$prin?:['rot'=>'Medição','val'=>'—','sub'=>'catálogo da medição ainda não cadastrado','href'=>dsh_url('bm')],
    'lin'=>$lin,
    'graf'=>!empty($grafFin)?['tit'=>'Produção medida por mês — últimos 6 meses','html'=>$grafFin]:null,
    'nota'=>'Produção medida = avanço lançado × valor do catálogo do BM, antes dos descontos (sinal, equipamentos, alimentação). O valor a faturar fica no Boletim.',
    'links'=>array_values(array_filter([['Medição (BM)',dsh_url('bm')],$emp===''?['Contas a pagar',dsh_url('contaspagar')]:null,['Custos por atividade',dsh_url('custosativ')]]))];
} catch(Throwable $e) { $falhas[]='Financeiro'; }

// ================================================================ GESTÃO (impactos, efetivo e tarefas)
if($pode('gestao') && $M) try {
  $imp=$M['impactos']??[]; $aberto=0; $abertoVelho=0; $noMes=0; $solMes=0;
  foreach($imp as $i){ $d=dsh_iso($i['data']??''); $s=dsh_iso($i['solucionado']??'') ?: trim((string)($i['solucionado']??''));
    if($d!=='' && substr($d,0,7)===$comp) $noMes++;
    if($s===''){ $aberto++; if($d!=='' && dsh_dias($d,$hoje)>7) $abertoVelho++; } elseif(substr((string)$s,0,7)===$comp) $solMes++; }
  $ef=array_values(array_filter($T['dp_efetivo']??[],fn($l)=>dsh_da_emp($l['empresa']??'',$emp)));
  $porDia=[]; foreach($ef as $l){ $d=dsh_iso($l['data']??''); if($d!=='') $porDia[$d]=($porDia[$d]??0)+(float)($l['quantidade']??0); }
  ksort($porDia); $ultDia=$porDia? array_key_last($porDia) : ''; $diasMes=array_filter($porDia,fn($k)=>substr($k,0,7)===$comp,ARRAY_FILTER_USE_KEY);
  $mediaMes=$diasMes? array_sum($diasMes)/count($diasMes) : 0; $picoMes=$diasMes? max($diasMes) : 0;
  $grafEf=$diasMes?dsh_colunas(array_map(fn($d,$v)=>[substr($d,8,2),$v,dsh_br($d).': '.dsh_n($v).' pessoas'],array_keys($diasMes),array_values($diasMes)),fn($v)=>dsh_n($v).' pessoas','Efetivo por dia no mês'):'';
  $tAtras=0; $tProx=0;
  try { foreach(q_global("SELECT data_fim FROM tarefas WHERE responsavel_id = ? AND status IN ('pendente','andamento')",[(int)$eu['id']])->fetchAll() as $t){ $f=substr((string)$t['data_fim'],0,10); if($f==='') continue; if($f<$hoje)$tAtras++; elseif($f<=$daqui7)$tProx++; } } catch(Throwable $e) { }
  $add('Gestão','Impactos em aberto',$aberto.' impacto(s) sem solução'.($abertoVelho?' ('.$abertoVelho.' há mais de 7 dias)':''),$aberto,$abertoVelho?'vm':'am',dsh_url('impactos'));
  $add('Gestão','Suas tarefas atrasadas',$tAtras.' tarefa(s) sua(s) com prazo vencido',$tAtras,'vm',dsh_url('tarefas'));
  $semEfetivo=$ultDia!=='' && dsh_dias($ultDia,$hoje)>3 && $comp===$agora->format('Y-m');
  $areas[]=['id'=>'ges','nome'=>'Gestão','sub'=>'Impactos, efetivo e tarefas','ico'=>'◇','aba'=>'impactos',
    'prin'=>['rot'=>'Impactos em aberto','val'=>dsh_n($aberto),'sub'=>$abertoVelho?$abertoVelho.' aberto(s) há mais de 7 dias':'nenhum aberto há mais de 7 dias','tom'=>$aberto?($abertoVelho?'vm':'am'):'vd','href'=>dsh_url('impactos')],
    'lin'=>[
      ['Impactos registrados · solucionados no mês',$noMes.' · '.$solMes,dsh_url('impactos'),''],
      ['Efetivo do último lançamento'.($ultDia?' ('.dsh_br($ultDia).')':''),$ultDia?dsh_n($porDia[$ultDia]).' pessoas':'sem lançamento',dsh_url('dp'),$semEfetivo?'am':''],
      ['Efetivo médio · pico no mês',$diasMes?dsh_n($mediaMes,1).' · '.dsh_n($picoMes):'—',dsh_url('dp'),''],
      ['Suas tarefas: atrasadas · vencem em 7 dias',$tAtras.' · '.$tProx,dsh_url('tarefas'),$tAtras?'vm':($tProx?'am':'')],
    ],
    'graf'=>$grafEf?['tit'=>'Efetivo por dia em '.$compNome,'html'=>$grafEf]:null,
    'nota'=>$semEfetivo?'Efetivo sem lançamento há '.dsh_dias($ultDia,$hoje).' dias: confira o Pessoal.':'Impactos lançados à mão; os automáticos de remessa ficam no detalhe da aba Impactos.',
    'links'=>[['Impactos',dsh_url('impactos')],['Pessoal',dsh_url('dp')],['Tarefas',dsh_url('tarefas')]]];
} catch(Throwable $e) { $falhas[]='Gestão'; }

// ================================================================ QUALIDADE (não conformidades e checklist)
if($pode('qualidade') && $M) try {
  $ncs=$T['nao_conformidades']??[]; $q=['aberta'=>0,'andamento'=>0,'respondida'=>0,'concluida'=>0]; $atras=0; $graves=0; $concMes=0; $novasMes=0;
  foreach($ncs as $n){ $s=(string)($n['situacao']??'aberta'); if(!isset($q[$s])) $s='aberta'; $q[$s]++;
    $p=dsh_iso($n['prazo']??''); if(in_array($s,['aberta','andamento'],true) && $p!=='' && $p<$hoje) $atras++;
    if($s!=='concluida' && in_array(strtoupper((string)($n['gravidade']??'')),['ALTA','CRÍTICA','CRITICA'],true)) $graves++;
    if($s==='concluida' && substr(dsh_iso($n['encerrada_em']??''),0,7)===$comp) $concMes++;
    if(substr(dsh_iso($n['data']??''),0,7)===$comp) $novasMes++; }
  $abertas=$q['aberta']+$q['andamento']+$q['respondida'];
  $lin=[
    ['Aguardando resposta da empresa · atrasadas',($q['aberta']+$q['andamento']).' · '.$atras,dsh_url('qualidade',['sub'=>'nc','sit'=>$atras?'atrasada':'aberta']),$atras?'vm':''],
    ['Respondidas aguardando aprovação',dsh_n($q['respondida']),dsh_url('qualidade',['sub'=>'nc','sit'=>'respondida']),$q['respondida']?'az':''],
    ['Graves em aberto (alta/crítica)',dsh_n($graves),dsh_url('qualidade',['sub'=>'nc','sit'=>'graves']),$graves?'vm':''],
    ['Registradas · concluídas no mês',$novasMes.' · '.$concMes,dsh_url('qualidade',['sub'=>'nc']),''],
  ];
  $add('Qualidade','NCs com resposta atrasada',$atras.' não conformidade(s) com prazo de resposta vencido',$atras,'vm',dsh_url('qualidade',['sub'=>'nc','sit'=>'atrasada']));
  if($emp==='') $add('Qualidade','Respostas para aprovar',$q['respondida'].' NC(s) respondida(s) aguardando a análise da gerenciadora',$q['respondida'],'az',dsh_url('qualidade',['sub'=>'nc','sit'=>'respondida']));
  // checklist da CMM: só para quem tem acesso a ele (gestão ou a própria CMM)
  try {
    require_once __DIR__.'/inc/checklist.php';
    $recs=qualidade_na_obra(function() use ($eu){ qc_access($eu); qc_schema(); return qc_consolidar_ruas(qc_records(qc_rows())); });
    $loc=0; $lib=0; foreach($recs as $r){ if(!in_array($r['mapa']??'',['vertical','horizontal','ruas'],true) || empty($r['itens'])) continue; $loc++; if(qc_status($r['itens'])==='liberado') $lib++; }
    $chkAtras=count(qc_atrasados($recs,$hoje));
    if($loc){ $lin[]=['Checklist CMM: locais liberados · itens atrasados',$lib.' de '.$loc.' · '.$chkAtras,dsh_url('qualidade',['sub'=>'checklist']),$chkAtras?'vm':''];
      $add('Qualidade','Checklist atrasado',$chkAtras.' item(ns) de fixação, torque ou pintura além do prazo',$chkAtras,'vm',dsh_url('qualidade',['sub'=>'checklist'])); }
  } catch(Throwable $e) { /* sem acesso ao checklist ou checklist ainda vazio */ }
  $grafQual=dsh_pilha([['Aguardando resposta',$q['aberta'],'#dc2626'],['Em andamento',$q['andamento'],'#93c5fd'],['Respondida (aprovar)',$q['respondida'],'#2563eb'],['Concluída',$q['concluida'],'#16a34a']]);
  $areas[]=['id'=>'qual','nome'=>'Qualidade','sub'=>'Não conformidades e checklist','ico'=>'✓','aba'=>'qualidade',
    'prin'=>['rot'=>'Não conformidades em aberto','val'=>dsh_n($abertas),'sub'=>dsh_n($q['concluida']).' concluída(s) de '.dsh_n(count($ncs)).' registrada(s)','tom'=>$atras?'vm':($abertas?'am':'vd'),'barra'=>count($ncs)?$q['concluida']/count($ncs)*100:null,'href'=>dsh_url('qualidade',['sub'=>'nc','sit'=>'pendente'])],
    'lin'=>$lin,
    'graf'=>$grafQual?['tit'=>'Não conformidades por situação','html'=>$grafQual]:null,
    'nota'=>'NC com mais de uma empresa conta uma vez. Respondida = a empresa enviou a resposta e falta a aprovação da gerenciadora.',
    'links'=>[['Não conformidades',dsh_url('qualidade',['sub'=>'nc'])],['Dashboard de qualidade',dsh_url('qualidade',['sub'=>'dashboard'])]]];
} catch(Throwable $e) { $falhas[]='Qualidade'; }

// ================================================================ SESMT (ocorrências, ASO e treinamentos)
if($pode('sesmt')) try {
  require_once __DIR__.'/inc/sesmt_modelo.php';
  if(sesmt_pode_ver($eu)){
    sesmt_garantir_esquema();
    $oc=sesmt_ocorrencias_dados(); $pend=0; $atr=0; $mes=0; $ultAc='';
    foreach($oc as $o){ if($o['situacao']!=='Tratada') $pend++; if($o['situacao']==='Atrasada') $atr++; if(substr((string)$o['data'],0,7)===$comp) $mes++; if($o['familia']==='Acidente' && $o['data']>$ultAc) $ultAc=substr((string)$o['data'],0,10); }
    $mesesS=dsh_meses($comp,6); $ocM=array_fill_keys($mesesS,0); foreach($oc as $o){ $ym=substr((string)$o['data'],0,7); if(isset($ocM[$ym])) $ocM[$ym]++; }
    $grafSes=array_sum($ocM)?dsh_colunas(array_map(fn($ym)=>[dsh_mesrot($ym),$ocM[$ym],dsh_mesrot($ym).': '.$ocM[$ym].' ocorrência(s)'],$mesesS),fn($v)=>dsh_n($v),'Ocorrências por mês',5):'';
    $lin=[
      ['Ações corretivas atrasadas',dsh_n($atr),dsh_url('sesmtocorr'),$atr?'vm':''],
      ['Ocorrências registradas no mês',dsh_n($mes),dsh_url('sesmtocorr'),''],
      ['Dias sem acidente',$ultAc?dsh_n(max(0,dsh_dias($ultAc,$hoje))).' (último em '.dsh_br($ultAc).')':'nenhum acidente registrado',dsh_url('sesmtocorr'),''],
    ];
    if(sesmt_escopo_empresa()===''){   // ASO e treinamentos: visão geral da gestão
      $P=sesmt_painel();
      $lin[]=['ASO vencidos · a vencer',(int)($P['aso']['vencidos']??0).' · '.(int)($P['aso']['a_vencer']??0),dsh_url('dp',['reg'=>'aso']),($P['aso']['vencidos']??0)?'vm':''];
      $lin[]=['Treinamentos vencidos · a vencer',(int)($P['trein']['vencidos']??0).' · '.(int)($P['trein']['a_vencer']??0),dsh_url('dp',['reg'=>'treinamentos']),($P['trein']['vencidos']??0)?'vm':''];
      $add('SESMT','ASO vencidos',(int)($P['aso']['vencidos']??0).' colaborador(es) com ASO vencido',(int)($P['aso']['vencidos']??0),'vm',dsh_url('dp',['reg'=>'aso']));
    }
    $add('SESMT','Ações de segurança atrasadas',$atr.' desvio(s)/incidente(s) com prazo vencido e sem conclusão',$atr,'vm',dsh_url('sesmtocorr'));
    $areas[]=['id'=>'ses','nome'=>'SESMT','sub'=>'Segurança, ocorrências e ações corretivas','ico'=>'+','aba'=>'sesmtocorr',
      'prin'=>['rot'=>'Ocorrências pendentes','val'=>dsh_n($pend),'sub'=>'acidentes não concluídos + desvios e incidentes sem conclusão','tom'=>$atr?'vm':($pend?'am':'vd'),'href'=>dsh_url('sesmtocorr')],
      'lin'=>$lin,
      'graf'=>$grafSes?['tit'=>'Ocorrências registradas — últimos 6 meses','html'=>$grafSes]:['tit'=>'Ocorrências registradas — últimos 6 meses','html'=>'<p class="db-gvazio">Nenhuma ocorrência nos últimos 6 meses.</p>'],
      'nota'=>'Acidentes, desvios e incidentes conforme o vínculo empresarial do usuário. ASO e treinamentos abrem em Gestão › Pessoal.',
      'links'=>[['Ocorrências',dsh_url('sesmtocorr')],['Pessoal (ASO e treinamentos)',dsh_url('dp',['reg'=>'aso'])]]];
  }
} catch(Throwable $e) { $falhas[]='SESMT'; }

$ordem=['vm'=>0,'am'=>1,'az'=>2];
usort($atencao,fn($a,$b)=>($ordem[$a['tom']]??3)<=>($ordem[$b['tom']]??3) ?: $b['n']<=>$a['n']);

$titulo=$eu['perfil']==='admin'?'Dashboard Geral':'Meu Dashboard';
pagina_inicio($titulo, true);
$corP=cor_segura($obra['cor_primaria']??'',global_ler('cor_primaria','#d97706')); $corS=cor_segura($obra['cor_secundaria']??'',global_ler('cor_secundaria','#111827'));
echo '<style>body{--marca:'.h($corP).';--marca2:'.h($corS).'}</style>'.cabecalho_sistema_html($eu,$obra,'dashboard');
$uiOcultosDash=ui_ocultos_usuario($eu);
$COR=['prod'=>'#0369a1','sup'=>'#2563eb','cons'=>'#d97706','fin'=>'#047857','ges'=>'#7c3aed','qual'=>'#0f766e','ses'=>'#b91c1c'];
?>
<style>
.db-cab{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:6px}
.db-cab small{display:block;font-size:.7rem;letter-spacing:.12em;text-transform:uppercase;color:var(--fg2);font-weight:700}
.db-cab h2{margin:2px 0 4px;font-size:1.55rem}.db-cab .nota{margin:0}
.db-comp{display:flex;align-items:flex-end;gap:8px}.db-comp label{font-size:.72rem;color:var(--fg2);display:flex;flex-direction:column;gap:4px}
.db-comp input{font:inherit;padding:8px 10px;border:1px solid var(--linha-forte,var(--linha));border-radius:8px;background:var(--card);color:var(--fg)}
.db-info{color:var(--fg2);font-size:.8rem;margin:10px 0 18px}
.db-sec{display:flex;justify-content:space-between;align-items:baseline;margin:6px 0 10px}.db-sec h3{margin:0;font-size:.82rem;letter-spacing:.08em;text-transform:uppercase}.db-sec span{font-size:.75rem;color:var(--fg2)}
.db-at{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px;margin-bottom:24px}
.db-at a{display:flex;gap:12px;align-items:center;padding:12px 14px;background:var(--card);border:1px solid var(--linha);border-left:5px solid #94a3b8;border-radius:10px;text-decoration:none;color:var(--fg);box-shadow:var(--sombra)}
.db-at a:hover{transform:translateY(-1px);border-color:var(--linha-forte,var(--linha))}
.db-at a.vm{border-left-color:#dc2626}.db-at a.am{border-left-color:#d97706}.db-at a.az{border-left-color:#2563eb}
.db-at b.n{flex:0 0 38px;height:38px;border-radius:9px;display:grid;place-items:center;font-size:1.05rem;background:#fde8e6;color:#b42318}
.db-at a.am b.n{background:#fef3c7;color:#92400e}.db-at a.az b.n{background:#e8f0fe;color:#1e40af}
.db-at div{flex:1;min-width:0}.db-at div span{display:block;font-weight:700;font-size:.88rem}.db-at div small{display:block;color:var(--fg2);font-size:.76rem;margin-top:2px}
.db-at em{font-style:normal;font-size:.68rem;color:var(--fg2);text-transform:uppercase;letter-spacing:.06em}
.db-ok{padding:14px 16px;border:1px solid var(--linha);border-left:5px solid #16a34a;border-radius:10px;background:var(--card);margin-bottom:24px;color:var(--fg2)}
.db-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
@media(max-width:1200px){.db-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:760px){.db-grid{grid-template-columns:1fr}}
.db-card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--linha);border-top:4px solid var(--ac);border-radius:14px;padding:16px 18px;box-shadow:var(--sombra)}
.db-card header{display:flex;gap:12px;align-items:center;margin-bottom:14px}
.db-card header a.ic{flex:0 0 40px;height:40px;border-radius:10px;border:1.5px solid var(--ac);color:var(--ac);display:grid;place-items:center;font-weight:800;text-decoration:none}
.db-card header div{flex:1}.db-card header h4{margin:0;font-size:.95rem;letter-spacing:.06em;text-transform:uppercase}.db-card header small{color:var(--fg2);font-size:.76rem}
.db-card header a.ir{color:var(--fg2);text-decoration:none;font-size:1.05rem}
.db-prin{display:block;text-decoration:none;color:inherit;padding:6px 0 12px;border-bottom:1px solid var(--linha)}
.db-prin span{font-size:.8rem;color:var(--fg2)}.db-prin b{display:block;font-size:1.9rem;font-weight:850;color:var(--ac);line-height:1.15;margin:2px 0}
.db-prin b.vm{color:#dc2626}.db-prin b.am{color:#d97706}.db-prin b.vd{color:#16a34a}.db-prin small{color:var(--fg2);font-size:.78rem}
.db-prin .dm-bar{margin-top:8px}.db-prin .dm-bar i{background:var(--ac)}
.db-gwrap{padding:10px 0 6px;border-bottom:1px solid var(--linha)}.db-gtit{font-size:.72rem;color:var(--fg2);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}
.db-graf{width:100%;height:auto;display:block}.db-graf .g-bar{fill:var(--ac)}.db-graf .g-fraca{fill:var(--ac);opacity:.38}.db-graf g:hover .g-bar{opacity:1;filter:brightness(1.1)}
.db-graf .g-base{stroke:var(--linha-forte,#cbd5e1);stroke-width:1}.db-graf .g-trilho{fill:var(--linha,#e5e7eb);opacity:.45}.db-graf .g-eixo{font-size:9px;fill:var(--fg2);text-anchor:middle}.db-graf .g-val{font-size:10px;font-weight:700;fill:var(--fg)}
.db-hb>div{display:grid;grid-template-columns:92px 1fr 44px;gap:8px;align-items:center;font-size:.76rem;margin:5px 0}.db-hb span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg2)}
.db-hb i{height:8px;border-radius:4px;background:var(--linha);overflow:hidden;display:block}.db-hb i b{display:block;height:100%;border-radius:4px;background:var(--ac)}.db-hb em{font-style:normal;font-weight:700;text-align:right}
.db-pilha{display:flex;gap:2px;height:14px;border-radius:4px;overflow:hidden}.db-pilha i{display:block;min-width:3px}
.db-leg{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:7px;font-size:.74rem;color:var(--fg2)}.db-leg span{display:inline-flex;align-items:center;gap:5px}.db-leg i{width:10px;height:10px;border-radius:3px;display:inline-block}.db-leg b{color:var(--fg)}
.db-gvazio{margin:4px 0;font-size:.78rem;color:var(--fg2)}
.db-lin{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:9px 2px;border-bottom:1px solid var(--linha);text-decoration:none;color:var(--fg);font-size:.84rem}
.db-lin:hover{background:var(--acento-suave,rgba(0,0,0,.03))}.db-lin b{white-space:nowrap;font-weight:750}.db-lin b:after{content:" ›";color:var(--fg2);font-weight:400}
.db-lin b.vm{color:#dc2626}.db-lin b.am{color:#d97706}.db-lin b.az{color:#2563eb}
.db-nota{font-size:.74rem;color:var(--fg2);margin:12px 0 10px;flex:1}
.db-links{display:flex;flex-wrap:wrap;gap:6px 14px}.db-links a{font-size:.78rem;font-weight:700;color:var(--ac);text-decoration:none}.db-links a:after{content:" →"}
.dm-bar{height:8px;border-radius:5px;background:var(--linha);overflow:hidden}.dm-bar i{display:block;height:100%;border-radius:5px;background:var(--acento)}.dm-bar i.v{background:var(--verde)}
.db-mat{margin-top:20px;background:var(--card);border:1px solid var(--linha);border-radius:14px;padding:4px 18px;box-shadow:var(--sombra)}
.db-mat summary{cursor:pointer;font-weight:750;padding:12px 0;display:flex;justify-content:space-between}.db-mat summary span{font-weight:400;font-size:.76rem;color:var(--fg2)}
.dm-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;padding:6px 0 16px}@media(max-width:1000px){.dm-grid{grid-template-columns:1fr}}
.dm-grid h5{margin:0 0 8px;font-size:.74rem;text-transform:uppercase;letter-spacing:.06em;color:var(--fg2)}
.dm-lin{margin:8px 0}.dm-lin>div:first-child{display:flex;justify-content:space-between;gap:8px;font-size:.82rem;margin-bottom:4px}
.dm-nt{color:var(--fg2);font-size:.78rem}
.db-vazio{background:var(--card);border:1px dashed var(--linha);border-radius:14px;padding:22px;color:var(--fg2)}
</style>
<button class="sidebar-toggle" id="sidebarToggle" aria-label="Menu">☰</button>
<aside class="sidebar" id="sidebar"><nav class="sidebar-nav">
<?=menu_paginas_html($eu,$uiOcultosDash,'dashboard')?></nav></aside>
<main class="admin">
  <div class="db-cab">
    <div><small>Visão da obra</small><h2><?=h($titulo)?></h2><p class="nota"><?=h($obra['nome'])?> · <?=$emp!==''?'dados da empresa '.h($emp):'todas as empresas autorizadas'?></p></div>
    <form class="db-comp" method="get"><label>Competência dos indicadores mensais<input type="month" name="comp" value="<?=h($comp)?>" max="<?=h($agora->format('Y-m'))?>"></label><button class="btn">Aplicar</button></form>
  </div>
  <p class="db-info">Pendências e prazos: posição de hoje, <?=h(dsh_br($hoje))?>. Valores e registros do mês: <?=h($compNome)?>. Clique em qualquer número para abrir a aba correspondente.</p>
<?php if(!$areas):?>
  <div class="db-vazio">Seu perfil não tem nenhuma das áreas deste painel liberada (Produção, Suprimentos, Consumo, Financeiro, Gestão, Qualidade ou SESMT). Use o menu ao lado para as abas que você pode acessar.</div>
<?php else:?>
  <div class="db-sec"><h3>Pontos de atenção</h3><span><?=$atencao?count($atencao).' frente(s) para conferir':'nada pendente'?></span></div>
  <?php if($atencao):?><div class="db-at">
    <?php foreach($atencao as $a):?><a class="<?=h($a['tom'])?>" href="<?=h($a['href'])?>"><b class="n"><?=dsh_n($a['n'])?></b><div><em><?=h($a['area'])?></em><span><?=h($a['titulo'])?></span><small><?=h($a['txt'])?></small></div><span aria-hidden="true">↗</span></a><?php endforeach;?>
  </div><?php else:?><div class="db-ok">✔ Nenhum prazo vencido nem pendência que peça ação nas áreas liberadas para você.</div><?php endif;?>
  <section class="db-grid">
  <?php foreach($areas as $c): $p=$c['prin'];?>
    <article class="db-card" style="--ac:<?=h($COR[$c['id']])?>">
      <header><a class="ic" href="<?=h(dsh_url($c['aba']))?>" aria-hidden="true"><?=h($c['ico'])?></a><div><h4><?=h($c['nome'])?></h4><small><?=h($c['sub'])?></small></div><a class="ir" href="<?=h(dsh_url($c['aba']))?>" title="Abrir <?=h($c['nome'])?>">↗</a></header>
      <a class="db-prin" href="<?=h($p['href'])?>"><span><?=h($p['rot'])?></span><b class="<?=h($p['tom']??'')?>"><?=h($p['val'])?></b><small><?=h($p['sub'])?></small><?php if(isset($p['barra']) && $p['barra']!==null):?><div class="dm-bar"><i style="width:<?=round(max(0,min(100,$p['barra'])),1)?>%"></i></div><?php endif;?></a>
      <?php if(!empty($c['graf'])):?><div class="db-gwrap"><div class="db-gtit"><?=h($c['graf']['tit'])?></div><?=$c['graf']['html']?></div><?php endif;?>
      <?php foreach($c['lin'] as $l):?><a class="db-lin" href="<?=h($l[2])?>"><span><?=h($l[0])?></span><b class="<?=h($l[3])?>"><?=h($l[1])?></b></a><?php endforeach;?>
      <p class="db-nota"><?=h($c['nota'])?></p>
      <div class="db-links"><?php foreach($c['links'] as $k):?><a href="<?=h($k[1])?>"><?=h($k[0])?></a><?php endforeach;?></div>
    </article>
  <?php endforeach;?>
  </section>
  <?php if($falhas):?><p class="nota" style="margin-top:10px">Não foi possível ler: <?=h(implode(', ',$falhas))?>. Recarregue a página; se continuar, abra a aba da área.</p><?php endif;?>
  <?php if($geralMat && $porTipo):?>
  <details class="db-mat"><summary>Recebimento e consumo por tipo de material <span>chegada × consumo de cada tipo</span></summary>
    <div class="dm-grid">
      <div><h5>Material que chegou na obra</h5><?php foreach($porTipo as $t=>$m):?><?=dash_barra(ucfirst(strtolower($t)).' ('.$m['n'].' itens)',$m['pctChegou'])?><?php endforeach;?>
        <?php if($geralMat['semPeso']>0):?><div class="dm-nt"><?=(int)$geralMat['semPeso']?> item(ns) sem peso cadastrado; cada tipo usa a própria base.</div><?php endif;?></div>
      <div><h5>Consumo de joist</h5><?php if(!$mj['n']):?><div class="dm-nt">Não há materiais do tipo JOIST.</div><?php else:?>
        <?=dash_barra('Consumido ÷ chegou',$mj['consChegou'])?><?=dash_barra('Consumido ÷ planejado',$mj['consPlan'],'v')?>
        <div class="dm-nt">Consumido <?=h(dash_fmt($mj['consumido'],$mj['base']))?> · saldo em obra <?=h(dash_fmt($mj['saldo'],$mj['base']))?> · falta chegar <?=h(dash_fmt($mj['falta_q'],$mj['base']))?></div><?php endif;?></div>
      <div><h5>Consumo dos demais materiais</h5><?php foreach($naoJoist as $t=>$m):?><?=dash_barra(ucfirst(strtolower($t)).' · consumido ÷ chegou',$m['consChegou'])?><?php endforeach;?>
        <div class="dm-nt">Consumo pela baixa automática e pelo consumo físico. Detalhes em <a href="<?=h(dsh_url('estmat'))?>">Materiais</a> e <a href="<?=h(dsh_url('estcons'))?>">Consumo físico</a>.</div></div>
    </div>
  </details>
  <?php endif;?>
  <p class="nota" style="margin-top:14px">Os cartões só leem os registros: nada é alterado aqui. Cada número abre a aba com os filtros da própria tela.</p>
<?php endif;?>
</main><?=menu_paginas_script()?></body></html>
