<?php
// ====================================================================================================================
// MEDIÇÃO PELO AVANÇO DA OBRA (fiscalização e apoio técnico à montagem). A empresa nesse modo NÃO lança produção: o realizado de
// cada atividade do catálogo dela = quantidade contratada × avanço da obra nas atividades de montagem ligadas (fontes), ou seja
// Σ executado pelas montadoras ÷ Σ quantidade das montadoras nas mesmas atividades (código sem o prefixo da empresa, ex. 3.1.1-01).
// % do item = Σ (peso × avanço); medido = % do item × valor do item; BM = acumulado − BMs anteriores (iguais às demais empresas).
// Configuração em sistema.bm_avanco_obra = {empresa: {fontes: {codigo: [chaves da obra]}}}. Atividade sem "fontes" usa a própria
// chave (ex.: atividade recebida por transferência de saldo); lista vazia = sem atividade de montagem correspondente (fica em 0%).
// Primeiro uso: ESTRUTURA MONTAGENS (sigla SE) na obra 198, a partir da planilha "BM ESTRUTURA MONTAGENS - QPC" e do memorial de
// cálculo "MC MONTAGEM" de cada BM (inc/bm_estrutura_se.json): BM1 03/09, BM2 05/10 e BM3 05/11/2026 já fechados.
// ====================================================================================================================

function bm_avanco_cfg()
{
    $c = json_decode((string)sistema_ler('bm_avanco_obra', '{}'), true);
    return is_array($c) ? $c : [];
}

function bm_avanco_chave($codigo)
{
    return preg_match('/^[^-]+-(.+)$/', (string)$codigo, $m) ? $m[1] : (string)$codigo;
}

/**
 * Empresa ESTRUTURA MONTAGENS (SE) na obra 198: catálogo, BMs da planilha fechados e fontes da fórmula.
 * Roda uma vez por versão do arquivo (sistema.bm_avanco_se_versao). Versão 2: catálogo com o ADT 02D/2026 (Área de Vivência)
 * e BM1 (03/09), BM2 (05/10) e BM3 (05/11/2026) fechados com o realizado dos memoriais. BM já fechado no sistema não é tocado;
 * atividade existente é atualizada (quantidade, peso, valor do item); os BMs fechados guardam os valores da época.
 */
function bm_avanco_semear_estrutura()
{
    if (sistema_ler('dados_legados', '0') !== '1') {
        return;
    }
    $arq = __DIR__ . '/bm_estrutura_se.json';
    $d = is_file($arq) ? json_decode((string)file_get_contents($arq), true) : null;
    if (!is_array($d) || empty($d['atividades'])) {
        return;
    }
    $ver = (int)($d['versao'] ?? 1);
    $feita = (int)sistema_ler('bm_avanco_se_versao', sistema_ler('bm_avanco_se_semeado', '') !== '' ? '1' : '0');
    if ($feita >= $ver) {
        return;
    }
    $emp = (string)$d['empresa'];
    $itemDe = function ($cod) { return preg_match('/^[^-]+-(.+)-\d+$/', (string)$cod, $m) ? $m[1] : ''; };
    $pdo = bd();
    $pdo->beginTransaction();
    try {
        if (!q('SELECT id FROM empresas WHERE nome = ?', [$emp])->fetch()) {
            $ordem = (int)q('SELECT COALESCE(MAX(ordem), -1) + 1 FROM empresas')->fetchColumn();
            q('INSERT INTO empresas (aba, nome, col_obs, ordem) VALUES (?, ?, ?, ?)', [$emp, $emp, null, $ordem]);
        }
        $itens = [];
        foreach ($d['itens'] as $it) { $itens[$it['item']] = $it; }
        $existe = array_flip(q('SELECT codigo FROM bm_atividades WHERE empresa = ?', [$emp])->fetchAll(PDO::FETCH_COLUMN));
        $fontes = [];
        foreach ($d['atividades'] as $a) {
            $it = $itens[$a['item']] ?? null;
            if (!$it) { continue; }
            $fontes[$a['codigo']] = array_values($a['fontes']);
            $obs = $a['fontes'] ? 'Medida pelo avanço da obra em ' . implode(', ', $a['fontes']) : 'Sem atividade de montagem correspondente na obra (avanço 0% até ligar uma fonte)';
            $vals = [$a['item'], $it['desc'], $a['atividade'], $a['unidade'], $a['qtd'], $a['peso'], $it['valor'], $it['valor'], $obs];
            if (isset($existe[$a['codigo']])) {
                q('UPDATE bm_atividades SET item = ?, item_desc = ?, atividade = ?, unidade = ?, qtd = ?, peso = ?, valor_qpc = ?, valor_rotula = ?, obs = ? WHERE empresa = ? AND codigo = ?',
                    array_merge($vals, [$emp, $a['codigo']]));
            } else {
                q('INSERT INTO bm_atividades (item, item_desc, atividade, unidade, qtd, peso, valor_qpc, valor_rotula, obs, codigo, empresa, controle) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    array_merge($vals, [$a['codigo'], $emp, '']));
            }
        }
        // BMs já medidos (planilha): corte, fechamento congelado e sinal de contrato 0% (a planilha não desconta sinal)
        foreach ($d['bms'] as $b) {
            $n = (int)$b['bm'];
            if (q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$emp, $n])->fetchColumn()) { continue; }
            if (!q('SELECT 1 FROM bm_periodos WHERE empresa = ? AND bm = ?', [$emp, $n])->fetchColumn()) {
                q('INSERT INTO bm_periodos (empresa, bm, corte, obs) VALUES (?, ?, ?, ?)', [$emp, $n, $b['corte'], 'BM' . $n . ' da planilha da Estrutura Montagens']);
            }
            q('INSERT INTO bm_fechamentos (empresa, bm, fechado_em, competencia, equip, comb, litros, obs, desc_mes) VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?)',
                [$emp, $n, $b['corte'], $b['competencia'], $b['obs'], $b['competencia']]);
            foreach ($b['atividades'] as $cod => $x) {
                $item = $itemDe($cod);
                $v = (float)($b['itens'][$item] ?? 0);
                q('INSERT INTO bm_fech_atividades (empresa, bm, codigo, item, realizado, qtd, peso, valor_qpc, valor_rotula) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [$emp, $n, $cod, $item, (float)$x[2], (float)$x[0], (float)$x[1], $v, $v]);
            }
            if (!q("SELECT 1 FROM bm_deducoes WHERE empresa = ? AND tipo = 'SINAL DE CONTRATO'", [$emp])->fetchColumn()) {
                q('INSERT INTO bm_deducoes (empresa, bm, data, tipo, descricao, valor, contrato, percentual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [$emp, $n, $b['corte'], 'SINAL DE CONTRATO', 'Sem sinal de contrato (planilha da Estrutura Montagens)', 0, 'RÓTULA', 0]);
            }
        }
        $cfg = bm_avanco_cfg();
        $cfg[$emp] = array_merge($cfg[$emp] ?? [], ['sigla' => $d['prefixo'], 'contrato' => $d['contrato'], 'aditivos' => $d['aditivos'] ?? '',
            'fontes' => (object)array_merge($fontes, (array)($cfg[$emp]['fontes'] ?? []))]);   // mantém 'execucao' (atividades recebidas por transferência)
        sistema_gravar('bm_avanco_obra', json_encode($cfg, JSON_UNESCAPED_UNICODE));
        $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
        if (sistema_ler('bm_avanco_se_semeado', '') === '') { sistema_gravar('bm_avanco_se_semeado', $agora); }
        sistema_gravar('bm_avanco_se_versao', (string)$ver);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('bm_avanco_semear_estrutura: ' . $e->getMessage());
    }
}

/** Mesma conta no servidor (Meu dashboard): fração da obra executada nas chaves, só com as empresas que não medem pelo avanço. */
function bm_avanco_fracao(array $chaves, array $ativ, callable $realizado, $ate, array $cfg)
{
    if (!$chaves) { return 0.0; }
    $alvo = array_flip($chaves);
    $real = 0.0; $qtd = 0.0; $extra = 0.0;
    foreach ($ativ as $x) {
        if (!isset($alvo[bm_avanco_chave_obra($cfg, $x)])) { continue; }
        if (bm_avanco_mede($cfg, $x)) { $extra += (float)$realizado($x, $ate); continue; }   // montagem apontada pela própria fiscalização: executado na obra
        $q = (float)$x['qtd'];
        if ($q <= 0) { continue; }
        $qtd += $q; $real += min($q, (float)$realizado($x, $ate));
    }
    return $qtd > 0 ? min(1.0, ($real + $extra) / $qtd) : 0.0;
}

function bm_avanco_fontes(array $cfg, array $a)
{
    $f = $cfg[$a['empresa']]['fontes'] ?? [];
    $f = is_array($f) ? $f : (array)$f;
    return array_key_exists($a['codigo'], $f) ? array_values((array)$f[$a['codigo']]) : [bm_avanco_chave($a['codigo'])];
}

// Atividades de EXECUÇÃO de uma empresa de fiscalização (recebidas por transferência de saldo de uma montadora): {codigo: chave da obra}.
// Elas não são medidas pelo avanço: são lançadas como as de qualquer montadora e entram no avanço da obra pela chave de origem (ex. 3.3.3-01).
function bm_avanco_execucao(array $cfg, $emp)
{
    $e = $cfg[$emp]['execucao'] ?? [];
    return is_array($e) ? $e : (array)$e;
}

function bm_avanco_mede(array $cfg, array $a)
{
    return isset($cfg[$a['empresa']]) && !array_key_exists($a['codigo'], bm_avanco_execucao($cfg, $a['empresa']));
}

function bm_avanco_chave_obra(array $cfg, array $a)
{
    $e = bm_avanco_execucao($cfg, $a['empresa']);
    return isset($e[$a['codigo']]) ? (string)$e[$a['codigo']] : bm_avanco_chave($a['codigo']);
}

