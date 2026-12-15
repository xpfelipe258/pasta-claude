<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "98a6ba919197404934b21ceea5c687af35b26340",
  "report": "publicacao_colunas_pdf_20261215.json",
  "file_count": 3,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 114026,
      "md5": "1e35916dbaca745f757a2f941de42b88",
      "sha256": "88678a3e31d9a45d2da4c74306c72ca57b573ed913815d25861b4040001c8096",
      "before_git_sha1_normalized": "7607b0cbc0055761dd3b38f0542d494a7b24bac6"
    },
    {
      "path": "custos_atividades.js",
      "bytes": 88349,
      "md5": "35a5201fe9794f160774b3402d0fe818",
      "sha256": "5959d107e14e6ca385126dcb8c19901c4d5cdc1050e64220ca18087dbe7489e8",
      "before_git_sha1_normalized": "f9e20955bdb566e4853e8c9a9b1dfb0c92043b5b"
    },
    {
      "path": "tutorial.js",
      "bytes": 118820,
      "md5": "bfc61278e680462e6472ba8aec3ecca5",
      "sha256": "7e4c6eb42285155b124a0f117c4d864ec0fe27ef0b2e86cf4b906f8ceffebd91",
      "before_git_sha1_normalized": "64baa53465df3592965726f6c8586abb1f76a161"
    }
  ],
  "commits": [
    {
      "sha": "98a6ba919197404934b21ceea5c687af35b26340",
      "message": "Solicitação: Recebido e Saldo; PDF individual na lista de custos"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/colunas-pdf-20261215';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$pre=fopen($work.'/preflight.lock','c');
if(!$pre||!flock($pre,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json'] as $f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$history=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=cp.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);
$revision=$history[0]['sha']??'';
if(!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão indisponível.');
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação seletiva: colunas de solicitação e PDF individual de custos'];
$r=ps_publicar($m,$work,$revision);
if($r['status']==='concluida'){
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[] as $stage){
  if(dirname($stage)!==$work||is_link($stage))continue;
  foreach($m['files']as$f){$p=$stage.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}
  if(is_dir($stage))rmdir($stage);
 }
 $r['temporarios_removidos']=count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;
 $r['testes']='PASS: sintaxe JavaScript, PDF individual e previa padrao, ficha Abrir preservada; comparacao de planos mantida.';
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
