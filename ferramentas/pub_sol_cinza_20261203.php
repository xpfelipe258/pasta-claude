<?php
// Publicação CLI seletiva: sem GET na API de arquivos da Hostinger.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "bcdee97ad6f044193ba6c58d7f05e382b63d589f",
  "report": "publicacao_sol_cinza_20261203.json",
  "file_count": 3,
  "files": [
    {
      "path": "modelo3d.js",
      "bytes": 152921,
      "md5": "17894d2e9e5b6ff86b677c3f434988fb",
      "sha256": "bc041fa5ad307d6d01c643b9fd37227c0eef1898796a53f27f0f78be3ebdea48",
      "before_git_sha1_normalized": "fe5e8f329e9308f01360fe30acd3e3b026fa5e8d"
    },
    {
      "path": "solicitacao.js",
      "bytes": 33947,
      "md5": "d0689c3dc563bf111f306283d6d2c24f",
      "sha256": "197dbdd837df314e935c61c847456623846d6001c463d8ff4726231fff1c38fd",
      "before_git_sha1_normalized": "225335f82604266ecb5e926de029549d58acb31e"
    },
    {
      "path": "tutorial.js",
      "bytes": 78505,
      "md5": "f096e64d5dbae8c9f20f20d1437165da",
      "sha256": "cb6ad9e03476dd5948351c5b56dad9b1e0731f69e7b642f0a4250af26f00e3ce",
      "before_git_sha1_normalized": "49ea3c329355e2a4147f6d4cb44ec51002e81eeb"
    }
  ],
  "commits": [
    {
      "sha": "bcdee97ad6f044193ba6c58d7f05e382b63d589f",
      "message": "Solicitação 3D: somente peças cinzas selecionadas, quantidade por peça montável e revalidação de campo"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-cinza-20261203-bcdee97', getenv('PUB_REV') ?: 'bcdee97ad6f044193ba6c58d7f05e382b63d589f');
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' ? 0 : 1);
