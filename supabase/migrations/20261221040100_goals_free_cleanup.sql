-- Limpeza da meta de dois campos fixos: a tela nova grava direto em crm_goals (só administrador, pelas regras de acesso).
drop index if exists public.crm_goals_company_idx;
drop index if exists public.crm_goals_owner_idx;
drop function if exists public.crm_set_goal(date, text, uuid, numeric);
