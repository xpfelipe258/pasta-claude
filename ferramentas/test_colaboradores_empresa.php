<?php
// Teste isolado: SQLite em memória, pessoas fictícias, sem acesso ao banco ou aos arquivos da obra.
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
if(!in_array('sqlite',PDO::getAvailableDrivers(),true))throw new RuntimeException('PDO SQLite necessário para o teste isolado.');
$GLOBALS['co_db']=new PDO('sqlite::memory:');$GLOBALS['co_db']->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
function bd(){return $GLOBALS['co_db'];}
function q_global($sql,$p=[]){$s=bd()->prepare($sql);$s->execute($p);return $s;}
function config(){return ['driver'=>'sqlite'];}
function global_ler($k,$pad=null){return $GLOBALS['co_cfg'][$k]??$pad;}
function global_gravar($k,$v){$GLOBALS['co_cfg'][$k]=$v;}
function agora(){return '2026-12-14 12:00:00';}
function sesmt_agora(){return agora();}
function sesmt_obra_id(){return 1;}
function obra_atual_id(){return 1;}
function sesmt_pode_ver($u){return true;}
function sesmt_pode_editar($u){return ($u['perfil']??'')!=='leitura';}
function usuario_pode_obra($u,$id){return $id===1;}
function usuario_pode_modulo($u,$mod){return !empty($u['financeiro']);}
function usuario_atual(){return $GLOBALS['co_user'];}
function usuario_admin_organizacao($u){return !empty($u['admin_org']);}
function obras_que_administra($u){return ($u['perfil']??'')==='admin'?[1]:[];}
function usuario_organizacao_id($u){return [(int)($u['org']??0),''];}
function sesmt_escopo_empresa(){return '';}
function sesmt_norm_empresa($v){return strtoupper(trim((string)$v));}
function numero($v){return is_numeric($v)?(float)$v:null;}
function registrar_global($a,$b){$GLOBALS['co_log'][]=[$a,$b];}
function organizacao_ler($id){return ['id'=>$id,'nome'=>$id===2?'EJ MONTAGENS':'CMM'];}
function sv_contexto_obra($u){return ['gerenciadora'=>true,'obra'=>['id'=>1],'espelhos'=>[],'empresas'=>[1=>['id'=>1,'nome'=>'CMM','aliases'=>['CMM'=>'CMM']],2=>['id'=>2,'nome'=>'EJ MONTAGENS','aliases'=>['EJ'=>'EJ','EJ MONTAGENS'=>'EJ MONTAGENS']]]];}
function sesmt_registros(){return ['colaboradores'=>['campos'=>array_fill_keys(['empresa','nome','cpf','status','salario','tipo_salario','adicional','vale_transporte','alimentacao','outros_beneficios'],['tipo'=>'moeda']),'calc_rh'=>['custo_mensal','fator_encargos']]];}
function sesmt_contexto($r){return [];}
function sesmt_calcular($reg,$r,$ctx){return ['custo_mensal'=>['v'=>'teste'],'fator_encargos'=>['v'=>'teste']];}
function sesmt_pior_tom($c){return 'verde';}
function rh_params($reload=false){return rh_params_padrao();}
function rhp_params_da_obra($id){return rh_params_padrao();}
function sesmt_garantir_esquema(){}
function co_ok($v,$msg){if(!$v)throw new RuntimeException('FALHOU: '.$msg);}
function co_func($src,$nome){
 $tokens=token_get_all($src);$start=false;$buf='';$depth=0;$body=false;
 foreach($tokens as $i=>$t){
  if(!$start && is_array($t) && $t[0]===T_FUNCTION){$j=$i+1;while(isset($tokens[$j])&&is_array($tokens[$j])&&$tokens[$j][0]===T_WHITESPACE)$j++;if(!isset($tokens[$j])||!is_array($tokens[$j])||$tokens[$j][1]!==$nome)continue;$start=true;}
  if(!$start)continue;$buf.=is_array($t)?$t[1]:$t;
  if($t==='{'||(is_array($t)&&in_array($t[0],[T_CURLY_OPEN,T_DOLLAR_OPEN_CURLY_BRACES],true))){$depth++;$body=true;}
  elseif($t==='}'&&--$depth===0&&$body){eval($buf);return;}
 }
 throw new RuntimeException('Função não encontrada: '.$nome);
}
$dir=$argv[1];$rh=file_get_contents($dir.'/inc/rh_pessoas.php');$obra=file_get_contents($dir.'/inc/rh_colaboradores_obra.php');$custos=file_get_contents($dir.'/inc/rh_custos.php');
define('RH_SEM_ENCARGOS',['Autônomo','PJ','Estágio']);
foreach(['rh_params_padrao','rh_pode_ver_salarios','rh_vinculo','rh_rotulo_vinculo','rh_fracao_mes','rh_r','rh_custo_colaborador','rh_pct','rh_folha_mes']as$f)co_func($custos,$f);
foreach(['garantir_rh_pessoas','rhp_legados_centralizados','rhp_contexto','rhp_escopo','rhp_obter','rhp_custo']as$f)co_func($rh,$f);
foreach(['sv_empresa_cadastrada','sv_rh_empresa_corresponde','sv_rh_alocados','sv_listar_com_rh','sv_org_por_empresa','sv_nome_empresa_linha','sv_filtro_empresa_linha','sv_legados_gerenciadora','sv_ocultar_custo_externo','sv_folha_por_empresa','sv_pode_retirar_colaborador','sv_retirar_colaborador']as$f)co_func($obra,$f);
garantir_rh_pessoas();
bd()->exec("CREATE TABLE sesmt_colaboradores (id INTEGER PRIMARY KEY,obra_id INT,empresa TEXT,nome TEXT,cpf TEXT,status TEXT,funcao TEXT,admissao TEXT,desligamento TEXT,tipo_salario TEXT,salario REAL,adicional TEXT,vale_transporte REAL,alimentacao REAL,outros_beneficios REAL)");
function co_legado($id,$nome,$empresa,$salario,$status='Contratado',$cpf=''){q_global('INSERT INTO sesmt_colaboradores VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[$id,1,$empresa,$nome,$cpf,$status,'Montador','2026-01-01',null,'Mensal',$salario,'Nenhum',0,0,0]);}
function co_rh($id,$nome,$org,$oid,$salario,$cpf=''){q_global('INSERT INTO rh_pessoas (id,organizacao_id,obra_id,nome,empresa,status,salario,tipo_salario,admissao,cpf) VALUES (?,?,?,?,?,?,?,?,?,?)',[$id,$org,$oid,$nome,$org===2?'EJ MONTAGENS':'CMM','Contratado',$salario,'Mensal','2026-01-01',$cpf]);}
$u=['id'=>1,'perfil'=>'admin','financeiro'=>true,'login'=>'teste'];$GLOBALS['co_user']=$u;
co_legado(1,'Ana Teste','EJ',2000);co_legado(2,'Bruno Teste','CMM',3000);co_legado(3,'Carla Teste','EJ',1500,'Demitido');
co_rh(1,'Daniel Teste',2,1,2200,'111');co_rh(2,'Outra obra',9,99,9999,'999');
q_global("INSERT INTO rh_documentos (id,organizacao_id,origem,pessoa_id,obra_id,tipo,arquivo,arquivo_nome,mime) VALUES (7,2,'s',1,1,'ASO','arquivo-teste.dat','documento.pdf','pdf')");
$linhas=sv_listar_com_rh('colaboradores',[],$u);co_ok(count($linhas)===4,'lista une RH e obra sem incluir outra obra');
$f=sv_folha_por_empresa($linhas,$u);co_ok(count($f)===2 && $f['EJ MONTAGENS']['ativos']===2 && $f['EJ MONTAGENS']['n']===3,'agrupamento pela empresa cadastrada e demitido sem custo');
$esperado=rh_custo_colaborador(['status'=>'Contratado','salario'=>2000],rh_params(),null)['total']+rh_custo_colaborador(['status'=>'Contratado','salario'=>2200],rh_params(),null)['total'];
co_ok(abs($f['EJ MONTAGENS']['total']-$esperado)<0.001,'soma de custos individuais');
$sem=$u;$sem['financeiro']=false;$fm=sv_folha_por_empresa($linhas,$sem);co_ok($fm['EJ MONTAGENS']['restritos']===2 && $fm['EJ MONTAGENS']['total']==0,'permissão de salários preservada');
sv_retirar_colaborador(1,'rh',$u);
co_ok(q_global('SELECT obra_id FROM rh_pessoas WHERE id=1')->fetchColumn()===null,'desalocar RH');
co_ok(q_global('SELECT obra_id FROM rh_pessoas WHERE id=2')->fetchColumn()==99,'preservar outra obra');
$pid=sv_retirar_colaborador(1,'obra',$u);co_ok($pid>2,'criar ficha central para cadastro antigo');
$p=q_global('SELECT * FROM rh_pessoas WHERE id=?',[$pid])->fetch();co_ok($p['obra_id']===null && $p['nome']==='Ana Teste' && $p['salario']==2000 && $p['organizacao_id']==2,'preservar nome, empresa e salário no RH');
co_ok(q_global('SELECT COUNT(*) FROM sesmt_colaboradores WHERE id=1')->fetchColumn()==1,'preservar registro histórico');
$doc=q_global('SELECT * FROM rh_documentos WHERE id=7')->fetch();co_ok($doc['origem']==='p' && $doc['pessoa_id']==$pid && $doc['arquivo']==='arquivo-teste.dat','preservar documento sem apagar arquivo');
co_ok(!array_filter(sv_listar_com_rh('colaboradores',[],$u),static function($r){return $r['nome']==='Ana Teste';}),'retirado não reaparece pela origem antiga');
$ant=rh_folha_mes('2026-11',rh_params());$at=rh_folha_mes('2026-12',rh_params());
co_ok($ant['n']===2 && $at['n']===1,'folha da obra deixa de contar retirado sem mudar mês anterior');
co_ok(!rhp_custo($p,'2026-11')['ativo'],'cadastro central novo não duplica folha antiga');
q_global('UPDATE rh_pessoas SET obra_id=1 WHERE id=?',[$pid]);$lista=sv_listar_com_rh('colaboradores',[],$u);
co_ok(count(array_filter($lista,static function($r){return $r['nome']==='Ana Teste';}))===1,'realocação pelo RH não duplica ficha antiga');
$leitura=$u;$leitura['perfil']='leitura';$falhou=false;try{sv_retirar_colaborador($pid,'rh',$leitura);}catch(InvalidArgumentException $e){$falhou=true;}co_ok($falhou,'leitura não retira');
$falhou=false;try{sv_retirar_colaborador(2,'rh',$u);}catch(InvalidArgumentException $e){$falhou=true;}co_ok($falhou,'não retirar pessoa de outra obra por ID');
sv_retirar_colaborador($pid,'rh',$u);
co_ok(q_global('SELECT COUNT(*) FROM rh_documentos WHERE id=7')->fetchColumn()==1,'segunda retirada mantém documento');
echo "PASS: empresas, soma da folha, salário restrito, retirada das duas origens, documentos e histórico preservados, folha anterior preservada, realocação sem duplicidade e permissões validados.\n";
// Gera uma prévia com dados fictícios usando os trechos reais da lista, para inspeção visual.
function h($s){return htmlspecialchars((string)$s,ENT_QUOTES,'UTF-8');}
function sv_url($p=[]){return 'sesmt.php?'.http_build_query($p);}
function sv_colunas($reg){return [
 ['Empresa',static function($r){return h($r['empresa_exib']);}],
 ['Status',static function($r){return h($r['status']);}],
 ['Nome do colaborador',static function($r){return '<b>'.h($r['nome']).'</b>';}],
 ['Função',static function($r){return h($r['funcao']??'Montador');}],
 ['Salário (R$)',static function($r){return 'R$ '.number_format($r['salario']??0,2,',','.');}],
 ['Custo mensal (R$)',static function($r){return 'R$ '.number_format(rh_custo_colaborador($r,rh_params(),null)['total'],2,',','.');}]
 ];}
q_global('UPDATE rh_pessoas SET obra_id=1 WHERE id=1 OR id=?',[$pid]);
$reg='colaboradores';$linhas=sv_listar_com_rh($reg,[],$u);$eu=$u;$filtros=['empresa'=>'','q'=>'','sit'=>''];$cols=sv_colunas($reg);$visiveis=$linhas;$csrf='teste';$podeEditar=true;
$src=file_get_contents($dir.'/sesmt.php');
$ini=strpos($src,"    <?php if (\$reg === 'colaboradores' && \$linhas):");
$fim=strpos($src,"    <?php if (!\$linhas): ?>",$ini);
$summary=substr($src,$ini,$fim-$ini);
$listaInicio=strpos($src,"    <?php if (!\$linhas): ?>",strpos($src,"// ================================================================= LISTA"));
$ini=strpos($src,'    <div class="tabela-rolagem"><table class="sv-tabela-pequena">',$listaInicio);
$fim=strpos($src,'    <?php if ($paginas > 1): ?>',$ini);
$table=substr($src,$ini,$fim-$ini);
ob_start();eval('?>'.$summary.$table);$html=ob_get_clean();
file_put_contents($dir.'/preview.html','<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body><main class="admin"><section class="bloco"><h2>Colaboradores</h2><p class="nota">PRÉVIA · dados fictícios</p>'.$html.'</section></main></body></html>');
