<?php
// Leitura do PDF registrado com nome estável: o código da solicitação.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/solicitacoes.php';

header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
function sol_pdf_responder_erro($status, $mensagem)
{
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'HEAD') echo $mensagem;
    exit;
}
$metodo = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($metodo, ['GET', 'HEAD'], true)) {
    header('Allow: GET, HEAD');
    sol_pdf_responder_erro(405, 'Método não permitido.');
}
if (!config()) sol_pdf_responder_erro(503, 'Sistema não instalado.');
$u = usuario_atual();
if (!$u) sol_pdf_responder_erro(401, 'Faça login novamente.');
$obraId = obra_atual_id();
if (!$obraId || !usuario_pode_obra($u, $obraId) || !usuario_pode_modulo($u, 'suprimentos')) {
    sol_pdf_responder_erro(403, 'Selecione uma obra com acesso a Suprimentos.');
}
definir_obra_atual($obraId);
$id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
if (!$id) sol_pdf_responder_erro(400, 'Solicitação inválida.');
try {
    sol_garantir();
    $revisao = isset($_GET['revisao']) ? filter_var($_GET['revisao'], FILTER_VALIDATE_INT, ['options'=>['min_range'=>1]]) : null;
    if (isset($_GET['revisao']) && !$revisao) sol_pdf_responder_erro(400, 'Revisão inválida.');
    $doc = $revisao ? sol_pdf_versao($obraId, $id, $revisao) : sol_pdf_registrado($obraId, $id);
    $arquivo = preg_replace('/[^A-Za-z0-9_.-]/', '_', ($doc['solicitacao']['codigo'] ?? pathinfo($doc['arquivo'], PATHINFO_FILENAME))) . '.pdf';
    $disposicao = ($_GET['baixar'] ?? '') === '1' ? 'attachment' : 'inline';
    header('Content-Type: application/pdf');
    header('Content-Disposition: ' . $disposicao . '; filename="' . $arquivo . '"; filename*=UTF-8\'\'' . rawurlencode($arquivo));
    header('Content-Length: ' . strlen($doc['pdf']));
    if ($metodo !== 'HEAD') echo $doc['pdf'];
} catch (RuntimeException $e) {
    $status = in_array((int)$e->getCode(), [403, 404, 409], true) ? (int)$e->getCode() : 500;
    sol_pdf_responder_erro($status, $status === 500 ? 'Não foi possível abrir o PDF.' : $e->getMessage());
} catch (Throwable $e) {
    sol_pdf_responder_erro(500, 'Não foi possível abrir o PDF.');
}
