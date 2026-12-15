<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "596115a4a643520f44d160404eb452756e82691a",
  "report": "publicacao_checklist_20261215.json",
  "file_count": 7,
  "files": [
    {
      "path": "checklist.js",
      "bytes": 25946,
      "md5": "6170e9c4058f06e49c07c138a3a50892",
      "sha256": "6e43c1238e2096e6b49e2b1987fbf1ba606a3bf839386119ef44fa7a6d88a59a",
      "before_git_sha1_normalized": null
    },
    {
      "path": "checklist.css",
      "bytes": 11335,
      "md5": "d7091e20a49d9672cda0e087d20c425a",
      "sha256": "1b7e016d831a52c71547600e704c03fdb2605f4a495878e1b6be68702904afc4",
      "before_git_sha1_normalized": null
    },
    {
      "path": "checklist.php",
      "bytes": 1509,
      "md5": "7975cd020aaab2bb16e0b55b1910a83b",
      "sha256": "e181ed90a9c88a5c47f01a7b05e5aee4bd1b84b036db9ce6ce1b91501a5f4616",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/checklist.php",
      "bytes": 9774,
      "md5": "0e7433b74f93b1bb7ee58af40ef6595e",
      "sha256": "2dff9760ccb20de9ce834086911017c8c69c2fedd1d0d48e5159d7db5d17be06",
      "before_git_sha1_normalized": null
    },
    {
      "path": "qualidade.js",
      "bytes": 70759,
      "md5": "ae4e53d11f2dcd5096e9fc8ec428a477",
      "sha256": "f241bac86eb7e34733d06f6c2da5eef091dd689ab7314b1f1b479d8a97db4451",
      "before_git_sha1_normalized": "1592b5057bbfcc1cfc9cff73ea7c7194352af5be"
    },
    {
      "path": "index.php",
      "bytes": 12961,
      "md5": "1163f6c82fa5dd4fc984db442a859363",
      "sha256": "77484b067fce1fa7b073828a7466d1a1fae0fad1172386fdc63306ef5171c89a",
      "before_git_sha1_normalized": "15231a7769a6541f9c81425313cbb639003ed58f"
    },
    {
      "path": "tutorial.js",
      "bytes": 119942,
      "md5": "68c931ef4a96a2788ad764fe129484aa",
      "sha256": "20893600f8574af4301d94b7a6cb56e5c48e2e4fafc866335394f7fb12153322",
      "before_git_sha1_normalized": "222df0d0a654b53f6f92f5bde9bb099834dfcef9"
    }
  ],
  "commits": [
    {
      "sha": "596115a4a643520f44d160404eb452756e82691a",
      "message": "Qualidade: checklist CMM em três mapas com Gantt por local"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/checklist-20261215';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$pre=fopen($work.'/preflight.lock','c');if(!$pre||!flock($pre,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json']as$f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$h=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=ck.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);$revision=$h[0]['sha']??'';
if(!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão indisponível.');
$testRoot=$work.'/teste-'.bin2hex(random_bytes(5));$written=[];$error=null;$testLog='';$integration=[];$handler=false;$level=ob_get_level();ob_start();
try{
 mkdir($testRoot.'/inc',0700,true);mkdir($testRoot.'/tests',0700,true);
 $f=current(array_filter($m['files'],fn($x)=>$x['path']==='inc/checklist.php'));
 $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/inc/checklist.php');
 if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash do módulo divergente.');token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/inc/checklist.php',$b);$written[]=$testRoot.'/inc/checklist.php';
 $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/ferramentas/test_checklist_cmm.php');
 if(sha1('blob '.strlen($b)."\0".$b)!=='4c7888be7b3ec624e795b5465c3656654b288f7c')throw new RuntimeException('Hash dos testes divergente.');token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/tests/checklist.php',$b);$written[]=$testRoot.'/tests/checklist.php';
 $GLOBALS['QC_TEST_LIB']=$testRoot.'/inc/checklist.php';(static function($f){require $f;})($testRoot.'/tests/checklist.php');unset($GLOBALS['QC_TEST_LIB']);$testLog=trim(ob_get_contents());ob_clean();
 // Conferência somente de leitura das fontes da G200. Nenhuma liberação, produção ou BM é gravado.
 require_once $m['target'].'/inc/nucleo.php';iniciar_sessao();
 $uid=(int)q_global("SELECT id FROM usuarios WHERE ativo=1 AND perfil='admin' ORDER BY id LIMIT 1")->fetchColumn();
 $oid=(int)q_global("SELECT id FROM obras WHERE UPPER(nome) LIKE '%G200%' AND (origem_obra_id IS NULL OR origem_obra_id=0) ORDER BY id LIMIT 1")->fetchColumn();
 if(!$uid||!$oid)throw new RuntimeException('Contexto da G200 indisponível.');$_SESSION['uid']=$uid;$_SESSION['ultimo']=time();$_SESSION['obra_id']=$oid;obra_override($oid);$u=usuario_atual();
 if(!$u||!usuario_pode_obra($u,$oid)||!usuario_pode_modulo($u,'qualidade'))throw new RuntimeException('Contexto sem permissão.');
 set_error_handler(static function($n,$msg,$f,$l){if(error_reporting()&$n)throw new ErrorException($msg,0,$n,$f,$l);return false;});$handler=true;
 qc_access($u);$cat=qc_catalogo();$src=qc_fontes();if(!count($cat))throw new RuntimeException('Catálogo CMM não carregado.');
 $integration=['itens_catalogo_cmm'=>count($cat),'fontes_producao_cmm'=>count($src),'sem_gravacao_de_liberacoes'=>true,'sem_alteracao_de_producao_ou_bm'=>true];
}catch(Throwable$e){$error=$e->getMessage().' ('.basename($e->getFile()).':'.$e->getLine().')';}
finally{
 if($handler)restore_error_handler();while(ob_get_level()>$level)ob_end_clean();if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}
 unset($GLOBALS['QC_TEST_LIB']);foreach(array_reverse($written)as$p)if(is_file($p))unlink($p);foreach([$testRoot.'/tests',$testRoot.'/inc',$testRoot]as$p)if(is_dir($p))rmdir($p);
}
if($error!==null){$r=['status'=>'teste_falhou','erro'=>$error];ps_json($m['target'].'/dados_obras/'.$m['report'],$r);echo json_encode($r,JSON_UNESCAPED_UNICODE);exit(1);}
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação seletiva: checklist CMM, três mapas e Gantt por local'];
$r=ps_publicar($m,$work,$revision);$r['testes']=$testLog;$r['integracao']=$integration;
if($r['status']==='concluida'){
 foreach($m['files']as$f)if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/'.$f['path'],true);
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[]as$s){if(dirname($s)!==$work||is_link($s))continue;foreach($m['files']as$f){$p=$s.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}if(is_dir($s.'/inc'))rmdir($s.'/inc');if(is_dir($s))rmdir($s);}
 $r['temporarios_removidos']=!is_dir($testRoot)&&count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
