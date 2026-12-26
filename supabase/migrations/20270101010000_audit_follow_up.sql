-- Two details of the audit fixes, found while testing them.

-- Opening a visible profile's image is for everyone; listing someone's folder
-- isn't, even when that would only show the images in use.
drop policy "Images of visible profiles can be read" on storage.objects;
create policy "Images of visible profiles can be opened" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'profile-images'
    and (select storage.allow_only_operation('object.get_authenticated'))
    and (select private.profile_image_shown(name))
  );

-- Someone who reported a person's content doesn't decide about the person
-- either while that report is open.
do $$
declare
  before text;
  after text;
begin
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderate_target';
  after := replace(before,
    'where r.reporter_id = me and r.target_type = p_type and r.target_id = p_id
      and r.status in',
    'where r.reporter_id = me
      and ((r.target_type = p_type and r.target_id = p_id)
        or (p_type = ''profile'' and r.target_owner_id = p_id))
      and r.status in');
  if after = before then raise exception 'moderate_target isn''t as expected'; end if;
  execute after;
end;
$$;
