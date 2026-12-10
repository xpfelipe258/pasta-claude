<?php
// Metadados aditivos do impacto. Não altera os campos e vínculos históricos.
function impactos_exec_ler($valor)
{
    $v = is_array($valor) ? $valor : json_decode((string)($valor ?? ''), true);
    return is_array($v) ? $v : [];
}
function impactos_exec_garantir()
{
    $pdo = bd(); $driver = config()['driver'];
    if (in_array('exec_meta', colunas_tabela($pdo, $driver, 'impactos'), true)) return;
    try { $pdo->exec('ALTER TABLE impactos ADD COLUMN exec_meta TEXT NULL'); }
    catch (PDOException $e) { if (!in_array('exec_meta', colunas_tabela($pdo, $driver, 'impactos'), true)) throw $e; }
}
function impactos_exec_texto($v, $max)
{
    if (!is_scalar($v) && $v !== null) throw new InvalidArgumentException('Campo de impacto inválido.');
    return mb_substr(trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', (string)$v) ?? ''), 0, $max);
}
function impactos_exec_validar(array $v, array $anterior, array $u, array $impacto, array $corpo)
{
    $out = [];
    foreach (['local'=>120,'trecho'=>160,'acao'=>2000,'responsavel'=>160,'evidencias'=>4000,'vinculo_cliente'=>500] as $k=>$max) $out[$k] = impactos_exec_texto($v[$k] ?? '', $max);
    $out['analise'] = impactos_exec_texto($v['analise'] ?? $anterior['analise'] ?? '', 8000);
    $out['plano_ativo'] = array_key_exists('plano_ativo',$v) ? !empty($v['plano_ativo']) : !empty($anterior['plano_ativo']);
    $out['plano_inicio'] = $out['plano_ativo'] && empty($anterior['plano_ativo'])
        ? (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d')
        : (string)($anterior['plano_inicio'] ?? '');
    foreach (['responsabilidade'=>['analise','interna','cliente','fornecedor_cliente','externa'], 'prioridade'=>['media','alta','baixa'], 'estado'=>['pendente','em_acao','aguardando','bloqueada'], 'prazo_efeito'=>['nao_avaliado','risco','confirmado']] as $k=>$op) {
        $x = (string)($v[$k] ?? $op[0]);
        if (!in_array($x, $op, true)) throw new InvalidArgumentException('Classificação inválida: '.$k);
        $out[$k] = $x;
    }
    $prazo = impactos_exec_texto($v['prazo'] ?? '', 10);
    $dt = $prazo !== '' ? DateTimeImmutable::createFromFormat('!Y-m-d', $prazo) : null;
    if ($prazo !== '' && (!$dt || $dt->format('Y-m-d') !== $prazo)) throw new InvalidArgumentException('Prazo da ação inválido.');
    $out['prazo'] = $prazo;
    // Cliente não é inferido pelo nome livre do setor/fornecedor. Exige validação da gestão.
    $base = $impacto;
    foreach (['data','servico','empresas','motivo','paralisacao','setor'] as $k) if (array_key_exists($k,$corpo)) $base[$k] = $corpo[$k];
    $assinatura = [];
    foreach (['data','servico','empresas','motivo','paralisacao','setor'] as $k) $assinatura[$k] = trim((string)($base[$k] ?? ''));
    foreach (['responsabilidade','vinculo_cliente','local','trecho','evidencias'] as $k) $assinatura[$k] = $out[$k];
    $hash = hash('sha256', json_encode($assinatura, JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE));
    $pode = array_key_exists('executivo', $corpo) && usuario_admin_da_obra($u, obra_atual_id());
    $solicita = !empty($v['validado']);
    if ($solicita && in_array($out['responsabilidade'], ['cliente','fornecedor_cliente'], true) && $out['evidencias'] === '') throw new InvalidArgumentException('Informe a evidência para validar a responsabilidade do cliente.');
    if ($solicita && $out['responsabilidade'] === 'fornecedor_cliente' && $out['vinculo_cliente'] === '') throw new InvalidArgumentException('Informe o vínculo do fornecedor com o cliente.');
    $mantem = !empty($anterior['validado']) && hash_equals((string)($anterior['validacao_hash'] ?? ''), $hash);
    $out['validado'] = $pode ? $solicita : $mantem;
    $out['validacao_hash'] = $out['validado'] ? $hash : '';
    $out['validado_por'] = $out['validado'] ? ($mantem ? ($anterior['validado_por'] ?? '') : (string)($u['nome'] ?? $u['login'] ?? '')) : '';
    $out['validado_em'] = $out['validado'] ? ($mantem ? ($anterior['validado_em'] ?? '') : (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s')) : '';
    return json_encode($out, JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
}
