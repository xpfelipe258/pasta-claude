<?php
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
$helper='/home/u502500687/.codex-publicacoes/qualidade-20261123-3cafd08/publicar_seletivo.php';
if(!is_file($helper)||hash_file('sha256',$helper)!=='76e3f10991d481e21430dbd00645e9c6f1531cc004895c847d0a01c14d33bb7e')throw new RuntimeException('Publicador divergente.');
require $helper;
$m=json_decode(<<<'JSON'
{
  "target": "/home/u502500687/domains/mtecengenharia.net/public_html/solucoes/obras",
  "repository": "xpfelipe258/pasta-claude",
  "assets_commit": "dc628220d28c8951b8801e109e2d6a67bf9ac416",
  "report": "publicacao_sol_status_edicao_20261209.json",
  "file_count": 2,
  "files": [
    {
      "path": "solicitacao.js",
      "bytes": 114024,
      "md5": "9364ce8c6e43a752732a80718e7ba9b9",
      "sha256": "cd180982b976d03ba78c989ef6641ffd761f94e6d6b6a3b4538fdc78e1bf261c",
      "before_git_sha1_normalized": "f513de4b40840560416b5b1df123120ecc3f5af8"
    },
    {
      "path": "inc/solicitacoes.php",
      "bytes": 71346,
      "md5": "51f82e6342f1db094ffbd7b36b4cff74",
      "sha256": "c796b349ce84b2e74fa139fa250ff3b6ba0f1cad4906a256cbc17c5c6a8f1603",
      "before_git_sha1_normalized": "063141c68a815f6fbd664cf4fbc2bce79c61ebce"
    }
  ],
  "commits": [
    {
      "sha": "baddd14036c85a31b478cbe7675130fe0b767c85",
      "message": "Solicitações: iniciar revisão somente ao salvar alteração real, preservando enviada sem mudanças"
    },
    {
      "sha": "dc628220d28c8951b8801e109e2d6a67bf9ac416",
      "message": "Solicitações: manter Enviada ao abrir edição e indicar Em alteração após mudança salva"
    }
  ]
}
JSON
,true,512,JSON_THROW_ON_ERROR);
$revision=getenv('PUB_REV');
$m['commits'][]=['sha'=>$revision,'message'=>'Publicador seletivo: preservar Enviada quando não há alteração da solicitação'];
$r=ps_publicar($m,'/home/u502500687/.codex-publicacoes/sol-status-edicao-20261209-dc62822',$revision);
if($r['status']==='concluida'){
 foreach($m['files'] as $f)if(function_exists('opcache_invalidate'))@opcache_invalidate($m['target'].'/'.$f['path'],true);
 require_once $m['target'].'/inc/nucleo.php';require_once $m['target'].'/inc/solicitacoes.php';
 $s=['titulo'=>'Teste','prazo'=>null,'itens'=>'[{"tag":"MAT-001","nome":"Bobina","un":"un","qtd":2,"peso_unit":1}]'];
 $t=$s;$t['itens']=json_decode($s['itens'],true);$t['prazo']='';
 if(sol_conteudo_editavel($s)!=sol_conteudo_editavel($t))throw new RuntimeException('Normalização divergente.');
 $r['verificacao_codigo']='Conteúdo editável equivalente; comparação e preservação de status disponíveis.';
 $a=q_global('SELECT * FROM sup_solicitacoes WHERE obra_id=? AND codigo=?',[1,'ROT-SOL-202607'])->fetch();
 if($a){$h=q_global('SELECT dados,pdf FROM sup_solicitacao_versoes WHERE obra_id=? AND solicitacao_id=? ORDER BY revisao DESC LIMIT 1',[1,(int)$a['id']])->fetch();$v=$h?json_decode($h['dados'],true):null;$r['auditoria_solicitacao']=['codigo'=>$a['codigo'],'situacao'=>$a['situacao'],'redmine_id'=>(int)$a['redmine_id'],'revisao'=>(int)$a['revisao'],'mesmo_conteudo'=>is_array($v)&&sol_conteudo_editavel($a)==sol_conteudo_editavel($v),'mesmos_mapas'=>is_array($v)&&sol_mapas_ler($a)==sol_mapas_ler($v),'pdf_historico'=>!empty($h['pdf'])];}
 ps_json($m['target'].'/dados_obras/'.$m['report'],$r);
}
echo json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);exit($r['status']==='concluida'?0:1);
