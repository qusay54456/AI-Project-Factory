-- Row Level Security test suite for public.projects.
--
-- HOW IT WORKS
-- Everything runs inside one DO block that creates two throwaway users, acts
-- as each of them (and as an anonymous visitor) by switching database role and
-- JWT claims, then ENDS WITH AN EXCEPTION ON PURPOSE. That exception rolls the
-- whole transaction back, so no test users or projects are ever left behind.
-- The report is returned in the error message.
--
-- HOW TO RUN
-- Paste this file into the Supabase SQL editor (or run it with psql) as the
-- `postgres` role. Read the "RLS TEST REPORT" in the resulting error message.
-- Every line should start with PASS; any FAIL line is a security regression.
--
-- It never touches existing data: it only inserts rows it creates itself, and
-- the final rollback discards even those.

do $test$
declare
  user_a    uuid := gen_random_uuid();
  user_b    uuid := gen_random_uuid();
  proj_a    uuid := gen_random_uuid();
  proj_b    uuid := gen_random_uuid();
  new_id    uuid;
  new_owner uuid;
  n         bigint;
  rc        integer;
  ts        timestamptz;
  txt       text;
  v_ok      boolean;
  report    text := '';
  total     integer;
  failures  integer;
begin
  ---------------------------------------------------------------------------
  -- Setup, as the migration owner (RLS bypassed): two users, one project each.
  ---------------------------------------------------------------------------
  insert into auth.users (id, aud, role, email) values
    (user_a, 'authenticated', 'authenticated', 'rls-test-a@example.invalid'),
    (user_b, 'authenticated', 'authenticated', 'rls-test-b@example.invalid');

  insert into public.projects (id, owner_id, name) values
    (proj_a, user_a, 'A original'),
    (proj_b, user_b, 'B original');

  ---------------------------------------------------------------------------
  -- Structure: RLS on, four policies, tight privileges, updated_at trigger.
  ---------------------------------------------------------------------------
  select relrowsecurity into v_ok
    from pg_class where oid = 'public.projects'::regclass;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'row level security is enabled on public.projects' || chr(10);

  select count(*) into n from pg_policies
    where schemaname = 'public' and tablename = 'projects';
  report := report || case when n = 4 then 'PASS  ' else 'FAIL  ' end
    || 'exactly four policies exist' || chr(10);

  v_ok := has_table_privilege('authenticated', 'public.projects', 'SELECT')
      and has_table_privilege('authenticated', 'public.projects', 'INSERT')
      and has_table_privilege('authenticated', 'public.projects', 'UPDATE')
      and has_table_privilege('authenticated', 'public.projects', 'DELETE');
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'signed-in role has select, insert, update and delete' || chr(10);

  v_ok := not has_table_privilege('authenticated', 'public.projects', 'TRUNCATE')
      and not has_table_privilege('authenticated', 'public.projects', 'REFERENCES')
      and not has_table_privilege('authenticated', 'public.projects', 'TRIGGER');
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'signed-in role lacks truncate, references and trigger' || chr(10);

  v_ok := not has_table_privilege('anon', 'public.projects', 'SELECT')
      and not has_table_privilege('anon', 'public.projects', 'INSERT')
      and not has_table_privilege('anon', 'public.projects', 'UPDATE')
      and not has_table_privilege('anon', 'public.projects', 'DELETE');
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'anonymous role has no privileges on projects' || chr(10);

  select exists (
    select 1 from pg_trigger
    where tgrelid = 'public.projects'::regclass
      and tgname = 'projects_set_updated_at'
      and not tgisinternal
  ) into v_ok;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'updated_at trigger is installed' || chr(10);

  ---------------------------------------------------------------------------
  -- Anonymous visitor: no access at all.
  ---------------------------------------------------------------------------
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  v_ok := false;
  begin
    select count(*) into n from public.projects;
  exception when insufficient_privilege then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'anonymous visitor cannot read projects' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name, owner_id) values ('anon attempt', user_a);
  exception when insufficient_privilege then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'anonymous visitor cannot create projects' || chr(10);

  reset role;

  ---------------------------------------------------------------------------
  -- User A, signed in.
  ---------------------------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text, true);

  select count(*) into n from public.projects;
  report := report || case when n = 1 then 'PASS  ' else 'FAIL  ' end
    || 'user A sees exactly one project' || chr(10);

  select count(*) into n from public.projects where id = proj_a;
  report := report || case when n = 1 then 'PASS  ' else 'FAIL  ' end
    || 'user A can see their own project' || chr(10);

  select count(*) into n from public.projects where id = proj_b;
  report := report || case when n = 0 then 'PASS  ' else 'FAIL  ' end
    || 'user A cannot see user B project' || chr(10);

  insert into public.projects (name) values ('A second')
    returning id, owner_id into new_id, new_owner;
  report := report || case when new_owner = user_a then 'PASS  ' else 'FAIL  ' end
    || 'insert without owner_id makes the caller the owner' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name, owner_id) values ('spoofed owner', user_b);
  exception when insufficient_privilege then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'user A cannot create a project owned by user B' || chr(10);

  update public.projects set name = 'hijacked' where id = proj_b;
  get diagnostics rc = row_count;
  report := report || case when rc = 0 then 'PASS  ' else 'FAIL  ' end
    || 'user A cannot update user B project (0 rows affected)' || chr(10);

  update public.projects set name = 'A renamed' where id = proj_a;
  get diagnostics rc = row_count;
  report := report || case when rc = 1 then 'PASS  ' else 'FAIL  ' end
    || 'user A can update their own project' || chr(10);

  v_ok := false;
  begin
    update public.projects set owner_id = user_b where id = proj_a;
  exception when insufficient_privilege then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'user A cannot give their project to another owner' || chr(10);

  update public.projects
    set name = 'A renamed again', updated_at = '2001-01-01 00:00:00+00'
    where id = proj_a;
  select updated_at into ts from public.projects where id = proj_a;
  report := report || case when ts > '2020-01-01'::timestamptz then 'PASS  ' else 'FAIL  ' end
    || 'trigger overrides a client-supplied updated_at' || chr(10);

  delete from public.projects where id = proj_b;
  get diagnostics rc = row_count;
  report := report || case when rc = 0 then 'PASS  ' else 'FAIL  ' end
    || 'user A cannot delete user B project (0 rows affected)' || chr(10);

  delete from public.projects where id = new_id;
  get diagnostics rc = row_count;
  report := report || case when rc = 1 then 'PASS  ' else 'FAIL  ' end
    || 'user A can delete their own project' || chr(10);

  -- Constraints (the owner defaults to A, so RLS passes and the CHECKs fire).
  v_ok := false;
  begin
    insert into public.projects (name) values ('   ');
  exception when check_violation then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'blank project name is rejected' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name) values (repeat('x', 121));
  exception when check_violation then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'project name over 120 characters is rejected' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name, status) values ('Valid name', 'published');
  exception when check_violation then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'unknown project status is rejected' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name, description) values ('Valid name', repeat('d', 2001));
  exception when check_violation then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'description over 2000 characters is rejected' || chr(10);

  v_ok := false;
  begin
    truncate public.projects;
  exception when insufficient_privilege then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'signed-in user cannot truncate the table' || chr(10);

  reset role;

  ---------------------------------------------------------------------------
  -- User B, signed in: confirm A's attempts changed nothing.
  ---------------------------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.projects;
  report := report || case when n = 1 then 'PASS  ' else 'FAIL  ' end
    || 'user B still sees exactly their one project' || chr(10);

  select name into txt from public.projects where id = proj_b;
  report := report || case when txt = 'B original' then 'PASS  ' else 'FAIL  ' end
    || 'user B project was not modified by user A' || chr(10);

  select count(*) into n from public.projects where id = proj_a;
  report := report || case when n = 0 then 'PASS  ' else 'FAIL  ' end
    || 'user B cannot see user A project' || chr(10);

  reset role;

  ---------------------------------------------------------------------------
  -- A token with no user id behaves like nobody.
  ---------------------------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);

  select count(*) into n from public.projects;
  report := report || case when n = 0 then 'PASS  ' else 'FAIL  ' end
    || 'token without a user id sees no projects' || chr(10);

  v_ok := false;
  begin
    insert into public.projects (name) values ('no user');
  exception when others then v_ok := true;
  end;
  report := report || case when v_ok then 'PASS  ' else 'FAIL  ' end
    || 'token without a user id cannot create projects' || chr(10);

  reset role;

  ---------------------------------------------------------------------------
  -- Deleting a user removes only that user's projects.
  ---------------------------------------------------------------------------
  delete from auth.users where id = user_a;

  select count(*) into n from public.projects where owner_id = user_a;
  report := report || case when n = 0 then 'PASS  ' else 'FAIL  ' end
    || 'deleting a user removes their projects' || chr(10);

  select count(*) into n from public.projects where id = proj_b;
  report := report || case when n = 1 then 'PASS  ' else 'FAIL  ' end
    || 'other users projects are unaffected by that deletion' || chr(10);

  ---------------------------------------------------------------------------
  -- Report, then fail on purpose so everything above is rolled back.
  ---------------------------------------------------------------------------
  total    := length(report) - length(replace(report, chr(10), ''));
  failures := (length(report) - length(replace(report, 'FAIL  ', ''))) / 6;

  raise exception using message = format(
    'RLS TEST REPORT (all changes rolled back)%s%s%s%s of %s checks passed - %s',
    chr(10), report, chr(10), total - failures, total,
    case when failures = 0 then 'ALL PASSED'
         else failures || ' FAILED' end
  );
end
$test$;
