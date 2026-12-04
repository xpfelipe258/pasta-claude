<?php
// Conexão de cada usuário do sistema com o Redmine pela chave da API pessoal
// (Redmine › Minha conta › Chave de acesso à API). A tarefa sai em nome da pessoa no Redmine.
// A chave fica CRIPTOGRAFADA (AES-256-GCM) em config_global.redmine_conta_{id do usuário};
// a chave de criptografia é derivada do inc/config.php (fora do Git) e nunca vai para a tela.
// Sem conexão própria, continua valendo a conta do sistema do arquivo privado rdo_redmine.private.ini
// (RDO_REDMINE_API_KEY + RDO_REDMINE_USUARIO_LOGIN/ID, ex.: obrag200).

const RMC_BASE = 'https://redmine.rotula.com.br';

function rmc_base()
{
    $teste = getenv('GESTAO_REDMINE_BASE_TESTE');   // só nos testes locais (servidor Redmine falso)
    return $teste ? rtrim($teste, '/') : RMC_BASE;
}

/** Conta do sistema do arquivo privado (fora da pasta pública) ou das variáveis de ambiente. */
function rmc_ini()
{
    static $c = null;
    if ($c !== null) return $c;
    $publica = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
    $arquivo = $publica ? dirname($publica) . '/rdo_redmine.private.ini' : '';
    $ini = $arquivo !== '' && is_readable($arquivo) ? (@parse_ini_file($arquivo, false, INI_SCANNER_RAW) ?: []) : [];
    $op = static function ($nome) use ($ini) { return trim((string)($ini[$nome] ?? getenv($nome))); };
    return $c = ['chave' => $op('RDO_REDMINE_API_KEY'), 'usuario_id' => (int)$op('RDO_REDMINE_USUARIO_ID'),
        'login' => $op('RDO_REDMINE_USUARIO_LOGIN'), 'obra_id' => (int)$op('RDO_REDMINE_OBRA_ID')];
}

function rmc_chave_valida($chave)
{
    return is_string($chave) && preg_match('/^[a-zA-Z0-9]{8,80}$/D', $chave);
}

function rmc_segredo()
{
    $c = config() ?: [];
    $base = implode('|', [(string)($c['senha'] ?? ''), (string)($c['banco'] ?? ''), (string)($c['usuario'] ?? ''), (string)($c['sqlite_arquivo'] ?? '')]);
    return hash('sha256', 'gestao-redmine-conta|' . $base, true);
}

function rmc_cifrar($texto)
{
    if (!function_exists('openssl_encrypt')) throw new RuntimeException('O servidor não tem criptografia disponível para guardar a chave.', 503);
    $iv = random_bytes(12); $tag = '';
    $c = openssl_encrypt($texto, 'aes-256-gcm', rmc_segredo(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($c === false) throw new RuntimeException('Não foi possível proteger a chave.', 500);
    return 'v1:' . base64_encode($iv . $tag . $c);
}

function rmc_decifrar($valor)
{
    if (!is_string($valor) || strncmp($valor, 'v1:', 3) !== 0 || !function_exists('openssl_decrypt')) return '';
    $b = base64_decode(substr($valor, 3), true);
    if ($b === false || strlen($b) < 29) return '';
    $t = openssl_decrypt(substr($b, 28), 'aes-256-gcm', rmc_segredo(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
    return is_string($t) ? $t : '';
}

/** Conexão própria gravada (sem a chave em claro, a não ser com $comChave). */
function rmc_ler($uid, $comChave = false)
{
    $j = json_decode((string)global_ler('redmine_conta_' . (int)$uid, ''), true);
    if (!is_array($j) || empty($j['chave'])) return null;
    $r = ['redmine_id' => (int)($j['redmine_id'] ?? 0), 'redmine_login' => (string)($j['redmine_login'] ?? ''), 'redmine_nome' => (string)($j['redmine_nome'] ?? ''),
        'conectado_em' => (string)($j['conectado_em'] ?? ''), 'final' => (string)($j['final'] ?? '')];
    if ($comChave) {
        $r['chave'] = rmc_decifrar($j['chave']);
        if (!rmc_chave_valida($r['chave'])) return null;   // config.php mudou: a pessoa precisa conectar de novo
    }
    return $r;
}

/** Usuário é a conta do sistema do arquivo privado (ex.: obrag200)? */
function rmc_conta_sistema(array $u)
{
    $c = rmc_ini();
    if (!rmc_chave_valida($c['chave'])) return false;
    return $c['usuario_id'] > 0 ? $c['usuario_id'] === (int)($u['id'] ?? 0)
        : ($c['login'] !== '' && strcasecmp($c['login'], (string)($u['login'] ?? '')) === 0);
}

/**
 * Credencial que o usuário usa no Redmine: a conexão própria (origem "usuario") ou, sem ela,
 * a conta do sistema do arquivo privado (origem "sistema", com a obra liberada em obra_id). Null = não conectado.
 */
function rmc_credencial(array $u)
{
    if (!function_exists('curl_init') || empty($u['id'])) return null;
    $p = rmc_ler((int)$u['id'], true);
    if ($p) return ['chave' => $p['chave'], 'origem' => 'usuario', 'obra_id' => 0];
    if (rmc_conta_sistema($u)) { $c = rmc_ini(); return ['chave' => $c['chave'], 'origem' => 'sistema', 'obra_id' => $c['obra_id']]; }
    return null;
}

/**
 * Credencial para os envios de Suprimentos (solicitações) e dos relatórios: a conexão própria do usuário ou, sem ela,
 * a conta do sistema do arquivo privado para qualquer usuário com edição (não leitura), só na obra liberada para ela
 * (RDO_REDMINE_OBRA_ID, ou a obra principal dela). A tarefa sai pela conta do sistema e registra no texto quem enviou.
 */
function rmc_credencial_envio(array $u, $obraId)
{
    $c = rmc_credencial($u);
    if ($c && $c['origem'] === 'usuario') return $c;
    if (($u['perfil'] ?? '') === 'leitura') return null;
    $ini = rmc_ini();
    if (!function_exists('curl_init') || !rmc_chave_valida($ini['chave'])) return null;
    $obraId = (int)$obraId;
    $liberada = (int)$ini['obra_id'];
    if ($liberada > 0 && $obraId !== $liberada) {
        $origem = $obraId > 0 ? (int)(q_global('SELECT origem_obra_id FROM obras WHERE id = ?', [$obraId])->fetchColumn() ?: 0) : 0;
        if ($origem !== $liberada) return null;
    }
    return ['chave' => $ini['chave'], 'origem' => 'sistema', 'obra_id' => $liberada > 0 ? $liberada : $obraId];
}

function rmc_usuario_atual_redmine($chave)
{
    $curl = curl_init(rmc_base() . '/users/current.json');
    curl_setopt_array($curl, [CURLOPT_HTTPHEADER => ['X-Redmine-API-Key: ' . $chave, 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15]);
    $resp = curl_exec($curl); $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE); curl_close($curl);
    if ($status === 401 || $status === 403) throw new InvalidArgumentException('O Redmine recusou esta chave. Copie de novo em Redmine › Minha conta › Chave de acesso à API.');
    $d = json_decode((string)$resp, true);
    if ($status < 200 || $status >= 300 || empty($d['user']['id'])) throw new RuntimeException('Não foi possível falar com o Redmine agora. Tente de novo em instantes.', 502);
    $x = $d['user'];
    return ['id' => (int)$x['id'], 'login' => (string)($x['login'] ?? ''), 'nome' => trim(($x['firstname'] ?? '') . ' ' . ($x['lastname'] ?? '')) ?: (string)($x['login'] ?? '')];
}

/** Estado para a tela de Configurações (nunca devolve a chave). */
function rmc_estado(array $u)
{
    $p = rmc_ler((int)$u['id']);
    return ['servidor' => RMC_BASE, 'proprio' => $p, 'sistema' => rmc_conta_sistema($u), 'disponivel' => function_exists('curl_init') && function_exists('openssl_encrypt')];
}

function rmc_conectar(array $u, $chave)
{
    $chave = trim((string)$chave);
    if (!rmc_chave_valida($chave)) throw new InvalidArgumentException('Cole a chave de acesso à API do Redmine (só letras e números).');
    if (!function_exists('curl_init')) throw new RuntimeException('O servidor não consegue falar com o Redmine.', 503);
    $r = rmc_usuario_atual_redmine($chave);
    $agora = (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d H:i:s');
    global_gravar('redmine_conta_' . (int)$u['id'], json_encode(['chave' => rmc_cifrar($chave), 'final' => substr($chave, -4),
        'redmine_id' => $r['id'], 'redmine_login' => $r['login'], 'redmine_nome' => $r['nome'], 'conectado_em' => $agora], JSON_UNESCAPED_UNICODE));
    if (function_exists('registrar_global')) registrar_global('redmine_conectado', ['usuario' => (string)($u['login'] ?? ''), 'redmine' => $r['login']]);
    return rmc_estado($u);
}

function rmc_desconectar(array $u)
{
    q_global('DELETE FROM config_global WHERE chave = ?', ['redmine_conta_' . (int)$u['id']]);
    if (function_exists('registrar_global')) registrar_global('redmine_desconectado', ['usuario' => (string)($u['login'] ?? '')]);
    return rmc_estado($u);
}
