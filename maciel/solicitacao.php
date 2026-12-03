<?php
// Suprimentos › Solicitação de material: rascunhos, envio ao Redmine e lista das registradas (JSON por POST).
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/solicitacoes.php';

function sol_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    sol_resp(405, ['erro' => 'Método não permitido.']);
}
if (!config()) {
    sol_resp(503, ['erro' => 'Sistema não instalado.']);
}
$u = usuario_atual();
if (!$u) {
    sol_resp(401, ['erro' => 'Faça login novamente.']);
}
conferir_csrf();
$obraId = obra_atual_id();
if (!$obraId || !usuario_pode_obra($u, $obraId)) {
    sol_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
if (!usuario_pode_modulo($u, 'suprimentos')) {
    sol_resp(403, ['erro' => 'Seu usuário não tem acesso a Suprimentos.']);
}
$multipart = stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') === 0;
if ($multipart) {
    $d = $_POST;
} else {
    $entrada = file_get_contents('php://input', false, null, 0, 2097153);
    $d = is_string($entrada) && strlen($entrada) <= 2097152 ? json_decode($entrada, true) : null;
}
if (!is_array($d)) { sol_resp(400, ['erro' => 'Pedido inválido.']); }
$acao = (string)($d['acao'] ?? '');
$podeEditar = !usuario_so_leitura($u, 'suprimentos');
$redmine = sol_redmine_vinculado($u);
if (in_array($acao, ['salvar', 'criar', 'email', 'excluir', 'enviar', 'redmine_projetos', 'redmine_opcoes'], true) && !$podeEditar) {
    sol_resp(403, ['erro' => 'Seu usuário tem acesso somente para consulta.']);
}
if (in_array($acao, ['enviar', 'redmine_projetos', 'redmine_opcoes'], true) && !$redmine) {
    sol_resp(403, ['erro' => 'Só a conta do sistema conectada ao Redmine envia a solicitação. Salve o rascunho e peça a ela para enviar.']);
}

try {
    sol_garantir();
    if ($acao === 'listar') {
        sol_resp(200, ['ok' => true, 'solicitacoes' => sol_listar($obraId), 'pode_editar' => $podeEditar, 'pode_enviar' => $podeEditar && $redmine]);
    }
    if ($acao === 'documento') {
        sol_resp(200, ['ok' => true, 'documento' => sol_documento($obraId, $u, (int)($d['id'] ?? 0))]);
    }
    if ($acao === 'pdf') {
        $doc = sol_pdf_registrado($obraId, (int)($d['id'] ?? 0));
        sol_resp(200, ['ok' => true, 'pdf' => base64_encode($doc['pdf']), 'arquivo' => $doc['arquivo']]);
    }
    if ($acao === 'criar') {
        $arquivo = $_FILES['pdf'] ?? [];
        $pdf = $multipart && ($arquivo['error'] ?? null) === UPLOAD_ERR_OK && is_uploaded_file($arquivo['tmp_name'])
            ? file_get_contents($arquivo['tmp_name'], false, null, 0, SOL_PDF_MAX + 1) : null;
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_criar($obraId, $u, $d, $pdf)]);
    }
    if ($acao === 'salvar') {
        $s = sol_salvar($obraId, $u, $d);
        sol_resp(200, ['ok' => true, 'solicitacao' => $s]);
    }
    if ($acao === 'excluir') {
        sol_excluir($obraId, (int)($d['id'] ?? 0));
        sol_resp(200, ['ok' => true]);
    }
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();   // as chamadas ao Redmine não seguram a sessão
    }
    if ($acao === 'redmine_projetos') {
        $r = sol_redmine('/projects.json?limit=100');
        $p = array_map(static function ($x) {
            return ['id' => (int)$x['id'], 'nome' => (string)($x['name'] ?? ''), 'pai' => (string)($x['parent']['name'] ?? '')];
        }, (array)($r['projects'] ?? []));
        sol_resp(200, ['ok' => true, 'projetos' => $p]);
    }
    if ($acao === 'redmine_opcoes') {
        $pid = filter_var($d['projeto_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if (!$pid) {
            sol_resp(422, ['erro' => 'Escolha o projeto.']);
        }
        $proj = sol_redmine('/projects/' . $pid . '.json?include=trackers')['project'] ?? [];
        $pri = sol_redmine('/enumerations/issue_priorities.json')['issue_priorities'] ?? [];
        $resp = [];
        try {
            foreach ((array)(sol_redmine('/projects/' . $pid . '/memberships.json?limit=100')['memberships'] ?? []) as $m) {
                $x = $m['user'] ?? null;
                if (is_array($x) && !empty($x['id'])) {
                    $resp[(int)$x['id']] = ['id' => (int)$x['id'], 'nome' => (string)($x['name'] ?? '')];
                }
            }
        } catch (Throwable $e) {
            // sem permissão para ver os membros: envia sem responsável
        }
        sol_resp(200, ['ok' => true, 'tipos' => array_map(static fn($t) => ['id' => (int)$t['id'], 'nome' => (string)$t['name']], (array)($proj['trackers'] ?? [])),
            'prioridades' => array_values(array_map(static fn($t) => ['id' => (int)$t['id'], 'nome' => (string)$t['name'], 'padrao' => !empty($t['is_default'])],
                array_filter((array)$pri, static fn($t) => $t['active'] ?? true))),
            'responsaveis' => array_values($resp)]);
    }
    if ($acao === 'email') {
        sol_resp(200, ['ok' => true, 'envio' => sol_email($obraId, $u, $d)]);
    }
    if ($acao === 'enviar') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_enviar($obraId, $u, $d)]);
    }
    sol_resp(400, ['erro' => 'Ação inválida.']);
} catch (InvalidArgumentException $e) {
    sol_resp(422, ['erro' => $e->getMessage()]);
} catch (RuntimeException $e) {
    $c = (int)$e->getCode();
    sol_resp(in_array($c, [403, 404, 409, 422, 502], true) ? $c : 500, ['erro' => $e->getMessage()]);
} catch (Throwable $e) {
    sol_resp(500, ['erro' => 'Falha ao gravar a solicitação.']);
}
