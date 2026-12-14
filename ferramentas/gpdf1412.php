<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "e10559e7963679d0d06fade3beba70467a528e75",
  "report": "publicacao_gantt_pdf_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 739940,
      "md5": "6767062d8293d8d1e4146e8cc145927b",
      "sha256": "db48a54c8652b14a94ff3f314be40079e1f6c083b709b6de963002a83d06bb46",
      "before_git_sha1_normalized": "38dc81401aa84d1ed340811f8a4841cfec5a71ab"
    },
    {
      "path": "tutorial.js",
      "bytes": 111817,
      "md5": "b861b6e3e1760079df5db040a0694ca0",
      "sha256": "04034a2d73029a6104fbea9e4416444461aaec564c645f7f0b20c24037460d85",
      "before_git_sha1_normalized": "14f3f9fb0b5a6ebd358995b8e64febe72f2eb458"
    }
  ],
  "commits": [
    {
      "sha": "e10559e7963679d0d06fade3beba70467a528e75",
      "message": "Gantt: PDFs separados de Estrutura e Cobertura, com cabeçalho CMM e avanço físico"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: download PDF dos cronogramas e cabeçalho CMM'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-pdf-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
