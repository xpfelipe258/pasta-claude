<?php
// Publicação CLI seletiva: ícone de retorno da solicitação.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "3c1444ecc376c65799374989e337e0775b66fefd",
  "report": "publicacao_sol_icone_20261204.json",
  "file_count": 2,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 92636,
      "md5": "804272f2358c4614b0a872f5462b01f3",
      "sha256": "db7365df47233b6da7c7de28269b208cebfe1fe8587860337b1637cdb7b16124",
      "before_git_sha1_normalized": "c30c7608340b3d532eda8bf2205443bf2258d519"
    },
    {
      "path": "tutorial.js",
      "bytes": 96651,
      "md5": "c2abb0d97b2a2f7a9699718a2e191a0a",
      "sha256": "5d6f10d81cacac4076981887ce12306bf81466b229748b6b23accaebdc82019f",
      "before_git_sha1_normalized": "aa097e5e40d05d5b281d204cc234024f82ffe6ac"
    }
  ],
  "commits": [
    {
      "sha": "3c1444ecc376c65799374989e337e0775b66fefd",
      "message": "Solicitações: ícone compacto para voltar à situação CRIADA"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '3c1444ecc376c65799374989e337e0775b66fefd';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: ícone de retorno da solicitação'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-icone-20261204-3c1444e', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 2 ? 'Dois arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
