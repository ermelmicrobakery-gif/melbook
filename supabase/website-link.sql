-- Lets a website send its orders to one account. Run once, after schema.sql.
-- A website asks to connect; the account owner approves it inside the app. Only the hash of its key is stored.
create table if not exists public.links (
  key_hash text primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  label    text not null default '',
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  last_at  timestamptz
);
create index if not exists links_user on public.links (user_id);
alter table public.links enable row level security;
alter table public.links force row level security;
drop policy if exists "own links: read" on public.links;
drop policy if exists "own links: approve" on public.links;
drop policy if exists "own links: remove" on public.links;
create policy "own links: read"    on public.links for select to authenticated using (user_id = (select auth.uid()));
create policy "own links: approve" on public.links for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own links: remove"  on public.links for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.links from anon, authenticated;
grant select, delete on public.links to authenticated;
grant update (approved) on public.links to authenticated;

create or replace function public.link_norm(s text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(coalesce(s, '')), 'øåæöäéèü', 'oaaoaeeu'), '[^a-z0-9 ]', '', 'g') $$;
create or replace function public.link_last(s text) returns text language sql immutable set search_path = '' as $$
  select coalesce((regexp_match(btrim(public.link_norm(s)), '([a-z0-9]+)$'))[1], '') $$;

-- Finds the date a website market belongs to, or adds it. A date the owner deleted stays deleted, unless a real order comes in for it (ordered).
drop function if exists public.link_event(uuid, jsonb);
create or replace function public.link_event(uid uuid, m jsonb, ordered boolean) returns text language plpgsql set search_path = '' as $$
declare eid text; d text := left(coalesce(m->>'date', ''), 10); nm text := left(coalesce(m->>'name', ''), 120); sid text := left(coalesce(m->>'id', ''), 80);
begin
  if d !~ '^\d{4}-\d\d-\d\d$' or sid = '' then return null; end if;
  select id into eid from public.records where user_id = uid and kind = 'event' and not deleted and data->>'site' = sid limit 1;
  if eid is not null then return eid; end if;
  select id into eid from public.records where user_id = uid and kind = 'event' and not deleted and data->>'date' = d and coalesce(data->>'site', '') = ''
    and public.link_last(nm) <> '' and public.link_last(data->>'name') = public.link_last(nm) limit 1;
  if eid is not null then
    update public.records set data = data || jsonb_build_object('site', sid) where user_id = uid and kind = 'event' and id = eid; return eid;
  end if;
  select id into eid from public.records where user_id = uid and kind = 'event' and deleted and (data->>'site' = sid or id = 'site-' || regexp_replace(sid, '[^A-Za-z0-9_-]', '', 'g')) limit 1;
  if eid is not null then
    if not ordered then return null; end if;
    update public.records set deleted = false, data = data || jsonb_build_object('name', nm, 'date', d, 'time', left(coalesce(m->>'time', ''), 160), 'place', left(coalesce(m->>'place', ''), 160), 'site', sid, 'plan', '{}'::jsonb, 'extra', '[]'::jsonb) where user_id = uid and kind = 'event' and id = eid; return eid;
  end if;
  eid := 'site-' || regexp_replace(sid, '[^A-Za-z0-9_-]', '', 'g');
  insert into public.records (user_id, kind, id, data) values (uid, 'event', eid, jsonb_build_object('name', nm, 'date', d, 'time', left(coalesce(m->>'time', ''), 160), 'place', left(coalesce(m->>'place', ''), 160), 'site', sid, 'plan', '{}'::jsonb, 'extra', '[]'::jsonb));
  return eid;
end $$;

-- The one door for websites. p.t is connect, order, paid, del or markets.
create or replace function public.site_event(k text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare h text := encode(sha256(convert_to(coalesce(k, ''), 'UTF8')), 'hex'); l public.links; uid uuid; oid text; eid text; it jsonb; items jsonb := '[]'; pid text; m jsonb; n int := 0; cur jsonb; today text := to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD');
begin
  if length(coalesce(k, '')) < 32 or p is null or length(p::text) > 60000 then return '{"error":"bad request"}'; end if;
  select * into l from public.links where key_hash = h;
  if p->>'t' = 'connect' then
    if l.key_hash is not null then return jsonb_build_object('ok', true, 'approved', l.approved); end if;
    begin uid := (p->>'account')::uuid; exception when others then return '{"error":"account"}'; end;
    if not exists (select 1 from auth.users where id = uid) then return '{"ok":true,"approved":false}'; end if;
    if (select count(*) from public.links where user_id = uid and not approved) >= 3 then return '{"error":"too many waiting"}'; end if;
    insert into public.links (key_hash, user_id, label) values (h, uid, left(coalesce(p->>'label', ''), 80));
    return '{"ok":true,"approved":false}';
  end if;
  if l.key_hash is null or not l.approved then return '{"error":"not approved"}'; end if;
  uid := l.user_id; update public.links set last_at = now() where key_hash = h;
  oid := 's-' || left(regexp_replace(coalesce(p->>'id', ''), '[^A-Za-z0-9_-]', '', 'g'), 60);

  if p->>'t' = 'order' then
    if oid = 's-' or jsonb_typeof(p->'items') is distinct from 'array' then return '{"error":"order"}'; end if;
    if exists (select 1 from public.records where user_id = uid and kind = 'order' and id = oid) then return '{"ok":true,"known":true}'; end if;
    eid := public.link_event(uid, p->'mk', true); if eid is null then return '{"error":"market"}'; end if;
    for it in select * from jsonb_array_elements(p->'items') limit 60 loop
      if coalesce(it->>'q', '') !~ '^\d{1,4}$' then continue; end if;
      select id into pid from public.records r where user_id = uid and kind = 'product' and not deleted and (coalesce(data->'site', '[]'::jsonb) ? (it->>'id')
        or (btrim(public.link_norm(it->>'n')) <> '' and btrim(public.link_norm(data->>'name')) = btrim(public.link_norm(it->>'n')))) order by (coalesce(data->'site', '[]'::jsonb) ? (it->>'id')) desc limit 1;
      items := items || (jsonb_build_object('ref', coalesce(pid, ''), 'qty', it->>'q', 'kr', left(coalesce(it->>'pr', ''), 12)) || case when pid is null then jsonb_build_object('name', left(coalesce(it->>'n', ''), 120), 'sid', left(coalesce(it->>'id', ''), 80)) else '{}'::jsonb end);
      pid := null;
    end loop;
    insert into public.records (user_id, kind, id, data) values (uid, 'order', oid, jsonb_build_object('ev', eid, 'name', left(coalesce(p->>'name', ''), 120), 'contact', left(coalesce(p->>'contact', ''), 160), 'note', left(coalesce(p->>'note', ''), 300), 'paid', coalesce(p->>'paid', '') = 'true', 'done', false, 'items', items, 'adjs', '[]'::jsonb, 'web', to_char(now() at time zone 'Europe/Oslo', 'YYYY-MM-DD HH24:MI')));
    return '{"ok":true}';
  elsif p->>'t' = 'paid' then
    update public.records set data = data || jsonb_build_object('paid', coalesce(p->>'paid', '') = 'true') where user_id = uid and kind = 'order' and id = oid and not deleted; return '{"ok":true}';
  elsif p->>'t' = 'del' then
    -- Sites tidy away old orders; those stay here. Only orders for today or later are cancelled.
    update public.records o set deleted = true where o.user_id = uid and o.kind = 'order' and o.id = oid and exists (select 1 from public.records e where e.user_id = uid and e.kind = 'event' and e.id = o.data->>'ev' and e.data->>'date' >= today); return '{"ok":true}';
  elsif p->>'t' = 'markets' and jsonb_typeof(p->'markets') = 'array' then
    for m in select * from jsonb_array_elements(p->'markets') limit 200 loop if m->>'date' >= today and public.link_event(uid, m, false) is not null then n := n + 1; end if; end loop; return jsonb_build_object('ok', true, 'markets', n);
  end if;
  return '{"error":"unknown"}';
end $$;
revoke all on function public.link_norm(text), public.link_last(text), public.link_event(uuid, jsonb, boolean), public.site_event(text, jsonb) from public, anon, authenticated;
grant execute on function public.site_event(text, jsonb) to anon, authenticated;
do $$ begin alter publication supabase_realtime add table public.records; exception when others then null; end $$;
