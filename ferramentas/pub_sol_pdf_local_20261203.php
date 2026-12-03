<?php
// Publicação CLI seletiva: Local no PDF padrão das solicitações; backup e hashes.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "47b25136d5eb6e716f9731a115242124ac1db40a",
  "report": "publicacao_sol_pdf_local_20261203.json",
  "file_count": 4,
  "files": [
    {
      "path": "inc/solicitacoes.php",
      "bytes": 30084,
      "md5": "0e8b096b5e9d25c4674490fb1b565801",
      "sha256": "df56e49c217541eba9234b38c44b801f4173f87b4922d8622b438af9a4d2df97",
      "before_git_sha1_normalized": "b1e951b0434b3c92d39b5b4a6d09b227247127d5"
    },
    {
      "path": "solicitacao.php",
      "bytes": 4351,
      "md5": "e1c96de4f2dc0de6417bc11aaac4d816",
      "sha256": "e4292c5266604376b0b616bf5e8ab530188282ffa382afb5552464d513f0702e",
      "before_git_sha1_normalized": "83eb3d85673e13d037b8cf3f3718d932121353e9"
    },
    {
      "path": "solicitacao.js",
      "bytes": 73135,
      "md5": "bce58ef184be1047cae3528e3ffa1090",
      "sha256": "18e60addea525ebda03c18d150318728124d2a5004805715e6457cf91db71855",
      "before_git_sha1_normalized": "22c095199d921d1d79edc85ae95c17b6fde1978a"
    },
    {
      "path": "tutorial.js",
      "bytes": 82676,
      "md5": "659b8c41ae7ca37598ce5ca4daa7ec72",
      "sha256": "27c273d41b823e8e6250d92d94b8f875574e0c8bd8faad1c922124d927b337c7",
      "before_git_sha1_normalized": "40a5c226a7ba3ad9d0447e26286b2e04672c3684"
    }
  ],
  "commits": [
    {
      "sha": "47b25136d5eb6e716f9731a115242124ac1db40a",
      "message": "Solicitações: Local no PDF, layout atual por padrão e remoção de Atualizar PDF"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$dep = $manifest['target'] . '/inc/rdo_email.php';
$conteudo = is_file($dep) ? rtrim(str_replace("\r\n", "\n", file_get_contents($dep)), "\r\n") . "\n" : '';
if (sha1('blob ' . strlen($conteudo) . "\0" . $conteudo) !== '1305143c2933f380de61873a39640cf7ce654a10') { throw new RuntimeException('Dependência de e-mail divergente; nenhum arquivo substituído.'); }
$revision = getenv('PUB_REV') ?: '47b25136d5eb6e716f9731a115242124ac1db40a';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: Local no PDF padrão das solicitações'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-pdf-local-20261203-47b2513', $revision);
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
        if ((new ReflectionFunction('sol_criar'))->getNumberOfParameters() !== 4) { throw new RuntimeException('Gerador padrão das solicitações não carregado.'); }
        require_once $manifest['target'] . '/inc/redmine_envio.php';
        bd()->query('SELECT tipo, regras_fixadores FROM sup_solicitacoes WHERE 1 = 0');
        if (!function_exists('rme_config_envio') || !function_exists('sol_itens_validos')) { throw new RuntimeException('Módulo novo indisponível.'); }
        bd()->query('SELECT solicitacao_id, obra_id, versao, conteudo, gerado_em FROM sup_solicitacao_pdfs WHERE 1 = 0');
        if (!function_exists('rdo_email_enviar') || !function_exists('email_enviar')) { throw new RuntimeException('Função de envio indisponível.'); }
        $result['verificacao_banco'] = 'PDF padrão e configuração Redmine carregados; tabelas de pedidos e PDFs disponíveis; transporte de e-mail carregado.';
    } catch (Throwable $e) {
        $result['verificacao_banco'] = 'falhou';
        $result['verificacao_erro'] = 'Conferir o carregamento do módulo e a tabela de PDFs antes de liberar o uso.';
    }
    ob_end_clean();
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_banco'] ?? '') !== 'falhou' ? 0 : 1);
