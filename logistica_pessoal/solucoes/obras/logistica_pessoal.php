<?php
header('Cache-Control: private, no-store');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: frame-ancestors 'self'");
$page='https://mtecengenharia.net/gestao/logisticapessoal/';
if(dirname($_SERVER['SCRIPT_NAME'])==='/gestao/logisticapessoal'){
 echo '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTEC | Logística pessoal</title><body style="margin:0"><iframe title="Logística pessoal" style="display:block;border:0;width:100%;height:100dvh" src="/solucoes/obras/logistica_pessoal.php"></iframe></body></html>';
 exit;
}
if($_SERVER['REQUEST_METHOD']!=='POST'  && (($_SERVER['HTTP_REFERER']??'')!==$page||($_SERVER['HTTP_SEC_FETCH_DEST']??'')!=='iframe')){
 http_response_code(403);exit('Acesso restrito.');
}
require __DIR__.'/inc/nucleo.php';

$queue='logistica_voos_fila_2027';
function jobload($key){return json_decode(global_ler($key,'{}'),true)?:[];}
function jobwrite($key,$item){global_gravar($key,json_encode($item,JSON_UNESCAPED_UNICODE));}
if($_SERVER['REQUEST_METHOD']==='POST'&&isset($_SERVER['HTTP_X_MTEC_WORKER'])){
 header('Content-Type: application/json');
 if(!hash_equals('d7466b362d068cad4802a9606dfd250f9ea516734ea3b5cc8dc90aa7370e4908',hash('sha256',$_SERVER['HTTP_X_MTEC_WORKER']))){http_response_code(403);exit;}
 $job=jobload($queue);
 $msg=json_decode(file_get_contents('php://input',false,null,0,250000),true);
 if(($msg['action']??'')==='poll'){
  if(($job['status']??'')!=='waiting'||time()-$job['start']>120){echo '{}';exit;}
  $job['status']='running';jobwrite($queue,$job);
  echo json_encode(['id'=>$job['id']]);exit;
 }
 if(($msg['action']??'')!=='finish'||($job['status']??'')!=='running'||($msg['id']??'')!==$job['id']){http_response_code(409);exit;}
 $job['status']=($msg['status']??'')==='ready'?'ready':'error';
 $job['rows']=$msg['rows']??[];$job['at']=gmdate('c');
 jobwrite($queue,$job);echo '{}';exit;
 }
 $u=usuario_atual();

if(!$u){echo '<a target="_top" href="/solucoes/obras/login.php">Entre no MTEC e reabra o endereço da Logística Pessoal.</a>';exit;}
if(($u['login']??'')!=='xpfelipe'||$u['perfil']!=='admin'||$u['id']<=0){http_response_code(403);exit('Acesso restrito.');}
$key='logistica_pessoal_2027_'.(int)$u['id'];
$csrf=token_csrf();
$saved=global_ler($key,'');
if($_SERVER['REQUEST_METHOD']==='POST'){
 header('Content-Type: application/json');
 $body=json_decode(file_get_contents('php://input',false,null,0,250000),true);
 if(!hash_equals($csrf,$body['csrf']??'')){http_response_code(403);exit;}
 if(isset($body['flightAction'])){
  $job=jobload($queue);
  if($body['flightAction']==='atualizar'&&(!in_array($job['status']??'', ['waiting','running'],true)||time()-$job['start']>360)){
   $job=['id'=>bin2hex(random_bytes(12)),'status'=>'waiting','start'=>time()];
   jobwrite($queue,$job);
  }
  if(($job['status']??'')==='waiting'&&time()-$job['start']>120)$job['status']='offline';
  echo json_encode($job);exit;
 }
 if(($body['version']??'')!==hash('sha256',$saved)){http_response_code(409);exit;}
 $data=$body['data']??null;
 if(!is_array($data)||count($data)!==8||count($data['inputs']??[])!==13||count($data['weeks']??[])!==26){http_response_code(400);exit;}
 foreach($data['inputs'] as $v)if(!is_numeric($v)||$v<0||$v>1000000){http_response_code(400);exit;}
 foreach($data['weeks'] as $week){
  if(!is_array($week)||count($week)!==4||!is_numeric($week[0])||$week[0]<0||$week[0]>100000||!in_array($week[1],['A','B','P'],true)){http_response_code(400);exit;}
  foreach([$week[2],$week[3]] as $time)if(!is_string($time)||strlen($time)>80){http_response_code(400);exit;}
 }
 if(!is_array($data['counts'])||count($data['counts'])!==6||!is_bool($data['solo'])||!is_numeric($data['annual'])||$data['annual']<0||$data['annual']>4800000||!is_array($data['offers'])||count($data['offers'])!==52){http_response_code(400);exit;}
 foreach($data['counts'] as $i=>$v)if(!is_int($v)||$v<0||$v>[4,4,5,4,5,4][$i]){http_response_code(400);exit;}
 foreach($data['offers'] as $v)if(!is_numeric($v)||$v<0||$v>100000){http_response_code(400);exit;}
 if(!is_array($data['live'])||count($data['live'])>180||!is_string($data['checked'])||strlen($data['checked'])>40){http_response_code(400);exit;}
 foreach($data['live'] as $r){
  if(!is_array($r)||count($r)!==8||!is_numeric($r[5])||$r[5]<0||$r[5]>50000||!in_array($r[1],['SSA','BSB'],true)||!in_array($r[2],['LATAM','GOL','Azul'],true)){http_response_code(400);exit;}
  foreach([0,3,4,6,7] as $i)if(!is_string($r[$i])||strlen($r[$i])>600){http_response_code(400);exit;}
  if(!preg_match('~^https://([a-z0-9-]+\.)*(google\.com|kayak\.com\.br|skyscanner\.com\.br|latamairlines\.com|voegol\.com\.br|voeazul\.com\.br)/~i',$r[6])){http_response_code(400);exit;}
 }
 $json=json_encode($data,JSON_UNESCAPED_UNICODE);
 global_gravar($key,$json);
 echo json_encode(hash('sha256',$json));exit;
}
?>
<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MTEC | Logística pessoal</title>
<style>
body{margin:0;background:#f4f7fa;color:#16314a;font:15px system-ui}main{max-width:1160px;margin:auto;padding:22px}header,nav{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header b{color:#08786c;letter-spacing:2px}h1{font-size:24px;margin-right:auto}button,input,select{font:inherit;border:1px solid #ccd9e2;border-radius:7px;padding:9px;background:white;color:inherit}button{cursor:pointer}button.active,#save{background:#096e66;color:white}section,details{background:white;border-radius:12px;padding:18px;margin:16px 0;overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}td,th{text-align:right;padding:12px;border-bottom:1px solid #e6ebef}td:first-child,th:first-child{text-align:left}tr:last-child{background:#d9f2ea;font-weight:bold}label{display:grid;gap:6px}#fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-top:15px}input{min-width:0;width:100%;box-sizing:border-box}td input{width:145px}td input[type=number]{width:100px}summary{cursor:pointer;font-weight:bold}a{color:#08695e}small{color:#53677b}#status{color:#805200}h2{font-size:20px}

body{background:#eff3f7;color:#142c43;font:14px system-ui}main{max-width:1250px;padding:24px}header{gap:18px}header b{color:#173454;letter-spacing:0;font-size:17px;display:flex;align-items:center;gap:9px}header img{width:40px;height:44px;object-fit:contain}h1{font-size:21px;font-weight:600;border-left:1px solid #bccbd8;padding-left:18px}nav{margin:20px 0;gap:5px;border-bottom:1px solid #ccd9e2}nav button{border:none;background:transparent;padding:14px 19px;font-weight:600;border-radius:0;color:#475f75}nav button.active{background:transparent;color:#005e84;box-shadow:inset 0 -3px #007a9d}#save{background:#123a5c;padding:12px 20px;font-weight:600}section,details{border:1px solid #dae4ec;padding:22px;box-shadow:0 3px 10px #12345006}h2{margin:0 0 16px}p{line-height:1.6;color:#486179}th{background:#f1f6fa;color:#49647a}td,th{padding:11px}tr:last-child{background:#ecf6f6}tbody tr:hover{background:#eef7ff}.grid,.metrics,.months{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(165px,1fr))}.metrics article{background:#eff5fa;border-radius:9px;padding:18px}.metrics article:last-child{background:#123a5c;color:white}.metrics strong{font-size:clamp(18px,2vw,23px);display:block;margin-top:8px}.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,355px),1fr));margin:22px 0}.grid article{padding:16px;border:1px solid #dce6ed;border-radius:10px}.bar{display:grid;grid-template-columns:105px 1fr 105px;align-items:center;gap:10px;margin:12px 0;font-size:13px}.bar span{background:#e7eef3;height:9px;border-radius:8px;overflow:hidden}.bar i{display:block;height:100%;background:#098887}.bar strong{text-align:right}.months{grid-template-columns:repeat(auto-fit,minmax(105px,1fr))}.months select{width:100%}.tools{display:flex;gap:14px;align-items:end;flex-wrap:wrap;margin-bottom:18px}.tools input{width:170px}.warn{color:#915320;background:#fff5df;padding:10px 14px;border-radius:7px}.scroll{overflow:auto}a{color:#006686}td input[type=number]{width:115px}td input{width:132px}#view{overflow:visible}#view table{font-size:13px}#view .scroll{max-height:650px}thead{position:sticky;top:0}button:hover{filter:brightness(.95)}@media(max-width:650px){main{padding:10px}section{padding:13px}nav button{padding:10px}h1{border:0;padding:0}header{gap:8px}.metrics{grid-template-columns:repeat(2,1fr)}.metrics article{padding:12px}.metrics strong{font-size:16px}}
</style>
<main><header><b><img src="/site/emblema.png" alt="">MTEC ENGENHARIA</b><h1>Logística pessoal · Jan–Jun 2027</h1><span id="status" role="status"></span><button id="refresh">Atualizar voos</button><button id="save">Salvar alterações</button></header>
<nav><button class="active">Dashboard de custos</button><button>Programação</button><button>Brasília sem viagens</button><button>Fonte de voos</button><button>Banco de voos</button></nav>
<section id="view"></section>
<details><summary>Receita, impostos e despesas mensais</summary><div id="fields"></div></details>
<section><h2>Quando viajar</h2>
<p>O histórico indica terça na ida e segunda na volta. À noite há menos atrasos nas duas direções. Para cumprir três dias em cada obra, use domingo à tarde e quarta à noite, ou quarta e sábado à noite. Uma semana inteira em Brasília exige renegociar a presença em Salvador.</p>
<a href="https://www.kayak.com.br/voos/Salvador-Luis-E-Magalhaes-SSA/Brasilia-BSB">KAYAK ida</a> · <a href="https://www.kayak.com.br/voos/Brasilia-BSB/Salvador-Luis-E-Magalhaes-SSA">KAYAK volta</a> · <a href="https://www.google.com/travel/flights?hl=pt-BR&gl=BR">Google Voos</a></section></main>
<script>
const prices=[2304,1322,1110,1064,2715,1421,2356,1071,1142,1041,848,1188,2267,1053,867,984,1087,1035,993,803,1151,1500,933,1053,1500,1053]
const times=['20:05 Gol','21:05 Gol','17:25 Gol','21:20 Gol','17:20 LATAM','20:40 LATAM','14:35 LATAM','21:00 Gol','17:45 Gol','17:15 LATAM','17:30 LATAM','21:00 Gol','21:10 LATAM']
const codes='01 01 01 01 27 65 87 67 67 65 67 95 AB 8B 8B AC 8B 8B 8B 8B 8B -- AB 8B -- 8B'.split(' ')
const data=<?=json_encode(json_decode($saved,true),JSON_HEX_TAG)?>||{inputs:[9000,16420,6,796.92,850.39,450,1400,1538,1672,2376,80,33,12],weeks:prices.map((p,i)=>[p,i<4?'B':codes[i]=='--'?'P':'A',...codes[i].split('').map(c=>times[parseInt(c,16)]||'')])}
const months=['Jan','Fev','Mar','Abr','Mai','Jun'],limits=[4,4,5,4,5,4]
data.counts??=[...limits]
data.solo??=false
data.annual??=0
const alt=[0,1897,1678,1594]
data.offers??=data.weeks.flatMap((w,i)=>i<4?[alt[i],w[0]]:[w[1]==='P'?0:w[0],0])
const quotes=data.weeks.flatMap((w,i)=>['A','B'].map((window,k)=>{
 const d=3+i*7+k*3
 const known=k===0&&i<4?['','23','45','45'][i]:k===Number(i<4)?codes[i]:''
 return {i,k,d,window,month:limits.findIndex((_,m)=>i<limits.slice(0,m+1).reduce((a,b)=>a+b,0)),times:known.split('').map(c=>times[parseInt(c,16)]||''),id:2*i+k}
}))
data.live??=[]
data.checked??=''
const providers=[
 ['Google Voos','https://www.google.com/travel/flights?hl=pt-BR&gl=BR'],
 ['KAYAK','https://www.kayak.com.br/voos/Salvador-Luis-E-Magalhaes-SSA/Brasilia-BSB'],
 ['Skyscanner','https://www.skyscanner.com.br/'],
 ['LATAM','https://www.latamairlines.com/br/pt/destinos/voos-de-salvador-para-brasilia'],
 ['GOL','https://www.voegol.com.br/br/voos-de-salvador-para-brasilia'],
 ['Azul','https://passagens.voeazul.com.br/pt/voos-de-salvador-para-bras%C3%ADlia']]
const leg=(day,origin,air,price,url)=>['2027-'+day,origin,air,'','',price,url,'Oferta publicada sem horário']
const published=[
 ...['03-31','04-02','04-03','04-07'].map(d=>leg(d,'SSA','LATAM',400.52,providers[3][1])),
 leg('02-27','SSA','LATAM',502.52,providers[3][1]),
 ...['03-30','03-31','04-01','04-02','04-03'].map(d=>leg(d,'BSB','LATAM',379.45,'https://www.latamairlines.com/br/pt/destinos/voos-de-brasilia-para-salvador')),
 ...['02-28','03-01'].map(d=>leg(d,'BSB','LATAM',457.45,'https://www.latamairlines.com/br/pt/destinos/voos-de-brasilia-para-salvador')),
 leg('01-17','SSA','Azul',1690.11,providers[5][1]),
 leg('03-16','BSB','Azul',664.74,'https://passagens.voeazul.com.br/pt/voos-de-bras%C3%ADlia-para-salvador')]
const iso=d=>new Date(Date.UTC(2027,0,d)).toISOString().slice(0,10)
const money=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const schedules=quotes.filter(q=>q.times.length===2&&q.times[0]).flatMap(q=>q.times.map((t,i)=>{
 const [departure,airline]=t.split(' ')
 const key=airline+departure
 const arrivals={'Gol20:05':'22:10','Gol21:05':'23:00','Gol17:25':'19:25','Gol21:20':'23:20','LATAM17:20':'19:20','LATAM20:40':'22:35','LATAM14:35':'16:35','Gol21:00':q.d<87?'23:00':'22:50','Gol17:45':'19:45','LATAM17:15':'19:20','LATAM17:30':'19:35','LATAM21:10':'23:00'}
 return [iso(q.d+i*3),i?'BSB':'SSA',airline,departure,arrivals[key],0,providers[0][1],'Preço da viagem completa '+money(q.i<4&&!q.k?alt[q.i]:prices[q.i])]
}))
let version='<?=hash('sha256',$saved)?>',tab=0,dirty=false
const names=['Receita SSA','Receita BSB','DAS (%)','INSS','IRRF','Contabilidade','Aluguel SSA','Carro SSA','Moto SSA','Kitnet BSB','Alimentação por dia','Uber por corrida','Dias sem viagens por mês']
const date=d=>new Date(Date.UTC(2027,0,d)).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'UTC'})
const mark=()=>{dirty=true;statusBox.textContent='Alterações pendentes'}
const statusBox=document.querySelector('#status'),view=document.querySelector('#view')
function input(value,change,text=false){
 const el=document.createElement('input');el.type=text?'text':'number';el.min=0;el.step='0.01';el.maxLength=80;el.value=value
 el.oninput=()=>{change(text?el.value:Math.max(0,+el.value));mark()}
 return el
}
names.forEach((name,i)=>{const label=document.createElement('label');label.textContent=name;label.append(input(data.inputs[i],v=>{data.inputs[i]=v;if(tab!==1)render()}));document.querySelector('#fields').append(label)})
const sum=a=>a.reduce((x,y)=>x+y,0)
const round=v=>Math.round(v*100)/100
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const link=q=>'<a target="_blank" rel="noopener" href="https://www.google.com/travel/flights?hl=pt-BR&gl=BR&q='+encodeURIComponent('Voos de SSA para BSB ida e volta '+date(q.d)+'/2027 a '+date(q.d+3)+'/2027')+'">Google Voos</a>'
const period=q=>date(q.d)+' a '+date(q.d+3)
const table=(head,body)=>'<div class="scroll"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'
const cells=items=>'<tr>'+items.map(t=>'<td>'+t+'</td>').join('')+'</tr>'
function matching(q,back){
 const min=back||q.k?'19:00':'14:00',max=back||q.k?'23:00':'19:00'
 return data.live.filter(r=>r[0]===iso(q.d+3*back)&&r[1]===(back?'BSB':'SSA')&&r[3]>=min&&r[3]<=max&&r[4]>r[3]&&r[5]>0).sort((a,b)=>a[5]-b[5])[0]
}
const pair=q=>[matching(q,0),matching(q,1)]
const offer=q=>{const p=pair(q);return p.every(Boolean)?round(p[0][5]+p[1][5]):data.offers[q.id]}
const timeFor=(q,i)=>{const p=pair(q);return p.every(Boolean)?p[i][3]+' '+p[i][2]:q.times[i]}
const provider=url=>providers.find(([name,u])=>new URL(url).hostname.endsWith(new URL(u).hostname.replace(/^www\./,'')))?.[0]||'Fonte'
function database(){
 view.innerHTML='<h2>Banco de voos · SSA e BSB</h2><p>Última consulta do Codex '+(data.checked?new Date(data.checked).toLocaleString('pt-BR'):'pendente')+'. Os dados iniciais são da pesquisa de 30/12/2026. O preço por trecho aparece somente quando publicado separadamente. Consulte a tarifa antes da compra.</p><p>'+providers.map(([n,u])=>'<a target="_blank" rel="noopener" href="'+u+'">'+n+'</a>').join(' · ')+'</p><div class="tools"><label>Origem<select id="route"><option value="">Ambas</option><option>SSA</option><option>BSB</option></select></label><label>Companhia<select id="air"><option value="">Todas</option><option>LATAM</option><option>GOL</option><option>Azul</option></select></label><label>Dados<select id="batch"><option>Todos</option><option>Última consulta</option></select></label></div><div id="records"></div>'
 const draw=()=>{
 const origin=view.querySelector('#route').value,air=view.querySelector('#air').value
 const rows=(view.querySelector('#batch').selectedIndex?data.live:[...data.live,...published,...schedules]).filter(r=>(!origin||r[1]===origin)&&(!air||r[2].toUpperCase()===air.toUpperCase())).sort((a,b)=>a[0].localeCompare(b[0])||a[3].localeCompare(b[3]))
 view.querySelector('#records').innerHTML='<p>'+rows.length+' registros</p>'+table(['Data','Trecho','Companhia','Saída','Chegada','Trecho R$','Fonte','Observação'],rows.map(r=>cells([r[0].slice(5).split('-').reverse().join('/'),r[1]+(r[1]==='SSA'?' → BSB':' → SSA'),r[2],r[3]||'—',r[4]||'—',r[5]?money(r[5]):'—','<a target="_blank" rel="noopener" href="'+esc(r[6]).replaceAll('"','&quot;')+'">'+provider(r[6])+'</a>',esc(r[7])])).join(''))
 }
 view.querySelectorAll('select').forEach(el=>el.onchange=draw);draw()
}
function plan(){
 return months.map((_,m)=>{
 const eligible=quotes.filter(q=>q.month===m&&offer(q)>0).sort((a,b)=>offer(a)-offer(b)||a.d-b.d)
 const unique=eligible.filter((q,k)=>eligible.findIndex(t=>t.i===q.i)===k)
 const pending=quotes.filter(q=>q.month===m&&q.k===0&&!unique.some(t=>t.i===q.i)).map(q=>({...q,reserve:true}))
 return unique.concat(pending).slice(0,data.counts[m]).sort((a,b)=>a.d-b.d)
 })
}
const cost=q=>q.reserve?data.weeks[q.i][0]:offer(q)
const range=(n,sel)=>Array.from({length:n+1},(_,i)=>'<option '+(i===sel?'selected':'')+'>'+i+'</option>').join('')
function schedule(){
 const trips=plan().flat()
 const missing=26-trips.length
 view.innerHTML='<h2>Viagens por mês</h2><div class="months">'+months.map((m,i)=>'<label>'+m+'<select>'+range(limits[i],data.counts[i])+'</select></label>').join('')+'</div><div id="schedule"></div>'
 view.querySelectorAll('select').forEach((el,i)=>el.onchange=()=>{data.counts[i]=+el.value;mark();schedule()})
 const area=view.querySelector('#schedule')
 area.innerHTML='<p>'+trips.length+' viagens · '+money(sum(trips.map(cost)))+' em passagens e reservas. A seleção prioriza o menor preço por semana de obra. A viagem pertence ao mês da segunda-feira da semana.</p>'+(missing?'<p class="warn">'+missing+' semanas sem viagem. A presença de três dias em cada obra exige ajustar a escala nessas semanas.</p>':'')+table(['Mês','Ida e volta','Obra BSB','Saída SSA','Saída BSB','Total','Consulta'],trips.map(q=>cells([months[q.month],period(q),q.k?'Qui–sáb':'Seg–qua',q.reserve?'Pendente':esc(timeFor(q,0)||'A definir'),q.reserve?'Pendente':esc(timeFor(q,1)||'A definir'),money(cost(q))+(q.reserve?' · Reserva':''),link(q)])).join(''))
}
function source(){
 view.innerHTML='<h2>Tarifas de ida e volta</h2><p>Google Voos · 30/12/2026 · Econômica, 1 adulto. Valores da pesquisa anterior, sujeitos a alteração. Ordenação pelo menor preço. Edite os valores e salve para atualizar a programação. Zero exclui a cotação. A janela A vai de domingo a quarta e a B de quarta a sábado.</p><div class="tools"><label>Mês de obra<select id="month"><option value="-1">Todos</option>'+months.map((m,i)=>'<option value="'+i+'">'+m+'</option>').join('')+'</select></label><label>Exibir<select id="filter"><option>Com preço</option><option>Todas as buscas</option></select></label></div><div id="list"></div>'
 const draw=()=>{
 const m=+view.querySelector('#month').value,all=view.querySelector('#filter').selectedIndex
 const rows=quotes.filter(q=>(m===-1||q.month===m)&&(all||offer(q))).sort((a,b)=>(offer(a)||Infinity)-(offer(b)||Infinity)||a.d-b.d)
 const box=view.querySelector('#list')
 box.innerHTML=table(['Datas','Janela','Ida SSA','Volta BSB','Preço R$','Fonte'],rows.map(q=>cells([period(q),q.window,esc(timeFor(q,0)||'—'),esc(timeFor(q,1)||'—'),'',link(q)])).join(''))
 rows.forEach((q,i)=>{const el=input(offer(q),v=>data.offers[q.id]=v);el.disabled=pair(q).every(Boolean);el.setAttribute('aria-label','Preço '+period(q));box.querySelectorAll('tbody tr')[i].cells[4].append(el)})
 }
 view.querySelectorAll('select').forEach(el=>el.onchange=draw);draw()
}
function taxes(gross){
 const pro=round(gross*.285),inss=round(pro*.11),base=pro-Math.max(inss,607.2)
 const [rate,deduction]=base<=2428.8?[0,0]:base<=2826.65?[.075,182.16]:base<=3751.05?[.15,394.16]:base<=4664.68?[.225,675.49]:[.275,908.73]
 const ir=pro<=5000?0:round(Math.max(0,base*rate-deduction-Math.max(0,978.62-.133145*pro)))
 const annual=data.annual||gross*12
 const [pct,discount]=annual<=180000?[.06,0]:annual<=360000?[.112,9360]:annual<=720000?[.135,17640]:annual<=1800000?[.16,35640]:annual<=3600000?[.21,125640]:[.33,648000]
 return [round(gross*(pct-discount/annual||0)),inss,ir,pro,annual]
}
function render(){
 if(tab===1)return schedule()
 if(tab===4)return database()
 if(tab===3)return source()
 const [ssa,bsb,das,inss,ir,account,rent,car,bike,kit,food,ride,days]=data.inputs
 const solo=tab===2&&data.solo,gross=solo?bsb:ssa+bsb
 const [tax,insurance,income,pro,annual]=solo?taxes(gross):[round(gross*das/100),inss,ir]
 const net=round(gross-tax-insurance-income-account),fixed=rent+car+bike
 const rows=plan().map(trips=>{
 const n=trips.length,flights=tab===2?0:sum(trips.map(cost))
 const meals=food*(tab===2?days:3*n),uber=tab===2?0:8*n*ride,expenses=fixed+kit+meals+uber+flights
 return [gross,tax,insurance,income,account,net,fixed,kit,meals,flights,uber,expenses,net-expenses]})
 const totals=rows[0].map((_,i)=>sum(rows.map(r=>r[i])))
 const labels=['Receita bruta','DAS','INSS','IRRF','Contabilidade','Líquido após impostos e contador','Fixos Salvador','Kitnet Brasília','Alimentação Brasília','Passagens e reservas','Uber','Custos SSA + BSB','Livre na PF']
 const bars=(items)=>items.map(([l,v])=>'<div class="bar">'+l+'<span><i style="width:'+100*v/Math.max(1,...items.map(x=>x[1]))+'%"></i></span><strong>'+money(v)+'</strong></div>').join('')
 const cards=[['Receita bruta',0],['Impostos e contador',-1],['Custos SSA + BSB',11],['Livre na PF',12]]
 view.innerHTML=(tab===2?'<div class="tools"><label>Contratos ativos<select id="contract"><option value="0">Salvador e Brasília</option><option value="1" '+(solo?'selected':'')+'>Apenas Brasília</option></select></label>'+(solo?'<label>RBT12 em R$ (0 = anualizado)<input type="number" min="0" max="4800000" id="annual" value="'+data.annual+'"></label>':'')+'</div><p>'+days+' dias de alimentação por mês. '+(solo?'Anexo III estimado · RBT12 '+money(annual)+' · Pró-labore '+money(pro)+' (28,5%) · IRRF pela tabela de 2026. Confirme o Fator R dos 12 meses anteriores.':'')+'</p>':'<h2>Jan–Jun 2027</h2>')+'<div class="metrics">'+cards.map(([l,i])=>'<article>'+l+'<strong>'+money(i<0?totals[0]-totals[5]:totals[i])+'</strong></article>').join('')+'</div><div class="grid"><article><h2>Despesas no semestre</h2>'+bars([6,7,8,9,10].filter(i=>tab!==2||i<9).map(i=>[labels[i],totals[i]]))+'</article><article><h2>Saldo mensal na PF</h2>'+bars(rows.map((r,i)=>[months[i],Math.max(0,r[12])]))+'</article></div>'+table(['Valores em R$',...months,'Semestre'],labels.map((l,i)=>tab===2&&[9,10].includes(i)?'':cells([l,...[...rows,totals].map(r=>money(r[i]))])).join(''))
 if(tab===2)view.querySelector('#contract').onchange=e=>{data.solo=e.target.value==='1';mark();render()}
 if(solo)view.querySelector('#annual').onchange=e=>{data.annual=Math.max(0,Math.min(4800000,+e.target.value));mark();render()}
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{document.querySelector('.active').classList.remove('active');b.classList.add('active');tab=i;render()})
document.querySelector('#save').onclick=async e=>{
 const btn=e.currentTarget;btn.disabled=true;const payload=JSON.stringify({data,version,csrf:<?=json_encode($csrf)?>})
 try{const res=await fetch(location.href,{method:'POST',headers:{'Content-Type':'application/json'},body:payload});if(!res.ok)throw Error(res.status);version=await res.json();dirty=JSON.stringify(data)!==JSON.stringify(JSON.parse(payload).data);statusBox.textContent=dirty?'Alterações pendentes':'Salvo'}catch(err){statusBox.textContent=err.message==='409'?'Outra sessão alterou os dados. Recarregue.':'Falha ao salvar. Verifique a sessão.'}finally{btn.disabled=false}}
const refresh=document.querySelector('#refresh')
refresh.onclick=async()=>{
 if(dirty){statusBox.textContent='Salve as alterações antes de atualizar.';return}
 refresh.disabled=true
 const ask=async path=>{
 const res=await fetch(location.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({flightAction:path,csrf:<?=json_encode($csrf)?>}),signal:AbortSignal.timeout(20000)})
 if(!res.ok)throw Error()
 return res.json()
 }
 try{
 statusBox.textContent='Codex consultando as fontes…'
 let job=await ask('atualizar')
 while(['waiting','running'].includes(job.status)){
 statusBox.textContent=job.status==='waiting'?'Aguardando o Codex neste computador…':'Codex consultando as fontes…'
 await new Promise(resolve=>setTimeout(resolve,3500))
 job=await ask('estado')
 }
 if(job.status!=='ready')throw Error(job.status)
 if(!job.rows.length){statusBox.textContent='Sem novas ofertas verificáveis. Valores anteriores mantidos.';return}
 if(dirty){statusBox.textContent='Salve suas alterações e consulte novamente.';return}
 data.live=job.rows;data.checked=job.at
 const count=quotes.filter(q=>pair(q).every(Boolean)).length
 mark();render()
 await document.querySelector('#save').onclick({currentTarget:document.querySelector('#save')})
 if(!dirty)statusBox.textContent=job.rows.length+' registros · '+count+' viagens com dois trechos atualizados'
 }catch(err){statusBox.textContent='Consulta indisponível. Confira o conector Codex no computador.'}
 finally{refresh.disabled=false}
}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
render()
</script></html>
