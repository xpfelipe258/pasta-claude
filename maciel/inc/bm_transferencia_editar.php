<?php
// Edição auditada de transferências e ajustes financeiros independentes.
// A chamada usa a transação, a permissão financeira e o CSRF do roteador bm/transferir.
function bm_te_num($v, $nome) {
    if (!is_scalar($v) || is_bool($v) || trim((string)$v) === '' || !is_numeric(str_replace(',', '.', (string)$v))) throw new ErroValidacao("Informe $nome válido.");
    $n = (float)str_replace(',', '.', (string)$v);
    if (!is_finite($n) || $n < 0 || $n > 1e12) throw new ErroValidacao("Informe $nome entre zero e o limite permitido.");
    return $n;
}
function bm_te_piso($empresa, $codigo) {
    $qtd = 0; $valor = 0;
    $rows = q('SELECT * FROM bm_fech_atividades WHERE empresa = ? ORDER BY bm, item', [$empresa])->fetchAll();
    $pesos = [];
    foreach ($rows as $a) { $k = $a['bm'].'|'.$a['item']; $pesos[$k] = ($pesos[$k] ?? 0) + (float)$a['peso']; }
    foreach ($rows as $a) if ($a['codigo'] === $codigo) {
        $r = (float)$a['realizado']; $qtd = max($qtd, $r);
        $sp = $pesos[$a['bm'].'|'.$a['item']] ?? 0;
        $v = $sp > 0 && (float)$a['qtd'] > 0 ? (float)$a['valor_rotula'] * (float)$a['peso'] / $sp * $r / (float)$a['qtd'] : 0;
        $valor = max($valor, $v);
    }
    return [$qtd, $valor];
}
function bm_te_validar_catalogo(array $a, array $item, $dq, $dv) {
    $novoQ = (float)$a['qtd'] + $dq;
    $novoV = bm_transf_preco($a, $item)['valor'] + $dv;
    [$minQ, $minV] = bm_te_piso($a['empresa'], $a['codigo']);
    if ($novoQ < -1e-6 || $novoV < -0.005 || $novoQ + 1e-6 < $minQ || $novoV + 0.005 < $minV)
        throw new ErroValidacao($a['codigo'].': ajuste ultrapassa o saldo disponível ou reduz o catálogo abaixo do já medido em BM fechado.');
}
function bm_transferencia_editar(array $c, array $u) {
    if (!usuario_admin_da_obra($u)) throw new ErroValidacao('Só o administrador da obra ajusta transferências.');
    // Ordem fixa evita duas edições simultâneas do mesmo catálogo.
    if (bd()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') q('SELECT id FROM bm_atividades ORDER BY id FOR UPDATE')->fetchAll();   // SQLite (teste local) não tem FOR UPDATE
    $lista = bm_transf_ler(); $ix = null;
    foreach ($lista as $i => $t) if ((int)$t['id'] === (int)($c['id'] ?? 0)) { $ix = $i; break; }
    if ($ix === null) throw new ErroValidacao('Transferência não encontrada.');
    $r = $lista[$ix];
    $restrita = usuario_empresa_restrita($u);
    if ($restrita && !in_array($restrita, [$r['de'], $r['para']], true)) throw new ErroValidacao('Transferência de outra empresa.');
    $token = (string)($c['token'] ?? '');
    if (!preg_match('/^[a-zA-Z0-9-]{16,80}$/D', $token)) throw new ErroValidacao('Identificador do ajuste inválido.');
    $pedidoHash = hash('sha256', json_encode($c, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
    foreach (($r['alteracoes'] ?? []) as $h) if (($h['token'] ?? '') === $token) {
        if (($h['pedido_hash'] ?? '') !== $pedidoHash) throw new ErroValidacao('A tentativa anterior já foi salva. Reabra a transferência antes de fazer outro ajuste.');
        return ['transferencia' => $r, 'repetido' => true];
    }
    if ((int)($c['versao'] ?? -1) !== (int)($r['edicao_versao'] ?? 0)) throw new ErroValidacao('A transferência foi alterada por outra pessoa. Reabra e confira os valores.');
    $motivo = trim((string)($c['motivo'] ?? ''));
    if ($motivo === '' || mb_strlen($motivo) > 500) throw new ErroValidacao('Informe o motivo do ajuste (até 500 caracteres).');
    $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    $historico = ['token' => $token, 'pedido_hash' => $pedidoHash, 'modo' => $c['modo'], 'em' => $agora, 'por' => $u['nome'] ?? '', 'usuario_id' => $u['id'] ?? null, 'motivo' => $motivo];
    if ($c['modo'] === 'financeiro') {
        $empresa = (string)($c['empresa'] ?? '');
        if (!in_array($empresa, [$r['de'], $r['para']], true) || ($restrita && $empresa !== $restrita)) throw new ErroValidacao('Empresa inválida para o ajuste financeiro.');
        $bm = filter_var($c['bm'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if (!$bm || q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$empresa, $bm])->fetchColumn()) throw new ErroValidacao('Escolha um BM em aberto.');
        if ($bm !== bm_tr_bm_aberto($empresa) && !isset(bm_periodos_numerados($empresa)[$bm])) throw new ErroValidacao('BM não cadastrado.');
        $qtd = round(bm_te_num($c['quantidade'] ?? null, 'uma quantidade'), 4);
        $unit = round(bm_te_num($c['unitario'] ?? null, 'um valor unitário'), 6);
        $valor = round($qtd * $unit, 2);
        if ($qtd <= 0 || $valor <= 0 || $valor > 1e12) throw new ErroValidacao('Quantidade e valor total devem ser maiores que zero.');
        $op = (string)($c['operacao'] ?? '');
        if (!in_array($op, ['credito', 'desconto'], true)) throw new ErroValidacao('Escolha crédito ou desconto.');
        $valor = $op === 'credito' ? -$valor : $valor;
        $txt = mb_substr('Ajuste financeiro da transferência nº '.$r['id'].' — '.$op.'; '.$qtd.' × R$ '.number_format($unit, 2, ',', '.').' — '.$motivo, 0, 250);
        q('INSERT INTO bm_deducoes (empresa, bm, data, tipo, descricao, valor, contrato) VALUES (?, ?, ?, ?, ?, ?, ?)', [$empresa, $bm, substr($agora, 0, 10), 'OUTROS', $txt, $valor, 'RÓTULA']);
        $historico += ['empresa' => $empresa, 'bm' => $bm, 'quantidade' => $qtd, 'unitario' => $unit, 'valor' => $valor, 'operacao' => $op];
    } elseif ($c['modo'] === 'catalogo') {
        if ($restrita) throw new ErroValidacao('O ajuste dos dois catálogos exige acesso administrativo às duas empresas.');
        if (empty($r['ajustado'])) throw new ErroValidacao('Transferência antiga: concilie os catálogos antes de editar.');
        if (!isset($c['linhas']) || !is_array($c['linhas']) || count($c['linhas']) !== count($r['linhas'])) throw new ErroValidacao('Envie todas as atividades da transferência.');
        $entrada = [];
        foreach ($c['linhas'] as $l) {
            if (!is_array($l) || !is_string($l['codigo'] ?? null) || isset($entrada[$l['codigo']])) throw new ErroValidacao('Atividade inválida ou repetida.');
            $entrada[$l['codigo']] = $l;
        }
        $deltas = []; $escopos = []; $novas = []; $totalDe = 0; $totalPara = 0; $mudou = false;
        foreach ($r['linhas'] as $old) {
            $l = $entrada[$old['codigo_de']] ?? null;
            if (!$l) throw new ErroValidacao('Atividade não encontrada na edição.');
            $qtd = round(bm_te_num($l['qtd'] ?? null, 'uma quantidade'), 4);
            $vde = round(bm_te_num($l['valor_de'] ?? null, 'um valor cedido'), 2);
            $vpara = round(bm_te_num($l['valor_para'] ?? null, 'um valor recebido'), 2);
            if ($qtd == 0 && ($vde != 0 || $vpara != 0)) throw new ErroValidacao('Quantidade zero exige valores zero.');
            $dq = $qtd - (float)$old['saldo']; $vd = $vde - (float)$old['valor_de']; $vp = $vpara - (float)$old['valor_para'];
            $mudou = $mudou || abs($dq) > 1e-6 || abs($vd) > 0.005 || abs($vp) > 0.005;
            foreach ([[$r['de'], $old['codigo_de'], -$dq, -$vd], [$r['para'], $old['codigo_para'], $dq, $vp]] as [$emp, $cod, $q, $v]) {
                $a = q('SELECT * FROM bm_atividades WHERE empresa = ? AND codigo = ?', [$emp, $cod])->fetch();
                if (!$a) throw new ErroValidacao('Atividade '.$cod.' não existe mais no catálogo.');
                $item = q('SELECT * FROM bm_atividades WHERE empresa = ? AND item = ? ORDER BY id', [$emp, $a['item']])->fetchAll();
                $prev = $deltas[$emp][$a['item']][$cod] ?? [0, 0];
                bm_te_validar_catalogo($a, $item, $q + $prev[0], $v + $prev[1]);
                $deltas[$emp][$a['item']][$cod] = [$q + $prev[0], $v + $prev[1]];
                $escopos[$emp.'|'.$cod] = [$emp, $a['controle'], $a['qtd'], $q + $prev[0]];
            }
            $novo = $old; $novo['saldo'] = $qtd; $novo['valor_de'] = $vde; $novo['valor_para'] = $vpara;
            $novo['unit_de'] = $qtd > 0 ? $vde / $qtd : $old['unit_de']; $novo['unit_para'] = $qtd > 0 ? $vpara / $qtd : $old['unit_para'];
            $novas[] = $novo; $totalDe += $vde; $totalPara += $vpara;
        }
        if (!$mudou) return ['transferencia' => $r, 'sem_alteracao' => true];
        $historico['antes'] = ['linhas' => $r['linhas'], 'total_de' => $r['total_de'], 'total_para' => $r['total_para']];
        foreach ($deltas as $emp => $itens) foreach ($itens as $item => $ds) bm_tr_item_ajustar($emp, (string)$item, $ds);
        foreach ($escopos as $s) bm_tr_servico_escopo(...$s);
        $r['linhas'] = $novas; $r['total_de'] = round($totalDe, 2); $r['total_para'] = round($totalPara, 2);
        $txt = bm_tr_descricoes($r);
        // Atualiza só os registros informativos ligados pelo identificador, sem atingir nº 10 ao editar nº 1.
        foreach (q("SELECT * FROM bm_deducoes WHERE tipo = 'ADITIVO' AND empresa IN (?, ?)", [$r['de'], $r['para']])->fetchAll() as $ded) {
            if (!preg_match('/^Transfer[eê]ncia nº ([0-9]+):/u', (string)$ded['descricao'], $m) || (int)$m[1] !== (int)$r['id']) continue;
            $recebe = $ded['empresa'] === $r['para'];
            q('UPDATE bm_deducoes SET descricao = ?, valor = ? WHERE id = ?', [$recebe ? $txt['recebe'] : $txt['cede'], $recebe ? $r['total_para'] : -$r['total_de'], $ded['id']]);
        }
    } else throw new ErroValidacao('Tipo de ajuste inválido.');
    $r['alteracoes'][] = $historico; $r['edicao_versao'] = (int)($r['edicao_versao'] ?? 0) + 1;
    $r['editado_em'] = $agora; $r['editado_por'] = $u['nome'] ?? '';
    $lista[$ix] = $r; sistema_gravar('bm_transferencias', json_encode($lista, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
    return ['transferencia' => $r];
}
