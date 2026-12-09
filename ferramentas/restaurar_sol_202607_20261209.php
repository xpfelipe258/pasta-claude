<?php
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
$root='/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras';
require $root.'/inc/nucleo.php';require $root.'/inc/solicitacoes.php';
$out=$root.'/dados_obras/publicacao_sol_restaurar_202607_20261209.json';
$backup='/home/u502500687/.codex-publicacoes/sol-status-edicao-20261209-dc62822/restauracao-ROT-SOL-202607-antes.json';
bd()->beginTransaction();
try{
 $a=q_global('SELECT * FROM sup_solicitacoes WHERE obra_id=? AND codigo=? FOR UPDATE',[1,'ROT-SOL-202607'])->fetch();
 if(!$a||(int)$a['redmine_id']!==16568||(int)$a['revisao']!==2)throw new RuntimeException('Registro divergente; nenhuma alteração.');
 if($a['situacao']==='enviada'){bd()->commit();echo json_encode(['ok'=>true,'situacao'=>'enviada','ja_restaurada'=>true]);exit;}
 if($a['situacao']!=='rascunho'||!empty($a['reenvio_pendente'])||!empty($a['cancelamento']))throw new RuntimeException('Situação divergente; nenhuma alteração.');
 $h=q_global('SELECT * FROM sup_solicitacao_versoes WHERE obra_id=? AND solicitacao_id=? AND revisao=?',[1,(int)$a['id'],2])->fetch();$v=$h?json_decode($h['dados'],true):null;
 if(!is_array($v)||empty($h['pdf'])||(int)$v['redmine_id']!==16568||sol_conteudo_editavel($a)!=sol_conteudo_editavel($v)||sol_mapas_ler($a)!=sol_mapas_ler($v))throw new RuntimeException('Existe alteração real ou falta histórico. Nada restaurado.');
 $p=q_global('SELECT * FROM sup_solicitacao_pdfs WHERE obra_id=? AND solicitacao_id=?',[1,(int)$a['id']])->fetch();if($p)throw new RuntimeException('Existe PDF atual; conferir antes de restaurar.');
 $rest=$a;foreach(['atualizado_por','atualizado_em','finalizada_em','finalizada_por'] as $k)$rest[$k]=$v[$k]??null;$rest['situacao']='enviada';
 if(!hash_equals(sol_documento_hash($v),sol_documento_hash($rest)))throw new RuntimeException('Diferença documental além de datas; nada restaurado.');
 $bin=base64_decode($h['pdf'],true);if($bin===false)throw new RuntimeException('PDF inválido.');sol_pdf_conferir($bin);
 $b=['solicitacao'=>$a,'pdf_atual'=>$p,'historico'=>$h];$f=fopen($backup,'x');if(!$f)throw new RuntimeException('Backup já existe ou indisponível.');$json=json_encode($b,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);if(fwrite($f,$json)!==strlen($json))throw new RuntimeException('Backup incompleto.');fflush($f);fclose($f);chmod($backup,0600);
 q_global("UPDATE sup_solicitacoes SET situacao='enviada',atualizado_por=?,atualizado_em=?,finalizada_em=?,finalizada_por=? WHERE obra_id=? AND id=? AND situacao='rascunho'",[$rest['atualizado_por'],$rest['atualizado_em'],$rest['finalizada_em'],$rest['finalizada_por'],1,(int)$a['id']]);
 $rv=isset($v['pdf_rv'])?(int)$v['pdf_rv']:1;
 q_global('INSERT INTO sup_solicitacao_pdfs (solicitacao_id,obra_id,versao,conteudo,gerado_em,rv) VALUES (?,?,?,?,?,?)',[(int)$a['id'],1,sol_documento_hash($rest),$h['pdf'],$rest['finalizada_em']?:$a['enviado_em'],$rv]);
 $s=sol_formatar(sol_obter(1,$a['id']));if($s['situacao']!=='enviada'||!$s['pdf_disponivel'])throw new RuntimeException('Verificação da restauração falhou.');
 bd()->commit();$r=['ok'=>true,'codigo'=>$a['codigo'],'situacao'=>$s['situacao'],'redmine_id'=>$s['redmine_id'],'revisao'=>$s['revisao'],'pdf_disponivel'=>$s['pdf_disponivel'],'historico_preservado'=>true,'backup'=>$backup];file_put_contents($out,json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE));echo json_encode($r);
}catch(Throwable $e){if(bd()->inTransaction())bd()->rollBack();echo json_encode(['ok'=>false,'erro'=>$e->getMessage()]);exit(1);}
