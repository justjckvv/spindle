create table public.inbox_events (
 id bigint generated always as identity primary key,
 recipient uuid not null references public.profiles on delete cascade,
 actor uuid not null references public.profiles on delete cascade,
 kind text not null check(kind in ('trade','im','buddy','forum')),
 target text not null, summary text not null, detail text not null default '',
 happened_at timestamptz not null default now(),is_read boolean not null default false,
 decision text, check(recipient<>actor)
);
create index inbox_by_member on public.inbox_events(recipient,happened_at desc,id desc);
alter table public.inbox_events enable row level security;
revoke all on public.inbox_events from public,anon,authenticated;
grant select,update(is_read) on public.inbox_events to authenticated;
create policy inbox_owner_read on public.inbox_events for select using(recipient=auth.uid());
create policy inbox_owner_mark on public.inbox_events for update using(recipient=auth.uid()) with check(recipient=auth.uid());
create function public.inbox_capture() returns trigger language plpgsql security definer set search_path='' as $$
declare parent public.threads; last_event jsonb; prior jsonb; other uuid; actor_id uuid; action_label text; details text;
begin
 if tg_table_name='messages' then
  if new.sender_id<>new.recipient_id then insert into public.inbox_events(recipient,actor,kind,target,summary,detail) values(new.recipient_id,new.sender_id,'im',new.id::text,'Sent you a private message',left(new.body,500));end if;
 elsif tg_table_name='comments' then
  select * into parent from public.threads where id=new.thread_id;
  if parent.user_id<>new.user_id then insert into public.inbox_events(recipient,actor,kind,target,summary,detail) values(parent.user_id,new.user_id,'forum',parent.id,'Replied to '||left(parent.title,160),left(new.body,500));end if;
 elsif tg_table_name='buddies' then
  if tg_op='INSERT' and not new.accepted then
   insert into public.inbox_events(recipient,actor,kind,target,summary) values(new.recipient,new.requester,'buddy',new.id::text,'Wants to add you as a buddy');
  elsif tg_op='DELETE' then
   update public.inbox_events set decision=case when auth.uid()=old.recipient then 'Declined' else 'Closed' end,is_read=true where kind='buddy' and target=old.id::text and decision is null;
  elsif tg_op='UPDATE' and new.accepted then update public.inbox_events set decision='Accepted',is_read=true where kind='buddy' and target=new.id::text;end if;
 elsif tg_table_name='desk_offers' then
  last_event:=new.history->-1;prior:=new.history->-2;actor_id:=(last_event->>'by')::uuid;other:=case when actor_id=new.maker then new.buddy else new.maker end;
  action_label:=case last_event->>'action' when 'send' then 'Sent a trade offer' when 'counter' then 'Countered your trade offer' when 'accept' then 'Accepted your trade offer' when 'withdraw' then 'Withdrew the trade offer' when 'decline' then 'Declined the trade offer' else 'Confirmed the physical exchange' end;
  details:=concat_ws(' ⇄ ',new.maker_copy->>'title',new.buddy_copy->>'title');
  if last_event->>'action'='counter' then
   select string_agg(concat_ws(' · ',prior->k->>'title',prior->k->>'pressing',prior->k->>'condition')||' → '||concat_ws(' · ',last_event->k->>'title',last_event->k->>'pressing',last_event->k->>'condition'),E'\n') into details from unnest(array['maker_copy','buddy_copy']) k where prior->k is distinct from last_event->k;
  end if;
  insert into public.inbox_events(recipient,actor,kind,target,summary,detail) values(other,actor_id,'trade',new.id::text,action_label,left(concat_ws(E'\n',details,nullif(last_event->>'note','')),1200));
 end if;
 return null;
end $$;
revoke all on function public.inbox_capture() from public,anon,authenticated;
create trigger inbox_message after insert on public.messages for each row execute function public.inbox_capture();
create trigger inbox_comment after insert on public.comments for each row execute function public.inbox_capture();
create trigger inbox_buddy after insert or update of accepted or delete on public.buddies for each row execute function public.inbox_capture();
create trigger inbox_trade after insert or update of revision on public.desk_offers for each row execute function public.inbox_capture();
insert into public.inbox_events(recipient,actor,kind,target,summary,detail,happened_at,is_read)
 select recipient_id,sender_id,'im',id::text,'Sent you a private message',left(body,500),created_at,true from public.messages where sender_id<>recipient_id
 union all select t.user_id,c.user_id,'forum',t.id,'Replied to '||left(t.title,160),left(c.body,500),c.created_at,true from public.comments c join public.threads t on t.id=c.thread_id where c.user_id<>t.user_id;
insert into public.inbox_events(recipient,actor,kind,target,summary) select recipient,requester,'buddy',id::text,'Wants to add you as a buddy' from public.buddies where not accepted;
alter publication supabase_realtime add table public.inbox_events;
