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
