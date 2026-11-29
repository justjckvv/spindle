create table public.desk_offers (
 id uuid primary key, maker uuid not null references public.profiles on delete cascade,
 buddy uuid not null references public.profiles on delete cascade, turn_id uuid not null,
 status text not null check(status in ('pending','accepted','declined','withdrawn','completed')),
 maker_copy jsonb not null,buddy_copy jsonb not null,revision int not null,
 history jsonb not null, maker_done boolean not null default false,buddy_done boolean not null default false,
 updated_at timestamptz not null default now(),check(maker<>buddy)
);
create unique index desk_pending_pair on public.desk_offers(least(maker,buddy),greatest(maker,buddy)) where status='pending';
create table public.desk_reserved(copy_id text primary key,offer_id uuid not null references public.desk_offers on delete cascade);
alter table public.desk_offers enable row level security;
alter table public.desk_reserved enable row level security;
revoke all on public.desk_offers,public.desk_reserved from anon,authenticated,public;
grant select on public.desk_offers to authenticated;
create policy own_desk on public.desk_offers for select using(auth.uid() in(maker,buddy));

create function public.desk_card(s public.shelf_items) returns jsonb language sql immutable set search_path='' as $$
select jsonb_build_object('id',s.id,'artist',s.artist,'title',s.album,'format',s.format,'condition',s.condition,'pressing',s.payload->>'pressing','notes',s.payload->>'notes','cover',s.payload->>'cover','discogsId',s.payload->>'discogsId','year',s.payload->>'year')
$$;
create function public.desk_inventory(peer uuid) returns table(owner_id uuid,card jsonb) language sql stable security definer set search_path='' as $$
select s.user_id,public.desk_card(s) from public.shelf_items s where s.user_id in(auth.uid(),peer) and s.open_to_trade
and not exists(select 1 from public.desk_reserved d where d.copy_id=s.id)
and exists(select 1 from public.buddies b where b.accepted and ((b.requester=auth.uid() and b.recipient=peer) or (b.recipient=auth.uid() and b.requester=peer))) order by s.artist,s.album,s.id
$$;
create function public.desk_action(desk_id uuid,peer uuid,op text,expected int,give_id text,get_id text,note text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); d public.desk_offers; mine jsonb; theirs jsonb; entry jsonb;
begin
 if peer is null or me is null or me=peer or char_length(coalesce(note,''))>500 then raise exception 'Invalid trade details.';end if;
 perform pg_advisory_xact_lock(hashtext(least(me,peer)::text),hashtext(greatest(me,peer)::text));
 select * into d from public.desk_offers where id=desk_id for update;
 if op='send' then
   if d.id is not null then raise exception 'Offer already exists. Refresh the desk.';end if;
   d.id:=desk_id;d.maker:=me;d.buddy:=peer;d.revision:=0;d.history:='[]';d.status:='pending';d.maker_done:=false;d.buddy_done:=false;
 else
   if d.id is null or not ((d.maker=me and d.buddy=peer) or (d.buddy=me and d.maker=peer)) then raise exception 'Trade unavailable.';end if;
   if d.revision is distinct from expected then raise exception 'This offer changed. Review it again.';end if;
   if op='complete' then
     if d.status<>'accepted' then raise exception 'An accepted offer is required.';end if;
   elsif d.status<>'pending' or (op='withdraw' and d.turn_id=me) or (op<>'withdraw' and d.turn_id<>me) then raise exception 'This action is unavailable on this turn.';end if;
 end if;
 if op in('send','counter','accept') then
   if op='accept' then give_id:=case when me=d.maker then d.maker_copy else d.buddy_copy end->>'id';get_id:=case when me=d.maker then d.buddy_copy else d.maker_copy end->>'id';end if;
   perform 1 from public.shelf_items where id in(give_id,get_id) order by id for update;
   select card into mine from public.desk_inventory(peer) where owner_id=me and card->>'id'=give_id;
   select card into theirs from public.desk_inventory(peer) where owner_id=peer and card->>'id'=get_id;
   if mine is null or theirs is null then raise exception 'A copy is no longer available for trade.';end if;
   if op='accept' and (mine is distinct from (case when me=d.maker then d.maker_copy else d.buddy_copy end) or theirs is distinct from (case when me=d.maker then d.buddy_copy else d.maker_copy end)) then raise exception 'Copy details changed. Counter with the updated details before accepting.';end if;
   if op='counter' and trim(coalesce(note,''))='' and mine=(case when me=d.maker then d.maker_copy else d.buddy_copy end) and theirs=(case when me=d.maker then d.buddy_copy else d.maker_copy end) then raise exception 'Change a copy or add a counter note.';end if;
   d.maker_copy:=case when me=d.maker then mine else theirs end;d.buddy_copy:=case when me=d.maker then theirs else mine end;
   d.turn_id:=peer;
   if op='accept' then
     insert into public.desk_reserved values(give_id,desk_id),(get_id,desk_id);
     update public.shelf_items set open_to_trade=false,payload=jsonb_set(payload,'{openToTrade}','false') where id in(give_id,get_id);
     d.status:='accepted';
   end if;
 elsif op='withdraw' then d.status:='withdrawn';
 elsif op='decline' then d.status:='declined';
 elsif op='complete' then
   if me=d.maker then d.maker_done:=true;else d.buddy_done:=true;end if;
   if d.maker_done and d.buddy_done then
     d.status:='completed';delete from public.desk_reserved where offer_id=desk_id;
     insert into public.trade_receipts(sender,recipient,terms,confirmed) values(d.maker,d.buddy,left((d.maker_copy->>'title')||' ⇄ '||(d.buddy_copy->>'title'),240),true);
   end if;
 else raise exception 'Unknown trade action.';end if;
 entry:=jsonb_build_object('by',me,'action',op,'at',now(),'note',trim(coalesce(note,'')),'maker_copy',d.maker_copy,'buddy_copy',d.buddy_copy);
 d.history:=d.history||jsonb_build_array(entry);
 if op='send' then
   insert into public.desk_offers(id,maker,buddy,turn_id,status,maker_copy,buddy_copy,revision,history) values(d.id,me,peer,peer,d.status,d.maker_copy,d.buddy_copy,1,d.history);
 else
   update public.desk_offers set turn_id=d.turn_id,status=d.status,maker_copy=d.maker_copy,buddy_copy=d.buddy_copy,revision=d.revision+1,history=d.history,maker_done=d.maker_done,buddy_done=d.buddy_done,updated_at=now() where id=d.id;
 end if;
end $$;
revoke all on function public.desk_card(public.shelf_items),public.desk_inventory(uuid),public.desk_action(uuid,uuid,text,int,text,text,text) from public,anon,authenticated;
grant execute on function public.desk_inventory(uuid),public.desk_action(uuid,uuid,text,int,text,text,text) to authenticated;
