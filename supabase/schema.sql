-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- One table holds every record. Row level security means each account can only ever see and change its own rows.

create sequence if not exists public.records_rev;

create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind    text not null check (kind in ('settings','ingredient','packaging','product','event','order','sale','move','done','money','asset','log','clean','pay','todo')),
  id      text not null check (length(id) between 1 and 120),
  data    jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and length(data::text) < 60000),
  deleted boolean not null default false,
  rev     bigint not null default nextval('public.records_rev'),
  primary key (user_id, kind, id)
);
create index if not exists records_user_rev on public.records (user_id, rev);

-- The server numbers every change, so devices can ask "what is new since number X".
-- A deleted record keeps only its id: the content is wiped. A deleted date also keeps which website market it was, so the website does not add it again.
create or replace function public.records_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.rev := nextval('public.records_rev');
  if new.deleted then
    new.data := '{}'::jsonb;
    if tg_op = 'UPDATE' and new.kind = 'event' and coalesce(old.data->>'site', '') <> '' then new.data := jsonb_build_object('site', left(old.data->>'site', 80)); end if;
  end if;
  return new;
end $$;
revoke all on function public.records_stamp() from public, anon, authenticated;

drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

alter table public.records enable row level security;
alter table public.records force row level security;

drop policy if exists "own rows: read" on public.records;
drop policy if exists "own rows: add" on public.records;
drop policy if exists "own rows: change" on public.records;
create policy "own rows: read"   on public.records for select to authenticated using (user_id = (select auth.uid()));
create policy "own rows: add"    on public.records for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own rows: change" on public.records for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;
revoke all on sequence public.records_rev from anon, authenticated;
grant usage on sequence public.records_rev to authenticated;

-- Lets people delete their account and everything in it from inside the app.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
