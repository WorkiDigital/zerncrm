-- Aplicar DEPOIS do deploy do código: a conferência sem limite de envio deixa de existir.
drop function if exists public.flow_may_message(text, text);
