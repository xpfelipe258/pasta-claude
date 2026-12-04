<?php
// Destinos e preferências do Redmine. A credencial continua exclusivamente no arquivo privado.
function rme_paginas(callable $api, $rota, $campo)
{
    $out = []; $offset = 0;
    do {
        $r = $api($rota . (strpos($rota, '?') === false ? '?' : '&') . 'limit=100&offset=' . $offset);
        if (!is_array($r[$campo] ?? null)) throw new RuntimeException('O Redmine não retornou a lista de ' . $campo . '.', 502);
        $lista = $r[$campo]; foreach ($lista as $item) if (is_array($item)) $out[] = $item;
        $n = count($lista); $offset += $n;
        $total = isset($r['total_count']) ? (int)$r['total_count'] : null;
        $continua = $n > 0 && ($total === null ? $n === 100 : $offset < $total);
        if ($continua && $offset >= 10000) throw new RuntimeException('A lista do Redmine excedeu o limite de consulta. Nenhuma lista parcial foi usada.', 502);
    } while ($continua);
    return $out;
}

function rme_projetos(callable $api)
{
    $por = [];
    foreach (rme_paginas($api, '/projects.json', 'projects') as $p) {
        $id = (int)($p['id'] ?? 0);
        if ($id <= 0 || (int)($p['status'] ?? 1) !== 1) continue;
        $por[$id] = ['id' => $id, 'nome' => (string)($p['name'] ?? $id), 'identificador' => (string)($p['identifier'] ?? ''), 'pai_id' => (int)($p['parent']['id'] ?? 0), 'pai_nome' => (string)($p['parent']['name'] ?? '')];
    }
    foreach ($por as $id => &$p) {
        $nomes = [$p['nome']]; $atual = $p; $vistos = [$id => true]; $raiz = $id;
        while ($atual['pai_id'] && isset($por[$atual['pai_id']])) {
            $pai = $atual['pai_id'];
            if (isset($vistos[$pai])) throw new RuntimeException('A hierarquia de projetos do Redmine contém um ciclo.', 502);
            $vistos[$pai] = true; $atual = $por[$pai]; $raiz = $pai; array_unshift($nomes, $atual['nome']);
        }
        // Um projeto cujo pai não é acessível pode ser escolhido, sem conceder acesso ao pai.
        if ($atual['pai_id'] && $atual['pai_nome']) array_unshift($nomes, $atual['pai_nome']);
        $p['raiz_id'] = $raiz; $p['caminho'] = implode(' › ', $nomes);
    }
    unset($p); $out = array_values($por);
    usort($out, static fn($a, $b) => strnatcasecmp($a['caminho'], $b['caminho']));
    return $out;
}

function rme_opcoes(callable $api, $id)
{
    $id = filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!$id) throw new InvalidArgumentException('Escolha o projeto ou subprojeto de destino.');
    $p = $api('/projects/' . $id . '.json?include=trackers')['project'] ?? null;
    if (!is_array($p) || (int)($p['id'] ?? 0) !== $id || (int)($p['status'] ?? 1) !== 1) throw new RuntimeException('Projeto indisponível para a conta conectada.', 403);
    $limpar = static function ($lista, $campo = '') {
        if (!is_array($lista)) throw new RuntimeException('Não foi possível consultar as opções obrigatórias do Redmine.', 502);
        return array_values(array_map(static fn($x) => ['id' => (int)$x['id'], 'nome' => (string)$x['name']], array_filter($lista, static fn($x) => is_array($x) && !empty($x['id']) && ($x['active'] ?? true) && ($campo !== 'situacoes' || !($x['is_closed'] ?? false)))));
    };
    $usuarios = [];
    foreach (rme_paginas($api, '/projects/' . $id . '/memberships.json', 'memberships') as $m) {
        if (!empty($m['user']['id'])) $usuarios[(int)$m['user']['id']] = ['id' => (int)$m['user']['id'], 'nome' => (string)($m['user']['name'] ?? $m['user']['id'])];
    }
    $usuarios = array_values($usuarios); usort($usuarios, static fn($a, $b) => strnatcasecmp($a['nome'], $b['nome']));
    return ['projeto' => ['id' => $id, 'nome' => (string)$p['name']], 'tipos' => $limpar($p['trackers'] ?? null),
        'situacoes' => $limpar($api('/issue_statuses.json')['issue_statuses'] ?? null, 'situacoes'),
        'prioridades' => $limpar($api('/enumerations/issue_priorities.json')['issue_priorities'] ?? null), 'usuarios' => $usuarios];
}

// rdo e solicitacao: envios próprios; relatorio: botão da visualização; rel_*: botão "Enviar ao Redmine" de cada aba (destino salvo por aba).
const RME_MODULOS = ['rdo', 'solicitacao', 'relatorio', 'rel_bm', 'rel_equip', 'rel_impactos', 'rel_dp', 'rel_inspecao'];
function rme_chave($modulo, $uid)
{
    if (!in_array($modulo, RME_MODULOS, true) || (int)$uid <= 0) throw new RuntimeException('Usuário ou configuração inválida.', 403);
    return 'redmine_envio_' . $modulo . '_' . (int)$uid;
}
function rme_config_ler($modulo, $uid)
{
    $c = json_decode((string)sistema_ler(rme_chave($modulo, $uid), ''), true);
    if (!is_array($c) || empty($c['projeto_id'])) return null;
    $c['hash'] = rme_config_hash($c);
    return $c;
}
function rme_config_hash(array $c)
{
    unset($c['hash']); return hash('sha256', json_encode($c, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
}

function rme_campos_validar(callable $api, array $d)
{
    $id = filter_var($d['projeto_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!$id) throw new InvalidArgumentException('Escolha um projeto ou subprojeto no Redmine.');
    $opcoes = rme_opcoes($api, $id); $out = ['projeto_id' => $id, 'projeto_nome' => $opcoes['projeto']['nome']];
    foreach (['tracker_id' => 'tipos', 'status_id' => 'situacoes', 'priority_id' => 'prioridades', 'responsavel' => 'usuarios'] as $campo => $lista) {
        $valor = filter_var($d[$campo] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $item = null; foreach ($opcoes[$lista] as $x) if ($x['id'] === $valor) $item = $x;
        if (!$item) throw new InvalidArgumentException($campo === 'responsavel' ? 'Escolha um responsável que pertença ao projeto de destino.' : 'Confira tipo, situação e prioridade do projeto de destino.');
        $out[$campo] = $valor; $out[$campo . '_nome'] = $item['nome'];
    }
    $prazo = filter_var($d['prazo'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 365]]);
    if ($prazo === false || $prazo === null) throw new InvalidArgumentException('Informe um prazo de 0 a 365 dias.');
    $out['prazo'] = $prazo;
    foreach (['assunto' => 255, 'descricao' => 4000] as $campo => $limite) {
        $v = is_string($d[$campo] ?? null) ? trim($d[$campo]) : '';
        if ($v === '' || mb_strlen($v) > $limite) throw new InvalidArgumentException('Preencha título e descrição dentro dos limites informados.');
        $out[$campo] = $v;
    }
    return $out;
}

/** Destino conferido no Redmine (projeto acessível + tipo, situação, prioridade e responsável do projeto), sem gravar. */
function rme_destino_validar(callable $api, array $d)
{
    $raiz = (int)($d['projeto_raiz_id'] ?? 0); $destino = (int)($d['projeto_id'] ?? 0); $projeto = null;
    foreach (rme_projetos($api) as $p) if ($p['id'] === $destino && $p['raiz_id'] === $raiz) $projeto = $p;
    if (!$projeto) throw new InvalidArgumentException('O subprojeto precisa pertencer ao projeto selecionado e estar acessível à conta conectada.');
    $c = rme_campos_validar($api, $d);
    $c['projeto_raiz_id'] = $raiz; $c['projeto_caminho'] = $projeto['caminho'];
    return $c;
}

function rme_config_salvar(callable $api, $modulo, $uid, array $d)
{
    $c = rme_destino_validar($api, $d);
    $destino = $c['projeto_id'];
    $c['salvo_em'] = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    sistema_gravar(rme_chave($modulo, $uid), json_encode($c, JSON_UNESCAPED_UNICODE));
    if (function_exists('registrar_global')) registrar_global('redmine_config_envio', ['modulo' => $modulo, 'usuario' => (int)$uid, 'projeto' => $destino]);
    $c['hash'] = rme_config_hash($c); return $c;
}

function rme_acao($acao, array $d, callable $api, $modulo, $uid)
{
    if ($acao === 'config') return ['ok' => true, 'config' => rme_config_ler($modulo, $uid)];
    if ($acao === 'projetos') return ['ok' => true, 'projetos' => rme_projetos($api)];
    if ($acao === 'opcoes') return ['ok' => true] + rme_opcoes($api, $d['projeto_id'] ?? 0);
    if ($acao === 'config_salvar') return ['ok' => true, 'config' => rme_config_salvar($api, $modulo, $uid, $d)];
    if ($acao === 'validar') return ['ok' => true, 'config' => rme_destino_validar($api, $d)];   // "definir o envio agora": confere sem salvar
    if ($acao === 'config_excluir') { sistema_gravar(rme_chave($modulo, $uid), ''); return ['ok' => true, 'config' => null]; }
    return null;
}

function rme_config_envio(callable $api, $modulo, $uid, $hash)
{
    $c = rme_config_ler($modulo, $uid);
    if (!$c) throw new RuntimeException('Configure o envio ao Redmine antes de enviar.', 409);
    if (!is_string($hash) || !hash_equals($c['hash'], $hash)) throw new RuntimeException('A configuração de envio mudou. Confira novamente o destino antes de enviar.', 409);
    // Revalida as permissões e os membros no envio, mesmo se a configuração já estava salva.
    return rme_campos_validar($api, $c) + $c;
}

function rme_texto($modelo, array $valores, $limite)
{
    return mb_substr(strtr($modelo, $valores), 0, $limite);
}
