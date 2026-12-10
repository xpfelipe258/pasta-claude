<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "2360e5b482740a8b36e0739b393e9429f90f41fa",
  "report": "publicacao_impactos_graficos_20261210.json",
  "file_count": 1,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 48433,
      "md5": "a98667344e6400cf2c8079703b36d8fc",
      "sha256": "bd62a58b59fed8ea901904ddf77cf89f77cf7f3926f51da5d0eb640a996c76b8",
      "before_git_sha1_normalized": "1890aa79fb2ab4a3f00c73e7964ed1d3938eef91"
    }
  ],
  "commits": [
    {
      "sha": "2360e5b482740a8b36e0739b393e9429f90f41fa",
      "message": "Impactos: gráficos de quantidade e média de dias por causador no relatório executivo"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: gráficos de causadores no relatório executivo'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/impactos-graficos-20261210',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
