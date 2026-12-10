<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "b379bc1b8bdd8650091d6c2ab4d33106f5cfa49e",
  "report": "publicacao_planos_selecao_20261210.json",
  "file_count": 1,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 43830,
      "md5": "49e28a98ec25329ac4485d2377c8f8c0",
      "sha256": "e2a32f09d3eb11ee5780ac7660f99007201e6c3dd671268d7c3a89011b8b91aa",
      "before_git_sha1_normalized": "30ee5a01684ae12bf49a62c2e7d5b9e993fe48a3"
    }
  ],
  "commits": [
    {
      "sha": "b379bc1b8bdd8650091d6c2ab4d33106f5cfa49e",
      "message": "Impactos: selecionar planos de ação e baixar relatório com ações e análise de produtividade"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: seleção e PDF dos planos de ação'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/planos-selecao-20261210',$rev);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
