<?php
// Composição de fixadores: reutiliza as regras da obra; não cria coeficientes próprios.
function sol_fix_catalogo()
{
    $out = [];
    foreach ((array)(estoque_planilha_ler()['materiais'] ?? []) as $m) {
        $tag = mb_strtoupper(trim((string)($m['tag'] ?? '')));
        if ($tag !== '') $out[$tag] = ['nome' => (string)($m['produto'] ?? $m['material'] ?? $tag), 'tipo' => (string)($m['tipo_material'] ?? ''), 'peso_unit' => (float)($m['peso_unitario'] ?? 0), 'un' => (string)($m['unidade'] ?? 'un')];
    }
    foreach (q('SELECT codigo, material, tipo_material, unidade FROM materiais')->fetchAll() as $m) {
        $tag = mb_strtoupper(trim((string)$m['codigo']));
        if ($tag === '') continue;
        if (!isset($out[$tag])) $out[$tag] = ['peso_unit' => 0];
        $out[$tag]['nome'] = (string)($m['material'] ?: ($out[$tag]['nome'] ?? $tag));
        $out[$tag]['tipo'] = (string)($m['tipo_material'] ?? '');
        $out[$tag]['un'] = (string)($m['unidade'] ?: 'un');
    }
    return $out;
}

function sol_fix_eh($tag, $nome, $tipo = '')
{
    return preg_match('/^F[GJX]\d/i', $tag) || preg_match('/FIXADOR|PARAF|PORCA|ARRUEL|CHUMB|REBITE|TIRAFUNDO|PINO\b/iu', $tipo . ' ' . $nome);
}

function sol_fix_regras()
{
    if (!function_exists('carregar_regras_baixa')) require_once __DIR__ . '/modelo.php';
    $r = carregar_regras_baixa() ?: [];
    $cad = sol_fix_catalogo(); $out = [];
    $add = static function (array $caminho, $nome, $un, array $lista, $campo, $estimado = false) use (&$out, $cad) {
        $itens = [];
        foreach ($lista as $it) {
            $tag = mb_strtoupper(trim((string)($it['codigo'] ?? $it['tag'] ?? '')));
            $m = $cad[$tag] ?? [];
            $rotulo = (string)($m['nome'] ?? $it['descricao'] ?? $tag);
            if (!$tag || !sol_fix_eh($tag, $rotulo, $m['tipo'] ?? '')) continue;
            $por = sol_num($it[$campo] ?? 0);
            if (!is_finite($por) || $por < 0) throw new InvalidArgumentException('Coeficiente inválido na regra de fixadores: ' . $nome . ' / ' . $tag . '. Confira a regra cadastrada.');
            if ($por == 0) continue;
            if (!isset($itens[$tag])) $itens[$tag] = ['tag' => $tag, 'nome' => $rotulo, 'por_unidade' => 0, 'un' => $m['un'] ?? 'un', 'peso_unit' => (float)($m['peso_unit'] ?? 0)];
            $itens[$tag]['por_unidade'] += $por;
            $estimado = $estimado || !empty($it['estimado']);
        }
        if (!$itens) return;
        $id = hash('sha256', json_encode($caminho, JSON_UNESCAPED_UNICODE));
        $out[$id] = ['id' => $id, 'nome' => (string)$nome, 'un' => (string)$un, 'estimado' => (bool)$estimado, 'itens' => array_values($itens)];
    };
    foreach ((array)($r['consumo_por_servico'] ?? []) as $nome => $cfg) {
        if (!is_array($cfg) || str_starts_with((string)$nome, '_')) continue;
        // O içamento dispõe da composição exata por letra. Não oferece a média genérica junto dela.
        $eventos = array_column((array)($r['eventos'] ?? []), null, 'codigo');
        $exata = ['IÇAMENTO JOIST' => 'JOIST_ICADA', 'VIGAS APOIO' => 'VIGA_APOIO_MONTADA', 'VIGAS INTERMEDIÁRIAS' => 'VIGA_INTERM_MONTADA', 'VIGAS VC01' => 'VIGA_VC01_MONTADA'];
        $temExata = isset($exata[mb_strtoupper($nome)], $eventos[$exata[mb_strtoupper($nome)]]) && !empty($r['criterio_por_letra']);
        if (!$temExata) $add(['servico', $nome], $nome . ' - regra por unidade', $cfg['unidade'] ?? 'unidade do serviço', (array)($cfg['itens'] ?? []), 'por_unidade');
        foreach ((array)($cfg['por_peca'] ?? []) as $familia => $kit) if (is_array($kit)) $add(['peca', $nome, $familia], $nome . ' / ' . $familia, 'peça', $kit, 'quantidade');
        foreach ((array)($cfg['por_etapa'] ?? []) as $etapa => $familias) foreach ((array)$familias as $familia => $kit) if (is_array($kit)) $add(['etapa', $nome, $etapa, $familia], $etapa . ' / ' . $familia, 'peça', $kit, 'quantidade');
    }
    // Usa o mesmo resolvedor do apontamento, inclusive parafusos por letra e kits dos pilaretes do oitão.
    foreach ((array)($r['criterio_por_letra'] ?? []) as $letra => $crit) {
        foreach (['JOIST_ICADA', (string)($crit['evento_viga'] ?? '')] as $evento) {
            if ($evento === '' || ($evento === 'JOIST_ICADA' && !empty($crit['oitao']))) continue;
            $ev = ['tipo' => $evento, 'letra' => (string)$letra, 'n_joists' => 1];
            $kit = [];
            foreach (consumo_evento($ev, $r) as $tag => $qtd) $kit[] = ['codigo' => $tag, 'quantidade' => $qtd];
            $add(['evento', $evento, $letra], ($evento === 'JOIST_ICADA' ? 'Içamento de joist' : 'Montagem ' . ($crit['viga'] ?? $evento)) . ' - letra ' . $letra, $evento === 'JOIST_ICADA' ? 'joist' : 'viga', $kit, 'quantidade');
        }
    }
    $atividades = json_decode((string)sistema_ler('fixadores_atividade', '{}'), true);
    foreach ((array)$atividades as $key => $cfg) {
        $kit = [];
        foreach ((array)($cfg['linhas'] ?? []) as $l) {
            $por = $l['por_unidade'] ?? 0;
            foreach ([[$l['tag'] ?? '', $por], [$l['arruela'] ?? '', $l['arruela_qtd'] ?? $por], [$l['porca'] ?? '', $l['porca_qtd'] ?? $por]] as [$tag, $qtd]) $kit[] = ['codigo' => $tag, 'por_unidade' => $qtd];
        }
        $add(['atividade', (string)$key], 'Atividade ' . $key . ' - fixadores cadastrados', $cfg['unidade'] ?? 'unidade da atividade', $kit, 'por_unidade');
    }
    uasort($out, static fn($a, $b) => strnatcasecmp($a['nome'], $b['nome']));
    return $out;
}

function sol_fix_calcular($bases)
{
    if (!is_array($bases) || count($bases) > 100) throw new InvalidArgumentException('Informe até 100 regras de fixadores.');
    $regras = sol_fix_regras(); $normal = []; $itens = []; $memoria = [];
    foreach ($bases as $base) {
        $id = is_array($base) ? (string)($base['regra'] ?? '') : '';
        $qtd = sol_num($base['quantidade'] ?? 0);
        if (!isset($regras[$id])) throw new InvalidArgumentException('Uma regra de fixadores não está mais disponível na obra. Escolha novamente.');
        if (!is_finite($qtd) || $qtd <= 0 || $qtd > 10000000) throw new InvalidArgumentException('Informe uma quantidade válida para a regra de fixadores.');
        $normal[$id] = ($normal[$id] ?? 0) + $qtd;
        if ($normal[$id] > 10000000) throw new InvalidArgumentException('Quantidade acumulada alta demais para a regra.');
    }
    ksort($normal);
    foreach ($normal as $id => $qtd) {
        $regra = $regras[$id];
        $memoria[] = ['regra' => $id, 'nome' => $regra['nome'], 'quantidade' => $qtd, 'un' => $regra['un'], 'estimado' => $regra['estimado']];
        foreach ($regra['itens'] as $it) {
            $tag = $it['tag'];
            if (!isset($itens[$tag])) $itens[$tag] = $it + ['necessario' => 0, 'composicao' => []];
            $nec = $qtd * $it['por_unidade'];
            $itens[$tag]['necessario'] += $nec;
            $itens[$tag]['composicao'][] = ['regra' => $regra['nome'], 'quantidade' => $qtd, 'por_unidade' => $it['por_unidade'], 'necessario' => $nec];
        }
    }
    foreach ($itens as &$it) {
        // Soma antes de arredondar. Fixadores são peças inteiras, não frações de parafuso.
        $it['necessario'] = max(1.0, ceil(round($it['necessario'], 7)));
        if ($it['necessario'] > 10000000) throw new InvalidArgumentException('Necessidade de fixadores alta demais; divida a solicitação.');
    }
    unset($it); ksort($itens);
    $limpas = [];
    foreach ($normal as $id => $qtd) $limpas[] = ['regra' => $id, 'quantidade' => $qtd];
    return ['bases' => $limpas, 'memoria' => $memoria, 'itens' => array_values($itens), 'hash' => hash('sha256', json_encode([$limpas, array_values($itens)], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION))];
}
