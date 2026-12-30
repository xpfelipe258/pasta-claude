<?php
declare(strict_types=1);
/*
 * Formulário de contato do site da MTEC (raiz de mtecengenharia.net).
 * Envia para a caixa da gestão pela mesma caixa de envio do sistema (SMTP do
 * Painel administrativo) e guarda uma cópia em dados_obras/_contato_site.jsonl
 * (pasta fechada pelo .htaccess). Só aceita POST.
 */
const CT_DESTINO = 'gestao@mtecengenharia.net';
const CT_POR_IP_HORA = 5;
const CT_POR_DIA = 60;

$json = stripos($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json') !== false;
function ct_fim(bool $ok, string $msg, array $campos = []): void
{
    global $json;
    if ($json) {
        http_response_code($ok ? 200 : 400);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $ok, 'mensagem' => $msg, 'campos' => $campos], JSON_UNESCAPED_UNICODE);
    } else {
        header('Location: /?contato=' . ($ok ? 'ok' : 'erro') . '&msg=' . rawurlencode($msg) . '#contato', true, 303);
    }
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') { header('Location: /#contato', true, 303); exit; }

$p = fn(string $k, int $max) => mb_substr(trim(str_replace("\0", '', (string)($_POST[$k] ?? ''))), 0, $max);
$nome = $p('nome', 100); $empresa = $p('empresa', 120); $email = mb_strtolower($p('email', 150));
$tel = $p('telefone', 30); $servico = $p('servico', 60); $cidade = $p('cidade', 100); $msg = $p('mensagem', 4000);

$erros = [];
if (mb_strlen($nome) < 2) { $erros['nome'] = 'Informe o seu nome.'; }
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { $erros['email'] = 'Informe um e-mail válido.'; }
if ($tel !== '' && !preg_match('/^[0-9 ()+.\-]{8,30}$/', $tel)) { $erros['telefone'] = 'Telefone inválido.'; }
if (mb_strlen($msg) < 10) { $erros['mensagem'] = 'Escreva a mensagem (pelo menos 10 letras).'; }
if (empty($_POST['aceite'])) { $erros['aceite'] = 'É preciso concordar com o uso dos dados para o retorno do contato.'; }
$servicos = ['Gestão de obras', 'Responsabilidade técnica', 'Levantamentos quantitativos', 'Vistorias técnicas', 'Estruturas metálicas', 'Painéis e outdoors', 'Sistema de gestão (MTEC Obras)', 'Outro assunto'];
if ($servico !== '' && !in_array($servico, $servicos, true)) { $servico = 'Outro assunto'; }
if ($erros) { ct_fim(false, 'Confira os campos destacados.', $erros); }

// robôs: campo-isca preenchido ou envio rápido demais = finge que deu certo e não envia nada
$t = (int)($_POST['t'] ?? 0);
if ($p('site_web', 200) !== '' || $t <= 0 || time() - $t < 3) { ct_fim(true, 'Mensagem enviada. Obrigado pelo contato!'); }


$raizSistema = __DIR__ . '/solucoes/obras';
$pasta = $raizSistema . '/dados_obras';
if (!is_dir($pasta)) { @mkdir($pasta, 0755, true); }

// limite de envios (por IP e no total do dia)
$tz = new DateTimeZone('America/Sao_Paulo');
$agora = new DateTimeImmutable('now', $tz);
$ipHash = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|mtec-site');
$arqLim = $pasta . '/_contato_limite.json';
$fp = @fopen($arqLim, 'c+');
if ($fp) {
    flock($fp, LOCK_EX);
    $lim = json_decode((string)stream_get_contents($fp), true) ?: [];
    $lim = array_filter($lim, fn($v) => is_array($v));
    foreach ($lim as $k => $lista) { $lim[$k] = array_values(array_filter($lista, fn($x) => $x > time() - 86400)); if (!$lim[$k]) { unset($lim[$k]); } }
    $doIp = array_filter($lim[$ipHash] ?? [], fn($x) => $x > time() - 3600);
    $total = array_sum(array_map('count', $lim));
    if (count($doIp) >= CT_POR_IP_HORA || $total >= CT_POR_DIA) {
        flock($fp, LOCK_UN); fclose($fp);
        ct_fim(false, 'Muitas mensagens em pouco tempo. Tente de novo mais tarde ou escreva para ' . CT_DESTINO . ' / WhatsApp (71) 99631-4925.');
    }
    $lim[$ipHash][] = time();
    ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($lim)); fflush($fp);
    flock($fp, LOCK_UN); fclose($fp);
}

$quando = $agora->format('d/m/Y H:i');
$linhas = [
    'Nova mensagem pelo site mtecengenharia.net', '',
    'Nome: ' . $nome,
    'Empresa: ' . ($empresa !== '' ? $empresa : '—'),
    'E-mail: ' . $email,
    'Telefone: ' . ($tel !== '' ? $tel : '—'),
    'Assunto: ' . ($servico !== '' ? $servico : '—'),
    'Cidade da obra: ' . ($cidade !== '' ? $cidade : '—'),
    'Recebida em: ' . $quando . ' (horário de Brasília)', '',
    'Mensagem:', $msg, '',
    'Responder este e-mail responde direto para ' . $email . '.',
    'O visitante concordou com o uso dos dados apenas para o retorno deste contato (LGPD).',
];
$corpo = implode("\n", $linhas);
$assunto = 'Contato pelo site · ' . ($servico !== '' ? $servico : 'MTEC Engenharia') . ' · ' . $nome;

// cópia guardada (pasta fechada), para não perder o contato se o e-mail falhar
@file_put_contents($pasta . '/_contato_site.jsonl', json_encode([
    'em' => $agora->format('Y-m-d H:i:s'), 'nome' => $nome, 'empresa' => $empresa, 'email' => $email,
    'telefone' => $tel, 'servico' => $servico, 'cidade' => $cidade, 'mensagem' => $msg,
], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);

$enviado = false;
try {
    if (is_file($raizSistema . '/inc/nucleo.php')) {
        require_once $raizSistema . '/inc/nucleo.php';
        if (function_exists('email_enviar')) {
            $r = email_enviar([CT_DESTINO], [], $assunto,
                ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'],
                chunk_split(base64_encode($corpo)), $email, 'Site MTEC Engenharia', $nome, false);
            $enviado = !empty($r['ok']);
        }
    }
} catch (Throwable $e) {
    $enviado = false;
}
if (!$enviado) {
    $de = 'no-reply@mtecengenharia.net';
    $cab = ['MIME-Version: 1.0', 'From: =?UTF-8?B?' . base64_encode('Site MTEC Engenharia') . '?= <' . $de . '>', 'Reply-To: ' . $email,
        'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'];
    $enviado = @mail(CT_DESTINO, '=?UTF-8?B?' . base64_encode($assunto) . '?=', chunk_split(base64_encode($corpo)), implode("\r\n", $cab), '-f' . $de);
}

ct_fim(true, 'Mensagem enviada. Obrigado pelo contato! Responderemos em breve no e-mail informado.');
