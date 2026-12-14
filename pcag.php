<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "b9e232ea02df3d9af43facc66e682bdd840b74ff",
  "report": "publicacao_custos_gantt_20261214.json",
  "file_count": 10,
  "files": [
    {
      "path": "app.js",
      "bytes": 747984,
      "md5": "ce67fb52518ca17373f96569e30818f8",
      "sha256": "0c106f015c9242555a257a3fcf12551cf4c3d50cdc642bb0943bc31816eb2923",
      "before_git_sha1_normalized": "d1a8d11537645e826faf26e705291964536ea773"
    },
    {
      "path": "index.php",
      "bytes": 12733,
      "md5": "24145e2afb84785c3d60534052e518a3",
      "sha256": "0b9fdbb34e15128f87d7f8273f68390d7e6290ec73a5bd4e0cb4e6a13b452378",
      "before_git_sha1_normalized": "32bb50658baa05d22a7e9bbe2722ce9606422ccd"
    },
    {
      "path": "inc/painel.html",
      "bytes": 68011,
      "md5": "067a82b0b8db5cd3b2ba3b6c57e2b576",
      "sha256": "10b5c735b94854e308500f07b0e96af8eba29c22cc21e6c34d8d4f1e6ccf948c",
      "before_git_sha1_normalized": "4bc54942e79bb60e7680de3590b9b9d97c163551"
    },
    {
      "path": "inc/nucleo.php",
      "bytes": 86746,
      "md5": "a102d0feb34ac937766ee3b961ee1e91",
      "sha256": "7385b2bcfe4df06b1bf5dadfeba7ea5206fa1846ef47f648e183e20714e6cb06",
      "before_git_sha1_normalized": "812a32f6b0aaee1da3134f54d110ad519d844804"
    },
    {
      "path": "custos_atividades.php",
      "bytes": 1307,
      "md5": "65fe982e0b4e7f568f77f0438496ed24",
      "sha256": "d35273d1ff2973c2ed0a3d8457d6642bf2a71eb76ba56312fbc4841347cd20fd",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/custos_atividades.php",
      "bytes": 14350,
      "md5": "199e44782de51f1eeeaf1b57eadd3212",
      "sha256": "002720b2736711f8939b92e41aa3b9c9c6c62959dd7d2666c364b021bffb5113",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/custos_atividades_calculos.php",
      "bytes": 10753,
      "md5": "101b55b7c72c84f0731515f87dd4ed62",
      "sha256": "10a30e8a68660e6bb26299be4a4cbd026874c63027d2a45fff2a79c5d8cff51d",
      "before_git_sha1_normalized": null
    },
    {
      "path": "custos_atividades.js",
      "bytes": 45691,
      "md5": "ecad0a27bab77e269a2fc2c8fea788f4",
      "sha256": "c4cf54dc6ea3cc694aadaeefdc149df44b60c095825c8a10c0f9a847b12fd715",
      "before_git_sha1_normalized": null
    },
    {
      "path": "custos_atividades.css",
      "bytes": 15177,
      "md5": "a7f962f3558c291c24d0970e42a2167c",
      "sha256": "f7ea77ed97d8b7c853c56f509ab2d1fdb2ea8dfdf89a9d92be6d8d38e77392c6",
      "before_git_sha1_normalized": null
    },
    {
      "path": "tutorial.js",
      "bytes": 115811,
      "md5": "e3d14270de582521f90a2d9cdb079159",
      "sha256": "f688fe5d93379170935d722cdb54ccf04b2fdf0e776b0a9c81bc0fd9bedf99f9",
      "before_git_sha1_normalized": "71c6d50828c709a41e3f11d4188f99220f6d9603"
    }
  ],
  "commits": [
    {
      "sha": "b9e232ea02df3d9af43facc66e682bdd840b74ff",
      "message": "Financeiro: custos por atividade e programação revisada dos anexos no Gantt"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/custos-gantt-20261214';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$lock=fopen($work.'/preflight.lock','c');
if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json'] as $estado)if(is_file($work.'/'.$estado)){echo file_get_contents($work.'/'.$estado);exit;}
$rev=getenv('PUB_REV');
if(!$rev){
 $history=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=pcag.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);
 $rev=$history[0]['sha']??'';
}
$m['commits'][]=['sha'=>'b6d94652cf0ded733c285101141d0803a41e3fdf','message'=>'Publicador seletivo com testes no servidor para Gantt e custos por atividade'];
if(!preg_match('/^[a-f0-9]{40}$/D',$rev))throw new RuntimeException('Revisão inválida.');
$testRoot=$work.'/validacao-'.bin2hex(random_bytes(5));
$written=[];$log='';$integracao=[];$error=null;$handler=false;$level=ob_get_level();ob_start();
try{
 mkdir($testRoot.'/inc',0700,true);mkdir($testRoot.'/tests',0700,true);
 foreach(['inc/custos_atividades_calculos.php','inc/custos_atividades.php']as$p){
  $f=current(array_filter($m['files'],static function($x)use($p){return $x['path']===$p;}));
  $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/'.$p);
  if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash do teste divergente.');
  token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/'.$p,$b);$written[]=$testRoot.'/'.$p;
 }
 $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$rev.'/ferramentas/test_custos_atividades.php');
 if(sha1('blob '.strlen($b)."\0".$b)!=='c4ab1be6de14a58c028f23f0ece8a1bd7076a07f')throw new RuntimeException('Teste divergente.');
 token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/tests/calculos.php',$b);$written[]=$testRoot.'/tests/calculos.php';
 (static function($f){require $f;})($testRoot.'/tests/calculos.php');
 $written[]=$testRoot.'/tests/calculos-esperados.json';
 $log=trim(ob_get_contents());ob_clean();
 // Integração com as dependências reais: somente leitura de fontes e criação das duas tabelas novas, sem planos de exemplo.
 require_once $m['target'].'/inc/nucleo.php';
 iniciar_sessao();
 $uid=(int)q_global("SELECT id FROM usuarios WHERE ativo=1 AND perfil='admin' ORDER BY id LIMIT 1")->fetchColumn();
 $oid=(int)q_global("SELECT id FROM obras WHERE UPPER(nome) LIKE '%G200%' AND (origem_obra_id IS NULL OR origem_obra_id=0) ORDER BY id LIMIT 1")->fetchColumn();
 if(!$uid||!$oid)throw new RuntimeException('Contexto de validação da G200 indisponível.');
 $_SESSION['uid']=$uid;$_SESSION['ultimo']=time();$_SESSION['obra_id']=$oid;obra_override($oid);
 $u=usuario_atual();if(!$u||!usuario_pode_obra($u,$oid)||!usuario_pode_modulo($u,'financeiro'))throw new RuntimeException('Contexto de validação sem permissão.');
 require_once $m['target'].'/inc/rh_colaboradores_obra.php';
 require_once $testRoot.'/inc/custos_atividades.php';
 set_error_handler(static function($n,$msg,$f,$l){if(error_reporting()&$n)throw new ErrorException($msg,0,$n,$f,$l);return false;});$handler=true;
 $d=pca_dados($u);
 if(!$d['ok']||!count($d['catalogo']))throw new RuntimeException('Catálogo financeiro não carregado.');
 $integracao=['catalogo'=>count($d['catalogo']),'funcoes_rh'=>count($d['fontes']['funcoes']),'equipamentos'=>count($d['fontes']['equipamentos']),'usos'=>count($d['fontes']['usos']),'planos_existentes'=>count($d['planos'])];
}catch(Throwable $e){$error=$e->getMessage().' ('.basename($e->getFile()).':'.$e->getLine().')';}
finally{
 if($handler)restore_error_handler();
 while(ob_get_level()>$level)ob_end_clean();
 if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}
 foreach(array_reverse($written)as$p)if(is_file($p))unlink($p);
 foreach([$testRoot.'/tests',$testRoot.'/inc',$testRoot]as$p)if(is_dir($p))rmdir($p);
}
if($error!==null){$r=['status'=>'teste_falhou','erro'=>$error];ps_json($m['target'].'/dados_obras/'.$m['report'],$r);echo json_encode($r,JSON_UNESCAPED_UNICODE);exit(1);}
$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: Gantt e planejamento de custos por atividade'];
$r=ps_publicar($m,$work,$rev);$r['teste']=$log;$r['integracao']=$integracao;
if($r['status']==='concluida'){
 foreach($m['files']as$f)if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/'.$f['path'],true);
 // Remove apenas os arquivos de estágio desta publicação; backups e comprovantes ficam preservados.
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[]as$stage){
  if(dirname($stage)!==$work||is_link($stage))continue;
  foreach($m['files']as$f){$p=$stage.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}
  if(is_dir($stage.'/inc'))rmdir($stage.'/inc');if(is_dir($stage))rmdir($stage);
 }
 $r['temporarios_removidos']=!is_dir($testRoot);
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
