<?php
// Remessas em aberto (Ordem de Embarque no Redmine): lista, alertas de tarefa nova, PDF anexado e configuração.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/remessas_oe.php';

function rao_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (!config()) { rao_resp(503, ['erro' => 'Sistema não instalado.']); }
$u = usuario_atual();
if (!$u) { rao_resp(401, ['erro' => 'Faça login novamente.']); }
$obraId = obra_atual_id();
$obra = $obraId ? q_global("SELECT id FROM obras WHERE id = ? AND status = 'ativa'", [$obraId])->fetch() : null;
if (!$obra || !usuario_pode_obra($u, $obraId)) { rao_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']); }
definir_obra_atual($obraId);
$cfg = rao_cfg();
$alvo = in_array((int)$u['id'], rao_alvos($cfg), true);
$sup = usuario_pode_modulo($u, 'suprimentos');
$admin = usuario_admin_da_obra($u);
if (!$sup && !$alvo && !$admin) { rao_resp(403, ['erro' => 'Você não tem acesso a Suprimentos.']); }
$acao = (string)($_GET['acao'] ?? 'dados');

if ($acao === 'pdf') {   // abre o PDF anexado à tarefa (o servidor busca no Redmine com a conta do sistema)
    $tid = (int)($_GET['tarefa'] ?? 0); $aid = (int)($_GET['anexo'] ?? 0);
    $cache = rao_json_ler('rao_cache', []);
    $nome = '';
    foreach ((array)($cache['tarefas'] ?? []) as $t) {
        if ((int)$t['id'] !== $tid) continue;
        foreach ((array)$t['pdfs'] as $p) { if ((int)$p['id'] === $aid) $nome = (string)$p['nome']; }
    }
    if ($nome === '' || ($chave = rao_chave()) === '') { http_response_code(404); exit('PDF não encontrado. Atualize a lista de remessas.'); }
    $curl = curl_init(rmc_base() . '/attachments/download/' . $aid);
    curl_setopt_array($curl, [CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $chave], CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 40, CURLOPT_MAXFILESIZE => 40 * 1048576]);
    $pdf = (string)curl_exec($curl);
    $st = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    if ($st !== 200 || strncmp($pdf, '%PDF', 4) !== 0) { http_response_code(502); exit('O Redmine não entregou o PDF (HTTP ' . $st . '). Tente de novo.'); }
    $seguro = preg_replace('/[^A-Za-z0-9._-]+/', '_', $nome) ?: 'remessa.pdf';
    header('Content-Type: application/pdf');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=300');
    header('Content-Disposition: ' . (!empty($_GET['baixar']) ? 'attachment' : 'inline') . '; filename="' . $seguro . '"');
    header('Content-Length: ' . strlen($pdf));
    echo $pdf;
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    conferir_csrf();
    $c = json_decode((string)file_get_contents('php://input'), true);
    $c = is_array($c) ? $c : [];
    if ($acao === 'lido') {
        rao_marcar_lido($u, array_slice((array)($c['ids'] ?? []), 0, 200));
        rao_resp(200, ['ok' => true]);
    }
    if ($acao === 'config') {
        if (!$admin || ($u['perfil'] ?? '') === 'leitura') rao_resp(403, ['erro' => 'Só o administrador da obra altera esta configuração.']);
        $proj = mb_substr(trim((string)($c['projeto'] ?? '')), 0, 120) ?: RAO_PROJETO_PADRAO;
        $validos = array_column(rao_usuarios_obra(), 'id');
        $usu = array_values(array_intersect(array_map('intval', (array)($c['usuarios'] ?? [])), $validos));
        if ($proj !== $cfg['projeto']) { $cfg['projeto_id'] = 0; unset($cfg['projeto_nome']); }
        $cfg['projeto'] = $proj; $cfg['usuarios'] = $usu;
        rao_json_gravar('rao_cfg', $cfg);
        rao_json_gravar('rao_cache', []);
        registrar_global('remessas_oe_config', ['obra' => $obraId, 'projeto' => $proj, 'usuarios' => $usu]);
        rao_resp(200, ['ok' => true]);
    }
    rao_resp(400, ['erro' => 'Ação desconhecida.']);
}

$cache = rao_sincronizar(!empty($_GET['forcar']));
$r = ['ok' => true, 'projeto' => (string)($cache['projeto'] ?? $cfg['projeto']), 'em' => (string)($cache['em'] ?? ''), 'erro' => (string)($cache['erro'] ?? ''),
    'redmine' => rmc_base(), 'alvo' => $alvo, 'alertas' => rao_alertas($u, $cache, $cfg), 'tarefas' => (array)($cache['tarefas'] ?? [])];
if ($admin && ($u['perfil'] ?? '') !== 'leitura') {
    $r['config'] = ['projeto' => $cfg['projeto'], 'usuarios' => rao_alvos($cfg), 'escolhidos' => $cfg['usuarios'] !== null, 'opcoes' => rao_usuarios_obra()];
}
rao_resp(200, $r);
