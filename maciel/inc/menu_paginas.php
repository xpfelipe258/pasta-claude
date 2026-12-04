<?php
// Menu lateral (ou barra superior) padrão para as páginas PHP fora de index.php (Dashboard geral, SESMT GERAL...).
// Os botões das áreas levam a index.php?aba=...; quem chama pode inserir o seu bloco (item atual / grupo próprio) nos pontos marcados.

function menu_pagina_botao($aba, $txt, array $ocultos)
{
    if (in_array($aba, $ocultos['abas'] ?? [], true)) {
        return '';
    }
    return '<button type="button" onclick="location.href=\'index.php?aba=' . h($aba) . '\'">' . h($txt) . '</button>';
}

function menu_pagina_grupo($id, $icone, $titulo, $botoes)
{
    return '<div class="sidebar-grupo"><div class="sidebar-titulo aberto" data-grupo="' . $id . '"><span class="sidebar-icone">' . $icone . '</span>' . h($titulo)
        . '<span class="seta-grupo">‹</span></div><div class="sidebar-itens aberto" id="grp-' . $id . '">' . $botoes . '</div></div>';
}

/**
 * Menu das páginas PHP fora de index.php, montado a partir do MESMO menu do sistema (inc/painel.html), para nunca divergir
 * (antes era uma cópia escrita à mão: ficou com "Metas" em Gestão e sem o SESMT GERAL). Os botões de aba levam a index.php?aba=...
 * $atual = 'dashboard' marca o botão do dashboard como aberto; outro HTML não vazio entra logo abaixo de "Tarefas".
 * $sesmt = HTML de um grupo SESMT GERAL próprio da página (substitui o do sistema).
 */
function menu_paginas_html(array $eu, array $ocultos, $atual = '', $sesmt = '')
{
    $painel = (string)@file_get_contents(__DIR__ . '/painel.html');
    $i = strpos($painel, '<nav class="sidebar-nav" id="abas">');
    $f = $i === false ? false : strpos($painel, '</nav>', $i);
    if ($i === false || $f === false) {
        return '';
    }
    $html = substr($painel, $i + strlen('<nav class="sidebar-nav" id="abas">'), $f - $i - strlen('<nav class="sidebar-nav" id="abas">'));
    // mesmas permissões de index.php: áreas sem acesso e abas ocultas pelo administrador
    $mods = modulos_usuario($eu);
    foreach (modulos_sistema() as $m) {
        if (!in_array($m, $mods, true)) {
            $html = preg_replace('~<div class="sidebar-grupo">\s*(<div class="sidebar-titulo aberto" data-grupo="' . preg_quote($m, '~') . '")~', '<div class="sidebar-grupo" hidden>$1', $html, 1);
        }
    }
    $abasOcultas = (array)($ocultos['abas'] ?? []);
    foreach ($abasOcultas as $aba) {
        $html = preg_replace('~<button data-aba="' . preg_quote($aba, '~') . '"[^>]*>.*?</button>~s', '', $html, 1);
    }
    if ($abasOcultas) {
        foreach (ui_catalogo() as $area) {
            if ($area[0] === 'tarefas') { continue; }
            $todas = true;
            foreach ($area[2] as $ab) { $todas = $todas && in_array($ab[0], $abasOcultas, true); }
            if ($todas) {
                $html = preg_replace('~<div class="sidebar-grupo">\s*(<div class="sidebar-titulo aberto" data-grupo="' . preg_quote($area[0], '~') . '")~', '<div class="sidebar-grupo" hidden>$1', $html, 1);
            }
        }
    }
    // botões de aba viram links para a tela principal
    $html = str_replace('<button data-aba="tarefas" class="ativa">', '<button data-aba="tarefas">', $html);
    $html = preg_replace_callback('~<button data-aba="([a-z0-9_-]+)"~i', function ($m) {
        return '<button type="button" data-aba="' . $m[1] . '" onclick="location.href=\'index.php?aba=' . $m[1] . '\'"';
    }, $html);
    // botão do dashboard com o nome certo (o do sistema é trocado pelo app.js, que não roda aqui)
    $rotDash = ($eu['perfil'] ?? '') === 'admin' ? 'Dashboard geral' : 'Meu dashboard';
    $html = preg_replace('~(<button type="button" id="menuDashboardGeral"[^>]*)>[^<]*</button>~', '$1' . ($atual === 'dashboard' ? ' class="ativa"' : '') . '>' . h($rotDash) . '</button>', $html, 1);
    if ($atual !== '' && $atual !== 'dashboard') {
        $html = preg_replace('~(<div class="sidebar-grupo sidebar-dashboard sidebar-tarefas">.*?</div>\s*</div>)~s', '$1<div class="sidebar-grupo sidebar-dashboard"><div class="sidebar-itens aberto">' . $atual . '</div></div>', $html, 1);
    }
    if ($sesmt !== '') {
        $html = preg_replace('~<div class="sidebar-grupo">\s*<div class="sidebar-titulo aberto" data-grupo="sesmt" id="sesmtTitulo">.*?</script>~s', $sesmt, $html, 1);
    }
    $voltar = '<div class="sidebar-grupo sidebar-dashboard"><div class="sidebar-itens aberto"><button type="button" id="obraVoltarTela" data-obra-voltar data-obra-id="' . (int)obra_atual_id() . '" disabled title="Voltar à tela anterior">← Voltar</button></div></div>';
    return $voltar . $html;
}

/** Cabeçalho igual ao da tela principal: faixa escura da obra + marca, nome do sistema e usuário. */
function cabecalho_sistema_html(array $eu, array $obra, $ativo = '')
{
    $logo = !empty($obra['logo']) ? '<img class="marca-logo" src="' . h($obra['logo']) . '" alt="Logo">' : '<span class="marca-sigla">' . h(strtoupper(mb_substr((string)$obra['nome'], 0, 3))) . '</span>';
    $admin = ($eu['perfil'] ?? '') === 'admin';
    $empresa = '';
    try { $empresa = (string)(usuario_identidade_empresa($eu)['empresa_nome'] ?? ''); } catch (Throwable $e) { $empresa = (string)($eu['empresa'] ?? ''); }
    $o = '<div class="obra-contexto"><a href="obras.php?lista=1&amp;todas=1">← Central de obras</a><span>' . h($obra['nome']) . '</span>'
        . (usuario_admin_da_obra($eu, (int)$obra['id']) ? '<a href="admin.php">Administrar obra</a>' : '')
        . '<button type="button" class="btn" id="obraAtualizarSistema" onclick="location.reload()" title="Carregar a versão mais recente">Atualizar</button></div>';
    $o .= '<header class="topo"><div class="marca">' . $logo . '<div><h1>GESTÃO DE OBRAS</h1>'
        . '<div class="usuario"><span>' . h($eu['nome']) . ' · ' . h($empresa !== '' ? $empresa : 'Sem empresa vinculada') . '</span>'
        . '<a href="dashboard_admin.php"' . ($ativo === 'dashboard' ? ' aria-current="page"' : '') . '>' . ($admin ? 'Dashboard geral' : 'Meu dashboard') . '</a>'
        . ($admin ? '<a href="admin.php">Administração</a>' : '') . '<a href="sair.php">Sair</a></div></div></div></header>';
    return $o;
}

/** Script do menu: lateral (abre/fecha o grupo) ou barra superior (uma lista de cada vez) — o mesmo comportamento do sistema. */
function menu_paginas_script()
{
    $script = <<<'JS'
<script>
document.getElementById('sidebarToggle').onclick=()=>document.getElementById('sidebar').classList.toggle('aberta');
(function(){
  const topo=()=>document.documentElement.dataset.menu==='topo'&&window.innerWidth>900;
  const fechar=()=>document.querySelectorAll('.top-aberto').forEach(x=>x.classList.remove('top-aberto'));
  document.querySelectorAll('.sidebar-titulo').forEach(t=>t.addEventListener('click',()=>{
    const g=document.getElementById('grp-'+t.dataset.grupo);
    if(topo()){const abrir=g&&!g.classList.contains('top-aberto');fechar();if(abrir){g.classList.add('top-aberto');t.classList.add('top-aberto');}return;}
    if(g){g.classList.toggle('aberto');t.classList.toggle('aberto');}
  }));
  document.addEventListener('click',ev=>{if(topo()&&!ev.target.closest('.sidebar-titulo, .sidebar-itens'))fechar();});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape')fechar();});
})();
</script>
JS;
    return $script . '<script src="navegacao.js?v=' . @filemtime(dirname(__DIR__) . '/navegacao.js') . '"></script>';
}
