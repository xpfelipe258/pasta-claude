<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$root='/home/u502500687/.codex-publicacoes/colaboradores-empresa-20261214/preflight-'.bin2hex(random_bytes(5));
$files=json_decode(<<<'JSON'
[{"path":"sesmt.php","bytes":77709,"md5":"b37bde6b3439f7bf4e1fbcd3a4065883","sha256":"8584eb0433864ceebe94b60691134b250d4a302fe118acdf85aa0cd4d013912e","before_git_sha1_normalized":"4e6bddb5d189f075c82bf778b895f9b214b658a2"},{"path":"inc/rh_colaboradores_obra.php","bytes":20654,"md5":"825c948d7e6f1bd9d95e005458873d3b","sha256":"5421f1b88bc48359016601e5fe629490ff531a19b60c6b88182fc9ae7f73bf92","before_git_sha1_normalized":"6b3087cf4f8de14c28189d182340cbe8281c9226"},{"path":"inc/rh_pessoas.php","bytes":27690,"md5":"23da04161580878c84d1ff540311cbf5","sha256":"e1be7fe78bfd751d0862ad33941cdd9ca605fa9940db5b14283aeda26e1210bb","before_git_sha1_normalized":"9af57322e1b8210b3628e3374ff1d10976b381e8"},{"path":"inc/rh_custos.php","bytes":14596,"md5":"b308ead83f1ee7959ee56dcb8137e486","sha256":"4561078ebb6b3d9ef475cdb3247a990d43e8d0c7b49865e3f3b568caa54245ef","before_git_sha1_normalized":"44887f0cb57e5a3a05d1a684585ff0260eb2d5f4"},{"path":"tutorial.js","bytes":113341,"md5":"623ff1f75003298bc8e9e39d1c60d7ce","sha256":"f6031ab70a11292ac6bdd055076fecdeeb88a7a213caaa675304066b44d96295","before_git_sha1_normalized":"4739bc2873a7983c53d04d4311a23765e9a33c40"}]
JSON
,true,512,JSON_THROW_ON_ERROR);
$written=[];
try{
 mkdir($root.'/inc',0700,true);
 foreach($files as $f){$b=ps_baixar('https://raw.githubusercontent.com/xpfelipe258/pasta-claude/a7dc208cd34f593c8008890b5fd092b896163292/maciel/'.$f['path']);if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash divergente: '.$f['path']);if(substr($f['path'],-4)==='.php')token_get_all($b,TOKEN_PARSE);file_put_contents($root.'/'.$f['path'],$b);$written[]=$root.'/'.$f['path'];}
 $test=ps_baixar('https://raw.githubusercontent.com/xpfelipe258/pasta-claude/a7dc208cd34f593c8008890b5fd092b896163292/ferramentas/test_colaboradores_empresa.php');if(hash('sha256',$test)!=='8bb21b0843deeb561bac472fc9793488c7ff2eeeeca3a8681582b81deea7e5c8')throw new RuntimeException('Teste divergente.');token_get_all($test,TOKEN_PARSE);
 file_put_contents($root.'/teste.php',$test);$written[]=$root.'/teste.php';
 foreach(['rh_pessoas.php','sesmt_modelo.php'] as $shim){file_put_contents($root.'/'.$shim,'<?php // Dependências substituídas por funções isoladas no teste.');$written[]=$root.'/'.$shim;}
 set_error_handler(static function($n,$m,$f,$l){if(error_reporting()&$n)throw new ErrorException($m,0,$n,$f,$l);return false;});
 ob_start();(static function($dir){$argv=[$dir.'/teste.php',$dir];require $dir.'/teste.php';})($root);$log=trim(ob_get_clean());restore_error_handler();
 $html=file_get_contents($root.'/preview.html');
 echo json_encode(['status'=>'validada','teste'=>$log,'preview_html'=>$html],JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
}catch(Throwable $e){while(ob_get_level())ob_end_clean();echo json_encode(['status'=>'falhou','erro'=>$e->getMessage(),'linha'=>$e->getLine(),'arquivo'=>basename($e->getFile())],JSON_UNESCAPED_UNICODE);}
finally{if(is_file($root.'/preview.html'))unlink($root.'/preview.html');foreach(array_reverse($written) as $p)if(is_file($p))unlink($p);if(is_dir($root.'/inc'))rmdir($root.'/inc');if(is_dir($root))rmdir($root);}
