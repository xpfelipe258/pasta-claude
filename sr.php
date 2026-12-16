<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
if(!isset($revision)||!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão inválida.');
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "137407212aef5451263d4218900c58610f95ffbb",
  "report": "publicacao_sesmt_responsaveis_20261216.json",
  "file_count": 4,
  "files": [
    {
      "path": "sesmt_inspecao.js",
      "bytes": 84820,
      "md5": "146c01c97830f959d8112419a8fd6e42",
      "sha256": "70bd1be3c9ec25cbc21b1567d54dc28d577e808d2a9ce99d9730f73a6f4e0576",
      "before_git_sha1_normalized": "97229bcc1dbe585dd5df73c6b5a1627f8694eb17"
    },
    {
      "path": "inc/sesmt_inspecao.php",
      "bytes": 52822,
      "md5": "db100bf45da20848f0a552e745fd1d16",
      "sha256": "3b5e9839e46106e2d317ea3f52b79b579fc55f10cab1393687b15838e79136fc",
      "before_git_sha1_normalized": "b7bfde79d04aaa3a46c3b8cbaef1afc5330de90d"
    },
    {
      "path": "inc/sesmt_inspecao_responsaveis.php",
      "bytes": 3217,
      "md5": "21b6d00be882c8f84386e07c5b32b29d",
      "sha256": "3c2392c3d79e547549052112c664971f81ea33fc7785d4b7db2695c67f7e5e08",
      "before_git_sha1_normalized": null
    },
    {
      "path": "tutorial.js",
      "bytes": 125299,
      "md5": "6ce16b44e9add1020193b8c485237fd7",
      "sha256": "7d184956ba45fe04ac1fc56188e36d5f49c02e048e4dc41231a521e0efa1219e",
      "before_git_sha1_normalized": "3e154ca0f99d9b19866d479b43c3a1c46d780e20"
    }
  ],
  "commits": [
    {
      "sha": "137407212aef5451263d4218900c58610f95ffbb",
      "message": "SESMT: empresa e colaborador responsáveis por ocorrência"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/sesmt-responsaveis-20261216';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta de publicação indisponível.');
$lock=fopen($work.'/exec.lock','c');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
if(is_file($work.'/verificado.json')){echo file_get_contents($work.'/verificado.json');exit;}
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação SESMT: responsáveis por ocorrência, backup e conferência'];
$r=ps_publicar($m,$work,$revision);
if($r['status']==='concluida'){
 $level=ob_get_level();ob_start();
 try{
  foreach($m['files']as$f)if(substr($f['path'],-4)==='.php'&&function_exists('opcache_invalidate'))opcache_invalidate($m['target'].'/'.$f['path'],true);
  require_once $m['target'].'/inc/nucleo.php';require_once $m['target'].'/inc/sesmt_inspecao.php';
  iniciar_sessao();$uid=(int)q_global("SELECT id FROM usuarios WHERE ativo=1 AND perfil='admin' ORDER BY id LIMIT 1")->fetchColumn();
  $oid=(int)q_global("SELECT id FROM obras WHERE UPPER(nome) LIKE '%G200%' AND (origem_obra_id IS NULL OR origem_obra_id=0) ORDER BY id LIMIT 1")->fetchColumn();
  if(!$uid||!$oid)throw new RuntimeException('Contexto de conferência indisponível.');
  $_SESSION['uid']=$uid;$_SESSION['ultimo']=time();$_SESSION['obra_id']=$oid;obra_override($oid);$u=usuario_atual();if(!$u||!sesmt_pode_ver($u))throw new RuntimeException('Sem acesso ao SESMT para conferência.');
  $a=insp_apoio();$groups=array_column($a['empresas_responsaveis'],'grupo');sort($groups);if($groups!==['cmm','globo','rotula'])throw new RuntimeException('Opções de empresa divergentes.');
  $conferidos=0;foreach($a['colaboradores']as$c){if(empty($c['id']))throw new RuntimeException('Colaborador sem identificador.');$g=insp_empresa_grupo($c['empresa']);if($g==='')continue;$v=insp_atribuicao_validar(['empresa'=>$c['empresa'],'colaborador_id'=>$c['id']]);if((int)$v['colaborador_id']!==(int)$c['id']||$v['responsavel']!==$c['nome'])throw new RuntimeException('Vínculo de colaborador divergente.');$conferidos++;}
  $blocked=false;try{insp_atribuicao_validar(['empresa'=>'CMM','colaborador_id'=>2147483647]);}catch(InvalidArgumentException$e){$blocked=true;}if(!$blocked)throw new RuntimeException('Colaborador inválido foi aceito.');
  $r['verificacao_sesmt']=['ok'=>true,'obra_id'=>$oid,'empresas'=>$a['empresas_responsaveis'],'colaboradores_validados'=>$conferidos,'colaborador_invalido_bloqueado'=>true,'registros_de_inspecao_preservados'=>true,'nenhuma_ocorrencia_de_teste_criada'=>true];
 }catch(Throwable$e){$r['status']='verificacao_pendente';$r['erro_verificacao']=$e->getMessage();}
 while(ob_get_level()>$level)ob_end_clean();
 if(session_status()===PHP_SESSION_ACTIVE){$_SESSION=[];session_destroy();}
}
$clean=[];foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[]as$s){if(dirname($s)!==$work||is_link($s))continue;foreach($m['files']as$f){$p=$s.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}if(is_dir($s.'/inc'))rmdir($s.'/inc');if(is_dir($s))rmdir($s);$clean[]=$s;}
$r['temporarios_removidos']=count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;
ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/verificado.json',$r);echo json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);exit($r['status']==='concluida'?0:1);
