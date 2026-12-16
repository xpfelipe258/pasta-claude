<?php
// SESMT › Ocorrências › Equipamentos: lista dos equipamentos da obra com os documentos (ART, laudos, planos…) e o checklist
// de inspeção mensal de cada um, com registro fotográfico. Sem valores e sem uso (isso fica em Consumo › Equipamentos).
// Equipamentos e documentos vêm do cadastro da obra principal (a mesma do SESMT); checklists e fotos ficam nas tabelas sesmt_equip_*.
// Fotos em dados_obras/{obra principal}/sesmt_equip (fora do alcance público), servidas só por sesmt_equip.php.

function seq_garantir()
{
    static $feito = false;
    if ($feito) {
        return;
    }
    $feito = true;
    $driver = sesmt_driver();
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $longo = $driver === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS sesmt_equip_checklists (id $pk, obra_id INT NOT NULL, equip_id INT NOT NULL, equipamento VARCHAR(160) NULL,
        competencia VARCHAR(7) NOT NULL, data VARCHAR(10) NULL, inspetor VARCHAR(160) NULL, situacao VARCHAR(20) NULL, dados $longo NULL,
        criado_por VARCHAR(120) NULL, criado_em VARCHAR(19) NULL, atualizado_por VARCHAR(120) NULL, atualizado_em VARCHAR(19) NULL)$fim");
    bd()->exec("CREATE TABLE IF NOT EXISTS sesmt_equip_fotos (id $pk, obra_id INT NOT NULL, checklist_id INT NOT NULL, arquivo VARCHAR(80) NOT NULL,
        item VARCHAR(40) NULL, legenda VARCHAR(400) NULL, hora VARCHAR(5) NULL, ordem DOUBLE NULL, por VARCHAR(120) NULL, em VARCHAR(19) NULL)$fim");
    if ($driver === 'sqlite') {
        bd()->exec('CREATE INDEX IF NOT EXISTS idx_sesmt_eqc_obra ON sesmt_equip_checklists (obra_id, equip_id)');
        bd()->exec('CREATE INDEX IF NOT EXISTS idx_sesmt_eqf_ck ON sesmt_equip_fotos (checklist_id)');
    }
}

function seq_dir()
{
    return importacao_diretorio(sesmt_obra_id()) . '/sesmt_equip';
}

/** Itens do checklist por categoria de equipamento (k = chave estável, t = texto, nr = normas). */
function seq_catalogo()
{
    $doc = ['k' => 'doc', 't' => 'Documentação no canteiro e válida (ART, laudo de inspeção, manual do fabricante)', 'nr' => 'NR-12 / NR-18'];
    $op = ['k' => 'operador', 't' => 'Operador treinado, autorizado e com crachá de habilitação', 'nr' => 'NR-11 / NR-12'];
    $diario = ['k' => 'diario', 't' => 'Checklist diário pré-uso preenchido e assinado no período', 'nr' => 'NR-12'];
    $ext = ['k' => 'extintor', 't' => 'Extintor de incêndio carregado, lacrado e dentro da validade', 'nr' => 'NR-23'];
    $hidr = ['k' => 'hidraulico', 't' => 'Sistema hidráulico sem vazamentos (mangueiras, conexões, cilindros)', 'nr' => 'NR-12'];
    $sinal = ['k' => 'sinal', 't' => 'Sinalização sonora e luminosa funcionando (alarme de ré, giroflex, buzina)', 'nr' => 'NR-12'];
    $manut = ['k' => 'manutencao', 't' => 'Manutenção preventiva em dia (registro no plano de manutenção)', 'nr' => 'NR-12'];
    return [
        'icamento' => ['nome' => 'Equipamento de guindar (guindaste, munck, guindauto)', 'itens' => [
            $doc, ['k' => 'rigging', 't' => 'Plano de rigging (plano de içamento) aprovado para as cargas da frente', 'nr' => 'NR-11 / NR-18'], $op, $diario,
            ['k' => 'estrutura', 't' => 'Lança, chassi e estrutura sem trincas, deformações ou soldas improvisadas', 'nr' => 'NR-12'],
            ['k' => 'cabos', 't' => 'Cabos de aço sem amassamentos, fios rompidos, dobras ou corrosão', 'nr' => 'NR-11'],
            ['k' => 'gancho', 't' => 'Moitão e gancho com trava de segurança em bom estado', 'nr' => 'NR-11'],
            ['k' => 'limitador', 't' => 'Limitador de carga/momento e fim de curso funcionando', 'nr' => 'NR-12'],
            ['k' => 'tabela', 't' => 'Tabela de carga visível na cabine', 'nr' => 'NR-11'],
            $hidr, ['k' => 'freios', 't' => 'Freios, direção e comandos funcionando', 'nr' => 'NR-12'],
            ['k' => 'patolas', 't' => 'Patolas, sapatas e calços em bom estado e disponíveis', 'nr' => 'NR-18'],
            ['k' => 'acessorios', 't' => 'Acessórios de içamento (cintas, manilhas, olhais) inspecionados e identificados', 'nr' => 'NR-11'],
            ['k' => 'pneus', 't' => 'Pneus ou esteiras em bom estado', 'nr' => 'NR-12'],
            $sinal, $ext, $manut]],
        'plataforma' => ['nome' => 'Plataforma de trabalho aéreo (PTA, tesoura, lança)', 'itens' => [
            $doc, $op, $diario,
            ['k' => 'guarda', 't' => 'Guarda-corpo, rodapé e portão/corrente de acesso íntegros', 'nr' => 'NR-18 / NR-35'],
            ['k' => 'ancoragem', 't' => 'Pontos de ancoragem para o cinto paraquedista identificados', 'nr' => 'NR-35'],
            ['k' => 'comandos', 't' => 'Comandos superiores e inferiores funcionando, com identificação', 'nr' => 'NR-12'],
            ['k' => 'emergencia', 't' => 'Botão de parada de emergência e descida de emergência funcionando', 'nr' => 'NR-12'],
            ['k' => 'inclinacao', 't' => 'Sensor de inclinação e alarme de sobrecarga funcionando', 'nr' => 'NR-12'],
            $hidr, ['k' => 'bateria', 't' => 'Baterias, carregador e cabos elétricos em bom estado', 'nr' => 'NR-10'],
            ['k' => 'pneus', 't' => 'Pneus, rodas e freios em bom estado', 'nr' => 'NR-12'],
            ['k' => 'estrutura', 't' => 'Estrutura, pinos e articulações sem trincas ou folgas', 'nr' => 'NR-12'],
            $sinal, $manut]],
        'geral' => ['nome' => 'Máquina ou equipamento', 'itens' => [
            $doc, ['k' => 'operador', 't' => 'Operador treinado e autorizado', 'nr' => 'NR-12'], $diario,
            ['k' => 'protecoes', 't' => 'Proteções fixas e móveis das partes móveis e de transmissão no lugar', 'nr' => 'NR-12'],
            ['k' => 'emergencia', 't' => 'Dispositivo de parada de emergência funcionando', 'nr' => 'NR-12'],
            ['k' => 'eletrica', 't' => 'Instalação elétrica, cabos, plugues e aterramento em bom estado', 'nr' => 'NR-10'],
            $hidr, ['k' => 'identificacao', 't' => 'Identificação, sinalização de segurança e capacidade visíveis', 'nr' => 'NR-12 / NR-26'],
            ['k' => 'limpeza', 't' => 'Limpeza e organização do equipamento e do entorno', 'nr' => 'NR-18'],
            $ext, $manut]],
    ];
}

/** Categoria pelo tipo e nome do equipamento. */
function seq_categoria($tipo, $nome)
{
    $t = mb_strtoupper($tipo . ' ' . $nome, 'UTF-8');
    if (preg_match('/GUINDAST|MUNCK|MUNK|GUINDAUTO|GUINCHO|PONTE ROLANTE|SANY|GRUA|TALHA/u', $t)) {
        return 'icamento';
    }
    if (preg_match('/PTA|PLATAFORMA|TESOURA|SKYJACK|LAN[CÇ]A ARTICULADA|ELEVAT[OÓ]RIA|GENIE|JLG/u', $t)) {
        return 'plataforma';
    }
    return 'geral';
}

/** Situação do checklist: em preenchimento (item sem resposta), não apto (algum item não conforme) ou apto. */
function seq_situacao(array $d, $cat)
{
    $itens = seq_catalogo()[$cat]['itens'];
    $resp = (array)($d['itens'] ?? []);
    $nc = 0;
    $falta = 0;
    foreach ($itens as $it) {
        $st = $resp[$it['k']]['st'] ?? '';
        if ($st === 'nc') {
            $nc++;
        } elseif (!in_array($st, ['ok', 'na'], true)) {
            $falta++;
        }
    }
    return $nc ? 'nao_apto' : ($falta ? 'preenchimento' : 'apto');
}

/** Equipamento visível para o usuário (empresa: só os de que ela é responsável). */
function seq_equip_visivel(array $e)
{
    $esc = sesmt_escopo_empresa();
    return $esc === '' || sesmt_norm_empresa((string)($e['responsavel'] ?? '')) === $esc;
}

/** Equipamentos da obra (sem os desmobilizados), com documentos e o checklist da competência. Nada de valores nem de uso. */
function seq_lista($competencia)
{
    seq_garantir();
    $obra = sesmt_obra_id();
    $hoje = sesmt_hoje();
    $docs = [];
    try {
        foreach (q_global('SELECT id, equip_id, tipo, descricao, validade, nome, tam, por, em FROM equipamento_docs WHERE obra_id = ? ORDER BY tipo, id', [$obra])->fetchAll() as $d) {
            $dias = $d['validade'] ? (int)floor((strtotime($d['validade']) - strtotime($hoje)) / 86400) : null;
            $docs[(int)$d['equip_id']][] = ['id' => (int)$d['id'], 'tipo' => (string)$d['tipo'], 'descricao' => (string)$d['descricao'], 'validade' => (string)$d['validade'],
                'nome' => (string)$d['nome'], 'tam' => (int)$d['tam'], 'por' => (string)$d['por'], 'em' => (string)$d['em'], 'situacao' => $dias === null ? 'sem_validade' : ($dias < 0 ? 'vencido' : ($dias <= 30 ? 'a_vencer' : 'valido')), 'dias' => $dias];
        }
    } catch (Throwable $e) {
    }
    $cks = [];
    foreach (q_global('SELECT id, equip_id, competencia, data, inspetor, situacao, atualizado_em FROM sesmt_equip_checklists WHERE obra_id = ? ORDER BY competencia DESC, id DESC', [$obra])->fetchAll() as $c) {
        $cks[(int)$c['equip_id']][] = ['id' => (int)$c['id'], 'competencia' => (string)$c['competencia'], 'data' => (string)$c['data'], 'inspetor' => (string)$c['inspetor'],
            'situacao' => (string)$c['situacao'], 'atualizado_em' => (string)$c['atualizado_em']];
    }
    $out = [];
    foreach (q_global('SELECT id, equipamento, tipo, locadora, situacao, responsavel FROM equipamentos WHERE obra_id = ? ORDER BY equipamento', [$obra])->fetchAll() as $e) {
        if (strtoupper((string)$e['situacao']) === 'DESMOBILIZADO' || !seq_equip_visivel($e)) {
            continue;
        }
        $id = (int)$e['id'];
        $doMes = array_values(array_filter($cks[$id] ?? [], function ($c) use ($competencia) { return $c['competencia'] === $competencia; }));
        $out[] = ['id' => $id, 'nome' => (string)$e['equipamento'], 'tipo' => (string)$e['tipo'], 'locadora' => (string)$e['locadora'],
            'situacao' => (string)($e['situacao'] ?: 'ATIVO'), 'responsavel' => (string)$e['responsavel'], 'categoria' => seq_categoria((string)$e['tipo'], (string)$e['equipamento']),
            'docs' => $docs[$id] ?? [], 'checklist' => $doMes[0] ?? null, 'historico' => array_slice($cks[$id] ?? [], 0, 12)];
    }
    return $out;
}

function seq_equip($id)
{
    $e = q_global('SELECT id, equipamento, tipo, locadora, situacao, responsavel FROM equipamentos WHERE id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()])->fetch();
    return $e && seq_equip_visivel($e) ? $e : null;
}

function seq_checklist_obter($id)
{
    $c = q_global('SELECT * FROM sesmt_equip_checklists WHERE id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()])->fetch();
    return $c && seq_equip($c['equip_id']) ? $c : null;
}

function seq_fotos($ckId)
{
    return q_global('SELECT id, item, legenda, hora, ordem, por, em FROM sesmt_equip_fotos WHERE checklist_id = ? AND obra_id = ? ORDER BY ordem, id', [(int)$ckId, sesmt_obra_id()])->fetchAll();
}

function seq_checklist_publico(array $c)
{
    $e = seq_equip($c['equip_id']);
    return ['id' => (int)$c['id'], 'equip_id' => (int)$c['equip_id'], 'equipamento' => (string)$c['equipamento'], 'competencia' => (string)$c['competencia'],
        'data' => (string)$c['data'], 'inspetor' => (string)$c['inspetor'], 'situacao' => (string)$c['situacao'], 'dados' => json_decode((string)$c['dados'], true) ?: [],
        'categoria' => $e ? seq_categoria((string)$e['tipo'], (string)$e['equipamento']) : 'geral', 'criado_por' => (string)$c['criado_por'], 'criado_em' => (string)$c['criado_em'],
        'atualizado_por' => (string)$c['atualizado_por'], 'atualizado_em' => (string)$c['atualizado_em'], 'fotos' => seq_fotos($c['id'])];
}

/** Grava o checklist do mês (um por equipamento e competência). */
function seq_checklist_salvar(array $u, array $in)
{
    seq_garantir();
    $e = seq_equip((int)($in['equip_id'] ?? 0));
    if (!$e) {
        throw new InvalidArgumentException('Equipamento não encontrado (ou de outra empresa).');
    }
    $comp = (string)($in['competencia'] ?? '');
    if (!preg_match('/^(\d{4})-(0[1-9]|1[0-2])$/', $comp)) {
        throw new InvalidArgumentException('Informe o mês do checklist.');
    }
    $data = sesmt_data_iso($in['data'] ?? '');
    if (!$data) {
        throw new InvalidArgumentException('Informe a data da inspeção.');
    }
    if ($data > sesmt_hoje()) {
        throw new InvalidArgumentException('A data da inspeção não pode ser futura.');
    }
    $cat = seq_categoria((string)$e['tipo'], (string)$e['equipamento']);
    $validos = array_column(seq_catalogo()[$cat]['itens'], 'k');
    $itens = [];
    foreach ((array)($in['dados']['itens'] ?? []) as $k => $v) {
        if (!in_array($k, $validos, true) || !is_array($v)) {
            continue;
        }
        $st = in_array($v['st'] ?? '', ['ok', 'nc', 'na'], true) ? $v['st'] : '';
        $obs = mb_substr(trim((string)($v['obs'] ?? '')), 0, 600);
        if ($st !== '' || $obs !== '') {
            $itens[$k] = ['st' => $st, 'obs' => $obs];
        }
    }
    $d = ['itens' => $itens, 'horimetro' => mb_substr(trim((string)($in['dados']['horimetro'] ?? '')), 0, 40),
        'obs' => mb_substr(trim((string)($in['dados']['obs'] ?? '')), 0, 3000), 'acoes' => mb_substr(trim((string)($in['dados']['acoes'] ?? '')), 0, 3000),
        'operador' => mb_substr(trim((string)($in['dados']['operador'] ?? '')), 0, 160)];
    $sit = seq_situacao($d, $cat);
    $inspetor = mb_substr(trim((string)($in['inspetor'] ?? '')), 0, 160);
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    $agora = sesmt_agora();
    $json = json_encode($d, JSON_UNESCAPED_UNICODE);
    $id = (int)($in['id'] ?? 0);
    $repetido = q_global('SELECT id FROM sesmt_equip_checklists WHERE obra_id = ? AND equip_id = ? AND competencia = ? AND id <> ?', [sesmt_obra_id(), (int)$e['id'], $comp, $id])->fetchColumn();
    if ($repetido) {
        throw new InvalidArgumentException('Este equipamento já tem checklist neste mês: abra o que existe.');
    }
    if ($id) {
        if (!seq_checklist_obter($id)) {
            throw new InvalidArgumentException('Checklist não encontrado.');
        }
        q_global('UPDATE sesmt_equip_checklists SET competencia = ?, data = ?, inspetor = ?, situacao = ?, dados = ?, equipamento = ?, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ?',
            [$comp, $data, $inspetor, $sit, $json, (string)$e['equipamento'], $quem, $agora, $id, sesmt_obra_id()]);
    } else {
        q_global('INSERT INTO sesmt_equip_checklists (obra_id, equip_id, equipamento, competencia, data, inspetor, situacao, dados, criado_por, criado_em, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [sesmt_obra_id(), (int)$e['id'], (string)$e['equipamento'], $comp, $data, $inspetor, $sit, $json, $quem, $agora, $quem, $agora]);
        $id = (int)bd()->lastInsertId();
    }
    return $id;
}

function seq_checklist_excluir($id)
{
    if (!seq_checklist_obter($id)) {
        throw new InvalidArgumentException('Checklist não encontrado.');
    }
    foreach (q_global('SELECT arquivo FROM sesmt_equip_fotos WHERE checklist_id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN) as $a) {
        @unlink(seq_dir() . '/' . basename((string)$a));
    }
    q_global('DELETE FROM sesmt_equip_fotos WHERE checklist_id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()]);
    q_global('DELETE FROM sesmt_equip_checklists WHERE id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()]);
}

function seq_foto_salvar($ckId, $bin, array $q, $quem)
{
    if (!seq_checklist_obter($ckId)) {
        throw new InvalidArgumentException('Salve o checklist antes de anexar fotos.');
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
    $dir = seq_dir();
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $arq = bin2hex(random_bytes(10)) . '.jpg';
    if (file_put_contents($dir . '/' . $arq, $bin) === false) {
        throw new RuntimeException('Não consegui gravar a foto no servidor.');
    }
    $item = preg_replace('/[^a-z0-9_]/', '', (string)($q['item'] ?? '')) ?: 'geral';
    $hora = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)($q['hora'] ?? '')) ? (string)$q['hora'] : null;
    $ordem = (float)q_global('SELECT COALESCE(MAX(ordem), 0) FROM sesmt_equip_fotos WHERE checklist_id = ?', [(int)$ckId])->fetchColumn() + 1;
    q_global('INSERT INTO sesmt_equip_fotos (obra_id, checklist_id, arquivo, item, legenda, hora, ordem, por, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [sesmt_obra_id(), (int)$ckId, $arq, mb_substr($item, 0, 40), null, $hora, $ordem, (string)$quem, sesmt_agora()]);
}

function seq_foto_obter($fotoId)
{
    $f = q_global('SELECT * FROM sesmt_equip_fotos WHERE id = ? AND obra_id = ?', [(int)$fotoId, sesmt_obra_id()])->fetch();
    return $f && seq_checklist_obter($f['checklist_id']) ? $f : null;
}
