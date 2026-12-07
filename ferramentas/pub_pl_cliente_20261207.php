<?php
// Publicação CLI seletiva: plano de ação para cliente no Planejamento.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "0dc245fddfc2a466cc56183af34825fdfb103833",
  "report": "publicacao_planejamento_cliente_20261207.json",
  "file_count": 4,
  "files": [
    {
      "path": "planos.js",
      "bytes": 178930,
      "md5": "9f62daaf190778f304968b65c82ab212",
      "sha256": "dc45db514cace338ae626af167fa66e73241f89f737eb41ae8737e3b51033ea4",
      "before_git_sha1_normalized": "4d3590d2589fb0ca69a7204ceb9fe11aa1007a62"
    },
    {
      "path": "planos_doc.js",
      "bytes": 93332,
      "md5": "1b099c07dd1dde7e1afb15bd91e4e79b",
      "sha256": "ca0c6d7db1c7f6a6ac036947f142c4ffebec2da1907991912cf65570afac467f",
      "before_git_sha1_normalized": "0a753b9bbbb4e5b70df66ab18de1655ff65e9b60"
    },
    {
      "path": "style.css",
      "bytes": 192288,
      "md5": "6336c7d1a366d80e16602b42e24f1f5e",
      "sha256": "0a85fbd804e9adb5ca0dd1647f1c0f7764e2a2ce6fe6af0ef35868f61c46515d",
      "before_git_sha1_normalized": "537928a8223ac5966443dfc316b5ac72037449af"
    },
    {
      "path": "tutorial.js",
      "bytes": 105291,
      "md5": "88b19539dd48eeda07898f9df5cb85ee",
      "sha256": "367ae2730b71b51f1dbf08d36fd6b55a0235ee636ace2b144e9d8b28cef3ebfe",
      "before_git_sha1_normalized": "94800742b9e20529457507f86d7c199cedebb191"
    }
  ],
  "commits": [
    {
      "sha": "0dc245fddfc2a466cc56183af34825fdfb103833",
      "message": "Planejamento: plano de ação para cliente com premissas e impactos condicionais"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '0dc245fddfc2a466cc56183af34825fdfb103833';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: plano de ação do cliente'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/planejamento-cliente-20261207-0dc245f', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 4 ? 'Quatro arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
