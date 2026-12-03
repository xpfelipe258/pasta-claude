<?php
// Publicação CLI seletiva: atualizar PDF registrado no layout atual; backup e hashes.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "65fe2bb306e8859c814c170c8f6277b883a0492a",
  "report": "publicacao_sol_pdf_atual_20261203.json",
  "file_count": 4,
  "files": [
    {
      "path": "inc/solicitacoes.php",
      "bytes": 30657,
      "md5": "feac9c605295a61d40d4acc1cf8b9baf",
      "sha256": "95e67ecb22543285574c8940a01a5e908e6b06c92b54e7073e8d5538a33868cd",
      "before_git_sha1_normalized": "e8ec0fc233bf0a049dd9b037535e9b0aac1a785b"
    },
    {
      "path": "solicitacao.php",
      "bytes": 4503,
      "md5": "080cba59fdaf9de5ec7187b7612c17bf",
      "sha256": "d482b2b8bb3508feae7ef56e1915be2b3bb6e3ef3a3b8a301139bde63b4cce84",
      "before_git_sha1_normalized": "ae4d6d4bb705c1de88c2647b6a02419a7a86260a"
    },
    {
      "path": "solicitacao.js",
      "bytes": 75624,
      "md5": "ffbda34d1dd614edb7b719b5215b135f",
      "sha256": "60d83ff44a3f835570c6a7a6a5e04d08d127e807eef1a48f69294dc59ee2b0e7",
      "before_git_sha1_normalized": "b169814c80ec5472837d944dddef3891643f8818"
    },
    {
      "path": "tutorial.js",
      "bytes": 82519,
      "md5": "bd5f77ab21d83cfaf1f45fe048001b74",
      "sha256": "bcfdd0a858e804d9b0fa2e9cd8c09397d45d93f5c74f15c4493736b40a2e3641",
      "before_git_sha1_normalized": "bff37d3d56da53e0aa1bbe8a3d2a876d925aecf0"
    }
  ],
  "commits": [
    {
      "sha": "65fe2bb306e8859c814c170c8f6277b883a0492a",
      "message": "Solicitações: atualizar PDF registrado no layout atual, mantendo itens e quantidades"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$dep = $manifest['target'] . '/inc/rdo_email.php';
$conteudo = is_file($dep) ? rtrim(str_replace("\r\n", "\n", file_get_contents($dep)), "\r\n") . "\n" : '';
if (sha1('blob ' . strlen($conteudo) . "\0" . $conteudo) !== '1305143c2933f380de61873a39640cf7ce654a10') { throw new RuntimeException('Dependência de e-mail divergente; nenhum arquivo substituído.'); }
$revision = getenv('PUB_REV') ?: '65fe2bb306e8859c814c170c8f6277b883a0492a';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: atualização do PDF das solicitações'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-pdf-atual-20261203-65fe2bb', $revision);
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
        if ((new ReflectionFunction('sol_criar'))->getNumberOfParameters() !== 5) { throw new RuntimeException('Atualização do PDF não carregada.'); }
        require_once $manifest['target'] . '/inc/redmine_envio.php';
        bd()->query('SELECT tipo, regras_fixadores FROM sup_solicitacoes WHERE 1 = 0');
        if (!function_exists('rme_config_envio') || !function_exists('sol_itens_validos')) { throw new RuntimeException('Módulo novo indisponível.'); }
        bd()->query('SELECT solicitacao_id, obra_id, versao, conteudo, gerado_em FROM sup_solicitacao_pdfs WHERE 1 = 0');
        if (!function_exists('rdo_email_enviar') || !function_exists('email_enviar')) { throw new RuntimeException('Função de envio indisponível.'); }
        $result['verificacao_banco'] = 'Atualização do PDF e configuração Redmine carregadas; tabelas de pedidos e PDFs disponíveis; transporte de e-mail carregado.';
    } catch (Throwable $e) {
        $result['verificacao_banco'] = 'falhou';
        $result['verificacao_erro'] = 'Conferir o carregamento do módulo e a tabela de PDFs antes de liberar o uso.';
    }
    ob_end_clean();
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_banco'] ?? '') !== 'falhou' ? 0 : 1);
