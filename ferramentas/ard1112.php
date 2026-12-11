<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$root='/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras';
$_SERVER['DOCUMENT_ROOT']=dirname(dirname($root));
require $root.'/inc/nucleo.php';require_once $root.'/inc/redmine_conta.php';require_once $root.'/inc/redmine_envio.php';
$obra=(int)getenv('AUDIT_OBRA');$dia=(string)getenv('AUDIT_DIA');$login=(string)getenv('AUDIT_LOGIN');
if($obra<=0||!data_valida($dia)||$login==='')throw new RuntimeException('Parâmetros de auditoria inválidos.');
$u=q_global('SELECT * FROM usuarios WHERE LOWER(login)=LOWER(?) LIMIT 1',[$login])->fetch(PDO::FETCH_ASSOC);
if(!$u||!usuario_pode_obra($u,$obra))throw new RuntimeException('Conta não acessa a obra solicitada.');
definir_obra_atual($obra);$c=rmc_credencial($u);$cfg=rme_config_ler('rdo',(int)$u['id']);
$out=['obra_id'=>$obra,'data'=>$dia,'usuario_id'=>(int)$u['id'],'credencial_disponivel'=>(bool)$c,'origem'=>$c['origem']??null,'registro_local'=>sistema_ler('rdo_redmine_'.$dia,''),'config'=>$cfg?array_intersect_key($cfg,array_flip(['projeto_id','projeto_nome','responsavel','tracker_id','status_id','priority_id'])):null];
$get=static function($route)use($c){$h=curl_init(rmc_base().$route);curl_setopt_array($h,[CURLOPT_HTTPHEADER=>['X-Redmine-API-Key: '.$c['chave'],'Accept: application/json'],CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>30]);$body=curl_exec($h);$r=['http'=>(int)curl_getinfo($h,CURLINFO_HTTP_CODE),'curl_errno'=>curl_errno($h),'segundos'=>curl_getinfo($h,CURLINFO_TOTAL_TIME),'tipo'=>curl_getinfo($h,CURLINFO_CONTENT_TYPE),'dados'=>json_decode((string)$body,true)];curl_close($h);return $r;};
if($c){$r=$get('/users/current.json');$out['conta_redmine']=['http'=>$r['http'],'curl_errno'=>$r['curl_errno'],'segundos'=>$r['segundos'],'id'=>$r['dados']['user']['id']??null,'login'=>$r['dados']['user']['login']??null];
 if($cfg&&$r['http']===200){$matches=[];$consultadas=0;
  for($offset=0;$offset<1000;$offset+=100){$r=$get('/issues.json?'.http_build_query(['project_id'=>$cfg['projeto_id'],'status_id'=>'*','sort'=>'created_on:desc','limit'=>100,'offset'=>$offset]));$out['consulta_tarefas_http']=$r['http'];if($r['http']!==200)break;$items=$r['dados']['issues']??[];$consultadas+=count($items);
   foreach($items as $i){$text=(string)($i['subject']??'').' '.(string)($i['description']??'');if(stripos($text,'RDO')!==false&&(strpos($text,$dia)!==false||strpos($text,date('d/m/Y',strtotime($dia)))!==false)){$detail=$get('/issues/'.(int)$i['id'].'.json?include=attachments');$issue=$detail['dados']['issue']??$i;$matches[]=['id'=>(int)$i['id'],'titulo'=>$i['subject'],'criada_em'=>$i['created_on']??null,'projeto'=>$i['project']['id']??null,'atribuida_para'=>$i['assigned_to']['id']??null,'anexos'=>array_map(static fn($a)=>array_intersect_key($a,array_flip(['id','filename','filesize','content_type'])), $issue['attachments']??[])];}}
   if(count($items)<100||($items&&substr((string)end($items)['created_on'],0,10)<$dia))break;
  }$out['tarefas_consultadas']=$consultadas;$out['rdos_encontrados']=$matches;
 }
}
echo json_encode($out,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
