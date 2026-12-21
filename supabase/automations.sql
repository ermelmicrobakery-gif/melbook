-- Dates published from the app, notifications and dated reminders. Run once, after website-link.sql.
alter table public.records drop constraint if exists records_kind_check;
alter table public.records add constraint records_kind_check check (kind in ('settings','ingredient','packaging','product','event','order','sale','move','done','money','asset','log','clean','pay','todo'));

-- What a connected website may ask for: the dates the owner publishes, and which of its own orders are paid or cancelled.
create or replace function public.site_more(uid uuid, p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare today text := to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD'); nid text;
begin
  if p->>'t' = 'pull' then
    update public.records set data = data || jsonb_build_object('site', 'm' || regexp_replace(id, '[^A-Za-z0-9_-]', '', 'g'))
      where user_id = uid and kind = 'event' and not deleted and data->>'pub' = 'true' and coalesce(data->>'site', '') = '' and data->>'date' >= today and coalesce(data->>'name', '') <> '';
    return jsonb_build_object('ok', true,
      'dates', coalesce((select jsonb_agg(jsonb_build_object('id', data->>'site', 'name', left(data->>'name', 120), 'date', data->>'date', 'time', left(coalesce(data->>'time', ''), 160), 'place', left(coalesce(data->>'place', ''), 160), 'on', data->>'pub' = 'true'))
        from public.records where user_id = uid and kind = 'event' and not deleted and data->>'pub' in ('true', 'false') and coalesce(data->>'site', '') <> '' and coalesce(data->>'name', '') <> '' and data->>'date' ~ '^\d{4}-\d\d-\d\d$' and data->>'date' >= today), '[]'),
      'gone', coalesce((select jsonb_agg(e.data->>'site') from public.records e where e.user_id = uid and e.kind = 'event' and e.deleted and coalesce(e.data->>'site', '') <> ''
        and not exists (select 1 from public.records l where l.user_id = uid and l.kind = 'event' and not l.deleted and l.data->>'site' = e.data->>'site')), '[]'),
      'paid', coalesce((select jsonb_agg(substr(o.id, 3)) from public.records o join public.records e on e.user_id = uid and e.kind = 'event' and e.id = o.data->>'ev' and not e.deleted
        where o.user_id = uid and o.kind = 'order' and not o.deleted and o.id like 's-%' and o.data->>'paid' = 'true' and e.data->>'date' >= today), '[]'),
      'cancelled', coalesce((select jsonb_agg(substr(id, 3)) from public.records where user_id = uid and kind = 'order' and deleted and id like 's-%'), '[]'));
  elsif p->>'t' = 'note' then
    nid := 'web-' || left(regexp_replace(coalesce(p->>'id', ''), '[^A-Za-z0-9_-]', '', 'g'), 60); if nid = 'web-' then return '{"error":"note"}'; end if;
    insert into public.records (user_id, kind, id, data) values (uid, 'todo', nid, jsonb_build_object('text', left(coalesce(p->>'text', ''), 300), 'date', today)) on conflict do nothing;
    return '{"ok":true}';
  end if;
  return '{"error":"unknown"}';
end $$;
revoke all on function public.site_more(uuid, jsonb) from public, anon, authenticated;
do $do$
declare f text := pg_get_functiondef('public.site_event(text,jsonb)'::regprocedure);
begin
  if f like '%public.site_more(uid, p)%' then return; end if;
  f := replace(f, 'return ''{"error":"unknown"}'';', 'return public.site_more(uid, p);');
  if f not like '%public.site_more(uid, p)%' then raise exception 'site_event not patched'; end if;
  execute f;
end $do$;

-- Phones that want notifications.
create table if not exists public.push_devices (
  endpoint text primary key check (length(endpoint) < 1000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  lang text not null default 'nb' check (lang in ('nb', 'en')),
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);
alter table public.push_devices enable row level security;
alter table public.push_devices force row level security;
drop policy if exists "own devices" on public.push_devices;
create policy "own devices" on public.push_devices for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.push_devices from anon, authenticated;
grant select, insert, update, delete on public.push_devices to authenticated;
grant all on public.push_devices to service_role;

-- Only the notification function on the server can use these: its signing key, and a note of whose summary went out today.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.push_key (one boolean primary key default true check (one), pub text not null, priv text not null);
create table if not exists private.digest (user_id uuid references auth.users (id) on delete cascade, day date, primary key (user_id, day));
create or replace function public.push_key(new_pub text, new_priv text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if new_pub is not null then insert into private.push_key (pub, priv) values (new_pub, new_priv) on conflict do nothing; end if;
  return (select jsonb_build_object('pub', pub, 'priv', priv) from private.push_key);
end $$;
create or replace function public.digest_claim(uid uuid, d date) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.digest where day < d - 7;
  insert into private.digest (user_id, day) values (uid, d) on conflict do nothing; return found;
end $$;
revoke all on function public.push_key(text, text), public.digest_claim(uuid, date) from public, anon, authenticated;
grant execute on function public.push_key(text, text), public.digest_claim(uuid, date) to service_role;

-- The clock (needs the pg_cron and pg_net extensions). The function itself only sends between 08 and 09 Norwegian time, once a day.
-- select cron.schedule('melbook-morning', '2,12 6,7 * * *', $$select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/push', body := '{"t":"morning"}'::jsonb)$$);

-- Figures for the owner's own weekly summary: no customer names, contacts, notes or food safety log.
create or replace function public.site_recap(uid uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('ok', true, 'day', to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD'), 'rows', coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'data', case kind
    when 'order' then jsonb_build_object('ev', data->'ev', 'paid', data->'paid', 'items', data->'items', 'adjs', data->'adjs', 'desk', coalesce(data->>'name', '') ilike 'banco%')
    when 'settings' then jsonb_strip_nulls(jsonb_build_object('labor', data->'labor', 'over', data->'over', 'target', data->'target', 'vat', data->'vat', 'tax', data->'tax', 'est', data->'est', 'fee', data->'fee', 'goal', data->'goal'))
    when 'pay' then jsonb_build_object('date', data->'date', 'f', data->'f')
    when 'product' then data - 'steps' else data end)), '[]'))
  from public.records where user_id = uid and not deleted and kind in ('settings','ingredient','packaging','product','event','order','sale','move','done','money','asset','pay','todo') and (kind <> 'settings' or id = 'main') and (kind <> 'todo' or id not like 'web-%') $$;
revoke all on function public.site_recap(uuid) from public, anon, authenticated;
do $do$
declare f text := pg_get_functiondef('public.site_more(uuid,jsonb)'::regprocedure);
begin
  if f like '%public.site_recap(uid)%' then return; end if;
  f := replace(f, 'return ''{"error":"unknown"}'';', 'if p->>''t'' = ''recap'' then return public.site_recap(uid); end if; return ''{"error":"unknown"}'';');
  if f not like '%public.site_recap(uid)%' then raise exception 'site_more not patched'; end if;
  execute f;
end $do$;
