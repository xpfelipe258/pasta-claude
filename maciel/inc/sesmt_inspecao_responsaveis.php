<?php
// Atribuição por ocorrência: a empresa da inspeção não substitui a empresa responsável.
function insp_empresa_grupo($nome)
{
    $n = strtr(mb_strtoupper(trim((string)$nome), 'UTF-8'), ['Ó'=>'O','Ô'=>'O','Ã'=>'A','Á'=>'A','Ç'=>'C']);
    $n = preg_replace('/[^A-Z0-9]/', '', $n);
    if (strpos($n, 'ROTULA') === 0) return 'rotula';
    if (strpos($n, 'CMM') === 0) return 'cmm';
    if (strpos($n, 'GLOBOACOS') === 0) return 'globo';
    return '';
}
function insp_empresas_responsaveis()
{
    $labels = ['rotula'=>'RÓTULA','cmm'=>'CMM CONSTRUTORA','globo'=>'GLOBO AÇOS'];
    $nomes = q_global('SELECT nome FROM empresas WHERE obra_id = ? ORDER BY id', [sesmt_obra_id()])->fetchAll(PDO::FETCH_COLUMN);
    $out = [];
    foreach ($labels as $grupo=>$label) {
        $valor = $label;
        foreach ($nomes as $nome) if (insp_empresa_grupo($nome) === $grupo) { $valor = (string)$nome; break; }
        if (($esc = sesmt_escopo_empresa()) !== '' && insp_empresa_grupo($esc) !== $grupo) continue;
        $out[] = ['valor'=>$valor, 'nome'=>$label, 'grupo'=>$grupo];
    }
    return $out;
}
function insp_atribuicao_validar(array $v, $legado = false)
{
    $empresa = trim((string)($v['empresa'] ?? ''));
    $id = (int)($v['colaborador_id'] ?? 0);
    // Registro histórico sem os novos campos continua intacto até a atribuição ser informada.
    if ($legado && $empresa === '' && !$id) return $v;
    if ($empresa === '' || !$id) throw new InvalidArgumentException('Informe a empresa e o colaborador responsável em cada desvio ou não conformidade.');
    $grupo = insp_empresa_grupo($empresa);
    $permitidas = insp_empresas_responsaveis();
    $op = null;
    foreach ($permitidas as $p) if ($grupo !== '' && $p['grupo'] === $grupo) { $op = $p; break; }
    if (!$op) throw new InvalidArgumentException('Empresa responsável inválida ou fora do seu acesso.');
    $c = q_global('SELECT id, nome, empresa, status FROM sesmt_colaboradores WHERE id = ? AND obra_id = ?', [$id, sesmt_obra_id()])->fetch();
    if (!$c || ($c['status'] ?? '') === 'Demitido' || insp_empresa_grupo($c['empresa']) !== $grupo) {
        throw new InvalidArgumentException('Selecione um colaborador ativo vinculado à empresa responsável.');
    }
    $v['empresa'] = $op['valor'];
    $v['colaborador_id'] = (int)$c['id'];
    $v['responsavel'] = (string)$c['nome'];
    return $v;
}
function insp_validar_atribuicoes(array &$d, array $antes)
{
    $legacy = [];
    foreach (insp_lancaveis('2000-01-01', $antes) as $x) {
        if (empty($x['empresa']) && empty($x['colaborador_id']) && (!empty($antes['_desvios'][$x['chave']]) || !empty($antes['_ncs'][$x['chave']]))) $legacy[$x['chave']] = true;
    }
    foreach (['equipamentos'=>'e','frentes'=>'f'] as $lista=>$pre) {
        foreach ($d[$lista] as &$b) {
            foreach ($b['itens'] as $k=>&$it) {
                if (($it['st'] ?? '') !== 'nc') continue;
                $it = insp_atribuicao_validar($it, isset($legacy[$pre.'-'.$b['uid'].'-'.$k]));
            }
            unset($it);
        }
        unset($b);
    }
    foreach ($d['registros'] as &$r) $r = insp_atribuicao_validar($r, isset($legacy['r-'.$r['uid']]));
    unset($r);
}
