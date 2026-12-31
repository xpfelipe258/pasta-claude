<?php
// Registro único de envios (Gestão › Envios): todo e-mail que o sistema manda (email_enviar) e toda tarefa ou resposta
// criada no Redmine pelo sistema (RDO, relatórios, solicitações, Tarefas › Redmine) ficam gravados aqui, por obra.
// Tabela global envios_registro, criada na hora. Gravar nunca derruba o envio (erros são engolidos).

function envreg_garantir()
{
    static $ok = false;
    if ($ok) return;
    $drv = config()['driver'] ?? 'mysql';
    $pk = $drv === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $longo = $drv === 'mysql' ? 'MEDIUMTEXT' : 'TEXT';
    $fim = $drv === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS envios_registro (id $pk, obra_id INT NULL, tipo VARCHAR(10) NOT NULL, origem VARCHAR(80) NULL,
        titulo VARCHAR(255) NULL, quando VARCHAR(19) NOT NULL, usuario_id INT NULL, usuario VARCHAR(120) NULL, ok INT NOT NULL DEFAULT 0,
        erro VARCHAR(500) NULL, tarefa INT NULL, url VARCHAR(300) NULL, dados $longo NULL)$fim");
    try { bd()->exec('CREATE INDEX idx_envreg_obra ON envios_registro (obra_id, quando)'); } catch (Throwable $e) { }
    $ok = true;
}

function envreg_agora()
{
    return (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
}

/** Usuário e obra do pedido, sem abrir sessão nova (o formulário do site e as rotinas automáticas não têm sessão). */
function envreg_contexto()
{
    $obra = function_exists('obra_override') ? (int)obra_override() : 0;
    if ($obra <= 0) $obra = (int)($_SESSION['obra_id'] ?? 0);
    $uid = (int)($_SESSION['uid'] ?? 0);
    $nome = '';
    if ($uid > 0) {
        try { $nome = (string)(q_global('SELECT nome FROM usuarios WHERE id = ?', [$uid])->fetchColumn() ?: ''); } catch (Throwable $e) { }
    }
    return [$obra, $uid, $nome];
}

function envreg_origem_padrao()
{
    if (!empty($GLOBALS['ENVIO_ORIGEM'])) return (string)$GLOBALS['ENVIO_ORIGEM'];
    $s = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''));
    $mapa = ['rdo_email.php' => 'RDO para o cliente', 'relatorio_email.php' => 'Relatório por e-mail', 'contato.php' => 'Site (formulário de contato)',
        'tarefa_arquivo.php' => 'Tarefas', 'sistema.php' => 'Painel administrativo', 'cadastro.php' => 'Cadastro de empresa',
        'esqueci.php' => 'Senha', 'login.php' => 'Senha', 'admin.php' => 'Administração', 'empresa_usuarios.php' => 'Usuários da empresa'];
    if (isset($mapa[$s])) return $mapa[$s];
    if ($s === 'api.php') {
        $r = (string)($_GET['r'] ?? '');
        if (strpos($r, 'tarefa') === 0) return 'Tarefas';
        if (strpos($r, 'qualidade') === 0) return 'Qualidade';
        return 'Sistema';
    }
    return $s !== '' ? 'Sistema' : 'Rotina automática';
}

/** Grava uma linha. $r: tipo, origem, titulo, ok, erro, tarefa, url, obra_id, usuario_id, usuario, dados (array). */
function envreg_gravar(array $r)
{
    try {
        envreg_garantir();
        [$obra, $uid, $nome] = envreg_contexto();
        $obra = array_key_exists('obra_id', $r) ? (int)$r['obra_id'] : $obra;
        $uid = array_key_exists('usuario_id', $r) ? (int)$r['usuario_id'] : $uid;
        $nome = isset($r['usuario']) && $r['usuario'] !== '' ? (string)$r['usuario'] : $nome;
        $dados = json_encode($r['dados'] ?? [], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if (strlen($dados) > 200000) { $dados = json_encode(['mensagem' => '(conteúdo muito grande)'] + array_diff_key($r['dados'] ?? [], ['mensagem' => 1]), JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); }
        q_global('INSERT INTO envios_registro (obra_id, tipo, origem, titulo, quando, usuario_id, usuario, ok, erro, tarefa, url, dados) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            $obra > 0 ? $obra : null, $r['tipo'] === 'redmine' ? 'redmine' : 'email', mb_substr((string)($r['origem'] ?? envreg_origem_padrao()), 0, 80),
            mb_substr((string)($r['titulo'] ?? ''), 0, 255), envreg_agora(), $uid > 0 ? $uid : null, mb_substr($nome, 0, 120),
            !empty($r['ok']) ? 1 : 0, mb_substr((string)($r['erro'] ?? ''), 0, 500), !empty($r['tarefa']) ? (int)$r['tarefa'] : null,
            mb_substr((string)($r['url'] ?? ''), 0, 300), $dados]);
    } catch (Throwable $e) { error_log('envios_registro: ' . $e->getMessage()); }
}

/** Texto legível de um e-mail já montado (texto puro ou HTML, inclusive dentro de multipart) e os nomes dos anexos. */
function envreg_mime_texto(array $cab, $corpo)
{
    $corpo = (string)$corpo;
    $anexos = [];
    if (preg_match_all('/filename\*?="?([^"\r\n;]+)"?/i', $corpo, $m)) $anexos = array_values(array_unique(array_map('trim', $m[1])));
    $decod = static function ($txt, $enc) {
        $enc = strtolower(trim((string)$enc));
        if ($enc === 'base64') return (string)base64_decode(preg_replace('/\s+/', '', $txt));
        if ($enc === 'quoted-printable') return quoted_printable_decode($txt);
        return $txt;
    };
    $tipoGeral = ''; $encGeral = '';
    foreach ($cab as $c) {
        if (stripos($c, 'Content-Type:') === 0) $tipoGeral = $c;
        if (stripos($c, 'Content-Transfer-Encoding:') === 0) $encGeral = trim(substr($c, 26));
    }
    $texto = ''; $html = '';
    if (stripos($tipoGeral, 'multipart') !== false) {
        foreach (preg_split('/\r?\n--[^\r\n]+/', $corpo) as $parte) {
            $sep = preg_split('/\r?\n\r?\n/', ltrim($parte, "\r\n"), 2);
            if (count($sep) < 2) continue;
            [$h, $b] = $sep;
            if (preg_match('/filename/i', $h)) continue;
            $enc = preg_match('/Content-Transfer-Encoding:\s*([\w-]+)/i', $h, $e) ? $e[1] : '';
            if ($texto === '' && preg_match('/Content-Type:\s*text\/plain/i', $h)) $texto = $decod($b, $enc);
            elseif ($html === '' && preg_match('/Content-Type:\s*text\/html/i', $h)) $html = $decod($b, $enc);
        }
    } else {
        $b = $decod($corpo, $encGeral);
        if (stripos($tipoGeral, 'html') !== false) $html = $b; else $texto = $b;
    }
    if (trim($texto) === '' && $html !== '') {
        $h = preg_replace('#<(style|script|head)[^>]*>.*?</\1>#si', '', $html);
        $h = preg_replace('#<(br|/p|/div|/tr|/h[1-6]|/li)[^>]*>#i', "\n", $h);
        $texto = html_entity_decode(strip_tags($h), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
    $texto = trim(preg_replace("/\n{3,}/", "\n\n", preg_replace('/[ \t]+/', ' ', str_replace("\r", '', $texto))));
    return [mb_substr($texto, 0, 20000), array_slice($anexos, 0, 20)];
}

/** Chamado pelo email_enviar depois de cada tentativa. */
function envreg_email(array $para, array $cc, array $bcc, $assunto, array $cab, $corpo, $replyTo, $nomeDe, $de, array $res, $guardarCorpo)
{
    $origem = envreg_origem_padrao();
    if ($origem === 'Sistema' || $origem === 'Rotina automática') {   // avisos automáticos: deduz a área pelo assunto
        $a = mb_strtolower((string)$assunto);
        foreach (['resumo diário' => 'Caixa da gestão · resumo de prazos', 'não conformidade' => 'Qualidade', 'nc-' => 'Qualidade', 'mural' => 'Mural da equipe', 'tarefa' => 'Tarefas', 'rdo' => 'RDO', 'solicitação' => 'Solicitação de material', 'senha' => 'Senha', 'e-mail' => 'Cadastro'] as $k => $v) {
            if (mb_strpos($a, $k) !== false) { $origem = $v; break; }
        }
    }
    [$texto, $anexos] = $guardarCorpo ? envreg_mime_texto($cab, $corpo) : ['(conteúdo não guardado: e-mail de senha, confirmação ou teste)', []];
    envreg_gravar(['tipo' => 'email', 'origem' => $origem, 'titulo' => (string)$assunto, 'ok' => !empty($res['ok']), 'erro' => (string)($res['erro'] ?? ''),
        'dados' => ['de' => $de !== '' ? trim($nomeDe . ' <' . $de . '>') : '', 'para' => array_values($para), 'cc' => array_values($cc), 'bcc' => array_values($bcc),
            'responder' => (string)$replyTo, 'via' => (string)($res['via'] ?? ''), 'aceitos' => array_values((array)($res['aceitos'] ?? [])),
            'recusados' => (object)((array)($res['recusados'] ?? [])), 'mensagem' => $texto, 'anexos' => $anexos]]);
}

/** Tarefa (ou resposta) do Redmine. $issue = o que foi enviado; $volta = o que o Redmine devolveu. */
function envreg_redmine($origem, $ok, array $issue, array $volta = [], $erro = '', array $extra = [])
{
    $id = (int)($volta['id'] ?? $extra['tarefa'] ?? 0);
    $base = function_exists('rmc_base') ? rmc_base() : '';
    $nome = static fn($k) => (string)($volta[$k]['name'] ?? '');
    $g = ['tipo' => 'redmine', 'origem' => $origem, 'titulo' => (string)($extra['titulo'] ?? $volta['subject'] ?? $issue['subject'] ?? ''),
        'ok' => $ok, 'erro' => $erro, 'tarefa' => $id ?: null, 'url' => $id && $base ? $base . '/issues/' . $id : '', 'usuario' => (string)($extra['usuario'] ?? '')];
    foreach (['obra_id', 'usuario_id'] as $k) { if (!empty($extra[$k])) $g[$k] = (int)$extra[$k]; }
    envreg_gravar($g + [
        'dados' => array_filter(['projeto' => $nome('project') ?: (string)($extra['projeto'] ?? ''), 'atribuido' => $nome('assigned_to') ?: (string)($extra['atribuido'] ?? ''),
            'tipo_tarefa' => $nome('tracker'), 'situacao' => $nome('status'), 'prioridade' => $nome('priority'),
            'inicio' => (string)($issue['start_date'] ?? ''), 'prazo' => (string)($issue['due_date'] ?? ''),
            'mensagem' => (string)($extra['mensagem'] ?? $issue['notes'] ?? $issue['description'] ?? ''),
            'anexos' => array_values(array_filter(array_map(static fn($a) => (string)($a['filename'] ?? ''), (array)($issue['uploads'] ?? [])))),
            'acao' => (string)($extra['acao'] ?? 'Tarefa criada')], static fn($v) => $v !== '' && $v !== [])]);
}

// ---------------------------------------------------------------- leitura (aba Gestão › Envios)

function envreg_permitido(array $u, array $l)
{
    if (!function_exists('usuario_empresa_restrita') || !usuario_empresa_restrita($u)) return true;
    return (int)($l['usuario_id'] ?? 0) === (int)$u['id'];   // usuário de empresa vê só o que ele mesmo enviou
}

/** Envios gravados antes deste registro (RDO por e-mail, RDO no Redmine, solicitações enviadas) para a lista não começar vazia. */
function envreg_antigos($obraId, $desde)
{
    $out = [];
    $j = static fn($k) => json_decode((string)sistema_ler($k, '{}'), true) ?: [];
    foreach ($j('rdo_email_envios') as $dia => $lista) {
        foreach ((array)$lista as $i => $e) {
            $em = (string)($e['em'] ?? ''); if ($em === '' || ($desde && $em >= $desde)) continue;
            $out[] = ['id' => 'a-rdoe-' . $dia . '-' . $i, 'tipo' => 'email', 'origem' => 'RDO para o cliente', 'titulo' => 'RDO de ' . date('d/m/Y', strtotime($dia)),
                'quando' => $em, 'usuario' => (string)($e['por'] ?? ''), 'ok' => !empty($e['ok']) ? 1 : 0, 'erro' => implode(' · ', array_map('strval', (array)($e['motivos'] ?? []))),
                'tarefa' => null, 'url' => '', 'antigo' => 1,
                'dados' => ['para' => (array)($e['para'] ?? []), 'cc' => (array)($e['cc'] ?? []), 'responder' => (string)($e['responder'] ?? ''), 'via' => (string)($e['via'] ?? ''),
                    'recusados' => (object)((array)($e['motivos'] ?? [])), 'anexos' => ['RDO do dia (PDF)'], 'mensagem' => '(registro anterior ao histórico de envios: o texto do e-mail não foi guardado)']];
        }
    }
    foreach ($j('rdo_redmine_envios') as $dia => $lista) {
        foreach ((array)$lista as $i => $e) {
            $em = (string)($e['em'] ?? ''); if ($em === '' || ($desde && $em >= $desde) || !empty($e['existente'])) continue;
            $out[] = ['id' => 'a-rdor-' . $dia . '-' . $i, 'tipo' => 'redmine', 'origem' => 'RDO da gestão', 'titulo' => (string)($e['assunto'] ?? '') ?: 'RDO de ' . date('d/m/Y', strtotime($dia)),
                'quando' => $em, 'usuario' => (string)($e['por'] ?? ''), 'ok' => !empty($e['ok']) ? 1 : 0, 'erro' => (string)($e['erro'] ?? ''),
                'tarefa' => !empty($e['tarefa']) ? (int)$e['tarefa'] : null, 'url' => (string)($e['url'] ?? ''), 'antigo' => 1,
                'dados' => array_filter(['projeto' => (string)($e['projeto'] ?? ''), 'atribuido' => (string)($e['responsavel'] ?? ''), 'tipo_tarefa' => (string)($e['tipo'] ?? ''),
                    'situacao' => (string)($e['situacao'] ?? ''), 'prazo' => (string)($e['prazo'] ?? ''), 'anexos' => !empty($e['anexo']['nome']) ? [(string)$e['anexo']['nome']] : [], 'acao' => 'Tarefa criada'])];
        }
    }
    try {
        foreach (q_global("SELECT codigo, titulo, enviado_por, enviado_em, redmine_id, redmine_url, redmine_projeto, redmine_situacao, redmine_envio, cancelamento FROM sup_solicitacoes WHERE obra_id = ? AND redmine_id IS NOT NULL", [(int)$obraId])->fetchAll() as $s) {
            $env = json_decode((string)($s['redmine_envio'] ?? ''), true) ?: [];
            $em = (string)($s['enviado_em'] ?? '');
            if ($em !== '' && (!$desde || $em < $desde)) {
                $out[] = ['id' => 'a-sol-' . $s['codigo'], 'tipo' => 'redmine', 'origem' => 'Solicitação de material', 'titulo' => $s['codigo'] . ' · ' . $s['titulo'], 'quando' => $em,
                    'usuario' => (string)$s['enviado_por'], 'ok' => 1, 'erro' => '', 'tarefa' => (int)$s['redmine_id'], 'url' => (string)$s['redmine_url'], 'antigo' => 1,
                    'dados' => array_filter(['projeto' => (string)($s['redmine_projeto'] ?: ($env['projeto'] ?? '')), 'atribuido' => (string)($env['responsavel'] ?? ''), 'situacao' => (string)$s['redmine_situacao'], 'acao' => 'Tarefa criada'])];
            }
            $c = json_decode((string)($s['cancelamento'] ?? ''), true) ?: [];
            $cem = (string)($c['em'] ?? '');
            if (!empty($c['redmine_id']) && $cem !== '' && (!$desde || $cem < $desde)) {
                $out[] = ['id' => 'a-solc-' . $s['codigo'], 'tipo' => 'redmine', 'origem' => 'Solicitação de material', 'titulo' => $s['codigo'] . ' · CANCELAMENTO do pedido', 'quando' => $cem,
                    'usuario' => (string)($c['por'] ?? ''), 'ok' => 1, 'erro' => '', 'tarefa' => (int)$c['redmine_id'], 'url' => (string)($c['redmine_url'] ?? ''), 'antigo' => 1,
                    'dados' => array_filter(['projeto' => (string)($c['redmine_projeto'] ?? ''), 'mensagem' => 'Motivo: ' . (string)($c['motivo'] ?? ''), 'acao' => 'Pedido de cancelamento'])];
            }
        }
    } catch (Throwable $e) { }
    // relatórios enviados pela visualização (Redmine e e-mail) e solicitações por e-mail: só ficaram no histórico de auditoria
    try {
        $nomes = [];
        foreach (q_global("SELECT quando, usuario, acao, detalhe FROM auditoria_global WHERE acao IN ('relatorio_redmine', 'relatorio_email', 'solicitacao_email') ORDER BY quando DESC LIMIT 3000")->fetchAll() as $i => $a) {
            $d = json_decode((string)$a['detalhe'], true) ?: [];
            if ((int)($d['obra'] ?? 0) !== (int)$obraId) continue;
            $em = (string)$a['quando'];
            $login = (string)$a['usuario'];
            if ($login !== '' && !isset($nomes[$login])) {
                try { $nomes[$login] = (string)(q_global('SELECT nome FROM usuarios WHERE login = ?', [$login])->fetchColumn() ?: $login); } catch (Throwable $e) { $nomes[$login] = $login; }
            }
            $quem = $login !== '' ? $nomes[$login] : '';
            if ($a['acao'] === 'relatorio_redmine') {
                $tid = (int)($d['tarefa'] ?? 0);
                $base = function_exists('rmc_base') ? rmc_base() : '';
                $out[] = ['id' => 'a-relr-' . $tid . '-' . $i, 'tipo' => 'redmine', 'origem' => 'Relatório · ' . (['rel_bm' => 'Medição (BM)', 'rel_equip' => 'Equipamentos', 'rel_impactos' => 'Impactos', 'rel_dp' => 'Pessoal', 'rel_inspecao' => 'Inspeção de frentes', 'relatorio' => 'visualização do relatório'][(string)($d['tela'] ?? '')] ?? (string)($d['tela'] ?? 'relatório')), 'titulo' => (string)($d['titulo'] ?? 'Relatório'),
                    'quando' => $em, 'usuario' => $quem, 'ok' => 1, 'erro' => '', 'tarefa' => $tid ?: null, 'url' => $tid && $base ? $base . '/issues/' . $tid : '', 'antigo' => 1, 'chave_tarefa' => $tid,
                    'dados' => ['anexos' => ['Relatório (PDF)'], 'acao' => 'Tarefa criada', 'mensagem' => '(registro anterior ao histórico de envios: veja a descrição na tarefa do Redmine)']];
            } elseif ($desde === '' || $em < $desde) {
                $email = $a['acao'] === 'relatorio_email';
                $out[] = ['id' => 'a-' . ($email ? 'rele' : 'sole') . '-' . $i, 'tipo' => 'email', 'origem' => $email ? 'Relatório por e-mail' : 'Solicitação de material',
                    'titulo' => $email ? (string)($d['titulo'] ?? 'Relatório') : 'Solicitação de material', 'quando' => $em, 'usuario' => $quem,
                    'ok' => $email ? 1 : ((int)($d['aceitos'] ?? 0) > 0 ? 1 : 0), 'erro' => $email ? '' : ((int)($d['falhas'] ?? 0) ? (int)$d['falhas'] . ' destinatário(s) recusado(s)' : ''),
                    'tarefa' => null, 'url' => '', 'antigo' => 1,
                    'dados' => ['para' => array_values((array)($d['para'] ?? [])), 'cc' => array_values((array)($d['cc'] ?? [])), 'anexos' => $email ? ['Relatório (PDF)'] : [],
                        'mensagem' => '(registro anterior ao histórico de envios: o texto do e-mail não foi guardado)']];
            }
        }
    } catch (Throwable $e) { }
    return $out;
}

/** Lista resumida (sem a mensagem) da obra, mais recentes primeiro. */
function envreg_listar(array $u, $obraId, $ini, $fim)
{
    envreg_garantir();
    $linhas = q_global('SELECT id, tipo, origem, titulo, quando, usuario_id, usuario, ok, erro, tarefa, url, dados FROM envios_registro WHERE obra_id = ? AND quando >= ? AND quando <= ? ORDER BY quando DESC, id DESC LIMIT 2000',
        [(int)$obraId, $ini . ' 00:00:00', $fim . ' 23:59:59'])->fetchAll();
    $primeiro = (string)(q_global('SELECT MIN(quando) FROM envios_registro WHERE obra_id = ?', [(int)$obraId])->fetchColumn() ?: '');
    $out = [];
    foreach ($linhas as $l) {
        if (!envreg_permitido($u, $l)) continue;
        $d = json_decode((string)$l['dados'], true) ?: [];
        $out[] = ['id' => (int)$l['id'], 'tipo' => $l['tipo'], 'origem' => (string)$l['origem'], 'titulo' => (string)$l['titulo'], 'quando' => (string)$l['quando'],
            'usuario' => (string)$l['usuario'], 'ok' => (int)$l['ok'], 'erro' => (string)$l['erro'], 'tarefa' => $l['tarefa'] !== null ? (int)$l['tarefa'] : null, 'url' => (string)$l['url'],
            'para' => $l['tipo'] === 'email' ? array_values(array_merge((array)($d['para'] ?? []), (array)($d['cc'] ?? []))) : [], 'atribuido' => (string)($d['atribuido'] ?? ''),
            'projeto' => (string)($d['projeto'] ?? ''), 'acao' => (string)($d['acao'] ?? '')];
    }
    if (!function_exists('usuario_empresa_restrita') || !usuario_empresa_restrita($u)) {
        $tarefasReg = [];
        foreach ($out as $o) { if ($o['tipo'] === 'redmine' && $o['tarefa']) $tarefasReg[(int)$o['tarefa']] = 1; }
        try {   // tarefas já registradas fora do período também não repetem
            foreach (q_global("SELECT tarefa FROM envios_registro WHERE obra_id = ? AND tipo = 'redmine' AND tarefa IS NOT NULL", [(int)$obraId])->fetchAll() as $t) $tarefasReg[(int)$t['tarefa']] = 1;
        } catch (Throwable $e) { }
        foreach (envreg_antigos($obraId, $primeiro) as $a) {
            if (!empty($a['chave_tarefa']) && isset($tarefasReg[(int)$a['chave_tarefa']])) continue;   // já está no registro novo
            $dia = substr($a['quando'], 0, 10);
            if ($dia < $ini || $dia > $fim) continue;
            $d = $a['dados'];
            $out[] = array_diff_key($a, ['dados' => 1, 'chave_tarefa' => 1]) + ['para' => $a['tipo'] === 'email' ? array_merge((array)($d['para'] ?? []), (array)($d['cc'] ?? [])) : [],
                'atribuido' => (string)($d['atribuido'] ?? ''), 'projeto' => (string)($d['projeto'] ?? ''), 'acao' => (string)($d['acao'] ?? '')];
        }
        usort($out, static fn($a, $b) => strcmp($b['quando'], $a['quando']));
    }
    return $out;
}

/** Detalhe de um envio (mensagem, cópias, anexos…). */
function envreg_detalhe(array $u, $obraId, $id)
{
    if (is_string($id) && strpos($id, 'a-') === 0) {
        foreach (envreg_antigos($obraId, '') as $a) { if ($a['id'] === $id) return $a; }
        return null;
    }
    envreg_garantir();
    $l = q_global('SELECT * FROM envios_registro WHERE id = ? AND obra_id = ?', [(int)$id, (int)$obraId])->fetch();
    if (!$l || !envreg_permitido($u, $l)) return null;
    $l['dados'] = json_decode((string)$l['dados'], true) ?: [];
    foreach (['id', 'ok', 'usuario_id', 'obra_id'] as $k) $l[$k] = $l[$k] !== null ? (int)$l[$k] : null;
    $l['tarefa'] = $l['tarefa'] !== null ? (int)$l['tarefa'] : null;
    return $l;
}
