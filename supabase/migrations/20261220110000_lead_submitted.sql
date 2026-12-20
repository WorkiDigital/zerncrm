-- "Lead enviado" (LeadSubmitted): evento de lead novo pelo caminho do WhatsApp. A Meta o aceita em
-- vez de "Lead" nesse caminho. Só pelo WhatsApp; o formulário continua com o "Lead" que a Zernio cria.
-- Testado com a Zernio em 20/12/2026 (1 recebido, 0 falhas). Nasce sem etapa ligada.

alter table public.pipeline_stages drop constraint if exists pipeline_stages_meta_event_whatsapp_check;
alter table public.pipeline_stages
  add constraint pipeline_stages_meta_event_whatsapp_check
  check (meta_event_whatsapp is null or meta_event_whatsapp in ('LeadSubmitted', 'QualifiedLead', 'InitiateCheckout', 'Purchase'));

alter table public.meta_events drop constraint if exists meta_events_event_name_check;
alter table public.meta_events
  add constraint meta_events_event_name_check
  check (event_name in ('LeadSubmitted', 'QualifiedLead', 'InitiateCheckout', 'Purchase'));
