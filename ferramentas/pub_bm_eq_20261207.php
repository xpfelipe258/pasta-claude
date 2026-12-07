<?php
// Publicação CLI seletiva: detalhamento de equipamentos no boletim.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "a20b92e45c4059884555728087f7627ca80ae445",
  "report": "publicacao_bm_equip_detalhe_20261207.json",
  "file_count": 3,
  "files": [
    {
      "path": "app.js",
      "bytes": 704768,
      "md5": "1d01892cf551cb38844e5d8232461923",
      "sha256": "17eabd563bae928791d042ca07b9eac679450e10000e2295e4acd2e5d9906f00",
      "before_git_sha1_normalized": "8da60126bc9a26884658bc31a7d20b4dfe431145"
    },
    {
      "path": "bm_resumo.js",
      "bytes": 24251,
      "md5": "443341433284318ac9dfd27823114c3b",
      "sha256": "1983c8f2a33400672b8050b4354270bf4d0de7e9b268b286d13298df20588c34",
      "before_git_sha1_normalized": "742ffd86a5b1c3887b49807a616d28a3a41abd66"
    },
    {
      "path": "tutorial.js",
      "bytes": 100827,
      "md5": "710c72539762f216c437a94d5215b08e",
      "sha256": "558fa2def6f68ea2f41e18ffb712c87bf0985cddac7ba75d59bd013b018e7c50",
      "before_git_sha1_normalized": "c0242c71ef63715f667e1828532488d33cec35fe"
    }
  ],
  "commits": [
    {
      "sha": "a20b92e45c4059884555728087f7627ca80ae445",
      "message": "Medição: gastos por equipamento nos descontos e total em negrito"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: 'a20b92e45c4059884555728087f7627ca80ae445';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: detalhamento de equipamentos na Medição'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/bm-equip-detalhe-20261207-a20b92e', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 3 ? 'Três arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
