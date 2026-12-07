<?php
// Publicação CLI seletiva: PDFs de solicitação com RV sequencial.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "91834c340c2712880b8e40e624b05c67d68e0924",
  "report": "publicacao_sol_pdf_rv_20261207.json",
  "file_count": 4,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 113251,
      "md5": "169cbd31ad0581f53c9adfc0620ef44b",
      "sha256": "932ac51e7a3cda1856cb95aa8d40cf89791b4e33d13c996f831c91769bc259ba",
      "before_git_sha1_normalized": "ce03d9f74a319e8949a2fdb547703c11f06bb9c1"
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 69515,
      "md5": "94a38c102b3a900c651ad0b1a1eee031",
      "sha256": "7c25032a63b3bc3bfa67cadd81cdaa7c422af772155e03c5b48a072059cbbdc4",
      "before_git_sha1_normalized": "10d128615577529d4650b4f1075dd4267734c5c4"
    },
    {
      "path": "solicitacao_pdf.php",
      "bytes": 2333,
      "md5": "a76313803eba9916abb9b1b790a42e41",
      "sha256": "748818cf976eacda5c0bfcee0e483f5ea952e74fea89fd9040aa1311b202b452",
      "before_git_sha1_normalized": "e070b2b006366722f8c3b00ae8d92168ca4c5381"
    },
    {
      "path": "tutorial.js",
      "bytes": 107996,
      "md5": "1ef98d378362b11f4219fc08a5d60d45",
      "sha256": "e8bc464a6f1966b957d836a342c04e67185a1dc4204990da20736db3449d5602",
      "before_git_sha1_normalized": "b0760b14693fb899623ff5898dd4aa0329aee818"
    }
  ],
  "commits": [
    {
      "sha": "91834c340c2712880b8e40e624b05c67d68e0924",
      "message": "Solicitações: identificar PDFs revisados com RV-01 sequencial no documento e nos envios"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '91834c340c2712880b8e40e624b05c67d68e0924';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: numeração RV nos PDFs das solicitações'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/sol-pdf-rv-20261207-91834c3', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 4 ? 'Quatro arquivos conferidos por MD5 e SHA-256.' : 'falhou';

    try {
        require_once $manifest['target'].'/inc/nucleo.php';
        require_once $manifest['target'].'/inc/solicitacoes.php';
        sol_garantir();
        q_global('SELECT rv FROM sup_solicitacao_pdfs WHERE 1=0');
        if (sol_pdf_nome(['codigo'=>'VERIFICACAO'],1)!=='VERIFICACAO-RV-01.pdf' || sol_pdf_nome(['codigo'=>'VERIFICACAO'],2)!=='VERIFICACAO-RV-02.pdf') throw new RuntimeException('Identificação RV divergente.');
        $result['verificacao_rv']='Metadado RV disponível; RV-01 e RV-02 conferidos sem criar registros.';
    } catch(Throwable $e) {
        $result['verificacao_rv']='falhou: '.get_class($e);
    }

    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
