<?php
// Publicação CLI seletiva: revisão de solicitação enviada e reenvio na mesma tarefa do Redmine.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "6c0fdc4ac0ad7121f92824fa0fccce1cc674d0c5",
  "report": "publicacao_sol_revisao_redmine_20261207.json",
  "file_count": 5,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 112486,
      "md5": "6d0d64760faf69d960a27a4b88e326a7",
      "sha256": "2ca34eb794fd024de571372697e110165b7b858f8fdbb015d98119de314c7eea",
      "before_git_sha1_normalized": "1f39d338c27a7d4ef26560becf62dd733b10aa49"
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 66503,
      "md5": "0b5c03f4af4a7adbc6796ef0952bd5ca",
      "sha256": "310f65e57c7a99d9f1f26944a54708430a180f689f99049db827fb13aa679a12",
      "before_git_sha1_normalized": "7d39a66661433b90225e55fff47ef1ad038d7757"
    },
    {
      "path": "solicitacao.php",
      "bytes": 7116,
      "md5": "ceeffeee8975c5bae6ed9453a6c870ec",
      "sha256": "b5c6880c56d59eeecdb748b835d0f57a6f1d485fcc4c4a439813ea641b92912d",
      "before_git_sha1_normalized": "9f494777f8662b1948aea71df2be0b400eb52c9c"
    },
    {
      "path": "solicitacao_pdf.php",
      "bytes": 2398,
      "md5": "65aa0ae23ea2a9e35069bba75591fb7f",
      "sha256": "92783229e903846fec0d8ca12046f4358a92857ad3be3fad8d2102715cc75733",
      "before_git_sha1_normalized": "6fc7fd7f33887166747a23b804933bb8324a527e"
    },
    {
      "path": "tutorial.js",
      "bytes": 107721,
      "md5": "6f4b6bee0b9b4d2d7788123cf7ad7c76",
      "sha256": "88711dbb2bed8a77427fafa7ba29390c7d5dad83a1265bf274622d9d1422282e",
      "before_git_sha1_normalized": "e1c1857643eb6c09d8cbaa3246d05b253b0225af"
    }
  ],
  "commits": [
    {
      "sha": "6c0fdc4ac0ad7121f92824fa0fccce1cc674d0c5",
      "message": "Solicitações: editar enviadas e reenviar revisões na mesma tarefa do Redmine"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '6c0fdc4ac0ad7121f92824fa0fccce1cc674d0c5';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: revisão de solicitações na mesma tarefa do Redmine'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-revisao-redmine-20261207-6c0fdc4', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 5 ? 'Cinco arquivos conferidos por MD5 e SHA-256.' : 'falhou';

    try {
        require_once $manifest['target'].'/inc/nucleo.php';
        require_once $manifest['target'].'/inc/solicitacoes.php';
        sol_garantir();
        q_global('SELECT revisao,reenvio_pendente FROM sup_solicitacoes WHERE 1=0');
        q_global('SELECT solicitacao_id,obra_id,revisao,dados,pdf,enviado_em FROM sup_solicitacao_versoes WHERE 1=0');
        $result['verificacao_esquema']='Histórico de versões e controle de reenvio disponíveis.';
    } catch(Throwable $e) {
        $result['verificacao_esquema']='falhou: '.get_class($e);
    }

    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
