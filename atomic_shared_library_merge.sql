-- Atomic, row-locked merge for the shared game and media library settings.
-- Hosted Supabase migrations: atomic_shared_library_merge, clean_atomic_shared_library_merge.

create or replace function public.merge_library_array(existing jsonb, incoming jsonb, prefer_incoming boolean)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  with all_rows as (
    select elem, ord::bigint pos, case when prefer_incoming then 0 else 1 end priority,
           coalesce(elem->>'id',lower(elem->>'title'),md5(elem::text)) item_key
    from jsonb_array_elements(case when jsonb_typeof(existing)='array' then existing else '[]'::jsonb end) with ordinality e(elem,ord)
    union all
    select elem,1000000000::bigint+ord::bigint,
           case when prefer_incoming then 1 else 0 end,
           coalesce(elem->>'id',lower(elem->>'title'),md5(elem::text))
    from jsonb_array_elements(case when jsonb_typeof(incoming)='array' then incoming else '[]'::jsonb end) with ordinality e(elem,ord)
  ), chosen as (
    select item_key,min(pos) first_pos,(array_agg(elem order by priority desc,pos))[1] elem
    from all_rows group by item_key
  )
  select coalesce(jsonb_agg(elem order by first_pos),'[]'::jsonb) from chosen;
$$;

create or replace function public.merge_library_strings(existing jsonb, incoming jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  with all_values as (
    select value,ord::bigint pos from jsonb_array_elements_text(case when jsonb_typeof(existing)='array' then existing else '[]'::jsonb end) with ordinality e(value,ord)
    union all
    select value,1000000000::bigint+ord::bigint from jsonb_array_elements_text(case when jsonb_typeof(incoming)='array' then incoming else '[]'::jsonb end) with ordinality e(value,ord)
  )
  select coalesce(jsonb_agg(value order by first_pos),'[]'::jsonb)
  from (select value,min(pos) first_pos from all_values group by value) merged;
$$;

create or replace function public.merge_library_array_with_deletions(existing jsonb, incoming jsonb, prefer_incoming boolean, deleted jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  with all_rows as (
    select elem, ord::bigint pos, case when prefer_incoming then 0 else 1 end priority,
           coalesce(elem->>'id',lower(elem->>'title'),md5(elem::text)) item_key
    from jsonb_array_elements(case when jsonb_typeof(existing)='array' then existing else '[]'::jsonb end) with ordinality e(elem,ord)
    union all
    select elem,1000000000::bigint+ord::bigint,
           case when prefer_incoming then 1 else 0 end,
           coalesce(elem->>'id',lower(elem->>'title'),md5(elem::text))
    from jsonb_array_elements(case when jsonb_typeof(incoming)='array' then incoming else '[]'::jsonb end) with ordinality e(elem,ord)
  ), chosen as (
    select item_key,min(pos) first_pos,(array_agg(elem order by priority desc,pos))[1] elem
    from all_rows group by item_key
  ), removed as (
    select value from jsonb_array_elements_text(case when jsonb_typeof(deleted)='array' then deleted else '[]'::jsonb end)
  )
  select coalesce(jsonb_agg(elem order by first_pos) filter (where not exists(select 1 from removed where removed.value=chosen.item_key)),'[]'::jsonb)
  from chosen;
$$;

create or replace function public.merge_shared_library(p_key text,p_value jsonb,p_client_updated_at timestamptz default null)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_current jsonb;
  v_current_updated_at timestamptz;
  v_prefer_incoming boolean;
  v_merged jsonb;
  v_deleted jsonb;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_key not in ('game_library_v1','other_media_library_v1') then raise exception 'Unsupported shared library key' using errcode='22023'; end if;
  if jsonb_typeof(p_value)<>'object' then raise exception 'Library value must be a JSON object' using errcode='22023'; end if;

  insert into public.settings(user_id,key,value) values(v_uid,p_key,p_value) on conflict(user_id,key) do nothing;
  select value,updated_at into v_current,v_current_updated_at
  from public.settings where user_id=v_uid and key=p_key for update;

  v_prefer_incoming := p_client_updated_at is not null and p_client_updated_at>=v_current_updated_at;
  if v_prefer_incoming then v_merged:=coalesce(v_current,'{}'::jsonb)||p_value;
  else v_merged:=p_value||coalesce(v_current,'{}'::jsonb); end if;

  if p_key='game_library_v1' then
    v_deleted:=public.merge_library_strings(v_current->'deletedItems'->'games',p_value->'deletedItems'->'games');
    v_merged:=jsonb_set(v_merged,'{deletedItems,games}',v_deleted,true);
    v_merged:=jsonb_set(v_merged,'{games}',public.merge_library_array_with_deletions(v_current->'games',p_value->'games',v_prefer_incoming,v_deleted),true);
    v_merged:=jsonb_set(v_merged,'{shelves}',public.merge_library_strings(v_current->'shelves',p_value->'shelves'),true);
    v_merged:=jsonb_set(v_merged,'{customShelves}',public.merge_library_strings(v_current->'customShelves',p_value->'customShelves'),true);
  else
    v_deleted:=public.merge_library_strings(v_current->'deletedItems'->'books',p_value->'deletedItems'->'books');
    v_merged:=jsonb_set(v_merged,'{deletedItems,books}',v_deleted,true);
    v_merged:=jsonb_set(v_merged,'{books}',public.merge_library_array_with_deletions(v_current->'books',p_value->'books',v_prefer_incoming,v_deleted),true);
    v_deleted:=public.merge_library_strings(v_current->'deletedItems'->'films',p_value->'deletedItems'->'films');
    v_merged:=jsonb_set(v_merged,'{deletedItems,films}',v_deleted,true);
    v_merged:=jsonb_set(v_merged,'{films}',public.merge_library_array_with_deletions(v_current->'films',p_value->'films',v_prefer_incoming,v_deleted),true);
    v_deleted:=public.merge_library_strings(v_current->'deletedItems'->'albums',p_value->'deletedItems'->'albums');
    v_merged:=jsonb_set(v_merged,'{deletedItems,albums}',v_deleted,true);
    v_merged:=jsonb_set(v_merged,'{albums}',public.merge_library_array_with_deletions(v_current->'albums',p_value->'albums',v_prefer_incoming,v_deleted),true);
    v_merged:=jsonb_set(v_merged,'{shelvesByKind,books}',public.merge_library_strings(v_current->'shelvesByKind'->'books',p_value->'shelvesByKind'->'books'),true);
    v_merged:=jsonb_set(v_merged,'{shelvesByKind,films}',public.merge_library_strings(v_current->'shelvesByKind'->'films',p_value->'shelvesByKind'->'films'),true);
    v_merged:=jsonb_set(v_merged,'{shelvesByKind,albums}',public.merge_library_strings(v_current->'shelvesByKind'->'albums',p_value->'shelvesByKind'->'albums'),true);
  end if;

  update public.settings set value=v_merged,updated_at=clock_timestamp(),deleted_at=null
  where user_id=v_uid and key=p_key returning value into v_merged;
  return v_merged;
end;
$$;

revoke all on function public.merge_library_array(jsonb,jsonb,boolean) from public,anon;
revoke all on function public.merge_library_strings(jsonb,jsonb) from public,anon;
revoke all on function public.merge_library_array_with_deletions(jsonb,jsonb,boolean,jsonb) from public,anon;
revoke all on function public.merge_shared_library(text,jsonb,timestamptz) from public,anon;
grant execute on function public.merge_library_array(jsonb,jsonb,boolean) to authenticated;
grant execute on function public.merge_library_strings(jsonb,jsonb) to authenticated;
grant execute on function public.merge_library_array_with_deletions(jsonb,jsonb,boolean,jsonb) to authenticated;
grant execute on function public.merge_shared_library(text,jsonb,timestamptz) to authenticated;
