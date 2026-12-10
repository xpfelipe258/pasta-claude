<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "cdbd688d07d2c7bceaa7694c34462e35cd6d0149",
  "report": "publicacao_planos_joists_20261210.json",
  "file_count": 2,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 39297,
      "md5": "8a81af4d9cba4564d80e606dfc36b17b",
      "sha256": "f98df2832aa0ce5f10d3d01e8ea70aa93bdcfc9ea1d70bc2d3d2de90ef0eb0f4",
      "before_git_sha1_normalized": "eae7b05ba1afb200c5de1654e824ac9ca8c89d9c"
    },
    {
      "path": "inc/impactos_executivo.php",
      "bytes": 4256,
      "md5": "b5496db9160443c106e8840b9f937f03",
      "sha256": "0eb10f96f8a83cc506192804912501551cb06bba4d1ec27230df35ef65aeac95",
      "before_git_sha1_normalized": "219107fb938eb0ab304b853741758fe3b69cd9e4"
    }
  ],
  "commits": [
    {
      "sha": "cdbd688d07d2c7bceaa7694c34462e35cd6d0149",
      "message": "Impactos: análise de produtividade editável e planos ativos preservando ocorrências solucionadas"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: análise editável e acompanhamento independente do plano de ação'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/planos-joists-tela-20261210',$rev);
if($r['status']==='concluida'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/inc/impactos_executivo.php',true);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
