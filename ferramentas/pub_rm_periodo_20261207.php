<?php
// Publicação CLI seletiva: período dos relatórios antes do envio ao Redmine.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "4c87045531a0d61f1388c6358322a59e8dc61209",
  "report": "publicacao_redmine_periodo_20261207.json",
  "file_count": 3,
  "files": [
    {
      "path": "app.js",
      "bytes": 706542,
      "md5": "bea5926beff1c19a203198b55c036297",
      "sha256": "89ced9cfbfa2de77f3bd9a930f35a30581e091f46ad103e57c0a4d7526f7b389",
      "before_git_sha1_normalized": "65d8a707c6de352c15232adf809e3af0b5fd1c4b"
    },
    {
      "path": "rel_empresa.js",
      "bytes": 140055,
      "md5": "c912e39e1a5f71ebd97646f16217d48b",
      "sha256": "58e0e8bad4021f3525747da4cc828b7bc4763052c74b80cddf30b1874acbc66e",
      "before_git_sha1_normalized": "4fc73a769e5433be5ac6ba1225b82fbc9d722949"
    },
    {
      "path": "tutorial.js",
      "bytes": 102117,
      "md5": "303db61dd3f5f52eb7797c021241d0cb",
      "sha256": "9961017ad69e47f17840ea76d35e17db5b3d2adad69684296cf9c06def62c6f0",
      "before_git_sha1_normalized": "c6aeed6d04e64dee18b4269864d2c4186c873b4b"
    }
  ],
  "commits": [
    {
      "sha": "4c87045531a0d61f1388c6358322a59e8dc61209",
      "message": "Redmine: período antes do envio em Pessoal e Equipamentos"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '4c87045531a0d61f1388c6358322a59e8dc61209';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: período do relatório antes do Redmine'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/redmine-periodo-20261207-4c87045', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 3 ? 'Três arquivos conferidos por MD5 e SHA-256.' : 'falhou';
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
