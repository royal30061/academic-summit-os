-- =====================================================================
-- Academic Summit - carryovers can attend lower-level classes + the 5-digit code lives 60 seconds
-- Run ONCE in the Supabase SQL editor AFTER sql/25 (and your own sql/26). Safe to re-run.
--
-- 1) CARRYOVERS. sql/25 refuses a student whose level differs from the class level. A 200-level student who owes a 100-level
--    course would be refused in that 100-level class. New rule for the LEVEL check only (university / faculty / department checks are unchanged):
--      allowed when the class level equals the student's level, OR
--      the class is at a LOWER level than the student AND the class's course is one the student carries over or is registered for.
--    A student can NEVER enter a class at a HIGHER level than their own.
--    "Carries over" = the course is in the student's Carryover Register, which the app builds from the results they uploaded
--    (any course with a score under 40 that they have not since passed). The app sends those codes to the server (sync_my_carryovers).
--    The mark is flagged attendance.is_carryover so the lecturer can see it.
--    Both lists are reported by the student's own app, so a student could claim a carryover they do not have. They can only use it to
--    attend LOWER-level classes of that exact course, and the lecturer sees the flag. That is a limit of self-reported results.
-- 2) CODE LIFE. The 5-digit code now lives app_settings 'code_life_s' seconds (default 60, allowed 20 to 300). start_session is patched
--    in place from whatever definition your database currently has, replacing its fixed 90 seconds. If it cannot find the 90-second
--    text it changes nothing and says so (a NOTICE).
-- NOT verified by executing it against a database here. Checks at the bottom.
-- =====================================================================
begin;

create table if not exists public.student_carryovers (
  student_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  updated_at timestamptz not null default now(),
  primary key (student_id, code)
);
alter table public.student_carryovers enable row level security;     -- no policies: reachable only through the function below

create or replace function public.sync_my_carryovers(p_codes text[])
returns void language plpgsql security definer set search_path to 'public' as $function$
declare i integer; c text;
begin
  if auth.uid() is null then return; end if;
  if public.att_is_lecturer() then return; end if;
  delete from public.student_carryovers where student_id = auth.uid();
  for i in 1 .. least(coalesce(array_length(p_codes, 1), 0), 40) loop
    c := upper(regexp_replace(coalesce(p_codes[i], ''), '\s', '', 'g'));
    if c ~ '^[A-Z]{2,6}[0-9]{3,4}[A-Z]?$' then
      insert into public.student_carryovers (student_id, code) values (auth.uid(), c) on conflict do nothing;
    end if;
  end loop;
end $function$;
revoke execute on function public.sync_my_carryovers(text[]) from public, anon;
grant  execute on function public.sync_my_carryovers(text[]) to authenticated;

alter table public.attendance add column if not exists is_carryover boolean not null default false;

-- returns one row: why = NULL when allowed (otherwise the sentence for the student), carry = true when allowed only as a carryover
create or replace function public.att_cohort_check(p_student uuid, p_lecturer uuid, p_level text, p_course text)
returns table (why text, carry boolean) language plpgsql stable security definer set search_path to 'public' as $function$
declare
  su text; sf text; sd text; sl text; lu text; lf text; ld text; cl text;
  cc text := upper(regexp_replace(coalesce(p_course, ''), '\s', '', 'g'));
  lower_class boolean := false;
begin
  select public.att_norm(uni), public.att_norm(faculty), public.att_norm(program), regexp_replace(coalesce(level, ''), '\D', '', 'g')
    into su, sf, sd, sl from public.profiles where id = p_student;
  select public.att_norm(uni), public.att_norm(faculty), public.att_norm(program)
    into lu, lf, ld from public.profiles where id = p_lecturer;
  cl := regexp_replace(coalesce(p_level, ''), '\D', '', 'g');

  if public.att_setting('cohort_uni_enforced') and coalesce(su, '') <> '' and coalesce(lu, '') <> '' and su <> lu then
    return query select 'This class is for students of another university.'::text, false; return;
  end if;
  if public.att_setting('cohort_faculty_enforced') and coalesce(sf, '') <> '' and coalesce(lf, '') <> '' and sf <> lf then
    return query select 'This class is for students of another faculty.'::text, false; return;
  end if;
  if public.att_setting('cohort_dept_enforced') and coalesce(sd, '') <> '' and coalesce(ld, '') <> '' and sd <> ld then
    return query select 'This class is for students of another department.'::text, false; return;
  end if;

  if public.att_setting('cohort_level_enforced') and cl <> '' then
    if coalesce(sl, '') = '' then
      return query select 'Your level is not set on your profile. Open Profile, set your level, then mark again.'::text, false; return;
    end if;
    if sl <> cl then
      lower_class := case when cl ~ '^[0-9]{1,4}$' and sl ~ '^[0-9]{1,4}$' then (cl::integer < sl::integer) else false end;
      if lower_class and cc <> '' and (
           exists (select 1 from public.student_carryovers x where x.student_id = p_student and x.code = cc)
        or exists (select 1 from public.student_courses y where y.student_id = p_student and y.code = cc)) then
        return query select null::text, true; return;                                   -- a carryover attending its lower-level class
      end if;
      return query select ('This class is for ' || cl || ' level students. Your profile says ' || sl || ' level.'
        || case when lower_class then ' If this is a carryover, upload your result so the course appears in your Carryover Register, then try again.' else '' end)::text, false;
      return;
    end if;
  end if;
  return query select null::text, false;
end $function$;
revoke execute on function public.att_cohort_check(uuid, uuid, text, text) from public, anon;

-- keeps working for the check you ran before (no course given, so no carryover exception)
create or replace function public.att_cohort_why(p_student uuid, p_lecturer uuid, p_level text)
returns text language sql stable security definer set search_path to 'public' as
$$ select (public.att_cohort_check(p_student, p_lecturer, p_level, null)).why $$;

create or replace function public.att_cohort_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_lid uuid := new.lecturer_id; v_lvl text := new.class_level; v_why text; v_carry boolean;
begin
  if coalesce(new.method, 'code') = 'manual' then return new; end if;
  if auth.uid() is null or auth.uid() is distinct from new.student_id then return new; end if;
  if v_lid is null then select s.lecturer_id into v_lid from public.sessions s where s.id = new.session_id; end if;
  if v_lvl is null then select s.class_level into v_lvl from public.sessions s where s.id = new.session_id; end if;
  if v_lid is null then return new; end if;
  select c.why, c.carry into v_why, v_carry from public.att_cohort_check(new.student_id, v_lid, v_lvl, new.course_code) c;
  if v_why is not null then raise exception '%', v_why; end if;
  new.is_carryover := coalesce(v_carry, false);
  return new;
end $function$;

create or replace function public.qa_cohort_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_lid uuid; v_lvl text; v_course text; v_why text;
begin
  if auth.uid() is null or auth.uid() is distinct from new.student then return new; end if;
  select q.lecturer, q.class_level, q.course into v_lid, v_lvl, v_course from public.qa_sessions q where q.id = new.session_id;
  if v_lid is null then return new; end if;
  select c.why into v_why from public.att_cohort_check(new.student, v_lid, v_lvl, v_course) c;
  if v_why is not null then raise exception '%', v_why; end if;
  return new;
end $function$;

-- ---------- 5-digit code life ----------
insert into public.app_settings (key, value, num_value) values ('code_life_s', false, 60) on conflict (key) do nothing;

do $q$
declare r record; d text; n integer := 0;
begin
  for r in select p.oid as oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'public' and p.proname = 'start_session' loop
    d := pg_get_functiondef(r.oid);
    if position('interval ''90 seconds''' in d) > 0 then
      d := replace(d, 'interval ''90 seconds''', 'make_interval(secs => greatest(least(public.att_num(''code_life_s'', 60), 300), 20))');
      execute d; n := n + 1;
    end if;
  end loop;
  raise notice 'start_session patched: % definition(s). 0 means it was already changed or has a different shape; nothing was altered.', n;
end $q$;

commit;
notify pgrst, 'reload schema';

-- ---------------- checks (read-only) ----------------
-- code life:       select prosrc like '%code_life_s%' as patched from pg_proc where proname = 'start_session';      -- expect true
-- carryover test:  select * from public.att_cohort_check('<student uuid>', '<lecturer uuid>', '100', 'POS101');
--                  -- a 200-level student who has POS101 in student_carryovers/student_courses: why = NULL, carry = true. Without it: the sentence.
--                  -- a 200-level student against level 300: always the sentence (never allowed upwards).
-- change the life:  update public.app_settings set num_value = 45 where key = 'code_life_s';   -- seconds, 20 to 300
-- Undo carryovers: create or replace function public.att_cohort_why ... is unchanged; to drop the exception re-run sql/25 (restores the strict guard).
