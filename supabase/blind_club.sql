create table public.blind_sessions(id uuid primary key default gen_random_uuid(),host uuid not null references public.profiles on delete cascade,artist text not null,title text not null,tracks jsonb not null,starts timestamptz not null,ends timestamptz not null);
create table public.blind_scores(session_id uuid references public.blind_sessions on delete cascade,member uuid references public.profiles on delete cascade,score int not null check(score between 1 and 10),primary key(session_id,member));
alter table public.blind_sessions enable row level security;
alter table public.blind_scores enable row level security;
revoke all on public.blind_sessions,public.blind_scores from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('blind-audio','blind-audio',false,30000000,array['audio/wav']);
create policy blind_upload on storage.objects for insert to authenticated with check(bucket_id='blind-audio' and (storage.foldername(name))[1]=auth.uid()::text);
create function public.blind_asset(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blind_sessions s,jsonb_array_elements(s.tracks) t where t->>'path'=path)
$$;
create policy blind_listen on storage.objects for select to authenticated using(bucket_id='blind-audio' and (public.blind_asset(name) or (storage.foldername(name))[1]=auth.uid()::text));
create policy blind_cleanup on storage.objects for delete to authenticated using(bucket_id='blind-audio' and (storage.foldername(name))[1]=auth.uid()::text and not public.blind_asset(name));
create function public.start_blind(artist_name text,album_name text,playlist jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare t jsonb; seconds integer:=0; start_at timestamptz:=now()+interval '15 seconds'; sid uuid;
begin
 perform pg_advisory_xact_lock(23973452);
 if exists(select 1 from public.blind_sessions where ends>now()) then raise exception 'A listening club is already in session.';end if;
 if coalesce(length(trim(artist_name)),0) not between 1 and 140 or coalesce(length(trim(album_name)),0) not between 1 and 140 or jsonb_typeof(playlist) is distinct from 'array' or jsonb_array_length(playlist) not between 1 and 16 then raise exception 'Enter album details and 1–16 tracks.';end if;
 for t in select * from jsonb_array_elements(playlist) loop
 if (t->>'path') is null or split_part(t->>'path','/',1)<>auth.uid()::text or coalesce((t->>'seconds')::int,0) not between 1 and 600 or not exists(select 1 from storage.objects where bucket_id='blind-audio' and name=t->>'path') then raise exception 'Invalid audio track.';end if;
 seconds:=seconds+(t->>'seconds')::int;
 end loop;
 insert into public.blind_sessions(host,artist,title,tracks,starts,ends) values(auth.uid(),trim(artist_name),trim(album_name),playlist,start_at,start_at+make_interval(secs=>seconds)) returning id into sid;return sid;
end $$;
create function public.blind_state() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'starts',s.starts,'ends',s.ends,'clock',now(),'tracks',s.tracks,'host',s.host,'mine',(select score from public.blind_scores where session_id=s.id and member=auth.uid()),'reveal',case when now()>=s.ends then jsonb_build_object('artist',s.artist,'title',s.title,'average',(select round(avg(score),1) from public.blind_scores where session_id=s.id),'votes',(select count(*) from public.blind_scores where session_id=s.id)) end)
 from public.blind_sessions s order by s.starts desc limit 1
$$;
create function public.blind_vote(session uuid,rating int) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.blind_sessions where id=session and starts<=now() and ends>now() and host<>auth.uid()) then raise exception 'Voting is open to listeners during playback.';end if;
 insert into public.blind_scores values(session,auth.uid(),rating) on conflict(session_id,member) do update set score=excluded.score;
end $$;
revoke all on function public.blind_asset(text),public.start_blind(text,text,jsonb),public.blind_state(),public.blind_vote(uuid,int) from public,anon;
grant execute on function public.blind_asset(text),public.start_blind(text,text,jsonb),public.blind_state(),public.blind_vote(uuid,int) to authenticated;
