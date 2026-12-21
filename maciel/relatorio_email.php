<?php
// Envia por e-mail o PDF de um relatório (Planejamento, Qualidade e qualquer relatório da visualização padrão).
// O PDF é montado no navegador (o mesmo do "Baixar PDF") e chega aqui em anexo; sai pela caixa de envio do sistema
// em nome de quem envia, e a resposta do e-mail vai para o usuário (Reply-To). Cópia oculta para a caixa da gestão.
require __DIR__ . '/inc/nucleo.php';
require __DIR__ . '/inc/modelo.php';

function rel_email_resp($cod, array $d)
{
    http_response_code($cod);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

if (!config()) { rel_email_resp(503, ['erro' => 'Sistema não instalado.']); }
$u = usuario_atual();
if (!$u) { rel_email_resp(401, ['erro' => 'Faça login novamente.']); }
$obraId = obra_atual_id();
$obra = $obraId ? q_global("SELECT id, nome FROM obras WHERE id = ? AND status = 'ativa'", [$obraId])->fetch() : null;
if (!$obra || !usuario_pode_obra($u, $obraId)) { rel_email_resp(409, ['erro' => 'Selecione uma obra na Central de Obras.']); }
definir_obra_atual($obraId);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { rel_email_resp(405, ['erro' => 'Método não permitido.']); }
conferir_csrf();
if (($u['perfil'] ?? '') === 'leitura') { rel_email_resp(403, ['erro' => 'Seu usuário só consulta e não envia relatórios por e-mail.']); }
$modulo = (string)($_POST['modulo'] ?? '');
$exigido = ['planejamento' => 'producao', 'qualidade' => 'qualidade'][$modulo] ?? '';
if ($exigido !== '' && !usuario_pode_modulo($u, $exigido)) { rel_email_resp(403, ['erro' => 'Você não tem acesso a esta área.']); }

// Limite contra envio em massa: 30 relatórios por hora por usuário.
$umaHora = (new DateTimeImmutable('-1 hour', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
$n = (int)q_global("SELECT COUNT(*) FROM auditoria_global WHERE acao = 'relatorio_email' AND usuario = ? AND quando >= ?", [(string)$u['login'], $umaHora])->fetchColumn();
if ($n >= 30) { rel_email_resp(429, ['erro' => 'Limite de 30 relatórios por hora atingido. Tente de novo mais tarde.']); }

[$para, $ruins] = rdo_email_lista($_POST['para'] ?? '');
if ($ruins) { rel_email_resp(400, ['erro' => 'E-mail inválido: ' . implode(', ', array_slice($ruins, 0, 3)) . '. Confira os endereços.']); }
if (!$para) { rel_email_resp(400, ['erro' => 'Informe ao menos um e-mail de destino.']); }
if (count($para) > 10) { rel_email_resp(400, ['erro' => 'No máximo 10 destinatários.']); }
[$cc, $ruinsC] = rdo_email_lista($_POST['cc'] ?? '');
if ($ruinsC) { rel_email_resp(400, ['erro' => 'E-mail de cópia inválido: ' . implode(', ', array_slice($ruinsC, 0, 3)) . '. Confira os endereços.']); }
if (count($cc) > 10) { rel_email_resp(400, ['erro' => 'No máximo 10 e-mails em cópia.']); }

$arq = $_FILES['pdf'] ?? null;
if ($arq && in_array($arq['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) { rel_email_resp(400, ['erro' => 'O PDF passou do tamanho que o servidor aceita. Escolha menos seções ou um período menor.']); }
if (!$arq || ($arq['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($arq['tmp_name'])) { rel_email_resp(400, ['erro' => 'O PDF do relatório não chegou ao servidor. Tente de novo.']); }
if ($arq['size'] > 14 * 1048576) { rel_email_resp(400, ['erro' => 'O PDF passou de 14 MB. Escolha menos seções ou um período menor.']); }
$pdf = (string)file_get_contents($arq['tmp_name']);
if (strncmp($pdf, '%PDF', 4) !== 0) { rel_email_resp(400, ['erro' => 'O arquivo enviado não é um PDF.']); }

$titulo = mb_substr(trim(preg_replace('/[\r\n]+/', ' ', (string)($_POST['titulo'] ?? ''))), 0, 160) ?: 'Relatório';
$assunto = mb_substr(trim(preg_replace('/[\r\n]+/', ' ', (string)($_POST['assunto'] ?? ''))), 0, 180) ?: $titulo . ' · ' . $obra['nome'];
$mensagem = mb_substr(trim((string)($_POST['mensagem'] ?? '')), 0, 3000);
$nomePdf = preg_replace('/[^A-Za-z0-9._-]+/', '_', preg_replace('/\.(html?|png|pdf)$/i', '', (string)($_POST['arquivo'] ?? 'relatorio')));
$nomePdf = trim(mb_substr($nomePdf, 0, 90), '_.') ?: 'relatorio';
$nomePdf .= '.pdf';

$resp = rdo_email_responsavel($u);   // sai pela caixa de envio, em nome do usuário; a resposta volta para ele
$replyTo = $resp['email'];
$cc = array_values(array_diff($cc, $para));
if (!empty($_POST['copia']) && $replyTo !== '' && !in_array(strtolower($replyTo), $para, true)) { $cc[] = strtolower($replyTo); }
$cc = array_values(array_unique($cc));

$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$cor = '#d97706';
try { $cor = cor_segura((string)q_global('SELECT cor_primaria FROM obras WHERE id = ?', [$obraId])->fetchColumn(), '#d97706'); } catch (Throwable $e) { /* cor padrão */ }
$sistema = global_ler('nome_sistema', 'Núcleo de Obras');
$agora = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
$msgHtml = $mensagem !== '' ? nl2br($h($mensagem)) : 'Segue em anexo o relatório <b>' . $h($titulo) . '</b>.';
$html = '<!doctype html><html><body style="margin:0;background:#f2f4f7;font-family:Arial,Helvetica,sans-serif;color:#1d2939">'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7;padding:20px 0"><tr><td align="center">'
    . '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border:1px solid #e4e7ec;border-radius:10px;overflow:hidden">'
    . '<tr><td style="background:' . $h($cor) . ';color:#fff;padding:18px 26px"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.9">' . $h($obra['nome']) . '</div>'
    . '<div style="font-size:20px;font-weight:bold;margin-top:4px">' . $h($titulo) . '</div></td></tr>'
    . '<tr><td style="padding:20px 26px;font-size:15px;line-height:1.55">' . $msgHtml . '</td></tr>'
    . '<tr><td style="padding:0 26px 22px;font-size:14px"><table role="presentation" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #e4e7ec;border-radius:8px;width:100%"><tr><td style="padding:12px 14px">'
    . '<b>📎 ' . $h($nomePdf) . '</b><br><span style="color:#667085">O relatório completo está no anexo deste e-mail (PDF).</span></td></tr></table></td></tr>'
    . '<tr><td style="padding:14px 26px;background:#f9fafb;border-top:1px solid #e4e7ec;font-size:12px;color:#667085;line-height:1.5">'
    . 'Enviado por <b>' . $h($resp['rotulo']) . '</b> em ' . $h($agora->format('d/m/Y \à\s H:i')) . ' pelo sistema ' . $h($sistema) . '.'
    . ($replyTo ? ' Ao responder este e-mail, a resposta vai para ' . $h($resp['rotulo']) . ' (' . $h($replyTo) . ').' : '') . '</td></tr>'
    . '</table></td></tr></table></body></html>';
$texto = $titulo . ' — ' . $obra['nome'] . "\n\n" . ($mensagem !== '' ? $mensagem : 'Segue em anexo o relatório ' . $titulo . '.')
    . "\n\nO relatório completo está no PDF anexo ($nomePdf).\nEnviado por {$resp['rotulo']} em " . $agora->format('d/m/Y H:i') . " pelo sistema $sistema."
    . ($replyTo ? " Respostas para $replyTo." : '') . "\n";

$r = rdo_email_enviar($para, $cc, ['assunto' => $assunto, 'html' => $html, 'texto' => $texto], $pdf, $nomePdf, $replyTo, $resp['rotulo']);
$ok = array_values(array_intersect($para, $r['aceitos']));
$ccOk = array_values(array_intersect($cc, $r['aceitos']));
$falhas = array_values(array_diff(array_merge($para, $cc), $r['aceitos']));
registrar_global('relatorio_email', ['obra' => $obraId, 'modulo' => $modulo, 'titulo' => $titulo, 'para' => $ok, 'cc' => $ccOk,
    'falhas' => $falhas, 'via' => $r['via'], 'erro' => $r['erro'], 'tam' => strlen($pdf)]);
if (!$r['ok'] || !$ok) { rel_email_resp(502, ['erro' => 'O e-mail não foi aceito' . ($r['erro'] !== '' ? ': ' . $r['erro'] : '.') . ' Tente de novo em instantes.', 'falhas' => $falhas]); }
rel_email_resp(200, ['ok' => true, 'enviados' => $ok, 'cc' => $ccOk, 'falhas' => $falhas, 'responder' => $replyTo, 'de' => $resp['rotulo'], 'via' => $r['via']]);
