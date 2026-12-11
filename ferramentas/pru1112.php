<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "ddfa2da43ad185568f7b15f848e3f5d1e9edb478",
  "report": "publicacao_rdo_redmine_upload_20261211.json",
  "file_count": 1,
  "files": [
    {
      "path": "rdo_redmine.php",
      "bytes": 10495,
      "md5": "5d05f01eaa21199aaaf4cb403c23e209",
      "sha256": "29847d8bb3f7969f34ead5ca1a42178cd6760b32b385535845a724ff7ac9308a",
      "before_git_sha1_normalized": "e3306ae72e37d1f196f07a02335b19496c2f4c58"
    }
  ],
  "commits": [
    {
      "sha": "d67445b5b7c3c149796013d696d6a7d6727a8014",
      "message": "Auditoria somente leitura do envio de RDO e tarefas existentes no Redmine"
    },
    {
      "sha": "ddfa2da43ad185568f7b15f848e3f5d1e9edb478",
      "message": "RDO Redmine: corrigir transmissão de PDFs e distinguir timeout de recusa de anexo"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: transmissão e diagnóstico do PDF do RDO ao Redmine'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/rdo-redmine-upload-20261211',$rev);
if($r['status']==='concluida'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/rdo_redmine.php',true);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
