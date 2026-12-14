<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "d4145d3c853fd02ed02034f64ac6ceece9eea13d",
  "report": "publicacao_gantt_ponderado_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 741402,
      "md5": "d5e0de2599a712433ead6f9e7d6c0b66",
      "sha256": "f7ee5c4cfdccbc6811d74728da35af0c116eb508e7cd64388dfb9b1e5c27a6cc",
      "before_git_sha1_normalized": "2ee514df934c033a26acb07e03056f9ce1bcb2ce"
    },
    {
      "path": "tutorial.js",
      "bytes": 112410,
      "md5": "4884c8ef666600d7648c1a708744416c",
      "sha256": "1b3dd118509a846f65d3f906d01625be158e55effd548db0546574c6d2cf7da6",
      "before_git_sha1_normalized": "cebda658f0ddf7cbd9228d2fc2155b342afa68be"
    }
  ],
  "commits": [
    {
      "sha": "d4145d3c853fd02ed02034f64ac6ceece9eea13d",
      "message": "Gantt: cronograma Geral em PDF e avanço ponderado pelos pesos do catálogo"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');
$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: cronograma Geral e avanço ponderado do catálogo'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-ponderado-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
