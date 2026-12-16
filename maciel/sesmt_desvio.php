<?php
// SESMT › Desvios e incidentes: fotos do desvio e dados do relatório do desvio de segurança.
// Fotos em dados_obras/{obra principal}/sesmt_desvios, servidas só daqui, para quem tem o SESMT (empresa só as dela).
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/sesmt_modelo.php';
require_once __DIR__ . '/inc/sesmt_desvio.php';

function sdv_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}
function sdv_jpeg($p)
{
    if (!$p || !is_file($p)) {
        http_response_code(404);
        exit('Foto não encontrada.');
    }
    session_write_close();
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . filesize($p));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=86400');
    readfile($p);
    exit;
}

if (!config()) {
    sdv_resp(503, ['erro' => 'Sistema não instalado.']);
}
$u = usuario_atual();
if (!$u) {
    sdv_resp(401, ['erro' => 'Faça login novamente.']);
}
$obraId = obra_atual_id();
if (!$obraId || !usuario_pode_obra($u, $obraId)) {
    sdv_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
if (!sesmt_pode_ver($u)) {
    sdv_resp(403, ['erro' => 'Seu usuário não tem acesso ao SESMT.']);
}
sesmt_garantir_esquema();
sdv_garantir();
$acao = (string)($_GET['acao'] ?? '');
$quem = (string)($u['nome'] ?? $u['login'] ?? '');

try {
    if ($acao === 'ver') {   // foto do próprio desvio
        $f = sdv_foto_obter((int)($_GET['id'] ?? 0));
        sdv_jpeg($f ? sdv_dir() . '/' . basename((string)$f['arquivo']) : '');
    }
    if ($acao === 'ver_insp') {   // foto da inspeção de frentes que gerou o desvio
        $dv = (int)($_GET['desvio'] ?? 0);
        $o = sdv_obter($dv) ? sdv_origem_inspecao($dv) : null;
        $fid = (int)($_GET['id'] ?? 0);
        $ok = $o && in_array($fid, array_column($o['fotos'], 'id'), true);
        $arq = $ok ? q_global('SELECT arquivo FROM sesmt_inspecao_fotos WHERE id = ? AND obra_id = ?', [$fid, sesmt_obra_id()])->fetchColumn() : '';
        sdv_jpeg($arq ? insp_dir() . '/' . basename((string)$arq) : '');
    }
    if ($acao === 'fotos') {
        $id = (int)($_GET['id'] ?? 0);
        if (!sdv_obter($id)) {
            sdv_resp(404, ['erro' => 'Desvio não encontrado.']);
        }
        sdv_resp(200, ['ok' => true, 'fotos' => sdv_fotos($id), 'inspecao' => sdv_origem_inspecao($id), 'pode_editar' => sesmt_pode_editar($u)]);
    }
    if ($acao === 'relatorio') {
        sdv_resp(200, ['ok' => true, 'desvio' => sdv_relatorio_dados((int)($_GET['id'] ?? 0))]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sdv_resp(405, ['erro' => 'Método não permitido.']);
    }
    conferir_csrf();
    if (!sesmt_pode_editar($u)) {
        sdv_resp(403, ['erro' => 'Seu perfil é somente consulta.']);
    }
    if ($acao === 'foto') {   // corpo = imagem
        $id = (int)($_GET['id'] ?? 0);
        $nova = sdv_foto_salvar($id, (string)file_get_contents('php://input'), $_GET, $quem);
        sdv_resp(200, ['ok' => true, 'id' => $nova, 'fotos' => sdv_fotos($id)]);
    }
    if ($acao === 'foto_editar') {
        $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $dv = sdv_foto_editar((int)($_GET['foto'] ?? 0), $c);
        sdv_resp(200, ['ok' => true, 'fotos' => sdv_fotos($dv)]);
    }
    if ($acao === 'foto_excluir') {
        $dv = sdv_foto_excluir((int)($_GET['foto'] ?? 0));
        sdv_resp(200, ['ok' => true, 'fotos' => sdv_fotos($dv)]);
    }
    sdv_resp(400, ['erro' => 'Ação desconhecida.']);
} catch (InvalidArgumentException $e) {
    sdv_resp(400, ['erro' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('SESMT desvio: ' . $e->getMessage());
    sdv_resp(500, ['erro' => 'Não foi possível concluir agora. Tente novamente.']);
}
