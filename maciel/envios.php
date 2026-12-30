<?php
// Gestão › Envios: lista dos e-mails enviados pelo sistema e das tarefas/respostas criadas no Redmine, com o detalhe de cada um.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/redmine_conta.php';

function envr_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (!config()) { envr_resp(503, ['erro' => 'Sistema não instalado.']); }
$u = usuario_atual();
if (!$u) { envr_resp(401, ['erro' => 'Faça login novamente.']); }
$obraId = obra_atual_id();
$obra = $obraId ? q_global("SELECT id FROM obras WHERE id = ? AND status = 'ativa'", [$obraId])->fetch() : null;
if (!$obra || !usuario_pode_obra($u, $obraId)) { envr_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']); }
if (!usuario_pode_modulo($u, 'gestao') && !usuario_admin_da_obra($u)) { envr_resp(403, ['erro' => 'Você não tem acesso à área Gestão.']); }
$acao = (string)($_GET['acao'] ?? 'lista');
if (session_status() === PHP_SESSION_ACTIVE) { session_write_close(); }

if ($acao === 'lista') {
    $hoje = (new DateTimeImmutable('today', new DateTimeZone('America/Sao_Paulo')));
    $ini = (string)($_GET['ini'] ?? ''); $fim = (string)($_GET['fim'] ?? '');
    if (!data_valida($fim)) $fim = $hoje->format('Y-m-d');
    if (!data_valida($ini)) $ini = $hoje->modify('-60 days')->format('Y-m-d');
    if ($ini > $fim) envr_resp(422, ['erro' => 'A data inicial é depois da final.']);
    envr_resp(200, ['ini' => $ini, 'fim' => $fim, 'envios' => envreg_listar($u, $obraId, $ini, $fim),
        'restrito' => function_exists('usuario_empresa_restrita') && usuario_empresa_restrita($u) ? 1 : 0]);
}

if ($acao === 'detalhe') {
    $id = (string)($_GET['id'] ?? '');
    $d = envreg_detalhe($u, $obraId, preg_match('/^a-[\w.-]+$/', $id) ? $id : (int)$id);
    if (!$d) envr_resp(404, ['erro' => 'Envio não encontrado.']);
    envr_resp(200, ['envio' => $d]);
}

if ($acao === 'redmine') {   // situação atual e respostas (notas) da tarefa no Redmine, lidas na hora
    $tid = (int)($_GET['tarefa'] ?? 0);
    $deObra = false;
    foreach (envreg_listar($u, $obraId, '2000-01-01', '2100-12-31') as $l) { if ($l['tipo'] === 'redmine' && (int)$l['tarefa'] === $tid) { $deObra = true; break; } }
    if ($tid <= 0 || !$deObra) envr_resp(404, ['erro' => 'Esta tarefa não está no registro de envios desta obra.']);
    $c = rmc_credencial_envio($u, $obraId) ?: rmc_credencial($u);
    if (!$c) {   // só leitura: pode consultar com a conta do sistema as tarefas que o próprio sistema registrou nesta obra
        $ini = rmc_ini();
        if (function_exists('curl_init') && rmc_chave_valida($ini['chave'])) $c = ['chave' => $ini['chave']];
    }
    if (!$c) envr_resp(403, ['erro' => 'Sem conexão com o Redmine para consultar as respostas. Conecte em Configurações › Conexão com o Redmine.']);
    $curl = curl_init(rmc_base() . '/issues/' . $tid . '.json?include=journals,attachments');
    curl_setopt_array($curl, [CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $c['chave'], 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 20]);
    $resp = curl_exec($curl); $st = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE); curl_close($curl);
    $j = json_decode((string)$resp, true);
    if ($st !== 200 || !is_array($j['issue'] ?? null)) envr_resp($st === 404 || $st === 403 ? 404 : 502, ['erro' => $st === 404 || $st === 403 ? 'A conta conectada não enxerga esta tarefa no Redmine.' : 'O Redmine não respondeu agora (HTTP ' . $st . ').']);
    $i = $j['issue'];
    $nm = static fn($k) => (string)($i[$k]['name'] ?? '');
    $br = static function ($t) { try { return $t ? (new DateTimeImmutable((string)$t))->setTimezone(new DateTimeZone('America/Sao_Paulo'))->format('Y-m-d H:i:s') : ''; } catch (Throwable $e) { return (string)$t; } };
    $campo = ['status_id' => 'situação', 'assigned_to_id' => 'responsável', 'done_ratio' => '% concluído', 'due_date' => 'prazo', 'start_date' => 'início', 'priority_id' => 'prioridade',
        'subject' => 'título', 'description' => 'descrição', 'tracker_id' => 'tipo', 'project_id' => 'projeto', 'estimated_hours' => 'horas estimadas'];
    $resps = [];
    foreach ((array)($i['journals'] ?? []) as $jr) {
        $mud = [];
        foreach ((array)($jr['details'] ?? []) as $dt) { $nmc = (string)($dt['name'] ?? $dt['property'] ?? ''); $mud[] = ($dt['property'] ?? '') === 'attachment' ? 'anexo' : ($campo[$nmc] ?? $nmc); }
        $nota = trim((string)($jr['notes'] ?? ''));
        if ($nota === '' && !$mud) continue;
        $resps[] = ['por' => (string)($jr['user']['name'] ?? ''), 'em' => $br($jr['created_on'] ?? ''), 'nota' => mb_substr($nota, 0, 8000), 'mudou' => array_values(array_unique(array_filter($mud)))];
    }
    envr_resp(200, ['tarefa' => ['id' => $tid, 'assunto' => (string)($i['subject'] ?? ''), 'situacao' => $nm('status'), 'atribuido' => $nm('assigned_to'), 'autor' => $nm('author'),
        'projeto' => $nm('project'), 'prioridade' => $nm('priority'), 'prazo' => (string)($i['due_date'] ?? ''), 'atualizada' => $br($i['updated_on'] ?? ''),
        'concluida' => (int)($i['done_ratio'] ?? 0), 'anexos' => array_values(array_map(static fn($a) => (string)($a['filename'] ?? ''), (array)($i['attachments'] ?? []))),
        'respostas' => $resps]]);
}

envr_resp(400, ['erro' => 'Ação inválida.']);
