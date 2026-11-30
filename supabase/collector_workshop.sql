alter table public.profiles add column mood text not null default '' check(mood in ('','♫','☾','♥','★','☕'));
create table public.bin_sightings(
 id uuid primary key default gen_random_uuid(), member uuid not null default auth.uid() references public.profiles on delete cascade,
 shop text not null check(length(trim(shop)) between 1 and 100), town text not null check(length(trim(town)) between 1 and 100),
 note text not null check(length(trim(note)) between 1 and 400), lat numeric not null check(lat between -90 and 90),
 lng numeric not null check(lng between -180 and 180),created_at timestamptz not null default now());
create table public.matrix_evidence(
 id uuid primary key default gen_random_uuid(),member uuid not null default auth.uid() references public.profiles on delete cascade,
 release_key text not null check(length(release_key) between 1 and 70),mark text not null check(length(trim(mark)) between 1 and 180),
 photo text check(length(photo)<300000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'));
alter table public.bin_sightings enable row level security;
alter table public.matrix_evidence enable row level security;
revoke all on public.bin_sightings, public.matrix_evidence from public,anon,authenticated;
grant select,insert,delete on public.bin_sightings,public.matrix_evidence to authenticated;
create policy read_bins on public.bin_sightings for select to authenticated using(true);
create policy post_bins on public.bin_sightings for insert to authenticated with check(member=auth.uid());
create policy remove_bins on public.bin_sightings for delete to authenticated using(member=auth.uid());
create policy read_matrix on public.matrix_evidence for select to authenticated using(true);
create policy post_matrix on public.matrix_evidence for insert to authenticated with check(member=auth.uid());
create policy remove_matrix on public.matrix_evidence for delete to authenticated using(member=auth.uid());
