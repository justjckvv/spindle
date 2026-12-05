-- Apply as the database owner. The deployment operator assigns the first admin
-- by verified account UUID, never by editable screen name or JWT user metadata.
create schema spindle_moderation;
revoke all on schema spindle_moderation from public, anon, authenticated;
grant usage on schema spindle_moderation to anon, authenticated;

create table spindle_moderation.administrators (
  member_id uuid primary key references public.profiles(id) on delete cascade
);
create table spindle_moderation.bans (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  banned_by uuid not null,
  banned_at timestamptz not null default now()
);
create table spindle_moderation.actions (
  id bigint generated always as identity primary key,
  actor uuid not null,
  action text not null check (action in ('ban','unban','delete_thread','delete_reply','delete_im')),
  target text not null,
  happened_at timestamptz not null default now()
);
alter table spindle_moderation.administrators enable row level security;
alter table spindle_moderation.bans enable row level security;
alter table spindle_moderation.actions enable row level security;
revoke all on all tables in schema spindle_moderation from public, anon, authenticated;

create function spindle_moderation.is_banned() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from spindle_moderation.bans where member_id=(select auth.uid())) $$;

create function spindle_moderation.check_active() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if spindle_moderation.is_banned() then
    raise exception using errcode='42501', message='This SPINDLE account is banned.';
  end if;
end $$;

create function spindle_moderation.overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'administrators', coalesce((select jsonb_agg(member_id) from spindle_moderation.administrators), '[]'::jsonb),
    'banned', case when exists(select 1 from spindle_moderation.administrators where member_id=(select auth.uid()))
                   then coalesce((select jsonb_agg(member_id) from spindle_moderation.bans), '[]'::jsonb)
                   else '[]'::jsonb end
  ) where auth.uid() is not null and not spindle_moderation.is_banned()
$$;

create function spindle_moderation.act(action_name text, target_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  target_id uuid;
  changed integer;
begin
  if actor_id is null or spindle_moderation.is_banned()
     or not exists(select 1 from spindle_moderation.administrators a where a.member_id=actor_id)
    then raise exception using errcode='42501', message='Administrator access is required.'; end if;
  if target_key is null or char_length(target_key) not between 1 and 128
    then raise exception using errcode='22023', message='Invalid moderation target.'; end if;
  case action_name
    when 'ban', 'unban' then
      target_id := target_key::uuid;
      if exists(select 1 from spindle_moderation.administrators a where a.member_id=target_id)
        then raise exception using errcode='42501', message='Administrator accounts cannot be banned here.'; end if;
      if action_name='ban' then
        insert into spindle_moderation.bans(member_id,banned_by) values(target_id,actor_id)
        on conflict(member_id) do nothing;
      else
        delete from spindle_moderation.bans where member_id=target_id;
      end if;
    when 'delete_thread' then
      delete from public.threads where id=target_key;
    when 'delete_reply' then
      delete from public.comments where id=target_key::uuid;
    when 'delete_im' then
      delete from public.messages where id=target_key::uuid
        and actor_id in(sender_id,recipient_id);
    else
      raise exception using errcode='22023', message='Unknown moderation action.';
  end case;
  get diagnostics changed=row_count;
  if changed=0 then return false; end if;
  insert into spindle_moderation.actions(actor,action,target) values(actor_id,action_name,target_key);
  return true;
end $$;

create function public.spindle_moderation_overview() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select spindle_moderation.overview() $$;

create function public.spindle_moderate(action_name text,target_key text) returns boolean
language sql security invoker set search_path = ''
as $$ select spindle_moderation.act(action_name,target_key) $$;

revoke execute on all functions in schema spindle_moderation from public, anon, authenticated;
revoke execute on function public.spindle_moderation_overview(), public.spindle_moderate(text,text) from public, anon, authenticated;
grant execute on function spindle_moderation.is_banned(), spindle_moderation.check_active() to anon, authenticated, service_role;
grant execute on function spindle_moderation.overview(), spindle_moderation.act(text,text),
  public.spindle_moderation_overview(), public.spindle_moderate(text,text) to authenticated;
grant usage on schema spindle_moderation to service_role;

-- Restrictive policies preserve all existing participant/ownership checks.
-- They also cover the Realtime and GraphQL paths outside PostgREST.
do $$
declare t record;
begin
  for t in select tablename from pg_catalog.pg_tables where schemaname='public' and rowsecurity loop
    execute format('create policy spindle_active_account on public.%I as restrictive for all to authenticated using (not (select spindle_moderation.is_banned())) with check (not (select spindle_moderation.is_banned()))', t.tablename);
  end loop;
end $$;

-- Check signed-in REST/RPC calls before executing existing privileged RPCs.
-- Refuse to replace any unrelated pre-request hook.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_db_role_setting s, unnest(s.setconfig) c
    where s.setrole in (0, (select oid from pg_catalog.pg_roles where rolname='authenticator'))
       and (s.setdatabase=0 or s.setdatabase=(select oid from pg_catalog.pg_database where datname=current_database()))
       and c like 'pgrst.db_pre_request=%'
  ) then raise exception 'A PostgREST pre-request hook is already configured.'; end if;
end $$;
alter role authenticator set pgrst.db_pre_request to 'spindle_moderation.check_active';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
