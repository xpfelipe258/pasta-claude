<?php
// Administração: usuários, importação/exportação, dados da obra, atualização e histórico.
require __DIR__ . '/inc/nucleo.php';
require __DIR__ . '/inc/modelo.php';
require __DIR__ . '/inc/atualizar.php';
require __DIR__ . '/inc/empresas_obra.php';
require_once __DIR__ . '/inc/empresa_usuario_papeis.php';
require_once __DIR__ . '/inc/organizacao_estrutura.php';
require_once __DIR__ . '/inc/obra_executor_vinculo.php';

$obraSelecionada = exigir_obra_pagina();
$eu = exigir_admin_da_obra((int)$obraSelecionada['id']);   // administrador do sistema ou administrador DESTA obra (quem a criou)
garantir_obra_executoras();
$global = $eu['perfil'] === 'admin';   // só o administrador do sistema mexe no que é global: GitHub, token da API, administradores e usuários de outras obras

// Usuário que o administrador de uma obra pode gerenciar: está nesta obra, não é administrador do sistema e não tem acesso a outras obras
// (as áreas e abas liberadas valem para o usuário em todas as obras dele). O administrador do sistema gerencia todos.
function usuario_gerenciavel($id)
{
    global $global, $eu;
    if ($global) { return true; }
    $id = (int)$id;
    if ($id <= 0 || $id === (int)$eu['id']) { return false; }
    $u = q_global('SELECT perfil, organizacao_id, admin_organizacao FROM usuarios WHERE id = ?', [$id])->fetch();
    if (!$u || $u['perfil'] === 'admin') { return false; }
    if (!empresa_pode_nomear_admin_obra($eu) && ((int)($u['admin_organizacao'] ?? 0) === 1 || q_global('SELECT 1 FROM usuarios_obras WHERE usuario_id = ? AND admin_obra = 1', [$id])->fetchColumn())) { return false; }
    $orgAtor = usuario_organizacao_id($eu)[0];
    if ($orgAtor && (int)($u['organizacao_id'] ?? 0) !== $orgAtor) { return false; }
    $obras = q_global('SELECT obra_id FROM usuarios_obras WHERE usuario_id = ?', [$id])->fetchAll(PDO::FETCH_COLUMN);
    return count($obras) === 1 && (int)$obras[0] === obra_atual_id();
}
// Quem criou a obra aberta (administrador dela para sempre), ou 0 quando não está registrado (obras antigas).
function obra_criador_id()
{
    try { return (int)q_global('SELECT criador_id FROM obras WHERE id = ?', [obra_atual_id()])->fetchColumn(); } catch (Throwable $e) { return 0; }
}
$msg = '';
$erro = '';
$cfg = config();

// Áreas (módulos) e abas/sub-abas que o usuário pode ver, vindas do formulário do pop-up de usuário (novo ou editar). Administrador não tem restrição.
function salvar_acessos_usuario($uid, $perfil)
{
    q_global('DELETE FROM usuarios_modulos WHERE usuario_id=?', [(int)$uid]);
    if ($perfil === 'admin') {
        ui_ocultos_remover($uid);
        return;
    }
    $mods = array_map('strval', (array)($_POST['modulos'] ?? []));
    foreach (modulos_sistema() as $m) {
        if (in_array($m, $mods, true)) {
            q_global('INSERT INTO usuarios_modulos (usuario_id, modulo, permitido) VALUES (?, ?, 1)', [(int)$uid, $m]);
        }
    }
    if (!empty($_POST['ui_enviado'])) {   // o que não veio marcado fica oculto
        ui_ocultos_gravar($uid, array_map('strval', (array)($_POST['abas'] ?? [])), array_map('strval', (array)($_POST['subs'] ?? [])));
    }
}

if (($_GET['acao'] ?? '') === 'exportar') {
    conferir_csrf();
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="obra198_backup_' . date('Ymd_His') . '.json"');
    echo json_encode(exportar_pacote(), JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    conferir_csrf();
    $acao = $_POST['acao'] ?? '';
    try {
        if (!$global && in_array($acao, ['sincronizar_github', 'atualizar', 'gerar_machine_token', 'revogar_machine_token'], true)) {
            throw new InvalidArgumentException('Esta ação é só do administrador do sistema.');
        }
        if (!$global && in_array($acao, ['editar_usuario', 'enviar_reset_usuario', 'senha_usuario', 'alternar_usuario'], true) && !usuario_gerenciavel($_POST['id'] ?? 0)) {
            throw new InvalidArgumentException('Você só gerencia os usuários exclusivos desta obra.');
        }
        if ($acao === 'criar_usuario') {
            $login = trim($_POST['login'] ?? '');
            $email = trim($_POST['email'] ?? '');
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new InvalidArgumentException('Informe um e-mail válido.');
            }
            if ($login === '' || strlen($_POST['senha'] ?? '') < 8) {
                throw new InvalidArgumentException('Informe o login e uma senha com pelo menos 8 caracteres.');
            }
            if (q('SELECT id FROM usuarios WHERE login = ?', [$login])->fetch()) {
                throw new InvalidArgumentException('Já existe um usuário com esse login.');
            }
            if ($email !== '' && q_global('SELECT id FROM usuarios WHERE email = ?', [$email])->fetch()) {
                throw new InvalidArgumentException('E-mail já está em uso por outro usuário.');
            }
            $nivel = in_array($_POST['nivel'] ?? '', ['admin', 'editor', 'leitor'], true) ? $_POST['nivel'] : 'editor';   // nível NESTA obra
            empresa_validar_delegacao($eu, $nivel);
            $perfil = $nivel === 'leitor' ? 'leitura' : 'editor';   // o perfil global nunca é administrador do sistema por aqui
            if ($nivel !== 'admin' && !array_intersect(modulos_sistema(), (array)($_POST['modulos'] ?? []))) { throw new InvalidArgumentException('Marque ao menos uma área de acesso para o usuário.'); }
            $vinculoCadastro=usuario_vinculo_cadastro_obra($eu,$_POST);
            $orgAtor = $vinculoCadastro['org'];   // administrador de uma empresa cliente: o usuário novo é da empresa e conta no limite do plano
            if ($orgAtor) { list($okPlano, $msgPlano) = plano_verificar_usuario($orgAtor); if (!$okPlano) { throw new InvalidArgumentException($msgPlano); } }
            bd()->beginTransaction();
            q('INSERT INTO usuarios (nome, login, senha, perfil, empresa, email, ativo) VALUES (?, ?, ?, ?, ?, ?, 1)',
                [trim($_POST['nome'] ?? $login), $login, password_hash($_POST['senha'], PASSWORD_DEFAULT), $perfil, $vinculoCadastro['empresa'], texto_ou_nulo($email)]);
            $novoUid = (int)bd()->lastInsertId();
            if ($orgAtor) { q_global('UPDATE usuarios SET organizacao_id = ? WHERE id = ?', [$orgAtor, $novoUid]); }
            obra_ligar_usuario($novoUid, obra_atual_id(), $nivel);
            if ($nivel !== 'admin' && !array_intersect(modulos_sistema(), (array)($_POST['modulos'] ?? []))) { throw new InvalidArgumentException('Marque ao menos uma área de acesso para o usuário.'); }
            salvar_acessos_usuario($novoUid, $nivel === 'admin' ? 'admin' : $perfil);
            registrar_alteracao('usuario_criado', ['login' => $login, 'nivel_na_obra' => $nivel]);
            bd()->commit();
            $msg = "Usuário $login criado.";
        } elseif ($acao === 'editar_usuario') {
            $id = (int)($_POST['id'] ?? 0);
            $nome = trim($_POST['nome'] ?? '');
            $login = trim($_POST['login'] ?? '');
            $email = trim($_POST['email'] ?? '');
            $nivel = in_array($_POST['nivel'] ?? '', ['admin', 'editor', 'leitor'], true) ? $_POST['nivel'] : 'editor';   // nível NESTA obra
            $perfil = $nivel === 'leitor' ? 'leitura' : 'editor';
            if ($id <= 0 || $nome === '' || $login === '') {
                throw new InvalidArgumentException('Informe nome e login do usuário.');
            }
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new InvalidArgumentException('Informe um e-mail válido.');
            }
            $existe = q_global('SELECT id FROM usuarios WHERE login = ? AND id <> ?', [$login, $id])->fetch();
            if ($existe) { throw new InvalidArgumentException('Já existe outro usuário com esse login.'); }
            if ($nivel !== 'admin' && !array_intersect(modulos_sistema(), (array)($_POST['modulos'] ?? []))) { throw new InvalidArgumentException('Marque ao menos uma área de acesso para o usuário.'); }
            if (obra_criador_id() === $id && $nivel !== 'admin') { throw new InvalidArgumentException('Quem criou a obra é sempre o administrador dela.'); }
            $alvoAtual = q_global('SELECT u.perfil, u.admin_organizacao, uo.admin_obra FROM usuarios u LEFT JOIN usuarios_obras uo ON uo.usuario_id = u.id AND uo.obra_id = ? WHERE u.id = ?', [obra_atual_id(), $id])->fetch();
            empresa_validar_delegacao($eu, $nivel, $alvoAtual ?: []);
            $perfilFinal = ($alvoAtual && $alvoAtual['perfil'] === 'admin') ? 'admin' : $perfil;   // administrador do sistema continua sendo (só o administrador geral muda isso)
            $vinculoCadastro=usuario_vinculo_cadastro_obra($eu,$_POST,$id);
            bd()->beginTransaction();
            q_global('UPDATE usuarios SET nome=?, login=?, email=?, perfil=?, empresa=?, organizacao_id=? WHERE id=?', [$nome,$login,texto_ou_nulo($email),$perfilFinal,$vinculoCadastro['empresa'],$vinculoCadastro['org']?:null,$id]);
            if ($perfilFinal !== 'admin') { obra_ligar_usuario($id, obra_atual_id(), $nivel); }
            salvar_acessos_usuario($id, $perfilFinal === 'admin' || $nivel === 'admin' ? 'admin' : $perfilFinal);
            registrar_alteracao('usuario_editado', ['id'=>$id,'login'=>$login,'email'=>$email,'nivel_na_obra'=>$nivel]);
            bd()->commit();
            $msg = 'Usuário atualizado.';
        } elseif ($acao === 'obra_nivel' || $acao === 'obra_remover_usuario') {   // nível (administrador da obra, editor ou leitor) e saída DESTA obra
            $id = (int)($_POST['id'] ?? 0);
            $obraId = obra_atual_id();
            $vinculo = q_global('SELECT uo.nivel, uo.admin_obra, u.perfil, u.nome, u.admin_organizacao FROM usuarios_obras uo JOIN usuarios u ON u.id = uo.usuario_id WHERE uo.usuario_id = ? AND uo.obra_id = ?', [$id, $obraId])->fetch();
            if (!$vinculo) { throw new InvalidArgumentException('Este usuário não está nesta obra.'); }
            if ($vinculo['perfil'] === 'admin') { throw new InvalidArgumentException('O administrador geral não é gerenciado por aqui.'); }
            if ($id === (int)$eu['id']) { throw new InvalidArgumentException('Você não pode mudar o próprio nível nem se tirar desta obra.'); }
            if (obra_criador_id() === $id) { throw new InvalidArgumentException('Quem criou a obra é sempre o administrador dela: o nível dele não muda e ele não sai da obra.'); }
            empresa_validar_delegacao($eu, (string)($_POST['nivel'] ?? 'editor'), $vinculo);
            if ($acao === 'obra_remover_usuario') {
                q_global('DELETE FROM usuarios_obras WHERE usuario_id = ? AND obra_id = ?', [$id, $obraId]);
                registrar_alteracao('usuario_removido_da_obra', ['id' => $id]);
                $msg = $vinculo['nome'] . ' saiu desta obra (o cadastro dele continua no sistema).';
            } else {
                $nivel = in_array($_POST['nivel'] ?? '', ['admin', 'editor', 'leitor'], true) ? $_POST['nivel'] : 'editor';
                obra_ligar_usuario($id, $obraId, $nivel);
                registrar_alteracao('usuario_nivel_na_obra', ['id' => $id, 'nivel' => $nivel]);
                $msg = $vinculo['nome'] . ': ' . ['admin' => 'administrador desta obra', 'editor' => 'editor desta obra', 'leitor' => 'leitor desta obra'][$nivel] . '.';
            }
        } elseif ($acao === 'enviar_reset_usuario') {
            $id = (int)($_POST['id'] ?? 0);
            $alvo = q_global('SELECT id,nome,login,email,ativo FROM usuarios WHERE id=?', [$id])->fetch();
            if (!$alvo || !(int)$alvo['ativo']) { throw new InvalidArgumentException('Usuário inválido ou inativo.'); }
            if (empty($alvo['email'])) { throw new InvalidArgumentException('Cadastre um e-mail para este usuário antes de enviar o link.'); }
            if (!enviar_link_redefinicao($alvo)) { throw new InvalidArgumentException('Não foi possível enviar o e-mail. Verifique se o servidor está com envio de e-mail habilitado.'); }
            registrar_alteracao('link_senha_enviado', ['id'=>$id,'email'=>$alvo['email']]);
            $msg = 'Link de redefinição enviado para ' . $alvo['email'] . '.';
        } elseif ($acao === 'senha_usuario') {
            if (strlen($_POST['senha'] ?? '') < 8) {
                throw new InvalidArgumentException('A nova senha precisa ter pelo menos 8 caracteres.');
            }
            q('UPDATE usuarios SET senha = ? WHERE id = ?', [password_hash($_POST['senha'], PASSWORD_DEFAULT), (int)$_POST['id']]);
            registrar_alteracao('senha_redefinida', ['id' => (int)$_POST['id']]);
            $msg = 'Senha redefinida.';
        } elseif ($acao === 'alternar_usuario') {
            $id = (int)$_POST['id'];
            if ($id === (int)$eu['id']) {
                throw new InvalidArgumentException('Você não pode desativar o próprio usuário.');
            }
            q('UPDATE usuarios SET ativo = 1 - ativo WHERE id = ?', [$id]);
            registrar_alteracao('usuario_alternado', ['id' => $id]);
            $msg = 'Situação do usuário alterada.';
        } elseif ($acao === 'empresa_criar_obra') {   // obra própria da empresa (cópia isolada) + usuário dela
            $loginN = trim((string)($_POST['login'] ?? ''));
            if ($loginN === '' || strlen((string)($_POST['senha'] ?? '')) < 8) { throw new InvalidArgumentException('Informe o login e uma senha com pelo menos 8 caracteres.'); }
            if (q_global('SELECT id FROM usuarios WHERE login = ?', [$loginN])->fetch()) { throw new InvalidArgumentException('Já existe um usuário com esse login.'); }
            $executoraOrg = org_espelho_validar(obra_atual_id(), (int)($_POST['executora_org_id'] ?? 0), $eu);
            bd()->beginTransaction();
            $obraNova = obra_empresa_criar(obra_atual_id(), (string)($_POST['empresa'] ?? ''));
            $uid = obra_empresa_criar_usuario($obraNova, (string)($_POST['nome'] ?? ''), (string)($_POST['login'] ?? ''), (string)($_POST['senha'] ?? ''),
                (string)($_POST['email'] ?? ''), (array)($_POST['modulos'] ?? []));
            if ($executoraOrg) {
                q_global("UPDATE usuarios SET organizacao_id = ?, papel = 'editor_empresa' WHERE id = ?", [$executoraOrg, $uid]);
                organizacao_vincular_obra($executoraOrg, $obraNova);
                if (!q_global('SELECT 1 FROM obra_executoras WHERE obra_id=? AND executora_id=?', [obra_atual_id(), $executoraOrg])->fetchColumn()) {
                    q_global('INSERT INTO obra_executoras VALUES (?,?,?,?,?,?)', [obra_atual_id(), $executoraOrg, $obraNova, (string)($_POST['empresa'] ?? ''), (int)$eu['id'], planos_agora()]);
                }
            }
            bd()->commit();
            $msg = 'Obra própria criada para ' . ($_POST['empresa'] ?? '') . ' e usuário “' . $loginN . '” liberado somente nela.';
        } elseif ($acao === 'empresa_novo_usuario') {
            $espelhoId = (int)($_POST['obra_id'] ?? 0);
            $espelho = q_global('SELECT origem_obra_id, organizacao_id FROM obras WHERE id=?', [$espelhoId])->fetch();
            if (!$espelho || (!$global && (int)$espelho['origem_obra_id'] !== obra_atual_id())) { throw new InvalidArgumentException('Este espelho não pertence à obra aberta.'); }
            $orgEspelho = (int)($espelho['organizacao_id'] ?? 0);
            if ($orgEspelho) { list($okPlano,$msgPlano) = plano_verificar_usuario($orgEspelho); if (!$okPlano) { throw new InvalidArgumentException($msgPlano); } }
            bd()->beginTransaction();
            $uidEspelho = obra_empresa_criar_usuario($espelhoId, (string)($_POST['nome'] ?? ''), (string)($_POST['login'] ?? ''), (string)($_POST['senha'] ?? ''), (string)($_POST['email'] ?? ''), (array)($_POST['modulos'] ?? []));
            if ($orgEspelho) { q_global("UPDATE usuarios SET organizacao_id=?, papel='editor_empresa' WHERE id=?", [$orgEspelho,$uidEspelho]); }
            bd()->commit();
            $msg = 'Usuário criado nesta obra de empresa.';
        } elseif ($acao === 'empresa_espelhar_producao_bm') {
            if (obra_empresa_info() || trim((string)($_POST['confirmar'] ?? '')) !== 'ESPELHAR') {
                throw new InvalidArgumentException('Abra a obra principal e digite ESPELHAR para confirmar.');
            }
            $copiados = obra_empresa_espelhar_producao_bm((int)obra_atual_id());
            $msg = 'Produção e medição copiadas para ' . implode(', ', $copiados) . '. Cópias anteriores guardadas.';
        } elseif ($acao === 'empresa_atualizar_obra') {
            $oid = (int)($_POST['obra_id'] ?? 0);
            $o = q_global('SELECT nome, origem_obra_id FROM obras WHERE id = ?', [$oid])->fetch();
            if (!$o || (int)$o['origem_obra_id'] !== obra_atual_id()) { throw new InvalidArgumentException('Esta obra de empresa não pertence à obra aberta.'); }
            $c = obra_empresa_atualizar($oid) ?: [];
            $msg = 'Obra “' . $o['nome'] . '” atualizada com o que é novo na obra principal (' . array_sum($c) . ' lançamento(s)) e com os planos 5W2H. Nada que a empresa lançou foi apagado.';
        } elseif ($acao === 'empresa_recarregar_obra') {
            $oid = (int)($_POST['obra_id'] ?? 0);
            $o = q_global('SELECT nome, origem_obra_id FROM obras WHERE id = ?', [$oid])->fetch();
            if (!$o || (int)$o['origem_obra_id'] !== obra_atual_id()) { throw new InvalidArgumentException('Esta obra de empresa não pertence à obra aberta.'); }
            if (trim((string)($_POST['confirmar'] ?? '')) !== 'RECARREGAR') { throw new InvalidArgumentException('Digite RECARREGAR para confirmar.'); }
            obra_empresa_recarregar($oid);
            $msg = 'Obra “' . $o['nome'] . '” recarregada a partir da obra principal. O que a empresa tinha lançado nela foi apagado.';
        } elseif ($acao === 'importar') {
            if (empty($_POST['confirmo'])) {
                throw new InvalidArgumentException('Marque a confirmação: a importação substitui os dados da obra.');
            }
            if (empty($_FILES['arquivo']['tmp_name']) || !is_uploaded_file($_FILES['arquivo']['tmp_name'])) {
                throw new InvalidArgumentException('Selecione o arquivo JSON exportado pelo programa.');
            }
            $pacote = json_decode(file_get_contents($_FILES['arquivo']['tmp_name']), true);
            if (!is_array($pacote)) {
                throw new InvalidArgumentException('O arquivo enviado não é um JSON válido.');
            }
            importar_pacote($pacote);
            $msg = 'Dados importados com sucesso.';
        } elseif ($acao === 'importar_estoque') {
            // Substitui SÓ o documento de estoque. Produção, apontamentos,
            // medições e usuários não são tocados.
            if (!empty($_FILES['arquivo_estoque']['tmp_name']) && is_uploaded_file($_FILES['arquivo_estoque']['tmp_name'])) {
                $txt = file_get_contents($_FILES['arquivo_estoque']['tmp_name']);
                $origem = 'arquivo enviado';
            } else {
                $arq = __DIR__ . '/inc/estoque_inicial.json';
                if (!is_file($arq)) {
                    throw new InvalidArgumentException('inc/estoque_inicial.json não encontrado no servidor.');
                }
                $txt = file_get_contents($arq);
                $origem = 'inc/estoque_inicial.json';
            }
            $estoque = json_decode($txt, true);
            if (!is_array($estoque) || empty($estoque['materiais'])) {
                throw new InvalidArgumentException('JSON inválido: esperado um documento de estoque com a lista "materiais".');
            }
            estoque_planilha_gravar($estoque);
            registrar_alteracao('estoque_importado', ['origem' => $origem, 'materiais' => count($estoque['materiais'])]);
            $msg = sprintf('Estoque atualizado a partir de %s: %d materiais e %d remessas. Produção, apontamentos e medições não foram alterados.',
                $origem, count($estoque['materiais']), count($estoque['remessas']['itens'] ?? []));
        } elseif ($acao === 'salvar_tema') {
            $tema = (string)($_POST['tema'] ?? '');
            if ($tema !== '' && !in_array($tema, TEMAS_VALIDOS, true)) {
                throw new InvalidArgumentException('Tema inválido.');
            }
            $menu = (string)($_POST['menu'] ?? 'lateral');
            if (!in_array($menu, MENUS_VALIDOS, true)) {
                throw new InvalidArgumentException('Posição do menu inválida.');
            }
            q_global('UPDATE usuarios SET tema=?, menu_pos=? WHERE id=?', [$tema !== '' ? $tema : null, $menu === 'topo' ? 'topo' : null, $eu['id']]);
            $GLOBALS['tema_override'] = $tema;   // a página já aplica o tema escolhido
            $GLOBALS['menu_override'] = $menu;
            $msg = 'Aparência atualizada: tema ' . ['' => 'automático (segue o aparelho)', 'light' => 'branco', 'dark' => 'preto', 'space' => 'espacial', 'nevoa' => 'Névoa', 'grafite' => 'Grafite', 'salvia' => 'Sálvia'][$tema] . ', menu ' . ($menu === 'topo' ? 'na barra superior' : 'lateral') . '. Vale para o seu usuário em todas as telas.';
        } elseif ($acao === 'obra') {
            if (!data_valida($_POST['data_inicio'] ?? '') || !data_valida($_POST['data_fim'] ?? '') || $_POST['data_fim'] < $_POST['data_inicio']) {
                throw new InvalidArgumentException('Datas da obra inválidas.');
            }
            sistema_gravar('obra_nome', trim($_POST['obra_nome'] ?? 'OBRA'));
            sistema_gravar('data_inicio', $_POST['data_inicio']);
            sistema_gravar('data_fim', $_POST['data_fim']);
            q_global('UPDATE obras SET nome=?, data_inicio=?, data_fim=? WHERE id=?', [
                trim($_POST['obra_nome'] ?? 'OBRA'), $_POST['data_inicio'], $_POST['data_fim'], obra_atual_id()
            ]);
            registrar_alteracao('obra', ['nome' => $_POST['obra_nome'], 'inicio' => $_POST['data_inicio'], 'fim' => $_POST['data_fim']]);
            $msg = 'Dados da obra atualizados.';
        } elseif ($acao === 'logos_relatorio') {   // capa dos relatórios: própria empresa (gestão) e cliente; o mesmo cadastro de Central de obras › Editar dados da obra
            $mud = [];
            foreach (['logo_relatorio_gestao' => 'gestão', 'logo_relatorio_cliente' => 'cliente'] as $campo => $rot) {
                $remover = !empty($_POST['remover_' . $campo]);
                $logo = $remover ? '' : imagem_upload_para_data_uri($campo);
                if (!$remover && $logo === '') {
                    continue;
                }
                q_global('DELETE FROM obra_config WHERE obra_id = ? AND chave = ?', [obra_atual_id(), $campo]);
                if ($logo !== '') {
                    q_global('INSERT INTO obra_config (obra_id, chave, valor) VALUES (?, ?, ?)', [obra_atual_id(), $campo, $logo]);
                }
                $mud[] = ($remover ? 'removido o logo do ' : 'novo logo do ') . $rot;
            }
            if (!$mud) {
                throw new InvalidArgumentException('Escolha um arquivo de logo ou marque para voltar ao padrão.');
            }
            registrar_alteracao('logos_relatorio', ['alteracoes' => $mud]);
            $msg = 'Logos dos relatórios: ' . implode(', ', $mud) . '.';
        } elseif ($acao === 'bm_modo') {   // forma de medição da obra: pela produção lançada (padrão) ou BM manual
            $modo = ($_POST['bm_modo'] ?? '') === 'manual' ? 'manual' : 'producao';
            sistema_gravar('bm_modo', $modo);
            registrar_alteracao('bm_modo', ['modo' => $modo]);
            $msg = $modo === 'manual' ? 'Medição em BM manual: o avanço de cada atividade é informado no Boletim.' : 'Medição baseada na produção lançada.';
        } elseif ($acao === 'sincronizar_github') {
            $r   = sincronizar_para_github($cfg);
            $msg = $r['mensagem'];
        } elseif ($acao === 'atualizar') {
            throw new InvalidArgumentException('Atualização automática pausada nesta edição multiobras. Instale somente pacotes compatíveis para não perder o isolamento dos projetos.');
        } elseif ($acao === 'gerar_machine_token') {
            $token = bin2hex(random_bytes(32));
            sistema_gravar('machine_token', $token);
            registrar_alteracao('machine_token_gerado', ['por' => $eu['login']]);
            $msg = 'TOKEN_GERADO:' . $token;
        } elseif ($acao === 'revogar_machine_token') {
            sistema_gravar('machine_token', '');
            registrar_alteracao('machine_token_revogado', ['por' => $eu['login']]);
            $msg = 'Token revogado. Chamadas via Bearer serão recusadas.';
        }
        // Auto-sync para o GitHub após qualquer ação bem-sucedida (exceto a própria sync)
        // A sincronização roda DEPOIS de a página ser entregue (no fim deste arquivo): enviar tudo ao GitHub dentro do
        // pedido passava de 60 s e o servidor devolvia 504. Trocar o tema é preferência pessoal e não sincroniza.
        if ($acao !== 'sincronizar_github' && $acao !== 'salvar_tema' && !empty($cfg['github_token'])) {
            $sincronizarDepois = true;
        }
    } catch (InvalidArgumentException $e) {
        if (bd()->inTransaction()) { bd()->rollBack(); }
        $erro = $e->getMessage();
    } catch (Throwable $e) {
        if (bd()->inTransaction()) { bd()->rollBack(); }
        $erro = 'Falha: ' . $e->getMessage();
    }
}

// Só quem está ligado a ESTA obra (o administrador geral tem acesso a todas e é gerenciado em Painel administrativo › Usuários).
$usuarios = q_global("SELECT u.id, u.nome, u.login, u.perfil, u.empresa, u.email, u.ativo, uo.nivel AS nivel_obra, uo.admin_obra FROM usuarios u JOIN usuarios_obras uo ON uo.usuario_id = u.id
    WHERE uo.obra_id = ? AND u.perfil <> 'admin' ORDER BY u.nome", [obra_atual_id()])->fetchAll();
$criadorObra = obra_criador_id();
foreach ($usuarios as &$uu) { $uu['nivel'] = (int)$uu['admin_obra'] ? 'admin' : (in_array($uu['nivel_obra'], ['editor', 'leitor'], true) ? $uu['nivel_obra'] : ($uu['perfil'] === 'leitura' ? 'leitor' : 'editor')); } unset($uu);
$modsPorUsuario=[]; foreach (q_global('SELECT usuario_id,modulo FROM usuarios_modulos WHERE permitido=1')->fetchAll() as $x) $modsPorUsuario[(int)$x['usuario_id']][]=$x['modulo'];
$empresas = q('SELECT nome FROM empresas ORDER BY ordem')->fetchAll(PDO::FETCH_COLUMN);
$ehObraEmpresa = obra_empresa_info() !== null;
$empresasObra = $ehObraEmpresa ? [] : eo_listar();
$obrasEmpresa = $ehObraEmpresa ? [] : obra_empresa_listar(obra_atual_id());
$executorasEspelho = $ehObraEmpresa ? [] : org_espelho_opcoes(obra_atual_id(), $eu);
$usuariosDaObra = [];
foreach ($obrasEmpresa as $oe) {
    $usuariosDaObra[(int)$oe['id']] = q_global('SELECT u.nome, u.login, u.ativo FROM usuarios u JOIN usuarios_obras uo ON uo.usuario_id = u.id WHERE uo.obra_id = ? ORDER BY u.nome', [(int)$oe['id']])->fetchAll();
}
$historico = q('SELECT * FROM historico ORDER BY id DESC LIMIT 5')->fetchAll();
$obra = obra_info();
$csrf = token_csrf();
$token_ativo = (sistema_ler('machine_token', '') !== '');
$novo_token = '';
if (strncmp($msg, 'TOKEN_GERADO:', 13) === 0) {
    $novo_token = substr($msg, 13);
    $msg = 'Token gerado. Copie-o agora — ele não será exibido novamente.';
}
pagina_inicio('Administração');
?>
<header class="topo">
  <div class="marca"><span class="marca-sigla">198</span><div><h1>Administração</h1>
    <div class="usuario"><span><?= h(usuario_rotulo_empresa($eu)) ?></span><a href="dashboard_admin.php">Dashboard geral</a><a href="obras.php">Central de obras</a><?php if ($global): ?><a href="admin_planos.php">Comercial</a><?php endif; ?><a href="index.php">Voltar ao sistema</a><a href="sair.php">Sair</a></div></div></div>
</header>
<main class="admin">
  <?php if ($msg): ?><div class="faixa ok-faixa"><?= h($msg) ?></div><?php endif; ?>
  <?php if ($erro): ?><div class="faixa"><?= h($erro) ?></div><?php endif; ?>

  <section class="bloco tema-bloco">
    <div class="bloco-cab"><div><h2>Aparência</h2><span class="nota">Escolha o tema para melhorar a visualização. A preferência fica salva no seu usuário e vale no painel, no dashboard e na administração.</span></div></div>
    <form method="post" class="tema-form">
      <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="salvar_tema">
      <?php $temaAtual = tema_do_usuario(); foreach ([['light', 'Branco', 'Claro, fundo branco-gelo'], ['dark', 'Preto', 'Escuro, descansa a vista'], ['space', 'Espacial', 'Nebulosa azul-noite com estrelas e cartões de vidro'], ['nevoa', 'Névoa', 'Claro e suave, azul-índigo, cantos arredondados'], ['grafite', 'Grafite', 'Menu escuro elegante, conteúdo claro, destaque vermelho'], ['salvia', 'Sálvia', 'Tons de areia e verde-sálvia, botões em pílula'], ['', 'Automático', 'Segue o aparelho (claro ou escuro)']] as [$v, $rot, $dica]): ?>
        <label class="tema-op<?= $temaAtual === $v ? ' sel' : '' ?>">
          <input type="radio" name="tema" value="<?= h($v) ?>" <?= $temaAtual === $v ? 'checked' : '' ?>>
          <span class="tema-prev tema-prev-<?= $v === '' ? 'auto' : h($v) ?>"><i></i><i></i><i></i></span>
          <b><?= h($rot) ?></b><small><?= h($dica) ?></small>
        </label>
      <?php endforeach; ?>
      <div class="menu-pos">
        <b>Posição do menu</b>
        <?php $menuAtual = menu_do_usuario(); foreach ([['lateral', 'Lateral', 'Lista de áreas e abas na lateral esquerda'], ['topo', 'Barra superior', 'Áreas em abas no topo; ao clicar numa área, escolha a aba']] as [$mv, $mr, $md]): ?>
          <label class="menu-op<?= $menuAtual === $mv ? ' sel' : '' ?>"><input type="radio" name="menu" value="<?= h($mv) ?>" <?= $menuAtual === $mv ? 'checked' : '' ?>><span class="menu-prev menu-prev-<?= h($mv) ?>"><i></i><i></i><i></i></span><b><?= h($mr) ?></b><small><?= h($md) ?></small></label>
        <?php endforeach; ?>
      </div>
      <button class="btn primario">Salvar aparência</button>
    </form>
  </section>
  <style>
    .tema-form{display:flex;flex-wrap:wrap;gap:12px;align-items:stretch}.tema-op{display:flex;flex-direction:column;gap:4px;width:200px;padding:10px;border:2px solid var(--linha);border-radius:12px;cursor:pointer;background:var(--campo)}
    .tema-op.sel,.tema-op:has(input:checked){border-color:var(--acento);box-shadow:0 0 0 3px var(--acento-suave)}.tema-op input{position:absolute;opacity:0;pointer-events:none}.tema-op small{color:var(--fg2);font-size:.75rem}
    .tema-prev{display:flex;gap:5px;align-items:flex-end;height:64px;border-radius:8px;padding:8px;border:1px solid rgba(128,128,128,.35)}.tema-prev i{flex:1;border-radius:4px;height:60%}.tema-prev i:nth-child(2){height:85%}.tema-prev i:nth-child(3){height:45%}
    .tema-prev-light{background:#f4f3ef}.tema-prev-light i{background:#1f4fbf}
    .tema-prev-dark{background:#131312}.tema-prev-dark i{background:#5b8def}
    .tema-prev-space{background:radial-gradient(1.5px 1.5px at 15% 25%,#fff,transparent),radial-gradient(1px 1px at 70% 20%,#fff,transparent),radial-gradient(1.2px 1.2px at 85% 70%,#cfd8ff,transparent),radial-gradient(ellipse at 90% 0,rgba(139,92,246,.6),transparent 60%),radial-gradient(ellipse at 0 100%,rgba(37,99,235,.55),transparent 60%),#0b1030}.tema-prev-space i{background:linear-gradient(180deg,#a78bfa,#60a5fa)}
    .tema-prev-auto{background:linear-gradient(90deg,#f4f3ef 50%,#131312 50%)}.tema-prev-auto i{background:#5b8def}
    .tema-form .btn{align-self:flex-end}
    .tema-prev-nevoa{background:#f6f7fb}.tema-prev-nevoa i{background:#4f6bed}
    .tema-prev-grafite{background:linear-gradient(90deg,#12151c 30%,#f3f4f6 30%)}.tema-prev-grafite i{background:#d4352f}
    .tema-prev-salvia{background:#f4f1ea}.tema-prev-salvia i{background:#2f6f5b;border-radius:99px}
    .menu-pos{flex-basis:100%;display:flex;flex-wrap:wrap;gap:12px;align-items:stretch;margin-top:6px}.menu-pos>b{flex-basis:100%}
    .menu-op{position:relative;display:flex;flex-direction:column;gap:4px;width:200px;padding:10px;border:2px solid var(--linha);border-radius:12px;cursor:pointer;background:var(--campo)}.menu-op:has(input:checked){border-color:var(--acento);box-shadow:0 0 0 3px var(--acento-suave)}.menu-op input{position:absolute;opacity:0;pointer-events:none}.menu-op small{color:var(--fg2);font-size:.75rem}
    .menu-prev{position:relative;height:54px;border-radius:8px;border:1px solid rgba(128,128,128,.35);background:var(--bg);overflow:hidden}.menu-prev i{position:absolute;background:var(--linha-forte);border-radius:3px}
    .menu-prev-lateral i:nth-child(1){left:0;top:0;bottom:0;width:30%;border-radius:0;background:var(--linha)}.menu-prev-lateral i:nth-child(2){left:38%;top:10px;right:10px;height:12px}.menu-prev-lateral i:nth-child(3){left:38%;top:28px;right:30px;height:12px}
    .menu-prev-topo i:nth-child(1){left:0;top:0;right:0;height:16px;border-radius:0;background:var(--linha)}.menu-prev-topo i:nth-child(2){left:10px;top:26px;right:10px;height:10px}.menu-prev-topo i:nth-child(3){left:10px;top:42px;right:40px;height:8px}
  </style>
  <script>
    document.querySelectorAll('.tema-form input[name=tema]').forEach(r => r.addEventListener('change', () => {   // prévia imediata, antes de salvar
      const v = document.querySelector('.tema-form input[name=tema]:checked').value, el = document.documentElement;
      v ? el.setAttribute('data-theme', v) : el.removeAttribute('data-theme');
      document.querySelectorAll('.tema-op').forEach(o => o.classList.toggle('sel', o.contains(r) && r.checked));
    }));
  </script>

  <section class="bloco usuarios-bloco">
    <div class="bloco-cab usuarios-cab">
      <div><h2>Usuários desta obra</h2><span class="nota">Só quem tem acesso a esta obra. <b>Administrador da obra</b>: gerencia os usuários e tudo nela · <b>Editor</b>: lança e cadastra · <b>Leitor</b>: só consulta. Quem criou a obra é sempre o administrador dela. O administrador geral do sistema é gerenciado em Painel administrativo › Usuários.</span></div>
      <button type="button" class="btn primario" id="btnNovoUsuario">+ Novo usuário</button>
    </div>
    <div class="tabela-rolagem"><table class="usuarios-tabela">
      <thead><tr><th>Nome</th><th>Login</th><th>E-mail</th><th>Nível nesta obra</th><th>Empresa</th><th>Áreas</th><th>Situação</th><th>Redefinir senha</th><th>Ações</th></tr></thead>
      <tbody>
      <?php foreach ($usuarios as $u): ?>
        <tr>
          <td><b><?= h($u['nome']) ?></b></td><td><?= h($u['login']) ?></td><td><?= $u['email'] ? h($u['email']) : '<span class="nota">sem e-mail</span>' ?></td><td><?php $ehCriador = $criadorObra === (int)$u['id']; $euMesmo = (int)$u['id'] === (int)$eu['id']; ?><?php if ($ehCriador || $euMesmo || (!empresa_pode_nomear_admin_obra($eu) && $u['nivel'] === 'admin')): ?><span class="farol f-verde"><?= $u['nivel'] === 'admin' ? 'ADMINISTRADOR DA OBRA' : ($u['nivel'] === 'leitor' ? 'LEITOR' : 'EDITOR') ?></span><br><span class="nota"><?= $ehCriador ? 'criador da obra' : ($euMesmo ? 'você' : 'definido pela empresa') ?></span><?php else: ?><form method="post" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="obra_nivel"><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><select name="nivel" onchange="this.form.submit()"><?php if (empresa_pode_nomear_admin_obra($eu)): ?><option value="admin"<?= $u['nivel'] === 'admin' ? ' selected' : '' ?>>Administrador da obra</option><?php endif; ?><option value="editor"<?= $u['nivel'] === 'editor' ? ' selected' : '' ?>>Editor</option><option value="leitor"<?= $u['nivel'] === 'leitor' ? ' selected' : '' ?>>Leitor</option></select></form><?php endif; ?></td><td><?= h(usuario_identidade_empresa($u)['empresa_nome']) ?></td>
          <?php $ocuU = ui_ocultos_usuario($u); $modsU = $modsPorUsuario[(int)$u['id']] ?? modulos_sistema(); $nOcu = count($ocuU['abas']) + count($ocuU['subs']); ?>
          <td><?php if ($u['nivel']==='admin'): ?><span class="farol f-verde">TODAS AS ÁREAS DA OBRA</span><?php else: ?><span class="nota"><?= h(implode(', ', array_map('ucfirst', array_values(array_intersect(modulos_sistema(), $modsU))))) ?></span><?php if ($nOcu): ?><br><span class="nota">· <?= (int)count($ocuU['abas']) ?> aba(s) e <?= (int)count($ocuU['subs']) ?> sub-aba(s) ocultas</span><?php endif; ?><br><span class="nota">Altere em <b>Editar</b></span><?php endif; ?></td>
          <td><span class="farol f-<?= $u['ativo'] ? 'verde' : 'pendente' ?>"><?= $u['ativo'] ? 'ATIVO' : 'INATIVO' ?></span></td>
          <td><?php if (!usuario_gerenciavel($u['id'])): ?><span class="nota">Usuário de outras obras: dados e senha só pelo administrador geral.</span><?php else: ?><div class="acoes-usuario"><form method="post" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="senha_usuario"><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><input type="password" name="senha" placeholder="nova senha" minlength="8" required><button class="btn">Salvar</button></form><form method="post" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="enviar_reset_usuario"><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><button class="btn" <?= $u['email'] ? '' : 'disabled title="Cadastre e-mail antes"' ?>>Enviar link</button></form></div><?php endif; ?></td>
          <td><div class="acoes-usuario"><?php if (usuario_gerenciavel($u['id'])): ?><button type="button" class="btn" data-editar-usuario data-id="<?= (int)$u['id'] ?>" data-nome="<?= h($u['nome']) ?>" data-login="<?= h($u['login']) ?>" data-email="<?= h($u['email'] ?? '') ?>" data-nivel="<?= h($u['nivel']) ?>" data-org="<?= (int)usuario_identidade_empresa($u)['organizacao_id'] ?>" data-empresa="<?= h($u['empresa'] ?? '') ?>" data-modulos="<?= h(implode(',', array_values(array_intersect(modulos_sistema(), $modsU)))) ?>" data-abas-ocultas="<?= h(implode(',', $ocuU['abas'])) ?>" data-subs-ocultas="<?= h(implode(',', $ocuU['subs'])) ?>">Editar</button><form method="post" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="alternar_usuario"><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><button class="btn"><?= $u['ativo'] ? 'Desativar' : 'Ativar' ?></button></form><?php endif; ?><?php if (!$ehCriador && !$euMesmo): ?><form method="post" class="inline" onsubmit="return confirm('Tirar este usuário desta obra? O cadastro dele continua no sistema.')"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="obra_remover_usuario"><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><button class="btn">Tirar da obra</button></form><?php endif; ?></div></td>
        </tr>
      <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>

  <?php if (!$ehObraEmpresa): ?>
  <section class="bloco" id="empresasObra">
    <div class="bloco-cab"><div><h2>Empresas e catálogo de serviços</h2><span class="nota">Cadastre empresas novas, serviços da grade, catálogo de atividades e <b>aditivos de contrato</b> desta obra (<?= count($empresasObra) ?> empresa(s) hoje).</span></div>
      <a class="btn primario" href="obra_empresas.php?obra=<?= (int)obra_atual_id() ?>">Abrir empresas, catálogo e aditivos</a></div>
  </section>
  <?php endif; ?>

  <?php if (!$ehObraEmpresa): ?>
  <section class="bloco" id="obrasEmpresas">
    <div class="bloco-cab"><div><h2>Obra própria de cada empresa</h2><span class="nota">Cada empresa recebe uma obra só dela (cópia do que é dela nesta obra), com usuário próprio. O que a empresa lança ou altera lá <b>não altera esta obra</b>.</span></div></div>
    <form method="post" class="acoes">
      <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <input type="hidden" name="acao" value="empresa_espelhar_producao_bm">
      <label>Digite ESPELHAR para substituir a produção e os BMs de todos os espelhos vinculados a esta obra. O sistema guarda uma cópia anterior.
        <input name="confirmar" required pattern="ESPELHAR" autocomplete="off">
      </label>
      <button class="btn primario" type="submit">Copiar produção e medição para os espelhos</button>
    </form>
    <div class="tabela-rolagem"><table>
      <thead><tr><th>Empresa</th><th>Obra própria</th><th>Usuários da empresa</th><th>Ações</th></tr></thead>
      <tbody>
      <?php foreach ($empresas as $emp): $oe = $obrasEmpresa[mb_strtoupper($emp)] ?? null; ?>
      <tr>
        <td><b><?= h($emp) ?></b></td>
        <?php if ($oe): ?>
        <td><?= h($oe['nome']) ?><br><span class="nota">criada em <?= h(date('d/m/Y H:i', strtotime((string)$oe['criado_em']))) ?></span></td>
        <td><?php foreach ($usuariosDaObra[(int)$oe['id']] ?? [] as $uo): ?><div><?= h($uo['nome']) ?> <span class="nota">(<?= h($uo['login']) ?><?= $uo['ativo'] ? '' : ' · inativo' ?>)</span></div><?php endforeach; ?><?php if (empty($usuariosDaObra[(int)$oe['id']])): ?><span class="nota">nenhum usuário</span><?php endif; ?></td>
        <td><div class="acoes-usuario">
          <details class="acesso-editar"><summary>+ Usuário</summary>
            <form method="post" class="access-checks access-checks-col">
              <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="empresa_novo_usuario"><input type="hidden" name="obra_id" value="<?= (int)$oe['id'] ?>">
              <input name="nome" placeholder="Nome" required autocomplete="off"><input name="login" placeholder="Login" required autocomplete="off"><input name="email" type="email" placeholder="E-mail (opcional)" autocomplete="off"><input name="senha" type="password" placeholder="Senha inicial (8+)" minlength="8" required autocomplete="new-password">
              <?php foreach (modulos_sistema() as $m): ?><label class="check"><input type="checkbox" name="modulos[]" value="<?= h($m) ?>" <?= in_array($m, OE_MODULOS_PADRAO, true) ? 'checked' : '' ?>><?= h(ucfirst($m)) ?></label><?php endforeach; ?>
              <button class="btn">Criar usuário</button>
            </form>
          </details>
          <form method="post" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="empresa_atualizar_obra"><input type="hidden" name="obra_id" value="<?= (int)$oe['id'] ?>"><button class="btn" title="Traz o que é novo da obra principal (lançamentos e planos) sem apagar o que a empresa lançou">Atualizar (sem apagar)</button></form>
          <details class="acesso-editar"><summary>Recarregar da obra principal</summary>
            <form method="post" class="access-checks access-checks-col">
              <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="empresa_recarregar_obra"><input type="hidden" name="obra_id" value="<?= (int)$oe['id'] ?>">
              <p class="nota">Apaga TUDO que a empresa lançou na obra dela e copia de novo o que é dela desta obra. Digite <b>RECARREGAR</b>:</p>
              <input name="confirmar" placeholder="RECARREGAR" autocomplete="off" required><button class="btn perigo">Recarregar</button>
            </form>
          </details>
          <form method="post" action="obras.php" class="inline"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="abrir"><input type="hidden" name="obra_id" value="<?= (int)$oe['id'] ?>"><button class="btn">Abrir a obra dela</button></form>
        </div></td>
        <?php else: ?>
        <td colspan="2"><span class="nota">Ainda sem obra própria.</span></td>
        <td><details class="acesso-editar"><summary>Criar obra própria + usuário</summary>
          <form method="post" class="access-checks access-checks-col">
            <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="empresa_criar_obra"><input type="hidden" name="empresa" value="<?= h($emp) ?>">
            <?php if ($executorasEspelho): ?><label>Cadastro da empresa executora<select name="executora_org_id"><option value="0">Manter vínculo anterior (cadastro legado)</option><?php foreach ($executorasEspelho as $execOrg): ?><option value="<?= (int)$execOrg['id'] ?>"><?= h($execOrg['nome']) ?></option><?php endforeach; ?></select></label><p class="nota">O espelho continua independente. Ao escolher a executora, o administrador da empresa passa a gerenciar seus usuários e os administradores desta obra.</p><?php endif; ?>
            <p class="nota">Cria a obra “<?= h($obra['nome'] ?? 'obra') ?> — <?= h($emp) ?>” com os dados da <?= h($emp) ?> e o usuário abaixo (acesso só a essa obra).</p>
            <input name="nome" placeholder="Nome do usuário" required autocomplete="off"><input name="login" placeholder="Login" required autocomplete="off"><input name="email" type="email" placeholder="E-mail (opcional)" autocomplete="off"><input name="senha" type="password" placeholder="Senha inicial (8+)" minlength="8" required autocomplete="new-password">
            <?php foreach (modulos_sistema() as $m): ?><label class="check"><input type="checkbox" name="modulos[]" value="<?= h($m) ?>" <?= in_array($m, OE_MODULOS_PADRAO, true) ? 'checked' : '' ?>><?= h(ucfirst($m)) ?></label><?php endforeach; ?>
            <button class="btn primario">Criar</button>
          </form></details></td>
        <?php endif; ?>
      </tr>
      <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>
  <?php else: ?>
  <section class="bloco"><div class="bloco-cab"><h2>Obra própria de empresa</h2></div><p class="nota">Você está dentro da obra própria da empresa <b><?= h(obra_empresa_info()['empresa']) ?></b> (cópia isolada de “<?= h(obra_empresa_info()['origem_nome']) ?>”). Para criar ou recarregar obras de empresas, abra a obra principal.</p></section>
  <?php endif; ?>

  <div class="modal-admin" id="modalNovoUsuario" hidden>
    <div class="modal-admin-fundo" data-fechar-modal></div>
    <div class="modal-admin-caixa" role="dialog" aria-modal="true" aria-labelledby="tituloNovoUsuario">
      <div class="modal-admin-topo"><div><h2 id="tituloNovoUsuario">Criar novo usuário</h2><p id="textoModalUsuario">Defina os dados do login, e-mail e quais menus esse usuário poderá acessar.</p></div><button type="button" class="modal-admin-x" data-fechar-modal aria-label="Fechar">×</button></div>
      <form method="post" class="form-novo-usuario">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="criar_usuario"><input type="hidden" name="id" value="">
        <div class="grade-modal"><label>Nome<input name="nome" required autocomplete="off"></label><label>Login<input name="login" required autocomplete="off"></label><label>E-mail para redefinir senha<input name="email" type="email" autocomplete="email" placeholder="usuario@empresa.com"></label><label class="campo-senha-modal">Senha inicial<input name="senha" type="password" minlength="8" required autocomplete="new-password"></label><label>Nível nesta obra<select name="nivel" id="novoPerfil"><option value="editor">Editor</option><option value="leitor">Leitor</option><?php if (empresa_pode_nomear_admin_obra($eu)): ?><option value="admin">Administrador da obra</option><?php endif; ?></select></label><?= usuario_vinculo_campo_obra($eu) ?></div>
        <fieldset class="acesso-modulos" id="novoAcessos"><legend>Nível de acesso por menu</legend><p class="nota">Marque somente os menus que o usuário poderá visualizar. Os alertas do dashboard também seguirão estas permissões.</p><div class="acesso-grade"><?php foreach (modulos_sistema() as $m): ?><label class="check acesso-card"><input type="checkbox" name="modulos[]" value="<?= h($m) ?>" checked><span><?= h(ucfirst($m)) ?></span></label><?php endforeach; ?></div><details class="acesso-abas"><summary>Abas e sub-abas visíveis</summary><input type="hidden" name="ui_enviado" value="1"><p class="nota">Desmarque o que este usuário não deve ver. A área inteira continua valendo pela marcação acima.</p><div class="acesso-abas-lista"><?php foreach (ui_catalogo() as $areaCat): ?><div class="acesso-area"><b><?= h($areaCat[1]) ?></b><?php foreach ($areaCat[2] as $abaCat): ?><label class="check"><input type="checkbox" name="abas[]" value="<?= h($abaCat[0]) ?>" checked><?= h($abaCat[1]) ?></label><?php foreach ($abaCat[2] as $subCat): ?><label class="check acesso-sub"><input type="checkbox" name="subs[]" value="<?= h($abaCat[0] . ':' . $subCat[0]) ?>" checked><?= h($subCat[1]) ?></label><?php endforeach; ?><?php endforeach; ?></div><?php endforeach; ?></div></details><small>Administradores sempre têm acesso total.</small></fieldset>
        <div class="modal-admin-acoes"><button type="button" class="btn" data-fechar-modal>Cancelar</button><button class="btn primario" id="btnSalvarUsuarioModal">Criar usuário</button></div>
      </form>
    </div>
  </div>
  <script>
  (()=>{const m=document.getElementById('modalNovoUsuario'),b=document.getElementById('btnNovoUsuario'),p=document.getElementById('novoPerfil'),a=document.getElementById('novoAcessos'),f=m.querySelector('form'),tit=document.getElementById('tituloNovoUsuario'),txt=document.getElementById('textoModalUsuario'),btn=document.getElementById('btnSalvarUsuarioModal'),campoSenha=m.querySelector('.campo-senha-modal'),senha=m.querySelector('input[name="senha"]'),acao=f.querySelector('input[name="acao"]'),uid=f.querySelector('input[name="id"]');const sync=()=>{const admin=p.value==='admin';a.classList.toggle('acesso-desabilitado',admin);a.querySelectorAll('input').forEach(x=>{x.disabled=admin;if(admin)x.checked=true})};const abrirNovo=()=>{f.reset();acao.value='criar_usuario';uid.value='';tit.textContent='Criar novo usuário';txt.textContent='Defina os dados do login, e-mail e quais menus esse usuário poderá acessar.';btn.textContent='Criar usuário';{const d=f.querySelector('details.acesso-abas');if(d)d.open=false}campoSenha.hidden=false;senha.required=true;senha.disabled=false;m.hidden=false;document.body.classList.add('modal-aberto');sync();f.querySelector('input[name="nome"]').focus()};const abrirEditar=el=>{f.reset();acao.value='editar_usuario';uid.value=el.dataset.id||'';f.querySelector('input[name="nome"]').value=el.dataset.nome||'';f.querySelector('input[name="login"]').value=el.dataset.login||'';f.querySelector('input[name="email"]').value=el.dataset.email||'';f.querySelector('select[name="nivel"]').value=el.dataset.nivel||'editor';f.querySelector('[name="empresa"]').value=el.dataset.empresa||'';f.querySelector('[name="organizacao_id"]').value=el.dataset.org||'';const lista=v=>(v||'').split(',').filter(Boolean);const mods=lista(el.dataset.modulos),oa=lista(el.dataset.abasOcultas),os=lista(el.dataset.subsOcultas);f.querySelectorAll('input[name="modulos[]"]').forEach(x=>x.checked=mods.includes(x.value));f.querySelectorAll('input[name="abas[]"]').forEach(x=>x.checked=!oa.includes(x.value));f.querySelectorAll('input[name="subs[]"]').forEach(x=>x.checked=!os.includes(x.value));const det=f.querySelector('details.acesso-abas');if(det)det.open=false;tit.textContent='Editar usuário';txt.textContent='Atualize nome, login, e-mail de recuperação, perfil, empresa e o que o usuário pode ver (áreas, abas e sub-abas).';btn.textContent='Salvar usuário';campoSenha.hidden=true;senha.required=false;senha.disabled=true;m.hidden=false;document.body.classList.add('modal-aberto');sync();f.querySelector('input[name="nome"]').focus()};const fechar=()=>{m.hidden=true;document.body.classList.remove('modal-aberto')};b.addEventListener('click',abrirNovo);document.querySelectorAll('[data-editar-usuario]').forEach(x=>x.addEventListener('click',()=>abrirEditar(x)));m.querySelectorAll('[data-fechar-modal]').forEach(x=>x.addEventListener('click',fechar));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!m.hidden)fechar()});p.addEventListener('change',sync);})();
  </script>

  <div class="grade-2">
    <section class="bloco">
      <div class="bloco-cab"><h2>Importar dados da planilha</h2></div>
      <p class="nota">No programa local, clique em "Exportar dados para o sistema online" e envie aqui o arquivo <code>obra198_dados.json</code>. Substitui produção, metas, cliente, impactos, estoque e equipamentos (os usuários são mantidos).</p>
      <form method="post" enctype="multipart/form-data" class="campos-linha">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="importar">
        <input type="file" name="arquivo" accept=".json,application/json" required>
        <label class="check"><input type="checkbox" name="confirmo" value="1"> Confirmo a substituição</label>
        <button class="btn primario">Importar</button>
      </form>
      <p><a class="btn" href="admin.php?acao=exportar&amp;csrf=<?= h($csrf) ?>">Baixar backup completo (JSON)</a></p>
      <hr>
      <h3>Atualizar somente o estoque</h3>
      <p class="nota">Substitui apenas materiais, remessas, inventário e consumo físico. <b>Produção, apontamentos e medições não são tocados.</b> Sem arquivo, usa o <code>inc/estoque_inicial.json</code> que veio no sistema.</p>
      <form method="post" enctype="multipart/form-data" class="campos-linha">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="importar_estoque">
        <input type="file" name="arquivo_estoque" accept=".json,application/json">
        <button class="btn">Atualizar estoque</button>
      </form>
    </section>
    <section class="bloco">
      <div class="bloco-cab"><h2>Obra</h2></div>
      <form method="post" class="campos-linha">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="obra">
        <label>Nome<input name="obra_nome" value="<?= h($obra['nome']) ?>"></label>
        <label>Início do calendário<input type="date" name="data_inicio" value="<?= h($obra['data_inicio']) ?>"></label>
        <label>Fim do calendário<input type="date" name="data_fim" value="<?= h($obra['data_fim']) ?>"></label>
        <button class="btn primario">Salvar</button>
      </form>
      <?php
        $logosRel = [];
        foreach (q_global('SELECT chave, valor FROM obra_config WHERE obra_id = ? AND chave IN (\'logo_relatorio_gestao\', \'logo_relatorio_cliente\')', [obra_atual_id()])->fetchAll() as $lr) {
            $logosRel[$lr['chave']] = (string)$lr['valor'];
        }
        $legadaRot = q_global("SELECT valor FROM obra_config WHERE obra_id = ? AND chave = 'dados_legados'", [obra_atual_id()])->fetchColumn() !== '0';   // obra da Rótula (G200 e cópias)
        $logoObra = (string)(q_global('SELECT logo FROM obras WHERE id = ?', [obra_atual_id()])->fetchColumn() ?: '');
        $imgLogo = function ($src) { return preg_match('#^data:image/(png|jpeg|webp);base64,#', $src) ? '<img src="' . h($src) . '" alt="" style="height:44px;max-width:220px;object-fit:contain;background:#fff;border:1px solid #d8dee6;border-radius:6px;padding:4px;display:block">' : ''; };
      ?>
      <div class="bloco-cab" style="margin-top:18px"><div><h2>Logos dos relatórios</h2><span class="nota">Relatório <b>para o cliente</b> (RDO do cliente, inspeção de frentes, não conformidades, impactos do cliente): capa com a <b>própria empresa</b> e o <b>logo do cliente</b>. Relatório <b>da gestão</b> (RDO gestão, BM, produção, equipamentos, projeção…): capa só com a própria empresa. Usuário de empresa terceirizada sai com a identidade da empresa dele.</span></div></div>
      <form method="post" enctype="multipart/form-data" class="campos-linha" style="align-items:flex-end">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="logos_relatorio">
        <div style="display:grid;gap:6px;min-width:250px;padding:10px;border:1px solid var(--linha,#d8dee6);border-radius:8px"><b>Própria empresa (gestão)</b><?= $imgLogo($logosRel['logo_relatorio_gestao'] ?? '') ?: '<div class="nota">' . ($legadaRot ? 'padrão: emblema da Rótula' : 'padrão: nome da obra') . '</div>' ?>
          <label>Enviar logo<input type="file" name="logo_relatorio_gestao" accept="image/png,image/jpeg,image/webp"></label>
          <?php if (!empty($logosRel['logo_relatorio_gestao'])): ?><label class="check"><input type="checkbox" name="remover_logo_relatorio_gestao" value="1"> voltar ao padrão</label><?php endif; ?></div>
        <div style="display:grid;gap:6px;min-width:250px;padding:10px;border:1px solid var(--linha,#d8dee6);border-radius:8px"><b>Cliente</b><?= $imgLogo($logosRel['logo_relatorio_cliente'] ?? '') ?: ($imgLogo($logoObra) ? $imgLogo($logoObra) . '<div class="nota">usando o logo da obra</div>' : '<div class="nota">' . ($legadaRot ? 'padrão: emblema da Rótula' : 'padrão: nome do cliente') . '</div>') ?>
          <label>Enviar logo do cliente<input type="file" name="logo_relatorio_cliente" accept="image/png,image/jpeg,image/webp"></label>
          <?php if (!empty($logosRel['logo_relatorio_cliente'])): ?><label class="check"><input type="checkbox" name="remover_logo_relatorio_cliente" value="1"> voltar ao padrão</label><?php endif; ?></div>
        <button class="btn primario">Salvar logos</button>
      </form>
      <?php $bmModo = sistema_ler('bm_modo', 'producao') === 'manual' ? 'manual' : 'producao'; ?>
      <div class="bloco-cab" style="margin-top:18px"><h2>Forma de medição (BM)</h2></div>
      <form method="post" class="campos-linha">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="acao" value="bm_modo">
        <label>Modo<select name="bm_modo">
          <option value="producao"<?= $bmModo === 'producao' ? ' selected' : '' ?>>Baseado em produção (padrão): o BM soma os lançamentos</option>
          <option value="manual"<?= $bmModo === 'manual' ? ' selected' : '' ?>>BM manual: o avanço de cada atividade é digitado no Boletim</option>
        </select></label>
        <button class="btn primario">Salvar</button>
      </form>
      <p class="nota">No BM manual a produção lançada continua valendo para o Painel e o planejamento, mas não entra na medição. BMs já fechados não mudam.</p>
      <?php if ($global): ?>
      <div class="bloco-cab" style="margin-top:18px"><h2>Atualização do sistema</h2></div>
      <p class="nota">Repositório: <b><?= h($cfg['github_repositorio'] ?? '—') ?></b> · ramo: <b><?= h($cfg['github_ramo'] ?? '') ?></b>
        <?= empty($cfg['github_token']) ? ' · <b class="alerta-txt">sem token configurado</b> (edite inc/config.php → github_token)' : ' · token configurado ✓' ?></p>
      <?php if (!empty($cfg['github_token'])): ?>
      <form method="post" onsubmit="return confirm('Enviar todos os arquivos do servidor para o GitHub agora?')">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="acao" value="sincronizar_github">
        <button class="btn primario">⬆ Sincronizar Hostinger → GitHub</button>
        <span class="nota">Envia os arquivos de código do servidor para o repositório num único commit.</span>
      </form>
      <?php else: ?>
      <p class="nota">Para ativar a sincronização, gere um token em <b>github.com → Settings → Developer settings → Personal access tokens → Fine-grained</b> com permissão <b>Contents: Read &amp; write</b> no repositório, e cole em <code>inc/config.php</code> no campo <code>github_token</code>.</p>
      <?php endif; ?>
      <?php endif; ?>
    </section>
  </div>

  <?php if ($global): ?><section class="bloco">
    <div class="bloco-cab"><h2>Token de Máquina (API)</h2><span class="nota">Permite que ferramentas externas (ex.: Claude) acessem a API sem sessão de navegador.</span></div>
    <p class="nota">Status: <?= $token_ativo ? '<b style="color:var(--verde,green)">Ativo</b>' : '<b>Nenhum token configurado</b>' ?></p>
    <?php if ($novo_token): ?>
      <div class="alerta-info" style="font-family:monospace;word-break:break-all;padding:10px;background:var(--bg2,#f5f5f5);border-radius:4px;margin-bottom:10px">
        <b>Novo token (copie agora):</b><br><?= h($novo_token) ?>
      </div>
      <p class="nota">Use no cabeçalho HTTP: <code>Authorization: Bearer <?= h($novo_token) ?></code></p>
    <?php endif; ?>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <form method="post">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="acao" value="gerar_machine_token">
        <button class="btn primario"><?= $token_ativo ? 'Rotacionar token' : 'Gerar token' ?></button>
      </form>
      <?php if ($token_ativo): ?>
      <form method="post" onsubmit="return confirm('Revogar o token? Qualquer acesso via Bearer será recusado imediatamente.')">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="acao" value="revogar_machine_token">
        <button class="btn perigo">Revogar token</button>
      </form>
      <?php endif; ?>
    </div>
  </section><?php endif; ?>

  <section class="bloco">
    <div class="bloco-cab"><h2>Histórico de alterações</h2><span class="nota">Últimos 5 registros: quem alterou, quando e o quê.</span></div>
    <div class="tabela-rolagem"><table>
      <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Detalhe</th></tr></thead>
      <tbody>
      <?php foreach ($historico as $l): ?>
        <tr><td class="sub"><?= h(date('d/m/Y H:i', strtotime($l['quando']))) ?></td><td><?= h($l['usuario']) ?></td><td><?= h($l['acao']) ?></td>
          <td class="sub detalhe"><?= h(mb_strimwidth((string)$l['detalhe'], 0, 220, '…')) ?></td></tr>
      <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>
</main>
</body></html>
<?php
if (!empty($sincronizarDepois)) {
    ignore_user_abort(true);
    @set_time_limit(600);
    if (function_exists('fastcgi_finish_request')) { fastcgi_finish_request(); }   // a página já foi entregue; o resto roda em segundo plano
    try { sincronizar_para_github($cfg); } catch (Throwable $e) { /* falha silenciosa: não atrapalha a ação principal */ }
}