#!/usr/bin/env bash
# Registra os commits do repositório num bloco de notas (.txt) na Hostinger:
# código do commit, data e hora (Brasília) e mensagem. Só acrescenta o que ainda
# não está no arquivo (confere pelo código), então pode rodar quantas vezes quiser.
#
# Arquivo no servidor: solucoes/obras/dados_obras/registro_commits.txt
#   - fica em dados_obras/, pasta fechada pelo .htaccess (não abre pelo navegador)
#   - não entra na sincronização Hostinger -> GitHub (dados_obras/ é excluída)
#
# SEM GET (pedido do usuário em 2026-12-02): o arquivo do servidor NÃO é baixado.
# O script trabalha sobre uma cópia local (ATUAL) e só envia (POST + PATCH).
# Antes de rodar, confira pela listagem de arquivos da Hostinger (MCP
# hosting_files_list-website-and-directories) que o tamanho do arquivo no servidor
# é igual ao da cópia local e passe esse tamanho em TAM_SERVIDOR; se for diferente,
# outra sessão acrescentou linhas: leia as linhas novas pelo MCP
# (hosting_files_website-content, from_line = linhas da cópia) e acrescente na cópia.
#
# Uso: BASE=... AUTH=... REST=... ATUAL=<cópia local> TAM_SERVIDOR=<bytes> \
#        ferramentas/registrar_commits_hostinger.sh [rev]
#   BASE = url devolvida por hosting_files_generate-upload-url, sem "/api/tus/public_html"
#   AUTH = auth_key    REST = rest_auth_key
#   rev  = ponto de partida (padrão: HEAD)
set -euo pipefail

: "${BASE:?defina BASE}" "${AUTH:?defina AUTH}" "${REST:?defina REST}"
: "${ATUAL:?defina ATUAL (cópia local do registro)}" "${TAM_SERVIDOR:?defina TAM_SERVIDOR (tamanho lido na listagem)}"
REV="${1:-HEAD}"
ALVO="solucoes/obras/dados_obras/registro_commits.txt"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cabecalho() {
  printf 'REGISTRO DE COMMITS - Gestao de Obras (xpfelipe258/pasta-claude)\r\n'
  printf 'Formato: data hora (Brasilia) | codigo do commit | mensagem\r\n'
  printf -- '------------------------------------------------------------\r\n'
}

# 1) usa a cópia local (sem baixar do servidor); recusa se o servidor mudou
if [ -f "$ATUAL" ]; then cp "$ATUAL" "$TMP/atual.txt"; else cabecalho > "$TMP/atual.txt"; fi
tl=$(stat -c%s "$TMP/atual.txt")
if [ "$TAM_SERVIDOR" != 0 ] && [ "$TAM_SERVIDOR" != "$tl" ]; then
  echo "O registro no servidor ($TAM_SERVIDOR bytes) difere da cópia local ($tl bytes): atualize a cópia antes."; exit 1
fi

# 2) acrescenta os commits que faltam, do mais antigo para o mais novo
#    (commit mais antigo que a 1ª linha do registro não entra: o histórico completo
#     do git tem commits de antes do registro começar)
inicio=$(grep -m1 -oE '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:]{8}' "$TMP/atual.txt" || true)
novos=0
#    O commit já registrado é reconhecido pelo código curto (linhas deste script)
#    ou pelo código completo de 40 caracteres (linhas dos publicadores seletivos).
while IFS=$'\t' read -r hash completo ts msg; do
  grep -q -F -e "| $hash |" -e "| $completo |" "$TMP/atual.txt" && continue
  quando=$(TZ=America/Sao_Paulo date -d "@$ts" '+%Y-%m-%d %H:%M:%S')
  [ -n "$inicio" ] && [[ "$quando" < "$inicio" ]] && continue
  printf '%s | %s | %s\r\n' "$quando" "$hash" "$msg" >> "$TMP/atual.txt"
  novos=$((novos + 1))
done < <(git log --reverse --format='%h%x09%H%x09%ct%x09%s' "$REV")

if [ "$novos" -eq 0 ]; then echo "Registro já está em dia (nenhum commit novo)."; exit 0; fi

# 3) envia (TUS: POST cria, PATCH grava, substituindo o arquivo) e confere pelo Upload-Offset
tam=$(stat -c%s "$TMP/atual.txt")
c1=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/tus/public_html/$ALVO?override=true" \
  -H "X-Auth: $AUTH" -H "X-Auth-Rest: $REST" -H "Tus-Resumable: 1.0.0" \
  -H "Upload-Length: $tam" -H "Upload-Offset: 0")
r=$(curl -s -D - -o /dev/null -X PATCH "$BASE/api/tus/public_html/$ALVO?override=true" \
  -H "X-Auth: $AUTH" -H "X-Auth-Rest: $REST" -H "Tus-Resumable: 1.0.0" \
  -H "Content-Type: application/offset+octet-stream" -H "Upload-Offset: 0" \
  --data-binary "@$TMP/atual.txt")
c2=$(printf '%s' "$r" | grep -E '^HTTP/' | tail -1 | awk '{print $2}')
off=$(printf '%s' "$r" | tr -d '\r' | grep -i '^upload-offset:' | tail -1 | awk '{print $2}')
[ "$c1" = 201 ] && [ "$c2" = 204 ] && [ "$off" = "$tam" ] || { echo "Falha no envio (POST=$c1 PATCH=$c2 offset=$off de $tam)"; exit 1; }
cp "$TMP/atual.txt" "$ATUAL"
echo "Registro atualizado: $novos commit(s) acrescentado(s) em $ALVO ($tam bytes; cópia local em $ATUAL)"
