<?php
require_once __DIR__ . '/impactos_executivo.php';
require_once __DIR__ . '/bm_avanco.php';   // empresa medida pelo avanço da obra (fiscalização): ESTRUTURA MONTAGENS
// Monta o modelo de dados no mesmo formato do programa local e importa/exporta pacotes JSON.

function valor_celula($linha)
{
    if ($linha['valor_num'] !== null) {
        return numero($linha['valor_num']);
    }
    return $linha['valor_txt'];
}


function nome_servico_padrao($v)
{
    if ($v === null || $v === '') {
        return $v;
    }
    return str_ireplace(['PERFILAÇÃO', 'PERFILACAO', 'Perfilação', 'perfilação'], 'PERFILAGEM DE TELHAS', (string)$v);
}

function obra_info()
{
    return [
        'nome' => sistema_ler('obra_nome', 'OBRA'),
        'data_inicio' => sistema_ler('data_inicio'),
        'data_fim' => sistema_ler('data_fim'),
    ];
}

// Ficha cadastral da obra aberta (tabela obras, editada no portal): vai em /dados como `obra` e aparece na capa dos relatórios.
function obra_ficha()
{
    $o = obra_info();
    $f = ['nome' => $o['nome'], 'data_inicio' => $o['data_inicio'], 'data_fim' => $o['data_fim']];
    try {
        $r = q_global('SELECT * FROM obras WHERE id = ?', [obra_atual_id()])->fetch();
    } catch (Throwable $e) {
        $r = null;
    }
    if ($r) {
        foreach (['codigo', 'responsavel', 'cliente', 'responsavel_cliente', 'cidade', 'endereco', 'encarregado', 'contrato_numero', 'art', 'telefone', 'email'] as $c) {
            $f[$c] = (string)($r[$c] ?? '');
        }
        foreach (['valor_contrato', 'duracao_meses', 'area_m2'] as $c) {
            $f[$c] = isset($r[$c]) && $r[$c] !== '' ? (float)$r[$c] : null;
        }
    }
    return $f;
}

function datas_obra()
{
    $o = obra_info();
    $datas = [];
    if (!data_valida($o['data_inicio']) || !data_valida($o['data_fim'])) {
        return $datas;
    }
    $d = new DateTime($o['data_inicio']);
    $fim = new DateTime($o['data_fim']);
    while ($d <= $fim) {
        $datas[] = $d->format('Y-m-d');
        $d->modify('+1 day');
    }
    return $datas;
}

function linhas_tabela($nome, $campos)
{
    $out = [];
    foreach (q("SELECT * FROM $nome ORDER BY id")->fetchAll() as $r) {
        $item = ['linha' => (int)$r['id']];
        foreach ($campos as $campo => $tipo) {
            $v = $r[$campo] ?? null;
            $item[$campo] = $tipo === 'num' ? numero($v) : ($v === '' ? null : nome_servico_padrao($v));
        }
        $out[] = $item;
    }
    return $out;
}

/** Obra nova começa sempre no BM1: apaga uma vez os cortes de BM que vieram da planilha importada (sem BM fechado). */
// Atividade copiada do catálogo de outra empresa: a coluna de produção ligada recebe a quantidade copiada (escopo) e a mesma frente,
// para aparecer em Avanço físico, Painel e cronograma. Só preenche o que está vazio.
function bm_copias_completar_servicos()
{
    foreach (q("SELECT a.empresa, a.controle, a.qtd, a.obs FROM bm_atividades a WHERE a.obs LIKE 'Copiada de %' AND a.controle IS NOT NULL AND a.controle <> ''")->fetchAll() as $a) {
        if (!preg_match('/^Copiada de (.+) \(/u', (string)$a['obs'], $m)) continue;
        $idD = q('SELECT id FROM empresas WHERE nome = ?', [$a['empresa']])->fetchColumn();
        $idO = q('SELECT id FROM empresas WHERE nome = ?', [$m[1]])->fetchColumn();
        $sv = $idD ? q('SELECT id, escopo, frente, id_crono FROM servicos WHERE empresa_id = ? AND UPPER(nome) = UPPER(?)', [$idD, $a['controle']])->fetch() : null;
        if (!$sv) continue;
        $orig = $idO ? (q('SELECT frente, id_crono FROM servicos WHERE empresa_id = ? AND UPPER(nome) = UPPER(?)', [$idO, $a['controle']])->fetch() ?: []) : [];
        if (($sv['escopo'] === null || (float)$sv['escopo'] == 0) && (float)$a['qtd'] > 0) q('UPDATE servicos SET escopo = ? WHERE id = ?', [(float)$a['qtd'], $sv['id']]);
        if (empty($sv['frente']) && !empty($orig['frente'])) q('UPDATE servicos SET frente = ? WHERE id = ?', [$orig['frente'], $sv['id']]);
        if (empty($sv['id_crono']) && !empty($orig['id_crono'])) q('UPDATE servicos SET id_crono = ? WHERE id = ?', [$orig['id_crono'], $sv['id']]);
    }
}
function bm_limpar_cortes_importados()
{
    if (sistema_ler('dados_legados', '0') === '1' || sistema_ler('bm_cortes_importados_limpos', '') === '1') return;
    foreach (q("SELECT DISTINCT empresa FROM bm_periodos WHERE obs IN ('Importado do boletim de medição', 'Importado do orçamento') OR obs LIKE 'Copiado de %'")->fetchAll(PDO::FETCH_COLUMN) as $emp) {
        if (!q('SELECT 1 FROM bm_fechamentos WHERE empresa = ?', [$emp])->fetchColumn()) {
            q('DELETE FROM bm_periodos WHERE empresa = ?', [$emp]);
        }
    }
    sistema_gravar('bm_cortes_importados_limpos', '1');
}

function montar_modelo()
{
    try { garantir_coluna_bm_alim(); garantir_coluna_nc_ressalva(); } catch (Throwable $e) { }
    try { bm_limpar_cortes_importados(); } catch (Throwable $e) { }
    try { bm_avanco_semear_estrutura(); } catch (Throwable $e) { }
    try { bm_copias_completar_servicos(); } catch (Throwable $e) { }
    $empresas = [];
    $porId = [];
    foreach (q('SELECT * FROM empresas ORDER BY ordem, id')->fetchAll() as $e) {
        $item = ['aba' => $e['aba'], 'nome' => $e['nome'], 'col_obs' => $e['col_obs'], 'servicos' => [], 'registros' => new stdClass()];
        $porId[$e['id']] = count($empresas);
        $empresas[] = $item;
    }
    foreach (q('SELECT * FROM servicos ORDER BY empresa_id, ordem, id')->fetchAll() as $s) {
        if (!isset($porId[$s['empresa_id']])) {
            continue;
        }
        $empresas[$porId[$s['empresa_id']]]['servicos'][] = [
            'col' => $s['col'], 'nome' => nome_servico_padrao($s['nome']), 'frente' => (string)$s['frente'],
            'id' => (string)$s['id_crono'], 'escopo' => numero($s['escopo']),
        ];
    }
    $reg = [];
    foreach (q('SELECT * FROM producao ORDER BY data')->fetchAll() as $p) {
        if (!isset($porId[$p['empresa_id']])) {
            continue;
        }
        $i = $porId[$p['empresa_id']];
        $data = substr($p['data'], 0, 10);
        if (!isset($reg[$i][$data])) {
            $reg[$i][$data] = ['v' => []];
        }
        if ($p['col'] === $empresas[$i]['col_obs']) {
            $reg[$i][$data]['obs'] = $p['valor_txt'];
        } else {
            $reg[$i][$data]['v'][$p['col']] = valor_celula($p);
        }
    }
    foreach ($reg as $i => $datas) {
        foreach ($datas as $d => $r) {
            if (empty($r['v'])) {
                $datas[$d]['v'] = new stdClass();
            }
        }
        $empresas[$i]['registros'] = $datas;
    }

    $metas = [];
    foreach (q('SELECT * FROM metas ORDER BY inicio, id')->fetchAll() as $m) {
        $metas[] = [
            'linha' => (int)$m['id'], 'empresa' => $m['empresa'], 'servico' => nome_servico_padrao($m['servico']),
            'inicio' => substr($m['inicio'], 0, 10), 'fim' => substr($m['fim'], 0, 10),
            'corte' => $m['corte'] ? substr($m['corte'], 0, 10) : null,
            'meta_dia' => numero($m['meta_dia']) ?: 0, 'du' => numero($m['du']) ?: 0, 'gap' => numero($m['gap']) ?: 0,
            'fase' => (string)($m['fase'] ?? ''), 'realizado_manual' => false,
        ];
    }
    $cliente = [];
    foreach (q('SELECT * FROM cliente ORDER BY id')->fetchAll() as $c) {
        $cliente[] = [
            'linha' => (int)$c['id'], 'servico' => nome_servico_padrao($c['servico']), 'qtd' => numero($c['qtd']),
            'inicio_plan' => $c['inicio_plan'] ? substr($c['inicio_plan'], 0, 10) : null,
            'meta_dia' => numero($c['meta_dia']), 'du_semana' => numero($c['du_semana']),
            'responsavel' => $c['responsavel'], 'obs' => $c['obs'],
            'prazo' => $c['prazo'] ? substr($c['prazo'], 0, 10) : null,
            'peso' => numero($c['peso']) ?: 1, 'frente' => $c['frente'],
        ];
    }
    $impactos = [];
    foreach (q('SELECT * FROM impactos ORDER BY id')->fetchAll() as $i) {
        $impactos[] = [
            'linha' => (int)$i['id'], 'data' => $i['data'], 'servico' => nome_servico_padrao($i['servico']), 'empresas' => $i['empresas'] ?? '', 'motivo' => nome_servico_padrao($i['motivo']),
            'solucionado' => $i['solucionado'], 'tempo' => $i['tempo'], 'quando' => nome_servico_padrao($i['quando']), 'paralisacao' => nome_servico_padrao($i['paralisacao']),
            'setor' => $i['setor'] ?? '',
            'executivo' => impactos_exec_ler($i['exec_meta'] ?? null),
            'registrado_por_empresa' => $i['registrado_por_empresa'] ?? '',
            'solucao' => $i['solucao'] ?? '', 'solucionado_por' => $i['solucionado_por'] ?? '', 'solucionado_em' => $i['solucionado_em'] ?? '',
        ];
    }
    $tabelas = [];
    foreach (tabelas_spec() as $nome => $campos) {
        $tabelas[$nome] = linhas_tabela($nome, $campos);
    }
    // Qualidade: as não conformidades moram na obra principal (a obra própria de uma empresa lê de lá); usuário de empresa só recebe as da própria empresa
    if (qualidade_obra_id() !== obra_atual_id()) {
        $specQ = tabelas_spec();
        foreach (['nao_conformidades', 'nc_fotos', 'nc_respostas'] as $nomeQ) {
            $tabelas[$nomeQ] = qualidade_na_obra(function () use ($nomeQ, $specQ) { return linhas_tabela($nomeQ, $specQ[$nomeQ]); });
        }
    }
    $uQual = function_exists('usuario_atual') ? usuario_atual() : null;
    $empQual = $uQual ? usuario_empresa_restrita($uQual) : '';
    if ($empQual !== '') {
        // a NC pode ter mais de uma empresa ('CMM|EJ'): a empresa vê a NC se estiver na lista, mas só a resposta e as fotos "depois" da própria empresa
        $tabelas['nao_conformidades'] = array_values(array_filter($tabelas['nao_conformidades'] ?? [], function ($n) use ($empQual) { return in_array($empQual, nc_empresas_da($n['empresa'] ?? ''), true); }));
        // a empresa só enxerga o próprio nome: o das outras empresas da mesma NC nem chega ao navegador ('_multi' avisa que a NC é compartilhada, para usar a resposta por empresa)
        $tabelas['nao_conformidades'] = array_map(function ($n) use ($empQual) {
            $n['_multi'] = count(nc_empresas_da($n['empresa'] ?? '')) > 1 ? 1 : 0;
            $n['empresa'] = $empQual;
            return $n;
        }, $tabelas['nao_conformidades']);
        $idsQual = array_flip(array_map(function ($n) { return (int)$n['linha']; }, $tabelas['nao_conformidades']));
        $tabelas['nc_fotos'] = array_values(array_filter($tabelas['nc_fotos'] ?? [], function ($f) use ($idsQual, $empQual) {
            return isset($idsQual[(int)($f['nc_id'] ?? 0)]) && (($f['tipo'] ?? 'antes') !== 'depois' || ($f['empresa'] ?? '') === '' || $f['empresa'] === $empQual);
        }));
        $tabelas['nc_respostas'] = array_values(array_filter($tabelas['nc_respostas'] ?? [], function ($r) use ($idsQual, $empQual) { return isset($idsQual[(int)($r['nc_id'] ?? 0)]) && ($r['empresa'] ?? '') === $empQual; }));
    }
    $inv_ifc = carregar_inventario_ifc();
    $regras = carregar_regras_baixa();
    // O apontamento de montagem baixa o estoque: cada joist e cada viga apontada vira um evento de baixa,
    // somado aos eventos lançados à mão (tabela estoque_eventos).
    $resumo = ($regras) ? resumir_estoque_ifc(
        array_merge($tabelas['estoque_eventos'] ?? [], eventos_de_apontamentos($tabelas['apontamentos'] ?? [], $regras)),
        $tabelas['estoque_remessas'] ?? [],
        $tabelas['estoque_inventario'] ?? [],
        $regras, $inv_ifc) : null;
    // Usuário de empresa só enxerga o que é da própria empresa: serviços, metas, produção, efetivo, medição (BM) e impactos das outras empresas nem chegam ao navegador
    // (o estoque e o mapa de montagem continuam inteiros, porque o saldo e o que já foi montado dependem de todas)
    $uEmp = function_exists('usuario_atual') ? usuario_atual() : null;
    $minhaEmp = $uEmp ? usuario_empresa_restrita($uEmp) : '';
    if ($minhaEmp !== '') {
        $meuN = oe_norm($minhaEmp);
        $minha = function ($v) use ($meuN) { return oe_norm($v) === $meuN; };
        $empresas = array_values(array_filter($empresas, function ($e) use ($minha) { return $minha($e['nome']); }));
        $meusServ = [];
        foreach ($empresas as $e) {
            foreach ($e['servicos'] as $sv) { $meusServ[oe_norm($sv['nome']) . '|' . oe_norm($sv['frente'])] = true; }
        }
        $metas = array_values(array_filter($metas, function ($m) use ($minha) { return $minha($m['empresa']); }));
        $cliente = array_values(array_filter($cliente, function ($c) use ($meusServ) { return isset($meusServ[oe_norm($c['servico']) . '|' . oe_norm($c['frente'])]); }));
        // impactos: cada empresa só vê o que ela mesma registrou; o que a gestão registrou antes de existir esse controle só aparece se for só dela
        $impactos = array_values(array_filter($impactos, function ($i) use ($meuN) {
            $reg = trim((string)($i['registrado_por_empresa'] ?? ''));
            if ($reg !== '') { return oe_norm($reg) === $meuN; }
            $lista = array_filter(array_map('oe_norm', preg_split('/[\/;,+|]+/', (string)($i['empresas'] ?? ''))));
            return count($lista) === 1 && reset($lista) === $meuN;
        }));
        foreach (['movimentos', 'estoque_eventos'] as $tf) {   // lançamentos de estoque: some só o que é de outra empresa (sem empresa informada é geral e fica)
            if (isset($tabelas[$tf])) { $tabelas[$tf] = array_values(array_filter($tabelas[$tf], function ($l) use ($minha) { return trim((string)($l['empresa'] ?? '')) === '' || $minha($l['empresa']); })); }
        }
        foreach (['dp_efetivo', 'bm_atividades', 'bm_periodos', 'bm_apontamentos', 'bm_deducoes', 'bm_fechamentos', 'bm_fech_atividades'] as $tf) {
            if (isset($tabelas[$tf])) { $tabelas[$tf] = array_values(array_filter($tabelas[$tf], function ($l) use ($minha) { return $minha($l['empresa'] ?? ''); })); }
        }
    }
    return [
        'datas' => datas_obra(),
        'empresas' => $empresas,
        'metas' => $metas,
        'cliente' => $cliente,
        'impactos' => $impactos,
        'contratos_cliente' => (object)(json_decode((string)sistema_ler('contratos_cliente', '{}'), true) ?: []),   // contrato editado na tela do Dashboard cliente
        'rdo_validados' => (object)rdo_validados(),   // dias de RDO validados pelo administrador (travados)
        'rdo_email' => function_exists('rdo_email_para_modelo') && ($uRde = usuario_atual()) ? rdo_email_para_modelo($uRde) : null,   // envio do RDO ao cliente: configuração e histórico (só o administrador recebe os endereços)
        'rdo_redmine' => rdo_redmine_para_modelo(),   // registro dos envios do RDO da gestão ao Redmine (só o administrador da obra recebe)
        'fluxo_config' => (object)(json_decode((string)sistema_ler('fluxo_config', '{}'), true) ?: []),   // dependências entre as etapas do fluxo da obra (Planejamento › Fluxo da obra)
        'vinculos_material' => (object)(json_decode((string)sistema_ler('vinculos_material', '{}'), true) ?: []),   // vínculo TAG/peça do IFC ↔ atividade (Suprimentos › Vínculos)
        'obra_empresa' => obra_empresa_info(),   // obra própria de uma empresa (cópia isolada da obra principal) ou null
        'cronograma_padrao' => (function () {   // linhas fixas do cronograma da G200 (GAN_CRONOGRAMA_CLIENTE): só na G200 e nas obras próprias copiadas dela
            if (sistema_ler('dados_legados', '0') === '1') { return true; }
            $oe = obra_empresa_info();
            return $oe && $oe['origem_id'] > 0 && q_global('SELECT valor FROM obra_config WHERE obra_id = ? AND chave = ?', [$oe['origem_id'], 'dados_legados'])->fetchColumn() === '1';
        })(),
        'empresas_inativas' => (function () {   // empresas que não aparecem mais como opção para itens novos (o que já foi executado, lançado e registrado continua); obra 198: EJ
            $v = json_decode((string)sistema_ler('empresas_inativas', ''), true);
            if (is_array($v)) { return array_values(array_filter(array_map('strval', $v))); }
            return sistema_ler('dados_legados', '0') === '1' ? ['EJ'] : [];
        })(),
        'mapa_obra' => (bool)q_global('SELECT 1 FROM obra_config WHERE obra_id = ? AND chave = ?', [obra_atual_id(), 'frentes_montagem_obra'])->fetchColumn(),   // obra com mapa de peças da importação automática
        'fixadores_atividade' => (object)(json_decode((string)sistema_ler('fixadores_atividade', '{}'), true) ?: []),   // fixadores por unidade de cada atividade (baixa automática no lançamento)
        'cronograma_importado' => (function () { $d = json_decode((string)sistema_ler('cronograma_importado', ''), true); return is_array($d) && !empty($d['atividades']) ? $d : (is_array($d) ? ['rev' => (int)($d['rev'] ?? 0), 'atividades' => []] : null); })(),   // aba Cronograma (Gantt): cronograma importado e vínculos
        'projecao_config' => (object)(json_decode((string)sistema_ler('projecao_config', '{}'), true) ?: []),   // conjunto de equipamentos, dias cobrados e preços da aba Projeção
        'referencia' => sistema_ler('referencia', null),
        'bm_modo' => sistema_ler('bm_modo', 'producao') === 'manual' ? 'manual' : 'producao',   // forma de medição (Administração › Obra)
        'bm_manual' => (object)(json_decode((string)sistema_ler('bm_manual', '{}'), true) ?: []),
        'bm_avanco_obra' => (object)bm_avanco_cfg(),   // empresas medidas pelo avanço da obra (fiscalização): {empresa: {sigla, contrato, fontes: {codigo: [chaves]}}}
        'bm_transferencias' => json_decode((string)sistema_ler('bm_transferencias', '[]'), true) ?: [],   // saldo transferido entre empresas (Períodos e deduções)   // BM manual: {empresa: {codigo: {nBM: acumulado}}}
        'tabelas' => $tabelas,
        'abas_mensais_equip' => [],
        'estoque_externo' => json_decode((string)sistema_ler('estoque_externo', 'null'), true),
        'estoque_ifc' => ['inventario' => $inv_ifc, 'regras' => $regras, 'resumo' => $resumo, 'anexos' => carregar_ifc_anexos(), 'parafusos' => carregar_ifc_parafusos(), 'fixadores_projeto' => carregar_fixadores_projeto(), 'estrutura_projeto' => carregar_estrutura_projeto()],
    ];
}

// Dado de projeto da OBRA ABERTA (regras de baixa, parafusos, anexos…): vale o que foi gravado para ela pela importação automática
// (obra_config); só a obra com dados_legados = 1 (obra 198) cai nos arquivos fixos de inc/. Obra nova nunca herda os dados de outra.
function dado_json_da_obra($chave, $arquivoLegado)
{
    $salvo = json_decode((string)q_global('SELECT valor FROM obra_config WHERE obra_id = ? AND chave = ?', [obra_atual_id(), $chave])->fetchColumn(), true);
    if (is_array($salvo)) {
        return $salvo;
    }
    if (sistema_ler('dados_legados', '0') !== '1') {
        return null;
    }
    $p = __DIR__ . '/' . $arquivoLegado;
    if (!is_file($p)) {
        return null;
    }
    $d = json_decode(file_get_contents($p), true);
    return is_array($d) ? $d : null;
}

// Parafusos lidos dos modelos TRB (quantidade por tipo e por local), gerado por ferramentas/trb_parafusos.py
function carregar_ifc_parafusos()
{
    return dado_json_da_obra('ifc_parafusos', 'ifc_parafusos.json');
}

// Fixadores do projeto (lista em planilha × IFC): planejado = MAIOR valor entre os dois, peso unitário da lista. Gerado por ferramentas/fixadores_projeto.php
// (obra 198) ou pela importação de obra nova (fixadores_conciliacao.php).
function carregar_fixadores_projeto()
{
    return dado_json_da_obra('fixadores_projeto', 'fixadores_projeto.json');
}

// Estrutura do projeto (lista de partes por conjunto × IFC): planejado de cada TAG = MAIOR valor entre os dois. Gerado por ferramentas/estrutura_projeto.php
// (obra 198) ou pela importação de obra nova (estrutura_conciliacao.php).
function carregar_estrutura_projeto()
{
    return dado_json_da_obra('estrutura_projeto', 'estrutura_projeto.json');
}

// Peças por local e família dos IFCs dos anexos (Eclusa, Portaria, Refeitório, Vestiário), gerado por ferramentas/ifc_anexos.py
function carregar_ifc_anexos()
{
    return dado_json_da_obra('ifc_anexos', 'ifc_anexos.json');
}

// O estoque importado da planilha (materiais, remessas, consumo físico, inventário) fica guardado como JSON:
// é um documento só, do mesmo formato que o programa local lê de dados/estoque_obra198.json.
function obra_preserva_identidade_ifc()
{
    static $cache = [];
    $id = obra_atual_id();
    if (!array_key_exists($id, $cache)) $cache[$id] = sistema_ler('padrao_identidade_ifc', '0') === '1';
    return $cache[$id];
}

function estoque_tag($tag)
{
    $tag = trim((string)$tag);
    return obra_preserva_identidade_ifc() ? $tag : mb_strtoupper($tag);
}

function estoque_empresas_consumo()
{
    if (obra_preserva_identidade_ifc() || sistema_ler('dados_legados', '0') !== '1') {   // obra nova: só as empresas cadastradas nela
        return q('SELECT nome FROM empresas ORDER BY ordem, id')->fetchAll(PDO::FETCH_COLUMN);
    }
    $l = ['EJ', 'CMM'];
    if (q('SELECT id FROM empresas WHERE nome = ?', ['GLOBO AÇOS'])->fetch()) {   // a Globo Aços também retira material (telhas, fixadores…)
        $l[] = 'GLOBO AÇOS';
    }
    foreach (array_keys(bm_avanco_cfg()) as $n) {   // fiscalização (ESTRUTURA MONTAGENS) também registra retiradas de material
        if (!in_array($n, $l, true) && q('SELECT id FROM empresas WHERE nome = ?', [$n])->fetch()) { $l[] = $n; }
    }
    return $l;
}
// total de uma semana de consumo = soma das empresas (todas as chaves menos "total")
function estoque_total_semana(array $e)
{
    $t = 0;
    foreach ($e as $k => $v) {
        if ($k !== 'total' && is_numeric($v)) {
            $t += (float)$v;
        }
    }
    return $t;
}

function estoque_planilha_ler()
{
    $txt = sistema_ler('estoque_planilha', null);
    if ($txt === null && sistema_ler('dados_legados', '0') === '1') {
        $p = __DIR__ . '/estoque_inicial.json';
        $txt = is_file($p) ? file_get_contents($p) : null;
    }
    $d = $txt === null ? null : json_decode($txt, true);
    if (!is_array($d)) {
        // obra nova (sem planilha importada): estoque vazio, para as telas de Suprimentos abrirem e receberem remessas e consumo
        $empresas = array_map(function ($e) { return $e['nome']; }, q('SELECT nome FROM empresas ORDER BY ordem, id')->fetchAll());
        return ['fonte' => 'Obra nova (sem planilha importada)', 'materiais' => [], 'remessas' => ['colunas' => [], 'itens' => [], 'datas' => (object)[]],
            'consumo_fisico' => ['semanas' => [], 'empresas' => $empresas, 'itens' => [], 'inventarios_datas' => (object)[]], 'inventario' => []];
    }
    // Retrocompatibilidade: se o dado do banco não tem datas de remessa,
    // mescla as datas do arquivo inicial (que sempre tem a versão atualizada).
    if (!isset($d['remessas']['datas'])) {
        $p = __DIR__ . '/estoque_inicial.json';
        if (is_file($p)) {
            $f = json_decode(file_get_contents($p), true);
            if (isset($f['remessas']['datas'])) {
                $d['remessas']['datas'] = $f['remessas']['datas'];
            }
        }
    }
    if (isset($d['consumo_fisico']) && is_array($d['consumo_fisico'])) {   // colunas do consumo = empresas da obra (EJ, CMM e GLOBO AÇOS)
        $d['consumo_fisico']['empresas'] = estoque_empresas_consumo();
    }
    return $d;
}

function estoque_planilha_gravar(array $dados)
{
    sistema_gravar('estoque_planilha', json_encode($dados, JSON_UNESCAPED_UNICODE));
}

function carregar_inventario_ifc()
{
    if (sistema_ler('dados_legados', '0') !== '1') {
        return null;
    }
    $p = __DIR__ . '/ifc_inventario.json';
    if (!is_file($p)) {
        return null;
    }
    $d = json_decode(file_get_contents($p), true);
    return is_array($d) ? $d : null;
}

function carregar_regras_baixa()
{
    return dado_json_da_obra('regras_baixa', 'regras_baixa.json');
}

// Converte as linhas do apontamento de montagem nos eventos que o motor de baixa entende
// (mesma regra do programa local): joist -> JOIST_ICADA; viga -> o evento do tipo da letra (apoio, intermediária, VC01, oitão).
function eventos_de_apontamentos(array $aps, array $regras)
{
    $crit = $regras['criterio_por_letra'] ?? [];
    $out = [];
    foreach ($aps as $a) {
        $tipo = strtoupper((string)($a['tipo'] ?? ''));
        $base = ['data' => $a['data'] ?? null, 'empresa' => $a['empresa'] ?? null, 'letra' => $a['letra'] ?? null];
        if ($tipo === 'JOIST') {
            $out[] = $base + ['tipo' => 'JOIST_ICADA', 'rua' => $a['rua'] ?? null, 'faixa' => $a['faixa'] ?? null,
                'n_joists' => $a['qtd'] ?? 0];
        } elseif ($tipo === 'VIGA') {
            $ev = $crit[strtoupper((string)($a['letra'] ?? ''))]['evento_viga'] ?? null;
            if ($ev) {
                $out[] = $base + ['tipo' => $ev, 'eixo' => $a['eixo'] ?? null, 'viga_id' => $a['viga_id'] ?? null];
            }
        }
    }
    return $out;
}

function consumo_evento(array $ev, array $regras)
{
    $tipo = strtoupper((string)($ev['tipo'] ?? ''));
    $letra = strtoupper((string)($ev['letra'] ?? ''));
    $faixa = strtoupper((string)($ev['faixa'] ?? ''));
    $out = [];
    if (strpos($tipo, 'VIGA_') === 0 && substr($tipo, -8) === '_MONTADA') {
        foreach ($regras['eventos'] as $e) {
            if ($e['codigo'] === $tipo) {
                foreach ($e['baixa'] ?? [] as $b) {
                    $out[$b['codigo']] = ($out[$b['codigo']] ?? 0) + $b['quantidade'];
                }
                break;
            }
        }
        // oitão: a viga que cobre o pilarete baixa as porcas e arruelas Ø3/4" dele
        if ($tipo === 'VIGA_OITAO_MONTADA') {
            $npil = count($regras['criterio_por_letra'][$letra]['pilaretes'] ?? []);
            foreach (($regras['vigas_oitao']['pilarete_baixa'] ?? []) as $b) {
                $out[$b['codigo']] = ($out[$b['codigo']] ?? 0) + $b['quantidade'] * $npil;
            }
        }
        return $out;
    }
    if ($tipo === 'JOIST_ICADA') {
        $n = (int)($ev['n_joists'] ?? 0);
        if ($n <= 0) {
            return $out;
        }
        $crit = $regras['criterio_por_letra'] ?? [];
        $chave = isset($crit[$letra]) ? $letra : (isset($crit[$faixa]) ? $faixa : (substr($faixa, 0, 1) ?: ''));
        $par = $crit[$chave] ?? [];
        $paraf = $par['parafuso'] ?? null;
        foreach ($regras['eventos'] as $e) {
            if ($e['codigo'] !== 'JOIST_ICADA') {
                continue;
            }
            foreach ($e['baixa_por_joist'] ?? [] as $b) {
                $cod = $b['codigo'] ?? null;
                $q = ($b['quantidade'] ?? 0) * $n;
                if ($cod === 'PARAFUSO_FIX_JOIST' && $paraf) {
                    $out[$paraf] = ($out[$paraf] ?? 0) + $q;
                } elseif ($cod && $cod !== 'PARAFUSO_FIX_JOIST') {
                    $out[$cod] = ($out[$cod] ?? 0) + $q;
                }
            }
        }
    }
    return $out;
}

function resumir_estoque_ifc(array $eventos, array $remessas, array $inv, array $regras, $inv_ifc)
{
    $consumo = [];
    $consumo_por_dia = [];
    $joists = [];
    $alertas = [];
    $limite = $regras['limites_ifc']['joists_por_rua_faixa_maximo'] ?? 6;
    $letra_faixa = $regras['letra_para_faixa_do_par'] ?? [];

    foreach ($eventos as $ev) {
        $c = consumo_evento($ev, $regras);
        foreach ($c as $k => $v) {
            $consumo[$k] = ($consumo[$k] ?? 0) + $v;
        }
        $d = $ev['data'] ?? null;
        if ($d) {
            foreach ($c as $k => $v) {
                $consumo_por_dia[$d][$k] = ($consumo_por_dia[$d][$k] ?? 0) + $v;
            }
        }
        if (strtoupper((string)($ev['tipo'] ?? '')) === 'JOIST_ICADA') {
            $n = (int)($ev['n_joists'] ?? 0);
            $fx = strtoupper((string)($ev['faixa'] ?? ''));
            if (!$fx) {
                $fx = strtoupper($letra_faixa[strtoupper((string)($ev['letra'] ?? ''))] ?? '');
            }
            $chave = ($ev['rua'] ?? '') . '/' . $fx;
            $joists[$chave] = ($joists[$chave] ?? 0) + $n;
            if ($joists[$chave] > $limite) {
                $alertas[] = ['tipo' => 'joists_excedeu_ifc', 'chave' => $chave,
                    'mensagem' => "Rua/faixa $chave: {$joists[$chave]} joists apontadas (máx. IFC $limite)."];
            }
        }
    }

    $chegou = [];
    foreach ($remessas as $r) {
        $q = $r['quantidade'] ?? null;
        $cod = $r['codigo'] ?? null;
        if ($q !== null && $cod) {
            $chegou[$cod] = ($chegou[$cod] ?? 0) + (float)$q;
        }
    }

    $ultimo = [];
    foreach ($inv as $i) {
        $cod = $i['codigo'] ?? null;
        $q = $i['quantidade'] ?? null;
        $d = $i['data'] ?? null;
        if ($cod && $q !== null && $d && (!isset($ultimo[$cod]) || $d >= $ultimo[$cod]['data'])) {
            $ultimo[$cod] = ['data' => $d, 'quantidade' => (float)$q];
        }
    }

    $codigos = array_unique(array_merge(array_keys($consumo), array_keys($chegou), array_keys($ultimo)));
    sort($codigos);
    $materiais = [];
    foreach ($codigos as $cod) {
        $c = (float)($consumo[$cod] ?? 0);
        $en = (float)($chegou[$cod] ?? 0);
        $st = $en - $c;
        $fs = $ultimo[$cod]['quantidade'] ?? null;
        $perda = $fs !== null ? $fs - $st : null;
        $acu = null;
        if ($fs !== null) {
            $f = max($fs, 0); $s = max($st, 0);
            $mx = max($f, $s);
            $acu = $mx ? min($f, $s) / $mx : 1.0;
        }
        $materiais[] = ['codigo' => $cod, 'consumo_teorico' => $c, 'chegou' => $en,
            'saldo_teorico' => $st, 'fisico' => $fs,
            'data_inventario' => $ultimo[$cod]['data'] ?? null, 'perda' => $perda, 'acuracidade' => $acu];
    }

    $joists_proj = $inv_ifc['joists_projetadas']['por_rua_faixa'] ?? [];
    $ruas = [];
    foreach ($joists_proj as $ru => $faixas) {
        foreach ($faixas as $fx => $proj) {
            $ap = $joists["$ru/$fx"] ?? 0;
            $ruas[] = ['rua' => $ru, 'faixa' => $fx, 'projetado' => $proj, 'apontado' => $ap,
                'saldo' => $proj - $ap];
        }
    }

    // cobertura em dias: saldo / ritmo médio
    $datas_c = array_keys($consumo_por_dia);
    sort($datas_c);
    foreach ($materiais as &$m) {
        $m['cobertura_dias'] = null;
        if ($m['consumo_teorico'] && count($datas_c) >= 2) {
            $dias = max(1, (int)((strtotime(end($datas_c)) - strtotime(reset($datas_c))) / 86400));
            $ritmo = $m['consumo_teorico'] / $dias;
            if ($ritmo > 0 && $m['saldo_teorico'] !== null) {
                $m['cobertura_dias'] = round($m['saldo_teorico'] / $ritmo, 1);
            }
        }
    }
    unset($m);

    return ['materiais' => $materiais, 'por_rua_faixa' => $ruas,
        'consumo_por_dia' => $consumo_por_dia, 'alertas' => $alertas,
        'gerado_em' => date('Y-m-d')];
}

function exportar_pacote()
{
    return [
        'formato' => 'obra198', 'versao_formato' => 1, 'gerado_em' => date('c'),
        'origem' => 'sistema online', 'obra' => obra_info(), 'modelo' => montar_modelo(),
    ];
}

function data_ou_nulo($v)
{
    return data_valida($v) ? $v : null;
}

function importar_pacote(array $pacote)
{
    if (($pacote['formato'] ?? '') !== 'obra198' || empty($pacote['modelo'])) {
        throw new InvalidArgumentException('Arquivo inválido: use o JSON exportado pelo programa da obra.');
    }
    $m = $pacote['modelo'];
    $pdo = bd();
    $obraId = obra_atual_id();
    if ($obraId <= 0) {
        throw new InvalidArgumentException('Selecione a obra que receberá a importação.');
    }
    impactos_exec_garantir();
    $pdo->beginTransaction();
    try {
        foreach (array_merge(['producao', 'servicos', 'empresas', 'metas', 'cliente', 'impactos'], array_keys(tabelas_spec())) as $t) {
            $stDel = $pdo->prepare("DELETE FROM $t WHERE obra_id = ?");
            $stDel->execute([$obraId]);
        }
        $insEmp = $pdo->prepare('INSERT INTO empresas (obra_id, aba, nome, col_obs, ordem) VALUES (?, ?, ?, ?, ?)');
        $insServ = $pdo->prepare('INSERT INTO servicos (obra_id, empresa_id, col, nome, frente, id_crono, escopo, ordem) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $insProd = $pdo->prepare('INSERT INTO producao (obra_id, empresa_id, data, col, valor_num, valor_txt) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($m['empresas'] as $ordem => $e) {
            $insEmp->execute([$obraId, $e['aba'], $e['nome'], $e['col_obs'] ?? null, $ordem]);
            $eid = (int)$pdo->lastInsertId();
            foreach ($e['servicos'] as $o => $s) {
                $insServ->execute([$obraId, $eid, $s['col'], $s['nome'], $s['frente'] ?? null, $s['id'] ?? null, numero($s['escopo'] ?? null), $o]);
            }
            foreach (($e['registros'] ?? []) as $data => $r) {
                if (!data_valida($data)) {
                    continue;
                }
                foreach (($r['v'] ?? []) as $col => $v) {
                    $n = is_string($v) ? null : numero($v);
                    $insProd->execute([$obraId, $eid, $data, $col, $n, $n === null ? (string)$v : null]);
                }
                if (!empty($r['obs']) && !empty($e['col_obs'])) {
                    $insProd->execute([$obraId, $eid, $data, $e['col_obs'], null, (string)$r['obs']]);
                }
            }
        }
        $ins = $pdo->prepare('INSERT INTO metas (obra_id, empresa, servico, inicio, fim, corte, meta_dia, du, gap) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($m['metas'] as $x) {
            $ins->execute([$obraId, $x['empresa'], $x['servico'], $x['inicio'], $x['fim'], data_ou_nulo($x['corte'] ?? null),
                numero($x['meta_dia']) ?: 0, numero($x['du']) ?: 0, numero($x['gap'] ?? 0) ?: 0]);
        }
        $ins = $pdo->prepare('INSERT INTO cliente (obra_id, servico, qtd, inicio_plan, meta_dia, du_semana, responsavel, obs, prazo, peso, frente) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($m['cliente'] as $x) {
            $ins->execute([$obraId, $x['servico'], numero($x['qtd'] ?? null), data_ou_nulo($x['inicio_plan'] ?? null), numero($x['meta_dia'] ?? null),
                numero($x['du_semana'] ?? null), texto_ou_nulo($x['responsavel'] ?? null), texto_ou_nulo($x['obs'] ?? null),
                data_ou_nulo($x['prazo'] ?? null), numero($x['peso'] ?? 1), texto_ou_nulo($x['frente'] ?? null)]);
        }
        $ins = $pdo->prepare('INSERT INTO impactos (obra_id, data, servico, empresas, motivo, solucionado, tempo, quando, paralisacao, setor, exec_meta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($m['impactos'] as $x) {
            $metaImportada = impactos_exec_ler($x['executivo'] ?? null);
            $metaImportada['validado'] = false; // uma importação exige nova conferência da responsabilidade
            $execImportado = empty($x['executivo']) ? null : impactos_exec_validar($metaImportada, [], [], $x, []);
            $ins->execute([$obraId, texto_ou_nulo($x['data'] ?? null), texto_ou_nulo($x['servico'] ?? null), texto_ou_nulo($x['empresas'] ?? null), texto_ou_nulo($x['motivo'] ?? null),
                texto_ou_nulo($x['solucionado'] ?? null), texto_ou_nulo($x['tempo'] ?? null), texto_ou_nulo($x['quando'] ?? null),
                texto_ou_nulo($x['paralisacao'] ?? null), texto_ou_nulo($x['setor'] ?? null), $execImportado]);
        }
        foreach (tabelas_spec() as $nome => $campos) {
            $cols = array_keys($campos);
            $ins = $pdo->prepare("INSERT INTO $nome (obra_id, " . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols) + 1, '?')) . ')');
            foreach (($m['tabelas'][$nome] ?? []) as $x) {
                $vals = [];
                foreach ($campos as $c => $tipo) {
                    $v = $x[$c] ?? null;
                    $vals[] = $tipo === 'num' ? numero($v) : ($tipo === 'data' ? data_ou_nulo($v) : texto_ou_nulo($v));
                }
                array_unshift($vals, $obraId);
                $ins->execute($vals);
            }
        }
        sistema_gravar('estoque_externo', json_encode($m['estoque_externo'] ?? null, JSON_UNESCAPED_UNICODE));
        if (is_array($pacote['estoque_planilha'] ?? null)) {
            estoque_planilha_gravar($pacote['estoque_planilha']);
        }
        if (is_array($pacote['frentes_montagem'] ?? null)) {
            sistema_gravar('frentes_montagem', json_encode($pacote['frentes_montagem'], JSON_UNESCAPED_UNICODE));
        }
        if (!empty($m['referencia'])) {
            sistema_gravar('referencia', $m['referencia']);
        }
        $datas = $m['datas'] ?? [];
        $obra = $pacote['obra'] ?? [];
        sistema_gravar('data_inicio', $obra['data_inicio'] ?? ($datas ? $datas[0] : date('Y-m-d')));
        sistema_gravar('data_fim', $obra['data_fim'] ?? ($datas ? end($datas) : date('Y-m-d')));
        if (!empty($obra['nome'])) {
            sistema_gravar('obra_nome', $obra['nome']);
        }
        registrar_alteracao('importacao', ['origem' => $pacote['origem'] ?? null, 'gerado_em' => $pacote['gerado_em'] ?? null]);
        $pdo->commit();
    } catch (Exception $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** Envios do RDO da gestão ao Redmine por dia (tentativas registradas + tarefas enviadas antes do registro detalhado). */
function rdo_redmine_para_modelo()
{
    $u = usuario_atual();
    $obra = obra_atual_id();
    if (!$u || !$obra || !function_exists('usuario_admin_da_obra') || !usuario_admin_da_obra($u)) {
        return null;
    }
    $envios = json_decode((string)sistema_ler('rdo_redmine_envios', '{}'), true);
    $legado = [];
    foreach (q_global("SELECT chave, valor FROM obra_config WHERE obra_id = ? AND chave LIKE 'rdo_redmine_%'", [$obra])->fetchAll() as $l) {
        if (preg_match('/^rdo_redmine_(\d{4}-\d{2}-\d{2})$/', (string)$l['chave'], $m) && ctype_digit((string)$l['valor'])) {
            $legado[$m[1]] = (int)$l['valor'];
        }
    }
    require_once __DIR__ . '/redmine_conta.php';
    return ['envios' => (object)(is_array($envios) ? $envios : []), 'tarefas' => (object)$legado, 'base' => rmc_base()];
}
