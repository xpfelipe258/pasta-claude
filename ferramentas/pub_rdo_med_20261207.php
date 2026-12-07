Sintaxe PHP OK
<?php
// Publicação CLI seletiva: RDO e contrato total da medição.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "0f3c74c9247de483e32107d15c9aad93848bc906",
  "report": "publicacao_rdo_medicao_20261207.json",
  "file_count": 3,
  "files": [
    {
      "path": "app.js",
      "bytes": 704218,
      "md5": "822c6672e716f973d8e92d85e39806c3",
      "sha256": "f931f3504a554962e3d241174b747c6b96e40b6c6d884f5c5e3684d496e46932",
      "before_git_sha1_normalized": "9e99032f8321ab45df4f1d056ea7861955f667a0"
    },
    {
      "path": "rdo.js",
      "bytes": 87392,
      "md5": "cad4d838c77120817c62e45f2d9f029b",
      "sha256": "76ef019d86896dade71e444e8dd387759e65a44dff396623dff32a2e2b187dad",
      "before_git_sha1_normalized": "efb3a5ea144bd8515f9a099844bd44f62dab9974"
    },
    {
      "path": "tutorial.js",
      "bytes": 100121,
      "md5": "be7fbec0e8c01d003c9ea9a9ae30d334",
      "sha256": "4a215e0c4ea298854de4b1bf8bc1fb885ff41e698872cc535a25ba765f46e4c2",
      "before_git_sha1_normalized": "62f29081c7aba9f3727f1532641b061e548e20f4"
    }
  ],
  "commits": [
    {
      "sha": "0f3c74c9247de483e32107d15c9aad93848bc906",
      "message": "RDO: avanço por empresa e contrato total visível na Medição"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '0f3c74c9247de483e32107d15c9aad93848bc906';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: RDO e contrato total da Medição'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/rdo-medicao-20261207-0f3c74c', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 3 ? 'Três arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
