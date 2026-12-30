<?php
// Envio de qualquer relatório (visualização padrão → "Enviar ao Redmine") como tarefa no Redmine, com o PDF em anexo.
// Usa a conexão do próprio usuário (Configurações › Conexão com o Redmine) ou a conta do sistema na obra liberada para ela.
// O destino (projeto, tipo, situação, prioridade, responsável, prazo, título e descrição) é salvo por usuário, separado do RDO e das solicitações.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/redmine_envio.php';
require_once __DIR__ . '/inc/redmine_conta.php';

function relrm_resp(int $status, array $dados): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function relrm_req(string $url, string $chave, string $tipo = 'application/json', ?string $corpo = null): array
{
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $chave, 'Content-Type: ' . $tipo, 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 30,
    ]);
    if ($corpo !== null) {
        curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $corpo]);
    }
    $resposta = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    return [$status, json_decode((string)$resposta, true)];
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    relrm_resp(405, ['erro' => 'Método não permitido.']);
}
$usuario = usuario_atual();
if (!$usuario) {
    relrm_resp(401, ['erro' => 'Faça login novamente.']);
}
conferir_csrf();
$obra = obra_atual_id();
if (!$obra || !usuario_pode_obra($usuario, $obra)) {
    relrm_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obra);
$multipart = stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') === 0;
if ($multipart) {
    $d = $_POST;
} else {
    $entrada = file_get_contents('php://input', false, null, 0, 65537);
    if (strlen((string)$entrada) > 65536) relrm_resp(413, ['erro' => 'Pedido grande demais.']);
    $d = json_decode((string)$entrada, true);
}
if (!is_array($d)) relrm_resp(400, ['erro' => 'Pedido inválido.']);
$acao = (string)($d['acao'] ?? '');
$modulo = (string)($d['modulo'] ?? 'relatorio');
if ($modulo !== 'relatorio' && (strpos($modulo, 'rel_') !== 0 || !in_array($modulo, RME_MODULOS, true))) {
    relrm_resp(400, ['erro' => 'Tela de envio inválida.']);
}

$credencial = rmc_credencial_envio($usuario, $obra);   // conexão própria ou, para quem edita, a conta do sistema da obra
$conectado = (bool)$credencial;
$leitura = ($usuario['perfil'] ?? '') === 'leitura';
if ($acao === 'estado') {
    relrm_resp(200, ['ok' => true, 'conectado' => (bool)$conectado && !$leitura, 'leitura' => $leitura]);
}
if ($leitura) {
    relrm_resp(403, ['erro' => 'Seu usuário tem acesso somente para consulta e não envia relatórios ao Redmine.']);
}
if (!$conectado) {
    relrm_resp(403, ['erro' => 'Sua conta não está conectada ao Redmine. Conecte em Configurações › Conexão com o Redmine (chave de acesso da API).']);
}
$chave = (string)$credencial['chave'];
if (!preg_match('/^[a-zA-Z0-9]+$/D', $chave)) {
    relrm_resp(503, ['erro' => 'A configuração da chave do Redmine é inválida.']);
}
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();   // as chamadas ao Redmine não seguram a sessão
}
$base = rmc_base();
$api = static function ($rota) use ($base, $chave) {
    [$http, $dados] = relrm_req($base . $rota, $chave);
    if ($http < 200 || $http >= 300 || !is_array($dados)) {
        throw new RuntimeException($http === 403 || $http === 404 ? 'Projeto ou opções indisponíveis para a conta conectada.' : 'Não foi possível consultar o Redmine. Confira as permissões da conta.', in_array($http, [403, 404], true) ? $http : 502);
    }
    return $dados;
};
$uid = (int)$usuario['id'];
try {
    $r = rme_acao($acao, $d, $api, $modulo, $uid);
    if ($r !== null) relrm_resp(200, $r);
} catch (InvalidArgumentException $e) { relrm_resp(422, ['erro' => $e->getMessage()]); }
catch (RuntimeException $e) { relrm_resp(in_array($e->getCode(), [403, 404, 409, 502], true) ? $e->getCode() : 500, ['erro' => $e->getMessage()]); }
catch (Throwable $e) { relrm_resp(500, ['erro' => 'Falha ao ler ou salvar a configuração do Redmine.']); }

if ($acao !== 'enviar' || !$multipart) {
    relrm_resp(400, ['erro' => 'Ação inválida.']);
}
$limite = 15 * 1024 * 1024;
$arq = $_FILES['pdf'] ?? [];
$pdf = ($arq['error'] ?? null) === UPLOAD_ERR_OK && is_uploaded_file($arq['tmp_name']) ? file_get_contents($arq['tmp_name'], false, null, 0, $limite + 1) : false;
if (!is_string($pdf) || strlen($pdf) < 100 || strlen($pdf) > $limite || strncmp($pdf, '%PDF-', 5) !== 0 || strpos(substr($pdf, -2048), '%%EOF') === false) {
    relrm_resp(400, ['erro' => 'Envie o PDF completo do relatório (até 15 MB). Gere de novo e tente outra vez.']);
}
$limpo = static fn($v, $max) => mb_substr(trim(preg_replace('/\s+/u', ' ', strip_tags((string)$v))), 0, $max);
$titulo = $limpo($d['titulo'] ?? '', 200) ?: 'Relatório';
$tela = $limpo($d['aba'] ?? '', 120);
$obs = mb_substr(trim(strip_tags((string)($d['obs'] ?? ''))), 0, 2000);
$arquivo = preg_replace('/[^A-Za-z0-9_.-]+/', '_', (string)($d['arquivo'] ?? '')) ?: 'relatorio';
$arquivo = preg_replace('/\.(html?|pdf|png)$/i', '', $arquivo);
$arquivo = substr($arquivo, 0, 120) . '.pdf';

try {
    $avulso = json_decode((string)($d['destino'] ?? ''), true);   // "definir o envio agora": destino só deste envio, conferido de novo aqui
    $cfg = is_array($avulso) && empty($d['config_hash']) ? rme_destino_validar($api, $avulso) : rme_config_envio($api, $modulo, $uid, $d['config_hash'] ?? null);
} catch (Throwable $e) {
    relrm_resp(in_array($e->getCode(), [403, 404, 409, 502], true) ? $e->getCode() : 422, ['erro' => $e->getMessage()]);
}
// Clique repetido ou nova tentativa da rede (mesmo relatório, destino e observação em até 2 minutos) não cria duas tarefas.
$chaveUlt = 'relatorio_redmine_ult_' . $modulo . '_' . $uid;
$assinatura = hash('sha256', $titulo . '|' . $cfg['projeto_id'] . '|' . $obs);
$ult = json_decode((string)sistema_ler($chaveUlt, ''), true);
if (is_array($ult) && hash_equals((string)($ult['hash'] ?? ''), $assinatura) && time() - (int)($ult['t'] ?? 0) < 120) {
    if (!empty($ult['id'])) relrm_resp(200, ['ok' => true, 'id' => (int)$ult['id'], 'url' => $base . '/issues/' . (int)$ult['id'], 'existente' => true]);
    relrm_resp(409, ['erro' => 'Este relatório já está sendo enviado. Aguarde 2 minutos e confira o projeto antes de reenviar.']);
}
sistema_gravar($chaveUlt, json_encode(['hash' => $assinatura, 't' => time(), 'id' => 0]));

$fuso = new DateTimeZone('America/Sao_Paulo');
$hoje = new DateTimeImmutable('today', $fuso);
$agora = new DateTimeImmutable('now', $fuso);
$nomeObra = (string)(q_global('SELECT nome FROM obras WHERE id = ?', [$obra])->fetchColumn() ?: 'Obra ' . $obra);
$vars = ['{titulo}' => $titulo, '{obra}' => $nomeObra, '{data}' => $hoje->format('d/m/Y')];
$quem = (string)($usuario['nome'] ?? $usuario['login'] ?? '');
$desc = rme_texto($cfg['descricao'], $vars, 4000) . "\n\nRelatório: " . $titulo . ($tela !== '' ? "\nTela do sistema: " . $tela : '')
    . "\nGerado por " . $quem . ' em ' . $agora->format('d/m/Y H:i') . ' (horário de Brasília).' . ($obs !== '' ? "\n\nObservação: " . $obs : '');
[$st, $resp] = relrm_req($base . '/uploads.json?filename=' . rawurlencode($arquivo), $chave, 'application/octet-stream', $pdf);
$token = $resp['upload']['token'] ?? '';
if ($st !== 201 || !is_string($token) || $token === '') {
    sistema_gravar($chaveUlt, '');
    if (function_exists('envreg_redmine')) envreg_redmine('Relatório · ' . ($tela !== '' ? $tela : $modulo), false, ['subject' => rme_texto($cfg['assunto'], $vars, 255), 'description' => $desc], [], 'O Redmine não aceitou o PDF. Nenhuma tarefa foi criada.');
    relrm_resp(502, ['erro' => 'O Redmine não aceitou o PDF. Nenhuma tarefa foi criada.']);
}
$issue = ['project_id' => $cfg['projeto_id'], 'subject' => rme_texto($cfg['assunto'], $vars, 255), 'description' => $desc,
    'tracker_id' => $cfg['tracker_id'], 'status_id' => $cfg['status_id'], 'priority_id' => $cfg['priority_id'], 'assigned_to_id' => $cfg['responsavel'],
    'start_date' => $hoje->format('Y-m-d'), 'due_date' => $hoje->modify('+' . (int)$cfg['prazo'] . ' days')->format('Y-m-d'),
    'uploads' => [['token' => $token, 'filename' => $arquivo, 'content_type' => 'application/pdf', 'description' => $titulo]]];
[$st, $resp] = relrm_req($base . '/issues.json', $chave, 'application/json', json_encode(['issue' => $issue], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
$id = (int)($resp['issue']['id'] ?? 0);
if ($st !== 201 || !$id) {
    if (function_exists('envreg_redmine')) envreg_redmine('Relatório · ' . ($tela !== '' ? $tela : $modulo), false, $issue, [], 'O Redmine recusou ou não confirmou a tarefa (HTTP ' . $st . ').', ['titulo' => $issue['subject'], 'projeto' => (string)($cfg['projeto_caminho'] ?? $cfg['projeto_nome'] ?? ''), 'atribuido' => (string)($cfg['responsavel_nome'] ?? '')]);
    if (in_array($st, [400, 401, 403, 404, 422], true)) {
        sistema_gravar($chaveUlt, '');
        $erros = array_values(array_filter((array)($resp['errors'] ?? []), 'is_string'));
        relrm_resp(422, ['erro' => 'O Redmine recusou a tarefa' . ($erros ? ': ' . mb_substr(implode(' · ', array_slice($erros, 0, 6)), 0, 500) : '. Confira as permissões e os campos obrigatórios do projeto.')]);
    }
    relrm_resp(502, ['erro' => 'O Redmine não confirmou a criação da tarefa. Confira o projeto antes de reenviar, para não duplicar.']);
}
sistema_gravar($chaveUlt, json_encode(['hash' => $assinatura, 't' => time(), 'id' => $id]));
if (function_exists('envreg_redmine')) envreg_redmine('Relatório · ' . ($tela !== '' ? $tela : $modulo), true, $issue, is_array($resp['issue'] ?? null) ? $resp['issue'] : ['id' => $id], '', ['projeto' => (string)($cfg['projeto_caminho'] ?? $cfg['projeto_nome'] ?? ''), 'atribuido' => (string)($cfg['responsavel_nome'] ?? '')]);
if (function_exists('registrar_global')) registrar_global('relatorio_redmine', ['obra' => (int)$obra, 'tarefa' => $id, 'titulo' => $titulo, 'tela' => $modulo]);
relrm_resp(201, ['ok' => true, 'id' => $id, 'url' => $base . '/issues/' . $id, 'projeto' => (string)($cfg['projeto_caminho'] ?? $cfg['projeto_nome'] ?? '')]);
