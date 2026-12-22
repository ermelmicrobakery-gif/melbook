-- Italian notifications and nightly copies. Run once, after automations.sql.
alter table public.push_devices drop constraint if exists push_devices_lang_check;
alter table public.push_devices add constraint push_devices_lang_check check (lang in ('nb', 'en', 'it'));

-- One copy per account and night, only when something changed; the last 14 stay. Same format as "Download backup".
create table if not exists private.copies (
  user_id uuid not null references auth.users (id) on delete cascade, day date not null, at timestamptz not null default now(),
  rev bigint not null, n int not null, data jsonb not null, primary key (user_id, day)
);
create or replace function private.copy_of(uid uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('app', 'melbook', 'v', 1, 'at', now(), 'rows', coalesce(jsonb_agg(jsonb_build_array(kind, L)), '[]'))
  from (select kind, jsonb_agg(data || jsonb_build_object('id', id) order by id) L from public.records where user_id = uid and not deleted group by kind) x $$;
create or replace function private.copy_all() returns int language plpgsql set search_path = '' as $$
declare u record; c int := 0; d date := (now() at time zone 'Europe/Oslo')::date;
begin
  for u in select user_id, max(rev) rev, count(*) filter (where not deleted) n from public.records group by user_id loop
    if u.n > 0 and u.rev > coalesce((select max(rev) from private.copies where user_id = u.user_id), -1) then
      insert into private.copies (user_id, day, rev, n, data) values (u.user_id, d, u.rev, u.n, private.copy_of(u.user_id))
        on conflict (user_id, day) do update set at = now(), rev = excluded.rev, n = excluded.n, data = excluded.data; c := c + 1;
    end if;
    delete from private.copies x where x.user_id = u.user_id and x.day not in (select day from private.copies where user_id = u.user_id order by day desc limit 14);
  end loop; return c;
end $$;
-- The owner sees and fetches only their own copies.
create or replace function public.my_copies() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'at', at, 'n', n) order by day desc), '[]') from private.copies where user_id = (select auth.uid()) $$;
create or replace function public.my_copy(d date) returns jsonb language sql stable security definer set search_path = '' as $$
  select data from private.copies where user_id = (select auth.uid()) and day = d $$;
revoke all on function private.copy_of(uuid), private.copy_all() from public, anon, authenticated;
revoke all on function public.my_copies(), public.my_copy(date) from public, anon, authenticated;
grant execute on function public.my_copies(), public.my_copy(date) to authenticated;
-- select cron.schedule('melbook-copies', '30 1 * * *', 'select private.copy_all()');

-- A connected website may keep a full copy too, but only if the owner switches it on for that website.
alter table public.links add column if not exists copy boolean not null default false;
grant update (copy) on public.links to authenticated;
do $do$
declare f text := pg_get_functiondef('public.site_event(text,jsonb)'::regprocedure);
begin
  if f like '%private.copy_of(uid)%' then return; end if;
  f := replace(f, 'return public.site_more(uid, p);', 'if p->>''t'' = ''copy'' then return case when l.copy then jsonb_build_object(''ok'', true, ''copy'', private.copy_of(uid)) else ''{"error":"copy is off"}''::jsonb end; end if; return public.site_more(uid, p);');
  if f not like '%private.copy_of(uid)%' then raise exception 'site_event not patched'; end if;
  execute f;
end $do$;
