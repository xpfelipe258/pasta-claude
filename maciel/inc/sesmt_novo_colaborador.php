<?php
/** Correlação do cadastro em janela, sem guardar o formulário da ocorrência. */
function sv_colaborador_retorno(array $get, array $post, int $obra): ?array
{
    $token = $post['retorno_colaborador'] ?? $get['retorno_colaborador'] ?? '';
    if ($token === '') return null;
    if (!is_string($token) || !preg_match('/^[a-f0-9]{32}$/D', $token)) throw new InvalidArgumentException('Origem do cadastro inválida. Abra novamente pela ocorrência.');
    $alvo = filter_var($post['cadastro_obra_id'] ?? $get['cadastro_obra_id'] ?? null, FILTER_VALIDATE_INT, ['options'=>['min_range'=>1]]);
    if ($alvo !== $obra) throw new InvalidArgumentException('A obra da sessão mudou. Feche este cadastro e abra novamente pela ocorrência da obra correta.');
    return ['token'=>$token, 'obra_id'=>$obra];
}

function sv_colaborador_retorno_html(int $id, array $retorno): string
{
    $json = json_encode(['tipo'=>'sesmt-colaborador-criado','id'=>$id,'token'=>$retorno['token'],'obra_id'=>$retorno['obra_id']], JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT|JSON_THROW_ON_ERROR);
    return '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Colaborador cadastrado</title><body><p>Colaborador cadastrado. Você pode fechar esta janela e continuar a ocorrência.</p><button type="button" onclick="window.close()">Fechar</button><script>if(window.opener&&!window.opener.closed){window.opener.postMessage('.$json.',window.location.origin);window.close();}</script></body></html>';
}

/** Empresas do cadastro inicial, mantendo o escopo já aplicado ao usuário. */
function sv_colaborador_empresas_simples(array $u): array
{
    $esc = sesmt_escopo_empresa();
    if ($esc !== '') return [$esc => sv_empresa_nome($esc, $u)];
    $out = []; foreach (sv_empresas_com_rh($u) as $nome) $out[sesmt_norm_empresa($nome)] = $nome;
    return $out;
}

/** Cadastro inicial: não preenche documentos, datas, função ou remuneração com valores fictícios. */
function sv_colaborador_salvar_simples(array $post, array $u): array
{
    if (!sesmt_pode_editar($u)) return [0, ['Seu perfil é somente consulta.']];
    $nome = is_string($post['nome'] ?? null) ? trim(preg_replace('/\s+/u', ' ', $post['nome'])) : '';
    $empresa = is_string($post['empresa'] ?? null) ? sesmt_norm_empresa($post['empresa']) : '';
    $empresas = sv_colaborador_empresas_simples($u);
    $esc = sesmt_escopo_empresa(); if ($esc !== '') $empresa = $esc;
    $erros = [];
    if (mb_strlen($nome, 'UTF-8') < 2 || mb_strlen($nome, 'UTF-8') > 255) $erros[] = 'Informe o nome do colaborador (2 a 255 caracteres).';
    if ($empresa === '' || !array_key_exists($empresa, $empresas) || mb_strlen($empresa, 'UTF-8') > 100) $erros[] = 'Escolha uma empresa responsável disponível para esta obra.';
    if ($erros) return [0, $erros];
    // Nome sozinho não permite distinguir homônimos. Não cria duplicado nem mescla fichas existentes.
    $existentes = q_global('SELECT id,nome FROM sesmt_colaboradores WHERE obra_id=? AND UPPER(TRIM(empresa))=?', [sesmt_obra_id(), $empresa])->fetchAll(PDO::FETCH_ASSOC);
    foreach ($existentes as $p) if (mb_strtolower(trim(preg_replace('/\s+/u', ' ', $p['nome'])), 'UTF-8') === mb_strtolower($nome, 'UTF-8')) return [0, ['Já existe um colaborador com este nome nessa empresa. Feche esta janela e selecione a ficha existente na ocorrência.']];
    $agora = sesmt_agora();
    q_global('INSERT INTO sesmt_colaboradores (obra_id,criado_em,atualizado_em,empresa,status,nome,obs) VALUES (?,?,?,?,?,?,?)',
        [sesmt_obra_id(),$agora,$agora,$empresa,'Contratado',$nome,'Cadastro inicial pela ocorrência: nome e empresa informados. Complementar os dados e anexar os documentos na ficha do colaborador.']);
    $id = (int)bd()->lastInsertId();
    registrar_global('sesmt_criar', ['cadastro'=>'colaboradores','id'=>$id,'obra'=>sesmt_obra_id(),'cadastro_inicial'=>true]);
    return [$id, []];
}
