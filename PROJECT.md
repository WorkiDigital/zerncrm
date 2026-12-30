# Zerncrm: projeto

CRM para vendas por conversa (WhatsApp e Direct do Instagram), com pipeline, contatos, dashboard e flows.

- **Visão geral e como rodar:** [`README.md`](README.md)
- **O que o sistema faz:** [`docs/funcionalidades.md`](docs/funcionalidades.md)
- **Arquitetura, banco e segurança:** [`docs/arquitetura.md`](docs/arquitetura.md)
- **Servidor MCP:** [`docs/mcp.md`](docs/mcp.md)

## Onde fica o visual da conversa

- Cores (`--wa-*`), papel de parede e rabicho dos balões: `src/app/globals.css`. O escopo `.crm-inbox` não redefine as cores `--wa-*`.
- Cabeçalho, lista e balões: `src/components/thread/`.
- Campo de mensagem: `src/components/composer/composer.tsx`.
