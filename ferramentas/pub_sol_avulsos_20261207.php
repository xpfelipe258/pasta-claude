<?php
// Publicação CLI seletiva: itens avulsos e busca de materiais nas solicitações.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper = '/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if (!is_file($helper) || hash_file('sha256', $helper) !== '76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e') { throw new RuntimeException('Publicador divergente; nenhum arquivo alterado.'); }
require $helper;
$manifest = json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "6e31074a4e43950433446bc25870ddb659043a68",
  "report": "publicacao_sol_avulsos_20261207.json",
  "file_count": 4,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 108537,
      "md5": "3387192af9634a95fc1ed9b71eab7cb9",
      "sha256": "e0c10205378900d1653232cb5e1518ddb27f5c745302369230bf221644829b0f",
      "before_git_sha1_normalized": "4843d685847d3347f98e4867b6dd17a5242b13db"
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 55600,
      "md5": "c8ef508d6a719b20eae7e72827024034",
      "sha256": "30c97192f77ad05db0c59ad2c73d1b78c6344e119064973873ab554698e3e89a",
      "before_git_sha1_normalized": "466c0d54a61b5ccb4011d91c0794ea1ed67ee737"
    },
    {
      "path": "solicitacao.php",
      "bytes": 6666,
      "md5": "8ee08091f7c82ebbd4d1f4b1f1dd1bd5",
      "sha256": "638052aa0eaf1761bcd0856eceaac21af0b6a40d845a85ed3de235eea37a01fa",
      "before_git_sha1_normalized": "8b0ecd3af09c641d7419a745c674222eb087b193"
    },
    {
      "path": "tutorial.js",
      "bytes": 106851,
      "md5": "e3c8c863a9d9259c481843e5fef1c496",
      "sha256": "38cb5c4d508d8e8521c929974812ea965d6708f357b9cee3d691946956f368cb",
      "before_git_sha1_normalized": "d68c0058bf6a4021ee7bdab6b106d83ca9e78108"
    }
  ],
  "commits": [
    {
      "sha": "6e31074a4e43950433446bc25870ddb659043a68",
      "message": "Solicitações: catálogo persistente de itens avulsos, unidades e busca completa de materiais"
    }
  ]
}
JSON
, true, 512, JSON_THROW_ON_ERROR);
$revision = getenv('PUB_REV') ?: '6e31074a4e43950433446bc25870ddb659043a68';
$manifest['commits'][] = ['sha' => $revision, 'message' => 'Publicador seletivo: itens avulsos, unidades e auditoria MAT-001'];
$result = ps_publicar($manifest, '/home/u502500687/.codex-publicacoes/solicitacao-avulsos-20261207-6e31074', $revision);
if ($result['status'] === 'concluida') {
    foreach ($manifest['files'] as $f) if (function_exists('opcache_invalidate')) @opcache_invalidate($manifest['target'] . '/' . $f['path'], true);
    $result['verificacao_integridade'] = count($result['arquivos'] ?? []) === 4 ? 'Quatro arquivos conferidos por MD5 e SHA-256.' : 'falhou';

    try {
        require_once $manifest['target'] . '/inc/nucleo.php';
        require_once $manifest['target'] . '/inc/solicitacoes.php';
        require_once $manifest['target'] . '/inc/modelo.php';
        sol_catalogo_garantir();
        $matches = q_global("SELECT m.obra_id,o.nome AS obra,m.codigo,m.material,m.unidade,m.saldo_inicial FROM materiais m JOIN obras o ON o.id=m.obra_id WHERE UPPER(m.codigo) IN (?,?) ORDER BY m.obra_id LIMIT 100", ['MAT-001','MAT001'])->fetchAll(PDO::FETCH_ASSOC);
        $auditoria = ['data'=>date('c'),'status'=>'concluida','tabela_avulsos'=>'criada ou já existente','materiais'=>[]];
        $normalizar = function($v) { return preg_replace('/[^A-Z0-9]/', '', strtoupper((string)$v)); };
        foreach ($matches as $m) {
            definir_obra_atual((int)$m['obra_id']);
            $ep = estoque_planilha_ler();
            $achado = null;
            foreach (($ep['materiais'] ?? []) as $item) {
                if ($normalizar($item['tag'] ?? '') === $normalizar($m['codigo'])) { $achado = $item; break; }
            }
            $planejado = (float)($achado['planejado'] ?? $m['saldo_inicial'] ?? 0);
            $recebido = (float)($achado['chegou'] ?? 0);
            $auditoria['materiais'][] = ['obra_id'=>(int)$m['obra_id'],'obra'=>$m['obra'],'codigo'=>$m['codigo'],'nome'=>$m['material'],'unidade'=>$m['unidade'],'no_estoque_planilha'=>$achado!==null,'planejado'=>$planejado,'recebido_planilha'=>$recebido,'falta_planilha'=>max(0,$planejado-$recebido),'filtro_antigo_ocultava'=>max(0,$planejado-$recebido)<=0,'cadastro_atual_disponivel'=>count(array_filter(sol_materiais_cadastrados((int)$m['obra_id']),function($x)use($normalizar,$m){return $normalizar($x['codigo'])===$normalizar($m['codigo']);}))>0];
        }
        ps_json($manifest['target'].'/dados_obras/auditoria_mat001_avulsos_20261207.json',$auditoria);
        $result['commit_auditoria'] = $revision;
        $logPath = $manifest['target'].'/dados_obras/registro_commits.txt';
        $logHandle = fopen($logPath,'c+');
        if (!$logHandle || !flock($logHandle,LOCK_EX)) throw new RuntimeException('Registro de auditoria indisponível.');
        try {
            $logText = stream_get_contents($logHandle);
            if (strpos($logText,$revision)===false) {
                fseek($logHandle,0,SEEK_END);
                $line = date('Y-m-d H:i:s').' | '.$revision.' | Solicitações: auditoria MAT-001 com consulta administrativa por obra'."\n";
                if (fwrite($logHandle,$line)!==strlen($line)) throw new RuntimeException('Falha no registro da auditoria.');
                fflush($logHandle);
            }
        } finally { flock($logHandle,LOCK_UN);fclose($logHandle); }
        $result['auditoria_mat001'] = ['status'=>'concluida','registros'=>count($matches),'relatorio'=>'auditoria_mat001_avulsos_20261207.json'];
    } catch (Throwable $e) {
        $result['auditoria_mat001'] = ['status'=>'erro','classe'=>get_class($e),'mensagem'=>'Falha na conferência pós-publicação; consultar diagnóstico do servidor.'];
    }

    ps_json($manifest['target'] . '/dados_obras/' . $manifest['report'], $result);
}
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($result['status'] === 'concluida' && ($result['verificacao_integridade'] ?? '') !== 'falhou' ? 0 : 1);
