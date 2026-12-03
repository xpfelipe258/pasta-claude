<?php
// Publicação CLI seletiva: cinzas e vermelhos fora da obra no mapeamento.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "4f61827c7b3fc83934bf86b87126c0500323dcc9",
  "report": "publicacao_sol_cores_20261203.json",
  "file_count": 2,
  "files": [
    {
      "path": "modelo3d.js",
      "bytes": 153458,
      "md5": "3f14571fd8d7b2bb18fce09b1e936416",
      "sha256": "7b73ca1028f045647a72584fcf58171a4439583c3bc60d2cdb15ffb5e3ce62ce",
      "before_git_sha1_normalized": "98f6cf5f3561058a93babe199f95960abdecb11a"
    },
    {
      "path": "tutorial.js",
      "bytes": 83202,
      "md5": "27fac561f170501514cf9906d109e98b",
      "sha256": "6add866771b0202b1fb9d2631bd21e26b888fc372d1358c1316eec958c3e56ed",
      "before_git_sha1_normalized": "47e224e15b8184dd15ca89d62f4d871267cdb937"
    }
  ],
  "commits": [
    {
      "sha": "4f61827c7b3fc83934bf86b87126c0500323dcc9",
      "message": "Mapeamento: solicitar cinzas e vermelhos ainda fora da obra"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '4f61827c7b3fc83934bf86b87126c0500323dcc9';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: cores elegíveis na solicitação por mapeamento'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-cores-20261203-4f61827', $revision);
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' ? 0 : 1);
