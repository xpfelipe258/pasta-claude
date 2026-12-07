<?php
// Suprimentos › Solicitação de material: rascunhos, envio ao Redmine e lista das registradas (JSON por POST).
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/solicitacoes.php';
require_once __DIR__ . '/inc/redmine_envio.php';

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
// RDO da gestão (Produção): lista só o resumo das solicitações enviadas ao Redmine no dia, sem exigir Suprimentos.
if (($_GET['rdo'] ?? '') === '1') {
    if (!usuario_pode_modulo($u, 'producao') && !usuario_pode_modulo($u, 'suprimentos')) {
        sol_resp(403, ['erro' => 'Sem acesso ao RDO.']);
    }
    $e = json_decode((string)file_get_contents('php://input', false, null, 0, 4096), true);
    try {
        sol_garantir();
        sol_resp(200, ['ok' => true, 'solicitacoes' => sol_enviadas_dia($obraId, (string)($e['dia'] ?? ''))]);
    } catch (InvalidArgumentException $x) {
        sol_resp(422, ['erro' => $x->getMessage()]);
    } catch (Throwable $x) {
        sol_resp(500, ['erro' => 'Falha ao ler as solicitações do dia.']);
    }
}
// Modelo 3D (Produção): peças já solicitadas, para pintar de amarelo com o código da solicitação. Só leitura.
if (($_GET['m3d'] ?? '') === '1') {
    if (!usuario_pode_modulo($u, 'producao') && !usuario_pode_modulo($u, 'suprimentos')) {
        sol_resp(403, ['erro' => 'Sem acesso ao Modelo 3D.']);
    }
    try {
        sol_garantir();
        sol_resp(200, ['ok' => true, 'solicitacoes' => sol_pecas_3d($obraId)]);
    } catch (Throwable $x) {
        sol_resp(500, ['erro' => 'Falha ao ler as peças solicitadas.']);
    }
}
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
if (in_array($acao, ['reenvio_destino', 'conferir_reenvio', 'avulso_salvar', 'salvar', 'criar', 'email', 'excluir', 'mapa', 'mapa_excluir', 'enviar', 'cancelar', 'reabrir', 'redmine_projetos', 'redmine_opcoes', 'redmine_config', 'redmine_config_salvar'], true) && !$podeEditar) {
    sol_resp(403, ['erro' => 'Seu usuário tem acesso somente para consulta.']);
}
if (in_array($acao, ['reenvio_destino', 'conferir_reenvio', 'enviar', 'redmine_projetos', 'redmine_opcoes', 'redmine_config', 'redmine_config_salvar'], true) && !$redmine) {
    sol_resp(403, ['erro' => 'Sua conta não está conectada ao Redmine e a conta do sistema não está liberada para esta obra. Conecte em Configurações › Conexão com o Redmine.']);
}

try {
    sol_garantir();
    if ($acao === 'listar') {
        sol_resp(200, ['ok' => true, 'solicitacoes' => sol_listar($obraId), 'pode_editar' => $podeEditar, 'pode_enviar' => $podeEditar && $redmine, 'itens_avulsos' => sol_catalogo_listar($obraId), 'materiais_cadastro' => sol_materiais_cadastrados($obraId)]);
    }
    if ($acao === 'avulso_salvar') {
        sol_resp(200, ['ok' => true, 'item' => sol_catalogo_salvar($obraId, $u, $d), 'itens_avulsos' => sol_catalogo_listar($obraId)]);
    }
    if ($acao === 'reenvio_destino') sol_resp(200, ['ok'=>true,'tarefa'=>sol_reenvio_destino($obraId,(int)($d['id']??0))]);
    if ($acao === 'conferir_reenvio') sol_resp(200, ['ok'=>true,'solicitacao'=>sol_conferir_reenvio($obraId,$u,(int)($d['id']??0))]);
    if ($acao === 'historico') sol_resp(200, ['ok'=>true,'versoes'=>sol_historico($obraId,(int)($d['id']??0))]);

    if ($acao === 'documento') {
        sol_resp(200, ['ok' => true, 'documento' => sol_documento($obraId, $u, (int)($d['id'] ?? 0))]);
    }
    if ($acao === 'pdf' || $acao === 'pdf_info') {
        $doc = sol_pdf_registrado($obraId, (int)($d['id'] ?? 0));
        $resposta = ['ok' => true, 'arquivo' => $doc['arquivo']];
        if ($acao === 'pdf') $resposta['pdf'] = base64_encode($doc['pdf']);
        sol_resp(200, $resposta);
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
    if ($acao === 'mapa') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_mapa_adicionar($obraId, $u, $d)]);
    }
    if ($acao === 'mapa_excluir') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_mapa_excluir($obraId, $u, $d)]);
    }
    if ($acao === 'reabrir') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_reabrir($obraId, $u, (int)($d['id'] ?? 0))]);
    }
    if ($acao === 'excluir') {
        sol_excluir($obraId, (int)($d['id'] ?? 0));
        sol_resp(200, ['ok' => true]);
    }
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();   // as chamadas ao Redmine não seguram a sessão
    }
    if (strpos($acao, 'redmine_') === 0) {
        $config = rme_acao(substr($acao, 8), $d, 'sol_redmine', 'solicitacao', (int)$u['id']);
        if ($config !== null) sol_resp(200, $config);
    }
    if ($acao === 'email') {
        sol_resp(200, ['ok' => true, 'envio' => sol_email($obraId, $u, $d)]);
    }
    if ($acao === 'enviar') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_enviar($obraId, $u, $d)]);
    }
    if ($acao === 'cancelar') {
        sol_resp(200, ['ok' => true, 'solicitacao' => sol_cancelar($obraId, $u, $d)]);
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
