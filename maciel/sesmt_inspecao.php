<?php
// SESMT › Inspeção de frentes: leitura e gravação das inspeções e das fotos (evidências).
// As fotos ficam em dados_obras/{obra principal}/sesmt_inspecoes (fora do alcance público) e só saem daqui, para quem tem o SESMT.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/sesmt_inspecao.php';

function insp_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

if (!config()) {
    insp_resp(503, ['erro' => 'Sistema não instalado.']);
}
$u = usuario_atual();
if (!$u) {
    insp_resp(401, ['erro' => 'Faça login novamente.']);
}
$obraId = obra_atual_id();
if (!$obraId || !usuario_pode_obra($u, $obraId)) {
    insp_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
// RDO (gestão e cliente): inspeções do dia e as fotos delas, para quem tem Produção (o RDO) ou o SESMT. Só leitura.
if (($_GET['rdo'] ?? '') === '1') {
    if (!usuario_pode_modulo($u, 'producao') && !sesmt_pode_ver($u)) {
        insp_resp(403, ['erro' => 'Sem acesso ao RDO.']);
    }
    sesmt_garantir_esquema();
    insp_garantir();
    if (($_GET['acao'] ?? '') === 'foto') {
        $f = q_global('SELECT arquivo, inspecao_id FROM sesmt_inspecao_fotos WHERE id = ? AND obra_id = ?', [(int)($_GET['id'] ?? 0), sesmt_obra_id()])->fetch();
        $p = $f && insp_obter($f['inspecao_id']) ? insp_dir() . '/' . basename((string)$f['arquivo']) : '';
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
    try {
        insp_resp(200, ['ok' => true, 'inspecoes' => insp_rdo_dia((string)($_GET['data'] ?? ''))]);
    } catch (InvalidArgumentException $e) {
        insp_resp(422, ['erro' => $e->getMessage()]);
    } catch (Throwable $e) {
        insp_resp(500, ['erro' => 'Falha ao ler as inspeções do dia.']);
    }
}
if (!sesmt_pode_ver($u)) {
    insp_resp(403, ['erro' => 'Seu usuário não tem acesso ao SESMT.']);
}
sesmt_garantir_esquema();
insp_garantir();
$acao = (string)($_GET['acao'] ?? '');
$podeEditar = sesmt_pode_editar($u);

try {
    if ($acao === 'ver') {   // foto
        $f = q_global('SELECT f.arquivo, f.inspecao_id FROM sesmt_inspecao_fotos f WHERE f.id = ? AND f.obra_id = ?', [(int)($_GET['id'] ?? 0), sesmt_obra_id()])->fetch();
        $p = $f && insp_obter($f['inspecao_id']) ? insp_dir() . '/' . basename((string)$f['arquivo']) : '';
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
    if ($acao === 'listar') {
        $ncNovas = $podeEditar ? insp_sincronizar_antigas() : 0;   // inspeções antigas: não conformidades do checklist entram na Qualidade
        insp_resp(200, ['ok' => true, 'inspecoes' => insp_listar(), 'pode_editar' => $podeEditar, 'nc_novas' => $ncNovas]);
    }
    if ($acao === 'abrir') {
        $r = insp_obter((int)($_GET['id'] ?? 0));
        if (!$r) {
            insp_resp(404, ['erro' => 'Inspeção não encontrada.']);
        }
        insp_resp(200, ['ok' => true, 'inspecao' => ['id' => (int)$r['id'], 'codigo' => (string)($r['codigo'] ?? ''), 'data' => $r['data'], 'empresa' => $r['empresa'], 'situacao' => $r['situacao'],
            'dados' => json_decode((string)$r['dados'], true) ?: [], 'criado_por' => $r['criado_por'], 'criado_em' => $r['criado_em'],
            'atualizado_por' => $r['atualizado_por'], 'atualizado_em' => $r['atualizado_em']], 'fotos' => insp_fotos($r['id']),
            'ncs' => insp_ncs_info(json_decode((string)$r['dados'], true) ?: [])]);
    }
    if ($acao === 'apoio') {
        insp_resp(200, ['ok' => true, 'catalogo' => insp_catalogo(), 'nrs' => insp_nrs(), 'escopo' => sesmt_escopo_empresa(), 'obra_id' => $obraId, 'capa' => insp_capa(), 'obra_logo' => insp_obra_logo(), 'responsaveis' => insp_responsaveis(), 'padrao' => insp_padrao(),
            'pode_editar' => $podeEditar, 'pode_catalogo' => $podeEditar && sesmt_escopo_empresa() === '', 'usuario' => (string)($u['nome'] ?? '')] + insp_apoio());
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        insp_resp(405, ['erro' => 'Método não permitido.']);
    }
    conferir_csrf();
    if (!$podeEditar) {
        insp_resp(403, ['erro' => 'Seu usuário só consulta o SESMT.']);
    }
    $quem = (string)($u['nome'] ?? '');
    $agora = sesmt_agora();

    if ($acao === 'colaborador_criar') {
        $c = json_decode((string)file_get_contents('php://input'), true);
        if (!is_array($c)) insp_resp(400, ['erro'=>'Dados inválidos.']);
        if ((int)($c['obra_id'] ?? 0) !== $obraId) insp_resp(409, ['erro'=>'A obra da sessão mudou. Reabra a inspeção na obra correta.']);
        $novo = insp_colaborador_criar($c['nome'] ?? null, $c['empresa'] ?? null, $u);
        insp_resp(200, ['ok'=>true, 'colaborador'=>$novo]);
    }
    if ($acao === 'salvar') {
        $c = json_decode((string)file_get_contents('php://input'), true);
        if (!is_array($c)) {
            insp_resp(400, ['erro' => 'Dados inválidos.']);
        }
        $id = insp_salvar($u, (int)($c['id'] ?? 0), (string)($c['data'] ?? ''), (string)($c['empresa'] ?? ''), (array)($c['dados'] ?? []));
        $r = insp_obter($id);
        $dd = json_decode((string)($r['dados'] ?? ''), true) ?: [];
        insp_resp(200, ['ok' => true, 'id' => $id, 'codigo' => (string)($r['codigo'] ?? ''), 'situacao' => $r['situacao'] ?? '', 'atualizado_em' => $r['atualizado_em'] ?? '',
            'ncs' => insp_ncs_info($dd), 'desvios' => (array)($dd['_desvios'] ?? [])]);
    }
    if ($acao === 'catalogo') {   // itens do checklist (só a gestão, não a empresa terceirizada)
        if (sesmt_escopo_empresa() !== '') {
            insp_resp(403, ['erro' => 'Só a gestão altera os itens do checklist.']);
        }
        $c = json_decode((string)file_get_contents('php://input'), true);
        $cat = insp_catalogo_salvar(!empty($c['padrao']) ? null : (array)($c['catalogo'] ?? []));
        registrar_global('sesmt_inspecao_itens', ['obra' => sesmt_obra_id(), 'padrao' => !empty($c['padrao'])]);
        insp_resp(200, ['ok' => true, 'catalogo' => $cat]);
    }
    if ($acao === 'resp') {   // cadastra (qualquer um que edita) ou tira (só a gestão) um responsável técnico da lista
        $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
        if (!empty($c['remover']) && sesmt_escopo_empresa() !== '') {
            insp_resp(403, ['erro' => 'Só a gestão tira responsáveis da lista.']);
        }
        $tipo = (string)($c['tipo'] ?? '');
        $lista = insp_responsavel_salvar($tipo, (string)($c['nome'] ?? ''), !empty($c['remover']));
        if (empty($c['remover'])) {   // quem acabou de ser cadastrado passa a vir nas inspeções novas
            insp_padrao_gravar([$tipo === 'eng' ? 'resp_eng' : 'resp_sesmt' => (string)($c['nome'] ?? '')]);
        }
        insp_resp(200, ['ok' => true, 'responsaveis' => $lista, 'padrao' => insp_padrao()]);
    }
    if ($acao === 'capa') {
        $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
        insp_resp(200, ['ok' => true, 'capa' => insp_capa_salvar($c)]);
    }
    if ($acao === 'excluir') {
        insp_excluir((int)($_GET['id'] ?? 0));
        registrar_global('sesmt_inspecao_excluir', ['id' => (int)($_GET['id'] ?? 0), 'obra' => sesmt_obra_id()]);
        insp_resp(200, ['ok' => true]);
    }
    if ($acao === 'foto') {   // envio de uma foto (corpo = imagem)
        $insp = insp_obter((int)($_GET['id'] ?? 0));
        if (!$insp) {
            insp_resp(404, ['erro' => 'Salve a inspeção antes de anexar fotos.']);
        }
        $bin = (string)file_get_contents('php://input');
        if ($bin === '' || strlen($bin) > 15 * 1048576) {
            insp_resp(400, ['erro' => 'Foto vazia ou maior que 15 MB.']);
        }
        $info = @getimagesizefromstring($bin);
        if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) {
            insp_resp(400, ['erro' => 'O arquivo não é uma imagem (JPEG, PNG, WebP ou GIF).']);
        }
        if (function_exists('imagecreatefromstring') && ($im = @imagecreatefromstring($bin))) {   // sempre JPEG de até 1800 px
            $w = imagesx($im);
            $h = imagesy($im);
            $k = min(1, 1800 / max($w, $h));
            if ($k < 1 && ($novo = imagescale($im, (int)round($w * $k), (int)round($h * $k)))) {
                imagedestroy($im);
                $im = $novo;
            }
            ob_start();
            imagejpeg($im, null, 85);
            $bin = (string)ob_get_clean();
            imagedestroy($im);
        } elseif ($info[2] !== IMAGETYPE_JPEG) {
            insp_resp(400, ['erro' => 'Envie a foto em JPEG (o servidor não consegue converter outros formatos).']);
        }
        $dir = insp_dir();
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        $arq = bin2hex(random_bytes(10)) . '.jpg';
        if (file_put_contents($dir . '/' . $arq, $bin) === false) {
            insp_resp(500, ['erro' => 'Não consegui gravar a foto no servidor.']);
        }
        $alvo = preg_replace('/[^a-z0-9_:\-]/', '', (string)($_GET['alvo'] ?? 'geral')) ?: 'geral';
        $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($_GET['hora'] ?? '')) ? (string)$_GET['hora'] : null;
        $ordem = (float)q_global('SELECT COALESCE(MAX(ordem), 0) FROM sesmt_inspecao_fotos WHERE inspecao_id = ?', [(int)$insp['id']])->fetchColumn() + 1;
        q_global('INSERT INTO sesmt_inspecao_fotos (obra_id, inspecao_id, arquivo, alvo, legenda, hora, ordem, por, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [sesmt_obra_id(), (int)$insp['id'], $arq, mb_substr($alvo, 0, 80), null, $hora, $ordem, $quem, $agora]);
        $novaFoto = (int)bd()->lastInsertId();
        if (substr($alvo, -2) === '-a') {
            insp_nc_fotos_atualizar((int)$insp['id'], $quem);   // foto "antes" de uma não conformidade já lançada vai também para a Qualidade
        }
        insp_resp(200, ['ok' => true, 'id' => $novaFoto, 'fotos' => insp_fotos($insp['id'])]);
    }
    if ($acao === 'foto_editar' || $acao === 'foto_excluir') {
        $fid = (int)($_GET['foto'] ?? 0);
        $f = q_global('SELECT id, arquivo, inspecao_id FROM sesmt_inspecao_fotos WHERE id = ? AND obra_id = ?', [$fid, sesmt_obra_id()])->fetch();
        if (!$f || !insp_obter($f['inspecao_id'])) {
            insp_resp(404, ['erro' => 'Foto não encontrada.']);
        }
        if ($acao === 'foto_excluir') {
            q_global('DELETE FROM sesmt_inspecao_fotos WHERE id = ?', [$fid]);
            @unlink(insp_dir() . '/' . basename((string)$f['arquivo']));
        } else {
            $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
            $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($c['hora'] ?? '')) ? (string)$c['hora'] : null;
            q_global('UPDATE sesmt_inspecao_fotos SET legenda = ?, hora = ? WHERE id = ?', [insp_txt($c['legenda'] ?? '', 400) ?: null, $hora, $fid]);
        }
        insp_resp(200, ['ok' => true, 'fotos' => insp_fotos($f['inspecao_id'])]);
    }
    insp_resp(400, ['erro' => 'Ação desconhecida.']);
} catch (InvalidArgumentException $e) {
    insp_resp(400, ['erro' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('SESMT inspeção: ' . $e->getMessage());
    insp_resp(500, ['erro' => 'Não foi possível concluir agora. Tente novamente.']);
}
