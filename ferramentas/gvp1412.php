<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "d8f72dce92444c64dcf6ff94f28fc9142987f2b3",
  "report": "publicacao_gantt_previa_20261214.json",
  "file_count": 2,
  "files": [
    {
      "path": "app.js",
      "bytes": 739662,
      "md5": "24cb9293cec24f5ef85f54e69be40931",
      "sha256": "7ecb98b77f862e59f4f70ff0462cbce05c19ed4a8ff95c2fab742c10bac72633",
      "before_git_sha1_normalized": "603e7c4d94f710705d1d91864de9646f9d5e2f9d"
    },
    {
      "path": "tutorial.js",
      "bytes": 111990,
      "md5": "d39e3ab28918d08dd426cd392921e26c",
      "sha256": "d4652983236533860248d5b40a648058fe6edcb0fab9937aa061f7648abc1883",
      "before_git_sha1_normalized": "ad1051c1818c599ad43a3067ff3ef68270beab4f"
    }
  ],
  "commits": [
    {
      "sha": "d8f72dce92444c64dcf6ff94f28fc9142987f2b3",
      "message": "Gantt: prévia padrão do cronograma com período planejado e aviso de alterações"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');
$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: prévia padrão do cronograma e cabeçalho com período planejado'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/gantt-previa-20261214',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
