create table public.transit_maps(
 id text primary key,owner uuid references public.profiles on delete cascade,title text not null check(length(trim(title)) between 1 and 100),
 layout jsonb not null default '{}' check(octet_length(layout::text)<=900000),created_at timestamptz not null default now());
insert into public.transit_maps(id,title) values
('grand-central','Grand Central Genre Grid (Main Hub)'),
('kev-shoegaze','@kev_shields_fan''s 90s Shoegaze Line'),
('olympia-94','1994 Olympia Indie Circuit');
create table public.transit_stops(id uuid primary key default gen_random_uuid(),map_id text not null references public.transit_maps on delete cascade,member uuid not null default auth.uid() references public.profiles on delete cascade,anchor text not null check(length(anchor)<=100),line text not null check(line in ('pink','blue','green','amber')),x real not null check(x between 0 and 100),y real not null check(y between 0 and 100),artist text not null check(length(trim(artist)) between 1 and 100),album text not null check(length(trim(album)) between 1 and 100),connection text not null check(length(trim(connection)) between 1 and 300));
create table public.transit_cosigns(stop_id uuid references public.transit_stops on delete cascade,member uuid default auth.uid() references public.profiles on delete cascade,primary key(stop_id,member));
create table public.metro_stamps(member uuid default auth.uid() references public.profiles on delete cascade,map_id text references public.transit_maps on delete cascade,primary key(member,map_id));
alter table public.transit_maps enable row level security;
alter table public.transit_stops enable row level security;
alter table public.transit_cosigns enable row level security;
alter table public.metro_stamps enable row level security;
revoke all on public.transit_maps,public.transit_stops,public.transit_cosigns,public.metro_stamps from public,anon,authenticated;
grant select,insert on public.transit_maps,public.transit_stops,public.metro_stamps to authenticated;
grant select on public.transit_cosigns to authenticated;
create policy map_read on public.transit_maps for select to authenticated using(true);
create policy map_create on public.transit_maps for insert to authenticated with check(owner=auth.uid());
create policy stop_read on public.transit_stops for select to authenticated using(true);
create policy propose on public.transit_stops for insert to authenticated with check(member=auth.uid());
create policy signatures on public.transit_cosigns for select to authenticated using(true);
create policy pass_read on public.metro_stamps for select to authenticated using(member=auth.uid());
create policy stamp on public.metro_stamps for insert to authenticated with check(member=auth.uid());
create function public.cosign_station(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.transit_stops where id=target and member<>auth.uid() for update;
 if not found then raise exception 'Only other collectors can cosign this station.';end if;
 if (select count(*) from public.transit_cosigns where stop_id=target)>=3 then return;end if;
 insert into public.transit_cosigns values(target,auth.uid()) on conflict do nothing;
end $$;
create table public.mystery_entries(month date not null,member uuid references public.profiles on delete cascade,buddy uuid references public.profiles on delete set null,
 clue text not null check(length(trim(clue)) between 1 and 200),sent boolean not null default false,review text references public.threads on delete set null,primary key(month,member),check(member<>buddy));
alter table public.mystery_entries enable row level security;
revoke all on public.mystery_entries from public,anon,authenticated;
grant select on public.mystery_entries to authenticated;
create policy swap_pair on public.mystery_entries for select to authenticated using(auth.uid() in (member,buddy));
create function public.mystery_action(op text,entry_month date,detail text default '') returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); current_month date:=date_trunc('month',now() at time zone 'UTC')::date; peer uuid; e public.mystery_entries; topic text; body jsonb; handle text;
begin
 perform pg_advisory_xact_lock(830112);
 select * into e from public.mystery_entries where month=entry_month and member=me;
 if op='join' then
 if entry_month<>current_month then raise exception 'Registration is open for the current month.';end if;
 if e.member is not null then return;end if;
 select m.member into peer from public.mystery_entries m join public.buddies b on b.accepted and ((b.requester=me and b.recipient=m.member) or (b.recipient=me and b.requester=m.member))
 where m.month=current_month and m.buddy is null and m.member<>me order by random() limit 1;
 insert into public.mystery_entries(month,member,buddy,clue) values(current_month,me,peer,trim(detail));
 if peer is not null then update public.mystery_entries set buddy=me where month=current_month and member=peer;end if;
 elsif e.member is null then raise exception 'Entry unavailable.';
 elsif op='leave' and e.buddy is null then delete from public.mystery_entries where month=entry_month and member=me;
 elsif op='sent' and e.buddy is not null then update public.mystery_entries set sent=true where month=entry_month and member=me;
 elsif op='review' and e.review is null and exists(select 1 from public.mystery_entries where month=entry_month and member=e.buddy and sent) then
 if length(trim(detail)) not between 1 and 4000 then raise exception 'Write your unboxing review.';end if;
 select username into handle from public.profiles where id=me;topic:=gen_random_uuid()::text;
 body:=jsonb_build_object('id',topic,'author',handle,'crate','c/BlindRatings','title','Dollar-bin unboxing · '||to_char(entry_month,'Mon YYYY'),'body',trim(detail),'type','standard','tagType','REVIEW','upvotes',0,'comments','[]'::jsonb,'timestamp','Unboxing');
 insert into public.threads(id,user_id,crate,title,body,payload) values(topic,me,'c/BlindRatings',body->>'title',body->>'body',body);
 update public.mystery_entries set review=topic where month=entry_month and member=me;
 else raise exception 'This action is unavailable for this swap.';end if;
end $$;
revoke all on function public.cosign_station(uuid),public.mystery_action(text,date,text) from public,anon;
grant execute on function public.cosign_station(uuid),public.mystery_action(text,date,text) to authenticated;
create table public.trade_pins(id uuid primary key default gen_random_uuid(),member uuid not null default auth.uid() references public.profiles on delete cascade,kind text not null check(kind in ('Holy grail','Spare parts')),title text not null check(length(trim(title)) between 1 and 120),terms text not null check(length(trim(terms)) between 1 and 500),copies text[] not null default '{}' check(cardinality(copies)<=10),created_at timestamptz not null default now());
alter table public.trade_pins enable row level security;
revoke all on public.trade_pins from public,anon,authenticated;
grant select,insert,delete on public.trade_pins to authenticated;
create policy pin_board on public.trade_pins for select to authenticated using(true);
create policy pin_new on public.trade_pins for insert to authenticated with check(member=auth.uid());
create policy pin_remove on public.trade_pins for delete to authenticated using(member=auth.uid());
