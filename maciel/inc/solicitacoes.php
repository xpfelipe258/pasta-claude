<?php
require_once __DIR__ . '/redmine_conta.php';
// Suprimentos › Solicitação: rascunho editável → criada com PDF registrado → enviada ao Redmine.
// Tabela própria (sup_solicitacoes), criada na primeira abertura; os itens ficam em JSON (TAG, nome, peso, quantidade, origem).

const SOL_COD_PREFIXO = 'ROT-SOL-';
const SOL_MAX_ITENS = 2000;
require_once __DIR__ . '/redmine_envio.php';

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
    sol_catalogo_garantir();
    $driver = sol_driver();
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $longo = $driver === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS sup_solicitacoes (id $pk, obra_id INT NOT NULL, codigo VARCHAR(24) NULL, titulo VARCHAR(200) NULL,
        situacao VARCHAR(12) NOT NULL DEFAULT 'rascunho', prazo VARCHAR(10) NULL, local_entrega VARCHAR(200) NULL, obs TEXT NULL, itens $longo NULL,
        criado_por VARCHAR(120) NULL, criado_em VARCHAR(19) NULL, atualizado_por VARCHAR(120) NULL, atualizado_em VARCHAR(19) NULL,
        enviado_por VARCHAR(120) NULL, enviado_em VARCHAR(19) NULL, redmine_id INT NULL, redmine_url VARCHAR(300) NULL,
        redmine_projeto VARCHAR(200) NULL, redmine_situacao VARCHAR(120) NULL)$fim");
    // Migração aditiva: solicitações existentes continuam sendo de materiais.
    $colunas = $driver === 'sqlite' ? bd()->query('PRAGMA table_info(sup_solicitacoes)')->fetchAll() : bd()->query('SHOW COLUMNS FROM sup_solicitacoes')->fetchAll();
    $nomes = array_column($colunas, $driver === 'sqlite' ? 'name' : 'Field');
    foreach (['tipo' => "VARCHAR(12) NOT NULL DEFAULT 'materiais'", 'regras_fixadores' => $longo . ' NULL', 'mapas' => $longo . ' NULL', 'redmine_envio' => $longo . ' NULL', 'cancelamento' => $longo . ' NULL', 'finalizada_por' => 'VARCHAR(120) NULL', 'revisao' => 'INT NOT NULL DEFAULT 0', 'reenvio_pendente' => $longo . ' NULL'] as $nome => $def) {
        if (in_array($nome, $nomes, true)) continue;
        try { bd()->exec('ALTER TABLE sup_solicitacoes ADD COLUMN ' . $nome . ' ' . $def); }
        catch (PDOException $e) {
            $agora = $driver === 'sqlite' ? bd()->query('PRAGMA table_info(sup_solicitacoes)')->fetchAll() : bd()->query('SHOW COLUMNS FROM sup_solicitacoes')->fetchAll();
            if (!in_array($nome, array_column($agora, $driver === 'sqlite' ? 'name' : 'Field'), true)) throw $e;
        }
    }
    $pdfLongo = $driver === 'sqlite' ? 'TEXT' : 'LONGTEXT';
    bd()->exec("CREATE TABLE IF NOT EXISTS sup_solicitacao_pdfs (solicitacao_id INT PRIMARY KEY, obra_id INT NOT NULL,
        versao VARCHAR(64) NOT NULL, conteudo $pdfLongo NOT NULL, gerado_em VARCHAR(19) NOT NULL)$fim");
    bd()->exec("CREATE TABLE IF NOT EXISTS sup_solicitacao_versoes (solicitacao_id INT NOT NULL, obra_id INT NOT NULL, revisao INT NOT NULL, dados $longo NOT NULL, pdf $pdfLongo NULL, enviado_em VARCHAR(19) NOT NULL, PRIMARY KEY (solicitacao_id, revisao))$fim");
    $colsPdf = $driver === "sqlite" ? bd()->query("PRAGMA table_info(sup_solicitacao_pdfs)")->fetchAll() : bd()->query("SHOW COLUMNS FROM sup_solicitacao_pdfs")->fetchAll();
    if (!in_array("rv", array_column($colsPdf, $driver === "sqlite" ? "name" : "Field"), true)) {
        try { bd()->exec("ALTER TABLE sup_solicitacao_pdfs ADD COLUMN rv INT NULL"); }
        catch (PDOException $e) {
            $colsPdf = $driver === "sqlite" ? bd()->query("PRAGMA table_info(sup_solicitacao_pdfs)")->fetchAll() : bd()->query("SHOW COLUMNS FROM sup_solicitacao_pdfs")->fetchAll();
            if (!in_array("rv",array_column($colsPdf,$driver === "sqlite" ? "name" : "Field"),true)) throw $e;
        }
    }
    // Situação FINALIZADA (interna 'criada') só vale para quem apertou "Finalizar solicitação" (finalizada_em).
    // Migração única: o antigo "Criar solicitação" (antes de 04/12/2026 08:26, quando o botão passou a se chamar Finalizar)
    // não finalizava o pedido para o usuário; essas solicitações voltam a CRIADA. O PDF já registrado continua no olho.
    if (!in_array('finalizada_em', $nomes, true)) {
        try { bd()->exec('ALTER TABLE sup_solicitacoes ADD COLUMN finalizada_em VARCHAR(19) NULL'); $nova = true; }
        catch (PDOException $e) { $nova = false; }
        if ($nova) {
            $corte = '2026-12-04 08:26:00';
            foreach (q_global("SELECT s.id, p.gerado_em FROM sup_solicitacoes s LEFT JOIN sup_solicitacao_pdfs p ON p.solicitacao_id = s.id AND p.obra_id = s.obra_id WHERE s.situacao = 'criada'")->fetchAll() as $r) {
                $g = (string)($r['gerado_em'] ?? '');
                if ($g === '' || $g < $corte) {
                    q_global("UPDATE sup_solicitacoes SET situacao = 'rascunho' WHERE id = ? AND situacao = 'criada'", [(int)$r['id']]);
                } else {
                    q_global('UPDATE sup_solicitacoes SET finalizada_em = ? WHERE id = ?', [$g, (int)$r['id']]);
                }
            }
        }
    }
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


/** Catálogo próprio da obra: modelos reutilizáveis de itens avulsos, sem movimentar estoque. */
function sol_catalogo_garantir()
{
    $pk = sol_driver() === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $fim = sol_driver() === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    bd()->exec("CREATE TABLE IF NOT EXISTS sup_itens_solicitar (id $pk, obra_id INT NOT NULL, chave VARCHAR(64) NOT NULL,
        tag VARCHAR(60) NULL, nome VARCHAR(200) NOT NULL, un VARCHAR(12) NOT NULL, tipo VARCHAR(12) NOT NULL DEFAULT 'materiais',
        peso_unit DECIMAL(18,3) NOT NULL DEFAULT 0, local VARCHAR(120) NULL,
        criado_por VARCHAR(120) NULL, criado_em VARCHAR(19) NULL, atualizado_por VARCHAR(120) NULL, atualizado_em VARCHAR(19) NULL,
        UNIQUE (obra_id, chave))$fim");
}
function sol_unidade($valor)
{
    $u = rtrim(mb_strtolower(sol_texto($valor, 40)), '.');
    $aliases = [''=>'un','pc'=>'un','pcs'=>'un','pç'=>'un','pçs'=>'un','peça'=>'un','peças'=>'un','peca'=>'un','pecas'=>'un','und'=>'un','unid'=>'un','unidade'=>'un','unidades'=>'un','un'=>'un',
        'l'=>'L','lt'=>'L','lts'=>'L','litro'=>'L','litros'=>'L',
        'kg'=>'kg','kgs'=>'kg','quilo'=>'kg','quilos'=>'kg','quilograma'=>'kg','quilogramas'=>'kg',
        'pct'=>'pct','pcte'=>'pct','pacote'=>'pct','pacotes'=>'pct',
        'cx'=>'cx','caixa'=>'cx','caixas'=>'cx','par'=>'par','pares'=>'par',
        'm2'=>'m²','m²'=>'m²','m3'=>'m³','m³'=>'m³','metro'=>'m','metros'=>'m',
        't'=>'t','ton'=>'t','tonelada'=>'t','toneladas'=>'t','g'=>'g','grama'=>'g','gramas'=>'g'];
    $u = $aliases[$u] ?? $u;
    if (mb_strlen($u) > 12 || !preg_match('/^[\p{L}\p{N}²³\/._ -]+$/u', $u)) {
        throw new InvalidArgumentException('Unidade inválida. Informe até 12 caracteres, como L, kg, un ou pct.');
    }
    return $u;
}
function sol_catalogo_chave($nome, $un, $tipo)
{
    $n = strtr(mb_strtoupper($nome), ['Á'=>'A','À'=>'A','Â'=>'A','Ã'=>'A','É'=>'E','Ê'=>'E','Í'=>'I','Ó'=>'O','Ô'=>'O','Õ'=>'O','Ú'=>'U','Ü'=>'U','Ç'=>'C']);
    return hash('sha256', $tipo . '|' . $n . '|' . $un);
}
function sol_catalogo_formatar(array $r)
{
    return ['id'=>(int)$r['id'],'tag'=>(string)$r['tag'],'nome'=>(string)$r['nome'],'un'=>(string)$r['un'],
        'peso_unit'=>(float)$r['peso_unit'],'local'=>(string)($r['local']??''),'tipo'=>(string)$r['tipo']];
}

function sol_materiais_cadastrados($obraId)
{
    return q_global('SELECT codigo, material, unidade, tipo_material, local, etapa, saldo_inicial FROM materiais WHERE obra_id = ? ORDER BY codigo', [(int)$obraId])->fetchAll();
}

function sol_catalogo_listar($obraId)
{
    return array_map('sol_catalogo_formatar', q_global('SELECT * FROM sup_itens_solicitar WHERE obra_id = ? ORDER BY nome, un, id', [(int)$obraId])->fetchAll());
}
function sol_catalogo_salvar($obraId, array $u, array $d)
{
    $nome = sol_texto($d['nome']??'', 200);
    if ($nome === '' || mb_strtoupper($nome) === 'ITEM AVULSO') throw new InvalidArgumentException('Informe o nome do item de canteiro.');
    $un = sol_unidade($d['un']??'un');
    $tipo = ($d['tipo']??'materiais') === 'fixadores' ? 'fixadores' : 'materiais';
    $peso = sol_num($d['peso_unit']??0);
    if (!is_finite($peso)||$peso<0||$peso>1000000) throw new InvalidArgumentException('Peso unitário inválido.');
    $local = sol_texto($d['local']??'',120);
    $id = (int)($d['id']??0);
    $chave = sol_catalogo_chave($nome,$un,$tipo);
    $quem = (string)($u['nome']??$u['login']??''); $agora = sol_agora();
    $existente = q_global('SELECT * FROM sup_itens_solicitar WHERE obra_id = ? AND chave = ?', [(int)$obraId,$chave])->fetch();
    if ($existente && (int)$existente['id'] !== $id) {
        if ($id) throw new RuntimeException('Já existe um item com este nome e unidade. Use o item cadastrado.',409);
        return sol_catalogo_formatar($existente);
    }
    if ($id) {
        $r = q_global('SELECT * FROM sup_itens_solicitar WHERE obra_id = ? AND id = ?', [(int)$obraId,$id])->fetch();
        if (!$r) throw new RuntimeException('Item de canteiro não encontrado nesta obra.',404);
        try {
            q_global('UPDATE sup_itens_solicitar SET chave = ?, nome = ?, un = ?, tipo = ?, peso_unit = ?, local = ?, atualizado_por = ?, atualizado_em = ? WHERE obra_id = ? AND id = ?',
                [$chave,$nome,$un,$tipo,round($peso,3),$local,$quem,$agora,(int)$obraId,$id]);
        } catch (PDOException $e) {
            $dup = q_global('SELECT id FROM sup_itens_solicitar WHERE obra_id = ? AND chave = ?', [(int)$obraId,$chave])->fetch();
            if ($dup) throw new RuntimeException('Já existe um item com este nome e unidade.',409);
            throw $e;
        }
    } else {
        bd()->beginTransaction();
        try {
            q_global('INSERT INTO sup_itens_solicitar (obra_id,chave,tag,nome,un,tipo,peso_unit,local,criado_por,criado_em,atualizado_por,atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                [(int)$obraId,$chave,'',$nome,$un,$tipo,round($peso,3),$local,$quem,$agora,$quem,$agora]);
            $id = (int)bd()->lastInsertId();
            q_global('UPDATE sup_itens_solicitar SET tag = ? WHERE obra_id = ? AND id = ?', ['AVU-'.str_pad((string)$id,4,'0',STR_PAD_LEFT),(int)$obraId,$id]);
            bd()->commit();
        } catch (PDOException $e) {
            if (bd()->inTransaction()) bd()->rollBack();
            $dup = q_global('SELECT * FROM sup_itens_solicitar WHERE obra_id = ? AND chave = ?', [(int)$obraId,$chave])->fetch();
            if ($dup) return sol_catalogo_formatar($dup);
            throw $e;
        } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
    }
    return sol_catalogo_formatar(q_global('SELECT * FROM sup_itens_solicitar WHERE obra_id = ? AND id = ?', [(int)$obraId,$id])->fetch());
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
    $itensEnviados = null;
    if (!empty($r['redmine_id']) && in_array($r['situacao'], ['rascunho','criada','enviando'], true)) {
        $v = q_global('SELECT dados FROM sup_solicitacao_versoes WHERE solicitacao_id=? AND obra_id=? ORDER BY revisao DESC LIMIT 1', [(int)$r['id'],(int)$r['obra_id']])->fetch();
        $enviado = $v ? json_decode($v['dados'], true) : null;
        $itensEnviados = is_array($enviado['itens'] ?? null) ? $enviado['itens'] : json_decode((string)($enviado['itens'] ?? ''), true);
    }
    return [
        'itens_enviados' => $itensEnviados,
        'pdf_disponivel' => !empty($r['pdf_versao']) && hash_equals(sol_documento_hash($r), (string)$r['pdf_versao']),
        'id' => (int)$r['id'], 'codigo' => (string)$r['codigo'], 'titulo' => (string)($r['titulo'] ?? ''), 'situacao' => (string)$r['situacao'],
        'prazo' => (string)($r['prazo'] ?? ''), 'local_entrega' => (string)($r['local_entrega'] ?? ''), 'obs' => (string)($r['obs'] ?? ''),
        'itens' => is_array($itens) ? $itens : [],
        'tipo' => ($r['tipo'] ?? 'materiais') === 'fixadores' ? 'fixadores' : 'materiais',
        'fixadores' => json_decode((string)($r['regras_fixadores'] ?? ''), true) ?: null,
        'mapas' => array_map(static function ($m) {   // a tela recebe só o resumo e a miniatura; as imagens grandes vão no documento (PDF)
            $m['pecas'] = count(is_array($m['guids'] ?? null) ? $m['guids'] : []);
            unset($m['img3d'], $m['imgTopo'], $m['guids']);
            return $m;
        }, sol_mapas_ler($r)),
        'criado_por' => (string)($r['criado_por'] ?? ''), 'criado_em' => (string)($r['criado_em'] ?? ''),
        'atualizado_por' => (string)($r['atualizado_por'] ?? ''), 'atualizado_em' => (string)($r['atualizado_em'] ?? ''),
        'enviado_por' => (string)($r['enviado_por'] ?? ''), 'enviado_em' => (string)($r['enviado_em'] ?? ''),
        'pdf_rv' => isset($r['pdf_rv']) ? max(0,(int)$r['pdf_rv']) : null,
        'pdf_revisao_rotulo' => sol_rv_rotulo(sol_rv_documento($r)),
        'revisao' => max((int)($r['revisao'] ?? 0), empty($r['redmine_id']) ? 0 : 1),
        'reenvio_pendente' => !empty($r['reenvio_pendente']),
        'redmine_id' => (int)($r['redmine_id'] ?? 0), 'redmine_url' => (string)($r['redmine_url'] ?? ''),
        'redmine_projeto' => (string)($r['redmine_projeto'] ?? ''), 'redmine_situacao' => (string)($r['redmine_situacao'] ?? ''),
        'cancelamento' => json_decode((string)($r['cancelamento'] ?? ''), true) ?: null,
        'finalizada_em' => (string)($r['finalizada_em'] ?? ''),
        'finalizada_por' => (string)($r['finalizada_por'] ?? ''),
    ];
}

function sol_listar($obraId)
{
    $rs = q_global('SELECT s.*, p.versao AS pdf_versao, p.rv AS pdf_rv FROM sup_solicitacoes s LEFT JOIN sup_solicitacao_pdfs p ON p.solicitacao_id = s.id AND p.obra_id = s.obra_id WHERE s.obra_id = ? ORDER BY s.id DESC', [(int)$obraId])->fetchAll();
    return array_map('sol_formatar', $rs);
}

/** Solicitações ENVIADAS ao Redmine num dia (RDO da gestão): só o resumo, sem o PDF nem os itens. */
function sol_enviadas_dia($obraId, $dia)
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$dia)) {
        throw new InvalidArgumentException('Dia inválido.');
    }
    $rs = q_global("SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND situacao IN ('enviada', 'cancelando', 'cancelada') AND enviado_em LIKE ? ORDER BY enviado_em, id", [(int)$obraId, $dia . '%'])->fetchAll();
    $por=[];
    foreach(q_global("SELECT dados FROM sup_solicitacao_versoes WHERE obra_id=? AND enviado_em LIKE ? ORDER BY revisao",[(int)$obraId,$dia."%"])->fetchAll() as $h){$v=json_decode($h["dados"],true);if(is_array($v))$por[(int)$v["id"]]=$v;}
    foreach($rs as $v) if (!isset($por[(int)$v["id"]]) || in_array($v["situacao"],["cancelada","cancelando"],true)) $por[(int)$v["id"]]=$v;
    $rs=array_values($por);
    return array_map(static function ($r) {
        $f = sol_formatar($r + ['pdf_versao' => '']);
        $qtd = 0.0; $kg = 0.0;
        foreach ($f['itens'] as $it) {
            $q = (float)($it['qtd'] ?? 0); $qtd += $q; $kg += $q * (float)($it['peso_unit'] ?? 0);
        }
        return ['codigo' => $f['codigo'], 'titulo' => $f['titulo'], 'tipo' => $f['tipo'], 'prazo' => $f['prazo'], 'itens' => count($f['itens']),
            'qtd' => round($qtd, 3), 'peso' => round($kg, 2), 'enviado_por' => $f['enviado_por'], 'enviado_em' => $f['enviado_em'],
            'redmine_id' => $f['redmine_id'], 'redmine_url' => $f['redmine_url'], 'redmine_projeto' => $f['redmine_projeto'], 'redmine_situacao' => $f['redmine_situacao'],
            'situacao' => $f['situacao'], 'cancelado_em' => (string)($f['cancelamento']['em'] ?? '')];
    }, $rs);
}

function sol_obter($obraId, $id)
{
    $r = q_global('SELECT s.*, p.versao AS pdf_versao, p.rv AS pdf_rv FROM sup_solicitacoes s LEFT JOIN sup_solicitacao_pdfs p ON p.solicitacao_id = s.id AND p.obra_id = s.obra_id WHERE s.obra_id = ? AND s.id = ?', [(int)$obraId, (int)$id])->fetch();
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
        $un = sol_unidade($it['un'] ?? 'un');
        $chave = $tag . '|' . mb_strtoupper($nome) . '|' . $un;
        $linha = [
            'tag' => $tag, 'nome' => $nome, 'un' => $un,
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

/** Conteúdo editável normalizado: abrir/fechar ou reenviar o mesmo conteúdo não inicia revisão. */
function sol_conteudo_editavel(array $r)
{
    $itens = $r['itens'] ?? [];
    if (!is_array($itens)) $itens = json_decode((string)$itens, true) ?: [];
    return [
        'titulo' => sol_texto($r['titulo'] ?? '', 200),
        'prazo' => (string)($r['prazo'] ?? ''),
        'local_entrega' => sol_texto($r['local_entrega'] ?? '', 200),
        'obs' => sol_texto($r['obs'] ?? '', 4000, true),
        'tipo' => (string)($r['tipo'] ?? 'materiais'),
        'itens' => sol_itens_validos($itens),
    ];
}

/** Só uma mudança real inicia a edição e invalida o PDF; código e histórico são preservados. */
function sol_salvar($obraId, array $u, array $d)
{
    $id = (int)($d['id'] ?? 0);
    $anterior = $id ? sol_obter($obraId, $id) : null;
    if ($id && !$anterior) throw new RuntimeException('Solicitação não encontrada.', 404);
    $tipo = (string)($d['tipo'] ?? $anterior['tipo'] ?? 'materiais');
    if (!in_array($tipo, ['materiais', 'fixadores'], true)) throw new InvalidArgumentException('Tipo de solicitação inválido.');
    if ($anterior && $tipo !== ($anterior['tipo'] ?? 'materiais')) throw new RuntimeException('Crie outra solicitação para mudar o tipo.', 409);
    $titulo = sol_texto($d['titulo'] ?? '', 200);
    $prazo = (string)($d['prazo'] ?? '');
    if ($prazo !== '' && !data_valida($prazo)) {
        throw new InvalidArgumentException('Data "necessário na obra até" inválida.');
    }
    $itens = sol_itens_validos($d['itens'] ?? []);
    $fixJson = null;
    if ($tipo === 'fixadores') {
        // Pedido manual, no mesmo fluxo dos materiais. Não calcula kits nem altera o estoque.
        foreach ($itens as $it) {
            if ($it['qtd'] != floor($it['qtd'])) throw new InvalidArgumentException('A quantidade de fixadores precisa ser inteira.');
        }
    }
    $local = sol_texto($d['local_entrega'] ?? '', 200);
    $obs = sol_texto($d['obs'] ?? '', 4000, true);
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    $agora = sol_agora();
    $json = json_encode($itens, JSON_UNESCAPED_UNICODE);
    if ($id) {
        bd()->beginTransaction();
        try {
            $r = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?' . (sol_driver() === 'mysql' ? ' FOR UPDATE' : ''), [(int)$obraId, $id])->fetch();
            if (!$r) { throw new RuntimeException('Solicitação não encontrada.', 404); }
            if (!in_array($r['situacao'], ['rascunho', 'criada', 'enviada'], true)) {
                throw new RuntimeException('A solicitação está em envio ou cancelada e não pode ser alterada.', 409);
            }
            $conteudo = ['titulo'=>$titulo, 'prazo'=>$prazo, 'local_entrega'=>$local, 'obs'=>$obs, 'tipo'=>$tipo, 'itens'=>$itens];
            if (sol_conteudo_editavel($r) == sol_conteudo_editavel($conteudo)) {
                bd()->commit();
                return sol_formatar(sol_obter($obraId, $id));
            }
            if ($r['situacao'] === 'enviada') {
                if (empty($r['redmine_id'])) throw new RuntimeException('Esta solicitação não tem a tarefa original registrada. Confira o vínculo antes de editar.', 409);
                sol_arquivar_envio($r);
            }
            // Só a primeira alteração real de uma enviada inicia a revisão.
            q_global("UPDATE sup_solicitacoes SET situacao = 'rascunho', finalizada_em = NULL, finalizada_por = NULL, titulo = ?, prazo = ?, local_entrega = ?, obs = ?, itens = ?, atualizado_por = ?, atualizado_em = ?, tipo = ?, regras_fixadores = ?
                WHERE id = ? AND obra_id = ?", [$titulo, $prazo ?: null, $local, $obs, $json, $quem, $agora, $tipo, $fixJson, $id, (int)$obraId]);
            q_global('DELETE FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [$id, (int)$obraId]);
            bd()->commit();
        } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
        return sol_formatar(sol_obter($obraId, $id));
    }
    $ano = substr($agora, 0, 4);
    for ($t = 0; $t < 5; $t++) {
        $codigo = sol_proximo_codigo($obraId, $ano);
        try {
            q_global("INSERT INTO sup_solicitacoes (obra_id, codigo, titulo, situacao, prazo, local_entrega, obs, itens, criado_por, criado_em, atualizado_por, atualizado_em, tipo, regras_fixadores)
                VALUES (?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [(int)$obraId, $codigo, $titulo, $prazo ?: null, $local, $obs, $json, $quem, $agora, $quem, $agora, $tipo, $fixJson]);
            $novo = (int)bd()->lastInsertId();
            return sol_formatar(sol_obter($obraId, $novo));
        } catch (PDOException $e) {
            // código tomado por outra gravação ao mesmo tempo: tenta o próximo
        }
    }
    throw new RuntimeException('Não foi possível gerar o código da solicitação. Tente de novo.');
}

/** FINALIZADA → CRIADA: volta a ser editável; o PDF registrado deixa de valer (finaliza de novo para gerar outro). */
function sol_reabrir($obraId, array $u, $id)
{
    $id = (int)$id; $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    bd()->beginTransaction();
    try {
        $r = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?' . (sol_driver() === 'mysql' ? ' FOR UPDATE' : ''), [(int)$obraId, $id])->fetch();
        if (!$r) throw new RuntimeException('Solicitação não encontrada.', 404);
        if ($r['situacao'] === 'rascunho') throw new RuntimeException('Esta solicitação já está CRIADA.', 409);
        if (!in_array($r['situacao'], ['criada','enviada'], true)) throw new RuntimeException('A solicitação está em envio ou cancelada e não pode ser reaberta.', 409);
        if ($r['situacao'] === 'enviada') {
            if (empty($r['redmine_id'])) throw new RuntimeException('Esta solicitação não tem a tarefa original registrada. Confira o vínculo antes de editar.', 409);
            // Abrir a edição é somente leitura. A revisão começa ao salvar uma mudança real.
            bd()->commit();
            return sol_formatar(sol_obter($obraId, $id));
        }
        q_global("UPDATE sup_solicitacoes SET situacao = 'rascunho', finalizada_em = NULL, finalizada_por = NULL, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ? AND situacao IN ('criada','enviada')",
            [mb_substr($quem, 0, 120), sol_agora(), $id, (int)$obraId]);
        q_global('DELETE FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [$id, (int)$obraId]);
        bd()->commit();
    } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
    return sol_formatar(sol_obter($obraId, $id) + ['pdf_versao' => '']);
}

function sol_excluir($obraId, $id)
{
    $r = sol_obter($obraId, $id);
    if (!$r) {
        throw new RuntimeException('Solicitação não encontrada.', 404);
    }
    if ($r['situacao'] !== 'rascunho' || !empty($r['redmine_id'])) {
        throw new RuntimeException('Solicitação enviada ao Redmine não é excluída (fica registrada).', 409);
    }
    q_global("DELETE FROM sup_solicitacoes WHERE id = ? AND obra_id = ? AND situacao = 'rascunho'", [(int)$id, (int)$obraId]);
    if (!sol_obter($obraId, $id)) q_global('DELETE FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [(int)$id, (int)$obraId]);
}

function sol_fmt_num($v, $casas)
{
    return number_format((float)$v, $casas, ',', '.');
}

const SOL_PDF_MAX = 15 * 1024 * 1024;

/** Identifica o conteúdo salvo que precisa corresponder ao PDF enviado. */
function sol_documento_hash(array $r)
{
    $campos = ['id', 'obra_id', 'codigo', 'titulo', 'prazo', 'local_entrega', 'obs', 'itens', 'criado_por', 'criado_em', 'atualizado_por', 'atualizado_em'];
    $base = [];
    foreach ($campos as $campo) { $base[$campo] = (string)($r[$campo] ?? ''); }
    // Preserva o hash dos documentos de materiais já registrados antes desta atualização.
    if (($r['tipo'] ?? 'materiais') === 'fixadores') { $base['tipo'] = 'fixadores'; $base['regras_fixadores'] = (string)($r['regras_fixadores'] ?? ''); }
    if (sol_mapas_ler($r)) { $base['mapas'] = hash('sha256', (string)$r['mapas']); }   // só entra quando há mapa: os PDFs já registrados continuam válidos
    return hash('sha256', json_encode($base, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
}


/** O primeiro envio é original; versão interna 2 corresponde a RV-01. */
function sol_rv_rotulo($rv)
{
    $rv=max(0,(int)$rv);
    return $rv ? 'RV-'.str_pad((string)$rv,2,'0',STR_PAD_LEFT) : 'Original';
}
function sol_rv_preparar(array $r)
{
    return empty($r['redmine_id']) ? 0 : max(1,(int)($r['revisao']??0));
}
function sol_rv_documento(array $r)
{
    if (isset($r['pdf_rv'])) return max(0,(int)$r['pdf_rv']);
    if (empty($r['redmine_id'])) return 0;
    $pendente=json_decode((string)($r['reenvio_pendente']??''),true);
    if (is_array($pendente)) return max(0,(int)$pendente['revisao']-1);
    $antes=json_decode((string)($r['cancelamento']??''),true);
    $sit=$antes['situacao_antes']??$r['situacao'];
    return in_array($sit,['rascunho','criada','enviando'],true) ? sol_rv_preparar($r) : max(0,(int)($r['revisao']??1)-1);
}
function sol_pdf_nome(array $r,$rv=null)
{
    $rv=$rv===null ? sol_rv_documento($r) : max(0,(int)$rv);
    return (string)$r['codigo'].($rv ? '-'.sol_rv_rotulo($rv) : '').'.pdf';
}

function sol_documento($obraId, array $u, $id)
{
    $r = sol_obter($obraId, $id);
    if (!$r) { throw new RuntimeException('Solicitação não encontrada.', 404); }
    $s = sol_formatar($r);
    if (!$s['itens'] || $s['titulo'] === '') { throw new InvalidArgumentException('Informe o título e ao menos um item para criar o PDF.'); }
    $obra = obra_atual() ?: [];
    $rv = in_array($r['situacao'],['rascunho','criada'],true) ? sol_rv_preparar($r) : sol_rv_documento($r);
    return ['rv'=>$rv,'rv_rotulo'=>sol_rv_rotulo($rv),'solicitacao' => $s, 'mapas' => sol_mapas_ler($r), 'obra' => ['id' => (int)$obraId, 'nome' => (string)($obra['nome'] ?? 'Obra')],
        'emitido_por' => (string)($u['nome'] ?? $u['login'] ?? ''), 'emitido_em' => sol_agora(),
        'hash' => sol_documento_hash($r), 'arquivo' => sol_pdf_nome($r,$rv)];
}

// ---------------------------------------------------------------- mapas 3D da seleção (mapeamento pelo Modelo 3D)
const SOL_MAPAS_MAX = 6;
const SOL_MAPA_IMG_MAX = 700 * 1024;   // por imagem (JPEG)

function sol_mapas_ler(array $r)
{
    $m = json_decode((string)($r['mapas'] ?? ''), true);
    return is_array($m) ? array_values(array_filter($m, 'is_array')) : [];
}

/** Confere uma imagem JPEG em data URL e devolve a própria data URL (sem nada além da imagem). */
function sol_mapa_imagem($v, $max)
{
    $pre = 'data:image/jpeg;base64,';
    if (!is_string($v) || strncmp($v, $pre, strlen($pre)) !== 0 || strlen($v) > (int)ceil($max * 4 / 3) + strlen($pre) + 8) {
        throw new InvalidArgumentException('Imagem do mapa 3D inválida ou grande demais.');
    }
    $bin = base64_decode(substr($v, strlen($pre)), true);
    if ($bin === false || strlen($bin) < 200 || strlen($bin) > $max || strncmp($bin, "\xFF\xD8", 2) !== 0) {
        throw new InvalidArgumentException('Imagem do mapa 3D inválida.');
    }
    if (function_exists('getimagesizefromstring')) {
        $info = @getimagesizefromstring($bin);
        if (!$info || ($info[2] ?? 0) !== IMAGETYPE_JPEG || $info[0] > 2400 || $info[1] > 2400) {
            throw new InvalidArgumentException('Imagem do mapa 3D inválida.');
        }
    }
    return $pre . base64_encode($bin);
}

/** Gravar ou tirar mapas volta a solicitação a rascunho (o PDF antigo deixa de valer), como qualquer alteração. */
function sol_mapas_gravar($obraId, array $u, $id, callable $alterar)
{
    bd()->beginTransaction();
    try {
        $r = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?' . (sol_driver() === 'mysql' ? ' FOR UPDATE' : ''), [(int)$obraId, (int)$id])->fetch();
        if (!$r) throw new RuntimeException('Solicitação não encontrada.', 404);
        if (!in_array($r['situacao'], ['rascunho', 'criada', 'enviada'], true)) {
            throw new RuntimeException('A solicitação está em envio ou cancelada e não pode ser alterada.', 409);
        }
        $mapas = $alterar(sol_mapas_ler($r));
        if (array_values($mapas) == sol_mapas_ler($r)) {
            bd()->commit();
            return sol_formatar(sol_obter($obraId, $id));
        }
        if ($r['situacao'] === 'enviada') {
            if (empty($r['redmine_id'])) throw new RuntimeException('Esta solicitação não tem a tarefa original registrada. Confira o vínculo antes de editar.', 409);
            sol_arquivar_envio($r);
        }
        q_global("UPDATE sup_solicitacoes SET situacao = 'rascunho', finalizada_em = NULL, finalizada_por = NULL, mapas = ?, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ?",
            [$mapas ? json_encode(array_values($mapas), JSON_UNESCAPED_UNICODE) : null, (string)($u['nome'] ?? $u['login'] ?? ''), sol_agora(), (int)$id, (int)$obraId]);
        q_global('DELETE FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [(int)$id, (int)$obraId]);
        bd()->commit();
    } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
    return sol_formatar(sol_obter($obraId, $id));
}

/** GUIDs (IFC GlobalId) das peças pedidas: ligam a solicitação às peças do Modelo 3D (pintadas de amarelo). */
function sol_mapa_guids($v)
{
    $out = [];
    foreach (array_slice(is_array($v) ? $v : [], 0, 15000) as $g) {
        if (is_string($g) && preg_match('/^[A-Za-z0-9_$\-{}]{8,64}$/', $g)) $out[$g] = true;
    }
    return array_keys($out);
}

/** Peças ligadas às solicitações da obra (para o Modelo 3D): uma linha por mapa, com o código e a situação. */
function sol_pecas_3d($obraId)
{
    $rs = q_global("SELECT id, obra_id, redmine_id, codigo, situacao, mapas FROM sup_solicitacoes WHERE obra_id = ? AND (mapas IS NOT NULL OR redmine_id > 0) AND situacao IN ('rascunho', 'criada', 'enviando', 'enviada') ORDER BY id", [(int)$obraId])->fetchAll();
    $out = [];
    foreach ($rs as $r) {
        $mapas = sol_mapas_ler($r);
        if (!empty($r['redmine_id']) && $r['situacao'] !== 'enviada') {
            $v = q_global('SELECT dados FROM sup_solicitacao_versoes WHERE solicitacao_id=? AND obra_id=? ORDER BY revisao DESC LIMIT 1',[(int)$r['id'],(int)$obraId])->fetch();
            $anterior = $v ? json_decode($v['dados'],true) : null;
            if (is_array($anterior)) $mapas = array_merge(sol_mapas_ler($anterior),$mapas);
        }
        foreach ($mapas as $m) {
            $g = is_array($m['guids'] ?? null) ? array_values(array_filter($m['guids'], 'is_string')) : [];
            if ($g) $out[] = ['codigo' => (string)$r['codigo'], 'situacao' => (string)$r['situacao'], 'dia' => substr((string)($m['em'] ?? ''), 0, 10), 'guids' => $g];
        }
    }
    return $out;
}

function sol_mapa_adicionar($obraId, array $u, array $d)
{
    $m = $d['mapa'] ?? null;
    if (!is_array($m)) throw new InvalidArgumentException('Mapa 3D não informado.');
    $lista = static function ($v) {
        $out = [];
        foreach (array_slice(is_array($v) ? $v : [], 0, 200) as $it) {
            if (!is_array($it)) continue;
            $tag = sol_texto($it[0] ?? '', 80);
            $q = sol_num($it[1] ?? null);
            if ($tag !== '' && $q > 0) $out[] = [$tag, round($q, 3)];
        }
        return $out;
    };
    $itens = $lista($m['itens'] ?? null);
    $novo = [
        'id' => bin2hex(random_bytes(6)), 'em' => sol_agora(), 'por' => (string)($u['nome'] ?? $u['login'] ?? ''),
        'n' => max(0, (int)($m['n'] ?? 0)), 'kg' => round(max(0, (float)($m['kg'] ?? 0)), 2), 'tags' => max(0, (int)($m['tags'] ?? 0)),
        'cinzas' => max(0, (int)($m['cinzas'] ?? 0)), 'atrasadas' => max(0, (int)($m['atrasadas'] ?? 0)),
        'obra' => max(0, (int)($m['obra'] ?? 0)), 'montadas' => max(0, (int)($m['montadas'] ?? 0)),
        'atraso' => max(0, (int)($m['atraso'] ?? 0)), 'outras' => max(0, (int)($m['outras'] ?? 0)),
        'area' => sol_texto($m['area'] ?? '', 300), 'eixos' => sol_texto($m['eixos'] ?? '', 40), 'itens' => $itens,
        'itens_obra' => $lista($m['itens_obra'] ?? null), 'solicitadas_antes' => max(0, (int)($m['solicitadas_antes'] ?? 0)),
        'guids' => sol_mapa_guids($m['guids'] ?? null),
        'mini' => sol_mapa_imagem($m['mini'] ?? null, 80 * 1024),
        'img3d' => sol_mapa_imagem($m['img3d'] ?? null, SOL_MAPA_IMG_MAX),
        'imgTopo' => sol_mapa_imagem($m['imgTopo'] ?? null, SOL_MAPA_IMG_MAX),
    ];
    return sol_mapas_gravar($obraId, $u, (int)($d['id'] ?? 0), static function ($mapas) use ($novo) {
        if (count($mapas) >= SOL_MAPAS_MAX) {
            throw new RuntimeException('Esta solicitação já tem ' . SOL_MAPAS_MAX . ' mapas 3D. Tire um mapa antes de adicionar outro.', 409);
        }
        $mapas[] = $novo;
        return $mapas;
    });
}

function sol_mapa_excluir($obraId, array $u, array $d)
{
    $alvo = (string)($d['mapa'] ?? '');
    return sol_mapas_gravar($obraId, $u, (int)($d['id'] ?? 0), static function ($mapas) use ($alvo) {
        $resto = array_values(array_filter($mapas, static function ($m) use ($alvo) { return (string)($m['id'] ?? '') !== $alvo; }));
        if (count($resto) === count($mapas)) throw new RuntimeException('Mapa não encontrado.', 404);
        return $resto;
    });
}

function sol_pdf_conferir($pdf)
{
    if (!is_string($pdf) || strlen($pdf) < 100 || strlen($pdf) > SOL_PDF_MAX || strncmp($pdf, '%PDF-', 5) !== 0
        || strpos(substr($pdf, -2048), '%%EOF') === false) {
        throw new InvalidArgumentException('É necessário anexar o PDF completo da solicitação (até 15 MB). Gere o documento novamente.');
    }
    return $pdf;
}

/** Guarda o PDF conferido junto à versão criada, sem depender do navegador. */
function sol_criar($obraId, array $u, array $d, $pdf)
{
    sol_pdf_conferir($pdf);
    $id = (int)($d['id'] ?? 0);
    bd()->beginTransaction();
    try {
        $r = q_global('SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?' . (sol_driver() === 'mysql' ? ' FOR UPDATE' : ''), [(int)$obraId, $id])->fetch();
        if (!$r) throw new RuntimeException('Solicitação não encontrada.', 404);
        if (!in_array($r['situacao'], ['rascunho', 'criada'], true)) throw new RuntimeException('Esta solicitação já foi enviada ou está em envio.', 409);
        if (!is_string($d['documento_hash'] ?? null) || !hash_equals(sol_documento_hash($r), $d['documento_hash'])) throw new RuntimeException('A solicitação mudou. Confira os itens e crie novamente.', 409);
        $rv=sol_rv_preparar($r);
        if (($rv>0 && !array_key_exists('documento_rv',$d)) || (array_key_exists('documento_rv',$d) && (string)$d['documento_rv'] !== (string)$rv)) throw new RuntimeException('A revisão do documento mudou. Atualize o sistema e finalize novamente para registrar o PDF com RV.',409);
        $s = sol_formatar($r);
        if (!$s['itens'] || !$s['titulo']) throw new InvalidArgumentException('Informe o título e ao menos um item.');
        q_global('DELETE FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [$id, (int)$obraId]);
        q_global('INSERT INTO sup_solicitacao_pdfs (solicitacao_id, obra_id, versao, conteudo, gerado_em, rv) VALUES (?, ?, ?, ?, ?, ?)', [$id, (int)$obraId, $d['documento_hash'], base64_encode($pdf), sol_agora(), $rv]);
        // Qualquer usuário com edição em Suprimentos finaliza, não só quem criou; fica registrado quem finalizou.
        q_global("UPDATE sup_solicitacoes SET situacao = 'criada', finalizada_em = ?, finalizada_por = ? WHERE id = ? AND obra_id = ?", [sol_agora(), mb_substr((string)($u['nome'] ?? ''), 0, 120), $id, (int)$obraId]);
        bd()->commit();
    } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
    return sol_formatar(sol_obter($obraId, $id));
}

function sol_pdf_registrado($obraId, $id)
{
    $r = sol_obter($obraId, $id);
    if (!$r) throw new RuntimeException('Solicitação não encontrada.', 404);
    $p = q_global('SELECT * FROM sup_solicitacao_pdfs WHERE solicitacao_id = ? AND obra_id = ?', [(int)$id, (int)$obraId])->fetch();
    if (!$p || !in_array($r['situacao'], ['criada', 'enviando', 'enviada', 'cancelando', 'cancelada'], true) || !hash_equals(sol_documento_hash($r), (string)$p['versao'])) {
        throw new RuntimeException('Finalize a solicitação para registrar o PDF da versão atual.', 409);
    }
    $pdf = base64_decode((string)$p['conteudo'], true);
    sol_pdf_conferir($pdf);
    $r['pdf_rv']=$p['rv']??null;
    return ['pdf' => $pdf, 'arquivo' => sol_pdf_nome($r), 'rv'=>sol_rv_documento($r), 'solicitacao' => sol_formatar($r)];
}

/** O envio de e-mail usa o mesmo PDF registrado e não muda a situação Redmine. */
function sol_email($obraId, array $u, array $d)
{
    $destinos = preg_split('/[;,\s]+/', trim(sol_texto($d['destinatarios'] ?? '', 2500, true)), -1, PREG_SPLIT_NO_EMPTY);
    $para = [];
    foreach ($destinos as $email) {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new InvalidArgumentException('Confira o e-mail: ' . $email);
        $para[strtolower($email)] = strtolower($email);
    }
    $para = array_values($para);
    if (!$para || count($para) > 10) throw new InvalidArgumentException('Informe de 1 a 10 e-mails de destino.');
    $doc = sol_pdf_registrado($obraId, (int)($d['id'] ?? 0));
    $s = $doc['solicitacao'];
    $assunto = sol_texto($d['assunto'] ?? '', 180) ?: $s['codigo'] . ' - ' . $s['titulo'];
    $mensagem = sol_texto($d['mensagem'] ?? '', 4000, true) ?: 'Segue em anexo a solicitação.';
    $texto = $mensagem . "\n\n" . $s['codigo'] . ' - ' . $s['titulo'] . "\nSolicitante: " . $s['criado_por'];
    $corpo = ['assunto' => $assunto, 'texto' => $texto, 'html' => '<p>' . nl2br(htmlspecialchars($texto, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')) . '</p>'];
    if (!function_exists('rdo_email_enviar')) require_once __DIR__ . '/rdo_email.php';
    $responsavel = rdo_email_responsavel($u);
    $envio = rdo_email_enviar($para, [], $corpo, $doc['pdf'], $doc['arquivo'], $responsavel['email'], $responsavel['rotulo']);
    $ok = array_values(array_intersect($para, (array)($envio['aceitos'] ?? [])));
    $falhas = array_values(array_diff($para, $ok));
    if (function_exists('registrar_global')) registrar_global('solicitacao_email', ['obra' => (int)$obraId, 'solicitacao' => $s['id'], 'aceitos' => count($ok), 'falhas' => count($falhas)]);
    if (empty($envio['ok']) || !$ok) throw new RuntimeException('O servidor não confirmou o envio do e-mail. Confira antes de reenviar.', 502);
    return ['aceitos' => $ok, 'falhas' => $falhas];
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
    $l[] = 'Solicitação de ' . (($s['tipo'] ?? '') === 'fixadores' ? 'fixadores ' : 'material ') . $s['codigo'] . ' — ' . ($obra['nome'] ?? 'Obra');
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
    return rmc_base();
}

function sol_redmine_config()
{
    // Conexão própria do usuário (Configurações › Conexão com o Redmine) ou a conta do sistema do arquivo privado.
    $u = usuario_atual();
    $c = $u ? rmc_credencial_envio($u, obra_atual_id()) : null;
    return ['chave' => $c['chave'] ?? '', 'origem' => $c['origem'] ?? ''];
}

/** Envia quem tem a própria conexão ou, para quem edita, a conta do sistema liberada para a obra (o texto registra quem enviou). */
function sol_redmine_vinculado(array $u)
{
    return rmc_credencial_envio($u, obra_atual_id()) !== null;   // editor sem chave própria usa a conta do sistema da obra
}

function sol_redmine($rota, $metodo = 'GET', $corpo = null, $tipo = 'application/json')
{
    $c = sol_redmine_config();
    $curl = curl_init(sol_redmine_base() . $rota);
    curl_setopt_array($curl, [
        CURLOPT_CUSTOMREQUEST => $metodo,
        CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $c['chave'], 'Accept: application/json', 'Content-Type: ' . $tipo],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 20,
    ]);
    if ($corpo !== null) {
        curl_setopt($curl, CURLOPT_POSTFIELDS, $tipo === 'application/octet-stream' ? $corpo : json_encode($corpo, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE));
    }
    $resp = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    $dados = json_decode((string)$resp, true);
    // Atualizações de tarefa retornam HTTP 204 sem JSON (sucesso).
    if ($status === 204 && $metodo === 'PUT') return [];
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
    throw new RuntimeException('Não foi possível falar com o Redmine' . ($status ? " (código $status)" : ' (sem resposta)') . '. A solicitação permanece registrada.', 502);
}

/**
 * Envia a solicitação criada: anexa o PDF registrado, cria a tarefa e trava a edição.
 * A linha fica "enviando" durante a chamada (dois cliques ao mesmo tempo não criam duas tarefas); falha conhecida = volta a criada.
 */

/** Versões enviadas são imutáveis: reabrir preserva o PDF e o pedido anterior. */
function sol_arquivar_envio(array $r)
{
    $id=(int)$r["id"]; $oid=(int)$r["obra_id"]; $rev=max(1,(int)($r["revisao"]??0));
    if (empty($r["redmine_id"]) || empty($r["enviado_em"])) throw new RuntimeException("Envio original não registrado.",409);
    if (q_global("SELECT revisao FROM sup_solicitacao_versoes WHERE solicitacao_id=? AND obra_id=? AND revisao=?",[$id,$oid,$rev])->fetch()) return;
    $p=q_global("SELECT versao,conteudo,rv FROM sup_solicitacao_pdfs WHERE solicitacao_id=? AND obra_id=?",[$id,$oid])->fetch();
    $pdf=$p && hash_equals(sol_documento_hash($r),(string)$p["versao"]) ? $p["conteudo"] : null;
    $r["pdf_rv"]=$p && isset($p["rv"]) ? (int)$p["rv"] : max(0,$rev-1);
    $r["revisao"]=$rev; unset($r["pdf_versao"],$r["reenvio_pendente"]);
    q_global("INSERT INTO sup_solicitacao_versoes (solicitacao_id,obra_id,revisao,dados,pdf,enviado_em) VALUES (?,?,?,?,?,?)",[$id,$oid,$rev,json_encode($r,JSON_UNESCAPED_UNICODE),$pdf,$r["enviado_em"]]);
}
function sol_historico($obraId,$id)
{
    if (!sol_obter($obraId,$id)) throw new RuntimeException("Solicitação não encontrada.",404);
    $out=[];
    foreach(q_global("SELECT revisao,dados,enviado_em,(pdf IS NOT NULL) AS tem_pdf FROM sup_solicitacao_versoes WHERE solicitacao_id=? AND obra_id=? ORDER BY revisao DESC",[(int)$id,(int)$obraId])->fetchAll() as $r){
        $d=json_decode($r["dados"],true)?:[];
        $out[]=["rv_rotulo"=>sol_rv_rotulo(isset($d["pdf_rv"])?$d["pdf_rv"]:max(0,(int)$r["revisao"]-1)),"arquivo"=>sol_pdf_nome($d,isset($d["pdf_rv"])?$d["pdf_rv"]:max(0,(int)$r["revisao"]-1)),"revisao"=>(int)$r["revisao"],"enviado_em"=>$r["enviado_em"],"enviado_por"=>(string)($d["enviado_por"]??""),"titulo"=>(string)($d["titulo"]??""),"pdf_disponivel"=>(bool)$r["tem_pdf"]];
    }
    return $out;
}
function sol_pdf_versao($obraId,$id,$revisao)
{
    if (!sol_obter($obraId,$id)) throw new RuntimeException("Solicitação não encontrada.",404);
    $r=q_global("SELECT dados,pdf FROM sup_solicitacao_versoes WHERE solicitacao_id=? AND obra_id=? AND revisao=?",[(int)$id,(int)$obraId,(int)$revisao])->fetch();
    if (!$r || empty($r["pdf"])) throw new RuntimeException("PDF desta versão não disponível.",404);
    $s=json_decode($r["dados"],true)?:[];
    return ["pdf"=>sol_pdf_conferir(base64_decode($r["pdf"],true)),"arquivo"=>sol_pdf_nome($s,isset($s["pdf_rv"])?$s["pdf_rv"]:max(0,(int)$revisao-1))];
}
function sol_reenvio_destino($obraId,$id)
{
    $r=sol_obter($obraId,$id);
    if (!$r) throw new RuntimeException("Solicitação não encontrada.",404);
    $tid=(int)$r["redmine_id"];
    if (!$tid) throw new RuntimeException("Esta solicitação ainda não foi enviada.",409);
    $t=sol_redmine("/issues/".$tid.".json")["issue"]??null;
    if (!is_array($t) || (int)($t["id"]??0)!==$tid) throw new RuntimeException("Não foi possível consultar a tarefa original. Confira o acesso ao Redmine.",502);
    return ["id"=>$tid,"projeto"=>(string)($t["project"]["name"]??$r["redmine_projeto"]),"responsavel"=>(string)($t["assigned_to"]["name"]??"Sem responsável"),"situacao"=>(string)($t["status"]["name"]??$r["redmine_situacao"]),"rv_rotulo"=>sol_rv_rotulo(sol_rv_preparar($r)),"revisao"=>max(1,(int)($r["revisao"]??0))+1];
}
/** Confirma a revisão, inclusive quando o PUT foi aceito mas a resposta se perdeu. */
function sol_reenvio_concluir($obraId,$id,array $t,array $pendente)
{
    bd()->beginTransaction();
    try {
        $r=q_global("SELECT * FROM sup_solicitacoes WHERE id=? AND obra_id=?".(sol_driver()==="mysql"?" FOR UPDATE":""),[(int)$id,(int)$obraId])->fetch();
        if (!$r || (int)$r["redmine_id"]!==(int)$t["id"] || $r["situacao"]!=="enviando" || !hash_equals(sol_documento_hash($r),(string)$pendente["hash"]) || json_decode((string)$r["reenvio_pendente"],true)!==$pendente) throw new RuntimeException("O reenvio mudou. Atualize a lista para conferir.",409);
        q_global("UPDATE sup_solicitacoes SET situacao='enviada', revisao=?, enviado_por=?, enviado_em=?, redmine_projeto=?, redmine_situacao=?, reenvio_pendente=NULL WHERE id=? AND obra_id=?",[(int)$pendente["revisao"],$pendente["por"],$pendente["em"],mb_substr((string)($t["project"]["name"]??$r["redmine_projeto"]),0,200),mb_substr((string)($t["status"]["name"]??$r["redmine_situacao"]),0,120),(int)$id,(int)$obraId]);
        sol_arquivar_envio(sol_obter($obraId,$id)); bd()->commit();
    } catch(Throwable $e){if(bd()->inTransaction())bd()->rollBack();throw $e;}
    return sol_formatar(sol_obter($obraId,$id));
}
function sol_conferir_reenvio($obraId,array $u,$id)
{
    $r=sol_obter($obraId,$id);
    if (!$r) throw new RuntimeException("Solicitação não encontrada.",404);
    $p=json_decode((string)($r["reenvio_pendente"]??""),true);
    if ($r["situacao"]!=="enviando" || empty($r["redmine_id"]) || !is_array($p)) throw new RuntimeException("Não há reenvio aguardando confirmação.",409);
    $t=sol_redmine("/issues/".(int)$r["redmine_id"].".json?include=journals")["issue"]??null;
    if (!is_array($t) || (int)($t["id"]??0)!==(int)$r["redmine_id"]) throw new RuntimeException("Não foi possível consultar a tarefa original.",502);
    foreach(($t["journals"]??[]) as $j) if (strpos((string)($j["notes"]??""),$p["marcador"])!==false) return sol_reenvio_concluir($obraId,$id,$t,$p);
    throw new RuntimeException("O Redmine ainda não confirmou esta revisão. Confira a tarefa e tente Conferir reenvio novamente; nenhum novo envio foi feito.",409);
}
/** Reenvio é exclusivamente PUT na tarefa registrada; nunca usa POST /issues.json. */
function sol_reenviar($obraId,array $u,array $d,array $r,$pdf)
{
    $id=(int)$r["id"]; $tid=(int)$r["redmine_id"];
    $t=sol_redmine("/issues/".$tid.".json")["issue"]??null;
    if (!is_array($t) || (int)($t["id"]??0)!==$tid) throw new RuntimeException("Não foi possível consultar a tarefa original. Confira o acesso ao Redmine.",502);
    $s=sol_formatar($r); $rev=max(1,(int)($r["revisao"]??0))+1;
    $pendente=["revisao"=>$rev,"hash"=>$d["documento_hash"],"por"=>mb_substr((string)($u["nome"]??$u["login"]??""),0,120),"em"=>sol_agora(),"marcador"=>"[".$s["codigo"]." / revisão ".$rev." / ".$d["documento_hash"]."]"];
    $issue=["notes"=>$pendente["marcador"]."\nSOLICITAÇÃO REVISADA — ".sol_rv_rotulo($rev-1).". Esta versão substitui o pedido anterior; utilize o PDF anexado nesta atualização.\nReenviada por ".$pendente["por"]." em ".$pendente["em"]."\n\n".sol_descricao($s,obra_atual()?:[])];
    bd()->beginTransaction();
    try {
        $a=q_global("SELECT * FROM sup_solicitacoes WHERE id=? AND obra_id=?".(sol_driver()==="mysql"?" FOR UPDATE":""),[$id,(int)$obraId])->fetch();
        if (!$a || $a["situacao"]!=="criada" || (int)$a["redmine_id"]!==$tid || (int)$a["revisao"]!==(int)$r["revisao"] || !hash_equals(sol_documento_hash($a),$d["documento_hash"])) throw new RuntimeException("A solicitação mudou ou está em envio. Confira a versão atual.",409);
        q_global("UPDATE sup_solicitacoes SET situacao='enviando', reenvio_pendente=? WHERE id=? AND obra_id=?",[json_encode($pendente,JSON_UNESCAPED_UNICODE),$id,(int)$obraId]);bd()->commit();
    } catch(Throwable $e){if(bd()->inTransaction())bd()->rollBack();throw $e;}
    $iniciou=false;
    try {
        $nome=sol_pdf_nome($r);
        $upload=sol_redmine("/uploads.json?filename=".rawurlencode($nome),"POST",$pdf,"application/octet-stream");
        $token=$upload["upload"]["token"]??"";
        if (!is_string($token) || $token==="") throw new RuntimeException("O Redmine não confirmou o anexo PDF. A tarefa não foi atualizada.",502);
        $issue["uploads"]=[["token"=>$token,"filename"=>$nome,"content_type"=>"application/pdf","description"=>"Solicitação ".$s["codigo"]." — ".sol_rv_rotulo($rev-1)]];
        $iniciou=true;sol_redmine("/issues/".$tid.".json","PUT",["issue"=>$issue]);
    } catch(Throwable $e){
        if (!$iniciou || in_array((int)$e->getCode(),[400,401,403,404,409,422],true)){
            q_global("UPDATE sup_solicitacoes SET situacao='criada', reenvio_pendente=NULL WHERE id=? AND obra_id=? AND situacao='enviando'",[$id,(int)$obraId]);throw $e;
        }
        throw new RuntimeException("O Redmine não confirmou a atualização. Use Conferir reenvio para verificar a mesma tarefa, sem duplicar a revisão.",502);
    }
    return sol_reenvio_concluir($obraId,$id,$t,$pendente);
}

function sol_enviar($obraId, array $u, array $d)
{
    $id = (int)($d['id'] ?? 0);
    $r = sol_obter($obraId, $id);
    if (!$r) {
        throw new RuntimeException('Solicitação não encontrada.', 404);
    }
    if ($r['situacao'] !== 'criada') {
        throw new RuntimeException('Só uma solicitação FINALIZADA pode ser enviada ao Redmine. Finalize ' . $r['codigo'] . ' antes de enviar' . ($r['redmine_id'] ? ' (já está na tarefa #' . $r['redmine_id'] . ')' : '') . '.', 409);
    }
    $docPdf = sol_pdf_registrado($obraId, $id);
    $pdf = $docPdf['pdf'];
    if (!empty($r['redmine_id']) && !isset($r['pdf_rv'])) throw new RuntimeException('Finalize novamente a solicitação para identificar a revisão RV no PDF antes de reenviar.',409);
    if (!is_string($d['documento_hash'] ?? null) || !hash_equals(sol_documento_hash($r), $d['documento_hash'])) {
        throw new RuntimeException('A solicitação mudou desde a geração do PDF. Confira os itens e gere o documento novamente.', 409);
    }
    $s = sol_formatar($r);
    if (!$s['itens']) {
        throw new InvalidArgumentException('Inclua ao menos um item antes de enviar.');
    }
    if ($s['titulo'] === '') {
        throw new InvalidArgumentException('Dê um título à solicitação antes de enviar.');
    }
    if (!empty($r['redmine_id'])) return sol_reenviar($obraId, $u, $d, $r, $pdf);
    $cfg = rme_config_envio('sol_redmine', 'solicitacao', (int)$u['id'], $d['config_hash'] ?? null);
    $projeto = $cfg['projeto_id'];
    $hoje = new DateTimeImmutable('today', new DateTimeZone('America/Sao_Paulo'));
    $nomeObra = (string)((obra_atual() ?: [])['nome'] ?? 'Obra');
    $variaveis = ['{codigo}' => $s['codigo'], '{titulo}' => $s['titulo'], '{tipo}' => ($s['tipo'] ?? '') === 'fixadores' ? 'fixadores' : 'material', '{obra}' => $nomeObra, '{data}' => $hoje->format('d/m/Y')];
    $descricaoEnvio = rme_texto($cfg['descricao'], $variaveis, 4000);
    $issue = ['project_id' => $projeto, 'subject' => rme_texto($cfg['assunto'], $variaveis, 255),
        'description' => mb_substr($descricaoEnvio . "\n\n" . sol_descricao($s, obra_atual() ?: []) . "\n\nEnviada ao Redmine por " . (string)($u['nome'] ?? $u['login'] ?? '') . '.', 0, 64000),
        'tracker_id' => $cfg['tracker_id'], 'status_id' => $cfg['status_id'], 'priority_id' => $cfg['priority_id'], 'assigned_to_id' => $cfg['responsavel']];
    $issue['due_date'] = $s['prazo'] ?: $hoje->modify('+' . $cfg['prazo'] . ' days')->format('Y-m-d');
    $issue['start_date'] = min($issue['due_date'], $hoje->format('Y-m-d'));
    // Confere a versão e reserva a linha sob lock; nenhuma chamada externa segura a transação.
    bd()->beginTransaction();
    try {
        $sql = 'SELECT * FROM sup_solicitacoes WHERE obra_id = ? AND id = ?' . (sol_driver() === 'mysql' ? ' FOR UPDATE' : '');
        $atual = q_global($sql, [(int)$obraId, $id])->fetch();
        if (!$atual || !empty($atual['redmine_id']) || $atual['situacao'] !== 'criada' || !hash_equals(sol_documento_hash($atual), $d['documento_hash'])) {
            throw new RuntimeException('A solicitação mudou ou já está sendo enviada. Confira a versão atual antes de continuar.', 409);
        }
        $reservou = q_global("UPDATE sup_solicitacoes SET situacao = 'enviando' WHERE id = ? AND obra_id = ? AND situacao = 'criada'", [$id, (int)$obraId])->rowCount();
        if (!$reservou) { throw new RuntimeException('Esta solicitação está sendo enviada por outra pessoa agora.', 409); }
        bd()->commit();
    } catch (Throwable $e) {
        if (bd()->inTransaction()) { bd()->rollBack(); }
        throw $e;
    }
    $criacaoIniciada = false;
    try {
        $nomePdf = $docPdf['arquivo'];
        $upload = sol_redmine('/uploads.json?filename=' . rawurlencode($nomePdf), 'POST', $pdf, 'application/octet-stream');
        $token = $upload['upload']['token'] ?? '';
        if (!is_string($token) || $token === '') { throw new RuntimeException('O Redmine não confirmou o anexo PDF. Nenhuma tarefa foi criada.', 502); }
        $issue['uploads'] = [['token' => $token, 'filename' => $nomePdf, 'content_type' => 'application/pdf', 'description' => 'Solicitação de ' . (($s['tipo'] ?? '') === 'fixadores' ? 'fixadores ' : 'material ') . $s['codigo']]];
        $criacaoIniciada = true;
        $t = sol_redmine('/issues.json', 'POST', ['issue' => $issue])['issue'] ?? null;
        if (!is_array($t) || empty($t['id'])) {
            throw new RuntimeException('O Redmine não confirmou a criação da tarefa. Confira o projeto antes de reenviar.', 502);
        }
    } catch (Throwable $e) {
        if (function_exists('envreg_redmine')) envreg_redmine('Solicitação de material', false, $issue, [], $e->getMessage(), ['obra_id' => (int)$obraId, 'usuario_id' => (int)($u['id'] ?? 0), 'usuario' => (string)($u['nome'] ?? '')]);
        if (!$criacaoIniciada || in_array((int)$e->getCode(), [400, 401, 403, 404, 409, 422], true)) {
            q_global("UPDATE sup_solicitacoes SET situacao = 'criada' WHERE id = ? AND obra_id = ? AND situacao = 'enviando'", [$id, (int)$obraId]);
            throw $e;
        }
        throw new RuntimeException('O Redmine não confirmou a tarefa. A solicitação ficou em conferência para evitar duplicidade. Confira o projeto antes de reenviar.', 502);
    }
    $tid = (int)$t['id'];
    if (function_exists('envreg_redmine')) envreg_redmine('Solicitação de material', true, $issue, $t, '', ['obra_id' => (int)$obraId, 'usuario_id' => (int)($u['id'] ?? 0), 'usuario' => (string)($u['nome'] ?? ''), 'projeto' => (string)($cfg['projeto_caminho'] ?? $cfg['projeto_nome'] ?? ''), 'atribuido' => (string)($cfg['responsavel_nome'] ?? '')]);
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    // A configuração usada no envio fica gravada: o pedido de cancelamento vai para o mesmo destino.
    $envio = ['project_id' => $projeto, 'tracker_id' => $cfg['tracker_id'], 'status_id' => $cfg['status_id'], 'priority_id' => $cfg['priority_id'],
        'assigned_to_id' => $cfg['responsavel'], 'projeto' => (string)($cfg['projeto_caminho'] ?? $cfg['projeto_nome'] ?? ''), 'responsavel' => (string)($cfg['responsavel_nome'] ?? ''),
        'prazo' => (int)$cfg['prazo']];
    bd()->beginTransaction();
    try {
    q_global("UPDATE sup_solicitacoes SET situacao = 'enviada', revisao = 1, enviado_por = ?, enviado_em = ?, redmine_id = ?, redmine_url = ?, redmine_projeto = ?, redmine_situacao = ?, redmine_envio = ?
        WHERE id = ? AND obra_id = ?", [$quem, sol_agora(), $tid, sol_redmine_base() . '/issues/' . $tid,
        mb_substr((string)($t['project']['name'] ?? ''), 0, 200), mb_substr((string)($t['status']['name'] ?? ''), 0, 120), json_encode($envio, JSON_UNESCAPED_UNICODE), $id, (int)$obraId]);
    sol_arquivar_envio(sol_obter($obraId, $id));
    bd()->commit();
    } catch (Throwable $e) { if (bd()->inTransaction()) bd()->rollBack(); throw $e; }
    return sol_formatar(sol_obter($obraId, $id));
}

/**
 * Cancela a solicitação. Criada ou finalizada (sem envio): só muda a situação, com o motivo.
 * Enviada: cria uma NOVA tarefa no Redmine, no mesmo projeto/tipo/prioridade/responsável usados no envio, pedindo o cancelamento
 * do pedido (com o PDF registrado em anexo e referência à tarefa original). A linha fica "cancelando" durante a chamada.
 */
function sol_cancelar($obraId, array $u, array $d)
{
    $id = (int)($d['id'] ?? 0);
    $motivo = sol_texto($d['motivo'] ?? '', 1000, true);
    if (mb_strlen($motivo) < 5) {
        throw new InvalidArgumentException('Informe o motivo do cancelamento (ao menos 5 caracteres).');
    }
    $r = sol_obter($obraId, $id);
    if (!$r) {
        throw new RuntimeException('Solicitação não encontrada.', 404);
    }
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    $registro = ['motivo' => $motivo, 'por' => $quem, 'em' => sol_agora(), 'situacao_antes' => (string)$r['situacao']];
    if (in_array($r['situacao'], ['rascunho', 'criada'], true) && empty($r['redmine_id'])) {
        $n = q_global("UPDATE sup_solicitacoes SET situacao = 'cancelada', cancelamento = ?, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ? AND situacao IN ('rascunho', 'criada')",
            [json_encode($registro, JSON_UNESCAPED_UNICODE), $quem, sol_agora(), $id, (int)$obraId])->rowCount();
        if (!$n) {
            throw new RuntimeException('A solicitação mudou de situação. Atualize a lista e tente de novo.', 409);
        }
        if (function_exists('registrar_global')) registrar_global('solicitacao_cancelada', ['obra' => (int)$obraId, 'solicitacao' => $id]);
        return sol_formatar(sol_obter($obraId, $id) + ['pdf_versao' => '']);
    }
    if (!in_array($r['situacao'], ['rascunho','criada','enviada'], true) || empty($r['redmine_id'])) {
        throw new RuntimeException('Esta solicitação ' . ($r['situacao'] === 'cancelada' ? 'já está cancelada' : 'está em envio ou em conferência') . '.', 409);
    }
    if (!sol_redmine_vinculado($u)) {
        throw new RuntimeException('Sua conta não está conectada ao Redmine e a conta do sistema não está liberada para esta obra (o pedido de cancelamento vira uma tarefa).', 403);
    }
    $tidOriginal = (int)$r['redmine_id'];
    try { $pdf = sol_pdf_registrado($obraId, $id)['pdf']; } catch (Throwable $e) { $pdf = null; }   // envio antigo sem PDF registrado: o pedido vai sem anexo
    $s = sol_formatar($r + ['pdf_versao' => '']);
    // Destino: a configuração gravada no envio; envio antigo (sem ela) lê a própria tarefa original no Redmine.
    $envio = json_decode((string)($r['redmine_envio'] ?? ''), true);
    if (!is_array($envio) || empty($envio['project_id'])) {
        if ($tidOriginal <= 0) {
            throw new RuntimeException('Não foi possível achar a tarefa original no Redmine para repetir o destino.', 409);
        }
        $orig = sol_redmine('/issues/' . $tidOriginal . '.json')['issue'] ?? null;
        if (!is_array($orig) || empty($orig['project']['id'])) {
            throw new RuntimeException('O Redmine não devolveu a tarefa original #' . $tidOriginal . '. Confira o acesso da conta conectada.', 502);
        }
        $envio = ['project_id' => (int)$orig['project']['id'], 'tracker_id' => (int)($orig['tracker']['id'] ?? 0), 'priority_id' => (int)($orig['priority']['id'] ?? 0),
            'assigned_to_id' => (int)($orig['assigned_to']['id'] ?? 0), 'status_id' => 0, 'projeto' => (string)($orig['project']['name'] ?? ''), 'prazo' => 0];
    }
    $hoje = new DateTimeImmutable('today', new DateTimeZone('America/Sao_Paulo'));
    $nomeObra = (string)((obra_atual() ?: [])['nome'] ?? 'Obra');
    $data = static fn($iso) => preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string)$iso, $m) ? "$m[3]/$m[2]/$m[1]" : (string)$iso;
    $desc = 'SOLICITAÇÃO DE CANCELAMENTO DO PEDIDO ' . $s['codigo'] . ' — ' . $nomeObra . "\n\n"
        . 'O pedido ' . $s['codigo'] . ' (' . $s['titulo'] . ') foi enviado' . ($tidOriginal ? ' na tarefa #' . $tidOriginal : '') . ' em ' . $data($s['enviado_em']) . ($s['enviado_por'] ? ' por ' . $s['enviado_por'] : '') . ".\n"
        . 'Solicitamos o CANCELAMENTO deste pedido: os itens abaixo NÃO devem mais ser fabricados nem enviados.' . "\n\n"
        . 'Motivo: ' . $motivo . "\n"
        . 'Cancelamento registrado no sistema Gestão de Obras por ' . $quem . ' em ' . $data($registro['em']) . ' ' . substr($registro['em'], 11, 5) . ".\n\n"
        . sol_descricao($s, obra_atual() ?: []);
    $issue = ['project_id' => (int)$envio['project_id'], 'subject' => mb_substr($s['codigo'] . ' · CANCELAMENTO do pedido · ' . $s['titulo'], 0, 255),
        'description' => mb_substr($desc, 0, 64000), 'start_date' => $hoje->format('Y-m-d'), 'due_date' => $hoje->modify('+' . max(0, (int)($envio['prazo'] ?? 0)) . ' days')->format('Y-m-d')];
    foreach (['tracker_id', 'status_id', 'priority_id', 'assigned_to_id'] as $k) {
        if (!empty($envio[$k])) $issue[$k] = (int)$envio[$k];
    }
    $reservou = q_global("UPDATE sup_solicitacoes SET situacao = 'cancelando' WHERE id = ? AND obra_id = ? AND situacao = ?", [$id, (int)$obraId, $r['situacao']])->rowCount();
    if (!$reservou) {
        throw new RuntimeException('Esta solicitação está sendo cancelada por outra pessoa agora.', 409);
    }
    $criacaoIniciada = false;
    try {
        if ($pdf !== null) {
            $nomePdf = $s['codigo'] . '-cancelamento.pdf';
            $upload = sol_redmine('/uploads.json?filename=' . rawurlencode($nomePdf), 'POST', $pdf, 'application/octet-stream');
            $token = $upload['upload']['token'] ?? '';
            if (!is_string($token) || $token === '') { throw new RuntimeException('O Redmine não confirmou o anexo PDF. Nenhuma tarefa foi criada.', 502); }
            $issue['uploads'] = [['token' => $token, 'filename' => $nomePdf, 'content_type' => 'application/pdf', 'description' => 'Pedido cancelado ' . $s['codigo']]];
        }
        $criacaoIniciada = true;
        $t = sol_redmine('/issues.json', 'POST', ['issue' => $issue])['issue'] ?? null;
        if (!is_array($t) || empty($t['id'])) {
            throw new RuntimeException('O Redmine não confirmou a tarefa de cancelamento. Confira o projeto antes de tentar de novo.', 502);
        }
    } catch (Throwable $e) {
        if (function_exists('envreg_redmine')) envreg_redmine('Solicitação de material', false, $issue, [], $e->getMessage(), ['obra_id' => (int)$obraId, 'usuario_id' => (int)($u['id'] ?? 0), 'usuario' => (string)($u['nome'] ?? ''), 'acao' => 'Pedido de cancelamento']);
        if (!$criacaoIniciada || in_array((int)$e->getCode(), [400, 401, 403, 404, 409, 422], true)) {
            q_global("UPDATE sup_solicitacoes SET situacao = ? WHERE id = ? AND obra_id = ? AND situacao = 'cancelando'", [$r['situacao'], $id, (int)$obraId]);
            throw $e;
        }
        throw new RuntimeException('O Redmine não confirmou a tarefa de cancelamento. A solicitação ficou em conferência para evitar duplicidade.', 502);
    }
    $tid = (int)$t['id'];
    if (function_exists('envreg_redmine')) envreg_redmine('Solicitação de material', true, $issue, $t, '', ['obra_id' => (int)$obraId, 'usuario_id' => (int)($u['id'] ?? 0), 'usuario' => (string)($u['nome'] ?? ''), 'acao' => 'Pedido de cancelamento']);
    // Liga as duas tarefas e deixa uma nota na original (se a conta não puder, o cancelamento continua valendo).
    if ($tidOriginal > 0) {
        try { sol_redmine('/issues/' . $tid . '/relations.json', 'POST', ['relation' => ['issue_to_id' => $tidOriginal, 'relation_type' => 'relates']]); } catch (Throwable $e) { }
        try { sol_redmine('/issues/' . $tidOriginal . '.json', 'PUT', ['issue' => ['notes' => 'Pedido ' . $s['codigo'] . ' CANCELADO. Cancelamento solicitado na tarefa #' . $tid . '. Motivo: ' . $motivo]]); } catch (Throwable $e) { }
    }
    $registro += ['redmine_id' => $tid, 'redmine_url' => sol_redmine_base() . '/issues/' . $tid, 'redmine_projeto' => (string)($t['project']['name'] ?? $envio['projeto'] ?? '')];
    q_global("UPDATE sup_solicitacoes SET situacao = 'cancelada', cancelamento = ?, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ?",
        [json_encode($registro, JSON_UNESCAPED_UNICODE), $quem, sol_agora(), $id, (int)$obraId]);
    if (function_exists('registrar_global')) registrar_global('solicitacao_cancelada', ['obra' => (int)$obraId, 'solicitacao' => $id, 'tarefa' => $tid]);
    return sol_formatar(sol_obter($obraId, $id) + ['pdf_versao' => '']);
}
