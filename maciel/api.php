<?php
// API JSON consumida pela interface (mesmos contratos do programa local).
require __DIR__ . '/inc/nucleo.php';
require __DIR__ . '/inc/modelo.php';
require_once __DIR__ . '/inc/leitura_util.php';
require_once __DIR__ . '/inc/fixadores_conciliacao.php';
require_once __DIR__ . '/inc/estrutura_conciliacao.php';
require_once __DIR__ . '/inc/bm_transferencia.php';   // transferência de saldo entre empresas (soma na atividade igual)

if (!class_exists('ErroValidacao')) {   // inc/modelo3d.php declara a mesma classe para o ponto de entrada modelo3d.php
    class ErroValidacao extends Exception
    {
    }
}

if (!config()) {
    responder_json(503, ['erro' => 'Sistema não instalado. Acesse instalar.php.']);
}
$usuario = autenticar_machine_token();
$via_token = ($usuario !== null);
if (!$usuario) {
    $usuario = usuario_atual();
}
if (!$usuario) {
    responder_json(401, ['erro' => 'Faça login novamente.']);
}
$obraId = $via_token ? (int)($_GET['obra_id'] ?? 0) : obra_atual_id();
$obraApi = $obraId ? q_global("SELECT * FROM obras WHERE id=? AND status='ativa'", [$obraId])->fetch() : null;
if (!$obraApi || (!$via_token && !usuario_pode_obra($usuario, $obraId))) {
    responder_json(409, ['erro' => 'Selecione uma obra na Central de Obras.']);
}
definir_obra_atual($obraId);
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !$via_token) {
    conferir_csrf();
}
if (!$via_token) {
    session_write_close();
    email_gestao_resumo_agendar();   // resumo diário de prazos vencidos para a caixa da gestão (uma vez por dia, depois das 07:00)
}

const TELHAFECH_LARGURA_M = 1.0;   // largura útil de cada telha do fechamento lateral e dos oitões (m)
$rota = isset($_GET['r']) ? (string)$_GET['r'] : '';

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if ($rota === 'versao') {
            responder_json(200, ['versao' => sistema_ler('versao', '0')]);
        }
        if ($rota === 'dados') {
            try { anexo_telhas_corrigir_m2(); } catch (Throwable $e) { }
            try { telhafech_corrigir_m2(); } catch (Throwable $e) { }
            responder_json(200, [
                'versao' => sistema_ler('versao', '0'),
                'arquivo' => obra_info()['nome'] . ' · sistema online',
                'obra' => obra_ficha(),
                'modificado' => sistema_ler('modificado', date('c')),
                'usuario' => ['nome' => $usuario['nome'], 'perfil' => $usuario['perfil'], 'admin_obra' => usuario_admin_da_obra($usuario), 'empresa' => $usuario['empresa'], 'empresa_nome' => usuario_identidade_empresa($usuario)['empresa_nome'], 'empresa_restrita' => usuario_empresa_restrita($usuario), 'papel' => usuario_papel($usuario), 'modulos_edicao' => modulos_edicao_usuario($usuario), 'modulos' => modulos_usuario($usuario)],
                'recursos' => ['importar_mensal' => false, 'exportar' => false, 'online' => true],
                'modelo' => montar_modelo(),
            ]);
        }
        if ($rota === 'atualizacao') {   // o sistema online está sempre na versão publicada
            responder_json(200, ['online' => true, 'codigo' => sistema_ler('versao', '0'), 'ativo' => false,
                'intervalo' => 0, 'resultado' => 'online', 'detalhe' => 'Sistema online: sempre na versão publicada.']);
        }
        if ($rota === 'ifc-auditoria') {   // marcas de estrutura metálica dos IFC (Modelo 3D) que o cadastro de Materiais ainda não tem
            if (!usuario_pode_modulo($usuario, 'suprimentos')) responder_json(403, ['erro' => 'Sem acesso ao módulo Suprimentos.']);
            require_once __DIR__ . '/inc/ifc_auditoria.php';
            responder_json(200, ifa_auditar($obraId, cadastro_materiais_lista()));
        }
        if ($rota === 'regras-baixa') {
            $d = carregar_regras_baixa();
            if ($d === null) {
                responder_json(404, ['erro' => 'Esta obra ainda não tem regras de baixa (vêm da importação automática).']);
            }
            responder_json(200, $d);
        }
        if ($rota === 'mapa-obra') {   // mapa de peças da importação automática (posição de cada conjunto na malha V × H)
            $d = json_decode((string)sistema_ler('frentes_montagem_obra', 'null'), true);
            if (!is_array($d)) {
                responder_json(404, ['erro' => 'Esta obra não tem o mapa de peças.']);
            }
            try {   // projetos em PDF guardados na importação: a tela do mapa oferece abrir cada prancha ao lado do desenho
                require_once __DIR__ . '/inc/importacao.php';
                $d['projetos'] = array_map(function ($r) { return ['id' => (int)$r['id'], 'nome' => $r['nome_original']]; },
                    array_values(array_filter(q_global("SELECT id, nome_original FROM obra_documentos WHERE obra_id = ? AND tipo = 'projetos' AND status = 'valido' ORDER BY id", [obra_atual_id()])->fetchAll(),
                        function ($r) { return importacao_extensao($r['nome_original']) === 'pdf'; })));
            } catch (Throwable $e) {
                $d['projetos'] = [];
            }
            responder_json(200, $d);
        }
        if ($rota === 'frentes-montagem') {
            $d = frentes_montagem();
            if ($d === null) {
                responder_json(404, ['erro' => 'Mapa das frentes não publicado.']);
            }
            responder_json(200, $d);
        }
        if ($rota === 'anexos-mapa') {   // planta dos anexos (peças do IFC) para o Apontar montagem
            $d = anexos_mapa();
            if ($d === null) responder_json(404, ['erro' => 'Esta obra não tem o mapa dos anexos.']);
            $d['m3d'] = [];   // peças marcadas como içadas no Modelo 3D (mesmo GUID do IFC) contam como montadas no mapa
            try {
                $gs = array_flip(array_column($d['pecas'], 7));
                foreach (q("SELECT guid, data, empresa FROM m3d_apontamentos WHERE etapa = 'icada' ORDER BY data")->fetchAll() as $r) {
                    if (isset($gs[$r['guid']]) && !isset($d['m3d'][$r['guid']])) $d['m3d'][$r['guid']] = ['data' => $r['data'], 'empresa' => $r['empresa'] ?: '3D'];
                }
            } catch (Throwable $e) { }
            responder_json(200, $d);
        }
        if ($rota === 'parafusos-locais') {
            $d = dado_json_da_obra('ifc_parafusos_locais', 'ifc_parafusos_locais.json');
            if ($d === null) {
                responder_json(404, ['erro' => 'Esta obra não tem a lista de parafusos por local.']);
            }
            responder_json(200, $d);
        }
        if ($rota === 'cronograma-equipes') {
            if (!usuario_pode_modulo($usuario, 'producao')) responder_json(403, ['erro'=>'Sem acesso ao módulo Produção.']);
            responder_json(200, cronograma_equipes_ler($usuario));
        }
        if ($rota === 'planos') {
            responder_json(200, planos_ler());
        }
        if ($rota === 'tarefas') {
            if ($via_token) {
                responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
            }
            responder_json(200, tarefas_listar($usuario));
        }
        if ($rota === 'configuracoes') {
            if ($via_token) {
                responder_json(403, ['erro' => 'Configurações pessoais não estão disponíveis por token de máquina.']);
            }
            responder_json(200, configuracoes_ler($usuario));
        }
        if ($rota === 'contas-pagar') {   // Financeiro › Contas a pagar: tem salários, por isso não vai no modelo geral
            if ($via_token) {
                responder_json(403, ['erro' => 'Contas a pagar não estão disponíveis por token de máquina.']);
            }
            if (!usuario_pode_modulo($usuario, 'financeiro')) {
                responder_json(403, ['erro' => 'Seu usuário não possui acesso ao módulo FINANCEIRO.']);
            }
            $mesCp = cp_mes_valido($_GET['mes'] ?? '') ? $_GET['mes'] : (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m');
            responder_json(200, cp_ler_dados($mesCp));
        }
        if ($rota === 'identidade') {   // logos/cores das empresas para montar os relatórios
            if ($via_token) {
                responder_json(403, ['erro' => 'Não disponível por token de máquina.']);
            }
            responder_json(200, ['dados' => identidade_mapa($usuario), 'obra_logo' => identidade_logo_da_obra(), 'logos_relatorio' => identidade_logos_relatorio()]);
        }
        if ($rota === 'tarefas-msgs') {
            if ($via_token) {
                responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
            }
            responder_json(200, tarefas_msgs_listar($usuario, (int)($_GET['tarefa'] ?? 0)));
        }
        if ($rota === 'tarefas-chat') {   // ícone de chat do topo: conversas com mensagem nova
            if ($via_token) {
                responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
            }
            responder_json(200, tarefas_chat_resumo($usuario, !empty($_GET['todas'])));
        }
        if ($rota === 'planejamento') {
            $d = json_decode((string)sistema_ler('planejamento', '{"setores":[]}'), true);
            responder_json(200, is_array($d) ? $d : ['setores' => []]);
        }
        if ($rota === 'dados-producao') {
            $d = json_decode((string)sistema_ler('dados_producao', 'null'), true);
            if (!is_array($d)) {
                responder_json(404, ['erro' => 'Nenhum snapshot gravado. Use o programa local para gerar os dados.']);
            }
            responder_json(200, $d);
        }
        if ($rota === 'estoque-planilha') {
            $d = estoque_planilha_ler();
            if ($d === null) {
                responder_json(404, ['erro' => 'Estoque da planilha não importado. Use Administração → Importar dados.']);
            }
            responder_json(200, $d);
        }
        responder_json(404, ['erro' => 'Rota desconhecida.']);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        responder_json(405, ['erro' => 'Método não permitido.']);
    }
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        responder_json(415, ['erro' => 'Envie os dados em JSON.']);
    }
    if ($rota === 'configuracoes') {   // preferências e dados do próprio usuário: não mexem nos dados da obra nem na versão do modelo
        if ($via_token) {
            responder_json(403, ['erro' => 'Configurações pessoais não estão disponíveis por token de máquina.']);
        }
        $corpoC = json_decode(file_get_contents('php://input'), true);
        if (!is_array($corpoC)) {
            throw new ErroValidacao('Dados inválidos.');
        }
        responder_json(200, acao_configuracoes($corpoC, $usuario));
    }
    if ($rota === 'contas-pagar') {   // não mexe no modelo geral da obra: as telas de contas a pagar se atualizam sozinhas
        if ($via_token) {
            responder_json(403, ['erro' => 'Contas a pagar não estão disponíveis por token de máquina.']);
        }
        $corpoP = json_decode(file_get_contents('php://input'), true);
        if (!is_array($corpoP)) {
            throw new ErroValidacao('Dados inválidos.');
        }
        $pdoP = bd();
        $pdoP->beginTransaction();
        try {
            $rP = acao_contas_pagar($corpoP, $usuario);
            $pdoP->commit();
        } catch (Throwable $eP) {
            if ($pdoP->inTransaction()) { $pdoP->rollBack(); }
            throw $eP;
        }
        responder_json(200, $rP);
    }
    if ($rota === 'tarefas-chat') {
        if ($via_token) {
            responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
        }
        $corpoH = json_decode(file_get_contents('php://input'), true);
        if (!is_array($corpoH)) {
            throw new ErroValidacao('Dados inválidos.');
        }
        responder_json(200, acao_tarefas_chat($corpoH, $usuario));
    }
    if ($rota === 'tarefas-msgs') {   // conversa entre os usuários: não mexe nos dados da obra
        if ($via_token) {
            responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
        }
        $corpoM = json_decode(file_get_contents('php://input'), true);
        if (!is_array($corpoM)) {
            throw new ErroValidacao('Dados inválidos.');
        }
        responder_json(200, acao_tarefas_msgs($corpoM, $usuario));
    }
    if ($rota === 'tarefas') {   // tarefas são pessoais/da gestão: não mexem nos dados da obra nem na versão do modelo
        if ($via_token) {
            responder_json(403, ['erro' => 'Tarefas não estão disponíveis por token de máquina.']);
        }
        $corpoT = json_decode(file_get_contents('php://input'), true);
        if (!is_array($corpoT)) {
            throw new ErroValidacao('Dados inválidos.');
        }
        responder_json(200, acao_tarefas($corpoT, $usuario));
    }
    if ($usuario['perfil'] === 'leitura') {
        responder_json(403, ['erro' => 'Seu usuário é somente leitura.']);
    }
    $corpo = json_decode(file_get_contents('php://input'), true);
    if (!is_array($corpo)) {
        throw new ErroValidacao('Dados inválidos.');
    }
    $moduloRota = [
        'producao'=>'producao','cliente-contrato'=>'producao','apontamento'=>'producao','apontamento-pecas'=>'producao','mapa-obra/atualizar'=>'producao','apontamentos/sincronizar-fase2'=>'producao','planejamento'=>'producao','planos'=>'producao','referencia'=>'producao','projecao-config'=>'financeiro','fluxo-config'=>'producao','cronograma-importado'=>'producao','cronograma-equipes'=>'producao','vinculos'=>'suprimentos','fixadores-atividade'=>'suprimentos','cadastro-faltantes'=>'suprimentos','ifc-auditoria'=>'suprimentos',
        'estoque/semear-materiais'=>'suprimentos','estoque-planilha/remessa'=>'suprimentos','estoque-planilha/remessa-datas'=>'suprimentos','estoque-planilha/material'=>'suprimentos','estoque-planilha/consumo'=>'suprimentos','estoque-planilha/consumo-celula'=>'suprimentos','estoque-planilha/consumo-semana'=>'suprimentos',
        'equip/importar'=>'consumo',
        'bm/apontar'=>'financeiro','bm/semear'=>'financeiro','bm/fechar'=>'financeiro','bm/reabrir'=>'financeiro','bm/competencia'=>'financeiro','bm/manual'=>'financeiro','bm/zerar'=>'financeiro','bm/copiar-atividade'=>'financeiro','bm/transferir'=>'financeiro',
        'metas'=>'gestao','criar-meta'=>'gestao','impacto'=>'gestao',
        'qualidade'=>'qualidade'
    ];
    if (isset($moduloRota[$rota]) && !usuario_pode_modulo($usuario, $moduloRota[$rota])) {
        responder_json(403, ['erro' => 'Seu usuário não possui acesso ao módulo ' . strtoupper($moduloRota[$rota]) . '.']);
    }
    if (usuario_papel($usuario) === 'editor_sistema') {   // editor do sistema: vê tudo, altera só as áreas que o administrador geral liberou
        $modEd = $moduloRota[$rota] ?? papel_modulo_da_rota($rota, $corpo);
        if ($modEd === null || !usuario_pode_editar_modulo($usuario, $modEd)) {
            responder_json(403, ['erro' => 'Seu papel (Editor do sistema) só altera as áreas liberadas pelo administrador geral' . ($modEd ? ' — ' . strtoupper($modEd) . ' está liberada só para consulta.' : '.')]);
        }
    }
    $acoes = [
        'producao' => 'acao_producao', 'metas' => 'acao_metas', 'impacto' => 'acao_impacto',
        'registro' => 'acao_registro', 'equip/importar' => 'acao_importar_mensal',
        'bm/apontar' => 'acao_bm_apontar', 'bm/semear' => 'acao_bm_semear',
        'bm/fechar' => 'acao_bm_fechar', 'bm/reabrir' => 'acao_bm_reabrir', 'bm/competencia' => 'acao_bm_competencia', 'bm/manual' => 'acao_bm_manual', 'bm/zerar' => 'acao_bm_zerar', 'bm/copiar-atividade' => 'acao_bm_copiar_atividade', 'bm/transferir' => 'acao_bm_transferir',
        'apontamento' => 'acao_apontamento', 'apontamento-pecas' => 'acao_apontamento_pecas', 'mapa-obra/atualizar' => 'acao_mapa_obra_atualizar', 'apontamentos/sincronizar-fase2' => 'acao_sincronizar_apontamentos_fase2',
        'referencia' => 'acao_referencia',
        'estoque/semear-materiais' => 'acao_semear_materiais',
        'estoque-planilha/remessa' => 'acao_estoque_remessa', 'estoque-planilha/remessa-datas' => 'acao_estoque_remessa_datas', 'estoque-planilha/material' => 'acao_estoque_material', 'estoque-planilha/consumo' => 'acao_estoque_consumo', 'estoque-planilha/consumo-celula' => 'acao_estoque_consumo_celula', 'estoque-planilha/consumo-semana' => 'acao_estoque_consumo_semana',
        'planejamento' => 'acao_salvar_planejamento', 'planos' => 'acao_planos', 'cliente-contrato' => 'acao_cliente_contrato', 'projecao-config' => 'acao_projecao_config', 'fluxo-config' => 'acao_fluxo_config', 'cronograma-importado' => 'acao_cronograma_importado', 'cronograma-equipes' => 'acao_cronograma_equipes', 'rdo/validar' => 'acao_rdo_validar', 'qualidade' => 'acao_qualidade', 'vinculos' => 'acao_vinculos', 'fixadores-atividade' => 'acao_fixadores_atividade', 'cadastro-faltantes' => 'acao_cadastro_faltantes', 'ifc-auditoria' => 'acao_ifc_auditoria',
        'dados-producao/importar' => 'acao_importar_snapshot',
        'machine-token/gerar' => 'acao_gerar_machine_token',
        'machine-token/revogar' => 'acao_revogar_machine_token',
        'popular-qtd-cliente' => 'acao_popular_qtd_cliente',
        'popular-fase2-servicos' => 'acao_popular_fase2_servicos',
        'popular-cliente-fase2' => 'acao_popular_cliente_fase2',
        'atualizar-datas-cronograma' => 'acao_atualizar_datas_cronograma',
        'criar-meta' => 'acao_criar_meta',
    ];
    if (!isset($acoes[$rota])) {
        responder_json(404, ['erro' => 'Ação desconhecida.']);
    }
    $pdo = bd();
    $pdo->beginTransaction();
    try {
        $r = call_user_func($acoes[$rota], $corpo, $usuario);
        registrar_alteracao($rota, $corpo);
        $pdo->commit();
    } catch (Exception $e) {
        $pdo->rollBack();
        throw $e;
    }
    $extra = is_array($r) ? $r : ['celulas' => $r];
    responder_json(200, array_merge(['ok' => true, 'celulas' => 0], $extra, ['versao' => sistema_ler('versao', '0')]));
} catch (ErroValidacao $e) {
    responder_json(400, ['erro' => $e->getMessage()]);
} catch (Exception $e) {
    error_log('obra198: ' . $e->getMessage());
    responder_json(500, ['erro' => 'Falha ao gravar no banco de dados.']);
}

// ----------------------------------------------------------------- tarefas a fazer

// (listas em funções: o roteador acima roda antes de as constantes deste arquivo serem definidas)
function tarefa_status()
{
    return ['pendente', 'andamento', 'concluida', 'cancelada'];
}
function tarefa_prioridades()
{
    return ['baixa', 'normal', 'alta', 'urgente'];
}

function tarefa_agora_brt()
{
    return (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
}

// Administrador vê todas; os demais veem as que foram atribuídas a eles ou que eles mesmos criaram.
// `usuarios` = para quem este usuário pode enviar tarefa (Rótula envia a todos; empresa só para a própria empresa e a Rótula).
function tarefas_listar(array $usuario)
{
    garantir_tarefas();
    $admin = ($usuario['perfil'] ?? '') === 'admin';
    $eu = (int)$usuario['id'];
    $sql = 'SELECT t.*, r.nome AS responsavel_nome, c.nome AS criado_por_nome, ro.nome AS responsavel_empresa, co.nome AS criado_por_empresa,
        (SELECT COUNT(*) FROM tarefas_msgs m WHERE m.tarefa_id = t.id) AS n_msgs, (SELECT MAX(m.id) FROM tarefas_msgs m WHERE m.tarefa_id = t.id) AS ult_msg_id,
        (SELECT m2.usuario_id FROM tarefas_msgs m2 WHERE m2.id = (SELECT MAX(m3.id) FROM tarefas_msgs m3 WHERE m3.tarefa_id = t.id)) AS ult_msg_usuario,
        (SELECT COUNT(*) FROM tarefas_msgs m4 WHERE m4.tarefa_id = t.id AND m4.usuario_id <> ? AND m4.id > COALESCE((SELECT l.ultimo_id FROM tarefas_lidas l WHERE l.usuario_id = ? AND l.tarefa_id = t.id), 0)) AS nao_lidas FROM tarefas t
        LEFT JOIN usuarios r ON r.id = t.responsavel_id LEFT JOIN usuarios c ON c.id = t.criado_por LEFT JOIN organizacoes ro ON ro.id=r.organizacao_id LEFT JOIN organizacoes co ON co.id=c.organizacao_id';
    $params = [$eu, $eu];
    if (!$admin) {
        $sql .= ' WHERE t.responsavel_id = ? OR t.criado_por = ?';
        array_push($params, $eu, $eu);
    }
    $sql .= ' ORDER BY t.data_fim, t.id';
    $linhas = q_global($sql, $params)->fetchAll();
    foreach ($linhas as &$l) {
        foreach (['id', 'criado_por', 'responsavel_id', 'aviso_dias', 'n_msgs', 'ult_msg_id', 'ult_msg_usuario', 'nao_lidas'] as $k) {
            $l[$k] = (int)$l[$k];
        }
        $l['responsavel_empresa'] = $l['responsavel_empresa'] ?: 'Sem empresa vinculada';
        $l['criado_por_empresa'] = $l['criado_por_empresa'] ?: 'Sem empresa vinculada';
        $l['pessoal'] = $l['criado_por'] === $l['responsavel_id'];
        $l['pode_editar'] = $admin || $l['criado_por'] === $eu;
    }
    unset($l);
    $mural = q_global('SELECT id, usuario_id FROM tarefas_msgs m WHERE tarefa_id = 0 AND '.mural_visibilidade_sql($usuario).' ORDER BY id DESC LIMIT 1')->fetch();
    return ['usuario_id' => $eu, 'admin' => $admin, 'rotula' => tarefa_usuario_rotula($usuario), 'usuarios' => tarefa_destinos($usuario), 'tarefas' => $linhas,
        'mural_ultimo' => $mural ? (int)$mural['id'] : 0, 'mural_ultimo_usuario' => $mural ? (int)$mural['usuario_id'] : 0,
        'mural_nao_lidas' => tarefa_nao_lidas_conversa($eu, 0)];
}

function tarefa_nao_lidas_conversa($eu, $tarefaId)
{
    return (int)q_global('SELECT COUNT(*) FROM tarefas_msgs m WHERE '.mural_filtro_por_usuario_id($eu).' AND m.tarefa_id = ? AND m.usuario_id <> ? AND m.id > COALESCE((SELECT l.ultimo_id FROM tarefas_lidas l WHERE l.usuario_id = ? AND l.tarefa_id = ?), 0)',
        [(int)$tarefaId, (int)$eu, (int)$eu, (int)$tarefaId])->fetchColumn();
}

// Ícone de chat do topo: as conversas em que o usuário está envolvido (criou, recebeu ou mural) com a última mensagem e quantas ainda não leu.
// O administrador pode pedir `todas` e ver também as conversas de que não participa (as mensagens ficam sempre gravadas).
function tarefas_chat_resumo(array $usuario, $todas = false)
{
    garantir_tarefas();
    $eu = (int)$usuario['id'];
    $admin = ($usuario['perfil'] ?? '') === 'admin';
    $todas = $todas && $admin;
    $tarefas = [];
    $sqlT = 'SELECT t.id, t.codigo, t.titulo, t.criado_por, t.responsavel_id, c.nome AS criado_por_nome, r.nome AS responsavel_nome FROM tarefas t
        LEFT JOIN usuarios c ON c.id = t.criado_por LEFT JOIN usuarios r ON r.id = t.responsavel_id';
    foreach ($todas ? q_global($sqlT)->fetchAll() : q_global($sqlT . ' WHERE t.criado_por = ? OR t.responsavel_id = ?', [$eu, $eu])->fetchAll() as $t) {
        $tarefas[(int)$t['id']] = $t;
    }
    $lidas = [];
    foreach (q_global('SELECT tarefa_id, ultimo_id FROM tarefas_lidas WHERE usuario_id = ?', [$eu])->fetchAll() as $l) {
        $lidas[(int)$l['tarefa_id']] = (int)$l['ultimo_id'];
    }
    $conv = [];
    foreach (q_global('SELECT tarefa_id, COUNT(*) AS n, MAX(id) AS ult FROM tarefas_msgs m WHERE '.mural_visibilidade_sql($usuario).' GROUP BY tarefa_id')->fetchAll() as $g) {
        $tid = (int)$g['tarefa_id'];
        if ($tid !== 0 && !isset($tarefas[$tid])) { continue; }
        $conv[$tid] = ['n' => (int)$g['n'], 'ult' => (int)$g['ult']];
    }
    $nao = [];
    foreach (q_global('SELECT m.tarefa_id, COUNT(*) AS n FROM tarefas_msgs m LEFT JOIN tarefas_lidas l ON l.tarefa_id = m.tarefa_id AND l.usuario_id = ?
        WHERE '.mural_visibilidade_sql($usuario).' AND m.usuario_id <> ? AND m.id > COALESCE(l.ultimo_id, 0) GROUP BY m.tarefa_id', [$eu, $eu])->fetchAll() as $g) {
        $nao[(int)$g['tarefa_id']] = (int)$g['n'];
    }
    uasort($conv, function ($a, $b) { return $b['ult'] <=> $a['ult']; });
    $conv = array_slice($conv, 0, 30, true);
    $ultimas = [];
    if ($conv) {
        $ids = array_map(function ($c) { return (int)$c['ult']; }, $conv);
        foreach (q_global('SELECT id, tarefa_id, usuario_id, autor, texto, arquivo_nome, criado_em FROM tarefas_msgs WHERE id IN (' . implode(',', $ids) . ')')->fetchAll() as $m) {
            $ultimas[(int)$m['tarefa_id']] = $m;
        }
    }
    $lista = [];
    $total = 0;
    foreach ($conv as $tid => $c) {
        $m = $ultimas[$tid] ?? null;
        if (!$m) { continue; }
        $t = $tarefas[$tid] ?? null;
        $envolvido = $tid === 0 || ($t && ((int)$t['criado_por'] === $eu || (int)$t['responsavel_id'] === $eu));
        $n = $envolvido ? ($nao[$tid] ?? 0) : 0;
        $total += $n;
        $texto = trim((string)$m['texto']);
        $lista[] = ['tarefa_id' => $tid, 'codigo' => $t['codigo'] ?? null, 'titulo' => $tid === 0 ? 'Mural da equipe' : ($t['titulo'] ?? ''),
            'de' => $t ? ($t['criado_por_nome'] ?? '—') : null, 'para' => $t ? ($t['responsavel_nome'] ?? '—') : null,
            'ultimo_id' => (int)$m['id'], 'ultimo_autor' => $m['autor'], 'ultimo_minha' => (int)$m['usuario_id'] === $eu,
            'ultimo_texto' => $texto !== '' ? mb_substr($texto, 0, 140) . (mb_strlen($texto) > 140 ? '…' : '') : ($m['arquivo_nome'] ? '📎 ' . $m['arquivo_nome'] : ''),
            'ultimo_em' => $m['criado_em'], 'n_msgs' => $c['n'], 'nao_lidas' => $n, 'envolvido' => $envolvido];
    }
    // o total do ícone conta só o que é meu (o administrador não "recebe" as conversas dos outros)
    return ['conversas' => $lista, 'nao_lidas' => $total, 'todas' => $todas, 'admin' => $admin, 'usuario_id' => $eu];
}

function acao_tarefas_chat(array $corpo, array $usuario)
{
    garantir_tarefas();
    $eu = (int)$usuario['id'];
    if ((string)($corpo['acao'] ?? '') === 'lidas_tudo') {   // marca como lidas todas as conversas em que estou envolvido
        $sql = 'SELECT m.tarefa_id, MAX(m.id) AS ult FROM tarefas_msgs m LEFT JOIN tarefas t ON t.id = m.tarefa_id
            WHERE '.mural_visibilidade_sql($usuario).' AND (m.tarefa_id = 0 OR t.criado_por = ? OR t.responsavel_id = ?) GROUP BY m.tarefa_id';
        foreach (q_global($sql, [$eu, $eu])->fetchAll() as $g) {
            tarefa_marcar_lida($eu, (int)$g['tarefa_id'], (int)$g['ult']);
        }
        return tarefas_chat_resumo($usuario, false);
    }
    throw new ErroValidacao('Ação inválida.');
}

// ---- conversa entre os usuários (mural da equipe e conversa de cada tarefa), só para comunicação e envio de arquivos
function tarefas_msgs_listar(array $usuario, $tarefaId)
{
    garantir_tarefas();
    $tarefaId = (int)$tarefaId;
    if (!tarefa_conversa_acesso($usuario, $tarefaId)) {
        throw new ErroValidacao('Você não participa desta tarefa.');
    }
    $l = q_global('SELECT m.id,m.tarefa_id,m.usuario_id,m.autor,m.texto,m.arquivo_nome,m.arquivo_tipo,m.arquivo_tam,(m.arquivo IS NOT NULL) AS tem_arquivo,m.criado_em,m.organizacao_id,COALESCE(m.empresa_snapshot,o.nome) AS autor_empresa
        FROM tarefas_msgs m LEFT JOIN usuarios u ON u.id=m.usuario_id LEFT JOIN organizacoes o ON o.id=u.organizacao_id WHERE '.mural_visibilidade_sql($usuario).' AND m.tarefa_id = ? ORDER BY m.id DESC LIMIT 300', [$tarefaId])->fetchAll();
    $admin = ($usuario['perfil'] ?? '') === 'admin';
    foreach ($l as &$m) {
        foreach (['id', 'tarefa_id', 'usuario_id', 'arquivo_tam'] as $k) {
            $m[$k] = (int)$m[$k];
        }
        $m['tem_arquivo'] = (bool)$m['tem_arquivo'];
        $m['minha'] = $m['usuario_id'] === (int)$usuario['id'];
        $m['pode_excluir'] = $admin;   // as mensagens ficam gravadas: só o administrador apaga
    }
    unset($m);
    if ($l) {   // quem abre a conversa leu até a última mensagem
        tarefa_marcar_lida((int)$usuario['id'], $tarefaId, max(array_map(function ($x) { return (int)$x['id']; }, $l)));
    }
    return ['tarefa' => $tarefaId, 'mensagens' => array_reverse($l), 'usuario_id' => (int)$usuario['id'], 'empresas_mural' => $tarefaId===0?mural_empresas_opcoes($usuario):[], 'mural_empresa_padrao' => usuario_identidade_empresa($usuario)['organizacao_id']];
}

function acao_tarefas_msgs(array $corpo, array $usuario)
{
    garantir_tarefas();
    $acao = (string)($corpo['acao'] ?? '');
    $avisosMsg = [];
    $tarefaId = (int)($corpo['tarefa'] ?? 0);
    if (!tarefa_conversa_acesso($usuario, $tarefaId)) {
        throw new ErroValidacao('Você não participa desta tarefa.');
    }
    if ($acao === 'enviar') {
        $texto = trim((string)($corpo['texto'] ?? ''));
        if ($texto === '' || mb_strlen($texto) > 4000) {
            throw new ErroValidacao('Escreva a mensagem (até 4.000 caracteres).');
        }
        try{$empresaMsg=mensagem_empresa_snapshot($usuario,$tarefaId,$corpo);}catch(InvalidArgumentException $e){throw new ErroValidacao($e->getMessage());}
        q_global('INSERT INTO tarefas_msgs (tarefa_id, usuario_id, autor, texto, criado_em,organizacao_id,empresa_snapshot) VALUES (?, ?, ?, ?, ?,?,?)',
            [$tarefaId,(int)$usuario['id'],mb_substr((string)$usuario['nome'],0,100),$texto,tarefa_agora_brt(),$empresaMsg['id'],$empresaMsg['nome']]);
        if ($tarefaId > 0) {   // conversa da tarefa avisa a outra ponta por e-mail; o mural (todos os usuários) não manda e-mail
            $tt = q_global('SELECT * FROM tarefas WHERE id = ?', [$tarefaId])->fetch();
            if ($tt) { $avisosMsg = tarefa_notificar($tt, $usuario, 'mensagem', ['Mensagem: ' . mb_substr($texto, 0, 600) . (mb_strlen($texto) > 600 ? '…' : '')]); }
        } else {   // mural da equipe: não avisa todos os usuários, mas a caixa da gestão recebe cada mensagem
            email_gestao_evento('Mensagem no Mural da equipe de ' . $usuario['nome'], ['Mural da equipe (aba Tarefas)', 'De: ' . $usuario['nome'] . ($empresaMsg['nome'] ? ' · ' . $empresaMsg['nome'] : ''), '',
                mb_substr($texto, 0, 2000) . (mb_strlen($texto) > 2000 ? '…' : ''), '', 'Abrir no sistema: ' . url_base_sistema() . '/index.php?aba=tarefas'], 'mural');
        }
    } elseif ($acao === 'excluir') {
        $m = q_global('SELECT * FROM tarefas_msgs WHERE id = ? AND tarefa_id = ?', [(int)($corpo['id'] ?? 0), $tarefaId])->fetch();
        if (!$m) {
            throw new ErroValidacao('Mensagem não encontrada.');
        }
        if (($usuario['perfil'] ?? '') !== 'admin') {
            throw new ErroValidacao('As mensagens ficam gravadas: só o administrador pode apagar.');
        }
        q_global('DELETE FROM tarefas_msgs WHERE id = ?', [(int)$m['id']]);
        if (!empty($m['arquivo'])) {
            @unlink(tarefas_arquivos_dir() . '/' . basename((string)$m['arquivo']));
        }
    } else {
        throw new ErroValidacao('Ação inválida.');
    }
    $r = tarefas_msgs_listar($usuario, $tarefaId);
    if (!empty($avisosMsg)) { $r['aviso_email'] = implode(' · ', $avisosMsg); }
    return $r;
}

// ---- Configurações pessoais (aba Configurações) -------------------------------------------------------------------
function configuracoes_ler(array $usuario)
{
    $u = q_global('SELECT id, nome, login, perfil, empresa, email, tema, menu_pos FROM usuarios WHERE id = ?', [(int)$usuario['id']])->fetch();
    $pref = preferencias_usuario((int)$usuario['id']);
    $obras = q_global('SELECT o.nome FROM usuarios_obras uo JOIN obras o ON o.id = uo.obra_id WHERE uo.usuario_id = ? ORDER BY o.nome', [(int)$usuario['id']])->fetchAll(PDO::FETCH_COLUMN);
    $mods = modulos_usuario($usuario);
    $ult = q_global("SELECT quando FROM auditoria_global WHERE usuario = ? AND acao = 'senha_alterada' ORDER BY id DESC LIMIT 1", [$u['login']])->fetchColumn();
    return [
        'nome' => $u['nome'], 'login' => $u['login'], 'perfil' => $u['perfil'], 'empresa' => usuario_identidade_empresa($u)['empresa_nome'], 'email' => (string)($u['email'] ?? ''),
        'idioma' => $pref['idioma'], 'tam_texto' => $pref['tam_texto'], 'email_tarefas' => $pref['email_tarefas'],
        'tema' => in_array((string)$u['tema'], TEMAS_VALIDOS, true) ? $u['tema'] : '',
        'menu' => ($u['menu_pos'] ?? '') === 'topo' ? 'topo' : 'lateral',
        'tutorial' => $pref['tutorial'],
        'obras' => $obras ?: [], 'modulos' => $mods,
        'senha_alterada_em' => $ult ?: null,
        'idiomas' => IDIOMAS_VALIDOS, 'temas' => TEMAS_VALIDOS,
        'identidade' => ['empresas' => identidade_empresas_editaveis($usuario), 'dados' => identidade_mapa($usuario)],
        'logos_obra' => logos_obra_estado($usuario),
        'redmine' => (function () use ($usuario) { require_once __DIR__ . '/inc/redmine_conta.php'; return rmc_estado($usuario); })(),
    ];
}

// ---- Logos da capa dos relatórios da obra aberta (Configurações › painel "Logos dos relatórios desta obra"; também em Administração e em
// Central de obras › Editar dados da obra): própria empresa (gestão) e cliente, em obra_config.logo_relatorio_gestao / logo_relatorio_cliente.
function logos_obra_estado(array $usuario)
{
    $obraId = (int)obra_atual_id();
    if ($obraId <= 0 || !usuario_admin_da_obra($usuario, $obraId)) {
        return ['pode' => false];
    }
    $r = ['pode' => true, 'obra' => (string)q_global('SELECT nome FROM obras WHERE id = ?', [$obraId])->fetchColumn(), 'gestao' => '', 'cliente' => '',
        'obra_logo' => identidade_logo_da_obra(),
        'legada' => q_global("SELECT valor FROM obra_config WHERE obra_id = ? AND chave = 'dados_legados'", [$obraId])->fetchColumn() !== '0'];
    foreach (identidade_logos_relatorio() as $k => $v) {
        $r[$k] = $v;
    }
    return $r;
}
function acao_logos_obra(array $corpo, array $usuario)
{
    $obraId = (int)obra_atual_id();
    if ($obraId <= 0 || !usuario_admin_da_obra($usuario, $obraId)) {
        throw new ErroValidacao('Só o administrador da obra altera os logos dos relatórios.');
    }
    $mud = [];
    foreach (['gestao' => 'logo_relatorio_gestao', 'cliente' => 'logo_relatorio_cliente'] as $tipo => $chave) {
        $remover = !empty($corpo['remover_' . $tipo]);
        $logo = (string)($corpo[$tipo] ?? '');
        if (!$remover && $logo === '') {
            continue;
        }
        if (!$remover) {
            if (!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', $logo, $m) || strlen($logo) > 2800000) {
                throw new ErroValidacao('Envie o logo em PNG, JPG ou WEBP de até 2 MB.');
            }
            $bin = base64_decode($m[2], true);
            if ($bin === false || !@getimagesizefromstring($bin)) {
                throw new ErroValidacao('O arquivo enviado não é uma imagem válida.');
            }
        }
        q_global('DELETE FROM obra_config WHERE obra_id = ? AND chave = ?', [$obraId, $chave]);
        if (!$remover) {
            q_global('INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, ?, ?)', [$obraId, $chave, $logo]);
        }
        $mud[] = ($remover ? 'removido o logo ' : 'novo logo ') . ($tipo === 'gestao' ? 'da própria empresa' : 'do cliente');
    }
    if (!$mud) {
        throw new ErroValidacao('Escolha um logo ou marque para voltar ao padrão.');
    }
    registrar_alteracao('logos_relatorio', ['alteracoes' => $mud]);
    return ['ok' => true, 'logos_obra' => logos_obra_estado($usuario)];
}

// ---- Identidade visual dos relatórios por empresa (2026-10-26): logo + cor; o cliente continua sendo a Rótula.
// Fica em config_global.identidade_empresas = { "EJ": { logo: "data:image/png;base64,…", cor: "#rrggbb", por, em } }.
// Logo cadastrado na obra aberta (portal de obras › Editar dados da obra): vai no lado "Cliente" da capa dos relatórios, no lugar da Rótula.
// Reduzido para até 480 × 160 px (quando o servidor tem GD) para não pesar em toda abertura; sem logo na obra devolve '' (a capa usa a Rótula).
function identidade_logos_relatorio(): array
{
    $logos = [];
    $campos = ['logo_relatorio_gestao' => 'gestao', 'logo_relatorio_cliente' => 'cliente'];
    $linhas = q_global('SELECT chave, valor FROM obra_config WHERE obra_id = ? AND chave IN (?, ?)',
        array_merge([obra_atual_id()], array_keys($campos)));
    foreach ($linhas as $linha) {
        $logos[$campos[$linha['chave']]] = identidade_normalizar_logo((string)$linha['valor']);
    }
    return $logos;
}

function identidade_logo_da_obra()
{
    try {
        $logo = (string)q_global('SELECT logo FROM obras WHERE id = ?', [obra_atual_id()])->fetchColumn();
    } catch (Throwable $e) {
        return '';
    }
    return identidade_normalizar_logo($logo);
}

function identidade_normalizar_logo(string $logo): string
{
    if (!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', $logo, $m)) { return ''; }
    if (function_exists('imagecreatefromstring') && function_exists('imagepng')) {
        $bin = base64_decode($m[2], true);
        $im = $bin !== false ? @imagecreatefromstring($bin) : false;
        if ($im) {
            $im = identidade_recortar_margem($im);   // logo quadrado com muita margem branca ficava minúsculo na capa (44 px de altura)
            $w = imagesx($im); $h = imagesy($im);
            $f = min(1, 480 / max(1, $w), 160 / max(1, $h));
            $nw = max(1, (int)round($w * $f)); $nh = max(1, (int)round($h * $f));
            $novo = imagecreatetruecolor($nw, $nh);
            imagealphablending($novo, false); imagesavealpha($novo, true);
            imagefill($novo, 0, 0, imagecolorallocatealpha($novo, 255, 255, 255, 127));
            imagecopyresampled($novo, $im, 0, 0, 0, 0, $nw, $nh, $w, $h);
            ob_start(); imagepng($novo); $png = (string)ob_get_clean();
            if ($png !== '') { return 'data:image/png;base64,' . base64_encode($png); }
        }
    }
    return strlen($logo) <= 600 * 1024 ? $logo : '';
}
/** Corta a margem branca ou transparente em volta do logo (deixa 4% de folga). Devolve a mesma imagem se não houver margem. */
function identidade_recortar_margem($im)
{
    $w = imagesx($im); $h = imagesy($im);
    if ($w < 8 || $h < 8 || $w * $h > 4000000) { return $im; }
    imagepalettetotruecolor($im);
    $fundo = function ($x, $y) use ($im) {
        $c = imagecolorat($im, $x, $y);
        return (($c >> 24) & 127) >= 110 || ((($c >> 16) & 255) >= 236 && (($c >> 8) & 255) >= 236 && ($c & 255) >= 236);
    };
    $linhaVazia = function ($y) use ($w, $fundo) { for ($x = 0; $x < $w; $x += 2) { if (!$fundo($x, $y)) { return false; } } return true; };
    $colunaVazia = function ($x, $y0, $y1) use ($fundo) { for ($y = $y0; $y <= $y1; $y += 2) { if (!$fundo($x, $y)) { return false; } } return true; };
    $t = 0; while ($t < $h - 1 && $linhaVazia($t)) { $t++; }
    if ($t >= $h - 1) { return $im; }   // tudo fundo
    $b = $h - 1; while ($b > $t && $linhaVazia($b)) { $b--; }
    $l = 0; while ($l < $w - 1 && $colunaVazia($l, $t, $b)) { $l++; }
    $r = $w - 1; while ($r > $l && $colunaVazia($r, $t, $b)) { $r--; }
    $fx = (int)round(($r - $l + 1) * 0.04); $fy = (int)round(($b - $t + 1) * 0.04);
    $l = max(0, $l - $fx); $t = max(0, $t - $fy); $r = min($w - 1, $r + $fx); $b = min($h - 1, $b + $fy);
    if ($l === 0 && $t === 0 && $r === $w - 1 && $b === $h - 1) { return $im; }
    $novo = imagecrop($im, ['x' => $l, 'y' => $t, 'width' => $r - $l + 1, 'height' => $b - $t + 1]);
    return $novo ?: $im;
}
function identidade_todas()
{
    $d = json_decode((string)global_ler('identidade_empresas', '{}'), true);
    return is_array($d) ? $d : [];
}
function identidade_chave($e)
{
    return mb_strtoupper(trim((string)$e));
}
// Empresas cuja identidade o usuário pode editar: o administrador, todas; o editor de uma empresa, só a dele; leitura e Rótula sem empresa, nenhuma.
function identidade_empresas_editaveis(array $u)
{
    if(($u['perfil']??'')==='admin')return array_map('identidade_chave',q_global('SELECT nome FROM organizacoes ORDER BY nome')->fetchAll(PDO::FETCH_COLUMN));
    $v=usuario_identidade_empresa($u);
    return $v['vinculada'] && ($u['perfil']??'')!=='leitura'?[identidade_chave($v['empresa_nome'])]:[];
}
function identidade_mapa(array $u)
{
    $out=(array)identidade_contexto_relatorio($u);$legado=identidade_todas();
    foreach($out as $chave=>&$d){
        $ant=$legado[$chave]??($legado[identidade_chave($d['nome']??'')]??[]);
        foreach(['logo','cor','cor2'] as $campo)if(($d[$campo]??'')==='' && !empty($ant[$campo]))$d[$campo]=$ant[$campo];
    }
    unset($d);return (object)$out;
}
function acao_identidade(array $corpo, array $usuario)
{
    $emp = identidade_chave($corpo['empresa'] ?? '');
    if ($emp === '' || !in_array($emp, identidade_empresas_editaveis($usuario), true)) {
        throw new ErroValidacao('Você não pode alterar a identidade visual desta empresa.');
    }
    $todas = identidade_todas();
    $atual = $todas[$emp] ?? [];
    if (($corpo['acao'] ?? '') === 'identidade_remover') {
        unset($todas[$emp]);
        registrar_global('identidade_removida', ['empresa' => $emp, 'por' => $usuario['login'] ?? '']);
    } else {
        $cor = trim((string)($corpo['cor'] ?? ''));
        if ($cor !== '' && !preg_match('/^#[0-9a-fA-F]{6}$/', $cor)) {
            throw new ErroValidacao('Cor inválida (use o formato #rrggbb).');
        }
        $cor2 = trim((string)($corpo['cor2'] ?? ''));
        if ($cor2 !== '' && !preg_match('/^#[0-9a-fA-F]{6}$/', $cor2)) {
            throw new ErroValidacao('Cor secundária inválida (use o formato #rrggbb).');
        }
        $logo = (string)($atual['logo'] ?? '');
        if (!empty($corpo['remover_logo'])) {
            $logo = '';
        }
        if (isset($corpo['logo']) && $corpo['logo'] !== '' && $corpo['logo'] !== null) {
            if (!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', (string)$corpo['logo'], $m)) {
                throw new ErroValidacao('Envie o logo em PNG, JPG ou WEBP.');
            }
            $bin = base64_decode($m[2], true);
            if ($bin === false || strlen($bin) > 400 * 1024) {
                throw new ErroValidacao('O logo passa de 400 KB. Use uma imagem menor.');
            }
            $info = @getimagesizefromstring($bin);
            if (!$info || $info[0] < 20 || $info[1] < 10 || $info[0] > 2500 || $info[1] > 2500 || !in_array($info[2], [IMAGETYPE_PNG, IMAGETYPE_JPEG, IMAGETYPE_WEBP], true)) {
                throw new ErroValidacao('Imagem inválida: envie um PNG, JPG ou WEBP de até 2.500 px.');
            }
            $logo = (string)$corpo['logo'];
        }
        if ($logo === '' && $cor === '' && $cor2 === '') {
            unset($todas[$emp]);
        } else {
            $todas[$emp] = ['logo' => $logo, 'cor' => $cor, 'cor2' => $cor2, 'por' => $usuario['nome'] ?? '', 'em' => tarefa_agora_brt()];
        }
        registrar_global('identidade_salva', ['empresa' => $emp, 'por' => $usuario['login'] ?? '', 'logo' => $logo !== '', 'cor' => $cor, 'cor2' => $cor2]);
    }
    $orgsIdent=[];foreach(q_global('SELECT id,nome FROM organizacoes')->fetchAll() as $o)if(identidade_chave($o['nome'])===$emp)$orgsIdent[]=(int)$o['id'];
    if(count($orgsIdent)!==1)throw new ErroValidacao('Não foi possível identificar uma única empresa cadastrada. Revise o vínculo no painel administrativo.');
    $porOrg=cfg_json_ler('identidade_organizacoes');$chaveOrg=(string)$orgsIdent[0];
    if(isset($todas[$emp]))$porOrg[$chaveOrg]=$todas[$emp];else unset($porOrg[$chaveOrg]);
    global_gravar('identidade_organizacoes',json_encode($porOrg,JSON_UNESCAPED_UNICODE));
    global_gravar('identidade_empresas', json_encode($todas, JSON_UNESCAPED_UNICODE));
    return ['ok' => true, 'identidade' => ['empresas' => identidade_empresas_editaveis($usuario), 'dados' => identidade_mapa($usuario)]];
}

function acao_configuracoes(array $corpo, array $usuario)
{
    $id = (int)$usuario['id'];
    $acao = (string)($corpo['acao'] ?? '');
    $u = q_global('SELECT id, nome, login, senha, email FROM usuarios WHERE id = ? AND ativo = 1', [$id])->fetch();
    if (!$u) {
        throw new ErroValidacao('Usuário não encontrado. Entre de novo.');
    }
    garantir_preferencias_usuario();
    if ($acao === 'identidade' || $acao === 'identidade_remover') {
        return acao_identidade($corpo, $usuario);
    }
    if ($acao === 'logos_obra') {
        return acao_logos_obra($corpo, $usuario);
    }
    if ($acao === 'redmine_conectar' || $acao === 'redmine_desconectar') {   // Configurações › Conexão com o Redmine (chave pessoal da API)
        require_once __DIR__ . '/inc/redmine_conta.php';
        try {
            $estado = $acao === 'redmine_conectar' ? rmc_conectar($usuario, (string)($corpo['chave'] ?? '')) : rmc_desconectar($usuario);
        } catch (InvalidArgumentException $e) {
            throw new ErroValidacao($e->getMessage());
        } catch (RuntimeException $e) {
            throw new ErroValidacao($e->getMessage());
        }
        return ['ok' => true, 'redmine' => $estado];
    }
    if ($acao === 'perfil') {
        $nome = trim(strip_tags((string)($corpo['nome'] ?? '')));
        $nome = preg_replace('/\s+/u', ' ', $nome);
        if (mb_strlen($nome) < 2 || mb_strlen($nome) > 80) {
            throw new ErroValidacao('Informe o nome (de 2 a 80 caracteres).');
        }
        $email = trim((string)($corpo['email'] ?? ''));
        if ($email !== '') {
            if (mb_strlen($email) > 150 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new ErroValidacao('E-mail inválido.');
            }
            $outro = q_global('SELECT id FROM usuarios WHERE LOWER(email) = ? AND id <> ?', [mb_strtolower($email), $id])->fetchColumn();
            if ($outro) {
                throw new ErroValidacao('Este e-mail já está em uso por outro usuário.');
            }
        }
        q_global('UPDATE usuarios SET nome = ?, email = ? WHERE id = ?', [$nome, $email !== '' ? $email : null, $id]);
        registrar_global('perfil_alterado', ['usuario' => $u['login']]);
        return ['ok' => true, 'mensagem' => 'Dados atualizados.', 'nome' => $nome, 'email' => $email];
    }
    if ($acao === 'senha') {
        $atual = (string)($corpo['atual'] ?? '');
        $nova = (string)($corpo['nova'] ?? '');
        $conf = (string)($corpo['confirmar'] ?? '');
        $limite = date('Y-m-d H:i:s', time() - 900);
        $falhas = (int)q_global("SELECT COUNT(*) FROM auditoria_global WHERE usuario = ? AND acao = 'senha_falha' AND quando >= ?", [$u['login'], $limite])->fetchColumn();
        if ($falhas >= 5) {
            throw new ErroValidacao('Muitas tentativas com a senha atual errada. Aguarde 15 minutos e tente de novo.');
        }
        if ($atual === '' || !password_verify($atual, (string)$u['senha'])) {
            registrar_global('senha_falha', null);
            throw new ErroValidacao('A senha atual não confere.');
        }
        if (strlen($nova) < 8) {
            throw new ErroValidacao('A nova senha precisa ter pelo menos 8 caracteres.');
        }
        if (strlen($nova) > 200) {
            throw new ErroValidacao('A nova senha é longa demais (máximo 200 caracteres).');
        }
        if ($nova !== $conf) {
            throw new ErroValidacao('A confirmação da nova senha não confere.');
        }
        if (hash_equals($atual, $nova)) {
            throw new ErroValidacao('A nova senha precisa ser diferente da atual.');
        }
        if (mb_strtolower($nova) === mb_strtolower((string)$u['login'])) {
            throw new ErroValidacao('A senha não pode ser igual ao seu login.');
        }
        q_global('UPDATE usuarios SET senha = ? WHERE id = ?', [password_hash($nova, PASSWORD_DEFAULT), $id]);
        registrar_global('senha_alterada', null);
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        return ['ok' => true, 'mensagem' => 'Senha alterada. Use a nova senha no próximo acesso.'];
    }
    if ($acao === 'preferencias') {
        $idioma = (string)($corpo['idioma'] ?? 'pt-BR');
        $tam = (string)($corpo['tam_texto'] ?? 'normal');
        $tema = (string)($corpo['tema'] ?? '');
        $menu = (string)($corpo['menu'] ?? 'lateral');
        if (!in_array($idioma, IDIOMAS_VALIDOS, true)) { throw new ErroValidacao('Idioma inválido.'); }
        if (!in_array($tam, TAMANHOS_TEXTO, true)) { throw new ErroValidacao('Tamanho de texto inválido.'); }
        if ($tema !== '' && !in_array($tema, TEMAS_VALIDOS, true)) { throw new ErroValidacao('Tema inválido.'); }
        if (!in_array($menu, MENUS_VALIDOS, true)) { throw new ErroValidacao('Posição do menu inválida.'); }
        $emailTar = array_key_exists('email_tarefas', $corpo) ? (empty($corpo['email_tarefas']) ? '0' : null) : null;   // '0' = desligado; vazio = ligado
        q_global('UPDATE usuarios SET idioma = ?, tam_texto = ?, tema = ?, menu_pos = ?, email_tarefas = ? WHERE id = ?',
            [$idioma, $tam, $tema !== '' ? $tema : null, $menu === 'topo' ? 'topo' : null, $emailTar, $id]);
        return ['ok' => true, 'mensagem' => 'Preferências salvas.', 'email_tarefas' => $emailTar !== '0', 'idioma' => $idioma, 'tam_texto' => $tam, 'tema' => $tema, 'menu' => $menu];
    }
    if ($acao === 'tutorial') {
        $in = $corpo['tutorial'] ?? [];
        $limpo = [];
        if (is_array($in)) {
            foreach (array_slice($in, 0, 300, true) as $chave => $passos) {
                if (!is_string($chave) || !preg_match('/^[a-z0-9_.-]{1,40}$/', $chave) || !is_array($passos)) { continue; }
                $lista = [];
                foreach (array_slice($passos, 0, 60) as $n) {
                    if (is_int($n) || (is_string($n) && ctype_digit($n))) {
                        $n = (int)$n;
                        if ($n >= 0 && $n < 60) { $lista[$n] = $n; }
                    }
                }
                if ($lista) { $limpo[$chave] = array_values($lista); }
            }
        }
        q_global('UPDATE usuarios SET tutorial = ? WHERE id = ?', [$limpo ? json_encode($limpo) : null, $id]);
        return ['ok' => true, 'tutorial' => $limpo];
    }
    throw new ErroValidacao('Ação desconhecida.');
}

function acao_tarefas(array $corpo, array $usuario)
{
    garantir_tarefas();
    $admin = ($usuario['perfil'] ?? '') === 'admin';
    $eu = (int)$usuario['id'];
    $acao = (string)($corpo['acao'] ?? '');
    $id = isset($corpo['id']) ? (int)$corpo['id'] : 0;
    $t = $id ? q_global('SELECT * FROM tarefas WHERE id = ?', [$id])->fetch() : null;
    if ($id && !$t) {
        throw new ErroValidacao('Tarefa não encontrada. Recarregue a tela.');
    }
    $agora = tarefa_agora_brt();
    $avisos = [];   // frases sobre os e-mails (quem recebeu / quem está sem e-mail), mostradas na tela
    $rotSt = ['pendente' => 'A fazer', 'andamento' => 'Em andamento', 'concluida' => 'Concluída', 'cancelada' => 'Cancelada'];
    if ($acao === 'salvar') {
        if ($t && !$admin && (int)$t['criado_por'] !== $eu) {
            throw new ErroValidacao('Só quem criou a tarefa (ou o administrador) pode alterar os dados dela. Você pode mudar o andamento e escrever o retorno.');
        }
        $titulo = trim((string)($corpo['titulo'] ?? ''));
        if ($titulo === '' || mb_strlen($titulo) > 200) {
            throw new ErroValidacao('Informe o título da tarefa (até 200 caracteres).');
        }
        $ini = (string)($corpo['data_inicio'] ?? '');
        $fim = (string)($corpo['data_fim'] ?? '');
        if (!data_valida($ini)) {
            throw new ErroValidacao('Informe a data de início.');
        }
        if (!data_valida($fim)) {
            throw new ErroValidacao('Informe a data de conclusão.');
        }
        if ($fim < $ini) {
            throw new ErroValidacao('A data de conclusão não pode ser anterior à data de início.');
        }
        $aviso = isset($corpo['aviso_dias']) && $corpo['aviso_dias'] !== '' ? (int)$corpo['aviso_dias'] : 2;
        if ($aviso < 0 || $aviso > 60) {
            throw new ErroValidacao('O aviso deve ser de 0 a 60 dias antes da conclusão.');
        }
        $prio = (string)($corpo['prioridade'] ?? 'normal');
        if (!in_array($prio, tarefa_prioridades(), true)) {
            throw new ErroValidacao('Prioridade inválida.');
        }
        // Para quem enviar: usuário da Rótula envia a todos; usuário de empresa só para a própria empresa e para a Rótula (nunca para outra empresa terceira)
        $resp = $t ? (int)$t['responsavel_id'] : $eu;
        if (!empty($corpo['responsavel_id'])) {
            $novo = (int)$corpo['responsavel_id'];
            if ($novo !== $eu && !($t && $novo === (int)$t['responsavel_id'])) {
                if (!q_global('SELECT id FROM usuarios WHERE id = ? AND ativo = 1', [$novo])->fetch()) {
                    throw new ErroValidacao('Responsável inválido.');
                }
                if (!in_array($novo, array_column(tarefa_destinos($usuario), 'id'), true)) {
                    throw new ErroValidacao('Você não pode enviar tarefa para este usuário. Confira o vínculo da sua empresa e os destinatários permitidos.');
                }
            }
            $resp = $novo;
        }
        $desc = trim((string)($corpo['descricao'] ?? ''));
        if ($t) {
            q_global('UPDATE tarefas SET titulo=?, descricao=?, responsavel_id=?, data_inicio=?, data_fim=?, aviso_dias=?, prioridade=?, atualizado_em=? WHERE id=?',
                [$titulo, $desc !== '' ? $desc : null, $resp, $ini, $fim, $aviso, $prio, $agora, $id]);
        } else {
            q_global('INSERT INTO tarefas (titulo, descricao, criado_por, responsavel_id, data_inicio, data_fim, aviso_dias, prioridade, status, criado_em, atualizado_em, codigo)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$titulo, $desc !== '' ? $desc : null, $eu, $resp, $ini, $fim, $aviso, $prio, 'pendente', $agora, $agora, tarefa_novo_codigo(substr($agora, 0, 4))]);
        }
        // E-mail: tarefa enviada a outra pessoa (nova ou passada para outro responsável) vai para o e-mail de cadastro dela
        if ($resp !== $eu && (!$t || (int)$t['responsavel_id'] !== $resp)) {
            $nova = q_global('SELECT * FROM tarefas WHERE id = ?', [$t ? $id : (int)bd()->lastInsertId()])->fetch();
            if ($nova) {
                $extra = [];
                if ($desc !== '') { $extra[] = 'Descrição: ' . $desc; }
                $avisos = tarefa_notificar($nova, $usuario, 'enviada', $extra, [$resp]);
            }
        }
    } elseif ($acao === 'status') {
        if (!$t) {
            throw new ErroValidacao('Tarefa não encontrada.');
        }
        if (!$admin && (int)$t['criado_por'] !== $eu && (int)$t['responsavel_id'] !== $eu) {
            throw new ErroValidacao('Esta tarefa não é sua.');
        }
        $st = (string)($corpo['status'] ?? '');
        if (!in_array($st, tarefa_status(), true)) {
            throw new ErroValidacao('Situação inválida.');
        }
        $retorno = array_key_exists('retorno', $corpo) ? trim((string)$corpo['retorno']) : (string)($t['retorno'] ?? '');
        $iniciada = (string)($t['iniciada_em'] ?? '');
        if ($iniciada === '' && in_array($st, ['andamento', 'concluida'], true)) {
            $iniciada = $agora;   // primeira vez que a tarefa sai de "A fazer"
        }
        q_global('UPDATE tarefas SET status=?, retorno=?, concluida_em=?, iniciada_em=?, atualizado_em=? WHERE id=?',
            [$st, $retorno !== '' ? $retorno : null, $st === 'concluida' ? $agora : null, $iniciada !== '' ? $iniciada : null, $agora, $id]);
        // E-mail: resposta (situação ou retorno mudou) avisa a outra ponta: quem criou e/ou o responsável, menos quem respondeu
        if ($st !== (string)$t['status'] || $retorno !== (string)($t['retorno'] ?? '')) {
            $nova = q_global('SELECT * FROM tarefas WHERE id = ?', [$id])->fetch();
            $extra = ['Situação: ' . ($rotSt[$st] ?? $st)];
            if ($retorno !== '') { $extra[] = 'Retorno: ' . $retorno; }
            $avisos = tarefa_notificar($nova, $usuario, 'resposta', $extra);
        }
    } elseif ($acao === 'excluir') {
        if (!$t) {
            throw new ErroValidacao('Tarefa não encontrada.');
        }
        if (!$admin && (int)$t['criado_por'] !== $eu) {
            throw new ErroValidacao('Só quem criou a tarefa (ou o administrador) pode excluí-la.');
        }
        foreach (q_global('SELECT arquivo FROM tarefas_msgs WHERE tarefa_id = ? AND arquivo IS NOT NULL', [$id])->fetchAll() as $a) {
            @unlink(tarefas_arquivos_dir() . '/' . basename((string)$a['arquivo']));
        }
        q_global('DELETE FROM tarefas_msgs WHERE tarefa_id = ?', [$id]);
        q_global('DELETE FROM tarefas WHERE id = ?', [$id]);
    } else {
        throw new ErroValidacao('Ação de tarefa inválida.');
    }
    $r = tarefas_listar($usuario);
    if ($avisos) { $r['aviso_email'] = implode(' · ', $avisos); }
    return $r;
}

// ----------------------------------------------------------------- ações

function acao_producao(array $corpo, array $usuario)
{
    $emp = q('SELECT * FROM empresas WHERE aba = ?', [$corpo['aba'] ?? ''])->fetch();
    if (!$emp) {
        throw new ErroValidacao('Empresa inválida.');
    }
    if (!empty($usuario['empresa']) && $usuario['empresa'] !== $emp['nome']) {
        throw new ErroValidacao('Seu usuário só pode lançar produção da empresa ' . $usuario['empresa'] . '.');
    }
    $cols = q('SELECT col FROM servicos WHERE empresa_id = ?', [$emp['id']])->fetchAll(PDO::FETCH_COLUMN);
    $o = obra_info();
    $del = bd()->prepare('DELETE FROM producao WHERE obra_id = ? AND empresa_id = ? AND data = ? AND col = ?');
    $ins = bd()->prepare('INSERT INTO producao (obra_id, empresa_id, data, col, valor_num, valor_txt) VALUES (?, ?, ?, ?, ?, ?)');
    $n = 0;
    foreach (($corpo['alteracoes'] ?? []) as $a) {
        $data = $a['data'] ?? '';
        $col = $a['col'] ?? '';
        if (!data_valida($data) || $data < $o['data_inicio'] || $data > $o['data_fim']) {
            throw new ErroValidacao("Data fora do calendário da obra: $data");
        }
        $ehObs = $col === $emp['col_obs'];
        if (!$ehObs && !in_array($col, $cols, true)) {
            throw new ErroValidacao("Coluna inválida: $col");
        }
        $valor = $a['valor'] ?? null;
        $valor = is_string($valor) ? trim($valor) : $valor;
        $del->execute([obra_atual_id(), $emp['id'], $data, $col]);
        $n++;
        if ($valor === null || $valor === '') {
            continue;
        }
        $num = $ehObs ? null : numero($valor);
        if ($num !== null && $num < 0) {
            throw new ErroValidacao('Quantidade não pode ser negativa.');
        }
        $ins->execute([obra_atual_id(), $emp['id'], $data, $col, $num, $num === null ? mb_substr((string)$valor, 0, 255) : null]);
    }

    // Baixa automática por tipo de joist (quando tipo_joist_qtds é informado)
    $tipoJoistQtds = $corpo['tipo_joist_qtds'] ?? null;
    if (!empty($tipoJoistQtds) && is_array($tipoJoistQtds)) {
        $regras = carregar_regras_baixa();
        $csByServico = $regras['consumo_por_servico'] ?? [];
        $baixaAgrup = [];
        $descs = [];
        foreach ($tipoJoistQtds as $tipo => $qtd) {
            $qtd = (float)$qtd;
            if ($qtd <= 0) continue;
            $tipo = strtoupper(trim((string)$tipo));
            $chave = 'PREMONTAGEM_' . $tipo;
            $regra = $csByServico[$chave] ?? $csByServico['PREMONTAGEM'] ?? null;
            if (!$regra) continue;
            foreach ($regra['itens'] ?? [] as $item) {
                $cod = (string)($item['codigo'] ?? '');
                $por = (float)($item['por_unidade'] ?? 0);
                if ($cod === '' || $por <= 0) continue;
                $baixaAgrup[$cod] = ($baixaAgrup[$cod] ?? 0) + ($por * $qtd);
                $descs[$cod] = (string)($item['descricao'] ?? $cod);
            }
        }
        $baixaAuto = [];
        foreach ($baixaAgrup as $cod => $qtdTotal) {
            $baixaAuto[] = ['codigo' => $cod, 'material' => $descs[$cod] ?? $cod, 'quantidade' => round($qtdTotal, 2)];
        }
        return ['celulas' => $n, 'baixa_auto' => $baixaAuto, 'tipo_joist_qtds' => $tipoJoistQtds];
    }

    return $n;
}

function acao_metas(array $corpo)
{
    $n = 0;
    $campos = ['meta_dia', 'du', 'gap'];
    foreach (($corpo['alteracoes'] ?? []) as $a) {
        $id = (int)($a['linha'] ?? 0);
        if (!q('SELECT id FROM metas WHERE id = ?', [$id])->fetch()) {
            throw new ErroValidacao("Meta inválida: $id");
        }
        foreach ($campos as $c) {
            if (!array_key_exists($c, $a)) {
                continue;
            }
            $v = numero($a[$c]);
            if ($v === null) {
                $v = 0;
            }
            if ($v < 0 && $c !== 'gap') {
                throw new ErroValidacao("Valor inválido em $c.");
            }
            q("UPDATE metas SET $c = ? WHERE id = ?", [$v, $id]);
            $n++;
        }
    }
    return $n;
}

function acao_criar_meta(array $corpo)
{
    $obraId = obra_atual_id();
    // Auto-migração: adiciona coluna fase se não existir
    try { q("ALTER TABLE metas ADD COLUMN fase VARCHAR(1) NOT NULL DEFAULT ''", []); } catch (\Throwable $e) {}
    $criadas = 0;
    foreach ($corpo['metas'] ?? [] as $m) {
        $empresa = trim((string)($m['empresa'] ?? ''));
        $servico = trim((string)($m['servico'] ?? ''));
        $inicio  = trim((string)($m['inicio'] ?? ''));
        $du      = max(0, (int)($m['du'] ?? 5));
        $metaDia = max(0.0, (float)($m['meta_dia'] ?? 0));
        $fase    = in_array(trim((string)($m['fase'] ?? '')), ['1', '2'], true) ? trim((string)$m['fase']) : '';
        $linha   = isset($m['linha']) && $m['linha'] !== '' && $m['linha'] !== null ? (int)$m['linha'] : null;
        if (!$empresa || !$servico || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $inicio)) {
            continue;
        }
        if ($linha !== null) {
            if (!q('SELECT id FROM metas WHERE id = ? AND obra_id = ?', [$linha, $obraId])->fetch()) {
                continue;
            }
            q('UPDATE metas SET meta_dia = ?, du = ?, fase = ? WHERE id = ?', [$metaDia, $du, $fase, $linha]);
        } else {
            $existe = q('SELECT id FROM metas WHERE obra_id = ? AND empresa = ? AND servico = ? AND inicio = ? AND fase = ?',
                [$obraId, $empresa, $servico, $inicio, $fase])->fetch();
            if ($existe) {
                q('UPDATE metas SET meta_dia = ?, du = ? WHERE id = ?', [$metaDia, $du, $existe['id']]);
            } else {
                $dt = new DateTime($inicio);
                $dt->modify('+5 days');
                $fim = $dt->format('Y-m-d');
                q('INSERT INTO metas (obra_id, empresa, servico, inicio, fim, corte, meta_dia, du, gap, fase) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 0, ?)',
                    [$obraId, $empresa, $servico, $inicio, $fim, $metaDia, $du, $fase]);
            }
        }
        $criadas++;
    }
    return ['criadas' => $criadas];
}

// A coluna impactos.setor nasce na migração do esquema 14; se por qualquer motivo ela ainda não existir, cria na hora
// (assim salvar o setor responsável nunca falha por banco desatualizado).
function garantir_coluna_impacto_setor()
{
    impactos_exec_garantir();
    static $ok = false;
    if ($ok) {
        return;
    }
    $c = config();
    $pdo = bd();
    if (!in_array('setor', colunas_tabela($pdo, $c['driver'], 'impactos'), true)) {
        $pdo->exec("ALTER TABLE impactos ADD COLUMN setor VARCHAR(100) NULL");
    }
    if (!in_array('registrado_por_empresa', colunas_tabela($pdo, $c['driver'], 'impactos'), true)) {   // empresa de quem registrou o impacto (cada empresa só vê o que registrou)
        $pdo->exec("ALTER TABLE impactos ADD COLUMN registrado_por_empresa VARCHAR(100) NULL");
    }
    foreach (impactos_colunas_solucao() as $col => $tipo) {
        if (!in_array($col, colunas_tabela($pdo, $c['driver'], 'impactos'), true)) {
            $pdo->exec("ALTER TABLE impactos ADD COLUMN $col $tipo");
        }
    }
    $ok = true;
}

function acao_impacto(array $corpo)
{
    garantir_coluna_impacto_setor();
    $id = isset($corpo['linha']) ? (int)$corpo['linha'] : null;
    $atual = $id !== null ? q('SELECT * FROM impactos WHERE id = ?', [$id])->fetch() : null;
    if ($id !== null && !$atual) {
        throw new ErroValidacao('Impacto não encontrado.');
    }
    $minhaEmpImp = isset($GLOBALS['usuario']) && is_array($GLOBALS['usuario']) ? usuario_empresa_restrita($GLOBALS['usuario']) : '';
    if ($minhaEmpImp !== '' && $atual) {   // empresa só mexe no impacto que ela mesma registrou
        $regImp = trim((string)($atual['registrado_por_empresa'] ?? ''));
        if ($regImp !== '' && oe_norm($regImp) !== oe_norm($minhaEmpImp)) { throw new ErroValidacao('Este impacto foi registrado por outra empresa.'); }
    }
    if (!empty($corpo['excluir'])) {
        q('DELETE FROM impactos WHERE id = ?', [$id]);
        return 1;
    }
    $campos = ['data', 'servico', 'empresas', 'motivo', 'solucionado', 'tempo', 'quando', 'paralisacao', 'setor', 'solucao', 'solucionado_por'];
    $vals = [];
    foreach ($campos as $c) {
        if (array_key_exists($c, $corpo)) {
            $vals[$c] = texto_ou_nulo($corpo[$c]);
        }
    }
    try {
    if (array_key_exists('executivo', $corpo)) {
        if (!is_array($corpo['executivo'])) throw new ErroValidacao('Dados executivos inválidos.');
        $vals['exec_meta'] = impactos_exec_validar($corpo['executivo'], impactos_exec_ler($atual['exec_meta'] ?? null), $GLOBALS['usuario'], $atual ?: [], $corpo);
    } elseif ($atual && !empty($atual['exec_meta'])) {
        // Uma edição por tela antiga também invalida atribuição quando a descrição/base muda.
        $metaExec = impactos_exec_ler($atual['exec_meta']);
        $vals['exec_meta'] = impactos_exec_validar($metaExec, $metaExec, $GLOBALS['usuario'], $atual, $corpo);
    }
    } catch (InvalidArgumentException $e) { throw new ErroValidacao($e->getMessage()); }
    // Impacto solucionado precisa dizer COMO foi solucionado e POR QUEM (exigido quando a solução é nova ou está sendo alterada;
    // impacto antigo já solucionado sem esses dados continua editável). Reabrir o impacto limpa a solução.
    if (array_key_exists('solucionado', $vals) || array_key_exists('solucao', $vals) || array_key_exists('solucionado_por', $vals)) {
        $dataSol = array_key_exists('solucionado', $vals) ? $vals['solucionado'] : ($atual['solucionado'] ?? null);
        if ($dataSol === null) {
            $vals['solucao'] = null; $vals['solucionado_por'] = null; $vals['solucionado_em'] = null;
        } else {
            $solucao = array_key_exists('solucao', $vals) ? $vals['solucao'] : ($atual['solucao'] ?? null);
            $por = array_key_exists('solucionado_por', $vals) ? $vals['solucionado_por'] : ($atual['solucionado_por'] ?? null);
            $mudou = !$atual || ($atual['solucionado'] ?? null) !== $dataSol || array_key_exists('solucao', $vals) && ($vals['solucao'] ?? '') !== ($atual['solucao'] ?? '');
            if ($mudou) {
                if ($solucao === null || trim((string)$solucao) === '') {
                    throw new ErroValidacao('Informe como o impacto foi solucionado.');
                }
                if ($por === null || trim((string)$por) === '') {
                    $por = (string)($GLOBALS['usuario']['nome'] ?? '');   // sem nome informado, vale quem está registrando
                    if ($por === '') { throw new ErroValidacao('Informe quem solucionou o impacto.'); }
                    $vals['solucionado_por'] = $por;
                }
                $vals['solucionado_em'] = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
            }
        }
    }
    if ($id === null) {   // registro novo: guarda de qual empresa veio (vazio = gestão)
        $vals['registrado_por_empresa'] = texto_ou_nulo($minhaEmpImp !== '' ? $minhaEmpImp : trim((string)($GLOBALS['usuario']['empresa'] ?? '')));
    }
    return gravar_linha('impactos', $id, $vals);
}

function gravar_linha($tabela, $id, array $vals)
{
    if (!$vals) {
        return 0;
    }
    if ($id === null) {
        $cols = array_keys($vals);
        q("INSERT INTO $tabela (" . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')', array_values($vals));
    } else {
        $sets = implode(', ', array_map(function ($c) {
            return "$c = ?";
        }, array_keys($vals)));
        q("UPDATE $tabela SET $sets WHERE id = ?", array_merge(array_values($vals), [$id]));
    }
    return count($vals);
}

// Fixador cadastrado em Materiais entra também no consumo físico e no inventário da planilha de estoque
// (mesma TAG), para poder receber consumo e ser conferido sem precisar importar a planilha de novo.
function material_eh_fixador(array $m)
{
    if (!empty($m['tipo_editado'])) {   // tipo escolhido à mão na aba Materiais vale mais que o palpite pelo nome
        return mb_strtoupper(trim((string)($m['tipo_material'] ?? ''))) === 'FIXADOR';
    }
    $txt = mb_strtoupper(($m['tipo_material'] ?? '') . ' ' . ($m['codigo'] ?? '') . ' ' . ($m['material'] ?? '') . ' ' . ($m['obs'] ?? ''));
    foreach (['FIXADOR', 'PARAFUS', 'CHUMBADOR', 'ARRUELA', 'PORCA'] as $k) {
        if (mb_strpos($txt, $k) !== false) {
            return true;
        }
    }
    return false;
}

// Todo material cadastrado vai para as Remessas (e para a lista de materiais da planilha); o fixador vai também para
// o Consumo físico e o Inventário, com a mesma TAG. Idempotente: não duplica TAG que já existe.
function estoque_incluir_cadastro(array $m)
{
    $tag = estoque_tag($m['codigo'] ?? '');
    if ($tag === '') {
        return false;
    }
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        return false;
    }
    $fix = material_eh_fixador($m);
    $produto = (string)(($m['material'] ?? '') !== '' ? $m['material'] : $tag);
    $etapa = (string)(($m['etapa'] ?? '') !== '' ? $m['etapa'] : (($m['servico'] ?? '') !== '' ? $m['servico'] : ($fix ? 'FIXADORES' : 'CADASTRO MANUAL')));
    $planejado = numero($m['saldo_inicial'] ?? null) ?: 0;
    $tem = function ($lista) use ($tag) {
        foreach ($lista as $it) {
            if (estoque_tag($it['tag'] ?? '') === $tag) {
                return true;
            }
        }
        return false;
    };
    $mudou = false;
    if (!$tem($dados['remessas']['itens'] ?? [])) {
        $dados['remessas']['itens'][] = ['tag' => $tag, 'material' => $produto, 'produto' => $produto, 'etapa' => $etapa,
            'qtd_por_remessa' => new stdClass(), 'total_recebido' => 0, 'origem_cadastro' => 'manual'];
        $mudou = true;
    }
    if (!$tem($dados['materiais'] ?? [])) {
        $dados['materiais'][] = ['tag' => $tag, 'material' => $produto, 'produto' => $produto,
            'local' => (string)(($m['local'] ?? '') !== '' ? $m['local'] : ($fix ? 'FIXADORES' : 'SUPRIMENTOS')), 'etapa' => $etapa,
            'tipo_material' => $fix ? 'FIXADOR' : (($m['tipo_material'] ?? '') !== '' ? $m['tipo_material'] : 'ESTRUTURA'),
            'planejado' => $planejado, 'chegou' => 0, 'consumido' => 0, 'estoque_pos_baixa' => 0,
            'atendimento' => $planejado ? 0 : null, 'status_logistico' => $planejado ? 'Crítico' : 'Cadastrado',
            'prioridade' => $fix ? 'FIXADOR' : '', 'origem_cadastro' => 'manual'];
        $mudou = true;
    }
    if ($fix || obra_preserva_identidade_ifc()) {
        if (!$tem($dados['consumo_fisico']['itens'] ?? [])) {
            $dados['consumo_fisico']['itens'][] = ['produto' => $produto, 'tag' => $tag, 'consumo_semanas' => new stdClass(),
                'total_consumo' => 0, 'inventarios_fisicos' => new stdClass(), 'origem_cadastro' => 'manual'];
            $mudou = true;
        }
        if (!$tem($dados['inventario'] ?? [])) {
            $dados['inventario'][] = ['material' => $produto, 'produto' => $produto, 'tag' => $tag,
                'planejado' => $planejado, 'estoque_virtual_base' => 0, 'estoque_fisico' => 0,
                'consumo_virtual' => 0, 'consumo_fisico' => 0, 'estoque_virtual_atual' => 0, 'dif_estoque' => 0, 'perda_real' => 0,
                'taxa_perda' => 0, 'acuracidade' => 1, 'status' => 'CONFORME', 'acao' => 'OK', 'obs' => '', 'origem_cadastro' => 'manual'];
            $mudou = true;
        }
    }
    if ($mudou) {
        estoque_planilha_gravar($dados);
    }
    return $mudou;
}

// Próxima TAG livre de fixador novo: FG### (fixador geral) ou FJ### (fixador de joist), contando o cadastro e a planilha.
function proximo_codigo_fixador($prefixo)
{
    $cods = q('SELECT codigo FROM materiais')->fetchAll(PDO::FETCH_COLUMN);
    $dados = estoque_planilha_ler();
    if ($dados) {
        foreach ([$dados['materiais'] ?? [], $dados['remessas']['itens'] ?? [], $dados['consumo_fisico']['itens'] ?? [], $dados['inventario'] ?? []] as $lista) {
            foreach ($lista as $it) {
                $cods[] = $it['tag'] ?? '';
            }
        }
    }
    $max = 0;
    foreach ($cods as $c) {
        if (preg_match('/^' . $prefixo . '(\d+)$/', mb_strtoupper(trim((string)$c)), $r)) {
            $max = max($max, (int)$r[1]);
        }
    }
    return sprintf('%s%03d', $prefixo, $max + 1);
}

function tag_existe($tag)
{
    if (q('SELECT id FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch()) {
        return true;
    }
    $dados = estoque_planilha_ler();
    foreach (($dados['materiais'] ?? []) as $it) {
        if (estoque_tag($it['tag'] ?? '') === $tag) {
            return true;
        }
    }
    return false;
}

// Ao excluir o cadastro, sai o que foi criado por ele (se ninguém lançou consumo nesse fixador).
function estoque_remover_fixador_cadastrado($codigo)
{
    $tag = estoque_tag($codigo);
    $dados = $tag === '' ? null : estoque_planilha_ler();
    if ($dados === null) {
        return;
    }
    $n0 = count($dados['consumo_fisico']['itens'] ?? []) + count($dados['inventario'] ?? []) + count($dados['remessas']['itens'] ?? []) + count($dados['materiais'] ?? []);
    $dados['consumo_fisico']['itens'] = array_values(array_filter($dados['consumo_fisico']['itens'] ?? [], function ($it) use ($tag) {
        return !(estoque_tag($it['tag'] ?? '') === $tag && ($it['origem_cadastro'] ?? '') === 'manual' && (float)($it['total_consumo'] ?? 0) == 0);
    }));
    $dados['inventario'] = array_values(array_filter($dados['inventario'] ?? [], function ($it) use ($tag) {
        return !(estoque_tag($it['tag'] ?? '') === $tag && ($it['origem_cadastro'] ?? '') === 'manual');
    }));
    $dados['remessas']['itens'] = array_values(array_filter($dados['remessas']['itens'] ?? [], function ($it) use ($tag) {
        return !(estoque_tag($it['tag'] ?? '') === $tag && ($it['origem_cadastro'] ?? '') === 'manual' && (float)($it['total_recebido'] ?? 0) == 0);
    }));
    $dados['materiais'] = array_values(array_filter($dados['materiais'] ?? [], function ($it) use ($tag) {
        return !(estoque_tag($it['tag'] ?? '') === $tag && ($it['origem_cadastro'] ?? '') === 'manual' && (float)($it['chegou'] ?? 0) == 0);
    }));
    if (count($dados['consumo_fisico']['itens']) + count($dados['inventario']) + count($dados['remessas']['itens']) + count($dados['materiais']) !== $n0) {
        estoque_planilha_gravar($dados);
    }
}

// Materiais atuais (cadastro + planilha de estoque) no formato que os conciliadores esperam: tag, produto, material, tipo_material.
function cadastro_materiais_lista()
{
    $lista = [];
    foreach (q('SELECT codigo, material, tipo_material FROM materiais')->fetchAll() as $m) {
        $lista[] = ['tag' => (string)$m['codigo'], 'produto' => (string)$m['material'], 'material' => (string)$m['material'], 'tipo_material' => (string)$m['tipo_material']];
    }
    $dados = estoque_planilha_ler();
    foreach (($dados['materiais'] ?? []) as $m) {
        $lista[] = ['tag' => (string)($m['tag'] ?? ''), 'produto' => (string)($m['produto'] ?? ''), 'material' => (string)($m['material'] ?? ''), 'tipo_material' => (string)($m['tipo_material'] ?? '')];
    }
    return $lista;
}

// Cadastra de uma vez, no cadastro de Materiais, o que o projeto (lista × IFC) tem e o cadastro não: as TAGs de estrutura (código = marca da
// lista de partes, quantidade = o maior de lista e IFC) e os tipos de fixador sem TAG (FG### gerada pelo servidor). Mesmas regras dos botões
// "Criar N TAG(s)…" de Suprimentos › Vínculos › Regras e fixadores; idempotente: o que já existe não é criado de novo.
function acao_cadastro_faltantes(array $corpo)
{
    $tipo = (string)($corpo['tipo'] ?? 'todos');
    if (!in_array($tipo, ['todos', 'estrutura', 'fixador'], true)) {
        throw new ErroValidacao('Tipo inválido.');
    }
    $nf = function ($v) { return number_format((float)$v, 0, ',', '.'); };
    $nf2 = function ($v) { return number_format((float)$v, 2, ',', '.'); };
    $criadas = ['estrutura' => [], 'fixador' => []];
    if ($tipo !== 'fixador') {
        foreach (est_sem_tag(cadastro_materiais_lista(), carregar_estrutura_projeto()) as $p) {
            $peso = (float)($p['peso_unit'] ?? 0);
            $nome = ($p['produto'] ?? '') !== '' ? $p['produto'] : 'CONJUNTO';
            if (material_eh_fixador(['codigo' => $p['tag'], 'material' => $nome])) {
                $nome = 'ANCORAGEM ' . $p['tag'];   // chumbador de ancoragem é estrutura do projeto: o nome não pode cair na regra de TAG FG### de fixador
            }
            acao_registro(['tabela' => 'materiais', 'campos' => [
                'codigo' => $p['tag'], 'material' => $nome, 'unidade' => 'un', 'tipo_material' => 'ESTRUTURAL', 'tipo_editado' => true,
                'local' => ($p['local'] ?? '') !== '' ? $p['local'] : ($p['fonte'] ?? ''), 'etapa' => '', 'saldo_inicial' => $p['planejado'],
                'obs' => 'Importado da lista de partes por conjunto (' . (($p['fonte'] ?? '') !== '' ? $p['fonte'] : 'projeto') . '): lista ' . $nf($p['lista'] ?? 0) . ' × IFC ' . $nf($p['ifc'] ?? 0)
                    . ', vale o maior. Perfil: ' . (($p['peca'] ?? '') !== '' ? $p['peca'] : '—') . '.' . ($peso > 0 ? ' Peso unitário ' . $nf2($peso) . ' kg.' : ''),
            ]]);
            $criadas['estrutura'][] = $p['tag'];
        }
    }
    if ($tipo !== 'estrutura') {
        foreach (fxc_sem_tag(cadastro_materiais_lista(), carregar_fixadores_projeto()) as $it) {
            acao_registro(['tabela' => 'materiais', 'campos' => [
                'material' => $it['nome'], 'unidade' => 'un', 'tipo_material' => 'FIXADOR', 'local' => 'Todos os locais', 'etapa' => 'Fixação', 'saldo_inicial' => 0,
            ]]);
            $criadas['fixador'][] = $it['nome'];
        }
    }
    return ['criadas_estrutura' => count($criadas['estrutura']), 'criadas_fixador' => count($criadas['fixador']), 'tags_estrutura' => $criadas['estrutura'], 'fixadores' => $criadas['fixador']];
}

// Cadastra no cadastro de Materiais as marcas de estrutura metálica do IFC que faltam (quantidade planejada = encontrada no IFC).
// A lista vem refeita no servidor (nunca do navegador): só entram TAGs que a auditoria aponta e que o usuário marcou.
function acao_ifc_auditoria(array $corpo)
{
    require_once __DIR__ . '/inc/ifc_auditoria.php';
    $pedidas = array_map(function ($t) { return strtoupper(trim((string)$t)); }, (array)($corpo['tags'] ?? []));
    if (!$pedidas) {
        throw new ErroValidacao('Marque ao menos uma TAG para cadastrar.');
    }
    $pedidas = array_flip($pedidas);
    $aud = ifa_auditar(obra_atual_id(), cadastro_materiais_lista());
    $nf = function ($v) { return number_format((float)$v, 0, ',', '.'); };
    $nf2 = function ($v) { return number_format((float)$v, 2, ',', '.'); };
    $criadas = [];
    foreach ($aud['faltam'] as $p) {
        if (!isset($pedidas[strtoupper($p['tag'])])) {
            continue;
        }
        $nome = $p['produto'] !== '' ? $p['produto'] : 'CONJUNTO';
        if (material_eh_fixador(['codigo' => $p['tag'], 'material' => $nome])) {
            $nome = 'ANCORAGEM ' . $p['tag'];   // o nome não pode cair na regra de TAG FG### de fixador
        }
        acao_registro(['tabela' => 'materiais', 'campos' => [
            'codigo' => $p['tag'], 'material' => $nome, 'unidade' => 'un', 'tipo_material' => 'ESTRUTURAL', 'tipo_editado' => true,
            'local' => $p['fase'], 'etapa' => '', 'saldo_inicial' => $p['qtd'],
            'obs' => 'Cadastrado pela auditoria IFC × cadastro em ' . $aud['em'] . ': ' . $nf($p['qtd']) . ' conjunto(s) no IFC (' . implode(', ', $p['modelos']) . ').'
                . ' Perfil: ' . ($p['perfil'] !== '' ? $p['perfil'] : '—') . '. Material: ' . ($p['material'] !== '' ? $p['material'] : '—') . '.'
                . ($p['peso_unit'] > 0 ? ' Peso unitário ' . $nf2($p['peso_unit']) . ' kg.' : '') . (count($p['fases']) > 1 ? ' Fases: ' . implode('; ', $p['fases']) . '.' : ''),
        ]]);
        $criadas[] = $p['tag'];
    }
    return ['criadas' => count($criadas), 'tags' => $criadas];
}

// ----------------------------------------------------------------- Qualidade: não conformidades
// Fluxo: a GESTÃO registra (empresa responsável, local, descrição, fotos "antes", prazo para responder) → a EMPRESA responde (texto + fotos "depois")
// → o ADMINISTRADOR valida (concluída) ou devolve para correção. As não conformidades moram sempre na obra principal.
function qualidade_gravidades()
{
    return ['baixa' => 'Baixa', 'media' => 'Média', 'alta' => 'Alta', 'critica' => 'Crítica'];
}
function qualidade_situacoes()
{
    return ['aberta' => 'Aguardando resposta', 'andamento' => 'Em andamento', 'respondida' => 'Respondida — aguardando validação', 'concluida' => 'Concluída'];
}

// Avisa por e-mail (depois de a resposta voltar para a tela) quem precisa agir: a empresa (nova/devolvida/concluída) ou o administrador (respondida).
function qualidade_notificar(array $nc, $evento, array $autor)
{
    garantir_preferencias_usuario();
    if ($evento === 'respondida') {
        $dest = q_global("SELECT id, nome, email, email_tarefas FROM usuarios WHERE ativo = 1 AND perfil = 'admin'")->fetchAll();
    } else {
        $emps = nc_empresas_da($nc['empresa']) ?: [''];
        $dest = q_global('SELECT id, nome, email, email_tarefas FROM usuarios WHERE ativo = 1 AND empresa IN (' . implode(', ', array_fill(0, count($emps), '?')) . ')', $emps)->fetchAll();
    }
    $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $link = url_base_sistema() . '/index.php?aba=qualidade';
    $assuntos = ['nova' => 'Nova não conformidade para responder', 'devolvida' => 'Não conformidade reprovada - corrigir', 'respondida' => 'Não conformidade RESPONDIDA - aprovar ou reprovar', 'concluida' => 'Não conformidade aprovada e concluída'];
    $intros = ['nova' => '%s registrou uma não conformidade da sua empresa. Responda no sistema, com texto e foto, até o prazo.', 'devolvida' => '%s reprovou a sua resposta. Veja a ressalva e corrija.', 'respondida' => '%s respondeu a não conformidade (status RESPONDIDA). Analise no sistema: aprovar ou reprovar, com ressalva.', 'concluida' => '%s aprovou a sua resposta: a não conformidade está concluída.'];
    $n = 0;
    $avisados = [];
    foreach ($dest as $d) {
        if ((int)$d['id'] === (int)$autor['id'] || ($d['email_tarefas'] ?? '') === '0' || !filter_var((string)$d['email'], FILTER_VALIDATE_EMAIL)) {
            continue;
        }
        $linhas = ['Olá, ' . $d['nome'] . '.', '', sprintf($intros[$evento], $autor['nome']), '', 'Código: ' . $nc['codigo'], 'Empresa: ' . implode(' + ', nc_empresas_da($nc['empresa'])), 'Não conformidade: ' . $nc['titulo'], 'Local: ' . $nc['local']];
        if (!empty($nc['prazo'])) {
            $linhas[] = 'Prazo para responder: ' . tarefa_data_br($nc['prazo']);
        }
        if ($evento === 'devolvida' && !empty($nc['devolucao'])) {
            $linhas[] = 'Ressalva: ' . $nc['devolucao'];
        }
        if ($evento === 'concluida' && !empty($nc['ressalva'])) {
            $linhas[] = 'Aprovada com ressalva: ' . $nc['ressalva'];
        }
        array_push($linhas, '', 'Abrir no sistema: ' . $link);
        $para = (string)$d['email'];
        $assunto = $assuntos[$evento] . ' ' . $nc['codigo'] . ' - ' . $sistema;
        $msg = implode("\n", $linhas);
        $nomeDest = $d['nome'];
        register_shutdown_function(function () use ($para, $assunto, $msg, $nomeDest, $evento, $nc) {
            if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); }
            try {
                $ok = enviar_email_sistema($para, $assunto, $msg, false);   // a gestão recebe o aviso próprio abaixo (sem cópia repetida)
                registrar_global('email_qualidade', ['evento' => $evento, 'nc' => $nc['codigo'], 'para' => $nomeDest, 'ok' => (bool)$ok]);
            } catch (Throwable $e) { /* falha de e-mail nunca atrapalha a Qualidade */ }
        });
        $avisados[] = $d['nome'];
        $n++;
    }
    qualidade_aviso_gestao($nc, $evento, $autor, $avisados);
    return $n;
}

/** Aviso da Qualidade para a caixa da gestão: vai em todo evento, mesmo que ninguém mais tenha recebido. */
function qualidade_aviso_gestao(array $nc, $evento, array $autor, array $avisados = [])
{
    $titulos = ['nova' => 'Não conformidade registrada', 'respondida' => 'Não conformidade RESPONDIDA pela empresa', 'devolvida' => 'Não conformidade reprovada / reaberta',
        'concluida' => 'Não conformidade aprovada e concluída', 'situacao' => 'Situação da não conformidade alterada', 'parcial' => 'Empresa respondeu a sua parte da não conformidade'];
    $sit = ['aberta' => 'Aguardando resposta', 'andamento' => 'Em andamento', 'respondida' => 'Respondida (aguardando aprovação)', 'concluida' => 'Concluída'];
    $l = [($titulos[$evento] ?? 'Não conformidade') . ' por ' . $autor['nome'] . '.', '', 'Código: ' . ($nc['codigo'] ?? '—'),
        'Empresa: ' . implode(' + ', nc_empresas_da($nc['empresa'] ?? '')), 'Não conformidade: ' . ($nc['titulo'] ?? ''), 'Local: ' . ($nc['local'] ?? '—'),
        'Situação agora: ' . ($sit[$nc['situacao'] ?? ''] ?? ($nc['situacao'] ?? '—'))];
    if (!empty($nc['prazo'])) {
        $l[] = 'Prazo para responder: ' . tarefa_data_br($nc['prazo']) . ((($nc['situacao'] ?? '') !== 'concluida' && $nc['prazo'] < date('Y-m-d')) ? ' (VENCIDO)' : '');
    }
    if (!empty($nc['_resposta'])) {
        $l[] = '';
        $l[] = 'Resposta' . (!empty($nc['_empresa_resp']) ? ' da ' . $nc['_empresa_resp'] : '') . ': ' . mb_substr((string)$nc['_resposta'], 0, 2000);
    }
    if ($evento === 'devolvida' && !empty($nc['devolucao'])) { $l[] = 'Ressalva: ' . $nc['devolucao']; }
    if ($evento === 'concluida' && !empty($nc['ressalva'])) { $l[] = 'Aprovada com ressalva: ' . $nc['ressalva']; }
    $l[] = '';
    $l[] = $avisados ? 'Avisados por e-mail: ' . implode(', ', $avisados) : 'Ninguém mais recebeu este aviso por e-mail (sem destinatário com e-mail ou avisos desligados).';
    $l[] = 'Abrir no sistema: ' . url_base_sistema() . '/index.php?aba=qualidade';
    email_gestao_evento(($titulos[$evento] ?? 'Não conformidade') . ' ' . ($nc['codigo'] ?? ''), $l, 'qualidade');
}

function acao_qualidade(array $corpo, array $usuario)
{
    $minhaEmp = usuario_empresa_restrita($usuario);
    return qualidade_na_obra(function () use ($corpo, $usuario, $minhaEmp) {
        $r = acao_qualidade_exec($corpo, $usuario, $minhaEmp);
        qualidade_versao_subir();
        return $r;
    });
}

function acao_qualidade_exec(array $corpo, array $usuario, string $minhaEmp)
{
    $acao = (string)($corpo['acao'] ?? 'salvar');
    $id = isset($corpo['id']) && $corpo['id'] !== null && $corpo['id'] !== '' ? (int)$corpo['id'] : null;
    $admin = usuario_admin_da_obra($usuario);   // administrador do sistema ou da obra principal
    garantir_coluna_nc_ressalva();   // ressalva da gerenciadora ao aprovar (coluna criada na hora em banco antigo)
    $agoraBrt = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
    $hoje = $agoraBrt->format('Y-m-d');
    $carimbo = $agoraBrt->format('Y-m-d H:i:s');
    $atual = null;
    if ($id !== null) {
        $atual = q('SELECT * FROM nao_conformidades WHERE id = ?', [$id])->fetch();
        if (!$atual) {
            throw new ErroValidacao('Não conformidade não encontrada. Recarregue a tela.');
        }
        if ($minhaEmp !== '' && !in_array($minhaEmp, nc_empresas_da($atual['empresa']), true)) {
            throw new ErroValidacao('Seu usuário só acessa as não conformidades da empresa ' . $minhaEmp . '.');
        }
    } elseif ($acao !== 'salvar') {
        throw new ErroValidacao('Informe a não conformidade.');
    }
    $nc = function ($v) use ($id) {   // linha atualizada, para o e-mail
        return q('SELECT * FROM nao_conformidades WHERE id = ?', [$id])->fetch();
    };
    $emps = $atual ? nc_empresas_da($atual['empresa']) : [];
    $multi = count($emps) > 1;
    // empresa a que a resposta se refere: a do usuário de empresa; o administrador escolhe (NC de uma empresa só = a própria)
    $empResp = function () use ($corpo, $minhaEmp, $emps, $multi) {
        $e = $minhaEmp !== '' ? $minhaEmp : mb_strtoupper(trim((string)($corpo['campos']['empresa'] ?? '')));
        if (!$multi) {
            return $emps[0] ?? '';
        }
        if ($e === '' || !in_array($e, $emps, true)) {
            throw new ErroValidacao('Escolha a empresa a que a resposta se refere.');
        }
        return $e;
    };
    // grava a resposta de UMA empresa: NC de uma empresa só usa as colunas da NC; com várias, a tabela nc_respostas
    $gravarResp = function ($emp, array $vals) use ($id, $multi) {
        if (!$multi) {
            gravar_linha('nao_conformidades', $id, $vals);
            return;
        }
        $linha = q('SELECT id FROM nc_respostas WHERE nc_id = ? AND empresa = ?', [$id, $emp])->fetch();
        if ($linha) {
            gravar_linha('nc_respostas', (int)$linha['id'], $vals);
        } else {
            gravar_linha('nc_respostas', null, array_merge(['nc_id' => $id, 'empresa' => $emp], $vals));
        }
    };
    $respDe = function ($emp) use ($atual, $id, $multi) {
        if (!$multi) {
            return ['acao' => $atual['acao'] ?? null, 'respondida_em' => $atual['respondida_em'] ?? null];
        }
        return q('SELECT * FROM nc_respostas WHERE nc_id = ? AND empresa = ?', [$id, $emp])->fetch() ?: ['acao' => null, 'respondida_em' => null];
    };

    if ($acao === 'excluir') {
        if (!$admin && ($minhaEmp !== '' || (string)$atual['por'] !== (string)$usuario['nome'])) {
            throw new ErroValidacao('Só o administrador ou quem registrou a não conformidade pode excluí-la.');
        }
        require_once __DIR__ . '/inc/importacao.php';
        $dir = importacao_diretorio(obra_atual_id()) . '/qualidade';
        foreach (q('SELECT arquivo FROM nc_fotos WHERE nc_id = ?', [$id])->fetchAll() as $f) {
            @unlink($dir . '/' . basename((string)$f['arquivo']));
        }
        q('DELETE FROM nc_fotos WHERE nc_id = ?', [$id]);
        q('DELETE FROM nc_respostas WHERE nc_id = ?', [$id]);
        q('DELETE FROM nao_conformidades WHERE id = ?', [$id]);
        return ['codigo' => $atual['codigo']];
    }

    if ($acao === 'resposta') {   // o administrador registra/corrige o texto da resposta (ação corretiva) em qualquer situação, sem mudar a situação
        // a empresa responsável salva o rascunho da resposta (só a dela, enquanto aguarda resposta); o administrador salva em qualquer situação
        if (!$admin) {
            if ($minhaEmp === '') {
                throw new ErroValidacao('Só o administrador registra a resposta direto na não conformidade.');
            }
            if (!in_array($atual['situacao'], ['aberta', 'andamento'], true)) {
                throw new ErroValidacao('Esta não conformidade não está aguardando resposta.');
            }
            if ($multi && $respDe($minhaEmp)['respondida_em']) {
                throw new ErroValidacao('A empresa ' . $minhaEmp . ' já respondeu.');
            }
        }
        $resp = mb_substr(trim((string)($corpo['campos']['resposta'] ?? '')), 0, 4000);
        if ($resp === '') {
            throw new ErroValidacao('Escreva a resposta (ação corretiva realizada).');
        }
        $gravarResp($empResp(), ['acao' => $resp]);
        return ['id' => $id, 'codigo' => $atual['codigo']];
    }

    if ($acao === 'responder') {   // a empresa (ou o administrador por ela) envia a resposta escrita; as fotos da correção são opcionais
        if ($minhaEmp === '' && !$admin) {
            throw new ErroValidacao('A resposta é dada pela empresa responsável.');
        }
        if (!in_array($atual['situacao'], ['aberta', 'andamento'], true)) {
            throw new ErroValidacao('Esta não conformidade não está aguardando resposta.');
        }
        $resp = mb_substr(trim((string)($corpo['campos']['resposta'] ?? '')), 0, 4000);
        if ($resp === '') {
            throw new ErroValidacao('Escreva a resposta: o que foi feito para corrigir.');
        }
        $emp = $empResp();
        if ($multi && $respDe($emp)['respondida_em']) {
            throw new ErroValidacao('A empresa ' . $emp . ' já respondeu. Aguarde a validação ou a devolução do administrador.');
        }
        $faltam = 0;
        if (!$multi) {
            gravar_linha('nao_conformidades', $id, ['acao' => $resp, 'situacao' => 'respondida', 'respondida_em' => $carimbo, 'respondida_por' => (string)$usuario['nome']]);
        } else {
            $gravarResp($emp, ['acao' => $resp, 'respondida_em' => $carimbo, 'respondida_por' => (string)$usuario['nome']]);
            // a NC só vira "aguardando validação" quando TODAS as empresas responderam
            $faltam = 0;
            foreach ($emps as $e) {
                if (!(q('SELECT respondida_em FROM nc_respostas WHERE nc_id = ? AND empresa = ?', [$id, $e])->fetchColumn())) {
                    $faltam++;
                }
            }
            if ($faltam === 0) {
                gravar_linha('nao_conformidades', $id, ['situacao' => 'respondida', 'respondida_em' => $carimbo, 'respondida_por' => (string)$usuario['nome']]);
            }
        }
        $linhaNc = array_merge($nc(1), ['_resposta' => $resp, '_empresa_resp' => $multi ? $emp : '']);
        if ($multi && $faltam > 0) {   // ainda faltam empresas: só a gestão fica sabendo da resposta parcial
            qualidade_aviso_gestao($linhaNc, 'parcial', $usuario);
        } else {
            qualidade_notificar($linhaNc, 'respondida', $usuario);
        }
        return ['id' => $id, 'codigo' => $atual['codigo'], 'empresa' => $emp];
    }

    if ($acao === 'situacao') {   // o administrador muda a situação direto: aguardando resposta, em andamento ou concluída (sem e-mail)
        if (!$admin) {
            throw new ErroValidacao('Só o administrador muda a situação de uma não conformidade.');
        }
        $nova = (string)($corpo['campos']['situacao'] ?? '');
        if (!in_array($nova, ['aberta', 'andamento', 'concluida'], true)) {
            throw new ErroValidacao('Situação inválida.');
        }
        if ($nova === 'concluida') {
            gravar_linha('nao_conformidades', $id, ['situacao' => 'concluida', 'encerrada_em' => $hoje, 'validada_por' => (string)$usuario['nome']]);
        } else {
            gravar_linha('nao_conformidades', $id, ['situacao' => $nova, 'encerrada_em' => null, 'validada_por' => null, 'respondida_em' => null, 'respondida_por' => null, 'ressalva' => null]);
            q('UPDATE nc_respostas SET respondida_em = NULL, respondida_por = NULL WHERE nc_id = ?', [$id]);   // cada empresa volta a poder responder (o texto fica)
        }
        if ($nova !== $atual['situacao']) { qualidade_aviso_gestao($nc(1), 'situacao', $usuario); }   // sem e-mail para a empresa; a gestão fica sabendo
        return ['id' => $id, 'codigo' => $atual['codigo'], 'situacao' => $nova];
    }

    if (in_array($acao, ['validar', 'devolver', 'reabrir'], true)) {   // decisões do administrador
        if (!$admin) {
            throw new ErroValidacao('Só a gerenciadora (administrador) aprova, reprova ou reabre uma não conformidade.');
        }
        if ($acao === 'reabrir') {
            if ($atual['situacao'] !== 'concluida') {
                throw new ErroValidacao('Só uma não conformidade concluída pode ser reaberta.');
            }
            gravar_linha('nao_conformidades', $id, ['situacao' => 'aberta', 'encerrada_em' => null, 'validada_por' => null, 'respondida_em' => null, 'respondida_por' => null, 'ressalva' => null,
                'devolucao' => 'Reaberta em ' . $agoraBrt->format('d/m/Y') . ' por ' . $usuario['nome']]);
            q('UPDATE nc_respostas SET respondida_em = NULL, respondida_por = NULL WHERE nc_id = ?', [$id]);
            qualidade_notificar($nc(1), 'devolvida', $usuario);
            return ['id' => $id, 'codigo' => $atual['codigo']];
        }
        if ($atual['situacao'] !== 'respondida') {
            throw new ErroValidacao('Esta não conformidade ainda não está RESPONDIDA: aguarde a resposta da empresa para aprovar ou reprovar.');
        }
        if ($acao === 'validar') {   // APROVAR: conclui; a ressalva é opcional e fica registrada (aparece na ficha e no relatório)
            $ressalva = mb_substr(trim((string)($corpo['campos']['ressalva'] ?? '')), 0, 2000);
            gravar_linha('nao_conformidades', $id, ['situacao' => 'concluida', 'encerrada_em' => $hoje, 'validada_por' => (string)$usuario['nome'], 'ressalva' => $ressalva !== '' ? $ressalva : null]);
            qualidade_notificar($nc(1), 'concluida', $usuario);
            return ['id' => $id, 'codigo' => $atual['codigo'], 'ressalva' => $ressalva];
        }
        // REPROVAR: volta para a empresa com a ressalva (obrigatória) como motivo
        $motivo = mb_substr(trim((string)($corpo['campos']['motivo'] ?? '')), 0, 2000);
        if ($motivo === '') {
            throw new ErroValidacao('Para reprovar, escreva a ressalva: o que a empresa ainda precisa corrigir.');
        }
        $alvo = mb_strtoupper(trim((string)($corpo['campos']['empresa'] ?? '')));   // NC com várias empresas: reprova a escolhida (vazio = todas)
        $textoDev = 'Reprovada em ' . $agoraBrt->format('d/m/Y') . ' por ' . $usuario['nome'] . ': ' . $motivo;
        gravar_linha('nao_conformidades', $id, ['situacao' => 'aberta', 'respondida_em' => null, 'respondida_por' => null, 'devolucao' => $textoDev]);
        if ($multi) {
            foreach ($emps as $e) {
                if ($alvo === '' || $alvo === $e) {
                    $gravarResp($e, ['respondida_em' => null, 'respondida_por' => null, 'devolucao' => $textoDev]);
                }
            }
        }
        qualidade_notificar($nc(1), 'devolvida', $usuario);
        return ['id' => $id, 'codigo' => $atual['codigo']];
    }

    if ($acao !== 'salvar') {
        throw new ErroValidacao('Ação inválida.');
    }
    // registrar / editar: só a gestão (usuário sem empresa); a empresa responde
    if ($minhaEmp !== '') {
        throw new ErroValidacao('As não conformidades são registradas pela gestão. A empresa responde na própria não conformidade.');
    }
    if ($atual && $atual['situacao'] === 'concluida') {
        throw new ErroValidacao('Não conformidade concluída: o administrador precisa reabri-la para editar.');
    }
    $c = is_array($corpo['campos'] ?? null) ? $corpo['campos'] : [];
    $txt = function ($k, $max = 255) use ($c) {
        return mb_substr(trim((string)($c[$k] ?? '')), 0, $max);
    };
    if ($atual && !in_array($atual['situacao'], ['aberta', 'andamento'], true)) {
        $empresa = $atual['empresa'];
    } else {   // uma ou mais empresas ('CMM|EJ'): sem repetição, em ordem alfabética, todas cadastradas na obra
        $listaEmp = array_values(array_unique(nc_empresas_da(mb_strtoupper($txt('empresa')))));
        sort($listaEmp);
        if (!$listaEmp) {
            throw new ErroValidacao('Escolha a empresa responsável pela não conformidade.');
        }
        foreach ($listaEmp as $e) {
            if (!q('SELECT id FROM empresas WHERE nome = ?', [$e])->fetch()) {
                throw new ErroValidacao('Empresa não cadastrada na obra: ' . $e . '.');
            }
        }
        $empresa = implode('|', $listaEmp);
    }
    $titulo = $txt('titulo');
    $local = $txt('local');
    if ($titulo === '') {
        throw new ErroValidacao('Descreva a não conformidade (resumo).');
    }
    if ($local === '') {
        throw new ErroValidacao('Informe o local da não conformidade.');
    }
    $prazo = $txt('prazo');
    if ($prazo === '' || !data_valida($prazo)) {
        throw new ErroValidacao('Informe o prazo para a empresa responder.');
    }
    $data = $txt('data') !== '' ? $txt('data') : $hoje;
    if (!data_valida($data)) {
        throw new ErroValidacao('Data inválida.');
    }
    $grav = $txt('gravidade') !== '' ? $txt('gravidade') : 'media';
    if (!isset(qualidade_gravidades()[$grav])) {
        throw new ErroValidacao('Gravidade inválida.');
    }
    $vals = ['data' => $data, 'empresa' => $empresa, 'titulo' => $titulo, 'descricao' => $txt('descricao', 4000) ?: null, 'local' => $local,
        'responsavel' => $txt('responsavel') ?: null, 'gravidade' => $grav, 'prazo' => $prazo];
    if ($atual === null) {
        $max = 0;
        foreach (q('SELECT codigo FROM nao_conformidades')->fetchAll(PDO::FETCH_COLUMN) as $cod) {
            if (preg_match('/(\d+)$/', (string)$cod, $m)) {
                $max = max($max, (int)$m[1]);
            }
        }
        $vals['codigo'] = sprintf('NC-%03d', $max + 1);
        $vals['situacao'] = 'aberta';
        $vals['por'] = (string)$usuario['nome'];
        $vals['em'] = $carimbo;
        gravar_linha('nao_conformidades', null, $vals);
        $id = (int)bd()->lastInsertId();
        qualidade_notificar(array_merge($vals, ['id' => $id]), 'nova', $usuario);
        return ['id' => $id, 'codigo' => $vals['codigo']];
    }
    gravar_linha('nao_conformidades', $id, $vals);
    // a quantidade de empresas mudou: a resposta que estava nas colunas da NC (uma empresa) passa para a tabela de respostas e vice-versa
    $antes = nc_empresas_da($atual['empresa']);
    $depois = nc_empresas_da($empresa);
    if (count($antes) === 1 && count($depois) > 1 && ($atual['acao'] || $atual['respondida_em'])) {
        gravar_linha('nc_respostas', null, ['nc_id' => $id, 'empresa' => $antes[0], 'acao' => $atual['acao'], 'respondida_em' => $atual['respondida_em'], 'respondida_por' => $atual['respondida_por'], 'devolucao' => $atual['devolucao']]);
        q("UPDATE nc_fotos SET empresa = ? WHERE nc_id = ? AND tipo = 'depois' AND (empresa IS NULL OR empresa = '')", [$antes[0], $id]);
    } elseif (count($antes) > 1 && count($depois) === 1) {
        $r = q('SELECT * FROM nc_respostas WHERE nc_id = ? AND empresa = ?', [$id, $depois[0]])->fetch();
        if ($r) {
            gravar_linha('nao_conformidades', $id, ['acao' => $r['acao'], 'respondida_em' => $r['respondida_em'], 'respondida_por' => $r['respondida_por']]);
        }
        q('DELETE FROM nc_respostas WHERE nc_id = ?', [$id]);
        q("UPDATE nc_fotos SET empresa = NULL WHERE nc_id = ? AND tipo = 'depois' AND empresa = ?", [$id, $depois[0]]);
    }
    return ['id' => $id, 'codigo' => $atual['codigo']];
}

function acao_registro(array $corpo)
{
    $specs = tabelas_spec();
    $tabela = $corpo['tabela'] ?? '';
    if (!isset($specs[$tabela])) {
        throw new ErroValidacao('Tabela inválida.');
    }
    if (in_array($tabela, ['nao_conformidades', 'nc_fotos'], true)) {
        throw new ErroValidacao('As não conformidades são gravadas pela área Qualidade.');
    }
    if ($tabela === 'equipamento_docs') {
        throw new ErroValidacao('Os documentos do equipamento são anexados na tela de edição do equipamento.');
    }
    if (in_array($tabela, ['bm_fechamentos', 'bm_fech_atividades'], true)) {
        throw new ErroValidacao('O fechamento do BM é gravado por Medição (BM) > Fechar BM / Reabrir.');
    }
    $id = isset($corpo['linha']) && $corpo['linha'] !== null ? (int)$corpo['linha'] : null;
    if ($id !== null && !q("SELECT id FROM $tabela WHERE id = ?", [$id])->fetch()) {
        throw new ErroValidacao('Registro não encontrado. Recarregue a tela.');
    }
    if ($tabela === 'rdo_dias' || $tabela === 'rdo_fotos') {   // RDO validado: clima, observações e legendas das fotos ficam travados
        $datasRdo = [];
        if ($id !== null) {
            $datasRdo[] = (string)q("SELECT data FROM $tabela WHERE id = ?", [$id])->fetchColumn();
        }
        if (isset($corpo['campos']['data'])) {
            $datasRdo[] = (string)$corpo['campos']['data'];
        }
        foreach ($datasRdo as $dRdo) {
            if ($dRdo !== '' && ($vRdo = rdo_dia_validacao($dRdo))) {
                throw new ErroValidacao(rdo_mensagem_travado($dRdo, $vRdo));
            }
        }
    }
    if ($tabela === 'bm_deducoes') {   // linha "Sinal de contrato" (o % do BM): travada depois de fechar o BM e com % de 0 a 100
        $linhaD = $id !== null ? q('SELECT empresa, bm, tipo FROM bm_deducoes WHERE id = ?', [$id])->fetch() : null;
        $camposD = is_array($corpo['campos'] ?? null) ? $corpo['campos'] : [];
        $ehSinal = ($linhaD && mb_strtoupper(trim((string)$linhaD['tipo'])) === 'SINAL DE CONTRATO') || mb_strtoupper(trim((string)($camposD['tipo'] ?? ''))) === 'SINAL DE CONTRATO';
        if ($ehSinal) {
            $empD = mb_strtoupper(trim((string)($camposD['empresa'] ?? ($linhaD['empresa'] ?? ''))));
            $bmD = (int)($camposD['bm'] ?? ($linhaD['bm'] ?? 0));
            if ($bmD > 0 && $empD !== '' && q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$empD, $bmD])->fetchColumn()) {
                throw new ErroValidacao("O BM$bmD está fechado: reabra o BM para mudar o % de sinal de contrato.");
            }
            if (isset($camposD['percentual']) && $camposD['percentual'] !== '' && (numero($camposD['percentual']) < 0 || numero($camposD['percentual']) > 100)) {
                throw new ErroValidacao('O % de sinal de contrato deve ficar entre 0 e 100.');
            }
        }
    }
    if (!empty($corpo['excluir'])) {
        if ($tabela === 'materiais') {
            $matExcluir = q('SELECT codigo FROM materiais WHERE id = ?', [$id])->fetch();
            q("DELETE FROM $tabela WHERE id = ?", [$id]);
            if ($matExcluir && !empty($matExcluir['codigo'])) {
                q('DELETE FROM estoque_remessas WHERE codigo = ? AND documento = ? AND (quantidade IS NULL OR quantidade = 0)', [$matExcluir['codigo'], 'CADASTRO AUTOMÁTICO']);
                estoque_remover_fixador_cadastrado($matExcluir['codigo']);
            }
            return 1;
        }
        if ($tabela === 'equipamentos') {
            equip_docs_apagar($id);   // ART, laudos e planos anexados somem junto com o equipamento
        }
        q("DELETE FROM $tabela WHERE id = ?", [$id]);
        return 1;
    }
    $campos = is_array($corpo['campos'] ?? null) ? $corpo['campos'] : [];
    if ($tabela === 'usos') {
        $l = numero($campos['litros'] ?? null);
        $p = numero($campos['preco_litro'] ?? null);
        if ($l && $p && empty($campos['custo_combustivel'])) {
            $campos['custo_combustivel'] = round($l * $p, 2);
        }
    }
    if ($tabela === 'materiais' && $id === null && material_eh_fixador($campos)) {
        // Fixador novo: TAG padronizada FG### (geral) ou FJ### (joist), gerada quando vazia e conferida quando digitada.
        $campos['tipo_material'] = 'FIXADOR';
        $cod = estoque_tag($campos['codigo'] ?? '');
        if ($cod === '') {
            $txt = mb_strtoupper(($campos['material'] ?? '') . ' ' . ($campos['etapa'] ?? '') . ' ' . ($campos['servico'] ?? '') . ' ' . ($campos['local'] ?? '') . ' ' . ($campos['obs'] ?? ''));
            $cod = proximo_codigo_fixador(mb_strpos($txt, 'JOIST') !== false ? 'FJ' : 'FG');
        } elseif (preg_match('/^(FG|FJ)[\s-]*0*(\d{1,3})$/', $cod, $r) && (int)$r[2] > 0) {
            $cod = sprintf('%s%03d', $r[1], (int)$r[2]);
        } else {
            throw new ErroValidacao('A TAG de fixador novo deve ser FG### (fixador geral) ou FJ### (fixador de joist), ex.: FG030. Deixe o campo vazio para gerar a próxima automaticamente.');
        }
        if (tag_existe($cod)) {
            throw new ErroValidacao("Já existe um material com a TAG $cod.");
        }
        $campos['codigo'] = $cod;
    }
    if ($tabela === 'materiais') {
        if (empty($campos['codigo']) && $id === null) {
            if (obra_preserva_identidade_ifc()) throw new ErroValidacao('Informe a TAG original do material. Somente fixadores recebem TAG automática nesta obra.');
            $existentes = q('SELECT codigo FROM materiais')->fetchAll(PDO::FETCH_COLUMN);
            for ($i = 1; in_array(sprintf('MAT-%03d', $i), $existentes, true); $i++) {
            }
            $campos['codigo'] = sprintf('MAT-%03d', $i);
        }
        if (!empty($campos['tipo_material'])) {
            $campos['tipo_material'] = mb_strtoupper(trim((string)$campos['tipo_material']));
        }
        if (empty($campos['tipo_material'])) {
            $txt = mb_strtoupper(($campos['codigo'] ?? '') . ' ' . ($campos['material'] ?? '') . ' ' . ($campos['obs'] ?? ''));
            $campos['tipo_material'] = (strpos($txt, 'FIXADOR') !== false || strpos($txt, 'PARAFUS') !== false || strpos($txt, 'CHUMBADOR') !== false || strpos($txt, 'ARRUELA') !== false || strpos($txt, 'PORCA') !== false) ? 'FIXADOR' : 'ESTRUTURA';
        }
    }
    if ($tabela === 'movimentos' && !empty($campos['tipo'])) {
        $campos['tipo'] = mb_strtoupper($campos['tipo']);
        if (!in_array($campos['tipo'], ['ENTRADA', 'SAÍDA', 'AJUSTE'], true)) {
            throw new ErroValidacao('Tipo de movimentação deve ser ENTRADA, SAÍDA ou AJUSTE.');
        }
    }
    if (in_array($tabela, ['bm_periodos', 'bm_apontamentos', 'bm_deducoes'], true) && !empty($campos['empresa'])) {
        $campos['empresa'] = mb_strtoupper(trim($campos['empresa']));
        if (!q('SELECT id FROM empresas WHERE nome = ?', [$campos['empresa']])->fetch()) {
            throw new ErroValidacao('Empresa inválida.');
        }
    }
    if ($tabela === 'bm_periodos' && empty($campos['corte']) && ($id === null || array_key_exists('corte', $campos))) {
        throw new ErroValidacao('Informe a data de corte do BM.');
    }
    if ($tabela === 'bm_periodos' && array_key_exists('sinal_perc', $campos)) {   // % de sinal de contrato do BM: de 0 a 100 e travado depois de fechar
        $perc = $campos['sinal_perc'] === '' || $campos['sinal_perc'] === null ? null : numero($campos['sinal_perc']);
        if ($perc !== null && ($perc < 0 || $perc > 100)) {
            throw new ErroValidacao('O % de sinal de contrato deve ficar entre 0 e 100.');
        }
        if ($id !== null) {
            $linhaBm = q('SELECT empresa, bm FROM bm_periodos WHERE id = ?', [$id])->fetch();
            if ($linhaBm) {
                $nBm = (int)$linhaBm['bm'];
                if ($nBm <= 0) {   // sem número gravado: vale a posição na ordem dos cortes, como a tela
                    $nBm = 0;
                    foreach (q('SELECT id FROM bm_periodos WHERE empresa = ? AND corte IS NOT NULL ORDER BY corte, id', [$linhaBm['empresa']])->fetchAll() as $i => $o) {
                        if ((int)$o['id'] === $id) {
                            $nBm = $i + 1;
                        }
                    }
                }
                if ($nBm > 0 && q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$linhaBm['empresa'], $nBm])->fetchColumn()) {
                    throw new ErroValidacao("O BM$nBm está fechado: reabra o BM para mudar o % de sinal de contrato.");
                }
            }
        }
    }
    if ($tabela === 'bm_apontamentos') {
        if (isset($campos['quantidade']) && (numero($campos['quantidade']) ?? 0) < 0) {
            throw new ErroValidacao('Quantidade não pode ser negativa.');
        }
        if (!q('SELECT id FROM bm_atividades WHERE codigo = ?', [$campos['codigo'] ?? ''])->fetch()) {
            throw new ErroValidacao('Atividade não encontrada no catálogo do BM.');
        }
    }
    if ($tabela === 'bm_deducoes') {
        if ($id === null || array_key_exists('tipo', $campos)) {
            $campos['tipo'] = mb_strtoupper((string)($campos['tipo'] ?? 'OUTROS'));
        }
        if ($id === null || array_key_exists('contrato', $campos)) {
            $campos['contrato'] = mb_strtoupper((string)($campos['contrato'] ?? 'RÓTULA'));
        }
        if (isset($campos['contrato']) && !in_array($campos['contrato'], ['RÓTULA', 'QPC', 'AMBOS'], true)) {
            throw new ErroValidacao('Contrato deve ser RÓTULA, QPC ou AMBOS.');
        }
    }
    $vals = [];
    foreach ($specs[$tabela] as $c => $tipo) {
        if (!array_key_exists($c, $campos)) {
            continue;
        }
        $v = $campos[$c];
        if ($v === null || (is_string($v) && trim($v) === '')) {
            $vals[$c] = null;
        } elseif ($tipo === 'num') {
            $n = numero($v);
            if ($n === null) {
                throw new ErroValidacao("Valor numérico inválido em '$c': $v");
            }
            $vals[$c] = $n;
        } elseif ($tipo === 'data') {
            if (!data_valida($v)) {
                throw new ErroValidacao("Data inválida em '$c'.");
            }
            $vals[$c] = $v;
        } else {
            $vals[$c] = mb_substr(trim((string)$v), 0, $tipo === 'longo' ? 4000 : 255);
        }
    }
    $resultado = gravar_linha($tabela, $id, $vals);
    if ($tabela === 'materiais' && $id === null && !empty($vals['codigo'])) {
        $exRem = q('SELECT id FROM estoque_remessas WHERE codigo = ? AND (documento = ? OR documento IS NULL) LIMIT 1', [$vals['codigo'], 'CADASTRO AUTOMÁTICO'])->fetch();
        if (!$exRem) {
            gravar_linha('estoque_remessas', null, [
                'data' => date('Y-m-d'),
                'codigo' => $vals['codigo'],
                'descricao' => $vals['material'] ?? $vals['codigo'],
                'quantidade' => 0,
                'documento' => 'CADASTRO AUTOMÁTICO',
                'fornecedor' => $vals['fornecedor'] ?? null,
                'obs' => 'Criado automaticamente ao cadastrar o material. Lance a quantidade quando a remessa chegar.'
            ]);
        }
    }
    if ($tabela === 'materiais') {
        $mat = $id !== null
            ? q('SELECT codigo, material, tipo_material, local, etapa, servico, obs, saldo_inicial FROM materiais WHERE id = ?', [$id])->fetch()
            : q('SELECT codigo, material, tipo_material, local, etapa, servico, obs, saldo_inicial FROM materiais WHERE codigo = ? ORDER BY id DESC LIMIT 1', [$vals['codigo'] ?? ''])->fetch();
        if ($mat) {
            estoque_incluir_cadastro($mat);
        }
    }
    // Propagação bidirecional: alteração de cliente.qtd (escopo do contrato) replica em servicos.escopo
    // para que apontamento e lançamento enxerguem o mesmo valor de meta na grade de produção.
    if ($tabela === 'cliente' && array_key_exists('qtd', $vals) && $id !== null) {
        $cli = q_global('SELECT servico, frente FROM cliente WHERE id = ?', [$id])->fetch(PDO::FETCH_ASSOC);
        if ($cli && !empty($cli['servico'])) {
            $obraId = obra_atual_id();
            if ($cli['frente'] !== null) {
                q_global(
                    'UPDATE servicos s JOIN empresas e ON e.id = s.empresa_id
                     SET s.escopo = ? WHERE e.obra_id = ? AND s.nome = ? AND s.frente = ?',
                    [$vals['qtd'], $obraId, $cli['servico'], $cli['frente']]
                );
            } else {
                q_global(
                    'UPDATE servicos s JOIN empresas e ON e.id = s.empresa_id
                     SET s.escopo = ? WHERE e.obra_id = ? AND s.nome = ? AND (s.frente IS NULL OR s.frente NOT LIKE ?)',
                    [$vals['qtd'], $obraId, $cli['servico'], 'GALPÃO F%']
                );
            }
        }
    }
    return $resultado;
}

function acao_bm_apontar(array $corpo)
{
    $n = 0;
    foreach (($corpo['alteracoes'] ?? []) as $a) {
        $emp = (string)($a['empresa'] ?? '');
        $cod = (string)($a['codigo'] ?? '');
        $data = (string)($a['data'] ?? '');
        $atv = q('SELECT controle, empresa FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
        if (!$atv || $atv['empresa'] !== $emp) {
            throw new ErroValidacao("Atividade inválida para $emp: $cod");
        }
        if (!empty($atv['controle'])) {
            throw new ErroValidacao("A atividade $cod é lançada pela coluna '{$atv['controle']}' do controle de produção.");
        }
        if (!data_valida($data)) {
            throw new ErroValidacao("Data inválida: $data");
        }
        $q = ($a['quantidade'] ?? null) === null || $a['quantidade'] === '' ? null : numero($a['quantidade']);
        if ($q !== null && $q < 0) {
            throw new ErroValidacao('Quantidade não pode ser negativa.');
        }
        $ex = q('SELECT id FROM bm_apontamentos WHERE empresa = ? AND codigo = ? AND data = ?', [$emp, $cod, $data])->fetch();
        if ($q === null) {
            if ($ex) {
                q('DELETE FROM bm_apontamentos WHERE id = ?', [$ex['id']]);
                $n++;
            }
        } elseif ($ex) {
            q('UPDATE bm_apontamentos SET quantidade = ? WHERE id = ?', [$q, $ex['id']]);
            $n++;
        } else {
            q('INSERT INTO bm_apontamentos (data, empresa, codigo, quantidade) VALUES (?, ?, ?, ?)', [$data, $emp, $cod, $q]);
            $n++;
        }
    }
    return $n;
}

/** BM manual: grava o acumulado informado de uma atividade num BM em aberto ({empresa: {codigo: {n: acumulado}}}). Vazio apaga. */
function acao_bm_manual(array $corpo, array $usuario)
{
    $emp = (string)($corpo['empresa'] ?? ''); $cod = (string)($corpo['codigo'] ?? ''); $n = (int)($corpo['bm'] ?? 0);
    $restrita = usuario_empresa_restrita($usuario);
    if ($restrita !== '' && $restrita !== $emp) responder_json(403, ['erro' => 'Você só pode alterar BMs da sua empresa.']);
    if (sistema_ler('bm_modo', 'producao') !== 'manual') throw new ErroValidacao('A obra mede pela produção lançada. Mude para BM manual em Administração › Obra.');
    $atv = q('SELECT empresa, qtd FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
    if (!$atv || $atv['empresa'] !== $emp || $n < 1) throw new ErroValidacao('Atividade ou BM inválido.');
    if (q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$emp, $n])->fetch()) throw new ErroValidacao("O BM$n está fechado: reabra o BM para alterar.");
    $v = ($corpo['acumulado'] ?? '') === '' || $corpo['acumulado'] === null ? null : numero($corpo['acumulado']);
    if ($v !== null && $v < 0) throw new ErroValidacao('O acumulado não pode ser negativo.');
    $m = json_decode((string)sistema_ler('bm_manual', '{}'), true) ?: [];
    if ($v === null) unset($m[$emp][$cod][(string)$n]); else $m[$emp][$cod][(string)$n] = round($v, 4);
    sistema_gravar('bm_manual', json_encode($m, JSON_UNESCAPED_UNICODE));
    return ['ok' => true];
}

/** Cortes dos BMs da empresa numerados como a tela faz: o número gravado ou, se faltar, a posição na ordem das datas de corte (BM sem número não impede o fechamento). */
function bm_periodos_numerados($emp)
{
    $lista = [];
    foreach (q('SELECT bm, corte FROM bm_periodos WHERE empresa = ? AND corte IS NOT NULL ORDER BY corte, id', [$emp])->fetchAll() as $i => $p) {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}/', (string)$p['corte'])) {
            continue;
        }
        $n = $p['bm'] !== null && $p['bm'] !== '' && (int)$p['bm'] > 0 ? (int)$p['bm'] : count($lista) + 1;
        $lista[$n] = $p['corte'];
    }
    ksort($lista);
    return $lista;
}

function acao_bm_fechar(array $corpo)
{
    $emp = (string)($corpo['empresa'] ?? '');
    $n = numero($corpo['bm'] ?? null);
    if ($n === null || !q('SELECT id FROM empresas WHERE nome = ?', [$emp])->fetch()) {
        throw new ErroValidacao('Empresa ou número do BM inválido.');
    }
    $n = (int)$n;
    $periodos = bm_periodos_numerados($emp);
    if (!isset($periodos[$n])) {
        throw new ErroValidacao("Cadastre a data de corte do BM$n em Períodos e deduções antes de fechar.");
    }
    $fechados = array_map('intval', q('SELECT bm FROM bm_fechamentos WHERE empresa = ?', [$emp])->fetchAll(PDO::FETCH_COLUMN));
    if (in_array($n, $fechados, true)) {
        throw new ErroValidacao("O BM$n já está fechado.");
    }
    foreach (array_keys($periodos) as $k) {
        if ($k < $n && !in_array($k, $fechados, true)) {
            throw new ErroValidacao('Feche os BMs anteriores antes deste.');
        }
    }
    $ativs = is_array($corpo['atividades'] ?? null) ? $corpo['atividades'] : [];
    $catalogo = q('SELECT codigo FROM bm_atividades WHERE empresa = ?', [$emp])->fetchAll(PDO::FETCH_COLUMN);
    if (!$ativs) {
        throw new ErroValidacao('Atividades do fechamento inválidas.');
    }
    foreach ($ativs as $a) {
        if (!in_array($a['codigo'] ?? '', $catalogo, true)) {
            throw new ErroValidacao('Atividades do fechamento inválidas.');
        }
    }
    if (!data_valida((string)($corpo['fechado_em'] ?? ''))) {
        throw new ErroValidacao('Data de fechamento inválida.');
    }
    $competencia = $corpo['competencia'] ?? '';
    if (!is_string($competencia) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $competencia)) {
        throw new ErroValidacao('Informe o mês de competência do fechamento.');
    }
    garantir_coluna_bm_alim();
    $alim = mb_strtoupper(trim($emp), 'UTF-8');
    $alim = strpos($alim, 'GLOBO') === 0 ? 0 : round(numero($corpo['alim'] ?? 0) ?: 0, 2);   // GLOBO AÇOS não tem desconto de alimentação
    // mês dos descontos de equipamento, combustível e alimentação (só o mês de referência; o corte pode passar do mês)
    $descMes = $corpo['desc_mes'] ?? '';
    if (!is_string($descMes) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $descMes)) {
        $descMes = null;
    } elseif (q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND desc_mes = ?', [$emp, $descMes])->fetchColumn()) {
        throw new ErroValidacao('Outro BM desta empresa já usa ' . $descMes . ' como mês de referência dos descontos: escolha outro mês para não descontar duas vezes.');
    }
    q('INSERT INTO bm_fechamentos (empresa, bm, fechado_em, competencia, equip, comb, litros, alim, desc_mes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$emp, $n, $corpo['fechado_em'], $competencia, round(numero($corpo['equip'] ?? 0) ?: 0, 2), round(numero($corpo['comb'] ?? 0) ?: 0, 2), numero($corpo['litros'] ?? 0) ?: 0, max(0, $alim), $descMes]);
    foreach ($ativs as $a) {
        q('INSERT INTO bm_fech_atividades (empresa, bm, codigo, item, realizado, qtd, peso, valor_qpc, valor_rotula) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$emp, $n, $a['codigo'], $a['item'] ?? null, numero($a['realizado'] ?? 0) ?: 0, numero($a['qtd'] ?? null), numero($a['peso'] ?? null),
                numero($a['valor_qpc'] ?? null), numero($a['valor_rotula'] ?? null)]);
    }
    return count($ativs) + 1;
}

function acao_bm_competencia(array $corpo, array $usuario)
{
    $empresa = (string)($corpo['empresa'] ?? '');
    $bm = filter_var($corpo['bm'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $competencia = $corpo['competencia'] ?? '';
    if (!is_string($competencia) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $competencia)) {
        throw new ErroValidacao('Informe um mês de referência válido.');
    }
    $restrita = usuario_empresa_restrita($usuario);
    if ($restrita !== '' && $restrita !== $empresa) {
        responder_json(403, ['erro' => 'Você só pode alterar BMs da sua empresa.']);
    }
    if (!$bm || !q('SELECT 1 FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$empresa, $bm])->fetchColumn()) {
        throw new ErroValidacao('Este BM não está fechado.');
    }
    return q('UPDATE bm_fechamentos SET competencia = ? WHERE empresa = ? AND bm = ?',
        [$competencia, $empresa, $bm])->rowCount();
}

function acao_bm_reabrir(array $corpo)
{
    $emp = (string)($corpo['empresa'] ?? '');
    $n = numero($corpo['bm'] ?? null);
    $fechados = array_map('intval', q('SELECT bm FROM bm_fechamentos WHERE empresa = ?', [$emp])->fetchAll(PDO::FETCH_COLUMN));
    if ($n === null || !in_array((int)$n, $fechados, true)) {
        throw new ErroValidacao('Este BM não está fechado.');
    }
    foreach ($fechados as $k) {
        if ($k > (int)$n) {
            throw new ErroValidacao('Reabra primeiro os BMs posteriores.');
        }
    }
    q('DELETE FROM bm_fech_atividades WHERE empresa = ? AND bm = ?', [$emp, (int)$n]);
    q('DELETE FROM bm_fechamentos WHERE empresa = ? AND bm = ?', [$emp, (int)$n]);
    return 1;
}

/** Recomeçar no BM1: apaga cortes, fechamentos, descontos e o BM manual da empresa (a produção lançada fica). */
function acao_bm_zerar(array $corpo, array $usuario)
{
    $emp = (string)($corpo['empresa'] ?? '');
    if (!usuario_admin_da_obra($usuario)) throw new ErroValidacao('Só o administrador da obra pode recomeçar os BMs.');
    if ($emp === '' || !q('SELECT 1 FROM empresas WHERE nome = ?', [$emp])->fetchColumn()) throw new ErroValidacao('Empresa inválida.');
    foreach (['bm_fech_atividades', 'bm_fechamentos', 'bm_periodos', 'bm_deducoes'] as $t) q("DELETE FROM $t WHERE empresa = ?", [$emp]);
    $m = json_decode((string)sistema_ler('bm_manual', '{}'), true) ?: [];
    unset($m[$emp]); sistema_gravar('bm_manual', json_encode($m, JSON_UNESCAPED_UNICODE));
    return 1;
}

// Copia atividades do catálogo de OUTRA empresa para esta (mesmo item e sufixo do código, prefixo desta empresa).
// Se a atividade tem coluna no controle (ou um serviço da outra empresa ligado a ela, ex.: telhas), a coluna é criada
// nesta empresa também: assim ela passa a aparecer no Apontar montagem e a produção apontada é lançada nela.
function bm_copia_servico(array $a)
{
    $src = q('SELECT id FROM empresas WHERE nome = ?', [$a['empresa']])->fetchColumn();
    if (!$src) return null;
    $up = function ($t) { return mb_strtoupper(trim((string)$t)); };
    $servs = q('SELECT nome, frente, id_crono FROM servicos WHERE empresa_id = ? ORDER BY ordem, id', [$src])->fetchAll();
    $ctrl = $up($a['controle'] ?? '');
    $suf = bm_copia_sufixo($a['codigo']);
    $pad = ['3.2.1-01' => '/^PERFILA/u', '3.2.1-02' => '/TELHA/u', '3.2.2-01' => '/^FECHAMENTO$/u'][$suf] ?? null;
    foreach ($servs as $sv) {
        $n = $up($sv['nome']);
            if ($ctrl !== '' && $n === $ctrl) return $sv;
    }
    if ($ctrl !== '') return ['nome' => $a['controle'], 'frente' => null];
    foreach ($servs as $sv) {
        $n = $up($sv['nome']);
        if ($pad && preg_match($pad, $n) && !($suf === '3.2.1-02' && preg_match('/PERFILA/u', $n))) return $sv;
        if ($n === $up($a['atividade'])) return $sv;
    }
    return null;
}
function acao_bm_copiar_atividade(array $corpo, array $usuario)
{
    require_once __DIR__ . '/inc/empresas_obra.php';
    $dest = (string)($corpo['empresa'] ?? '');
    $restr = usuario_empresa_restrita($usuario);
    if ($restr && $restr !== $dest) throw new ErroValidacao('Seu usuário só altera o catálogo da própria empresa.');
    $empD = q('SELECT id, nome FROM empresas WHERE nome = ?', [$dest])->fetch();
    if (!$empD) throw new ErroValidacao('Empresa de destino inválida.');
    $cods = array_values(array_unique(array_filter(array_map('strval', (array)($corpo['codigos'] ?? [])))));
    if (!$cods) throw new ErroValidacao('Escolha ao menos uma atividade.');
    $qtds = (array)($corpo['qtd'] ?? []);
    $valores = (array)($corpo['valor_item'] ?? []);
    $prefixo = '';
    foreach (q('SELECT codigo FROM bm_atividades WHERE empresa = ? ORDER BY id', [$dest])->fetchAll(PDO::FETCH_COLUMN) as $c) {
        if (strpos($c, '-') !== false) { $prefixo = substr($c, 0, strpos($c, '-')); break; }
    }
    if ($prefixo === '') {
        $base = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', explode(' ', trim($dest))[0]) ?: $dest;
        $prefixo = substr(preg_replace('/[^A-Z0-9]/', '', strtoupper($base)), 0, 10) ?: 'EMP';
    }
    $criados = []; $pulados = []; $servicos = [];
    {   // o roteador já abre a transação (desfaz tudo se algo falhar)
        foreach ($cods as $cod) {
            $a = q('SELECT * FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
            if (!$a) { $pulados[] = "$cod (não encontrada)"; continue; }
            if ($a['empresa'] === $dest) { $pulados[] = "$cod (já é desta empresa)"; continue; }
            $novo = $prefixo . '-' . bm_copia_sufixo($cod);
            if (q('SELECT 1 FROM bm_atividades WHERE codigo = ?', [$novo])->fetchColumn()) { $pulados[] = "$novo (código já existe)"; continue; }
            if (q('SELECT 1 FROM bm_atividades WHERE empresa = ? AND item = ? AND UPPER(atividade) = UPPER(?)', [$dest, $a['item'], $a['atividade']])->fetchColumn()) {
                $pulados[] = "{$a['atividade']} (já existe no item {$a['item']})"; continue;
            }
            $itemD = q('SELECT valor_rotula, valor_qpc FROM bm_atividades WHERE empresa = ? AND item = ? ORDER BY id LIMIT 1', [$dest, $a['item']])->fetch();
            $vr = $itemD ? (float)$itemD['valor_rotula'] : (numero($valores[$a['item']] ?? null) ?? 0);
            $vq = $itemD ? $itemD['valor_qpc'] : null;
            $qtd = numero($qtds[$cod] ?? null);
            if ($qtd === null || $qtd < 0) $qtd = (float)$a['qtd'];
            $sv = bm_copia_servico($a);
            if ($sv) {
                $existe = false;
                foreach (q('SELECT id, nome, escopo FROM servicos WHERE empresa_id = ?', [$empD['id']])->fetchAll() as $so) {
                    if (mb_strtoupper(trim($so['nome'])) !== mb_strtoupper(trim($sv['nome']))) continue;
                    $existe = true;   // coluna já existia sem quantidade: recebe a quantidade copiada (aparece em Avanço físico e no Painel)
                    if ($so['escopo'] === null || (float)$so['escopo'] == 0) q('UPDATE servicos SET escopo = ? WHERE id = ?', [$qtd, $so['id']]);
                }
                if (!$existe) { try { eo_servico_criar($empD['id'], $sv['nome'], $sv['frente'] ?? null, str_replace('.', ',', (string)$qtd), $sv['id_crono'] ?? null); } catch (InvalidArgumentException $e) { throw new ErroValidacao($e->getMessage()); } $servicos[] = $sv['nome']; }
            }
            $hoje = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('d/m/Y');
            q('INSERT INTO bm_atividades (codigo, empresa, item, item_desc, atividade, unidade, qtd, peso, valor_qpc, valor_rotula, controle, obs) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$novo, $dest, $a['item'], $a['item_desc'], $a['atividade'], $a['unidade'], $qtd, $a['peso'], $vq, $vr, $a['controle'], "Copiada de {$a['empresa']} ($cod) em $hoje"]);
            $criados[] = $novo;
        }
    }
    return ['criados' => $criados, 'pulados' => $pulados, 'servicos' => array_values(array_unique($servicos))];
}

// Transfere saldo do catálogo de uma empresa (quantidade contratada − realizado congelado no fechamento do último BM) para outra.
// Atividade que a empresa que recebe JÁ TEM (mesmo código sem o prefixo e mesma unidade) recebe a quantidade e o valor somados, no
// preço dela; a que ela não tem entra como atividade nova com o mesmo código. Na empresa que cede, a quantidade e o valor saem do
// catálogo (BMs fechados não mudam). Fica em sistema.bm_transferencias (ajustado = catálogo já ajustado) e em Períodos e deduções
// (tipo ADITIVO, informativo: não desconta do BM). simular = só a prévia. Regras em inc/bm_transferencia.php.
function bm_transf_ler() { $j = json_decode((string)sistema_ler('bm_transferencias', '[]'), true); return is_array($j) ? $j : []; }
function acao_bm_transferir(array $corpo, array $usuario)
{
    if (isset($corpo['modo'])) { require_once __DIR__ . '/inc/bm_transferencia_editar.php'; return bm_transferencia_editar($corpo, $usuario); }
    if (!usuario_admin_da_obra($usuario)) throw new ErroValidacao('Só o administrador da obra transfere saldo entre empresas.');
    $de = (string)($corpo['de'] ?? ''); $para = (string)($corpo['para'] ?? '');
    if ($de === '' || $para === '' || $de === $para) throw new ErroValidacao('Escolha a empresa que cede e a que recebe (diferentes).');
    if (!q('SELECT 1 FROM empresas WHERE nome = ?', [$para])->fetchColumn() || !q('SELECT 1 FROM empresas WHERE nome = ?', [$de])->fetchColumn()) throw new ErroValidacao('Empresa inválida.');
    $n = (int)q('SELECT MAX(bm) FROM bm_fechamentos WHERE empresa = ?', [$de])->fetchColumn();
    if ($n < 1) throw new ErroValidacao("$de ainda não tem BM fechado: feche o último BM antes de transferir o saldo.");
    $ja = [];   // já transferido antes (só as transferências antigas, que não tiravam a quantidade do catálogo)
    foreach (bm_transf_ler() as $t) if (($t['de'] ?? '') === $de && empty($t['ajustado'])) foreach (($t['linhas'] ?? []) as $l) $ja[$l['codigo_de']] = ($ja[$l['codigo_de']] ?? 0) + (float)($l['saldo'] ?? 0);
    $sel = null;   // seleção (só ao gravar): {codigo: quantidade a transferir}; sem seleção = todo o saldo disponível
    if (empty($corpo['simular']) && isset($corpo['linhas'])) {
        if (!is_array($corpo['linhas'])) throw new ErroValidacao('Seleção de atividades inválida.');
        $sel = [];
        foreach ($corpo['linhas'] as $l) {
            $q = numero($l['qtd'] ?? null);
            if (!is_array($l) || !isset($l['codigo']) || $q === null || $q < 0) throw new ErroValidacao('Quantidade inválida na seleção.');
            if ($q > 0) $sel[(string)$l['codigo']] = (float)$q;
        }
        if (!$sel) throw new ErroValidacao('Selecione ao menos uma atividade com quantidade a transferir.');
    }
    $fech = [];
    foreach (q('SELECT codigo, realizado FROM bm_fech_atividades WHERE empresa = ? AND bm = ?', [$de, $n])->fetchAll() as $r) $fech[$r['codigo']] = (float)$r['realizado'];
    $ativDe = q('SELECT * FROM bm_atividades WHERE empresa = ? ORDER BY item, codigo', [$de])->fetchAll();
    $ativPara = q('SELECT * FROM bm_atividades WHERE empresa = ?', [$para])->fetchAll();
    $porItem = function ($lista) { $m = []; foreach ($lista as $a) $m[$a['item']][] = $a; return $m; };
    $itDe = $porItem($ativDe); $itPara = $porItem($ativPara);
    $prefixo = bm_tr_prefixo($para);
    $cfgAv = bm_avanco_cfg(); $avPara = isset($cfgAv[$para]);   // empresa de fiscalização: recebe como execução, no item ligado ao da obra
    $linhas = []; $totDe = 0; $totPara = 0; $usados = [];
    foreach ($ativDe as $a) {
        $qtd = (float)$a['qtd']; $real = min($qtd, $fech[$a['codigo']] ?? 0); $jaT = (float)($ja[$a['codigo']] ?? 0);
        $disp = round(max(0, $qtd - $real - $jaT), 4);
        if ($disp <= 1e-6) continue;
        if ($sel !== null) {
            if (!isset($sel[$a['codigo']])) continue;
            if ($sel[$a['codigo']] > $disp + 1e-6) throw new ErroValidacao("{$a['codigo']}: a quantidade a transferir (" . str_replace('.', ',', (string)$sel[$a['codigo']]) . ') passa do saldo disponível (' . str_replace('.', ',', (string)$disp) . ').');
            $saldo = round(min($sel[$a['codigo']], $disp), 4);
            unset($sel[$a['codigo']]);
        } else $saldo = $disp;
        $pDe = bm_transf_preco($a, $itDe[$a['item']]);
        $par = $avPara ? null : bm_tr_par($a, $ativPara);
        $pPara = $par ? bm_transf_preco($par, $itPara[$par['item']]) : null;
        $somada = $pPara && $pPara['unit'] > 0;   // atividade igual com preço: soma; sem ela, atividade nova a preço da cedente
        $unit = $somada ? $pPara['unit'] : $pDe['unit'];
        $extra = [];
        if ($somada) $cod = $par['codigo'];
        elseif ($avPara) {
            $dst = bm_tr_destino_avanco($a, $ativPara, $cfgAv);
            $cod = bm_tr_codigo_item($prefixo, $dst['item'], $usados); $usados[] = $cod;
            $extra = ['item_para' => $dst['item'], 'item_desc_para' => $dst['item_desc'], 'atividade_para' => mb_substr($a['atividade'] . ' — execução (transferida da ' . $de . ')', 0, 250), 'execucao' => $dst['chave']];
        } else { $cod = bm_tr_codigo_novo($prefixo, $a['codigo'], $usados); $usados[] = $cod; }
        $vDe = round($saldo * $pDe['unit'], 2); $vPara = round($saldo * $unit, 2);
        $totDe += $vDe; $totPara += $vPara;
        $linhas[] = ['codigo_de' => $a['codigo'], 'codigo_para' => $cod, 'modo' => $somada ? 'somada' : 'nova', 'item' => $a['item'], 'item_desc' => $a['item_desc'], 'atividade' => $a['atividade'], 'unidade' => $a['unidade'],
            'qtd' => $qtd, 'realizado' => $real, 'ja_transferido' => round($jaT, 4), 'disponivel' => $disp, 'saldo' => $saldo, 'unit_de' => $pDe['unit'], 'unit_para' => $unit,
            'qtd_para_antes' => $somada ? (float)$par['qtd'] : 0, 'preco_de_cedente' => !$somada, 'valor_de' => $vDe, 'valor_para' => $vPara] + $extra;
    }
    if ($sel) throw new ErroValidacao('Atividade sem saldo disponível na seleção: ' . implode(', ', array_keys($sel)) . '.');
    $pers = bm_periodos_numerados($de); $corte = isset($pers[$n]) ? substr((string)$pers[$n], 0, 10) : '';
    $res = ['de' => $de, 'para' => $para, 'bm' => $n, 'corte' => $corte, 'linhas' => $linhas, 'total_de' => round($totDe, 2), 'total_para' => round($totPara, 2)];
    if (!empty($corpo['simular']) || !$linhas) return $res;
    $agora = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
    $lista = bm_transf_ler();
    $id = $lista ? max(array_column($lista, 'id')) + 1 : 1;
    $reg = $res + ['id' => $id, 'data' => $agora->format('Y-m-d'), 'ajustado' => true, 'bm_para' => bm_tr_bm_aberto($para),
        'somadas' => count(array_filter($linhas, function ($l) { return $l['modo'] === 'somada'; })), 'novas' => count(array_filter($linhas, function ($l) { return $l['modo'] !== 'somada'; })),
        'por' => $usuario['nome'] ?? '', 'em' => $agora->format('Y-m-d H:i')];
    $ap = bm_tr_aplicar($reg);   // o roteador abre a transação: falhou, nada fica gravado
    $reg['servicos'] = $ap['servicos'];
    $lista[] = $reg; sistema_gravar('bm_transferencias', json_encode($lista, JSON_UNESCAPED_UNICODE));
    // registro em Períodos e deduções (Descontos e aditivos): informativo, não entra no valor a faturar
    $txt = bm_tr_descricoes($reg);
    $ins = 'INSERT INTO bm_deducoes (empresa, bm, data, tipo, descricao, valor, contrato) VALUES (?, ?, ?, ?, ?, ?, ?)';
    q($ins, [$para, $reg['bm_para'], $reg['data'], 'ADITIVO', $txt['recebe'], $reg['total_para'], 'RÓTULA']);
    q($ins, [$de, $n + 1, $reg['data'], 'ADITIVO', $txt['cede'], -$reg['total_de'], 'RÓTULA']);
    return $reg;
}

function acao_bm_semear()
{
    throw new ErroValidacao('O catálogo do BM chega com a importação dos dados do programa local (Administração → Importar dados).');
}

function acao_importar_mensal()
{
    throw new ErroValidacao('A importação das abas mensais é feita no programa local (planilha). Depois use Administração → Importar dados.');
}

// ------------------------------------------------- data de referência e materiais do IFC

function acao_referencia(array $corpo)
{
    $d = (string)($corpo['data'] ?? '');
    if (!data_valida($d)) {
        throw new ErroValidacao('Data inválida.');
    }
    sistema_gravar('referencia', $d);
    return 1;
}

function acao_semear_materiais()
{
    $regras = carregar_regras_baixa();
    if (!$regras || empty($regras['consumo_por_servico'])) {
        throw new ErroValidacao('Arquivo regras_baixa.json não encontrado ou sem consumo_por_servico.');
    }
    $existentes = q('SELECT codigo FROM materiais')->fetchAll(PDO::FETCH_COLUMN);
    $novos = [];
    foreach ($regras['consumo_por_servico'] as $servico => $conf) {
        if (!is_array($conf)) {
            continue;
        }
        foreach (($conf['itens'] ?? []) as $item) {
            $cod = (string)($item['codigo'] ?? '');
            if ($cod === '' || isset($novos[$cod]) || in_array($cod, $existentes, true)) {
                continue;
            }
            $novos[$cod] = ['codigo' => $cod, 'material' => (string)($item['descricao'] ?? $cod), 'unidade' => 'UN',
                'servico' => (string)$servico, 'coef' => 0,
                'obs' => 'Cadastrado automaticamente via regras_baixa.json (baixa automática por movimentação)'];
        }
    }
    if (!$novos) {
        return ['celulas' => 0, 'materiais_criados' => 0, 'msg' => 'Todos os materiais do IFC já estão cadastrados.'];
    }
    foreach ($novos as $campos) {
        gravar_linha('materiais', null, $campos);
    }
    return ['celulas' => count($novos), 'materiais_criados' => count($novos)];
}

// ------------------------------------------------- estoque da planilha (remessas e consumo físico)

function itens_do_corpo(array $corpo)
{
    $itens = $corpo['itens'] ?? null;
    if ($itens === null) {
        $itens = [$corpo];
    }
    if (!is_array($itens) || !$itens) {
        throw new ErroValidacao('Informe ao menos um item.');
    }
    return $itens;
}

function qtd_positiva(array $item, $n)
{
    $q = numero($item['quantidade'] ?? null);
    if ($q === null || $q <= 0) {
        throw new ErroValidacao("Item $n: quantidade deve ser maior que zero.");
    }
    return $q;
}

function estoque_material(array &$dados, $tag)
{
    foreach ($dados['materiais'] as $i => $m) {
        if (($m['tag'] ?? '') === $tag) {
            return $i;
        }
    }
    return null;
}

// Remessa de CARGA (estrutura) ou de FIXADOR: são pedidos/entregas diferentes, então cada remessa tem um tipo
// (remessas.tipos[nome]); remessa antiga sem tipo continua valendo e a tela deduz pelo que ela tem.
function remessa_tag_eh_fixador(array $dados, $tag)
{
    $i = estoque_material($dados, $tag);
    $m = $i !== null ? $dados['materiais'][$i] : [];
    if (!$m) {
        $m = q('SELECT codigo, material, tipo_material, obs FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch() ?: [];
    }
    return material_eh_fixador(['tipo_material' => $m['tipo_material'] ?? '', 'codigo' => $tag, 'material' => $m['material'] ?? ($m['produto'] ?? ''), 'obs' => $m['obs'] ?? '', 'tipo_editado' => $m['tipo_editado'] ?? false]);
}

function acao_estoque_remessa(array $corpo)
{
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    $nome = trim((string)($corpo['remessa'] ?? ''));
    if ($nome === '') {
        throw new ErroValidacao('Nome da remessa é obrigatório.');
    }
    $original = trim((string)($corpo['original_remessa'] ?? ''));
    $substituir = !empty($corpo['substituir']);
    $tipoRem = mb_strtoupper(trim((string)($corpo['tipo'] ?? '')));
    if ($tipoRem !== '' && !in_array($tipoRem, ['CARGA', 'FIXADOR'], true)) {
        throw new ErroValidacao('Tipo de remessa inválido (CARGA ou FIXADOR).');
    }
    $tiposRem = is_array($dados['remessas']['tipos'] ?? null) ? $dados['remessas']['tipos'] : [];
    $tipoAtual = $tiposRem[$substituir && $original !== '' ? $original : $nome] ?? '';
    if ($tipoRem !== '' && $tipoAtual !== '' && $tipoAtual !== $tipoRem) {
        throw new ErroValidacao('A remessa "' . ($substituir && $original !== '' ? $original : $nome) . '" é de ' . ($tipoAtual === 'FIXADOR' ? 'fixador' : 'carga') . '. Use outro nº para a remessa de ' . ($tipoRem === 'FIXADOR' ? 'fixador' : 'carga') . '.');
    }
    if (!empty($corpo['excluir'])) {   // Excluir remessa (botão da edição): tira as quantidades dela, a coluna, as datas e o tipo
        $alvo = $original !== '' ? $original : $nome;
        if (!in_array($alvo, $dados['remessas']['colunas'] ?? [], true)) {
            throw new ErroValidacao('Remessa não encontrada. Recarregue a tela.');
        }
        foreach ($dados['remessas']['itens'] as &$itEx) {
            // com tipo informado só limpa os itens do mesmo tipo (remessa antiga mista não perde o outro tipo)
            if ($tipoRem === '' || remessa_tag_eh_fixador($dados, $itEx['tag'] ?? '') === ($tipoRem === 'FIXADOR')) {
                unset($itEx['qtd_por_remessa'][$alvo]);
            }
        }
        unset($itEx);
        $sobrou = false;
        foreach ($dados['remessas']['itens'] as $itEx2) {
            if (!empty($itEx2['qtd_por_remessa'][$alvo])) { $sobrou = true; break; }
        }
        if (!$sobrou) {
            $dados['remessas']['colunas'] = array_values(array_filter($dados['remessas']['colunas'], function ($c) use ($alvo) { return $c !== $alvo; }));
            unset($dados['remessas']['datas'][$alvo], $tiposRem[$alvo]);
            $dados['remessas']['tipos'] = $tiposRem;
        }
        foreach ($dados['remessas']['itens'] as &$itRec) {
            $itRec['total_recebido'] = array_sum($itRec['qtd_por_remessa'] ?? []);
            $iMat = estoque_material($dados, $itRec['tag'] ?? '');
            if ($iMat !== null) {
                $mat = &$dados['materiais'][$iMat];
                $mat['chegou'] = $itRec['total_recebido'];
                $mat['estoque_pos_baixa'] = $mat['chegou'] - ($mat['consumido'] ?? 0);
                $mat['atendimento'] = !empty($mat['planejado']) ? $mat['chegou'] / $mat['planejado'] : null;
                if ($mat['atendimento'] !== null && $mat['atendimento'] >= 1) $mat['status_logistico'] = 'Atendido';
                elseif ($mat['chegou'] > 0) $mat['status_logistico'] = 'Recebimento Parcial';
                elseif (!empty($mat['planejado'])) $mat['status_logistico'] = 'Crítico';
                unset($mat);
            }
        }
        unset($itRec);
        estoque_planilha_gravar($dados);
        return ['celulas' => 0, 'salvos' => 0, 'excluida' => $alvo, 'coluna_removida' => !$sobrou];
    }
    if ($tipoRem !== '' && $tipoAtual === '' && !$substituir && in_array($nome, $dados['remessas']['colunas'] ?? [], true)) {
        $existeOutro = false;
        foreach ($dados['remessas']['itens'] as $it0) {
            if (!empty($it0['qtd_por_remessa'][$nome]) && remessa_tag_eh_fixador($dados, $it0['tag'] ?? '') !== ($tipoRem === 'FIXADOR')) {
                $existeOutro = true;
                break;
            }
        }
        if ($existeOutro) {
            throw new ErroValidacao('Já existe uma remessa "' . $nome . '" do outro tipo. Use outro nº.');
        }
    }
    if ($substituir) {
        $alvo = $original !== '' ? $original : $nome;
        if (!in_array($alvo, $dados['remessas']['colunas'] ?? [], true)) {
            throw new ErroValidacao('Remessa original não encontrada para edição.');
        }
        if ($alvo !== $nome) {
            foreach ($dados['remessas']['colunas'] as $idx => $col) {
                if ($col === $alvo) { $dados['remessas']['colunas'][$idx] = $nome; break; }
            }
            if (isset($dados['remessas']['datas'][$alvo]) && !isset($dados['remessas']['datas'][$nome])) {
                $dados['remessas']['datas'][$nome] = $dados['remessas']['datas'][$alvo];
            }
            unset($dados['remessas']['datas'][$alvo]);
            if (isset($tiposRem[$alvo])) {
                $tiposRem[$nome] = $tiposRem[$alvo];
                unset($tiposRem[$alvo]);
            }
            foreach ($dados['remessas']['itens'] as &$it0) {
                if (isset($it0['qtd_por_remessa'][$alvo]) && !isset($it0['qtd_por_remessa'][$nome])) {
                    $it0['qtd_por_remessa'][$nome] = $it0['qtd_por_remessa'][$alvo];
                }
                unset($it0['qtd_por_remessa'][$alvo]);
            }
            unset($it0);
        }
        foreach ($dados['remessas']['itens'] as &$it0) {
            // com tipo informado só limpa os itens do mesmo tipo (remessa antiga mista não perde o outro tipo)
            if ($tipoRem === '' || remessa_tag_eh_fixador($dados, $it0['tag'] ?? '') === ($tipoRem === 'FIXADOR')) {
                unset($it0['qtd_por_remessa'][$nome]);
            }
        }
        unset($it0);
    }
    $porTag = [];
    foreach ($dados['remessas']['itens'] as $i => $it) {
        $porTag[$it['tag']] = $i;
    }
    $lancamentos = [];
    foreach (itens_do_corpo($corpo) as $k => $it) {
        $n = $k + 1;
        $tag = estoque_tag($it['tag'] ?? '');
        if ($tag === '') {
            throw new ErroValidacao("Item $n: escolha a TAG do material.");
        }
        if (!isset($porTag[$tag])) {
            $matCad = q('SELECT codigo, material, unidade, tipo_material, local, etapa, servico, saldo_inicial FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch();
            if (!$matCad) {
                throw new ErroValidacao("Item $n: TAG $tag não existe nas remessas nem no cadastro de materiais.");
            }
            $novoItem = [
                'tag' => $tag,
                'material' => $matCad['material'] ?: $tag,
                'produto' => $matCad['material'] ?: $tag,
                'etapa' => $matCad['etapa'] ?: ($matCad['servico'] ?: 'CADASTRO MANUAL'),
                'qtd_por_remessa' => [],
                'total_recebido' => 0,
            ];
            $dados['remessas']['itens'][] = $novoItem;
            $porTag[$tag] = count($dados['remessas']['itens']) - 1;
            if (estoque_material($dados, $tag) === null) {
                $planejado = numero($matCad['saldo_inicial'] ?? null) ?: 0;
                $dados['materiais'][] = [
                    'tag' => $tag,
                    'material' => $matCad['material'] ?: $tag,
                    'produto' => $matCad['material'] ?: $tag,
                    'local' => $matCad['local'] ?: (($matCad['tipo_material'] ?? '') === 'FIXADOR' ? 'FIXADORES' : 'SUPRIMENTOS'),
                    'etapa' => $matCad['etapa'] ?: ($matCad['servico'] ?: 'CADASTRO MANUAL'),
                    'tipo_material' => $matCad['tipo_material'] ?: 'ESTRUTURA',
                    'planejado' => $planejado,
                    'chegou' => 0,
                    'consumido' => 0,
                    'estoque_pos_baixa' => 0,
                    'atendimento' => $planejado ? 0 : null,
                    'status_logistico' => $planejado ? 'Crítico' : 'Cadastrado',
                    'prioridade' => ($matCad['tipo_material'] ?? '') === 'FIXADOR' ? 'FIXADOR' : '',
                ];
            }
        }
        if ($tipoRem !== '' && remessa_tag_eh_fixador($dados, $tag) !== ($tipoRem === 'FIXADOR')) {
            throw new ErroValidacao("Item $n: a TAG $tag " . ($tipoRem === 'FIXADOR' ? 'não é fixador; lance-a numa remessa de carga.' : 'é fixador; lance-o numa remessa de fixador.'));
        }
        // Na edição, zero retira a TAG desta remessa; novas remessas continuam exigindo quantidade positiva.
        $qtd = $substituir ? numero($it['quantidade'] ?? null) : qtd_positiva($it, $n);
        if ($qtd === null || !is_finite((float)$qtd) || $qtd < 0) {
            throw new ErroValidacao("Item $n: quantidade inválida; informe zero para remover ou uma quantidade positiva.");
        }
        $lancamentos[$tag] = ($lancamentos[$tag] ?? 0) + $qtd;
    }
    if (!in_array($nome, $dados['remessas']['colunas'], true)) {
        $dados['remessas']['colunas'][] = $nome;
    }
    if ($tipoRem !== '') {
        $mista = false;   // remessa antiga com itens dos dois tipos continua sem tipo (aparece nas duas telas)
        foreach ($dados['remessas']['itens'] as $it0) {
            if (!empty($it0['qtd_por_remessa'][$nome]) && remessa_tag_eh_fixador($dados, $it0['tag'] ?? '') !== ($tipoRem === 'FIXADOR')) {
                $mista = true;
                break;
            }
        }
        if (!$mista) {
            $tiposRem[$nome] = $tipoRem;
        }
    }
    if ($tiposRem) {
        $dados['remessas']['tipos'] = $tiposRem;
    }
    // Datas opcionais da remessa (prevista chegada, emissão NF, chegada obra)
    $datasNova = is_array($corpo['datas'] ?? null) ? $corpo['datas'] : [];
    if (!empty(array_filter($datasNova))) {
        if (!isset($dados['remessas']['datas'])) { $dados['remessas']['datas'] = []; }
        $dados['remessas']['datas'][$nome] = [
            'prevista_chegada' => trim((string)($datasNova['prevista_chegada'] ?? '')),
            'emissao_nota'     => trim((string)($datasNova['emissao_nota'] ?? '')),
            'chegada_obra'     => trim((string)($datasNova['chegada_obra'] ?? '')),
        ];
    }
    foreach ($lancamentos as $tag => $qtd) {
        $item = &$dados['remessas']['itens'][$porTag[$tag]];
        if ($substituir && $qtd == 0) {
            unset($item['qtd_por_remessa'][$nome]);
        } else {
            $item['qtd_por_remessa'][$nome] = $substituir ? $qtd : (($item['qtd_por_remessa'][$nome] ?? 0) + $qtd);
        }
        $item['total_recebido'] = array_sum($item['qtd_por_remessa']);
        $recebido = $item['total_recebido'];
        unset($item);
        $i = estoque_material($dados, $tag);
        if ($i !== null) {
            $mat = &$dados['materiais'][$i];
            $mat['chegou'] = $recebido;
            $mat['estoque_pos_baixa'] = $mat['chegou'] - ($mat['consumido'] ?? 0);
            $mat['atendimento'] = !empty($mat['planejado']) ? $mat['chegou'] / $mat['planejado'] : null;
            if ($mat['atendimento'] !== null && $mat['atendimento'] >= 1) {
                $mat['status_logistico'] = 'Atendido';
            } elseif ($mat['chegou'] > 0) {
                $mat['status_logistico'] = 'Recebimento Parcial';
            }
            unset($mat);
        }
    }
    foreach ($dados['remessas']['itens'] as &$itemRec) {
        $itemRec['total_recebido'] = array_sum($itemRec['qtd_por_remessa'] ?? []);
        $iMat = estoque_material($dados, $itemRec['tag'] ?? '');
        if ($iMat !== null) {
            $mat = &$dados['materiais'][$iMat];
            $mat['chegou'] = $itemRec['total_recebido'];
            $mat['estoque_pos_baixa'] = $mat['chegou'] - ($mat['consumido'] ?? 0);
            $mat['atendimento'] = !empty($mat['planejado']) ? $mat['chegou'] / $mat['planejado'] : null;
            if ($mat['atendimento'] !== null && $mat['atendimento'] >= 1) $mat['status_logistico'] = 'Atendido';
            elseif ($mat['chegou'] > 0) $mat['status_logistico'] = 'Recebimento Parcial';
            elseif (!empty($mat['planejado'])) $mat['status_logistico'] = 'Crítico';
            unset($mat);
        }
    }
    unset($itemRec);
    estoque_planilha_gravar($dados);
    return ['celulas' => count($lancamentos), 'salvos' => count($lancamentos), 'substituido' => $substituir];
}


// Edição de um item da aba Materiais (tipo, nome, produto, local, etapa e planejado), venha ele da planilha importada ou do cadastro.
// Grava na planilha de estoque (que manda na tela) e, se a TAG também está no cadastro, no cadastro; mantém Remessas, Consumo físico e Inventário coerentes.
// Excluir um item da aba Materiais (item da planilha importada e/ou do cadastro). Sem `forcar`, só sai o item que nunca recebeu nem consumiu nada.
function estoque_excluir_material(array $dados, $tag, $forcar)
{
    $cad = q('SELECT id FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch() ?: null;
    if (!$cad && estoque_material($dados, $tag) === null) {
        throw new ErroValidacao("Material $tag não encontrado.");
    }
    $mov = 0.0;
    foreach ($dados['materiais'] ?? [] as $m) {
        if (estoque_tag($m['tag'] ?? '') === $tag) {
            $mov += (float)($m['chegou'] ?? 0) + (float)($m['consumido'] ?? 0);
        }
    }
    foreach ($dados['remessas']['itens'] ?? [] as $it) {
        if (estoque_tag($it['tag'] ?? '') === $tag) {
            $mov += (float)($it['total_recebido'] ?? 0);
        }
    }
    foreach ($dados['consumo_fisico']['itens'] ?? [] as $it) {
        if (estoque_tag($it['tag'] ?? '') === $tag) {
            $mov += (float)($it['total_consumo'] ?? 0);
        }
    }
    if ($mov > 0 && !$forcar) {
        throw new ErroValidacao("A TAG $tag já tem recebimento ou consumo lançado; marque a opção de excluir também os itens com movimentação para apagá-la.");
    }
    $fora = function ($it) use ($tag) {
        return estoque_tag($it['tag'] ?? '') !== $tag;
    };
    $dados['materiais'] = array_values(array_filter($dados['materiais'] ?? [], $fora));
    $dados['remessas']['itens'] = array_values(array_filter($dados['remessas']['itens'] ?? [], $fora));
    $dados['consumo_fisico']['itens'] = array_values(array_filter($dados['consumo_fisico']['itens'] ?? [], $fora));
    $dados['inventario'] = array_values(array_filter($dados['inventario'] ?? [], $fora));
    estoque_planilha_gravar($dados);
    if ($cad) {
        q('DELETE FROM materiais WHERE id = ?', [$cad['id']]);
        q('DELETE FROM estoque_remessas WHERE codigo = ? AND documento = ? AND (quantidade IS NULL OR quantidade = 0)', [$tag, 'CADASTRO AUTOMÁTICO']);
    }
    return ['excluidos' => 1];
}

function acao_estoque_material(array $corpo)
{
    $tag = estoque_tag($corpo['tag'] ?? '');
    $c = is_array($corpo['campos'] ?? null) ? $corpo['campos'] : [];
    if ($tag === '') {
        throw new ErroValidacao('Informe a TAG do material.');
    }
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    if (!empty($corpo['excluir'])) {
        return estoque_excluir_material($dados, $tag, !empty($corpo['forcar']));
    }
    $cad = q('SELECT * FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch() ?: null;
    if (estoque_material($dados, $tag) === null) {
        if (!$cad) {
            throw new ErroValidacao("Material $tag não encontrado.");
        }
        estoque_incluir_cadastro($cad);   // cadastro que ainda não está na planilha entra primeiro
        $dados = estoque_planilha_ler();
    }
    $i = estoque_material($dados, $tag);
    if ($i === null) {
        throw new ErroValidacao("Material $tag não encontrado.");
    }
    $mat = $dados['materiais'][$i];
    $nome = array_key_exists('material', $c) ? trim((string)$c['material']) : (string)($mat['material'] ?? $tag);
    if ($nome === '') {
        throw new ErroValidacao('O nome do material não pode ficar vazio.');
    }
    $produto = array_key_exists('produto', $c) ? trim((string)$c['produto']) : (string)($mat['produto'] ?? $nome);
    $produto = $produto !== '' ? $produto : $nome;
    $local = array_key_exists('local', $c) ? trim((string)$c['local']) : (string)($mat['local'] ?? '');
    $etapa = array_key_exists('etapa', $c) ? trim((string)$c['etapa']) : (string)($mat['etapa'] ?? '');
    $tipo = array_key_exists('tipo_material', $c) ? mb_strtoupper(trim((string)$c['tipo_material'])) : mb_strtoupper((string)($mat['tipo_material'] ?? 'ESTRUTURA'));
    if ($tipo === '' || mb_strlen($tipo) > 40) {
        throw new ErroValidacao('Informe o tipo do material (ex.: ESTRUTURA, FIXADOR, JOIST, CONSUMO).');
    }
    $planejado = (float)($mat['planejado'] ?? 0);
    if (!array_key_exists('planejado', $c) && array_key_exists('saldo_inicial', $c)) {
        $c['planejado'] = $c['saldo_inicial'];   // o pop-up chama a quantidade planejada de saldo_inicial
    }
    if (array_key_exists('planejado', $c)) {
        $p = trim((string)$c['planejado']) === '' ? 0.0 : numero($c['planejado']);
        if ($p === null || $p < 0) {
            throw new ErroValidacao('Planejado deve ser um número maior ou igual a zero.');
        }
        $planejado = (float)$p;
    }
    // trocar entre fixador e carga não pode deixar o item recebido numa remessa do outro tipo
    $eraFix = material_eh_fixador(['tipo_material' => $mat['tipo_material'] ?? '', 'codigo' => $tag, 'material' => $mat['material'] ?? '', 'tipo_editado' => $mat['tipo_editado'] ?? false]);
    $viraFix = $tipo === 'FIXADOR';
    if ($eraFix !== $viraFix) {
        $tipos = is_array($dados['remessas']['tipos'] ?? null) ? $dados['remessas']['tipos'] : [];
        foreach ($dados['remessas']['itens'] ?? [] as $it) {
            if (estoque_tag($it['tag'] ?? '') !== $tag) {
                continue;
            }
            foreach ($it['qtd_por_remessa'] ?? [] as $rem => $q) {
                if ((float)$q > 0 && isset($tipos[$rem]) && ($tipos[$rem] === 'FIXADOR') !== $viraFix) {
                    throw new ErroValidacao("A TAG $tag já recebeu quantidade na remessa \"$rem\" (" . ($tipos[$rem] === 'FIXADOR' ? 'fixador' : 'carga') . "); mude o tipo só depois de corrigir essa remessa.");
                }
            }
        }
    }
    $m =& $dados['materiais'][$i];
    $m['material'] = $nome;
    $m['produto'] = $produto;
    $m['local'] = $local;
    $m['etapa'] = $etapa;
    $m['tipo_material'] = $tipo;
    $m['tipo_editado'] = true;
    $m['planejado'] = $planejado;
    $m['prioridade'] = $viraFix ? 'FIXADOR' : (($m['prioridade'] ?? '') === 'FIXADOR' ? '' : ($m['prioridade'] ?? ''));
    $chegou = (float)($m['chegou'] ?? 0);
    $m['atendimento'] = $planejado ? $chegou / $planejado : null;
    $m['status_logistico'] = ($planejado && $chegou / $planejado >= 1) ? 'Atendido' : ($chegou > 0 ? 'Recebimento Parcial' : ($planejado ? 'Crítico' : 'Cadastrado'));
    unset($m);
    foreach ($dados['remessas']['itens'] as &$r) {
        if (estoque_tag($r['tag'] ?? '') === $tag) {
            $r['material'] = $nome;
            $r['produto'] = $produto;
            $r['etapa'] = $etapa !== '' ? $etapa : ($r['etapa'] ?? '');
        }
    }
    unset($r);
    foreach ($dados['consumo_fisico']['itens'] ?? [] as $k => $r) {
        if (estoque_tag($r['tag'] ?? '') === $tag) {
            $dados['consumo_fisico']['itens'][$k]['produto'] = $produto;
        }
    }
    foreach ($dados['inventario'] ?? [] as $k => $r) {
        if (estoque_tag($r['tag'] ?? '') === $tag) {
            $dados['inventario'][$k]['material'] = $nome;
            $dados['inventario'][$k]['produto'] = $produto;
            $dados['inventario'][$k]['planejado'] = $planejado;
        }
    }
    estoque_planilha_gravar($dados);
    // campos que só o cadastro tem (o pop-up de edição é o mesmo do "+ Cadastrar material")
    $extra = [];
    foreach (['unidade' => 'txt', 'servico' => 'txt', 'empresa' => 'txt', 'coef' => 'num', 'data_saldo' => 'data', 'minimo' => 'num', 'fornecedor' => 'txt', 'prazo_reposicao' => 'num', 'obs' => 'txt'] as $k => $t) {
        if (!array_key_exists($k, $c)) {
            continue;
        }
        $v = $c[$k];
        if ($v === null || trim((string)$v) === '') {
            $extra[$k] = null;
        } elseif ($t === 'num') {
            $n = numero($v);
            if ($n === null) {
                throw new ErroValidacao("Valor numérico inválido em '$k'.");
            }
            $extra[$k] = $n;
        } elseif ($t === 'data') {
            if (!data_valida($v)) {
                throw new ErroValidacao("Data inválida em '$k'.");
            }
            $extra[$k] = $v;
        } else {
            $extra[$k] = mb_substr(trim((string)$v), 0, 255);
        }
    }
    $base = ['material' => $nome, 'tipo_material' => $tipo, 'local' => $local !== '' ? $local : null, 'etapa' => $etapa !== '' ? $etapa : null, 'saldo_inicial' => $planejado];
    if ($cad) {
        gravar_linha('materiais', (int)$cad['id'], $base + $extra);
    } elseif (array_filter($extra, function ($v) { return $v !== null; })) {
        gravar_linha('materiais', null, ['codigo' => $tag] + $base + $extra);   // só cria o cadastro se a pessoa preencheu algo que é do cadastro
    }
    if ($viraFix) {   // fixador também existe no Consumo físico e no Inventário
        estoque_incluir_cadastro(['codigo' => $tag, 'material' => $nome, 'local' => $local, 'etapa' => $etapa, 'tipo_material' => 'FIXADOR', 'saldo_inicial' => $planejado, 'tipo_editado' => true]);
    }
    return ['salvos' => 1];
}

function acao_estoque_remessa_datas(array $corpo)
{
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    $nome = trim((string)($corpo['remessa'] ?? ''));
    if ($nome === '') {
        throw new ErroValidacao('Nome da remessa é obrigatório.');
    }
    if (!in_array($nome, $dados['remessas']['colunas'] ?? [], true)) {
        throw new ErroValidacao('Remessa não encontrada.');
    }
    $datasNova = is_array($corpo['datas'] ?? null) ? $corpo['datas'] : [];
    if (!isset($dados['remessas']['datas'])) { $dados['remessas']['datas'] = []; }
    $dados['remessas']['datas'][$nome] = [
        'prevista_chegada' => trim((string)($datasNova['prevista_chegada'] ?? '')),
        'emissao_nota'     => trim((string)($datasNova['emissao_nota'] ?? '')),
        'chegada_obra'     => trim((string)($datasNova['chegada_obra'] ?? '')),
    ];
    estoque_planilha_gravar($dados);
    return ['salvos' => 1];
}

// Data (qualquer dia da semana) em que o consumo de uma semana nomeada foi retirado: serve para ligar a semana ao calendário nos relatórios.
function semana_consumo_data_valida($v)
{
    $v = trim((string)$v);
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
        throw new ErroValidacao('Data da semana inválida: use o formato aaaa-mm-dd.');
    }
    return $v;
}

// Período do consumo (data inicial e final em que o material foi retirado). Guardado em consumo_fisico.semanas_periodos[semana] = {ini, fim};
// semanas_datas[semana] acompanha a data inicial (os relatórios leem por ela).
function semana_consumo_periodo($ini, $fim)
{
    $ini = semana_consumo_data_valida($ini);
    $fim = trim((string)$fim) === '' ? $ini : semana_consumo_data_valida($fim);
    if ($fim < $ini) {
        throw new ErroValidacao('O fim do período do consumo não pode ser anterior ao início.');
    }
    return ['ini' => $ini, 'fim' => $fim];
}
function semana_consumo_gravar_periodo(array &$dados, $semana, array $per)
{
    $ps = $dados['consumo_fisico']['semanas_periodos'] ?? [];
    $ps = is_array($ps) ? $ps : [];
    $ps[$semana] = $per;
    $dados['consumo_fisico']['semanas_periodos'] = $ps;
    $ds = $dados['consumo_fisico']['semanas_datas'] ?? [];
    $ds = is_array($ds) ? $ds : [];
    $ds[$semana] = $per['ini'];
    $dados['consumo_fisico']['semanas_datas'] = $ds;
}

function acao_estoque_consumo(array $corpo)
{
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    $semana = trim((string)($corpo['semana'] ?? ''));
    if ($semana === '') {
        throw new ErroValidacao('Semana é obrigatória.');
    }
    $porTag = [];
    foreach ($dados['consumo_fisico']['itens'] as $i => $it) {
        $porTag[$it['tag']] = $i;
    }
    $lancamentos = [];
    foreach (itens_do_corpo($corpo) as $k => $it) {
        $n = $k + 1;
        $tag = estoque_tag($it['tag'] ?? '');
        $empresa = mb_strtoupper(trim((string)($it['empresa'] ?? $corpo['empresa'] ?? '')));
        if ($tag === '') {
            throw new ErroValidacao("Item $n: escolha a TAG do material.");
        }
        if (!isset($porTag[$tag])) {
            $matCad = q('SELECT codigo, material, tipo_material, local, etapa, servico, obs, saldo_inicial FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch();
            if ($matCad && (material_eh_fixador($matCad) || obra_preserva_identidade_ifc())) {
                estoque_incluir_cadastro($matCad);
                $dados = estoque_planilha_ler();
                $porTag = [];
                foreach ($dados['consumo_fisico']['itens'] as $i => $it0) {
                    $porTag[estoque_tag($it0['tag'])] = $i;
                }
            }
        }
        if (!isset($porTag[$tag])) {
            throw new ErroValidacao("Item $n: TAG $tag não existe no consumo. Escolha uma da lista.");
        }
        if (!in_array($empresa, estoque_empresas_consumo(), true)) {
            throw new ErroValidacao("Item $n: escolha uma empresa cadastrada nesta obra.");
        }
        $chave = "$tag|$empresa";
        $lancamentos[$chave] = ($lancamentos[$chave] ?? 0) + qtd_positiva($it, $n);
    }
    $semanaNova = !in_array($semana, $dados['consumo_fisico']['semanas'], true);
    $iniP = trim((string)($corpo['periodo_ini'] ?? $corpo['data_semana'] ?? ''));
    if ($semanaNova && $iniP === '') {
        throw new ErroValidacao('Informe o período do consumo (data inicial e final) da semana.');
    }
    $periodo = $iniP !== '' ? semana_consumo_periodo($iniP, $corpo['periodo_fim'] ?? '') : null;
    if ($semanaNova) {
        $dados['consumo_fisico']['semanas'][] = $semana;
    }
    if ($periodo) {
        semana_consumo_gravar_periodo($dados, $semana, $periodo);
    }
    foreach ($lancamentos as $chave => $qtd) {
        list($tag, $empresa) = explode('|', $chave);
        $item = &$dados['consumo_fisico']['itens'][$porTag[$tag]];
        if (!isset($item['consumo_semanas'][$semana])) {
            $item['consumo_semanas'][$semana] = ['EJ' => 0, 'CMM' => 0, 'GLOBO AÇOS' => 0, 'total' => 0];
        }
        $e = &$item['consumo_semanas'][$semana];
        $e[$empresa] = ($e[$empresa] ?? 0) + $qtd;
        $e['total'] = estoque_total_semana($e);
        unset($e);
        $item['total_consumo'] = array_sum(array_column($item['consumo_semanas'], 'total'));
        $consumo = $item['total_consumo'];
        unset($item);
        $i = estoque_material($dados, $tag);
        if ($i !== null) {
            $dados['materiais'][$i]['consumido'] = $consumo;
            $dados['materiais'][$i]['estoque_pos_baixa'] = ($dados['materiais'][$i]['chegou'] ?? 0) - $consumo;
        }
    }
    estoque_planilha_gravar($dados);
    return ['celulas' => count($lancamentos), 'salvos' => count($lancamentos)];
}

// Edição direta de uma célula do Consumo físico (TAG x semana x empresa): grava o valor informado no lugar do anterior.
// Quantidade vazia ou zero limpa a célula. Recalcula o total da semana, o total do item e o consumido do material.
function acao_estoque_consumo_celula(array $corpo)
{
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    $tag = estoque_tag($corpo['tag'] ?? '');
    $semana = trim((string)($corpo['semana'] ?? ''));
    $empresa = mb_strtoupper(trim((string)($corpo['empresa'] ?? '')));
    if ($tag === '' || $semana === '') {
        throw new ErroValidacao('Informe a TAG e a semana.');
    }
    if (!in_array($empresa, estoque_empresas_consumo(), true)) {
        throw new ErroValidacao('Escolha uma empresa cadastrada nesta obra.');
    }
    $q = ($corpo['quantidade'] ?? null) === null || $corpo['quantidade'] === '' ? 0 : numero($corpo['quantidade']);
    if ($q === null || $q < 0) {
        throw new ErroValidacao('Quantidade inválida: use um número maior ou igual a zero.');
    }
    if (!in_array($semana, $dados['consumo_fisico']['semanas'] ?? [], true)) {
        throw new ErroValidacao("Semana '$semana' não existe no consumo. Use + Registrar consumo para criar uma semana nova.");
    }
    $idx = null;
    foreach ($dados['consumo_fisico']['itens'] as $i => $it) {
        if (estoque_tag($it['tag'] ?? '') === $tag) {
            $idx = $i;
            break;
        }
    }
    if ($idx === null) {
        $matCad = q('SELECT codigo, material, tipo_material, local, etapa, servico, obs, saldo_inicial FROM materiais WHERE codigo = ? LIMIT 1', [$tag])->fetch();
        if ($matCad && (material_eh_fixador($matCad) || obra_preserva_identidade_ifc())) {
            estoque_incluir_cadastro($matCad);
            $dados = estoque_planilha_ler();
            foreach ($dados['consumo_fisico']['itens'] as $i => $it) {
                if (estoque_tag($it['tag'] ?? '') === $tag) {
                    $idx = $i;
                    break;
                }
            }
        }
    }
    if ($idx === null) {
        throw new ErroValidacao("TAG $tag não existe no consumo.");
    }
    $item = &$dados['consumo_fisico']['itens'][$idx];
    if (!isset($item['consumo_semanas']) || !is_array($item['consumo_semanas'])) {
        $item['consumo_semanas'] = [];
    }
    $e = $item['consumo_semanas'][$semana] ?? ['EJ' => 0, 'CMM' => 0, 'GLOBO AÇOS' => 0, 'total' => 0];
    $e[$empresa] = $q;
    $e['total'] = estoque_total_semana($e);
    if ($e['total'] > 0) {
        $item['consumo_semanas'][$semana] = $e;
    } else {
        unset($item['consumo_semanas'][$semana]);
    }
    $item['total_consumo'] = array_sum(array_column($item['consumo_semanas'], 'total'));
    $consumo = $item['total_consumo'];
    unset($item);
    $i = estoque_material($dados, $tag);
    if ($i !== null) {
        $dados['materiais'][$i]['consumido'] = $consumo;
        $dados['materiais'][$i]['estoque_pos_baixa'] = ($dados['materiais'][$i]['chegou'] ?? 0) - $consumo;
    }
    estoque_planilha_gravar($dados);
    return ['celulas' => 1, 'salvos' => 1, 'total_consumo' => $consumo];
}

// Edição de uma COLUNA (semana) do Consumo físico: renomeia a semana, ajusta os valores EJ/CMM de vários itens de uma vez ou exclui a semana.
// corpo: semana (atual), novo_nome (opcional), valores: [{tag, EJ, CMM}] (vazio/zero limpa), excluir: true.
function acao_estoque_consumo_semana(array $corpo)
{
    $dados = estoque_planilha_ler();
    if ($dados === null) {
        throw new ErroValidacao('Estoque da planilha não importado.');
    }
    $semana = trim((string)($corpo['semana'] ?? ''));
    $semanas = $dados['consumo_fisico']['semanas'] ?? [];
    $pos = array_search($semana, $semanas, true);
    if ($semana === '' || $pos === false) {
        throw new ErroValidacao("Semana '$semana' não existe no consumo.");
    }
    $excluir = !empty($corpo['excluir']);
    $novo = trim((string)($corpo['novo_nome'] ?? ''));
    if (!$excluir && $novo !== '' && $novo !== $semana) {
        if (in_array($novo, $semanas, true)) {
            throw new ErroValidacao("Já existe uma semana chamada '$novo'.");
        }
        if (mb_strlen($novo) > 80) {
            throw new ErroValidacao('Nome da semana muito longo (máximo 80 caracteres).');
        }
    } else {
        $novo = $semana;
    }
    $valores = [];
    foreach ((array)($corpo['valores'] ?? []) as $v) {
        $tag = estoque_tag($v['tag'] ?? '');
        if ($tag === '') {
            continue;
        }
        foreach (estoque_empresas_consumo() as $emp) {
            if (!array_key_exists($emp, $v)) {
                continue;
            }
            $q = $v[$emp] === null || $v[$emp] === '' ? 0 : numero($v[$emp]);
            if ($q === null || $q < 0) {
                throw new ErroValidacao("Quantidade inválida em $tag ($emp): use um número maior ou igual a zero.");
            }
            $valores[$tag][$emp] = $q;
        }
    }
    foreach ($dados['consumo_fisico']['itens'] as $i => $it) {
        $tag = estoque_tag($it['tag'] ?? '');
        $cs = isset($it['consumo_semanas']) && is_array($it['consumo_semanas']) ? $it['consumo_semanas'] : [];
        $novoCs = [];
        foreach ($cs as $nome => $e) {   // reconstrói mantendo a ordem das semanas
            if ($nome === $semana) {
                if ($excluir) {
                    continue;
                }
                $nome = $novo;
            }
            $novoCs[$nome] = $e;
        }
        if (!$excluir && isset($valores[$tag])) {
            $e = $novoCs[$novo] ?? ['EJ' => 0, 'CMM' => 0, 'GLOBO AÇOS' => 0, 'total' => 0];
            foreach ($valores[$tag] as $emp => $q) {
                $e[$emp] = $q;
            }
            $e['total'] = estoque_total_semana($e);
            if ($e['total'] > 0) {
                $novoCs[$novo] = $e;
            } else {
                unset($novoCs[$novo]);
            }
        }
        $dados['consumo_fisico']['itens'][$i]['consumo_semanas'] = $novoCs ?: new stdClass();
        $total = array_sum(array_column($novoCs, 'total'));
        $dados['consumo_fisico']['itens'][$i]['total_consumo'] = $total;
        $m = estoque_material($dados, $tag);
        if ($m !== null) {
            $dados['materiais'][$m]['consumido'] = $total;
            $dados['materiais'][$m]['estoque_pos_baixa'] = ($dados['materiais'][$m]['chegou'] ?? 0) - $total;
        }
    }
    if ($excluir) {
        array_splice($semanas, $pos, 1);
    } else {
        $semanas[$pos] = $novo;
    }
    $dados['consumo_fisico']['semanas'] = array_values($semanas);
    $datas = $dados['consumo_fisico']['semanas_datas'] ?? [];
    $datas = is_array($datas) ? $datas : [];
    $pers = $dados['consumo_fisico']['semanas_periodos'] ?? [];
    $pers = is_array($pers) ? $pers : [];
    if ($excluir) {
        unset($datas[$semana], $pers[$semana]);
    } else {
        if ($novo !== $semana) {
            if (isset($datas[$semana])) {
                $datas[$novo] = $datas[$semana];
                unset($datas[$semana]);
            }
            if (isset($pers[$semana])) {
                $pers[$novo] = $pers[$semana];
                unset($pers[$semana]);
            }
        }
        $temP = array_key_exists('periodo_ini', $corpo);
        if ($temP || array_key_exists('data_semana', $corpo)) {
            $ini = trim((string)($temP ? $corpo['periodo_ini'] : $corpo['data_semana']));
            if ($ini === '') {
                unset($datas[$novo], $pers[$novo]);
            } else {
                $per = semana_consumo_periodo($ini, $temP ? ($corpo['periodo_fim'] ?? '') : ($pers[$novo]['fim'] ?? ''));
                $datas[$novo] = $per['ini'];
                $pers[$novo] = $per;
            }
        }
    }
    $dados['consumo_fisico']['semanas_datas'] = $datas;
    $dados['consumo_fisico']['semanas_periodos'] = $pers;
    estoque_planilha_gravar($dados);
    return ['semana' => $excluir ? null : $novo, 'excluida' => $excluir, 'itens_ajustados' => count($valores)];
}

// ------------------------------------------------- apontamento de montagem (joists e vigas)

// Retorna 'GALPÃO F2' para eixos 01-10 (Fase 2) e 'GALPÃO F1' para eixos 11-20 (Fase 1).
function frente_galpao($eixo) {
    return (int)$eixo < 11 ? 'GALPÃO F2' : 'GALPÃO F1';
}

// Soma `delta` na célula (empresa, serviço, dia) do controle de produção, que é de onde o BM,
// o cronograma e os dashboards leem a produção.
// $frente: quando informada, filtra o servicos pela frente correta (fase 1 vs fase 2).
// Atividade do catálogo desta empresa que corresponde ao serviço apontado: a própria (campo "controle" = serviço) ou a mesma
// atividade (mesmo número do código) que em outra empresa está ligada a esse serviço. false = telhas (o BM já recebe o m²).
function soma_producao_atividade_bm($empresa, $servico)
{
    $c = q('SELECT codigo FROM bm_atividades WHERE empresa = ? AND UPPER(controle) = UPPER(?) ORDER BY codigo', [$empresa, $servico])->fetchColumn();
    if ($c) return $c;
    $ns = norm_sem_acento($servico);
    // fechamento lateral (estrutura): a medição já é lançada nas atividades do item "Fechamento Lateral" (fechamento_bm_lancar)
    if (strpos($ns, 'FECH') !== false && strpos($ns, 'ESTRUTURA') !== false && fechamento_bm_atividades($empresa)['vao']) return false;
    $sufs = [];
    foreach (q('SELECT codigo FROM bm_atividades WHERE UPPER(controle) = UPPER(?)', [$servico])->fetchAll(PDO::FETCH_COLUMN) as $o) $sufs[bm_copia_sufixo($o)] = 1;
    if (preg_match('/TELHA|PERFILA|^FECHAMENTO$/iu', (string)$servico)) {
        foreach (['3.2.1-01', '3.2.1-02', '3.2.2-01'] as $t) {
            if (q('SELECT 1 FROM bm_atividades WHERE empresa = ? AND codigo LIKE ?', [$empresa, '%-' . $t])->fetchColumn()) return false;
        }
    }
    $todas = q('SELECT codigo, item_desc, atividade FROM bm_atividades WHERE empresa = ? ORDER BY codigo', [$empresa])->fetchAll();
    foreach ($todas as $m) {
        if (isset($sufs[bm_copia_sufixo($m['codigo'])])) return $m['codigo'];
    }
    // pelo nome: a palavra principal do serviço (JOIST, VIGA, TERÇA…) e, se houver, a frente antes do "–" (MARQUISE…)
    $partes = preg_split('/\s*[–-]\s+/u', $ns);
    $frente = count($partes) > 1 ? substr(preg_replace('/[^A-Z]/', '', explode(' ', $partes[0])[0]), 0, 4) : '';
    $pal = array_values(array_filter(preg_split('/[^A-Z]+/', end($partes)), function ($w) { return strlen($w) >= 4 && !in_array(substr($w, 0, 4), ['ICAM', 'MONT', 'INST', 'PREM'], true); }));
    if (!$pal) return null;
    $chave = substr(end($pal), 0, 4);
    // primeiro pelo nome da ATIVIDADE (sem a descrição do item, que cita várias peças); pré-montagem só para serviço de pré-montagem
    $pre = strpos($ns, 'PRE') !== false;
    foreach ($todas as $m) {
        $t = norm_sem_acento((string)($m['atividade'] ?? ''));
        if (strpos($t, $chave) === false || (!$pre && preg_match('/\bPRE/', $t))) continue;
        $td = norm_sem_acento(($m['item_desc'] ?? '') . ' ' . $t);
        if ($frente !== '' ? strpos($td, $frente) === false : preg_match('/MARQUISE|ECLUSA|PORTARIA|REFEIT|VESTI|PASSARELA|VIVENCIA/', $td)) continue;
        return $m['codigo'];
    }
    foreach ($todas as $m) {
        $t = norm_sem_acento(($m['item_desc'] ?? '') . ' ' . ($m['atividade'] ?? ''));
        if (strpos($t, $chave) === false) continue;
        if ($frente !== '' ? strpos($t, $frente) === false : preg_match('/MARQUISE|ECLUSA|PORTARIA|REFEIT|VESTI|PASSARELA|VIVENCIA/', $t)) continue;
        return $m['codigo'];
    }
    return null;
}

function soma_producao($empresaNome, $servico, $data, $delta, array $usuario, $frente = null)
{
    $emp = q('SELECT * FROM empresas WHERE nome = ?', [$empresaNome])->fetch();
    if (!$emp) {
        throw new ErroValidacao("Empresa $empresaNome não existe no controle de produção.");
    }
    if (!empty($usuario['empresa']) && $usuario['empresa'] !== $emp['nome']) {
        throw new ErroValidacao('Seu usuário só pode apontar montagem da empresa ' . $usuario['empresa'] . '.');
    }
    // Lançamento é TOTAL (galpão inteiro): a fase (F1/F2) fica só no apontamento, para rastreio. A produção vai sempre
    // para a coluna principal do serviço (a que não é "GALPÃO F2").
    $linhas = q('SELECT col, frente FROM servicos WHERE empresa_id = ? AND nome = ? ORDER BY ordem, id', [$emp['id'], $servico])->fetchAll();
    $col = null;
    $colsF2 = [];
    foreach ($linhas as $l) {
        if (stripos((string)$l['frente'], 'GALPÃO F2') === 0) {
            $colsF2[] = $l['col'];
        } elseif ($col === null) {
            $col = $l['col'];
        }
    }
    if ($col === null && $colsF2) {
        $col = array_shift($colsF2);
    }
    if ($col) {   // o que já tiver caído em coluna "Fase 2" volta para o total
        foreach ($colsF2 as $c2) {
            foreach (q('SELECT data, valor_num FROM producao WHERE empresa_id = ? AND col = ? AND valor_num IS NOT NULL AND valor_txt IS NULL', [$emp['id'], $c2])->fetchAll() as $r) {
                $ja = (float)q('SELECT valor_num FROM producao WHERE empresa_id = ? AND data = ? AND col = ?', [$emp['id'], $r['data'], $col])->fetchColumn();
                q('DELETE FROM producao WHERE empresa_id = ? AND data = ? AND col IN (?, ?)', [$emp['id'], $r['data'], $col, $c2]);
                q('INSERT INTO producao (empresa_id, data, col, valor_num) VALUES (?, ?, ?, ?)', [$emp['id'], $r['data'], $col, $ja + (float)$r['valor_num']]);
            }
        }
    }
    if (!$col && stripos((string)$servico, 'PERFILAGEM') === 0) {   // o banco guarda "PERFILAÇÃO"; a tela mostra "PERFILAGEM DE TELHAS" (modelo.php)
        $col = q("SELECT col FROM servicos WHERE empresa_id = ? AND nome LIKE 'PERFILA%'", [$emp['id']])->fetchColumn();
    }
    if (!$col) {
        // Sem coluna no controle, mas com a atividade no catálogo do BM (cadastrada ou copiada de outra empresa):
        // o apontamento vai para os apontamentos do BM dessa atividade.
        $atvBm = soma_producao_atividade_bm($emp['nome'], $servico);
        if ($atvBm === false) {
            return ['empresa' => $emp['nome'], 'servico' => $servico, 'col' => null, 'data' => $data, 'delta' => $delta, 'anterior' => 0, 'total' => 0];   // telhas: o m² já é lançado no BM (bm_telhas_ajustar)
        }
        if ($atvBm) {
            $ex = q('SELECT id, quantidade FROM bm_apontamentos WHERE empresa = ? AND codigo = ? AND data = ?', [$emp['nome'], $atvBm, $data])->fetch();
            $anterior = (float)($ex['quantidade'] ?? 0);
            $novo = round(max(0, $anterior + $delta), 4);
            if ($ex) {
                if ($novo > 0) q('UPDATE bm_apontamentos SET quantidade = ? WHERE id = ?', [$novo, $ex['id']]);
                else q('DELETE FROM bm_apontamentos WHERE id = ?', [$ex['id']]);
            } elseif ($novo > 0) {
                q('INSERT INTO bm_apontamentos (data, empresa, codigo, quantidade, obs) VALUES (?, ?, ?, ?, ?)', [$data, $emp['nome'], $atvBm, $novo, 'apontar montagem: ' . $servico]);
            }
            return ['empresa' => $emp['nome'], 'servico' => $servico . ' (BM ' . $atvBm . ')', 'col' => null, 'codigo' => $atvBm, 'data' => $data,
                'delta' => $delta, 'anterior' => $anterior, 'total' => $novo];
        }
        throw new ErroValidacao("{$emp['nome']} não tem o serviço $servico no controle de produção nem a atividade no catálogo do BM.");
    }
    $atual = q('SELECT valor_num, valor_txt FROM producao WHERE empresa_id = ? AND data = ? AND col = ?',
        [$emp['id'], $data, $col])->fetch();
    if ($atual && $atual['valor_txt'] !== null) {
        throw new ErroValidacao("A célula de $servico de {$emp['nome']} em $data contém texto. Corrija em Lançamentos.");
    }
    $anterior = (float)($atual['valor_num'] ?? 0);
    $novo = max(0, $anterior + $delta);
    q('DELETE FROM producao WHERE empresa_id = ? AND data = ? AND col = ?', [$emp['id'], $data, $col]);
    if ($novo > 0) {
        q('INSERT INTO producao (empresa_id, data, col, valor_num) VALUES (?, ?, ?, ?)', [$emp['id'], $data, $col, $novo]);
    }
    // devolve o lançamento para a tela poder mostrar onde foi parar
    return ['empresa' => $emp['nome'], 'servico' => $servico, 'col' => $col, 'data' => $data,
            'delta' => $delta, 'anterior' => $anterior, 'total' => $novo];
}

// Frentes montadas fora do plano das joists (fechamento lateral, marquise, contraventamento),
// com os trechos vindos do mapa extraído do IFC.
function tipos_frente()
{
    return ['FECHAMENTO' => 'fechamento', 'MARQUISE' => 'marquise', 'CONTRAVENTAMENTO' => 'contraventamento', 'TELHA' => 'telha', 'PERFILAGEM' => 'perfilagem', 'TELHAFECH' => 'telha_fechamento'];
}

// Telhas da cobertura (Globo Aços): cada telha corre do eixo A ao H (177,32 m) e ocupa 0,485 m entre eixos ao longo do comprimento do galpão
// (eixo 01 ao 20). Uma "célula" do mapa = uma telha, numerada de 0001 em diante a partir do eixo 01; apontar = +1 em "Instalação de telhas".
function frente_telhas(array $malha, $kind = 'telha')
{
    $comp = (int)($malha['comprimento_mm'] ?? 0) ?: 427500;
    $larg = 485;
    $n = (int)ceil($comp / $larg);
    $perfil = $kind === 'perfilagem';
    $cel = [];
    for ($i = 1; $i <= $n; $i++) {
        $cel[] = ['trecho' => sprintf('%04d', $i), 'pecas' => [$perfil ? 'PERFILAGEM' : 'TELHA' => 1], 'total' => 1];
    }
    return ['titulo' => $perfil ? 'Perfilagem de telhas — Globo Aços' : 'Instalação de telhas — Globo Aços',
        'servico' => $perfil ? 'PERFILAGEM DE TELHAS' : 'Instalação de telhas', 'empresa' => 'GLOBO AÇOS',
        'telha' => ['comprimento_m' => 177.32, 'largura_mm' => $larg, 'n' => $n, 'comprimento_galpao_mm' => $comp, 'm2_por_telha' => round(177.32 * $larg / 1000, 4),
            'codigo_bm' => $perfil ? 'GLO-3.2.1-01' : 'GLO-3.2.1-02', 'fase1_ini_mm' => (int)(($malha['eixos_mm'] ?? [])['11'] ?? 225000)],
        'partes' => [['id' => 'GLOBO', 'nome' => ($perfil ? 'Perfilagem' : 'Telhas') . ' do galpão (eixo A ao H)', 'celulas' => $cel, 'total' => $n]],
        'total' => $n, 'familias' => [$perfil ? 'PERFILAGEM' : 'TELHA']];
}

// Telhas do fechamento lateral (Globo Aços): as MESMAS telhas do IFC (família TELHA FECHAMENTO) do mapa do fechamento, por lado (A, H) e oitão (01, 20).
// Cada célula é o trecho (vão entre eixos ou faixa do oitão) com as telhas dele; apontar uma célula lança todas as telhas do trecho, em m²:
// m² por telha = quantidade da atividade "Instalação das telhas" do catálogo do BM (GLO-3.2.2-01) ÷ telhas do IFC (o projeto inteiro = 100% do contrato).
// Paginação de telha do projeto (prancha OF.198-PG-02): grupos "N telhas de L mm" em cada parede. Vem do banco da obra (sistema.paginacao_telhas)
// ou, na obra 198 (dados_legados), do arquivo inc/paginacao_telhas.json.
function paginacao_telhas_ler()
{
    $salvo = json_decode((string)sistema_ler('paginacao_telhas', 'null'), true);
    if (is_array($salvo) && !empty($salvo['paredes'])) {
        return $salvo;
    }
    if (sistema_ler('dados_legados', '0') === '1') {
        $p = __DIR__ . '/inc/paginacao_telhas.json';
        if (is_file($p)) {
            $l = json_decode(file_get_contents($p), true);
            return is_array($l) && !empty($l['paredes']) ? $l : null;
        }
    }
    return null;
}

// Telhas de uma fiada pela paginação: lista [comprimento_mm, centro_mm]; o passo é o comprimento da parede ÷ nº de telhas da fiada.
function paginacao_fiada(array $grupos, $compMm)
{
    $ls = [];
    foreach ($grupos as $g) {
        for ($i = 0; $i < (int)$g[0]; $i++) {
            $ls[] = (int)$g[1];
        }
    }
    $passo = $ls ? $compMm / count($ls) : 0;
    $out = [];
    foreach ($ls as $i => $l) {
        $out[] = ['l' => $l, 'x' => ($i + .5) * $passo];
    }
    return $out;
}

function frente_telhas_fechamento(array $fech)
{
    $familia = 'TELHA FECHAMENTO';   // (constante global não serve: api.php roda as rotas antes de chegar nesta linha)
    $pag = paginacao_telhas_ler();
    if (!$pag) {   // obra que não é a legada mas tem o mesmo fechamento (lados A e H, oitões 01 e 20, contagem do IFC a ±2 telhas da prancha): usa a prancha do arquivo
        $arq = __DIR__ . '/inc/paginacao_telhas.json';
        $l = is_file($arq) ? json_decode(file_get_contents($arq), true) : null;
        if (is_array($l) && !empty($l['paredes'])) {
            $ok = true;
            foreach ($l['paredes'] as $id => $pw) {
                $esperado = isset($pw['grupos']) ? array_sum(array_column($pw['grupos'], 0)) : array_sum(array_column($pw['inferior'], 0)) + array_sum(array_column($pw['superior'], 0));
                $ifc = null;
                foreach (($fech['partes'] ?? []) as $p) {
                    if ($p['id'] === $id) {
                        $ifc = 0;
                        foreach (($p['celulas'] ?? []) as $c) { $ifc += (int)(($c['pecas'] ?? [])['TELHA FECHAMENTO'] ?? 0); }
                    }
                }
                if ($ifc === null || abs($ifc - $esperado) > 2) { $ok = false; }
            }
            $pag = $ok ? $l : null;
        }
    }
    $partes = [];
    $total = 0;
    foreach (($fech['partes'] ?? []) as $p) {
        $cel = [];
        $soma = 0;
        $pw = $pag['paredes'][$p['id']] ?? null;
        $trechos = array_column($p['celulas'] ?? [], 'trecho');
        if ($pw && $trechos) {   // projeto: cada telha com o comprimento e a posição da prancha de paginação; o trecho é o vão (lados) ou a faixa AB…GH (oitões) onde ela cai
            $comp = (float)$pw['comprimento_mm'];
            if (isset($pw['grupos'])) {   // lados: uma fiada
                $col = paginacao_fiada($pw['grupos'], $comp);
            } else {   // oitões: duas peças independentes por coluna, conforme a paginação OF.198-PG-02.
                $inf = paginacao_fiada($pw['inferior'], $comp);
                $sup = paginacao_fiada($pw['superior'], $comp);
                $col = [];
                foreach ($inf as $i => $t) {
                    $col[] = $t + ['inferior_l' => $t['l'], 'superior_l' => (int)(($sup[$i] ?? ['l' => 0])['l'])];
                }
            }
            $nT = count($trechos);
            $porTrecho = [];
            foreach ($col as $t) {
                $k = min($nT - 1, (int)floor($t['x'] / ($comp / $nT)));
                $porTrecho[$k][] = $t;
            }
            ksort($porTrecho);
            foreach ($porTrecho as $k => $ts) {
                $de = count($ts);
                foreach ($ts as $i => $t) {
                    $c = ['trecho' => $trechos[$k] . '/' . sprintf('%02d', $i + 1), 'vao' => $trechos[$k], 'n' => $i + 1, 'de' => $de, 'pecas' => [$familia => 1], 'total' => 1,
                        'l' => $t['l'], 'x' => (int)round($t['x'])];
                    if (isset($t['inferior_l'])) {
                        // O id anterior representava a coluna inteira: pai bloqueia re-apontamento sem alterar o histórico.
                        $pai = $c['trecho'];
                        foreach (['I' => $t['inferior_l'], 'S' => $t['superior_l']] as $fiada => $comprimento) {
                            if ($comprimento <= 0) { continue; }
                            $peca = $c;
                            $peca['trecho'] = $pai . '/' . $fiada;
                            $peca['pai'] = $pai;
                            $peca['coluna'] = $pai;
                            $peca['fiada'] = $fiada;
                            $peca['l'] = $comprimento;
                            $peca['base_l'] = $fiada === 'S' ? $t['inferior_l'] : 0;
                            $cel[] = $peca;
                            $soma++;
                        }
                    } else {
                        $cel[] = $c;
                        $soma++;
                    }
                }
            }
        } else {
            foreach (($p['celulas'] ?? []) as $c) {
                $n = (int)(($c['pecas'] ?? [])[$familia] ?? 0);
                for ($i = 1; $i <= $n; $i++) {   // sem projeto: o IFC dá a contagem por trecho; a posição dentro do trecho é a ordem
                    $cel[] = ['trecho' => $c['trecho'] . '/' . sprintf('%02d', $i), 'vao' => $c['trecho'], 'n' => $i, 'de' => $n, 'pecas' => [$familia => 1], 'total' => 1];
                    $soma++;
                }
            }
        }
        if ($cel) {
            $partes[] = ['id' => $p['id'], 'nome' => $p['nome'], 'celulas' => $cel, 'total' => $soma] + ($pw ? ['comprimento_mm' => (int)$pw['comprimento_mm']] : []);
            $total += $soma;
        }
    }
    if (!$partes) {
        return null;
    }
    $cod = 'GLO-3.2.2-01';
    $qtd = (float)q('SELECT qtd FROM bm_atividades WHERE codigo = ? AND qtd > 0 ORDER BY id LIMIT 1', [$cod])->fetchColumn() ?: 12082.65;
    // m² de cada telha = 1,00 m de largura × altura de projeto (comprimento da prancha de paginação), lados e oitões (pedido do usuário em 2026-12-31);
    // sem comprimento, vale a média das que têm; sem projeto nenhum, contrato ÷ telhas do IFC
    $somaL = 0;
    $nL = 0;
    foreach ($partes as $pt) {
        foreach ($pt['celulas'] as $c) {
            if (!empty($c['l'])) {
                $somaL += $c['l'];
                $nL++;
            }
        }
    }
    $media = $nL ? $somaL / $nL : 0;
    $somaM2 = 0;
    foreach ($partes as &$pt) {
        foreach ($pt['celulas'] as &$c) {
            $l = !empty($c['l']) ? $c['l'] : $media;
            $c['m2'] = $l > 0 ? round(TELHAFECH_LARGURA_M * $l / 1000, 4) : round($qtd / $total, 4);
            $somaM2 += $c['m2'];
        }
        unset($c);
    }
    unset($pt);
    return ['titulo' => 'Telhas do fechamento lateral — Globo Aços', 'servico' => 'FECHAMENTO', 'empresa' => 'GLOBO AÇOS',
        'telha' => ['n' => $total, 'm2_total_contrato' => $qtd, 'm2_total_projeto' => round($somaM2, 2), 'largura_m' => TELHAFECH_LARGURA_M, 'm2_por_telha' => round($somaM2 / $total, 4), 'm2_legado' => round($qtd / 1574, 4), 'codigo_bm' => $cod, 'projeto' => $pag ? ($pag['projeto'] ?? 'paginação de telha') : null],
        'partes' => $partes, 'total' => $total, 'familias' => [$familia]];
}

// Correção única: telhas do fechamento lateral já apontadas passam ao m² de 1,00 m × altura de projeto (antes: contrato × comprimento ÷ soma).
function telhafech_corrigir_m2()
{
    if (sistema_ler('telhafech_m2_v2', '') !== '') return;
    $fr = (frentes_montagem()['frentes'] ?? [])['telha_fechamento'] ?? null;
    if (!$fr || empty($fr['telha']['largura_m'])) { sistema_gravar('telhafech_m2_v2', 'sem mapa'); return; }
    $porParte = [];
    foreach ($fr['partes'] as $pt) { $porParte[$pt['id']] = $pt['celulas']; }
    $usuario = ['nome' => 'Sistema (área das telhas)', 'login' => 'sistema', 'perfil' => 'admin', 'id' => 0, 'empresa' => ''];
    $pdo = bd();
    $pdo->beginTransaction();
    try {
        $n = 0; $grade = []; $bm = [];
        foreach (q("SELECT * FROM apontamentos WHERE tipo = 'TELHAFECH'")->fetchAll() as $r) {
            $rua = (string)$r['rua'];
            $novo = 0; $achou = false;
            foreach ($porParte[$r['faixa']] ?? [] as $c) {   // a telha, o vão inteiro (apontamento antigo) ou a coluna do oitão antes da divisão inferior/superior
                if ($c['trecho'] === $rua || ($c['vao'] ?? null) === $rua || ($c['pai'] ?? null) === $rua) { $novo += (float)$c['m2']; $achou = true; }
            }
            if (!$achou) continue;
            $novo = round($novo, 4);
            $antigo = telhafech_m2_linha($r);
            q('UPDATE apontamentos SET viga_id = ? WHERE id = ?', ['m2:' . $novo, (int)$r['id']]);
            $n++;
            if (mb_strtoupper((string)$r['lanca_producao']) === 'SIM' && abs($novo - $antigo) > 1e-6) {
                $servico = $r['letra'] ?: ($fr['servico'] ?? 'FECHAMENTO');
                $k = $r['empresa'] . '|' . $servico . '|' . $r['data'];
                $grade[$k] = ($grade[$k] ?? 0) + ($novo - $antigo);
                $kb = $r['empresa'] . '|' . $r['data'];
                $bm[$kb] = ($bm[$kb] ?? 0) + ($novo - $antigo);
            }
        }
        foreach ($grade as $k => $v) {
            list($emp, $serv, $dia) = explode('|', $k, 3);
            soma_producao($emp, $serv, $dia, round($v, 4), $usuario, null);
        }
        foreach ($bm as $k => $v) {
            list($emp, $dia) = explode('|', $k, 2);
            bm_telhas_ajustar($emp, $dia, round($v, 4), 'TELHAFECH');
        }
        $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i');
        sistema_gravar('telhafech_m2_v2', $agora . ' · ' . $n . ' apontamento(s) recalculados');
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

// m² de uma linha de apontamento de telha do fechamento lateral: o valor gravado na hora (viga_id = "m2:9,9000") ou, nas linhas antigas, telhas × m² por telha da época.
function telhafech_m2_linha(array $r)
{
    $v = (string)($r['viga_id'] ?? '');
    if (strncmp($v, 'm2:', 3) === 0) {
        return (float)substr($v, 3);
    }
    $t = ((frentes_montagem()['frentes'] ?? [])['telha_fechamento']['telha'] ?? []);
    return (float)($r['qtd'] ?? 1) * ((float)($t['m2_legado'] ?? 0) ?: telha_cfg('TELHAFECH')['m2']);
}

// Complemento da planta OF.198-MET-DM-001 R01. Os pontos representam as marcas na planta,
// em milímetros na malha da G200. Os kits CTH01–05 conservam as chaves do histórico.
function frente_contraventamento_g200(array $d)
{
    $el = $d['frentes']['contraventamento']['elevacao'] ?? null;
    if (empty($el['paineis'])) {
        return $d;
    }
    $fonte = (string)($d['fonte'] ?? '');
    if (stripos($fonte, 'LSF-MET-EX-200-200') === false && !preg_match('/\\bG\\s*[- ]?200\\b/i', obra_info()['nome'])) {
        return $d;
    }
    $pecas = json_decode(<<<'PLANTA'
[
["TP01","01-02","A","1",14225,3705],
["TP05","01-02","A","1",3221,6080],
["TP07","01-02","H","1",2617,171106],
["TP03","01-02","H","1",12985,172829],
["CTH06","02-03","EXT-A","1",25744,-4312],
["CTH06","02-03","EXT-A","2",25209,-2358],
["TP02","02-03","A","1",27824,4728],
["TP01","02-03","A","1",38991,5669],
["TP04","02-03","H","1",27481,170559],
["TP03","02-03","H","1",38648,170618],
["CTH06","02-03","EXT-H","1",25661,178472],
["CTH06","02-03","EXT-H","2",25187,180630],
["TP01","03-04","A","1",61407,5468],
["TP03","03-04","H","1",61284,170450],
["TP04","03-04","H","1",49995,170625],
["CTH06","04-05","EXT-A","1",71269,-4033],
["CTH06","04-05","EXT-A","2",70286,-2240],
["TP02","04-05","A","1",72204,5423],
["TP01","04-05","A","1",84173,5802],
["TP04","04-05","H","1",72560,170763],
["TP03","04-05","H","1",82649,171422],
["CTH06","04-05","EXT-H","1",70485,178366],
["CTH06","04-05","EXT-H","2",70087,180714],
["CTH06","05-06","EXT-A","1",93939,-3905],
["CTH06","05-06","EXT-A","2",92461,-2082],
["TP02","05-06","A","1",94769,5463],
["TP01","05-06","A","1",106471,5565],
["TP03","05-06","H","1",105193,170983],
["TP04","05-06","H","1",95590,171143],
["CTH06","05-06","EXT-H","1",92640,178164],
["CTH06","05-06","EXT-H","2",92675,180753],
["TP02","06-07","A","1",117259,5519],
["TP01","06-07","A","1",128970,5609],
["TP03","06-07","H","1",128660,170555],
["TP04","06-07","H","1",117619,170671],
["CTH06","07-08","EXT-A","1",138503,-4219],
["CTH06","07-08","EXT-A","2",137929,-2304],
["TP02","07-08","A","1",139886,5275],
["TP01","07-08","A","1",151385,5490],
["TP03","07-08","H","1",152893,170959],
["TP04","07-08","H","1",138587,171104],
["CTH06","07-08","EXT-H","1",137970,178373],
["CTH06","07-08","EXT-H","2",137760,180628],
["TP02","08-09","A","1",163279,6348],
["TP01","08-09","A","1",172995,6607],
["TP03","08-09","H","1",173707,170494],
["TP04","08-09","H","1",162559,170601],
["TP02","09-10","A","1",185796,6391],
["TP01","09-10","A","1",195439,6517],
["TP04","09-10","H","1",185181,170733],
["TP03","09-10","H","1",197132,171958],
["CTH06","10-11","EXT-A","1",206029,-4199],
["CTH06","10-11","EXT-A","2",205317,-2164],
["TP02","10-11","A","1",207283,5515],
["TP01","10-11","A","1",219399,5744],
["TP03","10-11","H","1",220276,170976],
["TP04","10-11","H","1",206281,171330],
["CTH06","10-11","EXT-H","1",205441,178411],
["CTH06","10-11","EXT-H","2",205225,180673],
["TP02","11-12","A","1",230277,4855],
["TP01","11-12","A","1",241295,5469],
["TP04","11-12","H","1",229968,170553],
["TP03","11-12","H","1",242014,171991],
["CTH06","12-13","EXT-A","1",250503,-4488],
["CTH06","12-13","EXT-A","2",249961,-2082],
["TP02","12-13","A","1",252317,5335],
["TP01","12-13","A","1",263962,5580],
["TP03","12-13","H","1",263656,170598],
["TP04","12-13","H","1",252517,170635],
["CTH06","12-13","EXT-H","1",250619,178320],
["CTH06","12-13","EXT-H","2",250331,180609],
["CTH06","13-14","EXT-A","1",272862,-4766],
["CTH06","13-14","EXT-A","2",272538,-2055],
["TP02","13-14","A","1",274926,5196],
["TP01","13-14","A","1",286665,5531],
["TP04","13-14","H","1",273857,171412],
["TP03","13-14","H","1",287138,171437],
["CTH06","13-14","EXT-H","1",272782,178318],
["CTH06","13-14","EXT-H","2",272656,180669],
["CTH06","14-15","EXT-A","1",296051,-4294],
["CTH06","14-15","EXT-A","2",295321,-2187],
["TP02","14-15","A","1",297559,5054],
["TP01","14-15","A","1",308984,5619],
["TP03","14-15","H","1",308699,170520],
["TP04","14-15","H","1",297571,170663],
["CTH06","14-15","EXT-H","1",295547,178236],
["CTH06","14-15","EXT-H","2",295333,180551],
["TP02","15-16","A","1",319903,5148],
["TP01","15-16","A","1",331384,5483],
["TP03","15-16","H","1",331161,170644],
["TP04","15-16","H","1",320145,170716],
["CTH06","16-17","EXT-A","1",340448,-4518],
["CTH06","16-17","EXT-A","2",340038,-2055],
["TP02","16-17","A","1",342241,5411],
["TP01","16-17","A","1",354206,5745],
["TP04","16-17","H","1",341360,171368],
["TP03","16-17","H","1",354629,171529],
["CTH06","16-17","EXT-H","1",340681,178442],
["CTH06","16-17","EXT-H","2",340251,180592],
["TP02","17-18","A","1",365079,4879],
["TP01","17-18","A","1",376350,5389],
["TP03","17-18","H","1",375931,170768],
["TP04","17-18","H","1",365201,170805],
["CTH06","18-19","EXT-A","1",385923,-4181],
["CTH06","18-19","EXT-A","2",385359,-2279],
["TP02","18-19","A","1",387501,5107],
["TP01","18-19","A","1",399019,5535],
["TP03","18-19","H","1",398477,170658],
["TP04","18-19","H","1",387802,170967],
["CTH06","18-19","EXT-H","1",385883,178530],
["CTH06","18-19","EXT-H","2",385305,180522],
["TP02","19-20","A","1",409446,5938],
["TP06","19-20","A","1",423765,6023],
["TP08","19-20","H","1",419033,172898],
["TP04","19-20","H","1",412129,173046]
]
PLANTA
    , true);
    $existentes = [];
    foreach ($el['paineis'] as $p) {
        $existentes[$p['marca'] . '|' . $p['rua'] . '|' . $p['de'] . '-' . $p['ate']] = true;
    }
    foreach ($pecas as list($marca, $rua, $de, $ate, $x, $y)) {
        $chave = "$marca|$rua|$de-$ate";
        if (!isset($existentes[$chave])) {
            $el['paineis'][] = compact('marca', 'rua', 'de', 'ate', 'x', 'y') + ['kits' => 1, 'pecas' => 1];
        }
    }
    $d['frentes']['contraventamento']['elevacao'] = $el;
    return $d;
}

function contraventamento_servico($empresaId)
{
    $nome = q("SELECT nome FROM servicos WHERE empresa_id = ? AND UPPER(nome) = 'CONTRAVENTAMENTO' ORDER BY ordem, id LIMIT 1", [$empresaId])->fetchColumn();
    if ($nome !== false) {
        return $nome;
    }
    require_once __DIR__ . '/inc/empresas_obra.php';
    eo_servico_criar((int)$empresaId, 'CONTRAVENTAMENTO');
    return 'CONTRAVENTAMENTO';
}

// Contraventamento em Lançamentos (catálogo do BM), conforme o contrato (EJ + CMM = 448 un = 204 kits × 2 + 40 CTH06):
// kit em X (CTH01 a CTH05) = 2 un; peça das extremidades CTH06 ("C") = 1 un; tirante TP ("T") = 0 (fica no mapa, não soma).
// A mesma quantidade vai para a coluna CONTRAVENTAMENTO da grade.
function contraventamento_unidades($marca)
{
    $m = mb_strtoupper(trim((string)$marca));
    if (strpos($m, 'TP') === 0) {
        return 0;
    }
    return $m === 'CTH06' ? 1 : 2;
}
// atividade "Contraventamentos de pilares intermediários" (item da cobertura do galpão) da empresa, só a que não vem da grade
function contraventamento_bm_codigo($empresa)
{
    static $cache = [];
    $k = obra_atual_id() . '|' . $empresa;
    if (array_key_exists($k, $cache)) {
        return $cache[$k];
    }
    $achou = null;
    foreach (q('SELECT codigo, atividade, item_desc, controle FROM bm_atividades WHERE empresa = ? ORDER BY codigo', [$empresa])->fetchAll() as $a) {
        if (!empty($a['controle'])) {
            continue;
        }
        $n = norm_sem_acento($a['atividade'] ?? '');
        if (strpos($n, 'CONTRAVENT') !== false && strpos($n, 'PILAR') !== false) {
            $achou = $a['codigo'];
            break;
        }
    }
    return $cache[$k] = $achou;
}
// $mov = ['empresa|data' => unidades] (negativo ao excluir)
function contraventamento_bm_lancar(array $mov)
{
    $out = [];
    foreach ($mov as $k => $u) {
        list($emp, $dia) = explode('|', $k);
        $r = bm_ajustar_codigo($emp, contraventamento_bm_codigo($emp), $dia, $u, 'contraventamentos apontados no mapa de montagem (X = 2 un, CTH06 = 1 un, TP = 0)');
        if ($r) {
            $out[] = $r + ['empresa' => $emp];
        }
    }
    return $out;
}

// Lados A e H: cada vão entre eixos vira dois trechos lançáveis, do pilar do eixo ao pilar intermediário e dele ao próximo eixo
// (ex.: 07-08 → 07-07a e 07a-08). As peças de cada metade são contadas no desenho do IFC (terças e espaçadores dentro do trecho).
function fechamento_dividir_vaos(array $p, array $emm)
{
    $e = $p['elev']; $novas = []; $cel = [];
    foreach ($p['celulas'] as $c) {
        // lados: 07-08 → 07, 07a, 08 · oitões: AB → A, A1, A2, A3, B (todos os pilares entre as duas estações)
        if (preg_match('/^(\d{2})-(\d{2})$/', $c['trecho'], $m)) { $ini = $m[1]; $fim = $m[2]; $sep = '-'; }
        elseif (preg_match('/^([A-Z])([A-Z])$/', $c['trecho'], $m)) { $ini = $m[1]; $fim = $m[2]; $sep = '-'; }
        else { $novas[] = $c; continue; }
        if (!isset($emm[$ini], $emm[$fim])) { $novas[] = $c; continue; }
        $pil = [];
        foreach ($emm as $n => $v) {
            if ($v < $emm[$ini] || $v > $emm[$fim]) continue;
            $temPilar = ($n === $ini || $n === $fim);   // intermediário só conta se há suporte de terça (ST) nele no IFC
            foreach ($e['sup'] as $st) { if (abs($st[0] - $v) < 400) { $temPilar = true; break; } }
            if ($temPilar) $pil[$n] = $v;
        }
        asort($pil); $pil = array_keys($pil);
        if (count($pil) < 3) { $novas[] = $c; continue; }
        $pares = [];
        for ($i = 0; $i < count($pil) - 1; $i++) $pares[] = [(string)$pil[$i], (string)$pil[$i + 1]];
        foreach ($pares as [$a, $b]) {
            $x0 = $emm[$a]; $x1 = $emm[$b];
            $nt = 0; $ne = 0;
            foreach ($e['tercas'] as $t) { $c0 = ($t[0] + $t[1]) / 2; if ($c0 > $x0 && $c0 < $x1) $nt++; }
            foreach ($e['esp'] as $t) { if ($t[0] > $x0 && $t[0] < $x1) $ne++; }
            $tr = "$a-$b";
            $novas[] = ['trecho' => $tr, 'pai' => $c['trecho'], 'pecas' => ['TERÇA FECHAMENTO' => $nt, 'ESPAÇADOR FECHAMENTO' => $ne], 'total' => $nt + $ne];
            $cel[$tr] = [$x0, $x1];
        }
    }
    $p['celulas'] = $novas;
    $p['elev']['cel'] = $cel + $e['cel'];
    $p['elev']['eixos'] = array_values(array_filter($e['eixos'], function ($x) use ($e) {   // linha da malha sem pilar (sem ST) não é desenhada como pilar
        if (!empty($x[2])) return true;
        foreach ($e['sup'] as $st) { if (abs($st[0] - $x[1]) < 400) return true; }
        return false;
    }));
    $p['total'] = array_sum(array_column($novas, 'total'));
    return $p;
}

function frentes_montagem()
{
    $d = null;
    $salvo = json_decode((string)sistema_ler('frentes_montagem', 'null'), true);
    if (is_array($salvo)) {
        $d = $salvo;
    } elseif (sistema_ler('dados_legados', '0') === '1') {
        $p = __DIR__ . '/inc/frentes_montagem.json';
        if (is_file($p)) {
            $lido = json_decode(file_get_contents($p), true);
            $d = is_array($lido) ? $lido : null;
        }
    }
    $d = $d ?? ['frentes' => [], 'malha' => []];
    foreach (['telha', 'perfilagem'] as $k) {   // telhas e perfilagem da Globo são geradas da malha (não vêm do IFC)
        if (empty($d['frentes'][$k])) {
            $d['frentes'][$k] = frente_telhas($d['malha'] ?? [], $k);
        }
    }
    if (empty($d['frentes']['telha_fechamento']) && !empty($d['frentes']['fechamento'])) {   // telhas do fechamento lateral: vêm do mapa do fechamento (IFC)
        $tf = frente_telhas_fechamento($d['frentes']['fechamento']);
        if ($tf) {
            $d['frentes']['telha_fechamento'] = $tf;
        }
    }
    if (!empty($d['frentes']['fechamento'])) {   // regra do sistema: o mapa da estrutura do fechamento lateral NÃO leva telha (a telha é da Globo Aços, apontada em "Telhas de fechamento")
        $d['frentes']['fechamento'] = frente_fechamento_sem_telha($d['frentes']['fechamento']);
        // desenho em elevação lido do IFC do galpão (terças, espaçadores, suportes e pilares): só para a malha desse galpão
        $pe = __DIR__ . '/inc/fechamento_elevacao.json';
        if (is_file($pe) && (int)($d['malha']['comprimento_mm'] ?? 0) === 427500) {
            $el = json_decode(file_get_contents($pe), true) ?: [];
            $emm = $d['malha']['eixos_mm'] ?? [];
            foreach ($d['frentes']['fechamento']['partes'] as &$pp) {
                if (!isset($el[$pp['id']])) continue;
                $pp['elev'] = $el[$pp['id']];
                $pp = fechamento_dividir_vaos($pp, ($pp['elev']['vista'] ?? '') === 'lateral' ? $emm : ($d['malha']['estacoes_mm'] ?? []));
            }
            unset($pp);
        }
    }
    require_once __DIR__ . '/inc/marquise_mapa.php';
    return frente_contraventamento_g200(marquise_mapa_etapas($d));
}

// Estrutura do fechamento lateral = só terças e espaçadores (os suportes de terça baixam junto com as terças, ver regras_baixa.json › estrutura_por_peca).
// A família TELHA FECHAMENTO do IFC sai das células, do total e da lista de famílias: telha é apontada à parte pela Globo Aços (frente telha_fechamento),
// e contá-la aqui lançaria a mesma produção duas vezes. Idempotente.
function frente_fechamento_sem_telha(array $fech)
{
    $familia = 'TELHA FECHAMENTO';
    $total = 0;
    foreach (($fech['partes'] ?? []) as $i => $p) {
        foreach (($p['celulas'] ?? []) as $j => $c) {
            if (isset($c['pecas'][$familia])) {
                $c['total'] = max(0, (int)($c['total'] ?? 0) - (int)$c['pecas'][$familia]);
                unset($c['pecas'][$familia]);
                $fech['partes'][$i]['celulas'][$j] = $c;
            }
            $total += (int)($c['total'] ?? 0);
        }
    }
    if (isset($fech['partes'])) {
        $fech['total'] = $total;
    }
    $fech['familias'] = array_values(array_filter($fech['familias'] ?? [], function ($f) use ($familia) { return $f !== $familia; }));
    return $fech;
}

// Medição (BM) da Globo Aços: a atividade "Instalação de telhas" do catálogo é medida em m² pelos apontamentos do BM (bm_apontamentos, uma linha por
// empresa + atividade + dia). Cada telha apontada no mapa soma m² (comprimento × largura) nessa linha; excluir o apontamento devolve.
function telha_cfg($tipo = 'TELHA')
{
    $k = tipos_frente()[$tipo] ?? 'telha';
    $t = ((frentes_montagem()['frentes'] ?? [])[$k]['telha'] ?? []);
    return ['m2' => (float)($t['m2_por_telha'] ?? 0) ?: round(177.32 * 0.485, 4), 'codigo' => (string)($t['codigo_bm'] ?? ($tipo === 'PERFILAGEM' ? 'GLO-3.2.1-01' : ($tipo === 'TELHAFECH' ? 'GLO-3.2.2-01' : 'GLO-3.2.1-02')))];
}
function bm_telhas_ajustar($empresa, $data, $deltaM2, $tipo = 'TELHA')
{
    $cod = telha_cfg($tipo)['codigo'];
    // Sem parâmetro no ORDER BY: aplicar_escopo_obra() põe "AND obra_id = ?" antes dele e o valor da obra no fim,
    // o que trocava os parâmetros e a atividade nunca era achada (as telhas não chegavam à medição nem a Lançamentos).
    $atvs = q('SELECT codigo, controle FROM bm_atividades WHERE empresa = ? AND (codigo = ? OR codigo LIKE ?)', [$empresa, $cod, '%-' . bm_copia_sufixo($cod)])->fetchAll();
    $atv = false;
    foreach ($atvs as $a) { if ($a['codigo'] === $cod) { $atv = $a; break; } }
    if (!$atv && $atvs) $atv = $atvs[0];
    if ($atv) $cod = $atv['codigo'];   // atividade copiada para outra empresa: mesmo sufixo, prefixo dela
    if (!$atv || !empty($atv['controle']) || abs($deltaM2) < 1e-9) {
        return null;   // a empresa não tem essa atividade no catálogo (ou ela vem da grade): só a produção é lançada
    }
    $ex = q('SELECT id, quantidade FROM bm_apontamentos WHERE empresa = ? AND codigo = ? AND data = ?', [$empresa, $cod, $data])->fetch();
    $novo = round(max(0, (float)($ex['quantidade'] ?? 0) + $deltaM2), 4);
    if ($ex) {
        if ($novo > 0) {
            q('UPDATE bm_apontamentos SET quantidade = ? WHERE id = ?', [$novo, $ex['id']]);
        } else {
            q('DELETE FROM bm_apontamentos WHERE id = ?', [$ex['id']]);
        }
    } elseif ($novo > 0) {
        q('INSERT INTO bm_apontamentos (data, empresa, codigo, quantidade, obs) VALUES (?, ?, ?, ?, ?)', [$data, $empresa, $cod, $novo, ($tipo === 'PERFILAGEM' ? 'perfilagem' : ($tipo === 'TELHAFECH' ? 'telhas do fechamento lateral' : 'telhas')) . ' apontadas no mapa de montagem']);
    }
    return ['codigo' => $cod, 'data' => $data, 'total_m2' => $novo, 'delta_m2' => $deltaM2];
}

// ---- Fechamento lateral (estrutura): cada trecho (vão) apontado lança no BM, em Lançamentos, as atividades do item "Fechamento Lateral" da empresa:
// Pré montagem de estrutura, Instalação de terças (ou "Instalação de estrutura") e Alinhamento das terças = 1 vão por trecho; Instalação do suporte
// de terça = uma unidade por terça do trecho (1 suporte por terça). O Checklist não é lançado. Excluir o apontamento devolve.
function norm_sem_acento($t)
{
    return mb_strtoupper(strtr(trim((string)$t), ['Á' => 'A', 'À' => 'A', 'Ã' => 'A', 'Â' => 'A', 'É' => 'E', 'Ê' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ô' => 'O', 'Õ' => 'O', 'Ú' => 'U', 'Ç' => 'C',
        'á' => 'A', 'à' => 'A', 'ã' => 'A', 'â' => 'A', 'é' => 'E', 'ê' => 'E', 'í' => 'I', 'ó' => 'O', 'ô' => 'O', 'õ' => 'O', 'ú' => 'U', 'ç' => 'C']));
}
function fechamento_bm_atividades($empresa)
{
    static $cache = [];
    $k = obra_atual_id() . '|' . $empresa;
    if (isset($cache[$k])) {
        return $cache[$k];
    }
    $r = ['vao' => [], 'suporte' => null];
    foreach (q('SELECT codigo, atividade, item_desc, controle FROM bm_atividades WHERE empresa = ?', [$empresa])->fetchAll() as $a) {
        if (norm_sem_acento($a['item_desc'] ?? '') !== 'FECHAMENTO LATERAL' || !empty($a['controle'])) {
            continue;
        }
        $n = norm_sem_acento($a['atividade'] ?? '');
        if (strpos($n, 'SUPORTE') !== false) {
            $r['suporte'] = $a['codigo'];
        } elseif (strpos($n, 'PRE MONTAGEM') !== false || strpos($n, 'INSTALACAO DE TERCAS') !== false || strpos($n, 'INSTALACAO DE ESTRUTURA') !== false || strpos($n, 'ALINHAMENTO') !== false) {
            $r['vao'][] = $a['codigo'];
        }
    }
    return $cache[$k] = $r;
}
function fechamento_tercas(array $frentes, $parte, $trecho)
{
    foreach (($frentes['frentes']['fechamento']['partes'] ?? []) as $p) {
        if ((string)($p['id'] ?? '') !== (string)$parte) {
            continue;
        }
        foreach (($p['celulas'] ?? []) as $c) {
            if ((string)($c['trecho'] ?? '') === (string)$trecho) {
                return (int)(($c['pecas'] ?? [])['TERÇA FECHAMENTO'] ?? 0);
            }
        }
    }
    return 0;
}
// soma (ou tira, com delta negativo) quantidade de uma atividade do catálogo em bm_apontamentos (empresa + código + dia)
function bm_ajustar_codigo($empresa, $codigo, $data, $delta, $obs)
{
    if (!$codigo || abs($delta) < 1e-9) {
        return null;
    }
    $ex = q('SELECT id, quantidade FROM bm_apontamentos WHERE empresa = ? AND codigo = ? AND data = ?', [$empresa, $codigo, $data])->fetch();
    $novo = round(max(0, (float)($ex['quantidade'] ?? 0) + $delta), 4);
    if ($ex) {
        if ($novo > 0) {
            q('UPDATE bm_apontamentos SET quantidade = ? WHERE id = ?', [$novo, $ex['id']]);
        } else {
            q('DELETE FROM bm_apontamentos WHERE id = ?', [$ex['id']]);
        }
    } elseif ($novo > 0) {
        q('INSERT INTO bm_apontamentos (data, empresa, codigo, quantidade, obs) VALUES (?, ?, ?, ?, ?)', [$data, $empresa, $codigo, $novo, $obs]);
    }
    return ['codigo' => $codigo, 'data' => $data, 'delta' => $delta, 'total' => $novo];
}
// $mov = ['empresa|data' => ['vaos' => n, 'suportes' => n]] (negativos ao excluir)
function fechamento_bm_lancar(array $mov)
{
    $out = [];
    foreach ($mov as $k => $m) {
        list($emp, $dia) = explode('|', $k);
        $at = fechamento_bm_atividades($emp);
        foreach ($at['vao'] as $cod) {
            $r = bm_ajustar_codigo($emp, $cod, $dia, $m['vaos'], 'trechos do fechamento lateral apontados no mapa de montagem');
            if ($r) {
                $out[] = $r + ['empresa' => $emp];
            }
        }
        $r = bm_ajustar_codigo($emp, $at['suporte'], $dia, $m['suportes'], 'suportes de terça do fechamento lateral apontados no mapa de montagem');
        if ($r) {
            $out[] = $r + ['empresa' => $emp];
        }
    }
    return $out;
}

// ---- Apontamento por peça (obras criadas pela importação automática): cada conjunto do IFC é apontado numa atividade do catálogo do BM.
// A produção vai para o serviço do controle ligado à atividade (campo "controle") ou, sem ele, para os apontamentos do BM.
// A atividade recebe apontamento por peça? Fiscalização (medida pelo avanço da obra) não; atividade sem quantidade (toda repassada
// a outra empresa por transferência de saldo) também não. Se a tela mandou a empresa que montou, tem de ser a da atividade.
function pecas_atividade_apontavel(array $atv, $empresa = null)
{
    require_once __DIR__ . '/inc/bm_avanco.php';
    if (bm_avanco_mede(bm_avanco_cfg(), $atv)) {
        throw new ErroValidacao('A atividade ' . $atv['codigo'] . ' é de fiscalização (medida pelo avanço da obra) e não recebe apontamento. Escolha a atividade de execução.');
    }
    if ((float)$atv['qtd'] <= 0) {
        throw new ErroValidacao('A atividade ' . $atv['codigo'] . ' (' . $atv['empresa'] . ') está sem quantidade no catálogo (foi repassada a outra empresa). Escolha a empresa que recebeu a atividade.');
    }
    if ($empresa !== null && $empresa !== '' && (string)$empresa !== (string)$atv['empresa']) {
        throw new ErroValidacao('A atividade ' . $atv['codigo'] . ' é da ' . $atv['empresa'] . ', não da ' . $empresa . '.');
    }
}

// Peças (GUID) já apontadas na mesma atividade da obra, em qualquer empresa: mesma chave sem o prefixo (atividade copiada) ou a
// chave de origem da atividade de execução recebida por transferência (ex.: SE-3.3.2-04 ↔ CMM-3.3.3-01). guid => linha
function pecas_apontadas_mesma_atividade(array $atv, $ignorarIds = [])
{
    require_once __DIR__ . '/inc/bm_avanco.php';
    $cfg = bm_avanco_cfg();
    $chave = bm_avanco_chave_obra($cfg, $atv);
    $cods = [$atv['codigo'] => 1];
    foreach (q('SELECT codigo, empresa FROM bm_atividades')->fetchAll() as $x) {
        if (bm_avanco_chave_obra($cfg, $x) === $chave || bm_copia_sufixo($x['codigo']) === bm_copia_sufixo($atv['codigo'])) {
            $cods[$x['codigo']] = 1;
        }
    }
    $ign = array_flip(array_map('intval', (array)$ignorarIds));
    $out = [];
    foreach (q("SELECT id, letra, eixo, empresa, data FROM apontamentos WHERE tipo = 'PECA'")->fetchAll() as $r) {
        if (isset($cods[$r['eixo']]) && !isset($ign[(int)$r['id']])) {
            $out[$r['letra']] = $r;
        }
    }
    return $out;
}

// Troca a empresa que montou peças já apontadas (anexos): tira a produção da atividade antiga e lança na atividade escolhida,
// da empresa certa (ex.: as vigas da Portaria apontadas na EJ/CMM passam para a execução da ESTRUTURA MONTAGENS).
function pecas_trocar_empresa(array $corpo, array $usuario)
{
    $ids = array_values(array_unique(array_map('intval', (array)($corpo['linhas'] ?? []))));
    if (!$ids) {
        throw new ErroValidacao('Selecione os apontamentos de peça que vão trocar de empresa.');
    }
    $dest = q('SELECT * FROM bm_atividades WHERE codigo = ?', [(string)($corpo['atividade'] ?? '')])->fetch();
    if (!$dest) {
        throw new ErroValidacao('Escolha a atividade da empresa que montou.');
    }
    pecas_atividade_apontavel($dest, $corpo['empresa'] ?? null);
    $lancar = array_key_exists('lanca_producao', $corpo) ? !empty($corpo['lanca_producao']) : null;   // null = mantém como estava
    $linhas = [];
    foreach ($ids as $id) {
        $r = q("SELECT * FROM apontamentos WHERE id = ? AND tipo = 'PECA'", [$id])->fetch();
        if (!$r) {
            throw new ErroValidacao('Apontamento não encontrado (os dados podem ter mudado). Recarregue a tela.');
        }
        $linhas[] = $r;
    }
    $ja = pecas_apontadas_mesma_atividade($dest, $ids);
    foreach ($linhas as $r) {
        if (isset($ja[$r['letra']])) {
            throw new ErroValidacao('A peça ' . $r['viga_id'] . ' já está apontada na atividade ' . $ja[$r['letra']]['eixo'] . ' (' . $ja[$r['letra']]['empresa'] . ').');
        }
    }
    $menos = [];
    $mais = [];
    foreach ($linhas as $r) {
        $antes = mb_strtoupper((string)$r['lanca_producao']) === 'SIM';
        $depois = $lancar === null ? $antes : $lancar;
        if ($antes) {
            $k = $r['empresa'] . '|' . $r['eixo'] . '|' . $r['data'];
            $menos[$k] = ($menos[$k] ?? 0) + (float)$r['qtd'];
        }
        if ($depois) {
            $mais[$r['data']] = ($mais[$r['data']] ?? 0) + (float)$r['qtd'];
        }
        q('UPDATE apontamentos SET empresa = ?, eixo = ?, lanca_producao = ? WHERE id = ?', [$dest['empresa'], $dest['codigo'], $depois ? 'SIM' : 'NAO', (int)$r['id']]);
    }
    $lanc = [];
    foreach ($menos as $k => $v) {
        list($emp, $cod, $dia) = explode('|', $k, 3);
        $atv = q('SELECT * FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
        if ($atv) {
            $lanc[] = pecas_credito($emp, $atv, $dia, -$v, $usuario);
        }
    }
    foreach ($mais as $dia => $v) {
        $lanc[] = pecas_credito($dest['empresa'], $dest, $dia, $v, $usuario);
    }
    return ['trocados' => count($linhas), 'empresa' => $dest['empresa'], 'atividade' => $dest['codigo'], 'lancamentos' => array_values(array_filter($lanc))];
}

function pecas_credito($empresa, array $atv, $data, $delta, array $usuario)
{
    if (abs($delta) < 1e-9) {
        return null;
    }
    if (!empty($atv['controle'])) {
        return ['grade' => soma_producao($empresa, $atv['controle'], $data, $delta, $usuario)];
    }
    $ex = q('SELECT id, quantidade FROM bm_apontamentos WHERE empresa = ? AND codigo = ? AND data = ?', [$empresa, $atv['codigo'], $data])->fetch();
    $novo = round(max(0, (float)($ex['quantidade'] ?? 0) + $delta), 4);
    if ($ex) {
        if ($novo > 0) {
            q('UPDATE bm_apontamentos SET quantidade = ? WHERE id = ?', [$novo, $ex['id']]);
        } else {
            q('DELETE FROM bm_apontamentos WHERE id = ?', [$ex['id']]);
        }
    } elseif ($novo > 0) {
        q('INSERT INTO bm_apontamentos (data, empresa, codigo, quantidade, obs) VALUES (?, ?, ?, ?, ?)', [$data, $empresa, $atv['codigo'], $novo, 'peças apontadas no mapa de montagem']);
    }
    return ['bm' => ['codigo' => $atv['codigo'], 'data' => $data, 'total' => $novo, 'delta' => $delta]];
}

function acao_mapa_obra_atualizar(array $corpo, array $usuario)
{
    if (!usuario_admin_da_obra($usuario)) {
        throw new ErroValidacao('Só o administrador pode refazer o mapa pela leitura do IFC.');
    }
    require_once __DIR__ . '/inc/importacao.php';
    require_once __DIR__ . '/inc/importacao_leitura.php';
    try {
        return importacao_atualizar_mapa(obra_atual_id());
    } catch (RuntimeException $e) {
        throw new ErroValidacao($e->getMessage());
    }
}

// Mapa dos anexos da G200 (Portaria, Eclusa, Refeitório, Vestiário): peças do IFC com posição em planta (ferramentas/anexos_mapa.py).
function anexos_mapa()
{
    $salvo = json_decode((string)sistema_ler('anexos_mapa', 'null'), true);
    if (is_array($salvo)) return $salvo;
    $p = __DIR__ . '/inc/anexos_mapa.json';
    if (sistema_ler('dados_legados', '0') !== '1' && (int)((frentes_montagem()['malha']['comprimento_mm'] ?? 0)) !== 427500) return null;
    return is_file($p) ? json_decode(file_get_contents($p), true) : null;
}
// Área de cada telha dos anexos (apontamento por peça): a peça do IFC é contada uma vez, mas a atividade do catálogo é em m².
// Medida real informada pela obra (o IFC traz a planta, que encurta a telha pela inclinação do telhado).
function anexo_telha_dims()
{
    return ['VESTIARIO' => [23.0, 0.49], 'REFEITORIO' => [23.0, 0.49]];   // comprimento × largura útil (m), pedidos do usuário em 2026-12-31
}
function anexo_telha_m2(array $p)
{
    if (stripos((string)($p[1] ?? ''), 'TELHA') === false) return null;
    $k = strtoupper(strtr((string)($p[0] ?? ''), ['á' => 'a', 'à' => 'a', 'ã' => 'a', 'â' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ç' => 'c', 'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ç' => 'C']));
    $d = anexo_telha_dims()[$k] ?? null;
    return $d ? round($d[0] * $d[1], 4) : null;
}
function unidade_eh_m2($u)
{
    return (bool)preg_match('/m\s*[²2]/iu', (string)$u);
}
// Correção única: telhas do Vestiário apontadas antes desta regra entraram como 1 m² por telha (contagem de peças).
function anexo_telhas_corrigir_m2()
{
    if (sistema_ler('anexo_telha_m2_v2', '') !== '') return;
    $ax = anexos_mapa();
    if (!$ax || empty($ax['pecas'])) { sistema_gravar('anexo_telha_m2_v2', 'sem mapa'); return; }
    $mapa = [];
    foreach ($ax['pecas'] as $p) { if (!empty($p[7])) $mapa[$p[7]] = $p; }
    $usuario = ['nome' => 'Sistema (área das telhas)', 'login' => 'sistema', 'perfil' => 'admin', 'id' => 0];
    $pdo = bd();
    $pdo->beginTransaction();
    try {
        $n = 0; $creditos = [];
        foreach (q("SELECT * FROM apontamentos WHERE tipo = 'PECA'")->fetchAll() as $r) {
            $p = $mapa[$r['letra']] ?? null;
            $area = $p ? anexo_telha_m2($p) : null;
            if ($area === null || abs((float)$r['qtd'] - 1) > 1e-9) continue;
            $atv = q('SELECT * FROM bm_atividades WHERE codigo = ?', [$r['eixo']])->fetch();
            if (!$atv || !unidade_eh_m2($atv['unidade'])) continue;
            q('UPDATE apontamentos SET qtd = ? WHERE id = ?', [$area, (int)$r['id']]);
            $n++;
            if (mb_strtoupper((string)$r['lanca_producao']) === 'SIM') {
                $k = $r['empresa'] . '|' . $r['eixo'] . '|' . $r['data'];
                $creditos[$k] = ($creditos[$k] ?? 0) + ($area - 1);
            }
        }
        foreach ($creditos as $k => $v) {
            list($emp, $cod, $dia) = explode('|', $k, 3);
            $atv = q('SELECT * FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
            if ($atv) pecas_credito($emp, $atv, $dia, $v, $usuario);
        }
        $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i');
        sistema_gravar('anexo_telha_m2_v2', $agora . ' · ' . $n . ' telha(s) convertidas');
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}
function acao_apontamento_pecas(array $corpo, array $usuario)
{
    $mapa = json_decode((string)sistema_ler('frentes_montagem_obra', 'null'), true);
    if (!is_array($mapa) && !empty($corpo['anexos'])) {   // anexos da G200: mesmo apontamento por peça (GUID do IFC), com a atividade escolhida
        $ax = anexos_mapa();
        $mapa = $ax ? ['versao' => 1, 'pecas' => $ax['pecas']] : null;
    }
    if (!is_array($mapa)) {
        throw new ErroValidacao('Esta obra não tem o mapa de peças (vem da importação automática).');
    }
    if (!empty($corpo['trocar_empresa'])) {
        return pecas_trocar_empresa($corpo, $usuario);
    }
    if (!empty($corpo['excluir'])) {
        $ids = array_values(array_unique(array_map('intval', (array)($corpo['linhas'] ?? []))));
        if (!$ids) {
            throw new ErroValidacao('Nenhum apontamento informado.');
        }
        $somas = [];
        foreach ($ids as $id) {
            $r = q("SELECT * FROM apontamentos WHERE id = ? AND tipo = 'PECA'", [$id])->fetch();
            if (!$r) {
                throw new ErroValidacao('Apontamento não encontrado (os dados podem ter mudado). Recarregue a tela.');
            }
            if (mb_strtoupper((string)$r['lanca_producao']) === 'SIM') {
                $k = $r['empresa'] . '|' . $r['eixo'] . '|' . $r['data'];
                $somas[$k] = ($somas[$k] ?? 0) + (float)$r['qtd'];
            }
            q('DELETE FROM apontamentos WHERE id = ?', [$id]);
        }
        $lanc = [];
        foreach ($somas as $k => $v) {
            list($emp, $cod, $dia) = explode('|', $k, 3);
            $atv = q('SELECT * FROM bm_atividades WHERE codigo = ?', [$cod])->fetch();
            if ($atv) {
                $lanc[] = pecas_credito($emp, $atv, $dia, -$v, $usuario);
            }
        }
        return ['excluidos' => count($ids), 'lancamentos' => array_values(array_filter($lanc))];
    }
    $data = (string)($corpo['data'] ?? '');
    $o = obra_info();
    if (!data_valida($data) || $data < $o['data_inicio'] || $data > $o['data_fim']) {
        throw new ErroValidacao('Data fora do calendário da obra.');
    }
    $atv = q('SELECT * FROM bm_atividades WHERE codigo = ?', [(string)($corpo['atividade'] ?? '')])->fetch();
    if (!$atv) {
        throw new ErroValidacao('Escolha a atividade do catálogo do BM.');
    }
    $empresa = (string)$atv['empresa'];
    pecas_atividade_apontavel($atv, $corpo['empresa'] ?? null);
    $pecas = is_array($corpo['pecas'] ?? null) ? $corpo['pecas'] : [];
    if (!$pecas || count($pecas) > 3000) {
        throw new ErroValidacao('Selecione de 1 a 3.000 peças no mapa.');
    }
    $validas = [];   // guid da peça => [fase, produto, marca] (a marca do Tekla se repete entre peças iguais; o GUID é único)
    $decisoes = ($mapa['versao'] ?? 1) >= 2 ? vinculos_material_ler() : null;
    foreach ($mapa['pecas'] ?? [] as $p) {
        if (!empty($p[7])) {
            if ($decisoes !== null) {
                $d = $decisoes[$p[8] ?? ''] ?? [];
                if (($d['estado'] ?? '') !== 'confirmado' || ($d['atividade'] ?? '') !== $atv['codigo'] || trim((string)$p[2]) === '') continue;
            }
            $validas[$p[7]] = [$p[0], $p[1], $p[2]];
        }
    }
    $ja = [];
    foreach (pecas_apontadas_mesma_atividade($atv) as $g => $r) {   // também a mesma atividade em outra empresa (copiada ou repassada por transferência)
        $ja[$g] = true;
    }
    $novas = [];
    foreach ($pecas as $p) {
        $g = (string)($p['guid'] ?? '');
        if (!isset($validas[$g])) {
            throw new ErroValidacao('Peça fora do mapa da obra. Recarregue a tela.');
        }
        if (isset($ja[$g])) {
            throw new ErroValidacao('A peça ' . $validas[$g][2] . ' (' . $validas[$g][1] . ') já foi apontada nesta atividade.');
        }
        $ja[$g] = true;
        $novas[] = [$validas[$g][0], $validas[$g][1], $validas[$g][2], $g];
    }
    $n = count($novas);
    // telha dos anexos em atividade de m²: cada telha vale a área dela (comprimento × largura), não 1 m²
    $areas = [];
    if (unidade_eh_m2($atv['unidade']) && (!isset($corpo['quantidade']) || $corpo['quantidade'] === '' || $corpo['quantidade'] === null)) {
        foreach ($novas as $i => $p) {
            $a = anexo_telha_m2([$p[0], $p[1]]);
            if ($a === null) { $areas = []; break; }
            $areas[$i] = $a;
        }
        if ($areas) $corpo['quantidade'] = array_sum($areas);
    }
    $lanca = !array_key_exists('lanca_producao', $corpo) || !empty($corpo['lanca_producao']);
    $qtdTotal = array_key_exists('quantidade', $corpo) && $corpo['quantidade'] !== null && $corpo['quantidade'] !== '' ? (float)$corpo['quantidade'] : (float)$n;
    if (!is_finite($qtdTotal) || $qtdTotal <= 0) {
        throw new ErroValidacao('Quantidade inválida.');
    }
    if (($mapa['versao'] ?? 1) >= 2 && !preg_match('/^(un|und|unid|pe[cç]a)/iu', (string)$atv['unidade']) && (!isset($corpo['quantidade']) || $corpo['quantidade'] === '')) {
        throw new ErroValidacao('Informe a quantidade na unidade do catálogo; quantidade de peças não equivale a área, peso ou comprimento.');
    }
    $porPeca = $qtdTotal / $n;
    foreach ($novas as $i => $p) {
        gravar_linha('apontamentos', null, ['data' => $data, 'empresa' => $empresa, 'tipo' => 'PECA', 'rua' => $p[0], 'faixa' => $p[1], 'eixo' => $atv['codigo'], 'letra' => $p[3],
            'viga_id' => $p[2], 'qtd' => $areas[$i] ?? $porPeca, 'lanca_producao' => $lanca ? 'SIM' : 'NAO', 'obs' => ($corpo['obs'] ?? null) ?: null, 'slot' => null]);
    }
    $lanc = $lanca ? pecas_credito($empresa, $atv, $data, $qtdTotal, $usuario) : null;
    return ['salvos' => $n, 'empresa' => $empresa, 'quantidade' => $qtdTotal, 'unidade' => $atv['unidade'], 'lancamentos' => $lanc ? [$lanc] : []];
}

function frente_item(array $item, array $frentes, array &$ja, array $base, $data)
{
    $tipo = mb_strtoupper((string)($item['tipo'] ?? ''));
    $frente = $frentes['frentes'][tipos_frente()[$tipo]] ?? null;
    if (!$frente) {
        throw new ErroValidacao("Mapa da frente $tipo não publicado.");
    }
    $parte = null;
    if ($tipo === 'MARQUISE') {
        $escolhida = trim((string)($item['etapa'] ?? ($frente['etapas'][0] ?? '')));
        if (marquise_etapa_premontagem($escolhida)) {
            throw new ErroValidacao('A marquise não possui pré-montagem de terças no catálogo.');
        }
        if (isset($frente['por_etapa'][$escolhida])) {
            $frente = $frente['por_etapa'][$escolhida];
        }
    }
    $elev = $frente['elevacao'] ?? null;
    if ($elev) {
        // Vista elevada: o kit é identificado pela marca do Tekla (parte), pela rua (trecho) e pelo
        // trecho de letras ou lado da borda (etapa) — é o que o projeto marca na planta.
        $marca = (string)($item['parte'] ?? '');
        $kits = [];
        foreach ($elev['paineis'] as $pn) {
            if ($pn['marca'] === $marca) {
                $kits[] = [$pn['rua'], $pn['de'] . '-' . $pn['ate']];
            }
        }
        if (!$kits) {
            throw new ErroValidacao("{$frente['titulo']}: marca '$marca' não existe na elevação.");
        }
        $etapaItem = (string)($item['etapa'] ?? '');
        $celulas = [];
        foreach ($kits as list($r, $e)) {
            if ($e === $etapaItem) {
                $celulas[] = ['trecho' => $r];
            }
        }
        if (!$celulas) {
            throw new ErroValidacao("{$frente['titulo']} · $marca: trecho '$etapaItem' não existe na elevação.");
        }
        $parte = ['id' => $marca, 'nome' => "Kit $marca", 'celulas' => $celulas];
    } else {
        foreach ($frente['partes'] as $p) {
            if ($p['id'] === (string)($item['parte'] ?? '')) {
                $parte = $p;
            }
        }
    }
    if (!$parte) {
        throw new ErroValidacao("{$frente['titulo']}: parte '" . ($item['parte'] ?? '') . "' não existe no mapa.");
    }
    if ($elev) {
        $etapa = trim((string)($item['etapa'] ?? ''));
    } else {
        $etapas = $frente['etapas'] ?? [];
        $etapa = trim((string)($item['etapa'] ?? ($etapas ? $etapas[0] : '')));
        if ($etapas && !in_array($etapa, $etapas, true)) {
            throw new ErroValidacao("{$frente['titulo']}: etapa '$etapa' inválida.");
        }
    }
    $validos = array_column($parte['celulas'], 'trecho');
    $porTrecho = array_column($parte['celulas'], 'total', 'trecho');
    $m2Trecho = array_column($parte['celulas'], 'm2', 'trecho');
    $telhaFech = $tipo === 'TELHAFECH';   // uma célula = uma telha ("vão/nn"); apontamento antigo do vão inteiro (sem "/nn") bloqueia as telhas dele
    $novas = [];
    $vistos = [];
    foreach (($item['trechos'] ?? []) as $trecho) {
        $trecho = (string)$trecho;
        if (isset($vistos[$trecho])) {
            continue;
        }
        $vistos[$trecho] = true;
        if (!in_array($trecho, $validos, true)) {
            throw new ErroValidacao("{$frente['titulo']} · {$parte['nome']}: trecho '$trecho' não existe no mapa.");
        }
        if ($tipo === 'MARQUISE' && !empty($frente['por_eixo'])) {
            foreach ($ja as $antiga => $registroAntigo) {
                $prefixo = "MARQUISE|{$parte['id']}|";
                if (strpos($antiga, $prefixo) !== 0) continue;
                $campos = explode('|', $antiga);
                if (($campos[3] ?? '') !== $etapa || !preg_match('/^(\d{2})-(\d{2})$/', $campos[2] ?? '', $m)) continue;
                $eixo = (int)$trecho + (strpos($trecho, 'a') !== false ? 0.5 : 0);
                if ($eixo >= (int)$m[1] && $eixo <= (int)$m[2]) {
                    throw new ErroValidacao('Há um apontamento antigo de vigas por vão neste local. Revise esse registro antes de apontar a viga por eixo.');
                }
            }
        }
        $chave = "$tipo|{$parte['id']}|$trecho|$etapa";
        if ($telhaFech && strpos($trecho, '/') !== false) {
            $vaoChave = "$tipo|{$parte['id']}|" . explode('/', $trecho)[0] . "|$etapa";
            if (isset($ja[$vaoChave]) && !isset($ja[$chave])) { $chave = $vaoChave; }   // o vão inteiro já tinha sido apontado
        }
        $paiTr = array_column($parte['celulas'], 'pai', 'trecho')[$trecho] ?? null;   // vão inteiro apontado antes da divisão em meio-vãos
        if ($paiTr !== null && isset($ja["$tipo|{$parte['id']}|$paiTr|$etapa"]) && !isset($ja[$chave])) $chave = "$tipo|{$parte['id']}|$paiTr|$etapa";
        if (isset($ja[$chave])) {
            $quando = $ja[$chave]['data'] ?? null;
            $rot = "{$parte['nome']} · $trecho" . ($etapa ? " · $etapa" : '');
            throw new ErroValidacao("$rot já foi apontado" .
                ($quando ? ' em ' . substr($quando, 8, 2) . '/' . substr($quando, 5, 2) . '/' . substr($quando, 0, 4) . '.' : '.'));
        }
        $ja[$chave] = ['data' => $data];
        $novas[] = $base + ['tipo' => $tipo, 'faixa' => $parte['id'], 'rua' => $trecho, 'letra' => $etapa ?: null, 'qtd' => $telhaFech ? max(1, (int)($porTrecho[$trecho] ?? 1)) : 1] + ($telhaFech && isset($m2Trecho[$trecho]) ? ['viga_id' => 'm2:' . $m2Trecho[$trecho]] : []);
    }
    return [$novas, $elev ? ($frente['servico'] ?? null) : ($etapa ?: ($frente['servico'] ?? null))];
}

function acao_apontamento(array $corpo, array $usuario)
{
    // Serializa os apontamentos da mesma obra antes de verificar duplicidades.
    if (bd()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
        q_global('SELECT id FROM obras WHERE id = ? FOR UPDATE', [obra_atual_id()])->fetchColumn();
    }
    $spec = tabelas_spec()['apontamentos'];
    $aps = linhas_tabela('apontamentos', $spec);
    $regras = carregar_regras_baixa() ?: [];
    $cfg = $regras['apontamento'] ?? null;
    if (!empty($corpo['excluir'])) {
        return apontamento_excluir($aps, $corpo, $cfg ?: [], $usuario);
    }
    if (!empty($corpo['reatribuir'])) {
        return apontamento_reatribuir($aps, $corpo);
    }
    if (!$cfg || empty($regras['faixas_posicoes']) || empty($regras['criterio_por_letra'])) {
        throw new ErroValidacao('regras_baixa.json sem as regras de apontamento (faixas_posicoes, criterio_por_letra, apontamento).');
    }
    $crit = $regras['criterio_por_letra'];
    $data = (string)($corpo['data'] ?? '');
    $o = obra_info();
    if (!data_valida($data) || $data < $o['data_inicio'] || $data > $o['data_fim']) {
        throw new ErroValidacao('Data fora do calendário da obra.');
    }
    $lanca = !array_key_exists('lanca_producao', $corpo) || !empty($corpo['lanca_producao']);
    $limiteRua = (int)($regras['limites_ifc']['joists_por_rua_maximo'] ?? 0) ?: 43;
    $layout = [];
    foreach (($regras['layout_joists'] ?? []) as $faixa => $letras) {
        if ($faixa === 'nota' || !is_array($letras)) {
            continue;
        }
        foreach ($letras as $l) {
            $layout[] = [$faixa, $l];
        }
    }
    if (!$layout) {
        throw new ErroValidacao('regras_baixa.json sem layout_joists.');
    }
    $frentes = frentes_montagem();
    $frentesJa = [];
    foreach ($aps as $a) {
        $t = mb_strtoupper((string)($a['tipo'] ?? ''));
        if (isset(tipos_frente()[$t])) {
            $frentesJa["$t|{$a['faixa']}|{$a['rua']}|" . ($a['letra'] ?? '')] = $a;
        }
    }
    $vigasJa = [];
    $joistsRua = [];
    $slotsRua = [];
    foreach ($aps as $a) {
        $tipo = mb_strtoupper((string)($a['tipo'] ?? ''));
        if ($tipo === 'VIGA' && !empty($a['viga_id'])) {
            $vigasJa[$a['viga_id']] = $a;
        } elseif ($tipo === 'JOIST') {
            $rua = (string)($a['rua'] ?? '');
            $joistsRua[$rua] = ($joistsRua[$rua] ?? 0) + (float)($a['qtd'] ?? 0);
            if (!empty($a['slot'])) {
                $slotsRua[$rua][(int)$a['slot']] = true;
            }
        }
    }
    $novas = [];
    $grupos = [];
    $telhasEmp = [];
    $telhasM2 = [];
    $fechMov = [];
    $contMov = [];
    foreach (($corpo['lote'] ?? [$corpo]) as $item) {
        $tipo = mb_strtoupper((string)($item['tipo'] ?? ''));
        $empNome = (string)($item['empresa'] ?? $corpo['empresa'] ?? '');
        $empId = $empNome === '' ? false : q('SELECT id FROM empresas WHERE nome = ?', [$empNome])->fetchColumn();
        if ($empId === false) {
            throw new ErroValidacao('Indique a empresa que montou.');
        }
        $base = ['data' => $data, 'empresa' => $empNome, 'lanca_producao' => $lanca ? 'SIM' : 'NÃO',
            'obs' => texto_ou_nulo($corpo['obs'] ?? null)];
        $doItem = [];
        $frente = null;
        if (isset(tipos_frente()[$tipo])) {
            if (!$frentes) {
                throw new ErroValidacao('Mapa das frentes não publicado no sistema online.');
            }
            list($doItem, $servico) = frente_item($item, $frentes, $frentesJa, $base, $data);
            if (!$doItem) {
                continue;
            }
            if ($tipo === 'CONTRAVENTAMENTO') {
                $servico = null;
                if (!empty($usuario['empresa']) && $usuario['empresa'] !== $empNome) {
                    throw new ErroValidacao('Seu usuário só pode apontar montagem da empresa ' . $usuario['empresa'] . '.');
                }
                if ($lanca) {
                    $servico = contraventamento_servico($empId);
                    foreach ($doItem as &$linhaCont) {
                        $linhaCont['viga_id'] = 'producao:contraventamento:un';   // ":un" = grade e BM em unidades (X = 2)
                        $contMov[$empNome . '|' . $data] = ($contMov[$empNome . '|' . $data] ?? 0) + contraventamento_unidades($linhaCont['faixa'] ?? '');
                    }
                    unset($linhaCont);
                }
            }
        } elseif ($tipo === 'JOIST') {
            $rua = (string)($item['rua'] ?? '');
            if (!rua_valida($rua, $cfg['eixos'])) {
                throw new ErroValidacao('Rua inválida: use eixos consecutivos, ex.: 11-12.');
            }
            $slots = [];
            foreach (($item['slots'] ?? []) as $s) {
                if (!is_numeric($s)) {
                    throw new ErroValidacao('Joists inválidas: informe os números de 1 a ' . count($layout) . '.');
                }
                $slots[(int)$s] = true;
            }
            $slots = array_keys($slots);
            sort($slots);
            if (!$slots) {
                continue;
            }
            foreach ($slots as $s) {
                if ($s < 1 || $s > count($layout)) {
                    throw new ErroValidacao("Joist $s fora da rua (1 a " . count($layout) . ').');
                }
                if (isset($slotsRua[$rua][$s])) {
                    throw new ErroValidacao("A joist $s da rua $rua já foi apontada.");
                }
                $slotsRua[$rua][$s] = true;
                $doItem[] = $base + ['tipo' => 'JOIST', 'rua' => $rua, 'faixa' => $layout[$s - 1][0],
                    'letra' => $layout[$s - 1][1], 'qtd' => 1, 'slot' => $s];
            }
            $total = ($joistsRua[$rua] ?? 0) + count($slots);
            if ($total > $limiteRua) {
                throw new ErroValidacao("Rua $rua: $total joists apontadas, acima das $limiteRua por rua do projeto. Confira o apontamento.");
            }
            $joistsRua[$rua] = $total;
            $servico = $cfg['servico_joist'];
            // Determina fase pela rua: eixo inicial < 11 → GALPÃO F2, senão F1
            $frente = frente_galpao(explode('-', $rua)[0]);
        } elseif ($tipo === 'VIGA') {
            $eixo = (string)($item['eixo'] ?? '');
            if (!in_array($eixo, $cfg['eixos'], true)) {
                throw new ErroValidacao('Eixo inválido (01 a 20).');
            }
            $letras = [];
            foreach (($item['letras'] ?? []) as $l) {
                $letras[mb_strtoupper((string)$l)] = true;
            }
            // Eixos comuns: 13 vigas (letras A a H). Oitões (eixos 01 e 20): 21 vigas, uma por trecho do IFC.
            $ehOitao = in_array($eixo, $regras['vigas_oitao']['eixos'] ?? [], true);
            foreach (array_keys($letras) as $letra) {
                if (!isset($crit[$letra])) {
                    throw new ErroValidacao("Letra de viga inválida: $letra.");
                }
                if ($ehOitao && empty($crit[$letra]['oitao'])) {
                    throw new ErroValidacao("No oitão (eixo $eixo) as vigas são os trechos do projeto, ex.: B-A1; a letra $letra vale só nos demais eixos.");
                }
                if (!$ehOitao && !empty($crit[$letra]['oitao'])) {
                    throw new ErroValidacao("A viga $letra só existe nos oitões (eixos 01 e 20).");
                }
                $vid = "E$eixo-$letra-" . $crit[$letra]['viga'];
                if (isset($vigasJa[$vid])) {
                    $quando = $vigasJa[$vid]['data'] ?? null;
                    throw new ErroValidacao("A viga $vid já foi apontada" .
                        ($quando ? ' em ' . substr($quando, 8, 2) . '/' . substr($quando, 5, 2) . '/' . substr($quando, 0, 4) . '.' : '.'));
                }
                $vigasJa[$vid] = ['data' => $data];
                $doItem[] = $base + ['tipo' => 'VIGA', 'eixo' => $eixo, 'letra' => $letra, 'viga_id' => $vid, 'qtd' => 1];
            }
            if (!$doItem) {
                continue;
            }
            $servico = $cfg['servico_viga'];
            // Determina fase pelo eixo: eixo < 11 → GALPÃO F2, senão F1
            $frente = frente_galpao($eixo);
        } else {
            throw new ErroValidacao('Tipo de apontamento inválido (JOIST, VIGA, FECHAMENTO, MARQUISE, CONTRAVENTAMENTO, TELHA, PERFILAGEM ou TELHAFECH).');
        }
        $novas = array_merge($novas, $doItem);
        if ($tipo === 'FECHAMENTO') {   // cada trecho = 1 vão; suportes = terças do trecho
            $kf = $empNome . '|' . $data;
            foreach ($doItem as $l) {
                $fechMov[$kf]['vaos'] = ($fechMov[$kf]['vaos'] ?? 0) + 1;
                $fechMov[$kf]['suportes'] = ($fechMov[$kf]['suportes'] ?? 0) + fechamento_tercas($frentes, $l['faixa'] ?? '', $l['rua'] ?? '');
            }
        }
        $fator = 1;
        $nQtd = count($doItem);
        if ($tipo === 'CONTRAVENTAMENTO') {   // X = 2 un, extremidade (TP/CTH06) = 1 un
            $nQtd = array_sum(array_map(function ($l) { return contraventamento_unidades($l['faixa'] ?? ''); }, $doItem));
        } elseif ($tipo === 'TELHA' || $tipo === 'PERFILAGEM') {   // lançamento em m²: telhas × (177,32 × 0,485)
            $telhasEmp[$tipo][$empNome] = ($telhasEmp[$tipo][$empNome] ?? 0) + count($doItem);
            $fator = telha_cfg($tipo)['m2'];
        } elseif ($tipo === 'TELHAFECH') {   // telhas do fechamento lateral: cada célula leva as telhas do trecho; m² por telha = contrato ÷ telhas do IFC
            $nTel = array_sum(array_map(function ($l) { return (float)($l['qtd'] ?? 1); }, $doItem));
            $m2Sel = array_sum(array_map('telhafech_m2_linha', $doItem));   // cada telha vale o m² dela (comprimento × contrato)
            $telhasEmp[$tipo][$empNome] = ($telhasEmp[$tipo][$empNome] ?? 0) + $nTel;
            $telhasM2[$tipo][$empNome] = ($telhasM2[$tipo][$empNome] ?? 0) + $m2Sel;
            $nQtd = $m2Sel;
            $fator = 1;
        }
        $chave = $empNome . '|' . (string)$servico . '|' . ($frente ?? '');
        if (!isset($grupos[$chave])) {
            $grupos[$chave] = ['empresa' => $empNome, 'servico' => $servico, 'frente' => $frente, 'delta' => 0];
        }
        $grupos[$chave]['delta'] += $nQtd * $fator;
    }
    if (!$novas) {
        throw new ErroValidacao('Nada selecionado para apontar.');
    }
    $ids = [];
    foreach ($novas as $campos) {
        $vals = [];
        foreach ($spec as $c => $tipo) {
            $vals[$c] = $campos[$c] ?? null;
        }
        gravar_linha('apontamentos', null, $vals);
        $ids[] = (int)bd()->lastInsertId();
    }
    $lancamentos = [];
    if ($lanca) {
        foreach ($grupos as $g) {
            if ($g['servico'] && abs($g['delta']) > 1e-9) {
                $lancamentos[] = soma_producao($g['empresa'], $g['servico'], $data, $g['delta'], $usuario, $g['frente'] ?? null);
            }
        }
    }
    $bmTelhas = [];
    if ($lanca) {
        foreach ($telhasEmp as $tp => $porEmp) {
            foreach ($porEmp as $emp => $qtd) {
                $r = bm_telhas_ajustar($emp, $data, $telhasM2[$tp][$emp] ?? $qtd * telha_cfg($tp)['m2'], $tp);
                if ($r) {
                    $bmTelhas[] = $r + ['empresa' => $emp, 'telhas' => $qtd, 'tipo' => $tp];
                }
            }
        }
    }
    $bmFech = $lanca ? fechamento_bm_lancar($fechMov) : [];
    $bmCont = $lanca ? contraventamento_bm_lancar($contMov) : [];
    return ['celulas' => count($novas), 'salvos' => count($novas), 'avisos' => [],
            'linhas' => $ids, 'lancamentos' => $lancamentos, 'bm_telhas' => $bmTelhas, 'bm_fechamento' => $bmFech, 'bm_contraventamento' => $bmCont];
}

function rua_valida($rua, array $eixos)
{
    $p = explode('-', (string)$rua);
    return count($p) === 2 && in_array($p[0], $eixos, true) && in_array($p[1], $eixos, true)
        && (int)$p[1] === (int)$p[0] + 1;
}

function apontamento_excluir(array $aps, array $corpo, array $cfg, array $usuario)
{
    $alvo = array_key_exists('linhas', $corpo) && $corpo['linhas'] !== null ? $corpo['linhas'] : [$corpo['linha'] ?? null];
    $porLinha = [];
    foreach ($aps as $a) {
        $porLinha[(int)$a['linha']] = $a;
    }
    if (!$alvo) {
        throw new ErroValidacao('Apontamento não encontrado. Recarregue a tela.');
    }
    $somas = [];
    $lancamentos = [];
    $bmTelhas = [];
    $bmM2 = [];
    $fechMov = [];
    $contMov = [];
    foreach ($alvo as $lin) {
        $lin = (int)$lin;
        if (!isset($porLinha[$lin])) {
            throw new ErroValidacao('Apontamento não encontrado (os dados podem ter mudado). Recarregue a tela.');
        }
        $r = $porLinha[$lin];
        $t = mb_strtoupper((string)($r['tipo'] ?? ''));
        if (mb_strtoupper((string)($r['lanca_producao'] ?? '')) === 'SIM' && !empty($r['data']) && !empty($r['empresa'])) {
            if ($t === 'FECHAMENTO') {   // devolve o vão e os suportes lançados no BM
                $kf = $r['empresa'] . '|' . $r['data'];
                $fechMov[$kf]['vaos'] = ($fechMov[$kf]['vaos'] ?? 0) - 1;
                $fechMov[$kf]['suportes'] = ($fechMov[$kf]['suportes'] ?? 0) - fechamento_tercas(frentes_montagem(), $r['faixa'] ?? '', $r['rua'] ?? '');
            }
            $frente = null;
            if ($t === 'CONTRAVENTAMENTO') {
                $vidC = (string)($r['viga_id'] ?? '');
                if (strpos($vidC, 'producao:contraventamento') !== 0) {
                    continue;
                }
                $servico = 'CONTRAVENTAMENTO';
                // apontamento antigo (sem ":un") lançou 1 na grade e nada no BM
                $uCont = $vidC === 'producao:contraventamento:un' ? contraventamento_unidades($r['faixa'] ?? '') : 1;
                if ($vidC === 'producao:contraventamento:un') {
                    $contMov[$r['empresa'] . '|' . $r['data']] = ($contMov[$r['empresa'] . '|' . $r['data']] ?? 0) - $uCont;
                }
            } elseif (isset(tipos_frente()[$t])) {
                $fs = (frentes_montagem()['frentes'] ?? [])[tipos_frente()[$t]] ?? [];
                $servico = $r['letra'] ?: ($fs['servico'] ?? null);
                if (!$servico) {
                    continue;
                }
            } else {
                $servico = $t === 'JOIST' ? ($cfg['servico_joist'] ?? '') : ($cfg['servico_viga'] ?? '');
                if ($t === 'JOIST' && !empty($r['rua'])) {
                    $frente = frente_galpao(explode('-', (string)$r['rua'])[0]);
                } elseif ($t === 'VIGA' && !empty($r['eixo'])) {
                    $frente = frente_galpao((string)$r['eixo']);
                }
            }
            $fatorR = 1;
            $m2Linha = null;
            if ($t === 'TELHAFECH') {   // devolve o m² que foi lançado nesta telha (gravado na própria linha)
                $m2Linha = telhafech_m2_linha($r);
                $kt = $t . '|' . $r['empresa'] . '|' . $r['data'];
                $bmM2[$kt] = ($bmM2[$kt] ?? 0) - $m2Linha;
            } elseif ($t === 'TELHA' || $t === 'PERFILAGEM') {
                $kt = $t . '|' . $r['empresa'] . '|' . $r['data'];
                $bmTelhas[$kt] = ($bmTelhas[$kt] ?? 0) - (float)($r['qtd'] ?? 1);
                $fatorR = telha_cfg($t)['m2'];
            } elseif ($t === 'CONTRAVENTAMENTO') {
                $fatorR = $uCont;   // a grade recebeu as unidades do kit (X = 2; antigo = 1)
            }
            $chave = $r['empresa'] . '|' . $servico . '|' . $r['data'] . '|' . ($frente ?? '');
            if (!isset($somas[$chave])) {
                $somas[$chave] = ['nome' => $r['empresa'], 'servico' => $servico, 'dia' => $r['data'], 'frente' => $frente, 'delta' => 0];
            }
            $somas[$chave]['delta'] -= $m2Linha !== null ? $m2Linha : (float)($r['qtd'] ?? 0) * $fatorR;
        }
    }
    foreach ($somas as $g) {
        if (abs($g['delta']) < 1e-9) {
            continue;
        }
        $lancamentos[] = soma_producao($g['nome'], $g['servico'], $g['dia'], $g['delta'], $usuario, $g['frente']);
    }
    foreach ($bmTelhas as $kt => $nTelhas) {
        list($tp, $emp, $dia) = explode('|', $kt);
        bm_telhas_ajustar($emp, $dia, $nTelhas * telha_cfg($tp)['m2'], $tp);
    }
    foreach ($bmM2 as $kt => $m2) {
        list($tp, $emp, $dia) = explode('|', $kt);
        bm_telhas_ajustar($emp, $dia, $m2, $tp);
    }
    fechamento_bm_lancar($fechMov);
    contraventamento_bm_lancar($contMov);
    foreach ($alvo as $lin) {
        q('DELETE FROM apontamentos WHERE id = ?', [(int)$lin]);
    }
    return ['celulas' => count($alvo), 'avisos' => [], 'lancamentos' => $lancamentos];
}

// Define a empresa de apontamentos de regularização (histórico), que não somaram na grade de produção.
function apontamento_reatribuir(array $aps, array $corpo)
{
    $nome = (string)($corpo['empresa'] ?? '');
    if ($nome === '' || !q('SELECT id FROM empresas WHERE nome = ?', [$nome])->fetch()) {
        throw new ErroValidacao('Indique a empresa que montou.');
    }
    $linhas = $corpo['linhas'] ?? [];
    $porLinha = [];
    foreach ($aps as $a) {
        $porLinha[(int)$a['linha']] = $a;
    }
    if (!$linhas) {
        throw new ErroValidacao('Apontamento não encontrado. Recarregue a tela.');
    }
    foreach ($linhas as $lin) {
        if (!isset($porLinha[(int)$lin])) {
            throw new ErroValidacao('Apontamento não encontrado (os dados podem ter mudado). Recarregue a tela.');
        }
        if (mb_strtoupper((string)($porLinha[(int)$lin]['lanca_producao'] ?? '')) === 'SIM') {
            throw new ErroValidacao('Só dá para redefinir a empresa de apontamentos de regularização (que não somaram na produção). Exclua e refaça os demais.');
        }
    }
    foreach ($linhas as $lin) {
        q('UPDATE apontamentos SET empresa = ? WHERE id = ?', [$nome, (int)$lin]);
    }
    return ['celulas' => count($linhas), 'avisos' => [], 'salvos' => count($linhas)];
}

// --------------------------------------------------------- planejamento de montagem
function acao_salvar_planejamento(array $corpo, array $usuario)
{
    $setores = $corpo['setores'] ?? null;
    if (!is_array($setores)) {
        throw new ErroValidacao("Campo 'setores' deve ser uma lista.");
    }
    $existente = [];
    $atual = json_decode((string)sistema_ler('planejamento', '{"setores":[]}'), true) ?: [];
    foreach ($atual['setores'] ?? [] as $s) {
        $existente[$s['chave']] = $s;
    }
    foreach ($setores as $s) {
        $chave = $s['chave'] ?? null;
        if (!$chave) continue;
        if (!isset($existente[$chave])) $existente[$chave] = ['chave' => $chave];
        $existente[$chave] = array_merge($existente[$chave], $s);
    }
    sistema_gravar('planejamento', json_encode(['setores' => array_values($existente)], JSON_UNESCAPED_UNICODE));
    return ['salvos' => count($setores)];
}

// --------------------------------------------------------- planos 5W2H (aba Planejamento)
// Contrato editado direto na tabela "previsto × realizado" do Dashboard cliente. Fica guardado à parte (por frente|serviço) e vale
// sobre o catálogo do BM; apagar o valor volta ao catálogo. Não mexe em cliente.qtd nem em servicos.escopo (a grade de produção).
function acao_cliente_contrato(array $corpo)
{
    $chave = plano_texto($corpo['chave'] ?? '', 300);
    if ($chave === '') {
        throw new ErroValidacao('Atividade sem identificação. Recarregue a tela.');
    }
    $d = json_decode((string)sistema_ler('contratos_cliente', '{}'), true);
    if (!is_array($d)) {
        $d = [];
    }
    $valor = $corpo['qtd'] ?? null;
    if ($valor === null || $valor === '') {
        unset($d[$chave]);
    } else {
        $q = numero($valor);
        if ($q === null || $q <= 0) {
            throw new ErroValidacao('Informe um contrato maior que zero (ou apague o valor para voltar ao catálogo).');
        }
        $d[$chave] = $q;
    }
    sistema_gravar('contratos_cliente', json_encode($d, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('contrato_cliente', ['chave' => $chave, 'qtd' => $d[$chave] ?? null]);
    return ['salvos' => 1];
}

// Configuração da aba Projeção físico-financeira (compartilhada por todos os usuários da obra):
//   kit   = equipamentos do conjunto guindaste + plataforma (lista de nomes; null = automático);
//   cob   = dias cobrados do equipamento ('uso' ou 'corridos');
//   precos = preço unitário digitado por atividade ({ chave: R$/un }).
function projecao_config_ler()
{
    $d = json_decode((string)sistema_ler('projecao_config', '{}'), true);
    return is_array($d) ? $d : [];
}

function acao_projecao_config(array $corpo)
{
    $d = projecao_config_ler();
    if (array_key_exists('kit', $corpo)) {
        if ($corpo['kit'] === null) {
            unset($d['kit']);
        } else {
            if (!is_array($corpo['kit']) || count($corpo['kit']) > 30) {
                throw new ErroValidacao('Lista de equipamentos inválida.');
            }
            $d['kit'] = array_values(array_unique(array_filter(array_map(function ($n) {
                return plano_texto($n, 120);
            }, $corpo['kit']), function ($n) {
                return $n !== '';
            })));
        }
    }
    if (isset($corpo['cob'])) {
        if (!in_array($corpo['cob'], ['uso', 'corridos'], true)) {
            throw new ErroValidacao('Forma de cobrança dos dias inválida.');
        }
        $d['cob'] = $corpo['cob'];
    }
    $precos = isset($d['precos']) && is_array($d['precos']) ? $d['precos'] : [];
    if (isset($corpo['preco']) && is_array($corpo['preco'])) {
        $chave = plano_texto($corpo['preco']['chave'] ?? '', 300);
        if ($chave === '') {
            throw new ErroValidacao('Atividade sem identificação. Recarregue a tela.');
        }
        $v = numero($corpo['preco']['valor'] ?? null);
        if ($v === null || $v <= 0) {
            unset($precos[$chave]);
        } else {
            $precos[$chave] = $v;
        }
    }
    if (isset($corpo['precos_importar']) && is_array($corpo['precos_importar'])) {   // migração única do que estava só no navegador
        foreach (array_slice($corpo['precos_importar'], 0, 300, true) as $chave => $valor) {
            $chave = plano_texto((string)$chave, 300);
            $v = numero($valor);
            if ($chave !== '' && $v !== null && $v > 0 && !isset($precos[$chave])) {
                $precos[$chave] = $v;
            }
        }
    }
    $d['precos'] = (object)$precos;
    sistema_gravar('projecao_config', json_encode($d, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('projecao_config', ['kit' => $d['kit'] ?? null, 'cob' => $d['cob'] ?? null, 'precos' => count($precos)]);
    return ['salvos' => 1, 'config' => $d];
}

// Cronograma importado na aba Cronograma (Gantt): atividades lidas do arquivo (PDF, planilha ou MS Project) e o vínculo de cada uma
// com o que tem leitura no sistema. Fica em sistema.cronograma_importado (por obra):
//   { arquivo, formato, rev, aplicado_em, por, substituir, atividades: [{ id, item, nome, grupo[], inicio, fim, dias, qtd, un, resumo,
//       vinculo: { tipo: linha|bm|nova|ignorar, chave (linha do Gantt "frente|serviço|fase"), cods[] (atividades do catálogo), auto, nota } }] }
function acao_cronograma_importado(array $corpo)
{
    $u = usuario_atual();
    if ($u && usuario_empresa_restrita($u) !== '') {
        throw new ErroValidacao('O cronograma da obra é importado pela gestão da obra.');
    }
    $ant = json_decode((string)sistema_ler('cronograma_importado', ''), true);
    $rev = (int)($ant['rev'] ?? 0) + 1;
    if (!empty($corpo['remover'])) {
        sistema_gravar('cronograma_importado', json_encode(['rev' => $rev, 'atividades' => []], JSON_UNESCAPED_UNICODE));
        registrar_alteracao('cronograma_importado', ['removido' => 1]);
        return ['salvos' => 1, 'removido' => 1];
    }
    $lista = $corpo['atividades'] ?? null;
    if (!is_array($lista) || !$lista) {
        throw new ErroValidacao('Nenhuma atividade para salvar.');
    }
    if (count($lista) > 3000) {
        throw new ErroValidacao('Cronograma com mais de 3.000 atividades: importe em partes ou só o nível que interessa.');
    }
    $ativ = [];
    $cont = ['linha' => 0, 'bm' => 0, 'nova' => 0, 'ignorar' => 0];
    foreach ($lista as $a) {
        if (!is_array($a)) { continue; }
        $nome = plano_texto($a['nome'] ?? '', 200);
        $ini = (string)($a['inicio'] ?? '');
        $fim = (string)($a['fim'] ?? '');
        if ($nome === '' || !data_valida($ini) || !data_valida($fim) || $fim < $ini) {
            throw new ErroValidacao('Atividade "' . ($nome !== '' ? $nome : '?') . '": nome, início e término são obrigatórios (término não pode ser antes do início).');
        }
        $v = is_array($a['vinculo'] ?? null) ? $a['vinculo'] : [];
        $tipo = in_array($v['tipo'] ?? '', ['linha', 'bm', 'nova', 'ignorar'], true) ? $v['tipo'] : 'ignorar';
        $chave = $tipo === 'linha' ? plano_texto($v['chave'] ?? '', 300) : '';
        $cods = [];
        if ($tipo === 'bm' && is_array($v['cods'] ?? null)) {
            foreach (array_slice($v['cods'], 0, 40) as $c) {
                $c = plano_texto($c, 60);
                if ($c !== '' && !in_array($c, $cods, true)) { $cods[] = $c; }
            }
        }
        if (($tipo === 'linha' && $chave === '') || ($tipo === 'bm' && !$cods)) {
            throw new ErroValidacao('Atividade "' . $nome . '": escolha a que atividade do sistema ela se vincula.');
        }
        $cont[$tipo]++;
        $grupo = [];
        foreach (array_slice(is_array($a['grupo'] ?? null) ? $a['grupo'] : [], -8) as $g) {
            $g = plano_texto($g, 120);
            if ($g !== '') { $grupo[] = $g; }
        }
        $qtd = numero($a['qtd'] ?? null);
        $ativ[] = [
            'id' => count($ativ) + 1, 'item' => plano_texto($a['item'] ?? '', 40), 'nome' => $nome, 'grupo' => $grupo, 'inicio' => $ini, 'fim' => $fim,
            'dias' => max(0, (int)($a['dias'] ?? 0)), 'qtd' => $qtd !== null && $qtd > 0 ? $qtd : null, 'un' => plano_texto($a['un'] ?? '', 12), 'resumo' => !empty($a['resumo']),
            'vinculo' => ['tipo' => $tipo, 'chave' => $chave, 'cods' => $cods, 'auto' => !empty($v['auto']), 'nota' => (float)($v['nota'] ?? 0)],
        ];
    }
    $d = [
        'arquivo' => plano_texto($corpo['arquivo'] ?? '', 190), 'formato' => plano_texto($corpo['formato'] ?? '', 40), 'rev' => $rev,
        'aplicado_em' => (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s'), 'por' => (string)($u['nome'] ?? ''),
        'substituir' => !empty($corpo['substituir']), 'atividades' => $ativ,
    ];
    sistema_gravar('cronograma_importado', json_encode($d, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('cronograma_importado', ['arquivo' => $d['arquivo'], 'atividades' => count($ativ)] + $cont);
    return ['salvos' => count($ativ)] + $cont;
}

// Dependências entre as etapas do fluxo da obra (aba Planejamento › Fluxo da obra). Só o que difere do padrão do programa é gravado:
//   { "galpao": { "g12": { "dep": ["g9","g10"] } }, "anexo": { ... } }
// O padrão e o significado de cada etapa ficam no navegador (planos_doc.js); aqui só se valida o formato e se recusa ciclo.
function fluxo_config_ler()
{
    $d = json_decode((string)sistema_ler('fluxo_config', '{}'), true);
    return is_array($d) ? $d : [];
}

function fluxo_tem_ciclo(array $mapa)
{
    $estado = [];
    $visita = function ($id) use (&$visita, &$estado, $mapa) {
        if (($estado[$id] ?? 0) === 1) {
            return true;
        }
        if (($estado[$id] ?? 0) === 2) {
            return false;
        }
        $estado[$id] = 1;
        foreach (($mapa[$id]['dep'] ?? []) as $d) {
            if (isset($mapa[$d]) && $visita($d)) {
                return true;
            }
        }
        $estado[$id] = 2;
        return false;
    };
    foreach (array_keys($mapa) as $id) {
        if ($visita($id)) {
            return true;
        }
    }
    return false;
}

// Validar RDO / retirar a validação: SÓ o administrador. Dia validado = travado (clima, observações, fotos e legendas; o servidor recusa).
function acao_rdo_validar(array $corpo, array $usuario)
{
    if (!usuario_admin_da_obra($usuario)) {
        throw new ErroValidacao('Só o administrador pode validar o RDO ou retirar a validação.');
    }
    $data = (string)($corpo['data'] ?? '');
    if (!data_valida($data)) {
        throw new ErroValidacao('Data do RDO inválida.');
    }
    $v = rdo_validados();
    $hoje = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d');
    if (($corpo['acao'] ?? '') === 'retirar') {
        if (!isset($v[$data])) {
            throw new ErroValidacao('Este RDO não está validado.');
        }
        unset($v[$data]);
    } else {
        if ($data > $hoje) {
            throw new ErroValidacao('Não é possível validar o RDO de um dia que ainda não aconteceu.');
        }
        if (isset($v[$data])) {
            throw new ErroValidacao('Este RDO já está validado.');
        }
        $v[$data] = ['por' => (string)$usuario['nome'], 'login' => (string)$usuario['login'], 'em' => tarefa_agora_brt()];
    }
    sistema_gravar('rdo_validados', json_encode((object)$v, JSON_UNESCAPED_UNICODE));
    return ['ok' => true, 'rdo_validados' => (object)$v];
}

function acao_fluxo_config(array $corpo)
{
    $cfg = is_array($corpo['config'] ?? null) ? $corpo['config'] : [];
    $novo = [];
    foreach (['galpao', 'anexo'] as $fluxo) {
        $f = $cfg[$fluxo] ?? null;
        if (!is_array($f)) {
            continue;
        }
        foreach (array_slice($f, 0, 40, true) as $id => $e) {
            $id = (string)$id;
            if (!preg_match('/^[ga]\d{1,2}[a-z]?$/', $id) || !is_array($e) || !is_array($e['dep'] ?? null)) {
                continue;
            }
            $dep = [];
            foreach (array_slice($e['dep'], 0, 20) as $d) {
                $d = (string)$d;
                if (preg_match('/^[ga]\d{1,2}[a-z]?$/', $d) && $d !== $id) {
                    $dep[$d] = true;
                }
            }
            $novo[$fluxo][$id] = ['dep' => array_keys($dep)];
        }
        if (!empty($novo[$fluxo]) && fluxo_tem_ciclo($novo[$fluxo])) {
            throw new ErroValidacao('As dependências formam um ciclo (uma etapa esperando por outra que espera por ela). Revise.');
        }
    }
    sistema_gravar('fluxo_config', json_encode((object)$novo, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('fluxo_config', ['etapas' => array_sum(array_map('count', $novo))]);
    return ['salvos' => 1, 'config' => (object)$novo];
}

// Vínculos material ↔ atividade (Suprimentos › Vínculos). Cada grupo (produto + local) pode ser ligado a UMA atividade do catálogo do BM; o
// vínculo vale para todas as TAGs do grupo e para os fixadores do kit da peça. Quem confirma e quando fica registrado.
//   { "TERÇA FECHAMENTO|Galpão": { "estado": "confirmado", "atividade": "3.1.2-03", "familia": "TERÇA FECHAMENTO", "produto": "...", "local": "Galpão",
//                                  "por": "Felipe", "em": "2026-10-20 14:03" } }
// A sugestão automática (nome da peça = família do IFC, local = frente) é calculada no navegador (vinculos.js); aqui só se guarda a decisão.
function vinculos_material_ler()
{
    $d = json_decode((string)sistema_ler('vinculos_material', '{}'), true);
    return is_array($d) ? $d : [];
}

function acao_vinculos(array $corpo)
{
    $itens = is_array($corpo['itens'] ?? null) ? array_slice($corpo['itens'], 0, 600) : [];
    if (!$itens) {
        throw new ErroValidacao('Nenhum vínculo informado.');
    }
    $atual = vinculos_material_ler();
    $por = trim((string)($GLOBALS['usuario']['nome'] ?? ''));
    $em = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i');
    $n = 0;
    foreach ($itens as $it) {
        if (!is_array($it)) {
            continue;
        }
        $chave = trim((string)($it['chave'] ?? ''));
        $estado = (string)($it['estado'] ?? '');
        if ($chave === '' || mb_strlen($chave) > 600 || !in_array($estado, ['confirmado', 'ignorado', 'desfeito'], true)) {
            continue;
        }
        if ($estado === 'desfeito') {
            unset($atual[$chave]);
            $n++;
            continue;
        }
        $atividade = trim((string)($it['atividade'] ?? ''));
        if ($estado === 'confirmado' && !preg_match('/^[A-Za-z0-9_.\-]{3,40}$/', $atividade)) {
            throw new ErroValidacao('Escolha a atividade do catálogo para confirmar o vínculo.');
        }
        $regrasIfc = carregar_regras_baixa() ?: [];
        if (($regrasIfc['versao_identidade'] ?? 0) === 1) {
            if (!isset($regrasIfc['vinculos_ifc'][$chave])) throw new ErroValidacao('Grupo fora do IFC desta obra.');
            if ($estado === 'confirmado' && !q('SELECT codigo FROM bm_atividades WHERE codigo = ?', [$atividade])->fetch()) {
                throw new ErroValidacao('A atividade precisa pertencer ao catálogo desta obra.');
            }
        }
        $atual[$chave] = [
            'estado' => $estado,
            'atividade' => $estado === 'confirmado' ? $atividade : '',
            'familia' => mb_substr(trim((string)($it['familia'] ?? '')), 0, 80),
            'produto' => mb_substr(trim((string)($it['produto'] ?? '')), 0, 120),
            'local' => (string)($regrasIfc['vinculos_ifc'][$chave]['local'] ?? trim((string)($it['local'] ?? ''))),
            'por' => $por,
            'em' => $em,
        ];
        $n++;
    }
    if ($n === 0) {
        throw new ErroValidacao('Nenhum vínculo válido para gravar.');
    }
    sistema_gravar('vinculos_material', json_encode((object)$atual, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('vinculos_material', ['alterados' => $n, 'total' => count($atual)]);
    return ['salvos' => $n, 'config' => (object)$atual];
}

// Fixadores por unidade de cada atividade do catálogo do BM: quando a produção da atividade é lançada, o consumo virtual
// de cada TAG sobe (por_unidade × unidades produzidas). Guardado em sistema.fixadores_atividade: {atividade: {linhas, por, em}}.
function fixadores_atividade_ler()
{
    $d = json_decode((string)sistema_ler('fixadores_atividade', '{}'), true);
    return is_array($d) ? $d : [];
}

function acao_fixadores_atividade(array $corpo)
{
    $ativ = trim((string)($corpo['atividade'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9_.\-]{3,40}$/', $ativ)) {
        throw new ErroValidacao('Atividade inválida.');
    }
    $tag = function ($v, $rotulo) {
        $v = mb_strtoupper(trim((string)($v ?? '')));
        if ($v === '') {
            return '';
        }
        if (!preg_match('/^[A-Z0-9_.\-]{2,20}$/', $v)) {
            throw new ErroValidacao("TAG inválida em $rotulo: $v");
        }
        return $v;
    };
    $qtd = function ($v, $rotulo) {
        $n = numero($v);
        if ($n === null || $n < 0 || $n > 1000000) {
            throw new ErroValidacao("Quantidade inválida em $rotulo.");
        }
        return round($n, 4);
    };
    $linhas = [];
    foreach (array_slice(is_array($corpo['linhas'] ?? null) ? $corpo['linhas'] : [], 0, 60) as $l) {
        if (!is_array($l)) {
            continue;
        }
        $t = $tag($l['tag'] ?? '', 'fixador');
        if ($t === '') {
            continue;
        }
        $por = $qtd($l['por_unidade'] ?? 0, "fixador $t");
        if ($por <= 0) {
            continue;
        }
        $linha = ['tag' => $t, 'por_unidade' => $por];
        foreach (['arruela', 'porca'] as $k) {
            $tk = $tag($l[$k] ?? '', $k);
            if ($tk !== '') {
                $linha[$k] = $tk;
                $linha[$k . '_qtd'] = $qtd($l[$k . '_qtd'] ?? $por, $k . ' de ' . $t);
            }
        }
        $linha['obs'] = mb_substr(trim((string)($l['obs'] ?? '')), 0, 160);
        $linhas[] = $linha;
    }
    $atual = fixadores_atividade_ler();
    if ($linhas) {
        $atual[$ativ] = [
            'linhas' => $linhas,
            'por' => trim((string)($GLOBALS['usuario']['nome'] ?? '')),
            'em' => (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i'),
        ];
    } else {
        unset($atual[$ativ]);
    }
    sistema_gravar('fixadores_atividade', json_encode((object)$atual, JSON_UNESCAPED_UNICODE));
    registrar_alteracao('fixadores_atividade', ['atividade' => $ativ, 'linhas' => count($linhas)]);
    return ['config' => (object)$atual];
}

function planos_ler()
{
    $d = json_decode((string)sistema_ler('planos_5w2h', '{"planos":[]}'), true);
    return is_array($d) && isset($d['planos']) && is_array($d['planos']) ? $d : ['planos' => []];
}

function plano_texto($v, $max = 500)
{
    return mb_substr(trim((string)($v ?? '')), 0, $max);
}

function plano_data($v, $rotulo, $obrigatoria = false)
{
    $v = trim((string)($v ?? ''));
    if ($v === '') {
        if ($obrigatoria) {
            throw new ErroValidacao("Informe $rotulo.");
        }
        return null;
    }
    if (!data_valida($v)) {
        throw new ErroValidacao("Data inválida em $rotulo.");
    }
    return $v;
}

// Divisão da atividade por empresa (5W2H com 2 ou mais empresas): quantidade (produção), valor estimado (financeiro), como (How) e quando (When) de cada uma.
function plano_divisao($lista): array
{
    $r = [];
    if (!is_array($lista)) {
        return $r;
    }
    foreach ($lista as $d) {
        if (!is_array($d)) {
            continue;
        }
        $emp = plano_texto($d['empresa'] ?? '', 80);
        $q = numero($d['qtd'] ?? null);
        if ($emp === '' || $q === null || $q < 0) {
            continue;
        }
        $v = numero($d['valor'] ?? null);
        $ini = (string)($d['inicio'] ?? '');
        $fim = (string)($d['fim'] ?? '');
        $ini = preg_match('/^\d{4}-\d{2}-\d{2}$/', $ini) ? $ini : '';
        $fim = preg_match('/^\d{4}-\d{2}-\d{2}$/', $fim) ? $fim : '';
        if ($ini !== '' && $fim !== '' && $fim < $ini) {
            $fim = $ini;
        }
        $r[] = ['empresa' => $emp, 'qtd' => $q, 'valor' => ($v !== null && $v >= 0) ? $v : null, 'valor_manual' => !empty($d['valor_manual']),
            'como' => plano_texto($d['como'] ?? '', 300), 'inicio' => $ini, 'fim' => $fim, 'quando_manual' => !empty($d['quando_manual'])];
        if (count($r) >= 8) {
            break;
        }
    }
    return count($r) >= 2 ? $r : [];
}

// Cria, altera ou exclui um plano 5W2H. O plano guarda o período, as atividades e o 5W2H de cada uma; o realizado,
// a curva S, o que falta e a divisão por dia são calculados na tela a partir da produção lançada.
// Portões do fluxo (material chegou? descarregado? checklist?): 'sim' prossegue, 'nao' retorna.
// Data/hora e autor são carimbados aqui (horário de Brasília) quando a resposta muda.
function plano_portoes($novo, $antigo, $agora, $quem)
{
    $saida = [];
    if (!is_array($novo)) {
        return $saida;
    }
    foreach (['material', 'descarga', 'checklist'] as $g) {
        $n = is_array($novo[$g] ?? null) ? $novo[$g] : [];
        $r = (string)($n['r'] ?? '');
        if ($r !== 'sim' && $r !== 'nao') {
            continue;
        }
        $a = is_array($antigo[$g] ?? null) ? $antigo[$g] : [];
        $mudou = (string)($a['r'] ?? '') !== $r || empty($a['em']);
        $saida[$g] = [
            'r' => $r,
            'em' => $mudou ? $agora : (string)$a['em'],
            'por' => $mudou ? $quem : (string)($a['por'] ?? $quem),
            'prev' => $r === 'nao' ? plano_data($n['prev'] ?? '', 'a previsão de chegada', false) : null,
            'obs' => plano_texto($n['obs'] ?? '', 200),
        ];
    }
    return $saida;
}

// Plano da obra principal -> obra própria de cada empresa (só as atividades dela). Não faz nada dentro de uma obra própria.
function plano_propagar_empresas()
{
    try {
        if (obra_empresa_info() === null) { oe_sincronizar_planos(obra_atual_id()); }
    } catch (Throwable $e) {
        registrar_global('plano_propagar_falhou', ['obra_id' => obra_atual_id(), 'erro' => $e->getMessage()]);
    }
}

function plano_equipamentos($lista, $inicio, $fim)
{
    if ($lista === null) return null;
    if (!is_array($lista) || count($lista) > 30) throw new ErroValidacao('Equipamentos: informe até 30 recursos por atividade.');
    $r = []; $vistos = [];
    foreach ($lista as $e) {
        if (!is_array($e)) throw new ErroValidacao('Equipamento inválido.');
        $nome = plano_texto($e['equipamento'] ?? '', 120);
        $q = numero($e['quantidade'] ?? null);
        if ($nome === '' || $q === null || !is_finite((float)$q) || $q < 1 || $q > 999 || floor($q) != $q) throw new ErroValidacao('Informe o equipamento e uma quantidade inteira entre 1 e 999.');
        $chave = mb_strtoupper($nome, 'UTF-8');
        if (isset($vistos[$chave])) throw new ErroValidacao('Não repita o mesmo equipamento na atividade; ajuste sua quantidade.');
        $vistos[$chave] = true;
        $manual = !empty($e['periodo_manual']);
        $ini = $manual ? plano_data($e['inicio'] ?? '', 'o início do uso do equipamento', true) : $inicio;
        $fin = $manual ? plano_data($e['fim'] ?? '', 'o fim do uso do equipamento', true) : $fim;
        if ($ini < $inicio || $fin > $fim || $fin < $ini) throw new ErroValidacao('O período do equipamento precisa ficar dentro das datas da atividade.');
        $r[] = ['equipamento' => $nome, 'quantidade' => (int)$q, 'inicio' => $ini, 'fim' => $fin, 'periodo_manual' => $manual];
    }
    return $r;
}

function plano_prioridade($v)
{
    if ($v === null || $v === '') return 'normal';
    if (!is_string($v) || !in_array($v, ['baixa', 'normal', 'alta', 'urgente'], true)) throw new ErroValidacao('Prioridade inválida.');
    return $v;
}

function plano_pessoas($v)
{
    if ($v === null || $v === '') return null;
    $n = numero($v);
    if ($n === null || !is_finite((float)$n) || $n < 0 || $n > 10000 || floor($n) != $n) {
        throw new ErroValidacao('Pessoas por atividade: informe um número inteiro entre 0 e 10000, ou deixe em branco.');
    }
    return (int)$n;
}

function acao_planos(array $corpo, array $usuario)
{
    $doc = planos_ler();
    if (!empty($corpo['excluir'])) {
        $id = (string)$corpo['excluir'];
        $antes = count($doc['planos']);
        $doc['planos'] = array_values(array_filter($doc['planos'], function ($p) use ($id) {
            return (string)($p['id'] ?? '') !== $id;
        }));
        if (count($doc['planos']) === $antes) {
            throw new ErroValidacao('Plano não encontrado. Recarregue a tela.');
        }
        sistema_gravar('planos_5w2h', json_encode($doc, JSON_UNESCAPED_UNICODE));
        plano_propagar_empresas();
        registrar_alteracao('plano_excluido', ['id' => $id]);
        return ['salvos' => 1];
    }
    $p = $corpo['plano'] ?? null;
    if (!is_array($p)) {
        throw new ErroValidacao('Plano inválido.');
    }
    $nome = plano_texto($p['nome'] ?? '', 120);
    if ($nome === '') {
        throw new ErroValidacao('Dê um nome ao planejamento.');
    }
    $ini = plano_data($p['inicio'] ?? '', 'o início do período', true);
    $fim = plano_data($p['fim'] ?? '', 'o fim do período', true);
    if ($fim < $ini) {
        throw new ErroValidacao('O fim do período não pode ser antes do início.');
    }
    $agoraBrt = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i');
    $quemPortao = (string)($usuario['nome'] ?? $usuario['login'] ?? '');
    $itensAntigos = [];
    foreach ($doc['planos'] as $ex) {
        if ((string)($ex['id'] ?? '') === (string)($p['id'] ?? '') && ($p['id'] ?? '') !== '') {
            foreach (($ex['itens'] ?? []) as $ei) {
                $itensAntigos[(string)($ei['chave'] ?? '')] = $ei['portoes'] ?? [];
            }
        }
    }
    $rasc = (($p['status'] ?? '') === 'rascunho');   // rascunho: guarda o que já foi preenchido (sem quantidade/atividades obrigatórias) para continuar depois
    // empresa(s) executora(s) do plano: lista vazia = todas as empresas; com empresas, o Who de cada atividade precisa ser uma delas
    $empPlano = [];
    foreach ((is_array($p['empresas'] ?? null) ? $p['empresas'] : []) as $e) {
        $e = plano_texto($e, 60);
        if ($e !== '' && !in_array($e, $empPlano, true)) { $empPlano[] = $e; }
        if (count($empPlano) > 20) { break; }
    }
    $normEmp = function ($t) { return mb_strtoupper(trim(preg_replace('/\s+/', ' ', (string)$t)), 'UTF-8'); };
    $empPlanoN = array_map($normEmp, $empPlano);
    $itens = [];
    foreach (($p['itens'] ?? []) as $k => $it) {
        if (!is_array($it)) {
            continue;
        }
        if ($rasc) {
            if (trim((string)($it['inicio'] ?? '')) === '') { $it['inicio'] = $ini; }
            if (trim((string)($it['fim'] ?? '')) === '') { $it['fim'] = $fim; }
        }
        $n = $k + 1;
        $chave = plano_texto($it['chave'] ?? '', 200);
        if ($chave === '') {
            throw new ErroValidacao("Atividade $n sem identificação.");
        }
        $qtd = numero($it['qtd'] ?? null);
        $peso = numero($it['peso'] ?? null);
        if ($rasc) {
            $qtd = ($qtd !== null && $qtd > 0) ? $qtd : 0;
        } elseif ($qtd === null || $qtd <= 0) {
            throw new ErroValidacao('Atividade ' . plano_texto($it['atividade'] ?? $chave, 80) . ': informe a quantidade a executar no período (maior que zero).');
        }
        if ($empPlano && !$rasc) {
            foreach (preg_split('#\s*/\s*#', (string)($it['empresa'] ?? '')) as $ie) {
                if (trim($ie) !== '' && !in_array($normEmp($ie), $empPlanoN, true)) {
                    throw new ErroValidacao('Atividade ' . plano_texto($it['atividade'] ?? $chave, 80) . ': ' . trim($ie) . ' não é empresa executora deste plano (' . implode(' / ', $empPlano) . ').');
                }
            }
        }
        $iIni = plano_data($it['inicio'] ?? '', 'o início da atividade ' . $n, true);
        $iFim = plano_data($it['fim'] ?? '', 'o fim da atividade ' . $n, true);
        if ($iFim < $iIni) {
            throw new ErroValidacao('Atividade ' . plano_texto($it['atividade'] ?? $chave, 80) . ': o fim não pode ser antes do início.');
        }
        $itens[] = [
            'chave' => $chave, 'atividade' => plano_texto($it['atividade'] ?? $chave, 200), 'frente' => plano_texto($it['frente'] ?? '', 150),
            'empresa' => plano_texto($it['empresa'] ?? '', 150), 'unidade' => plano_texto($it['unidade'] ?? '', 12),
            'prioridade' => plano_prioridade($it['prioridade'] ?? null), 'pessoas' => plano_pessoas($it['pessoas'] ?? null), 'equipamentos' => plano_equipamentos($it['equipamentos'] ?? null, $iIni, $iFim),
            'qtd_contrato' => numero($it['qtd_contrato'] ?? null), 'qtd' => $qtd, 'peso' => ($peso !== null && $peso > 0) ? $peso : 1,
            'inicio' => $iIni, 'fim' => $iFim,
            'o_que' => plano_texto($it['o_que'] ?? ''), 'por_que' => plano_texto($it['por_que'] ?? ''), 'onde' => plano_texto($it['onde'] ?? ''),
            'quem' => plano_texto($it['quem'] ?? ''), 'como' => plano_texto($it['como'] ?? ''),
            'custo' => numero($it['custo'] ?? null), 'meta_dia' => (($m = numero($it['meta_dia'] ?? null)) !== null && $m > 0) ? $m : null, 'obs' => plano_texto($it['obs'] ?? ''),
            'divisao' => plano_divisao($it['divisao'] ?? []),
            'portoes' => plano_portoes($it['portoes'] ?? [], $itensAntigos[$chave] ?? [], $agoraBrt, $quemPortao),
        ];
        if (count($itens) > 300) {
            throw new ErroValidacao('Máximo de 300 atividades por plano.');
        }
    }
    if (!$itens && !$rasc) {
        throw new ErroValidacao('Escolha ao menos uma atividade para o planejamento.');
    }
    $id = plano_texto($p['id'] ?? '', 40);
    $agora = date('c');
    $quem = (string)($usuario['nome'] ?? $usuario['login'] ?? '');
    $novo = ['id' => $id, 'nome' => $nome, 'inicio' => $ini, 'fim' => $fim, 'responsavel' => plano_texto($p['responsavel'] ?? '', 120),
        'objetivo' => plano_texto($p['objetivo'] ?? '', 800), 'status' => in_array(($p['status'] ?? ''), ['ativo', 'concluido', 'arquivado', 'rascunho'], true) ? $p['status'] : 'ativo',
        'empresas' => $empPlano, 'itens' => $itens, 'atualizado_em' => $agora, 'atualizado_por' => $quem];
    $achou = false;
    if ($id !== '') {
        foreach ($doc['planos'] as $i => $ex) {
            if ((string)($ex['id'] ?? '') === $id) {
                $novo['criado_em'] = $ex['criado_em'] ?? $agora;
                $novo['criado_por'] = $ex['criado_por'] ?? $quem;
                $doc['planos'][$i] = $novo;
                $achou = true;
                break;
            }
        }
    }
    if (!$achou) {
        $novo['id'] = 'pl' . date('ymdHis') . bin2hex(random_bytes(2));
        $novo['criado_em'] = $agora;
        $novo['criado_por'] = $quem;
        $doc['planos'][] = $novo;
    }
    sistema_gravar('planos_5w2h', json_encode($doc, JSON_UNESCAPED_UNICODE));
    plano_propagar_empresas();
    registrar_alteracao('plano_salvo', ['id' => $novo['id'], 'nome' => $nome, 'atividades' => count($itens)]);
    return ['salvos' => 1, 'id' => $novo['id']];
}

// --------------------------------------------------------- snapshot de produção
function acao_importar_snapshot(array $corpo, array $usuario)
{
    if (!isset($corpo['tabelas']) || !isset($corpo['empresas'])) {
        throw new ErroValidacao("Snapshot inválido: campos 'tabelas' e 'empresas' são obrigatórios.");
    }
    $corpo['gerado_em'] = date('c');
    sistema_gravar('dados_producao', json_encode($corpo, JSON_UNESCAPED_UNICODE));
    $apts = count($corpo['tabelas']['apontamentos'] ?? []);
    return ['ok' => true, 'apontamentos' => $apts];
}

// --------------------------------------------------------- sincronização apontamentos F2 → lançamentos
function acao_sincronizar_apontamentos_fase2(array $corpo, array $usuario)
{
    $data = (string)($corpo['data'] ?? '');
    $empresa = (string)($corpo['empresa'] ?? '');
    if (!data_valida($data)) throw new ErroValidacao('Data inválida.');
    if (!$empresa || !q('SELECT id FROM empresas WHERE nome = ?', [$empresa])->fetch()) {
        throw new ErroValidacao('Empresa não encontrada.');
    }

    // Busca apontamentos F2 concluídos nesta data/empresa (statusFase=concluído)
    $aps = q('SELECT * FROM apontamentos
             WHERE data = ? AND empresa = ? AND statusFase = ?
             ORDER BY id', [$data, $empresa, 'concluído'])->fetchAll();

    if (!$aps) {
        return ['ok' => false, 'msg' => 'Nenhum apontamento F2 concluído encontrado.', 'sincronizados' => 0];
    }

    $agrupado = [];
    foreach ($aps as $a) {
        $serv = (string)($a['servico'] ?? '');
        if (!$serv) continue;
        if (!isset($agrupado[$serv])) $agrupado[$serv] = 0;
        $agrupado[$serv] += (float)($a['qtd'] ?? 0);
    }

    $sincronizados = 0;
    foreach ($agrupado as $serv => $qtd) {
        // Cria ou atualiza lançamento em producao com fase='2'
        $ex = q('SELECT id FROM producao
                 WHERE data = ? AND empresa = ? AND servico = ? AND fase = ?',
                [$data, $empresa, $serv, '2'])->fetch();

        if ($ex) {
            q('UPDATE producao SET valor = valor + ?, origem_apontamento = 1 WHERE id = ?', [$qtd, $ex['id']]);
        } else {
            q('INSERT INTO producao (data, empresa, servico, fase, valor, origem_apontamento) VALUES (?, ?, ?, ?, ?, 1)',
              [$data, $empresa, $serv, '2', $qtd]);
        }
        $sincronizados++;

        // Log de auditoria
        q('INSERT INTO apontamentos_sincronizados (data, empresa, servico, fase, quantidade, sincronizado_em, usuario_id)
          VALUES (?, ?, ?, ?, ?, NOW(), ?)',
          [$data, $empresa, $serv, '2', $qtd, (int)($usuario['id'] ?? 0)]);
    }

    return ['ok' => true, 'sincronizados' => $sincronizados, 'msg' => "$sincronizados serviço(s) sincronizados."];
}

// --------------------------------------------------------- token de máquina
function acao_gerar_machine_token(array $corpo, array $usuario)
{
    if ($usuario['perfil'] !== 'admin') {
        throw new ErroValidacao('Apenas administradores podem gerar token de máquina.');
    }
    $token = bin2hex(random_bytes(32));
    sistema_gravar('machine_token', $token);
    registrar_alteracao('machine_token_gerado', ['por' => $usuario['login']]);
    return ['token' => $token, 'aviso' => 'Copie este token agora — ele não será exibido novamente.'];
}

function acao_revogar_machine_token(array $corpo, array $usuario)
{
    if ($usuario['perfil'] !== 'admin') {
        throw new ErroValidacao('Apenas administradores podem revogar token de máquina.');
    }
    sistema_gravar('machine_token', '');
    registrar_alteracao('machine_token_revogado', ['por' => $usuario['login']]);
    return ['ok' => true, 'mensagem' => 'Token revogado. Nenhuma chamada via token será aceita até gerar um novo.'];
}

function acao_popular_qtd_cliente(array $corpo, array $usuario)
{
    // q_global() evita ambiguidade de obra_id em JOIN (q() injeta obra_id sem alias)
    $obraId = obra_atual_id();
    $linhas = q_global(
        'SELECT s.nome, s.frente, SUM(s.escopo) AS total
         FROM servicos s
         JOIN empresas e ON s.empresa_id = e.id
         WHERE e.obra_id = ? AND s.escopo IS NOT NULL AND s.escopo > 0
         GROUP BY s.nome, s.frente',
        [$obraId]
    )->fetchAll(PDO::FETCH_ASSOC);
    $atualizados = 0;
    foreach ($linhas as $linha) {
        $nome   = $linha['nome'];
        $frente = $linha['frente'];
        $total  = (float)$linha['total'];
        // Verifica se já existe linha com esse (servico, frente)
        $existe = q_global(
            'SELECT id FROM cliente WHERE obra_id = ? AND servico = ?
             AND (frente = ? OR (frente IS NULL AND ? IS NULL)) LIMIT 1',
            [$obraId, $nome, $frente, $frente]
        )->fetch(PDO::FETCH_ASSOC);
        if ($existe) {
            $n = q_global(
                'UPDATE cliente SET qtd = ? WHERE obra_id = ? AND servico = ?
                 AND (frente = ? OR (frente IS NULL AND ? IS NULL))',
                [$total, $obraId, $nome, $frente, $frente]
            )->rowCount();
        } else {
            $n = q_global(
                'INSERT INTO cliente (obra_id, servico, frente, qtd) VALUES (?, ?, ?, ?)',
                [$obraId, $nome, $frente, $total]
            )->rowCount();
        }
        $atualizados += $n;
    }
    return ['atualizados' => $atualizados];
}

// Cria espelhos de todos os serviços de Fase 1 para GALPÃO F2 (eixos 01-10).
// Usa o mesmo col com sufixo '2' (ex.: "B" → "B2"). Escopos do IFC quando conhecidos.
function acao_popular_fase2_servicos(array $corpo, array $usuario)
{
    $obraId = obra_atual_id();
    $todos = q_global(
        'SELECT s.id, s.empresa_id, s.col, s.nome, s.frente, s.id_crono, s.escopo, s.ordem
         FROM servicos s JOIN empresas e ON e.id = s.empresa_id
         WHERE e.obra_id = ? ORDER BY s.empresa_id, s.ordem, s.id',
        [$obraId]
    )->fetchAll(PDO::FETCH_ASSOC);

    $temF2 = [];
    $colsUsadas = [];
    foreach ($todos as $s) {
        $colsUsadas[] = $s['col'];
        if ((string)($s['frente'] ?? '') === 'GALPÃO F2') {
            $temF2[$s['empresa_id'] . '|' . $s['nome']] = true;
        }
    }

    // Quantitativos Fase 2 do IFC (eixos 01-10, 10 ruas)
    $escopoF2 = ['IÇAMENTO JOIST' => 430, 'VIGAS' => 130];

    $criados = 0;
    foreach ($todos as $s) {
        if ((string)($s['frente'] ?? '') === 'GALPÃO F2') continue;
        $chave = $s['empresa_id'] . '|' . $s['nome'];
        if (isset($temF2[$chave])) continue;
        $temF2[$chave] = true;

        // Gera col única: original + '2', com fallbacks se já em uso
        $novaCol = $s['col'] . '2';
        foreach (['2', 'F2', 'G2', 'H2', 'I2', 'J2'] as $sfx) {
            $tentativa = $s['col'] . $sfx;
            if (!in_array($tentativa, $colsUsadas, true)) { $novaCol = $tentativa; break; }
        }
        $colsUsadas[] = $novaCol;

        $escopo = $escopoF2[$s['nome']] ?? null;
        q_global(
            'INSERT INTO servicos (obra_id, empresa_id, col, nome, frente, id_crono, escopo, ordem)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$obraId, $s['empresa_id'], $novaCol, $s['nome'], 'GALPÃO F2',
             $s['id_crono'], $escopo, ($s['ordem'] ?? 0) + 0.5]
        );
        $criados++;
    }
    return ['criados' => $criados];
}

// Cria linhas de planejamento F2 na tabela cliente, espelhando os serviços GALPÃO F1.
// Usa quantitativos IFC F2 onde conhecidos (eixos 01-10, 10 ruas); copia prazo/inicio_plan de F1.
function acao_popular_cliente_fase2(array $corpo, array $usuario)
{
    $obraId = obra_atual_id();
    $pdo = bd();

    // Quantitativos IFC para GALPÃO F2 (eixos 01-10, 10 ruas × 43 joists/rua = 430; 13 vigas/rua = 130)
    $qtdF2 = ['IÇAMENTO JOIST' => 430, 'VIGAS' => 130];

    $linhasF1 = $pdo->prepare(
        "SELECT * FROM cliente WHERE obra_id = ? AND frente LIKE 'GALPÃO F1%' ORDER BY id"
    );
    $linhasF1->execute([$obraId]);
    $f1 = $linhasF1->fetchAll(PDO::FETCH_ASSOC);

    $stExist = $pdo->prepare(
        "SELECT servico FROM cliente WHERE obra_id = ? AND frente = 'GALPÃO F2'"
    );
    $stExist->execute([$obraId]);
    $jaExiste = array_flip(array_column($stExist->fetchAll(PDO::FETCH_ASSOC), 'servico'));

    $ins = $pdo->prepare(
        'INSERT INTO cliente (obra_id, servico, qtd, inicio_plan, meta_dia, du_semana, responsavel, obs, prazo, peso, frente)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    $criados = 0;
    $vistos = [];
    foreach ($f1 as $row) {
        $serv = nome_servico_padrao($row['servico']);
        if (isset($jaExiste[$serv]) || isset($vistos[$serv])) continue;
        $vistos[$serv] = true;

        $qtd = $qtdF2[$serv] ?? null;
        // meta_dia proporcional ao quantitativo F2/F1; se não houver qtd definida, copia
        $metaDia = null;
        $qtdF1 = (float)($row['qtd'] ?? 0);
        $metaF1 = (float)($row['meta_dia'] ?? 0);
        if ($qtd && $qtdF1 > 0 && $metaF1 > 0) {
            $metaDia = round($metaF1 * $qtd / $qtdF1, 2);
        } elseif ($metaF1 > 0) {
            $metaDia = $metaF1;
        }

        $ins->execute([
            $obraId, $row['servico'], $qtd,
            $row['inicio_plan'], $metaDia, $row['du_semana'],
            $row['responsavel'], null,
            $row['prazo'], $row['peso'], 'GALPÃO F2',
        ]);
        $criados++;
    }
    return ['criados' => $criados];
}

function acao_atualizar_datas_cronograma(array $corpo, array $usuario)
{
    $obraId = obra_atual_id();
    $pdo = bd();
    $force = !empty($corpo['force']);

    $duUtil = function(string $ini, string $fim): int {
        try {
            $d = new DateTime($ini); $f = new DateTime($fim); $n = 0;
            while ($d <= $f) { if ((int)$d->format('N') < 6) $n++; $d->modify('+1 day'); }
            return max($n, 1);
        } catch (\Throwable $e) { return 1; }
    };

    // [grupo, padrao_servico, inicio_plan, prazo]  — fonte: F.PLA.005 Cronograma Rótula LSF G200
    $mapa = [
        ['F1', 'IÇAMENTO JOIST', '2026-07-23', '2026-11-19'],
        ['F1', 'PREMONTAGEM',    '2026-07-23', '2026-11-16'],
        ['F1', 'PRÉ-MONTAGEM',  '2026-07-23', '2026-11-16'],
        ['F1', 'PRE-MONTAGEM',  '2026-07-23', '2026-11-16'],
        ['F1', 'VIGAS',         '2026-07-28', '2026-11-05'],
        ['F1', 'TELHAS',        '2026-09-09', '2026-12-04'],
        ['F1', 'CALHAS',        '2026-09-16', '2026-12-04'],
        ['F1', 'ARREMATES',     '2026-09-23', '2026-12-11'],
        ['F1', 'FECHAMENTO',    '2026-09-17', '2026-12-18'],
        ['F1', 'MARQUISE',      '2026-09-24', '2026-12-30'],
        ['F1', 'PERFILAÇÃO',    '2026-07-23', '2026-11-05'],
        ['F1', 'PERFILACAO',    '2026-07-23', '2026-11-05'],
        ['F2', 'IÇAMENTO JOIST', '2026-09-18', '2027-03-05'],
        ['F2', 'PREMONTAGEM',    '2026-09-25', '2027-02-26'],
        ['F2', 'PRÉ-MONTAGEM',  '2026-09-25', '2027-02-26'],
        ['F2', 'PRE-MONTAGEM',  '2026-09-25', '2027-02-26'],
        ['F2', 'VIGAS',         '2026-09-18', '2027-03-23'],
        ['F2', 'TELHAS',        '2026-11-01', '2027-04-08'],
        ['F2', 'CALHAS',        '2026-12-10', '2027-04-08'],
        ['F2', 'ARREMATES',     '2027-01-05', '2027-04-08'],
        ['F2', 'FECHAMENTO',    '2026-11-12', '2027-04-30'],
        ['F2', 'MARQUISE',      '2026-12-22', '2027-04-16'],
        ['F2', 'PERFILAÇÃO',    '2026-09-18', '2027-03-05'],
        ['F2', 'PERFILACAO',    '2026-09-18', '2027-03-05'],
        ['ANEX', 'ECLUSA',      '2026-09-08', '2026-11-16'],
        ['ANEX', 'PORTARIA',    '2026-09-17', '2026-11-25'],
        ['ANEX', 'REFEITÓRIO',  '2026-09-29', '2026-12-02'],
        ['ANEX', 'REFEITORIO',  '2026-09-29', '2026-12-02'],
        ['ANEX', 'VESTIÁRIO',   '2026-10-08', '2026-12-21'],
        ['ANEX', 'VESTIARIO',   '2026-10-08', '2026-12-21'],
        ['ANEX', 'PASSAREL',    '2026-09-08', '2027-01-07'],
        ['ANEX', 'PEDESTRE',    '2026-10-08', '2027-01-07'],
        ['ANEX', 'VIVÊNCIA',    '2026-09-08', '2027-01-07'],
        ['ANEX', 'VIVENCIA',    '2026-09-08', '2027-01-07'],
    ];

    $atualizados = 0;
    foreach ($mapa as [$grupo, $servPat, $ini, $pra]) {
        if ($grupo === 'F1') {
            $fCond = "AND frente LIKE 'GALPÃO F1%'";
        } elseif ($grupo === 'F2') {
            $fCond = "AND frente = 'GALPÃO F2'";
        } else {
            $fCond = "AND (frente IS NULL OR frente = '' OR (frente NOT LIKE 'GALPÃO F1%' AND frente NOT LIKE 'GALPÃO F2%'))";
        }
        $fxCond = $force ? '' : 'AND (inicio_plan IS NULL OR prazo IS NULL)';
        $sql = "UPDATE cliente SET inicio_plan=?, prazo=?
                WHERE obra_id=? AND servico LIKE ? COLLATE utf8mb4_unicode_ci $fCond $fxCond";
        $st = $pdo->prepare($sql);
        $st->execute([$ini, $pra, $obraId, '%' . $servPat . '%']);
        $atualizados += $st->rowCount();
    }

    // Preenche meta_dia onde está NULL: qtd / dias_úteis(inicio_plan, prazo)
    $rows = $pdo->prepare(
        "SELECT id, qtd, inicio_plan, prazo FROM cliente
         WHERE obra_id=? AND qtd>0 AND inicio_plan IS NOT NULL
           AND prazo IS NOT NULL AND (meta_dia IS NULL OR meta_dia=0)"
    );
    $rows->execute([$obraId]);
    $updMeta = $pdo->prepare('UPDATE cliente SET meta_dia=? WHERE id=?');
    foreach ($rows->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $du   = $duUtil($r['inicio_plan'], $r['prazo']);
        $meta = round((float)$r['qtd'] / $du, 2);
        $updMeta->execute([$meta, $r['id']]);
        $atualizados++;
    }

    return ['atualizados' => $atualizados];
}


// Equipes por atividade do catálogo, armazenadas por obra sem alterar o catálogo financeiro.
function cronograma_equipes_chave($empresa, $codigo) { return json_encode([trim($empresa), trim($codigo)], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }
function cronograma_equipes_doc() {
    $d = json_decode((string)sistema_ler('cronograma_equipes', '{"rev":0,"itens":{}}'), true);
    return is_array($d) && is_array($d['itens'] ?? null) ? $d : ['rev'=>0,'itens'=>[]];
}
function cronograma_equipes_ler(array $usuario) {
    $d = cronograma_equipes_doc(); $restrita = usuario_empresa_restrita($usuario);
    if ($restrita !== '') { foreach ($d['itens'] as $k=>$v) { $id = json_decode($k, true); if (!is_array($id) || mb_strtoupper(trim($id[0] ?? ''),'UTF-8') !== mb_strtoupper(trim($restrita),'UTF-8')) unset($d['itens'][$k]); } }
    $d['itens'] = (object)$d['itens']; return $d;
}
function cronograma_equipes_validar(array $corpo, array $catalogo, string $restrita = '') {
    $lista = $corpo['itens'] ?? null;
    if (!is_array($lista) || !$lista || count($lista)>3000) throw new ErroValidacao('Informe de 1 a 3000 atividades.');
    $permitidos=[]; foreach ($catalogo as $a) $permitidos[cronograma_equipes_chave((string)$a['empresa'],(string)$a['codigo'])]=true;
    $novos=[];
    foreach ($lista as $r) {
        if (!is_array($r) || !is_string($r['empresa'] ?? null) || !is_string($r['codigo'] ?? null)) throw new ErroValidacao('Atividade inválida.');
        $empresa=trim($r['empresa']); $codigo=trim($r['codigo']); $k=cronograma_equipes_chave($empresa,$codigo);
        if (!isset($permitidos[$k])) throw new ErroValidacao('Atividade não encontrada no catálogo desta obra. Recarregue a tela.');
        if ($restrita!=='' && mb_strtoupper(trim($restrita),'UTF-8')!==mb_strtoupper($empresa,'UTF-8')) throw new ErroValidacao('Só é permitido alterar o efetivo da sua empresa.');
        $n=$r['pessoas'] ?? null;
        if ($n!==null && (!is_numeric($n) || !is_finite((float)$n) || $n<0 || $n>10000 || floor((float)$n)!=(float)$n)) throw new ErroValidacao('Pessoas: informe inteiro de 0 a 10000 ou deixe em branco.');
        $e=$r['equipe'] ?? ''; if (!is_string($e) || mb_strlen(trim($e),'UTF-8')>100) throw new ErroValidacao('Nome da equipe inválido (máximo 100 caracteres).');
        if (isset($r['compartilhar']) && !is_bool($r['compartilhar'])) throw new ErroValidacao('Compartilhar equipe deve ser sim ou não.');
        $compartilhar = $r['compartilhar'] ?? (trim($e) !== '');
        if ($compartilhar && trim($e) === '') throw new ErroValidacao('Informe qual equipe será compartilhada.');
        $novos[$k]=['pessoas'=>$n===null?null:(int)$n,'equipe'=>$compartilhar?trim($e):'','compartilhar'=>$compartilhar,'constante'=>!empty($r['constante'])];
    }
    return $novos;
}
function acao_cronograma_equipes(array $corpo, array $usuario) {
    $d=cronograma_equipes_doc();
    if (!isset($corpo['rev']) || (int)$corpo['rev']!==(int)($d['rev']??0)) throw new ErroValidacao('Outra pessoa atualizou as equipes. Reabra a tela antes de salvar.');
    $novos=cronograma_equipes_validar($corpo,q('SELECT empresa, codigo FROM bm_atividades')->fetchAll(),usuario_empresa_restrita($usuario));
    foreach ($novos as $k=>$v) $d['itens'][$k]=$v;
    $d['rev']=(int)($d['rev']??0)+1;
    $d['atualizado_em']=(new DateTimeImmutable('now',new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    sistema_gravar('cronograma_equipes',json_encode($d,JSON_UNESCAPED_UNICODE));
    return ['salvos'=>count($novos),'config'=>cronograma_equipes_ler($usuario)];
}
