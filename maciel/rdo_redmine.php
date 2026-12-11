<?php
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/redmine_envio.php';
require_once __DIR__ . '/inc/redmine_conta.php';

function rdo_redmine_responder(int $status, array $dados): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE);
    exit;
}

function rdo_redmine_requisicao(string $url, string $chave, string $tipo = 'application/json', ?string $corpo = null): array
{
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $chave, 'Accept: application/json', 'Content-Type: ' . $tipo, 'Expect:'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        // PDFs com fotos podem exceder os 15 segundos usados para consultas simples.
        CURLOPT_TIMEOUT => $tipo === 'application/octet-stream' ? 90 : 30,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    if ($corpo !== null) {
        curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $corpo]);
    }
    $resposta = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $diagnostico = ['curl_errno'=>curl_errno($curl), 'segundos'=>(float)curl_getinfo($curl, CURLINFO_TOTAL_TIME),
        'bytes_enviados'=>(float)curl_getinfo($curl, CURLINFO_SIZE_UPLOAD)];
    curl_close($curl);
    return [$status, json_decode((string)$resposta, true), $diagnostico];
}

/** Mensagens sem chave, corpo do PDF ou resposta bruta do servidor. */
function rdo_redmine_erro_upload(int $http, array $diagnostico = []): string
{
    $rede = (int)($diagnostico['curl_errno'] ?? 0);
    if ($rede === 28) return 'O tempo de envio do PDF ao Redmine expirou. Nenhuma tarefa foi criada por esta tentativa. Tente novamente. (rede 28)';
    if ($http === 0 || $rede !== 0) return 'Falha de conexão ao transmitir o PDF ao Redmine. Nenhuma tarefa foi criada por esta tentativa. (rede ' . $rede . ')';
    if ($http === 413) return 'O PDF excede o limite de anexos aceito pelo Redmine ou pelo servidor de entrada. Nenhuma tarefa foi criada. (HTTP 413)';
    if ($http === 401) return 'O Redmine recusou a autenticação para anexar o PDF. Confira a conexão da conta. (HTTP 401)';
    if ($http === 403) return 'A conta conectada não tem permissão para anexar o PDF no Redmine. (HTTP 403)';
    if (in_array($http, [429, 502, 503, 504], true)) return 'O Redmine está indisponível ou demorou para receber o PDF. Nenhuma tarefa foi criada por esta tentativa. Tente novamente. (HTTP ' . $http . ')';
    if ($http === 417) return 'O servidor recusou a negociação do upload do PDF. Nenhuma tarefa foi criada. (HTTP 417)';
    return 'O Redmine não confirmou o recebimento do PDF. Nenhuma tarefa foi criada por esta tentativa. (HTTP ' . $http . ')';
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    rdo_redmine_responder(405, ['erro' => 'Método não permitido.']);
}
$usuario = usuario_atual();
if (!$usuario) {
    rdo_redmine_responder(401, ['erro' => 'Faça login novamente.']);
}
conferir_csrf();
$obra = obra_atual_id();
if (!$obra || !usuario_pode_obra($usuario, $obra) || !usuario_admin_da_obra($usuario)
    || !usuario_pode_modulo($usuario, 'producao') || ($usuario['perfil'] ?? '') === 'leitura') {
    rdo_redmine_responder(403, ['erro' => 'Envio disponível para o administrador da obra.']);
}
// Conexão própria (Configurações › Conexão com o Redmine) vale em qualquer obra que a pessoa administra;
// a conta do sistema do arquivo privado (ex.: obrag200) continua presa à obra liberada nele.
$credencial = rmc_credencial($usuario);
$chave = $credencial['chave'] ?? '';
if (!$credencial || ($credencial['origem'] === 'sistema' && ($credencial['obra_id'] <= 0 || $credencial['obra_id'] !== (int)$obra))) {
    rdo_redmine_responder(403, ['erro' => 'Sua conta não está conectada ao Redmine. Conecte em Configurações › Conexão com o Redmine.']);
}
if (!preg_match('/^[a-zA-Z0-9]+$/D', $chave)) {
    rdo_redmine_responder(503, ['erro' => 'A configuração da chave do Redmine é inválida.']);
}
definir_obra_atual($obra);
$base = rmc_base();
$apiRedmine = static function ($rota) use ($base, $chave) {
    [$http, $dados] = rdo_redmine_requisicao($base . $rota, $chave);
    if ($http < 200 || $http >= 300 || !is_array($dados)) throw new RuntimeException($http === 403 || $http === 404 ? 'Projeto ou opções indisponíveis para a conta conectada.' : 'Não foi possível consultar o Redmine. Confira as permissões da conta.', in_array($http, [403,404], true) ? $http : 502);
    return $dados;
};
$jsonConfig = stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') === 0;
$entradaConfig = $jsonConfig ? file_get_contents('php://input', false, null, 0, 65537) : '';
if ($jsonConfig && strlen($entradaConfig) > 65536) rdo_redmine_responder(413, ['erro' => 'A configuração excedeu o tamanho permitido.']);
$dConfig = $jsonConfig ? json_decode($entradaConfig, true) : [];
if (!is_array($dConfig)) rdo_redmine_responder(400, ['erro' => 'Configuração inválida.']);
$acaoConfig = (string)($dConfig['acao'] ?? $_GET['acao'] ?? '');
try {
    $respostaConfig = rme_acao($acaoConfig, $dConfig, $apiRedmine, 'rdo', (int)$usuario['id']);
    if ($respostaConfig !== null) rdo_redmine_responder(200, $respostaConfig);
    if ($acaoConfig === 'responsaveis') {
        $cfg = rme_config_ler('rdo', (int)$usuario['id']);
        $pid = (int)($dConfig['projeto_id'] ?? $cfg['projeto_id'] ?? 0);
        if (!$pid) foreach (rme_projetos($apiRedmine) as $p) if ($p['identificador'] === 'of198-09-montagem') $pid = $p['id'];
        rdo_redmine_responder(200, rme_opcoes($apiRedmine, $pid));
    }
} catch (InvalidArgumentException $e) { rdo_redmine_responder(422, ['erro' => $e->getMessage()]); }
catch (RuntimeException $e) { rdo_redmine_responder(in_array($e->getCode(), [403,404,409,502], true) ? $e->getCode() : 500, ['erro' => $e->getMessage()]); }
catch (Throwable $e) { rdo_redmine_responder(500, ['erro' => 'Falha ao ler ou salvar a configuração do Redmine.']); }
$dia = (string)($_GET['data'] ?? '');
$limitePdf = 15 * 1024 * 1024;
$multipart = stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') === 0;
if ($multipart) {
    $arquivoPdf = $_FILES['pdf'] ?? [];
    $pdf = ($arquivoPdf['error'] ?? null) === UPLOAD_ERR_OK && is_uploaded_file($arquivoPdf['tmp_name'])
        ? file_get_contents($arquivoPdf['tmp_name'], false, null, 0, $limitePdf + 1)
        : false;
} else {
    $pdf = file_get_contents('php://input', false, null, 0, $limitePdf + 1);
}
if (!data_valida($dia) || !is_string($pdf) || strncmp($pdf, '%PDF-', 5) !== 0 || strlen($pdf) > $limitePdf) {
    rdo_redmine_responder(400, ['erro' => 'Informe uma data válida e um PDF de até 15 MB.']);
}

$registro = 'rdo_redmine_' . $dia;
$lock = fopen(sys_get_temp_dir() . '/rdo-redmine-' . hash('sha256', __DIR__ . ':' . $obra . ':' . $dia) . '.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
    rdo_redmine_responder(409, ['erro' => 'Já há um envio em andamento para este RDO.']);
}
$anterior = sistema_ler($registro, '');
if (ctype_digit((string)$anterior)) {
    rdo_redmine_responder(200, ['url' => $base . '/issues/' . $anterior, 'existente' => true]);
}
if ($anterior === 'pendente') {
    rdo_redmine_responder(409, ['erro' => 'O Redmine não confirmou um envio anterior. Confira o projeto antes de reenviar.']);
}
try { $configEnvio = rme_config_envio($apiRedmine, 'rdo', (int)$usuario['id'], $_POST['config_hash'] ?? null); }
catch (Throwable $e) { rdo_redmine_responder(in_array($e->getCode(), [403,404,409,502], true) ? $e->getCode() : 422, ['erro' => $e->getMessage()]); }
$projeto = $configEnvio['projeto_id']; $responsavel = $configEnvio['responsavel']; $prazo = $configEnvio['prazo'];
$camposTarefa = array_intersect_key($configEnvio, array_flip(['tracker_id','status_id','priority_id']));
$hoje = new DateTimeImmutable('today', new DateTimeZone('America/Bahia'));
$camposTarefa['start_date'] = $hoje->format('Y-m-d');
$camposTarefa['due_date'] = $hoje->modify('+' . $prazo . ' days')->format('Y-m-d');
$arquivo = 'RDO-gestao-' . $dia . '.pdf';
[$status, $resposta, $diagnosticoUpload] = array_pad(rdo_redmine_requisicao($base . '/uploads.json?filename=' . rawurlencode($arquivo), $chave, 'application/octet-stream', $pdf), 3, []);
$token = $resposta['upload']['token'] ?? '';
if ($status !== 201 || !$token) {
    error_log('rdo_redmine_upload ' . json_encode(['obra'=>$obra,'data'=>$dia,'http'=>$status,'curl_errno'=>(int)($diagnosticoUpload['curl_errno']??0),'segundos'=>(float)($diagnosticoUpload['segundos']??0),'bytes_pdf'=>strlen($pdf),'bytes_enviados'=>(float)($diagnosticoUpload['bytes_enviados']??0)]));
    rdo_redmine_responder(502, ['erro' => rdo_redmine_erro_upload($status, $diagnosticoUpload)]);
}
$nome = q_global('SELECT nome FROM obras WHERE id = ?', [$obra])->fetchColumn() ?: 'Obra ' . $obra;
$variaveis = ['{data}' => date('d/m/Y', strtotime($dia)), '{obra}' => $nome];
$assunto = rme_texto($configEnvio['assunto'], $variaveis, 255);
$descricao = rme_texto($configEnvio['descricao'], $variaveis, 4000);
$tarefa = ['project_id' => $projeto, 'assigned_to_id' => $responsavel, 'subject' => $assunto,
    'description' => $descricao ?? 'Relatório Diário de Obra para a gestão. Consulte o PDF anexo.',
    'uploads' => [['token' => $token, 'filename' => $arquivo, 'content_type' => 'application/pdf']]];
$tarefa += $camposTarefa;
$corpo = json_encode(['issue' => $tarefa], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
sistema_gravar($registro, 'pendente');
[$status, $resposta] = rdo_redmine_requisicao($base . '/issues.json', $chave, 'application/json', $corpo);
$id = (int)($resposta['issue']['id'] ?? 0);
if ($status !== 201 || !$id) {
    if (in_array($status, [400, 401, 403, 404, 422], true)) {
        sistema_gravar($registro, '');
        rdo_redmine_responder(422, ['erro' => 'O Redmine recusou a criação. Confira as permissões e os campos obrigatórios do projeto.']);
    }
    rdo_redmine_responder(502, ['erro' => 'O Redmine não confirmou a criação. Confira o projeto para evitar duplicidade.']);
}
sistema_gravar($registro, (string)$id);
registrar_global('rdo_redmine_envio', ['obra' => $obra, 'data' => $dia, 'tarefa' => $id, 'usuario' => $usuario['id'], 'projeto' => $projeto]);
rdo_redmine_responder(201, ['url' => $base . '/issues/' . $id]);
