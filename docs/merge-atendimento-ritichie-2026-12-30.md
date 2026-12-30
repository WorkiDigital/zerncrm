# Merge do atendimento-ritichie — 30/12/2026

Registro do merge completo de `operacaoritchie/atendimento-ritichie` (fork independente do mesmo `zernio-dev/unified-inbox`, que evoluiu em paralelo ao nosso `zerncrm`) no nosso `main`, preservando a integração de WhatsApp Business não oficial (OpenWA), que o outro repositório não tem.

## 1. O que era o outro repositório

- Mesmo ponto de partida que o nosso projeto (`zernio-dev/unified-inbox`), com o README também intitulado "Zerncrm".
- Histórico divergente: 53 commits próprios dele, 25 nossos, a partir do mesmo commit-base (`2959c4e`).
- Tinha o módulo de **Flows** completo (que nós não tínhamos) e não tinha a integração OpenWA (que nós temos).

## 2. Branch e merge

- Branch criada: `feat/merge-ritchie`, a partir da `main`.
- `git remote add ritchie` + `git merge ritchie/main --no-commit --no-ff`.
- 225 arquivos no diff total; 14 conflitos reais resolvidos um a um (os outros ~210 foram arquivos novos, sem conflito).
- Regra seguida em todo conflito: **nunca perder a integração OpenWA** (arquivos dela não foram sequer tocados pelo merge — `openwa.ts`, rotas `/api/openwa/*`, aba WhatsApp/OpenWA em Configurações). Onde os dois lados mexeram no mesmo arquivo (sync de leads, webhook da Zernio, lista de conversas, painéis de MCP/Meta, `useCrm.ts`, `settings.ts`), o conteúdo dos dois lados foi combinado à mão.
- 3 testes herdados do outro repositório esperavam o rótulo `"Oficial"` simples para a conta de WhatsApp; ajustados para `"WhatsApp oficial"`, que é o rótulo fixo que o nosso `settings.ts` sempre aplica (para diferenciar da conta OpenWA).
- Validação antes do PR: `npm run typecheck`, `npm run lint`, `npm test` (1178/1179 — a 1 falha restante (`api-guards.test.ts`) é pré-existente no `main` nesta máquina Windows, causada por quebra de linha CRLF/LF do `core.autocrlf`, confirmada comparando com um clone limpo do `main`) e `npm run build`.
- PR aberto: **https://github.com/WorkiDigital/zerncrm/pull/4** (ainda não mesclado em 30/12/2026).

## 3. O que o merge trouxe

- **Flows**: editor de blocos (`/flows`), publicação/versões, motor de execução (mensagem recebida → bloco → resposta), bloco "Continuar no WhatsApp" (ponte Instagram→WhatsApp), aba Modelos (templates da Meta), painel de Resultados do fluxo, servidor MCP de fluxos.
- **Vínculo de conversa Instagram+WhatsApp do mesmo lead** (`lead_conversations`): a segunda conversa de quem fala pelos dois canais entra no mesmo card.
- **Alerta "robô chamou a equipe e ninguém respondeu"**: coluna `leads.team_called_at`, badge na lista de conversas e no painel de Resultados.
- **Cache de leads mais rápido** (`LeadSnapshot` em `useCrm.ts`): baixa a lista inteira uma vez e depois só o que mudou.
- Branding dinâmico no topo (nome da tela de entrada em vez de "Zerncrm" fixo).
- `vercel.json` com `regions: ["gru1"]` (servidor em São Paulo).

## 4. Banco (Supabase, projeto "bzap crm", `epezznvoppmnetxssize`)

Todas as 13 migrations novas foram aplicadas em produção, em ordem, via MCP do Supabase (`apply_migration`), depois de ler cada uma e confirmar que nenhuma delas mexe ou apaga dado que já existia:

1. `flow_leads` — tabelas `flow_lead_routes`, `flow_lead_deliveries`, `lead_conversations` (versão inicial, do antigo Zernflow).
2. `native_flows` — tabelas `flows`, `flow_versions`, `flow_people`, `flow_sessions`, `flow_events`, `flow_inbound`, e o motor (`flow_begin`, `flow_commit`, `flow_make_lead`, `flow_due`).
3. `drop_zernflow_link` — remove as tabelas do item 1 (a ligação externa com o Zernflow saiu, os fluxos passaram a rodar dentro do CRM).
4. `flow_due_other_flows` — `flow_due` passa a levar a lista de fluxos no ar (bloco "Ir para outro fluxo").
5. `infra_care` — segredo do relógio dos fluxos no Vault (`flow_tick_ok`), `team_set_password` desconecta sessões antigas ao trocar senha, limpeza semanal do histórico do pg_cron.
6. `flow_answers_and_templates` — respostas do fluxo somam ao card (`form_answers`), `flow_may_message` (2 args), tabela `whatsapp_template_drafts`.
7. `flow_typed_phone` — telefone digitado no fluxo não move card de outra pessoa; `flow_may_message` ganha limite por pessoa/telefone/dia (3 args).
8. `flow_queue` — limite diário sobe para 1.500 envios, `flow_template_undo`.
9. `flow_results` — painel de Resultados do fluxo (`flow_results`, tabela `flow_result_steps`).
10. `team_called` — coluna `leads.team_called_at`, gatilhos que marcam/limpam, `push_webhook_targets` passa a filtrar por canal.
11. `flow_bridge` — tabela `flow_bridges` e funções do bloco "Continuar no WhatsApp".
12. `flow_startable` — `flow_startable`, para o botão "Iniciar fluxo" na conversa.
13. `drop_old_flow_may_message` — remove a versão de 2 argumentos de `flow_may_message` (a de 3 argumentos, com limite de envio, já é a única em uso). No repositório de origem esta migration tinha o aviso "aplicar só depois do deploy do código", porque lá o código em produção ainda chamava a versão antiga; **no nosso caso isso não se aplicava** — o recurso de Flows não existia em produção antes deste merge, então nada no nosso código no ar chamava `flow_may_message`. Aplicada no mesmo dia, antes do deploy, sem risco.

Checagem final: `list_tables` confirmou as 11 tabelas novas, `get_advisors` (segurança e performance) não trouxe nada inesperado — só avisos informativos já esperados pelo padrão do projeto (funções `security definer` chamadas por `anon`/webhook, que conferem o próprio segredo, igual às demais; tabelas novas sem índice usado ainda, por estarem vazias).

## 5. Relógio dos fluxos (Vault + pg_cron + pg_net)

Feito em 30/12/2026, direto no projeto Supabase ("bzap crm", `epezznvoppmnetxssize`), fora de migration (o valor do segredo não vai para o git):

- Extensões `pg_cron` e `pg_net` ligadas (`create extension if not exists`).
- Segredo aleatório (32 bytes, base64url) gravado no Vault com `vault.create_secret(..., 'flows_tick_secret', ...)`. Conferido com `select public.flow_tick_ok('<segredo>')` → `true`.
- Job `cron.schedule('flows-tick', '* * * * *', ...)` agendado (jobid 1, ativo): a cada minuto faz um `net.http_post` para `https://zerncrm-gules.vercel.app/api/webhooks/flows-tick`, com `Authorization: Bearer <segredo>` lido do Vault na hora (`vault.decrypted_secrets`) e `timeout_milliseconds: 55000`.
- O valor do segredo não fica em nenhum arquivo deste repositório — só no Vault do Supabase.

**Importante:** até o PR #4 ser mesclado e o deploy sair na Vercel, essa rota (`/api/webhooks/flows-tick`) ainda não existe em produção — o cron vai bater nela a cada minuto e receber 404 sem problema nenhum, até o deploy. Depois do deploy não precisa fazer mais nada: o relógio já está rodando.

## 6. Pendência restante

- **Deploy**: o PR #4 ainda não foi mesclado nem publicado em produção — o código dos Flows (e o relógio) só passam a valer depois do merge e do deploy na Vercel.
