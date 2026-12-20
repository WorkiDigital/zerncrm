-- Quais formulários da Meta viram card no pipeline.
-- nulo = todos (inclusive os novos); lista = só os formulários dessa lista (lista vazia = nenhum).
-- Quem já virou card continua no pipeline: a escolha vale daqui para frente.
alter table public.meta_settings
  add column if not exists import_form_ids text[];
