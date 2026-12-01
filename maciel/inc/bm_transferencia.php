<?php
// Transferência de saldo do catálogo do BM entre empresas (Medição › Períodos e deduções).
// Regra (pedido do usuário em 2026-12-01): a atividade que a empresa que recebe JÁ TEM (mesmo código sem o prefixo, ex. 3.1.1-01,
// e mesma unidade) recebe a quantidade e o valor SOMADOS, no preço unitário dela; a que ela não tem entra como ATIVIDADE NOVA com o
// mesmo código (prefixo dela), no item de mesmo número. Na empresa que cede, a quantidade e o valor transferidos SAEM do catálogo.
// Os BMs já fechados não mudam (ficam congelados em bm_fech_atividades) e o Boletim mede o período pelo valor em R$ congelado.

function bm_copia_sufixo($cod)
{
    $p = strpos((string)$cod, '-');
    return $p === false ? (string)$cod : substr((string)$cod, $p + 1);
}

// Valor e preço unitário de uma atividade = valor do item × peso da atividade ÷ soma dos pesos do item.
function bm_transf_preco(array $a, array $doItem)
{
    $soma = 0; foreach ($doItem as $x) $soma += (float)$x['peso'];
    $peso = $soma > 0 ? (float)$a['peso'] / $soma : 0;
    $val = (float)$a['valor_rotula'] * $peso;
    return ['valor' => $val, 'unit' => (float)$a['qtd'] > 0 ? $val / (float)$a['qtd'] : 0];
}

function bm_tr_unidade($u)
{
    $u = mb_strtolower(trim((string)$u));
    $u = strtr($u, ['²' => '2', 'ã' => 'a', 'á' => 'a', 'ç' => 'c', '.' => '', ' ' => '']);
    return ['und' => 'un', 'unid' => 'un', 'unidade' => 'un', 'vao' => 'vao', 'vaos' => 'vao', 'm2' => 'm2', 'ruas' => 'rua'][$u] ?? $u;
}

// Prefixo dos códigos da empresa (ex.: CMM em CMM-3.1.1-01); sem catálogo, a primeira palavra do nome.
function bm_tr_prefixo($empresa)
{
    foreach (q('SELECT codigo FROM bm_atividades WHERE empresa = ? ORDER BY id', [$empresa])->fetchAll(PDO::FETCH_COLUMN) as $c) {
        if (strpos($c, '-') !== false) return substr($c, 0, strpos($c, '-'));
    }
    $base = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', explode(' ', trim($empresa))[0]) ?: $empresa;
    return substr(preg_replace('/[^A-Z0-9]/', '', strtoupper($base)), 0, 10) ?: 'EMP';
}

// Atividade igual na empresa que recebe: mesmo código sem o prefixo e mesma unidade.
function bm_tr_par(array $a, array $ativPara)
{
    foreach ($ativPara as $b) {
        if (bm_copia_sufixo($b['codigo']) === bm_copia_sufixo($a['codigo']) && bm_tr_unidade($b['unidade']) === bm_tr_unidade($a['unidade'])) return $b;
    }
    return null;
}

// Código da atividade nova na empresa que recebe: prefixo dela + código da cedente (CMM-3.3.7-01); se já existir com outra unidade, -T, -T2…
function bm_tr_codigo_novo($prefixo, $codDe, array $usados)
{
    $base = $prefixo . '-' . bm_copia_sufixo($codDe);
    $c = $base; $n = 1;
    while (in_array($c, $usados, true) || q('SELECT 1 FROM bm_atividades WHERE codigo = ?', [$c])->fetchColumn()) { $c = $base . '-T' . ($n > 1 ? $n : ''); $n++; }
    return $c;
}

// Ajusta um item do catálogo de uma empresa: $deltas = [codigo => [dq, dv]] (quantidade e valor R$ a somar; negativos para tirar),
// $novas = linhas novas [codigo, item_desc, atividade, unidade, qtd, valor, controle, obs]. Cada atividade guarda o próprio valor
// (o valor do item passa a ser a soma e os pesos são refeitos pelo valor), então o preço unitário das demais não muda.
// O valor para o cliente (QPC) acompanha na mesma proporção do item ($kQpc = QPC ÷ RÓTULA; null = não tem).
function bm_tr_item_ajustar($empresa, $item, array $deltas, array $novas = [], $kQpcNovo = null)
{
    $rows = q('SELECT * FROM bm_atividades WHERE empresa = ? AND item = ? ORDER BY id', [$empresa, $item])->fetchAll();
    $V = $rows ? (float)$rows[0]['valor_rotula'] : 0;
    $Q = $rows && $rows[0]['valor_qpc'] !== null && $rows[0]['valor_qpc'] !== '' ? (float)$rows[0]['valor_qpc'] : null;
    $k = $rows ? ($Q !== null && $V > 0 ? $Q / $V : null) : $kQpcNovo;
    $sp = 0; foreach ($rows as $r) $sp += (float)$r['peso'];
    $lin = [];
    foreach ($rows as $r) {
        $v = $sp > 0 ? $V * (float)$r['peso'] / $sp : 0;
        $d = $deltas[$r['codigo']] ?? [0, 0];
        $lin[] = ['id' => (int)$r['id'], 'qtd' => max(0, (float)$r['qtd'] + $d[0]), 'v' => max(0, $v + $d[1])];
    }
    foreach ($novas as $n) $lin[] = ['novo' => $n, 'qtd' => (float)$n['qtd'], 'v' => (float)$n['valor']];
    $V2 = 0; foreach ($lin as $l) $V2 += $l['v'];
    $V2r = round($V2, 2);
    $Q2 = $k !== null ? round($V2 * $k, 2) : null;
    $nPos = 0; foreach ($lin as $l) if ($l['v'] > 0) $nPos++;
    foreach ($lin as $l) {
        $peso = $V2 > 0 ? round($l['v'] / $V2, 10) : 0;
        if (isset($l['id'])) {
            q('UPDATE bm_atividades SET qtd = ?, peso = ?, valor_rotula = ?, valor_qpc = ? WHERE id = ?', [round($l['qtd'], 4), $peso, $V2r, $Q2, $l['id']]);
        } else {
            $n = $l['novo'];
            q('INSERT INTO bm_atividades (codigo, empresa, item, item_desc, atividade, unidade, qtd, peso, valor_qpc, valor_rotula, controle, obs) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$n['codigo'], $empresa, $item, $n['item_desc'], $n['atividade'], $n['unidade'], round($l['qtd'], 4), $peso, $Q2, $V2r, $n['controle'] ?? null, mb_substr((string)($n['obs'] ?? ''), 0, 250)]);
        }
    }
    return ['valor_antes' => $V, 'valor_depois' => $V2r, 'atividades' => count($lin)];
}

// Coluna da grade (serviço) ligada à atividade: a quantidade do serviço acompanha a da atividade quando as duas eram iguais.
function bm_tr_servico_escopo($empresa, $controle, $qtdAntes, $dq)
{
    $controle = trim((string)$controle);
    if ($controle === '') return false;
    $eid = q('SELECT id FROM empresas WHERE nome = ?', [$empresa])->fetchColumn();
    if (!$eid) return false;
    foreach (q('SELECT id, nome, escopo FROM servicos WHERE empresa_id = ?', [$eid])->fetchAll() as $s) {
        if (mb_strtoupper(trim($s['nome'])) !== mb_strtoupper($controle)) continue;
        if ($s['escopo'] === null || abs((float)$s['escopo'] - (float)$qtdAntes) > 1e-6) return false;
        q('UPDATE servicos SET escopo = ? WHERE id = ?', [round(max(0, (float)$s['escopo'] + $dq), 4), $s['id']]);
        return true;
    }
    return false;
}

// Aplica nos catálogos as linhas de uma transferência (cada linha: codigo_de, saldo, unit_de, unit_para, modo somada|nova, codigo_para).
function bm_tr_aplicar(array $reg)
{
    $de = $reg['de']; $para = $reg['para'];
    $data = isset($reg['data']) ? implode('/', array_reverse(explode('-', $reg['data']))) : '';
    $ded = []; $add = []; $novasPorItem = []; $descItem = []; $kGiver = [];
    $ativDe = []; foreach (q('SELECT * FROM bm_atividades WHERE empresa = ?', [$de])->fetchAll() as $a) $ativDe[$a['codigo']] = $a;
    $ativPara = []; foreach (q('SELECT * FROM bm_atividades WHERE empresa = ?', [$para])->fetchAll() as $a) $ativPara[$a['codigo']] = $a;
    $servicos = [];
    foreach ($reg['linhas'] as $l) {
        $a = $ativDe[$l['codigo_de']] ?? null;
        if (!$a) throw new ErroValidacao("Atividade {$l['codigo_de']} não existe mais no catálogo da $de.");
        $s = (float)$l['saldo'];
        $ded[$a['item']][$a['codigo']] = [-$s, -round($s * (float)$l['unit_de'], 6)];
        if (bm_tr_servico_escopo($de, $a['controle'], $a['qtd'], -$s)) $servicos[] = "$de " . $a['controle'];
        $vDe = (float)$a['valor_rotula']; $kGiver[$a['item']] = $a['valor_qpc'] !== null && $a['valor_qpc'] !== '' && $vDe > 0 ? (float)$a['valor_qpc'] / $vDe : null;
        if (($l['modo'] ?? '') === 'somada') {
            $b = $ativPara[$l['codigo_para']] ?? null;
            if (!$b) throw new ErroValidacao("Atividade {$l['codigo_para']} não existe no catálogo da $para.");
            $add[$b['item']][$b['codigo']] = [$s, round($s * (float)$l['unit_para'], 6)];
            if (bm_tr_servico_escopo($para, $b['controle'], $b['qtd'], $s)) $servicos[] = "$para " . $b['controle'];
        } else {
            $novasPorItem[$a['item']][] = ['codigo' => $l['codigo_para'], 'item_desc' => $a['item_desc'], 'atividade' => $a['atividade'], 'unidade' => $a['unidade'],
                'qtd' => $s, 'valor' => round($s * (float)$l['unit_para'], 6), 'controle' => null,
                'obs' => "Transferida da $de ({$a['codigo']}) após o BM{$reg['bm']} em $data — transferência nº {$reg['id']}"];
        }
    }
    foreach ($ded as $item => $d) bm_tr_item_ajustar($de, $item, $d);
    $itens = array_unique(array_merge(array_keys($add), array_keys($novasPorItem)));
    foreach ($itens as $item) bm_tr_item_ajustar($para, (string)$item, $add[$item] ?? [], $novasPorItem[$item] ?? [], $kGiver[$item] ?? null);
    return ['servicos' => $servicos];
}

// Número do BM em aberto de uma empresa (o seguinte ao último fechado).
function bm_tr_bm_aberto($empresa)
{
    return (int)q('SELECT MAX(bm) FROM bm_fechamentos WHERE empresa = ?', [$empresa])->fetchColumn() + 1;
}

// Textos do registro em Períodos e deduções (Descontos e aditivos): o que foi somado e o que foi adicionado.
function bm_tr_descricoes(array $reg)
{
    $som = array_values(array_filter($reg['linhas'], function ($l) { return ($l['modo'] ?? '') === 'somada'; }));
    $nov = array_values(array_filter($reg['linhas'], function ($l) { return ($l['modo'] ?? '') !== 'somada'; }));
    $nf = function ($v) { return rtrim(rtrim(number_format((float)$v, 2, ',', '.'), '0'), ','); };
    $ex = function ($ls) use ($nf) { $t = array_map(function ($l) use ($nf) { return bm_copia_sufixo($l['codigo_para']) . ' +' . $nf($l['saldo']) . ' ' . $l['unidade']; }, array_slice($ls, 0, 3)); return implode('; ', $t) . (count($ls) > 3 ? '…' : ''); };
    $recebe = "Transferência nº {$reg['id']}: saldo recebido da {$reg['de']} após o BM{$reg['bm']} — " . count($som) . ' atividade(s) somada(s) às existentes' . ($som ? ' (' . $ex($som) . ')' : '') . ' e ' . count($nov) . ' nova(s)' . ($nov ? ' (' . $ex($nov) . ')' : '') . ", preço da {$reg['para']}";
    $cede = "Transferência nº {$reg['id']}: saldo cedido para a {$reg['para']} após o BM{$reg['bm']} — " . count($reg['linhas']) . ' atividade(s); quantidade e valor saem do catálogo da ' . $reg['de'];
    return ['recebe' => mb_substr($recebe, 0, 250), 'cede' => mb_substr($cede, 0, 250)];
}
