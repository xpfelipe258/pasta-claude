<?php
// SESMT › Ocorrências › Equipamentos: lista com documentos, checklist mensal de inspeção e fotos.
// O cadastro dos equipamentos continua em Consumo › Equipamentos; os documentos (ART, laudo, planos…) podem ser anexados aqui ou lá.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/sesmt_modelo.php';
require_once __DIR__ . '/inc/sesmt_inspecao.php';
require_once __DIR__ . '/inc/sesmt_equip.php';

function seq_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

if (!config()) {
    seq_resp(503, ['erro' => 'Sistema não instalado.']);
}
$u = usuario_atual();
if (!$u) {
    seq_resp(401, ['erro' => 'Faça login novamente.']);
}
$obraId = obra_atual_id();
if (!$obraId || !usuario_pode_obra($u, $obraId)) {
    seq_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
if (!sesmt_pode_ver($u)) {
    seq_resp(403, ['erro' => 'Seu usuário não tem acesso ao SESMT.']);
}
sesmt_garantir_esquema();
seq_garantir();
$acao = (string)($_GET['acao'] ?? '');
$podeEditar = sesmt_pode_editar($u);
$quem = (string)($u['nome'] ?? $u['login'] ?? '');

try {
    if ($acao === 'doc') {   // documento do equipamento (ART, laudo, plano…), igual a Consumo › Equipamentos, mas para quem tem o SESMT
        $d = q_global('SELECT d.arquivo, d.nome, d.equip_id FROM equipamento_docs d WHERE d.id = ? AND d.obra_id = ?', [(int)($_GET['id'] ?? 0), sesmt_obra_id()])->fetch();
        $p = $d && seq_equip($d['equip_id']) ? equip_docs_dir(sesmt_obra_id()) . '/' . basename((string)$d['arquivo']) : '';
        if (!$p || !is_file($p)) {
            http_response_code(404);
            exit('Documento não encontrado.');
        }
        $ext = strtolower(pathinfo((string)$d['nome'], PATHINFO_EXTENSION));
        $mime = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png'];
        $nome = preg_replace('/[^\p{L}\p{N}._\- ()]/u', '_', (string)$d['nome']);
        session_write_close();
        header('X-Content-Type-Options: nosniff');
        if (isset($mime[$ext]) && ($_GET['baixar'] ?? '') !== '1') {
            header('Content-Type: ' . $mime[$ext]);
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
    if ($acao === 'ver') {   // foto do checklist
        $f = seq_foto_obter((int)($_GET['id'] ?? 0));
        $p = $f ? seq_dir() . '/' . basename((string)$f['arquivo']) : '';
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
    if ($acao === 'lista') {
        $comp = preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string)($_GET['comp'] ?? '')) ? (string)$_GET['comp'] : substr(sesmt_hoje(), 0, 7);
        $resp = insp_responsaveis();
        seq_resp(200, ['ok' => true, 'competencia' => $comp, 'equipamentos' => seq_lista($comp), 'catalogo' => seq_catalogo(), 'pode_editar' => $podeEditar,
            'inspetores' => $resp['sesmt'], 'tipos_doc' => ['ART', 'LAUDO', 'PLANO DE MANUTENÇÃO', 'PLANO DE RIGGING', 'CERTIFICADO / CALIBRAÇÃO', 'INSPEÇÃO / CHECKLIST', 'DOCUMENTO DO EQUIPAMENTO'], 'inspetor_padrao' => insp_padrao()['resp_sesmt'], 'hoje' => sesmt_hoje(), 'empresa' => sesmt_escopo_empresa()]);
    }
    if ($acao === 'abrir') {
        $c = seq_checklist_obter((int)($_GET['id'] ?? 0));
        if (!$c) {
            seq_resp(404, ['erro' => 'Checklist não encontrado.']);
        }
        seq_resp(200, ['ok' => true, 'checklist' => seq_checklist_publico($c)]);
    }
    if ($acao === 'mes') {   // todos os checklists de uma competência (relatório do mês)
        $comp = preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string)($_GET['comp'] ?? '')) ? (string)$_GET['comp'] : substr(sesmt_hoje(), 0, 7);
        $out = [];
        foreach (q_global('SELECT * FROM sesmt_equip_checklists WHERE obra_id = ? AND competencia = ? ORDER BY equipamento', [sesmt_obra_id(), $comp])->fetchAll() as $c) {
            if (seq_equip($c['equip_id'])) {
                $out[] = seq_checklist_publico($c);
            }
        }
        seq_resp(200, ['ok' => true, 'checklists' => $out]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        seq_resp(405, ['erro' => 'Método não permitido.']);
    }
    conferir_csrf();
    if (!$podeEditar) {
        seq_resp(403, ['erro' => 'Seu perfil é somente consulta.']);
    }
    if ($acao === 'doc_enviar') {   // documento do equipamento (corpo = arquivo); vale para Consumo também (mesma tabela e pasta da obra principal)
        $e = seq_equip((int)($_GET['equip'] ?? 0));
        if (!$e) {
            seq_resp(404, ['erro' => 'Equipamento não encontrado.']);
        }
        try {
            $id = equip_doc_gravar(sesmt_obra_id(), (int)$e['id'], $_GET, (string)file_get_contents('php://input'), $quem);
        } catch (RuntimeException $x) {
            seq_resp(500, ['erro' => $x->getMessage()]);
        }
        qualidade_versao_subir();
        seq_resp(200, ['ok' => true, 'id' => $id]);
    }
    if ($acao === 'doc_excluir') {
        $d = q_global('SELECT id, arquivo, equip_id FROM equipamento_docs WHERE id = ? AND obra_id = ?', [(int)($_GET['id'] ?? 0), sesmt_obra_id()])->fetch();
        if (!$d || !seq_equip($d['equip_id'])) {
            seq_resp(404, ['erro' => 'Documento não encontrado.']);
        }
        q_global('DELETE FROM equipamento_docs WHERE id = ?', [(int)$d['id']]);
        @unlink(equip_docs_dir(sesmt_obra_id()) . '/' . basename((string)$d['arquivo']));
        qualidade_versao_subir();
        seq_resp(200, ['ok' => true]);
    }
    if ($acao === 'salvar') {
        $in = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $id = seq_checklist_salvar($u, $in);
        seq_resp(200, ['ok' => true, 'checklist' => seq_checklist_publico(seq_checklist_obter($id))]);
    }
    if ($acao === 'excluir') {
        seq_checklist_excluir((int)($_GET['id'] ?? 0));
        seq_resp(200, ['ok' => true]);
    }
    if ($acao === 'foto') {   // corpo = imagem
        $ck = (int)($_GET['id'] ?? 0);
        seq_foto_salvar($ck, (string)file_get_contents('php://input'), $_GET, $quem);
        seq_resp(200, ['ok' => true, 'fotos' => seq_fotos($ck)]);
    }
    if ($acao === 'foto_editar' || $acao === 'foto_excluir') {
        $f = seq_foto_obter((int)($_GET['foto'] ?? 0));
        if (!$f) {
            seq_resp(404, ['erro' => 'Foto não encontrada.']);
        }
        if ($acao === 'foto_excluir') {
            q_global('DELETE FROM sesmt_equip_fotos WHERE id = ?', [(int)$f['id']]);
            @unlink(seq_dir() . '/' . basename((string)$f['arquivo']));
        } else {
            $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
            $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($c['hora'] ?? '')) ? (string)$c['hora'] : null;
            q_global('UPDATE sesmt_equip_fotos SET legenda = ?, hora = ? WHERE id = ?', [mb_substr(trim((string)($c['legenda'] ?? '')), 0, 400) ?: null, $hora, (int)$f['id']]);
        }
        seq_resp(200, ['ok' => true, 'fotos' => seq_fotos($f['checklist_id'])]);
    }
    seq_resp(400, ['erro' => 'Ação desconhecida.']);
} catch (InvalidArgumentException $e) {
    seq_resp(400, ['erro' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('SESMT equipamentos: ' . $e->getMessage());
    seq_resp(500, ['erro' => 'Não foi possível concluir agora. Tente novamente.']);
}
