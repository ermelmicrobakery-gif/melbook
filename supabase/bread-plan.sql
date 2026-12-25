-- Lets Melbread read how many breads to make. Read only: product, pieces, date and market. Never customers, prices or takings.
-- One key for each account, made in Settings; only its hash is stored. Run once, after website-link.sql.
create table if not exists private.plan_links (
  user_id uuid primary key references auth.users (id) on delete cascade, key_hash text not null unique, created_at timestamptz not null default now(), last_at timestamptz
);
alter table private.plan_links enable row level security;
revoke all on private.plan_links from public, anon, authenticated;

create or replace function private.num(s text) returns numeric language sql immutable set search_path = '' as $$
  select coalesce(substring(replace(regexp_replace(coalesce(s, ''), '\s', '', 'g'), ',', '.') from '^[+-]?(?:\d+\.?\d*|\.\d+)')::numeric, 0) $$;

create or replace function public.plan_link(act text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text; l private.plan_links; me uuid := auth.uid();
begin
  if me is null then return '{"error":"signed out"}'; end if;
  if act = 'new' then
    k := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into private.plan_links (user_id, key_hash) values (me, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
      on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_at = null;
    return jsonb_build_object('ok', true, 'key', k);
  elsif act = 'del' then delete from private.plan_links where user_id = me; return '{"ok":true,"on":false}';
  end if;
  select * into l from private.plan_links where user_id = me; return jsonb_build_object('ok', true, 'on', l.user_id is not null, 'last', l.last_at);
end $$;

-- Same sums as production() in js/core.js. Without refs it only lists product names, so Melbread can ask which ones are breads.
create or replace function public.bread_plan(k text, refs text[] default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; d0 text := to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD'); out jsonb;
begin
  if length(coalesce(k, '')) <> 64 then return '{"error":"key"}'; end if;
  update private.plan_links set last_at = now() where key_hash = encode(sha256(convert_to(k, 'UTF8')), 'hex') returning user_id into uid;
  if uid is null then return '{"error":"key"}'; end if;
  if refs is null or cardinality(refs) = 0 then
    return jsonb_build_object('ok', true, 'products', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', left(data->>'name', 80)) order by data->>'name'), '[]') from public.records where user_id = uid and kind = 'product' and not deleted and coalesce(data->>'name', '') <> '' and coalesce(data->>'off', 'false') <> 'true'));
  end if;
  with rec as materialized (select kind, id, data from public.records where user_id = uid and not deleted and kind in ('event', 'order', 'sale', 'move', 'done')),
  ev as (select id, data, data->>'date' as d from rec where kind = 'event' and coalesce(data->>'date', '') <> ''),
  ord as (select o.data->>'ev' as ev, i->>'ref' as ref, sum(private.num(i->>'qty')) as q from rec o cross join lateral jsonb_array_elements(case when jsonb_typeof(o.data->'items') = 'array' then o.data->'items' else '[]' end) i where o.kind = 'order' and i->>'ref' = any (refs) group by 1, 2),
  sold as (select data->>'ev' as ev, data->>'ref' as ref, sum(private.num(data->>'q')) as q from rec where kind = 'sale' and data->>'ref' = any (refs) group by 1, 2),
  pl as (select ev.id as ev, p.key as ref, private.num(p.value) as q from ev cross join lateral jsonb_each_text(case when jsonb_typeof(ev.data->'plan') = 'object' then ev.data->'plan' else '{}' end) p where p.key = any (refs)),
  desk as (select coalesce(pl.ev, sold.ev) as ev, coalesce(pl.ref, sold.ref) as ref, greatest(coalesce(pl.q, 0), coalesce(sold.q, 0)) as q from pl full join sold on pl.ev = sold.ev and pl.ref = sold.ref),
  need as (select ev.d, x.ref, sum(x.q) as q, sum(x.o) as o from ev join (select ord.*, ord.q as o from ord union all select desk.*, 0 from desk) x on x.ev = ev.id where ev.d >= d0 group by 1, 2 having sum(x.q) > 0),
  mv as (select data->>'ref' as ref, min(data->>'date') as f, sum(case when data->>'t' = 'out' then -1 else 1 end * private.num(data->>'qty')) as q from rec where kind = 'move' and data->>'ref' = any (refs) and coalesce(data->>'date', '') <> '' group by 1),
  have as (select mv.ref, greatest(0, mv.q - coalesce((select sum(x.q) from ev join (select * from ord union all select * from sold) x on x.ev = ev.id where x.ref = mv.ref and ev.d < d0 and ev.d >= mv.f), 0)) as q from mv),
  run as (select n.d, n.ref, n.q, n.o, coalesce(h.q, 0) as h, coalesce(sum(n.q) over (partition by n.ref order by n.d rows between unbounded preceding and 1 preceding), 0) as before from need n left join have h on h.ref = n.ref),
  day as (select d, jsonb_agg(jsonb_build_object('ref', ref, 'need', q, 'orders', o, 'make', q - least(greatest(h - before, 0), q), 'done', exists (select 1 from rec where kind = 'done' and id = run.d || '~' || run.ref and coalesce(data->>'v', '') not in ('', '0', 'false'))) order by ref) as list from run group by d),
  -- Every coming date is listed, also with nothing ordered yet, so extras for free sale can be planned.
  dates as (select distinct d from ev where d >= d0 order by d limit 40)
  select jsonb_build_object('ok', true, 'days', coalesce(jsonb_agg(jsonb_build_object('date', dates.d, 'list', coalesce(day.list, '[]'), 'events', (select jsonb_agg(jsonb_build_object('name', left(btrim(ev.data->>'name'), 80), 'time', left(ev.data->>'time', 160)) order by ev.id) from ev where ev.d = dates.d)) order by dates.d), '[]')) into out from dates left join day on day.d = dates.d;
  return out;
end $$;
revoke all on function private.num(text), public.plan_link(text), public.bread_plan(text, text[]) from public, anon, authenticated;
grant execute on function public.plan_link(text) to authenticated;
grant execute on function public.bread_plan(text, text[]) to anon, authenticated;
