<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "531563a0cd24b556a1d17f7c47aca3986472e6db",
  "report": "publicacao_bm_transferencia_editar_20261211.json",
  "file_count": 4,
  "files": [
    {
      "path": "app.js",
      "bytes": 715974,
      "md5": "6f987e68decb5b2e8648bf5c7d7214d7",
      "sha256": "c4ca87b5d457d74ad19e867642e1a188d3a311d0806aac4de383f96c31c2f04f",
      "before_git_sha1_normalized": "c92aefbb4a3e9b619c54adc2142711d858468fe0"
    },
    {
      "path": "api.php",
      "bytes": 282643,
      "md5": "ae723e8c02770b40addfdbc02e729145",
      "sha256": "4b60a897ec322a35f703ee97030218adb99669086bcd01f8de7d1cb19abdd656",
      "before_git_sha1_normalized": "c9609aec85d0cd6399bc8b17e18f6c9c4a92cc6b"
    },
    {
      "path": "tutorial.js",
      "bytes": 109275,
      "md5": "1a7f7897901fcc920f9bfd372cb3288e",
      "sha256": "af5150877cacfd9bc219638916d1e442d9a07084cbe4b2ec9b749cdeeeaaa0b8",
      "before_git_sha1_normalized": "426f0cd511cac5aff4ac57e920791c27bd7cf860"
    },
    {
      "path": "inc/bm_transferencia_editar.php",
      "bytes": 9738,
      "md5": "63a3c8afd403f4fc938531438083af83",
      "sha256": "a17380dafcae16f460d49377aa23f04fdd054053343de55402923e2f72d955c2",
      "before_git_sha1_normalized": null
    }
  ],
  "commits": [
    {
      "sha": "531563a0cd24b556a1d17f7c47aca3986472e6db",
      "message": "Medição: separar edição de saldo transferido e crédito/desconto no BM, com histórico e validação"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$rev=getenv('PUB_REV');$m['commits'][]=['sha'=>$rev,'message'=>'Publicação seletiva: ajustes independentes de transferência e BM'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/bm-transferencia-editar-20261211',$rev);
if($r['status']==='concluida'&&function_exists('opcache_invalidate'))foreach(['api.php','inc/bm_transferencia_editar.php'] as $p)opcache_invalidate($m['target'].'/'.$p,true);
echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit($r['status']==='concluida'?0:1);
