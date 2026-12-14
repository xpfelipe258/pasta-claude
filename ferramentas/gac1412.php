<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$root='/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras';
$_SERVER['DOCUMENT_ROOT']=dirname(dirname($root));
require $root.'/inc/nucleo.php';require $root.'/inc/modelo.php';
$obra=(int)getenv('AUDIT_OBRA');if($obra<1)throw new RuntimeException('Informe a obra.');
definir_obra_atual($obra);
$pdo=bd();$pdo->beginTransaction();
try {
 $m=['empresas'=>[],'cliente'=>[],'metas'=>[],'impactos'=>[],'tabelas'=>[],'datas'=>[],'obra_empresa'=>null,'cronograma_padrao'=>sistema_ler('dados_legados','0')==='1'];
 foreach(q('SELECT id,nome,aba,col_obs FROM empresas ORDER BY ordem,id')->fetchAll() as $e){
  $x=['nome'=>$e['nome'],'aba'=>$e['aba'],'col_obs'=>$e['col_obs'],'servicos'=>[],'registros'=>[]];
  foreach(q('SELECT col,nome,frente,id_crono,escopo FROM servicos WHERE empresa_id=? ORDER BY ordem,id',[$e['id']])->fetchAll() as $s)$x['servicos'][]=['col'=>$s['col'],'nome'=>nome_servico_padrao($s['nome']),'frente'=>$s['frente'],'id'=>(string)$s['id_crono'],'escopo'=>numero($s['escopo'])];
  foreach(q('SELECT * FROM producao WHERE empresa_id=? ORDER BY data',[$e['id']])->fetchAll() as $p){if($p['col']===$e['col_obs'])continue;$dia=substr($p['data'],0,10);$v=valor_celula($p);if(is_numeric($v))$x['registros'][$dia]['v'][$p['col']]=0+$v;$m['datas'][]=$dia;}
  $m['empresas'][]=$x;
 }
 foreach(q('SELECT id,servico,qtd,inicio_plan,meta_dia,du_semana,prazo,peso,frente FROM cliente ORDER BY id')->fetchAll() as $c){$c['linha']=(int)$c['id'];foreach(['qtd','meta_dia','du_semana','peso'] as $k)$c[$k]=numero($c[$k]);$c['servico']=nome_servico_padrao($c['servico']);$m['cliente'][]=$c;}
 $spec=tabelas_spec();
 foreach(['bm_atividades','bm_apontamentos','bm_fechamentos','bm_fech_atividades','bm_periodos','apontamentos'] as $t)$m['tabelas'][$t]=linhas_tabela($t,$spec[$t]);
 foreach(['bm_manual','bm_transferencias','cronograma_importado','contratos_cliente'] as $k)$m[$k]=json_decode((string)sistema_ler($k,'null'),true);
 $m['bm_modo']=sistema_ler('bm_modo','producao');$m['datas']=array_values(array_unique($m['datas']));sort($m['datas']);
 $out=json_encode(['obra_id'=>$obra,'modelo'=>$m,'em'=>date('c')],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
 echo json_encode(['bytes'=>strlen($out),'gzip_base64'=>base64_encode(gzencode($out,9))],JSON_THROW_ON_ERROR);
}finally{if($pdo->inTransaction())$pdo->rollBack();}
