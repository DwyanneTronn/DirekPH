-- Row Level Security test: user B must not see or touch anything of user A, and the limits must hold.
-- Runs in one transaction and rolls back. Works in the Supabase SQL editor or on the local stub database.
begin;

do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pa uuid; n int; oid1 uuid;
begin
  insert into auth.users (id, email) values (a, 'rls-a@test.local'), (b, 'rls-b@test.local');
  assert (select count(*) from public.profiles where id in (a, b)) = 2, 'profile rows must be created for new users';

  -- ---- act as user A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.projects (user_id, title) values (a, 'A project') returning id into pa;
  insert into public.clips (project_id, storage_path, duration_sec) values (pa, a || '/' || pa || '/x.mp4', 5);
  insert into public.reference_videos (project_id, storage_path) values (pa, a || '/' || pa || '/r.mp4');
  insert into public.jobs (project_id) values (pa);
  assert (select count(*) from public.projects) = 1, 'A sees own project';
  assert (select count(*) from public.styles) = 5, 'A can read the 5 preset styles';

  -- A may not claim a project for someone else
  begin
    insert into public.projects (user_id, title) values (b, 'spoofed');
    raise exception 'LEAK: A created a project owned by B';
  exception when insufficient_privilege then null; end;

  -- A may not mark their own job as done (only the worker can)
  begin
    insert into public.jobs (project_id, status, progress) values (pa, 'done', 100);
    raise exception 'LEAK: A inserted a finished job';
  exception when insufficient_privilege then null; end;
  update public.jobs set status = 'done' where project_id = pa;
  get diagnostics n = row_count;
  assert n = 0, 'A must not be able to update jobs';

  -- limits: clips are at most 60 s, 6 per project; references 3 per project
  begin
    insert into public.clips (project_id, storage_path, duration_sec) values (pa, 'p/toolong', 75);
    raise exception 'LIMIT: a 75 second clip was accepted';
  exception when check_violation then null; end;
  for i in 1..5 loop
    insert into public.clips (project_id, storage_path, duration_sec) values (pa, 'p/' || i, 5);
  end loop;
  begin
    insert into public.clips (project_id, storage_path, duration_sec) values (pa, 'p/7', 5);
    raise exception 'LIMIT: a 7th clip was accepted';
  exception when raise_exception then
    if sqlerrm like 'LIMIT:%' then raise; end if;
  end;
  for i in 1..2 loop
    insert into public.reference_videos (project_id, storage_path) values (pa, 'r/' || i);
  end loop;
  begin
    insert into public.reference_videos (project_id, storage_path) values (pa, 'r/4');
    raise exception 'LIMIT: a 4th reference was accepted';
  exception when raise_exception then
    if sqlerrm like 'LIMIT:%' then raise; end if;
  end;

  -- A's file in storage
  insert into storage.objects (bucket_id, name) values ('raw-clips', a || '/' || pa || '/x.mp4');

  -- ---- act as user B
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  assert (select count(*) from public.projects) = 0, 'LEAK: B can see A''s projects';
  assert (select count(*) from public.clips) = 0, 'LEAK: B can see A''s clips';
  assert (select count(*) from public.reference_videos) = 0, 'LEAK: B can see A''s references';
  assert (select count(*) from public.jobs) = 0, 'LEAK: B can see A''s jobs';
  assert (select count(*) from public.profiles where id = a) = 0, 'LEAK: B can see A''s profile';
  assert (select count(*) from storage.objects) = 0, 'LEAK: B can see A''s files';

  update public.projects set title = 'hacked' where id = pa;
  get diagnostics n = row_count;
  assert n = 0, 'LEAK: B updated A''s project';
  delete from public.projects where id = pa;
  get diagnostics n = row_count;
  assert n = 0, 'LEAK: B deleted A''s project';
  begin
    insert into public.clips (project_id, storage_path, duration_sec) values (pa, 'b/evil', 5);
    raise exception 'LEAK: B added a clip to A''s project';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.jobs (project_id) values (pa);
    raise exception 'LEAK: B queued a job on A''s project';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('raw-clips', a || '/' || pa || '/evil.mp4');
    raise exception 'LEAK: B uploaded into A''s storage folder';
  exception when insufficient_privilege then null; end;

  -- ---- delete_my_account removes the user and cascades their data (checked as A)
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.delete_my_account();
  reset role;
  assert not exists (select 1 from auth.users where id = a), 'account was not deleted';
  assert not exists (select 1 from public.projects where id = pa), 'projects must cascade on account delete';
  assert exists (select 1 from auth.users where id = b), 'B must be untouched';

  raise notice 'RLS OK: isolation, job lock-down, limits and account deletion all passed';
end $$;

rollback;
