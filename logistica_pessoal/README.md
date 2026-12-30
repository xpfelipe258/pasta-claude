# Logística pessoal (cópia do servidor)

Cópia salva a partir do servidor da Hostinger (`mtecengenharia.net`), em 30/12/2026. O sistema de obra não usa estes arquivos.

| Arquivo no repositório | Caminho no servidor |
|---|---|
| `gestao/logisticapessoal/index.php` | `public_html/gestao/logisticapessoal/index.php` |
| `solucoes/obras/logistica_pessoal.php` | `public_html/solucoes/obras/logistica_pessoal.php` |

- A página de `/gestao/logisticapessoal/` carrega `/solucoes/obras/logistica_pessoal.php` num `iframe`.
- Os dois arquivos dependem de `inc/nucleo.php` do sistema de obras (sessão, usuário e gravação em `global_ler`/`global_gravar`). Essa parte não está nesta pasta.
- O worker "Codex" que atualiza os voos roda no computador e não está nesta pasta.
- Acesso restrito ao usuário `xpfelipe` com perfil admin.
