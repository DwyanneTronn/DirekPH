-- v2 RLS: brand profiles, append-only EDL history, consent, training pairs, project-less jobs. Rolls back.
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pa uuid; n int; bp uuid;
begin
  insert into auth.users (id, email) values (a, 'v2-a@test.local'), (b, 'v2-b@test.local');
  insert into public.brand_profiles (user_id, name, source, config) values (null, 'Preset X', 'preset', '{}');   -- as superuser

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- brand profiles
  assert (select count(*) from public.brand_profiles) = 1, 'A sees the preset';
  insert into public.brand_profiles (user_id, name, source, config, is_default) values (a, 'Vlog', 'words', '{"x":1}', true) returning id into bp;
  begin insert into public.brand_profiles (user_id, name, source, config) values (a, 'Fake preset', 'preset', '{}');
        raise exception 'LEAK: user made a preset'; exception when insufficient_privilege then null; end;
  begin insert into public.brand_profiles (user_id, name, source, config) values (null, 'Global', 'manual', '{}');
        raise exception 'LEAK: user made a global profile'; exception when insufficient_privilege then null; end;
  begin insert into public.brand_profiles (user_id, name, source, config, is_default) values (a, 'Second default', 'manual', '{}', true);
        raise exception 'two defaults allowed'; exception when unique_violation then null; end;
  update public.brand_profiles set name = 'Hack' where user_id is null; get diagnostics n = row_count;
  assert n = 0, 'A must not edit presets';

  -- EDL history is append-only
  insert into public.projects (user_id, title) values (a, 'P') returning id into pa;
  insert into public.edl_versions (project_id, version, label, author, edl) values (pa, 2, 'user_v2', 'user', '{}');
  begin insert into public.edl_versions (project_id, version, label, author, edl) values (pa, 1, 'ai_v1', 'ai', '{}');
        raise exception 'LEAK: user wrote an ai version'; exception when insufficient_privilege then null; end;
  begin insert into public.edl_versions (project_id, version, label, author, edl) values (pa, 2, 'user_v2', 'user', '{}');
        raise exception 'overwrite allowed'; exception when unique_violation then null; end;
  update public.edl_versions set edl = '{"x":1}' where project_id = pa; get diagnostics n = row_count;
  assert n = 0, 'EDL versions must not be updatable';
  delete from public.edl_versions where project_id = pa; get diagnostics n = row_count;
  assert n = 0, 'EDL versions must not be deletable by users';

  -- consent + training pairs
  insert into public.user_settings (user_id, improve_direk) values (a, true);
  begin insert into public.user_settings (user_id, improve_direk) values (b, true);
        raise exception 'LEAK: A set B consent'; exception when insufficient_privilege then null; end;
  begin insert into public.training_pairs (user_id, project_id, ai_edl, final_edl) values (a, pa, '{}', '{}');
        raise exception 'LEAK: user wrote training data directly'; exception when insufficient_privilege then null; end;

  -- project-less jobs (brand analysis)
  insert into public.jobs (kind, params) values ('brand_from_words', '{"words":"chill"}');
  begin insert into public.jobs (kind, user_id) values ('brand_from_words', b);
        raise exception 'LEAK: job for someone else'; exception when insufficient_privilege then null; end;

  -- ---- user B sees none of it
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.brand_profiles) = 1, 'B sees only the preset';
  assert (select count(*) from public.edl_versions) = 0, 'B sees no EDLs';
  assert (select count(*) from public.jobs) = 0, 'B sees no jobs';
  assert (select count(*) from public.user_settings) = 0, 'B sees no settings';
  delete from public.brand_profiles where id = bp; get diagnostics n = row_count;
  assert n = 0, 'B cannot delete the profile of A';
  raise notice 'RLS v2 OK';
end $$;
rollback;
