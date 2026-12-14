<?php
require __DIR__.'/../inc/custos_atividades_calculos.php';
function ok($v,$m){if(!$v)throw new RuntimeException($m);}
$raw=[
['codigo'=>'A','empresa'=>'CMM','item'=>'1','atividade'=>'Atividade A','item_desc'=>'Galpão','unidade'=>'un','qtd'=>100,'peso'=>.3,'valor_rotula'=>1000,'valor_qpc'=>99999],
['codigo'=>'B','empresa'=>'CMM','item'=>'1','atividade'=>'Atividade B','item_desc'=>'Galpão','unidade'=>'un','qtd'=>200,'peso'=>.7,'valor_rotula'=>1000,'valor_qpc'=>99999],
['codigo'=>'C','empresa'=>'OUTRA','item'=>'1','atividade'=>'Outra','item_desc'=>'Outro','unidade'=>'un','qtd'=>10,'peso'=>1,'valor_rotula'=>5000]
];
$cat=pca_precos_catalogo($raw);
ok($cat[0]['receita_base']['valor_atividade']===300.0,'Distribuir o valor pelos pesos');
ok($cat[0]['receita_base']['valor_unitario']===3.0,'Valor unitário sem repetir o item');
ok(pca_receita_meta($cat[0],25)['total']===75.0,'Receita da meta');
ok(pca_receita_meta($cat[2],2)['total']===1000.0,'Empresas isoladas');
$in=['codigo_atividade'=>'A','empresa'=>'CMM','inicio'=>'2026-12-07','fim'=>'2026-12-13','calendario'=>'uteis','quantidade'=>25,'equipe'=>[],'equipamentos'=>[['id'=>'m','nome'=>'Plataforma','quantidade'=>1,'valor'=>9000,'cobranca'=>'mensal','dedicacao'=>50]],'receita_prevista'=>['total'=>99999999]];
$p=pca_validar_plano($in,$cat);
ok($p['receita_prevista']['total']===75.0,'Servidor ignora receita forjada');
ok($p['orcamento']['equipamentos']===1050.0,'Mensal/30 × 7 dias × 50%');
ok(pca_mesma_receita($p['receita_prevista'],json_decode(json_encode($p['receita_prevista']),true)),'Snapshot estável no JSON');
$novo=$p['receita_prevista'];$novo['valor_unitario']=4;ok(!pca_mesma_receita($p['receita_prevista'],$novo),'Detectar alteração do contrato');
$in['inicio']='2027-01-01';$in['fim']='2027-01-31';$in['equipamentos'][0]['valor']=10000;$in['equipamentos'][0]['dedicacao']=100;
$p=pca_validar_plano($in,$cat);ok($p['orcamento']['equipamentos']===10333.33,'Não arredondar a diária antes de calcular o período');
$x=$raw;$x[]=['codigo'=>'Z','empresa'=>'CMM','item'=>'1','qtd'=>0,'peso'=>.1,'valor_rotula'=>1000,'unidade'=>'un'];$x=pca_precos_catalogo($x);ok(pca_receita_meta($x[0],10)['total']===27.27,'Peso de atividade com quantidade zero segue a medição');
$x=$raw;$x[0]['valor_rotula']=null;$x=pca_precos_catalogo($x);ok($x[0]['receita_base']===null,'Não substituir por contrato do cliente');
$x=$raw;$x[0]['valor_rotula']=0;$x=pca_precos_catalogo($x);ok(pca_receita_meta($x[0],10)['total']===0.0,'Zero cadastrado é uma base válida');
$x=$raw;$x[0]['peso']=0;$x[1]['peso']=0;$x=pca_precos_catalogo($x);ok($x[0]['receita_base']===null,'Peso inválido não vira ganho fictício');
echo "PASS: preço da executora, pesos do item, meta, empresas, tarifa mensal/30, rateio, arredondamento e snapshot de receita.\n";
