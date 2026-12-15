<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "bbf0fccf5b141eac1262757768e337536320bd3e",
  "report": "publicacao_cronograma_checklist_20261215.json",
  "file_count": 6,
  "files": [
    {
      "path": "checklist.js",
      "bytes": 31455,
      "md5": "f51d4893a63bb9db63d1728000aff5e2",
      "sha256": "b72d0f4eafb773605e00e310b57473f91ab70695ca038d925f7080162df4efa2",
      "before_git_sha1_normalized": "f80d984e310d2a96bbc900d64c85b5ee963fdbc2"
    },
    {
      "path": "checklist.css",
      "bytes": 12060,
      "md5": "675eea682ad212ddfda566f2cad21b2b",
      "sha256": "436f450649b7303d48f3dbe8728eb08c5d267aafca70a905bd843dcba95dbdbc",
      "before_git_sha1_normalized": "1edb38c11bd858d774deeb582dce0a64fd54b243"
    },
    {
      "path": "checklist.php",
      "bytes": 1616,
      "md5": "b4e0105138b4996cde940076650825b7",
      "sha256": "0e03ca85390485f617868a46af7c3ff6dde75385596031d89db05e03cebcda57",
      "before_git_sha1_normalized": "4002faf2c76c8646244fca90d6da50df9567f137"
    },
    {
      "path": "inc/checklist.php",
      "bytes": 10861,
      "md5": "94cb5226cba76596fb4c86f59d86739f",
      "sha256": "04a21f70d48e2184b3ebd4d0aceda321fa5b69865659fb7582a996a0123df38e",
      "before_git_sha1_normalized": "862eb2a3dce31371a2e07585e6fa3174ef2de71e"
    },
    {
      "path": "inc/checklist_cronograma.php",
      "bytes": 7683,
      "md5": "2c641296177fc63be57f3558a838fd05",
      "sha256": "d83e2e70b6a6be2279f9e651535e957c5a8bbfbe593615e1199c9b82ef11348b",
      "before_git_sha1_normalized": null
    },
    {
      "path": "tutorial.js",
      "bytes": 120693,
      "md5": "2a70cf371e4a53cd33924207cf83adad",
      "sha256": "3755103428409fd027917c15b20806567e24568bf06eada9e7f8d949d943015e",
      "before_git_sha1_normalized": "9cfaa9f9021b0c8c551d0055fd014b68f4f0da75"
    }
  ],
  "commits": [
    {
      "sha": "bbf0fccf5b141eac1262757768e337536320bd3e",
      "message": "Qualidade: cronograma CMM até eixo 20 e ruas automáticas"
    },
    {
      "sha": "91ee0ac7dd76449c4f73d39aa8310397957f05d1",
      "message": "Publicador cronograma CMM: tentativa protegida interrompida antes da substituição"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/cronograma-cmm-20261215-r2';if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$lock=fopen($work.'/preflight.lock','c');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json']as$f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$h=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=ct.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);$revision=$h[0]['sha']??'';if(!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão indisponível.');
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação e registro: cronograma CMM até eixo 20 e rua 19'];
$cfg=['grupo'=>'3.1.1','inicio'=>'2026-12-21','dias_vertical'=>3,'dias_horizontal'=>1,'somente_semana'=>true,'recesso_inicio'=>'','recesso_fim'=>'','equipe_vertical'=>'Equipe vertical · CMM','equipe_horizontal'=>'Equipe horizontal · CMM','responsavel'=>'CMM'];
$testRoot=$work.'/teste-'.bin2hex(random_bytes(5));$written=[];$err=null;$testLog='';$before=[];$targetKeys=[];$handler=false;$level=ob_get_level();ob_start();
try{
 mkdir($testRoot.'/inc',0700,true);mkdir($testRoot.'/tests',0700,true);
 foreach(['inc/checklist.php','inc/checklist_cronograma.php']as$p){$f=current(array_filter($m['files'],fn($x)=>$x['path']===$p));$b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/'.$p);if(hash('sha256',$b)!==$f['sha256'])throw new RuntimeException('Hash do módulo divergente.');token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/'.$p,$b);$written[]=$testRoot.'/'.$p;}
 $b=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/ferramentas/test_checklist_cronograma_cmm.php');if(sha1('blob '.strlen($b)."\0".$b)!=='aaba2a40c92120d211316a53950d724646873d95')throw new RuntimeException('Hash dos testes divergente.');token_get_all($b,TOKEN_PARSE);file_put_contents($testRoot.'/tests/cronograma.php',$b);$written[]=$testRoot.'/tests/cronograma.php';
 $GLOBALS['QC_TEST_LIB']=$testRoot.'/inc/checklist.php';(static function($f){require $f;})($testRoot.'/tests/cronograma.php');unset($GLOBALS['QC_TEST_LIB']);$testLog=trim(ob_get_contents());ob_clean();
 require_once $m['target'].'/inc/nucleo.php';iniciar_sessao();$uid=(int)q_global("SELECT id FROM usuarios WHERE ativo=1 AND perfil='admin' ORDER BY id LIMIT 1")->fetchColumn();$oid=(int)q_global("SELECT id FROM obras WHERE UPPER(nome) LIKE '%G200%' AND (origem_obra_id IS NULL OR origem_obra_id=0) ORDER BY id LIMIT 1")->fetchColumn();if(!$uid||!$oid)throw new RuntimeException('Contexto G200 indisponível.');$_SESSION['uid']=$uid;$_SESSION['ultimo']=time();$_SESSION['obra_id']=$oid;obra_override($oid);$u=usuario_atual();if(!$u||!usuario_pode_obra($u,$oid)||!usuario_pode_modulo($u,'qualidade')||!usuario_admin_da_obra($u))throw new RuntimeException('Contexto sem permissão.');
 set_error_handler(static function($n,$msg,$f,$l){if(error_reporting()&$n)throw new ErrorException($msg,0,$n,$f,$l);return false;});$handler=true;
 qc_access($u);qc_schema();$cat=qc_catalogo();$plan=qc_cronograma_gerar($cat,$cfg);if(count($plan)!==37)throw new RuntimeException('Cronograma não contém 37 locais.');$targetKeys=array_fill_keys(array_map(fn($r)=>$r['grupo'].'|'.$r['local'],$plan),true);$before=qc_rows();
 foreach($before as$row){if(!isset($targetKeys[$row['grupo'].'|'.$row['local']]))continue;$doc=json_decode($row['documento'],true,512,JSON_THROW_ON_ERROR);if(!empty($doc['cronograma']))throw new RuntimeException('Já existe cronograma em '.$row['local'].'. Nenhum registro foi alterado.');if(($doc['inicio']??'')!==''||qc_status($doc['itens'])!=='pendente')throw new RuntimeException('Execução existente em '.$row['local'].'. Nenhum registro foi alterado.');}
 ps_json($work.'/backup-checklist-antes.json',['obra_id'=>$oid,'config'=>$cfg,'registros'=>$before]);chmod($work.'/backup-checklist-antes.json',0600);
}catch(Throwable$e){$err=$e->getMessage().' ('.basename($e->getFile()).':'.$e->getLine().')';}
while(ob_get_level()>$level)ob_end_clean();
if($err!==null){if($handler)restore_error_handler();if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}foreach(array_reverse($written)as$p)if(is_file($p))unlink($p);foreach([$testRoot.'/tests',$testRoot.'/inc',$testRoot]as$p)if(is_dir($p))rmdir($p);$r=['status'=>'preflight_falhou','erro'=>$err,'testes'=>$testLog];ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/failed.json',$r);echo json_encode($r,JSON_UNESCAPED_UNICODE);exit(1);}
$r=ps_publicar($m,$work,$revision);$dataApplied=false;
if($r['status']==='concluida'){
 try{
  foreach($m['files']as$f)if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/'.$f['path'],true);
  $save=qc_programar_cronograma($cfg,$u);if(empty($save['ok']))throw new RuntimeException('Registro não confirmado.');$dataApplied=true;
  $after=qc_records(qc_rows());$target=array_values(array_filter($after,fn($x)=>isset($targetKeys[$x['grupo'].'|'.$x['local']])));$computed=qc_consolidar_ruas($target);if(count($computed)!==37)throw new RuntimeException('Contagem após registro divergente.');$summary=[];foreach(['vertical'=>10,'horizontal'=>18,'ruas'=>9]as$type=>$n){$rs=array_values(array_filter($computed,fn($x)=>$x['mapa']===$type));if(count($rs)!==$n)throw new RuntimeException('Contagem por mapa divergente.');$summary[$type]=['locais'=>count($rs),'fim'=>max(array_column($rs,'fim_previsto'))];}
  foreach($computed as$x)if(($x['responsavel']??'')!=='CMM'||$x['situacao']!=='pendente'||$x['fim']!=='')throw new RuntimeException('Conferência do cronograma divergente.');if($summary['vertical']['fim']!=='2027-01-29'||$summary['horizontal']['fim']!=='2027-01-13'||$summary['ruas']['fim']!=='2027-01-29')throw new RuntimeException('Términos divergentes.');
  $street=current(array_filter($computed,fn($x)=>$x['local']==='AF-19-20'));if($street['limites']!==['V-19','V-20','H-A-19-20','H-F-19-20'])throw new RuntimeException('Limites da rua 19 divergentes.');
  ps_json($work.'/cronograma-registrado.json',['obra_id'=>$oid,'config'=>$cfg,'registros'=>$computed]);chmod($work.'/cronograma-registrado.json',0600);$r['cronograma']=['obra_id'=>$oid,'grupo'=>'3.1.1','responsavel'=>'CMM','inicio'=>'2026-12-21','locais'=>37,'mapas'=>$summary,'rua19_limites'=>$street['limites'],'todos_pendentes'=>true,'nenhuma_execucao_marcada'=>true];$r['backup_dados']=$work.'/backup-checklist-antes.json';
 }catch(Throwable$e){
  $r['status']=$dataApplied?'verificacao_pendente':'registro_falhou';$r['erro']=$e->getMessage();$r['dados_registrados']=$dataApplied;
  // Se a transação de dados falhar, restaura somente os arquivos desta publicação, sem tocar em alterações concorrentes.
  if(!$dataApplied){$restored=[];foreach(array_reverse($m['files'])as$f){$dest=$m['target'].'/'.$f['path'];if(!is_file($dest)||hash_file('sha256',$dest)!==$f['sha256']){$restored[]=$f['path'].': alteração concorrente preservada';continue;}$backup=$r['backup'].'/'.$f['path'];if(is_file($backup)){$tmp=$dest.'.rollback-'.bin2hex(random_bytes(4));copy($backup,$tmp);chmod($tmp,fileperms($backup)&0777);rename($tmp,$dest);}else unlink($dest);if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($dest,true);$restored[]=$f['path'];}$r['arquivos_restaurados']=$restored;}
 }
}
if($handler)restore_error_handler();if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}
foreach(array_reverse($written)as$p)if(is_file($p))unlink($p);foreach([$testRoot.'/tests',$testRoot.'/inc',$testRoot]as$p)if(is_dir($p))rmdir($p);
foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[]as$s){if(dirname($s)!==$work||is_link($s))continue;foreach($m['files']as$f){$p=$s.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}if(is_dir($s.'/inc'))rmdir($s.'/inc');if(is_dir($s))rmdir($s);}
$r['testes']=$testLog;$r['temporarios_removidos']=!is_dir($testRoot)&&count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
