<?php
require __DIR__ . '/inc/nucleo.php';
require_once __DIR__ . '/inc/rh_colaboradores_obra.php';
require_once __DIR__ . '/inc/custos_atividades.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$u=usuario_atual();
if(!$u)responder_json(401,['erro'=>'Faça login novamente.']);
$oid=obra_atual_id();
if($oid<=0 || !usuario_pode_obra($u,$oid))responder_json(409,['erro'=>'Selecione uma obra permitida na Central.']);
if(!usuario_pode_modulo($u,'financeiro'))responder_json(403,['erro'=>'Sem acesso ao Financeiro.']);
try{
 if($_SERVER['REQUEST_METHOD']==='GET')responder_json(200,pca_dados($u));
 if($_SERVER['REQUEST_METHOD']!=='POST')responder_json(405,['erro'=>'Método não permitido.']);
 conferir_csrf();
 if(usuario_so_leitura($u,'financeiro'))responder_json(403,['erro'=>'Seu acesso ao Financeiro é somente leitura.']);
 $in=json_decode(file_get_contents('php://input'),true);
 if(!is_array($in))throw new InvalidArgumentException('Dados inválidos.');
 responder_json(200,pca_gravar($in,$u));
}catch(InvalidArgumentException $e){responder_json(422,['erro'=>$e->getMessage()]);}
catch(Throwable $e){error_log('planejamento_custos: '.$e->getMessage());responder_json(500,['erro'=>'Não foi possível concluir. Atualize a tela e tente novamente.']);}
