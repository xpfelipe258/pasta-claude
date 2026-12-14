<?php
require __DIR__.'/../inc/custos_atividades_calculos.php';
function ok($c,$m){if(!$c)throw new RuntimeException('FALHOU: '.$m);}
function erro($f){$ok=false;try{$f();}catch(InvalidArgumentException $e){$ok=true;}ok($ok,'validação esperada');}
$cat=[['codigo'=>'A','empresa'=>'CMM','atividade'=>'Atividade','item_desc'=>'Galpão','unidade'=>'un','qtd'=>100]];
$p=['codigo_atividade'=>'A','empresa'=>'CMM','inicio'=>'2026-12-07','fim'=>'2026-12-13','calendario'=>'uteis','quantidade'=>100,'equipe'=>[['id'=>'e','nome'=>'Montador','quantidade'=>2,'valor'=>10,'horas_dia'=>8,'dedicacao'=>100]],'equipamentos'=>[['id'=>'m','nome'=>'Máquina','quantidade'=>1,'valor'=>9000,'cobranca'=>'mensal','horas_dia'=>8,'dedicacao'=>100,'equipamento_id'=>0,'calendario'=>'uteis']]];
$b=pca_validar_plano($p,$cat);ok($b['orcamento']['equipe']===800.0,'mão de obra em 5 dias úteis');ok($b['orcamento']['equipamentos']===2100.0,'mensal em 7 dias corridos');ok($b['orcamento']['total']===2900.0,'soma com centavos');
$q=pca_orcamento($b,'2026-12-09');ok($q['equipe']===480.0 && $q['equipamentos']===900.0,'curva acumulada recortada na referência');
$p31=$p;$p31['inicio']='2026-12-01';$p31['fim']='2026-12-31';ok(pca_validar_plano($p31,$cat)['orcamento']['equipamentos']===9300.0,'31 dias mensais divididos por 30');
$rate=$p;$rate['equipamentos'][0]['dedicacao']=50;ok(pca_validar_plano($rate,$cat)['orcamento']['equipamentos']===1050.0,'rateio mensal');
$daily=$p;$daily['equipamentos'][0]['cobranca']='diaria';$daily['equipamentos'][0]['valor']=100;$daily['equipamentos'][0]['quantidade']=2;ok(pca_validar_plano($daily,$cat)['orcamento']['equipamentos']===1000.0,'diária nos dias úteis');
$point=pca_validar_apontamento(['data'=>'2026-12-09','recursos'=>[['id'=>'e','quantidade'=>2,'horas'=>4,'dedicacao'=>50],['id'=>'m','quantidade'=>1,'dedicacao'=>100]]],$b,'2026-12-14');
ok($point['equipe']===40.0&&$point['equipamentos']===300.0,'horas, rateio e mensal diário no apontamento');
$zero=pca_validar_apontamento(['data'=>'2026-12-09','sem_uso'=>true,'recursos'=>[]],$b,'2026-12-14');ok($zero['total']===0.0,'dia sem utilização explícito');
$source=pca_validar_apontamento(['data'=>'2026-12-09','recursos'=>[['id'=>'m','quantidade'=>1,'dedicacao'=>50,'uso_id'=>9]]],$b,'2026-12-14',[9=>['data'=>'2026-12-09','equipamento'=>'Máquina','custo'=>700,'custo_combustivel'=>300]]);
ok($source['total']===500.0&&$source['recursos'][0]['origem']==='consumo','vínculo ao uso, inclusive combustível já lançado');
erro(function()use($p,$cat){$p['inicio']='2026-02-30';pca_validar_plano($p,$cat);});
erro(function()use($p,$cat){$p['empresa']='OUTRA';pca_validar_plano($p,$cat);});
erro(function()use($p,$cat){$p['quantidade']=101;pca_validar_plano($p,$cat);});
erro(function()use($p,$cat){$p['equipe'][0]['valor']=-1;pca_validar_plano($p,$cat);});
erro(function()use($p,$cat){$p['equipamentos'][0]['dedicacao']=101;pca_validar_plano($p,$cat);});
erro(function()use($b){pca_validar_apontamento(['data'=>'2026-12-09','recursos'=>[['id'=>'outro','quantidade'=>1]]],$b,'2026-12-14');});
erro(function()use($b){pca_validar_apontamento(['data'=>'2026-12-15','recursos'=>[]],$b,'2026-12-14');});
erro(function()use($b){pca_validar_apontamento(['data'=>'2026-12-09','recursos'=>[['id'=>'e','quantidade'=>-1]]],$b,'2026-12-14');});
$cases=[];foreach(['uteis','seg_sab','corridos']as$cal)foreach([['2026-12-05','2026-12-13'],['2028-02-27','2028-03-03'],['2026-01-01','2026-12-31']]as$ds){$x=$p;$x['inicio']=$ds[0];$x['fim']=$ds[1];$x['calendario']=$cal;$v=pca_validar_plano($x,$cat);$cases[]=['plano'=>$v,'orcamento'=>$v['orcamento']];}
file_put_contents(__DIR__.'/calculos-esperados.json',json_encode($cases,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
echo "PASS: equipe, diárias, mensal/30, corte por data, rateio, vínculo aos usos, dias sem utilização e validações.\n";
