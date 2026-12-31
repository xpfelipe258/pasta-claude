<?php
// Envio de e-mail por SMTP autenticado (caixa de e-mail real do domínio, ex.: rdo@mtecengenharia.net em smtp.hostinger.com).
// Sem isso o sistema usa o mail() do servidor com remetente no-reply@ (caixa que não existe e sem assinatura DKIM): o Gmail aceita,
// mas os servidores de e-mail de empresas costumam barrar ou mandar para a quarentena. A configuração fica em config_global.smtp_envio
// (JSON: host, porta, usuario, senha, nome) e é gravada pelo administrador geral em Painel administrativo › Configurações.
// Opcionalmente pode vir de config.php → 'smtp' => [mesmas chaves] (vale sobre o banco).

function email_smtp_cfg($recarregar = false)
{
    static $cache = null;
    if ($cache !== null && !$recarregar) { return $cache ?: null; }
    $c = [];
    $arq = config();
    if (is_array($arq) && !empty($arq['smtp']) && is_array($arq['smtp'])) { $c = $arq['smtp']; }
    elseif ($arq) {
        $j = json_decode((string)global_ler('smtp_envio', ''), true);
        if (is_array($j)) { $c = $j; }
    }
    $c = [
        'host' => trim((string)($c['host'] ?? 'smtp.hostinger.com')) ?: 'smtp.hostinger.com',
        'porta' => (int)($c['porta'] ?? 465) ?: 465,
        'usuario' => trim((string)($c['usuario'] ?? '')),
        'senha' => (string)($c['senha'] ?? ''),
        'nome' => trim((string)($c['nome'] ?? '')),
    ];
    $cache = (filter_var($c['usuario'], FILTER_VALIDATE_EMAIL) && $c['senha'] !== '') ? $c : false;
    return $cache ?: null;
}

/** Remetente que o sistema usa: a caixa do SMTP (se configurada) ou no-reply@domínio. */
function email_remetente()
{
    $nome = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $c = email_smtp_cfg();
    if ($c) { return [$c['usuario'], $c['nome'] !== '' ? $c['nome'] : $nome]; }
    $dom = preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'mtecengenharia.net');
    $dom = preg_match('/^[a-z0-9.-]+$/i', $dom) ? $dom : 'mtecengenharia.net';
    return ['no-reply@' . $dom, $nome];
}

function email_dominio_de($email)
{
    $p = strrpos((string)$email, '@');
    return $p === false ? 'mtecengenharia.net' : substr($email, $p + 1);
}

/**
 * Envia uma mensagem MIME completa ($cabecalhos = linhas de cabeçalho SEM To/Subject; $corpo já codificado) por SMTP.
 * $para e $cc são listas de e-mails. Devolve ['ok' => bool, 'aceitos' => [...], 'recusados' => [email => motivo], 'erro' => texto].
 */
function email_smtp_enviar(array $c, array $para, array $cc, $assuntoCodificado, array $cabecalhos, $corpo, array $bcc = [])
{
    $res = ['ok' => false, 'aceitos' => [], 'recusados' => [], 'erro' => '', 'copia' => null];
    $seg = $c['porta'] === 465 ? 'ssl://' : 'tcp://';
    $inseguro = getenv('GESTAO_SMTP_TESTE_INSEGURO') === '1';   // só nos testes automáticos (servidor falso com certificado próprio)
    $ctx = stream_context_create(['ssl' => ['verify_peer' => !$inseguro, 'verify_peer_name' => !$inseguro, 'allow_self_signed' => $inseguro, 'SNI_enabled' => true, 'peer_name' => $c['host']]]);
    $errno = 0; $errstr = '';
    $s = @stream_socket_client($seg . $c['host'] . ':' . $c['porta'], $errno, $errstr, 20, STREAM_CLIENT_CONNECT, $ctx);
    if (!$s) { $res['erro'] = "Sem conexão com {$c['host']}:{$c['porta']} ($errstr)"; return $res; }
    stream_set_timeout($s, 60);
    $ler = function () use ($s) {
        $txt = '';
        while (($l = fgets($s, 1024)) !== false) {
            $txt .= $l;
            if (strlen($l) < 4 || $l[3] !== '-') { break; }
        }
        return [(int)substr($txt, 0, 3), trim($txt)];
    };
    $cmd = function ($linha, $esperado) use ($s, $ler) {
        fwrite($s, $linha . "\r\n");
        [$cod, $txt] = $ler();
        if (!in_array($cod, (array)$esperado, true)) { throw new RuntimeException($txt !== '' ? $txt : 'sem resposta do servidor'); }
        return $txt;
    };
    try {
        [$cod, $txt] = $ler();
        if ($cod !== 220) { throw new RuntimeException($txt ?: 'o servidor não respondeu'); }
        $eu = email_dominio_de($c['usuario']);
        $ehlo = $cmd('EHLO ' . $eu, 250);
        if ($seg === 'tcp://') {
            if (stripos($ehlo, 'STARTTLS') === false) { throw new RuntimeException('o servidor não oferece STARTTLS'); }
            $cmd('STARTTLS', 220);
            if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) { throw new RuntimeException('falha ao iniciar TLS'); }
            $cmd('EHLO ' . $eu, 250);
        }
        $cmd('AUTH LOGIN', 334);
        $cmd(base64_encode($c['usuario']), 334);
        try { $cmd(base64_encode($c['senha']), 235); }
        catch (RuntimeException $e) { throw new RuntimeException('login recusado pelo servidor de e-mail (confira o e-mail e a senha da caixa): ' . $e->getMessage()); }
        $cmd('MAIL FROM:<' . $c['usuario'] . '>', 250);
        foreach (array_unique(array_merge($para, $cc)) as $r) {
            fwrite($s, 'RCPT TO:<' . $r . ">\r\n");
            [$cod, $txt] = $ler();
            if ($cod === 250 || $cod === 251) { $res['aceitos'][] = $r; } else { $res['recusados'][$r] = $txt; }
        }
        if (!$res['aceitos']) { throw new RuntimeException('nenhum destinatário foi aceito'); }
        foreach (array_diff($bcc, $para, $cc) as $r) {   // cópia oculta (caixa da gestão): não aparece no cabeçalho nem conta como destinatário
            fwrite($s, 'RCPT TO:<' . $r . ">\r\n");
            [$cod, $txt] = $ler();
            $res['copia'] = ($cod === 250 || $cod === 251) ? $r : null;
        }
        $cmd('DATA', 354);
        $hdr = $cabecalhos;
        $hdr[] = 'To: ' . implode(', ', $para);
        if ($cc) { $hdr[] = 'Cc: ' . implode(', ', $cc); }
        $hdr[] = 'Subject: ' . $assuntoCodificado;
        $hdr[] = 'Date: ' . (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('r');
        $msg = implode("\r\n", $hdr) . "\r\n\r\n" . preg_replace('/\r?\n/', "\r\n", (string)$corpo);
        $msg = preg_replace('/^\./m', '..', $msg);   // "dot-stuffing"
        fwrite($s, $msg . "\r\n.\r\n");
        [$cod, $txt] = $ler();
        if ($cod !== 250) { throw new RuntimeException('mensagem recusada: ' . $txt); }
        $res['ok'] = true;
        @fwrite($s, "QUIT\r\n");
    } catch (Throwable $e) {
        $res['erro'] = $e->getMessage();
        $res['aceitos'] = $res['ok'] ? $res['aceitos'] : [];
    }
    @fclose($s);
    return $res;
}

/**
 * Envia um e-mail (para uma ou várias pessoas, com cópias) usando o SMTP configurado; sem SMTP, usa o mail() do servidor
 * com o remetente como envelope (-f). $tipoConteudo/$corpo: corpo já pronto (ex.: multipart com anexo).
 * Devolve ['ok' => bool, 'aceitos' => [...], 'recusados' => [email => motivo], 'erro' => texto, 'via' => 'smtp'|'mail'|'teste'].
 */
function email_enviar(array $para, array $cc, $assunto, array $cabExtras, $corpo, $replyTo = '', $nomeDeExtra = '', $nomeReply = '', $copiaGestao = true)
{
    $valido = fn($e) => filter_var($e, FILTER_VALIDATE_EMAIL) !== false;
    $para = array_values(array_unique(array_filter(array_map('trim', $para), $valido)));
    $cc = array_values(array_diff(array_unique(array_filter(array_map('trim', $cc), $valido)), $para));
    if (!$para) {
        $r = ['ok' => false, 'aceitos' => [], 'recusados' => [], 'erro' => 'sem destinatário válido', 'via' => ''];
        if (function_exists('envreg_email')) envreg_email([], $cc, [], $assunto, $cabExtras, $corpo, $replyTo, '', '', $r, empty($GLOBALS['ENVIO_SIGILOSO']));
        return $r;
    }
    $bcc = [];   // cópia oculta para a caixa da gestão (uma por assunto em cada pedido; senha e confirmação de e-mail ficam de fora)
    $gest = $copiaGestao && function_exists('email_gestao_copia_endereco') ? email_gestao_copia_endereco() : '';
    if ($gest !== '') {
        if (in_array($gest, array_map('strtolower', array_merge($para, $cc)), true)) { email_gestao_copiado($assunto, true); }
        elseif (!email_gestao_copiado($assunto, true)) { $bcc = [$gest]; }
    }
    [$de, $nomeDe] = email_remetente();
    $nomeDeExtra = trim(preg_replace('/[\r\n<>"]+/', ' ', (string)$nomeDeExtra));
    if ($nomeDeExtra !== '') { $nomeDe = mb_substr($nomeDeExtra, 0, 90); }   // ex.: "Felipe Maciel · RÓTULA" — o endereço continua a caixa de envio
    $nomeReply = trim(preg_replace('/[\r\n<>"]+/', ' ', (string)$nomeReply));
    $dom = email_dominio_de($de);
    $cab = ['MIME-Version: 1.0', 'From: ' . mb_encode_mimeheader($nomeDe, 'UTF-8', 'B') . ' <' . $de . '>',
        'Reply-To: ' . ($valido($replyTo) ? ($nomeReply !== '' ? mb_encode_mimeheader(mb_substr($nomeReply, 0, 90), 'UTF-8', 'B') . ' <' . $replyTo . '>' : $replyTo) : $de), 'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . $dom . '>'];
    $cab = array_merge($cab, $cabExtras);
    $assCod = '=?UTF-8?B?' . base64_encode((string)$assunto) . '?=';
    $arqTeste = getenv('GESTAO_EMAIL_ARQUIVO');
    $smtp = email_smtp_cfg();
    $registrar = static function (array $r) use ($para, $cc, &$bcc, $assunto, $assCod, $cab, $corpo, $replyTo, $nomeDe, $de) {
        if (!empty($r['ok']) && ($r['via'] !== 'teste' || getenv('GESTAO_IMAP_TESTE')) && function_exists('emenv_enfileirar')) {   // cópia na pasta Enviados da caixa da gestão (IMAP, depois da resposta)
            emenv_enfileirar(emenv_montar($cab, $para, $cc, $bcc, $assCod, $corpo));
        }
        if (function_exists('envreg_email')) envreg_email($para, $cc, $bcc, $assunto, $cab, $corpo, $replyTo, $nomeDe, $de, $r, empty($GLOBALS['ENVIO_SIGILOSO']));
        return $r;
    };
    if ($arqTeste && !getenv('GESTAO_EMAIL_SMTP_REAL')) {   // só nos testes automáticos: grava num arquivo em vez de enviar
        $ok = file_put_contents($arqTeste, "VIA: " . ($smtp ? 'smtp ' . $smtp['host'] : 'mail') . "\nDE: $de\nPARA: " . implode(', ', $para) . "\nCC: " . ($cc ? implode(', ', $cc) : '-') . "\nBCC: " . ($bcc ? implode(', ', $bcc) : '-') . "\nDE-NOME: $nomeDe\nREPLY-TO: $nomeReply <$replyTo>\nASSUNTO: $assunto\n=====\n", FILE_APPEND) !== false;
        return $registrar(['ok' => $ok, 'aceitos' => $ok ? array_merge($para, $cc) : [], 'recusados' => [], 'erro' => '', 'via' => 'teste']);
    }
    if ($smtp) {
        $r = email_smtp_enviar($smtp, $para, $cc, $assCod, $cab, $corpo, $bcc);
        $r['via'] = 'smtp';
        return $registrar($r);
    }
    if ($cc) { $cab[] = 'Cc: ' . implode(', ', $cc); }
    if ($bcc) { $cab[] = 'Bcc: ' . implode(', ', $bcc); }
    $ok = @mail(implode(', ', $para), $assCod, (string)$corpo, implode("\r\n", $cab), '-f' . $de);
    return $registrar(['ok' => (bool)$ok, 'aceitos' => $ok ? array_merge($para, $cc) : [], 'recusados' => [], 'erro' => $ok ? '' : 'o servidor recusou o envio', 'via' => 'mail']);
}

/** Grava a configuração do SMTP (administrador geral). Senha vazia mantém a atual. */
function email_smtp_salvar(array $p)
{
    $atual = json_decode((string)global_ler('smtp_envio', ''), true);
    $atual = is_array($atual) ? $atual : [];
    if (!empty($p['smtp_remover'])) { global_gravar('smtp_envio', ''); email_smtp_cfg(true); return null; }
    $usuario = mb_strtolower(trim((string)($p['smtp_usuario'] ?? '')), 'UTF-8');
    if (!filter_var($usuario, FILTER_VALIDATE_EMAIL)) { throw new InvalidArgumentException('Informe o e-mail da caixa de envio (ex.: rdo@mtecengenharia.net).'); }
    $senha = (string)($p['smtp_senha'] ?? '');
    if ($senha === '') { $senha = (string)($atual['senha'] ?? ''); }
    if ($senha === '') { throw new InvalidArgumentException('Informe a senha da caixa de e-mail.'); }
    $host = trim((string)($p['smtp_host'] ?? '')) ?: 'smtp.hostinger.com';
    if (!preg_match('/^[a-z0-9.-]+$/i', $host)) { throw new InvalidArgumentException('Servidor SMTP inválido.'); }
    $porta = (int)($p['smtp_porta'] ?? 465);
    if (!in_array($porta, [465, 587], true)) { throw new InvalidArgumentException('Porta deve ser 465 (SSL) ou 587 (STARTTLS).'); }
    $c = ['host' => $host, 'porta' => $porta, 'usuario' => $usuario, 'senha' => $senha, 'nome' => mb_substr(trim((string)($p['smtp_nome'] ?? '')), 0, 80)];
    global_gravar('smtp_envio', json_encode($c, JSON_UNESCAPED_UNICODE));
    email_smtp_cfg(true);
    return $c;
}
