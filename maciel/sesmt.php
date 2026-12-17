<?php
// SESMT GERAL: painel e cadastros de segurança do trabalho, convertidos da planilha "Gestão SST - Rótula".
// Página própria. Não altera nenhuma tela ou tabela existente.
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/sesmt_modelo.php';
require __DIR__ . '/inc/menu_paginas.php';
require_once __DIR__ . '/inc/rh_colaboradores_obra.php';
require_once __DIR__ . '/inc/sesmt_novo_colaborador.php';

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
$eu = exigir_login_pagina();
if (isset($_GET['acesso'])) {
    responder_json(200, ['ok' => sesmt_pode_ver($eu)]);
}
$obra = exigir_obra_pagina();
// Modo embutido: o sistema (index.php) mostra estas telas DENTRO das suas abas (Pessoal e Ocorrências), no mesmo layout, em um quadro.
// embed=1 = com as sub-abas dos cadastros; embed=p = sem elas (a aba Pessoal do sistema já mostra as sub-abas). O modo acompanha todos os links, formulários e redirecionamentos.
$GLOBALS['SV_EMBED'] = in_array($_GET['embed'] ?? '', ['1', 'p'], true) ? (string)$_GET['embed'] : '';
$embed = $GLOBALS['SV_EMBED'];

if (!sesmt_pode_ver($eu)) {
    http_response_code(403);
    pagina_inicio('SESMT GERAL');
    echo '<main class="admin"><section class="bloco"><div class="bloco-cab"><h2>SESMT GERAL</h2></div>'
        . '<div class="faixa">Este módulo guarda dados pessoais e de saúde dos colaboradores e exige liberação. '
        . 'Peça ao administrador para liberar o acesso em SESMT GERAL → Acessos.</div>'
        . '<p><a class="btn" href="index.php">Voltar ao sistema</a></p></section></main></body></html>';
    exit;
}

sesmt_garantir_esquema();
if (isset($_GET['rh_previa'])) {   // prévia do custo mensal do colaborador enquanto o formulário é preenchido (mesma conta da folha)
    if (!rh_pode_ver_salarios($eu)) {
        responder_json(403, ['erro' => 'Sem acesso aos salários.']);
    }
    $ent = [];
    foreach (['status', 'tipo_salario', 'salario', 'adicional', 'vale_transporte', 'alimentacao', 'outros_beneficios'] as $kp) {
        $ent[$kp] = (string)($_GET[$kp] ?? '');
    }
    $ent['status'] = $ent['status'] === 'Demitido' ? 'Contratado' : $ent['status'];   // a prévia mostra o custo de um mês cheio
    $r = rh_custo_colaborador($ent, rh_params(), null);
    $r['vinculo_rotulo'] = rh_rotulo_vinculo($r['vinculo']);
    responder_json(200, $r);
}
$podeEditar = sesmt_pode_editar($eu);
$ehAdmin = ($eu['perfil'] ?? '') === 'admin';
$csrf = token_csrf();
try { $cadastroRetorno = sv_colaborador_retorno($_GET, $_POST, sesmt_obra_id()); }
catch (InvalidArgumentException $e) { responder_json(409, ['erro'=>$e->getMessage()]); }
if (isset($_GET['colaborador_opcoes'])) {
    $opcoes = []; foreach (sesmt_opcoes_ref('colaboradores') as $cid=>$rotulo) $opcoes[] = ['id'=>(int)$cid,'rotulo'=>(string)$rotulo];
    responder_json(200, ['obra_id'=>sesmt_obra_id(),'colaboradores'=>$opcoes]);
}

// SESMT enxuto: ficam só os cadastros de Pessoas (aba "Pessoas" dentro de Gestão) e de Ocorrências; os demais grupos ficam guardados (dados e código), sem tela
$GRUPOS_ATIVOS = ['Pessoas', 'Ocorrências'];
$REG = array_filter(sesmt_registros(), function ($d) use ($GRUPOS_ATIVOS) { return in_array($d['grupo'], $GRUPOS_ATIVOS, true); });

// ----------------------------------------------------------------- utilidades de tela

function sv_url(array $p = [])
{
    if (!empty($GLOBALS['SV_EMBED'])) {
        $p['embed'] = $GLOBALS['SV_EMBED'];
    }
    return 'sesmt.php' . ($p ? '?' . http_build_query($p) : '');
}

function sv_flash($tipo, $msg)
{
    $_SESSION['sesmt_flash'] = [$tipo, $msg];
}

function sv_redirecionar($url)
{
    header('Location: ' . $url);
    exit;
}

function sv_farol($cel)
{
    if (!isset($cel['v']) || $cel['v'] === '') {
        return '<span class="nota">—</span>';
    }
    return $cel['tom'] ? '<span class="farol f-' . h($cel['tom']) . '">' . h($cel['v']) . '</span>' : h($cel['v']);
}

function sv_texto_valor($reg, $k, array $c, array $r)
{
    $tipo = explode(':', $c['tipo'])[0];
    $v = $r[$k] ?? null;
    if ($v === null || $v === '') {
        return '';
    }
    switch ($tipo) {
        case 'data':
            return sesmt_fmt_data($v);
        case 'cpf':
            return sesmt_cpf_exibir($v, true);
        case 'moeda':
            return 'R$ ' . number_format((float)$v, 2, ',', '.') . ($k === 'salario' && ($r['tipo_salario'] ?? '') === 'Hora' ? ' /hora' : '');
        case 'num':
            return sesmt_fmt_num($v, floor((float)$v) == (float)$v ? 0 : 2);
        case 'ref':
            return $r['refs'][$k] ?? '';
        default:
            return (string)$v;
    }
}

function sv_num_form($v)
{
    return $v === null || $v === '' ? '' : rtrim(rtrim(number_format((float)$v, 6, ',', ''), '0'), ',');
}

function sv_input($reg, $k, array $c, $valor)
{
    $tipo = explode(':', $c['tipo'])[0];
    $arg = strpos($c['tipo'], ':') !== false ? explode(':', $c['tipo'])[1] : null;
    $id = 'f_' . $k;
    $req = !empty($c['r']) ? ' required' : '';
    $nome = ' name="' . h($k) . '" id="' . h($id) . '"';
    switch ($tipo) {
        case 'longo':
            return '<textarea' . $nome . ' rows="3"' . $req . '>' . h($valor) . '</textarea>';
        case 'medidas':   // editor em sesmt_desvio.js; o valor vai em JSON no campo escondido
            return '<textarea' . $nome . ' hidden data-sdv-medidas>' . h($valor) . '</textarea><div class="sdv-medidas" id="sdvMedidas"><span class="nota">Carregando…</span></div>';
        case 'data':
            return '<input type="date"' . $nome . ' value="' . h($valor) . '"' . $req . '>';
        case 'hora':
            return '<input type="time"' . $nome . ' value="' . h($valor) . '"' . $req . '>';
        case 'moeda':
            return '<input type="text" inputmode="decimal" placeholder="0,00"' . $nome . ' value="' . h(is_numeric($valor) ? number_format((float)$valor, 2, ',', '') : $valor) . '"' . $req . '>';
        case 'num':
            return '<input type="text" inputmode="decimal"' . $nome . ' value="' . h(is_numeric($valor) ? sv_num_form($valor) : $valor) . '"' . $req . '>';
        case 'int':
            $dl = $arg ? ' list="dl_' . h($arg) . '"' : '';
            $out = '<input type="number" min="0" step="1"' . $nome . ' value="' . h($valor) . '"' . $dl . $req . '>';
            if ($arg) {
                $out .= '<datalist id="dl_' . h($arg) . '">';
                foreach (sesmt_opcoes($arg) as $o) {
                    $out .= '<option value="' . h($o) . '">';
                }
                $out .= '</datalist>';
            }
            return $out;
        case 'cpf':
            $mostrar = preg_match('/^\d{11}$/', (string)$valor) ? sesmt_cpf_exibir($valor, false) : $valor;
            return '<input type="text" inputmode="numeric" maxlength="14" autocomplete="off"' . $nome . ' value="' . h($mostrar) . '" placeholder="000.000.000-00">';
        case 'empresa':
            if (sesmt_escopo_empresa() !== '') {
                return '<input type="text" readonly' . $nome . ' value="' . h(sesmt_escopo_empresa()) . '" title="Sua empresa: o cadastro é sempre dela">';
            }
            $out = '<input type="text" list="dl_empresas" maxlength="100" autocomplete="off" placeholder="Escolha da lista ou digite"' . $nome . ' value="' . h($valor) . '"' . $req . '>';
            return $out;
        case 'lista':
            $opcoes = $reg === 'colaboradores' && $k === 'funcao' ? sesmt_funcoes_opcoes() : sesmt_opcoes($arg);
            if ($valor !== null && $valor !== '' && !in_array($valor, $opcoes, true) && !($reg === 'colaboradores' && $k === 'funcao' && $valor === '__nova')) {
                array_unshift($opcoes, $valor);
            }
            $out = '<select' . $nome . $req . '><option value="">—</option>';
            foreach ($opcoes as $o) {
                $out .= '<option value="' . h($o) . '"' . ((string)$o === (string)$valor ? ' selected' : '') . '>' . h($o) . '</option>';
            }
            if ($reg === 'colaboradores' && $k === 'funcao') {
                $nova = (string)$valor === '__nova';
                $out .= '<option value="__nova"' . ($nova ? ' selected' : '') . '>+ Adicionar nova função…</option></select>';
                $out .= '<div id="novaFuncaoBox"' . ($nova ? '' : ' hidden') . '><label for="f_funcao_nova">Nova função *</label>'
                    . '<input type="text" name="funcao_nova" id="f_funcao_nova" minlength="2" maxlength="60" value="' . h($nova ? ($_POST['funcao_nova'] ?? '') : '') . '"' . ($nova ? ' required' : ' disabled') . ' placeholder="Digite o nome da função"></div>'
                    . '<span class="dica">Não encontrou? Escolha “Adicionar nova função”. Ela fica disponível ao salvar o colaborador.</span>';
                return $out;
            }
            return $out . '</select>';
        case 'ref':
            $novoColaborador = $reg === 'desvios' && $arg === 'colaboradores' && !empty($GLOBALS['podeEditar']);
            $atributos = $novoColaborador ? ' data-sv-novo-colaborador="' . h(sv_url(['reg'=>'colaboradores','modo'=>'form'])) . '" data-sv-opcoes="' . h(sv_url(['colaborador_opcoes'=>1])) . '" data-sv-obra="' . sesmt_obra_id() . '"' : '';
            $out = '<select' . $nome . $req . $atributos . '><option value="">—</option>';
            foreach (sesmt_opcoes_ref($arg) as $idRef => $rot) {
                $out .= '<option value="' . (int)$idRef . '"' . ((string)$idRef === (string)$valor ? ' selected' : '') . '>' . h($rot) . '</option>';
            }
            if ($novoColaborador) $out .= '<option value="__novo_colaborador">+ Adicionar novo colaborador…</option>';
            return $out . '</select>' . ($novoColaborador ? '<span class="dica" role="status" aria-live="polite" id="svNovoColaboradorStatus"></span><button type="button" class="btn" id="svNovoColaboradorTentar" hidden>Abrir cadastro</button>' : '');
        default:
            return '<input type="text" maxlength="255"' . $nome . ' value="' . h($valor) . '"' . $req . '>';
    }
}

/** Colunas da tabela de um cadastro: [rótulo, função que devolve o HTML, função que devolve o texto (CSV)]. */
function sv_colunas($reg)
{
    $def = sesmt_registros()[$reg];
    $cols = [];
    if ($def['emp'] === 'colab') {
        $cols[] = ['Empresa', function ($r) { return $r['empresa_exib'] !== '' ? '<b>' . h($r['empresa_exib']) . '</b>' : '<span class="nota">—</span>'; },
            function ($r) { return $r['empresa_exib']; }];
    }
    foreach (sesmt_campos_visiveis($reg) as $k => $c) {
        if (empty($c['l'])) {
            continue;
        }
        $cols[] = [$c['rotulo'],
            function ($r) use ($reg, $k, $c) {
                $t = sv_texto_valor($reg, $k, $c, $r);
                if ($t === '') {
                    return '<span class="nota">—</span>';
                }
                $tipo = explode(':', $c['tipo'])[0];
                if ($tipo === 'longo' && mb_strlen($t, 'UTF-8') > 90) {
                    $t = mb_substr($t, 0, 90, 'UTF-8') . '…';
                }
                return $k === 'nome' || $k === 'treinamento' ? '<b>' . h($t) . '</b>' : h($t);
            },
            function ($r) use ($reg, $k, $c) { return sv_texto_valor($reg, $k, $c, $r); }];
    }
    foreach ($def['calc'] as $k => $rotulo) {
        if (in_array($k, $def['calc_rh'] ?? [], true) && !rh_pode_ver_salarios()) {
            continue;
        }
        $cols[] = [$rotulo, function ($r) use ($k) { return sv_farol($r['calc'][$k] ?? ['v' => '']); },
            function ($r) use ($k) { return $r['calc'][$k]['v'] ?? ''; }];
    }
    return $cols;
}

function sv_tem_situacao($reg)
{
    foreach (array_keys(sesmt_registros()[$reg]['calc']) as $k) {
        if (strpos($k, 'situacao') === 0) {
            return true;
        }
    }
    return false;
}

// ----------------------------------------------------------------- ações (POST)

$erros = [];
$valoresForm = null;
$formReg = null;
$formId = 0;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    conferir_csrf();
    $acao = $_POST['acao'] ?? '';
    $reg = $_POST['reg'] ?? '';
    try {
        if (!$podeEditar) {
            throw new InvalidArgumentException('Seu perfil é somente consulta.');
        }
        if ($acao === 'retirar_colaborador') {
            if ($reg !== 'colaboradores') throw new InvalidArgumentException('Cadastro inválido.');
            sv_retirar_colaborador((int)($_POST['id']??0),(string)($_POST['origem']??''),$eu);
            sv_flash('ok','Colaborador retirado da obra. Ficha e documentos mantidos no RH, sem obra.');
            sv_redirecionar(sv_url(['reg'=>'colaboradores','empresa'=>(string)($_POST['empresa']??''),'q'=>(string)($_POST['q']??''),'sit'=>(string)($_POST['sit']??'')]));
        } elseif ($acao === 'doc_colaborador_enviar') {
            $formReg = 'colaboradores';
            $formId = (int)($_POST['id'] ?? 0);
            rhp_documento_enviar($formId, $_POST, $eu, 's');
            sv_flash('ok', 'Documento anexado à ficha.');
            sv_redirecionar(sv_url(['reg' => 'colaboradores', 'modo' => 'form', 'id' => $formId]) . '#docs');
        } elseif ($acao === 'salvar') {
            if (!isset($REG[$reg])) {
                throw new InvalidArgumentException('Cadastro inválido.');
            }
            $formReg = $reg;
            $formId = (int)($_POST['id'] ?? 0);
            if ($reg === 'colaboradores' && !$formId && $cadastroRetorno) {
                list($idSalvo, $erros) = sv_colaborador_salvar_simples($_POST, $eu);
            } else {
                list($idSalvo, $erros) = sesmt_salvar($reg, $formId, $_POST);
            }
            if (!$erros) {
                if ($reg === 'colaboradores' && !$formId && $cadastroRetorno) {
                    header('Content-Type: text/html; charset=utf-8');
                    echo sv_colaborador_retorno_html((int)$idSalvo, $cadastroRetorno); exit;
                }
                sv_flash('ok', 'Registro salvo.');
                sv_redirecionar(sv_url(['reg' => $reg]));
            }
            $valoresForm = $_POST;
        } elseif ($acao === 'excluir') {
            if (!isset($REG[$reg])) {
                throw new InvalidArgumentException('Cadastro inválido.');
            }
            $msg = sesmt_excluir($reg, (int)($_POST['id'] ?? 0));
            sv_flash($msg === '' ? 'ok' : 'erro', $msg === '' ? 'Registro excluído.' : $msg);
            sv_redirecionar(sv_url(['reg' => $reg]));
        } elseif ($acao === 'presenca_lote') {
            list($ok, $ign, $err) = sesmt_salvar_presenca_lote((int)($_POST['treinamento_id'] ?? 0),
                is_array($_POST['colaboradores'] ?? null) ? $_POST['colaboradores'] : [], trim((string)($_POST['obs'] ?? '')));
            if ($err) {
                $erros = $err;
                $formReg = 'presenca';
                $valoresForm = $_POST;
            } else {
                sv_flash('ok', $ok . ' participante(s) incluído(s)' . ($ign ? ', ' . $ign . ' já estava(m) na lista.' : '.'));
                sv_redirecionar(sv_url(['reg' => 'presenca']));
            }
        } elseif ($acao === 'lista_add') {
            sesmt_lista_adicionar($_POST['lista'] ?? '', $_POST['valor'] ?? '');
            sv_flash('ok', 'Valor adicionado à lista.');
            sv_redirecionar(sv_url(['v' => 'listas']) . '#' . rawurlencode((string)($_POST['lista'] ?? '')));
        } elseif ($acao === 'lista_del') {
            sesmt_lista_remover($_POST['lista'] ?? '', $_POST['valor'] ?? '');
            sv_flash('ok', 'Valor removido da lista. Registros que já usavam esse valor continuam como estão.');
            sv_redirecionar(sv_url(['v' => 'listas']) . '#' . rawurlencode((string)($_POST['lista'] ?? '')));
        } elseif ($acao === 'cfg') {
            if (!$ehAdmin) {
                throw new InvalidArgumentException('Somente o administrador altera as configurações.');
            }
            sesmt_cfg_salvar($_POST);
            registrar_global('sesmt_config', ['obra' => obra_atual_id()]);
            sv_flash('ok', 'Configurações salvas.');
            sv_redirecionar(sv_url(['v' => 'config']));
        } elseif ($acao === 'acesso') {
            if (!$ehAdmin) {
                throw new InvalidArgumentException('Somente o administrador libera acessos.');
            }
            sesmt_alterar_acesso((int)($_POST['usuario'] ?? 0), ($_POST['liberar'] ?? '') === '1');
            registrar_global('sesmt_acesso', ['usuario' => (int)($_POST['usuario'] ?? 0), 'liberar' => ($_POST['liberar'] ?? '') === '1']);
            sv_flash('ok', 'Acesso atualizado.');
            sv_redirecionar(sv_url(['v' => 'acessos']));
        } else {
            throw new InvalidArgumentException('Ação inválida.');
        }
    } catch (Throwable $e) {
        $msgErro = $e instanceof InvalidArgumentException ? $e->getMessage() : 'Não foi possível gravar agora. Tente novamente.';
        if (!($e instanceof InvalidArgumentException)) {
            error_log('SESMT: ' . $e->getMessage());
        }
        $erros = [$msgErro];
        if ($formReg === null && in_array($acao, ['lista_add', 'lista_del', 'cfg', 'acesso'], true)) {
            sv_flash('erro', $msgErro);
            $destino = $acao === 'cfg' ? 'config' : ($acao === 'acesso' ? 'acessos' : 'listas');
            sv_redirecionar(sv_url(['v' => $destino]));
        }
    }
}

$flash = $_SESSION['sesmt_flash'] ?? null;
unset($_SESSION['sesmt_flash']);

// ----------------------------------------------------------------- roteamento (GET)

$v = $_GET['v'] ?? '';
$reg = $_GET['reg'] ?? '';
if ($formReg !== null) {
    $reg = $formReg;
}
if ($reg !== '' && !isset($REG[$reg])) {
    $reg = '';
}
// aba escolhida no menu (?g=pessoas): abre o primeiro cadastro dela; "configurar" abre as fontes de dados
$slugAba = function ($nome) { return trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(strtr((string)$nome, ['á' => 'a', 'ã' => 'a', 'â' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ç' => 'c', 'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u', 'Ç' => 'c']))), '-'); };
$g = (string)($_GET['g'] ?? '');
if ($g === 'ocorrencias' && $reg === '' && $formReg === null && $v === '') { $v = 'dashboard'; }   // a aba Ocorrências abre no dashboard
if ($g !== '' && $reg === '' && $formReg === null && $v === '') {
    foreach ($REG as $k => $d) {
        if ($slugAba($d['grupo']) === $g) {
            $reg = $k;
            break;
        }
    }
}
// sem cadastro escolhido: abre Ocorrências (as telas de Painel/Configurar saíram do menu; listas, configurações e acessos só por endereço)
if ($reg === '' && $v === '') { $v = 'dashboard'; }
// a empresa não abre as telas administrativas (listas, configurações, acessos) nem o painel geral: só dashboard e cadastros dela
if (sesmt_escopo_empresa() !== '' && $reg === '' && in_array($v, ['painel', 'listas', 'config', 'acessos'], true)) { $v = 'dashboard'; }
if ($reg === '' && !in_array($v, ['listas', 'config', 'acessos', 'dashboard', 'inspecao', 'equip'], true)) {
    $v = 'painel';
}
// Aberta direto pelo endereço (favorito, link antigo): leva para a mesma tela DENTRO do sistema, sem trocar de "versão".
// Ficam fora: as telas administrativas (?v=listas|config|acessos) e a exportação CSV.
if ($embed === '' && $_SERVER['REQUEST_METHOD'] === 'GET' && !isset($_GET['export']) && !in_array($v, ['listas', 'config', 'acessos'], true)) {
    $q = array_filter(array_intersect_key($_GET, array_flip(['id', 'modo', 'empresa', 'q', 'sit', 'p'])), function ($x) { return is_string($x) && $x !== ''; });
    if ($reg !== '' && isset($REG[$reg]) && $REG[$reg]['grupo'] === 'Pessoas') {
        header('Location: index.php?' . http_build_query(['aba' => 'dp', 'reg' => $reg] + $q));
    } else {
        header('Location: index.php?' . http_build_query(['aba' => 'sesmtocorr'] + ($reg !== '' ? ['reg' => $reg] : (in_array($v, ['inspecao', 'equip'], true) ? ['v' => $v] : [])) + $q));
    }
    exit;
}
$modo = $_GET['modo'] ?? 'lista';
if ($formReg !== null) {
    $modo = 'form';
}

$filtros = [
    'empresa' => trim((string)($_GET['empresa'] ?? '')),
    'q' => trim((string)($_GET['q'] ?? '')),
    'sit' => in_array($_GET['sit'] ?? '', ['critico', 'atencao', 'ok'], true) ? $_GET['sit'] : '',
];

// exportação em CSV (antes de qualquer saída)
if ($reg !== '' && $modo === 'lista' && ($_GET['export'] ?? '') === 'csv') {
    $linhas = sv_listar_com_rh($reg, $filtros, $eu);
    $cols = sv_colunas($reg);
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="sesmt_' . $reg . '_' . sesmt_hoje() . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, array_map(function ($c) { return $c[0]; }, $cols), ';');
    foreach ($linhas as $r) {
        fputcsv($out, array_map(function ($c) use ($r) { return $c[2]($r); }, $cols), ';');
    }
    fclose($out);
    registrar_global('sesmt_exportar', ['cadastro' => $reg, 'linhas' => count($linhas), 'obra' => obra_atual_id()]);
    exit;
}

// ----------------------------------------------------------------- layout

$titulo = $reg !== '' ? $REG[$reg]['titulo'] : ['dashboard' => 'Dashboard de ocorrências', 'inspecao' => 'Inspeção de frentes de serviço', 'equip' => 'Equipamentos — documentos e checklist', 'painel' => 'Painel SESMT', 'listas' => 'Fontes de dados', 'config' => 'Configurações', 'acessos' => 'Acessos'][$v];
pagina_inicio($titulo . ' · SESMT GERAL', true);
// mesma aparência do sistema: cores da obra e faixa "← Todas as obras" no topo
$corP = cor_segura($obra['cor_primaria'] ?? '', global_ler('cor_primaria', '#d97706'));
$corS = cor_segura($obra['cor_secundaria'] ?? '', global_ler('cor_secundaria', '#111827'));
echo '<style>body{--marca:' . h($corP) . ';--marca2:' . h($corS) . '}</style>';
if ($embed !== '') {   // dentro do sistema: sem topo, faixa nem menu (o sistema já tem os dele)
    echo '<style>.obra-contexto,header.topo,.sidebar,.sidebar-toggle{display:none!important}html,body{background:transparent!important;min-height:0!important}body{padding:0!important}main.admin{margin:0!important;max-width:none!important;padding:0 2px 24px!important;min-height:0!important}</style>';
} else {
    echo '<div class="obra-contexto"><a href="obras.php">← Todas as obras</a><span>' . h($obra['nome']) . '</span>' . ($ehAdmin ? '<a href="admin.php">Administrar obra</a>' : '') . '</div>';
}

// Abas (menu) = grupos do SESMT; sub-abas (tela principal) = cadastros do grupo aberto.
$grupos = [];
foreach ($REG as $k => $d) {
    $grupos[$d['grupo']][$k] = $d['titulo'];
}
$ehConfig = $reg === '' && in_array($v, ['listas', 'config', 'acessos'], true);
$abaAtual = $ehConfig ? 'configurar' : ($reg !== '' ? $slugAba($REG[$reg]['grupo']) : (in_array($v, ['dashboard', 'inspecao', 'equip'], true) ? 'ocorrencias' : 'painel'));
$subAbas = [];   // [rótulo, url, ativa]
if ($reg !== '' || in_array($v, ['dashboard', 'inspecao', 'equip'], true)) {
    $grupoAtual = $reg === '' ? 'Ocorrências' : $REG[$reg]['grupo'];
    if ($grupoAtual === 'Ocorrências') {
        $subAbas[] = ['Dashboard', sv_url(['v' => 'dashboard']), $v === 'dashboard'];
        $subAbas[] = ['Inspeção de frentes', sv_url(['v' => 'inspecao']), $v === 'inspecao'];
        $subAbas[] = ['Equipamentos', sv_url(['v' => 'equip']), $v === 'equip'];
    }
    foreach ($grupos[$grupoAtual] as $k => $rot) {
        $subAbas[] = [$rot, sv_url(['reg' => $k]), $reg === $k];
    }
} elseif ($ehConfig) {
    $subAbas[] = ['Fontes de dados (listas)', sv_url(['v' => 'listas']), $v === 'listas'];
    $subAbas[] = ['Configurações', sv_url(['v' => 'config']), $v === 'config'];
    if ($ehAdmin) {
        $subAbas[] = ['Acessos', sv_url(['v' => 'acessos']), $v === 'acessos'];
    }
}
function sv_botao($rotulo, $url, $ativo)
{
    return '<button type="button" class="' . ($ativo ? 'ativa' : '') . '" onclick="location.href=\'' . h($url) . '\'">' . h($rotulo) . '</button>';
}
$botoesSesmt = '<button type="button" class="' . ($abaAtual === 'ocorrencias' ? 'ativa' : '') . '" onclick="location.href=\'index.php?aba=sesmtocorr\'">Ocorrências</button>';
$grupoSesmt = menu_pagina_grupo('sesmt', '✚', 'SESMT GERAL', $botoesSesmt);
?>
<style>
.sv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px 16px}
.sv-grid .full{grid-column:1/-1}
.rh-previa{margin:16px 0 4px;border:1px solid var(--borda,#d8dee6);border-radius:10px;padding:12px 14px;background:var(--cartao,#f8fafc)}
.rh-previa-cab{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin-bottom:8px}
.rh-tab{width:100%;max-width:560px}.rh-tab td.n{text-align:right;white-space:nowrap}
.rh-tab tr.rh-grupo td{font-weight:700;font-size:12px;letter-spacing:.03em;text-transform:uppercase;color:var(--fg3,#667);padding-top:10px}
.rh-tab tfoot td{border-top:2px solid var(--borda,#cbd2db)}
.sv-campo{display:flex;flex-direction:column;gap:4px;min-width:0}
.sv-campo label{font-size:.78rem;font-weight:700;color:var(--fg2)}
.sv-campo label .obrig{color:var(--vermelho)}
.sv-campo input,.sv-campo select,.sv-campo textarea{padding:7px 9px;border:1px solid var(--linha-forte);border-radius:6px;background:var(--bg);color:var(--fg);font:inherit;font-size:.9rem;min-width:0;width:100%;box-sizing:border-box}
.sv-campo input[type=checkbox]{width:auto;padding:0}
a.btn{display:inline-block;text-decoration:none;color:var(--fg)}
a.btn.primario{color:#fff}
.sv-campo .dica{font-size:.74rem;color:var(--fg2)}
.sv-erros{margin:0 0 14px;padding:10px 14px;border:1px solid var(--vermelho);border-radius:6px;color:var(--vermelho);background:var(--card)}
.sv-erros ul{margin:4px 0 0 18px;padding:0}
.sv-ajuda{margin:0 0 12px;color:var(--fg2);max-width:80ch}
.sv-acoes{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:14px}
.sv-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.sv-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 4px 3px 10px;border:1px solid var(--linha-forte);border-radius:14px;font-size:.84rem;background:var(--card)}
.sv-chip form{display:inline;margin:0}
.sv-chip button{border:0;background:none;cursor:pointer;color:var(--fg2);font-size:1rem;line-height:1;padding:0 6px}
.sv-pag{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:12px}
.sv-pag a{padding:4px 10px;border:1px solid var(--linha-forte);border-radius:6px;text-decoration:none;color:var(--fg)}
.sv-pag a.atual{background:var(--fg);color:var(--bg)}
.sv-presenca{max-height:340px;overflow:auto;border:1px solid var(--linha);border-radius:6px;padding:6px 10px}
.sv-presenca label{display:flex;gap:8px;align-items:center;padding:3px 0;font-size:.88rem}
.sv-presenca .emp{font-weight:700;margin-top:8px;color:var(--fg2);font-size:.78rem;letter-spacing:.03em}
.sv-tabela-pequena td,.sv-tabela-pequena th{white-space:nowrap}
.sv-subabas{margin:0 0 14px;display:flex;flex-wrap:wrap;gap:0;max-width:100%}
.sdv-med{display:grid;grid-template-columns:150px 1fr auto;gap:6px 10px;align-items:end;padding:8px 10px;border:1px solid var(--linha);border-radius:8px;margin-bottom:8px;background:var(--card)}
.sdv-med label{display:flex;flex-direction:column;gap:3px;font-size:.74rem;font-weight:700;color:var(--fg2)}.sdv-med label.d{grid-column:1/-1}
.sdv-med input,.sdv-med textarea{padding:6px 8px;border:1px solid var(--linha-forte);border-radius:6px;background:var(--bg);color:var(--fg);font:inherit;font-size:.88rem;font-weight:400;width:100%;box-sizing:border-box}
.sdv-med-x{min-width:34px;font-size:1.1rem;line-height:1}
.sdv-fotos{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;margin:10px 0}
.sdv-foto{border:1px solid var(--linha);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--card);font-size:.84rem}
.sdv-foto img{width:100%;height:150px;object-fit:cover;border-radius:5px;display:block;background:var(--bg)}
.sdv-foto label{display:flex;flex-direction:column;gap:2px;font-size:.72rem;font-weight:700;color:var(--fg2)}
.sdv-foto input{padding:5px 7px;border:1px solid var(--linha-forte);border-radius:5px;background:var(--bg);color:var(--fg);font:inherit;font-size:.84rem;font-weight:400;min-width:0}
.sdv-foto-lin{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.sdv-insp-tit{margin:14px 0 2px;font-size:.92rem}
@media(max-width:600px){.sdv-med{grid-template-columns:1fr auto}.sdv-med label.t{grid-column:1/-1;order:3}}
.sv-subabas .seg{max-width:100%}
</style>
<header class="topo">
  <div class="marca"><span class="marca-sigla">SST</span><div><h1>SESMT GERAL</h1>
    <div class="arquivo"><span class="ponto ok"></span><?= h($obra['nome']) ?> · segurança e saúde do trabalho</div>
    <div class="usuario"><span><?= h(usuario_rotulo_empresa($eu)) ?></span><?php if ($ehAdmin): ?><a href="admin.php">Administração</a><?php endif; ?><a href="sair.php">Sair</a></div></div></div>
</header>
<button class="sidebar-toggle" id="sidebarToggle" aria-label="Menu">☰</button>
<aside class="sidebar" id="sidebar"><nav class="sidebar-nav">
<?= menu_paginas_html($eu, ui_ocultos_usuario($eu), '', $grupoSesmt) ?>
</nav></aside>
<main class="admin">
<?php if ($subAbas && $embed !== 'p'): ?><div class="sv-subabas"><div class="seg" role="tablist" aria-label="Cadastros de <?= h($ehConfig ? 'Configurar' : ($reg !== '' ? $REG[$reg]['grupo'] : 'Ocorrências')) ?>"><?php foreach ($subAbas as $sa) { echo sv_botao($sa[0], $sa[1], $sa[2]); } ?></div></div><?php endif; ?>
<?php if ($flash): ?><div class="faixa <?= $flash[0] === 'ok' ? 'ok-faixa' : '' ?>"><?= h($flash[1]) ?></div><?php endif; ?>
<?php if ($erros && $modo !== 'form'): ?><div class="faixa"><?= h(implode(' ', $erros)) ?></div><?php endif; ?>

<?php
// ================================================================= PAINEL
if ($reg === '' && $v === 'painel'):
    $P = sesmt_painel();
    $A = $P['acid'];
    $tile = function ($rot, $val, $sub, $cor) {
        return '<div class="tile" style="--c:' . $cor . '"><div class="rot"><span>' . h($rot) . '</span></div><div class="val">' . $val . '</div><div class="sub">' . h($sub) . '</div></div>';
    };
    $irregAso = $P['aso']['vencidos'] + $P['aso']['sem_aso'];
    $pctMeta = $A['dias_sem'] !== null && $A['meta'] > 0 ? min(100, round($A['dias_sem'] / $A['meta'] * 100)) : 100;
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2>Painel SESMT</h2><span class="nota">Indicadores calculados com os cadastros da obra. Atualizado em <?= h(sesmt_fmt_data($P['hoje'])) ?> (horário de Brasília).</span></div></div>
    <div class="tiles">
      <?= $tile('Colaboradores ativos', (int)$P['colab_ativos'], 'de ' . (int)$P['colab_total'] . ' cadastrados', 'var(--fg)') ?>
      <?= $tile('Dias sem acidente', $A['dias_sem'] === null ? '—' : (int)$A['dias_sem'], $A['dias_sem'] === null ? 'nenhum acidente registrado' : 'meta de ' . (int)$A['meta'] . ' dias (' . $pctMeta . '%)', 'var(--verde)') ?>
      <?= $tile('Acidentes no ano', (int)$A['ano'], (int)$A['afastamento'] . ' com afastamento', $A['ano'] ? 'var(--vermelho)' : 'var(--verde)') ?>
      <?= $tile('ASO irregular', $irregAso, $P['aso']['vencidos'] . ' vencido(s) · ' . $P['aso']['sem_aso'] . ' sem ASO', $irregAso ? 'var(--vermelho)' : 'var(--verde)') ?>
      <?= $tile('Treinamentos vencidos', (int)$P['trein']['vencidos'], (int)$P['trein']['a_vencer'] . ' a vencer em 30 dias', $P['trein']['vencidos'] ? 'var(--vermelho)' : 'var(--verde)') ?>
      <?= $tile('Não conformidades abertas', (int)$P['nc_pendentes'], 'das auditorias registradas', $P['nc_pendentes'] ? 'var(--amarelo)' : 'var(--verde)') ?>
    </div>
    <?php if ($A['dias_sem'] !== null): ?><div style="margin-top:12px"><div class="barra" title="<?= (int)$pctMeta ?>%"><i style="width:<?= (int)$pctMeta ?>%"></i></div>
      <span class="nota">Último acidente em <?= h(sesmt_fmt_data($A['ultimo'])) ?>.</span></div><?php endif; ?>
  </section>

  <section class="bloco">
    <div class="bloco-cab"><div><h2>Pendências e vencimentos</h2><span class="nota">Clique no número para abrir só os itens daquela situação.</span></div></div>
    <div class="tabela-rolagem"><table class="sv-tabela-pequena">
      <thead><tr><th>Controle</th><th class="n">Críticos / vencidos</th><th class="n">Atenção / a vencer</th><th class="n">Em dia</th></tr></thead>
      <tbody>
        <tr><td><b>ASO dos colaboradores ativos</b></td>
          <td class="n"><?= $P['aso']['vencidos'] ? '<a href="' . h(sv_url(['reg' => 'aso', 'sit' => 'critico'])) . '"><span class="farol f-vermelho">' . (int)$P['aso']['vencidos'] . '</span></a>' : 0 ?> <span class="nota">+ <?= (int)$P['aso']['sem_aso'] ?> sem ASO</span></td>
          <td class="n"><?= $P['aso']['a_vencer'] ? '<a href="' . h(sv_url(['reg' => 'aso', 'sit' => 'atencao'])) . '"><span class="farol f-amarelo">' . (int)$P['aso']['a_vencer'] . '</span></a>' : 0 ?></td><td class="n"><?= (int)$P['aso']['validos'] ?></td></tr>
        <tr><td><b>Treinamentos</b></td>
          <td class="n"><?= $P['trein']['vencidos'] ? '<a href="' . h(sv_url(['reg' => 'treinamentos', 'sit' => 'critico'])) . '"><span class="farol f-vermelho">' . (int)$P['trein']['vencidos'] . '</span></a>' : 0 ?></td>
          <td class="n"><?= $P['trein']['a_vencer'] ? '<a href="' . h(sv_url(['reg' => 'treinamentos', 'sit' => 'atencao'])) . '"><span class="farol f-amarelo">' . (int)$P['trein']['a_vencer'] . '</span></a>' : 0 ?></td><td class="n"><?= (int)$P['trein']['validos'] ?></td></tr>
        <?php foreach ($P['alertas'] as $a): ?>
        <tr><td><?= h($a['rotulo']) ?></td>
          <td class="n"><?= $a['n']['vermelho'] ? '<a href="' . h(sv_url(['reg' => $a['reg'], 'sit' => 'critico'])) . '"><span class="farol f-vermelho">' . (int)$a['n']['vermelho'] . '</span></a>' : 0 ?></td>
          <td class="n"><?= $a['n']['amarelo'] ? '<a href="' . h(sv_url(['reg' => $a['reg'], 'sit' => 'atencao'])) . '"><span class="farol f-amarelo">' . (int)$a['n']['amarelo'] . '</span></a>' : 0 ?></td>
          <td class="n"><?= (int)$a['n']['verde'] ?></td></tr>
        <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>

  <section class="bloco">
    <div class="bloco-cab"><div><h2>Por empresa</h2><span class="nota">Colaboradores ativos e pendências de cada empresa. Cadastre a empresa de cada colaborador em Colaboradores.</span></div></div>
    <?php if (!$P['por_empresa']): ?><div class="faixa" style="margin:0">Nenhum colaborador cadastrado ainda. Comece por <a href="<?= h(sv_url(['reg' => 'colaboradores', 'modo' => 'form'])) ?>">Colaboradores</a>.</div>
    <?php else: ?><div class="tabela-rolagem"><table class="sv-tabela-pequena">
      <thead><tr><th>Empresa</th><th class="n">Ativos</th><th class="n">ASO vencido</th><th class="n">Sem ASO</th><th class="n">Treinamento vencido</th><th class="n">Acidentes no ano</th><th class="n">Advertências no ano</th></tr></thead>
      <tbody><?php foreach ($P['por_empresa'] as $emp => $x): ?>
        <tr><td><b><?= h($emp) ?></b></td><td class="n"><a href="<?= h(sv_url(['reg' => 'colaboradores', 'empresa' => $emp])) ?>"><?= (int)$x['ativos'] ?></a></td>
          <td class="n"><?= $x['aso'] ? '<span class="farol f-vermelho">' . (int)$x['aso'] . '</span>' : 0 ?></td>
          <td class="n"><?= $x['sem_aso'] ? '<span class="farol f-amarelo">' . (int)$x['sem_aso'] . '</span>' : 0 ?></td>
          <td class="n"><?= $x['trein'] ? '<span class="farol f-vermelho">' . (int)$x['trein'] . '</span>' : 0 ?></td>
          <td class="n"><?= (int)$x['acid'] ?></td><td class="n"><?= (int)$x['adv'] ?></td></tr>
      <?php endforeach; ?></tbody>
    </table></div><?php endif; ?>
  </section>

  <section class="bloco">
    <div class="bloco-cab"><div><h2>Taxas de acidentes no ano</h2><span class="nota">Estimativa com base na jornada e nos dias trabalhados de Configurações.</span></div></div>
    <div class="tiles">
      <?= $tile('Taxa de frequência (TF)', $A['tf'] === null ? '—' : sesmt_fmt_num($A['tf'], 2), 'acidentes com afastamento × 1.000.000 ÷ horas trabalhadas', 'var(--fg)') ?>
      <?= $tile('Taxa de gravidade (TG)', $A['tg'] === null ? '—' : sesmt_fmt_num($A['tg'], 2), 'dias perdidos × 1.000.000 ÷ horas trabalhadas', 'var(--fg)') ?>
      <?= $tile('Horas trabalhadas (estimadas)', sesmt_fmt_num($A['horas']), $P['colab_ativos'] . ' ativos × ' . $P['cfg']['jornada'] . ' h × ' . $P['cfg']['dias_mes'] . ' dias × ' . (int)substr($P['hoje'], 5, 2) . ' mês(es)', 'var(--fg)') ?>
      <?= $tile('Dias perdidos', (int)$A['dias_perdidos'], 'soma dos afastamentos do ano', 'var(--fg)') ?>
    </div>
  </section>

<?php
// ================================================================= FONTES DE DADOS
elseif ($reg === '' && $v === 'dashboard'):
    $OC = sesmt_ocorrencias_dados();
    $escDash = sesmt_escopo_empresa();
    $urlsOc = [];
    foreach ($OC as $i => $o) { $OC[$i]['url'] = sv_url(['reg' => $o['reg'], 'modo' => 'form', 'id' => $o['id']]); }
?>
  <section class="bloco" id="dashOc">
    <div class="bloco-cab"><div><h2>Dashboard de ocorrências<?= $escDash !== '' ? ' — ' . h($escDash) : '' ?></h2>
      <span class="nota"><?= $escDash !== '' ? 'Só as ocorrências da sua empresa.' : 'Visão geral de todas as empresas.' ?> Clique nas barras, nos tipos ou nos números da matriz para filtrar. Tratada = acidente concluído ou desvio/incidente com data de conclusão.</span></div>
      <?php if ($podeEditar): ?><div class="sv-acoes" style="margin:0"><a class="btn primario" href="<?= h(sv_url(['reg' => 'acidentes', 'modo' => 'form'])) ?>">+ Acidente</a><a class="btn primario" href="<?= h(sv_url(['reg' => 'desvios', 'modo' => 'form'])) ?>">+ Desvio / incidente</a></div><?php endif; ?></div>
    <div class="barra-filtros" id="dcFiltros">
      <label>Empresa<select id="dcEmp"><option value="">Todas as empresas</option></select></label>
      <label>Ocorrência<select id="dcFam"><option value="">Todas</option><option>Acidente</option><option>Incidente</option><option>Desvio</option></select></label>
      <label>Situação<select id="dcSit"><option value="">Todas</option><option>Tratada</option><option>Pendente</option><option>Atrasada</option></select></label>
      <label>Tipo<select id="dcTipo"><option value="">Todos</option></select></label>
      <label>De<input type="date" id="dcDe"></label><label>Até<input type="date" id="dcAte"></label>
      <button type="button" class="btn" id="dcLimpar">Limpar filtros</button>
    </div>
    <div class="tiles" id="dcTiles"></div>
    <div id="dcInsights" class="sv-ajuda" style="margin:10px 0"></div>
    <div class="dc-graficos">
      <div class="dc-cx"><h3>Ocorrências por empresa <small>tratadas × pendentes</small></h3><div class="dc-c"><canvas id="dcEmpresas"></canvas></div></div>
      <div class="dc-cx"><h3>Por tipo de ocorrência <small>acidente, incidente ou desvio · tipo</small></h3><div class="dc-c"><canvas id="dcTipos"></canvas></div></div>
      <div class="dc-cx"><h3>Evolução por mês</h3><div class="dc-c"><canvas id="dcMeses"></canvas></div></div>
    </div>
    <h3 style="margin:16px 0 6px">Matriz empresa × tipo <small class="nota">(quantidade de ocorrências; clique para filtrar)</small></h3>
    <div class="tabela-rolagem"><table class="sv-tabela-pequena" id="dcMatriz"></table></div>
    <h3 style="margin:16px 0 6px">Ocorrências <small class="nota" id="dcQtd"></small></h3>
    <div class="tabela-rolagem"><table class="sv-tabela-pequena" id="dcLista"></table></div>
  </section>
  <style>
  .dc-graficos{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;margin-top:8px}
  .dc-cx{border:1px solid var(--linha);border-radius:10px;padding:10px 12px;background:var(--card)}
  .dc-cx h3{margin:0 0 6px;font-size:.95rem}.dc-cx h3 small{font-weight:400;color:var(--fg2);font-size:.75rem}
  .dc-c{position:relative;height:260px}
  #dcMatriz td.dc-cel{cursor:pointer;text-align:center}#dcMatriz td.dc-cel:hover{background:var(--linha)}
  #dcLista tr.dc-linha{cursor:pointer}
  .dc-sit{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.78rem;font-weight:700;color:#fff}
  .dc-Tratada{background:#16a34a}.dc-Pendente{background:#d97706}.dc-Atrasada{background:#dc2626}
  </style>
  <script src="chart.umd.js"></script>
  <script>
  (function () {
    var DADOS = <?= json_encode($OC, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
    var ESC = <?= json_encode($escDash, JSON_UNESCAPED_UNICODE) ?>;
    var COR = { Tratada: '#16a34a', Pendente: '#d97706', Atrasada: '#dc2626' }, SITS = ['Tratada', 'Pendente', 'Atrasada'];
    var f = { emp: '', fam: '', sit: '', tipo: '', de: '', ate: '' }, gr = {};
    var $ = function (id) { return document.getElementById(id); };
    var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var dbr = function (iso) { return iso ? iso.split('-').reverse().join('/') : '—'; };
    var uniq = function (k) { return Array.from(new Set(DADOS.map(function (d) { return d[k]; }))).sort(); };
    var rotTipo = function (d) { return d.familia + ' · ' + d.tipo; };
    function preencher() {
      if ($('dcEmp')) uniq('empresa').forEach(function (e) { $('dcEmp').insertAdjacentHTML('beforeend', '<option>' + esc(e) + '</option>'); });
      Array.from(new Set(DADOS.map(rotTipo))).sort().forEach(function (t) { $('dcTipo').insertAdjacentHTML('beforeend', '<option>' + esc(t) + '</option>'); });
    }
    function passa(d, ignorar) {
      return (ignorar === 'emp' || !f.emp || d.empresa === f.emp) && (!f.fam || d.familia === f.fam) && (!f.sit || d.situacao === f.sit) &&
        (!f.tipo || rotTipo(d) === f.tipo) && (!f.de || d.data >= f.de) && (!f.ate || d.data <= f.ate);
    }
    function contar(lista, chave) {
      var m = {}; lista.forEach(function (d) { var k = chave(d); (m[k] = m[k] || { Tratada: 0, Pendente: 0, Atrasada: 0, total: 0 }); m[k][d.situacao]++; m[k].total++; }); return m;
    }
    function barras(id, m, ordemChave, ao) {
      var chaves = Object.keys(m).sort(ordemChave || function (a, b) { return m[b].total - m[a].total || a.localeCompare(b); });
      var cfg = { type: 'bar', data: { labels: chaves, datasets: SITS.map(function (s) { return { label: s, data: chaves.map(function (k) { return m[k][s]; }), backgroundColor: COR[s], stack: 'a' }; }) },
        options: { responsive: true, maintainAspectRatio: false, indexAxis: id === 'dcTipos' ? 'y' : 'x', onClick: function (e, els) { if (els.length && ao) ao(chaves[els[0].index]); },
          scales: { x: { stacked: true, ticks: { precision: 0 } }, y: { stacked: true, ticks: { precision: 0 } } }, plugins: { legend: { position: 'bottom' } } } };
      if (gr[id]) gr[id].destroy();
      gr[id] = new Chart($(id), cfg);
    }
    function desenhar() {
      var L = DADOS.filter(function (d) { return passa(d); });
      var t = L.length, tr = L.filter(function (d) { return d.situacao === 'Tratada'; }).length, at = L.filter(function (d) { return d.situacao === 'Atrasada'; }).length, pe = t - tr - at;
      var tile = function (r, v, s, c) { return '<div class="tile" style="--c:' + c + '"><div class="rot"><span>' + r + '</span></div><div class="val">' + v + '</div><div class="sub">' + s + '</div></div>'; };
      $('dcTiles').innerHTML = tile('Ocorrências', t, 'no filtro atual', 'var(--fg)') + tile('Tratadas', tr, t ? Math.round(tr / t * 100) + '% do total' : '—', '#16a34a') +
        tile('Pendentes', pe, 'dentro do prazo ou sem prazo', '#d97706') + tile('Atrasadas', at, 'prazo vencido sem conclusão', at ? '#dc2626' : '#16a34a');
      // insights
      var ins = [];
      if (!t) ins.push('Nenhuma ocorrência no filtro escolhido.');
      else {
        var porEmp = contar(L, function (d) { return d.empresa; }), emps = Object.keys(porEmp);
        var pior = emps.slice().sort(function (a, b) { return (porEmp[b].Pendente + porEmp[b].Atrasada) - (porEmp[a].Pendente + porEmp[a].Atrasada); })[0];
        if (emps.length > 1 && (porEmp[pior].Pendente + porEmp[pior].Atrasada) > 0) ins.push('<b>' + esc(pior) + '</b> tem mais ocorrências sem tratar: ' + (porEmp[pior].Pendente + porEmp[pior].Atrasada) + ' de ' + porEmp[pior].total + '.');
        var porTipo = contar(L, rotTipo), tp = Object.keys(porTipo).sort(function (a, b) { return porTipo[b].total - porTipo[a].total; })[0];
        ins.push('Tipo mais frequente: <b>' + esc(tp) + '</b> (' + porTipo[tp].total + ' ocorrência(s), ' + Math.round(porTipo[tp].total / t * 100) + '%).');
        if (at) ins.push('<b>' + at + '</b> ocorrência(s) com o prazo da ação vencido: priorize o tratamento.');
        var ac = L.filter(function (d) { return d.familia === 'Acidente'; }).length;
        if (ac) ins.push('<b>' + ac + '</b> acidente(s) registrado(s)' + (L.filter(function (d) { return d.familia === 'Acidente' && d.situacao !== 'Tratada'; }).length ? ', com acidente ainda não concluído.' : ', todos concluídos.'));
        ins.push('Índice de tratamento: <b>' + Math.round(tr / t * 100) + '%</b>.');
      }
      $('dcInsights').innerHTML = ins.map(function (x) { return '• ' + x; }).join('<br>');
      // gráficos (empresa ignora o próprio filtro de empresa para comparar)
      var Lemp = DADOS.filter(function (d) { return passa(d, 'emp'); });
      barras('dcEmpresas', contar(Lemp, function (d) { return d.empresa; }), null, function (e) { f.emp = f.emp === e ? '' : e; if ($('dcEmp')) $('dcEmp').value = f.emp; desenhar(); });
      barras('dcTipos', contar(L, rotTipo), null, function (tp) { f.tipo = f.tipo === tp ? '' : tp; $('dcTipo').value = f.tipo; desenhar(); });
      var porMes = contar(L, function (d) { return d.data ? d.data.slice(0, 7) : 'sem data'; });
      barras('dcMeses', porMes, function (a, b) { return a.localeCompare(b); });
      // matriz empresa x tipo
      var tipos = Array.from(new Set(L.map(rotTipo))).sort(), emps2 = Array.from(new Set(L.map(function (d) { return d.empresa; }))).sort();
      var h = '<thead><tr><th>Empresa</th>' + tipos.map(function (x) { return '<th class="n">' + esc(x) + '</th>'; }).join('') + '<th class="n">Total</th><th class="n">Não tratadas</th></tr></thead><tbody>';
      emps2.forEach(function (e) {
        var le = L.filter(function (d) { return d.empresa === e; });
        h += '<tr><td><b>' + esc(e) + '</b></td>' + tipos.map(function (x) { var n = le.filter(function (d) { return rotTipo(d) === x; }).length; return '<td class="dc-cel" data-e="' + esc(e) + '" data-t="' + esc(x) + '">' + (n || '') + '</td>'; }).join('') +
          '<td class="n"><b>' + le.length + '</b></td><td class="n">' + le.filter(function (d) { return d.situacao !== 'Tratada'; }).length + '</td></tr>';
      });
      $('dcMatriz').innerHTML = h + '</tbody>';
      // lista
      $('dcQtd').textContent = '(' + L.length + ')';
      $('dcLista').innerHTML = '<thead><tr><th>Data</th><th>Empresa</th><th>Colaborador</th><th>Ocorrência</th><th>Tipo</th><th>Gravidade</th><th>Situação</th><th>Detalhe</th></tr></thead><tbody>' +
        L.slice(0, 200).map(function (d) { return '<tr class="dc-linha" data-u="' + esc(d.url) + '"><td>' + dbr(d.data) + '</td><td>' + esc(d.empresa) + '</td><td>' + esc(d.colaborador) + '</td><td>' + esc(d.familia) + '</td><td>' + esc(d.tipo) + '</td><td>' + esc(d.gravidade) + '</td><td><span class="dc-sit dc-' + d.situacao + '">' + d.situacao + '</span></td><td>' + esc(d.detalhe) + (d.descricao ? ' · ' + esc(d.descricao) : '') + '</td></tr>'; }).join('') + '</tbody>';
    }
    preencher();
    var liga = function (id, k) { var el = $(id); if (el) el.addEventListener('change', function () { f[k] = el.value; desenhar(); }); };
    liga('dcEmp', 'emp'); liga('dcFam', 'fam'); liga('dcSit', 'sit'); liga('dcTipo', 'tipo'); liga('dcDe', 'de'); liga('dcAte', 'ate');
    $('dcLimpar').addEventListener('click', function () { f = { emp: '', fam: '', sit: '', tipo: '', de: '', ate: '' }; ['dcEmp', 'dcFam', 'dcSit', 'dcTipo', 'dcDe', 'dcAte'].forEach(function (i) { if ($(i)) $(i).value = ''; }); desenhar(); });
    $('dcMatriz').addEventListener('click', function (e) { var c = e.target.closest('td.dc-cel'); if (!c || !c.textContent) return; f.emp = c.dataset.e; f.tipo = c.dataset.t; if ($('dcEmp')) $('dcEmp').value = f.emp; $('dcTipo').value = f.tipo; desenhar(); });
    $('dcLista').addEventListener('click', function (e) { var r = e.target.closest('tr.dc-linha'); if (r) location.href = r.dataset.u; });
    desenhar();
  })();
  </script>
<?php
// ================================================================= INSPEÇÃO DE FRENTES (relatório automático)
elseif ($reg === '' && $v === 'inspecao'):
?>
  <section class="bloco" id="inspApp"><div class="nota">Carregando as inspeções…</div></section>
  <script>window.INSP_CFG = { csrf: <?= json_encode($csrf) ?>, obra: <?= json_encode((string)$obra['nome']) ?>, cliente: <?= json_encode((string)($obra['cliente'] ?? '')) ?>, hoje: <?= json_encode(sesmt_hoje()) ?>, abrir: <?= (int)($_GET['id'] ?? 0) ?> };</script>
  <script src="sesmt_inspecao.js?v=<?= (int)@filemtime(__DIR__ . '/sesmt_inspecao.js') ?>"></script>
<?php
elseif ($reg === '' && $v === 'equip'):
?>
  <section class="bloco" id="seqApp"><div class="nota">Carregando os equipamentos…</div></section>
  <style>
  .seq-barra{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;margin:6px 0 12px}.seq-barra label{display:flex;flex-direction:column;gap:3px;font-size:.76rem;font-weight:700;color:var(--fg2)}
  .seq-barra input{padding:6px 9px;border:1px solid var(--linha-forte);border-radius:6px;background:var(--bg);color:var(--fg);font:inherit;font-size:.88rem}.seq-esp{flex:1}
  .seq-tiles{margin-bottom:14px}
  .seq-chips{display:flex;flex-wrap:wrap;gap:4px}.seq-chip{font-size:.72rem;font-weight:700;padding:2px 7px;border-radius:9px;border:1px solid transparent}
  .seq-chip.vd,.seq-sel.vd{background:#dcfce7;color:#166534}.seq-chip.vm,.seq-sel.vm{background:#fee2e2;color:#991b1b}.seq-chip.am,.seq-sel.am{background:#fef3c7;color:#92400e}
  .seq-chip.cz{background:transparent;color:var(--fg2);border-color:var(--linha-forte);text-decoration:line-through}.seq-sel.cz{background:var(--bg);color:var(--fg2);border:1px solid var(--linha-forte)}
  .seq-sel{display:inline-block;font-size:.72rem;font-weight:800;padding:2px 8px;border-radius:9px;white-space:nowrap}
  .seq-link{border:0;background:none;color:var(--acento,#2563eb);cursor:pointer;padding:2px 0;font:inherit;font-size:.78rem;text-decoration:underline}
  .seq-acoes{display:flex;flex-wrap:wrap;gap:6px}.seq-docform{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:flex-end;margin-top:10px;padding:10px;border:1px dashed var(--linha,#d0d5dd);border-radius:8px;background:var(--card,#fff)}.seq-docform>b{flex-basis:100%;font-size:.85rem}.seq-docform label{display:flex;flex-direction:column;gap:3px;font-size:.78rem;min-width:150px;flex:1 1 150px}.seq-docform input,.seq-docform select{max-width:100%}.seq-x{color:#b42318}.seq-docbtn{margin-top:6px;font-size:.78rem;padding:4px 10px}.seq-docdlg{border:0;border-radius:12px;padding:0;width:min(560px,94vw);max-height:92vh;background:var(--card,#fff);color:var(--fg,#111);box-shadow:0 20px 50px rgba(0,0,0,.35)}.seq-docdlg::backdrop{background:rgba(15,23,42,.45)}.seq-docdlg .seq-docform{margin:0;border:0;padding:16px 18px}.seq-docdlg-cab{flex-basis:100%;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.seq-docdlg-cab b{font-size:1rem}.seq-docdlg-cab .btn{margin-left:auto}.seq-docdlg-rod{flex-basis:100%;display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap}.seq-docdlg-rod .seq-df-st{margin-right:auto}.seq-df-arq{flex-basis:100%!important}.seq-tab td{white-space:normal!important;vertical-align:top}.seq-docs>td{background:var(--bg)}
  .seq-ficha{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px 14px;margin:8px 0 14px}
  .seq-ficha label{display:flex;flex-direction:column;gap:3px;font-size:.76rem;font-weight:700;color:var(--fg2)}
  .seq-ficha input,.seq-ficha textarea,.seq-obs,.seq-foto input{padding:6px 9px;border:1px solid var(--linha-forte);border-radius:6px;background:var(--bg);color:var(--fg);font:inherit;font-size:.88rem;font-weight:400;min-width:0;box-sizing:border-box}
  .seq-ficha.seq-txt{grid-template-columns:1fr 1fr}.seq-ficha-inf{display:flex;flex-direction:column;justify-content:flex-end}
  .seq-itens-cab,.seq-fotos-cab{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:10px 0 8px}
  .seq-item{display:grid;grid-template-columns:1fr auto;gap:6px 12px;padding:8px 10px;border:1px solid var(--linha);border-left:4px solid var(--linha-forte);border-radius:7px;margin-bottom:6px;background:var(--card)}
  .seq-item.ok{border-left-color:#16a34a}.seq-item.nc{border-left-color:#dc2626}.seq-item.na{border-left-color:#98a2b3}
  .seq-item-t{display:flex;gap:10px;align-items:flex-start}.seq-item-t .n{font-weight:800;color:var(--fg2);min-width:22px}.seq-item-t .nota{display:block}
  .seq-item-r{display:flex;gap:5px;align-items:center;flex-wrap:wrap;justify-content:flex-end}.seq-obs{grid-column:1/-1;width:100%}
  .seq-st{border:1px solid var(--linha-forte);background:var(--bg);color:var(--fg);border-radius:6px;padding:5px 10px;font:inherit;font-size:.8rem;font-weight:700;cursor:pointer}
  .seq-st.ok.on{background:#16a34a;border-color:#16a34a;color:#fff}.seq-st.nc.on{background:#dc2626;border-color:#dc2626;color:#fff}.seq-st.na.on{background:#667085;border-color:#667085;color:#fff}
  .seq-cam{margin:0;cursor:pointer;padding:4px 9px}
  .seq-fotos{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin-bottom:10px}
  .seq-foto{border:1px solid var(--linha);border-radius:8px;padding:7px;display:flex;flex-direction:column;gap:5px;background:var(--card)}
  .seq-foto img{width:100%;height:140px;object-fit:cover;border-radius:5px;display:block}
  .seq-rodape{position:sticky;bottom:0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;margin-top:10px;background:var(--card,#fff);border-top:2px solid var(--linha-forte);box-shadow:0 -4px 14px rgba(0,0,0,.08)}
  @media(max-width:600px){.seq-item{grid-template-columns:1fr}.seq-item-r{justify-content:flex-start}.seq-ficha.seq-txt{grid-template-columns:1fr}}
  </style>
  <script>window.SEQ_CFG = { csrf: <?= json_encode($csrf) ?>, comp: <?= json_encode(substr(sesmt_hoje(), 0, 7)) ?> };</script>
  <script src="sesmt_equip.js?v=<?= (int)@filemtime(__DIR__ . '/sesmt_equip.js') ?>"></script>
<?php
elseif ($reg === '' && $v === 'listas'):
    $listas = sesmt_listas_iniciais();
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2>Fontes de dados (listas das caixas de seleção)</h2>
      <span class="nota">Valores que aparecem nas caixas de seleção dos cadastros. Acrescente ou remova conforme a realidade da obra.</span></div></div>
    <div class="faixa" style="margin:0 0 12px">A lista de nomes de colaboradores <b>não é uma fonte de dados</b>: os colaboradores são cadastrados em
      <a href="<?= h(sv_url(['reg' => 'colaboradores'])) ?>">Colaboradores</a>, cada um com a sua empresa, e as demais telas escolhem a pessoa a partir desse cadastro.</div>
    <?php foreach ($listas as $nome => $def): $fixa = !empty($def[2]); ?>
      <details id="<?= h($nome) ?>" style="margin-bottom:8px" <?= (($_GET['aberta'] ?? '') === $nome) ? 'open' : '' ?>>
        <summary><b><?= h($def[0]) ?></b> <span class="nota">· <?= count(sesmt_opcoes($nome)) ?> valor(es)<?= $fixa ? ' · fixa (usada em cálculos)' : '' ?></span></summary>
        <div class="sv-chips">
          <?php foreach (sesmt_opcoes($nome) as $o): ?>
            <span class="sv-chip"><?= h($o) ?>
              <?php if ($podeEditar && !$fixa): ?><form method="post" onsubmit="return confirm('Remover este valor da lista?')"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="lista_del"><input type="hidden" name="lista" value="<?= h($nome) ?>"><input type="hidden" name="valor" value="<?= h($o) ?>"><button type="submit" title="Remover" aria-label="Remover <?= h($o) ?>">&times;</button></form><?php endif; ?></span>
          <?php endforeach; ?>
        </div>
        <?php if ($podeEditar && !$fixa): ?><form method="post" class="barra-filtros"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="lista_add"><input type="hidden" name="lista" value="<?= h($nome) ?>">
          <label>Novo valor<input type="text" name="valor" maxlength="150" required></label><button class="btn primario">Adicionar</button></form><?php endif; ?>
      </details>
    <?php endforeach; ?>
  </section>

<?php
// ================================================================= CONFIGURAÇÕES
elseif ($reg === '' && $v === 'config'):
    $C = sesmt_cfg();
    $rotEmp = ['nome' => 'Nome da empresa', 'cnpj' => 'CNPJ', 'atividade' => 'Atividade econômica', 'grau_risco' => 'Grau de risco', 'endereco' => 'Endereço',
        'cidade' => 'Cidade', 'uf' => 'UF', 'fundacao' => 'Data da fundação', 'responsavel' => 'Responsável pela segurança'];
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2>Configurações do SESMT</h2><span class="nota">Parâmetros dos cálculos do painel e dados da empresa responsável.</span></div></div>
    <form method="post"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="cfg">
      <div class="sv-grid">
        <div class="sv-campo"><label for="meta_dias">Meta de dias sem acidente</label><input id="meta_dias" name="meta_dias" type="number" min="1" value="<?= h($C['meta_dias']) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div>
        <div class="sv-campo"><label for="jornada">Jornada diária (horas)</label><input id="jornada" name="jornada" type="number" min="1" step="0.5" value="<?= h($C['jornada']) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div>
        <div class="sv-campo"><label for="dias_mes">Dias trabalhados no mês</label><input id="dias_mes" name="dias_mes" type="number" min="1" value="<?= h($C['dias_mes']) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div>
        <div class="sv-campo"><label for="hidro_extintor_dias">Validade do teste hidrostático do extintor (dias)</label><input id="hidro_extintor_dias" name="hidro_extintor_dias" type="number" min="1" value="<?= h($C['hidro_extintor_dias']) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div>
        <div class="sv-campo"><label for="hidro_hidrante_dias">Validade do teste hidrostático do hidrante (dias)</label><input id="hidro_hidrante_dias" name="hidro_hidrante_dias" type="number" min="1" value="<?= h($C['hidro_hidrante_dias']) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div>
      </div>
      <h3 style="margin:18px 0 8px">Informações da empresa</h3>
      <div class="sv-grid">
        <?php foreach ($rotEmp as $k => $rot): ?><div class="sv-campo"><label for="empresa_<?= h($k) ?>"><?= h($rot) ?></label><input id="empresa_<?= h($k) ?>" name="empresa_<?= h($k) ?>" type="text" maxlength="200" value="<?= h($C['empresa'][$k]) ?>" <?= $ehAdmin ? '' : 'disabled' ?>></div><?php endforeach; ?>
      </div>
      <?php if ($ehAdmin): ?><div class="sv-acoes"><button class="btn primario">Salvar configurações</button></div><?php else: ?><p class="nota">Somente o administrador altera as configurações.</p><?php endif; ?>
    </form>
  </section>

<?php
// ================================================================= ACESSOS
elseif ($reg === '' && $v === 'acessos' && $ehAdmin):
    $usuarios = q_global("SELECT id, nome, login, perfil, ativo FROM usuarios ORDER BY nome")->fetchAll();
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2>Acessos ao SESMT GERAL</h2><span class="nota">O módulo guarda CPF, RG e dados de saúde. O acesso é liberado usuário a usuário; administradores sempre têm acesso.</span></div></div>
    <div class="tabela-rolagem"><table class="sv-tabela-pequena">
      <thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th>SESMT</th><th>Ação</th></tr></thead>
      <tbody><?php foreach ($usuarios as $u): $adm = $u['perfil'] === 'admin'; $tem = $adm || sesmt_pode_ver($u); ?>
        <tr><td><b><?= h($u['nome']) ?></b></td><td><?= h($u['login']) ?></td><td><?= h(ucfirst($u['perfil'])) ?></td>
          <td><span class="farol f-<?= $tem ? 'verde' : 'pendente' ?>"><?= $adm ? 'SEMPRE' : ($tem ? 'LIBERADO' : 'BLOQUEADO') ?></span></td>
          <td><?php if (!$adm): ?><form method="post" style="display:inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="acesso"><input type="hidden" name="usuario" value="<?= (int)$u['id'] ?>"><input type="hidden" name="liberar" value="<?= $tem ? '0' : '1' ?>"><button class="btn"><?= $tem ? 'Bloquear' : 'Liberar' ?></button></form><?php else: ?><span class="nota">—</span><?php endif; ?></td></tr>
      <?php endforeach; ?></tbody>
    </table></div>
  </section>

<?php
// ================================================================= FORMULÁRIO
elseif ($reg !== '' && $modo === 'form'):
    $def = $REG[$reg];
    $id = $formReg !== null ? $formId : (int)($_GET['id'] ?? 0);
    $linha = $id ? sesmt_obter($reg, $id) : null;
    if ($id && !$linha) {
        echo '<div class="faixa">Registro não encontrado.</div></main></body></html>';
        exit;
    }
    $lote = ($reg === 'presenca' && !$id);
    $cadastroSimples = $reg === 'colaboradores' && !$id && $cadastroRetorno;
    $camposFormulario = $cadastroSimples ? array_intersect_key(sesmt_campos_visiveis($reg), ['nome'=>true,'empresa'=>true]) : sesmt_campos_visiveis($reg);
    if ($cadastroSimples) { $camposFormulario = ['nome'=>$camposFormulario['nome'],'empresa'=>$camposFormulario['empresa']]; $camposFormulario['empresa']['rotulo'] = 'Empresa responsável'; }
    $valores = [];
    foreach (sesmt_campos_visiveis($reg) as $k => $c) {
        if ($valoresForm !== null) {
            $valores[$k] = $valoresForm[$k] ?? '';
        } elseif ($linha) {
            $valores[$k] = $linha[$k];
        } else {
            $valores[$k] = $c['pad'] ?? ($_GET[$k] ?? '');
        }
    }
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2><?= $id ? 'Editar' : 'Novo' ?> · <?= h($def['titulo']) ?></h2><span class="nota"><?= h($def['ajuda']) ?><?php if ($reg === 'colaboradores'): ?> Inclui os colaboradores alocados nesta obra pelo Painel RH.<?php endif; ?></span></div>
      <a class="btn" href="<?= h(sv_url(['reg' => $reg])) ?>">&larr; Voltar à lista</a></div>
    <?php if ($erros): ?><div class="sv-erros" role="alert"><b>Corrija antes de salvar:</b><ul><?php foreach ($erros as $e) { echo '<li>' . h($e) . '</li>'; } ?></ul></div><?php endif; ?>
    <?php if (!$podeEditar): ?><div class="faixa">Seu perfil é somente consulta.</div><?php endif; ?>
    <datalist id="dl_empresas"><?php foreach (sesmt_empresas() as $e) { echo '<option value="' . h($e) . '">'; } ?></datalist>

    <?php if ($lote): ?>
    <form method="post" id="formPresenca"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="presenca_lote"><input type="hidden" name="reg" value="presenca">
      <div class="sv-grid">
        <div class="sv-campo full"><label for="treinamento_id">Treinamento <span class="obrig">*</span></label>
          <select name="treinamento_id" id="treinamento_id" required><option value="">—</option>
          <?php foreach (sesmt_opcoes_ref('treinamentos') as $tid => $rot): ?><option value="<?= (int)$tid ?>" <?= (string)($valoresForm['treinamento_id'] ?? '') === (string)$tid ? 'selected' : '' ?>><?= h($rot) ?></option><?php endforeach; ?></select></div>
        <div class="sv-campo full"><label for="busca_colab">Colaboradores participantes</label>
          <input type="search" id="busca_colab" placeholder="Filtrar por nome ou empresa" autocomplete="off">
          <div class="sv-presenca" id="listaColab">
            <?php $ultima = null; $marcados = is_array($valoresForm['colaboradores'] ?? null) ? array_map('strval', $valoresForm['colaboradores']) : [];
            $todosColab = sesmt_listar('colaboradores', []);
            usort($todosColab, function ($a, $b) { return strcmp($a['empresa'] . '|' . $a['nome'], $b['empresa'] . '|' . $b['nome']); });
            foreach ($todosColab as $c):
                if ($c['status'] === 'Demitido') { continue; }
                if ($c['empresa'] !== $ultima) { $ultima = $c['empresa']; echo '<div class="emp" data-emp>' . h($ultima ?: 'SEM EMPRESA') . '</div>'; } ?>
              <label data-nome="<?= h(mb_strtolower($c['nome'] . ' ' . $c['empresa'], 'UTF-8')) ?>"><input type="checkbox" name="colaboradores[]" value="<?= (int)$c['id'] ?>" <?= in_array((string)$c['id'], $marcados, true) ? 'checked' : '' ?>> <?= h($c['nome']) ?></label>
            <?php endforeach; ?>
            <?php if ($ultima === null): ?><span class="nota">Nenhum colaborador ativo cadastrado.</span><?php endif; ?>
          </div>
          <div class="sv-acoes" style="margin-top:6px"><button type="button" class="btn" id="marcarVisiveis">Marcar os que aparecem</button><button type="button" class="btn" id="limparMarcas">Limpar marcação</button></div></div>
        <div class="sv-campo full"><label for="obs">Observações</label><input type="text" name="obs" id="obs" maxlength="255" value="<?= h($valoresForm['obs'] ?? '') ?>"></div>
      </div>
      <div class="sv-acoes"><?php if ($podeEditar): ?><button class="btn primario">Incluir na lista de presença</button><?php endif; ?><a class="btn" href="<?= h(sv_url(['reg' => $reg])) ?>">Cancelar</a></div>
    </form>
    <script>
    (function(){var b=document.getElementById('busca_colab'),l=document.getElementById('listaColab');
    function filtrar(){var t=b.value.toLowerCase().trim();l.querySelectorAll('label[data-nome]').forEach(function(x){x.hidden=t&&x.dataset.nome.indexOf(t)<0});
      var vis=false;Array.from(l.children).reverse().forEach(function(el){if(el.hasAttribute('data-emp')){el.hidden=!vis;vis=false}else if(!el.hidden){vis=true}})}
    b.addEventListener('input',filtrar);
    document.getElementById('marcarVisiveis').onclick=function(){l.querySelectorAll('label[data-nome]').forEach(function(x){if(!x.hidden)x.querySelector('input').checked=true})};
    document.getElementById('limparMarcas').onclick=function(){l.querySelectorAll('input[type=checkbox]').forEach(function(x){x.checked=false})};})();
    </script>
    <?php else: ?>
    <form method="post"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="salvar"><input type="hidden" name="reg" value="<?= h($reg) ?>"><input type="hidden" name="id" value="<?= (int)$id ?>">
      <?php if ($reg === 'colaboradores' && $cadastroRetorno): ?><input type="hidden" name="retorno_colaborador" value="<?= h($cadastroRetorno['token']) ?>"><input type="hidden" name="cadastro_obra_id" value="<?= (int)$cadastroRetorno['obra_id'] ?>"><?php endif; ?>
      <div class="sv-grid">
        <?php foreach ($camposFormulario as $k => $c): $full = !empty($c['full']) || explode(':', $c['tipo'])[0] === 'longo'; ?>
          <div class="sv-campo <?= $full ? 'full' : '' ?>"><label for="f_<?= h($k) ?>"><?= h($c['rotulo']) ?><?= !empty($c['r']) ? ' <span class="obrig">*</span>' : '' ?></label>
            <?php if ($cadastroSimples && $k === 'empresa'): ?>
            <select name="empresa" id="f_empresa" required><option value="">Escolha a empresa responsável</option>
              <?php foreach (sv_colaborador_empresas_simples($eu) as $codigo=>$nome): ?><option value="<?= h($codigo) ?>" <?= sesmt_norm_empresa(sv_empresa_nome($valores[$k],$eu)) === sesmt_norm_empresa($nome) ? 'selected' : '' ?>><?= h($nome) ?></option><?php endforeach; ?>
            </select>
            <?php else: ?><?= sv_input($reg, $k, $c, $valores[$k]) ?><?php endif; ?>
            <?php if (!empty($c['dica'])): ?><span class="dica"><?= h($c['dica']) ?></span><?php endif; ?></div>
        <?php endforeach; ?>
      </div>
      <?php if ($cadastroSimples): ?><p class="faixa">Cadastro inicial: informe apenas o nome e a empresa. Depois, abra a ficha em Colaboradores para complementar os dados e enviar os documentos.</p><?php endif; ?>
      <?php if ($reg === 'colaboradores' && !$cadastroSimples && rh_pode_ver_salarios($eu)): ?>
      <div class="rh-previa" id="rhPrevia" data-url="<?= h(sv_url(['rh_previa' => 1])) ?>">
        <div class="rh-previa-cab"><b>Custo mensal deste colaborador</b><span class="nota">calculado na hora, com os parâmetros de encargos da obra (Financeiro › Contas a pagar › Parâmetros da folha)</span></div>
        <div id="rhPreviaCorpo" class="nota">Informe o salário para ver os encargos e o custo mensal.</div>
      </div>
      <script>
      (function () {
        var box = document.getElementById('rhPrevia'), corpo = document.getElementById('rhPreviaCorpo'), t = null;
        var campos = ['status', 'tipo_salario', 'salario', 'adicional', 'vale_transporte', 'alimentacao', 'outros_beneficios'];
        var brl = function (v) { return 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
        var esc = function (x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        var grupos = { remuneracao: 'Remuneração', encargos: 'Encargos sociais (empregador)', provisoes: 'Provisões (13º, férias, rescisão)', beneficios: 'Benefícios e custos de obra' };
        function calcular() {
          var q = new URLSearchParams();
          campos.forEach(function (c) { var el = document.getElementById('f_' + c); if (el) q.set(c, el.value); });
          if (!(parseFloat(String(document.getElementById('f_salario').value).replace(/\./g, '').replace(',', '.')) > 0)) { corpo.className = 'nota'; corpo.textContent = 'Informe o salário para ver os encargos e o custo mensal.'; return; }
          fetch(box.dataset.url + '&' + q.toString(), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
            if (d.erro) { corpo.textContent = d.erro; return; }
            if (d.sem_salario) { corpo.textContent = 'Informe o salário (maior que zero).'; return; }
            var h = '<table class="sv-tabela-pequena rh-tab"><tbody>', atual = '';
            d.linhas.forEach(function (l) {
              if (l.grupo !== atual) { atual = l.grupo; h += '<tr class="rh-grupo"><td colspan="2">' + esc(grupos[atual] || atual) + '</td></tr>'; }
              h += '<tr><td>' + esc(l.rotulo) + '</td><td class="n">' + brl(l.valor) + '</td></tr>';
            });
            h += '</tbody><tfoot><tr><td><b>Custo mensal total</b> <span class="nota">(' + esc(d.vinculo_rotulo) + ')</span></td><td class="n"><b>' + brl(d.total) + '</b></td></tr>' +
              '<tr><td class="nota">Encargos + provisões sobre a remuneração bruta</td><td class="n nota">+' + ((d.fator_enc || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%</td></tr></tfoot></table>';
            corpo.className = ''; corpo.innerHTML = h;
          }).catch(function () { corpo.textContent = 'Não foi possível calcular agora.'; });
        }
        campos.forEach(function (c) { var el = document.getElementById('f_' + c); if (el) { el.addEventListener('input', function () { clearTimeout(t); t = setTimeout(calcular, 250); }); el.addEventListener('change', calcular); } });
        calcular();
      })();
      </script>
      <?php endif; ?>
      <div class="sv-acoes"><?php if ($podeEditar): ?><button class="btn primario">Salvar</button><?php endif; ?><a class="btn" href="<?= h(sv_url(['reg' => $reg])) ?>">Cancelar</a></div>
    </form>
    <?php if ($reg === 'desvios'): ?>
    <fieldset class="sv-grupo" id="<?= $id ? 'sdvFotos' : 'sdvFotosNovo' ?>" data-id="<?= (int)$id ?>"><legend>Fotos do desvio (registro fotográfico)</legend>
      <?php if ($id): ?>
      <div class="sv-acoes" style="margin:0 0 10px"><button type="button" class="btn primario" data-sdv-rel="<?= (int)$id ?>">Relatório do desvio (PDF)</button><span class="nota">Salve as alterações antes de gerar o relatório.</span></div>
      <div class="sdv-fotos-corpo"><span class="nota">Carregando as fotos…</span></div>
      <?php else: ?><p class="nota">Salve o desvio para anexar fotos. Desvio que vem da inspeção de frentes já traz as fotos dela.</p><?php endif; ?>
    </fieldset>
    <?php endif; ?>
    <?php if ($reg === 'colaboradores' && $id && rhp_documento_colaborador_obra($id, $eu)): ?>
    <fieldset class="sv-grupo" id="docs"><legend>Documentos do colaborador</legend>
      <p class="nota">PDF, imagens, Word, Excel ou ZIP, até 10 MB por arquivo.</p>
      <?php $documentos = array_filter(rhp_documentos($id, 's'), static function ($doc) { return (int)$doc['obra_id'] === sesmt_obra_id(); }); ?>
      <?php if (!$documentos): ?><p class="nota">Nenhum documento anexado.</p><?php else: ?>
        <ul><?php foreach ($documentos as $doc): ?>
          <li><strong><?= h($doc['tipo']) ?></strong> · <?= h($doc['arquivo_nome']) ?>
            <a class="btn" target="_blank" rel="noopener" href="rh_arquivo.php?id=<?= (int)$doc['id'] ?>">Visualizar</a>
            <a class="btn" href="rh_arquivo.php?id=<?= (int)$doc['id'] ?>&amp;baixar=1">Baixar</a>
          </li>
        <?php endforeach; ?></ul>
      <?php endif; ?>
      <?php if ($podeEditar): ?>
      <form method="post" enctype="multipart/form-data">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="acao" value="doc_colaborador_enviar">
        <input type="hidden" name="reg" value="colaboradores">
        <input type="hidden" name="id" value="<?= (int)$id ?>">
        <div class="campos">
          <label>Tipo de documento<select name="tipo" required>
            <option value="">Selecione</option>
            <?php foreach (rhp_tipos_documento() as $tipo): ?><option><?= h($tipo) ?></option><?php endforeach; ?>
          </select></label>
          <label>Descrição<input name="titulo" maxlength="160"></label>
          <label>Validade<input type="date" name="validade"></label>
          <label>Arquivo<input type="file" name="arquivo" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.zip" required></label>
        </div>
        <div class="sv-acoes"><button class="btn primario" type="submit">Anexar documento</button></div>
      </form>
      <?php endif; ?>
    </fieldset>
    <?php endif; ?>
    <?php if ($id && $podeEditar): ?>
    <form method="post" class="sv-acoes" onsubmit="return confirm('Excluir este registro? Esta ação não pode ser desfeita.')"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="excluir"><input type="hidden" name="reg" value="<?= h($reg) ?>"><input type="hidden" name="id" value="<?= (int)$id ?>">
      <button class="btn">Excluir <?= h($def['singular']) ?></button></form>
    <?php endif; ?>
    <?php endif; ?>
  </section>

<?php
// ================================================================= LISTA
elseif ($reg !== ''):
    $def = $REG[$reg];
    $linhas = sv_listar_com_rh($reg, $filtros, $eu);
    $cols = sv_colunas($reg);
    $pagina = max(1, (int)($_GET['p'] ?? 1));
    $total = count($linhas);
    $paginas = max(1, (int)ceil($total / SESMT_POR_PAGINA));
    $pagina = min($pagina, $paginas);
    $visiveis = array_slice($linhas, ($pagina - 1) * SESMT_POR_PAGINA, SESMT_POR_PAGINA);
    $mostraEmpresa = $def['emp'] !== 'nenhum';
    $params = array_filter(['reg' => $reg, 'empresa' => $filtros['empresa'], 'q' => $filtros['q'], 'sit' => $filtros['sit']], function ($x) { return $x !== ''; });
?>
  <section class="bloco">
    <div class="bloco-cab"><div><h2><?= h($def['titulo']) ?></h2><span class="nota"><?= h($def['ajuda']) ?></span></div>
      <div class="sv-acoes" style="margin:0">
        <?php if ($podeEditar): ?><a class="btn primario" href="<?= h(sv_url(['reg' => $reg, 'modo' => 'form'])) ?>">+ Novo <?= h($def['singular']) ?></a><?php endif; ?>
        <a class="btn" href="<?= h(sv_url($params + ['export' => 'csv'])) ?>">Exportar CSV</a>
      </div></div>
    <form method="get" class="barra-filtros"><input type="hidden" name="reg" value="<?= h($reg) ?>"><?php if ($embed !== ''): ?><input type="hidden" name="embed" value="<?= h($embed) ?>"><?php endif; ?>
      <?php if ($mostraEmpresa): ?><label>Empresa<select name="empresa"><option value="">Todas as empresas</option>
        <?php foreach (($reg === 'colaboradores' ? sv_empresas_com_rh($eu) : sesmt_empresas()) as $e): ?><option value="<?= h($e) ?>" <?= sesmt_norm_empresa(sv_empresa_nome($filtros['empresa'],$eu)) === sesmt_norm_empresa($e) ? 'selected' : '' ?>><?= h($reg === 'colaboradores' ? sv_empresa_nome($e, $eu) : $e) ?></option><?php endforeach; ?></select></label><?php endif; ?>
      <label>Buscar<input type="search" name="q" value="<?= h($filtros['q']) ?>" placeholder="Digite para buscar" autocomplete="off"></label>
      <?php if (sv_tem_situacao($reg)): ?><label>Situação<select name="sit"><option value="">Todas</option>
        <option value="critico" <?= $filtros['sit'] === 'critico' ? 'selected' : '' ?>>Críticos / vencidos</option>
        <option value="atencao" <?= $filtros['sit'] === 'atencao' ? 'selected' : '' ?>>Atenção / a vencer</option>
        <option value="ok" <?= $filtros['sit'] === 'ok' ? 'selected' : '' ?>>Em dia</option></select></label><?php endif; ?>
      <button class="btn primario">Filtrar</button><a class="btn" href="<?= h(sv_url(['reg' => $reg])) ?>">Limpar</a>
      <span class="nota"><?= (int)$total ?> registro(s)</span>
    </form>
    <?php if ($reg === 'colaboradores' && $linhas): $folhasEmpresa = sv_folha_por_empresa($linhas, $eu); ?>
    <div class="sv-folha-empresas">
      <h3>Folha mensal por empresa</h3>
      <p class="nota">Estimativa de mês cheio dos colaboradores ativos nos filtros atuais, somando remuneração, encargos, provisões e benefícios. Não representa pagamento realizado. Valores seguem as permissões de acesso à folha.</p>
      <div class="tabela-rolagem"><table class="sv-tabela-pequena"><thead><tr><th>Empresa</th><th>Colaboradores ativos</th><th>Remuneração mensal</th><th>Encargos, provisões e benefícios</th><th>Folha mensal estimada</th></tr></thead><tbody>
      <?php foreach ($folhasEmpresa as $fe): $custoRestrito = !rh_pode_ver_salarios($eu) || $fe['restritos'] > 0; ?>
        <tr><td><a href="<?= h(sv_url(['reg'=>'colaboradores','empresa'=>$fe['empresa'],'q'=>$filtros['q']])) ?>"><strong><?= h($fe['empresa']) ?></strong></a></td><td><?= (int)$fe['ativos'] ?> <span class="nota">de <?= (int)$fe['n'] ?> cadastro(s)</span><?php if ($fe['sem_salario']): ?><br><span class="nota"><?= (int)$fe['sem_salario'] ?> sem salário informado</span><?php endif; ?></td>
        <?php foreach (['remuneracao','adicionais','total'] as $fc): ?><td class="n"><?= $custoRestrito ? '<span class="nota">Acesso restrito</span>' : ($fc === 'total' ? '<strong>' : '') . 'R$ ' . number_format($fe[$fc],2,',','.') . ($fc === 'total' ? '</strong>' : '') ?></td><?php endforeach; ?></tr>
      <?php endforeach; ?></tbody></table></div>
    </div>
    <style>.sv-folha-empresas{margin:18px 0 22px}.sv-folha-empresas h3{margin-bottom:5px}.sv-colab-grupo td{background:var(--bg,#f3f4f6);border-top:2px solid var(--linha-forte,#ddd);padding:12px 10px!important}.sv-colab-grupo span{margin-left:12px}.sv-colab-acoes{display:flex;gap:6px;align-items:center;white-space:nowrap}.sv-colab-acoes form{display:inline;margin:0}.sv-colab-retirar{min-width:30px;min-height:30px;padding:3px 9px;font-size:20px;line-height:1;color:var(--vermelho,#c81e2b);border:1px solid currentColor;background:transparent;border-radius:5px;cursor:pointer}.sv-colab-retirar:focus-visible{outline:2px solid currentColor;outline-offset:2px}</style>
    <?php endif; ?>
    <?php if (!$linhas): ?>
      <div class="faixa" style="margin:0"><?= ($filtros['q'] !== '' || $filtros['empresa'] !== '' || $filtros['sit'] !== '') ? 'Nenhum registro com esses filtros.' : 'Nada cadastrado ainda.' ?><?= $podeEditar ? ' Use o botão “+ Novo ' . h($def['singular']) . '”.' : '' ?></div>
    <?php else: ?>
    <div class="tabela-rolagem"><table class="sv-tabela-pequena">
      <thead><tr><?php foreach ($cols as $c) { echo '<th>' . h($c[0]) . '</th>'; } ?><th></th></tr></thead>
      <tbody><?php $grupoEmpresaAtual = null; foreach ($visiveis as $r): ?>
        <?php if ($reg === 'colaboradores' && $grupoEmpresaAtual !== $r['empresa_exib']): $grupoEmpresaAtual = $r['empresa_exib']; $fe = $folhasEmpresa[$grupoEmpresaAtual] ?? null; ?>
        <tr class="sv-colab-grupo"><td colspan="<?= count($cols)+1 ?>"><strong><?= h($grupoEmpresaAtual ?: 'Sem empresa vinculada') ?></strong><?php if ($fe): ?><span class="nota"><?= (int)$fe['ativos'] ?> ativo(s) · <?= (int)$fe['n'] ?> cadastro(s)</span><?php if (rh_pode_ver_salarios($eu) && !$fe['restritos']): ?><span>Folha mensal estimada: <strong>R$ <?= number_format($fe['total'],2,',','.') ?></strong></span><?php endif; ?><?php endif; ?></td></tr>
        <?php endif; ?>
        <tr><?php foreach ($cols as $c) { echo '<td>' . $c[1]($r) . '</td>'; } ?>
          <td><div class="sv-colab-acoes"><?php if (!empty($r['_origem_rh'])): ?>
            <?php if ((($eu['perfil'] ?? '') === 'admin' || usuario_admin_organizacao($eu) || obras_que_administra($eu)) && rhp_obter((int)$r['id'], $eu)): ?><a class="btn" href="colaborador.php?id=<?= (int)$r['id'] ?>&amp;ficha=1" target="_blank" rel="noopener" data-ficha-popup>Abrir ficha</a><?php else: ?><span class="nota">Cadastro no RH</span><?php endif; ?>
          <?php elseif(!empty($r['_somente_consulta'])): ?><span class="nota">Cadastro da executora</span>
          <?php else: ?><a class="btn" href="<?= h(sv_url(['reg' => $reg, 'modo' => 'form', 'id' => $r['id']])) ?>"<?= $reg === 'colaboradores' ? ' target="_blank" rel="noopener" data-ficha-popup' : '' ?>><?= $reg === 'colaboradores' ? 'Abrir ficha' : ($podeEditar ? 'Editar' : 'Ver') ?></a><?php endif; ?>
            <?php if ($reg === 'desvios'): ?><button type="button" class="btn" data-sdv-rel="<?= (int)$r['id'] ?>" title="Relatório de desvio de segurança (PDF), com as medidas adotadas e o anexo fotográfico">Relatório</button><?php endif; ?>
            <?php if ($reg === 'colaboradores' && sv_pode_retirar_colaborador($r,$eu)): ?>
            <form method="post" onsubmit="return confirm('Retirar este colaborador somente desta obra? A ficha e os documentos serão mantidos no RH, sem obra.')" class="sv-colab-retirar-form">
              <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="retirar_colaborador"><input type="hidden" name="reg" value="colaboradores"><input type="hidden" name="id" value="<?= (int)$r['id'] ?>"><input type="hidden" name="origem" value="<?= !empty($r['_origem_rh']) ? 'rh' : 'obra' ?>">
              <input type="hidden" name="empresa" value="<?= h($filtros['empresa']) ?>"><input type="hidden" name="q" value="<?= h($filtros['q']) ?>"><input type="hidden" name="sit" value="<?= h($filtros['sit']) ?>">
              <button class="sv-colab-retirar" type="submit" title="Retirar da obra e manter no RH" aria-label="<?= h('Retirar '.$r['nome'].' desta obra e manter no RH') ?>">×</button>
            </form>
            <?php endif; ?></div></td></tr>
      <?php endforeach; ?></tbody>
    </table></div>
    <?php if ($paginas > 1): ?><nav class="sv-pag" aria-label="Páginas"><?php for ($i = 1; $i <= $paginas; $i++) { echo '<a class="' . ($i === $pagina ? 'atual' : '') . '" href="' . h(sv_url($params + ['p' => $i])) . '">' . $i . '</a>'; } ?></nav><?php endif; ?>
    <?php endif; ?>
  </section>
<?php else: ?>
  <section class="bloco"><div class="faixa">Esta área é restrita ao administrador.</div></section>
<?php endif; ?>
</main>
<script>
var funcao=document.getElementById('f_funcao'),novaFuncao=document.getElementById('novaFuncaoBox');
if(funcao&&novaFuncao){funcao.addEventListener('change',function(){var nova=funcao.value==='__nova',campo=document.getElementById('f_funcao_nova');novaFuncao.hidden=!nova;campo.disabled=!nova;campo.required=nova;if(nova)campo.focus();});}
document.getElementById('sidebarToggle').onclick=function(){document.getElementById('sidebar').classList.toggle('aberta')};document.querySelectorAll('.sidebar-titulo').forEach(function(x){x.onclick=function(){x.classList.toggle('aberto');x.nextElementSibling&&x.nextElementSibling.classList.toggle('aberto')}});</script>
<?php if ($reg === 'desvios'): ?><script>window.SDV_CFG = { csrf: <?= json_encode($csrf) ?>, pode_editar: <?= $podeEditar ? 'true' : 'false' ?>, hoje: <?= json_encode(sesmt_hoje()) ?> };</script><script src="sesmt_desvio.js?v=<?= (int)filemtime(__DIR__ . '/sesmt_desvio.js') ?>"></script><?php endif; ?>
<?php if ($reg === 'desvios' && $podeEditar): ?><script src="sesmt_colaborador.js?v=<?= (int)filemtime(__DIR__ . '/sesmt_colaborador.js') ?>"></script><?php endif; ?>
<?= menu_paginas_script() ?>
<script>
// aqui o foco é o SESMT (ou Gestão, na aba Pessoas): os demais grupos do menu começam recolhidos (um clique no título abre)
if (!(document.documentElement.dataset.menu === 'topo' && innerWidth > 900)) { document.querySelectorAll('.sidebar-titulo[data-grupo]').forEach(function (t) { if (t.dataset.grupo !== '<?= $abaAtual === 'pessoas' ? 'gestao' : 'sesmt' ?>') { t.classList.remove('aberto'); var g = document.getElementById('grp-' + t.dataset.grupo); if (g) g.classList.remove('aberto'); } }); }
</script>
<script>
document.addEventListener('click', event => {
  const link = event.target.closest('a[data-ficha-popup]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.open(link.href, '_blank', 'popup,width=1120,height=820,noopener');
});
</script>
</body></html>
