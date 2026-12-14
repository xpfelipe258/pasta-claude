<?php
require_once __DIR__ . '/custos_atividades_calculos.php';
function pca_schema()
{
    static $ok=false;if($ok)return;
    $sqlite=(config()['driver']??'mysql')==='sqlite';$pk=$sqlite?'INTEGER PRIMARY KEY AUTOINCREMENT':'INT AUTO_INCREMENT PRIMARY KEY';$text=$sqlite?'TEXT':'MEDIUMTEXT';$fim=$sqlite?'':' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    bd()->exec("CREATE TABLE IF NOT EXISTS custos_atividade_planos (id $pk,obra_id INT NOT NULL,empresa VARCHAR(160) NOT NULL,versao INT NOT NULL DEFAULT 1,documento $text NOT NULL,criado_por VARCHAR(160) NOT NULL,criado_em VARCHAR(19) NOT NULL,atualizado_em VARCHAR(19) NOT NULL)$fim");
    bd()->exec("CREATE TABLE IF NOT EXISTS custos_atividade_apontamentos (id $pk,obra_id INT NOT NULL,plano_id INT NOT NULL,data VARCHAR(10) NOT NULL,documento $text NOT NULL,por VARCHAR(160) NOT NULL,em VARCHAR(19) NOT NULL,UNIQUE(obra_id,plano_id,data))$fim");
    $ok=true;
}
function pca_agora(){return (new DateTimeImmutable('now',new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');}
function pca_ctx(array $u)
{
    return function_exists('sv_contexto_obra')?sv_contexto_obra($u):['empresas'=>[]];
}
function pca_emp_igual($a,$b,array $ctx)
{
    if(pca_normalizar($a)===pca_normalizar($b))return true;
    if(function_exists('sv_org_por_empresa')){$i=sv_org_por_empresa($a,$ctx);return $i>0 && $i===sv_org_por_empresa($b,$ctx);}
    return false;
}
function pca_emp_permitida($emp,array $u,array $ctx)
{
    $esc=usuario_empresa_restrita($u);return $esc===''||pca_emp_igual($emp,$esc,$ctx);
}
function pca_emp_uso($valor,$empresa,array $ctx)
{
    foreach(preg_split('/[\/;,+|]+/',(string)$valor) as $e)if(pca_emp_igual($e,$empresa,$ctx))return true;
    return false;
}
function pca_catalogo(array $u,array $ctx)
{
    $out=[];
    foreach(pca_precos_catalogo(q('SELECT * FROM bm_atividades ORDER BY empresa,item,codigo')->fetchAll()) as $a){
        if(!pca_emp_permitida($a['empresa'],$u,$ctx)||!($a['qtd']>0))continue;
        $out[]=['id'=>(int)$a['id'],'codigo'=>$a['codigo'],'empresa'=>$a['empresa'],'empresa_nome'=>(function_exists('sv_nome_empresa_linha')?sv_nome_empresa_linha($a,$ctx):$a['empresa']),'atividade'=>$a['atividade'],'item'=>$a['item'],'item_desc'=>$a['item_desc'],'unidade'=>$a['unidade'],'qtd'=>(float)$a['qtd'],'controle'=>$a['controle']??'','peso'=>(float)($a['peso']??0),'receita_base'=>$a['receita_base']];
    }
    return $out;
}
function pca_fontes(array $u,array $ctx)
{
    $funcoes=[];$horas=(float)(rh_params()['horas_mes']??220);
    if(function_exists('sesmt_pode_ver') && sesmt_pode_ver($u)){
        foreach(sv_listar_com_rh('colaboradores',[],$u) as $r){
            if(($r['status']??'')==='Demitido'||!pca_emp_permitida($r['empresa_exib']??$r['empresa'],$u,$ctx)||!isset($r['calc']['custo_mensal']))continue;
            $k=rh_custo_colaborador($r,rh_params(),null);if($k['sem_salario']||!$k['ativo'])continue;
            $emp=$r['empresa_exib']??$r['empresa'];$func=trim((string)($r['funcao']??''));if($func==='')continue;
            $key=$emp.'|'.$func;
            if(!isset($funcoes[$key]))$funcoes[$key]=['empresa'=>$emp,'funcao'=>$func,'n'=>0,'custo_mensal'=>0.0];
            $funcoes[$key]['n']++;$funcoes[$key]['custo_mensal']+=$k['total'];
        }
    }
    foreach($funcoes as &$f){$f['custo_mensal']=pca_dinheiro($f['custo_mensal']/$f['n']);$f['custo_hora']=pca_dinheiro($f['custo_mensal']/max(1,$horas));}unset($f);
    $eqs=[];
    foreach(q('SELECT * FROM equipamentos ORDER BY equipamento')->fetchAll() as $e){
        $esc=usuario_empresa_restrita($u);
        if($esc!=='' && trim((string)($e['responsavel']??''))!=='' && !pca_emp_uso($e['responsavel'],$esc,$ctx))continue;
        $c=pca_normalizar($e['cobranca']??'');
        $c=strpos($c,'MENS')!==false?'mensal':(strpos($c,'HORA')!==false?'hora':'diaria');
        $eqs[]=['id'=>(int)$e['id'],'nome'=>$e['equipamento'],'cobranca'=>$c,'valor'=>(float)($e['valor']??0),'responsavel'=>$e['responsavel']??''];
    }
    $usos=[];
    foreach(q('SELECT * FROM usos ORDER BY data DESC,id DESC')->fetchAll() as $r){
        $esc=usuario_empresa_restrita($u);
        if($esc!==''&&!pca_emp_uso($r['empresa']??'',$esc,$ctx))continue;
        if(strpos(pca_normalizar($r['uso']??''),'ABAST')!==false || (!($r['custo']>0)&&!($r['custo_combustivel']>0)))continue;
        $usos[]=['id'=>(int)$r['id'],'data'=>$r['data'],'empresa'=>$r['empresa'],'equipamento'=>$r['equipamento'],'uso'=>$r['uso'],'quantidade'=>(float)($r['quantidade']??0),'custo'=>(float)($r['custo']??0),'custo_combustivel'=>(float)($r['custo_combustivel']??0)];
    }
    return ['funcoes'=>array_values($funcoes),'equipamentos'=>$eqs,'usos'=>$usos,'horas_mes'=>$horas];
}
function pca_doc(array $row)
{
    $d=json_decode($row['documento'],true);if(!is_array($d))throw new RuntimeException('Planejamento com dados inválidos.');
    return $d;
}
function pca_planos(array $u,array $ctx)
{
    pca_schema();$out=[];$ids=[];
    foreach(q_global('SELECT * FROM custos_atividade_planos WHERE obra_id=? ORDER BY id DESC',[obra_atual_id()])->fetchAll() as $row){
        if(!pca_emp_permitida($row['empresa'],$u,$ctx))continue;
        $d=pca_doc($row);
        $s=!empty($d['arquivado'])?'arquivado':(!empty($d['aprovado'])?(!empty($d['rascunho'])?'em_revisao':'aprovado'):'rascunho');
        $out[]=['id'=>(int)$row['id'],'codigo'=>'PCA-'.str_pad((string)$row['id'],4,'0',STR_PAD_LEFT),'versao'=>(int)$row['versao'],'empresa'=>$row['empresa'],'situacao'=>$s,'aprovado'=>$d['aprovado']??null,'rascunho'=>$d['rascunho']??null,'revisoes'=>$d['revisoes']??[],'criado_em'=>$row['criado_em'],'atualizado_em'=>$row['atualizado_em'],'apontamentos'=>[]];$ids[(int)$row['id']]=count($out)-1;
    }
    foreach(q_global('SELECT * FROM custos_atividade_apontamentos WHERE obra_id=? ORDER BY data,id',[obra_atual_id()])->fetchAll() as $a)if(isset($ids[(int)$a['plano_id']])){
        $d=json_decode($a['documento'],true);if(!is_array($d))continue;$d['por']=$a['por'];$d['em']=$a['em'];$out[$ids[(int)$a['plano_id']]]['apontamentos'][]=$d;
    }
    return $out;
}
function pca_recurso_ativo(array $r,$data)
{
    if($data<$r['inicio']||$data>$r['fim'])return false;
    if($r['cobranca']==='mensal'||$r['calendario']==='corridos')return true;
    $w=(int)(new DateTimeImmutable($data,new DateTimeZone('America/Sao_Paulo')))->format('N');
    return $w<=($r['calendario']==='seg_sab'?6:5);
}
function pca_conferir_aprovacao(array $p,$id,array $rows)
{
    if(pca_orcamento($p)['total']<=0)throw new InvalidArgumentException('O orçamento precisa ter custo calculado no período. Confira tarifas, calendário e datas dos recursos.');
    if(!$p['equipe']&&!$p['equipamentos'])throw new InvalidArgumentException('Inclua a equipe ou os equipamentos antes de aprovar.');
    foreach(array_merge($p['equipe'],$p['equipamentos']) as $r)if($r['valor']<=0)throw new InvalidArgumentException('Informe o custo de todos os recursos antes de aprovar.');
    $eqs=$p['equipamentos'];
    foreach($rows as $row){
        if((int)$row['id']===$id)continue;$d=pca_doc($row);if(!empty($d['arquivado'])||empty($d['aprovado']))continue;$b=$d['aprovado'];
        if($row['empresa']===$p['empresa'] && $b['codigo_atividade']===$p['codigo_atividade'] && $b['inicio']<=$p['fim'] && $b['fim']>=$p['inicio'])throw new InvalidArgumentException('Já existe um planejamento aprovado desta atividade em período sobreposto. Revise o existente ou use outro período.');
        $eqs=array_merge($eqs,$b['equipamentos']);
    }
    foreach($p['equipamentos'] as $r){
        if(empty($r['equipamento_id']))continue;
        for($dia=$r['inicio'];$dia<=$r['fim'];$dia=(new DateTimeImmutable($dia))->modify('+1 day')->format('Y-m-d')){
            if(!pca_recurso_ativo($r,$dia))continue;$sum=0;
            foreach($eqs as $e)if(($e['equipamento_id']??0)===$r['equipamento_id']&&pca_recurso_ativo($e,$dia))$sum+=$e['dedicacao'];
            if($sum>100.000001)throw new InvalidArgumentException('O rateio deste equipamento supera 100% em períodos sobrepostos. Ajuste a dedicação dos recursos.');
        }
    }
}
function pca_gravar(array $in,array $u)
{
    if(usuario_so_leitura($u,'financeiro'))throw new InvalidArgumentException('Seu acesso ao Financeiro é somente leitura.');
    pca_schema();$ctx=pca_ctx($u);$cat=pca_catalogo($u,$ctx);$fontes=pca_fontes($u,$ctx);
    $id=max(0,(int)($in['id']??0));$acao=(string)($in['acao']??'salvar');$ver=(int)($in['versao']??0);$oid=obra_atual_id();$por=pca_texto($u['nome']??$u['login']??'Usuário');$agora=pca_agora();$pdo=bd();$pdo->beginTransaction();
    try{
        if((config()['driver']??'mysql')==='mysql')q_global('SELECT id FROM obras WHERE id=? FOR UPDATE',[$oid])->fetch();
        $rows=q_global('SELECT * FROM custos_atividade_planos WHERE obra_id=? ORDER BY id',[$oid])->fetchAll();$row=null;
        foreach($rows as $r)if((int)$r['id']===$id)$row=$r;
        if($id && (!$row||!pca_emp_permitida($row['empresa'],$u,$ctx)))throw new InvalidArgumentException('Planejamento não encontrado no seu escopo.');
        if($id && (int)$row['versao']!==$ver)throw new InvalidArgumentException('Este planejamento foi atualizado por outra pessoa. Atualize a tela antes de salvar.');
        $doc=$row?pca_doc($row):['rascunho'=>null,'aprovado'=>null,'revisoes'=>[],'arquivado'=>false];
        if(!empty($doc['arquivado']) && $acao!=='restaurar')throw new InvalidArgumentException('Restaure o planejamento antes de alterá-lo.');
        $emp=$row['empresa']??'';
        if($acao==='salvar'){
            $p=pca_validar_plano(is_array($in['plano']??null)?$in['plano']:[],$cat);
            if(!empty($doc['aprovado']) && ($p['empresa']!==$doc['aprovado']['empresa']||$p['codigo_atividade']!==$doc['aprovado']['codigo_atividade']))throw new InvalidArgumentException('Uma revisão não pode trocar a empresa ou a atividade de um orçamento aprovado.');
            $equipPorId=array_column($fontes['equipamentos'],null,'id');
            foreach($p['equipamentos'] as $e)if($e['equipamento_id']&&(!isset($equipPorId[$e['equipamento_id']])||pca_normalizar($equipPorId[$e['equipamento_id']]['nome'])!==pca_normalizar($e['nome'])))throw new InvalidArgumentException('Equipamento não disponível no seu cadastro.');
            $doc['rascunho']=$p;$emp=$p['empresa'];
        }elseif($acao==='aprovar'){
            if(!$id||empty($doc['rascunho']))throw new InvalidArgumentException('Salve um rascunho antes de aprovar.');
            $p=pca_validar_plano($doc['rascunho'],$cat);if(array_key_exists('receita_prevista',$doc['rascunho'])&&!pca_mesma_receita($doc['rascunho']['receita_prevista'],$p['receita_prevista']))throw new InvalidArgumentException('O valor do catálogo mudou desde o rascunho. Revise e salve o planejamento antes de aprovar.');pca_conferir_aprovacao($p,$id,$rows);
            foreach(q_global('SELECT data FROM custos_atividade_apontamentos WHERE obra_id=? AND plano_id=?',[$oid,$id])->fetchAll(PDO::FETCH_COLUMN) as $d)if($d<$p['inicio']||$d>$p['fim'])throw new InvalidArgumentException('A revisão não pode excluir datas que já têm recursos apontados.');
            if(!empty($doc['aprovado']))$doc['revisoes'][]=$doc['aprovado'];
            $p['revisao']=count($doc['revisoes'])+1;$p['aprovado_em']=$agora;$p['aprovado_por']=$por;$doc['aprovado']=$p;$doc['rascunho']=null;
        }elseif($acao==='apontar'){
            if(!$id||empty($doc['aprovado']))throw new InvalidArgumentException('Aprove o orçamento antes de apontar recursos.');
            $usos=[];foreach($fontes['usos'] as $uso)if(pca_emp_uso($uso['empresa'],$emp,$ctx))$usos[$uso['id']]=$uso;
            $a=pca_validar_apontamento(is_array($in['apontamento']??null)?$in['apontamento']:[],$doc['aprovado'],substr($agora,0,10),$usos);
            $all=q_global('SELECT * FROM custos_atividade_apontamentos WHERE obra_id=? AND data=?',[$oid,$a['data']])->fetchAll();
            foreach($a['recursos'] as $recurso){
                if(!$recurso['uso_id']&&!$recurso['equipamento_id'])continue;$soma=0;foreach($a['recursos'] as $mesmo){if(($recurso['uso_id']&&$recurso['uso_id']===$mesmo['uso_id'])||($recurso['equipamento_id']&&$recurso['equipamento_id']===$mesmo['equipamento_id']))$soma+=$mesmo['dedicacao'];}
                foreach($all as $outro){
                    if((int)$outro['plano_id']===$id)continue;$d=json_decode($outro['documento'],true);
                    foreach($d['recursos']??[] as $x){
                        $mesmoUso=$recurso['uso_id']&&$recurso['uso_id']==($x['uso_id']??0);
                        $mesmoEq=$recurso['equipamento_id']&&$recurso['equipamento_id']==($x['equipamento_id']??0);
                        if($mesmoUso||$mesmoEq)$soma+=(float)$x['dedicacao'];
                    }
                }
                if($soma>100.000001)throw new InvalidArgumentException('O rateio deste equipamento ou lançamento de uso já supera 100% nesta data.');
            }
            q_global('DELETE FROM custos_atividade_apontamentos WHERE obra_id=? AND plano_id=? AND data=?',[$oid,$id,$a['data']]);
            q_global('INSERT INTO custos_atividade_apontamentos (obra_id,plano_id,data,documento,por,em) VALUES (?,?,?,?,?,?)',[$oid,$id,$a['data'],json_encode($a,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),$por,$agora]);
        }elseif($acao==='arquivar'||$acao==='restaurar'){
            if(!$id)throw new InvalidArgumentException('Planejamento não encontrado.');
            if($acao==='restaurar'&&!empty($doc['aprovado']))pca_conferir_aprovacao($doc['aprovado'],$id,$rows);
            $doc['arquivado']=$acao==='arquivar';
        }else throw new InvalidArgumentException('Ação inválida.');
        $json=json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
        if($id)q_global('UPDATE custos_atividade_planos SET documento=?,versao=versao+1,atualizado_em=? WHERE id=? AND obra_id=?',[$json,$agora,$id,$oid]);
        else{q_global('INSERT INTO custos_atividade_planos (obra_id,empresa,versao,documento,criado_por,criado_em,atualizado_em) VALUES (?,?,1,?,?,?,?)',[$oid,$emp,$json,$por,$agora,$agora]);$id=(int)$pdo->lastInsertId();}
        registrar_global('planejamento_custos_'.$acao,['obra'=>$oid,'plano'=>$id,'empresa'=>$emp,'por'=>$por]);
        $pdo->commit();return ['id'=>$id,'ok'=>true];
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
function pca_dados(array $u)
{
    $ctx=pca_ctx($u);$cat=pca_catalogo($u,$ctx);$f=pca_fontes($u,$ctx);
    return ['ok'=>true,'obra_id'=>obra_atual_id(),'hoje'=>substr(pca_agora(),0,10),'editar'=>!usuario_so_leitura($u,'financeiro'),'catalogo'=>$cat,'fontes'=>$f,'planos'=>pca_planos($u,$ctx)];
}
