-- Evento da Meta por etapa, separado por caminho: formulário (`meta_event`, como era) e WhatsApp
-- (`meta_event_whatsapp`, novo). Cada caminho lê só a sua coluna.
--
-- Nada muda no que já sai hoje: o mapeamento atual é copiado para a coluna do WhatsApp.

alter table public.pipeline_stages
  add column if not exists meta_event_whatsapp text;

-- Copia o que já valia (antes, o mesmo evento servia aos dois caminhos).
update public.pipeline_stages
   set meta_event_whatsapp = meta_event
 where meta_event is not null and meta_event_whatsapp is null;

-- "Início de checkout" só existe no WhatsApp: sai da coluna do formulário (o formulário já o ignorava).
update public.pipeline_stages set meta_event = null where meta_event = 'InitiateCheckout';

alter table public.pipeline_stages drop constraint if exists pipeline_stages_meta_event_check;
alter table public.pipeline_stages
  add constraint pipeline_stages_meta_event_check
  check (meta_event is null or meta_event in ('QualifiedLead', 'Purchase'));

alter table public.pipeline_stages drop constraint if exists pipeline_stages_meta_event_whatsapp_check;
alter table public.pipeline_stages
  add constraint pipeline_stages_meta_event_whatsapp_check
  check (meta_event_whatsapp is null or meta_event_whatsapp in ('QualifiedLead', 'InitiateCheckout', 'Purchase'));
