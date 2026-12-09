<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "b61010be1f8fdcfc4974ec9300cc077719037406",
  "report": "publicacao_impactos_exec_20261209.json",
  "file_count": 6,
  "files": [
    {
      "path": "inc/impactos_executivo.php",
      "bytes": 3750,
      "md5": "5dd700ebc38a14fd47631c974ca60d76",
      "sha256": "788fd91578fc05b9e5ad9213c03e4f3fd5fa2f83f57c151444c521499a1b49a3",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/modelo.php",
      "bytes": 36174,
      "md5": "7ebe6f500bbf3a21b67bce94353b4615",
      "sha256": "95af460d785f4904f0ad6857551ca7c4a012d4cb7b6bc2730ff5fd9940125ee9",
      "before_git_sha1_normalized": "6562b7525045221c0bf45344bd85562644b608d3"
    },
    {
      "path": "api.php",
      "bytes": 282499,
      "md5": "e6b2a98d51e5ed109d14e63e276e570b",
      "sha256": "57aa4dbd91ff323a97e4bdc6fb2a774a967f6b40276b7b0989dcc27960598679",
      "before_git_sha1_normalized": "6a0a9978f0b2d041b2660b7a9fc0a31285252d67"
    },
    {
      "path": "impactos_exec.css",
      "bytes": 6775,
      "md5": "bf7d13971ebe90c51fdb8c33d8a68410",
      "sha256": "b483bd060a9deddfa898c1874bff5e5b71447a3b5da599cc65e3cdccb5c4ec3e",
      "before_git_sha1_normalized": null
    },
    {
      "path": "impactos_exec.js",
      "bytes": 32842,
      "md5": "a4659eedd7d9ef28bbdc42dd1275425d",
      "sha256": "9bd400ecb36c0588b2c2c706dec7335040636bd65f90e4530946be91979c512d",
      "before_git_sha1_normalized": null
    },
    {
      "path": "index.php",
      "bytes": 12440,
      "md5": "b9c966568f6e18964c000f3b66f0b47f",
      "sha256": "96c9bf1644194cc380c0849a7ee54b93a360f59086382c185f62eb2d72f27c47",
      "before_git_sha1_normalized": "3ef288db44146aa73909bbf061989782a83f7931"
    }
  ],
  "commits": [
    {
      "sha": "b61010be1f8fdcfc4974ec9300cc077719037406",
      "message": "Impactos: painel executivo, plano de ação e relatórios Diretoria, Cliente validado e Completo"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$revision=getenv('PUB_REV');$m['commits'][]=['sha'=>$revision,'message'=>'Publicador seletivo: painel executivo e relatórios de impactos aprovados'];
require_once $m['target'].'/inc/nucleo.php';
$cols=['id','obra_id','data','servico','empresas','motivo','solucionado','tempo','quando','paralisacao','setor','registrado_por_empresa','solucao','solucionado_por','solucionado_em'];
$disponiveis=colunas_tabela(bd(),config()['driver'],'impactos');$cols=array_values(array_intersect($cols,$disponiveis));
$sql='SELECT '.implode(',',$cols).' FROM impactos ORDER BY obra_id,id';
$antes=bd()->query($sql)->fetchAll(PDO::FETCH_ASSOC);$hashAntes=hash('sha256',json_encode($antes,JSON_UNESCAPED_UNICODE));
$work='/home/u502500687/.codex-publicacoes/impactos-exec-20261209-b61010b';
$r=ps_publicar($m,$work,$revision);
if($r['status']==='concluida'){
 foreach($m['files'] as $f)if(function_exists('opcache_invalidate'))@opcache_invalidate($m['target'].'/'.$f['path'],true);
 require_once $m['target'].'/inc/impactos_executivo.php';
 $schemaAntes=colunas_tabela(bd(),config()['driver'],'impactos');
 $schemaBackup=$work.'/schema-antes.json';if(!is_file($schemaBackup))ps_json($schemaBackup,['colunas'=>$schemaAntes,'registros'=>count($antes),'hash'=>$hashAntes]);
 impactos_exec_garantir();
 if(!in_array('exec_meta',colunas_tabela(bd(),config()['driver'],'impactos'),true))throw new RuntimeException('Coluna de metadados não disponível.');
 $depois=bd()->query($sql)->fetchAll(PDO::FETCH_ASSOC);
 $hashDepois=hash('sha256',json_encode($depois,JSON_UNESCAPED_UNICODE));
 $r['schema']='exec_meta aditivo disponível';$r['registros_antes']=count($antes);$r['registros_depois']=count($depois);$r['historico_preservado']=hash_equals($hashAntes,$hashDepois);$r['hash_historico_antes']=$hashAntes;$r['hash_historico_depois']=$hashDepois;
 $r['integridade']='Seis arquivos conferidos por MD5 e SHA-256';$r['relatorios']=['Diretoria','Cliente validado','Completo'];
 $r['validacao_cliente']='Responsabilidade explicitamente validada pela gestão; fornecedores externos não incluídos automaticamente.';
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);
}
echo json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);exit($r['status']==='concluida'?0:1);
