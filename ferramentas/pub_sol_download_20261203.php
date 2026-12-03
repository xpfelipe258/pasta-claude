<?php
// Publicação CLI seletiva: nome do PDF pelo código da solicitação.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "c86e2e52c9b4dcaab795f07dc09bf88da41f935b",
  "report": "publicacao_sol_download_20261203.json",
  "file_count": 4,
  "files": [
    {
      "path": "solicitacao_pdf.php",
      "bytes": 2068,
      "md5": "3a6d90e2cefe1fb3846a0eeca9e3e5de",
      "sha256": "80c7a63c4585772c40c16ffb6fde00a6d9bed8e2089d1061d7d5f89f6a9f70ed",
      "before_git_sha1_normalized": null
    },
    {
      "path": "solicitacao.php",
      "bytes": 4445,
      "md5": "48dd85463a9931345ebcfc41339cf59c",
      "sha256": "194758a31c5cedf42105b02ed1b202899cf0e8b2ce6c2a78c227414c0337f0b9",
      "before_git_sha1_normalized": "ae4d6d4bb705c1de88c2647b6a02419a7a86260a"
    },
    {
      "path": "solicitacao.js",
      "bytes": 73092,
      "md5": "c35851e60ed5c5300effb1ae3fc477e7",
      "sha256": "9ff901595341224ced493de5167b563212dbec084ff6014f66933b785fe15269",
      "before_git_sha1_normalized": "d28739cc9f9b8936c9f3dd138aec193d29b6d7dc"
    },
    {
      "path": "tutorial.js",
      "bytes": 83495,
      "md5": "8b2dd83d60d6ed001198ef60d540f13e",
      "sha256": "711ea82f488dd67a78f3a259ca632cf50f94dd456a3d1888b72e3a895b90809a",
      "before_git_sha1_normalized": "6cd42daf77119510c33efba5cf1e7fe6c4134153"
    }
  ],
  "commits": [
    {
      "sha": "c86e2e52c9b4dcaab795f07dc09bf88da41f935b",
      "message": "Solicitações: baixar PDF com o código de registro, inclusive no visualizador"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: 'c86e2e52c9b4dcaab795f07dc09bf88da41f935b';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: download de solicitações com código de registro'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-download-20261203-c86e2e5', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $c = curl_init('https://mtecengenharia.net/solucoes/obras/solicitacao_pdf.php');
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15]);
    $body = curl_exec($c); $http = (int)curl_getinfo($c, CURLINFO_HTTP_CODE); curl_close($c);
    $result['verificacao_http'] = $http === 405 && strpos((string)$body, 'Método não permitido.') !== false ? 'Endpoint ativo; POST recusado com HTTP 405 conforme previsto.' : 'falhou';
    $result['http_endpoint'] = $http;
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_http'] ?? '') !== 'falhou' ? 0 : 1);
