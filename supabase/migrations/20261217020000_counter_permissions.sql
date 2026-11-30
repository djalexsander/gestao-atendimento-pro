-- Permissões do papel BALCÃO ('counter'). Acesso: Balcão + Atendimento + Produção. NUNCA Caixa nem financeiro.
--
--   * gestão: owner gerencia counter; admin gerencia counter (can_manage_company_user);
--   * como o ATENDENTE (só status de pagamento, nunca valor): abrir atendimento, lançar pedido (origin 'attendant'),
--     cancelar item AINDA pendente na produção, cadastro rápido de cliente, imprimir a conta, ler status de pagamento;
--   * como a PRODUÇÃO: fila, histórico e mudança de status dos itens (production_queue*, production_history*,
--     update_production_item_status).
--   Fora de propósito: caixa/pagamentos/estorno, relatórios, WhatsApp, Delivery, Etiquetas, estoque e catálogo (escrita).
--   Leituras de catálogo/pontos de atendimento já são por vínculo ativo da empresa e valem para o novo papel.
--
-- Estratégia: as funções abaixo já existem com várias redefinições e corpos grandes. Em vez de copiá-los, esta
-- migration reescreve a definição VIGENTE (pg_get_functiondef) trocando só as listas de papéis. Cada troca é
-- obrigatória: se um padrão esperado não existir, a migration ABORTA (nada é aplicado pela metade).
do $$
declare
  r record;
  v_def text;
  v_new text;
  v_n integer;
  v_total integer := 0;
  v_name text;
  v_patterns text[][];
  v_i integer;
  v_hits jsonb := '{}'::jsonb;
begin
  -- [função, padrão antigo, padrão novo]
  v_patterns := array[
    -- atendente
    ['open_service_session',        $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['customers_assert_reader',     $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['submit_service_order_core',   $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['submit_service_order_core',   $p$v_role = 'attendant' then 'attendant'$p$,                    $p$v_role in ('attendant', 'counter') then 'attendant'$p$],
    ['cancel_service_order_item',   $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['cancel_service_order_item',   $p$v_role in ('cashier', 'attendant')$p$,                       $p$v_role in ('cashier', 'attendant', 'counter')$p$],
    ['enqueue_customer_bill',       $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['get_session_payment_status',  $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    ['list_session_payment_overview', $p$v_role not in ('owner', 'admin', 'cashier', 'attendant')$p$, $p$v_role not in ('owner', 'admin', 'cashier', 'attendant', 'counter')$p$],
    -- produção
    ['production_queue_base',       $p$v_role not in ('owner', 'admin', 'production')$p$, $p$v_role not in ('owner', 'admin', 'production', 'counter')$p$],
    ['production_history_base',     $p$v_role not in ('owner', 'admin', 'production')$p$, $p$v_role not in ('owner', 'admin', 'production', 'counter')$p$],
    ['update_production_item_status', $p$v_role not in ('owner', 'admin', 'production')$p$, $p$v_role not in ('owner', 'admin', 'production', 'counter')$p$],
    -- notificações: "pedido pronto" também para o Balcão (regra única dos dois canais, push e desktop)
    ['push_role_receives',          $p$when p_event_type = 'order_ready' then p_role = 'attendant' and$p$, $p$when p_event_type = 'order_ready' then p_role in ('attendant', 'counter') and$p$],
    ['push_home_path',              $p$when 'attendant' then '/operacional/atendimento'$p$, $p$when 'attendant' then '/operacional/atendimento' when 'counter' then '/operacional/balcao'$p$],
    -- gestão de funcionários (matriz do owner e do admin)
    ['can_manage_company_user',     $p$array['admin', 'cashier', 'attendant', 'production', 'courier']$p$, $p$array['admin', 'cashier', 'attendant', 'counter', 'production', 'courier']$p$],
    ['can_manage_company_user',     $p$array['cashier', 'attendant', 'production', 'courier']$p$,          $p$array['cashier', 'attendant', 'counter', 'production', 'courier']$p$]
  ];

  for v_i in 1 .. array_length(v_patterns, 1) loop
    v_name := v_patterns[v_i][1];
    v_n := 0;
    for r in
      select p.oid, p.proname from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = v_name
    loop
      v_def := pg_get_functiondef(r.oid);
      if position(v_patterns[v_i][2] in v_def) > 0 then
        v_new := replace(v_def, v_patterns[v_i][2], v_patterns[v_i][3]);
        execute v_new;
        v_n := v_n + 1;
      end if;
    end loop;
    if v_n = 0 then
      raise exception 'counter_permissions: padrão não encontrado em %: %', v_name, v_patterns[v_i][2];
    end if;
    v_total := v_total + v_n;
  end loop;
end $$;

-- production_queue / production_history (se tiverem verificação própria de papel, também recebem o balcão).
do $$
declare r record; v_def text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('production_queue', 'production_history')
  loop
    v_def := pg_get_functiondef(r.oid);
    if position($p$v_role not in ('owner', 'admin', 'production')$p$ in v_def) > 0 then
      execute replace(v_def, $p$v_role not in ('owner', 'admin', 'production')$p$, $p$v_role not in ('owner', 'admin', 'production', 'counter')$p$);
    end if;
  end loop;
end $$;
