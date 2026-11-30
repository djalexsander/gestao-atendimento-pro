-- Papel de funcionário BALCÃO ('counter'): acrescenta 'counter' ao enum company_role.
--
-- ADD VALUE: o valor novo só pode ser USADO depois do commit da transação que o criou (regra do PostgreSQL),
-- por isso esta migration só o cria — mesmo padrão de 'cashier', 'production' e 'courier'. As permissões vêm na
-- migration seguinte (20261217020000_counter_permissions.sql).
--
-- Não altera nenhuma linha: funcionários existentes mantêm o papel que já têm.
alter type public.company_role add value if not exists 'counter';
