<?php
// Remessas em aberto: tarefas abertas no projeto "ORDEM DE EMBARQUE - 198" do Redmine, com os PDFs anexados.
// O sistema lê o Redmine pela conta do sistema (rdo_redmine.private.ini) no máximo a cada 90 s e guarda a lista na obra.
// Tarefa nova vira alerta na tela "Tarefas a fazer" para os usuários escolhidos (padrão: Marcos e Felipe).
// Configuração em obra_config: rao_cfg = {projeto, projeto_id, usuarios:[ids]|null, desde}; rao_cache = lista lida;
// rao_lidos = {id do usuário: [ids das tarefas já vistas]}.
require_once __DIR__ . '/redmine_conta.php';

const RAO_PROJETO_PADRAO = 'ORDEM DE EMBARQUE - 198';
const RAO_INTERVALO = 90;   // segundos entre leituras do Redmine

function rao_json_ler($chave, $padrao)
{
    $v = json_decode((string)sistema_ler($chave, ''), true);
    return is_array($v) ? $v : $padrao;
}
function rao_json_gravar($chave, $v) { sistema_gravar($chave, json_encode($v, JSON_UNESCAPED_UNICODE)); }

function rao_cfg()
{
    $c = rao_json_ler('rao_cfg', []);
    $c['projeto'] = trim((string)($c['projeto'] ?? '')) ?: RAO_PROJETO_PADRAO;
    $c['projeto_id'] = (int)($c['projeto_id'] ?? 0);
    $c['usuarios'] = isset($c['usuarios']) && is_array($c['usuarios']) ? array_values(array_map('intval', $c['usuarios'])) : null;
    if (empty($c['desde'])) {   // ao ligar: só alertam as tarefas abertas a partir de 2 dias antes
        $c['desde'] = (new DateTimeImmutable('-2 days', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
        rao_json_gravar('rao_cfg', $c);
    }
    return $c;
}

/** Usuários ativos que podem receber o alerta (com acesso à obra ou administradores). */
function rao_usuarios_obra()
{
    $obra = (int)obra_atual_id();
    $l = q_global("SELECT u.id, u.login, u.nome, u.perfil FROM usuarios u WHERE u.ativo = 1 AND (u.perfil = 'admin' OR EXISTS (SELECT 1 FROM usuarios_obras uo WHERE uo.usuario_id = u.id AND uo.obra_id = ?)) ORDER BY u.nome", [$obra])->fetchAll();
    return array_map(fn($u) => ['id' => (int)$u['id'], 'nome' => (string)$u['nome'], 'login' => (string)$u['login']], $l);
}

/** Quem recebe o alerta: o escolhido na configuração ou, sem escolha, quem tem "Marcos" ou "Felipe" no nome ou no login. */
function rao_alvos(array $cfg)
{
    if ($cfg['usuarios'] !== null) return $cfg['usuarios'];
    $ids = [];
    foreach (rao_usuarios_obra() as $u) {
        if (preg_match('/marcos|felipe/i', $u['nome'] . ' ' . $u['login'])) $ids[] = $u['id'];
    }
    return $ids;
}

function rao_chave()
{
    $c = rmc_ini();
    return function_exists('curl_init') && rmc_chave_valida($c['chave']) ? $c['chave'] : '';
}

/** GET no Redmine (JSON). Devolve [status, dados]. */
function rao_get($chave, $rota)
{
    $curl = curl_init(rmc_base() . $rota);
    curl_setopt_array($curl, [CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $chave, 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 12]);
    $r = curl_exec($curl);
    $st = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    $d = json_decode((string)$r, true);
    return [$st, is_array($d) ? $d : []];
}

function rao_norm($s)
{
    $s = mb_strtoupper(trim((string)$s), 'UTF-8');
    $s = strtr($s, ['Á' => 'A', 'À' => 'A', 'Ã' => 'A', 'Â' => 'A', 'É' => 'E', 'Ê' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Õ' => 'O', 'Ô' => 'O', 'Ú' => 'U', 'Ç' => 'C']);
    return trim(preg_replace('/[^A-Z0-9]+/', ' ', $s));
}

/** Acha o projeto pelo nome (exato, sem acento/pontuação; senão o que contém todas as palavras). */
function rao_achar_projeto($chave, $nome)
{
    $alvo = rao_norm($nome);
    $palavras = array_filter(explode(' ', $alvo));
    $parecido = null;
    for ($off = 0; $off < 1500; $off += 100) {
        [$st, $d] = rao_get($chave, '/projects.json?limit=100&offset=' . $off);
        if ($st !== 200) throw new RuntimeException($st === 401 ? 'O Redmine não aceitou a chave da conta do sistema.' : 'O Redmine não respondeu (HTTP ' . $st . ').');
        foreach ((array)($d['projects'] ?? []) as $p) {
            $n = rao_norm($p['name'] ?? '');
            if ($n === $alvo) return ['id' => (int)$p['id'], 'nome' => (string)$p['name']];
            if (!$parecido && $palavras && !array_diff($palavras, explode(' ', $n))) $parecido = ['id' => (int)$p['id'], 'nome' => (string)$p['name']];
        }
        if ($off + 100 >= (int)($d['total_count'] ?? 0)) break;
    }
    if ($parecido) return $parecido;
    throw new RuntimeException('Projeto "' . $nome . '" não encontrado no Redmine (ou a conta do sistema não é membro dele).');
}

function rao_data_br($iso)
{
    if (!$iso) return '';
    try { return (new DateTimeImmutable($iso))->setTimezone(new DateTimeZone('America/Sao_Paulo'))->format('Y-m-d H:i:s'); }
    catch (Throwable $e) { return ''; }
}

function rao_pdfs(array $anexos)
{
    $out = [];
    foreach ($anexos as $a) {
        $nome = (string)($a['filename'] ?? '');
        if (!preg_match('/\.pdf$/i', $nome) && stripos((string)($a['content_type'] ?? ''), 'pdf') === false) continue;
        $out[] = ['id' => (int)($a['id'] ?? 0), 'nome' => mb_substr($nome, 0, 160), 'tam' => (int)($a['filesize'] ?? 0), 'em' => rao_data_br($a['created_on'] ?? '')];
    }
    return $out;
}

/** Lê o Redmine (no máximo a cada RAO_INTERVALO s, ou já com $forcar) e devolve a lista guardada. */
function rao_sincronizar($forcar = false)
{
    $cache = rao_json_ler('rao_cache', []);
    $idade = time() - (int)($cache['ts'] ?? 0);
    if ($idade < ($forcar ? 15 : RAO_INTERVALO)) return $cache;
    $dir = __DIR__ . '/../dados_obras';
    $lock = @fopen($dir . '/_rao_' . (int)obra_atual_id() . '.lock', 'c');
    if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) { fclose($lock); return $cache; }   // outro pedido já está lendo
    try {
        $cfg = rao_cfg();
        $chave = rao_chave();
        if ($chave === '') throw new RuntimeException('A conta do sistema no Redmine não está configurada no servidor.');
        if (!$cfg['projeto_id']) {
            $p = rao_achar_projeto($chave, $cfg['projeto']);
            $cfg['projeto_id'] = $p['id']; $cfg['projeto_nome'] = $p['nome'];
            rao_json_gravar('rao_cfg', $cfg);
        }
        [$st, $d] = rao_get($chave, '/issues.json?' . http_build_query(['project_id' => $cfg['projeto_id'], 'status_id' => 'open', 'sort' => 'id:desc', 'limit' => 100, 'include' => 'attachments']));
        if ($st === 404) { $cfg['projeto_id'] = 0; rao_json_gravar('rao_cfg', $cfg); throw new RuntimeException('O projeto do Redmine mudou. Tente de novo.'); }
        if ($st !== 200) throw new RuntimeException($st === 401 ? 'O Redmine não aceitou a chave da conta do sistema.' : ($st === 403 ? 'A conta do sistema não tem acesso ao projeto ' . $cfg['projeto'] . '.' : 'O Redmine não respondeu (HTTP ' . $st . ').'));
        $antes = [];
        foreach ((array)($cache['tarefas'] ?? []) as $t) $antes[(int)$t['id']] = $t;
        $lista = []; $detalhes = 0;
        foreach ((array)($d['issues'] ?? []) as $i) {
            $id = (int)($i['id'] ?? 0);
            if (!$id) continue;
            if (array_key_exists('attachments', $i)) $pdfs = rao_pdfs((array)$i['attachments']);
            elseif (isset($antes[$id]) && ($antes[$id]['atualizada'] ?? '') === rao_data_br($i['updated_on'] ?? '')) $pdfs = $antes[$id]['pdfs'];
            elseif ($detalhes < 15) { $detalhes++; [$s2, $d2] = rao_get($chave, '/issues/' . $id . '.json?include=attachments'); $pdfs = rao_pdfs((array)($d2['issue']['attachments'] ?? [])); }
            else $pdfs = $antes[$id]['pdfs'] ?? [];
            $lista[] = ['id' => $id, 'assunto' => mb_substr((string)($i['subject'] ?? ''), 0, 250), 'situacao' => (string)($i['status']['name'] ?? ''),
                'tipo' => (string)($i['tracker']['name'] ?? ''), 'autor' => (string)($i['author']['name'] ?? ''), 'responsavel' => (string)($i['assigned_to']['name'] ?? ''),
                'criada' => rao_data_br($i['created_on'] ?? ''), 'atualizada' => rao_data_br($i['updated_on'] ?? ''),
                'descricao' => mb_substr(trim(strip_tags((string)($i['description'] ?? ''))), 0, 400), 'pdfs' => $pdfs];
        }
        $cache = ['ts' => time(), 'em' => (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s'),
            'projeto_id' => $cfg['projeto_id'], 'projeto' => $cfg['projeto_nome'] ?? $cfg['projeto'], 'tarefas' => $lista, 'erro' => ''];
    } catch (Throwable $e) {
        $cache['ts'] = time() - RAO_INTERVALO + 30;   // tenta de novo em 30 s
        $cache['erro'] = $e->getMessage();
    } finally {
        if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    }
    rao_json_gravar('rao_cache', $cache);
    return $cache;
}

/** Tarefas novas ainda não vistas pelo usuário (só para quem recebe o alerta). */
function rao_alertas(array $u, array $cache, array $cfg)
{
    if (!in_array((int)$u['id'], rao_alvos($cfg), true)) return [];
    $lidos = rao_json_ler('rao_lidos', []);
    $vistos = array_map('intval', (array)($lidos[(string)$u['id']] ?? []));
    $out = [];
    foreach ((array)($cache['tarefas'] ?? []) as $t) {
        if (($t['criada'] ?? '') >= $cfg['desde'] && !in_array((int)$t['id'], $vistos, true)) $out[] = (int)$t['id'];
    }
    return $out;
}

function rao_marcar_lido(array $u, array $ids)
{
    $lidos = rao_json_ler('rao_lidos', []);
    $k = (string)$u['id'];
    $atuais = array_map('intval', (array)($lidos[$k] ?? []));
    $lidos[$k] = array_slice(array_values(array_unique(array_merge($atuais, array_map('intval', $ids)))), -500);
    rao_json_gravar('rao_lidos', $lidos);
}
