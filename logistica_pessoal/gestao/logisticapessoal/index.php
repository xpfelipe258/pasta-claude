<?php
header('Cache-Control: private, no-store');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: frame-ancestors 'self'");
$page='https://mtecengenharia.net/gestao/logisticapessoal/';
if(dirname($_SERVER['SCRIPT_NAME'])==='/gestao/logisticapessoal'){
 echo '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTEC | Logística pessoal</title><body style="margin:0"><iframe title="Logística pessoal" style="display:block;border:0;width:100%;height:100dvh" src="/solucoes/obras/logistica_pessoal.php"></iframe></body></html>';
 exit;
}
if($_SERVER['REQUEST_METHOD']!=='POST' && (($_SERVER['HTTP_REFERER']??'')!==$page||($_SERVER['HTTP_SEC_FETCH_DEST']??'')!=='iframe')){
 http_response_code(403);exit('Acesso restrito.');
}
require __DIR__.'/inc/nucleo.php';
$u=usuario_atual();
if(!$u){echo '<a target="_top" href="/solucoes/obras/login.php">Entre no MTEC e reabra o endereço da Logística Pessoal.</a>';exit;}
if(($u['login']??'')!=='xpfelipe'||$u['perfil']!=='admin'||$u['id']<=0){http_response_code(403);exit('Acesso restrito.');}
$key='logistica_pessoal_2027_'.(int)$u['id'];
$csrf=token_csrf();
$saved=global_ler($key,'');
if($_SERVER['REQUEST_METHOD']==='POST'){
 header('Content-Type: application/json');
 $body=json_decode(file_get_contents('php://input',false,null,0,32000),true);
 if(!hash_equals($csrf,$body['csrf']??'')){http_response_code(403);exit;}
 if(($body['version']??'')!==hash('sha256',$saved)){http_response_code(409);exit;}
 $data=$body['data']??null;
 if(!is_array($data)||count($data)!==2||count($data['inputs']??[])!==13||count($data['weeks']??[])!==26){http_response_code(400);exit;}
 foreach($data['inputs'] as $v)if(!is_numeric($v)||$v<0||$v>1000000){http_response_code(400);exit;}
 foreach($data['weeks'] as $week){
  if(!is_array($week)||count($week)!==4||!is_numeric($week[0])||$week[0]<0||$week[0]>100000||!in_array($week[1],['A','B','P'],true)){http_response_code(400);exit;}
  foreach([$week[2],$week[3]] as $time)if(!is_string($time)||strlen($time)>80){http_response_code(400);exit;}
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
</style>
<main><header><b>MTEC</b><h1>Logística pessoal · Jan–Jun 2027</h1><span id="status" role="status"></span><button id="save">Salvar alterações</button></header>
<nav><button class="active">Caixa com viagens</button><button>Agenda semanal</button><button>Brasília sem viagens</button></nav>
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
let version='<?=hash('sha256',$saved)?>',tab=0,dirty=false
const names=['Receita SSA','Receita BSB','DAS (%)','INSS','IRRF','Contabilidade','Aluguel SSA','Carro SSA','Moto SSA','Kitnet BSB','Alimentação por dia','Uber por corrida','Dias sem viagens por mês']
const money=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const date=d=>new Date(Date.UTC(2027,0,d)).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'UTC'})
const mark=()=>{dirty=true;statusBox.textContent='Alterações pendentes'}
const statusBox=document.querySelector('#status'),view=document.querySelector('#view')
function input(value,change,text=false){
 const el=document.createElement('input');el.type=text?'text':'number';el.min=0;el.step='0.01';el.maxLength=80;el.value=value
 el.oninput=()=>{change(text?el.value:Math.max(0,+el.value));mark()}
 return el
}
names.forEach((name,i)=>{const label=document.createElement('label');label.textContent=name;label.append(input(data.inputs[i],v=>{data.inputs[i]=v;if(tab!==1)render()}));document.querySelector('#fields').append(label)})
function render(){
 if(tab===1){
 view.innerHTML='<p>A · Domingo a quarta, BSB seg–qua. B · Quarta a sábado, BSB qui–sáb. Reserva · valor provisório. Horários locais de partida.</p><table><thead><tr><th>Semana</th><th>Janela</th><th>Ida e volta R$</th><th>Saída SSA</th><th>Saída BSB</th></tr></thead><tbody></tbody></table>'
 data.weeks.forEach((w,i)=>{
 const tr=view.querySelector('tbody').insertRow(),sel=document.createElement('select')
 for(const k of ['A','B','P'])sel.add(new Option(k==='P'?'Reserva':k,k))
 sel.value=w[1]
 const dates=()=>{const d=3+7*i+(w[1]==='B'?3:0);tr.cells[0].textContent=date(d)+' a '+date(d+3)}
 sel.onchange=()=>{w[1]=sel.value;dates();mark()}
 tr.insertCell();dates();tr.insertCell().append(sel)
 for(const j of [0,2,3])tr.insertCell().append(input(w[j],v=>w[j]=v,j!==0))
 });return}
 const [ssa,bsb,das,inss,ir,account,rent,car,bike,kit,food,ride,days]=data.inputs
 const gross=ssa+bsb,tax=Math.round(gross*das)/100,net=gross-tax-inss-ir-account,fixed=rent+car+bike
 let start=0
 const rows=[4,4,5,4,5,4].map(n=>{
 const flights=tab===2?0:data.weeks.slice(start,start+n).reduce((s,w)=>s+w[0],0);start+=n
 const meals=food*(tab===2?days:3*n),uber=tab===2?0:8*n*ride,expenses=fixed+kit+meals+uber+flights
 return [gross,tax,inss,ir,account,net,fixed,kit,meals,flights,uber,expenses,net-expenses]})
 const totals=rows[0].map((_,i)=>rows.reduce((s,r)=>s+r[i],0))
 const labels=['Receita bruta','DAS','INSS','IRRF','Contabilidade','Líquido após impostos e contador','Fixos Salvador','Kitnet Brasília','Alimentação Brasília','Passagens e reservas','Uber','Custos SSA + BSB','Livre na PF']
 view.innerHTML='<h2>Saldo no semestre '+money(totals[12])+'</h2><p>'+ (tab===2?'Simulação com '+days+' dias de alimentação por mês e os dois contratos ativos.':'Viagens por semana de obra. Reservas pendentes incluídas no orçamento.')+'</p><table><thead><tr><th>Valores em R$</th><th>Jan</th><th>Fev</th><th>Mar</th><th>Abr</th><th>Mai</th><th>Jun</th><th>Semestre</th></tr></thead><tbody>'+labels.map((l,i)=>tab===2&&[9,10].includes(i)?'':'<tr><td>'+l+'</td>'+[...rows,totals].map(r=>'<td>'+money(r[i])+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{document.querySelector('.active').classList.remove('active');b.classList.add('active');tab=i;render()})
document.querySelector('#save').onclick=async e=>{
 const btn=e.currentTarget;btn.disabled=true;const payload=JSON.stringify({data,version,csrf:<?=json_encode($csrf)?>})
 try{const res=await fetch(location.href,{method:'POST',headers:{'Content-Type':'application/json'},body:payload});if(!res.ok)throw Error(res.status);version=await res.json();dirty=JSON.stringify(data)!==JSON.stringify(JSON.parse(payload).data);statusBox.textContent=dirty?'Alterações pendentes':'Salvo'}catch(err){statusBox.textContent=err.message==='409'?'Outra sessão alterou os dados. Recarregue.':'Falha ao salvar. Verifique a sessão.'}finally{btn.disabled=false}}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
render()
</script></html>
