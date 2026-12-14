<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "d35ce4abcaaeddf454f64f75aca08959fb3fe4f7",
  "report": "publicacao_custos_pdf_vestiario_20261214.json",
  "file_count": 3,
  "files": [
    {
      "path": "app.js",
      "bytes": 749497,
      "md5": "1f3d72a655eef00f2e6d580bf9a2e87d",
      "sha256": "9f002a4ca54adc5345a44af21e6aba92b17f6a1810b8906a58463cd8bd15d938",
      "before_git_sha1_normalized": "737a4517d780dc380669d925aa48f576bcfe2056"
    },
    {
      "path": "custos_atividades.js",
      "bytes": 59832,
      "md5": "9c80c3684c3f1ee9d67e143a60f2e606",
      "sha256": "ac454f361a82c08e7eff4a677201fa9a41df1d6ba4c9416548ccab17effb6fbe",
      "before_git_sha1_normalized": "c76d15609181ac30c0b12ec701a1a415a3d2cbb8"
    },
    {
      "path": "tutorial.js",
      "bytes": 116598,
      "md5": "3c04733ebc36addd408ff3531f3901cc",
      "sha256": "6f2aea64798bc0266983f8a62e3c3486aba6159f61bb247ceca9bb83c1bc1bbb",
      "before_git_sha1_normalized": "a2ac93b04b8675e0e52060702d8d0a2e415c641d"
    }
  ],
  "commits": [
    {
      "sha": "d35ce4abcaaeddf454f64f75aca08959fb3fe4f7",
      "message": "Custos: relatório PDF e reprogramação do Vestiário no Gantt"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$work='/home/u502500687/.codex-publicacoes/custos-pdf-vestiario-20261214';
if(!is_dir($work)&&!mkdir($work,0700,true))throw new RuntimeException('Pasta indisponível.');
$pre=fopen($work.'/preflight.lock','c');
if(!$pre||!flock($pre,LOCK_EX|LOCK_NB)){echo '{"status":"em_execucao"}';exit;}
foreach(['completed.json','failed.json'] as $f)if(is_file($work.'/'.$f)){echo file_get_contents($work.'/'.$f);exit;}
$history=json_decode(ps_baixar('https://api.github.com/repos/xpfelipe258/pasta-claude/commits?path=pv.php&per_page=1'),true,512,JSON_THROW_ON_ERROR);
$revision=$history[0]['sha']??'';
if(!preg_match('/^[a-f0-9]{40}$/D',$revision))throw new RuntimeException('Revisão indisponível.');
$m['commits'][]=['sha'=>$revision,'message'=>'Publicação seletiva: PDF de custos e datas do Vestiário'];
$r=ps_publicar($m,$work,$revision);
if($r['status']==='concluida'){
 foreach(glob($work.'/stage-*',GLOB_ONLYDIR)?:[] as $stage){
  if(dirname($stage)!==$work||is_link($stage))continue;
  foreach($m['files']as$f){$p=$stage.'/'.$f['path'];if(is_file($p)&&!is_link($p))unlink($p);}
  if(is_dir($stage))rmdir($stage);
 }
 $r['temporarios_removidos']=count(glob($work.'/stage-*',GLOB_ONLYDIR)?:[])===0;
 $r['testes']='PASS local: filtros e seleção, prévia padrão, PDFs A4 paisagem, totais aprovados e recursos históricos, datas/durações do Vestiário, quantidades/pesos/produção preservados.';
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);ps_json($work.'/completed.json',$r);
}
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
