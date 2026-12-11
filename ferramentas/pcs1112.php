<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "282e6fe823112d5d7c04da78afdf2768e13ce5b5",
  "report": "publicacao_sesmt_colaborador_simples_20261211.json",
  "file_count": 3,
  "files": [
    {
      "path": "inc/sesmt_novo_colaborador.php",
      "bytes": 3916,
      "md5": "6975359d3b89ff493d487f2db3dbf958",
      "sha256": "606337df89df78c91d0367f8ab494754911cf5972c26c0113752ab3c2c1ee96b",
      "before_git_sha1_normalized": "b2ef12e2978f449f02952eb52b54e3938e759b4b"
    },
    {
      "path": "sesmt_colaborador.js",
      "bytes": 3069,
      "md5": "7be7e7916649754a7c485fb1f3ebc15f",
      "sha256": "c649d01e0ea9e859dd231aacfe0e9790389640e5770e12e9e811ef95583c56db",
      "before_git_sha1_normalized": "2e566ac629c9af38ffe150b1e5623cfa344e5162"
    },
    {
      "path": "sesmt.php",
      "bytes": 73149,
      "md5": "01e9137cb8a1902f234bdc1d1e0ea297",
      "sha256": "c6784ebf9d3a3286ee861e79e924eabb856265015dfad278734668720e655ed5",
      "before_git_sha1_normalized": "f24dcd6be2d5b0f80491e0f4118504557f600e80"
    }
  ],
  "commits": [
    {
      "sha": "282e6fe823112d5d7c04da78afdf2768e13ce5b5",
      "message": "SESMT: cadastro inicial somente com nome e empresa para completar ficha e documentos depois"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: cadastro de colaborador com nome e empresa'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/sesmt-colaborador-simples-20261211',$rev);
if($r['status']==='concluida'&&function_exists('opcache_invalidate'))foreach(['sesmt.php','inc/sesmt_novo_colaborador.php'] as $path)opcache_invalidate($m['target'].'/'.$path,true);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
