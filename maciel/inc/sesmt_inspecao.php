<?php
// SESMT › Ocorrências › Inspeção de frentes: inspeção de SST e liberação das frentes de serviço (equipamentos de guindar,
// frentes de montagem, não conformidades e correções) com fotos. O relatório é montado sozinho a partir dos itens marcados.
// Fica na obra principal (como os demais cadastros do SESMT): a empresa vê e grava só as inspeções dela.
require_once __DIR__ . '/sesmt_modelo.php';
require_once __DIR__ . '/importacao.php';
require_once __DIR__ . '/sesmt_inspecao_responsaveis.php';

/** Itens padrão que o técnico marca (OK / não conforme / não se aplica). Cada um com as NRs e o texto que vai para o relatório. */
function insp_catalogo_padrao()
{
    return [
        'equipamento' => [
            ['k' => 'eq_checklist', 'tit' => 'Checklist pré-uso', 'nome' => 'Checklist diário pré-uso preenchido e assinado', 'nr' => ['NR-11', 'NR-12'], 'txt' => 'checklist diário pré-uso preenchido e assinado pelo operador'],
            ['k' => 'eq_estrutura', 'tit' => 'Estrutura e gancho', 'nome' => 'Estrutura, lança e gancho giratório sem avarias', 'nr' => ['NR-12'], 'txt' => 'estrutura, lança e gancho giratório sem avarias'],
            ['k' => 'eq_trava', 'tit' => 'Trava do gancho', 'nome' => 'Trava de segurança do gancho', 'nr' => ['NR-11'], 'txt' => 'trava de segurança do gancho'],
            ['k' => 'eq_limitadores', 'tit' => 'Limitadores', 'nome' => 'Limitadores de moitão, bola e de carga funcionando', 'nr' => ['NR-12'], 'txt' => 'limitadores de moitão, bola e de carga'],
            ['k' => 'eq_freios', 'tit' => 'Freios e hidráulico', 'nome' => 'Freios e sistema hidráulico sem vazamentos', 'nr' => ['NR-12'], 'txt' => 'freios e sistema hidráulico'],
            ['k' => 'eq_cabos', 'tit' => 'Cabos de aço', 'nome' => 'Cabos de aço dos tambores principal e auxiliar íntegros', 'nr' => ['NR-11', 'NR-12'], 'txt' => 'cabos de aço dos tambores principal e auxiliar'],
            ['k' => 'eq_eletrico', 'tit' => 'Sistema elétrico e alarmes', 'nome' => 'Sistema elétrico, buzina, alarme de ré e luzes', 'nr' => ['NR-12'], 'txt' => 'sistema elétrico, buzina, alarme de ré e luzes'],
            ['k' => 'eq_extintor', 'tit' => 'Extintor', 'nome' => 'Extintor de incêndio dentro da validade', 'nr' => ['NR-23'], 'txt' => 'extintor de incêndio dentro da validade'],
            ['k' => 'eq_patola', 'tit' => 'Patolamento', 'nome' => 'Patolamento estável, dormentes íntegros e bem apoiados', 'nr' => ['NR-11', 'NR-18'], 'txt' => 'patolamento estável com dormentes íntegros'],
            ['k' => 'eq_operador', 'tit' => 'Operador habilitado', 'nome' => 'Operador habilitado, com treinamento válido', 'nr' => ['NR-11'], 'txt' => 'operador habilitado e com treinamento válido'],
            ['k' => 'eq_docs', 'tit' => 'Documentação do equipamento', 'nome' => 'Documentação do equipamento (ART, laudo, manutenção) em dia', 'nr' => ['NR-12'], 'txt' => 'documentação do equipamento (ART, laudo e manutenção) em dia'],
        ],
        'frente' => [
            ['k' => 'fr_apr', 'tit' => 'Permissão de trabalho e APR', 'nome' => 'APR / permissão de trabalho emitida e assinada', 'nr' => ['NR-01'], 'txt' => 'Análise preliminar de risco e permissão de trabalho emitidas e assinadas pela equipe'],
            ['k' => 'fr_dds', 'tit' => 'DDS', 'nome' => 'DDS realizado com a equipe', 'nr' => ['NR-01'], 'txt' => 'Diálogo diário de segurança realizado com a equipe antes do início das atividades'],
            ['k' => 'fr_rigging', 'tit' => 'Plano de rigging', 'nome' => 'Plano de rigging aprovado e disponível na frente', 'nr' => ['NR-11'], 'txt' => 'Plano de rigging aprovado e disponível na frente de serviço'],
            ['k' => 'fr_isolamento', 'tit' => 'Isolamento perimetral', 'nome' => 'Isolamento perimetral (dupla faixa com pontaletes)', 'nr' => ['NR-18'], 'txt' => 'Área de patolamento, giro e varredura da carga isolada com dupla faixa sustentada por pontaletes, garantindo a segregação de terceiros'],
            ['k' => 'fr_sinalizacao', 'tit' => 'Sinalização de içamento', 'nome' => 'Sinalização "ATENÇÃO – IÇAMENTO DE CARGA" visível', 'nr' => ['NR-26'], 'txt' => 'Placa de sinalização rígida e visível ("ATENÇÃO – IÇAMENTO DE CARGA") integrada ao isolamento'],
            ['k' => 'fr_rigger', 'tit' => 'Rigger / sinaleiro', 'nome' => 'Rigger / sinaleiro designado e identificado', 'nr' => ['NR-11'], 'txt' => 'Rigger/sinaleiro formalmente designado para amarração, guiamento da carga e comunicação com o operador'],
            ['k' => 'fr_acessorios', 'tit' => 'Acessórios de içamento', 'nome' => 'Acessórios de içamento inspecionados (cintas, cabos, manilhas)', 'nr' => ['NR-11', 'NR-12'], 'txt' => 'Acessórios de içamento (cintas, cabos de aço e manilhas) inspecionados antes do uso'],
            ['k' => 'fr_encarregado', 'tit' => 'Liderança e supervisão', 'nome' => 'Encarregado presente e supervisionando a frente', 'nr' => ['NR-01', 'NR-18'], 'txt' => 'Encarregado presente, coordenando a frente e orientando a equipe sobre as regras de segurança'],
            ['k' => 'fr_epi', 'tit' => 'Equipamentos de proteção individual', 'nome' => 'EPIs obrigatórios em uso por toda a equipe', 'nr' => ['NR-06'], 'txt' => 'Uso integral dos EPIs obrigatórios por líderes, operadores, riggers e equipe de montagem'],
            ['k' => 'fr_solar', 'tit' => 'Proteção contra intempéries', 'nome' => 'Proteção contra radiação solar e intempéries', 'nr' => ['NR-21'], 'txt' => 'Proteção individual contra radiação solar e intempéries nas frentes externas'],
            ['k' => 'fr_altura', 'tit' => 'Trabalho em altura', 'nome' => 'Trabalho em altura: cinto, linha de vida e PTA liberados', 'nr' => ['NR-35'], 'txt' => 'Controles de trabalho em altura implantados (cinto tipo paraquedista, linha de vida e plataforma liberada)'],
            ['k' => 'fr_solo', 'tit' => 'Base e solo', 'nome' => 'Solo e base estáveis para patolamento e circulação', 'nr' => ['NR-18'], 'txt' => 'Solo e base estáveis para o patolamento e a circulação de equipamentos'],
            ['k' => 'fr_ordem', 'tit' => 'Organização e limpeza', 'nome' => 'Frente organizada e limpa', 'nr' => ['NR-18'], 'txt' => 'Frente de serviço organizada e limpa'],
        ],
    ];
}

function insp_cfg_ler($chave)
{
    $v = q_global('SELECT valor FROM obra_config WHERE obra_id = ? AND chave = ?', [sesmt_obra_id(), $chave])->fetchColumn();
    $d = $v ? json_decode((string)$v, true) : null;
    return is_array($d) ? $d : null;
}
function insp_cfg_gravar($chave, $valor)
{
    q_global('DELETE FROM obra_config WHERE obra_id = ? AND chave = ?', [sesmt_obra_id(), $chave]);
    if ($valor !== null) {
        q_global('INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, ?, ?)', [sesmt_obra_id(), $chave, json_encode($valor, JSON_UNESCAPED_UNICODE)]);
    }
}

/** Itens em uso na obra: os editados pelo administrador (Itens do checklist) ou os padrão. Item desativado some das inspeções novas,
 *  mas continua valendo nas inspeções que já o marcaram. */
function insp_catalogo()
{
    $c = insp_cfg_ler('sesmt_insp_catalogo');
    if (!$c || (empty($c['equipamento']) && empty($c['frente']))) {
        $c = insp_catalogo_padrao();
    }
    foreach (['equipamento', 'frente'] as $g) {
        $c[$g] = array_values(array_map(function ($it) {
            return $it + ['tit' => $it['nome'], 'txt' => $it['nome'], 'ativo' => 1, 'nr' => []];
        }, (array)($c[$g] ?? [])));
    }
    return ['equipamento' => $c['equipamento'], 'frente' => $c['frente']];
}

function insp_nr_norm($t)
{
    if (!preg_match('/^\s*NR\s*-?\s*(\d{1,2})\s*$/i', (string)$t, $m)) {
        return '';
    }
    return 'NR-' . str_pad($m[1], 2, '0', STR_PAD_LEFT);
}

/** Grava os itens editados (null = volta ao padrão). Confere nome, NRs e códigos; item novo ganha código próprio. */
function insp_catalogo_salvar($bruto)
{
    if ($bruto === null) {
        insp_cfg_gravar('sesmt_insp_catalogo', null);
        return insp_catalogo();
    }
    $out = ['equipamento' => [], 'frente' => []];
    $usados = [];
    foreach (['equipamento' => 'eq', 'frente' => 'fr'] as $g => $pre) {
        foreach (array_slice((array)($bruto[$g] ?? []), 0, 60) as $i => $it) {
            if (!is_array($it)) {
                continue;
            }
            $nome = insp_txt($it['nome'] ?? '', 160);
            if (mb_strlen($nome) < 3) {
                throw new InvalidArgumentException('Item ' . ($i + 1) . ' (' . ($g === 'frente' ? 'frente' : 'equipamento') . '): informe o nome do item.');
            }
            $nrs = [];
            foreach (preg_split('/[,;\/]+/', is_array($it['nr'] ?? null) ? implode(',', $it['nr']) : (string)($it['nr'] ?? '')) as $n) {
                if (trim($n) === '') {
                    continue;
                }
                $nn = insp_nr_norm($n);
                if ($nn === '') {
                    throw new InvalidArgumentException('"' . $nome . '": NR inválida ("' . trim($n) . '"). Use o formato NR-11.');
                }
                $nrs[$nn] = 1;
            }
            if (!$nrs) {
                throw new InvalidArgumentException('"' . $nome . '": informe ao menos uma NR.');
            }
            $k = (string)($it['k'] ?? '');
            if (!preg_match('/^' . $pre . '_[a-z0-9_]{1,30}$/', $k) || isset($usados[$k])) {
                $k = $pre . '_' . bin2hex(random_bytes(4));
            }
            $usados[$k] = 1;
            $out[$g][] = ['k' => $k, 'tit' => insp_txt($it['tit'] ?? '', 60) ?: $nome, 'nome' => $nome, 'nr' => array_keys($nrs),
                'txt' => insp_txt($it['txt'] ?? '', 400) ?: $nome, 'ativo' => !isset($it['ativo']) || !empty($it['ativo']) ? 1 : 0];
        }
    }
    if (!$out['equipamento'] && !$out['frente']) {
        throw new InvalidArgumentException('Deixe ao menos um item.');
    }
    insp_cfg_gravar('sesmt_insp_catalogo', $out);
    return insp_catalogo();
}

/** Capa do relatório (vale para todas as inspeções da obra): a Rótula faz a gestão e o cliente vem daqui (nome e logo). */
function insp_capa()
{
    $c = insp_cfg_ler('sesmt_insp_capa') ?: [];
    return ['cliente_nome' => (string)($c['cliente_nome'] ?? ''), 'cliente_logo' => (string)($c['cliente_logo'] ?? '')];
}
function insp_capa_salvar(array $bruto)
{
    if (sesmt_escopo_empresa() !== '') {
        throw new InvalidArgumentException('Só a gestão altera a capa do relatório.');
    }
    $c = insp_capa();
    if (array_key_exists('cliente_nome', $bruto)) {
        $c['cliente_nome'] = insp_txt($bruto['cliente_nome'], 80);
    }
    if (array_key_exists('cliente_logo', $bruto)) {
        $logo = (string)$bruto['cliente_logo'];
        if ($logo !== '') {
            if (!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', $logo, $m) || strlen($m[2]) > 560000) {
                throw new InvalidArgumentException('Logo inválido (PNG, JPG ou WEBP de até 400 KB).');
            }
            $info = @getimagesizefromstring((string)base64_decode($m[2]));
            if (!$info || $info[0] > 2500 || $info[1] > 2500) {
                throw new InvalidArgumentException('O arquivo do logo não é uma imagem válida.');
            }
        }
        $c['cliente_logo'] = $logo;
    }
    insp_cfg_gravar('sesmt_insp_capa', ($c['cliente_nome'] !== '' || $c['cliente_logo'] !== '') ? $c : null);
    return insp_capa();
}

/** Logo do cliente cadastrado na obra (o mesmo do lado "Cliente" da capa do RDO e dos demais relatórios); vazio se a obra não tem. */
function insp_obra_logo()
{
    foreach (array_unique([(int)obra_atual_id(), (int)sesmt_obra_id()]) as $id) {
        foreach (['SELECT valor FROM obra_config WHERE obra_id = ? AND chave = \'logo_relatorio_cliente\'', 'SELECT logo FROM obras WHERE id = ?'] as $sql) {   // logo do cliente da obra; sem ele, o logo da obra
            try {
                $l = (string)q_global($sql, [$id])->fetchColumn();
            } catch (Throwable $e) {
                $l = '';
            }
            if (preg_match('#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#', $l)) {
                return $l;
            }
        }
    }
    return '';
}

/** Responsáveis técnicos cadastrados para escolher na inspeção: SESMT e engenharia (listas separadas, da obra). */
function insp_responsaveis()
{
    $r = insp_cfg_ler('sesmt_insp_resp') ?: [];
    return ['sesmt' => array_values((array)($r['sesmt'] ?? [])), 'eng' => array_values((array)($r['eng'] ?? []))];
}
function insp_responsavel_salvar($tipo, $nome, $remover)
{
    if (!in_array($tipo, ['sesmt', 'eng'], true)) {
        throw new InvalidArgumentException('Tipo de responsável inválido.');
    }
    $nome = insp_txt($nome, 160);
    if (mb_strlen($nome) < 3) {
        throw new InvalidArgumentException('Informe o nome do responsável.');
    }
    $r = insp_responsaveis();
    $lista = array_values(array_filter($r[$tipo], function ($x) use ($nome) { return mb_strtoupper($x, 'UTF-8') !== mb_strtoupper($nome, 'UTF-8'); }));
    if (!$remover) {
        $lista[] = $nome;
        natcasesort($lista);
        $lista = array_values($lista);
    }
    $r[$tipo] = $lista;
    insp_cfg_gravar('sesmt_insp_resp', $r);
    return $r;
}

/** Último cabeçalho usado (responsáveis, empresa executante, apoio), guardado na obra por escopo (gestão ou empresa): toda inspeção nova já vem com ele, em qualquer aparelho. */
function insp_padrao()
{
    $p = (array)(insp_cfg_ler('sesmt_insp_padrao') ?: []);
    $v = (array)($p[sesmt_escopo_empresa() ?: '_gestao'] ?? []);
    $resp = insp_responsaveis();
    $ok = function ($nome, $tipo) use ($resp) {   // responsável tirado da lista deixa de ser padrão
        foreach ($resp[$tipo] as $x) {
            if (mb_strtoupper($x, 'UTF-8') === mb_strtoupper((string)$nome, 'UTF-8')) {
                return $x;
            }
        }
        return count($resp[$tipo]) === 1 ? $resp[$tipo][0] : '';
    };
    return ['resp_sesmt' => $ok($v['resp_sesmt'] ?? '', 'sesmt'), 'resp_eng' => $ok($v['resp_eng'] ?? '', 'eng'),
        'empresa' => (string)($v['empresa'] ?? ''), 'apoio' => (string)($v['apoio'] ?? '')];
}
function insp_padrao_gravar(array $campos)
{
    $p = (array)(insp_cfg_ler('sesmt_insp_padrao') ?: []);
    $k = sesmt_escopo_empresa() ?: '_gestao';
    $v = (array)($p[$k] ?? []);
    foreach (['resp_sesmt', 'resp_eng', 'empresa', 'apoio'] as $c) {
        if (isset($campos[$c]) && trim((string)$campos[$c]) !== '') {   // em branco não apaga o padrão
            $v[$c] = insp_txt($campos[$c], 200);
        }
    }
    if ($v !== ($p[$k] ?? [])) {
        $p[$k] = $v;
        insp_cfg_gravar('sesmt_insp_padrao', $p);
    }
}

/** Descrição de cada NR no quadro resumo do relatório. */
function insp_nrs()
{
    return [
        'NR-01' => 'NR-01 (GRO / PGR)', 'NR-05' => 'NR-05 (CIPA)', 'NR-06' => 'NR-06 (EPI)', 'NR-07' => 'NR-07 (PCMSO)', 'NR-10' => 'NR-10 (Eletricidade)',
        'NR-11' => 'NR-11 (Movimentação)', 'NR-12' => 'NR-12 (Máquinas)', 'NR-17' => 'NR-17 (Ergonomia)', 'NR-18' => 'NR-18 (Construção)',
        'NR-20' => 'NR-20 (Inflamáveis)', 'NR-21' => 'NR-21 (Céu aberto)', 'NR-23' => 'NR-23 (Incêndio)', 'NR-24' => 'NR-24 (Áreas de vivência)',
        'NR-26' => 'NR-26 (Sinalização)', 'NR-33' => 'NR-33 (Espaço confinado)', 'NR-35' => 'NR-35 (Altura)',
    ];
}

function insp_garantir()
{
    static $feito = false;
    if ($feito) {
        return;
    }
    $feito = true;
    $pdo = bd();
    $driver = sesmt_driver();
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $longo = $driver === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    $pdo->exec("CREATE TABLE IF NOT EXISTS sesmt_inspecoes (id $pk, obra_id INT NOT NULL, data VARCHAR(10) NULL, empresa VARCHAR(80) NULL,
        situacao VARCHAR(20) NULL, dados $longo NULL, criado_por VARCHAR(120) NULL, criado_em VARCHAR(19) NULL, atualizado_por VARCHAR(120) NULL,
        atualizado_em VARCHAR(19) NULL)$fim");
    $pdo->exec("CREATE TABLE IF NOT EXISTS sesmt_inspecao_fotos (id $pk, obra_id INT NOT NULL, inspecao_id INT NOT NULL, arquivo VARCHAR(80) NOT NULL,
        alvo VARCHAR(80) NULL, legenda VARCHAR(400) NULL, hora VARCHAR(5) NULL, ordem DOUBLE NULL, por VARCHAR(120) NULL, em VARCHAR(19) NULL)$fim");
    if ($driver === 'sqlite') {
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_sesmt_insp_obra ON sesmt_inspecoes (obra_id)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_sesmt_inspf_insp ON sesmt_inspecao_fotos (inspecao_id)');
    }
    // código da inspeção (INSP-AAAA-NNNN): criado na primeira gravação, nunca muda nem é reaproveitado
    try {
        $pdo->query('SELECT codigo FROM sesmt_inspecoes WHERE 1 = 0');
    } catch (Throwable $e) {
        $pdo->exec('ALTER TABLE sesmt_inspecoes ADD COLUMN codigo VARCHAR(20) NULL');
        $pdo->exec($driver === 'sqlite' ? 'CREATE UNIQUE INDEX IF NOT EXISTS idx_sesmt_insp_cod ON sesmt_inspecoes (obra_id, codigo)'
            : 'ALTER TABLE sesmt_inspecoes ADD UNIQUE KEY idx_sesmt_insp_cod (obra_id, codigo)');
    }
    foreach ($pdo->query('SELECT id, codigo FROM sesmt_inspecoes WHERE codigo LIKE \'INSP-%\'')->fetchAll() as $r) {   // formato antigo INSP-2026-0001 → ROT-INSP-202601
        if (preg_match('/^INSP-(\d{4})-(\d+)$/', (string)$r['codigo'], $m)) {
            q_global('UPDATE sesmt_inspecoes SET codigo = ? WHERE id = ?', [sprintf('%s%s%02d', INSP_COD_PREFIXO, $m[1], (int)$m[2]), (int)$r['id']]);
        }
    }
    $sem = $pdo->query('SELECT id, obra_id, criado_em, data FROM sesmt_inspecoes WHERE codigo IS NULL OR codigo = \'\' ORDER BY criado_em, id')->fetchAll();
    foreach ($sem as $r) {   // as que já existiam ganham o código na ordem em que foram criadas
        $ano = substr((string)($r['criado_em'] ?: $r['data'] ?: sesmt_agora()), 0, 4);
        q_global('UPDATE sesmt_inspecoes SET codigo = ? WHERE id = ?', [insp_proximo_codigo((int)$r['obra_id'], $ano), (int)$r['id']]);
    }
}

const INSP_COD_PREFIXO = 'ROT-INSP-';
/** Próximo código livre da obra no ano: ROT-INSP-202601, 202602… (passa de 99 sem perder a ordem: 2026100) */
function insp_proximo_codigo($obraId, $ano)
{
    $pre = INSP_COD_PREFIXO . $ano;
    $max = 0;
    foreach (q_global('SELECT codigo FROM sesmt_inspecoes WHERE obra_id = ? AND codigo LIKE ?', [(int)$obraId, $pre . '%'])->fetchAll() as $r) {
        $max = max($max, (int)substr((string)$r['codigo'], strlen($pre)));
    }
    return sprintf('%s%02d', $pre, $max + 1);
}

function insp_dir()
{
    return importacao_diretorio(sesmt_obra_id()) . '/sesmt_inspecoes';
}

/** Inspeção da obra (e da empresa do usuário, se ele for de empresa) ou null. */
function insp_obter($id)
{
    $r = q_global('SELECT * FROM sesmt_inspecoes WHERE id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()])->fetch();
    if (!$r) {
        return null;
    }
    $esc = sesmt_escopo_empresa();
    if ($esc !== '' && sesmt_norm_empresa((string)$r['empresa']) !== $esc) {
        return null;
    }
    return $r;
}

function insp_listar()
{
    $p = [sesmt_obra_id()];
    $sql = 'SELECT i.*, (SELECT COUNT(*) FROM sesmt_inspecao_fotos f WHERE f.inspecao_id = i.id) AS fotos FROM sesmt_inspecoes i WHERE i.obra_id = ?';
    if (($esc = sesmt_escopo_empresa()) !== '') {
        $sql .= ' AND UPPER(TRIM(i.empresa)) = ?';
        $p[] = $esc;
    }
    $sql .= ' ORDER BY i.data DESC, i.id DESC';
    $out = [];
    foreach (q_global($sql, $p)->fetchAll() as $r) {
        $d = json_decode((string)$r['dados'], true) ?: [];
        $res = insp_resumo($d);
        $out[] = ['id' => (int)$r['id'], 'codigo' => (string)($r['codigo'] ?? ''), 'data' => $r['data'], 'empresa' => $r['empresa'], 'situacao' => $r['situacao'], 'fotos' => (int)$r['fotos'],
            'titulo' => (string)($d['titulo'] ?? ''), 'equipamentos' => $res['equipamentos'], 'frentes' => $res['frentes'], 'ok' => $res['ok'],
            'nc' => $res['nc'], 'nc_abertas' => $res['nc_abertas'], 'avaliados' => $res['avaliados'], 'criado_por' => $r['criado_por'], 'atualizado_em' => $r['atualizado_em']];
    }
    return $out;
}

/** Contagens da inspeção (lista e situação). Não conforme com "corrigida" = sanada; sem correção = aberta (a frente não é liberada). */
function insp_resumo(array $d)
{
    $r = ['equipamentos' => 0, 'frentes' => 0, 'ok' => 0, 'nc' => 0, 'nc_abertas' => 0, 'avaliados' => 0];
    foreach (['equipamentos' => 'equipamentos', 'frentes' => 'frentes'] as $lista => $cont) {
        foreach ((array)($d[$lista] ?? []) as $bloco) {
            $r[$cont]++;
            foreach ((array)($bloco['itens'] ?? []) as $it) {
                $st = (string)($it['st'] ?? '');
                if ($st === '') {
                    continue;
                }
                $r['avaliados']++;
                if ($st === 'ok') {
                    $r['ok']++;
                } elseif ($st === 'nc') {
                    $r['nc']++;
                    if (($it['corrigida'] ?? '') !== 'sim') {
                        $r['nc_abertas']++;
                    }
                }
            }
        }
    }
    return $r;
}

function insp_txt($v, $max = 400)
{
    return mb_substr(trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', (string)$v)), 0, $max);
}

/** Limpa o que veio da tela: só os campos conhecidos, textos curtos, itens do catálogo e situações válidas. */
function insp_sanear(array $d)
{
    $cat = insp_catalogo();
    $hora = function ($v) { return preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)$v) ? (string)$v : ''; };
    $itens = function ($bruto, $grupo) use ($cat, $hora) {
        $out = [];
        $validos = array_column($cat[$grupo], 'k');
        foreach ((array)$bruto as $k => $it) {
            if (!in_array($k, $validos, true) || !is_array($it)) {
                continue;
            }
            $st = in_array($it['st'] ?? '', ['ok', 'nc', 'na'], true) ? $it['st'] : '';
            if ($st === '') {
                continue;
            }
            $x = ['st' => $st, 'obs' => insp_txt($it['obs'] ?? '', 600)];
            if ($st === 'nc') {
                $x += ['descricao' => insp_txt($it['descricao'] ?? '', 1500), 'hora' => $hora($it['hora'] ?? ''),
                    'acao' => insp_txt($it['acao'] ?? '', 1500), 'corrigida' => ($it['corrigida'] ?? '') === 'sim' ? 'sim' : 'nao',
                    'paralisou' => !empty($it['paralisou']) ? 1 : 0,
                    'registro' => insp_registro_item($it['registro'] ?? ''),
                    'empresa' => insp_txt($it['empresa'] ?? '', 150), 'colaborador_id' => max(0, (int)($it['colaborador_id'] ?? 0)), 'responsavel' => insp_txt($it['responsavel'] ?? '', 120),
                    'prazo_nc' => data_valida((string)($it['prazo_nc'] ?? '')) ? (string)$it['prazo_nc'] : ''];
            }
            $out[$k] = $x;
        }
        return $out;
    };
    $s = [
        'titulo' => insp_txt($d['titulo'] ?? '', 160),
        'subtitulo' => insp_txt($d['subtitulo'] ?? '', 300),
        'apoio' => insp_txt($d['apoio'] ?? '', 200),
        'contratante' => insp_txt($d['contratante'] ?? '', 200),
        'local' => insp_txt($d['local'] ?? '', 200),
        'resp_sesmt' => insp_txt($d['resp_sesmt'] ?? '', 160),
        'resp_eng' => insp_txt($d['resp_eng'] ?? '', 160),
        'observacoes' => insp_txt($d['observacoes'] ?? '', 3000),
        'equipamentos' => [],
        'frentes' => [],
        'registros' => [],
    ];
    // desvios e não conformidades avulsos (fora do checklist)
    foreach (array_slice((array)($d['registros'] ?? []), 0, 40) as $r) {
        if (!is_array($r)) {
            continue;
        }
        $s['registros'][] = ['uid' => preg_replace('/[^a-z0-9]/', '', (string)($r['uid'] ?? '')) ?: bin2hex(random_bytes(4)),
            'tipo' => ($r['tipo'] ?? '') === 'nc' ? 'nc' : 'desvio', 'titulo' => insp_txt($r['titulo'] ?? '', 200),
            'descricao' => insp_txt($r['descricao'] ?? '', 1500), 'frente' => insp_txt($r['frente'] ?? '', 20), 'local' => insp_txt($r['local'] ?? '', 160),
            'gravidade' => in_array($r['gravidade'] ?? '', array_keys(INSP_GRAV), true) ? $r['gravidade'] : 'media',
            'tipo_desvio' => in_array($r['tipo_desvio'] ?? '', INSP_TIPOS_DESVIO, true) ? $r['tipo_desvio'] : 'Ambiente',
            'prazo' => data_valida((string)($r['prazo'] ?? '')) ? (string)$r['prazo'] : '', 'acao' => insp_txt($r['acao'] ?? '', 1500),
            'empresa' => insp_txt($r['empresa'] ?? '', 150), 'colaborador_id' => max(0, (int)($r['colaborador_id'] ?? 0)),
            'responsavel' => insp_txt($r['responsavel'] ?? '', 120), 'hora' => $hora($r['hora'] ?? '')];
    }
    foreach (array_slice((array)($d['equipamentos'] ?? []), 0, 20) as $e) {
        if (!is_array($e)) {
            continue;
        }
        $s['equipamentos'][] = ['uid' => preg_replace('/[^a-z0-9]/', '', (string)($e['uid'] ?? '')) ?: bin2hex(random_bytes(4)),
            'nome' => insp_txt($e['nome'] ?? '', 120), 'prefixo' => insp_txt($e['prefixo'] ?? '', 60), 'fornecedor' => insp_txt($e['fornecedor'] ?? '', 120),
            'formulario' => insp_txt($e['formulario'] ?? '', 60), 'hora' => $hora($e['hora'] ?? ''), 'frente' => insp_txt($e['frente'] ?? '', 20),
            'itens' => $itens($e['itens'] ?? [], 'equipamento')];
    }
    foreach (array_slice((array)($d['frentes'] ?? []), 0, 20) as $f) {
        if (!is_array($f)) {
            continue;
        }
        $s['frentes'][] = ['uid' => preg_replace('/[^a-z0-9]/', '', (string)($f['uid'] ?? '')) ?: bin2hex(random_bytes(4)),
            'nome' => insp_txt($f['nome'] ?? '', 80), 'atividade' => insp_txt($f['atividade'] ?? '', 160), 'local' => insp_txt($f['local'] ?? '', 160),
            'encarregado' => insp_txt($f['encarregado'] ?? '', 120), 'operador' => insp_txt($f['operador'] ?? '', 120),
            'rigger' => insp_txt($f['rigger'] ?? '', 120), 'outros' => insp_txt($f['outros'] ?? '', 300), 'hora' => $hora($f['hora'] ?? ''),
            'itens' => $itens($f['itens'] ?? [], 'frente')];
    }
    return $s;
}

function insp_situacao(array $d)
{
    $r = insp_resumo($d);
    if ($r['avaliados'] === 0) {
        return 'rascunho';
    }
    return $r['nc_abertas'] > 0 ? 'nao_liberada' : 'liberada';
}

function insp_salvar(array $u, $id, $data, $empresa, array $dadosBrutos)
{
    if (!data_valida((string)$data)) {
        throw new InvalidArgumentException('Informe a data da inspeção.');
    }
    if ((string)$data > sesmt_hoje()) {
        throw new InvalidArgumentException('A data da inspeção não pode ser futura.');
    }
    $esc = sesmt_escopo_empresa();
    $empresa = $esc !== '' ? $esc : sesmt_norm_empresa((string)$empresa);
    if ($empresa === '') {
        throw new InvalidArgumentException('Informe a empresa executante.');
    }
    $d = insp_sanear($dadosBrutos);
    $cadastro = array_map(function ($e) { return mb_strtoupper(trim($e['nome']), 'UTF-8'); }, insp_apoio()['equipamentos']);
    foreach ($d['equipamentos'] as $e) {
        if ($e['nome'] !== '' && !in_array(mb_strtoupper(trim($e['nome']), 'UTF-8'), $cadastro, true)) {
            throw new InvalidArgumentException('O equipamento "' . $e['nome'] . '" não está cadastrado (ou está desmobilizado) em Consumo › Equipamentos.');
        }
    }
    $resp = insp_responsaveis();
    foreach (['resp_sesmt' => ['sesmt', 'SESMT'], 'resp_eng' => ['eng', 'engenharia']] as $campo => [$tipo, $rot]) {
        $v = $d[$campo];
        if ($v !== '' && !in_array(mb_strtoupper($v, 'UTF-8'), array_map(function ($x) { return mb_strtoupper($x, 'UTF-8'); }, $resp[$tipo]), true)) {
            throw new InvalidArgumentException('O responsável técnico de ' . $rot . ' "' . $v . '" não está cadastrado: use "+ Cadastrar novo" na lista.');
        }
    }
    $antes = $id ? insp_obter($id) : null;
    $dadosAntes = $antes ? (json_decode((string)$antes['dados'], true) ?: []) : [];
    insp_validar_atribuicoes($d, $dadosAntes);
    $mapaAntes = $dadosAntes['_desvios'] ?? [];
    $agora = sesmt_agora();
    $quem = (string)($u['nome'] ?? $u['login'] ?? '');
    $json = json_encode($d, JSON_UNESCAPED_UNICODE);
    if ($id) {
        if (!insp_obter($id)) {
            throw new InvalidArgumentException('Inspeção não encontrada.');
        }
        q_global('UPDATE sesmt_inspecoes SET data = ?, empresa = ?, situacao = ?, dados = ?, atualizado_por = ?, atualizado_em = ? WHERE id = ? AND obra_id = ?',
            [$data, $empresa, insp_situacao($d), $json, $quem, $agora, (int)$id, sesmt_obra_id()]);
    } else {
        for ($t = 0; ; $t++) {   // o índice único (obra, código) impede código repetido se duas pessoas criarem ao mesmo tempo
            try {
                q_global('INSERT INTO sesmt_inspecoes (obra_id, codigo, data, empresa, situacao, dados, criado_por, criado_em, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [sesmt_obra_id(), insp_proximo_codigo(sesmt_obra_id(), substr($agora, 0, 4)), $data, $empresa, insp_situacao($d), $json, $quem, $agora, $quem, $agora]);
                break;
            } catch (PDOException $e) {
                if ($t >= 4) {
                    throw $e;
                }
            }
        }
        $id = (int)bd()->lastInsertId();
    }
    insp_padrao_gravar(['resp_sesmt' => $d['resp_sesmt'], 'resp_eng' => $d['resp_eng'], 'empresa' => $empresa, 'apoio' => $d['apoio'] ?? '']);
    $d['_desvios'] = insp_sincronizar_desvios((int)$id, $data, $empresa, $d, (array)$mapaAntes);
    $d['_ncs'] = insp_sincronizar_ncs((int)$id, $data, $empresa, $d, (array)($dadosAntes['_ncs'] ?? []), $quem);
    $d['_ncfotos'] = insp_nc_fotos_copiar((int)$id, $d['_ncs'], (array)($dadosAntes['_ncfotos'] ?? []), $quem);
    $d['_ncs_v'] = sesmt_escopo_empresa() === '' ? INSP_NCS_VERSAO : ($dadosAntes['_ncs_v'] ?? 0);
    q_global('UPDATE sesmt_inspecoes SET dados = ? WHERE id = ? AND obra_id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), (int)$id, sesmt_obra_id()]);
    return (int)$id;
}

/** Tipo do desvio (lista do SESMT) de cada item da inspeção. */
function insp_tipo_desvio($k)
{
    if (strpos($k, 'eq_') === 0) {
        return $k === 'eq_operador' ? 'Treinamentos' : 'Máquinas';
    }
    $m = ['fr_epi' => 'EPI', 'fr_acessorios' => 'Ferramenta', 'fr_rigger' => 'Comportamental', 'fr_encarregado' => 'Comportamental', 'fr_dds' => 'Comportamental',
        'fr_apr' => 'Comportamental', 'fr_rigging' => 'Comportamental', 'fr_altura' => 'EPI'];
    return $m[$k] ?? 'Ambiente';
}

/** Como o item NÃO CONFORME do checklist é lançado: 'ambos' (padrão: desvio no SESMT e não conformidade na Qualidade),
 *  'nc' (só Qualidade) ou 'so_desvio' (só SESMT). O antigo 'desvio' era o padrão da primeira versão e vale como 'ambos'. */
function insp_registro_item($v)
{
    return in_array($v, ['nc', 'so_desvio'], true) ? $v : 'ambos';
}

const INSP_GRAV = ['baixa' => 'Baixa', 'media' => 'Média', 'alta' => 'Alta', 'critica' => 'Crítica'];
const INSP_TIPOS_DESVIO = ['EPI', 'Ferramenta', 'Comportamental', 'Treinamentos', 'Máquinas', 'Ambiente'];

/**
 * O que a inspeção lança fora dela: cada item NÃO CONFORME do checklist (lançado como desvio, não conformidade ou os dois,
 * escolha "registro" do item; padrão = os dois) e cada desvio / não conformidade avulso. Chave estável: e|f-{bloco}-{item} ou r-{uid}.
 */
function insp_lancaveis($data, array $d)
{
    $cat = insp_catalogo();
    $nomes = [];
    foreach (['equipamento', 'frente'] as $g) {
        foreach ($cat[$g] as $it) {
            $nomes[$it['k']] = $it['nome'];
        }
    }
    $frentes = [];
    foreach ((array)($d['frentes'] ?? []) as $f) {
        $frentes[$f['uid'] ?? ''] = $f;
    }
    $prazoPadrao = (new DateTimeImmutable((string)$data))->modify('+3 days')->format('Y-m-d');
    $out = [];
    foreach (['equipamentos' => 'e', 'frentes' => 'f'] as $lista => $pre) {
        foreach ((array)($d[$lista] ?? []) as $b) {
            foreach ((array)($b['itens'] ?? []) as $k => $v) {
                if (($v['st'] ?? '') !== 'nc') {
                    continue;
                }
                $reg = insp_registro_item($v['registro'] ?? '');
                $fr = $pre === 'f' ? $b : ($frentes[$b['frente'] ?? ''] ?? null);
                $onde = $pre === 'e' ? trim(($b['nome'] ?: 'Equipamento') . ($b['prefixo'] ? ' (' . $b['prefixo'] . ')' : '')) : ($b['nome'] ?: 'Frente');
                $out[] = ['chave' => $pre . '-' . $b['uid'] . '-' . $k, 'desvio' => $reg !== 'nc', 'nc' => $reg !== 'so_desvio',
                    'titulo' => $nomes[$k] ?? $k, 'onde' => $onde, 'local' => trim(($fr['local'] ?? '') ?: $onde),
                    'descricao' => (string)($v['descricao'] ?? ''), 'hora' => (string)($v['hora'] ?? ''), 'acao' => (string)($v['acao'] ?? ''),
                    'corrigida' => ($v['corrigida'] ?? '') === 'sim', 'gravidade' => !empty($v['paralisou']) ? 'alta' : 'media',
                    'tipo_desvio' => insp_tipo_desvio($k), 'prazo' => ($v['prazo_nc'] ?? '') ?: $prazoPadrao,
                    'empresa' => (string)($v['empresa'] ?? ''), 'colaborador_id' => (int)($v['colaborador_id'] ?? 0),
                    'responsavel' => (string)(($v['responsavel'] ?? '') ?: ($fr['encarregado'] ?? ''))];
            }
        }
    }
    foreach ($d['registros'] ?? [] as $r) {
        $fr = $frentes[$r['frente'] ?? ''] ?? null;
        $onde = $fr ? ($fr['nome'] ?: 'Frente') : ($r['local'] ?: 'Inspeção de frentes');
        $out[] = ['chave' => 'r-' . $r['uid'], 'desvio' => $r['tipo'] === 'desvio', 'nc' => $r['tipo'] === 'nc',
            'titulo' => $r['titulo'] !== '' ? $r['titulo'] : ($r['tipo'] === 'nc' ? 'Não conformidade registrada na inspeção' : 'Desvio registrado na inspeção'),
            'onde' => $onde, 'local' => trim($r['local'] ?: ($fr['local'] ?? '') ?: $onde), 'descricao' => $r['descricao'], 'hora' => $r['hora'] ?? '',
            'acao' => $r['acao'], 'corrigida' => false, 'gravidade' => $r['gravidade'], 'tipo_desvio' => $r['tipo_desvio'],
            'empresa' => (string)($r['empresa'] ?? ''), 'colaborador_id' => (int)($r['colaborador_id'] ?? 0),
            'prazo' => $r['prazo'] ?: $prazoPadrao, 'responsavel' => $r['responsavel'] ?: (string)($fr['encarregado'] ?? '')];
    }
    return $out;
}

/** Desvios (Ocorrências › Desvios e incidentes, entram no dashboard), atualizados a cada gravação da inspeção.
 *  Devolve o mapa chave → id do desvio. Registro que deixou de ser desvio tem o desvio apagado. */
function insp_sincronizar_desvios($inspId, $data, $empresa, array $d, array $mapaAntes)
{
    $colab = function ($nome, $empresa) {
        $nome = trim((string)$nome);
        if ($nome === '') {
            return null;
        }
        $rows = q_global('SELECT id, empresa FROM sesmt_colaboradores WHERE obra_id = ? AND UPPER(TRIM(nome)) = ?', [sesmt_obra_id(), mb_strtoupper($nome, 'UTF-8')])->fetchAll();
        $rows = array_values(array_filter($rows, fn($c) => sesmt_norm_empresa($c['empresa']) === sesmt_norm_empresa($empresa)));
        return count($rows) === 1 ? (int)$rows[0]['id'] : null;
    };
    $novo = [];
    $agora = sesmt_agora();
    $codigo = (string)q_global('SELECT codigo FROM sesmt_inspecoes WHERE id = ? AND obra_id = ?', [(int)$inspId, sesmt_obra_id()])->fetchColumn();
    foreach (insp_lancaveis($data, $d) as $x) {
        if (!$x['desvio']) {
            continue;
        }
        $chave = $x['chave'];
        $desc = 'Inspeção de frentes de ' . sesmt_fmt_data($data) . ' — ' . $x['onde'] . ': ' . $x['titulo'] . '.'
            . ($x['descricao'] !== '' ? ' ' . $x['descricao'] : '') . ($x['hora'] !== '' ? ' (' . $x['hora'] . ')' : '');
        $empresaRegistro = ($x['empresa'] ?? '') ?: $empresa;
        $campos = ['empresa' => $empresaRegistro, 'ocorrencia' => 'Desvio', 'descricao' => mb_substr($desc, 0, 2000), 'data' => $data,
            'tipo' => $x['tipo_desvio'], 'gravidade' => in_array($x['gravidade'], ['alta', 'critica'], true) ? 'Alta' : ($x['gravidade'] === 'baixa' ? 'Baixa' : 'Média'),
            'acoes' => $x['acao'] !== '' ? $x['acao'] : null, 'prazo' => strpos($chave, 'r-') === 0 ? $x['prazo'] : $data,
            'conclusao' => $x['corrigida'] ? $data : null, 'colaborador_id' => !empty($x['colaborador_id']) ? (int)$x['colaborador_id'] : $colab($x['responsavel'], $empresaRegistro),
            // relatório do desvio: título, hora, frente e a referência da inspeção (o resto do relatório é completado no próprio desvio)
            'titulo' => mb_substr($x['titulo'], 0, 255), 'hora' => $x['hora'] !== '' ? $x['hora'] : null, 'atividade' => mb_substr($x['local'] ?: $x['onde'], 0, 255),
            'referencia' => mb_substr(trim($codigo . ' | ' . $x['onde'] . ': ' . $x['titulo'], ' |'), 0, 255)];
        $existe = isset($mapaAntes[$chave]) ? q_global('SELECT id FROM sesmt_desvios WHERE id = ? AND obra_id = ?', [(int)$mapaAntes[$chave], sesmt_obra_id()])->fetchColumn() : false;
        if ($existe) {
            $sets = implode(', ', array_map(function ($c) { return "`$c` = ?"; }, array_keys($campos)));
            q_global("UPDATE sesmt_desvios SET $sets, atualizado_em = ? WHERE id = ? AND obra_id = ?", array_merge(array_values($campos), [$agora, (int)$existe, sesmt_obra_id()]));
            $novo[$chave] = (int)$existe;
        } else {
            $cols = array_keys($campos);
            q_global('INSERT INTO sesmt_desvios (obra_id, criado_em, atualizado_em, `' . implode('`, `', $cols) . '`) VALUES (?, ?, ?' . str_repeat(', ?', count($cols)) . ')',
                array_merge([sesmt_obra_id(), $agora, $agora], array_values($campos)));
            $novo[$chave] = (int)bd()->lastInsertId();
        }
    }
    foreach ($mapaAntes as $chave => $did) {
        if (!isset($novo[$chave])) {
            q_global('DELETE FROM sesmt_desvios WHERE id = ? AND obra_id = ?', [(int)$did, sesmt_obra_id()]);
        }
    }
    return $novo;
}

/** Empresa da NC = empresa executante da inspeção, com o nome exato do cadastro de empresas da obra (quando existir). */
function insp_nc_empresa($empresa)
{
    $alvo = sesmt_norm_empresa($empresa);
    foreach (q_global('SELECT nome FROM empresas WHERE obra_id = ?', [sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN) as $n) {
        if (sesmt_norm_empresa($n) === $alvo) {
            return (string)$n;
        }
    }
    return $alvo;
}

/** NC pode ser apagada junto com o registro da inspeção? Só enquanto ninguém respondeu. */
function insp_nc_intocada(array $nc)
{
    if (($nc['situacao'] ?? '') !== 'aberta' || trim((string)($nc['respondida_em'] ?? '')) !== '' || trim((string)($nc['acao'] ?? '')) !== '') {
        return false;
    }
    return !q_global('SELECT 1 FROM nc_respostas WHERE nc_id = ?', [(int)$nc['id']])->fetchColumn();
}

function insp_nc_apagar($ncId)
{
    $dir = importacao_diretorio(sesmt_obra_id()) . '/qualidade';
    foreach (q_global('SELECT arquivo FROM nc_fotos WHERE nc_id = ? AND obra_id = ?', [(int)$ncId, sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN) as $a) {
        @unlink($dir . '/' . basename((string)$a));
    }
    q_global('DELETE FROM nc_fotos WHERE nc_id = ? AND obra_id = ?', [(int)$ncId, sesmt_obra_id()]);
    q_global('DELETE FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$ncId, sesmt_obra_id()]);
}

/**
 * Não conformidades lançadas na inspeção entram NA HORA como novas (Aguardando resposta) em Qualidade › Não conformidades, na obra principal.
 * Enquanto a empresa não responde, a NC acompanha o que for corrigido na inspeção; registro que deixa de ser NC apaga a NC ainda intocada.
 * Usuário de empresa (escopo do SESMT) não lança NC: as que já existem ficam como estão.
 */
function insp_sincronizar_ncs($inspId, $data, $empresa, array $d, array $mapaAntes, $quem)
{
    if (sesmt_escopo_empresa() !== '') {
        return $mapaAntes;
    }
    $obraQ = sesmt_obra_id();
    $cod = (string)(q_global('SELECT codigo FROM sesmt_inspecoes WHERE id = ? AND obra_id = ?', [(int)$inspId, $obraQ])->fetchColumn() ?: '');
    $novo = [];
    $mudou = false;
    foreach (insp_lancaveis($data, $d) as $x) {
        if (!$x['nc']) {
            continue;
        }
        $chave = $x['chave'];
        $desc = 'Registrada na inspeção de frentes ' . ($cod ?: '') . ' de ' . sesmt_fmt_data($data) . ' — ' . $x['onde'] . ($x['hora'] !== '' ? ' (' . $x['hora'] . ')' : '') . ".\n"
            . ($x['descricao'] !== '' ? $x['descricao'] . "\n" : '')
            . ($x['acao'] !== '' ? 'Ação imediata na inspeção: ' . $x['acao'] . ($x['corrigida'] ? ' (corrigida na hora).' : ' (pendente).') : '');
        $vals = ['data' => $data, 'empresa' => insp_nc_empresa(($x['empresa'] ?? '') ?: $empresa), 'titulo' => mb_substr($x['titulo'], 0, 255), 'descricao' => mb_substr(trim($desc), 0, 4000),
            'local' => mb_substr($x['local'], 0, 255), 'responsavel' => $x['responsavel'] !== '' ? mb_substr($x['responsavel'], 0, 255) : null,
            'gravidade' => $x['gravidade'], 'prazo' => $x['prazo']];
        $ex = isset($mapaAntes[$chave]) ? q_global('SELECT * FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$mapaAntes[$chave], $obraQ])->fetch() : false;
        if ($ex) {
            if (insp_nc_intocada($ex)) {
                $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($vals)));
                q_global("UPDATE nao_conformidades SET $sets WHERE id = ? AND obra_id = ?", array_merge(array_values($vals), [(int)$ex['id'], $obraQ]));
                $mudou = true;
            }
            $novo[$chave] = (int)$ex['id'];
            continue;
        }
        $max = 0;
        foreach (q_global('SELECT codigo FROM nao_conformidades WHERE obra_id = ?', [$obraQ])->fetchAll(PDO::FETCH_COLUMN) as $c) {
            if (preg_match('/(\d+)$/', (string)$c, $m)) {
                $max = max($max, (int)$m[1]);
            }
        }
        $vals += ['codigo' => sprintf('NC-%03d', $max + 1), 'situacao' => 'aberta', 'por' => (string)$quem, 'em' => sesmt_agora()];
        $cols = array_keys($vals);
        q_global('INSERT INTO nao_conformidades (obra_id, ' . implode(', ', $cols) . ') VALUES (?' . str_repeat(', ?', count($cols)) . ')', array_merge([$obraQ], array_values($vals)));
        $novo[$chave] = (int)bd()->lastInsertId();
        $mudou = true;
    }
    foreach ($mapaAntes as $chave => $nid) {
        if (isset($novo[$chave])) {
            continue;
        }
        $nc = q_global('SELECT * FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$nid, $obraQ])->fetch();
        if ($nc && insp_nc_intocada($nc)) {
            insp_nc_apagar((int)$nid);
            $mudou = true;
        }   // já respondida: a NC continua na Qualidade, só deixa de acompanhar a inspeção
    }
    if ($mudou && function_exists('qualidade_versao_subir')) {
        qualidade_versao_subir();
    }
    return $novo;
}

/** As fotos "antes" do registro (alvo {chave}-a) viram fotos "antes" da NC na Qualidade; cada foto é copiada uma vez só, enquanto a NC está intocada. */
function insp_nc_fotos_copiar($inspId, array $ncs, array $feitas, $quem)
{
    $obraQ = sesmt_obra_id();
    $origem = insp_dir();
    $destino = importacao_diretorio($obraQ) . '/qualidade';
    $out = [];
    foreach ($ncs as $chave => $nid) {
        $out[$chave] = array_values(array_map('intval', (array)($feitas[$chave] ?? [])));
        $nc = q_global('SELECT * FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$nid, $obraQ])->fetch();
        if (!$nc || !insp_nc_intocada($nc)) {
            continue;
        }
        $fotos = q_global('SELECT id, arquivo, legenda FROM sesmt_inspecao_fotos WHERE inspecao_id = ? AND obra_id = ? AND alvo = ? ORDER BY ordem, id', [(int)$inspId, $obraQ, $chave . '-a'])->fetchAll();
        foreach ($fotos as $f) {
            if (in_array((int)$f['id'], $out[$chave], true)) {
                continue;
            }
            $bin = @file_get_contents($origem . '/' . basename((string)$f['arquivo']));
            if ($bin === false || $bin === '') {
                continue;
            }
            if (!is_dir($destino)) {
                @mkdir($destino, 0755, true);
            }
            $arq = bin2hex(random_bytes(10)) . '.jpg';
            if (file_put_contents($destino . '/' . $arq, $bin) === false) {
                continue;
            }
            $ordem = (float)q_global('SELECT COALESCE(MAX(ordem), 0) FROM nc_fotos WHERE nc_id = ? AND obra_id = ?', [(int)$nid, $obraQ])->fetchColumn() + 1;
            q_global('INSERT INTO nc_fotos (obra_id, nc_id, tipo, arquivo, nome, legenda, ordem, por, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$obraQ, (int)$nid, 'antes', $arq, 'inspecao.jpg', $f['legenda'] ?: 'Foto da inspeção de frentes', $ordem, (string)$quem, sesmt_agora()]);
            $out[$chave][] = (int)$f['id'];
        }
    }
    return $out;
}

/** Depois de anexar/excluir foto: copia para a NC as fotos "antes" novas (sem regravar o resto da inspeção). */
function insp_nc_fotos_atualizar($inspId, $quem)
{
    $r = insp_obter($inspId);
    if (!$r) {
        return;
    }
    $d = json_decode((string)$r['dados'], true) ?: [];
    if (empty($d['_ncs'])) {
        return;
    }
    $antes = (array)($d['_ncfotos'] ?? []);
    $d['_ncfotos'] = insp_nc_fotos_copiar((int)$inspId, (array)$d['_ncs'], $antes, $quem);
    if ($d['_ncfotos'] != $antes) {
        q_global('UPDATE sesmt_inspecoes SET dados = ? WHERE id = ? AND obra_id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), (int)$inspId, sesmt_obra_id()]);
        if (function_exists('qualidade_versao_subir')) {
            qualidade_versao_subir();
        }
    }
}

const INSP_NCS_VERSAO = 2;
/**
 * Inspeções gravadas antes de a não conformidade do checklist ir para a Qualidade por padrão: na primeira vez que a gestão
 * abre a lista, cada uma lança as não conformidades que faltam (como NOVAS na Qualidade, com as fotos do antes). Uma vez só por inspeção.
 */
function insp_sincronizar_antigas()
{
    if (sesmt_escopo_empresa() !== '') {
        return 0;
    }
    $n = 0;
    foreach (q_global('SELECT id, data, empresa, dados, criado_por FROM sesmt_inspecoes WHERE obra_id = ? ORDER BY id', [sesmt_obra_id()])->fetchAll() as $r) {
        $d = json_decode((string)$r['dados'], true);
        if (!is_array($d) || (int)($d['_ncs_v'] ?? 0) >= INSP_NCS_VERSAO || !data_valida((string)$r['data']) || trim((string)$r['empresa']) === '') {
            continue;
        }
        $antes = (array)($d['_ncs'] ?? []);
        $d['_ncs'] = insp_sincronizar_ncs((int)$r['id'], (string)$r['data'], (string)$r['empresa'], $d, $antes, (string)($r['criado_por'] ?? ''));
        $d['_ncfotos'] = insp_nc_fotos_copiar((int)$r['id'], $d['_ncs'], (array)($d['_ncfotos'] ?? []), (string)($r['criado_por'] ?? ''));
        $d['_ncs_v'] = INSP_NCS_VERSAO;
        q_global('UPDATE sesmt_inspecoes SET dados = ? WHERE id = ? AND obra_id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), (int)$r['id'], sesmt_obra_id()]);
        $n += count(array_diff_key($d['_ncs'], $antes));
    }
    return $n;
}

/** Códigos das NCs ligadas à inspeção (para a tela e o relatório): chave → {id, codigo, situacao}. */
function insp_ncs_info(array $d)
{
    $out = [];
    foreach ((array)($d['_ncs'] ?? []) as $chave => $nid) {
        $nc = q_global('SELECT id, codigo, situacao FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$nid, sesmt_obra_id()])->fetch();
        if ($nc) {
            $out[$chave] = ['id' => (int)$nc['id'], 'codigo' => (string)$nc['codigo'], 'situacao' => (string)$nc['situacao']];
        }
    }
    return $out;
}

/** Inspeções de um dia para o RDO (gestão e cliente): só código, situação e quem fez, mais as fotos (reaproveitadas no
 *  Registro fotográfico do RDO, com a legenda ou o item/equipamento/frente a que pertencem). Rascunho não entra.
 *  Respeita a empresa do usuário (sesmt_escopo_empresa). */
function insp_rdo_dia($dia)
{
    if (!data_valida((string)$dia)) {
        throw new InvalidArgumentException('Dia inválido.');
    }
    $p = [sesmt_obra_id(), $dia];
    $sql = "SELECT * FROM sesmt_inspecoes WHERE obra_id = ? AND data = ? AND situacao <> 'rascunho'";
    if (($esc = sesmt_escopo_empresa()) !== '') {
        $sql .= ' AND UPPER(TRIM(empresa)) = ?';
        $p[] = $esc;
    }
    $cat = insp_catalogo();
    $nomeItem = [];
    foreach (['equipamento' => 'e', 'frente' => 'f'] as $g => $pre) {
        foreach ($cat[$g] as $it) {
            $nomeItem[$pre . '|' . $it['k']] = (string)($it['tit'] ?? $it['nome']);
        }
    }
    $out = [];
    foreach (q_global($sql . ' ORDER BY id', $p)->fetchAll() as $r) {
        $d = json_decode((string)$r['dados'], true) ?: [];
        $bloco = [];
        foreach (['equipamentos' => 'e', 'frentes' => 'f'] as $lista => $pre) {
            foreach ((array)($d[$lista] ?? []) as $b) {
                $bloco[$pre . '-' . ($b['uid'] ?? '')] = trim((string)($b['nome'] ?? '') . (!empty($b['prefixo']) ? ' (' . $b['prefixo'] . ')' : ''));
            }
        }
        $fotos = [];
        foreach (insp_fotos($r['id']) as $f) {
            $alvo = (string)$f['alvo'];
            $desc = '';
            if (preg_match('/^([ef]-[a-z0-9]+)(?:-([a-z_]+?))?(?:-(a|d))?$/', $alvo, $m)) {
                $desc = $bloco[$m[1]] ?? '';
                if (!empty($m[2])) {
                    $desc .= ($desc !== '' ? ' · ' : '') . ($nomeItem[$m[1][0] . '|' . $m[2]] ?? $m[2]);
                }
                if (!empty($m[3])) {
                    $desc .= $m[3] === 'a' ? ' · não conformidade (antes)' : ' · correção (depois)';
                }
            }
            $fotos[] = ['id' => (int)$f['id'], 'legenda' => (string)($f['legenda'] ?? ''), 'desc' => $desc];
        }
        $out[] = ['codigo' => (string)($r['codigo'] ?? ''), 'empresa' => (string)$r['empresa'], 'situacao' => (string)$r['situacao'],
            'feito_por' => (string)($d['resp_sesmt'] ?? '') ?: (string)($r['criado_por'] ?? ''), 'fotos' => $fotos];
    }
    return $out;
}

function insp_fotos($inspId)
{
    return q_global('SELECT id, alvo, legenda, hora, ordem, por, em FROM sesmt_inspecao_fotos WHERE inspecao_id = ? AND obra_id = ? ORDER BY ordem, id',
        [(int)$inspId, sesmt_obra_id()])->fetchAll();
}

function insp_excluir($id)
{
    if (!($r = insp_obter($id))) {
        throw new InvalidArgumentException('Inspeção não encontrada.');
    }
    $dd = json_decode((string)$r['dados'], true) ?: [];
    foreach ((array)($dd['_desvios'] ?? []) as $did) {
        q_global('DELETE FROM sesmt_desvios WHERE id = ? AND obra_id = ?', [(int)$did, sesmt_obra_id()]);
    }
    $ncMudou = false;
    foreach ((array)($dd['_ncs'] ?? []) as $nid) {   // NC já respondida continua na Qualidade
        $nc = q_global('SELECT * FROM nao_conformidades WHERE id = ? AND obra_id = ?', [(int)$nid, sesmt_obra_id()])->fetch();
        if ($nc && insp_nc_intocada($nc)) {
            insp_nc_apagar((int)$nid);
            $ncMudou = true;
        }
    }
    if ($ncMudou && function_exists('qualidade_versao_subir')) {
        qualidade_versao_subir();
    }
    $dir = insp_dir();
    foreach (q_global('SELECT arquivo FROM sesmt_inspecao_fotos WHERE inspecao_id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN) as $a) {
        @unlink($dir . '/' . basename((string)$a));
    }
    q_global('DELETE FROM sesmt_inspecao_fotos WHERE inspecao_id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()]);
    q_global('DELETE FROM sesmt_inspecoes WHERE id = ? AND obra_id = ?', [(int)$id, sesmt_obra_id()]);
}

/** Listas de apoio para a tela: equipamentos do cadastro da obra, colaboradores (nome e função), empresas. */
function insp_apoio()
{
    $equip = [];
    try {
        foreach (q('SELECT equipamento, tipo, locadora, situacao FROM equipamentos ORDER BY equipamento')->fetchAll() as $e) {
            if (strtoupper((string)$e['situacao']) === 'DESMOBILIZADO') {
                continue;
            }
            $equip[] = ['nome' => (string)$e['equipamento'], 'tipo' => (string)$e['tipo'], 'locadora' => (string)$e['locadora']];
        }
    } catch (Throwable $e) {
    }
    $colab = [];
    try {
        $p = [sesmt_obra_id()];
        $sql = "SELECT id, nome, funcao, empresa FROM sesmt_colaboradores WHERE obra_id = ? AND (status IS NULL OR status <> 'Demitido')";
        $esc = sesmt_escopo_empresa();
        foreach (q_global($sql . ' ORDER BY nome', $p)->fetchAll() as $c) {
            if ($esc !== '' && (insp_empresa_grupo($esc) !== '' ? insp_empresa_grupo($c['empresa']) !== insp_empresa_grupo($esc) : sesmt_norm_empresa($c['empresa']) !== sesmt_norm_empresa($esc))) continue;
            $colab[] = ['id' => (int)$c['id'], 'nome' => (string)$c['nome'], 'funcao' => (string)$c['funcao'], 'empresa' => (string)$c['empresa']];
        }
    } catch (Throwable $e) {
    }
    return ['equipamentos' => $equip, 'colaboradores' => $colab, 'empresas' => sesmt_empresas(), 'empresas_responsaveis' => insp_empresas_responsaveis()];
}
