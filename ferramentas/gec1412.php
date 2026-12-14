<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "9c62d4c454e57cd64bc365fcdab534020e7ac1d4",
  "report": "publicacao_gantt_estrutura_cobertura_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 729337,
      "md5": "2fbef9d37e1b930e890f7e559ccd15a9",
      "sha256": "9881ced25dc587a00ea5683089c42bcbabeeaca374a7656c1b4eccdeccca6e3d",
      "before_git_sha1_normalized": "cad5367e496b9d0f5f8f3a8787f63a6b59ebf38f"
    },
    {
      "path": "tutorial.js",
      "bytes": 111066,
      "md5": "8ff66eded1c41b063701c151ef65d58b",
      "sha256": "6816ccde33a59fba56505bd5916bcdbdca492db6172bbc29a9b19d2928b227e5",
      "before_git_sha1_normalized": "ee03828e085108fb3def18f0f4280f21ddf58a84"
    }
  ],
  "commits": [
    {
      "sha": "9c62d4c454e57cd64bc365fcdab534020e7ac1d4",
      "message": "Gantt: criar cronogramas de Estrutura EJ+CMM e Cobertura Globo com datas independentes"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: cronogramas Estrutura e Cobertura'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-estrutura-cobertura-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
