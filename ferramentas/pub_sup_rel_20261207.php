<?php
// Publicação CLI seletiva: relatório geral de Suprimentos e capacidade por local.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "02143340007efe6b34c5724a3bf66032e3478cf7",
  "report": "publicacao_suprimentos_relatorio_20261207.json",
  "file_count": 3,
  "files": [
    {
      "path": "rel_suprimentos.js",
      "bytes": 81790,
      "md5": "9fe6da8ba1e36e1e3e431f3ced96ef48",
      "sha256": "9b82eb0030d375ea243f26a1fe6b421d863113347f124f7f80038fff990a5489",
      "before_git_sha1_normalized": "21be22c3245660dcc301f7ec1408b90cc56f2d20"
    },
    {
      "path": "modelo3d.js",
      "bytes": 175652,
      "md5": "9c49dfd6d88711691e8259598ea687bb",
      "sha256": "b0c2f9a84cdd9b156ea5926037546c73d9aec3016979056b18d0490f93b7c891",
      "before_git_sha1_normalized": "3be18b73b52af32fd4f8fca404ba407b9c966a2f"
    },
    {
      "path": "tutorial.js",
      "bytes": 103961,
      "md5": "d0494c8620a0b826bfaeb931966be21c",
      "sha256": "3573b63cb136189e7e6aa738cf4404dd7708c6fcd698425447319b71452f3d5b",
      "before_git_sha1_normalized": "6c68404d09571a2713bf8ac3b4931486a6913dc4"
    }
  ],
  "commits": [
    {
      "sha": "02143340007efe6b34c5724a3bf66032e3478cf7",
      "message": "Suprimentos: relatório enxuto em sete tópicos e capacidade por local com IFC"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '02143340007efe6b34c5724a3bf66032e3478cf7';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: relatório enxuto de Suprimentos'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/suprimentos-relatorio-20261207-0214334', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 3 ? 'Três arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
