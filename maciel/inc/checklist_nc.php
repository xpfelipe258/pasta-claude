<?php
// Checklist de qualidade › não conformidade automática do item atrasado.
// Item atrasado = término previsto já passou (antes de hoje, horário de Brasília) e o item ainda não está OK.
// Abre UMA NC por item e local, só nos mapas vertical e horizontal; a rua é consolidada pelos quatro limites,
// por isso não abre NC própria: mostra as NCs dos seus limites (sem duplicar).
// O vínculo item → NC fica em obra_config.qc_ncs = {"grupo|local|item": id da NC}; a NC nunca é aberta duas vezes.
// Datas mudaram e o item não está mais atrasado: a NC ainda não respondida é retirada; continua atrasado: é reescrita.

const QC_NC_ITENS = ['fixacao' => 'Fixação', 'torque' => 'Torque', 'pintura' => 'Pintura'];
const QC_NC_SIT = ['pendente' => 'Pendente (não iniciado)', 'andamento' => 'Em andamento', 'ok' => 'OK'];

function qc_hoje()
{
    return (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d');
}

function qc_data_br($d)
{
    return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string)$d, $m) ? $m[3] . '/' . $m[2] . '/' . $m[1] : (string)$d;
}

/** Nome do local igual ao da tela do checklist. */
function qc_local_nome($l)
{
    if (preg_match('/^V-(\d+)$/', $l, $m)) {
        return 'Eixo ' . $m[1] . ' · trecho A–F';
    }
    if (preg_match('/^H-([AF])-(\d+)-(\d+)$/', $l, $m)) {
        return 'Eixo ' . $m[1] . ' · entre eixos ' . $m[2] . '–' . $m[3];
    }
    if (preg_match('/^AF-(\d+)-(\d+)$/', $l, $m)) {
        return 'Faixa A–F · rua ' . $m[1] . ' (eixos ' . $m[1] . '–' . $m[2] . ')';
    }
    return $l;
}

function qc_nc_mapa_ler()
{
    $j = json_decode((string)sistema_ler('qc_ncs', '{}'), true);
    return is_array($j) ? $j : [];
}

/** Empresa da NC = CMM com o nome exato do cadastro de empresas da obra. */
function qc_nc_empresa()
{
    foreach (q('SELECT nome FROM empresas')->fetchAll(PDO::FETCH_COLUMN) as $n) {
        if (qc_cmm($n)) {
            return (string)$n;
        }
    }
    return 'CMM';
}

/** Itens atrasados dos mapas vertical e horizontal (a rua consolidada não entra). */
function qc_atrasados(array $records, $hoje)
{
    $out = [];
    foreach ($records as $r) {
        if (!empty($r['auto_limites']) || !in_array($r['mapa'] ?? '', ['vertical', 'horizontal'], true)) {
            continue;
        }
        foreach ($r['itens'] ?? [] as $t) {
            $fim = (string)($t['fim_previsto'] ?? '') ?: (string)($r['fim_previsto'] ?? '');
            if ($fim !== '' && $fim < $hoje && ($t['situacao'] ?? '') !== 'ok' && isset(QC_NC_ITENS[$t['id'] ?? ''])) {
                $out[] = ['registro' => $r, 'item' => $t, 'fim' => $fim, 'chave' => $r['grupo'] . '|' . $r['local'] . '|' . $t['id']];
            }
        }
    }
    return $out;
}

/** Texto da NC do item atrasado (refeito sempre que as datas mudam, enquanto a CMM não respondeu). */
function qc_nc_textos(array $a, $hoje)
{
    $r = $a['registro'];
    $t = $a['item'];
    $item = QC_NC_ITENS[$t['id']];
    $local = qc_local_nome($r['local']);
    $mapaNome = $r['mapa'] === 'vertical' ? 'mapa 1 · eixos verticais' : 'mapa 2 · eixos horizontais';
    $desde = (new DateTimeImmutable($a['fim'], new DateTimeZone('America/Sao_Paulo')))->modify('+1 day')->format('Y-m-d');
    $exec = trim((string)($r['executor'] ?? ''));
    $desc = "Item do checklist de qualidade não finalizado no prazo.\n"
        . 'Local: ' . $local . ' (' . $mapaNome . ")\n"
        . 'Item: ' . $item . ' — situação: ' . (QC_NC_SIT[$t['situacao'] ?? ''] ?? (string)($t['situacao'] ?? '')) . "\n"
        . 'Previsto: ' . qc_data_br($t['inicio_previsto'] ?? $r['inicio_previsto'] ?? '') . ' a ' . qc_data_br($a['fim']) . ' — atrasado desde ' . qc_data_br($desde) . "\n"
        . ($exec !== '' ? 'Equipe: ' . $exec . "\n" : '')
        . 'Grupo do catálogo: ' . $r['grupo'] . "\n"
        . 'Aberta automaticamente pelo checklist; atualizada pelas datas do cronograma em ' . qc_data_br($hoje) . '.';
    return ['titulo' => mb_substr('Checklist atrasado — ' . $item . ' · ' . $local, 0, 255), 'descricao' => $desc,
        'local' => mb_substr($local, 0, 255), 'responsavel' => $exec !== '' ? mb_substr($exec, 0, 255) : null];
}

/** NC automática que a CMM ainda não respondeu (pode ser retirada ou reescrita pelo sistema). */
function qc_nc_intocada(array $nc)
{
    if (!in_array((string)($nc['situacao'] ?? ''), ['aberta', 'andamento'], true)) {
        return false;
    }
    if (trim((string)($nc['respondida_em'] ?? '')) !== '' || trim((string)($nc['acao'] ?? '')) !== '') {
        return false;
    }
    if (q_global('SELECT 1 FROM nc_respostas WHERE nc_id = ? AND (TRIM(COALESCE(acao, \'\')) <> \'\' OR TRIM(COALESCE(respondida_em, \'\')) <> \'\')', [(int)$nc['id']])->fetchColumn()) {
        return false;
    }
    return !q_global('SELECT 1 FROM nc_fotos WHERE nc_id = ? AND obra_id = ? AND tipo = ?', [(int)$nc['id'], obra_atual_id(), 'depois'])->fetchColumn();
}

function qc_nc_apagar($ncId)
{
    $obra = obra_atual_id();
    require_once __DIR__ . '/importacao.php';
    $dir = importacao_diretorio($obra) . '/qualidade';
    foreach (q_global('SELECT arquivo FROM nc_fotos WHERE nc_id = ? AND obra_id = ?', [(int)$ncId, $obra])->fetchAll(PDO::FETCH_COLUMN) as $arq) {
        @unlink($dir . '/' . basename((string)$arq));
    }
    q_global('DELETE FROM nc_fotos WHERE nc_id = ? AND obra_id = ?', [(int)$ncId, $obra]);
    q_global('DELETE FROM nc_respostas WHERE nc_id = ?', [(int)$ncId]);
    q_global('DELETE FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$ncId, $obra]);
}

/** O item ficou atrasado de verdade? (concluído depois do término previsto). */
function qc_nc_concluiu_atrasado(array $records, $chave)
{
    foreach ($records as $r) {
        foreach ($r['itens'] ?? [] as $t) {
            if ($r['grupo'] . '|' . $r['local'] . '|' . ($t['id'] ?? '') !== $chave) {
                continue;
            }
            $fimPrev = (string)($t['fim_previsto'] ?? '') ?: (string)($r['fim_previsto'] ?? '');
            return ($t['situacao'] ?? '') === 'ok' && $fimPrev !== '' && (string)($t['fim'] ?? '') > $fimPrev;
        }
    }
    return false;
}

/**
 * Acompanha as NCs automáticas pelas datas do cronograma. Só quem administra a qualidade (gestão com edição,
 * sem empresa restrita) dispara; para os demais a leitura só mostra o que já existe.
 *  - item atrasado sem NC: abre a NC;
 *  - item que continua atrasado: a NC ainda não respondida é reescrita com as datas atuais;
 *  - item que deixou de estar atrasado (datas corrigidas, ou concluído dentro do previsto): a NC ainda não
 *    respondida é retirada. NC já respondida ou concluída fica (segue o fluxo da Qualidade).
 * Devolve ['abertas' => n, 'retiradas' => n, 'atualizadas' => n].
 */
function qc_nc_sincronizar(array $u, array $records)
{
    $res = ['abertas' => 0, 'retiradas' => 0, 'atualizadas' => 0];
    if (usuario_empresa_restrita($u) !== '' || usuario_so_leitura($u, 'qualidade')) {
        return $res;
    }
    $hoje = qc_hoje();
    $atr = [];
    foreach (qc_atrasados($records, $hoje) as $a) {
        $atr[$a['chave']] = $a;
    }
    $mapa = qc_nc_mapa_ler();
    $obra = obra_atual_id();
    $mudou = false;
    // 1) NCs já abertas: retirar ou atualizar
    foreach ($mapa as $chave => $id) {
        $nc = q_global('SELECT * FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$id, $obra])->fetch();
        if (!$nc) {
            if (!isset($atr[$chave])) { unset($mapa[$chave]); $mudou = true; }
            continue;
        }
        if (!qc_nc_intocada($nc)) {
            continue;
        }
        if (!isset($atr[$chave])) {
            if (qc_nc_concluiu_atrasado($records, $chave)) {
                continue;
            }
            qc_nc_apagar((int)$id);
            unset($mapa[$chave]);
            $mudou = true;
            $res['retiradas']++;
            continue;
        }
        $tx = qc_nc_textos($atr[$chave], $hoje);
        $velha = preg_replace('/atualizada pelas datas.*$|Aberta automaticamente.*$/u', '', (string)$nc['descricao']);
        $nova = preg_replace('/atualizada pelas datas.*$|Aberta automaticamente.*$/u', '', $tx['descricao']);
        if ($velha !== $nova || (string)$nc['titulo'] !== $tx['titulo']) {
            q_global('UPDATE nao_conformidades SET titulo = ?, descricao = ?, local = ?, responsavel = ? WHERE id = ? AND obra_id = ?',
                [$tx['titulo'], $tx['descricao'], $tx['local'], $tx['responsavel'], (int)$id, $obra]);
            $res['atualizadas']++;
        }
    }
    // 2) itens atrasados sem NC
    $empresa = null;
    $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    $prazo = (new DateTimeImmutable($hoje, new DateTimeZone('America/Sao_Paulo')))->modify('+3 days')->format('Y-m-d');
    foreach ($atr as $chave => $a) {
        if (isset($mapa[$chave]) && q_global('SELECT 1 FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$mapa[$chave], $obra])->fetchColumn()) {
            continue;
        }
        $tx = qc_nc_textos($a, $hoje);
        $empresa = $empresa ?? qc_nc_empresa();
        $max = 0;
        foreach (q_global('SELECT codigo FROM nao_conformidades WHERE obra_id = ?', [$obra])->fetchAll(PDO::FETCH_COLUMN) as $c) {
            if (preg_match('/(\d+)$/', (string)$c, $m)) {
                $max = max($max, (int)$m[1]);
            }
        }
        $vals = ['codigo' => sprintf('NC-%03d', $max + 1), 'data' => $hoje, 'empresa' => $empresa,
            'titulo' => $tx['titulo'], 'descricao' => $tx['descricao'], 'local' => $tx['local'], 'responsavel' => $tx['responsavel'],
            'gravidade' => 'media', 'situacao' => 'aberta', 'prazo' => $prazo, 'por' => 'Sistema (checklist)', 'em' => $agora];
        $cols = array_keys($vals);
        q_global('INSERT INTO nao_conformidades (obra_id, ' . implode(', ', $cols) . ') VALUES (?' . str_repeat(', ?', count($cols)) . ')', array_merge([$obra], array_values($vals)));
        $mapa[$chave] = (int)bd()->lastInsertId();
        $res['abertas']++;
        $mudou = true;
    }
    if ($mudou) {
        sistema_gravar('qc_ncs', json_encode($mapa, JSON_UNESCAPED_UNICODE));
    }
    if ($res['abertas'] || $res['retiradas'] || $res['atualizadas']) {
        registrar_global('qualidade_checklist_nc', ['obra' => $obra] + $res);
        if (function_exists('qualidade_versao_subir')) {
            qualidade_versao_subir();
        }
    }
    return $res;
}

/**
 * Coloca em cada local as NCs ligadas aos seus itens: {item, local, id, codigo, situacao}.
 * A rua recebe as NCs dos quatro limites (as mesmas NCs, sem criar outras).
 */
function qc_nc_anexar(array $records)
{
    $mapa = qc_nc_mapa_ler();
    if (!$mapa) {
        foreach ($records as $i => $r) {
            $records[$i]['ncs'] = [];
        }
        return $records;
    }
    $ncs = [];
    foreach (q_global('SELECT id, codigo, situacao, prazo, ressalva FROM nao_conformidades WHERE obra_id = ?', [obra_atual_id()])->fetchAll() as $n) {
        $ncs[(int)$n['id']] = $n;
    }
    $porLocal = [];
    foreach ($mapa as $chave => $id) {
        $p = explode('|', $chave);
        if (count($p) !== 3 || !isset($ncs[(int)$id])) {
            continue;
        }
        $n = $ncs[(int)$id];
        $porLocal[$p[0] . '|' . $p[1]][] = ['item' => $p[2], 'local' => $p[1], 'id' => (int)$id, 'codigo' => (string)$n['codigo'],
            'situacao' => (string)$n['situacao'], 'prazo' => (string)($n['prazo'] ?? '')];
    }
    foreach ($records as $i => $r) {
        $locais = !empty($r['auto_limites']) ? ($r['limites'] ?? []) : [$r['local']];
        $l = [];
        foreach ($locais as $loc) {
            foreach ($porLocal[$r['grupo'] . '|' . $loc] ?? [] as $x) {
                $l[] = $x;
            }
        }
        $records[$i]['ncs'] = $l;
    }
    return $records;
}
