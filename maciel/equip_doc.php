<?php
// Documentos dos equipamentos (ART, laudos, plano de manutenção, plano de rigging...): envio, exibição e exclusão.
// Os arquivos ficam em dados_obras/{obra}/equipamentos (fora do alcance público, nome aleatório) e só saem daqui, para quem está logado,
// tem acesso à obra e à área Consumo (onde mora o cadastro de equipamentos). Quem é somente leitura vê e baixa, mas não envia nem exclui.
require __DIR__ . '/inc/nucleo.php';

function ed_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

if (!config()) {
    ed_resp(503, ['erro' => 'Sistema não instalado.']);
}
$u = usuario_atual();
if (!$u) {
    ed_resp(401, ['erro' => 'Faça login novamente.']);
}
$obraId = obra_atual_id();
$obra = $obraId ? q_global("SELECT id FROM obras WHERE id = ? AND status = 'ativa'", [$obraId])->fetch() : null;
if (!$obra || !usuario_pode_obra($u, $obraId)) {
    ed_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
if (!usuario_pode_modulo($u, 'consumo')) {
    ed_resp(403, ['erro' => 'Seu usuário não possui acesso à área Consumo (equipamentos).']);
}
$acao = $_GET['acao'] ?? '';
$dir = equip_docs_dir($obraId);
$MIME_INLINE = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png'];

if ($acao === 'ver') {
    $d = q('SELECT arquivo, nome FROM equipamento_docs WHERE id = ?', [(int)($_GET['id'] ?? 0)])->fetch();
    $p = $d ? $dir . '/' . basename((string)$d['arquivo']) : '';
    if (!$d || !is_file($p)) {
        http_response_code(404);
        exit('Documento não encontrado.');
    }
    $ext = strtolower(pathinfo((string)$d['nome'], PATHINFO_EXTENSION));
    $nome = preg_replace('/[^\p{L}\p{N}._\- ()]/u', '_', (string)$d['nome']);
    session_write_close();
    header('X-Content-Type-Options: nosniff');
    if (isset($MIME_INLINE[$ext]) && ($_GET['baixar'] ?? '') !== '1') {
        header('Content-Type: ' . $MIME_INLINE[$ext]);
        header('Content-Disposition: inline; filename="' . $nome . '"');
    } else {
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="' . $nome . '"');
    }
    header('Content-Length: ' . filesize($p));
    header('Cache-Control: private, max-age=3600');
    readfile($p);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    ed_resp(405, ['erro' => 'Método não permitido.']);
}
conferir_csrf();
if (usuario_so_leitura($u, 'consumo')) {
    ed_resp(403, ['erro' => 'Seu usuário é somente leitura.']);
}
if ($acao === 'enviar') {
    $equip = (int)($_GET['equip'] ?? 0);
    if (!$equip || !q('SELECT id FROM equipamentos WHERE id = ?', [$equip])->fetch()) {
        ed_resp(404, ['erro' => 'Equipamento não encontrado. Salve o equipamento antes de anexar documentos.']);
    }
    try {
        $id = equip_doc_gravar($obraId, $equip, $_GET, (string)file_get_contents('php://input'), (string)$u['nome']);
    } catch (InvalidArgumentException $e) {
        ed_resp(400, ['erro' => $e->getMessage()]);
    } catch (RuntimeException $e) {
        ed_resp(500, ['erro' => $e->getMessage()]);
    }
    sistema_gravar('versao', (string)((int)sistema_ler('versao', '0') + 1));
    ed_resp(200, ['ok' => true, 'id' => $id]);
}

if ($acao === 'excluir') {
    $id = (int)($_GET['id'] ?? 0);
    $d = q('SELECT arquivo FROM equipamento_docs WHERE id = ?', [$id])->fetch();
    if (!$d) {
        ed_resp(404, ['erro' => 'Documento não encontrado.']);
    }
    q('DELETE FROM equipamento_docs WHERE id = ?', [$id]);
    @unlink($dir . '/' . basename((string)$d['arquivo']));
    sistema_gravar('versao', (string)((int)sistema_ler('versao', '0') + 1));
    ed_resp(200, ['ok' => true]);
}
ed_resp(400, ['erro' => 'Ação desconhecida.']);
