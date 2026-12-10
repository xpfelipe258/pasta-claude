<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "295ecab30db82b9c51aa586d57f860df5278ec5d",
  "report": "publicacao_impactos_selecao_20261210.json",
  "file_count": 2,
  "files": [
    {
      "path": "impactos_exec.js",
      "bytes": 38114,
      "md5": "3fcfb623e63ec15579afdd9897e4f624",
      "sha256": "05311c733e710f5b943adab93218d74f3de38d24429b715d67341d83ef3240ef",
      "before_git_sha1_normalized": "22232b497fc37c6ca72413c9290c01b326bc5297"
    },
    {
      "path": "impactos_exec.css",
      "bytes": 8977,
      "md5": "c7273de34072ba5fdcf305aab05a0998",
      "sha256": "8630dda480b34bf034e03b58bb4ee8ac317d2fa9acb7fafb648d4046af32f497",
      "before_git_sha1_normalized": "026d546c9af77592d369dcef60c2072300da2973"
    }
  ],
  "commits": [
    {
      "sha": "295ecab30db82b9c51aa586d57f860df5278ec5d",
      "message": "Impactos: selecionar ocorrências e gerar relatórios baseados nos selecionados"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicador seletivo: seleção de ocorrências nos relatórios de impactos'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/impactos-selecao-20261210',$rev);
if($r['status']==='concluida'){$r['integridade']='Dois arquivos conferidos por MD5 e SHA-256';$r['banco']='Nenhuma alteração em dados ou estrutura';ps_json($m['target'].'/dados_obras/'.$m['report'],$r);}
echo json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);exit($r['status']==='concluida'?0:1);
