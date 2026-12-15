<?php
// Teste puro: não conecta ao banco e não grava dados de obra.
require $GLOBALS['QC_TEST_LIB'] ?? ($argv[1] ?? dirname(__DIR__).'/maciel/inc/checklist.php');
function qc_test_assert($v,$m){if(!$v)throw new RuntimeException($m);}
function qc_test_bad($p,$cat){try{qc_validate($p,$cat,'2026-12-15');}catch(InvalidArgumentException $e){return;}throw new RuntimeException('Validação deveria bloquear: '.json_encode($p));}
$cat=[['codigo'=>'CMM-T-01','item'=>'3.1.1','qtd'=>20],['codigo'=>'CMM-A-01','item'=>'3.3.3','qtd'=>10]];
$base=['grupo'=>'3.1.1','local'=>'V-1','executor'=>'Equipe CMM','inicio_previsto'=>'2026-12-14','fim_previsto'=>'2026-12-18','inicio'=>'','fim'=>'','codigos'=>['CMM-T-01'],'observacao'=>'','evidencia'=>'','itens'=>[]];
foreach(['fixacao','torque','pintura']as$id)$base['itens'][]=['id'=>$id,'situacao'=>'pendente','inicio_previsto'=>'2026-12-14','fim_previsto'=>'2026-12-18','inicio'=>'','fim'=>''];
$n=0;foreach(['pendente','andamento','ok']as$a)foreach(['pendente','andamento','ok']as$b)foreach(['pendente','andamento','ok']as$c){$p=$base;foreach([$a,$b,$c]as$i=>$s){$p['itens'][$i]['situacao']=$s;if($s!=='pendente')$p['itens'][$i]['inicio']='2026-12-14';if($s==='ok')$p['itens'][$i]['fim']='2026-12-15';}$expected=$a==='ok'&&$b==='ok'&&$c==='ok'?'liberado':($a==='pendente'&&$b==='pendente'&&$c==='pendente'?'pendente':'andamento');if($expected!=='pendente')$p['inicio']='2026-12-14';if($expected==='liberado')$p['fim']='2026-12-15';qc_test_assert(qc_validate($p,$cat,'2026-12-15')['situacao']===$expected,'Cor incorreta');$n++;}
$locais=[];for($i=1;$i<=20;$i++)$locais['V-'.$i]='vertical';for($i=1;$i<20;$i++){$locais['AF-'.$i.'-'.($i+1)]='ruas';foreach(['A','F']as$l)$locais['H-'.$l.'-'.$i.'-'.($i+1)]='horizontal';}foreach($locais as$l=>$m){$p=$base;$p['local']=$l;qc_test_assert(qc_validate($p,$cat,'2026-12-15')['mapa']===$m,'Mapa incorreto');}
foreach(['V-0','V-21','AF-1-3','H-B-1-2','H-A-20-21','H-A-1-3']as$l){$p=$base;$p['local']=$l;qc_test_bad($p,$cat);}
$p=$base;$p['executor']='';qc_test_bad($p,$cat);$p=$base;$p['codigos']=['EJ-T-01'];qc_test_bad($p,$cat);$p=$base;$p['itens']=array_slice($p['itens'],0,2);qc_test_bad($p,$cat);
$p=$base;$p['itens'][0]['situacao']='andamento';qc_test_bad($p,$cat);$p=$base;$p['inicio_previsto']='2026-12-32';qc_test_bad($p,$cat);$p=$base;$p['itens'][0]['id']='torque';qc_test_bad($p,$cat);
$p=$base;$p['grupo']='3.3.3';$p['local']='LOCAL-3.3.3';$p['codigos']=['CMM-A-01'];qc_test_assert(qc_validate($p,$cat,'2026-12-15')['local']==='LOCAL-3.3.3','Anexo incorreto');
echo 'PASS: '.$n.' combinações de cores; '.count($locais).' locais independentes; datas, escopo CMM, três itens obrigatórios e anexos.'.PHP_EOL;
