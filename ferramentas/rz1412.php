<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "077bd1e27f4f174cea5e8f60cc979b67fc7ea920",
  "report": "publicacao_remessa_zero_20261214.json",
  "file_count": 3,
  "files": [
    {
      "path": "app.js",
      "bytes": 741482,
      "md5": "77c9e69bcba31da4e7c0200534d505e6",
      "sha256": "5e387a5313df6c0edc3558fc0836a33e839dfc4416c6fe41c0eeff3a50d36a13",
      "before_git_sha1_normalized": "39629d2dcd06c781717a2c0ad9f5f686d8ca3425"
    },
    {
      "path": "tutorial.js",
      "bytes": 112790,
      "md5": "7af7454bf2c72477fdbc2ff92ea3f7f8",
      "sha256": "e0e4fe29afc3ec7ed9b935fd198e1da9546769635ca387caa4437273722cf306",
      "before_git_sha1_normalized": "420065d871ef094d2d6ce8d9306674957f79d361"
    },
    {
      "path": "api.php",
      "bytes": 283152,
      "md5": "94b75583181513c2257298208c8d70d9",
      "sha256": "c310a44da9fd106604e74abdf2a42fc6fbe37e7e24ff066d76445c43a60c1a0f",
      "before_git_sha1_normalized": "7ad15a06860e83336bff1262bc1750c00589547d"
    }
  ],
  "commits": [
    {
      "sha": "077bd1e27f4f174cea5e8f60cc979b67fc7ea920",
      "message": "Remessas: quantidade zero remove item na edição e recalcula recebimentos e saldos"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$work='/home/u502500687/.codex-publicacoes/remessa-zero-20261214';
$tests=$work.'/testes';if(!is_dir($tests)&&!mkdir($tests,0700,true))throw new RuntimeException('Pasta de testes indisponível.');
try {
 $api=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/maciel/api.php');
 if(hash('sha256',$api)!=='c310a44da9fd106604e74abdf2a42fc6fbe37e7e24ff066d76445c43a60c1a0f')throw new RuntimeException('API de teste divergente.');
 token_get_all($api,TOKEN_PARSE);
 $test=ps_baixar('https://raw.githubusercontent.com/'.$m['repository'].'/'.$m['assets_commit'].'/ferramentas/test_remessa_zero.php');
 if(hash('sha256',$test)!=='3370255975453d8cb91879343a659bb51d8f14e1d0637692bd8bb4a046fde0c9')throw new RuntimeException('Teste divergente.');
 token_get_all($test,TOKEN_PARSE);
 file_put_contents($tests.'/api.php',$api);file_put_contents($tests.'/teste.php',$test);
 ob_start();(static function($dir){$argv=[$dir.'/teste.php',$dir.'/api.php'];require $dir.'/teste.php';})($tests);$resultadoTeste=trim(ob_get_clean());
} catch(Throwable $e) {
 while(ob_get_level())ob_end_clean();echo json_encode(['status'=>'teste_falhou','erro'=>$e->getMessage()],JSON_UNESCAPED_UNICODE);exit(1);
} finally {
 foreach(['api.php','teste.php'] as $f)if(is_file($tests.'/'.$f))unlink($tests.'/'.$f);
 if(is_dir($tests))rmdir($tests);
}
$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: remoção de item por quantidade zero na remessa'];
$r=ps_publicar($m,$work,$rev);$r['teste']=$resultadoTeste;
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);
exit($r['status']==='concluida'?0:1);
