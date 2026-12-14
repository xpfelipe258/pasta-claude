<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "fca2a1957e0d42eb14ddd1a5e9bad6224dbfdce3",
  "report": "publicacao_receita_diaria_20261214.json",
  "file_count": 5,
  "files": [
    {
      "path": "custos_atividades.js",
      "bytes": 65647,
      "md5": "507f5c5a2bd17d28a6e9f6bf9fb8f078",
      "sha256": "91cdf6bc4b7880911370a6f286099eb8200482347d9d322aa0c68373a37a336e",
      "before_git_sha1_normalized": "f65508d7272550381a2c0fa22cffc67757aef5fb"
    },
    {
      "path": "custos_atividades.css",
      "bytes": 16785,
      "md5": "ebcc7db1586a118e59d93b4dae016402",
      "sha256": "a53a057851d3163299d1e9d282c7292ed3ad083e907c82e10ee93ede5011ab37",
      "before_git_sha1_normalized": "d44373e5006a6f527563412fb0a93d3f8bcfaa1e"
    },
    {
      "path": "inc/custos_atividades.php",
      "bytes": 14675,
      "md5": "8bded42f5be36e76524111fcb52f7c97",
      "sha256": "c475b3161061db112bf1d76f8c51230090247cbe58ac80aa1c545d94165535d0",
      "before_git_sha1_normalized": "8bd407a5f858bc953ed9c1a12e00c5a19ca41c64"
    },
    {
      "path": "inc/custos_atividades_calculos.php",
      "bytes": 12994,
      "md5": "ab8467b64be5bf7c33af5b317cc7e77a",
      "sha256": "b95b8c4f31c6da71e6fc9e21e410e30f00146780a9b8a431938ca46afe2c505f",
      "before_git_sha1_normalized": "a2af26c3a1d8aaf404576cb6046256425304bf55"
    },
    {
      "path": "tutorial.js",
      "bytes": 117875,
      "md5": "f4baae6264817ed9ee44c467664bcbab",
      "sha256": "1d7da58d1be52fbd10053046643697a96a734297beabe0046005c016c802048f",
      "before_git_sha1_normalized": "941d4ce63e1de5ec320ea1ce1be7eab9cc1cba20"
    }
  ],
  "commits": [
    {
      "sha": "fca2a1957e0d42eb14ddd1a5e9bad6224dbfdce3",
      "message": "Custos: diária automática do mensal e receita prevista da meta"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/receita-diaria-20261214';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$lock=fopen($work.'/preflight.lock','c');
if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json']as$f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$h=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=rd.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);$rev=$h[0]['sha']??'';
if(!preg_match('/^[a-f0-9]{40}$/D',$rev))throw new RuntimeException('Revisão indisponível.');
$testRoot=$work.'/teste-'.bin2hex(random_bytes(5));$written=[];$error=null;$log='';$integration=[];$handler=false;$level=ob_get_level();ob_start();
try{
 mkdir($testRoot.'/inc',0700,true);mkdir($testRoot.'/tests',0700,true);
 foreach(['inc/custos_atividades_calculos.php','inc/custos_atividades.php']as$p){
  $f=current(array_filter($m['files'],static function($x)use($p){return $x['path']===$p;}));
  $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/'.$p);
  if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash de validação divergente.');
  token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/'.$p,$b);$written[]=$testRoot.'/'.$p;
 }
 $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/ferramentas/test_custos_receita_20261214.php');
 if(sha1('blob '.strlen($b)."\0".$b)!=='fa46f9b48e0b45877f8a65353c8a61d7e4a5de5c')throw new RuntimeException('Teste divergente.');
 token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/tests/receita.php',$b);$written[]=$testRoot.'/tests/receita.php';
 (static function($f){require $f;})($testRoot.'/tests/receita.php');$log=trim(ob_get_contents());ob_clean();
 // Somente leitura das fontes reais. Nenhum planejamento ou lançamento é salvo neste teste.
 require_once $m['target'].'/inc/nucleo.php';iniciar_sessao();
 $uid=(int)q_global("SELECT id FROM usuarios WHERE ativo=1 AND perfil='admin' ORDER BY id LIMIT 1")->fetchColumn();
 $oid=(int)q_global("SELECT id FROM obras WHERE UPPER(nome) LIKE '%G200%' AND (origem_obra_id IS NULL OR origem_obra_id=0) ORDER BY id LIMIT 1")->fetchColumn();
 if(!$uid||!$oid)throw new RuntimeException('Contexto da G200 indisponível.');
 $_SESSION['uid']=$uid;$_SESSION['ultimo']=time();$_SESSION['obra_id']=$oid;obra_override($oid);
 $u=usuario_atual();if(!$u||!usuario_pode_obra($u,$oid)||!usuario_pode_modulo($u,'financeiro'))throw new RuntimeException('Contexto sem permissão.');
 require_once $m['target'].'/inc/rh_colaboradores_obra.php';require_once $testRoot.'/inc/custos_atividades.php';
 set_error_handler(static function($n,$msg,$f,$l){if(error_reporting()&$n)throw new ErrorException($msg,0,$n,$f,$l);return false;});$handler=true;
 $d=pca_dados($u);if(!$d['ok']||!count($d['catalogo']))throw new RuntimeException('Catálogo não carregado.');
 $priced=count(array_filter($d['catalogo'],static function($a){return $a['receita_base']!==null;}));
 $integration=['catalogo'=>count($d['catalogo']),'com_base_receita'=>$priced,'equipamentos'=>count($d['fontes']['equipamentos']),'planos_existentes'=>count($d['planos']),'sem_gravacao_de_planos'=>true];
}catch(Throwable$e){$error=$e->getMessage().' ('.basename($e->getFile()).':'.$e->getLine().')';}
finally{
 if($handler)restore_error_handler();while(ob_get_level()>$level)ob_end_clean();
 if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}
 foreach(array_reverse($written)as$p)if(is_file($p))unlink($p);
 foreach([$testRoot.'/tests',$testRoot.'/inc',$testRoot]as$p)if(is_dir($p))rmdir($p);
}
if($error!==null){$r=['status'=>'teste_falhou','erro'=>$error];ps_json($m['target'].'/dados_obras/'.$m['report'],$r);echo json_encode($r,JSON_UNESCAPED_UNICODE);exit(1);}
$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: diária do mensal, receita da meta e resultado previsto'];
$r=ps_publicar($m,$work,$rev);$r['teste']=$log;$r['integracao']=$integration;
if($r['status']==='concluida'){
 foreach($m['files']as$f)if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/'.$f['path'],true);
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[]as$s){if(dirname($s)!==$work||is_link($s))continue;foreach($m['files']as$f){$p=$s.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}if(is_dir($s.'/inc'))rmdir($s.'/inc');if(is_dir($s))rmdir($s);}
 $r['temporarios_removidos']=!is_dir($testRoot)&&count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
