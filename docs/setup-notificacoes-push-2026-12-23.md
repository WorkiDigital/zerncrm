# Configuração das notificações push — 23/12/2026

Registro do que foi feito para ligar as notificações push e o webhook da Zernio em produção.

## 1. Ambiente local

- Node.js já estava instalado (v24.21.0, npm 11.19.0).
- Criada a pasta `zern-setup/` com o script `configurar-zern.js`, que:
  - gera `PUSH_WEBHOOK_TOKEN` e `ZERNIO_WEBHOOK_SECRET` aleatórios (32 bytes em hex);
  - gera o par de chaves VAPID (`npx web-push generate-vapid-keys`);
  - grava as 5 variáveis em Production via `vercel env add`;
  - imprime o `ZERNIO_WEBHOOK_SECRET` (para colar no webhook da Zernio) e o hash SHA-256 do `PUSH_WEBHOOK_TOKEN`.

## 2. Vercel

- `npx vercel login` — autenticado via navegador.
- `npx vercel link --project zerncrm` — pasta ligada a `worki-digitals-projects-68c080e1/zerncrm`.
- Confirmado que nenhuma das 5 variáveis existia antes em Production.
- Script `configurar-zern.js` executado com o e-mail `workidigitaloficial@gmail.com`, gravando em Production:
  - `PUSH_WEBHOOK_TOKEN`
  - `ZERNIO_WEBHOOK_SECRET`
  - `VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT` (`mailto:workidigitaloficial@gmail.com`)
- Redeploy de produção disparado para aplicar as variáveis (um push normal ao `main` já sobrepôs com outro deploy logo depois, também em Production, então as variáveis estão valendo).

Os valores gerados (token, secret, chaves VAPID) não ficam neste arquivo — estão só na Vercel (Production) e no `ZERNIO_WEBHOOK_SECRET` cadastrado na Zernio.

## 3. Zernio

- Webhook criado (`webhooks_create_webhook_settings`):
  - nome: `zerncrm`
  - URL: `https://zerncrm-gules.vercel.app/api/webhooks/zernio`
  - evento: `message.received`
  - secret: o mesmo valor gravado em `ZERNIO_WEBHOOK_SECRET` na Vercel
- Testado com `webhooks_test_webhook` — entregue com sucesso (`failureCount: 0`).

## 4. Supabase (projeto `bzap crm`, ref `epezznvoppmnetxssize`)

- Hash SHA-256 do `PUSH_WEBHOOK_TOKEN` gravado na única linha de `private.push_webhook_secret` (coluna `token_hash`), como pede o passo 5 do "Instalar do zero" em `arquitetura.md`.
- Corrigidos dois pontos de segurança que o advisor do Supabase acusou:
  - `ALTER TABLE private.push_webhook_secret ENABLE ROW LEVEL SECURITY;` (estava desligado).
  - `REVOKE EXECUTE ... FROM authenticated` nas três funções `push_webhook_is_blocked`, `push_webhook_prune` e `push_webhook_targets` (o passo 2 do "Instalar do zero" já pedia isso e ainda não tinha sido aplicado neste projeto).

## Resultado

Notificações push e o webhook de mensagem recebida da Zernio estão configurados e testados em produção. Nenhum segredo foi deixado em texto neste repositório.
