-- Keep an owner-scoped snapshot of every changed shared library document.
create schema if not exists private;

create table if not exists private.library_revisions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  library_key text not null check (library_key in ('game_library_v1','other_media_library_v1')),
  value jsonb not null,
  source_updated_at timestamptz not null,
  archived_at timestamptz not null default clock_timestamp()
);

alter table private.library_revisions enable row level security;
drop policy if exists library_revisions_owner_select on private.library_revisions;
create policy library_revisions_owner_select on private.library_revisions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists library_revisions_owner_insert on private.library_revisions;
create policy library_revisions_owner_insert on private.library_revisions
  for insert to authenticated with check ((select auth.uid()) = user_id);

grant usage on schema private to authenticated;
grant select, insert on private.library_revisions to authenticated;

create or replace function public.capture_shared_library_revision()
returns trigger language plpgsql security definer
set search_path = '' as $
begin
  if old.key in ('game_library_v1','other_media_library_v1')
     and old.value is distinct from new.value then
    insert into private.library_revisions(user_id,library_key,value,source_updated_at)
    values(old.user_id,old.key,old.value,old.updated_at);
  end if;
  return new;
end;
$;
revoke all on function public.capture_shared_library_revision() from public, anon, authenticated;

drop trigger if exists capture_shared_library_revision on public.settings;
create trigger capture_shared_library_revision after update on public.settings
for each row execute function public.capture_shared_library_revision();
