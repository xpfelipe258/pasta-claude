<?php
require __DIR__.'/inc/nucleo.php';
require_once __DIR__.'/inc/checklist.php';
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');
$u=usuario_atual();if(!$u)responder_json(401,['erro'=>'Faça login novamente.']);
if(obra_atual_id()<=0||!usuario_pode_obra($u,obra_atual_id()))responder_json(403,['erro'=>'Selecione uma obra permitida.']);
if(($_GET['rdo']??'')==='1'){ // RDO › Checklist montagem (leitura)
 if(!usuario_pode_modulo($u,'producao')&&!usuario_pode_modulo($u,'qualidade'))responder_json(403,['erro'=>'Sem acesso.']);
 $dia=(string)($_GET['dia']??'');if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$dia))responder_json(422,['erro'=>'Dia inválido.']);
 try{responder_json(200,qualidade_na_obra(function()use($u,$dia){return qc_rdo_dia($u,$dia);}));}catch(Throwable $e){error_log('checklist rdo: '.$e->getMessage());responder_json(500,['erro'=>'não foi possível ler o checklist do dia']);}
}
if(!usuario_pode_modulo($u,'qualidade'))responder_json(403,['erro'=>'Sem acesso à Qualidade.']);
try{
 if($_SERVER['REQUEST_METHOD']==='GET'){$r=qualidade_na_obra(function()use($u){return qc_data($u);});responder_json(200,$r);}
 if($_SERVER['REQUEST_METHOD']!=='POST')responder_json(405,['erro'=>'Método não permitido.']);
 conferir_csrf();if(usuario_so_leitura($u,'qualidade'))responder_json(403,['erro'=>'Seu acesso à Qualidade é somente leitura.']);
 $in=json_decode(file_get_contents('php://input'),true,64,JSON_THROW_ON_ERROR);if(!is_array($in))throw new InvalidArgumentException('Dados inválidos.');
 $r=qualidade_na_obra(function()use($in,$u){return ($in['acao']??'')==='programar'?qc_programar_cronograma(is_array($in['config']??null)?$in['config']:[],$u):qc_save($in,$u);});responder_json(200,$r);
}catch(DomainException $e){responder_json(403,['erro'=>$e->getMessage()]);}
catch(UnexpectedValueException $e){responder_json(409,['erro'=>$e->getMessage()]);}
catch(InvalidArgumentException|JsonException $e){responder_json(422,['erro'=>$e->getMessage()]);}
catch(Throwable $e){error_log('checklist: '.$e->getMessage());responder_json(500,['erro'=>'Não foi possível salvar o checklist. Atualize e tente novamente.']);}
