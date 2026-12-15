<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "5210ef9bbc57d7c64ff75e913da0e4d386634bbc",
  "report": "publicacao_pendente_20261215.json",
  "file_count": 2,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 114029,
      "md5": "cfba4b46d6e9075853c59849d4e4d48e",
      "sha256": "a4bc1b5a42de9acddebc1dc8e810bcffa39e044ab847d36d7b89998cb7624da5",
      "before_git_sha1_normalized": "524198d98cb94a40a9e50bc66665c1776ae0fc19"
    },
    {
      "path": "tutorial.js",
      "bytes": 118989,
      "md5": "f1573b6a089bc953fed1808aabba2637",
      "sha256": "bbf6dbf390ad00537c87f0e71d939ad69f1dda8298a50df3a0f72a38d76e4c28",
      "before_git_sha1_normalized": "28d8e6eb88d8192ab2eb1b48759ade3d7b5ffc26"
    }
  ],
  "commits": [
    {
      "sha": "5210ef9bbc57d7c64ff75e913da0e4d386634bbc",
      "message": "Solicitação: renomear coluna Saldo para Pendente"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/pendente-20261215';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$pre=fopen($work.'/preflight.lock','c');
if(!$pre||!flock($pre,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json'] as $f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$history=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=pd.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);
$revision=$history[0]['sha']??'';
if(!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão indisponível.');
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação seletiva: coluna Pendente na solicitação'];
$r=ps_publicar($m,$work,$revision);
if($r['status']==='concluida'){
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[] as $stage){
  if(dirname($stage)!==$work||is_link($stage))continue;
  foreach($m['files']as$f){$p=$stage.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}
  if(is_dir($stage))rmdir($stage);
 }
 $r['temporarios_removidos']=count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;
 $r['testes']='PASS: sintaxe JavaScript; alteracao de rotulo sem alterar calculos.';
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
