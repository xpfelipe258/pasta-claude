<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "b3ac4c88d544d50908ce6ded275667ed500ae870",
  "report": "publicacao_sesmt_colaborador_20261211.json",
  "file_count": 3,
  "files": [
    {
      "path": "inc/sesmt_novo_colaborador.php",
      "bytes": 1500,
      "md5": "716aa85598b61b14f0b710d87c3548c8",
      "sha256": "bc5514ad3146da7036993b7417d6dcceebd558d67c03e3513268e0418294b2bd",
      "before_git_sha1_normalized": null
    },
    {
      "path": "sesmt_colaborador.js",
      "bytes": 3062,
      "md5": "078fc9d0cf31af3a63b98d2f1e8d79bb",
      "sha256": "e6fcdb34a60891dab26e3a4a0d7c0bfe553cf77127e04089c96baa752d802fef",
      "before_git_sha1_normalized": null
    },
    {
      "path": "sesmt.php",
      "bytes": 71792,
      "md5": "d630c521a247335367d133e1af773b97",
      "sha256": "04d961f038d1be3a571cd2974415528f43227d8429a9422ad514c692143bdb0e",
      "before_git_sha1_normalized": "01e32207a2ed480afb32fa4da887a9be99022a37"
    }
  ],
  "commits": [
    {
      "sha": "b3ac4c88d544d50908ce6ded275667ed500ae870",
      "message": "SESMT: adicionar colaborador pela ocorrência sem perder o formulário e selecionar após cadastro"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: cadastro de colaborador pela ocorrência SESMT'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/sesmt-colaborador-20261211',$rev);
if($r['status']==='concluida'&&function_exists('opcache_invalidate'))foreach(['sesmt.php','inc/sesmt_novo_colaborador.php'] as $path)opcache_invalidate($m['target'].'/'.$path,true);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
