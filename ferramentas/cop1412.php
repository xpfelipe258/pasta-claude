<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "58994240b98f5b636db88310981276ea42321136",
  "report": "publicacao_colaboradores_empresa_20261214.json",
  "file_count": 5,
  "files": [
    {
      "path": "sesmt.php",
      "bytes": 77711,
      "md5": "f8e21109ce60ddf8b1a6c91a3016776a",
      "sha256": "37f2a4d204c3826b93d3127607eb2f2c143fd2b383f9516469deac2876827c07",
      "before_git_sha1_normalized": "4e6bddb5d189f075c82bf778b895f9b214b658a2"
    },
    {
      "path": "inc/rh_colaboradores_obra.php",
      "bytes": 20654,
      "md5": "825c948d7e6f1bd9d95e005458873d3b",
      "sha256": "5421f1b88bc48359016601e5fe629490ff531a19b60c6b88182fc9ae7f73bf92",
      "before_git_sha1_normalized": "6b3087cf4f8de14c28189d182340cbe8281c9226"
    },
    {
      "path": "inc/rh_pessoas.php",
      "bytes": 27869,
      "md5": "e28ef7752447ad6a2ebf18db31628c3a",
      "sha256": "156ad8ebdcb7b8bbe531e1181df7d62e111c6a359f41a9aac412361bde8bb6be",
      "before_git_sha1_normalized": "9af57322e1b8210b3628e3374ff1d10976b381e8"
    },
    {
      "path": "inc/rh_custos.php",
      "bytes": 14596,
      "md5": "b308ead83f1ee7959ee56dcb8137e486",
      "sha256": "4561078ebb6b3d9ef475cdb3247a990d43e8d0c7b49865e3f3b568caa54245ef",
      "before_git_sha1_normalized": "44887f0cb57e5a3a05d1a684585ff0260eb2d5f4"
    },
    {
      "path": "tutorial.js",
      "bytes": 113341,
      "md5": "623ff1f75003298bc8e9e39d1c60d7ce",
      "sha256": "f6031ab70a11292ac6bdd055076fecdeeb88a7a213caaa675304066b44d96295",
      "before_git_sha1_normalized": "4739bc2873a7983c53d04d4311a23765e9a33c40"
    }
  ],
  "commits": [
    {
      "sha": "b5e20df54f7e1731b776aa6e0e52ff6f947667e1",
      "message": "Gestão: colaboradores e folha por empresa, com retirada da obra mantendo ficha no RH"
    },
    {
      "sha": "58994240b98f5b636db88310981276ea42321136",
      "message": "Colaboradores: preservar tema e otimizar consulta de custos do RH"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/colaboradores-empresa-20261214';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$preLock=fopen($work.'/preflight.lock','c');if(!$preLock||!flock($preLock,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
$root=$work.'/testes';$written=[];$handler=false;$erroTeste=null;
try{
 if(!is_dir($root.'/inc'))mkdir($root.'/inc',0700,true);
 foreach($m['files'] as $f){$b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/'.$f['path']);if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash divergente: '.$f['path']);if(substr($f['path'],-4)==='.php')token_get_all($b,TOKEN_PARSE);file_put_contents($root.'/'.$f['path'],$b);$written[]=$root.'/'.$f['path'];}
 $test=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/ferramentas/test_colaboradores_empresa.php');
 if(hash('sha256',$test)!=='8bb21b0843deeb561bac472fc9793488c7ff2eeeeca3a8681582b81deea7e5c8')throw new RuntimeException('Teste divergente.');token_get_all($test,TOKEN_PARSE);
 file_put_contents($root.'/teste.php',$test);$written[]=$root.'/teste.php';
 foreach(['rh_pessoas.php','sesmt_modelo.php'] as $shim){file_put_contents($root.'/'.$shim,'<?php // Dependências substituídas por funções isoladas no teste.');$written[]=$root.'/'.$shim;}
 set_error_handler(static function($n,$msg,$f,$l){if(error_reporting()&$n)throw new ErrorException($msg,0,$n,$f,$l);return false;});$handler=true;
 ob_start();(static function($dir){$argv=[$dir.'/teste.php',$dir];require $dir.'/teste.php';})($root);$log=trim(ob_get_clean());
}catch(Throwable $e){while(ob_get_level())ob_end_clean();$erroTeste=$e->getMessage().' ('.basename($e->getFile()).':'.$e->getLine().')';}
finally{if($handler)restore_error_handler();if(is_file($root.'/preview.html'))unlink($root.'/preview.html');foreach(array_reverse($written) as $p)if(is_file($p))unlink($p);if(is_dir($root.'/inc'))rmdir($root.'/inc');if(is_dir($root))rmdir($root);}
if($erroTeste!==null){echo json_encode(['status'=>'teste_falhou','erro'=>$erroTeste],JSON_UNESCAPED_UNICODE);exit(1);}
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: colaboradores e folha por empresa, retirada da obra sem excluir RH'];
$r=ps_publicar($m,$work,$rev);$r['teste']=$log;$r['temporarios_removidos']=!is_dir($root);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
