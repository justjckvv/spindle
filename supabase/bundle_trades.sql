create or replace function public.desk_card(s public.shelf_items) returns jsonb language sql immutable set search_path='' as $$
select jsonb_build_object('id',s.id,'artist',s.artist,'title',s.album,'format',s.format,'condition',s.condition,'pressing',s.payload->>'pressing','notes',case when jsonb_array_length(coalesce(s.payload->'findings','[]'))>0 then nullif(concat_ws(' · ',nullif(s.payload->>'notes',''),nullif((select string_agg(f,', ') from jsonb_array_elements_text(s.payload->'findings') f),'')),'') else s.payload->>'notes' end,'cover',s.payload->>'cover','discogsId',s.payload->>'discogsId','year',s.payload->>'year')
$$;
create function public.desk_bundle_action(desk_id uuid,peer uuid,op text,expected int,give_ids text[],get_ids text[],note text,shipping text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); d public.desk_offers; mine jsonb; theirs jsonb; entry jsonb; own_card jsonb; peer_card jsonb;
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
   own_card:=case when me=d.maker then d.maker_copy else d.buddy_copy end;
   peer_card:=case when me=d.maker then d.buddy_copy else d.maker_copy end;
   if op='accept' then
     give_ids:=array[own_card->>'id']||array(select x->>'id' from jsonb_array_elements(own_card->'extras') x);
     get_ids:=array[peer_card->>'id']||array(select x->>'id' from jsonb_array_elements(peer_card->'extras') x);
     shipping:=coalesce(own_card->>'shipping','');
   end if;
   if coalesce(cardinality(give_ids),0) not between 1 and 10 or coalesce(cardinality(get_ids),0) not between 1 and 10 or length(coalesce(shipping,''))>200 then raise exception 'Choose 1–10 copies per side and a short shipping note.';end if;
   perform 1 from public.shelf_items where id=any(give_ids||get_ids) order by id for update;
   select (cards->0) || case when jsonb_array_length(cards)>1 then jsonb_build_object('extras',cards-0) else '{}'::jsonb end into mine from
     (select jsonb_agg(card order by array_position(give_ids,card->>'id')) cards from public.desk_inventory(peer) where owner_id=me and card->>'id'=any(give_ids) having count(*)=cardinality(give_ids)) t;
   select (cards->0) || case when jsonb_array_length(cards)>1 then jsonb_build_object('extras',cards-0) else '{}'::jsonb end into theirs from
     (select jsonb_agg(card order by array_position(get_ids,card->>'id')) cards from public.desk_inventory(peer) where owner_id=peer and card->>'id'=any(get_ids) having count(*)=cardinality(get_ids)) t;
   if mine is null or theirs is null then raise exception 'A copy is no longer available for trade.';end if;
   if trim(coalesce(shipping,''))<>'' then mine:=mine||jsonb_build_object('shipping',trim(shipping));theirs:=theirs||jsonb_build_object('shipping',trim(shipping));end if;
   if op='accept' and (mine is distinct from (case when me=d.maker then d.maker_copy else d.buddy_copy end) or theirs is distinct from (case when me=d.maker then d.buddy_copy else d.maker_copy end)) then raise exception 'Copy details changed. Counter with the updated details before accepting.';end if;
   if op='counter' and trim(coalesce(note,''))='' and mine=(case when me=d.maker then d.maker_copy else d.buddy_copy end) and theirs=(case when me=d.maker then d.buddy_copy else d.maker_copy end) then raise exception 'Change a copy or add a counter note.';end if;
   d.maker_copy:=case when me=d.maker then mine else theirs end;d.buddy_copy:=case when me=d.maker then theirs else mine end;
   d.turn_id:=peer;
   if op='accept' then
     insert into public.desk_reserved select copy_id,desk_id from unnest(give_ids||get_ids) as copy_id;
     update public.shelf_items set open_to_trade=false,payload=jsonb_set(payload,'{openToTrade}','false') where id=any(give_ids||get_ids);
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

revoke all on function public.desk_bundle_action(uuid,uuid,text,int,text[],text[],text,text) from public,anon,authenticated;
grant execute on function public.desk_bundle_action(uuid,uuid,text,int,text[],text[],text,text) to authenticated;
create or replace function public.desk_action(desk_id uuid,peer uuid,op text,expected int,give_id text,get_id text,note text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.desk_offers where id=desk_id and (maker_copy?'extras' or buddy_copy?'extras' or maker_copy?'shipping')) then raise exception 'Reload Spindle to review all bundle terms.';end if;
 perform public.desk_bundle_action(desk_id,peer,op,expected,array[give_id],array[get_id],note,'');
end $$;
