<?php
// Suprimentos › Solicitação de material: rascunho editável → envio ao Redmine (vira tarefa) → lista das registradas.
// Tabela própria (sup_solicitacoes), criada na primeira abertura; os itens ficam em JSON (TAG, nome, peso, quantidade, origem).

const SOL_COD_PREFIXO = 'ROT-SOL-';
const SOL_MAX_ITENS = 2000;

function sol_driver()
{
    return bd()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'sqlite' : 'mysql';
}

function sol_garantir()
{
    static $feito = false;
    if ($feito) {
        return;
    }
    $feito = true;
    $driver = sol_driver();
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $longo = $driver === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS sup_solicitacoes (id $pk, obra_id INT NOT NULL, codigo VARCHAR(24) NULL, titulo VARCHAR(200) NULL,
        situacao VARCHAR(12) NOT NULL DEFAULT 'rascunho', prazo VARCHAR(10) NULL, local_entrega VARCHAR(200) NULL, obs TEXT NULL, itens $longo NULL,
        criado_por VARCHAR(120) NULL, criado_em VARCHAR(19) NULL, atualizado_por VARCHAR(120) NULL, atualizado_em VARCHAR(19) NULL,
        enviado_por VARCHAR(120) NULL, enviado_em VARCHAR(19) NULL, redmine_id INT NULL, redmine_url VARCHAR(300) NULL,
        redmine_projeto VARCHAR(200) NULL, redmine_situacao VARCHAR(120) NULL)$fim");
    if ($driver === 'sqlite') {
        bd()->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sup_sol_cod ON sup_solicitacoes (obra_id, codigo)');
    } else {
        try {
            bd()->exec('ALTER TABLE sup_solicitacoes ADD UNIQUE KEY idx_sup_sol_cod (obra_id, codigo)');
        } catch (Throwable $e) {
            // índice já existe
        }
    }
}

function sol_agora()
{
    return (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
}

/** Próximo código livre da obra no ano: ROT-SOL-202601, 202602… (passa de 99 sem perder a ordem). */
function sol_proximo_codigo($obraId, $ano)
{
    $pre = SOL_COD_PREFIXO . $ano;
    $max = 0;
    foreach (q_global('SELECT codigo FROM sup_solicitacoes WHERE obra_id = ? AND codigo LIKE ?', [(int)$obraId, $pre . '%'])->fetchAll() as $r) {
        $max = max($max, (int)substr((string)$r['codigo'], strlen($pre)));
    }
    return sprintf('%s%02d', $pre, $max + 1);
}

function sol_formatar(array $r)
{
    $itens = json_decode((string)($r['itens'] ?? ''), true);
    return [
        'id' => (int)$r['id'], 'codigo' => (string)$r['codigo'], 'titulo' => (string)($r['titulo'] ?? ''), 'situacao' => (string)$r['situacao'],
        'prazo' => (string)($r['prazo'] ?? ''), 'local_entrega' => (string)($r['local_entrega'] ?? ''), 'obs' => (string)($r['obs'] ?? ''),
        'itens' => is_array($itens) ? $itens : [],
        'criado_por' => (string)($r['criado_por'] ?? ''), 'criado_em' => (string)($r['criado_em'] ?? ''),
        'atualizado_por' => (string)($r['atualizado_por'] ?? ''), 'atualizado_em' => (string)($r['atualizado_em'] ?? ''),
        'enviado_por' => (string)($r['enviado_por'] ?? ''), 'enviado_em' => (string)($r['enviado_em'] ?? ''),
        'redmine_id' => (int)($r['redmine_id'] ?? 0), 'redmine_url' => (string)($r['redmine_url'] ?? ''),
        'redmine_projeto' => (string)($r['redmine_projeto'] ?? ''), 'redmine_situacao' => (string)($r['redmine_situacao'] ?? ''),
    ];
}

function sol_listar($obraId)
{
    $rs = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? ORDER BY id DESC', [(int)$obraId])->fetchAll();
    return array_map('sol_formatar', $rs);
}

function sol_obter($obraId, $id)
{
    $r = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?', [(int)$obraId, (int)$id])->fetch();
    return $r ?: null;
}

/** Texto limpo, sem quebras (quando $linhas é falso) e cortado no tamanho. */
function sol_texto($v, $max, $linhas = false)
{
    $t = is_scalar($v) ? (string)$v : '';
    $t = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $t) ?? '';
    if (!$linhas) {
        $t = preg_replace('/\s+/u', ' ', $t) ?? '';
    }
    $t = trim($t);
    return mb_substr($t, 0, $max);
}

function sol_num($v)
{
    if (is_int($v) || is_float($v)) {
        return (float)$v;
    }
    $t = trim((string)$v);
    if ($t === '') {
        return 0.0;
    }
    if (strpos($t, ',') !== false) {
        $t = str_replace(['.', ','], ['', '.'], $t);
    }
    return is_numeric($t) ? (float)$t : NAN;
}

/** Confere e limpa a lista de itens. Junta a mesma TAG (+ nome) numa linha só. */
function sol_itens_validos($lista)
{
    if (!is_array($lista)) {
        throw new InvalidArgumentException('Lista de itens inválida.');
    }
    if (count($lista) > SOL_MAX_ITENS) {
        throw new InvalidArgumentException('A solicitação passa de ' . SOL_MAX_ITENS . ' itens. Divida em mais de uma.');
    }
    $out = [];
    foreach (array_values($lista) as $n => $it) {
        if (!is_array($it)) {
            throw new InvalidArgumentException('Item ' . ($n + 1) . ' inválido.');
        }
        $tag = mb_strtoupper(sol_texto($it['tag'] ?? '', 60));
        $nome = sol_texto($it['nome'] ?? '', 200);
        if ($tag === '' && $nome === '') {
            throw new InvalidArgumentException('Item ' . ($n + 1) . ': informe a TAG ou o nome.');
        }
        $qtd = sol_num($it['qtd'] ?? 0);
        if (!is_finite($qtd) || $qtd <= 0) {
            throw new InvalidArgumentException('Item ' . ($n + 1) . ' (' . ($tag ?: $nome) . '): a quantidade precisa ser maior que zero.');
        }
        if ($qtd > 10000000) {
            throw new InvalidArgumentException('Item ' . ($n + 1) . ' (' . ($tag ?: $nome) . '): quantidade alta demais.');
        }
        $peso = sol_num($it['peso_unit'] ?? 0);
        if (!is_finite($peso) || $peso < 0 || $peso > 1000000) {
            throw new InvalidArgumentException('Item ' . ($n + 1) . ' (' . ($tag ?: $nome) . '): peso unitário inválido.');
        }
        $origem = in_array($it['origem'] ?? '', ['cadastro', 'ifc', 'mapeamento', 'manual'], true) ? $it['origem'] : 'manual';
        $chave = $tag . '|' . mb_strtoupper($nome);
        $linha = [
            'tag' => $tag, 'nome' => $nome, 'un' => sol_texto($it['un'] ?? 'un', 12) ?: 'un',
            'peso_unit' => round($peso, 3), 'qtd' => round($qtd, 3), 'origem' => $origem,
            'local' => sol_texto($it['local'] ?? '', 120), 'obs' => sol_texto($it['obs'] ?? '', 300),
            'area' => sol_texto($it['area'] ?? '', 200),
        ];
        if (isset($out[$chave])) {   // mesma TAG duas vezes: soma
            $out[$chave]['qtd'] = round($out[$chave]['qtd'] + $linha['qtd'], 3);
            if ($linha['area'] !== '' && strpos($out[$chave]['area'], $linha['area']) === false) {
                $out[$chave]['area'] = mb_substr(trim($out[$chave]['area'] . ' · ' . $linha['area'], ' ·'), 0, 200);
            }
            continue;
        }
        $out[$chave] = $linha;
    }
    return array_values($out);
}

/** Grava o rascunho (cria com código novo quando não tem id). Devolve a solicitação. */
function sol_salvar($obraId, array $u, array $d)
{
    $id = (int)($d['id'] ?? 0);
    $titulo = sol_texto($d['titulo'] ?? '', 200);
    $prazo = (string)($d['prazo'] ?? '');
    if ($prazo !== '' && !data_valida($prazo)) {
        throw new InvalidArgumentException('Data "necessário na obra até" inválida.');
    }
    $itens = sol_itens_validos($d['itens'] ?? []);
    $local = sol_texto($d['local_entrega'] ?? '', 200);
    $obs = sol_texto($d['obs'] ?? '', 4000, true);
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    $agora = sol_agora();
    $json = json_encode($itens, JSON_UNESCAPED_UNICODE);
    if ($id) {
        $r = sol_obter($obraId, $id);
        if (!$r) {
            throw new RuntimeException('Solicitação não encontrada.', 404);
        }
        if ($r['situacao'] !== 'rascunho') {
            throw new RuntimeException('A solicitação ' . $r['codigo'] . ' já foi enviada ao Redmine e não pode mais ser alterada.', 409);
        }
        q_global("UPDATE sup_solicitacoes SET titulo = ?, prazo = ?, local_entrega = ?, obs = ?, itens = ?, atualizado_por = ?, atualizado_em = ?
            WHERE id = ? AND obra_id = ? AND situacao = 'rascunho'", [$titulo, $prazo ?: null, $local, $obs, $json, $quem, $agora, $id, (int)$obraId]);
        return sol_formatar(sol_obter($obraId, $id));
    }
    $ano = substr($agora, 0, 4);
    for ($t = 0; $t < 5; $t++) {
        $codigo = sol_proximo_codigo($obraId, $ano);
        try {
            q_global("INSERT INTO sup_solicitacoes (obra_id, codigo, titulo, situacao, prazo, local_entrega, obs, itens, criado_por, criado_em, atualizado_por, atualizado_em)
                VALUES (?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?)", [(int)$obraId, $codigo, $titulo, $prazo ?: null, $local, $obs, $json, $quem, $agora, $quem, $agora]);
            $novo = (int)bd()->lastInsertId();
            return sol_formatar(sol_obter($obraId, $novo));
        } catch (PDOException $e) {
            // código tomado por outra gravação ao mesmo tempo: tenta o próximo
        }
    }
    throw new RuntimeException('Não foi possível gerar o código da solicitação. Tente de novo.');
}

function sol_excluir($obraId, $id)
{
    $r = sol_obter($obraId, $id);
    if (!$r) {
        throw new RuntimeException('Solicitação não encontrada.', 404);
    }
    if ($r['situacao'] !== 'rascunho') {
        throw new RuntimeException('Solicitação enviada ao Redmine não é excluída (fica registrada).', 409);
    }
    q_global("DELETE FROM sup_solicitacoes WHERE id = ? AND obra_id = ? AND situacao = 'rascunho'", [(int)$id, (int)$obraId]);
}

function sol_fmt_num($v, $casas)
{
    return number_format((float)$v, $casas, ',', '.');
}

/** Descrição da tarefa no Redmine (lista numerada: lê bem em Textile e em Markdown). */
function sol_descricao(array $s, array $obra)
{
    $pesoTot = 0;
    foreach ($s['itens'] as $it) {
        $pesoTot += $it['peso_unit'] * $it['qtd'];
    }
    $data = static function ($iso) {
        return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string)$iso, $m) ? "$m[3]/$m[2]/$m[1]" : (string)$iso;
    };
    $l = [];
    $l[] = 'Solicitação de material ' . $s['codigo'] . ' — ' . ($obra['nome'] ?? 'Obra');
    $l[] = 'Registrada no sistema Gestão de Obras por ' . $s['criado_por'] . ' em ' . $data($s['criado_em']) . ' ' . substr($s['criado_em'], 11, 5) . '.';
    if ($s['prazo']) {
        $l[] = 'Necessário na obra até: ' . $data($s['prazo']);
    }
    if ($s['local_entrega']) {
        $l[] = 'Local de entrega: ' . $s['local_entrega'];
    }
    $l[] = '';
    $l[] = 'Itens (' . count($s['itens']) . ') — peso total estimado ' . sol_fmt_num($pesoTot, 1) . ' kg:';
    $l[] = '';
    foreach ($s['itens'] as $n => $it) {
        $q = sol_fmt_num($it['qtd'], floor($it['qtd']) == $it['qtd'] ? 0 : 2);
        $linha = ($n + 1) . '. TAG ' . ($it['tag'] ?: '(sem TAG)') . ' — ' . ($it['nome'] ?: '—') . ' — ' . $q . ' ' . $it['un'];
        if ($it['peso_unit'] > 0) {
            $linha .= ' — ' . sol_fmt_num($it['peso_unit'], 2) . ' kg/' . $it['un'] . ' = ' . sol_fmt_num($it['peso_unit'] * $it['qtd'], 1) . ' kg';
        }
        if ($it['area']) {
            $linha .= ' — área: ' . $it['area'];
        }
        if ($it['obs']) {
            $linha .= ' — ' . $it['obs'];
        }
        $l[] = $linha;
    }
    if ($s['obs']) {
        $l[] = '';
        $l[] = 'Observações: ' . $s['obs'];
    }
    return mb_substr(implode("\n", $l), 0, 60000);
}

// ---------------------------------------------------------------- conexão com o Redmine (mesma conta configurada em Tarefas › Redmine)

function sol_redmine_base()
{
    $teste = getenv('GESTAO_REDMINE_BASE_TESTE');   // só nos testes locais (servidor Redmine falso)
    return $teste ? rtrim($teste, '/') : 'https://redmine.rotula.com.br';
}

function sol_redmine_config()
{
    $publica = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
    $arquivo = $publica ? dirname($publica) . '/rdo_redmine.private.ini' : '';
    $ini = $arquivo !== '' && is_readable($arquivo) ? @parse_ini_file($arquivo, false, INI_SCANNER_RAW) : [];
    $opcao = static function ($nome) use ($ini) {
        return trim((string)($ini[$nome] ?? getenv($nome)));
    };
    return ['chave' => $opcao('RDO_REDMINE_API_KEY'), 'usuario_id' => (int)$opcao('RDO_REDMINE_USUARIO_ID'), 'login' => $opcao('RDO_REDMINE_USUARIO_LOGIN')];
}

/** Só a conta do sistema ligada ao Redmine envia (a tarefa sai em nome dela). */
function sol_redmine_vinculado(array $u)
{
    $c = sol_redmine_config();
    if ($c['chave'] === '' || !preg_match('/^[a-zA-Z0-9]+$/D', $c['chave']) || !function_exists('curl_init')) {
        return false;
    }
    return $c['usuario_id'] > 0 ? $c['usuario_id'] === (int)$u['id']
        : ($c['login'] !== '' && strcasecmp($c['login'], (string)($u['login'] ?? '')) === 0);
}

function sol_redmine($rota, $metodo = 'GET', $corpo = null)
{
    $c = sol_redmine_config();
    $curl = curl_init(sol_redmine_base() . $rota);
    curl_setopt_array($curl, [
        CURLOPT_CUSTOMREQUEST => $metodo,
        CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $c['chave'], 'Accept: application/json', 'Content-Type: application/json'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 20,
    ]);
    if ($corpo !== null) {
        curl_setopt($curl, CURLOPT_POSTFIELDS, json_encode($corpo, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE));
    }
    $resp = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    $dados = json_decode((string)$resp, true);
    if ($status >= 200 && $status < 300 && is_array($dados)) {
        return $dados;
    }
    if ($status === 422) {
        $erros = [];
        foreach ((array)($dados['errors'] ?? []) as $e) {
            if (is_string($e)) {
                $erros[] = mb_substr(strip_tags(str_replace($c['chave'], '[oculto]', $e)), 0, 300);
            }
        }
        throw new RuntimeException('O Redmine recusou: ' . ($erros ? implode(' · ', array_slice($erros, 0, 8)) : 'confira os campos exigidos pelo projeto.'), 422);
    }
    if ($status === 401) {
        throw new RuntimeException('O Redmine não aceitou a credencial configurada.', 502);
    }
    if ($status === 403) {
        throw new RuntimeException('A conta conectada ao Redmine não tem permissão para criar tarefa neste projeto.', 403);
    }
    if ($status === 404) {
        throw new RuntimeException('Projeto não encontrado no Redmine para a conta conectada.', 404);
    }
    throw new RuntimeException('Não foi possível falar com o Redmine' . ($status ? " (código $status)" : ' (sem resposta)') . '. A solicitação continua como rascunho.', 502);
}

/**
 * Envia a solicitação: cria a tarefa no Redmine e trava o rascunho.
 * A linha fica "enviando" durante a chamada (dois cliques ao mesmo tempo não criam duas tarefas); falhou = volta a rascunho.
 */
function sol_enviar($obraId, array $u, array $d)
{
    $id = (int)($d['id'] ?? 0);
    $r = sol_obter($obraId, $id);
    if (!$r) {
        throw new RuntimeException('Solicitação não encontrada.', 404);
    }
    if ($r['situacao'] !== 'rascunho') {
        throw new RuntimeException('A solicitação ' . $r['codigo'] . ' já foi enviada' . ($r['redmine_id'] ? ' (tarefa #' . $r['redmine_id'] . ')' : '') . '.', 409);
    }
    $s = sol_formatar($r);
    if (!$s['itens']) {
        throw new InvalidArgumentException('Inclua ao menos um item antes de enviar.');
    }
    if ($s['titulo'] === '') {
        throw new InvalidArgumentException('Dê um título à solicitação antes de enviar.');
    }
    $projeto = filter_var($d['projeto_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!$projeto) {
        throw new InvalidArgumentException('Escolha o projeto do Redmine.');
    }
    $issue = ['project_id' => $projeto, 'subject' => mb_substr($s['codigo'] . ' · Solicitação de material · ' . $s['titulo'], 0, 255),
        'description' => sol_descricao($s, obra_atual() ?: [])];
    foreach (['tipo_id' => 'tracker_id', 'prioridade_id' => 'priority_id', 'responsavel_id' => 'assigned_to_id'] as $campo => $destino) {
        if (isset($d[$campo]) && $d[$campo] !== '' && $d[$campo] !== null) {
            $v = filter_var($d[$campo], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if (!$v) {
                throw new InvalidArgumentException('Valor inválido em ' . str_replace('_id', '', $campo) . '.');
            }
            $issue[$destino] = $v;
        }
    }
    if ($s['prazo']) {
        $issue['due_date'] = $s['prazo'];
        $issue['start_date'] = min($s['prazo'], substr(sol_agora(), 0, 10));
    }
    $reservou = q_global("UPDATE sup_solicitacoes SET situacao = 'enviando' WHERE id = ? AND obra_id = ? AND situacao = 'rascunho'", [$id, (int)$obraId])->rowCount();
    if (!$reservou) {
        throw new RuntimeException('Esta solicitação está sendo enviada por outra pessoa agora.', 409);
    }
    try {
        $t = sol_redmine('/issues.json', 'POST', ['issue' => $issue])['issue'] ?? null;
        if (!is_array($t) || empty($t['id'])) {
            throw new RuntimeException('O Redmine não confirmou a criação da tarefa. A solicitação continua como rascunho.', 502);
        }
    } catch (Throwable $e) {
        q_global("UPDATE sup_solicitacoes SET situacao = 'rascunho' WHERE id = ? AND obra_id = ? AND situacao = 'enviando'", [$id, (int)$obraId]);
        throw $e;
    }
    $tid = (int)$t['id'];
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    q_global("UPDATE sup_solicitacoes SET situacao = 'enviada', enviado_por = ?, enviado_em = ?, redmine_id = ?, redmine_url = ?, redmine_projeto = ?, redmine_situacao = ?
        WHERE id = ? AND obra_id = ?", [$quem, sol_agora(), $tid, sol_redmine_base() . '/issues/' . $tid,
        mb_substr((string)($t['project']['name'] ?? ''), 0, 200), mb_substr((string)($t['status']['name'] ?? ''), 0, 120), $id, (int)$obraId]);
    return sol_formatar(sol_obter($obraId, $id));
}
