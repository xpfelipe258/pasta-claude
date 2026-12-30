<?php
declare(strict_types=1);
/*
 * Página institucional da MTEC Engenharia (raiz de mtecengenharia.net).
 * Para atualizar os dados de contato, altere só o quadro $MTEC abaixo:
 * campo vazio = não aparece na página.
 */
$MTEC = [
    'nome'         => 'MTEC Engenharia',
    'responsavel'  => 'Eng. Felipe Maciel',
    'cargo'        => 'Engenheiro Civil · Responsável técnico',
    'crea'         => '',                              // ex.: 'CREA-MG 000000/D'
    'cnpj'         => '',                              // ex.: '00.000.000/0001-00'
    'telefone'     => '',                              // ex.: '(31) 99999-9999'
    'whatsapp'     => '',                              // só números com DDI, ex.: '5531999999999'
    'email'        => 'gestao@mtecengenharia.net',
    'endereco'     => '',                              // ex.: 'Rua Exemplo, 100 — Bairro'
    'cidade'       => '',                              // ex.: 'Belo Horizonte — MG'
    'atendimento'  => '',                              // ex.: 'Atendimento a obras em todo o Brasil'
    'sistema'      => '/solucoes/obras/',
    'cadastro'     => '/solucoes/obras/cadastro.php',
];

function h(string $t): string { return htmlspecialchars($t, ENT_QUOTES, 'UTF-8'); }
$ano = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y');
$v = @filemtime(__DIR__ . '/site/estilo.css') ?: 1;
$tel = preg_replace('/\D+/', '', $MTEC['telefone']);
$wpp = preg_replace('/\D+/', '', $MTEC['whatsapp']);
$print = '/site/';   // imagens do sistema com nomes de empresas e valores embaçados (LGPD)
$ct = (string)($_GET['contato'] ?? '');
$ctMsg = mb_substr(strip_tags((string)($_GET['msg'] ?? '')), 0, 200);

$servicos = [
    ['ico' => 'viga', 'titulo' => 'Estruturas metálicas',
     'texto' => 'Projeto, detalhamento e acompanhamento de estruturas metálicas de todos os tipos: galpões, coberturas, joists, vigas, terças, fechamentos laterais, marquises, escadas e passarelas.',
     'itens' => ['Análise e compatibilização de projetos (IFC / Tekla)', 'Planejamento de montagem e içamento', 'Conferência de materiais, fixadores e remessas', 'Fiscalização de montagem, torque e pintura']],
    ['ico' => 'painel', 'titulo' => 'Painéis e outdoors',
     'texto' => 'Projeto estrutural de painéis publicitários, outdoors e estruturas de comunicação visual, com diagramas de montagem claros para a fabricação e a instalação.',
     'itens' => ['Projeto e dimensionamento de painéis', 'Diagramas de montagem e fabricação', 'Memoriais e documentação técnica', 'Acompanhamento da instalação']],
    ['ico' => 'gestao', 'titulo' => 'Gestão de obras',
     'texto' => 'Gestão completa da obra integrando suprimento, produção e planejamento num só fluxo, com decisões baseadas em dados e entregas com qualidade comprovada.',
     'itens' => ['Planejamento 5W2H, cronograma e curva S', 'Medição (BM) e controle financeiro', 'Qualidade: não conformidades e checklists', 'Segurança do trabalho (SESMT) e RDO diário']],
    ['ico' => 'sistema', 'titulo' => 'Soluções digitais',
     'texto' => 'Sistema próprio de gestão de obras (MTEC Obras): dashboards, indicadores (KPIs), modelo 3D/4D e relatórios prontos para o cliente, acessível pelo computador e pelo celular.',
     'itens' => ['Dashboards e indicadores em tempo real', 'Modelo 3D (IFC) com situação de cada peça', 'Apontamento de montagem pelo mapa', 'Relatórios em PDF e envio ao cliente']],
];

$diferenciais = [
    ['n' => 'Dados', 't' => 'Cada decisão apoiada em números: produção, consumo, medição e prazos medidos todos os dias.'],
    ['n' => 'Integração', 't' => 'Suprimento, produção e planejamento no mesmo sistema, sem planilhas soltas.'],
    ['n' => 'Evidência', 't' => 'Fotos, registros, RDO e relatórios que comprovam a qualidade de cada entrega.'],
    ['n' => 'Controle', 't' => 'Alertas de atraso, não conformidades e materiais antes que virem problema na obra.'],
];

$areas = ['Galpões industriais e logísticos', 'Coberturas e fechamentos metálicos', 'Edificações de apoio (portarias, refeitórios, vestiários)', 'Marquises, passarelas e escadas', 'Comunicação visual: painéis e outdoors', 'Empresas montadoras e construtoras'];

$icones = [
    'viga'    => '<path d="M3 7h18M3 17h18M6 7v10M18 7v10M6 7l12 10M18 7 6 17"/>',
    'painel'  => '<rect x="3" y="4" width="18" height="10" rx="1"/><path d="M8 14v6M16 14v6M5 20h14"/>',
    'gestao'  => '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    'sistema' => '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4M7 12l3-3 2 2 4-4"/>',
];
function ico(string $k, array $icones): string {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' . $icones[$k] . '</svg>';
}
?><!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= h($MTEC['nome']) ?> · Estruturas metálicas, gestão de obras e soluções</title>
<meta name="description" content="MTEC Engenharia: estruturas metálicas, projeto de painéis e outdoors, gestão de obras e sistema próprio de gestão com dashboards, KPIs e modelo 3D.">
<meta name="theme-color" content="#085294">
<meta property="og:title" content="<?= h($MTEC['nome']) ?>">
<meta property="og:description" content="Estruturas metálicas, gestão de obras e soluções digitais para obras controladas por dados.">
<meta property="og:image" content="/site/emblema.png">
<link rel="icon" href="/site/favicon.ico">
<link rel="apple-touch-icon" href="/site/icone-180.png">
<link rel="stylesheet" href="/site/estilo.css?v=<?= $v ?>">
</head>
<body>

<header class="topo" id="topo">
  <div class="cx topo-in">
    <a class="marca" href="#inicio" aria-label="<?= h($MTEC['nome']) ?> — início">
      <img src="/site/emblema.png" alt="" width="34" height="38">
      <span><b>MTEC</b> ENGENHARIA</span>
    </a>
    <button class="menu-bt" type="button" aria-label="Abrir menu" aria-expanded="false" aria-controls="nav">☰</button>
    <nav id="nav">
      <a href="#servicos">Serviços</a>
      <a href="#atuacao">Área de atuação</a>
      <a href="#sistema">Sistema</a>
      <a href="#sobre">Sobre</a>
      <a href="#contato">Contato</a>
      <a class="bt bt-login" href="<?= h($MTEC['sistema']) ?>">Entrar no sistema</a>
    </nav>
  </div>
</header>

<main>
<section class="hero" id="inicio">
  <div class="cx hero-in">
    <div>
      <p class="selo">Engenharia · Gestão · Soluções</p>
      <h1>Obras de estrutura metálica <span>controladas por dados</span></h1>
      <p class="lead">Projeto, montagem e gestão de estruturas metálicas, painéis e outdoors, com um sistema próprio que integra suprimento, produção e planejamento — do primeiro material na obra à última medição.</p>
      <div class="acoes">
        <a class="bt bt-pri" href="#contato">Fale com a MTEC</a>
        <a class="bt bt-sec" href="<?= h($MTEC['sistema']) ?>">Acessar o sistema de gestão →</a>
      </div>
    </div>
    <div class="hero-vis" aria-hidden="true">
      <img src="<?= h($print) ?>print-painel.jpg" alt="" loading="eager">
      <div class="hero-kpi k1"><b>100%</b><span>rastreável</span></div>
      <div class="hero-kpi k2"><b>KPIs</b><span>em tempo real</span></div>
    </div>
  </div>
</section>

<section class="sec" id="servicos">
  <div class="cx">
    <p class="sobre-tit">O que fazemos</p>
    <h2>Serviços</h2>
    <div class="grade4">
      <?php foreach ($servicos as $s): ?>
      <article class="card">
        <div class="card-ico"><?= ico($s['ico'], $icones) ?></div>
        <h3><?= h($s['titulo']) ?></h3>
        <p><?= h($s['texto']) ?></p>
        <ul><?php foreach ($s['itens'] as $i): ?><li><?= h($i) ?></li><?php endforeach; ?></ul>
      </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>

<section class="sec sec-azul" id="diferenciais">
  <div class="cx">
    <p class="sobre-tit">Como trabalhamos</p>
    <h2>Obra controlável do início ao fim</h2>
    <div class="grade4">
      <?php foreach ($diferenciais as $d): ?>
      <div class="dif"><b><?= h($d['n']) ?></b><p><?= h($d['t']) ?></p></div>
      <?php endforeach; ?>
    </div>
  </div>
</section>

<section class="sec" id="atuacao">
  <div class="cx duas">
    <div>
      <p class="sobre-tit">Onde atuamos</p>
      <h2>Área de atuação</h2>
      <p class="lead2">Atendemos construtoras, montadoras e clientes finais em obras industriais, logísticas e comerciais.<?= $MTEC['atendimento'] !== '' ? ' ' . h($MTEC['atendimento']) . '.' : '' ?></p>
    </div>
    <ul class="areas">
      <?php foreach ($areas as $a): ?><li><?= h($a) ?></li><?php endforeach; ?>
    </ul>
  </div>
</section>

<section class="sec sec-cinza" id="sistema">
  <div class="cx">
    <p class="sobre-tit">Soluções</p>
    <h2>MTEC Obras — o sistema de gestão da sua obra</h2>
    <p class="lead2">Produção, medição, suprimentos, qualidade, segurança e relatório diário num só lugar, com acesso por usuário e por empresa.</p>
    <div class="galeria">
      <figure><img src="<?= h($print) ?>print-mapa.jpg" alt="Mapa de montagem" loading="lazy"><figcaption>Mapa de montagem</figcaption></figure>
      <figure><img src="<?= h($print) ?>print-medicao.jpg" alt="Medição (BM)" loading="lazy"><figcaption>Medição (BM)</figcaption></figure>
      <figure><img src="<?= h($print) ?>print-qualidade.jpg" alt="Qualidade" loading="lazy"><figcaption>Qualidade e não conformidades</figcaption></figure>
      <figure><img src="<?= h($print) ?>print-rdo.jpg" alt="Relatório diário de obra" loading="lazy"><figcaption>Relatório diário (RDO)</figcaption></figure>
    </div>
    <div class="acoes centro">
      <a class="bt bt-pri" href="<?= h($MTEC['sistema']) ?>">Entrar no sistema</a>
      <a class="bt bt-sec2" href="<?= h($MTEC['cadastro']) ?>">Cadastrar minha empresa</a>
    </div>
  </div>
</section>

<section class="sec" id="sobre">
  <div class="cx duas">
    <div>
      <p class="sobre-tit">Quem somos</p>
      <h2>Sobre a MTEC</h2>
      <p class="lead2">A MTEC Engenharia une a experiência de campo em estruturas metálicas à gestão por indicadores. Cada obra é acompanhada com dados de produção, consumo de material, medição e qualidade, para que o cliente tenha previsibilidade e evidência de tudo o que foi entregue.</p>
    </div>
    <div class="resp">
      <div class="resp-av" aria-hidden="true">FM</div>
      <div>
        <b><?= h($MTEC['responsavel']) ?></b>
        <span><?= h($MTEC['cargo']) ?></span>
        <?php if ($MTEC['crea'] !== ''): ?><span><?= h($MTEC['crea']) ?></span><?php endif; ?>
      </div>
    </div>
  </div>
</section>

<section class="sec sec-azul" id="contato">
  <div class="cx duas contato">
    <div>
      <p class="sobre-tit">Contato</p>
      <h2>Vamos conversar sobre a sua obra</h2>
      <p class="lead2">Envie o projeto ou conte o que precisa. Respondemos com uma proposta de engenharia e gestão sob medida.</p>
      <dl class="dados">
        <div><dt>Responsável</dt><dd><?= h($MTEC['responsavel']) ?></dd></div>
        <?php if ($MTEC['telefone'] !== ''): ?><div><dt>Telefone</dt><dd><a href="tel:+55<?= h($tel) ?>"><?= h($MTEC['telefone']) ?></a></dd></div><?php endif; ?>
        <div><dt>E-mail</dt><dd><a href="mailto:<?= h($MTEC['email']) ?>"><?= h($MTEC['email']) ?></a></dd></div>
        <?php if ($MTEC['cnpj'] !== ''): ?><div><dt>CNPJ</dt><dd><?= h($MTEC['cnpj']) ?></dd></div><?php endif; ?>
        <?php if ($MTEC['endereco'] !== '' || $MTEC['cidade'] !== ''): ?><div><dt>Local</dt><dd><?= h(trim($MTEC['endereco'] . ($MTEC['endereco'] !== '' && $MTEC['cidade'] !== '' ? ' · ' : '') . $MTEC['cidade'])) ?></dd></div><?php endif; ?>
        <?php if ($MTEC['atendimento'] !== ''): ?><div><dt>Atendimento</dt><dd><?= h($MTEC['atendimento']) ?></dd></div><?php endif; ?>
      </dl>
      <?php if ($wpp !== ''): ?><div class="acoes"><a class="bt bt-wpp" href="https://wa.me/<?= h($wpp) ?>" target="_blank" rel="noopener">Conversar no WhatsApp</a></div><?php endif; ?>
    </div>
    <form class="form" id="formContato" method="post" action="/contato.php" novalidate>
      <h3>Envie uma mensagem</h3>
      <div class="form-aviso <?= $ct === 'ok' ? 'ok' : ($ct === 'erro' ? 'erro' : '') ?>" id="ctAviso" role="status" aria-live="polite"><?= $ct !== '' ? h($ctMsg) : '' ?></div>
      <div class="form-l2">
        <label>Nome *<input name="nome" required maxlength="100" autocomplete="name"><small data-erro="nome"></small></label>
        <label>Empresa<input name="empresa" maxlength="120" autocomplete="organization"></label>
      </div>
      <div class="form-l2">
        <label>E-mail *<input name="email" type="email" required maxlength="150" autocomplete="email"><small data-erro="email"></small></label>
        <label>Telefone / WhatsApp<input name="telefone" type="tel" maxlength="30" autocomplete="tel" placeholder="(00) 00000-0000"><small data-erro="telefone"></small></label>
      </div>
      <div class="form-l2">
        <label>Assunto
          <select name="servico">
            <option value="">Selecione…</option>
            <option>Estruturas metálicas</option><option>Painéis e outdoors</option><option>Gestão de obras</option>
            <option>Sistema de gestão (MTEC Obras)</option><option>Outro assunto</option>
          </select>
        </label>
        <label>Cidade da obra<input name="cidade" maxlength="100" placeholder="Cidade — UF"></label>
      </div>
      <label>Mensagem *<textarea name="mensagem" required maxlength="4000" rows="5" placeholder="Conte sobre a obra: tipo de estrutura, área, prazo, o que precisa…"></textarea><small data-erro="mensagem"></small></label>
      <label class="isca" aria-hidden="true">Não preencha<input name="site_web" tabindex="-1" autocomplete="off"></label>
      <input type="hidden" name="t" value="<?= time() ?>">
      <label class="aceite"><input type="checkbox" name="aceite" value="1" required> <span>Concordo que a MTEC use estes dados apenas para responder a este contato, conforme a LGPD (Lei 13.709/2018). Os dados não são compartilhados com terceiros e podem ser excluídos a pedido pelo e-mail <?= h($MTEC['email']) ?>.</span></label>
      <small data-erro="aceite" class="erro-aceite"></small>
      <button class="bt bt-pri" type="submit">Enviar mensagem</button>
    </form>
  </div>
</section>
</main>

<footer class="rodape">
  <div class="cx rodape-in">
    <div class="marca">
      <img src="/site/emblema.png" alt="" width="28" height="31">
      <span><b>MTEC</b> ENGENHARIA</span>
    </div>
    <p>© <?= $ano ?> <?= h($MTEC['nome']) ?><?= $MTEC['cnpj'] !== '' ? ' · CNPJ ' . h($MTEC['cnpj']) : '' ?><?= $MTEC['cidade'] !== '' ? ' · ' . h($MTEC['cidade']) : '' ?></p>
    <a href="<?= h($MTEC['sistema']) ?>">Área do cliente · Entrar no sistema</a>
  </div>
</footer>

<script>
(function () {
  var bt = document.querySelector('.menu-bt'), nav = document.getElementById('nav'), topo = document.getElementById('topo');
  bt.addEventListener('click', function () {
    var ab = nav.classList.toggle('aberto'); bt.setAttribute('aria-expanded', ab ? 'true' : 'false');
  });
  nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') { nav.classList.remove('aberto'); bt.setAttribute('aria-expanded', 'false'); } });
  function rolou() { topo.classList.toggle('rolado', window.scrollY > 10); }
  window.addEventListener('scroll', rolou, { passive: true }); rolou();
  var f = document.getElementById('formContato'), av = document.getElementById('ctAviso');
  if (f && window.fetch) f.addEventListener('submit', function (e) {
    e.preventDefault();
    f.querySelectorAll('[data-erro]').forEach(function (s) { s.textContent = ''; });
    f.querySelectorAll('.tem-erro').forEach(function (el) { el.classList.remove('tem-erro'); });
    var bt = f.querySelector('button[type=submit]'); bt.disabled = true; bt.textContent = 'Enviando…';
    av.className = 'form-aviso'; av.textContent = '';
    fetch(f.action, { method: 'POST', body: new FormData(f), headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        av.className = 'form-aviso ' + (j.ok ? 'ok' : 'erro'); av.textContent = j.mensagem || '';
        Object.keys(j.campos || {}).forEach(function (k) {
          var s = f.querySelector('[data-erro="' + k + '"]'); if (s) s.textContent = j.campos[k];
          var el = f.elements[k]; if (el && el.classList) el.classList.add('tem-erro');
        });
        if (j.ok) f.reset();
      })
      .catch(function () { av.className = 'form-aviso erro'; av.textContent = 'Não foi possível enviar agora. Tente de novo ou escreva para <?= h($MTEC['email']) ?>.'; })
      .then(function () { bt.disabled = false; bt.textContent = 'Enviar mensagem'; });
  });
})();
</script>
</body>
</html>
