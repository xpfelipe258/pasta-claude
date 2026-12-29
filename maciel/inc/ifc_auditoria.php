<?php
// Auditoria IFC × cadastro de Materiais (Suprimentos › Vínculos › Regras e fixadores).
// Lê TODOS os IFC dos modelos 3D da obra (os mesmos do Modelo 3D), conta os conjuntos de estrutura METÁLICA por marca (TAG do Tekla)
// e aponta as marcas que o cadastro de Materiais ainda não tem. Concreto armado, pré-moldado, grout e materiais não metálicos ficam de fora;
// fixadores (parafuso, porca, arruela) são tratados na conciliação própria. Quantidade planejada = quantidade encontrada no IFC.
require_once __DIR__ . '/leitura_util.php';
require_once __DIR__ . '/leitura_ifc.php';
require_once __DIR__ . '/estrutura_conciliacao.php';
require_once __DIR__ . '/modelo3d.php';

const IFA_VERSAO = 1;

/** Maiúsculas e sem acento, para comparar nomes do Tekla ("Pré-moldado" = "PRE-MOLDADO"). */
function ifa_norm($t)
{
    $t = mb_strtoupper(lt_texto((string)$t), 'UTF-8');
    return strtr($t, ['Á' => 'A', 'À' => 'A', 'Â' => 'A', 'Ã' => 'A', 'É' => 'E', 'Ê' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ô' => 'O', 'Õ' => 'O', 'Ú' => 'U', 'Ç' => 'C', '_' => ' ', '-' => ' ']);
}

/** Motivo para o conjunto NÃO entrar (concreto, não metálico, fixador, sem marca) ou '' quando é estrutura metálica. */
function ifa_motivo_fora(array $c)
{
    $mat = ifa_norm($c['material'] ?? '');
    $tudo = ifa_norm(($c['material'] ?? '') . ' ' . ($c['produto'] ?? '') . ' ' . ($c['fase'] ?? '') . ' ' . ($c['perfil'] ?? ''));
    if (preg_match('/CONCRET|GROUT|PRE ?MOLD|ARGAMASSA|ALVENAR|\bFCK\b|\bC(20|25|30|35|40|45|50)\b|CONCRETE|REBAR|ARMADURA|VERGALH|\bCA ?50\b|\bCA ?60\b/', $tudo)) {
        return 'concreto';
    }
    if ($mat !== '' && preg_match('/\bPVC\b|MADEIRA|WOOD|VIDRO|GLASS|NEOPRENE|BORRACHA|RUBBER|\bEPS\b|ISOPOR|POLIURET|\bPU\b|POLICARB|\bEPDM\b|\bLA DE\b|ACRIL|SILICON|GESSO|DRYWALL/', $mat)) {
        return 'nao_metalico';
    }
    if (est_eh_fixador_ifc($c['produto'] ?? '') || preg_match('/^(A307|A325|A490|A194|F ?436|A563|SAE ?J429)/', $mat) || !empty($c['fix_tipo'])) {
        return 'fixador';
    }
    if (est_sem_marca($c['marca'] ?? '') || trim((string)($c['marca'] ?? '')) === '') {
        return 'sem_marca';
    }
    return '';
}

/** Conjuntos compactos de um modelo (com cópia guardada ao lado do IFC, refeita quando o arquivo muda). */
function ifa_conjuntos_modelo(array $m, $obraId)
{
    $ifc = m3d_caminho_ifc($m, $obraId);
    if ($ifc === '' || !is_file($ifc)) {
        return null;
    }
    $assin = IFA_VERSAO . '|' . filesize($ifc) . '|' . filemtime($ifc);
    $cache = m3d_dir($obraId) . '/auditoria_' . (int)$m['id'] . '.json';
    if (is_file($cache)) {
        $j = json_decode((string)file_get_contents($cache), true);
        if (is_array($j) && ($j['assin'] ?? '') === $assin) {
            return $j['c'];
        }
    }
    @set_time_limit(300);
    @ini_set('memory_limit', '1024M');
    $r = ifc_ler_arquivo($ifc, (string)$m['nome']);
    $c = [];
    foreach ($r['conjuntos'] as $x) {
        $c[] = [(string)$x['guid'], est_marca((string)$x['marca']), (string)$x['fase'], (string)$x['produto'], (string)$x['perfil'], (string)$x['material'], round((float)$x['peso_kg'], 3)];
    }
    @file_put_contents($cache, json_encode(['assin' => $assin, 'c' => $c], JSON_UNESCAPED_UNICODE));
    return $c;
}

/** Bases de TAG do cadastro (materiais + planilha de estoque), como a conciliação da lista de partes. */
function ifa_bases_cadastro(array $materiais)
{
    $b = [];
    foreach ($materiais as $m) {
        $t = trim((string)($m['tag'] ?? ''));
        if ($t !== '') {
            $b[strtoupper(est_base($t))] = true;
            $b[strtoupper($t)] = true;
        }
    }
    return $b;
}

/** Resultado da auditoria: marcas metálicas do IFC fora do cadastro, com quantidade, perfil, fase e peso. */
function ifa_auditar($obraId, array $materiais)
{
    $modelos = q('SELECT * FROM modelos_3d ORDER BY id')->fetchAll();
    $vistos = [];
    $grupos = [];
    $fora = ['concreto' => [], 'nao_metalico' => [], 'fixador' => 0, 'sem_marca' => 0];
    $lidos = [];
    $falhas = [];
    foreach ($modelos as $m) {
        try {
            $cs = ifa_conjuntos_modelo($m, $obraId);
        } catch (Throwable $e) {
            $falhas[] = $m['nome'] . ': ' . $e->getMessage();
            continue;
        }
        if ($cs === null) {
            $falhas[] = $m['nome'] . ': arquivo IFC não encontrado no servidor';
            continue;
        }
        $n = 0;
        foreach ($cs as $x) {
            [$guid, $marca, $fase, $produto, $perfil, $mat, $peso] = $x;
            if ($guid !== '' && isset($vistos[$guid])) {
                continue;   // o mesmo conjunto em dois arquivos (modelo inteiro + modelo de uma parte) conta uma vez
            }
            $vistos[$guid] = true;
            $n++;
            $mot = ifa_motivo_fora(['marca' => $marca, 'fase' => $fase, 'produto' => $produto, 'perfil' => $perfil, 'material' => $mat]);
            if ($mot === 'concreto' || $mot === 'nao_metalico') {
                $k = ($marca !== '' ? $marca : '(sem marca)') . '|' . $produto . '|' . $mat;
                $fora[$mot][$k] = ($fora[$mot][$k] ?? 0) + 1;
                continue;
            }
            if ($mot !== '') {
                $fora[$mot]++;
                continue;
            }
            $tag = strtoupper($marca);
            if (!isset($grupos[$tag])) {
                $grupos[$tag] = ['tag' => $marca, 'qtd' => 0, 'peso' => 0.0, 'produtos' => [], 'perfis' => [], 'fases' => [], 'materiais' => [], 'modelos' => []];
            }
            $g =& $grupos[$tag];
            $g['qtd']++;
            $g['peso'] += $peso;
            $g['produtos'][$produto] = ($g['produtos'][$produto] ?? 0) + 1;
            $g['perfis'][$perfil] = ($g['perfis'][$perfil] ?? 0) + 1;
            $g['fases'][$fase] = ($g['fases'][$fase] ?? 0) + 1;
            $g['materiais'][$mat] = ($g['materiais'][$mat] ?? 0) + 1;
            $g['modelos'][(string)$m['nome']] = true;
            unset($g);
        }
        $lidos[] = ['nome' => (string)$m['nome'], 'conjuntos' => $n];
    }
    $bases = ifa_bases_cadastro($materiais);
    $mais = function (array $a) { arsort($a); return (string)array_key_first($a); };
    $faltam = [];
    $noCadastro = 0;
    foreach ($grupos as $k => $g) {
        if (isset($bases[$k]) || isset($bases[strtoupper(est_base($g['tag']))])) {
            $noCadastro++;
            continue;
        }
        $faltam[] = [
            'tag' => $g['tag'], 'qtd' => $g['qtd'], 'produto' => $mais($g['produtos']), 'perfil' => $mais($g['perfis']),
            'fase' => $mais($g['fases']), 'fases' => array_keys($g['fases']), 'material' => $mais($g['materiais']),
            'peso_unit' => $g['qtd'] ? round($g['peso'] / $g['qtd'], 3) : 0, 'peso_total' => round($g['peso'], 3), 'modelos' => array_keys($g['modelos']),
        ];
    }
    usort($faltam, function ($a, $b) { return strcmp($a['fase'], $b['fase']) ?: strnatcasecmp($a['tag'], $b['tag']); });
    $lista = function (array $a) { $o = []; foreach ($a as $k => $n) { [$mc, $pr, $mt] = explode('|', $k); $o[] = ['marca' => $mc, 'produto' => $pr, 'material' => $mt, 'qtd' => $n]; } return $o; };
    return [
        'modelos' => $lidos, 'falhas' => $falhas, 'marcas_metalicas' => count($grupos), 'no_cadastro' => $noCadastro, 'faltam' => $faltam,
        'fora' => ['concreto' => $lista($fora['concreto']), 'nao_metalico' => $lista($fora['nao_metalico']), 'fixador' => $fora['fixador'], 'sem_marca' => $fora['sem_marca']],
        'em' => (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i'),
    ];
}
