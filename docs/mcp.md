# Zerncrm: servidor MCP (conectar o CRM ao Claude e a outros assistentes)

Atualizado em 21/12/2026. Primeira versão, **só de leitura**.

O Zerncrm tem um servidor [MCP](https://modelcontextprotocol.io) embutido. Com ele, um assistente como o Claude consulta o CRM em nome de uma pessoa da equipe: busca leads, olha o pipeline, as metas e os resultados. A pessoa cola um endereço, entra com a conta do CRM e aprova. Não há chave para copiar nem nada para instalar.

## Endereço

```
https://SEU-DOMINIO/api/mcp
```

Transporte: Streamable HTTP. Login: OAuth 2.1, com o Supabase Auth do projeto como servidor de autorização.

## O que o assistente consegue fazer

| Ferramenta | O que devolve |
|---|---|
| `visao_geral` | Quem é a pessoa logada, os pipelines, as etapas e quantos leads há em cada uma |
| `buscar_leads` | Leads por texto (nome, telefone, @usuário, campanha, etiqueta, resposta do formulário) e por filtros (pipeline, etapa, situação, responsável, etiqueta, canal) |
| `ver_lead` | Um lead em detalhe: etapa, responsável, valor, datas, origem do anúncio, respostas do formulário, etiquetas, últimas notas e histórico |
| `leads_que_precisam_de_atencao` | O Radar: esperando resposta, esfriando, críticos e com ação atrasada |
| `metas_do_mes` | Metas do mês com realizado, percentual, projeção e quanto precisa por dia |
| `resultados_do_periodo` | Números do Dashboard para um período: leads, ganhos, conversão, funil, primeira resposta, campanhas, responsáveis e motivos de perda |

Todas são marcadas como só leitura. **Nenhuma envia mensagem, move lead ou altera dado.** O código das ferramentas não importa o cliente da Zernio nem grava no banco, e um teste falha se isso mudar.

## Permissões

O assistente enxerga exatamente o que a pessoa enxerga no CRM, nem mais nem menos:

- Cada consulta vai ao banco **com o token da própria pessoa**, então valem as regras de acesso por linha (RLS): quem vê só os próprios leads só recebe os dela, e quem não vê um canal não recebe os leads dele.
- Quem não tem acesso ao Dashboard não recebe valores em R$, e as ferramentas de metas e de resultados recusam.
- Quem não foi aprovado na equipe não usa nenhuma ferramenta.
- O servidor não usa a chave de serviço do Supabase.

## Como o login funciona

1. O cliente chama `/api/mcp` sem token e recebe `401` com o endereço da descoberta (`/.well-known/oauth-protected-resource/api/mcp`).
2. A descoberta aponta o Supabase Auth do projeto como emissor dos tokens.
3. O cliente abre o login. A pessoa entra no Zerncrm (se já não estiver logada) e cai em `/oauth/consent`, que mostra qual aplicativo está pedindo acesso, para onde ela volta depois e o que o aplicativo poderá fazer. A tela exige login **e** aprovação na equipe.
4. Ao permitir, o cliente recebe um token e passa a mandá-lo em `Authorization: Bearer ...`.
5. A rota confere o token (assinatura pelas chaves públicas do projeto, validade, emissor e papel `authenticated`) antes de qualquer ferramenta.

`/api/mcp` e a descoberta ficam fora do login por cookie do middleware, porque quem chama não é o navegador. A tela de consentimento não: ela passa pelo middleware como qualquer página.

## Ligar no Supabase (uma vez)

No painel do projeto, em **Authentication**:

1. **OAuth Server:** ligue o servidor OAuth 2.1.
2. **Authorization Path:** `/oauth/consent`.
3. **Dynamic client registration:** ligue, para o cliente se registrar sozinho.
4. **URL Configuration:** o **Site URL** precisa ser o endereço público do app (é nele que a tela de consentimento abre).
5. **Chaves de assinatura:** o projeto precisa assinar os tokens com chave assimétrica (ES256 ou RS256).

O recurso está em beta no Supabase e vale em todos os planos. Enquanto ele estiver desligado, a rota existe mas ninguém consegue entrar: toda chamada responde `401`.

## Conectar no Claude

Na página de conectores: **Add → Custom → Web**, dê um nome (por exemplo "Zerncrm") e cole o endereço `https://SEU-DOMINIO/api/mcp`. No plano gratuito do Claude cabe um conector personalizado.

## Cuidados

- **Registro aberto de clientes:** com o registro dinâmico ligado, qualquer aplicativo pode pedir acesso. A proteção é a tela de consentimento: só permita se foi você quem pediu a conexão, e confira o aplicativo e o endereço de volta.
- **Dados pessoais:** as respostas trazem nome, telefone e notas dos leads. Elas vão para o assistente que a pessoa conectou.
- **Revogar:** revogar a pessoa em Equipe corta o acesso dela também por aqui (as ferramentas conferem a aprovação a cada chamada).
- A busca olha no máximo os 5.000 leads mais recentes.

## Código e testes

- `src/app/api/mcp/route.ts`: a rota.
- `src/lib/mcp/server.ts`: registro das ferramentas e validação dos argumentos.
- `src/lib/mcp/tools.ts`: as consultas.
- `src/lib/server/mcp-auth.ts`: verificação do token.
- `src/app/.well-known/oauth-protected-resource/`: descoberta OAuth.
- `src/app/oauth/consent/page.tsx`: tela de consentimento.
- Testes: `mcp-tools.test.ts` (consultas e permissões), `mcp-route.test.ts` (a rota de verdade, com login e protocolo) e os casos de MCP em `middleware.test.ts` e `api-guards.test.ts`.

## O que ainda não foi provado

A rota, o protocolo e a tela foram testados localmente com dados fictícios. **O login de ponta a ponta com o Supabase e a conexão a partir do Claude só se provam depois de ligar o servidor OAuth no painel.**
