<?php
// Cálculos puros do planejamento gerencial de custos. Não alteram produção, BM ou contas a pagar.
function pca_num($v, $rot, $min = 0, $max = 1000000000)
{
    if (is_string($v) && strpos($v, ',') !== false) $v = str_replace(',', '.', str_replace('.', '', trim($v)));
    if (!is_numeric($v) || !is_finite((float)$v) || (float)$v < $min || (float)$v > $max) throw new InvalidArgumentException($rot . ': valor inválido.');
    return (float)$v;
}
function pca_dinheiro($v) { return round((float)$v + 0.000000001, 2); }
function pca_data($v)
{
    $v = (string)$v;
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $v) || !checkdate((int)substr($v,5,2),(int)substr($v,8,2),(int)substr($v,0,4))) throw new InvalidArgumentException('Informe uma data válida.');
    return $v;
}
function pca_dias($ini, $fim, $calendario = 'uteis')
{
    pca_data($ini); pca_data($fim);
    if ($fim < $ini) return 0;
    $d = new DateTimeImmutable($ini,new DateTimeZone('America/Sao_Paulo'));
    $f = new DateTimeImmutable($fim,new DateTimeZone('America/Sao_Paulo'));
    if ($d->diff($f)->days > 1095) throw new InvalidArgumentException('O período não pode ultrapassar três anos.');
    $n = 0;
    while ($d <= $f) { $w=(int)$d->format('N'); if ($calendario==='corridos' || ($calendario==='seg_sab' ? $w<=6 : $w<=5)) $n++; $d=$d->modify('+1 day'); }
    return $n;
}
function pca_texto($v, $max=160) { return mb_substr(trim((string)$v),0,$max); }

/** Usa a mesma base da medição: valor do item × peso normalizado ÷ quantidade, por empresa/item. */
function pca_precos_catalogo(array $catalogo)
{
    $grupos=[];
    foreach($catalogo as $a){
        $k=json_encode([(string)($a['empresa']??''),(string)($a['item']??'')]);
        if(!isset($grupos[$k]))$grupos[$k]=['valor'=>$a['valor_rotula']??null,'soma'=>0.0,'invalido'=>false];
        $peso=$a['peso']??0;
        if(!is_numeric($peso)||!is_finite((float)$peso)||(float)$peso<0)$grupos[$k]['invalido']=true;
        else $grupos[$k]['soma']+=(float)$peso;
    }
    foreach($catalogo as &$a){
        $k=json_encode([(string)($a['empresa']??''),(string)($a['item']??'')]);$g=$grupos[$k];$v=$g['valor'];$q=(float)($a['qtd']??0);
        $a['receita_base']=null;
        if($g['invalido']||!is_numeric($v)||!is_finite((float)$v)||(float)$v<0||$g['soma']<=0||$q<=0)continue;
        $total=(float)$v*(float)($a['peso']??0)/$g['soma'];
        if(!is_finite($total)||$total>1000000000000)continue;
        $a['receita_base']=['fonte'=>'contrato_executora','valor_item'=>pca_dinheiro($v),'peso_atividade'=>(float)($a['peso']??0),'soma_pesos'=>$g['soma'],'qtd_catalogo'=>$q,'unidade'=>(string)($a['unidade']??''),'valor_atividade'=>pca_dinheiro($total),'valor_unitario'=>$total/$q];
    }unset($a);
    return $catalogo;
}
function pca_receita_meta(array $catalogo, $meta)
{
    $b=$catalogo['receita_base']??null;
    if(!is_array($b))return null;
    $b['quantidade_planejada']=(float)$meta;
    $b['total']=pca_dinheiro((float)$b['valor_unitario']*(float)$meta);
    if(!is_finite($b['total'])||$b['total']>1000000000000)throw new InvalidArgumentException('A receita prevista ultrapassa o limite de cálculo.');
    return $b;
}
function pca_mesma_receita($a,$b)
{
    if($a===null||$b===null)return $a===$b;
    if(!is_array($a)||!is_array($b)||($a['fonte']??'')!==($b['fonte']??'')||($a['unidade']??'')!==($b['unidade']??''))return false;
    foreach(['valor_item','peso_atividade','soma_pesos','qtd_catalogo','valor_unitario','quantidade_planejada','total']as$k)
        if(!isset($a[$k],$b[$k])||abs((float)$a[$k]-(float)$b[$k])>0.0000001)return false;
    return true;
}

function pca_validar_plano(array $in, array $catalogo)
{
    $codigo=(string)($in['codigo_atividade']??'');$emp=(string)($in['empresa']??'');$cat=null;
    foreach($catalogo as $a) if($a['codigo']===$codigo && $a['empresa']===$emp){$cat=$a;break;}
    if(!$cat)throw new InvalidArgumentException('Escolha uma atividade disponível no catálogo da sua empresa.');
    $ini=pca_data($in['inicio']??'');$fim=pca_data($in['fim']??'');
    $cal=(string)($in['calendario']??'uteis');
    if(!in_array($cal,['uteis','seg_sab','corridos'],true))throw new InvalidArgumentException('Calendário inválido.');
    if($fim<$ini || !pca_dias($ini,$fim,$cal))throw new InvalidArgumentException('O período precisa ter dias de trabalho.');
    $q=pca_num($in['quantidade']??null,'Quantidade planejada',0.000001,max(0,(float)$cat['qtd']));
    if(in_array(pca_normalizar($cat['unidade']),['UN','UND','UNIDADE','UNIDADES','VAO','VAOS','RUA','RUAS','PECA','PECAS'],true)&&floor($q)!==$q)throw new InvalidArgumentException('A meta desta atividade deve ser uma quantidade inteira de '.($cat['unidade']??'unidades').'.');
    $p=['titulo'=>pca_texto($in['titulo']??$cat['atividade']),'empresa'=>$cat['empresa'],'codigo_atividade'=>$cat['codigo'],'atividade'=>$cat['atividade'],'local'=>$cat['item_desc'],'unidade'=>$cat['unidade'],'catalogo_qtd'=>(float)$cat['qtd'],'inicio'=>$ini,'fim'=>$fim,'calendario'=>$cal,'quantidade'=>$q,'observacoes'=>pca_texto($in['observacoes']??'',3000),'equipe'=>[],'equipamentos'=>[]];
    if($p['titulo']==='')$p['titulo']=$cat['atividade'];
    $ids=[];
    foreach(['equipe','equipamentos'] as $tipo){
        $rs=$in[$tipo]??[];if(!is_array($rs)||count($rs)>60)throw new InvalidArgumentException('Quantidade de recursos inválida.');
        foreach($rs as $r){
            if(!is_array($r))throw new InvalidArgumentException('Recurso inválido.');
            $id=(string)($r['id']??'');if(!preg_match('/^[a-zA-Z0-9_-]{1,50}$/D',$id)||isset($ids[$id]))throw new InvalidArgumentException('Identificador de recurso inválido ou repetido.');
            $ids[$id]=true;$ri=pca_data($r['inicio']??$ini);$rf=pca_data($r['fim']??$fim);
            if($ri<$ini || $rf>$fim || $rf<$ri)throw new InvalidArgumentException('O período de cada recurso deve estar dentro da atividade.');
            $nome=pca_texto($r['nome']??'');if($nome==='')throw new InvalidArgumentException('Informe a função ou o equipamento.');
            $nr=['id'=>$id,'nome'=>$nome,'inicio'=>$ri,'fim'=>$rf,'quantidade'=>pca_num($r['quantidade']??1,'Quantidade do recurso',1,10000),'valor'=>pca_dinheiro(pca_num($r['valor']??0,'Custo unitário')),'dedicacao'=>pca_num($r['dedicacao']??100,'Dedicação (%)',0.01,100),'origem'=>($r['origem']??'manual')==='rh'?'rh':'manual'];
            if(floor($nr['quantidade'])!==$nr['quantidade'])throw new InvalidArgumentException('A quantidade de pessoas ou equipamentos deve ser inteira.');
            if($tipo==='equipe'){
                $nr['horas_dia']=pca_num($r['horas_dia']??8,'Horas por dia',0.01,24);
                $nr['cobranca']='hora';$nr['calendario']=$cal;
            }else{
                $nr['equipamento_id']=max(0,(int)($r['equipamento_id']??0));
                if($nr['equipamento_id'] && $nr['quantidade']!=1)throw new InvalidArgumentException('Cada equipamento cadastrado representa uma unidade. Use o rateio para compartilhá-lo.');
                $nr['cobranca']=(string)($r['cobranca']??'diaria');$nr['calendario']=(string)($r['calendario']??$cal);
                if(!in_array($nr['cobranca'],['hora','diaria','mensal'],true)||!in_array($nr['calendario'],['uteis','seg_sab','corridos'],true))throw new InvalidArgumentException('Cobrança ou calendário do equipamento inválido.');
                $nr['horas_dia']=pca_num($r['horas_dia']??8,'Horas de equipamento por dia',0.01,24);
                $nr['origem']=($r['origem']??'')==='cadastro'?'cadastro':'manual';
            }
            $p[$tipo][]=$nr;
        }
    }
    $p['receita_prevista']=pca_receita_meta($cat,$q);
    $p['orcamento']=pca_orcamento($p);
    if(!is_finite($p['orcamento']['total'])||$p['orcamento']['total']>1000000000000)throw new InvalidArgumentException('O orçamento ultrapassa o limite de cálculo. Confira as tarifas e quantidades.');
    return $p;
}
function pca_orcamento(array $p, $ate=null)
{
    $out=['equipe'=>0.0,'equipamentos'=>0.0,'total'=>0.0,'pessoas'=>0,'dias_trabalho'=>pca_dias($p['inicio'],$p['fim'],$p['calendario']),'dias_corridos'=>pca_dias($p['inicio'],$p['fim'],'corridos'),'recursos'=>[]];
    foreach(['equipe','equipamentos'] as $tipo)foreach($p[$tipo] as $r){
        $fim=$ate!==null && $ate<$r['fim']?$ate:$r['fim'];
        $dias=$fim<$r['inicio']?0:pca_dias($r['inicio'],$fim,$r['cobranca']==='mensal'?'corridos':$r['calendario']);
        $un=$r['cobranca']==='mensal'?$dias/30:($r['cobranca']==='hora'?$dias*$r['horas_dia']:$dias);
        $valor=pca_dinheiro($r['quantidade']*$r['valor']*$un*$r['dedicacao']/100);
        $out[$tipo]+=$valor;$out['recursos'][$r['id']]=['dias'=>$dias,'unidades'=>$un,'total'=>$valor];
        if($tipo==='equipe')$out['pessoas']+=(int)$r['quantidade'];
    }
    $out['equipe']=pca_dinheiro($out['equipe']);$out['equipamentos']=pca_dinheiro($out['equipamentos']);$out['total']=pca_dinheiro($out['equipe']+$out['equipamentos']);
    return $out;
}
function pca_validar_apontamento(array $in,array $p,$hoje,array $usos=[])
{
    $data=pca_data($in['data']??'');
    if($data<$p['inicio']||$data>$p['fim']||$data>$hoje)throw new InvalidArgumentException('A data do apontamento deve estar dentro do período aprovado e não pode ser futura.');
    $out=['data'=>$data,'revisao_orcamento'=>(int)($p['revisao']??1),'observacoes'=>pca_texto($in['observacoes']??'',2000),'sem_uso'=>!empty($in['sem_uso']),'recursos'=>[],'equipe'=>0.0,'equipamentos'=>0.0,'total'=>0.0];
    $porId=[];foreach(['equipe','equipamentos']as$tipo)foreach($p[$tipo]as$r)$porId[$r['id']]=[$tipo,$r];
    $vistos=[];$rs=$in['recursos']??[];if(!is_array($rs)||count($rs)>120)throw new InvalidArgumentException('Recursos apontados inválidos.');
    foreach($rs as$x){
        if(!is_array($x))throw new InvalidArgumentException('Recurso apontado inválido.');
        $id=(string)($x['id']??'');if(!isset($porId[$id])||isset($vistos[$id]))throw new InvalidArgumentException('Recurso não pertence ao orçamento ou está repetido.');
        $vistos[$id]=true;[$tipo,$r]=$porId[$id];
        $q=pca_num($x['quantidade']??0,'Quantidade utilizada',0,10000);if(floor($q)!==$q)throw new InvalidArgumentException('Quantidade utilizada deve ser inteira.');
        if($q==0)continue;
        if($tipo==='equipamentos' && !empty($r['equipamento_id']) && $q!=1)throw new InvalidArgumentException('O equipamento cadastrado representa uma unidade. Ajuste o rateio para compartilhá-lo.');
        if($out['sem_uso'])throw new InvalidArgumentException('Desmarque "Sem utilização" para informar recursos.');
        if($data<$r['inicio']||$data>$r['fim'])throw new InvalidArgumentException('O recurso não está previsto nesta data. Revise o orçamento antes de apontar.');
        $ded=pca_num($x['dedicacao']??$r['dedicacao'],'Rateio (%)',0.01,100);
        $un=$tipo==='equipe'||$r['cobranca']==='hora'?pca_num($x['horas']??$r['horas_dia'],'Horas utilizadas',0.01,24):1;
        $v=pca_dinheiro($q*$r['valor']*($r['cobranca']==='mensal'?1/30:$un)*$ded/100);
        $n=['id'=>$id,'tipo'=>$tipo,'nome'=>$r['nome'],'quantidade'=>$q,'horas'=>$un,'dedicacao'=>$ded,'custo'=>$v,'origem'=>'apontado','tarifa_unitaria'=>$r['valor'],'cobranca'=>$r['cobranca'],'equipamento_id'=>(int)($r['equipamento_id']??0),'mensal_estimado'=>$r['cobranca']==='mensal','uso_id'=>0];
        $usoId=max(0,(int)($x['uso_id']??0));
        if($usoId){
            if($tipo!=='equipamentos')throw new InvalidArgumentException('Somente equipamentos podem usar lançamentos de Consumo.');
            $u=$usos[$usoId]??null;
            if(!$u||$u['data']!==$data||pca_normalizar($u['equipamento'])!==pca_normalizar($r['nome']))throw new InvalidArgumentException('O lançamento de uso não corresponde ao equipamento e à data.');
            $c=pca_dinheiro(max(0,(float)$u['custo'])+max(0,(float)($u['custo_combustivel']??0)));
            if($c<=0)throw new InvalidArgumentException('Este uso não tem custo lançado. Informe o uso gerencial pelas horas/dias previstos no orçamento.');
            $n['custo']=pca_dinheiro($c*$ded/100);$n['origem']='consumo';$n['uso_id']=$usoId;$n['valor_fonte']=$c;$n['mensal_estimado']=false;
        }
        $out[$tipo]+=$n['custo'];$out['recursos'][]=$n;
    }
    if(!$out['recursos']&&!$out['sem_uso'])throw new InvalidArgumentException('Informe os recursos utilizados ou marque "Sem utilização".');
    $out['equipe']=pca_dinheiro($out['equipe']);$out['equipamentos']=pca_dinheiro($out['equipamentos']);$out['total']=pca_dinheiro($out['equipe']+$out['equipamentos']);
    if(!is_finite($out['total'])||$out['total']>1000000000000)throw new InvalidArgumentException('O custo apontado ultrapassa o limite. Confira quantidades e tarifas.');
    return $out;
}
function pca_normalizar($s)
{
    $s=mb_strtoupper(trim((string)$s),'UTF-8');
    return strtr($s,['Á'=>'A','À'=>'A','Ã'=>'A','Â'=>'A','É'=>'E','Ê'=>'E','Í'=>'I','Ó'=>'O','Ô'=>'O','Õ'=>'O','Ú'=>'U','Ç'=>'C']);
}
