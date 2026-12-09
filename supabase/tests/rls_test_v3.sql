-- v3 RLS: autosave drafts are private to the project owner. Rolls back.
begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pa uuid; n int;
begin
  insert into auth.users (id, email) values (a, 'v3-a@test.local'), (b, 'v3-b@test.local');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.projects (user_id, title) values (a, 'P') returning id into pa;
  insert into public.edl_drafts (project_id, edl) values (pa, '{"v":1}');
  update public.edl_drafts set edl = '{"v":2}' where project_id = pa;                 -- drafts ARE overwritable
  assert (select (edl->>'v')::int from public.edl_drafts where project_id = pa) = 2, 'draft overwritten';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.edl_drafts) = 0, 'B sees no drafts';
  begin insert into public.edl_drafts (project_id, edl) values (pa, '{}');
        raise exception 'LEAK: B wrote a draft on A project'; exception when insufficient_privilege or unique_violation then null; end;
  update public.edl_drafts set edl = '{"hack":1}' where project_id = pa; get diagnostics n = row_count;
  assert n = 0, 'B cannot edit the draft of A';
  raise notice 'RLS v3 OK';
end $$;
rollback;
