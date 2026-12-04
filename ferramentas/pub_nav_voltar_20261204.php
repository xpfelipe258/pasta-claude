<?php
// Publicação CLI seletiva: navegação de retorno da obra.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "dbd9f08d3b95d4af45c061e56cebb727558d93f9",
  "report": "publicacao_navegacao_voltar_20261204.json",
  "file_count": 4,
  "files": [
    {
      "path": "navegacao.js",
      "bytes": 9882,
      "md5": "8ffd766a0c791e92bab66079d5830c26",
      "sha256": "fb04b0c45f210ac536af218943c509082ba05660d79dc5e59238e08aaffa1a53",
      "before_git_sha1_normalized": null
    },
    {
      "path": "index.php",
      "bytes": 12197,
      "md5": "b55a20231953bf9b4e2cea89c080acab",
      "sha256": "a004fccac322b12583161008c086aca4dddcaa45dbb200f06dd60f2796690929",
      "before_git_sha1_normalized": "518a5481f77d1be13b8d2e2cad298f6b2b25502e"
    },
    {
      "path": "inc/menu_paginas.php",
      "bytes": 7360,
      "md5": "546103ef9fd369712efbeefbd22fa82a",
      "sha256": "803c4c732312f009a8bdbd9878c3cdc2743518d24f62361827a8a8a17a10eaf9",
      "before_git_sha1_normalized": "4e8aed88a9f75699c4ff2032eabe6545b34da9e2"
    },
    {
      "path": "tutorial.js",
      "bytes": 96374,
      "md5": "bf3e5f4e18e4301fab76169ea22c4024",
      "sha256": "642eff4a3a09e889aa4f988cbd8055200bbab53743569de2125695a246a487f4",
      "before_git_sha1_normalized": "9cb0c8bfd5c855f3d33c976f143695952ab26b16"
    }
  ],
  "commits": [
    {
      "sha": "dbd9f08d3b95d4af45c061e56cebb727558d93f9",
      "message": "Navegação: botão Voltar entre abas e subabas da obra"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: 'dbd9f08d3b95d4af45c061e56cebb727558d93f9';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: botão Voltar entre telas da obra'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/nav-voltar-20261204-dbd9f08', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 4 ? 'Quatro arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
