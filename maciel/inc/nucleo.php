<?php
// Núcleo do sistema: configuração, banco de dados, sessão e utilidades. Compatível com PHP 7.4+.

define('RAIZ', dirname(__DIR__));
define('ARQ_CONFIG', __DIR__ . '/config.php');

function config()
{
    static $c = null;
    if ($c === null && file_exists(ARQ_CONFIG)) {
        $c = require ARQ_CONFIG;
    }
    return $c;
}

function conectar(array $c)
{
    if ($c['driver'] === 'sqlite') {
        $pdo = new PDO('sqlite:' . $c['sqlite_arquivo']);
        $pdo->exec('PRAGMA journal_mode=WAL');
    } else {
        $porta = !empty($c['porta']) ? ';port=' . (int)$c['porta'] : '';
        $pdo = new PDO('mysql:host=' . $c['host'] . $porta . ';dbname=' . $c['banco'] . ';charset=utf8mb4', $c['usuario'], $c['senha']);
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    return $pdo;
}

function bd()
{
    static $pdo = null;
    if ($pdo === null) {
        $c = config();
        if (!$c) {
            throw new RuntimeException('Sistema não instalado. Acesse instalar.php.');
        }
        $pdo = conectar($c);
        garantir_esquema($pdo, $c);
    }
    return $pdo;
}

function q($sql, array $params = [])
{
    list($sql, $params) = aplicar_escopo_obra($sql, $params);
    $st = bd()->prepare($sql);
    $st->execute($params);
    return $st;
}

function tabelas_da_obra()
{
    return array_merge([
        'empresas', 'servicos', 'producao', 'metas', 'cliente', 'impactos', 'historico',
        'modelos_3d', 'm3d_grupos', 'm3d_elementos', 'm3d_apontamentos',   // modelo 3D / 4D: grandes, só carregados pela própria tela (modelo3d.php)
        'contas_pagar', 'contas_pagar_baixas'   // fora de tabelas_spec() de propósito: não vão no modelo que todo usuário recebe (têm salários)
    ], array_keys(tabelas_spec()));
}

// Acrescenta obra_id às consultas simples usadas pelo sistema. Assim, toda a
// lógica existente continua funcionando, mas enxerga somente a obra aberta.
function aplicar_escopo_obra($sql, array $params)
{
    $tabelas = implode('|', array_map(function ($t) { return preg_quote($t, '/'); }, tabelas_da_obra()));
    if (!preg_match('/^\s*(SELECT|INSERT|UPDATE|DELETE)\b/i', $sql, $op)) {
        return [$sql, $params];
    }
    if (!preg_match('/\b(?:FROM|INTO|UPDATE)\s+(`?(?:' . $tabelas . ')`?)\b/i', $sql, $m)) {
        return [$sql, $params];
    }
    $tabela = trim($m[1], '`');
    $obraId = obra_atual_id();
    if ($obraId <= 0) {
        throw new RuntimeException('Selecione uma obra antes de acessar os dados.');
    }
    if (strcasecmp($op[1], 'INSERT') === 0) {
        $sql = preg_replace('/(INSERT\s+INTO\s+`?' . preg_quote($tabela, '/') . '`?\s*)\(/i', '$1(obra_id, ', $sql, 1);
        $sql = preg_replace('/\bVALUES\s*\(/i', 'VALUES (?, ', $sql, 1);
        array_unshift($params, $obraId);
        return [$sql, $params];
    }
    $cond = 'obra_id = ?';
    if (preg_match('/\bWHERE\b/i', $sql)) {
        $sql = preg_replace('/\b(ORDER\s+BY|GROUP\s+BY|LIMIT)\b/i', ' AND ' . $cond . ' $1', $sql, 1, $n);
        if (!$n) {
            $sql .= ' AND ' . $cond;
        }
    } else {
        $sql = preg_replace('/\b(ORDER\s+BY|GROUP\s+BY|LIMIT)\b/i', ' WHERE ' . $cond . ' $1', $sql, 1, $n);
        if (!$n) {
            $sql .= ' WHERE ' . $cond;
        }
    }
    $params[] = $obraId;
    return [$sql, $params];
}

function tabelas_spec()
{
    return [
        'materiais' => ['codigo' => 'txt', 'material' => 'txt', 'unidade' => 'txt', 'tipo_material' => 'txt', 'local' => 'txt', 'etapa' => 'txt',
            'servico' => 'txt', 'empresa' => 'txt', 'coef' => 'num', 'saldo_inicial' => 'num', 'data_saldo' => 'data',
            'minimo' => 'num', 'fornecedor' => 'txt', 'prazo_reposicao' => 'num', 'obs' => 'txt'],
        'movimentos' => ['data' => 'data', 'codigo' => 'txt', 'tipo' => 'txt', 'quantidade' => 'num', 'documento' => 'txt',
            'empresa' => 'txt', 'obs' => 'txt'],
        'dp_efetivo' => ['data' => 'data', 'empresa' => 'txt', 'funcao' => 'txt', 'quantidade' => 'num', 'obs' => 'txt'],
        'equipamentos' => ['equipamento' => 'txt', 'tipo' => 'txt', 'locadora' => 'txt', 'cobranca' => 'txt', 'valor' => 'num',
            'consumo_lh' => 'num', 'situacao' => 'txt', 'responsavel' => 'txt', 'obs' => 'txt'],
        'usos' => ['data' => 'data', 'equipamento' => 'txt', 'empresa' => 'txt', 'uso' => 'txt', 'quantidade' => 'num',
            'custo' => 'num', 'litros' => 'num', 'preco_litro' => 'num', 'custo_combustivel' => 'num', 'operador' => 'txt',
            'obs' => 'txt', 'origem' => 'txt'],
        'bm_atividades' => ['codigo' => 'txt', 'empresa' => 'txt', 'item' => 'txt', 'item_desc' => 'txt', 'atividade' => 'txt',
            'unidade' => 'txt', 'qtd' => 'num', 'peso' => 'num', 'valor_qpc' => 'num', 'valor_rotula' => 'num',
            'controle' => 'txt', 'obs' => 'txt'],
        'bm_periodos' => ['empresa' => 'txt', 'bm' => 'num', 'corte' => 'data', 'obs' => 'txt', 'sinal_perc' => 'num'],
        'bm_apontamentos' => ['data' => 'data', 'empresa' => 'txt', 'codigo' => 'txt', 'quantidade' => 'num', 'obs' => 'txt'],
        'bm_deducoes' => ['empresa' => 'txt', 'bm' => 'num', 'data' => 'data', 'tipo' => 'txt', 'descricao' => 'txt',
            'valor' => 'num', 'contrato' => 'txt', 'percentual' => 'num'],
        'bm_fechamentos' => ['empresa' => 'txt', 'bm' => 'num', 'fechado_em' => 'data', 'competencia' => 'txt', 'equip' => 'num', 'comb' => 'num',
            'litros' => 'num', 'obs' => 'txt', 'alim' => 'num', 'desc_mes' => 'txt'],   // alim: alimentação do efetivo congelada no fechamento; desc_mes: mês (AAAA-MM) dos descontos de equipamento/alimentação (ambas criadas por garantir_coluna_bm_alim)
        'bm_fech_atividades' => ['empresa' => 'txt', 'bm' => 'num', 'codigo' => 'txt', 'item' => 'txt', 'realizado' => 'num',
            'qtd' => 'num', 'peso' => 'num', 'valor_qpc' => 'num', 'valor_rotula' => 'num'],
        'estoque_eventos' => ['data' => 'data', 'tipo' => 'txt', 'empresa' => 'txt', 'eixo' => 'txt',
            'letra' => 'txt', 'rua' => 'txt', 'faixa' => 'txt', 'n_joists' => 'num', 'viga_id' => 'txt', 'obs' => 'txt'],
        'estoque_remessas' => ['data' => 'data', 'codigo' => 'txt', 'descricao' => 'txt', 'quantidade' => 'num',
            'documento' => 'txt', 'fornecedor' => 'txt', 'obs' => 'txt'],
        'estoque_inventario' => ['data' => 'data', 'codigo' => 'txt', 'quantidade' => 'num',
            'responsavel' => 'txt', 'obs' => 'txt'],
        'apontamentos' => ['data' => 'data', 'empresa' => 'txt', 'tipo' => 'txt', 'rua' => 'txt', 'faixa' => 'txt',
            'eixo' => 'txt', 'letra' => 'txt', 'viga_id' => 'txt', 'qtd' => 'num', 'lanca_producao' => 'txt',
            'obs' => 'txt', 'slot' => 'num'],
        // Documentos do equipamento (ART, laudos, plano de manutenção, plano de rigging...): o arquivo fica em dados_obras/{obra}/equipamentos e só sai por equip_doc.php
        'equipamento_docs' => ['equip_id' => 'num', 'tipo' => 'txt', 'descricao' => 'txt', 'validade' => 'data', 'arquivo' => 'txt', 'nome' => 'txt', 'tam' => 'num', 'por' => 'txt', 'em' => 'txt'],
        // Relatório diário de obra (RDO): observações do dia e fotos com legenda (o arquivo fica em dados_obras/{obra}/rdo, servido por rdo_foto.php)
        'rdo_dias' => ['data' => 'data', 'clima' => 'txt', 'clima_manha' => 'txt', 'clima_tarde' => 'txt', 'obs_cliente' => 'longo', 'obs_gestao' => 'longo', 'por' => 'txt'],
        'rdo_fotos' => ['data' => 'data', 'arquivo' => 'txt', 'nome' => 'txt', 'legenda' => 'longo', 'ordem' => 'num', 'por' => 'txt', 'em' => 'txt'],
        // Qualidade: não conformidades por empresa, com local, responsável e fotos (arquivos em dados_obras/{obra}/qualidade, servidos por nc_foto.php)
        'nao_conformidades' => ['codigo' => 'txt', 'data' => 'data', 'empresa' => 'txt', 'titulo' => 'txt', 'descricao' => 'longo', 'local' => 'txt', 'responsavel' => 'txt',
            'gravidade' => 'txt', 'situacao' => 'txt', 'prazo' => 'data', 'acao' => 'longo', 'encerrada_em' => 'data', 'por' => 'txt', 'em' => 'txt',
            'respondida_em' => 'txt', 'respondida_por' => 'txt', 'validada_por' => 'txt', 'devolucao' => 'longo', 'ressalva' => 'longo'],   // ressalva: da gerenciadora ao aprovar (garantir_coluna_nc_ressalva)
        'nc_fotos' => ['nc_id' => 'num', 'tipo' => 'txt', 'arquivo' => 'txt', 'nome' => 'txt', 'legenda' => 'longo', 'ordem' => 'num', 'por' => 'txt', 'em' => 'txt', 'empresa' => 'txt'],
        // NC com mais de uma empresa (nao_conformidades.empresa = 'CMM|EJ'): a resposta de cada empresa fica aqui (NC de uma empresa só continua usando as colunas da própria NC)
        'nc_respostas' => ['nc_id' => 'num', 'empresa' => 'txt', 'acao' => 'longo', 'respondida_em' => 'txt', 'respondida_por' => 'txt', 'devolucao' => 'longo'],
        'cliente' => ['servico' => 'txt', 'qtd' => 'num', 'inicio_plan' => 'data', 'meta_dia' => 'num',
            'du_semana' => 'num', 'responsavel' => 'txt', 'obs' => 'txt', 'prazo' => 'data',
            'peso' => 'num', 'frente' => 'txt'],
    ];
}

// 14: impactos.setor (setor responsável) e usuarios.tema (tema de cada usuário). A versão precisa subir para o criar_esquema() rodar em bancos já instalados.
// 15: o serviço "TELHAR" passa a se chamar "Instalação de telhas" (nome do catálogo do BM, GLO-3.2.1-02) em todos os cadastros.
const ESQUEMA_VERSAO = 37;   // 37: modelo 3D / 4D (m3d_apontamentos é criada por garantir_modelo3d); 34: usuarios_obras.nivel (administrador, editor ou leitor DAQUELA obra) e obras.criador_id (o criador é sempre o administrador da obra); 33: usuarios.papel (admin_geral, admin_empresa, editor_empresa, editor_sistema); 32: não conformidade com mais de uma empresa (tabela nc_respostas e nc_fotos.empresa); 31: equipamento_docs (anexos do cadastro de equipamentos: ART, laudos, planos de manutenção e de rigging; arquivos em dados_obras/{obra}/equipamentos, servidos por equip_doc.php); 30: planos por EMPRESA (organizacoes, organizacoes_pagamentos; planos_assinatura com nível, preço mensal/anual, limite de usuários e áreas; usuarios.organizacao_id/admin_organizacao e obras.organizacao_id); 29: tabelas contas_pagar, contas_pagar_baixas (Financeiro › Contas a pagar) e planos_assinatura, assinaturas, assinaturas_pagamentos (planos e limite de obras por usuário); 28: usuarios_obras.admin_obra (quem cria uma obra é o administrador DELA, sem acesso total ao sistema); 27: bm_periodos.sinal_perc (% de sinal de contrato de cada BM, em Períodos e deduções); 26: Qualidade com resposta da empresa e validação (situações aberta/respondida/concluida; nc_fotos.tipo antes/depois); 25: tabelas nao_conformidades e nc_fotos (área Qualidade); 24: rdo_dias.clima_manha e clima_tarde (clima do RDO por período); 23: tarefas_msgs (conversa e arquivos da aba Tarefas); 22: obras.origem_obra_id e obras.empresa_vinculada (obra própria da empresa)
const NOME_INSTALACAO_TELHAS = 'Instalação de telhas';

// Instalações antigas ganham as tabelas novas (ex.: medição BM) sem precisar reinstalar.
function garantir_esquema(PDO $pdo, array $c)
{
    try {
        $v = $pdo->query("SELECT valor FROM sistema WHERE chave = 'esquema'")->fetchColumn();
    } catch (Exception $e) {
        return;
    }
    if ((int)$v >= ESQUEMA_VERSAO) {
        return;
    }
    criar_esquema($pdo, $c['driver']);
    garantir_multiobra($pdo, $c['driver']);
    if ((int)$v < 13) {
        corrigir_dados_v13($pdo);
    }
    if ((int)$v < 15) {
        renomear_telhar_v15($pdo);
    }
    if ((int)$v < 26) {   // Qualidade: as situações antigas (em tratamento/encerrada) viram aguardando resposta/concluída
        $pdo->exec("UPDATE nao_conformidades SET situacao = 'aberta' WHERE situacao = 'tratamento'");
        $pdo->exec("UPDATE nao_conformidades SET situacao = 'concluida' WHERE situacao = 'encerrada'");
    }
    $pdo->prepare("DELETE FROM sistema WHERE chave = 'esquema'")->execute();
    $pdo->prepare("INSERT INTO sistema (chave, valor) VALUES ('esquema', ?)")->execute([(string)ESQUEMA_VERSAO]);
}

// Esquema 13: Eclusa (item 3.3.1 do BM, estrutura metálica para cobertura da eclusa) passa a ter 18 joists, não 11,
// na pré-montagem (EJ-3.3.1-02) e na instalação (EJ-3.3.1-03). A correção roda uma vez e só mexe no que ainda vale 11:
// catálogo do BM e, se existirem com 11, o escopo da grade de produção e o cadastro de metas do cliente.
// BMs já fechados guardam a quantidade congelada (bm_fech_atividades) e não mudam.
function corrigir_dados_v13(PDO $pdo)
{
    try {
        $pdo->exec("UPDATE bm_atividades SET qtd = 18 WHERE empresa = 'EJ' AND item = '3.3.1' AND qtd = 11
            AND codigo IN ('EJ-3.3.1-02', 'EJ-3.3.1-03')");
        $pdo->exec("UPDATE servicos SET escopo = 18 WHERE escopo = 11 AND frente = 'ECLUSA'
            AND (nome LIKE '%JOIST%' OR nome LIKE '%PREMONT%' OR nome LIKE '%PRÉ-MONT%')
            AND empresa_id IN (SELECT id FROM empresas WHERE nome = 'EJ')");
        $pdo->exec("UPDATE cliente SET qtd = 18 WHERE qtd = 11 AND frente = 'ECLUSA'
            AND (servico LIKE '%JOIST%' OR servico LIKE '%PREMONT%' OR servico LIKE '%PRÉ-MONT%')");
    } catch (Exception $e) {
        // tabela ainda inexistente em instalação muito antiga: nada a corrigir
    }
}

// Esquema 15: troca o nome "TELHAR" (qualquer caixa) por "Instalação de telhas" nas tabelas com nome de serviço e nos JSON guardados
// (planos 5W2H, contratos do cliente, planilha de estoque...). Nos JSON a troca é no texto, só quando "telhar" é o valor inteiro ou uma
// parte de uma chave separada por "|" (ex.: "GALPÃO F1 – COBERTURA|TELHAR|1"), para não mudar objetos vazios nem outros campos.
function renomear_telhar_v15(PDO $pdo)
{
    foreach ([['servicos', 'nome'], ['metas', 'servico'], ['cliente', 'servico'], ['impactos', 'servico'], ['materiais', 'servico']] as [$tabela, $col]) {
        try {
            $pdo->prepare("UPDATE `$tabela` SET `$col` = ? WHERE UPPER(TRIM(`$col`)) = 'TELHAR'")->execute([NOME_INSTALACAO_TELHAS]);
        } catch (Throwable $e) {
            // tabela ou coluna inexistente nesta instalação: nada a renomear
        }
    }
    $troca = function ($texto) {
        return preg_replace('/(?<=["|])telhar(?=["|])/iu', NOME_INSTALACAO_TELHAS, $texto);
    };
    foreach ([['obra_config', 'obra_id, chave'], ['sistema', 'chave']] as [$tabela, $cols]) {
        try {
            $lista = explode(', ', $cols);
            $linhas = $pdo->query("SELECT $cols, valor FROM `$tabela` WHERE valor LIKE '%telhar%'")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($linhas as $l) {
                $novo = $troca((string)$l['valor']);
                if ($novo === $l['valor']) {
                    continue;
                }
                $onde = implode(' AND ', array_map(function ($c) { return "$c = ?"; }, $lista));
                $params = [$novo];
                foreach ($lista as $c) {
                    $params[] = $l[$c];
                }
                $pdo->prepare("UPDATE `$tabela` SET valor = ? WHERE $onde")->execute($params);
            }
        } catch (Throwable $e) {
            // tabela ainda inexistente: nada a renomear
        }
    }
}

// Tarefas a fazer (aba fixa de abertura): globais do sistema, atribuídas a usuários; não dependem da obra aberta.
function tarefas_sql($pk, $longo, $fim)
{
    return "CREATE TABLE IF NOT EXISTS tarefas (id $pk, titulo VARCHAR(200) NOT NULL, descricao $longo NULL,
        criado_por INT NOT NULL, responsavel_id INT NOT NULL, data_inicio DATE NULL, data_fim DATE NULL,
        aviso_dias INT NOT NULL DEFAULT 2, prioridade VARCHAR(10) NOT NULL DEFAULT 'normal', status VARCHAR(15) NOT NULL DEFAULT 'pendente',
        retorno $longo NULL, concluida_em VARCHAR(19) NULL, criado_em VARCHAR(19) NOT NULL, atualizado_em VARCHAR(19) NULL,
        codigo VARCHAR(20) NULL, iniciada_em VARCHAR(19) NULL)$fim";
}
// Conversa entre os usuários na aba Tarefas: tarefa_id = 0 é o mural da equipe (todos veem); senão é a conversa de uma tarefa. Cada mensagem pode levar um arquivo.
function tarefas_msgs_sql($pk, $longo, $fim)
{
    return "CREATE TABLE IF NOT EXISTS tarefas_msgs (id $pk, tarefa_id INT NOT NULL DEFAULT 0, usuario_id INT NOT NULL, autor VARCHAR(100) NOT NULL,
        texto $longo NULL, arquivo VARCHAR(60) NULL, arquivo_nome VARCHAR(200) NULL, arquivo_tipo VARCHAR(100) NULL, arquivo_tam BIGINT NULL, criado_em VARCHAR(19) NOT NULL)$fim";
}
// Até qual mensagem cada usuário já leu em cada conversa (tarefa_id 0 = mural): é o que acende o ícone de chat no topo.
function tarefas_lidas_sql($pk, $longo, $fim)
{
    return "CREATE TABLE IF NOT EXISTS tarefas_lidas (usuario_id INT NOT NULL, tarefa_id INT NOT NULL, ultimo_id INT NOT NULL DEFAULT 0, PRIMARY KEY (usuario_id, tarefa_id))$fim";
}
// Documentos enviados para a importação automática de uma obra nova (IFC, fixadores, cronograma, orçamento, projetos).
function importacao_sql($pk, $longo, $fim)
{
    return "CREATE TABLE IF NOT EXISTS obra_documentos (id $pk, obra_id INT NOT NULL, tipo VARCHAR(20) NOT NULL, nome_original VARCHAR(255) NOT NULL,
        arquivo VARCHAR(255) NOT NULL, tamanho BIGINT NOT NULL DEFAULT 0, sha256 VARCHAR(64) NULL, status VARCHAR(15) NOT NULL DEFAULT 'recebido',
        mensagens $longo NULL, resumo $longo NULL, profunda_status VARCHAR(15) NULL, profunda $longo NULL, enviado_por INT NULL, enviado_em VARCHAR(19) NOT NULL)$fim";
}
// Quem entra na conversa: o mural (tarefa 0) é de todos os usuários; a conversa de uma tarefa é de quem criou, de quem recebeu e do administrador.
function tarefa_conversa_acesso(array $u, $tarefaId)
{
    $tarefaId = (int)$tarefaId;
    if ($tarefaId === 0) {
        return true;
    }
    $t = q_global('SELECT criado_por, responsavel_id FROM tarefas WHERE id = ?', [$tarefaId])->fetch();
    if (!$t) {
        return false;
    }
    return ($u['perfil'] ?? '') === 'admin' || (int)$t['criado_por'] === (int)$u['id'] || (int)$t['responsavel_id'] === (int)$u['id'];
}
// ---- Quem pode enviar tarefa para quem (2026-10-26): usuário da Rótula (perfil admin ou sem empresa) envia para todos;
// usuário de empresa só envia para a própria empresa e para a Rótula, nunca para outra empresa terceira.
function tarefa_usuario_rotula(array $u)
{
    if(($u['perfil']??'')==='admin')return true;
    $v=usuario_identidade_empresa($u);
    return $v['vinculada'] && identidade_tem_estrutura() && q_global('SELECT tipo FROM organizacao_estrutura WHERE organizacao_id=?',[$v['organizacao_id']])->fetchColumn()==='GERENCIADORA';
}
function tarefa_destinos(array $u)
{
    return tarefa_destinos_por_empresa($u);
}
// Marca a conversa como lida (até a última mensagem dela) para o usuário; nunca volta para trás.
function tarefa_marcar_lida($uid, $tarefaId, $ultimoId)
{
    $uid = (int)$uid; $tarefaId = (int)$tarefaId; $ultimoId = (int)$ultimoId;
    if ($ultimoId <= 0) { return; }
    $at = q_global('SELECT ultimo_id FROM tarefas_lidas WHERE usuario_id = ? AND tarefa_id = ?', [$uid, $tarefaId])->fetch();
    if (!$at) {
        q_global('INSERT INTO tarefas_lidas (usuario_id, tarefa_id, ultimo_id) VALUES (?, ?, ?)', [$uid, $tarefaId, $ultimoId]);
    } elseif ((int)$at['ultimo_id'] < $ultimoId) {
        q_global('UPDATE tarefas_lidas SET ultimo_id = ? WHERE usuario_id = ? AND tarefa_id = ?', [$ultimoId, $uid, $tarefaId]);
    }
}
// ---- Validação do RDO (2026-10-26): só o administrador valida / retira a validação; dia validado trava clima, observações e fotos ----
// sistema.rdo_validados (por obra) = { "2026-10-14": { "por": "Felipe", "login": "admin", "em": "2026-10-15 08:10:00" } }
function rdo_validados()
{
    $d = json_decode((string)sistema_ler('rdo_validados', '{}'), true);
    return is_array($d) ? $d : [];
}
function rdo_dia_validacao($data)
{
    $v = rdo_validados();
    return isset($v[$data]) && is_array($v[$data]) ? $v[$data] : null;
}
function rdo_mensagem_travado($data, array $v)
{
    return 'O RDO de ' . tarefa_data_br($data) . ' está VALIDADO por ' . ($v['por'] ?? '—') . ' e travado para envio e edição. Só o administrador pode retirar a validação.';
}

// ---- E-mail das tarefas (2026-10-26): tarefa enviada, tarefa respondida e mensagem na conversa --------------------
function tarefa_data_br($d)
{
    return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string)$d, $m) ? "$m[3]/$m[2]/$m[1]" : '—';
}

// Manda o aviso ao e-mail de cadastro de cada destinatário (menos o autor da ação). O envio acontece DEPOIS de a
// resposta ir para a tela (não atrasa o clique). Devolve frases curtas para a tela: quem recebeu e quem ficou sem aviso.
// $t = linha de `tarefas`; $evento = 'enviada' | 'resposta' | 'mensagem'; $extra = linhas de detalhe do evento.
function tarefa_notificar(array $t, array $autor, $evento, array $extra, array $ids = null)
{
    $avisos = [];
    $ids = $ids ?? [(int)$t['criado_por'], (int)$t['responsavel_id']];
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids), function ($i) use ($autor) { return $i && $i !== (int)$autor['id']; })));
    if (!$ids) {
        return $avisos;   // lembrete pessoal: ninguém recebe, nem a gestão
    }
    $avisados = [];
    garantir_preferencias_usuario();
    $sistema = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $link = url_base_sistema() . '/index.php?aba=tarefas';
    $assuntos = ['enviada' => 'Nova tarefa para você', 'resposta' => 'Resposta na tarefa', 'mensagem' => 'Nova mensagem na tarefa'];
    $intros = ['enviada' => '%s enviou uma tarefa para você.', 'resposta' => '%s respondeu a tarefa.', 'mensagem' => '%s escreveu na conversa da tarefa.'];
    foreach ($ids as $uid) {
        $d = q_global('SELECT id, nome, email, email_tarefas, ativo FROM usuarios WHERE id = ?', [$uid])->fetch();
        if (!$d || (int)$d['ativo'] !== 1) { continue; }
        if (($d['email_tarefas'] ?? '') === '0') { continue; }   // a própria pessoa desligou os avisos
        if (!filter_var((string)$d['email'], FILTER_VALIDATE_EMAIL)) {
            $avisos[] = $d['nome'] . ' não tem e-mail cadastrado (Configurações › Meu perfil) — ficou sem aviso por e-mail';
            continue;
        }
        $linhas = ['Olá, ' . $d['nome'] . '.', '', sprintf($intros[$evento], $autor['nome']), '',
            'Código: ' . ($t['codigo'] ?: '—'), 'Tarefa: ' . $t['titulo']];
        foreach ($extra as $l) { $linhas[] = $l; }
        $linhas[] = 'Prazo: ' . tarefa_data_br($t['data_inicio']) . ' a ' . tarefa_data_br($t['data_fim']) . ' · prioridade ' . ($t['prioridade'] ?: 'normal');
        array_push($linhas, '', 'Abrir no sistema: ' . $link, '',
            'Para não receber estes avisos, desligue em Configurações › Avisos por e-mail.');
        $assunto = $assuntos[$evento] . ' ' . ($t['codigo'] ?: '') . ' - ' . $sistema;
        $para = (string)$d['email'];
        $msg = implode("\n", $linhas);
        $nomeDest = $d['nome'];
        register_shutdown_function(function () use ($para, $assunto, $msg, $nomeDest, $evento, $t) {
            if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); }
            try {
                $ok = enviar_email_sistema($para, $assunto, $msg, false);   // a gestão recebe o aviso próprio abaixo
                registrar_global('email_tarefa', ['evento' => $evento, 'tarefa' => $t['codigo'] ?? null, 'para' => $nomeDest, 'ok' => (bool)$ok]);
            } catch (Throwable $e) { /* falha de e-mail nunca atrapalha a tarefa */ }
        });
        $avisos[] = 'e-mail enviado para ' . $d['nome'];
        $avisados[] = $d['nome'];
    }
    // caixa da gestão: um aviso por evento, mesmo que ninguém mais tenha recebido
    $nomes = [];
    foreach (array_unique([(int)$t['criado_por'], (int)$t['responsavel_id']]) as $i) {
        $nomes[$i] = (string)q_global('SELECT nome FROM usuarios WHERE id = ?', [$i])->fetchColumn();
    }
    $gl = [str_replace(' para você', '', sprintf($intros[$evento], $autor['nome'])), '', 'Código: ' . ($t['codigo'] ?: '—'), 'Tarefa: ' . $t['titulo'],
        'Criada por: ' . ($nomes[(int)$t['criado_por']] ?: '—') . ' · responsável: ' . ($nomes[(int)$t['responsavel_id']] ?: '—')];
    foreach ($extra as $l) { $gl[] = $l; }
    $gl[] = 'Prazo: ' . tarefa_data_br($t['data_inicio']) . ' a ' . tarefa_data_br($t['data_fim']) . ' · prioridade ' . ($t['prioridade'] ?: 'normal');
    $gl[] = '';
    $gl[] = $avisados ? 'Avisados por e-mail: ' . implode(', ', $avisados) : 'Ninguém mais recebeu este aviso por e-mail.';
    $gl[] = 'Abrir no sistema: ' . $link;
    if (function_exists('email_gestao_evento')) { email_gestao_evento((['enviada' => 'Tarefa enviada', 'resposta' => 'Tarefa respondida', 'mensagem' => 'Mensagem na tarefa'][$evento] ?? 'Tarefa') . ' ' . ($t['codigo'] ?: '') . ' · ' . $autor['nome'], $gl, 'tarefa'); }
    return $avisos;
}

// Pasta dos arquivos da conversa (global, fora do Git e fechada ao público: só sai por tarefa_arquivo.php, com login).
function tarefas_arquivos_dir()
{
    $base = __DIR__ . '/../dados_obras';
    if (!is_dir($base)) {
        @mkdir($base, 0755, true);
    }
    if (!is_file($base . '/.htaccess')) {
        @file_put_contents($base . '/.htaccess', "Require all denied\nOptions -Indexes\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    }
    $d = $base . '/_tarefas';
    if (!is_dir($d)) {
        @mkdir($d, 0755, true);
    }
    return $d;
}
// Código da tarefa: TAR-AAAA-NNNN (ano de criação em Brasília + número seguido dentro do ano). Nasce junto com a tarefa.
function tarefa_novo_codigo($ano)
{
    $ano = preg_match('/^\d{4}$/', (string)$ano) ? (string)$ano : date('Y');
    $ultimo = q_global('SELECT codigo FROM tarefas WHERE codigo LIKE ? ORDER BY codigo DESC LIMIT 1', ["TAR-$ano-%"])->fetchColumn();
    $n = $ultimo ? (int)substr((string)$ultimo, -4) : 0;
    return sprintf('TAR-%s-%04d', $ano, $n + 1);
}
// Tarefas de antes do código ganham o delas, na ordem de criação.
function tarefas_codigos_pendentes()
{
    $sem = q_global('SELECT id, criado_em FROM tarefas WHERE codigo IS NULL OR codigo = ? ORDER BY id', [''])->fetchAll();
    foreach ($sem as $t) {
        q_global('UPDATE tarefas SET codigo = ? WHERE id = ?', [tarefa_novo_codigo(substr((string)$t['criado_em'], 0, 4)), (int)$t['id']]);
    }
}
function garantir_tarefas()
{
    static $ok = false;
    if ($ok) {
        return;
    }
    $driver = config()['driver'] ?? 'mysql';
    bd()->exec(tarefas_sql($driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY',
        $driver === 'mysql' ? 'MEDIUMTEXT' : 'TEXT', $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''));
    foreach (['codigo' => 'VARCHAR(20) NULL', 'iniciada_em' => 'VARCHAR(19) NULL'] as $col => $def) {   // tabela criada antes do código da tarefa
        try {
            bd()->query("SELECT $col FROM tarefas LIMIT 1")->fetchAll();
        } catch (Throwable $e) {
            bd()->exec("ALTER TABLE tarefas ADD COLUMN $col $def");
        }
    }
    tarefas_codigos_pendentes();
    bd()->exec(tarefas_lidas_sql($driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY',
        $driver === 'mysql' ? 'MEDIUMTEXT' : 'TEXT', $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''));
    bd()->exec(tarefas_msgs_sql($driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY',
        $driver === 'mysql' ? 'MEDIUMTEXT' : 'TEXT', $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''));
    foreach(['organizacao_id'=>'INT NULL','empresa_snapshot'=>'VARCHAR(120) NULL'] as $col=>$def){
        try{bd()->query("SELECT $col FROM tarefas_msgs LIMIT 1")->fetchAll();}
        catch(Throwable $e){bd()->exec("ALTER TABLE tarefas_msgs ADD COLUMN $col $def");}
    }
    $ok = true;
}

function criar_esquema(PDO $pdo, $driver)
{
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    $tipos = ['txt' => 'VARCHAR(255) NULL', 'longo' => 'TEXT NULL', 'num' => 'DOUBLE NULL', 'data' => 'DATE NULL'];
    $longo = $driver === 'mysql' ? 'MEDIUMTEXT' : 'TEXT';
    $sql = [
        "CREATE TABLE IF NOT EXISTS sistema (chave VARCHAR(50) PRIMARY KEY, valor $longo NULL)$fim",
        "CREATE TABLE IF NOT EXISTS usuarios (id $pk, nome VARCHAR(100) NOT NULL, login VARCHAR(50) NOT NULL UNIQUE,
            senha VARCHAR(255) NOT NULL, perfil VARCHAR(20) NOT NULL, empresa VARCHAR(100) NULL, email VARCHAR(150) NULL, ativo INT NOT NULL DEFAULT 1)$fim",
        "CREATE TABLE IF NOT EXISTS empresas (id $pk, aba VARCHAR(100) NOT NULL, nome VARCHAR(100) NOT NULL,
            col_obs VARCHAR(5) NULL, ordem INT NOT NULL DEFAULT 0)$fim",
        "CREATE TABLE IF NOT EXISTS servicos (id $pk, empresa_id INT NOT NULL, col VARCHAR(5) NOT NULL, nome VARCHAR(150) NOT NULL,
            frente VARCHAR(150) NULL, id_crono VARCHAR(50) NULL, escopo DOUBLE NULL, ordem INT NOT NULL DEFAULT 0)$fim",
        "CREATE TABLE IF NOT EXISTS producao (empresa_id INT NOT NULL, data DATE NOT NULL, col VARCHAR(5) NOT NULL,
            valor_num DOUBLE NULL, valor_txt VARCHAR(255) NULL, PRIMARY KEY (empresa_id, data, col))$fim",
        "CREATE TABLE IF NOT EXISTS metas (id $pk, empresa VARCHAR(100) NOT NULL, servico VARCHAR(150) NOT NULL,
            inicio DATE NOT NULL, fim DATE NOT NULL, corte DATE NULL, meta_dia DOUBLE NOT NULL DEFAULT 0,
            du DOUBLE NOT NULL DEFAULT 0, gap DOUBLE NOT NULL DEFAULT 0)$fim",
        "CREATE TABLE IF NOT EXISTS cliente (id $pk, servico VARCHAR(150) NOT NULL, qtd DOUBLE NULL, inicio_plan DATE NULL,
            meta_dia DOUBLE NULL, du_semana DOUBLE NULL, responsavel VARCHAR(100) NULL, obs VARCHAR(255) NULL,
            prazo DATE NULL, peso DOUBLE NULL, frente VARCHAR(150) NULL)$fim",
        "CREATE TABLE IF NOT EXISTS impactos (id $pk, data VARCHAR(20) NULL, servico VARCHAR(150) NULL, empresas VARCHAR(255) NULL, motivo TEXT NULL,
            solucionado VARCHAR(20) NULL, tempo VARCHAR(50) NULL, quando VARCHAR(100) NULL, paralisacao TEXT NULL, setor VARCHAR(100) NULL)$fim",
        "CREATE TABLE IF NOT EXISTS historico (id $pk, quando VARCHAR(19) NOT NULL, usuario VARCHAR(50) NULL,
            acao VARCHAR(50) NOT NULL, detalhe TEXT NULL)$fim",
        "CREATE TABLE IF NOT EXISTS obras (id $pk, nome VARCHAR(150) NOT NULL, codigo VARCHAR(50) NULL,
            cliente VARCHAR(150) NULL, cidade VARCHAR(150) NULL, data_inicio DATE NULL, data_fim DATE NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'ativa', cor_primaria VARCHAR(20) NULL,
            cor_secundaria VARCHAR(20) NULL, logo $longo NULL, criado_em VARCHAR(19) NOT NULL)$fim",
        "CREATE TABLE IF NOT EXISTS usuarios_obras (usuario_id INT NOT NULL, obra_id INT NOT NULL,
            PRIMARY KEY (usuario_id, obra_id))$fim",
        "CREATE TABLE IF NOT EXISTS usuarios_modulos (usuario_id INT NOT NULL, modulo VARCHAR(30) NOT NULL, permitido INT NOT NULL DEFAULT 1,
            PRIMARY KEY (usuario_id, modulo))$fim",
        "CREATE TABLE IF NOT EXISTS redefinicoes_senha (id $pk, usuario_id INT NOT NULL, token_hash VARCHAR(128) NOT NULL, expira_em VARCHAR(19) NOT NULL, usado_em VARCHAR(19) NULL, criado_em VARCHAR(19) NOT NULL, ip VARCHAR(64) NULL)$fim",
        "CREATE TABLE IF NOT EXISTS obra_config (obra_id INT NOT NULL, chave VARCHAR(50) NOT NULL, valor $longo NULL,
            PRIMARY KEY (obra_id, chave))$fim",
        "CREATE TABLE IF NOT EXISTS config_global (chave VARCHAR(50) PRIMARY KEY, valor $longo NULL)$fim",
        tarefas_sql($pk, $longo, $fim),
        contas_pagar_sql($pk, $longo, $fim),
        contas_pagar_baixas_sql($pk, $fim),
        modelos_3d_sql($pk, $fim),
        m3d_grupos_sql($pk, $longo, $fim),
        m3d_elementos_sql($fim),
        m3d_apontamentos_sql($pk, $fim),
        planos_sql($pk, $longo, $fim),
        organizacoes_sql($pk, $longo, $fim),
        organizacoes_pagamentos_sql($pk, $fim),
        tarefas_msgs_sql($pk, $longo, $fim),
        tarefas_lidas_sql($pk, $longo, $fim),
        importacao_sql($pk, $longo, $fim),
        "CREATE TABLE IF NOT EXISTS auditoria_global (id $pk, quando VARCHAR(19) NOT NULL, usuario VARCHAR(50) NULL,
            acao VARCHAR(50) NOT NULL, detalhe TEXT NULL)$fim",
    ];
    foreach (tabelas_spec() as $nome => $campos) {
        $cols = [];
        foreach ($campos as $campo => $tipo) {
            $cols[] = "$campo " . $tipos[$tipo];
        }
        $sql[] = "CREATE TABLE IF NOT EXISTS $nome (id $pk, " . implode(', ', $cols) . ")$fim";
    }
    foreach ($sql as $s) {
        $pdo->exec($s);
    }
    garantir_multiobra($pdo, $driver);
    garantir_autenticacao_estendida($pdo, $driver);
    garantir_obras_detalhes($pdo, $driver);
    garantir_usuarios_obras_admin($pdo, $driver);
    garantir_coluna_bm_alim($pdo, $driver);
    garantir_coluna_nc_ressalva($pdo, $driver);
    if (!in_array('papel', colunas_tabela($pdo, $driver, 'usuarios'), true)) {   // papel do usuário (administrador geral, da empresa, editor da empresa ou do sistema)
        $pdo->exec("ALTER TABLE usuarios ADD COLUMN papel VARCHAR(20) NULL");
    }
    garantir_organizacoes($pdo, $driver);   // planos por empresa: vínculo de usuários e obras com a empresa
    if (!in_array('importacao', colunas_tabela($pdo, $driver, 'obras'), true)) {   // fase da importação automática (rascunho, aguardando_leitura…); vazio = obra comum
        $pdo->exec("ALTER TABLE obras ADD COLUMN importacao VARCHAR(25) NULL");
    }
    if (!in_array('empresas', colunas_tabela($pdo, $driver, 'impactos'), true)) {
        $pdo->exec("ALTER TABLE impactos ADD COLUMN empresas VARCHAR(255) NULL");
    }
    if (!in_array('setor', colunas_tabela($pdo, $driver, 'impactos'), true)) {   // setor responsável pelo impacto (ranking do relatório)
        $pdo->exec("ALTER TABLE impactos ADD COLUMN setor VARCHAR(100) NULL");
    }
    foreach (impactos_colunas_solucao() as $col => $tipo) {   // como foi solucionado, por quem e quando foi registrado
        if (!in_array($col, colunas_tabela($pdo, $driver, 'impactos'), true)) {
            $pdo->exec("ALTER TABLE impactos ADD COLUMN $col $tipo");
        }
    }
    // instalações antigas: acrescenta as colunas que as tabelas ganharam depois
    foreach (tabelas_spec() as $nome => $campos) {
        $existentes = [];
        if ($driver === 'sqlite') {
            foreach ($pdo->query("PRAGMA table_info($nome)") as $r) {
                $existentes[] = $r['name'];
            }
        } else {
            foreach ($pdo->query("SHOW COLUMNS FROM $nome") as $r) {
                $existentes[] = $r['Field'];
            }
        }
        foreach ($campos as $campo => $tipo) {
            if (!in_array($campo, $existentes, true)) {
                $pdo->exec("ALTER TABLE $nome ADD COLUMN $campo " . $tipos[$tipo]);
            }
        }
    }
}


// Dados cadastrais da obra (todos opcionais no banco; nome e responsável são exigidos na tela/rota de obras.php).
function obras_colunas_detalhe()
{
    return ['responsavel' => 'VARCHAR(150) NULL', 'responsavel_cliente' => 'VARCHAR(150) NULL', 'encarregado' => 'VARCHAR(150) NULL',
        'endereco' => 'VARCHAR(255) NULL', 'valor_contrato' => 'DOUBLE NULL', 'duracao_meses' => 'DOUBLE NULL', 'contrato_numero' => 'VARCHAR(80) NULL',
        'art' => 'VARCHAR(80) NULL', 'area_m2' => 'DOUBLE NULL', 'telefone' => 'VARCHAR(50) NULL', 'email' => 'VARCHAR(150) NULL', 'observacoes' => 'TEXT NULL',
        'origem_obra_id' => 'INT NULL', 'empresa_vinculada' => 'VARCHAR(100) NULL'];   // obra própria de uma empresa terceirizada: obra de origem e empresa (inc/obra_empresa.php)
}

function impactos_colunas_solucao()
{
    return ['solucao' => 'TEXT NULL', 'solucionado_por' => 'VARCHAR(150) NULL', 'solucionado_em' => 'VARCHAR(19) NULL'];
}

// Administrador de UMA obra (quem a criou): controla só ela, sem o acesso total do sistema (que é do perfil admin).
function garantir_usuarios_obras_admin(PDO $pdo, $driver)
{
    if (!in_array('admin_obra', colunas_tabela($pdo, $driver, 'usuarios_obras'), true)) {
        $pdo->exec('ALTER TABLE usuarios_obras ADD COLUMN admin_obra INT NOT NULL DEFAULT 0');
    }
    if (!in_array('nivel', colunas_tabela($pdo, $driver, 'usuarios_obras'), true)) {   // nível do usuário NESTA obra: admin, editor ou leitor
        $pdo->exec('ALTER TABLE usuarios_obras ADD COLUMN nivel VARCHAR(10) NULL');
        $pdo->exec("UPDATE usuarios_obras SET nivel = 'admin' WHERE admin_obra = 1");
    }
    if (!in_array('criador_id', colunas_tabela($pdo, $driver, 'obras'), true)) {   // quem criou a obra (sempre administrador dela)
        $pdo->exec('ALTER TABLE obras ADD COLUMN criador_id INT NULL');
    }
}

// Nível do usuário NA OBRA: 'admin' (administrador da obra), 'editor' ou 'leitor'. Sem nível gravado, vale o perfil do cadastro.
function usuario_nivel_na_obra(array $u, $obraId = null)
{
    if (usuario_admin_da_obra($u, $obraId)) { return 'admin'; }
    $obraId = (int)($obraId ?? obra_atual_id());
    try {
        $n = q_global('SELECT nivel FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$u['id'], $obraId])->fetchColumn();
    } catch (Throwable $e) { $n = null; }
    if (in_array($n, ['editor', 'leitor'], true)) { return $n; }
    return ($u['perfil'] ?? '') === 'leitura' ? 'leitor' : 'editor';
}

// Liga o usuário à obra com o nível dado (admin mantém admin_obra = 1). Idempotente.
function obra_ligar_usuario($uid, $obraId, $nivel)
{
    $nivel = in_array($nivel, ['admin', 'editor', 'leitor'], true) ? $nivel : 'editor';
    $adm = $nivel === 'admin' ? 1 : 0;
    if (q_global('SELECT 1 FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$uid, (int)$obraId])->fetchColumn()) {
        q_global('UPDATE usuarios_obras SET admin_obra = ?, nivel = ? WHERE usuario_id = ? AND obra_id = ?', [$adm, $nivel, (int)$uid, (int)$obraId]);
    } else {
        q_global('INSERT INTO usuarios_obras (usuario_id, obra_id, admin_obra, nivel) VALUES (?, ?, ?, ?)', [(int)$uid, (int)$obraId, $adm, $nivel]);
    }
}

function garantir_obras_detalhes(PDO $pdo, $driver)
{
    $existentes = colunas_tabela($pdo, $driver, 'obras');
    foreach (obras_colunas_detalhe() as $col => $tipo) {
        if (!in_array($col, $existentes, true)) {
            $pdo->exec("ALTER TABLE obras ADD COLUMN $col $tipo");
        }
    }
}

function garantir_autenticacao_estendida(PDO $pdo, $driver)
{
    $fim = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    if (!in_array('email', colunas_tabela($pdo, $driver, 'usuarios'), true)) {
        $pdo->exec("ALTER TABLE usuarios ADD COLUMN email VARCHAR(150) NULL");
    }
    if (!in_array('tema', colunas_tabela($pdo, $driver, 'usuarios'), true)) {   // tema visual de cada usuário: light | dark | space (vazio = automático)
        $pdo->exec("ALTER TABLE usuarios ADD COLUMN tema VARCHAR(20) NULL");
    }
    if (!in_array('menu_pos', colunas_tabela($pdo, $driver, 'usuarios'), true)) {   // posição do menu de cada usuário: lateral | topo (vazio = lateral)
        $pdo->exec("ALTER TABLE usuarios ADD COLUMN menu_pos VARCHAR(10) NULL");
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS redefinicoes_senha (id $pk, usuario_id INT NOT NULL, token_hash VARCHAR(128) NOT NULL, expira_em VARCHAR(19) NOT NULL, usado_em VARCHAR(19) NULL, criado_em VARCHAR(19) NOT NULL, ip VARCHAR(64) NULL)$fim");
    $temIndice = false;
    if ($driver === 'sqlite') {
        foreach ($pdo->query("PRAGMA index_list(redefinicoes_senha)") as $r) { if ($r['name'] === 'idx_redef_senha_token') { $temIndice = true; break; } }
    } else {
        $st = $pdo->prepare("SHOW INDEX FROM redefinicoes_senha WHERE Key_name = ?");
        $st->execute(['idx_redef_senha_token']);
        $temIndice = (bool)$st->fetch();
    }
    if (!$temIndice) {
        $pdo->exec("CREATE INDEX idx_redef_senha_token ON redefinicoes_senha (token_hash)");
    }
}

// bm_fechamentos.alim (alimentação do efetivo descontada no BM, congelada no fechamento): criada na hora, sem subir o esquema.
// BM fechado antes desta coluna fica com alimentação 0 (o faturamento já emitido não muda).
function garantir_coluna_bm_alim($pdo = null, $driver = null)
{
    static $ok = false;
    if ($ok) {
        return;
    }
    $pdo = $pdo ?: bd();
    $driver = $driver ?: config()['driver'];
    $cols = colunas_tabela($pdo, $driver, 'bm_fechamentos');
    if ($cols && !in_array('alim', $cols, true)) {
        $pdo->exec('ALTER TABLE bm_fechamentos ADD COLUMN alim DOUBLE NULL');
    }
    if ($cols && !in_array('desc_mes', $cols, true)) {   // mês de referência dos descontos do BM (regra de 2026-12-04); vazio = fechado na regra antiga
        $pdo->exec('ALTER TABLE bm_fechamentos ADD COLUMN desc_mes VARCHAR(7) NULL');
    }
    $ok = true;
}

// ressalva da gerenciadora ao aprovar a resposta de uma não conformidade (sem subir o esquema)
function garantir_coluna_nc_ressalva($pdo = null, $driver = null)
{
    static $ok = false;
    if ($ok) {
        return;
    }
    $pdo = $pdo ?: bd();
    $driver = $driver ?: config()['driver'];
    $cols = colunas_tabela($pdo, $driver, 'nao_conformidades');
    if ($cols && !in_array('ressalva', $cols, true)) {
        $pdo->exec('ALTER TABLE nao_conformidades ADD COLUMN ressalva TEXT NULL');
    }
    $ok = true;
}

function colunas_tabela(PDO $pdo, $driver, $tabela)
{
    $out = [];
    if ($driver === 'sqlite') {
        foreach ($pdo->query("PRAGMA table_info($tabela)") as $r) { $out[] = $r['name']; }
    } else {
        foreach ($pdo->query("SHOW COLUMNS FROM `$tabela`") as $r) { $out[] = $r['Field']; }
    }
    return $out;
}

function garantir_multiobra(PDO $pdo, $driver)
{
    foreach (tabelas_da_obra() as $tabela) {
        if (!in_array('obra_id', colunas_tabela($pdo, $driver, $tabela), true)) {
            $pdo->exec("ALTER TABLE `$tabela` ADD COLUMN obra_id INT NOT NULL DEFAULT 1");
        }
        $indice = 'idx_' . $tabela . '_obra';
        $temIndice = false;
        if ($driver === 'sqlite') {
            foreach ($pdo->query("PRAGMA index_list($tabela)") as $r) {
                if ($r['name'] === $indice) { $temIndice = true; break; }
            }
        } else {
            $stIdx = $pdo->prepare("SHOW INDEX FROM `$tabela` WHERE Key_name = ?");
            $stIdx->execute([$indice]);
            $temIndice = (bool)$stIdx->fetch();
        }
        if (!$temIndice) {
            $pdo->exec("CREATE INDEX `$indice` ON `$tabela` (obra_id)");
        }
    }
    $total = (int)$pdo->query('SELECT COUNT(*) FROM obras')->fetchColumn();
    if ($total === 0) {
        $nome = $pdo->query("SELECT valor FROM sistema WHERE chave = 'obra_nome'")->fetchColumn();
        $ini = $pdo->query("SELECT valor FROM sistema WHERE chave = 'data_inicio'")->fetchColumn();
        $fim = $pdo->query("SELECT valor FROM sistema WHERE chave = 'data_fim'")->fetchColumn();
        $st = $pdo->prepare("INSERT INTO obras (nome, codigo, data_inicio, data_fim, status, cor_primaria, cor_secundaria, criado_em)
            VALUES (?, ?, ?, ?, 'ativa', '#d97706', '#111827', ?)");
        $st->execute([$nome ?: 'Obra principal', 'OBRA-001', $ini ?: null, $fim ?: null, date('Y-m-d H:i:s')]);
    }
    $obraInicial = (int)$pdo->query('SELECT id FROM obras ORDER BY id LIMIT 1')->fetchColumn();
    foreach (['obra_nome', 'data_inicio', 'data_fim', 'referencia', 'versao', 'modificado', 'estoque_externo', 'estoque_planilha'] as $chave) {
        $st = $pdo->prepare('SELECT COUNT(*) FROM obra_config WHERE obra_id = ? AND chave = ?');
        $st->execute([$obraInicial, $chave]);
        if (!(int)$st->fetchColumn()) {
            $old = $pdo->prepare('SELECT valor FROM sistema WHERE chave = ?');
            $old->execute([$chave]);
            $valor = $old->fetchColumn();
            if ($valor !== false) {
                $pdo->prepare('INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, ?, ?)')->execute([$obraInicial, $chave, $valor]);
            }
        }
    }
    $st = $pdo->prepare("SELECT COUNT(*) FROM obra_config WHERE obra_id=? AND chave='dados_legados'");
    $st->execute([$obraInicial]);
    if (!(int)$st->fetchColumn()) {
        $pdo->prepare("INSERT INTO obra_config (obra_id,chave,valor) VALUES (?,'dados_legados','1')")->execute([$obraInicial]);
    }
    $pdo->exec("INSERT INTO usuarios_obras (usuario_id, obra_id)
        SELECT u.id, $obraInicial FROM usuarios u
        WHERE NOT EXISTS (SELECT 1 FROM usuarios_obras x WHERE x.usuario_id = u.id AND x.obra_id = $obraInicial)");
    $defaults = [
        'nome_sistema' => 'Núcleo de Obras', 'cor_primaria' => '#d97706',
        'cor_secundaria' => '#111827', 'cor_fundo' => '#f4f6f8', 'logo' => ''
    ];
    foreach ($defaults as $k => $v) {
        $st = $pdo->prepare('SELECT COUNT(*) FROM config_global WHERE chave = ?');
        $st->execute([$k]);
        if (!(int)$st->fetchColumn()) {
            $pdo->prepare('INSERT INTO config_global (chave, valor) VALUES (?, ?)')->execute([$k, $v]);
        }
    }
}

function sistema_ler($chave, $padrao = null)
{
    $globais = ['esquema', 'versao_codigo', 'machine_token'];
    $obraId = obra_atual_id();
    if ($obraId > 0 && !in_array($chave, $globais, true)) {
        $v = q_global('SELECT valor FROM obra_config WHERE obra_id = ? AND chave = ?', [$obraId, $chave])->fetchColumn();
        if ($v !== false) { return $v; }
        // Obra nova (dados_legados = 0): não herda os dados antigos gravados na tabela geral (estoque, vínculos, planos… da obra 198)
        static $novas = [];
        if (!array_key_exists($obraId, $novas)) {
            $novas[$obraId] = q_global("SELECT valor FROM obra_config WHERE obra_id = ? AND chave = 'dados_legados'", [$obraId])->fetchColumn() === '0';
        }
        if ($novas[$obraId] && !in_array($chave, ['padrao_identidade_ifc'], true)) { return $padrao; }
    }
    $v = q_global('SELECT valor FROM sistema WHERE chave = ?', [$chave])->fetchColumn();
    return $v === false ? $padrao : $v;
}

function sistema_gravar($chave, $valor)
{
    $globais = ['esquema', 'versao_codigo', 'machine_token'];
    $obraId = obra_atual_id();
    if ($obraId > 0 && !in_array($chave, $globais, true)) {
        q_global('DELETE FROM obra_config WHERE obra_id = ? AND chave = ?', [$obraId, $chave]);
        q_global('INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, ?, ?)', [$obraId, $chave, $valor]);
        return;
    }
    q_global('DELETE FROM sistema WHERE chave = ?', [$chave]);
    q_global('INSERT INTO sistema (chave, valor) VALUES (?, ?)', [$chave, $valor]);
}

function q_global($sql, array $params = [])
{
    $st = bd()->prepare($sql);
    $st->execute($params);
    return $st;
}

function global_ler($chave, $padrao = null)
{
    $v = q_global('SELECT valor FROM config_global WHERE chave = ?', [$chave])->fetchColumn();
    return $v === false ? $padrao : $v;
}

/** Modo de manutenção (ligado pelo administrador geral em sistema.php): {ativo, mensagem, desde}. Ligado = só administradores entram. */
function manutencao_info()
{
    static $c = null;
    if ($c === null) {
        $c = ['ativo' => 0, 'mensagem' => '', 'desde' => ''];
        try {
            $j = json_decode((string)global_ler('manutencao', ''), true);
            if (is_array($j)) { $c = $j + $c; }
        } catch (Throwable $e) { /* banco ainda sem a tabela de configuração */ }
    }
    return $c;
}

function global_gravar($chave, $valor)
{
    q_global('DELETE FROM config_global WHERE chave = ?', [$chave]);
    q_global('INSERT INTO config_global (chave, valor) VALUES (?, ?)', [$chave, $valor]);
}

function agora()
{
    return date('Y-m-d H:i:s');
}

function registrar_alteracao($acao, $detalhe)
{
    $u = usuario_atual();
    q('INSERT INTO historico (quando, usuario, acao, detalhe) VALUES (?, ?, ?, ?)',
        [agora(), $u ? $u['login'] : null, $acao, json_encode($detalhe, JSON_UNESCAPED_UNICODE)]);
    sistema_gravar('versao', (string)((int)sistema_ler('versao', '0') + 1));
    sistema_gravar('modificado', date('c'));
}

function registrar_global($acao, $detalhe = null)
{
    $u = usuario_atual();
    q_global('INSERT INTO auditoria_global (quando, usuario, acao, detalhe) VALUES (?, ?, ?, ?)', [
        agora(), $u ? $u['login'] : null, $acao,
        $detalhe === null ? null : json_encode($detalhe, JSON_UNESCAPED_UNICODE)
    ]);
}

// ----------------------------------------------------------------- utilidades

function numero($v)
{
    if ($v === null || $v === '') {
        return null;
    }
    if (is_string($v)) {
        $t = trim($v);
        if (strpos($t, ',') !== false) {
            $t = str_replace(',', '.', str_replace('.', '', $t));
        }
        if (!is_numeric($t)) {
            return null;
        }
        $v = $t;
    }
    if (!is_numeric($v)) {
        return null;
    }
    $f = (float)$v;
    return (floor($f) == $f && abs($f) < 1e15) ? (int)$f : $f;
}

function data_valida($v)
{
    if (!is_string($v) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) {
        return false;
    }
    list($a, $m, $d) = array_map('intval', explode('-', $v));
    return checkdate($m, $d, $a);
}

function texto_ou_nulo($v)
{
    if ($v === null) {
        return null;
    }
    $t = trim((string)$v);
    return $t === '' ? null : $t;
}

function h($v)
{
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

function responder_json($status, $dados)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE);
    exit;
}

// ----------------------------------------------------------------- sessão e acesso

function iniciar_sessao()
{
    if (session_status() !== PHP_SESSION_NONE) {
        return;
    }
    $pasta = RAIZ . '/dados/sessoes';
    if (!is_dir($pasta) && !mkdir($pasta, 0700, true) && !is_dir($pasta)) {
        http_response_code(500);
        exit('Não foi possível criar dados/sessoes. Verifique a permissão da pasta dados.');
    }
    if (!is_writable($pasta)) {
        http_response_code(500);
        exit('A pasta dados/sessoes não possui permissão de escrita.');
    }
    session_save_path($pasta);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('gestao_obras');
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
        (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $path = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
    $path = ($path === '/' || $path === '.') ? '/' : rtrim($path, '/') . '/';
    session_set_cookie_params([
        'lifetime' => 0, 'path' => $path, 'httponly' => true, 'samesite' => 'Lax', 'secure' => $https,
    ]);
    if (!session_start()) {
        http_response_code(500);
        exit('Não foi possível iniciar a sessão PHP. Verifique dados/sessoes.');
    }
}

// Troca temporária da obra dos dados (não mexe na sessão): a Qualidade grava sempre na obra principal, mesmo quando o usuário de
// empresa está na obra própria dele. 0 = sem troca.
function obra_override($definir = null)
{
    static $o = 0;
    if ($definir !== null) {
        $o = max(0, (int)$definir);
    }
    return $o;
}

function obra_atual_id()
{
    if (($o = obra_override()) > 0) {
        return $o;
    }
    iniciar_sessao();
    return max(0, (int)($_SESSION['obra_id'] ?? 0));
}

// Empresas de uma não conformidade: 'CMM|EJ' -> ['CMM', 'EJ'] (uma empresa só continua sendo o nome simples).
function nc_empresas_da($valor)
{
    return array_values(array_filter(array_map('trim', explode('|', (string)$valor)), function ($e) { return $e !== ''; }));
}

// Obra onde moram as não conformidades: a obra principal (a obra própria de uma empresa aponta para ela em origem_obra_id).
function qualidade_obra_id()
{
    $atual = obra_atual_id();
    $r = $atual > 0 ? q_global('SELECT origem_obra_id FROM obras WHERE id = ?', [$atual])->fetch() : null;
    return $r && (int)$r['origem_obra_id'] > 0 ? (int)$r['origem_obra_id'] : $atual;
}

function qualidade_na_obra(callable $f)
{
    $alvo = qualidade_obra_id();
    $antes = obra_override();
    if ($alvo === obra_atual_id()) {
        return $f();
    }
    obra_override($alvo);
    try {
        return $f();
    } finally {
        obra_override($antes);
    }
}

// Quem acompanha a Qualidade (obra principal e as obras próprias das empresas) precisa ver a mudança na hora: sobe a versão de todas.
function qualidade_versao_subir()
{
    $principal = qualidade_obra_id();
    $ids = array_merge([$principal], array_map('intval', q_global('SELECT id FROM obras WHERE origem_obra_id = ?', [$principal])->fetchAll(PDO::FETCH_COLUMN)));
    foreach (array_unique($ids) as $oid) {
        $v = (int)(q_global("SELECT valor FROM obra_config WHERE obra_id = ? AND chave = 'versao'", [$oid])->fetchColumn() ?: 0) + 1;
        q_global("DELETE FROM obra_config WHERE obra_id = ? AND chave = 'versao'", [$oid]);
        q_global("INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, 'versao', ?)", [$oid, (string)$v]);
    }
}

function definir_obra_atual($obraId)
{
    iniciar_sessao();
    $_SESSION['obra_id'] = max(0, (int)$obraId);
}

// Administrador da obra: o perfil admin (todas as obras) ou quem foi marcado como administrador DAQUELA obra (usuarios_obras.admin_obra,
// gravado quando o usuário cria a obra). Vale só para a obra indicada (padrão: a aberta).
function usuario_admin_da_obra(array $u, $obraId = null)
{
    if (($u['perfil'] ?? '') === 'admin') { return true; }
    $obraId = (int)($obraId ?? obra_atual_id());
    if ($obraId <= 0 || empty($u['id'])) { return false; }
    static $cache = [];
    $k = (int)$u['id'] . '/' . $obraId;
    if (!array_key_exists($k, $cache)) {
        try {
            $cache[$k] = (int)q_global('SELECT admin_obra FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$u['id'], $obraId])->fetchColumn() === 1;
        } catch (Throwable $e) {
            $cache[$k] = false;   // banco ainda sem a coluna
        }
    }
    return $cache[$k];
}

// Ids das obras que o usuário administra (só as dele; o perfil admin não entra aqui, administra todas).
function obras_que_administra(array $u)
{
    try {
        return array_map('intval', q_global('SELECT obra_id FROM usuarios_obras WHERE usuario_id = ? AND admin_obra = 1', [(int)$u['id']])->fetchAll(PDO::FETCH_COLUMN));
    } catch (Throwable $e) {
        return [];
    }
}

// Quem pode criar obra: o administrador e o editor sem empresa (usuário de empresa trabalha na obra própria dela; leitura só lê).
function usuario_pode_criar_obra(array $u)
{
    list($oid, $admOrg) = usuario_organizacao_id($u);
    if ($oid && !$admOrg) { return false; }   // numa empresa cliente, quem cria obras é o administrador da empresa
    if (usuario_papel($u) === 'editor_sistema') { return false; }   // editor do sistema não cria obras
    if ($oid && $admOrg && ($u['perfil'] ?? '') !== 'leitura') { return true; }   // administrador da empresa cliente cria as obras da empresa dele (mesmo com a obra própria aberta)
    return ($u['perfil'] ?? '') === 'admin' || (($u['perfil'] ?? '') === 'editor' && trim((string)($u['empresa'] ?? '')) === '');
}

function exigir_admin_da_obra($obraId)
{
    $u = exigir_login_pagina();
    if (!usuario_admin_da_obra($u, $obraId)) {
        http_response_code(403);
        exit('Acesso restrito ao administrador da obra.');
    }
    return $u;
}

// Usuário de empresa (campo Empresa preenchido, perfil não administrador) cuja empresa já tem obra própria: só enxerga a(s) obra(s)
// própria(s) da empresa dele — nunca a obra principal, mesmo que o cadastro dele ainda esteja ligado a ela.
// Sem obra própria criada, vale o que o administrador ligou ao usuário (não deixa ninguém sem acesso).
function obras_proprias_do_usuario(array $u)
{
    if (($u['perfil'] ?? '') === 'admin' || trim((string)($u['empresa'] ?? '')) === '') { return null; }
    $alvo = function_exists('oe_norm') ? oe_norm($u['empresa']) : mb_strtoupper(trim((string)$u['empresa']));
    try {
        $lista = q_global("SELECT * FROM obras WHERE status = 'ativa' AND empresa_vinculada IS NOT NULL AND empresa_vinculada <> '' ORDER BY nome")->fetchAll();
    } catch (Throwable $e) {
        return null;   // banco ainda sem as colunas da obra própria
    }
    $vinculos = array_map('intval', q_global('SELECT obra_id FROM usuarios_obras WHERE usuario_id = ?', [(int)$u['id']])->fetchAll(PDO::FETCH_COLUMN));
    $minhas = array_values(array_filter($lista, function ($o) use ($alvo, $vinculos) {
        if (!in_array((int)$o['id'], $vinculos, true)) { return false; }
        return (function_exists('oe_norm') ? oe_norm($o['empresa_vinculada']) : mb_strtoupper(trim((string)$o['empresa_vinculada']))) === $alvo;
    }));
    // Administrador da empresa cliente: além da obra própria, enxerga as obras que a empresa dele criou (é gerenciador e executor delas)
    list($oid, $admOrg) = function_exists('usuario_organizacao_id') ? usuario_organizacao_id($u) : [0, false];
    if ($minhas && $oid && $admOrg) {
        $ids = array_map(function ($o) { return (int)$o['id']; }, $minhas);
        foreach (q_global("SELECT * FROM obras WHERE status = 'ativa' AND organizacao_id = ? AND (origem_obra_id IS NULL OR origem_obra_id = 0) ORDER BY nome", [$oid])->fetchAll() as $o) {
            if (!in_array((int)$o['id'], $ids, true)) { $minhas[] = $o; }
        }
    }
    return $minhas ?: null;
}

function obras_do_usuario(array $u)
{
    if ($u['perfil'] === 'admin') {
        return q_global("SELECT * FROM obras WHERE status <> 'excluida' ORDER BY status, nome")->fetchAll();
    }
    if (usuario_papel($u) === 'editor_sistema') {   // editor do sistema: vê todas as obras ativas (o que altera depende das áreas liberadas)
        return q_global("SELECT * FROM obras WHERE status = 'ativa' ORDER BY nome")->fetchAll();
    }
    if (($minhas = obras_proprias_do_usuario($u)) !== null) { return $minhas; }
    return q_global("SELECT o.* FROM obras o JOIN usuarios_obras uo ON uo.obra_id = o.id
        WHERE uo.usuario_id = ? AND o.status = 'ativa' ORDER BY o.nome", [(int)$u['id']])->fetchAll();
}

function usuario_pode_obra(array $u, $obraId)
{
    if ($u['perfil'] === 'admin') { return true; }
    if (usuario_papel($u) === 'editor_sistema') { return (bool)q_global("SELECT 1 FROM obras WHERE id = ? AND status = 'ativa'", [(int)$obraId])->fetchColumn(); }
    if (($minhas = obras_proprias_do_usuario($u)) !== null) {
        foreach ($minhas as $o) { if ((int)$o['id'] === (int)$obraId) { return true; } }
        return false;
    }
    return (bool)q_global('SELECT 1 FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$u['id'], (int)$obraId])->fetchColumn();
}

function obra_atual()
{
    $id = obra_atual_id();
    return $id ? (q_global("SELECT * FROM obras WHERE id = ? AND status <> 'excluida'", [$id])->fetch() ?: null) : null;
}

function exigir_obra_pagina()
{
    $u = exigir_login_pagina();
    $obra = obra_atual();
    if (!$obra || !usuario_pode_obra($u, $obra['id'])) {
        definir_obra_atual(0);
        header('Location: obras.php');
        exit;
    }
    return $obra;
}

function autenticar_machine_token()
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    $fornecido = (strpos($header, 'Bearer ') === 0) ? substr($header, 7) : ($_GET['mtoken'] ?? '');
    if (!$fornecido) {
        return null;
    }
    $armazenado = sistema_ler('machine_token', '');
    if (!$armazenado || !hash_equals($armazenado, trim($fornecido))) {
        return null;
    }
    return ['id' => 0, 'nome' => 'Claude (API)', 'login' => 'claude_api', 'perfil' => 'admin', 'empresa' => null];
}

function modulos_sistema()
{
    return ['producao','suprimentos','consumo','financeiro','gestao','qualidade','sesmt'];
}

function modulos_usuario(array $u)
{
    $todos = modulos_sistema();
    if (($u['perfil'] ?? '') === 'admin') { return $todos; }
    if (usuario_papel($u) === 'editor_sistema') { return $todos; }   // vê todas as áreas; só altera as liberadas (modulos_edicao_usuario)
    $plano = organizacao_modulos_do_usuario($u);   // áreas que o plano da empresa libera (null = sem restrição)
    $limitar = function (array $mods) use ($plano) { return $plano === null ? $mods : array_values(array_intersect($mods, $plano)); };
    if (usuario_admin_da_obra($u) || usuario_admin_organizacao($u)) { return $limitar($todos); }   // o administrador da obra (e da empresa) tem todas as áreas que o plano libera
    $rows = q_global('SELECT modulo FROM usuarios_modulos WHERE usuario_id=? AND permitido=1', [(int)$u['id']])->fetchAll(PDO::FETCH_COLUMN);
    if (trim((string)($u['empresa'] ?? '')) !== '') { $rows[] = 'qualidade'; $rows[] = 'sesmt'; }   // SESMT: cada empresa usa só o que é dela (colaboradores e ocorrências)   // Qualidade é obrigatória para toda empresa: é onde ela responde as não conformidades
    // Compatibilidade: usuário antigo sem configuração continua vendo tudo até o administrador salvar seus acessos.
    return $limitar($rows ? array_values(array_intersect($todos, $rows)) : $todos);
}

function usuario_pode_modulo(array $u, $modulo)
{
    return ($u['perfil'] ?? '') === 'admin' || in_array($modulo, modulos_usuario($u), true);
}

// ---------------------------------------------------------------- PAPÉIS DE USUÁRIO
// admin_geral    = perfil administrador: controla todo o sistema (só ele inclui outros administradores gerais).
// admin_empresa  = administrador da empresa cliente: altera o cadastro da própria empresa (dados, usuários) e as obras dela.
// editor_empresa = usuário da empresa: altera só dentro da(s) obra(s) da empresa em que foi incluído, nas áreas liberadas.
// editor_sistema = vê TODAS as obras e altera apenas as áreas que o administrador geral liberou (usuarios_modulos = áreas que ele pode alterar).
// editor_obra / leitor = situações anteriores (editor ligado a obras específicas; somente leitura).
function papeis_catalogo()
{
    return [
        'admin_geral' => ['Administrador geral', 'Controla todo o sistema: empresas, obras e usuários. Só o administrador geral inclui outros administradores gerais.'],
        'admin_empresa' => ['Administrador da empresa', 'Altera o cadastro da própria empresa (dados, logo, usuários) e as obras dela.'],
        'editor_empresa' => ['Editor da empresa', 'Altera apenas dentro da(s) obra(s) da empresa em que foi incluído, nas áreas liberadas.'],
        'editor_sistema' => ['Editor do sistema', 'Vê todas as obras e altera somente as áreas que o administrador geral liberar.'],
        'editor_obra' => ['Editor de obras ligadas', 'Editor ligado a obras específicas, sem empresa (cadastro anterior aos papéis).'],
        'leitor' => ['Somente leitura', 'Consulta; não altera nada.'],
    ];
}

function usuario_papel(array $u)
{
    if (($u['perfil'] ?? '') === 'admin') { return 'admin_geral'; }
    if (($u['perfil'] ?? '') === 'leitura') { return 'leitor'; }
    if (!array_key_exists('papel', $u) && !empty($u['id'])) {
        static $cache = [];
        $k = (int)$u['id'];
        if (!array_key_exists($k, $cache)) {
            try { $cache[$k] = (string)q_global('SELECT papel FROM usuarios WHERE id = ?', [$k])->fetchColumn(); } catch (Throwable $e) { $cache[$k] = ''; }
        }
        $u['papel'] = $cache[$k];
    }
    $p = (string)($u['papel'] ?? '');
    if (in_array($p, ['admin_empresa', 'editor_empresa', 'editor_sistema', 'editor_obra'], true)) {
        if ($p === 'editor_sistema' && (trim((string)($u['empresa'] ?? '')) !== '' || (function_exists('usuario_organizacao_id') && usuario_organizacao_id($u)[0]))) { return 'editor_empresa'; }   // quem é de uma empresa nunca vale como editor do sistema
        return $p;
    }
    if (function_exists('usuario_organizacao_id')) {
        list($oid, $adm) = usuario_organizacao_id($u);
        if ($oid) { return $adm ? 'admin_empresa' : 'editor_empresa'; }
    }
    if (trim((string)($u['empresa'] ?? '')) !== '') { return 'editor_empresa'; }
    return 'editor_obra';
}

// Áreas que o usuário pode ALTERAR (o editor do sistema vê tudo, mas só altera o que o administrador geral marcou).
function modulos_edicao_usuario(array $u)
{
    if (usuario_papel($u) !== 'editor_sistema') { return modulos_usuario($u); }
    $rows = q_global('SELECT modulo FROM usuarios_modulos WHERE usuario_id=? AND permitido=1', [(int)$u['id']])->fetchAll(PDO::FETCH_COLUMN);
    return array_values(array_intersect(modulos_sistema(), $rows));
}
function usuario_pode_editar_modulo(array $u, $modulo)
{
    return ($u['perfil'] ?? '') === 'admin' || in_array($modulo, modulos_edicao_usuario($u), true);
}
// Leitura efetiva na área: perfil somente leitura ou editor do sistema sem a área liberada para alterar.
function usuario_so_leitura(array $u, $modulo)
{
    return ($u['perfil'] ?? '') === 'leitura' || !usuario_pode_editar_modulo($u, $modulo);
}
// Área que uma rota de gravação da API altera (null = rota que o editor do sistema não usa).
function papel_modulo_da_rota($rota, array $corpo)
{
    if ($rota === 'registro') {
        $t = (string)($corpo['tabela'] ?? '');
        if (strpos($t, 'bm_') === 0 || $t === 'medicoes') { return 'financeiro'; }
        if (in_array($t, ['movimentos', 'materiais'], true) || strpos($t, 'estoque_') === 0) { return 'suprimentos'; }
        if (in_array($t, ['usos', 'equipamentos', 'equipamento_docs'], true)) { return 'consumo'; }
        if (in_array($t, ['impactos', 'dp_efetivo', 'metas'], true)) { return 'gestao'; }
        if (in_array($t, ['nao_conformidades', 'nc_fotos', 'nc_respostas'], true)) { return 'qualidade'; }
        if (in_array($t, ['empresas', 'servicos', 'producao', 'cliente', 'apontamentos', 'rdo_dias', 'rdo_fotos'], true)) { return 'producao'; }
        return null;
    }
    foreach (['estoque' => 'suprimentos', 'bm/' => 'financeiro', 'projecao-config' => 'financeiro', 'equip' => 'consumo', 'impacto' => 'gestao', 'metas' => 'gestao', 'criar-meta' => 'gestao', 'qualidade' => 'qualidade',
        'rdo' => 'producao', 'planos' => 'producao', 'planejamento' => 'producao', 'fluxo-config' => 'producao', 'referencia' => 'producao', 'cliente-contrato' => 'producao', 'apontamento' => 'producao',
        'mapa-obra' => 'producao', 'producao' => 'producao', 'popular-' => 'producao', 'atualizar-datas' => 'producao', 'vinculos' => 'suprimentos', 'fixadores-atividade' => 'suprimentos', 'cadastro-faltantes' => 'suprimentos'] as $pre => $mod) {
        if (strpos((string)$rota, $pre) === 0) { return $mod; }
    }
    return null;
}

// Catálogo de áreas > abas > sub-abas que o administrador pode mostrar ou ocultar por usuário (Administração › Usuários › acessos).
// Cada aba: [id (data-aba), rótulo, [[id da sub-aba, rótulo], ...]]. Tutorial e Configurações ficam sempre visíveis (senha, idioma, ajuda).
function ui_catalogo()
{
    return [
        ['tarefas', 'Tarefas', [['tarefas', 'Tarefas a fazer', [['tarefas', 'Tarefas'], ['mural', 'Mural da equipe'], ['redmine', 'Redmine']]]]],
        ['producao', 'Produção', [
            ['painel', 'Painel de produtividade', []], ['semana', 'Programação semanal', []], ['lanc', 'Lançamentos', []],
            ['apont', 'Apontar montagem', [['mapa', 'Mapa (clicar)'], ['viga', 'Digitar vigas'], ['fech', 'Fechamento lateral'], ['marq', 'Marquise'], ['cont', 'Contraventamento'], ['telha', 'Telhas (Globo Aços)'], ['perfil', 'Perfilagem (Globo Aços)'], ['tfech', 'Telhas de fechamento (Globo Aços)']]],
            ['rdo', 'Relatório diário (RDO)', []],
            ['m3d', 'Modelo 3D (4D)', []],
            ['plan', 'Planejamento de montagem', [['sug', 'Sugestão do cronograma'], ['planos', 'Planos 5W2H'], ['qual', 'Qualidade dos dados'], ['fluxo', 'Fluxo da obra']]],
            ['avanco', 'Avanço físico', []], ['gantt', 'Cronograma (Gantt)', []], ['cliente', 'Dashboard cliente', []], ['metas', 'Metas', []], ['tendencia', 'Tendências', []],
        ]],
        ['suprimentos', 'Suprimentos', [
            ['estmat', 'Materiais', []], ['estrem', 'Remessas', [['carga', 'Remessas de carga'], ['fixador', 'Remessas de fixador']]],
            ['estcons', 'Consumo físico', []], ['estinv', 'Inventário', []], ['estcrit', 'Consumo Joists', []],
            ['estsis', 'Baixa automática', []], ['estvinc', 'Vínculos', []], ['estpronto', 'Pronto para iniciar', []],
            ['estsol', 'Solicitação', [['edicao', 'Solicitação em edição'], ['registradas', 'Solicitações registradas']]],
            ['estoe', 'Remessas em aberto', []],
        ]],
        ['consumo', 'Consumo', [['equip', 'Equipamentos', []]]],
        ['financeiro', 'Financeiro', [
            ['bm', 'Medição (BM)', [['boletim', 'Boletim (BM)'], ['periodos', 'Períodos e deduções'], ['catalogo', 'Catálogo de atividades']]],
            ['proj', 'Projeção físico-financeira', []], ['cff', 'Cronograma físico-financeiro', []], ['custosativ', 'Planejamento de custos por atividade', []], ['contaspagar', 'Contas a pagar', []],
        ]],
        ['gestao', 'Gestão', [['impactos', 'Impactos', []], ['dp', 'Pessoal', []], ['envios', 'Envios (e-mail e Redmine)', []]]],
        ['qualidade', 'Qualidade', [['qualidade', 'Não conformidades', []]]],
    ];
}

// Ocultações por usuário: config_global.ui_ocultos = { "<id do usuário>": { "abas": ["rdo", ...], "subs": ["plan:fluxo", ...] } }.
// É visibilidade da tela (o acesso aos dados continua sendo o das áreas/módulos). Administrador nunca é restringido.
function ui_ocultos_usuario(array $u)
{
    $vazio = ['abas' => [], 'subs' => []];
    if (($u['perfil'] ?? '') === 'admin' || usuario_admin_da_obra($u)) {
        return $vazio;
    }
    $todos = json_decode((string)global_ler('ui_ocultos', '{}'), true);
    $meu = is_array($todos) ? ($todos[(string)(int)$u['id']] ?? null) : null;
    if (!is_array($meu)) {
        return $vazio;
    }
    $abasOk = [];
    $subsOk = [];
    foreach (ui_catalogo() as $area) {
        foreach ($area[2] as $aba) {
            $abasOk[] = $aba[0];
            foreach ($aba[2] as $sub) {
                $subsOk[] = $aba[0] . ':' . $sub[0];
            }
        }
    }
    $abasOcultas = array_values(array_intersect((array)($meu['abas'] ?? []), $abasOk));
    if (trim((string)($u['empresa'] ?? '')) !== '') {   // a aba Qualidade não pode ser ocultada de usuário de empresa
        $abasOcultas = array_values(array_diff($abasOcultas, ['qualidade']));
    }
    return [
        'abas' => $abasOcultas,
        'subs' => array_values(array_intersect((array)($meu['subs'] ?? []), $subsOk)),
    ];
}

// Remove as ocultações de um usuário (ex.: virou administrador): volta a ver tudo.
function ui_ocultos_remover($uid)
{
    $todos = json_decode((string)global_ler('ui_ocultos', '{}'), true);
    if (is_array($todos) && isset($todos[(string)(int)$uid])) {
        unset($todos[(string)(int)$uid]);
        global_gravar('ui_ocultos', json_encode($todos, JSON_UNESCAPED_UNICODE));
    }
}

// Grava o que o usuário PODE ver (marcado na Administração); o que não veio marcado fica oculto.
function ui_ocultos_gravar($uid, array $abasVisiveis, array $subsVisiveis)
{
    $ocAbas = [];
    $ocSubs = [];
    foreach (ui_catalogo() as $area) {
        foreach ($area[2] as $aba) {
            if (!in_array($aba[0], $abasVisiveis, true)) {
                $ocAbas[] = $aba[0];
                continue;   // aba toda oculta: as sub-abas dela não importam
            }
            foreach ($aba[2] as $sub) {
                if (!in_array($aba[0] . ':' . $sub[0], $subsVisiveis, true)) {
                    $ocSubs[] = $aba[0] . ':' . $sub[0];
                }
            }
        }
    }
    $todos = json_decode((string)global_ler('ui_ocultos', '{}'), true);
    $todos = is_array($todos) ? $todos : [];
    if ($ocAbas || $ocSubs) {
        $todos[(string)(int)$uid] = ['abas' => $ocAbas, 'subs' => $ocSubs];
    } else {
        unset($todos[(string)(int)$uid]);
    }
    global_gravar('ui_ocultos', json_encode($todos, JSON_UNESCAPED_UNICODE));
}

function usuario_atual()
{
    static $u = false;
    if ($u !== false) {
        return $u;
    }
    iniciar_sessao();
    $u = null;
    if (!empty($_SESSION['uid'])) {
        $inativo = time() - (int)($_SESSION['ultimo'] ?? 0);
        if ($inativo > 12 * 3600) {
            $_SESSION = [];
            return $u;
        }
        $_SESSION['ultimo'] = time();
        try {
            $linha = q('SELECT id, nome, login, perfil, empresa, email, tema, menu_pos FROM usuarios WHERE id = ? AND ativo = 1', [$_SESSION['uid']])->fetch();
        } catch (Throwable $e) {   // banco ainda sem as colunas tema/menu_pos (antes da migração)
            try {
                $linha = q('SELECT id, nome, login, perfil, empresa, email, tema FROM usuarios WHERE id = ? AND ativo = 1', [$_SESSION['uid']])->fetch();
            } catch (Throwable $e2) {
                $linha = q('SELECT id, nome, login, perfil, empresa, email FROM usuarios WHERE id = ? AND ativo = 1', [$_SESSION['uid']])->fetch();
            }
        }
        $u = $linha ?: null;
        if ($u && trim((string)($u['empresa'] ?? '')) === '' && ($ef = empresa_do_vinculo_obra_propria($u)) !== '') {   // conta ligada só à obra própria de uma terceirizada = usuário dessa empresa
            $u['empresa'] = $ef;
            $u['empresa_por_obra'] = 1;
        }
        if ($u && ($u['perfil'] ?? '') !== 'admin' && ($oidN = obra_atual_id()) > 0) {   // o nível NA OBRA manda: leitor só consulta; editor/administrador da obra lançam
            try {
                $ln = q_global('SELECT nivel, admin_obra FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$u['id'], $oidN])->fetch();
                if ($ln) {
                    if (($ln['nivel'] ?? '') === 'leitor' && !(int)$ln['admin_obra']) { $u['perfil'] = 'leitura'; }
                    elseif (in_array($ln['nivel'] ?? '', ['editor', 'admin'], true) || (int)$ln['admin_obra']) { $u['perfil'] = 'editor'; }
                }
            } catch (Throwable $e) { /* banco ainda sem a coluna nivel */ }
        }
        if ($u && ($u['perfil'] ?? '') !== 'admin' && !empty(manutencao_info()['ativo'])) {   // manutenção: só administrador continua logado
            $u = null;
            $_SESSION = [];
        }
    }
    return $u;
}

// Conta sem a empresa preenchida no cadastro, mas que trabalha na OBRA PRÓPRIA de uma terceirizada: vale como usuário dessa empresa.
// Perfil comum: sempre (só enxerga essa obra). Administrador: só se estiver ligado a essa obra e não à obra principal (o administrador da plataforma não é restringido).
function empresa_do_vinculo_obra_propria(array $u)
{
    try {
        $obraId = obra_atual_id();
        if ($obraId <= 0 || !function_exists('obra_empresa_info')) { return ''; }
        $info = obra_empresa_info($obraId);
        if (!$info) { return ''; }
        if (($u['perfil'] ?? '') !== 'admin') { return trim((string)$info['empresa']); }
        $liga = function ($o) use ($u) { return $o > 0 && (bool)q_global('SELECT 1 FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [(int)$u['id'], (int)$o])->fetchColumn(); };
        return ($liga($obraId) && !$liga((int)$info['origem_id'])) ? trim((string)$info['empresa']) : '';
    } catch (Throwable $e) {
        return '';
    }
}

// Empresa a que a visão do usuário fica restrita (só os dados dela), ou '' quando ele enxerga tudo.
// Obra criada pela própria empresa (ela administra a obra): vê tudo, inclusive das terceirizadas que incluir. Obra da gestão (Rótula) e obra própria da empresa: só o dela.
function usuario_empresa_restrita(array $u)
{
    $e = trim((string)($u['empresa'] ?? ''));
    if ($e === '') { return ''; }
    if (!empty($u['empresa_por_obra'])) { return $e; }
    if (($u['perfil'] ?? '') === 'admin') { return ''; }
    if (function_exists('obra_empresa_info') && obra_empresa_info()) { return $e; }
    return usuario_admin_da_obra($u) ? '' : $e;
}

function exigir_login_pagina()
{
    if (!config()) {
        header('Location: instalar.php');
        exit;
    }
    $u = usuario_atual();
    if (!$u) {
        header('Location: login.php');
        exit;
    }
    return $u;
}

function exigir_admin()
{
    $u = exigir_login_pagina();
    if ($u['perfil'] !== 'admin') {
        http_response_code(403);
        exit('Acesso restrito ao administrador.');
    }
    return $u;
}

function token_csrf()
{
    iniciar_sessao();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf'];
}

function conferir_csrf()
{
    $t = $_POST['csrf'] ?? ($_GET['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
    if (!is_string($t) || !hash_equals(token_csrf(), $t)) {
        http_response_code(400);
        exit('Formulário expirado. Volte e tente novamente.');
    }
}

// Tema visual do usuário logado: 'light' (branco), 'dark' (preto) ou 'space' (espacial); vazio = automático (segue o aparelho).
const TEMAS_VALIDOS = ['light', 'dark', 'space', 'nevoa', 'grafite', 'salvia'];   // nevoa/grafite/salvia = propostas de visual suave (2026-10-21)
const MENUS_VALIDOS = ['lateral', 'topo'];
function tema_do_usuario()
{
    if (isset($GLOBALS['tema_override'])) {
        return in_array($GLOBALS['tema_override'], TEMAS_VALIDOS, true) ? $GLOBALS['tema_override'] : '';
    }
    $u = function_exists('usuario_atual') ? usuario_atual() : null;
    $t = (string)($u['tema'] ?? '');
    return in_array($t, TEMAS_VALIDOS, true) ? $t : '';
}
// Posição do menu: 'lateral' (padrão) ou 'topo' (abas das áreas na barra superior). Só a tela principal (index.php) usa.
function menu_do_usuario()
{
    if (isset($GLOBALS['menu_override'])) {
        return $GLOBALS['menu_override'] === 'topo' ? 'topo' : 'lateral';
    }
    $u = function_exists('usuario_atual') ? usuario_atual() : null;
    return (($u['menu_pos'] ?? '') === 'topo') ? 'topo' : 'lateral';
}
function menu_attr()
{
    return menu_do_usuario() === 'topo' ? ' data-menu="topo"' : '';
}
function tema_attr()
{
    $t = tema_do_usuario();
    return $t !== '' ? ' data-theme="' . $t . '"' : '';
}

// ---- Preferências pessoais (aba Configurações): idioma, tamanho do texto e progresso do tutorial (2026-10-26) ----
const IDIOMAS_VALIDOS = ['pt-BR', 'en', 'es'];
const TAMANHOS_TEXTO = ['normal', 'grande', 'maior'];
// Colunas criadas na hora (sem bump de esquema): o SELECT falha em banco antigo e a coluna é adicionada uma vez.
function garantir_preferencias_usuario()
{
    static $ok = false;
    if ($ok) {
        return;
    }
    try {
        q_global('SELECT idioma, tam_texto, tutorial, email_tarefas FROM usuarios WHERE 1 = 0')->fetchAll();
    } catch (Throwable $e) {
        $pdo = bd();
        foreach (['idioma' => 'VARCHAR(10) NULL', 'tam_texto' => 'VARCHAR(10) NULL', 'tutorial' => 'TEXT NULL', 'email_tarefas' => 'VARCHAR(1) NULL'] as $col => $def) {
            try { $pdo->exec("ALTER TABLE usuarios ADD COLUMN $col $def"); } catch (Throwable $e2) { /* já existe */ }
        }
    }
    $ok = true;
}
function preferencias_usuario($id = null)
{
    $id = $id ?? (int)(usuario_atual()['id'] ?? 0);
    if (!$id) {
        return ['idioma' => 'pt-BR', 'tam_texto' => 'normal', 'tutorial' => [], 'email_tarefas' => true];
    }
    garantir_preferencias_usuario();
    $l = q_global('SELECT idioma, tam_texto, tutorial, email_tarefas FROM usuarios WHERE id = ?', [$id])->fetch() ?: [];
    $tut = json_decode((string)($l['tutorial'] ?? ''), true);
    return [
        'idioma' => in_array($l['idioma'] ?? '', IDIOMAS_VALIDOS, true) ? $l['idioma'] : 'pt-BR',
        'tam_texto' => in_array($l['tam_texto'] ?? '', TAMANHOS_TEXTO, true) ? $l['tam_texto'] : 'normal',
        'tutorial' => is_array($tut) ? $tut : [],
        'email_tarefas' => ($l['email_tarefas'] ?? '') !== '0',   // vazio = recebe; '0' = desligou os avisos de tarefa por e-mail
    ];
}

// $app = tela do sistema (Dashboard geral): usa o tema E a posição do menu do usuário e não carrega o visual do portal.
function icones_html()
{
    $v = '?v=' . (@filemtime(dirname(__DIR__) . '/assets/icone-512.png') ?: 1);
    return '<link rel="icon" href="assets/favicon.ico' . $v . '" sizes="any">'
        . '<link rel="icon" type="image/png" sizes="32x32" href="assets/favicon-32.png' . $v . '">'
        . '<link rel="icon" type="image/png" sizes="16x16" href="assets/favicon-16.png' . $v . '">'
        . '<link rel="apple-touch-icon" href="assets/icone-180.png' . $v . '">'
        . '<link rel="manifest" href="manifest.webmanifest">';
}

function pagina_inicio($titulo, $app = false)
{
    $nome = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $primaria = cor_segura(config() ? global_ler('cor_primaria', '#d97706') : '#d97706', '#d97706');
    $secundaria = cor_segura(config() ? global_ler('cor_secundaria', '#111827') : '#111827', '#111827');
    $fundo = cor_segura(config() ? global_ler('cor_fundo', '#f4f6f8') : '#f4f6f8', '#f4f6f8');
    $tema = ($app || usuario_atual()) ? tema_attr() : ' data-theme="light"';
    $aparencia = $tema . ($app ? menu_attr() : (usuario_atual() ? ' data-portal-theme' : ''));
    if ($app && ($uApp = usuario_atual())) {   // telas do sistema: mesmo idioma e tamanho de texto da tela principal (index.php)
        $prefsApp = preferencias_usuario((int)$uApp['id']);
        if ($prefsApp['tam_texto'] !== 'normal') { $aparencia .= ' data-texto="' . h($prefsApp['tam_texto']) . '"'; }
    }
    echo '<!doctype html><html lang="pt-BR"' . $aparencia . '><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1' . ($app ? ', minimum-scale=1, viewport-fit=cover' : '') . '">';
    echo '<title>' . h($titulo) . ' · ' . h($nome) . '</title>';
    echo icones_html();
    echo '<script src="datas_br.js?v=' . @filemtime(dirname(__DIR__) . '/datas_br.js') . '" defer></script>';
    echo '<link rel="stylesheet" href="style.css?v=' . @filemtime(dirname(__DIR__) . '/style.css') . '">' . ($app ? '' : '<link rel="stylesheet" href="portal.css?v=' . @filemtime(dirname(__DIR__) . '/portal.css') . '">') . '<style>:root{--marca:' . $primaria . ';--marca2:' . $secundaria . ';--app-fundo:' . $fundo . ';}</style></head><body>';
}


function url_base_sistema()
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $scheme = $https ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'mtecengenharia.net';
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return $scheme . '://' . $host . ($dir ? $dir : '');
}

function enviar_email_sistema($para, $assunto, $mensagem, $copiaGestao = true)
{
    $para = trim((string)$para);
    if (!filter_var($para, FILTER_VALIDATE_EMAIL)) { return false; }
    $arqTeste = getenv('GESTAO_EMAIL_ARQUIVO');   // só nos testes automáticos: grava o e-mail num arquivo em vez de enviar
    if ($arqTeste) {
        $copia = '';
        if ($copiaGestao && function_exists('email_gestao_copia_endereco') && ($g = email_gestao_copia_endereco()) !== '' && strtolower($para) !== $g && !email_gestao_copiado($assunto, true)) { $copia = "BCC: $g\n"; }
        $ok = file_put_contents($arqTeste, "PARA: $para\n{$copia}ASSUNTO: $assunto\n$mensagem\n=====\n", FILE_APPEND) !== false;
        if (function_exists('envreg_email')) envreg_email([$para], [], $copia !== '' ? [$g] : [], $assunto, ['Content-Type: text/plain; charset=UTF-8'], (string)$mensagem, '', '', '', ['ok' => $ok, 'via' => 'teste'], empty($GLOBALS['ENVIO_SIGILOSO']));
        return $ok;
    }
    $r = email_enviar([$para], [], $assunto, ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'], chunk_split(base64_encode((string)$mensagem)), '', '', '', $copiaGestao);
    return !empty($r['ok']);
}

function criar_token_redefinicao(array $u)
{
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    q_global('UPDATE redefinicoes_senha SET usado_em = ? WHERE usuario_id = ? AND usado_em IS NULL', [agora(), (int)$u['id']]);
    q_global('INSERT INTO redefinicoes_senha (usuario_id, token_hash, expira_em, usado_em, criado_em, ip) VALUES (?, ?, ?, NULL, ?, ?)', [
        (int)$u['id'], $hash, date('Y-m-d H:i:s', time() + 2 * 3600), agora(), $_SERVER['REMOTE_ADDR'] ?? null
    ]);
    return $token;
}

function enviar_link_redefinicao(array $u)
{
    if (empty($u['email']) || !filter_var($u['email'], FILTER_VALIDATE_EMAIL)) { return false; }
    if (empty($u['login'])) { $u['login'] = (string)q_global('SELECT login FROM usuarios WHERE id = ?', [(int)$u['id']])->fetchColumn(); }
    $token = criar_token_redefinicao($u);
    $link = url_base_sistema() . '/redefinir_senha.php?token=' . urlencode($token);
    $nome = config() ? global_ler('nome_sistema', 'Núcleo de Obras') : 'Núcleo de Obras';
    $msg = "Olá, {$u['nome']}.\n\nRecebemos uma solicitação para redefinir sua senha no {$nome}.\n\nSeu login de acesso: {$u['login']}\n\nAcesse o link abaixo para criar uma nova senha. O link expira em 2 horas:\n{$link}\n\nSe você não solicitou essa redefinição, ignore esta mensagem.";
    $GLOBALS['ENVIO_SIGILOSO'] = true;   // o registro de envios não guarda o link
    $ok = enviar_email_sistema($u['email'], 'Redefinição de senha - ' . $nome, $msg, false);   // link de senha nunca vai em cópia
    unset($GLOBALS['ENVIO_SIGILOSO']);
    return $ok;
}

function cor_segura($cor, $padrao)
{
    return is_string($cor) && preg_match('/^#[0-9a-fA-F]{6}$/', $cor) ? strtolower($cor) : $padrao;
}

function imagem_upload_para_data_uri($campo, $atual = '')
{
    if (empty($_FILES[$campo]['tmp_name']) || ($_FILES[$campo]['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return $atual;
    }
    if (($_FILES[$campo]['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK || $_FILES[$campo]['size'] > 2 * 1024 * 1024) {
        throw new InvalidArgumentException('A imagem deve ter no máximo 2 MB.');
    }
    $mime = function_exists('mime_content_type') ? mime_content_type($_FILES[$campo]['tmp_name']) : '';
    if (!in_array($mime, ['image/png', 'image/jpeg', 'image/webp'], true)) {
        throw new InvalidArgumentException('Use uma imagem PNG, JPG ou WebP.');
    }
    $dados = file_get_contents($_FILES[$campo]['tmp_name']);
    if ($dados === false) { throw new InvalidArgumentException('Não foi possível ler a imagem.'); }
    return 'data:' . $mime . ';base64,' . base64_encode($dados);
}


require_once __DIR__ . '/obra_empresa.php';   // obra própria de cada empresa terceirizada
require_once __DIR__ . '/rh_custos.php';   // custo mensal dos colaboradores (folha) — alimenta Financeiro › Contas a pagar
require_once __DIR__ . '/modelo3d.php';   // modelo 3D / planejamento 4D (IFC)
require_once __DIR__ . '/demo_obra.php';   // obra de demonstração (Galpão Exemplo, G200 anonimizada)
require_once __DIR__ . '/contas_pagar.php';   // contas a pagar da obra (imposto, folha, outros)
require_once __DIR__ . '/modelo3d.php';   // modelo 3D / planejamento 4D (IFC)
require_once __DIR__ . '/identidade_empresa.php';
require_once __DIR__ . '/envios_registro.php';   // registro de todos os envios (e-mail e Redmine) — Gestão › Envios
require_once __DIR__ . '/email_smtp.php';   // envio de e-mail por SMTP autenticado (caixa real do domínio)
require_once __DIR__ . '/email_enviados.php';   // cópia de cada e-mail enviado na pasta Enviados da caixa da gestão (IMAP)
require_once __DIR__ . '/email_gestao.php';   // cópia de todo e-mail para a caixa da gestão + resumo diário de prazos
require_once __DIR__ . '/rdo_email.php';   // envio do RDO do cliente por e-mail
require_once __DIR__ . '/planos_assinatura.php';   // planos, limites de obras e assinaturas (comercialização)


/** Pasta dos documentos dos equipamentos da obra (fora do alcance público; ver importacao_diretorio). */
function equip_docs_dir($obraId)
{
    require_once __DIR__ . '/importacao.php';
    return importacao_diretorio((int)$obraId) . '/equipamentos';
}

/**
 * Grava um documento de equipamento (ART, laudo, plano…) na obra $obraId: confere tipo, validade, extensão e conteúdo do arquivo.
 * Usado por Consumo › Equipamentos (equip_doc.php) e por SESMT › Ocorrências › Equipamentos (sesmt_equip.php). Devolve o id.
 */
function equip_doc_gravar($obraId, $equipId, array $p, $bin, $quem)
{
    $tipo = mb_substr(trim((string)($p['tipo'] ?? '')), 0, 60);
    if ($tipo === '') {
        throw new InvalidArgumentException('Escolha o tipo do documento (ART, laudo, plano de manutenção, plano de rigging…).');
    }
    $validade = trim((string)($p['validade'] ?? ''));
    if ($validade !== '' && !data_valida($validade)) {
        throw new InvalidArgumentException('Validade inválida.');
    }
    $nomeOrig = mb_substr(preg_replace('/[^\p{L}\p{N}._\- ()]/u', '_', basename((string)($p['nome'] ?? 'documento'))), 0, 190);
    $ext = strtolower(pathinfo($nomeOrig, PATHINFO_EXTENSION));
    if (!in_array($ext, ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx', 'zip', 'dwg', 'dxf', 'txt'], true)) {
        throw new InvalidArgumentException('Tipo de arquivo não permitido. Use PDF, imagem (JPG/PNG), Word, Excel, ZIP, DWG/DXF ou texto.');
    }
    $bin = (string)$bin;
    if ($bin === '' || strlen($bin) > 15 * 1048576) {
        throw new InvalidArgumentException('Arquivo vazio ou maior que 15 MB.');
    }
    $cab = substr($bin, 0, 8);   // o conteúdo precisa combinar com a extensão (não basta renomear)
    $ok = true;
    if ($ext === 'pdf') { $ok = strncmp($cab, '%PDF', 4) === 0; }
    elseif (in_array($ext, ['jpg', 'jpeg', 'png'], true)) { $ok = (bool)@getimagesizefromstring($bin); }
    elseif (in_array($ext, ['docx', 'xlsx', 'zip'], true)) { $ok = strncmp($cab, "PK\x03\x04", 4) === 0; }
    elseif (in_array($ext, ['doc', 'xls'], true)) { $ok = strncmp($cab, "\xD0\xCF\x11\xE0", 4) === 0; }
    elseif ($ext === 'txt') { $ok = strpos(substr($bin, 0, 4096), "\0") === false; }
    if (!$ok) {
        throw new InvalidArgumentException('O conteúdo do arquivo não corresponde ao formato .' . $ext . '.');
    }
    $dir = equip_docs_dir($obraId);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $arq = bin2hex(random_bytes(12)) . '.dat';
    if (file_put_contents($dir . '/' . $arq, $bin) === false) {
        throw new RuntimeException('Não consegui gravar o arquivo no servidor.');
    }
    $desc = mb_substr(trim((string)($p['descricao'] ?? '')), 0, 200);
    $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    q_global('INSERT INTO equipamento_docs (obra_id, equip_id, tipo, descricao, validade, arquivo, nome, tam, por, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [(int)$obraId, (int)$equipId, $tipo, $desc !== '' ? $desc : null, $validade !== '' ? $validade : null, $arq, $nomeOrig, strlen($bin), (string)$quem, $agora]);
    return (int)bd()->lastInsertId();
}

/** Apaga os documentos (registro e arquivo) de um equipamento da obra aberta; usado ao excluir o equipamento. */
function equip_docs_apagar($equipId)
{
    $obraId = obra_atual_id();
    foreach (q('SELECT arquivo FROM equipamento_docs WHERE equip_id = ?', [(int)$equipId])->fetchAll() as $d) {
        if ($obraId) { @unlink(equip_docs_dir($obraId) . '/' . basename((string)$d['arquivo'])); }
    }
    q('DELETE FROM equipamento_docs WHERE equip_id = ?', [(int)$equipId]);
}
