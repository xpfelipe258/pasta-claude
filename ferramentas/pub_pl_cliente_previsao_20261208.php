<?php
// Publicação CLI seletiva: previsão do planejamento para cliente e layout de Qualidade.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.');
require $helper;
$manifest=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "0d2491c5df6a2b5ba14399ad38681a74548010ba",
  "report": "publicacao_pl_cliente_previsao_20261208.json",
  "file_count": 4,
  "files": [
    {
      "path": "planos_doc.js",
      "bytes": 100914,
      "md5": "4ad820c22559b84b5a628f78c8482d26",
      "sha256": "641d5400e2dba5daf1facba33c2e0043ddc01cae6971d67a984d0f5d8827d5e4",
      "before_git_sha1_normalized": "0c627c8ae3155ac9570a9f3e551757657e14b59e"
    },
    {
      "path": "qualidade.js",
      "bytes": 70495,
      "md5": "2b14872fe24a5cf050aee39721ba3592",
      "sha256": "b5f46a15a4b928af5f73b29948ecfefe887d55ee5b0ec6e4984fc1c6e08aa220",
      "before_git_sha1_normalized": "4f9a0882c1876dd7add69510bfb0489c82f55081"
    },
    {
      "path": "style.css",
      "bytes": 196511,
      "md5": "5a87450830b40e28c6e0f8a98588fce7",
      "sha256": "f065769429404ac263fce206624ea1880e586c82cdecb32e3d6c5c85f547a779",
      "before_git_sha1_normalized": "760d59b6ebaf7016d6558dab84cec5da6893c44e"
    },
    {
      "path": "tutorial.js",
      "bytes": 108740,
      "md5": "6b5859fe6f1f5f58d86bb3e292c451e2",
      "sha256": "ad544dd1a81d0776c34dd91477c78aff699bb6285cabff81e820fbd9fafcb5e7",
      "before_git_sha1_normalized": "1d3447bde08bf61e7d136931c731ea534e1ff022"
    }
  ],
  "commits": [
    {
      "sha": "d05cfa047eb0b2dc8024a919357039f88f136ca9",
      "message": "Qualidade: botões à direita no topo e janela do relatório reorganizada"
    },
    {
      "sha": "0d2491c5df6a2b5ba14399ad38681a74548010ba",
      "message": "Plano do cliente: previsão média por data e quadro simplificado; Qualidade com filtros responsivos"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$revision=getenv('PUB_REV')?:'0d2491c5df6a2b5ba14399ad38681a74548010ba';
$manifest['commits'][]=['sha'=>$revision,'message'=>'Publicador seletivo: previsão e quadro do cliente, layout de Qualidade'];
$result=ps_publicar($manifest,'/home/u502500687/.codex-publicacoes/pl-cliente-previsao-20261208-0d2491c',$revision);
if ($result['status']==='concluida') {
    foreach($manifest['files'] as $f) if(function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'].'/'.$f['path'],true);
    $result['verificacao_integridade']=count($result['arquivos']??[])===4?'Quatro arquivos conferidos por MD5 e SHA-256.':'falhou';
    ps_json($manifest['target'].'/dados_obras/'.$manifest['report'],$result);
}
echo json_encode($result,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE)."\n";
exit($result['status']==='concluida'&&($result['verificacao_integridade']??'')!=='falhou'?0:1);
