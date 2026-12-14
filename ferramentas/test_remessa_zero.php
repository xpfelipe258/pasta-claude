<?php
// Teste isolado, com dados sintéticos e sem acesso ao banco ou aos arquivos da obra.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
class ErroValidacao extends RuntimeException {}
function numero($v) { return is_numeric($v) ? (float)$v : null; }
function estoque_tag($v) { return strtoupper(trim((string)$v)); }
function estoque_planilha_ler() { return $GLOBALS['rz_dados']; }
function estoque_planilha_gravar($d) { $GLOBALS['rz_dados']=$d; $GLOBALS['rz_gravou']=true; }
function remessa_tag_eh_fixador($d,$tag) { return str_starts_with($tag,'FG'); }
function q() { throw new RuntimeException('O teste não deve consultar o banco.'); }
function rz_ok($ok,$msg) { if (!$ok) throw new RuntimeException('FALHOU: '.$msg); }
function rz_funcao($src,$nome) {
    $tokens=token_get_all($src); $start=false; $buffer=''; $depth=0; $body=false;
    foreach($tokens as $i=>$t) {
        if (!$start && is_array($t) && $t[0]===T_FUNCTION) {
            $j=$i+1; while(isset($tokens[$j]) && is_array($tokens[$j]) && $tokens[$j][0]===T_WHITESPACE) $j++;
            if (!isset($tokens[$j]) || !is_array($tokens[$j]) || $tokens[$j][1]!==$nome) continue;
            $start=true;
        }
        if (!$start) continue;
        $buffer.=is_array($t)?$t[1]:$t;
        if ($t==='{' || (is_array($t) && in_array($t[0],[T_CURLY_OPEN,T_DOLLAR_OPEN_CURLY_BRACES],true))) { $depth++; $body=true; }
        elseif ($t==='}' && --$depth===0 && $body) { eval($buffer); return; }
    }
    throw new RuntimeException('Função não encontrada: '.$nome);
}
function rz_fixture() {
 return ['remessas'=>['colunas'=>['R1','R2'],'tipos'=>['R1'=>'CARGA','R2'=>'CARGA'],'datas'=>['R1'=>['chegada_obra'=>'25/11/2026']],'itens'=>[
 ['tag'=>'FR06','qtd_por_remessa'=>['R1'=>76,'R2'=>12],'total_recebido'=>88],
 ['tag'=>'VC01','qtd_por_remessa'=>['R1'=>5],'total_recebido'=>5],
 ['tag'=>'FG001','qtd_por_remessa'=>['R1'=>10],'total_recebido'=>10]]],
 'materiais'=>[['tag'=>'FR06','planejado'=>100,'chegou'=>88,'consumido'=>5,'estoque_pos_baixa'=>83],['tag'=>'VC01','planejado'=>5,'chegou'=>5,'consumido'=>0],['tag'=>'FG001','planejado'=>10,'chegou'=>10,'consumido'=>0]]];
}
$src=file_get_contents($argv[1]??''); if($src===false)throw new RuntimeException('API ausente');
foreach(['itens_do_corpo','qtd_positiva','estoque_material','acao_estoque_remessa'] as $f) rz_funcao($src,$f);
$GLOBALS['rz_dados']=rz_fixture();$antes=$GLOBALS['rz_dados'];$GLOBALS['rz_gravou']=false;
$r=acao_estoque_remessa(['remessa'=>'R1','original_remessa'=>'R1','substituir'=>true,'tipo'=>'CARGA','itens'=>[['tag'=>'FR06','quantidade'=>0],['tag'=>'VC01','quantidade'=>5]]]);
$d=$GLOBALS['rz_dados'];
rz_ok(!isset($d['remessas']['itens'][0]['qtd_por_remessa']['R1']),'zero deve remover o vínculo da TAG na remessa');
rz_ok($d['remessas']['itens'][0]['qtd_por_remessa']['R2']===12,'preservar outra remessa');
rz_ok($d['remessas']['itens'][0]['total_recebido']==12 && $d['materiais'][0]['chegou']==12,'recalcular recebidos');
rz_ok($d['materiais'][0]['estoque_pos_baixa']==7 && $d['materiais'][0]['status_logistico']==='Recebimento Parcial','recalcular estoque e atendimento');
rz_ok($d['remessas']['itens'][1]==$antes['remessas']['itens'][1],'preservar outro item');
rz_ok($d['remessas']['itens'][2]===$antes['remessas']['itens'][2],'preservar outro tipo na remessa antiga mista');
rz_ok($d['remessas']['datas']===$antes['remessas']['datas'],'preservar datas');

$GLOBALS['rz_dados']=$d;
acao_estoque_remessa(['remessa'=>'R2','substituir'=>true,'tipo'=>'CARGA','itens'=>[['tag'=>'FR06','quantidade'=>0]]]);
$d2=$GLOBALS['rz_dados'];
rz_ok($d2['materiais'][0]['chegou']==0 && $d2['materiais'][0]['estoque_pos_baixa']==-5 && $d2['materiais'][0]['status_logistico']==='Crítico','zerar último recebimento sem apagar consumo');
rz_ok(in_array('R2',$d2['remessas']['colunas'],true),'remover item não deve excluir remessa');
$GLOBALS['rz_dados']=rz_fixture();$GLOBALS['rz_dados']['remessas']['tipos']['R1']='FIXADOR';
acao_estoque_remessa(['remessa'=>'R1','substituir'=>true,'tipo'=>'FIXADOR','itens'=>[['tag'=>'FG001','quantidade'=>0]]]);
rz_ok(!isset($GLOBALS['rz_dados']['remessas']['itens'][2]['qtd_por_remessa']['R1']),'zero em fixador');
rz_ok($GLOBALS['rz_dados']['remessas']['itens'][0]['qtd_por_remessa']['R1']===76,'fixador não deve apagar carga');
foreach([[true,-1],[true,'abc'],[true,null],[false,0]] as [$edit,$q]) {
 $GLOBALS['rz_dados']=rz_fixture();$GLOBALS['rz_gravou']=false;$falhou=false;
 try {acao_estoque_remessa(['remessa'=>'R1','substituir'=>$edit,'tipo'=>'CARGA','itens'=>[['tag'=>'FR06','quantidade'=>$q]]]);} catch(ErroValidacao $e){$falhou=true;}
 rz_ok($falhou && !$GLOBALS['rz_gravou'],'bloquear negativo/inválido e zero em nova remessa sem gravar');
}
echo "PASS: zero remove item, recalcula recebimento/estoque/atendimento, preserva outras remessas, itens, tipos, datas e consumo; negativos/inválidos e novas remessas sem quantidade positiva bloqueados.\n";
