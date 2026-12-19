-- verify-03: all five plan-guard triggers exist and are disabled ('D'). Raises on failure.
do $$
declare
  n int;
begin
  select count(*) into n
    from pg_trigger t
   where not t.tgisinternal
     and t.tgname in ('plan_guard_shop', 'plan_guard_bill', 'plan_guard_people', 'plan_guard_product', 'plan_guard_supplier')
     and t.tgenabled = 'D';
  if n <> 5 then
    raise exception 'verify-03: expected 5 disabled plan-guard triggers, found %', n;
  end if;
end
$$;
