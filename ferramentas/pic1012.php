<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "7b54050d2faf3d463a248aa9eb4880e21843bde9",
  "report": "publicacao_impactos_causadores_20261210.json",
  "file_count": 1,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 46063,
      "md5": "5d6f280484dcfb59f2eb1a40239d0441",
      "sha256": "2a73636bf3551340f561ed8e5c71eb6c4adb8d2b7eb3ab6117a7b7c2d535f64d",
      "before_git_sha1_normalized": "da3e6d99704873cfc2e2b85e38038fe2c60fcc74"
    }
  ],
  "commits": [
    {
      "sha": "7b54050d2faf3d463a248aa9eb4880e21843bde9",
      "message": "Impactos: ranking de causadores e média de dias úteis por ocorrência no relatório executivo"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: ranking e média de dias por causador de impactos'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/impactos-causadores-20261210',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
