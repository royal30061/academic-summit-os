-- =====================================================================
-- Academic Summit - class isolation: university > faculty > department > level
-- Run ONCE in the Supabase SQL editor AFTER 24. Safe to re-run.
--
-- PROBLEM THIS FIXES: the database stored the class level (sessions.class_level) but never compared it with the STUDENT's level.
-- A 200-level student could mark a 300-level class with the code, Bluetooth or QR. Nothing checked university, faculty or department either.
--
-- RULE (enforced on the server, so no app version can bypass it):
--   A student can mark a class only if their profile matches the lecturer's class on every field that BOTH sides have filled in:
--   university, faculty, department (profiles.program), and level (compared by its digits: "200", "200 Level" and "200L" all mean 200).
--   * The class LEVEL is the level the lecturer typed when starting the class.
--   * If the class has a level and the student's profile has no level, the mark is refused with a clear message.
--   * Blank university / faculty / department on either side is skipped, never a reason to refuse.
--   * Lecturer-entered manual marks are not checked (the lecturer is deliberately adding that student).
--   Each of the four checks can be switched off by the owner (see bottom). Wording differences in free-typed names are ignored
--   (case, spaces, punctuation), but "Political Science" and "Political Science and Public Administration" are DIFFERENT.
--
-- NOT verified by executing it against a database here. Use the checks at the bottom.
-- Known limit: a lecturer who teaches students from several departments (a service course) needs the department check switched off.
-- =====================================================================
begin;

insert into public.app_settings (key, value) values
  ('cohort_uni_enforced', true), ('cohort_faculty_enforced', true), ('cohort_dept_enforced', true), ('cohort_level_enforced', true)
  on conflict (key) do nothing;

alter table public.qa_sessions add column if not exists class_level text;

create or replace function public.att_norm(p text)
returns text language sql immutable as
$$ select regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '', 'g') $$;

-- returns NULL when the student may mark this lecturer's class, otherwise the sentence to show the student
create or replace function public.att_cohort_why(p_student uuid, p_lecturer uuid, p_level text)
returns text language plpgsql stable security definer set search_path to 'public' as $function$
declare
  su text; sf text; sd text; sl text; lu text; lf text; ld text; cl text;
begin
  select public.att_norm(uni), public.att_norm(faculty), public.att_norm(program), regexp_replace(coalesce(level, ''), '\D', '', 'g')
    into su, sf, sd, sl from public.profiles where id = p_student;
  select public.att_norm(uni), public.att_norm(faculty), public.att_norm(program)
    into lu, lf, ld from public.profiles where id = p_lecturer;
  cl := regexp_replace(coalesce(p_level, ''), '\D', '', 'g');

  if public.att_setting('cohort_uni_enforced') and coalesce(su, '') <> '' and coalesce(lu, '') <> '' and su <> lu then
    return 'This class is for students of another university.';
  end if;
  if public.att_setting('cohort_faculty_enforced') and coalesce(sf, '') <> '' and coalesce(lf, '') <> '' and sf <> lf then
    return 'This class is for students of another faculty.';
  end if;
  if public.att_setting('cohort_dept_enforced') and coalesce(sd, '') <> '' and coalesce(ld, '') <> '' and sd <> ld then
    return 'This class is for students of another department.';
  end if;
  if public.att_setting('cohort_level_enforced') and cl <> '' then
    if coalesce(sl, '') = '' then
      return 'Your level is not set on your profile. Open Profile, set your level, then mark again.';
    end if;
    if sl <> cl then
      return 'This class is for ' || cl || ' level students. Your profile says ' || sl || ' level.';
    end if;
  end if;
  return null;
end $function$;
revoke execute on function public.att_cohort_why(uuid, uuid, text) from public, anon;

-- code and Bluetooth marks land in public.attendance
create or replace function public.att_cohort_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_lid uuid := new.lecturer_id; v_lvl text := new.class_level; v_why text;
begin
  if coalesce(new.method, 'code') = 'manual' then return new; end if;                       -- a lecturer adding a student on purpose
  if auth.uid() is null or auth.uid() is distinct from new.student_id then return new; end if;
  if v_lid is null then select s.lecturer_id into v_lid from public.sessions s where s.id = new.session_id; end if;
  if v_lvl is null then select s.class_level into v_lvl from public.sessions s where s.id = new.session_id; end if;
  if v_lid is null then return new; end if;
  v_why := public.att_cohort_why(new.student_id, v_lid, v_lvl);
  if v_why is not null then raise exception '%', v_why; end if;
  return new;
end $function$;
drop trigger if exists att_cohort_guard on public.attendance;
create trigger att_cohort_guard before insert on public.attendance            -- sorts before att_stamp_* so it refuses first
  for each row execute function public.att_cohort_guard();

-- QR marks land in public.qa_marks (columns: session_id, student). The QR session carries its own level.
create or replace function public.set_qa_level(p_session uuid, p_level text)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  update public.qa_sessions set class_level = nullif(left(trim(coalesce(p_level, '')), 12), '')
   where id = p_session and lecturer = auth.uid();
end $function$;
revoke execute on function public.set_qa_level(uuid, text) from public, anon;
grant  execute on function public.set_qa_level(uuid, text) to authenticated;

create or replace function public.qa_cohort_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_lid uuid; v_lvl text; v_why text;
begin
  if auth.uid() is null or auth.uid() is distinct from new.student then return new; end if;
  select q.lecturer, q.class_level into v_lid, v_lvl from public.qa_sessions q where q.id = new.session_id;
  if v_lid is null then return new; end if;
  v_why := public.att_cohort_why(new.student, v_lid, v_lvl);
  if v_why is not null then raise exception '%', v_why; end if;
  return new;
end $function$;
do $q$ begin
  if to_regclass('public.qa_marks') is not null then
    execute 'drop trigger if exists qa_cohort_guard on public.qa_marks';
    execute 'create trigger qa_cohort_guard before insert on public.qa_marks for each row execute function public.qa_cohort_guard()';
  end if;
end $q$;

commit;
notify pgrst, 'reload schema';

-- ---------------- checks (read-only) ----------------
-- 1) installed:    select proname from pg_proc where proname in ('att_cohort_why','att_cohort_guard','qa_cohort_guard','set_qa_level','att_norm') order by 1;
-- 2) trigger order: select tgname from pg_trigger where tgrelid = 'public.attendance'::regclass and not tgisinternal order by tgname;   -- att_cohort_guard first
-- 3) try it, as yourself, with a student id and a lecturer id and a level:
--      select public.att_cohort_why('<student uuid>', '<lecturer uuid>', '300');     -- expect the sentence for a 200-level student, NULL for a 300-level one
-- 4) EARLIER MARKS that crossed levels (they are not removed by this migration). Lecturer by lecturer:
--      select a.session_id, a.class_level as class, p.level as student_level, p.name, p.matric
--        from public.attendance a join public.profiles p on p.id = a.student_id
--       where a.class_level is not null and regexp_replace(a.class_level,'\D','','g') <> regexp_replace(coalesce(p.level,''),'\D','','g');
-- Switch a check off:   update public.app_settings set value = false where key = 'cohort_dept_enforced';   -- or _uni_ / _faculty_ / _level_
-- Undo:  drop trigger if exists att_cohort_guard on public.attendance; drop trigger if exists qa_cohort_guard on public.qa_marks;
