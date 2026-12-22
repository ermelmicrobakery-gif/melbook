-- An order page for each producer. Run once, after copies.sql.
-- shops only says who owns which address and whether the page is open; the rest is read from the owner's own records.
create table if not exists public.shops (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$'),
  live boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.shops enable row level security;
alter table public.shops force row level security;
drop policy if exists "own shop" on public.shops;
create policy "own shop" on public.shops for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.shops from anon, authenticated;
grant select, insert, update, delete on public.shops to authenticated;
grant select on public.shops to service_role;

create or replace function private.num(s text) returns numeric language sql immutable set search_path = '' as $$
  select case when replace(btrim(coalesce(s, '')), ',', '.') ~ '^\d{1,7}(\.\d{1,4})?$' then replace(btrim(s), ',', '.')::numeric end $$;
-- When ordering for a date closes: some days before, at a full hour, Norwegian time.
create or replace function private.shop_close(d text, s jsonb) returns timestamptz language sql stable set search_path = '' as $$
  select ((d::date - least(14, coalesce(private.num(s->>'cd'), 1))::int)::timestamp + make_interval(hours => least(23, coalesce(private.num(s->>'ch'), 10))::int)) at time zone 'Europe/Oslo' $$;
-- Pieces left per product for a date that has limits. Every order on the date counts, also those typed in by the owner.
create or replace function private.shop_left(uid uuid, eid text, lim jsonb) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(l.key, greatest(0, private.num(l.value) - coalesce((select sum(private.num(i->>'qty')) from public.records o, jsonb_array_elements(case when jsonb_typeof(o.data->'items') = 'array' then o.data->'items' else '[]' end) i
    where o.user_id = uid and o.kind = 'order' and not o.deleted and o.data->>'ev' = eid and i->>'ref' = l.key), 0))), '{}')
  from jsonb_each_text(case when jsonb_typeof(lim) = 'object' then lim else '{}' end) l where private.num(l.value) is not null $$;

create or replace function public.shop_view(s text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid; m jsonb; sh jsonb; today text := to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD');
begin
  select user_id into uid from public.shops where slug = lower(s) and live; if uid is null then return null; end if;
  select data into m from public.records where user_id = uid and kind = 'settings' and id = 'main' and not deleted; sh := coalesce(m->'shop', '{}');
  return jsonb_build_object('name', m->>'name', 'orgnr', m->>'orgnr', 'phone', m->>'phone', 'cur', coalesce(m->>'cur', 'NOK'), 'theme', m->'theme', 'intro', left(sh->>'intro', 600), 'mail', sh->>'mail', 'vipps', sh->>'vipps',
    'logo', (select data->>'img' from public.records where user_id = uid and kind = 'settings' and id = 'logo' and not deleted),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', data->>'name', 'date', data->>'date', 'time', data->>'time', 'place', data->>'place', 'closes', private.shop_close(data->>'date', sh), 'open', private.shop_close(data->>'date', sh) > now(), 'left', private.shop_left(uid, id, data->'lim')) order by data->>'date', data->>'time')
      from public.records where user_id = uid and kind = 'event' and not deleted and data->>'shop' = 'true' and coalesce(data->>'name', '') <> '' and data->>'date' ~ '^\d{4}-\d\d-\d\d$' and data->>'date' >= today), '[]'),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(btrim(p.data->>'pn'), ''), btrim(p.data->>'name')), 'price', private.num(p.data->>'sell'), 'desc', left(p.data->>'desc', 600), 'photo', p.data->>'photo',
        'al', case when p.data->>'alOk' = 'true' then (select coalesce(jsonb_agg(distinct a), '[]') from (
            select key a from jsonb_each(case when jsonb_typeof(p.data->'al') = 'object' then p.data->'al' else '{}' end) where value not in ('false', '0', 'null')
            union select x.key from jsonb_array_elements(case when jsonb_typeof(p.data->'items') = 'array' then p.data->'items' else '[]' end) i join public.records g on g.user_id = uid and g.kind = 'ingredient' and g.id = i->>'ref' and not g.deleted, jsonb_each(case when jsonb_typeof(g.data->'al') = 'object' then g.data->'al' else '{}' end) x where x.value not in ('false', '0', 'null')) z) end) order by p.data->>'name')
      from public.records p where p.user_id = uid and p.kind = 'product' and not p.deleted and p.data->>'web' = 'true' and coalesce(p.data->>'off', '') <> 'true' and coalesce(p.data->>'name', '') <> '' and private.num(p.data->>'sell') > 0), '[]'));
end $$;

-- A customer's order. The page only says what and how many: prices, limits and closing time are decided here.
create or replace function public.shop_order(s text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; sh jsonb; e public.records; pr jsonb; it jsonb; items jsonb := '[]'; lim jsonb; q int; tot numeric := 0; k numeric; oid text; seen text[] := '{}';
  nm text := left(btrim(coalesce(p->>'name', '')), 120); ml text := lower(left(btrim(coalesce(p->>'mail', '')), 160)); tl text := left(regexp_replace(coalesce(p->>'tel', ''), '[^0-9+ ]', '', 'g'), 24); stamp text := to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD HH24:MI');
begin
  if p is null or length(p::text) > 12000 or jsonb_typeof(p->'items') is distinct from 'array' or coalesce(p->>'i', '') !~ '^[a-z0-9-]{16,40}$' then return '{"error":"bad"}'; end if;
  if nm = '' or ml !~ '^[^@\s,;<>?&]+@[^@\s,;<>?&]+\.[a-z]{2,}$' then return '{"error":"contact"}'; end if;
  select user_id into uid from public.shops where slug = lower(s) and live; if uid is null then return '{"error":"closed"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shop' || uid::text, 0));
  oid := 'p-' || (p->>'i');
  if exists (select 1 from public.records where user_id = uid and kind = 'order' and id = oid) then return '{"ok":true,"known":true}'; end if;
  select coalesce(data->'shop', '{}') into sh from public.records where user_id = uid and kind = 'settings' and id = 'main' and not deleted;
  select * into e from public.records where user_id = uid and kind = 'event' and id = p->>'ev' and not deleted and data->>'shop' = 'true' and data->>'date' ~ '^\d{4}-\d\d-\d\d$';
  if e.id is null or private.shop_close(e.data->>'date', sh) <= now() then return '{"error":"closed"}'; end if;
  if (select count(*) from public.records where user_id = uid and kind = 'order' and id like 'p-%' and data->>'web' >= to_char((now() - interval '10 minutes') at time zone 'Europe/Oslo', 'YYYY-MM-DD HH24:MI')) >= 40
    or (select count(*) from public.records where user_id = uid and kind = 'order' and id like 'p-%' and data->>'mail' = ml and not deleted and data->>'ev' = e.id) >= 6 then return '{"error":"busy"}'; end if;
  lim := private.shop_left(uid, e.id, e.data->'lim');
  for it in select * from jsonb_array_elements(p->'items') limit 60 loop
    if coalesce(it->>'q', '') !~ '^\d{1,2}$' or it->>'q' = '0' or it->>'id' = any(seen) then continue; end if; q := (it->>'q')::int; seen := seen || (it->>'id');
    select data into pr from public.records where user_id = uid and kind = 'product' and id = it->>'id' and not deleted and data->>'web' = 'true' and coalesce(data->>'off', '') <> 'true';
    k := private.num(pr->>'sell'); if pr is null or k is null or k <= 0 then return '{"error":"gone"}'; end if;
    if lim ? (it->>'id') and (lim->>(it->>'id'))::numeric < q then return jsonb_build_object('error', 'left', 'id', it->>'id', 'left', lim->(it->>'id')); end if;
    items := items || jsonb_build_object('ref', it->>'id', 'qty', q::text, 'kr', pr->>'sell'); tot := tot + q * k;
  end loop;
  if items = '[]' then return '{"error":"empty"}'; end if;
  insert into public.records (user_id, kind, id, data) values (uid, 'order', oid, jsonb_build_object('ev', e.id, 'name', nm, 'contact', concat_ws(' · ', nullif(tl, ''), ml), 'mail', ml, 'note', left(btrim(coalesce(p->>'note', '')), 300), 'paid', false, 'done', false, 'items', items, 'adjs', '[]'::jsonb, 'web', stamp));
  return jsonb_build_object('ok', true, 'total', tot);
end $$;
revoke all on function private.num(text), private.shop_close(text, jsonb), private.shop_left(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.shop_view(text), public.shop_order(text, jsonb) from public, anon, authenticated;
grant execute on function public.shop_view(text), public.shop_order(text, jsonb) to anon, authenticated;
