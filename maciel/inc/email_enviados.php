<?php
// Cópia de cada e-mail enviado pelo sistema na pasta "Enviados" de uma caixa real (padrão: a caixa da gestão), por IMAP.
// O envio sai pelo SMTP (ex.: rdo@); o SMTP não grava cópia em lugar nenhum, então o sistema faz um APPEND na pasta de enviados
// da caixa configurada, depois de a resposta voltar para a tela (não atrasa o envio). Configuração em config_global.email_enviados
// (JSON: ativo, email, senha cifrada, host, porta, pasta descoberta). Senha cifrada com AES-256-GCM (chave derivada do config.php).
// E-mails de senha e de confirmação de e-mail ($GLOBALS['ENVIO_SIGILOSO']) nunca são copiados.

function emenv_segredo()
{
    $c = config() ?: [];
    return hash('sha256', 'gestao-email-enviados|' . implode('|', [(string)($c['senha'] ?? ''), (string)($c['banco'] ?? ''), (string)($c['usuario'] ?? ''), (string)($c['sqlite_arquivo'] ?? '')]), true);
}
function emenv_cifrar($t)
{
    if (!function_exists('openssl_encrypt')) { throw new InvalidArgumentException('O servidor não tem criptografia disponível para guardar a senha.'); }
    $iv = random_bytes(12); $tag = '';
    $c = openssl_encrypt((string)$t, 'aes-256-gcm', emenv_segredo(), OPENSSL_RAW_DATA, $iv, $tag);
    return 'v1:' . base64_encode($iv . $tag . $c);
}
function emenv_decifrar($v)
{
    if (!is_string($v) || strncmp($v, 'v1:', 3) !== 0 || !function_exists('openssl_decrypt')) { return ''; }
    $b = base64_decode(substr($v, 3), true);
    if ($b === false || strlen($b) < 29) { return ''; }
    $t = openssl_decrypt(substr($b, 28), 'aes-256-gcm', emenv_segredo(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
    return is_string($t) ? $t : '';
}

/** Configuração gravada (sem a senha em claro, a não ser com $comSenha). */
function emenv_cfg($comSenha = false)
{
    $j = config() ? json_decode((string)global_ler('email_enviados', ''), true) : null;
    $j = is_array($j) ? $j : [];
    $gest = function_exists('email_gestao_endereco') ? email_gestao_endereco() : '';
    $c = [
        'ativo' => !empty($j['ativo']),
        'email' => mb_strtolower(trim((string)($j['email'] ?? $gest)), 'UTF-8'),
        'host' => trim((string)($j['host'] ?? 'imap.hostinger.com')) ?: 'imap.hostinger.com',
        'porta' => (int)($j['porta'] ?? 993) ?: 993,
        'pasta' => (string)($j['pasta'] ?? ''),
        'tem_senha' => !empty($j['senha']),
        'ultimo' => is_array($j['ultimo'] ?? null) ? $j['ultimo'] : null,
        'total' => (int)($j['total'] ?? 0),
    ];
    if ($comSenha) {
        $c['senha'] = emenv_decifrar($j['senha'] ?? '');
        $smtp = function_exists('email_smtp_cfg') ? email_smtp_cfg() : null;   // a mesma caixa do SMTP: reaproveita a senha dele
        if ($c['senha'] === '' && $smtp && mb_strtolower($smtp['usuario'], 'UTF-8') === $c['email']) { $c['senha'] = $smtp['senha']; }
    }
    return $c;
}

function emenv_gravar_cfg(array $c)
{
    $j = json_decode((string)global_ler('email_enviados', ''), true);
    $j = is_array($j) ? $j : [];
    global_gravar('email_enviados', json_encode(array_merge($j, $c), JSON_UNESCAPED_UNICODE));
}

/** Grava a configuração (administrador geral). Senha vazia mantém a atual. */
function emenv_salvar(array $p)
{
    $ativo = !empty($p['env_ativo']);
    $email = mb_strtolower(trim((string)($p['env_email'] ?? '')), 'UTF-8');
    if ($email === '' && function_exists('email_gestao_endereco')) { $email = email_gestao_endereco(); }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { throw new InvalidArgumentException('Informe o e-mail da caixa onde gravar os enviados (ex.: gestao@mtecengenharia.net).'); }
    $host = trim((string)($p['env_host'] ?? '')) ?: 'imap.hostinger.com';
    if (!preg_match('/^[a-z0-9.-]+$/i', $host)) { throw new InvalidArgumentException('Servidor IMAP inválido.'); }
    $porta = (int)($p['env_porta'] ?? 993);
    if ($porta !== 993) { throw new InvalidArgumentException('Use a porta 993 (IMAP com SSL).'); }
    $atual = emenv_cfg();
    $novo = ['ativo' => $ativo ? 1 : 0, 'email' => $email, 'host' => $host, 'porta' => $porta];
    if ($atual['email'] !== $email || $atual['host'] !== $host) { $novo['pasta'] = ''; }
    $senha = (string)($p['env_senha'] ?? '');
    $smtp = function_exists('email_smtp_cfg') ? email_smtp_cfg() : null;
    $temSenha = $senha !== '' || ($atual['email'] === $email && $atual['tem_senha']) || ($smtp && mb_strtolower($smtp['usuario'], 'UTF-8') === $email);
    if ($ativo && !$temSenha) { throw new InvalidArgumentException('Informe a senha da caixa ' . $email . ' (a mesma do webmail).'); }   // confere antes de gravar
    if ($senha !== '') { $novo['senha'] = emenv_cifrar($senha); }
    elseif ($atual['email'] !== $email) { $novo['senha'] = ''; }
    emenv_gravar_cfg($novo);
    return emenv_cfg();
}

/**
 * Conversa IMAP mínima (SSL 993): login AUTHENTICATE PLAIN, acha a pasta de enviados (\Sent, ou Sent/INBOX.Sent/Enviados),
 * APPEND da mensagem como lida. Devolve ['ok' => bool, 'pasta' => nome, 'erro' => texto].
 */
function emenv_imap_append(array $c, $mensagem)
{
    $r = ['ok' => false, 'pasta' => '', 'erro' => ''];
    $teste = getenv('GESTAO_IMAP_TESTE');   // só nos testes automáticos: "host:porta" sem SSL (servidor falso)
    $alvo = $teste ? 'tcp://' . $teste : 'ssl://' . $c['host'] . ':' . $c['porta'];
    $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $c['host']]]);
    $errno = 0; $errstr = '';
    $s = @stream_socket_client($alvo, $errno, $errstr, 20, STREAM_CLIENT_CONNECT, $ctx);
    if (!$s) { $r['erro'] = "Sem conexão com {$c['host']}:{$c['porta']} ($errstr)"; return $r; }
    stream_set_timeout($s, 60);
    $n = 0;
    $linha = function () use ($s) { $l = fgets($s, 65536); if ($l === false) { throw new RuntimeException('o servidor IMAP fechou a conexão'); } return rtrim($l, "\r\n"); };
    $final = function ($tag) use ($linha) {   // lê até a resposta marcada; devolve [linhas não marcadas, linha final]
        $soltas = [];
        for (;;) {
            $l = $linha();
            if (strncmp($l, $tag . ' ', strlen($tag) + 1) === 0) {
                if (!preg_match('/^\S+ OK/i', $l)) { throw new RuntimeException(trim(substr($l, strlen($tag)))); }
                return [$soltas, $l];
            }
            $soltas[] = $l;
        }
    };
    try {
        $l = $linha();
        if (!preg_match('/^\* (OK|PREAUTH)/i', $l)) { throw new RuntimeException($l ?: 'o servidor IMAP não respondeu'); }
        $tag = 'a' . (++$n);
        fwrite($s, "$tag AUTHENTICATE PLAIN\r\n");
        $l = $linha();
        if ($l[0] !== '+') { throw new RuntimeException('o servidor não aceitou o login: ' . $l); }
        fwrite($s, base64_encode("\0" . $c['email'] . "\0" . $c['senha']) . "\r\n");
        try { $final($tag); }
        catch (RuntimeException $e) { throw new RuntimeException('login recusado (confira o e-mail e a senha da caixa ' . $c['email'] . '): ' . $e->getMessage()); }
        $pasta = $c['pasta'];
        if ($pasta === '') {
            $tag = 'a' . (++$n);
            fwrite($s, "$tag LIST \"\" \"*\"\r\n");
            [$soltas] = $final($tag);
            $nomes = []; $sent = '';
            foreach ($soltas as $x) {
                if (!preg_match('/^\* LIST \(([^)]*)\) (?:"(?:[^"\\\\]|\\\\.)*"|NIL) (.+)$/i', $x, $m)) { continue; }
                $nome = trim($m[2]);
                if ($nome !== '' && $nome[0] === '"') { $nome = stripcslashes(substr($nome, 1, -1)); }
                $nomes[] = $nome;
                if ($sent === '' && stripos($m[1], '\\Sent') !== false) { $sent = $nome; }
            }
            if ($sent === '') {
                foreach (['Sent', 'INBOX.Sent', 'INBOX/Sent', 'Enviados', 'INBOX.Enviados', 'Sent Items', 'Sent Messages'] as $cand) {
                    foreach ($nomes as $nm) { if (strcasecmp($nm, $cand) === 0) { $sent = $nm; break 2; } }
                }
            }
            if ($sent === '') { throw new RuntimeException('não encontrei a pasta Enviados na caixa ' . $c['email'] . ' (pastas: ' . implode(', ', array_slice($nomes, 0, 12)) . ')'); }
            $pasta = $sent;
        }
        $msg = preg_replace('/\r?\n/', "\r\n", (string)$mensagem);
        $tag = 'a' . (++$n);
        fwrite($s, $tag . ' APPEND "' . addcslashes($pasta, "\"\\") . '" (\\Seen) {' . strlen($msg) . "}\r\n");
        $l = $linha();
        if ($l === '' || $l[0] !== '+') { throw new RuntimeException('o servidor recusou gravar na pasta ' . $pasta . ': ' . $l); }
        fwrite($s, $msg . "\r\n");
        $final($tag);
        $r['ok'] = true; $r['pasta'] = $pasta;
        @fwrite($s, 'a' . (++$n) . " LOGOUT\r\n");
    } catch (Throwable $e) {
        $r['erro'] = $e->getMessage();
        $r['pasta'] = $r['pasta'] ?: ($pasta ?? '');
    }
    @fclose($s);
    return $r;
}

/** Guarda a cópia para gravar depois da resposta (uma conexão IMAP para todos os e-mails do pedido). */
function emenv_enfileirar($mensagem)
{
    if (!empty($GLOBALS['ENVIO_SIGILOSO'])) { return; }
    $c = emenv_cfg();
    if (!$c['ativo'] || !$c['tem_senha'] && !(function_exists('email_smtp_cfg') && ($sm = email_smtp_cfg()) && mb_strtolower($sm['usuario'], 'UTF-8') === $c['email'])) { return; }
    if (empty($GLOBALS['EMENV_FILA'])) {
        $GLOBALS['EMENV_FILA'] = [];
        register_shutdown_function('emenv_processar');
    }
    $GLOBALS['EMENV_FILA'][] = (string)$mensagem;
}

function emenv_processar()
{
    $fila = $GLOBALS['EMENV_FILA'] ?? [];
    $GLOBALS['EMENV_FILA'] = [];
    if (!$fila) { return; }
    if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); }
    @set_time_limit(120);
    try {
        $c = emenv_cfg(true);
        if (!$c['ativo'] || $c['senha'] === '') { return; }
        $ok = 0; $erro = ''; $pasta = $c['pasta'];
        foreach ($fila as $m) {
            $r = emenv_imap_append(array_merge($c, ['pasta' => $pasta]), $m);
            if ($r['ok']) { $ok++; $pasta = $r['pasta']; } else { $erro = $r['erro']; }
        }
        $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
        emenv_gravar_cfg(['pasta' => $pasta, 'total' => emenv_cfg()['total'] + $ok, 'ultimo' => ['em' => $agora, 'ok' => $erro === '' ? 1 : 0, 'gravados' => $ok, 'erro' => mb_substr($erro, 0, 300)]]);
    } catch (Throwable $e) { /* a cópia em Enviados nunca derruba o envio */ }
}

/** Monta a mensagem completa (como foi enviada) para gravar em Enviados; a cópia oculta aparece no cabeçalho Bcc. */
function emenv_montar(array $cab, array $para, array $cc, array $bcc, $assuntoCodificado, $corpo)
{
    $hdr = $cab;
    $hdr[] = 'To: ' . implode(', ', $para);
    if ($cc) { $hdr[] = 'Cc: ' . implode(', ', $cc); }
    if ($bcc) { $hdr[] = 'Bcc: ' . implode(', ', $bcc); }
    $hdr[] = 'Subject: ' . $assuntoCodificado;
    $hdr[] = 'Date: ' . (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('r');
    return implode("\r\n", $hdr) . "\r\n\r\n" . preg_replace('/\r?\n/', "\r\n", (string)$corpo);
}

/** Teste pela tela: grava um e-mail curto em Enviados agora e devolve o resultado. */
function emenv_testar()
{
    $c = emenv_cfg(true);
    if ($c['senha'] === '') { throw new InvalidArgumentException('Informe e salve a senha da caixa ' . $c['email'] . ' primeiro.'); }
    [$de, $nome] = function_exists('email_remetente') ? email_remetente() : [$c['email'], 'Sistema'];
    $agora = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
    $txt = "Teste da cópia em Enviados.\n\nA partir de agora cada e-mail enviado pelo sistema (RDO, relatórios, solicitações, avisos, resumo semanal) aparece também na pasta Enviados desta caixa.\n\nGravado em " . $agora->format('d/m/Y H:i') . ' (horário de Brasília).';
    $msg = emenv_montar(['MIME-Version: 1.0', 'From: ' . mb_encode_mimeheader($nome, 'UTF-8', 'B') . ' <' . $de . '>', 'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . (function_exists('email_dominio_de') ? email_dominio_de($de) : 'mtecengenharia.net') . '>', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'],
        [$c['email']], [], [], '=?UTF-8?B?' . base64_encode('Teste — cópia em Enviados do sistema') . '?=', chunk_split(base64_encode($txt)));
    $r = emenv_imap_append($c, $msg);
    emenv_gravar_cfg(['pasta' => $r['ok'] ? $r['pasta'] : $c['pasta'], 'ultimo' => ['em' => $agora->format('Y-m-d H:i:s'), 'ok' => $r['ok'] ? 1 : 0, 'gravados' => $r['ok'] ? 1 : 0, 'erro' => mb_substr($r['erro'], 0, 300), 'teste' => 1]]);
    return $r;
}
