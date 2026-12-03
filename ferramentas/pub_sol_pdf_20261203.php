<?php
// Publicação CLI seletiva da solicitação com PDF: commit fixo, backup, hashes e registro.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "03d5e594d7e2495b8ce6c93426bbb3d874b0d2a3",
  "report": "publicacao_sol_pdf_20261203.json",
  "file_count": 4,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 51863,
      "md5": "853ae3bf2df0198fa7cef914433f17f7",
      "sha256": "eaa79c266370ff39c52bfc39ec2dc34986e4e37efb848169f4cb748f440300fc",
      "before_git_sha1_normalized": "2f583d05bd2e1f14b54080daa1c1378b860c4ff1"
    },
    {
      "path": "solicitacao.php",
      "bytes": 5800,
      "md5": "27f654924753a16917025f4b04fdf995",
      "sha256": "ec9411b388b1dcce5a5d042959a0f8ce002019a8a9c2383fb392d49cc91efa35",
      "before_git_sha1_normalized": "0cd2a6950ec019452db77d80a4db4c7c3b680b76"
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 27608,
      "md5": "f6b11c8564164316ac3c5a949eab7a2a",
      "sha256": "69e6b45cdf62efb272b414835a4731d21e5008b3f65cb89cc78759815ce3a2b1",
      "before_git_sha1_normalized": "afbecbd1908cdbc7b1c8e157bdd72e15e0cfb639"
    },
    {
      "path": "tutorial.js",
      "bytes": 79525,
      "md5": "8bbf08ac7f269f473bc26a387062fe32",
      "sha256": "fef5d409117e059e6c4ef7a3a0a16198cd302ee01df4b0f65b2385eaa3b68dcb",
      "before_git_sha1_normalized": "791f4aef408bda7201655fbea3ff2699284cc97a"
    }
  ],
  "commits": [
    {
      "sha": "03d5e594d7e2495b8ce6c93426bbb3d874b0d2a3",
      "message": "Solicitações: PDF registrado, estados Criada/Enviada e envio por e-mail"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$dep = $manifest['target'] . '/inc/rdo_email.php';
$conteudo = is_file($dep) ? rtrim(str_replace("\r\n", "\n", file_get_contents($dep)), "\r\n") . "\n" : '';
if (sha1('blob ' . strlen($conteudo) . "\0" . $conteudo) !== '1305143c2933f380de61873a39640cf7ce654a10') { throw new RuntimeException('Dependência de e-mail divergente; nenhum arquivo substituído.'); }
$revision = getenv('PUB_REV') ?: '03d5e594d7e2495b8ce6c93426bbb3d874b0d2a3';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicação seletiva de Solicitações com PDF, olho na lista, e-mail e estados'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-pdf-20261203-03d5e59', $revision);
if ($result['status'] === 'concluida') {
    ob_start();
    try {
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_SERVER['HTTP_HOST'] = 'mtecengenharia.net';
        require_once $manifest['target'] . '/inc/nucleo.php';
        require_once $manifest['target'] . '/inc/solicitacoes.php';
        require_once $manifest['target'] . '/inc/rdo_email.php';
        sol_garantir();
        bd()->query('SELECT solicitacao_id, obra_id, versao, conteudo, gerado_em FROM sup_solicitacao_pdfs WHERE 1 = 0');
        if (!function_exists('rdo_email_enviar') || !function_exists('email_enviar')) { throw new RuntimeException('Função de envio indisponível.'); }
        $result['verificacao_banco'] = 'Tabela de PDFs disponível; módulo e transporte de e-mail carregados.';
    } catch (Throwable $e) {
        $result['verificacao_banco'] = 'falhou';
        $result['verificacao_erro'] = 'Conferir o carregamento do módulo e a tabela de PDFs antes de liberar o uso.';
    }
    ob_end_clean();
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_banco'] ?? '') !== 'falhou' ? 0 : 1);
