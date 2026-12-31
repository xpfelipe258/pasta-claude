<?php
// Resumo semanal da gestão (2026-12-31, pedido: "para não encher a caixa, eu preciso que seja enviado um resumo semanal de todo uso
// do sistema, por obra, em formato executivo, o que foi feito, dentro daquela semana, o que tá em aberto, o que foi fechado").
// UM e-mail por semana para a caixa da gestão (segunda-feira, primeiro acesso depois das 07:00 de Brasília) com uma seção por obra:
// FEITO na semana (produção medida, lançamentos, apontamentos, efetivo, RDO, equipamentos, envios, uso do sistema por pessoa),
// FECHADO na semana (NCs concluídas, impactos solucionados, BMs fechados, desvios concluídos) e EM ABERTO (NCs, impactos, desvios,
// solicitações) + as tarefas (que não são de uma obra só). Semana = segunda a domingo da semana anterior.
// Junto, a caixa da gestão pode deixar de receber a cópia de cada e-mail e o aviso de cada evento (config_global.email_gestao.copias).

/** Segunda e domingo da semana anterior à data $ref (AAAA-MM-DD). */
function rsem_periodo($ref)
{
    $d = new DateTimeImmutable(substr((string)$ref, 0, 10), new DateTimeZone('America/Sao_Paulo'));
    $seg = $d->modify('-' . ((int)$d->format('N') - 1) . ' days')->modify('-7 days');
    return [$seg->format('Y-m-d'), $seg->modify('+6 days')->format('Y-m-d')];
}

/** Até $max itens; o resto vira "… e mais N". */
function rsem_lista(array $itens, $max = 10)
{
    $itens = array_values($itens);
    return count($itens) > $max ? array_merge(array_slice($itens, 0, $max), ['… e mais ' . (count($itens) - $max)]) : $itens;
}

function rsem_n($v, $c = 0) { return number_format((float)$v, $c, ',', '.'); }
function rsem_rs($v) { return 'R$ ' . number_format((float)$v, 2, ',', '.'); }

/** Nome amigável de cada ação do histórico (o resto aparece como veio). */
function rsem_acao_nome($acao, $detalhe)
{
    $acao = (string)$acao;
    if ($acao === 'registro') {
        $t = (string)((json_decode((string)$detalhe, true) ?: [])['tabela'] ?? '');
        $tab = ['rdo_dias' => 'RDO (observações e clima)', 'rdo_fotos' => 'RDO (fotos)', 'usos' => 'Uso de equipamentos', 'dp_efetivo' => 'Efetivo (Pessoal)',
            'equipamentos' => 'Cadastro de equipamentos', 'materiais' => 'Cadastro de materiais', 'bm_atividades' => 'Catálogo de atividades (BM)',
            'bm_periodos' => 'Períodos de medição (BM)', 'bm_deducoes' => 'Descontos do BM', 'bm_apontamentos' => 'Lançamentos do BM', 'cliente' => 'Cronograma do cliente',
            'metas' => 'Metas', 'movimentos' => 'Movimentos de estoque'];
        return $tab[$t] ?? ($t !== '' ? 'Cadastro · ' . $t : 'Cadastros');
    }
    $nomes = ['producao' => 'Lançamentos de produção', 'apontamento' => 'Apontar montagem', 'apontamento-pecas' => 'Apontar montagem (peças)', 'impacto' => 'Impactos',
        'qualidade' => 'Qualidade (não conformidades)', 'planos' => 'Planejamento 5W2H', 'plano_salvo' => 'Planejamento 5W2H', 'bm/fechar' => 'Fechamento de BM', 'bm/reabrir' => 'Reabertura de BM',
        'bm/transferir' => 'Transferência de saldo (BM)', 'estoque-planilha/remessa' => 'Remessas', 'estoque-planilha/consumo' => 'Consumo físico', 'estoque-planilha/material' => 'Materiais',
        'estoque-planilha/consumo-celula' => 'Consumo físico', 'estoque-planilha/consumo-semana' => 'Consumo físico', 'rdo/validar' => 'Validação do RDO', 'vinculos' => 'Vínculos de material',
        'fixadores-atividade' => 'Vínculos de material', 'cronograma-importado' => 'Cronograma importado', 'ifc-auditoria' => 'Auditoria do IFC', 'projecao-config' => 'Projeção físico-financeira'];
    return $nomes[$acao] ?? $acao;
}

/** Dados da semana de uma obra. Cada bloco falha sozinho (tabela que não existe numa instalação antiga não derruba o resumo). */
function rsem_obra(array $obra, $ini, $fim, $hoje)
{
    require_once __DIR__ . '/dash_obras.php';
    $id = (int)$obra['id'];
    $antes = obra_override();
    obra_override($id);
    $r = ['id' => $id, 'nome' => (string)$obra['nome'], 'feito' => [], 'fechado' => [], 'aberto' => [], 'uso' => [], 'movimento' => 0,
        'kpi' => ['fechados' => 0, 'nc_aberto' => 0, 'nc_vencidas' => 0, 'imp_aberto' => 0]];
    $iniH = $ini . ' 00:00:00'; $fimH = $fim . ' 23:59:59';
    $add = static function (&$lista, $titulo, $valor, array $itens = []) { $lista[] = ['t' => $titulo, 'v' => $valor, 'itens' => $itens]; };
    try {
        // Produção medida (mesma conta do Painel financeiro e da Medição: avanço × valor do item, antes dos descontos)
        try {
            $vesp = (new DateTimeImmutable($ini))->modify('-1 day')->format('Y-m-d');
            $m = dashobras_medicao($id, [$vesp, $fim]);
            if (empty($m['vazio'])) {
                $a = $m['por_data'][$fim] ?? null; $b = $m['por_data'][$vesp] ?? null;
                if ($a && $b) {
                    $sem = round($a['medido'] - $b['medido'], 2);
                    $add($r['feito'], 'Produção medida na semana', rsem_rs($sem) . ' · acumulado ' . rsem_n($a['pct'], 1) . '% do contrato (' . rsem_rs($a['medido']) . ' de ' . rsem_rs($a['contrato']) . ')');
                    $r['medido_semana'] = $sem;
                    if (abs($sem) >= 0.01) $r['movimento']++;
                }
            }
        } catch (Throwable $e) { }
        // Lançamentos: grade de produção por serviço + lançamentos do catálogo do BM
        try {
            $itens = [];
            foreach (q_global('SELECT e.nome AS emp, s.nome AS serv, SUM(p.valor_num) AS q FROM producao p JOIN empresas e ON e.id = p.empresa_id AND e.obra_id = p.obra_id JOIN servicos s ON s.empresa_id = p.empresa_id AND s.col = p.col AND s.obra_id = p.obra_id WHERE p.obra_id = ? AND p.data >= ? AND p.data <= ? AND p.valor_num IS NOT NULL GROUP BY e.nome, s.nome', [$id, $ini, $fim])->fetchAll() as $l) {
                if (abs((float)$l['q']) < 0.0001) continue;
                $itens[] = $l['emp'] . ' · ' . $l['serv'] . ': ' . rsem_n($l['q'], 2);
            }
            $ativ = [];
            foreach (q('SELECT codigo, atividade, unidade, controle FROM bm_atividades')->fetchAll() as $a) $ativ[$a['codigo']] = $a;
            foreach (q('SELECT empresa, codigo, SUM(quantidade) AS q FROM bm_apontamentos WHERE data >= ? AND data <= ? GROUP BY empresa, codigo', [$ini, $fim])->fetchAll() as $l) {
                if (abs((float)$l['q']) < 0.0001) continue;
                $a = $ativ[$l['codigo']] ?? null;
                if ($a && trim((string)$a['controle']) !== '') continue;   // já está na grade
                $itens[] = $l['empresa'] . ' · ' . ($a ? $a['atividade'] : $l['codigo']) . ' (' . $l['codigo'] . '): ' . rsem_n($l['q'], 2) . ($a && $a['unidade'] ? ' ' . $a['unidade'] : '');
            }
            if ($itens) { sort($itens); $add($r['feito'], 'Atividades com produção lançada', count($itens), rsem_lista($itens, 15)); $r['movimento']++; }
        } catch (Throwable $e) { }
        // Apontamentos de montagem
        try {
            $tipos = ['JOIST' => 'joists', 'VIGA' => 'vigas', 'CONTRAV' => 'contraventamentos', 'FECHAMENTO' => 'trechos de fechamento', 'MARQUISE' => 'trechos de marquise',
                'TELHA' => 'telhas da cobertura', 'PERFILAGEM' => 'faixas de perfilagem', 'TELHAFECH' => 'apontamentos de telha de fechamento', 'PECA' => 'peças (mapa do IFC)'];
            $itens = []; $tot = 0;
            foreach (q('SELECT tipo, COUNT(*) AS n, SUM(qtd) AS q FROM apontamentos WHERE data >= ? AND data <= ? GROUP BY tipo', [$ini, $fim])->fetchAll() as $l) {
                $tot += (int)$l['n'];
                $itens[] = rsem_n($l['n']) . ' ' . ($tipos[strtoupper((string)$l['tipo'])] ?? strtolower((string)$l['tipo']));
            }
            if ($tot) { $add($r['feito'], 'Apontamentos de montagem', rsem_n($tot), $itens); $r['movimento']++; }
        } catch (Throwable $e) { }
        // Efetivo
        try {
            $dias = []; $porEmp = [];
            foreach (q('SELECT data, empresa, SUM(quantidade) AS q FROM dp_efetivo WHERE data >= ? AND data <= ? GROUP BY data, empresa', [$ini, $fim])->fetchAll() as $l) {
                $dias[$l['data']] = ($dias[$l['data']] ?? 0) + (float)$l['q'];
                $porEmp[$l['empresa']] = max($porEmp[$l['empresa']] ?? 0, (float)$l['q']);
            }
            if ($dias) {
                arsort($porEmp);
                $add($r['feito'], 'Efetivo', 'média ' . rsem_n(array_sum($dias) / count($dias), 1) . ' pessoas/dia · pico ' . rsem_n(max($dias)) . ' · ' . count($dias) . ' dia(s) lançado(s)',
                    array_map(static fn($e, $q) => $e . ': pico ' . rsem_n($q), array_keys($porEmp), $porEmp));
                $r['movimento']++;
            }
        } catch (Throwable $e) { }
        // RDO
        try {
            $val = json_decode((string)sistema_ler('rdo_validados', '{}'), true) ?: [];
            $nVal = count(array_filter(array_keys($val), static fn($d) => $d >= $ini && $d <= $fim));
            $nDias = (int)q('SELECT COUNT(*) FROM rdo_dias WHERE data >= ? AND data <= ?', [$ini, $fim])->fetchColumn();
            $nFotos = (int)q('SELECT COUNT(*) FROM rdo_fotos WHERE data >= ? AND data <= ?', [$ini, $fim])->fetchColumn();
            if ($nVal || $nDias || $nFotos) { $add($r['feito'], 'Relatório diário (RDO)', $nVal . ' dia(s) validado(s) · ' . $nDias . ' dia(s) preenchido(s) · ' . $nFotos . ' foto(s)'); $r['movimento']++; }
        } catch (Throwable $e) { }
        // Equipamentos
        try {
            $u = q('SELECT COUNT(*) AS n, SUM(custo) AS c, SUM(custo_combustivel) AS cc, SUM(litros) AS l, COUNT(DISTINCT equipamento) AS eq FROM usos WHERE data >= ? AND data <= ?', [$ini, $fim])->fetch();
            if ($u && (int)$u['n']) { $add($r['feito'], 'Equipamentos e abastecimento', rsem_rs((float)$u['c'] + (float)$u['cc']) . ' (equipamento ' . rsem_rs($u['c']) . ' + combustível ' . rsem_rs($u['cc']) . ') · ' . rsem_n($u['l'], 1) . ' L · ' . (int)$u['eq'] . ' equipamento(s), ' . (int)$u['n'] . ' lançamento(s)'); $r['movimento']++; }
        } catch (Throwable $e) { }
        // Envios (e-mail e Redmine) registrados na semana
        try {
            if (function_exists('envreg_garantir')) envreg_garantir();
            $e = q_global("SELECT SUM(CASE WHEN tipo = 'email' THEN 1 ELSE 0 END) AS em, SUM(CASE WHEN tipo = 'redmine' THEN 1 ELSE 0 END) AS rm, SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS f FROM envios_registro WHERE obra_id = ? AND quando >= ? AND quando <= ?", [$id, $iniH, $fimH])->fetch();
            if ($e && ((int)$e['em'] + (int)$e['rm'])) $add($r['feito'], 'Envios (Gestão › Envios)', (int)$e['em'] . ' e-mail(s) · ' . (int)$e['rm'] . ' no Redmine' . ((int)$e['f'] ? ' · ' . (int)$e['f'] . ' com falha' : ''));
        } catch (Throwable $e) { }
        // Solicitações de material
        try {
            $env = q_global("SELECT codigo, titulo FROM sup_solicitacoes WHERE obra_id = ? AND enviado_em >= ? AND enviado_em <= ? AND situacao IN ('enviada','cancelando','cancelada')", [$id, $iniH, $fimH])->fetchAll();
            if ($env) { $add($r['feito'], 'Solicitações enviadas', count($env), rsem_lista(array_map(static fn($s) => $s['codigo'] . ' · ' . $s['titulo'], array_values($env)))); $r['movimento']++; }
            $ab = q_global("SELECT situacao, COUNT(*) AS n FROM sup_solicitacoes WHERE obra_id = ? AND situacao IN ('rascunho','criada') GROUP BY situacao", [$id])->fetchAll();
            $nAb = []; foreach ($ab as $l) $nAb[$l['situacao']] = (int)$l['n'];
            if ($nAb) $add($r['aberto'], 'Solicitações sem envio', ($nAb['criada'] ?? 0) . ' finalizada(s) aguardando envio · ' . ($nAb['rascunho'] ?? 0) . ' em edição');
        } catch (Throwable $e) { }
        // Qualidade
        try {
            $nc = static fn($n) => $n['codigo'] . ' · ' . (function_exists('nc_empresas_da') ? implode(' + ', nc_empresas_da($n['empresa'])) : $n['empresa']) . ' · ' . $n['titulo'];
            $novas = q('SELECT codigo, empresa, titulo FROM nao_conformidades WHERE data >= ? AND data <= ? ORDER BY codigo', [$ini, $fim])->fetchAll();
            if ($novas) { $add($r['feito'], 'Não conformidades registradas', count($novas), rsem_lista(array_map($nc, array_values($novas)))); $r['movimento']++; }
            $conc = q("SELECT codigo, empresa, titulo FROM nao_conformidades WHERE situacao = 'concluida' AND encerrada_em >= ? AND encerrada_em <= ? ORDER BY codigo", [$ini, $fim])->fetchAll();
            $r['kpi']['fechados'] += count($conc);
            if ($conc) { $add($r['fechado'], 'Não conformidades concluídas', count($conc), rsem_lista(array_map($nc, array_values($conc)))); $r['movimento']++; }
            $resp = q("SELECT codigo, empresa, titulo FROM nao_conformidades WHERE situacao = 'respondida' ORDER BY codigo")->fetchAll();
            if ($resp) $add($r['aberto'], 'Não conformidades respondidas aguardando aprovação', count($resp), rsem_lista(array_map($nc, array_values($resp))));
            $abertas = q("SELECT codigo, empresa, titulo, prazo FROM nao_conformidades WHERE situacao IN ('aberta','andamento') ORDER BY prazo, codigo")->fetchAll();
            if ($abertas) {
                $atr = array_filter($abertas, static fn($n) => $n['prazo'] && $n['prazo'] < $hoje);
                $r['kpi']['nc_aberto'] = count($abertas); $r['kpi']['nc_vencidas'] = count($atr);
                $add($r['aberto'], 'Não conformidades aguardando a empresa', count($abertas) . ' (' . count($atr) . ' com prazo vencido)',
                    rsem_lista(array_map(static fn($n) => $nc($n) . ' · prazo ' . tarefa_data_br($n['prazo']), array_values($atr))));
            }
        } catch (Throwable $e) { }
        // Impactos
        try {
            $imp = static fn($i) => ($i['servico'] ?: 'serviço não informado') . ($i['empresas'] ? ' · ' . str_replace('|', ', ', $i['empresas']) : '') . ($i['setor'] ? ' · ' . $i['setor'] : '') . ' · desde ' . tarefa_data_br($i['data']);
            $todos = q('SELECT data, servico, empresas, setor, solucionado FROM impactos')->fetchAll();
            $novos = array_filter($todos, static fn($i) => ($d = substr((string)$i['data'], 0, 10)) >= $ini && $d <= $fim);
            $sol = array_filter($todos, static fn($i) => ($d = substr((string)$i['solucionado'], 0, 10)) !== '' && $d >= $ini && $d <= $fim);
            $ab = array_filter($todos, static fn($i) => trim((string)$i['solucionado']) === '');
            if ($novos) { $add($r['feito'], 'Impactos registrados', count($novos), rsem_lista(array_map($imp, array_values($novos)))); $r['movimento']++; }
            $r['kpi']['fechados'] += count($sol); $r['kpi']['imp_aberto'] = count($ab);
            if ($sol) { $add($r['fechado'], 'Impactos solucionados', count($sol), rsem_lista(array_map($imp, array_values($sol)))); $r['movimento']++; }
            if ($ab) $add($r['aberto'], 'Impactos em aberto', count($ab), rsem_lista(array_map($imp, array_values($ab))));
        } catch (Throwable $e) { }
        // BMs fechados
        try {
            $bm = q('SELECT empresa, bm, fechado_em FROM bm_fechamentos WHERE fechado_em >= ? AND fechado_em <= ? ORDER BY empresa, bm', [$ini, $fim])->fetchAll();
            $r['kpi']['fechados'] += count($bm);
            if ($bm) { $add($r['fechado'], 'Boletins de medição fechados', count($bm), array_map(static fn($b) => $b['empresa'] . ' · BM' . (int)$b['bm'] . ' em ' . tarefa_data_br($b['fechado_em']), $bm)); $r['movimento']++; }
        } catch (Throwable $e) { }
        // SESMT: desvios e incidentes
        try {
            $dv = static fn($d) => ($d['empresa'] ?: 'sem empresa') . ' · ' . trim((string)($d['titulo'] ?: mb_substr((string)$d['descricao'], 0, 80)));
            $sid = function_exists('sesmt_obra_id') ? (int)sesmt_obra_id() : $id;
            if ($sid === $id) {
                $novos = q_global('SELECT empresa, titulo, descricao FROM sesmt_desvios WHERE obra_id = ? AND data >= ? AND data <= ?', [$id, $ini, $fim])->fetchAll();
                $conc = q_global("SELECT empresa, titulo, descricao FROM sesmt_desvios WHERE obra_id = ? AND conclusao >= ? AND conclusao <= ?", [$id, $ini, $fim])->fetchAll();
                $ab = q_global("SELECT empresa, titulo, descricao, prazo FROM sesmt_desvios WHERE obra_id = ? AND (conclusao IS NULL OR conclusao = '')", [$id])->fetchAll();
                if ($novos) { $add($r['feito'], 'SESMT · desvios e incidentes registrados', count($novos), rsem_lista(array_map($dv, array_values($novos)))); $r['movimento']++; }
                $r['kpi']['fechados'] += count($conc);
                if ($conc) { $add($r['fechado'], 'SESMT · desvios e incidentes concluídos', count($conc), rsem_lista(array_map($dv, array_values($conc)))); $r['movimento']++; }
                if ($ab) {
                    $atr = array_filter($ab, static fn($d) => $d['prazo'] && $d['prazo'] < $hoje);
                    $add($r['aberto'], 'SESMT · desvios e incidentes em aberto', count($ab) . ' (' . count($atr) . ' com ação atrasada)', rsem_lista(array_map(static fn($d) => $dv($d) . ' · prazo ' . tarefa_data_br($d['prazo']), array_values($atr))));
                }
            }
        } catch (Throwable $e) { }
        // Uso do sistema (ações gravadas no histórico da obra), por pessoa e por área
        try {
            $porUsuario = []; $porArea = []; $total = 0;
            foreach (q('SELECT usuario, acao, detalhe FROM historico WHERE quando >= ? AND quando <= ?', [$iniH, $fimH])->fetchAll() as $h) {
                $total++;
                $porUsuario[(string)($h['usuario'] ?: 'sistema')] = ($porUsuario[(string)($h['usuario'] ?: 'sistema')] ?? 0) + 1;
                $a = rsem_acao_nome($h['acao'], $h['detalhe']);
                $porArea[$a] = ($porArea[$a] ?? 0) + 1;
            }
            if ($total) {
                arsort($porUsuario); arsort($porArea);
                $nomes = [];
                foreach (array_keys($porUsuario) as $l) { $nomes[$l] = (string)(q_global('SELECT nome FROM usuarios WHERE login = ?', [$l])->fetchColumn() ?: $l); }
                $r['uso'] = ['total' => $total, 'usuarios' => array_map(static fn($l, $n) => $nomes[$l] . ': ' . $n . ' alteração(ões)', array_keys($porUsuario), $porUsuario),
                    'areas' => array_map(static fn($a, $n) => $a . ': ' . $n, array_keys(array_slice($porArea, 0, 12, true)), array_slice($porArea, 0, 12, true))];
            }
        } catch (Throwable $e) { }
    } finally {
        obra_override($antes);
    }
    return $r;
}

/** Tarefas (não pertencem a uma obra só). */
function rsem_tarefas($ini, $fim, $hoje)
{
    $r = ['feito' => [], 'fechado' => [], 'aberto' => []];
    try {
        $t = static fn($x) => ($x['codigo'] ?: 'tarefa') . ' · ' . $x['titulo'] . ' · ' . ($x['resp'] ?: '—');
        $sql = 'SELECT t.codigo, t.titulo, t.data_fim, t.status, t.criado_em, t.concluida_em, u.nome AS resp FROM tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id';
        $todas = q_global($sql)->fetchAll();
        $novas = array_filter($todas, static fn($x) => ($d = substr((string)$x['criado_em'], 0, 10)) >= $ini && $d <= $fim);
        $conc = array_filter($todas, static fn($x) => $x['status'] === 'concluida' && ($d = substr((string)$x['concluida_em'], 0, 10)) >= $ini && $d <= $fim);
        $ab = array_filter($todas, static fn($x) => in_array($x['status'], ['pendente', 'andamento'], true));
        $atr = array_filter($ab, static fn($x) => $x['data_fim'] && $x['data_fim'] < $hoje);
        if ($novas) $r['feito'][] = ['t' => 'Tarefas criadas', 'v' => count($novas), 'itens' => rsem_lista(array_map($t, array_values($novas)))];
        if ($conc) $r['fechado'][] = ['t' => 'Tarefas concluídas', 'v' => count($conc), 'itens' => rsem_lista(array_map($t, array_values($conc)))];
        if ($ab) $r['aberto'][] = ['t' => 'Tarefas em aberto', 'v' => count($ab) . ' (' . count($atr) . ' atrasada(s))', 'itens' => rsem_lista(array_map(static fn($x) => $t($x) . ' · prazo ' . tarefa_data_br($x['data_fim']), array_values($atr)))];
    } catch (Throwable $e) { }
    return $r;
}

function rsem_montar($ref)
{
    $fuso = new DateTimeZone('America/Sao_Paulo');
    $hoje = (new DateTimeImmutable('now', $fuso))->format('Y-m-d');
    [$ini, $fim] = rsem_periodo($ref);
    $obras = [];
    foreach (q_global("SELECT * FROM obras WHERE status = 'ativa' ORDER BY nome")->fetchAll() as $o) {
        if (!empty($o['origem_obra_id']) || strtoupper((string)($o['codigo'] ?? '')) === 'DEMO') continue;   // cópias das empresas e obra de demonstração ficam de fora
        $obras[] = rsem_obra($o, $ini, $fim, $hoje);
    }
    return ['ini' => $ini, 'fim' => $fim, 'hoje' => $hoje, 'obras' => $obras, 'tarefas' => rsem_tarefas($ini, $fim, $hoje)];
}

function rsem_html(array $R)
{
    $h = static fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
    $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $bloco = static function ($titulo, $cor, array $itens) use ($h) {
        if (!$itens) return '<tr><td style="padding:6px 0 2px"><div style="font-size:12px;font-weight:700;color:' . $cor . ';text-transform:uppercase">' . $h($titulo) . '</div><div style="font-size:13px;color:#6b7280;padding:3px 0 8px">Nada nesta semana.</div></td></tr>';
        $o = '<tr><td style="padding:6px 0 2px"><div style="font-size:12px;font-weight:700;color:' . $cor . ';text-transform:uppercase;border-bottom:2px solid ' . $cor . ';padding-bottom:3px">' . $h($titulo) . '</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px">';
        foreach ($itens as $i) {
            $o .= '<tr><td style="padding:6px 8px 2px 0;vertical-align:top;width:42%;color:#111827"><b>' . $h($i['t']) . '</b></td><td style="padding:6px 0 2px;vertical-align:top;color:#111827">' . $h($i['v']) . '</td></tr>';
            if ($i['itens']) $o .= '<tr><td colspan="2" style="padding:0 0 4px 12px;color:#4b5563;font-size:12px">' . implode('<br>', array_map(static fn($x) => '• ' . $h($x), $i['itens'])) . '</td></tr>';
        }
        return $o . '</table></td></tr>';
    };
    $o = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Resumo semanal</title></head>'
        . '<body style="margin:0;background:#eef1f5;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:18px 8px">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:760px;background:#fff;border-radius:8px;overflow:hidden">'
        . '<tr><td style="background:linear-gradient(90deg,#b91c1c,#1e3a8a);background-color:#1e3a8a;color:#fff;padding:18px 22px"><div style="font-size:12px;opacity:.85;text-transform:uppercase;letter-spacing:.05em">' . $h($sistema) . ' · resumo executivo</div>'
        . '<div style="font-size:22px;font-weight:700;margin-top:4px">Resumo semanal · ' . tarefa_data_br($R['ini']) . ' a ' . tarefa_data_br($R['fim']) . '</div>'
        . '<div style="font-size:13px;opacity:.9;margin-top:4px">O que foi feito, o que foi fechado e o que está em aberto, por obra. Situação dos pendentes em ' . tarefa_data_br($R['hoje']) . '.</div></td></tr>';
    // Visão geral das obras
    $o .= '<tr><td style="padding:16px 22px 4px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;border-collapse:collapse">'
        . '<tr style="background:#f3f4f6"><th align="left" style="padding:6px">Obra</th><th align="right" style="padding:6px">Medido na semana</th><th align="right" style="padding:6px">Fechados na semana</th><th align="right" style="padding:6px">NCs em aberto (vencidas)</th><th align="right" style="padding:6px">Impactos em aberto</th><th align="right" style="padding:6px">Alterações no sistema</th></tr>';
    $td = static fn($v, $cor = '') => '<td align="right" style="padding:6px;border-bottom:1px solid #e5e7eb' . ($cor ? ';color:' . $cor . ';font-weight:700' : '') . '">' . $v . '</td>';
    foreach ($R['obras'] as $ob) {
        $k = $ob['kpi'];
        $o .= '<tr><td style="padding:6px;border-bottom:1px solid #e5e7eb"><a href="#obra' . $ob['id'] . '" style="color:#1e3a8a;text-decoration:none"><b>' . $h($ob['nome']) . '</b></a></td>'
            . $td(isset($ob['medido_semana']) ? rsem_rs($ob['medido_semana']) : '—') . $td($k['fechados'], $k['fechados'] ? '#15803d' : '')
            . $td($k['nc_aberto'] . ' (' . $k['nc_vencidas'] . ')', $k['nc_vencidas'] ? '#b91c1c' : '') . $td($k['imp_aberto'], $k['imp_aberto'] ? '#b45309' : '') . $td((int)($ob['uso']['total'] ?? 0)) . '</tr>';
    }
    $o .= '</table></td></tr>';
    foreach ($R['obras'] as $ob) {
        $o .= '<tr><td id="obra' . $ob['id'] . '" style="padding:18px 22px 4px"><div style="font-size:17px;font-weight:700;color:#111827;border-left:5px solid #b91c1c;padding-left:8px">' . $h($ob['nome']) . '</div>'
            . ($ob['movimento'] ? '' : '<div style="font-size:13px;color:#6b7280;margin-top:4px">Sem lançamentos nesta semana.</div>')
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
            . $bloco('Feito na semana', '#1d4ed8', $ob['feito']) . $bloco('Fechado na semana', '#15803d', $ob['fechado']) . $bloco('Em aberto', '#b45309', $ob['aberto']);
        if (!empty($ob['uso'])) {
            $o .= $bloco('Uso do sistema', '#4b5563', [['t' => 'Alterações gravadas', 'v' => $ob['uso']['total'], 'itens' => []],
                ['t' => 'Por pessoa', 'v' => count($ob['uso']['usuarios']) . ' pessoa(s)', 'itens' => $ob['uso']['usuarios']], ['t' => 'Por área', 'v' => '', 'itens' => $ob['uso']['areas']]]);
        }
        $o .= '</table></td></tr>';
    }
    $T = $R['tarefas'];
    if ($T['feito'] || $T['fechado'] || $T['aberto']) {
        $o .= '<tr><td style="padding:18px 22px 4px"><div style="font-size:17px;font-weight:700;color:#111827;border-left:5px solid #1e3a8a;padding-left:8px">Tarefas (todas as obras)</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
            . $bloco('Feito na semana', '#1d4ed8', $T['feito']) . $bloco('Fechado na semana', '#15803d', $T['fechado']) . $bloco('Em aberto', '#b45309', $T['aberto']) . '</table></td></tr>';
    }
    $link = url_base_sistema() . '/index.php';
    $o .= '<tr><td style="padding:16px 22px 20px;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb">Abrir o sistema: <a href="' . $h($link) . '">' . $h($link) . '</a><br>'
        . 'Este resumo vai toda segunda-feira para a caixa da gestão. Os e-mails e tarefas do Redmine de cada envio ficam em Gestão › Envios. Para mudar: Painel administrativo › Configurações › Caixa da gestão.</td></tr>'
        . '</table></td></tr></table></body></html>';
    return $o;
}

/** Texto simples (parte alternativa do e-mail). */
function rsem_texto(array $R)
{
    $l = ['RESUMO SEMANAL · ' . tarefa_data_br($R['ini']) . ' a ' . tarefa_data_br($R['fim']), ''];
    $sec = static function ($tit, array $itens) use (&$l) {
        $l[] = '  ' . $tit . ':';
        if (!$itens) { $l[] = '    nada nesta semana'; return; }
        foreach ($itens as $i) { $l[] = '    - ' . $i['t'] . ': ' . $i['v']; foreach ($i['itens'] as $x) $l[] = '        · ' . $x; }
    };
    foreach ($R['obras'] as $ob) {
        $l[] = strtoupper($ob['nome']);
        $sec('FEITO', $ob['feito']); $sec('FECHADO', $ob['fechado']); $sec('EM ABERTO', $ob['aberto']);
        if (!empty($ob['uso'])) { $l[] = '  USO DO SISTEMA: ' . $ob['uso']['total'] . ' alteração(ões) · ' . implode(' · ', $ob['uso']['usuarios']); }
        $l[] = '';
    }
    $T = $R['tarefas'];
    $l[] = 'TAREFAS'; $sec('FEITO', $T['feito']); $sec('FECHADO', $T['fechado']); $sec('EM ABERTO', $T['aberto']);
    return implode("\n", $l);
}

/** Envia (multipart texto + HTML) para a caixa da gestão. */
function rsem_enviar($ref, $forcar = false)
{
    $dir = __DIR__ . '/../dados_obras';
    if (!is_dir($dir)) { @mkdir($dir, 0755, true); }
    $fp = @fopen($dir . '/_resumo_semanal.lock', 'c');
    if ($fp && !flock($fp, LOCK_EX | LOCK_NB)) { fclose($fp); return null; }
    try {
        [$ini] = rsem_periodo($ref);
        if (!$forcar && (string)global_ler('email_gestao_semanal_ini', '') === $ini) { return null; }
        global_gravar('email_gestao_semanal_ini', $ini);
        $R = rsem_montar($ref);
        $para = email_gestao_endereco();
        if ($para === '') { return $R + ['ok' => false]; }
        $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
        $assunto = 'Resumo semanal ' . tarefa_data_br($R['ini']) . ' a ' . tarefa_data_br($R['fim']) . ' - ' . $sistema;
        $b = 'rs' . bin2hex(random_bytes(10));
        $corpo = "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode(rsem_texto($R)))
            . "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode(rsem_html($R))) . "--$b--\r\n";
        $GLOBALS['ENVIO_ORIGEM'] = 'Resumo semanal da gestão';
        $r = email_enviar([$para], [], $assunto, ['Content-Type: multipart/alternative; boundary="' . $b . '"'], $corpo, '', '', '', false);
        unset($GLOBALS['ENVIO_ORIGEM']);
        registrar_global('email_gestao', ['tipo' => 'semanal', 'semana' => $ini, 'obras' => count($R['obras']), 'ok' => !empty($r['ok'])]);
        return $R + ['ok' => !empty($r['ok']), 'erro' => (string)($r['erro'] ?? '')];
    } finally {
        if ($fp) { flock($fp, LOCK_UN); fclose($fp); }
    }
}
