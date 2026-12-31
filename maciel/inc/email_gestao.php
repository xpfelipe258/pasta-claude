<?php
// Caixa da gestão (2026-12-20, pedido: "preciso que todos os envios, mensagens, apareçam na caixa de e-mail da MTEC gestão,
// quando alguém responder não conformidade, prazos ultrapassados…").
// 1) Todo e-mail que o sistema manda (RDO, solicitações, cadastros…) leva uma CÓPIA OCULTA para a caixa da gestão
//    (uma só por assunto em cada pedido; e-mails de senha e de confirmação de e-mail nunca levam cópia).
// 2) Cada evento de Qualidade e de Tarefas (inclusive mensagens do Mural) manda UM aviso próprio para a gestão, mesmo
//    quando ninguém mais recebeu (ex.: a pessoa desligou os avisos ou não tem e-mail).
// 3) Uma vez por dia (primeiro acesso depois das 07:00 de Brasília) vai o "Resumo diário de prazos": NCs com prazo vencido,
//    NCs respondidas aguardando aprovação, tarefas atrasadas, ações de segurança atrasadas e documentos de equipamento vencidos.
// Configuração em config_global.email_gestao = {"email": "...", "resumo": 1} (Painel administrativo › Configurações).

const EMAIL_GESTAO_PADRAO = 'gestao@mtecengenharia.net';

function email_gestao_cfg($recarregar = false)
{
    static $c = null;
    if ($c !== null && !$recarregar) { return $c; }
    $j = config() ? json_decode((string)global_ler('email_gestao', ''), true) : null;
    $j = is_array($j) ? $j : [];
    $email = array_key_exists('email', $j) ? trim((string)$j['email']) : EMAIL_GESTAO_PADRAO;
    $email = filter_var($email, FILTER_VALIDATE_EMAIL) ? mb_strtolower($email, 'UTF-8') : '';
    // copias: cópia oculta de cada e-mail e aviso de cada evento (desde 31/12/2026 desligado por padrão: vai o resumo semanal)
    $c = ['email' => $email, 'resumo' => !array_key_exists('resumo', $j) || !empty($j['resumo']),
        'copias' => !empty($j['copias']), 'semanal' => !array_key_exists('semanal', $j) || !empty($j['semanal'])];
    return $c;
}

function email_gestao_endereco()
{
    return email_gestao_cfg()['email'];
}

/** Caixa que recebe a cópia de cada e-mail e o aviso de cada evento ('' quando a gestão escolheu só o resumo semanal). */
function email_gestao_copia_endereco()
{
    $c = email_gestao_cfg();
    return $c['copias'] ? $c['email'] : '';
}

function email_gestao_salvar(array $p)
{
    $email = mb_strtolower(trim((string)($p['gestao_email'] ?? '')), 'UTF-8');
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Informe um e-mail válido para a caixa da gestão (ou deixe em branco para desligar as cópias).');
    }
    global_gravar('email_gestao', json_encode(['email' => $email, 'resumo' => !empty($p['gestao_resumo']) ? 1 : 0,
        'copias' => !empty($p['gestao_copias']) ? 1 : 0, 'semanal' => !empty($p['gestao_semanal']) ? 1 : 0], JSON_UNESCAPED_UNICODE));
    return email_gestao_cfg(true);
}

/** Controla a cópia: uma só por assunto em cada pedido (vários destinatários com o mesmo aviso = uma cópia). */
function email_gestao_copiado($assunto, $marcar = false)
{
    static $feitos = [];
    $k = mb_strtolower(trim((string)$assunto), 'UTF-8');
    $ja = isset($feitos[$k]);
    if ($marcar) { $feitos[$k] = 1; }
    return $ja;
}

/** Aviso só para a gestão, enviado depois de a resposta ir para a tela. $linhas = texto (uma linha por item). */
function email_gestao_evento($assunto, array $linhas, $tipo = 'evento')
{
    $para = email_gestao_copia_endereco();
    if ($para === '') { return false; }
    $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $assunto = trim((string)$assunto) . ' - ' . $sistema;
    $obra = function_exists('obra_info') ? (string)(obra_info()['nome'] ?? '') : '';
    $quando = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('d/m/Y H:i');
    $msg = implode("\n", array_merge(['Aviso para a gestão' . ($obra !== '' ? ' · ' . $obra : '') . ' · ' . $quando . ' (Brasília)', ''], $linhas,
        ['', 'Este aviso vai para a caixa da gestão. Para mudar a caixa ou desligar: Painel administrativo › Configurações › E-mail de envio do sistema.']));
    register_shutdown_function(function () use ($para, $assunto, $msg, $tipo) {
        if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); }
        try {
            $ok = enviar_email_sistema($para, $assunto, $msg, false);
            registrar_global('email_gestao', ['tipo' => $tipo, 'assunto' => $assunto, 'ok' => (bool)$ok]);
        } catch (Throwable $e) { /* falha de e-mail nunca atrapalha o sistema */ }
    });
    return true;
}

// ---- Resumo diário de prazos vencidos -------------------------------------------------------------------------------
/** Chamado em cada pedido da API (custa uma consulta). Dispara o resumo uma vez por dia, depois das 07:00 de Brasília. */
function email_gestao_resumo_agendar()
{
    try {
        $agora = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
        if ((int)$agora->format('G') < 7) { return; }
        $hoje = $agora->format('Y-m-d');
        $cfg = email_gestao_cfg();
        if ($cfg['email'] === '') { return; }
        $diario = $cfg['resumo'] && (string)global_ler('email_gestao_resumo_dia', '') !== $hoje;
        $semanal = false;
        if ($cfg['semanal'] && function_exists('rsem_periodo')) {
            [$ini] = rsem_periodo($hoje);
            $ult = (string)global_ler('email_gestao_semanal_ini', '');
            $semanal = $ult === '' ? (int)$agora->format('N') === 1 : $ult < $ini;   // primeira vez: só na segunda-feira
        }
        if (!$diario && !$semanal) { return; }
        register_shutdown_function(function () use ($hoje, $diario, $semanal) {
            if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); }
            if ($diario) { try { email_gestao_resumo_enviar($hoje); } catch (Throwable $e) { error_log('resumo de prazos: ' . $e->getMessage()); } }
            if ($semanal) { try { rsem_enviar($hoje); } catch (Throwable $e) { error_log('resumo semanal: ' . $e->getMessage()); } }
        });
    } catch (Throwable $e) { /* nunca atrapalha o pedido */ }
}

/** Monta e envia o resumo do dia (trava por arquivo para dois acessos simultâneos não mandarem duas vezes). */
function email_gestao_resumo_enviar($hoje, $forcar = false)
{
    $dir = __DIR__ . '/../dados_obras';
    if (!is_dir($dir)) { @mkdir($dir, 0755, true); }
    $fp = @fopen($dir . '/_resumo_prazos.lock', 'c');
    if ($fp && !flock($fp, LOCK_EX | LOCK_NB)) { fclose($fp); return null; }
    try {
        if (!$forcar && (string)global_ler('email_gestao_resumo_dia', '') === $hoje) { return null; }
        global_gravar('email_gestao_resumo_dia', $hoje);
        $r = email_gestao_resumo_montar($hoje);
        if ($r['total'] === 0 && !$forcar) {
            registrar_global('email_gestao', ['tipo' => 'resumo', 'dia' => $hoje, 'itens' => 0]);
            return $r;
        }
        $para = email_gestao_endereco();
        $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
        $ok = $para !== '' && enviar_email_sistema($para, 'Resumo diário de prazos (' . $r['total'] . ' pendência' . ($r['total'] === 1 ? '' : 's') . ') - ' . tarefa_data_br($hoje) . ' - ' . $sistema, $r['texto'], false);
        registrar_global('email_gestao', ['tipo' => 'resumo', 'dia' => $hoje, 'itens' => $r['total'], 'ok' => (bool)$ok]);
        $r['ok'] = (bool)$ok;
        return $r;
    } finally {
        if ($fp) { flock($fp, LOCK_UN); fclose($fp); }
    }
}

function email_gestao_resumo_montar($hoje)
{
    $dias = function ($d) use ($hoje) {
        $a = new DateTimeImmutable(substr((string)$d, 0, 10));
        $b = new DateTimeImmutable($hoje);
        return (int)$a->diff($b)->format('%a');
    };
    $obras = [];
    foreach (q_global("SELECT id, nome FROM obras WHERE status = 'ativa'")->fetchAll() as $o) { $obras[(int)$o['id']] = $o['nome']; }
    $blocos = [];
    $total = 0;
    $bloco = function ($titulo, array $itens) use (&$blocos, &$total) {
        if (!$itens) { return; }
        $total += count($itens);
        $blocos[] = $titulo . ' (' . count($itens) . ')';
        foreach ($itens as $l) { $blocos[] = '  • ' . $l; }
        $blocos[] = '';
    };
    $ids = array_keys($obras);
    $marc = $ids ? implode(',', array_fill(0, count($ids), '?')) : '0';
    $obraNome = fn($id) => $obras[(int)$id] ?? ('obra ' . (int)$id);
    $multi = count($obras) > 1;

    // Não conformidades com prazo de resposta vencido (aguardando resposta ou em andamento)
    try {
        $itens = [];
        foreach (q_global("SELECT obra_id, codigo, titulo, empresa, local, prazo FROM nao_conformidades WHERE obra_id IN ($marc) AND situacao IN ('aberta','andamento') AND prazo IS NOT NULL AND prazo <> '' AND prazo < ? ORDER BY prazo, codigo", array_merge($ids, [$hoje]))->fetchAll() as $n) {
            $itens[] = $n['codigo'] . ' · ' . implode(' + ', nc_empresas_da($n['empresa'])) . ' · ' . $n['titulo'] . ($n['local'] ? ' (' . $n['local'] . ')' : '')
                . ' · prazo ' . tarefa_data_br($n['prazo']) . ', atrasada há ' . $dias($n['prazo']) . ' dia(s)' . ($multi ? ' · ' . $obraNome($n['obra_id']) : '');
        }
        $bloco('NÃO CONFORMIDADES COM PRAZO DE RESPOSTA VENCIDO', $itens);
        $itens = [];
        foreach (q_global("SELECT obra_id, codigo, titulo, empresa, respondida_em, respondida_por FROM nao_conformidades WHERE obra_id IN ($marc) AND situacao = 'respondida' ORDER BY respondida_em, codigo", $ids)->fetchAll() as $n) {
            $itens[] = $n['codigo'] . ' · ' . implode(' + ', nc_empresas_da($n['empresa'])) . ' · ' . $n['titulo'] . ' · respondida'
                . ($n['respondida_por'] ? ' por ' . $n['respondida_por'] : '') . ($n['respondida_em'] ? ' em ' . tarefa_data_br($n['respondida_em']) : '') . ($multi ? ' · ' . $obraNome($n['obra_id']) : '');
        }
        $bloco('NÃO CONFORMIDADES RESPONDIDAS AGUARDANDO APROVAÇÃO', $itens);
        $itens = [];
        foreach (q_global("SELECT obra_id, codigo, titulo, empresa, prazo FROM nao_conformidades WHERE obra_id IN ($marc) AND situacao IN ('aberta','andamento') AND prazo = ? ORDER BY codigo", array_merge($ids, [$hoje]))->fetchAll() as $n) {
            $itens[] = $n['codigo'] . ' · ' . implode(' + ', nc_empresas_da($n['empresa'])) . ' · ' . $n['titulo'] . ($multi ? ' · ' . $obraNome($n['obra_id']) : '');
        }
        $bloco('NÃO CONFORMIDADES QUE VENCEM HOJE', $itens);
    } catch (Throwable $e) { /* tabela ausente em banco antigo */ }

    // Tarefas atrasadas (globais)
    try {
        $itens = [];
        foreach (q_global("SELECT t.codigo, t.titulo, t.data_fim, t.status, u.nome AS resp FROM tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id WHERE t.status IN ('pendente','andamento') AND t.data_fim IS NOT NULL AND t.data_fim < ? ORDER BY t.data_fim", [$hoje])->fetchAll() as $t) {
            $itens[] = ($t['codigo'] ?: 'tarefa') . ' · ' . $t['titulo'] . ' · responsável ' . ($t['resp'] ?: '—') . ' · prazo ' . tarefa_data_br($t['data_fim']) . ', atrasada há ' . $dias($t['data_fim']) . ' dia(s)';
        }
        $bloco('TAREFAS ATRASADAS', $itens);
    } catch (Throwable $e) {}

    // SESMT: desvios/incidentes com ação atrasada
    try {
        $itens = [];
        foreach (q_global("SELECT obra_id, empresa, titulo, descricao, prazo FROM sesmt_desvios WHERE obra_id IN ($marc) AND prazo IS NOT NULL AND prazo <> '' AND prazo < ? AND (conclusao IS NULL OR conclusao = '') ORDER BY prazo", array_merge($ids, [$hoje]))->fetchAll() as $d) {
            $t = trim((string)($d['titulo'] ?: mb_substr((string)$d['descricao'], 0, 80)));
            $itens[] = ($d['empresa'] ?: 'sem empresa') . ' · ' . $t . ' · prazo ' . tarefa_data_br($d['prazo']) . ', atrasada há ' . $dias($d['prazo']) . ' dia(s)' . ($multi ? ' · ' . $obraNome($d['obra_id']) : '');
        }
        $bloco('SESMT — AÇÕES DE DESVIOS E INCIDENTES ATRASADAS', $itens);
    } catch (Throwable $e) {}

    // Documentos de equipamento vencidos
    try {
        $itens = [];
        foreach (q_global("SELECT d.obra_id, d.tipo, d.descricao, d.validade, e.equipamento FROM equipamento_docs d LEFT JOIN equipamentos e ON e.id = d.equip_id WHERE d.obra_id IN ($marc) AND d.validade IS NOT NULL AND d.validade <> '' AND d.validade < ? ORDER BY d.validade", array_merge($ids, [$hoje]))->fetchAll() as $d) {
            $itens[] = ($d['equipamento'] ?: 'equipamento') . ' · ' . $d['tipo'] . ($d['descricao'] ? ' (' . $d['descricao'] . ')' : '') . ' · venceu em ' . tarefa_data_br($d['validade']) . ($multi ? ' · ' . $obraNome($d['obra_id']) : '');
        }
        $bloco('DOCUMENTOS DE EQUIPAMENTO VENCIDOS', $itens);
    } catch (Throwable $e) {}

    $link = url_base_sistema() . '/index.php';
    $texto = implode("\n", array_merge(['Resumo diário de prazos · ' . tarefa_data_br($hoje) . ' (Brasília)', ''],
        $total ? $blocos : ['Nenhum prazo vencido hoje.', ''],
        ['Abrir o sistema: ' . $link, '', 'Este resumo vai uma vez por dia para a caixa da gestão. Para mudar a caixa ou desligar: Painel administrativo › Configurações › E-mail de envio do sistema.']));
    return ['total' => $total, 'texto' => $texto];
}

require_once __DIR__ . '/resumo_semanal.php';
