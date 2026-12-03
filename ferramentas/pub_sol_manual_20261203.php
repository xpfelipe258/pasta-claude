<?php
// Publicação CLI seletiva: solicitação manual de fixadores; backup e hashes.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "6b3112ab34df8b88b033e4274cd28a0b2e1bcbc2",
  "report": "publicacao_sol_manual_20261203.json",
  "file_count": 4,
  "files": [
    {
      "path": "inc/solicitacoes.php",
      "bytes": 30084,
      "md5": "0e8b096b5e9d25c4674490fb1b565801",
      "sha256": "df56e49c217541eba9234b38c44b801f4173f87b4922d8622b438af9a4d2df97",
      "before_git_sha1_normalized": "7e67ff57940635c8d8560e55f3f8326d22fba1bc"
    },
    {
      "path": "solicitacao.php",
      "bytes": 4351,
      "md5": "e1c96de4f2dc0de6417bc11aaac4d816",
      "sha256": "e4292c5266604376b0b616bf5e8ab530188282ffa382afb5552464d513f0702e",
      "before_git_sha1_normalized": "fc06d860a6886f84ab2cae1426c83fb88b47d9ab"
    },
    {
      "path": "solicitacao.js",
      "bytes": 72770,
      "md5": "3c08f549009a861bb3e28421dc9b9f5f",
      "sha256": "e0a7fd21a9b5b0fe261e004591f6a602e93f804cdd252d08d6990a01bb71f6f1",
      "before_git_sha1_normalized": "18666b9966c4f34040d47a65a74c0f9ff23071ed"
    },
    {
      "path": "tutorial.js",
      "bytes": 82009,
      "md5": "e22126b35ba3f74ceec7314cf29eeebf",
      "sha256": "fb155ea5ecda8d93153128304ac928f3671e51a8ce42a73bc3d167c91583898b",
      "before_git_sha1_normalized": "933c2f3d6bc9c0af3725a9b3e9524320745f7d67"
    }
  ],
  "commits": [
    {
      "sha": "6b3112ab34df8b88b033e4274cd28a0b2e1bcbc2",
      "message": "Solicitações: fixadores manuais com recebido, saldo e saldo disponível"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$dep = $manifest['target'] . '/inc/rdo_email.php';
$conteudo = is_file($dep) ? rtrim(str_replace("\r\n", "\n", file_get_contents($dep)), "\r\n") . "\n" : '';
if (sha1('blob ' . strlen($conteudo) . "\0" . $conteudo) !== '1305143c2933f380de61873a39640cf7ce654a10') { throw new RuntimeException('Dependência de e-mail divergente; nenhum arquivo substituído.'); }
$revision = getenv('PUB_REV') ?: '6b3112ab34df8b88b033e4274cd28a0b2e1bcbc2';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: solicitação manual de fixadores'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-manual-20261203-6b3112a', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    ob_start();
    try {
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_SERVER['HTTP_HOST'] = 'mtecengenharia.net';
        require_once $manifest['target'] . '/inc/nucleo.php';
        require_once $manifest['target'] . '/inc/solicitacoes.php';
        require_once $manifest['target'] . '/inc/rdo_email.php';
        sol_garantir();
        require_once $manifest['target'] . '/inc/redmine_envio.php';
        bd()->query('SELECT tipo, regras_fixadores FROM sup_solicitacoes WHERE 1 = 0');
        if (!function_exists('rme_config_envio') || !function_exists('sol_itens_validos')) { throw new RuntimeException('Módulo novo indisponível.'); }
        bd()->query('SELECT solicitacao_id, obra_id, versao, conteudo, gerado_em FROM sup_solicitacao_pdfs WHERE 1 = 0');
        if (!function_exists('rdo_email_enviar') || !function_exists('email_enviar')) { throw new RuntimeException('Função de envio indisponível.'); }
        $result['verificacao_banco'] = 'Solicitações manuais e configuração Redmine carregadas; tabelas de pedidos e PDFs disponíveis; transporte de e-mail carregado.';
    } catch (Throwable $e) {
        $result['verificacao_banco'] = 'falhou';
        $result['verificacao_erro'] = 'Conferir o carregamento do módulo e a tabela de PDFs antes de liberar o uso.';
    }
    ob_end_clean();
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_banco'] ?? '') !== 'falhou' ? 0 : 1);
