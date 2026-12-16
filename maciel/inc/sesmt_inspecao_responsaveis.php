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

/** Cadastro inicial persistente: somente nome e empresa, sem inventar dados/documentos. */
function insp_colaborador_criar($nome, $empresa, array $u)
{
    if (!sesmt_pode_editar($u)) throw new InvalidArgumentException('Seu perfil é somente consulta.');
    if (!is_string($nome) || !is_string($empresa)) throw new InvalidArgumentException('Informe o nome e a empresa do colaborador.');
    $nome = trim(preg_replace('/\s+/u', ' ', $nome));
    if (mb_strlen($nome, 'UTF-8') < 2 || mb_strlen($nome, 'UTF-8') > 255 || preg_match('/[\x00-\x1F\x7F]/u', $nome)) throw new InvalidArgumentException('Informe um nome válido de 2 a 255 caracteres.');
    $grupo = insp_empresa_grupo($empresa);$op = null;
    foreach (insp_empresas_responsaveis() as $e) if ($grupo !== '' && $e['grupo'] === $grupo) {$op=$e;break;}
    if (!$op) throw new InvalidArgumentException('Selecione uma empresa disponível para o seu acesso.');
    $key = 'inspcol:'.sesmt_obra_id().':'.substr(hash('sha256',$grupo.'|'.mb_strtolower($nome,'UTF-8')),0,42);
    $mysql = sesmt_driver() === 'mysql';$locked=false;
    try {
        if ($mysql) {$locked=(int)q_global('SELECT GET_LOCK(?, 5)',[$key])->fetchColumn()===1;if(!$locked)throw new InvalidArgumentException('Cadastro em processamento. Tente novamente.');}
        foreach(q_global('SELECT id,nome,empresa,status,funcao FROM sesmt_colaboradores WHERE obra_id = ?',[sesmt_obra_id()])->fetchAll() as $c){
            $n=trim(preg_replace('/\s+/u',' ',(string)$c['nome']));
            if(insp_empresa_grupo($c['empresa'])!==$grupo || mb_strtolower($n,'UTF-8')!==mb_strtolower($nome,'UTF-8'))continue;
            if(($c['status']??'')==='Demitido')throw new InvalidArgumentException('Este colaborador já tem cadastro desligado nessa empresa. Revise a ficha em Colaboradores.');
            return ['id'=>(int)$c['id'],'nome'=>(string)$c['nome'],'empresa'=>$op['valor'],'funcao'=>(string)($c['funcao']??''),'existente'=>true];
        }
        $agora=sesmt_agora();
        q_global('INSERT INTO sesmt_colaboradores (obra_id,criado_em,atualizado_em,empresa,status,nome,obs) VALUES (?,?,?,?,?,?,?)',
            [sesmt_obra_id(),$agora,$agora,$op['valor'],'Contratado',$nome,'Cadastro inicial pela inspeção de frentes: nome e empresa informados. Complementar os dados e os documentos na ficha do colaborador.']);
        $id=(int)bd()->lastInsertId();
        registrar_global('sesmt_criar',['cadastro'=>'colaboradores','id'=>$id,'obra'=>sesmt_obra_id(),'cadastro_inicial'=>true,'origem'=>'inspecao_frentes']);
        return ['id'=>$id,'nome'=>$nome,'empresa'=>$op['valor'],'funcao'=>'','existente'=>false];
    } finally {if($locked)q_global('SELECT RELEASE_LOCK(?)',[$key]);}
}
