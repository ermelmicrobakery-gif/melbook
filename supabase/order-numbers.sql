-- Every order gets the next number of its account, whichever way it comes in. Run once, after shop.sql.
create table if not exists private.order_no (user_id uuid primary key references auth.users (id) on delete cascade, n int not null);
create or replace function public.records_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k int;
begin
  new.rev := nextval('public.records_rev');
  if tg_op = 'UPDATE' and new.deleted then
    new.data := '{}'::jsonb;
    if new.kind = 'event' and coalesce(old.data->>'site', '') <> '' then new.data := jsonb_build_object('site', left(old.data->>'site', 80)); end if;
    if new.kind = 'order' and old.data ? 'no' then new.data := jsonb_build_object('no', old.data->'no'); end if;
  elsif new.deleted then new.data := '{}'::jsonb;
  elsif new.kind = 'order' then
    -- A number is given once and never changes, also when a phone sends an older version or a deletion is undone.
    if tg_op = 'UPDATE' then
      if old.data ? 'no' then new.data := new.data || jsonb_build_object('no', old.data->'no'); end if;
    elsif not exists (select 1 from public.records where user_id = new.user_id and kind = 'order' and id = new.id) then
      if jsonb_typeof(new.data->'no') = 'number' and (new.data->>'no') ~ '^\d{1,7}$' and not exists (select 1 from public.records where user_id = new.user_id and kind = 'order' and data->'no' = new.data->'no') then
        insert into private.order_no as o values (new.user_id, (new.data->>'no')::int) on conflict (user_id) do update set n = greatest(o.n, excluded.n);
      else
        insert into private.order_no as o values (new.user_id, 1) on conflict (user_id) do update set n = o.n + 1 returning o.n into k;
        new.data := new.data || jsonb_build_object('no', k);
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.records_stamp() from public, anon, authenticated;
do $do$
declare f text;
begin
  f := pg_get_functiondef('public.shop_order(text,jsonb)'::regprocedure);
  if f not like '%''no''%' then
    f := replace(f, 'return jsonb_build_object(''ok'', true, ''total'', tot);', 'return jsonb_build_object(''ok'', true, ''total'', tot, ''no'', (select data->''no'' from public.records where user_id = uid and kind = ''order'' and id = oid));');
    f := replace(f, 'then return ''{"ok":true,"known":true}''; end if;', 'then return jsonb_build_object(''ok'', true, ''known'', true, ''no'', (select data->''no'' from public.records where user_id = uid and kind = ''order'' and id = oid)); end if;');
    if f not like '%tot, ''no''%' or f not like '%''known'', true%' then raise exception 'shop_order not patched'; end if; execute f;
  end if;
  -- A connected website may ask which number each of its own orders got.
  f := pg_get_functiondef('public.site_more(uuid,jsonb)'::regprocedure);
  if f not like '%''nums''%' then
    f := replace(f, '''cancelled'', coalesce(', '''nums'', coalesce((select jsonb_object_agg(substr(o.id, 3), o.data->''no'') from public.records o join public.records e on e.user_id = uid and e.kind = ''event'' and e.id = o.data->>''ev'' and not e.deleted where o.user_id = uid and o.kind = ''order'' and not o.deleted and o.id like ''s-%'' and o.data ? ''no'' and e.data->>''date'' >= today), ''{}''), ''cancelled'', coalesce(');
    if f not like '%''nums''%' then raise exception 'site_more not patched'; end if; execute f;
  end if;
end $do$;
-- Orders already waiting for a coming date get the first numbers, oldest first.
do $do$
declare r record; k int;
begin
  for r in select o.user_id, o.id from public.records o join public.records e on e.user_id = o.user_id and e.kind = 'event' and e.id = o.data->>'ev' and not e.deleted
    where o.kind = 'order' and not o.deleted and not o.data ? 'no' and e.data->>'date' >= to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD') order by o.user_id, coalesce(o.data->>'web', '9'), o.rev loop
    insert into private.order_no as c values (r.user_id, 1) on conflict (user_id) do update set n = c.n + 1 returning c.n into k;
    update public.records set data = data || jsonb_build_object('no', k) where user_id = r.user_id and kind = 'order' and id = r.id;
  end loop;
end $do$;
