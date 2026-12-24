<?php
require_once __DIR__.'/checklist_cronograma.php';
require_once __DIR__.'/checklist_nc.php';
// Checklist de qualidade separado de BM/produção. Todas as consultas respeitam a obra da Qualidade.
function qc_norm($s){$s=iconv('UTF-8','ASCII//TRANSLIT',(string)$s);return strtoupper(trim(preg_replace('/[^a-zA-Z0-9]+/',' ',$s)));}
function qc_cmm($s){return preg_match('/^CMM(?: |$)/',qc_norm($s))===1;}
function qc_access(array $u){$emp=usuario_empresa_restrita($u);if($emp!==''&&!qc_cmm($emp))throw new DomainException('Checklist disponível somente à CMM e à gestão autorizada da obra.');}
function qc_schema(){
 $sqlite=(config()['driver']??'mysql')==='sqlite';$pk=$sqlite?'INTEGER PRIMARY KEY AUTOINCREMENT':'INT AUTO_INCREMENT PRIMARY KEY';$txt=$sqlite?'TEXT':'MEDIUMTEXT';$end=$sqlite?'':' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
 bd()->exec("CREATE TABLE IF NOT EXISTS qualidade_checklist_locais (id $pk,obra_id INT NOT NULL,grupo VARCHAR(80) NOT NULL,local VARCHAR(80) NOT NULL,versao INT NOT NULL DEFAULT 1,documento $txt NOT NULL,UNIQUE(obra_id,grupo,local))$end");
}
function qc_catalogo(){
 $r=[];foreach(q('SELECT codigo,empresa,item,item_desc,atividade,unidade,qtd FROM bm_atividades ORDER BY item,codigo')->fetchAll() as $a){if(!qc_cmm($a['empresa']))continue;$a['qtd']=(float)$a['qtd'];$a['lancado']=null;$r[$a['codigo']]=$a;}
 foreach(q('SELECT empresa,codigo,quantidade FROM bm_apontamentos')->fetchAll() as $p){if(!qc_cmm($p['empresa'])||!isset($r[$p['codigo']]))continue;$r[$p['codigo']]['lancado']=($r[$p['codigo']]['lancado']??0)+(float)$p['quantidade'];}return array_values($r);
}
function qc_fontes(){
 $out=[];foreach(q('SELECT id,nome FROM empresas')->fetchAll() as $emp){if(!qc_cmm($emp['nome']))continue;foreach(q('SELECT col,nome,frente FROM servicos WHERE empresa_id=? ORDER BY ordem,id',[$emp['id']])->fetchAll() as $s){$v=(float)q('SELECT COALESCE(SUM(valor_num),0) FROM producao WHERE empresa_id=? AND col=?',[$emp['id'],$s['col']])->fetchColumn();$out[]=['key'=>$emp['id'].':'.$s['col'],'nome'=>$s['nome'],'frente'=>$s['frente'],'total'=>$v,'unidade'=>''];}}return $out;
}
function qc_empresas(array $u=[]){ // empresas com catálogo de atividades (BM) na obra, sem as inativas; usuário de empresa vê só a dele
 $emp=$u?usuario_empresa_restrita($u):'';if($emp!=='')return [$emp];
 $in=json_decode((string)sistema_ler('empresas_inativas',''),true);$in=is_array($in)?array_map('qc_norm',$in):(sistema_ler('dados_legados','0')==='1'?['EJ']:[]);
 $out=[];foreach(q('SELECT DISTINCT empresa FROM bm_atividades ORDER BY empresa')->fetchAll() as $r){$n=trim((string)$r['empresa']);if($n===''||in_array(qc_norm($n),$in,true))continue;$out[]=$n;}return $out;
}
function qc_rows(){return q_global('SELECT * FROM qualidade_checklist_locais WHERE obra_id=? ORDER BY local,grupo',[obra_atual_id()])->fetchAll();}
function qc_records(array $rows){return array_map(static function($r){$d=json_decode($r['documento'],true,512,JSON_THROW_ON_ERROR);$d['versao']=(int)$r['versao'];return $d;},$rows);}
function qc_data(array $u){qc_access($u);qc_schema();$recs=qc_consolidar_ruas(qc_records(qc_rows()));$novas=qc_nc_sincronizar($u,$recs);
return ['ok'=>true,'obra_id'=>obra_atual_id(),'editar'=>!usuario_so_leitura($u,'qualidade'),'validar'=>usuario_admin_da_obra($u),'catalogo'=>qc_catalogo(),'fontes'=>qc_fontes(),'registros'=>qc_nc_anexar($recs),'ncs_abertas'=>$novas['abertas'],'ncs_retiradas'=>$novas['retiradas'],'hoje'=>qc_hoje(),'empresa'=>usuario_empresa_restrita($u),'empresas_exec'=>qc_empresas($u)];}

function qc_local_titulo($l,array $cat){
 if(strpos($l,'V-')===0)return 'Eixo '.substr($l,2).' · trecho A–F';
 if(strpos($l,'H-')===0){$p=explode('-',$l);return 'Eixo '.$p[1].' · entre eixos '.$p[2].'–'.$p[3];}
 if(strpos($l,'AF-')===0){$p=explode('-',$l);return 'Rua '.$p[1].'–'.$p[2].' (faixa A–F)';}
 foreach($cat as$a)if('LOCAL-'.$a['item']===$l)return $a['item_desc'];return $l;
}
/** Execução do checklist num dia (RDO › Checklist montagem): onde, o quê e por quem. Só leitura, sem abrir NC. */
function qc_rdo_dia(array $u,string $dia){
 $emp=usuario_empresa_restrita($u);if($emp!==''&&!qc_cmm($emp))return ['ok'=>true,'lista'=>[]];
 qc_schema();$cat=qc_catalogo();$hoje=qc_hoje();$nomes=['fixacao'=>'Fixação','torque'=>'Torque','pintura'=>'Pintura'];$grupos=[];foreach($cat as$a)$grupos[$a['item']]=$a['item_desc'];
 $mapa=['vertical'=>'Eixos verticais','horizontal'=>'Eixos horizontais','ruas'=>'Ruas'];$out=[];
 foreach(qc_consolidar_ruas(qc_records(qc_rows())) as$r){
  $itens=[];
  if(!empty($r['auto_limites'])){if(($r['fim']??'')===$dia)$itens[]=['item'=>'Fixação, torque e pintura','evento'=>'Rua liberada (3 itens OK nos 4 limites)'];}
  else foreach($r['itens']??[] as$t){$c=$t['inicio']??'';$d=$t['fim']??'';if($c==='')continue;$fim=$d!==''?$d:($t['situacao']==='andamento'?$hoje:$c);if($dia<$c||$dia>$fim)continue;
   $ev=$c===$dia&&$d===$dia?'Executado e concluído no dia':($d===$dia?'Concluído no dia':($c===$dia?'Iniciado no dia':'Em execução'));$itens[]=['item'=>$nomes[$t['id']]??$t['id'],'evento'=>$ev];}
  if(!$itens)continue;
  $out[]=['grupo'=>$r['grupo'],'grupo_desc'=>$grupos[$r['grupo']]??'','mapa'=>$mapa[$r['mapa']??'']??'','local'=>$r['local'],'local_nome'=>qc_local_titulo($r['local'],$cat),'executor'=>$r['executor']??'','itens'=>$itens,'situacao'=>$r['situacao']??'','observacao'=>empty($r['auto_limites'])?($r['observacao']??''):'','resposta_empresa'=>$r['resposta_empresa']??''];
 }
 usort($out,fn($a,$b)=>strcmp($a['mapa'].$a['local'],$b['mapa'].$b['local']));return ['ok'=>true,'lista'=>$out];
}
function qc_text($v,$max){if(!is_string($v))throw new InvalidArgumentException('Texto inválido.');$v=trim($v);if(mb_strlen($v)>$max)throw new InvalidArgumentException('Texto excede o limite.');return $v;}
function qc_date($v,$required=false){$v=qc_text($v,10);if($v===''){if($required)throw new InvalidArgumentException('Informe as datas planejadas.');return '';}$p=explode('-',$v);if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v)||!checkdate((int)$p[1],(int)$p[2],(int)$p[0]))throw new InvalidArgumentException('Data inválida.');return $v;}
function qc_status(array $itens){$s=array_column($itens,'situacao');return count(array_filter($s,fn($x)=>$x==='ok'))===3?'liberado':(count(array_filter($s,fn($x)=>$x!=='pendente'))?'andamento':'pendente');}
function qc_validate(array $in,array $cat,string $today){
 $group=qc_text($in['grupo']??'',80);$codes=array_column(array_filter($cat,fn($a)=>$a['item']===$group),'codigo');if(!$codes)throw new InvalidArgumentException('Grupo fora do catálogo CMM.');
 $l=qc_text($in['local']??'',80);$map='ruas';if(strpos($group,'3.1.')===0){
 $vertical=preg_match('/^V-([1-9]|1[0-9]|20)$/D',$l)===1;
 $horizontal=preg_match('/^H-(A|F)-([1-9]|1[0-9])-([1-9]|1[0-9]|20)$/D',$l,$m)===1 && (int)$m[3]===(int)$m[2]+1;
 $rua=preg_match('/^AF-([1-9]|1[0-9])-([1-9]|1[0-9]|20)$/D',$l,$m)===1 && (int)$m[2]===(int)$m[1]+1;
 if(!$vertical&&!$horizontal&&!$rua)throw new InvalidArgumentException('Local inválido: escolha um eixo vertical 1–20, trecho horizontal A/F ou rua entre eixos consecutivos.');
 $map=$vertical?'vertical':($horizontal?'horizontal':'ruas');
 }elseif($l!=='LOCAL-'.$group)throw new InvalidArgumentException('O local não corresponde ao grupo.');
 $ee=qc_text($in['executor_empresa']??'',80);$en=qc_text($in['executor_nome']??'',120);
 if($ee===''&&$en===''){$who=qc_text($in['executor']??'',160);}else{$who=trim($en.($en!==''&&$ee!==''?' · ':'').$ee);}
 if($who==='')throw new InvalidArgumentException('Informe a empresa e/ou o colaborador que está executando.');
 $pi=qc_date($in['inicio_previsto']??'',true);$pf=qc_date($in['fim_previsto']??'',true);$ri=qc_date($in['inicio']??'');$rf=qc_date($in['fim']??'');if($pf<$pi)throw new InvalidArgumentException('Término planejado anterior ao início.');
 $tasks=$in['itens']??null;if(!is_array($tasks)||count($tasks)!==3)throw new InvalidArgumentException('Informe exatamente fixação, torque e pintura.');$out=[];
 foreach(['fixacao','torque','pintura']as$id){$matches=array_values(array_filter($tasks,fn($t)=>is_array($t)&&($t['id']??'')===$id));if(count($matches)!==1)throw new InvalidArgumentException('Item ausente ou repetido.');$t=$matches[0];$s=$t['situacao']??'';if(!in_array($s,['pendente','andamento','ok'],true))throw new InvalidArgumentException('Situação inválida.');
  $a=qc_date($t['inicio_previsto']??$pi,true);$b=qc_date($t['fim_previsto']??$pf,true);$c=qc_date($t['inicio']??'');$d=qc_date($t['fim']??'');
  if($b<$a)throw new InvalidArgumentException('O término previsto de '.$id.' não pode ser antes do início previsto.');
  // a situação acompanha as datas reais: com início real o item está em andamento; com término real, OK
  if($d!==''&&($s==='pendente'||$s==='andamento'))$s='ok';elseif($c!==''&&$s==='pendente')$s='andamento';
  if($s==='pendente'&&($c!==''||$d!==''))throw new InvalidArgumentException('Item não iniciado não pode ter datas reais.');
  if($s!=='pendente'&&$c==='')throw new InvalidArgumentException('Informe o início real de '.$id.'.');
  if($s==='ok'&&($d===''||$d<$c))throw new InvalidArgumentException('Informe um término válido para '.$id.' OK.');
  if($s==='andamento'&&$d!=='')throw new InvalidArgumentException('Item em andamento ainda não tem data de término.');
  if(($c!==''&&$c>$today)||($d!==''&&$d>$today))throw new InvalidArgumentException('Datas reais não podem estar no futuro.');
  if($c!==''&&($ri===''||$c<$ri))throw new InvalidArgumentException('O início do item não pode anteceder o início real do local.');
  $out[]=['id'=>$id,'situacao'=>$s,'inicio_previsto'=>$a,'fim_previsto'=>$b,'inicio'=>$c,'fim'=>$d];
 }
 // o período planejado do local passa a cobrir os itens (item previsto fora do período alarga o local, em vez de recusar)
 foreach($out as$t){if($t['inicio_previsto']<$pi)$pi=$t['inicio_previsto'];if($t['fim_previsto']>$pf)$pf=$t['fim_previsto'];}
 $status=qc_status($out);if($status==='pendente'&&($ri!==''||$rf!==''))throw new InvalidArgumentException('Sem item iniciado, deixe as datas reais do local em branco.');
 if($status!=='pendente'&&$ri==='')throw new InvalidArgumentException('Informe a data de início da execução no local.');
 if($status==='liberado'){if($rf===''||$rf<$ri)throw new InvalidArgumentException('Informe a data de conclusão do local ao finalizar os três itens.');foreach($out as$t)if($t['fim']>$rf)throw new InvalidArgumentException('A conclusão do local não pode anteceder a conclusão de seus itens.');}
 elseif($rf!=='')throw new InvalidArgumentException('O local só recebe data de conclusão quando os três itens estão OK.');
 if(($ri!==''&&$ri>$today)||($rf!==''&&$rf>$today))throw new InvalidArgumentException('Datas reais não podem estar no futuro.');
 $scope=$in['codigos']??[];if(!is_array($scope)||!count($scope))throw new InvalidArgumentException('Vincule ao menos uma atividade do catálogo CMM.');foreach($scope as$c)if(!is_string($c)||!in_array($c,$codes,true))throw new InvalidArgumentException('Atividade fora do grupo/escopo CMM.');$scope=array_values(array_unique($scope));sort($scope);
 return ['grupo'=>$group,'local'=>$l,'mapa'=>$map,'executor'=>$who,'executor_empresa'=>$ee,'executor_nome'=>$en,'inicio_previsto'=>$pi,'fim_previsto'=>$pf,'inicio'=>$ri,'fim'=>$rf,'itens'=>$out,'situacao'=>$status,'codigos'=>$scope,'observacao'=>qc_text($in['observacao']??'',2000),'evidencia'=>qc_text($in['evidencia']??'',240)];
}
function qc_save(array $in,array $u){
 qc_access($u);qc_schema();$db=bd();$db->beginTransaction();try{
  $rows=qc_rows();$old=null;foreach($rows as$r)if($r['grupo']===($in['grupo']??'')&&$r['local']===($in['local']??''))$old=$r;
  if((int)($in['versao']??-1)!==(int)($old['versao']??0))throw new UnexpectedValueException('Este local foi atualizado por outra pessoa. Recarregue antes de salvar.');
  if($old&&!empty(json_decode($old['documento'],true)['auto_limites']))throw new InvalidArgumentException('Esta rua é consolidada automaticamente pelos quatro limites. Registre a execução nos mapas horizontal e vertical.');
  if(empty($in['codigos'])){$pv0=$old?json_decode($old['documento'],true):null;$in['codigos']=!empty($pv0['codigos'])?$pv0['codigos']:array_column(array_filter(qc_catalogo(),fn($a)=>$a['item']===($in['grupo']??'')),'codigo');}
  $emp=usuario_empresa_restrita($u);
  if($emp!==''&&$old){$pv=json_decode($old['documento'],true);if(!empty($pv['inicio_previsto'])){
   // resposta da empresa (CMM): o planejado e o escopo são da gestão; valem os já gravados
   $in['inicio_previsto']=$pv['inicio_previsto'];$in['fim_previsto']=$pv['fim_previsto'];$in['codigos']=$pv['codigos'];
   foreach($in['itens']??[] as $k=>$t){foreach($pv['itens']??[] as $pt)if(is_array($t)&&($pt['id']??'')===($t['id']??null)){$in['itens'][$k]['inicio_previsto']=$pt['inicio_previsto'];$in['itens'][$k]['fim_previsto']=$pt['fim_previsto'];}}
  }}
$now=(new DateTimeImmutable('now',new DateTimeZone('America/Bahia')))->format('Y-m-d H:i:s');$doc=qc_validate($in,qc_catalogo(),substr($now,0,10));$prior=$old?json_decode($old['documento'],true):null;
  if($prior&&$prior['situacao']==='liberado'&&$doc['situacao']!=='liberado'&&$doc['observacao']==='')throw new InvalidArgumentException('Informe o motivo para reabrir um local liberado.');
  if($prior){$oldScope=$prior['codigos'];sort($oldScope);if($oldScope!==$doc['codigos']&&$doc['situacao']!=='pendente')throw new InvalidArgumentException('Ao mudar as atividades do escopo, reinicie os três itens para nova conferência.');}
  if($prior&&isset($prior['cronograma'])){
   $doc['cronograma']=$prior['cronograma'];$doc['responsavel']=$prior['responsavel']??'CMM';if(isset($prior['equipe']))$doc['equipe']=$prior['equipe'];
   foreach($rows as$other){if($other['grupo']!==$doc['grupo']||$other['local']===$doc['local'])continue;$o=json_decode($other['documento'],true);if(($o['cronograma']['id']??'')!==$doc['cronograma']['id']||($o['mapa']??'')!==$doc['mapa']||!empty($o['auto_limites']))continue;if(qc_crono_ordem($other['local'])>qc_crono_ordem($doc['local'])&&$doc['fim_previsto']!==($prior['fim_previsto']??''))continue;$empD=qc_norm($doc['executor_empresa']!==''?$doc['executor_empresa']:($prior['responsavel']??'CMM'));$empO=qc_norm(($o['executor_empresa']??'')!==''?$o['executor_empresa']:($o['responsavel']??'CMM'));if($empD===$empO&&($doc['inicio_previsto']!==($prior['inicio_previsto']??'')||$doc['fim_previsto']!==($prior['fim_previsto']??''))&&$doc['inicio_previsto']<=$o['fim_previsto']&&$doc['fim_previsto']>=$o['inicio_previsto'])throw new InvalidArgumentException('A mesma equipe já está programada no local '.$o['local'].' nesse período. Ajuste as datas para evitar sobreposição.');}
  }
  $doc['por']=$u['nome'];
if($emp!=='')$doc['resposta_empresa']=$emp;$doc['em']=$now;$doc['historico']=$prior['historico']??[];$h=$doc;unset($h['historico']);$doc['historico'][]=$h;$json=json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
  if($old){$st=q_global('UPDATE qualidade_checklist_locais SET documento=?,versao=versao+1 WHERE id=? AND obra_id=? AND versao=?',[$json,$old['id'],obra_atual_id(),$old['versao']]);if($st->rowCount()!==1)throw new UnexpectedValueException('Atualização concorrente. Recarregue o local.');}
  else q_global('INSERT INTO qualidade_checklist_locais (obra_id,grupo,local,documento,versao) VALUES (?,?,?,?,1)',[obra_atual_id(),$doc['grupo'],$doc['local'],$json]);
  $emp2=($prior&&$emp==='')?qc_crono_empurrar($doc,$prior,$rows,$u,$now):[0,0];
  registrar_global('qualidade_checklist_local',['obra'=>obra_atual_id(),'grupo'=>$doc['grupo'],'local'=>$doc['local'],'situacao'=>$doc['situacao'],'por'=>$doc['por']]);if(function_exists('qualidade_versao_subir'))qualidade_versao_subir();$db->commit();return ['ok'=>true,'deslocados'=>$emp2[0],'dias'=>$emp2[1]];
 }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
