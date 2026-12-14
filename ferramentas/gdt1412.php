<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "614710e59140291a2874d3e5ae27b9de04743fcc",
  "report": "publicacao_gantt_datas_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 715425,
      "md5": "94036f6b1911e203f8e5e62ff5d14d0e",
      "sha256": "602a1f3cd0fd6d1c46357563ce90569b31758417961e9ea19e93863c520f8303",
      "before_git_sha1_normalized": "d020000d1c8c610e5dab5f7cea15f9c34ac56c69"
    },
    {
      "path": "tutorial.js",
      "bytes": 109705,
      "md5": "02f58524704d6ccf36e9ddab3a9db277",
      "sha256": "21b6a66d24c8c058d27770874e7c99e03f37cf637c1d5b9cf47f25f62f4bf25e",
      "before_git_sha1_normalized": "a4bf1f43395c90844832227bd425b35bd5ce4d06"
    }
  ],
  "commits": [
    {
      "sha": "614710e59140291a2874d3e5ae27b9de04743fcc",
      "message": "Gantt: alinhar barras e marcadores às datas finais de cada atividade"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: datas e barras do Gantt alinhadas'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-datas-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
