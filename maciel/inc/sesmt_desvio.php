<?php
// SESMT › Ocorrências › Desvios e incidentes: fotos do desvio e dados do "Relatório de desvio de segurança".
// As fotos ficam em dados_obras/{obra principal}/sesmt_desvios (fora do alcance público) e só saem por sesmt_desvio.php.
// Desvio que veio de uma inspeção de frentes usa também as fotos daquele item da inspeção (antes e depois), sem copiar o arquivo.
require_once __DIR__ . '/sesmt_inspecao.php';

function sdv_garantir()
{
    static $feito = false;
    if ($feito) {
        return;
    }
    $feito = true;
    $driver = sesmt_driver();
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS sesmt_desvio_fotos (id $pk, obra_id INT NOT NULL, desvio_id INT NOT NULL, arquivo VARCHAR(80) NOT NULL,
        legenda VARCHAR(400) NULL, grupo VARCHAR(120) NULL, data VARCHAR(10) NULL, hora VARCHAR(5) NULL, ordem DOUBLE NULL, por VARCHAR(120) NULL, em VARCHAR(19) NULL)$fim");
    if ($driver === 'sqlite') {
        bd()->exec('CREATE INDEX IF NOT EXISTS idx_sesmt_dvf_desvio ON sesmt_desvio_fotos (desvio_id)');
    }
}

function sdv_dir()
{
    return importacao_diretorio(sesmt_obra_id()) . '/sesmt_desvios';
}

/** Desvio da obra que o usuário pode ver (empresa só o dela) ou null. */
function sdv_obter($id)
{
    return sesmt_obter('desvios', (int)$id);
}

function sdv_fotos($desvioId)
{
    return q_global('SELECT id, legenda, grupo, data, hora, ordem, por, em FROM sesmt_desvio_fotos WHERE desvio_id = ? AND obra_id = ? ORDER BY data, hora, ordem, id',
        [(int)$desvioId, sesmt_obra_id()])->fetchAll();
}

/** Apaga as fotos (registro e arquivo) de um desvio; usado ao excluir o desvio. */
function sdv_apagar_fotos($desvioId)
{
    sdv_garantir();
    foreach (q_global('SELECT arquivo FROM sesmt_desvio_fotos WHERE desvio_id = ? AND obra_id = ?', [(int)$desvioId, sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN) as $a) {
        @unlink(sdv_dir() . '/' . basename((string)$a));
    }
    q_global('DELETE FROM sesmt_desvio_fotos WHERE desvio_id = ? AND obra_id = ?', [(int)$desvioId, sesmt_obra_id()]);
}

/** Inspeção de frentes que criou o desvio (pelo mapa _desvios gravado na inspeção): código, item e as fotos daquele item. */
function sdv_origem_inspecao($desvioId)
{
    insp_garantir();
    foreach (q_global('SELECT id, codigo, data, dados FROM sesmt_inspecoes WHERE obra_id = ? ORDER BY id DESC', [sesmt_obra_id()])->fetchAll() as $r) {
        $d = json_decode((string)$r['dados'], true) ?: [];
        $chave = array_search((int)$desvioId, array_map('intval', (array)($d['_desvios'] ?? [])), true);
        if ($chave === false) {
            continue;
        }
        $titulo = '';
        foreach (insp_lancaveis((string)$r['data'], $d) as $x) {
            if ($x['chave'] === $chave) {
                $titulo = $x['onde'] . ': ' . $x['titulo'];
                break;
            }
        }
        $fotos = q_global('SELECT id, alvo, legenda, hora FROM sesmt_inspecao_fotos WHERE inspecao_id = ? AND obra_id = ? AND (alvo = ? OR alvo = ? OR alvo = ?) ORDER BY ordem, id',
            [(int)$r['id'], sesmt_obra_id(), $chave, $chave . '-a', $chave . '-d'])->fetchAll();
        return ['id' => (int)$r['id'], 'codigo' => (string)($r['codigo'] ?? ''), 'data' => (string)$r['data'], 'chave' => (string)$chave, 'item' => $titulo,
            'fotos' => array_map(function ($f) use ($r) {
                $tipo = substr((string)$f['alvo'], -2) === '-d' ? 'depois' : 'antes';
                return ['id' => (int)$f['id'], 'legenda' => (string)($f['legenda'] ?? ''), 'hora' => (string)($f['hora'] ?? ''), 'data' => (string)$r['data'], 'tipo' => $tipo];
            }, $fotos)];
    }
    return null;
}

/** Tudo o que o relatório do desvio precisa (o HTML é montado no navegador, no modelo do relatório de desvio de segurança). */
function sdv_relatorio_dados($id)
{
    $r = sdv_obter($id);
    if (!$r) {
        throw new InvalidArgumentException('Desvio não encontrado.');
    }
    $colab = null;
    if (!empty($r['colaborador_id'])) {
        $c = q_global('SELECT nome, funcao, empresa FROM sesmt_colaboradores WHERE id = ? AND obra_id = ?', [(int)$r['colaborador_id'], sesmt_obra_id()])->fetch();
        $colab = $c ? ['nome' => (string)$c['nome'], 'funcao' => (string)$c['funcao'], 'empresa' => (string)$c['empresa']] : null;
    }
    $padrao = insp_padrao();
    $medidas = json_decode((string)($r['medidas'] ?? ''), true);
    $origem = sdv_origem_inspecao($id);
    $obraP = q_global('SELECT * FROM obras WHERE id = ?', [sesmt_obra_id()])->fetch() ?: [];
    return [
        'id' => (int)$r['id'], 'ocorrencia' => (string)$r['ocorrencia'], 'titulo' => (string)($r['titulo'] ?? ''), 'descricao' => (string)$r['descricao'],
        'data' => (string)$r['data'], 'hora' => (string)($r['hora'] ?? ''), 'empresa' => (string)$r['empresa'], 'atividade' => (string)($r['atividade'] ?? ''),
        'referencia' => (string)($r['referencia'] ?? '') ?: ($origem ? trim($origem['codigo'] . ($origem['item'] !== '' ? ' | ' . $origem['item'] : '')) : ''),
        'fiscalizacao' => (string)($r['fiscalizacao'] ?? '') ?: (string)($obraP['cliente'] ?? ''),
        'tipo' => (string)$r['tipo'], 'gravidade' => (string)$r['gravidade'], 'setor' => (string)$r['setor'], 'acoes' => (string)$r['acoes'],
        'medidas' => is_array($medidas) ? $medidas : [], 'acompanhamento' => (string)($r['acompanhamento'] ?? ''),
        'prazo' => (string)$r['prazo'], 'conclusao' => (string)$r['conclusao'], 'colaborador' => $colab,
        'resp_eng' => (string)($r['resp_eng'] ?? '') ?: $padrao['resp_eng'], 'resp_sst' => (string)($r['resp_sst'] ?? '') ?: $padrao['resp_sesmt'],
        'obra' => ['nome' => (string)($obraP['nome'] ?? ''), 'codigo' => (string)($obraP['codigo'] ?? ''), 'cidade' => (string)($obraP['cidade'] ?? ''), 'cliente' => (string)($obraP['cliente'] ?? '')],
        'fotos' => sdv_fotos($id), 'inspecao' => $origem, 'emissao' => sesmt_hoje(),
    ];
}

/** Grava uma foto (corpo = imagem). JPEG de até 1800 px. */
function sdv_foto_salvar($desvioId, $bin, array $q, $quem)
{
    $dv = sdv_obter($desvioId);
    if (!$dv) {
        throw new InvalidArgumentException('Salve o desvio antes de anexar fotos.');
    }
    if ($bin === '' || strlen($bin) > 15 * 1048576) {
        throw new InvalidArgumentException('Foto vazia ou maior que 15 MB.');
    }
    $info = @getimagesizefromstring($bin);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) {
        throw new InvalidArgumentException('O arquivo não é uma imagem (JPEG, PNG, WebP ou GIF).');
    }
    if (function_exists('imagecreatefromstring') && ($im = @imagecreatefromstring($bin))) {
        $w = imagesx($im);
        $h = imagesy($im);
        $k = min(1, 1800 / max($w, $h));
        if ($k < 1 && ($novo = imagescale($im, (int)round($w * $k), (int)round($h * $k)))) {
            imagedestroy($im);
            $im = $novo;
        }
        ob_start();
        imagejpeg($im, null, 85);
        $bin = (string)ob_get_clean();
        imagedestroy($im);
    } elseif ($info[2] !== IMAGETYPE_JPEG) {
        throw new InvalidArgumentException('Envie a foto em JPEG (o servidor não consegue converter outros formatos).');
    }
    $dir = sdv_dir();
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $arq = bin2hex(random_bytes(10)) . '.jpg';
    if (file_put_contents($dir . '/' . $arq, $bin) === false) {
        throw new RuntimeException('Não consegui gravar a foto no servidor.');
    }
    $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($q['hora'] ?? '')) ? (string)$q['hora'] : null;
    $data = sesmt_data_iso($q['data'] ?? '') ?: (string)$dv['data'];
    $ordem = (float)q_global('SELECT COALESCE(MAX(ordem), 0) FROM sesmt_desvio_fotos WHERE desvio_id = ?', [(int)$desvioId])->fetchColumn() + 1;
    q_global('INSERT INTO sesmt_desvio_fotos (obra_id, desvio_id, arquivo, legenda, grupo, data, hora, ordem, por, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [sesmt_obra_id(), (int)$desvioId, $arq, null, null, $data, $hora, $ordem, (string)$quem, sesmt_agora()]);
    return (int)bd()->lastInsertId();
}

function sdv_foto_obter($fotoId)
{
    $f = q_global('SELECT * FROM sesmt_desvio_fotos WHERE id = ? AND obra_id = ?', [(int)$fotoId, sesmt_obra_id()])->fetch();
    return $f && sdv_obter($f['desvio_id']) ? $f : null;
}

function sdv_foto_editar($fotoId, array $c)
{
    if (!($f = sdv_foto_obter($fotoId))) {
        throw new InvalidArgumentException('Foto não encontrada.');
    }
    $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($c['hora'] ?? '')) ? (string)$c['hora'] : null;
    $data = sesmt_data_iso($c['data'] ?? '');
    if ($data === false) {
        throw new InvalidArgumentException('Data da foto inválida.');
    }
    q_global('UPDATE sesmt_desvio_fotos SET legenda = ?, grupo = ?, data = ?, hora = ? WHERE id = ?',
        [mb_substr(trim((string)($c['legenda'] ?? '')), 0, 400) ?: null, mb_substr(trim((string)($c['grupo'] ?? '')), 0, 120) ?: null, $data ?: null, $hora, (int)$fotoId]);
    return (int)$f['desvio_id'];
}

function sdv_foto_excluir($fotoId)
{
    if (!($f = sdv_foto_obter($fotoId))) {
        throw new InvalidArgumentException('Foto não encontrada.');
    }
    q_global('DELETE FROM sesmt_desvio_fotos WHERE id = ?', [(int)$fotoId]);
    @unlink(sdv_dir() . '/' . basename((string)$f['arquivo']));
    return (int)$f['desvio_id'];
}
