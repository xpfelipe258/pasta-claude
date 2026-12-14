<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "2bcbb43d5e29d6c5bc81360f592484812cba555d",
  "report": "publicacao_gantt_catalogo_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 726669,
      "md5": "3ed2ff65396a827d0c8559ca3445c805",
      "sha256": "f1f324adee13d91680815ddf841f0733ca57e3942264a1b072dd1d04fd6a5848",
      "before_git_sha1_normalized": "5246d3a4017ef503a0c68c99ff6580f76f73ef2b"
    },
    {
      "path": "tutorial.js",
      "bytes": 110498,
      "md5": "81f8add4146e8f1e45c84c7b636c06df",
      "sha256": "ec31426146d78445a0cac034ae503d832ae7bbec4f24e8f3e84dc48deeb7e952",
      "before_git_sha1_normalized": "10b341dd357519013b831ee74b05aea4f8360372"
    }
  ],
  "commits": [
    {
      "sha": "d6f19ca2f802a6d8bdef54061add73cc81998a33",
      "message": "Auditoria somente leitura: catálogo e produção do Gantt, sem dados de pessoas"
    },
    {
      "sha": "2bcbb43d5e29d6c5bc81360f592484812cba555d",
      "message": "Gantt: auditar catálogo CMM/Globo e consolidar avanço físico por atividade das empresas"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: Gantt físico baseado no catálogo e nos lançamentos'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-catalogo-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
