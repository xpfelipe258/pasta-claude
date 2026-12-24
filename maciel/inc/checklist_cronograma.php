<?php
// Ruas programadas: consolidação somente dos quatro limites do mesmo grupo e obra.
function qc_limites_rua($local){if(!preg_match('/^AF-([1-9]|1[0-9])-([1-9]|1[0-9]|20)$/D',$local,$m)||(int)$m[2]!==((int)$m[1]+1))throw new InvalidArgumentException('Rua inválida.');return ['V-'.$m[1],'V-'.$m[2],'H-A-'.$m[1].'-'.$m[2],'H-F-'.$m[1].'-'.$m[2]];}
function qc_datas_extremo(array $dates,$max=false){$dates=array_values(array_filter($dates,fn($x)=>is_string($x)&&$x!==''));if(!$dates)return '';return $max?max($dates):min($dates);}
function qc_consolidar_ruas(array $records){
 $by=[];foreach($records as$r)$by[$r['grupo'].'|'.$r['local']]=$r;
 foreach($records as$i=>$r){if(empty($r['auto_limites']))continue;$keys=qc_limites_rua($r['local']);$bounds=[];foreach($keys as$k)$bounds[]=$by[$r['grupo'].'|'.$k]??null;$tasks=[];
 foreach(['fixacao','torque','pintura']as$id){$ts=[];foreach($bounds as$b){$found=null;foreach($b['itens']??[]as$t)if($t['id']===$id)$found=$t;$ts[]=$found??['situacao'=>'pendente','inicio_previsto'=>'','fim_previsto'=>'','inicio'=>'','fim'=>''];}
 $all=count(array_filter($ts,fn($t)=>$t['situacao']==='ok'))===4;$any=count(array_filter($ts,fn($t)=>$t['situacao']!=='pendente'))>0;
 $tasks[]=['id'=>$id,'situacao'=>$all?'ok':($any?'andamento':'pendente'),'inicio_previsto'=>qc_datas_extremo(array_column($ts,'inicio_previsto')),'fim_previsto'=>qc_datas_extremo(array_column($ts,'fim_previsto'),true),'inicio'=>qc_datas_extremo(array_column($ts,'inicio')),'fim'=>$all?qc_datas_extremo(array_column($ts,'fim'),true):''];}
 $r['itens']=$tasks;$r['situacao']=qc_status($tasks);$r['inicio_previsto']=qc_datas_extremo(array_column($tasks,'inicio_previsto'));$r['fim_previsto']=qc_datas_extremo(array_column($tasks,'fim_previsto'),true);$r['inicio']=qc_datas_extremo(array_column($tasks,'inicio'));$r['fim']=$r['situacao']==='liberado'?qc_datas_extremo(array_column($tasks,'fim'),true):'';$r['limites']=$keys;$r['bloqueios']=[];foreach($bounds as$j=>$b)if(!$b||qc_status($b['itens'])!=='liberado')$r['bloqueios'][]=$keys[$j];$r['calculado']=true;$records[$i]=$r;
 }
 return $records;
}

function qc_crono_dia($date,array $cfg){$d=DateTimeImmutable::createFromFormat('!Y-m-d',$date,new DateTimeZone('America/Bahia'));if(!$d||$d->format('Y-m-d')!==$date)throw new InvalidArgumentException('Data do cronograma inválida.');for($n=0;$n<3700;$n++){$s=$d->format('Y-m-d');$weekday=(int)$d->format('N');$work=empty($cfg['somente_semana'])||$weekday<=5;$rest=!empty($cfg['recesso_inicio'])&&!empty($cfg['recesso_fim'])&&$s>=$cfg['recesso_inicio']&&$s<=$cfg['recesso_fim'];if($work&&!$rest)return $s;$d=$d->modify('+1 day');}throw new InvalidArgumentException('Calendário sem dias disponíveis.');}
function qc_crono_proximo($date,array $cfg){return qc_crono_dia((new DateTimeImmutable($date,new DateTimeZone('America/Bahia')))->modify('+1 day')->format('Y-m-d'),$cfg);}
function qc_cronograma_gerar(array $cat,array $cfg){
 $group=(string)($cfg['grupo']??'3.1.1');$codes=array_column(array_filter($cat,fn($a)=>$a['item']===$group),'codigo');if(!$codes||strpos($group,'3.1.')!==0)throw new InvalidArgumentException('Selecione um grupo CMM do galpão.');
 $start=(string)($cfg['inicio']??'2026-12-21');qc_date($start,true);$durations=['vertical'=>(int)($cfg['dias_vertical']??$cfg['dias_por_local']??0),'horizontal'=>(int)($cfg['dias_horizontal']??$cfg['dias_por_local']??0)];foreach($durations as$duration)if(!in_array($duration,[1,3],true))throw new InvalidArgumentException('Defina a duração de cada equipe: um ou três dias por local.');
 $teams=['vertical'=>trim((string)($cfg['equipe_vertical']??'')),'horizontal'=>trim((string)($cfg['equipe_horizontal']??''))];if($teams['vertical']===''||$teams['horizontal']===''||$teams['vertical']===$teams['horizontal'])throw new InvalidArgumentException('Informe as duas equipes distintas.');
 $responsavel='CMM';$cfg['responsavel']=$responsavel;
 $queues=['vertical'=>[],'horizontal'=>[]];for($i=11;$i<=20;$i++)$queues['vertical'][]='V-'.$i;for($i=11;$i<20;$i++)foreach(['A','F']as$l)$queues['horizontal'][]='H-'.$l.'-'.$i.'-'.($i+1);
 $records=[];foreach($queues as$type=>$locals){$duration=$durations[$type];$date=qc_crono_dia($start,$cfg);foreach($locals as$l){$days=[$date];for($n=1;$n<$duration;$n++)$days[]=qc_crono_proximo(end($days),$cfg);$tasks=[];foreach(['fixacao','torque','pintura']as$i=>$id){$pos=$duration===1?0:$i;$tasks[]=['id'=>$id,'situacao'=>'pendente','inicio_previsto'=>$days[$pos],'fim_previsto'=>$days[$pos],'inicio'=>'','fim'=>''];}$records[]=['grupo'=>$group,'local'=>$l,'mapa'=>$type,'versao'=>0,'executor'=>$responsavel,'responsavel'=>$responsavel,'equipe'=>$teams[$type],'inicio_previsto'=>$days[0],'fim_previsto'=>end($days),'inicio'=>'','fim'=>'','codigos'=>$codes,'observacao'=>'','evidencia'=>'','itens'=>$tasks,'situacao'=>'pendente','cronograma'=>['id'=>'eixos11a20-'.$start,'config'=>$cfg],'historico'=>[]];$date=qc_crono_proximo(end($days),$cfg);}}
 for($i=11;$i<20;$i++)$records[]=['grupo'=>$group,'local'=>'AF-'.$i.'-'.($i+1),'mapa'=>'ruas','versao'=>0,'executor'=>$responsavel,'responsavel'=>$responsavel,'equipe'=>'Consolidação das equipes horizontal e vertical','inicio_previsto'=>'','fim_previsto'=>'','inicio'=>'','fim'=>'','codigos'=>$codes,'observacao'=>'Conclusão automática após fixação, torque e pintura nos quatro limites da rua.','evidencia'=>'','itens'=>[],'situacao'=>'pendente','auto_limites'=>true,'cronograma'=>['id'=>'eixos11a20-'.$start,'config'=>$cfg],'historico'=>[]];
 return qc_consolidar_ruas($records);
}

function qc_programar_cronograma(array $cfg,array $u){
 qc_access($u);if(!usuario_admin_da_obra($u))throw new DomainException('Somente a gestão pode programar as equipes.');qc_schema();$db=bd();$db->beginTransaction();try{
 $plan=qc_cronograma_gerar(qc_catalogo(),$cfg);$existing=[];foreach(qc_rows()as$row)$existing[$row['grupo'].'|'.$row['local']]=$row;
 foreach($plan as$r){$old=$existing[$r['grupo'].'|'.$r['local']]??null;if(!$old)continue;$doc=json_decode($old['documento'],true,512,JSON_THROW_ON_ERROR);if(!empty($doc['cronograma']))throw new InvalidArgumentException('Já existe cronograma neste intervalo. Revise o planejamento atual, sem sobrescrevê-lo.');if(($doc['inicio']??'')!==''||qc_status($doc['itens'])!=='pendente')throw new InvalidArgumentException('Há execução registrada no local '.$r['local'].'. A programação não foi aplicada.');}
 $now=(new DateTimeImmutable('now',new DateTimeZone('America/Bahia')))->format('Y-m-d H:i:s');foreach($plan as$r){$old=$existing[$r['grupo'].'|'.$r['local']]??null;$prior=$old?json_decode($old['documento'],true):null;$r['por']=$u['nome'];$r['em']=$now;$r['historico']=$prior['historico']??[];if($prior)$r['historico'][]=$prior;$h=$r;unset($h['historico'],$r['versao']);$r['historico'][]=$h;$json=json_encode($r,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
 if($old){$st=q_global('UPDATE qualidade_checklist_locais SET documento=?,versao=versao+1 WHERE id=? AND obra_id=? AND versao=?',[$json,$old['id'],obra_atual_id(),$old['versao']]);if($st->rowCount()!==1)throw new UnexpectedValueException('Alteração concorrente. Recarregue antes de programar.');}
 else q_global('INSERT INTO qualidade_checklist_locais (obra_id,grupo,local,documento,versao) VALUES (?,?,?,?,1)',[obra_atual_id(),$r['grupo'],$r['local'],$json]);
 }registrar_global('checklist_cronograma',['obra'=>obra_atual_id(),'grupo'=>$cfg['grupo'],'inicio'=>$cfg['inicio'],'locais'=>count($plan),'por'=>$u['nome']]);if(function_exists('qualidade_versao_subir'))qualidade_versao_subir();$db->commit();return ['ok'=>true,'locais'=>count($plan)];
 }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}

// Ordem dos trechos na fila de cada equipe: vertical V-11…V-20; horizontal rua a rua, A antes de F.
function qc_crono_ordem($local){
 if(preg_match('/^V-(\d+)$/D',$local,$m))return (int)$m[1]*10;
 if(preg_match('/^H-(A|F)-(\d+)-\d+$/D',$local,$m))return (int)$m[2]*10+($m[1]==='A'?0:1);
 return 0;
}
// Dias de trabalho do calendário do cronograma entre duas datas (positivo se $b é depois de $a).
function qc_crono_dias_entre($a,$b,array $cfg){
 if($a===''||$b===''||$a===$b)return 0;$sinal=$b>$a?1:-1;[$x,$y]=$sinal>0?[$a,$b]:[$b,$a];$n=0;$d=$x;
 for($i=0;$i<3700&&$d<$y;$i++){$d=(new DateTimeImmutable($d,new DateTimeZone('America/Bahia')))->modify('+1 day')->format('Y-m-d');$w=(int)(new DateTimeImmutable($d))->format('N');$work=empty($cfg['somente_semana'])||$w<=5;$rest=!empty($cfg['recesso_inicio'])&&!empty($cfg['recesso_fim'])&&$d>=$cfg['recesso_inicio']&&$d<=$cfg['recesso_fim'];if($work&&!$rest&&$d<=$y)$n++;}
 return $sinal*$n;
}
function qc_crono_util($date,array $cfg){$w=(int)(new DateTimeImmutable($date))->format('N');$work=empty($cfg['somente_semana'])||$w<=5;$rest=!empty($cfg['recesso_inicio'])&&!empty($cfg['recesso_fim'])&&$date>=$cfg['recesso_inicio']&&$date<=$cfg['recesso_fim'];return $work&&!$rest;}
// dia de trabalho anterior (o calendário do cronograma pula fim de semana e recesso)
function qc_crono_anterior($date,array $cfg){$d=new DateTimeImmutable($date,new DateTimeZone('America/Bahia'));for($i=0;$i<3700;$i++){$d=$d->modify('-1 day');$s=$d->format('Y-m-d');if(qc_crono_util($s,$cfg))return $s;}throw new InvalidArgumentException('Calendário sem dias disponíveis.');}
// soma (n > 0) ou tira (n < 0) dias de trabalho
function qc_crono_somar($date,$n,array $cfg){if($date===''||$n==0)return $date;if($n>0){$d=qc_crono_dia($date,$cfg);for($i=0;$i<$n;$i++)$d=qc_crono_proximo($d,$cfg);return $d;}$d=$date;for($i=0;$i<-$n;$i++)$d=qc_crono_anterior($d,$cfg);return $d;}
/*
 * O término planejado do trecho salvo mudou: os trechos seguintes da mesma equipe (mesmo cronograma e mapa)
 * vão para frente (término mais tarde) ou para trás (mais cedo) na mesma quantidade de dias de trabalho,
 * porque cada um começa depois do fim do anterior.
 * Devolve [quantos trechos foram deslocados, dias de trabalho].
 */
function qc_crono_empurrar(array $doc,array $prior,array $rows,array $u,$now){
 if(empty($prior['cronograma']['id'])||!empty($doc['auto_limites']))return [0,0];
 $cfg=$prior['cronograma']['config']??[];$dias=qc_crono_dias_entre($prior['fim_previsto']??'',$doc['fim_previsto'],$cfg);if($dias==0)return [0,0];
 $pos=qc_crono_ordem($doc['local']);$seg=[];
 foreach($rows as$row){if($row['grupo']!==$doc['grupo']||$row['local']===$doc['local'])continue;$o=json_decode($row['documento'],true);
  if(($o['cronograma']['id']??'')!==$prior['cronograma']['id']||($o['mapa']??'')!==$doc['mapa']||!empty($o['auto_limites']))continue;
  if(qc_crono_ordem($row['local'])>$pos)$seg[]=[$row,$o];}
 usort($seg,fn($a,$b)=>qc_crono_ordem($a[0]['local'])<=>qc_crono_ordem($b[0]['local']));$n=0;
 foreach($seg as[$row,$o]){
  $prev=$o;$o['inicio_previsto']=qc_crono_somar($o['inicio_previsto']??'',$dias,$cfg);$o['fim_previsto']=qc_crono_somar($o['fim_previsto']??'',$dias,$cfg);
  foreach($o['itens']??[] as$k=>$t){$o['itens'][$k]['inicio_previsto']=qc_crono_somar($t['inicio_previsto']??'',$dias,$cfg);$o['itens'][$k]['fim_previsto']=qc_crono_somar($t['fim_previsto']??'',$dias,$cfg);}
  $o['por']=$u['nome'];$o['em']=$now;$o['deslocado_por']=['local'=>$doc['local'],'dias'=>$dias];$o['historico']=$o['historico']??[];$h=$o;unset($h['historico']);$o['historico'][]=$h;
  $st=q_global('UPDATE qualidade_checklist_locais SET documento=?,versao=versao+1 WHERE id=? AND obra_id=? AND versao=?',[json_encode($o,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),$row['id'],obra_atual_id(),$row['versao']]);
  if($st->rowCount()!==1)throw new UnexpectedValueException('O local '.$row['local'].' foi alterado por outra pessoa. Recarregue antes de salvar.');$n++;}
 if($n)registrar_global('checklist_cronograma_empurrar',['obra'=>obra_atual_id(),'grupo'=>$doc['grupo'],'local'=>$doc['local'],'dias'=>$dias,'trechos'=>$n,'por'=>$u['nome']]);
 return [$n,$dias];
}
