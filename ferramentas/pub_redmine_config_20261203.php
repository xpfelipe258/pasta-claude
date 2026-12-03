<?php
// Publicação CLI seletiva: destinos Redmine, relatórios e fixadores; backup e hashes.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "62f629b7802448eee502bed2d40833135c79bf8d",
  "report": "publicacao_redmine_config_20261203.json",
  "file_count": 11,
  "files": [
    {
      "path": "inc/redmine_envio.php",
      "bytes": 8303,
      "md5": "e7cd29a745669561da0a1c3e2d05e530",
      "sha256": "72580befd759626485bd515f92e1d62d9eb7e0f9df9eb47d36f217d1e337a58e",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/solicitacao_fixadores.php",
      "bytes": 7764,
      "md5": "56f7dc310d86ba7a76f05d4baa7cf339",
      "sha256": "cfbf9115d78309eef8cbe4ea61c1a8b890b92d0845db154c9ce88bd8684b2af1",
      "before_git_sha1_normalized": null
    },
    {
      "path": "pdf_relatorio.js",
      "bytes": 16575,
      "md5": "efcce31eaccf36ce0664b23c590af0c0",
      "sha256": "4ff9f0dea99bb07bebef9c81d4a1072bafaff5aabdeaba90b49f2e9d402d282c",
      "before_git_sha1_normalized": "01836df73cdba8d21afb1d3bb25727feaae9a52d"
    },
    {
      "path": "redmine_envio.js",
      "bytes": 6710,
      "md5": "b4007fb0201d3144b4f251ea101cb400",
      "sha256": "96b5878135aedeca8e5612a842e2252cdb6ba82bcac851c5c6b3e133808b63e2",
      "before_git_sha1_normalized": null
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 31074,
      "md5": "95537461c79036b3b69511660384006f",
      "sha256": "c6824808ce23bbb905011ce2961905ba5187c418cc4fcdb3a198a657a1603583",
      "before_git_sha1_normalized": "d8258ebc9dc0cc040c52c429b6d98be5b6e9e99d"
    },
    {
      "path": "solicitacao.php",
      "bytes": 4659,
      "md5": "665e6894fbf5937177321e7b5b469e48",
      "sha256": "97bdb05d1ccd56a92da7804518d4a55aa6f0930fe3c322419356a3c2ed3039e5",
      "before_git_sha1_normalized": "72e9ec675e79c7c91673a4b6abaabeb6a855f7d3"
    },
    {
      "path": "rdo_redmine.php",
      "bytes": 8868,
      "md5": "3aab85b1abd8f3ac21c3dee766636d61",
      "sha256": "8723c9c74186f87f87d9477089e7138452f91755c81c80617bb62ad2bf8413e2",
      "before_git_sha1_normalized": "0bad7b542a33812f695e6afbb3362d0f9b3ba141"
    },
    {
      "path": "rdo.js",
      "bytes": 81379,
      "md5": "486d916872b1f65d9c0dd96911c3f09e",
      "sha256": "d7d936903324ef6746e2968dc575ac6d20089e97d1966216766519c13c7ce91f",
      "before_git_sha1_normalized": "9fd7bc201b4a3fd23f2fdacfa846af78f41ef017"
    },
    {
      "path": "solicitacao.js",
      "bytes": 69713,
      "md5": "99296c347bf13813c2ed41f4d480829b",
      "sha256": "1bfde127c084d44897bac807552dbfe97c4a97aaaa7a8df46b7ff8752e59cc11",
      "before_git_sha1_normalized": "3a6b0eca0ad546cbbec9eeeb286aa686fc36589f"
    },
    {
      "path": "tutorial.js",
      "bytes": 82029,
      "md5": "d25f4067e6e953dd61731845e9f0ae7b",
      "sha256": "0034a5e5974d1705ca83fe7a75b0083cb9629db26e31fede6a3b00c720940623",
      "before_git_sha1_normalized": "5f37d850d74f0e3b7303c88336b3e0e64fb1b0ea"
    },
    {
      "path": "index.php",
      "bytes": 12057,
      "md5": "0b3a7725f38781780d0a505af5cb0ade",
      "sha256": "58d00c07264ebc1d9a0367ad235db295e7232d50fa6c2c4399ba5c58d48672aa",
      "before_git_sha1_normalized": "61db10d3bd27c53d6c8f7d3edc9bcff35b2882ba"
    }
  ],
  "commits": [
    {
      "sha": "62f629b7802448eee502bed2d40833135c79bf8d",
      "message": "Redmine: projeto/subprojeto em RDO e solicitações; relatórios e fixadores"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$dep = $manifest['target'] . '/inc/rdo_email.php';
$conteudo = is_file($dep) ? rtrim(str_replace("\r\n", "\n", file_get_contents($dep)), "\r\n") . "\n" : '';
if (sha1('blob ' . strlen($conteudo) . "\0" . $conteudo) !== '1305143c2933f380de61873a39640cf7ce654a10') { throw new RuntimeException('Dependência de e-mail divergente; nenhum arquivo substituído.'); }
$revision = getenv('PUB_REV') ?: '62f629b7802448eee502bed2d40833135c79bf8d';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: configuração Redmine, relatórios e fixadores'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/redmine-config-20261203-62f629b', $revision);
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
        if (!function_exists('rme_config_envio') || !function_exists('sol_fix_calcular')) { throw new RuntimeException('Módulo novo indisponível.'); }
        bd()->query('SELECT solicitacao_id, obra_id, versao, conteudo, gerado_em FROM sup_solicitacao_pdfs WHERE 1 = 0');
        if (!function_exists('rdo_email_enviar') || !function_exists('email_enviar')) { throw new RuntimeException('Função de envio indisponível.'); }
        $result['verificacao_banco'] = 'Configuração Redmine e fixadores carregados; colunas e tabela de PDFs disponíveis; transporte de e-mail carregado.';
    } catch (Throwable $e) {
        $result['verificacao_banco'] = 'falhou';
        $result['verificacao_erro'] = 'Conferir o carregamento do módulo e a tabela de PDFs antes de liberar o uso.';
    }
    ob_end_clean();
    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_banco'] ?? '') !== 'falhou' ? 0 : 1);
