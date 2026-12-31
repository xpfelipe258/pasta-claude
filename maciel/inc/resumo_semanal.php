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

/** Item do resumo: título, resultado em destaque, e (opcional) tabela com colunas ou indicadores. Tabela limitada a $max linhas. */
function rsem_item($t, $v, array $cols = [], array $rows = [], array $num = [], array $extra = [], $max = 10)
{
    $rows = array_values($rows);
    $it = ['t' => $t, 'v' => (string)$v, 'cols' => $cols, 'rows' => array_slice($rows, 0, $max), 'num' => $num, 'mais' => max(0, count($rows) - $max)];
    return $it + $extra;
}

/** Célula com cor (vermelho = vencido, verde = em dia...). */
function rsem_cel($txt, $cor = '', $negrito = false) { return ['txt' => (string)$txt, 'cor' => $cor, 'b' => $negrito]; }

/** Situação do prazo: "vencida há N dia(s)" em vermelho, "vence hoje" em laranja, "em dia" em verde. */
function rsem_prazo($prazo, $hoje)
{
    $p = substr((string)$prazo, 0, 10);
    if ($p === '') return rsem_cel('sem prazo', '#6b7280');
    $d = (int)(new DateTimeImmutable($p))->diff(new DateTimeImmutable($hoje))->format('%r%a');
    if ($d > 0) return rsem_cel('vencida há ' . $d . ' dia(s)', '#b91c1c', true);
    if ($d === 0) return rsem_cel('vence hoje', '#b45309', true);
    return rsem_cel('em dia (' . (-$d) . ' dia(s))', '#15803d');
}

function rsem_empresas($e) { return function_exists('nc_empresas_da') ? implode(' + ', nc_empresas_da($e)) : str_replace('|', ' + ', (string)$e); }

/** Dados da semana de uma obra. Cada bloco falha sozinho (tabela que não existe numa instalação antiga não derruba o resumo). */
function rsem_obra(array $obra, $ini, $fim, $hoje)
{
    require_once __DIR__ . '/dash_obras.php';
    $id = (int)$obra['id'];
    $antes = obra_override();
    obra_override($id);
    $r = ['id' => $id, 'nome' => (string)$obra['nome'], 'feito' => [], 'fechado' => [], 'aberto' => [], 'uso' => [], 'movimento' => 0,
        'kpi' => ['fechados' => 0, 'nc_aberto' => 0, 'nc_vencidas' => 0, 'imp_aberto' => 0, 'alteracoes' => 0, 'pct' => null, 'medido' => null]];
    $iniH = $ini . ' 00:00:00'; $fimH = $fim . ' 23:59:59';
    try {
        // Produção medida (mesma conta do Painel financeiro e da Medição: avanço × valor do item, antes dos descontos)
        try {
            $vesp = (new DateTimeImmutable($ini))->modify('-1 day')->format('Y-m-d');
            $m = dashobras_medicao($id, [$vesp, $fim]);
            if (empty($m['vazio'])) {
                $a = $m['por_data'][$fim] ?? null; $b = $m['por_data'][$vesp] ?? null;
                if ($a && $b) {
                    $sem = round($a['medido'] - $b['medido'], 2);
                    $r['medido_semana'] = $sem; $r['kpi']['pct'] = $a['pct']; $r['kpi']['medido'] = $a['medido'];
                    $r['feito'][] = rsem_item('Produção medida', rsem_rs($sem), [], [], [], ['kpis' => [
                        ['Medido na semana', rsem_rs($sem)], ['Acumulado medido', rsem_rs($a['medido'])], ['Contrato', rsem_rs($a['contrato'])],
                        ['Avanço acumulado', rsem_n($a['pct'], 1) . '%'], ['Avanço na semana', rsem_n($a['pct'] - ($b['pct'] ?? 0), 1) . ' p.p.'], ['Saldo a medir', rsem_rs(max(0, $a['contrato'] - $a['medido']))]]]);
                    if (abs($sem) >= 0.01) $r['movimento']++;
                }
            }
        } catch (Throwable $e) { }
        // Lançamentos: grade de produção por serviço + lançamentos do catálogo do BM
        try {
            $linhas = [];
            foreach (q_global('SELECT e.nome AS emp, s.nome AS serv, SUM(p.valor_num) AS q, COUNT(DISTINCT p.data) AS d FROM producao p JOIN empresas e ON e.id = p.empresa_id AND e.obra_id = p.obra_id JOIN servicos s ON s.empresa_id = p.empresa_id AND s.col = p.col AND s.obra_id = p.obra_id WHERE p.obra_id = ? AND p.data >= ? AND p.data <= ? AND p.valor_num IS NOT NULL GROUP BY e.nome, s.nome', [$id, $ini, $fim])->fetchAll() as $l) {
                if (abs((float)$l['q']) < 0.0001) continue;
                $linhas[] = [$l['emp'], $l['serv'], '—', rsem_n($l['q'], 2), '', (int)$l['d']];
            }
            $ativ = [];
            foreach (q('SELECT codigo, atividade, unidade, controle FROM bm_atividades')->fetchAll() as $a) $ativ[$a['codigo']] = $a;
            foreach (q('SELECT empresa, codigo, SUM(quantidade) AS q, COUNT(DISTINCT data) AS d FROM bm_apontamentos WHERE data >= ? AND data <= ? GROUP BY empresa, codigo', [$ini, $fim])->fetchAll() as $l) {
                if (abs((float)$l['q']) < 0.0001) continue;
                $a = $ativ[$l['codigo']] ?? null;
                if ($a && trim((string)$a['controle']) !== '') continue;   // já está na grade
                $linhas[] = [$l['empresa'], $a ? $a['atividade'] : $l['codigo'], $l['codigo'], rsem_n($l['q'], 2), $a ? (string)$a['unidade'] : '', (int)$l['d']];
            }
            if ($linhas) {
                usort($linhas, static fn($x, $y) => [$x[0], $x[1]] <=> [$y[0], $y[1]]);
                $r['feito'][] = rsem_item('Atividades com produção lançada', count($linhas) . ' atividade(s)', ['Empresa', 'Atividade', 'Código', 'Quantidade', 'Un.', 'Dias'], $linhas, [3, 5], [], 15);
                $r['movimento']++;
            }
        } catch (Throwable $e) { }
        // Apontamentos de montagem
        try {
            $tipos = ['JOIST' => 'Joists', 'VIGA' => 'Vigas', 'CONTRAV' => 'Contraventamentos', 'FECHAMENTO' => 'Fechamento lateral (trechos)', 'MARQUISE' => 'Marquise (trechos)',
                'TELHA' => 'Telhas da cobertura', 'PERFILAGEM' => 'Perfilagem (faixas)', 'TELHAFECH' => 'Telhas de fechamento', 'PECA' => 'Peças do IFC (anexos)'];
            $linhas = []; $tot = 0;
            foreach (q('SELECT tipo, COUNT(*) AS n, COUNT(DISTINCT empresa) AS ne, MIN(data) AS d1, MAX(data) AS d2 FROM apontamentos WHERE data >= ? AND data <= ? GROUP BY tipo ORDER BY n DESC', [$ini, $fim])->fetchAll() as $l) {
                $tot += (int)$l['n'];
                $linhas[] = [$tipos[strtoupper((string)$l['tipo'])] ?? ucfirst(strtolower((string)$l['tipo'])), rsem_n($l['n']), tarefa_data_br($l['d1']) . ($l['d2'] !== $l['d1'] ? ' a ' . tarefa_data_br($l['d2']) : '')];
            }
            if ($tot) { $r['feito'][] = rsem_item('Apontamentos de montagem', rsem_n($tot) . ' apontamento(s)', ['Tipo', 'Apontamentos', 'Dias'], $linhas, [1]); $r['movimento']++; }
        } catch (Throwable $e) { }
        // Efetivo
        try {
            $dias = []; $porEmp = [];
            foreach (q('SELECT data, empresa, SUM(quantidade) AS q FROM dp_efetivo WHERE data >= ? AND data <= ? GROUP BY data, empresa', [$ini, $fim])->fetchAll() as $l) {
                $dias[$l['data']] = ($dias[$l['data']] ?? 0) + (float)$l['q'];
                $porEmp[$l['empresa']]['pico'] = max($porEmp[$l['empresa']]['pico'] ?? 0, (float)$l['q']);
                $porEmp[$l['empresa']]['soma'] = ($porEmp[$l['empresa']]['soma'] ?? 0) + (float)$l['q'];
                $porEmp[$l['empresa']]['dias'] = ($porEmp[$l['empresa']]['dias'] ?? 0) + 1;
            }
            if ($dias) {
                uasort($porEmp, static fn($x, $y) => $y['pico'] <=> $x['pico']);
                $linhas = [];
                foreach ($porEmp as $e => $v) $linhas[] = [$e, rsem_n($v['soma'] / max(1, $v['dias']), 1), rsem_n($v['pico']), (int)$v['dias'], rsem_n($v['soma'])];
                $r['feito'][] = rsem_item('Efetivo', 'média ' . rsem_n(array_sum($dias) / count($dias), 1) . ' · pico ' . rsem_n(max($dias)), ['Empresa', 'Média/dia', 'Pico', 'Dias lançados', 'Pessoas·dia'], $linhas, [1, 2, 3, 4]);
                $r['movimento']++;
            }
        } catch (Throwable $e) { }
        // RDO
        try {
            $val = json_decode((string)sistema_ler('rdo_validados', '{}'), true) ?: [];
            $nVal = count(array_filter(array_keys($val), static fn($d) => $d >= $ini && $d <= $fim));
            $nDias = (int)q('SELECT COUNT(*) FROM rdo_dias WHERE data >= ? AND data <= ?', [$ini, $fim])->fetchColumn();
            $nFotos = (int)q('SELECT COUNT(*) FROM rdo_fotos WHERE data >= ? AND data <= ?', [$ini, $fim])->fetchColumn();
            if ($nVal || $nDias || $nFotos) {
                $r['feito'][] = rsem_item('Relatório diário (RDO)', $nVal . ' de 7 dia(s) validado(s)', [], [], [], ['kpis' => [['Dias validados', $nVal], ['Dias preenchidos', $nDias], ['Fotos', $nFotos]]]);
                $r['movimento']++;
            }
        } catch (Throwable $e) { }
        // Equipamentos
        try {
            $linhas = [];
            foreach (q('SELECT equipamento, COUNT(DISTINCT data) AS d, SUM(custo) AS c, SUM(litros) AS l, SUM(custo_combustivel) AS cc FROM usos WHERE data >= ? AND data <= ? GROUP BY equipamento', [$ini, $fim])->fetchAll() as $l) {
                $linhas[] = [$l['equipamento'], (int)$l['d'], rsem_rs($l['c']), rsem_n($l['l'], 1), rsem_rs($l['cc']), rsem_rs((float)$l['c'] + (float)$l['cc']), (float)$l['c'] + (float)$l['cc']];
            }
            if ($linhas) {
                usort($linhas, static fn($x, $y) => $y[6] <=> $x[6]);
                $tot = array_sum(array_column($linhas, 6));
                $linhas = array_map(static fn($x) => array_slice($x, 0, 6), $linhas);
                $r['feito'][] = rsem_item('Equipamentos e abastecimento', rsem_rs($tot), ['Equipamento', 'Dias', 'Equipamento (R$)', 'Litros', 'Combustível (R$)', 'Total (R$)'], $linhas, [1, 2, 3, 4, 5]);
                $r['movimento']++;
            }
        } catch (Throwable $e) { }
        // Envios (e-mail e Redmine) registrados na semana
        try {
            if (function_exists('envreg_garantir')) envreg_garantir();
            $e = q_global("SELECT SUM(CASE WHEN tipo = 'email' THEN 1 ELSE 0 END) AS em, SUM(CASE WHEN tipo = 'redmine' THEN 1 ELSE 0 END) AS rm, SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS f FROM envios_registro WHERE obra_id = ? AND quando >= ? AND quando <= ?", [$id, $iniH, $fimH])->fetch();
            if ($e && ((int)$e['em'] + (int)$e['rm'])) $r['feito'][] = rsem_item('Envios (Gestão › Envios)', ((int)$e['em'] + (int)$e['rm']) . ' envio(s)', [], [], [], ['kpis' => [['E-mails', (int)$e['em']], ['Redmine', (int)$e['rm']], ['Com falha', (int)$e['f']]]]);
        } catch (Throwable $e) { }
        // Solicitações de material
        try {
            $env = q_global("SELECT codigo, titulo, enviado_por, enviado_em, redmine_id FROM sup_solicitacoes WHERE obra_id = ? AND enviado_em >= ? AND enviado_em <= ? AND situacao IN ('enviada','cancelando','cancelada')", [$id, $iniH, $fimH])->fetchAll();
            if ($env) {
                $r['feito'][] = rsem_item('Solicitações de material enviadas', count($env), ['Código', 'Título', 'Enviada por', 'Em', 'Tarefa'],
                    array_map(static fn($s) => [$s['codigo'], $s['titulo'], $s['enviado_por'], tarefa_data_br($s['enviado_em']), $s['redmine_id'] ? '#' . $s['redmine_id'] : '—'], $env));
                $r['movimento']++;
            }
            $ab = q_global("SELECT codigo, titulo, situacao, atualizado_em FROM sup_solicitacoes WHERE obra_id = ? AND situacao IN ('rascunho','criada') ORDER BY situacao DESC, codigo", [$id])->fetchAll();
            if ($ab) $r['aberto'][] = rsem_item('Solicitações sem envio', count($ab), ['Código', 'Título', 'Situação', 'Atualizada em'],
                array_map(static fn($s) => [$s['codigo'], $s['titulo'], $s['situacao'] === 'criada' ? rsem_cel('FINALIZADA · aguardando envio', '#b45309', true) : 'CRIADA · em edição', tarefa_data_br($s['atualizado_em'])], $ab));
        } catch (Throwable $e) { }
        // Qualidade
        try {
            $novas = q('SELECT codigo, empresa, titulo, gravidade, prazo FROM nao_conformidades WHERE data >= ? AND data <= ? ORDER BY codigo', [$ini, $fim])->fetchAll();
            if ($novas) {
                $r['feito'][] = rsem_item('Não conformidades registradas', count($novas), ['Código', 'Empresa', 'Não conformidade', 'Gravidade', 'Prazo'],
                    array_map(static fn($n) => [$n['codigo'], rsem_empresas($n['empresa']), $n['titulo'], (['baixa' => 'Baixa', 'media' => 'Média', 'alta' => 'Alta', 'critica' => 'Crítica'][strtolower((string)$n['gravidade'])] ?? ($n['gravidade'] ?: '—')), tarefa_data_br($n['prazo'])], $novas));
                $r['movimento']++;
            }
            $conc = q("SELECT codigo, empresa, titulo, encerrada_em, validada_por FROM nao_conformidades WHERE situacao = 'concluida' AND encerrada_em >= ? AND encerrada_em <= ? ORDER BY codigo", [$ini, $fim])->fetchAll();
            $r['kpi']['fechados'] += count($conc);
            if ($conc) {
                $r['fechado'][] = rsem_item('Não conformidades concluídas', count($conc), ['Código', 'Empresa', 'Não conformidade', 'Concluída em', 'Aprovada por'],
                    array_map(static fn($n) => [$n['codigo'], rsem_empresas($n['empresa']), $n['titulo'], tarefa_data_br($n['encerrada_em']), $n['validada_por'] ?: '—'], $conc));
                $r['movimento']++;
            }
            $resp = q("SELECT codigo, empresa, titulo, respondida_em FROM nao_conformidades WHERE situacao = 'respondida' ORDER BY respondida_em, codigo")->fetchAll();
            if ($resp) $r['aberto'][] = rsem_item('Não conformidades respondidas · aguardando aprovação', count($resp), ['Código', 'Empresa', 'Não conformidade', 'Respondida em'],
                array_map(static fn($n) => [$n['codigo'], rsem_empresas($n['empresa']), $n['titulo'], tarefa_data_br($n['respondida_em'])], $resp));
            $abertas = q("SELECT codigo, empresa, titulo, prazo FROM nao_conformidades WHERE situacao IN ('aberta','andamento') ORDER BY prazo, codigo")->fetchAll();
            if ($abertas) {
                $atr = array_filter($abertas, static fn($n) => $n['prazo'] && $n['prazo'] < $hoje);
                $r['kpi']['nc_aberto'] = count($abertas); $r['kpi']['nc_vencidas'] = count($atr);
                $r['aberto'][] = rsem_item('Não conformidades aguardando a empresa', count($abertas) . ' (' . count($atr) . ' vencida(s))', ['Código', 'Empresa', 'Não conformidade', 'Prazo', 'Situação'],
                    array_map(static fn($n) => [$n['codigo'], rsem_empresas($n['empresa']), $n['titulo'], tarefa_data_br($n['prazo']), rsem_prazo($n['prazo'], $hoje)], $abertas));
            }
        } catch (Throwable $e) { }
        // Impactos
        try {
            $todos = q('SELECT data, servico, empresas, setor, solucionado, solucionado_por FROM impactos ORDER BY data')->fetchAll();
            $lin = static fn($i, array $extra) => array_merge([$i['servico'] ?: 'não informado', str_replace('|', ', ', (string)$i['empresas']) ?: '—', $i['setor'] ?: '—', tarefa_data_br($i['data'])], $extra);
            $dias = static fn($a, $b) => (int)(new DateTimeImmutable(substr((string)$a, 0, 10) ?: $b))->diff(new DateTimeImmutable($b))->format('%a') + 1;
            $novos = array_filter($todos, static fn($i) => ($d = substr((string)$i['data'], 0, 10)) >= $ini && $d <= $fim);
            $sol = array_filter($todos, static fn($i) => ($d = substr((string)$i['solucionado'], 0, 10)) !== '' && $d >= $ini && $d <= $fim);
            $ab = array_filter($todos, static fn($i) => trim((string)$i['solucionado']) === '');
            $cab = ['Serviço', 'Empresa(s)', 'Setor', 'Início'];
            if ($novos) { $r['feito'][] = rsem_item('Impactos registrados', count($novos), $cab, array_map(static fn($i) => $lin($i, []), $novos)); $r['movimento']++; }
            $r['kpi']['fechados'] += count($sol); $r['kpi']['imp_aberto'] = count($ab);
            if ($sol) { $r['fechado'][] = rsem_item('Impactos solucionados', count($sol), array_merge($cab, ['Solucionado em', 'Duração']), array_map(static fn($i) => $lin($i, [tarefa_data_br($i['solucionado']), $dias($i['data'], substr((string)$i['solucionado'], 0, 10)) . ' dia(s)']), $sol)); $r['movimento']++; }
            if ($ab) $r['aberto'][] = rsem_item('Impactos em aberto', count($ab), array_merge($cab, ['Em aberto há']), array_map(static fn($i) => $lin($i, [rsem_cel($dias($i['data'], $hoje) . ' dia(s)', '#b91c1c', true)]), $ab));
        } catch (Throwable $e) { }
        // BMs fechados
        try {
            $bm = q('SELECT empresa, bm, fechado_em, competencia FROM bm_fechamentos WHERE fechado_em >= ? AND fechado_em <= ? ORDER BY empresa, bm', [$ini, $fim])->fetchAll();
            $r['kpi']['fechados'] += count($bm);
            if ($bm) { $r['fechado'][] = rsem_item('Boletins de medição fechados', count($bm), ['Empresa', 'BM', 'Competência', 'Fechado em'], array_map(static fn($b) => [$b['empresa'], 'BM' . (int)$b['bm'], $b['competencia'] ?: '—', tarefa_data_br($b['fechado_em'])], $bm)); $r['movimento']++; }
        } catch (Throwable $e) { }
        // SESMT: desvios e incidentes
        try {
            $sid = function_exists('sesmt_obra_id') ? (int)sesmt_obra_id() : $id;
            if ($sid === $id) {
                $dvt = static fn($d) => trim((string)($d['titulo'] ?: mb_substr((string)$d['descricao'], 0, 90)));
                $novos = q_global('SELECT empresa, titulo, descricao, data, gravidade FROM sesmt_desvios WHERE obra_id = ? AND data >= ? AND data <= ?', [$id, $ini, $fim])->fetchAll();
                $conc = q_global("SELECT empresa, titulo, descricao, conclusao FROM sesmt_desvios WHERE obra_id = ? AND conclusao >= ? AND conclusao <= ?", [$id, $ini, $fim])->fetchAll();
                $ab = q_global("SELECT empresa, titulo, descricao, prazo FROM sesmt_desvios WHERE obra_id = ? AND (conclusao IS NULL OR conclusao = '') ORDER BY prazo", [$id])->fetchAll();
                if ($novos) { $r['feito'][] = rsem_item('SESMT · desvios e incidentes registrados', count($novos), ['Empresa', 'Ocorrência', 'Data', 'Gravidade'], array_map(static fn($d) => [$d['empresa'] ?: '—', $dvt($d), tarefa_data_br($d['data']), $d['gravidade'] ?: '—'], $novos)); $r['movimento']++; }
                $r['kpi']['fechados'] += count($conc);
                if ($conc) { $r['fechado'][] = rsem_item('SESMT · desvios e incidentes concluídos', count($conc), ['Empresa', 'Ocorrência', 'Concluído em'], array_map(static fn($d) => [$d['empresa'] ?: '—', $dvt($d), tarefa_data_br($d['conclusao'])], $conc)); $r['movimento']++; }
                if ($ab) {
                    $atr = array_filter($ab, static fn($d) => $d['prazo'] && $d['prazo'] < $hoje);
                    $r['aberto'][] = rsem_item('SESMT · desvios e incidentes em aberto', count($ab) . ' (' . count($atr) . ' atrasada(s))', ['Empresa', 'Ocorrência', 'Prazo da ação', 'Situação'],
                        array_map(static fn($d) => [$d['empresa'] ?: '—', $dvt($d), tarefa_data_br($d['prazo']), rsem_prazo($d['prazo'], $hoje)], $ab));
                }
            }
        } catch (Throwable $e) { }
        // Uso do sistema (ações gravadas no histórico da obra), por pessoa e por área
        try {
            $porUsuario = []; $porArea = []; $total = 0;
            foreach (q('SELECT usuario, acao, detalhe, quando FROM historico WHERE quando >= ? AND quando <= ?', [$iniH, $fimH])->fetchAll() as $h) {
                $total++;
                $u = (string)($h['usuario'] ?: 'sistema');
                $porUsuario[$u]['n'] = ($porUsuario[$u]['n'] ?? 0) + 1;
                $porUsuario[$u]['dias'][substr((string)$h['quando'], 0, 10)] = 1;
                $porUsuario[$u]['ult'] = max($porUsuario[$u]['ult'] ?? '', (string)$h['quando']);
                $a = rsem_acao_nome($h['acao'], $h['detalhe']);
                $porArea[$a]['n'] = ($porArea[$a]['n'] ?? 0) + 1;
                $porArea[$a]['quem'][$u] = 1;
            }
            $r['kpi']['alteracoes'] = $total;
            if ($total) {
                uasort($porUsuario, static fn($x, $y) => $y['n'] <=> $x['n']); uasort($porArea, static fn($x, $y) => $y['n'] <=> $x['n']);
                $nomes = [];
                foreach (array_keys($porUsuario) as $l) { $nomes[$l] = (string)(q_global('SELECT nome FROM usuarios WHERE login = ?', [$l])->fetchColumn() ?: $l); }
                $r['uso'] = [
                    rsem_item('Por pessoa', count($porUsuario) . ' pessoa(s)', ['Pessoa', 'Alterações', 'Dias com uso', 'Último uso'],
                        array_map(static fn($l, $v) => [$nomes[$l], rsem_n($v['n']), count($v['dias']), tarefa_data_br($v['ult']) . ' ' . substr($v['ult'], 11, 5)], array_keys($porUsuario), $porUsuario), [1, 2]),
                    rsem_item('Por área', count($porArea) . ' área(s)', ['Área do sistema', 'Alterações', 'Pessoas'],
                        array_map(static fn($a, $v) => [$a, rsem_n($v['n']), count($v['quem'])], array_keys($porArea), $porArea), [1, 2], [], 12)];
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
    $r = ['feito' => [], 'fechado' => [], 'aberto' => [], 'atrasadas' => 0];
    try {
        $sql = 'SELECT t.codigo, t.titulo, t.data_fim, t.status, t.criado_em, t.concluida_em, u.nome AS resp FROM tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id ORDER BY t.data_fim';
        $todas = q_global($sql)->fetchAll();
        $novas = array_filter($todas, static fn($x) => ($d = substr((string)$x['criado_em'], 0, 10)) >= $ini && $d <= $fim);
        $conc = array_filter($todas, static fn($x) => $x['status'] === 'concluida' && ($d = substr((string)$x['concluida_em'], 0, 10)) >= $ini && $d <= $fim);
        $ab = array_filter($todas, static fn($x) => in_array($x['status'], ['pendente', 'andamento'], true));
        $atr = array_filter($ab, static fn($x) => $x['data_fim'] && $x['data_fim'] < $hoje);
        $r['atrasadas'] = count($atr);
        $cab = ['Código', 'Tarefa', 'Responsável', 'Prazo'];
        $l = static fn($x) => [$x['codigo'] ?: '—', $x['titulo'], $x['resp'] ?: '—', tarefa_data_br($x['data_fim'])];
        if ($novas) $r['feito'][] = rsem_item('Tarefas criadas', count($novas), $cab, array_map($l, $novas));
        if ($conc) $r['fechado'][] = rsem_item('Tarefas concluídas', count($conc), array_merge($cab, ['Concluída em']), array_map(static fn($x) => array_merge($l($x), [tarefa_data_br($x['concluida_em'])]), $conc));
        if ($ab) $r['aberto'][] = rsem_item('Tarefas em aberto', count($ab) . ' (' . count($atr) . ' atrasada(s))', array_merge($cab, ['Situação']),
            array_map(static fn($x) => array_merge($l($x), [rsem_prazo($x['data_fim'], $hoje)]), array_merge(array_values($atr), array_values(array_diff_key($ab, $atr)))));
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

// ---------------------------------------------------------------- e-mail (HTML só com tabelas e estilos na linha, como os leitores de e-mail exigem)

function rsem_h($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

/** Faixa de cartões (indicadores). $cards = [[rótulo, valor, cor]]. */
function rsem_cards(array $cards, $porLinha = 3)
{
    $o = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:6px">';
    foreach (array_chunk($cards, $porLinha) as $linha) {
        $o .= '<tr>';
        foreach ($linha as $c) {
            $cor = $c[2] ?? '#1e3a8a';
            $o .= '<td width="' . floor(100 / $porLinha) . '%" style="background:#f8fafc;border:1px solid #e2e8f0;border-top:3px solid ' . $cor . ';border-radius:6px;padding:9px 10px;vertical-align:top">'
                . '<div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.03em">' . rsem_h($c[0]) . '</div>'
                . '<div style="font-size:18px;font-weight:700;color:' . $cor . ';margin-top:3px;white-space:nowrap">' . rsem_h($c[1]) . '</div></td>';
        }
        for ($k = count($linha); $k < $porLinha; $k++) $o .= '<td width="' . floor(100 / $porLinha) . '%"></td>';
        $o .= '</tr>';
    }
    return $o . '</table>';
}

/** Uma célula da tabela (texto ou rsem_cel). */
function rsem_td($c, $direita, $zebra)
{
    $txt = is_array($c) ? $c['txt'] : (string)$c;
    $cor = is_array($c) && $c['cor'] ? 'color:' . $c['cor'] . ';' : 'color:#1f2937;';
    $b = is_array($c) && !empty($c['b']) ? 'font-weight:700;' : '';
    return '<td style="padding:5px 8px;border-bottom:1px solid #eef2f7;' . ($zebra ? 'background:#f8fafc;' : '') . $cor . $b . ($direita ? 'text-align:right;white-space:nowrap;' : (mb_strlen($txt) <= 14 && strpos($txt, ' ') === false ? 'white-space:nowrap;' : '')) . 'vertical-align:top">' . rsem_h($txt) . '</td>';
}

/** Bloco de um item: título + resultado em destaque, e a tabela ou os indicadores. */
function rsem_bloco(array $i, $cor)
{
    $o = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 12px;border:1px solid #e2e8f0;border-radius:6px;border-collapse:separate;overflow:hidden">'
        . '<tr><td style="padding:8px 10px;background:#f1f5f9;border-bottom:1px solid #e2e8f0">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
        . '<td style="font-size:13px;font-weight:700;color:#0f172a">' . rsem_h($i['t']) . '</td>'
        . '<td align="right" style="white-space:nowrap"><span style="display:inline-block;background:' . $cor . ';color:#fff;font-size:12px;font-weight:700;padding:3px 9px;border-radius:10px">' . rsem_h($i['v']) . '</span></td>'
        . '</tr></table></td></tr>';
    if (!empty($i['kpis'])) {
        $o .= '<tr><td style="padding:4px">' . rsem_cards(array_map(static fn($k) => [$k[0], $k[1], $cor], $i['kpis']), min(3, count($i['kpis']))) . '</td></tr>';
    } elseif ($i['rows']) {
        $o .= '<tr><td style="padding:0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px"><tr>';
        foreach ($i['cols'] as $k => $c) $o .= '<th style="padding:6px 8px;background:#fff;border-bottom:2px solid ' . $cor . ';color:#475569;font-size:11px;text-transform:uppercase;letter-spacing:.02em;text-align:' . (in_array($k, $i['num'], true) ? 'right' : 'left') . '">' . rsem_h($c) . '</th>';
        $o .= '</tr>';
        foreach ($i['rows'] as $n => $row) {
            $o .= '<tr>';
            foreach ($row as $k => $c) $o .= rsem_td($c, in_array($k, $i['num'], true), $n % 2 === 1);
            $o .= '</tr>';
        }
        if ($i['mais']) $o .= '<tr><td colspan="' . count($i['cols']) . '" style="padding:6px 8px;color:#64748b;font-style:italic;font-size:11px">… e mais ' . (int)$i['mais'] . ' item(ns). Veja a lista completa no sistema.</td></tr>';
        $o .= '</table></td></tr>';
    }
    return $o . '</table>';
}

/** Seção (Feito, Fechado, Em aberto, Uso do sistema). */
function rsem_secao($titulo, $cor, $fundo, array $itens, $vazio = 'Nada nesta semana.')
{
    $o = '<tr><td style="padding:14px 22px 2px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
        . '<td style="background:' . $fundo . ';border-left:4px solid ' . $cor . ';padding:7px 10px;font-size:13px;font-weight:700;color:' . $cor . ';text-transform:uppercase;letter-spacing:.04em">' . rsem_h($titulo)
        . ($itens ? ' <span style="font-weight:400;color:#64748b;text-transform:none;letter-spacing:0">· ' . count($itens) . ' grupo(s)</span>' : '') . '</td></tr></table></td></tr>'
        . '<tr><td style="padding:8px 22px 0">';
    if (!$itens) return $o . '<div style="font-size:12px;color:#94a3b8;padding:2px 2px 10px">' . rsem_h($vazio) . '</div></td></tr>';
    foreach ($itens as $i) $o .= rsem_bloco($i, $cor);
    return $o . '</td></tr>';
}

function rsem_html(array $R)
{
    $h = 'rsem_h';
    $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $tot = ['medido' => 0.0, 'fechados' => 0, 'nc' => 0, 'ncv' => 0, 'imp' => 0, 'alt' => 0];
    foreach ($R['obras'] as $ob) {
        $tot['medido'] += (float)($ob['medido_semana'] ?? 0); $tot['fechados'] += $ob['kpi']['fechados']; $tot['nc'] += $ob['kpi']['nc_aberto'];
        $tot['ncv'] += $ob['kpi']['nc_vencidas']; $tot['imp'] += $ob['kpi']['imp_aberto']; $tot['alt'] += $ob['kpi']['alteracoes'];
    }
    $o = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Resumo semanal</title></head>'
        . '<body style="margin:0;background:#e9edf3;font-family:Arial,Helvetica,sans-serif;color:#1f2937"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:18px 8px">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:780px;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)">'
        // cabeçalho
        . '<tr><td style="background:#1e3a8a;background-image:linear-gradient(90deg,#b91c1c,#1e3a8a);color:#fff;padding:20px 22px">'
        . '<div style="font-size:11px;opacity:.85;text-transform:uppercase;letter-spacing:.08em">' . $h($sistema) . ' · resumo executivo da gestão</div>'
        . '<div style="font-size:23px;font-weight:700;margin-top:5px">Resumo semanal</div>'
        . '<div style="font-size:14px;margin-top:2px">Semana de ' . tarefa_data_br($R['ini']) . ' a ' . tarefa_data_br($R['fim']) . '</div>'
        . '<div style="font-size:12px;opacity:.85;margin-top:6px">Feito e fechado = só a semana. Em aberto = situação em ' . tarefa_data_br($R['hoje']) . '.</div></td></tr>'
        // indicadores gerais
        . '<tr><td style="padding:14px 16px 4px">' . rsem_cards([
            ['Produção medida na semana', rsem_rs($tot['medido']), '#1d4ed8'],
            ['Fechados na semana', rsem_n($tot['fechados']), '#15803d'],
            ['Alterações no sistema', rsem_n($tot['alt']), '#475569'],
            ['NCs em aberto', $tot['nc'] . ' (' . $tot['ncv'] . ' vencidas)', $tot['ncv'] ? '#b91c1c' : '#b45309'],
            ['Impactos em aberto', rsem_n($tot['imp']), $tot['imp'] ? '#b45309' : '#15803d'],
            ['Tarefas atrasadas', rsem_n($R['tarefas']['atrasadas']), $R['tarefas']['atrasadas'] ? '#b91c1c' : '#15803d']], 3) . '</td></tr>';
    // quadro das obras
    if (count($R['obras']) > 0) {
        $th = static fn($t, $dir = false) => '<th style="padding:7px 8px;background:#1e3a8a;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:.02em;text-align:' . ($dir ? 'right' : 'left') . '">' . $t . '</th>';
        $o .= '<tr><td style="padding:8px 22px 4px"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px">Visão geral das obras</div>'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0"><tr>'
            . $th('Obra') . $th('Medido na semana', true) . $th('Avanço', true) . $th('Fechados', true) . $th('NCs abertas (venc.)', true) . $th('Impactos', true) . $th('Alterações', true) . '</tr>';
        foreach ($R['obras'] as $n => $ob) {
            $k = $ob['kpi']; $z = $n % 2 ? 'background:#f8fafc;' : '';
            $td = static fn($v, $cor = '#1f2937', $b = false) => '<td style="padding:7px 8px;border-bottom:1px solid #eef2f7;text-align:right;white-space:nowrap;' . $z . 'color:' . $cor . ';' . ($b ? 'font-weight:700;' : '') . '">' . $v . '</td>';
            $o .= '<tr><td style="padding:7px 8px;border-bottom:1px solid #eef2f7;' . $z . '"><a href="#obra' . $ob['id'] . '" style="color:#1e3a8a;font-weight:700;text-decoration:none">' . $h($ob['nome']) . '</a></td>'
                . $td(isset($ob['medido_semana']) ? rsem_rs($ob['medido_semana']) : '—', '#1d4ed8', true) . $td($k['pct'] !== null ? rsem_n($k['pct'], 1) . '%' : '—')
                . $td($k['fechados'], $k['fechados'] ? '#15803d' : '#1f2937', (bool)$k['fechados']) . $td($k['nc_aberto'] . ' (' . $k['nc_vencidas'] . ')', $k['nc_vencidas'] ? '#b91c1c' : '#1f2937', (bool)$k['nc_vencidas'])
                . $td($k['imp_aberto'], $k['imp_aberto'] ? '#b45309' : '#1f2937', (bool)$k['imp_aberto']) . $td($k['alteracoes']) . '</tr>';
        }
        $o .= '</table></td></tr>';
    }
    // uma parte por obra
    foreach ($R['obras'] as $ob) {
        $k = $ob['kpi'];
        $o .= '<tr><td id="obra' . $ob['id'] . '" style="padding:22px 22px 4px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
            . '<td style="background:#0f172a;color:#fff;padding:10px 14px;border-radius:6px"><div style="font-size:11px;opacity:.7;text-transform:uppercase;letter-spacing:.06em">Obra</div>'
            . '<div style="font-size:18px;font-weight:700">' . $h($ob['nome']) . '</div></td></tr></table>'
            . rsem_cards([
                ['Medido na semana', isset($ob['medido_semana']) ? rsem_rs($ob['medido_semana']) : '—', '#1d4ed8'],
                ['Avanço acumulado', $k['pct'] !== null ? rsem_n($k['pct'], 1) . '%' : '—', '#1d4ed8'],
                ['Fechados na semana', rsem_n($k['fechados']), '#15803d'],
                ['NCs em aberto', $k['nc_aberto'] . ' (' . $k['nc_vencidas'] . ' venc.)', $k['nc_vencidas'] ? '#b91c1c' : '#b45309'],
                ['Impactos em aberto', rsem_n($k['imp_aberto']), $k['imp_aberto'] ? '#b45309' : '#15803d'],
                ['Alterações no sistema', rsem_n($k['alteracoes']), '#475569']], 3)
            . ($ob['movimento'] ? '' : '<div style="font-size:12px;color:#64748b;padding:4px 6px">Sem lançamentos nesta semana.</div>') . '</td></tr>';
        $o .= rsem_secao('Feito na semana', '#1d4ed8', '#eff6ff', $ob['feito'])
            . rsem_secao('Fechado na semana', '#15803d', '#f0fdf4', $ob['fechado'])
            . rsem_secao('Em aberto', '#b45309', '#fffbeb', $ob['aberto'], 'Nada pendente.');
        if (!empty($ob['uso'])) $o .= rsem_secao('Uso do sistema', '#475569', '#f8fafc', $ob['uso']);
    }
    $T = $R['tarefas'];
    if ($T['feito'] || $T['fechado'] || $T['aberto']) {
        $o .= '<tr><td style="padding:22px 22px 4px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
            . '<td style="background:#0f172a;color:#fff;padding:10px 14px;border-radius:6px"><div style="font-size:11px;opacity:.7;text-transform:uppercase;letter-spacing:.06em">Todas as obras</div>'
            . '<div style="font-size:18px;font-weight:700">Tarefas</div></td></tr></table></td></tr>'
            . rsem_secao('Feito na semana', '#1d4ed8', '#eff6ff', $T['feito']) . rsem_secao('Fechado na semana', '#15803d', '#f0fdf4', $T['fechado']) . rsem_secao('Em aberto', '#b45309', '#fffbeb', $T['aberto'], 'Nada pendente.');
    }
    $link = url_base_sistema() . '/index.php';
    $o .= '<tr><td style="padding:18px 22px 22px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="border-top:1px solid #e2e8f0;padding-top:12px;font-size:11px;color:#64748b;line-height:1.5">'
        . '<a href="' . $h($link) . '" style="display:inline-block;background:#1e3a8a;color:#fff;text-decoration:none;font-weight:700;padding:8px 14px;border-radius:5px;font-size:12px">Abrir o sistema</a><br><br>'
        . 'Este resumo chega toda segunda-feira na caixa da gestão. Cada e-mail e tarefa do Redmine enviados ficam em Gestão › Envios. '
        . 'Para mudar: Painel administrativo › Configurações › Caixa da gestão.</td></tr></table></td></tr>'
        . '</table></td></tr></table></body></html>';
    return $o;
}

/** Texto simples (parte alternativa do e-mail). */
function rsem_texto(array $R)
{
    $l = ['RESUMO SEMANAL · ' . tarefa_data_br($R['ini']) . ' a ' . tarefa_data_br($R['fim']), ''];
    $cel = static fn($c) => is_array($c) ? $c['txt'] : (string)$c;
    $sec = static function ($tit, array $itens) use (&$l, $cel) {
        $l[] = '  ' . $tit . ':';
        if (!$itens) { $l[] = '    nada nesta semana'; return; }
        foreach ($itens as $i) {
            $l[] = '    - ' . $i['t'] . ': ' . $i['v'];
            foreach ($i['kpis'] ?? [] as $k) $l[] = '        ' . $k[0] . ': ' . $k[1];
            if ($i['rows']) { $l[] = '        ' . implode(' | ', $i['cols']); foreach ($i['rows'] as $r) $l[] = '        ' . implode(' | ', array_map($cel, $r)); }
            if ($i['mais']) $l[] = '        … e mais ' . $i['mais'];
        }
    };
    foreach ($R['obras'] as $ob) {
        $l[] = strtoupper($ob['nome']);
        $sec('FEITO', $ob['feito']); $sec('FECHADO', $ob['fechado']); $sec('EM ABERTO', $ob['aberto']);
        if (!empty($ob['uso'])) $sec('USO DO SISTEMA', $ob['uso']);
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
