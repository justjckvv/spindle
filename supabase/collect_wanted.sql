create function public.collect_wanted(wanted_id text, grade text default 'Ungraded', copy_notes text default '')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  wanted jsonb;
  copy jsonb;
  copy_id text := 'wanted:' || wanted_id;
begin
  if grade is null or grade not in ('Ungraded','M','NM','VG+','VG','G+','G','F','P') or length(coalesce(copy_notes,''))>4000 then
    raise exception 'Check the condition and copy notes.';
  end if;
  delete from public.wantlist_items where id=wanted_id and user_id=auth.uid() returning payload into wanted;
  if not found then
    select payload into copy from public.shelf_items where id=copy_id and user_id=auth.uid();
    if found then return copy; end if;
    raise exception 'This wanted release is no longer available.';
  end if;
  copy := (wanted - 'budget') || jsonb_build_object('id',copy_id,'condition',grade,'notes',trim(coalesce(copy_notes,'')),
    'value',null,'format',coalesce(nullif(wanted->>'format',''),'CD'),'openToTrade',false,'seed',coalesce(nullif(wanted->>'title',''),'disc'),
    'releaseId',case when wanted->>'discogsId' is not null then 'discogs-'||(wanted->>'discogsId') end);
  insert into public.shelf_items(id,user_id,artist,album,format,condition,open_to_trade,payload)
    values(copy_id,auth.uid(),copy->>'artist',copy->>'title',copy->>'format',grade,false,copy);
  return copy;
end $$;
revoke all on function public.collect_wanted(text,text,text) from public,anon;
grant execute on function public.collect_wanted(text,text,text) to authenticated;
