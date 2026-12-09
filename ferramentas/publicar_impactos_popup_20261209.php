<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "840f30adda3ad33a98a0842df286677302601bdd",
  "report": "publicacao_impactos_popup_20261209.json",
  "file_count": 2,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 34869,
      "md5": "a1b33033b8f1986919a37fb6f3c365d9",
      "sha256": "d2e26b9db4282398863ac575818f4505b501da651ea6f7f5cab90e07ab2985a0",
      "before_git_sha1_normalized": "87ea5124070792e0c42efb3564b48fe9925ac724"
    },
    {
      "path": "impactos_exec.css",
      "bytes": 8455,
      "md5": "e5a72e09152406401b71be15bc9f9d65",
      "sha256": "2eb2846467719d3c77735aebf92706784b6eb18e3b0e3f346737f168b88781e6",
      "before_git_sha1_normalized": "15bd60c748424f0a46a569a011b09f29dd3ffd2c"
    }
  ],
  "commits": [
    {
      "sha": "840f30adda3ad33a98a0842df286677302601bdd",
      "message": "Impactos: edição em popup com salvar, cancelar e Escape"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicador seletivo: edição de impactos em popup'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/impactos-popup-20261209',$rev);
if($r['status']==='concluida'){$r['integridade']='Dois arquivos conferidos por MD5 e SHA-256';$r['banco']='Nenhuma alteração em dados ou estrutura';ps_json($m['target'].'/dados_obras/'.$m['report'],$r);}
echo json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);exit($r['status']==='concluida'?0:1);
