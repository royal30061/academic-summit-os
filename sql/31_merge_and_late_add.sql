-- =====================================================================
-- Academic Summit - sql/31: merge classes run in the same time frame, and add names after a class
-- Run ONCE in the Supabase SQL editor AFTER sql/24, sql/27 and sql/29. Safe to re-run.
--
-- MERGE. A lecturer who re-started a class (code expired, rep re-issue, second device) has two sessions for ONE lecture.
--   merge_sessions(primary, [others]) links them (sessions.merged_into). Nothing is deleted. Rules enforced by the database:
--   same lecturer, same course, none cancelled or test, started within 3 hours of the primary (setting merge_window_hours),
--   same level, and no chains. A merged group counts as ONE class toward exam eligibility, and a student present in
--   any session of the group counts once. unmerge_session(child) undoes it.
-- ADD NAMES AFTER THE CLASS. lecturer_add_late(session, [matrics], reason) writes a 'manual' mark (the same kind the
--   rep "no phone" flow and add_manual write), tagged added_late, with who, when and the reason. Exports show it as manual.
--   A reason is required. Students already present anywhere in the group are skipped.
-- Re-created to be merge-aware: attendance_breakdown, clearance_report, my_classes, my_attendance_report.
--   my_attendance_report ALSO keeps its old behaviour for everything else (cancelled classes are still counted for students,
--   as before; only merging changes). clearance_report keeps every output field.
-- NOT run against a database here. Checks and undo are at the bottom.
-- =====================================================================
begin;

create or replace function public.att_course_key(p text)
returns text language sql immutable as
$$ select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')) $$;

alter table public.sessions   add column if not exists merged_into uuid references public.sessions(id) on delete set null;
alter table public.sessions   add column if not exists merged_at timestamptz;
alter table public.sessions   add column if not exists merged_by uuid;
alter table public.attendance add column if not exists added_late boolean not null default false;
alter table public.attendance add column if not exists added_by uuid;
alter table public.attendance add column if not exists added_at timestamptz;
alter table public.attendance add column if not exists added_note text;
create index if not exists sessions_merged_into_ix on public.sessions (merged_into) where merged_into is not null;

insert into public.app_settings (key, value, num_value) values ('merge_window_hours', false, 3) on conflict (key) do nothing;

-- ---------- merge ----------
create or replace function public.merge_sessions(p_primary uuid, p_ids uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare p public.sessions; v_hours integer := greatest(least(coalesce(public.att_num('merge_window_hours', 3), 3), 24), 1); v_n integer := 0; c public.sessions;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  select * into p from public.sessions where id = p_primary and lecturer_id = auth.uid();
  if not found then raise exception 'Class not found, or it is not yours'; end if;
  if p.merged_into is not null then raise exception 'That class is already merged into another one. Unmerge it first.'; end if;
  if p.cancelled_at is not null or coalesce(p.is_test, false) then raise exception 'Cancelled and test classes cannot be merged.'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Choose at least one class to merge in.'; end if;
  if array_length(p_ids, 1) > 10 then raise exception 'Merge at most 10 classes at a time.'; end if;
  for c in select * from public.sessions where id = any(p_ids) loop
    if c.id = p.id then raise exception 'A class cannot be merged into itself.'; end if;
    if c.lecturer_id is distinct from auth.uid() then raise exception 'One of the classes is not yours.'; end if;
    if public.att_course_key(c.course) <> public.att_course_key(p.course) then raise exception 'Only classes of the same course can be merged.'; end if;
    if c.cancelled_at is not null or coalesce(c.is_test, false) then raise exception 'Cancelled and test classes cannot be merged.'; end if;
    if c.merged_into is not null then raise exception 'One of the classes is already merged.'; end if;
    if exists (select 1 from public.sessions z where z.merged_into = c.id) then raise exception 'One of the classes already has classes merged into it.'; end if;
    if abs(extract(epoch from (c.created_at - p.created_at))) > v_hours * 3600 then
      raise exception 'Only classes started within % hours of each other can be merged.', v_hours;
    end if;
    if regexp_replace(coalesce(c.class_level, ''), '\D', '', 'g') is distinct from regexp_replace(coalesce(p.class_level, ''), '\D', '', 'g') then
      raise exception 'Only classes for the same level can be merged.';
    end if;
    update public.sessions set merged_into = p.id, merged_at = now(), merged_by = auth.uid() where id = c.id;
    insert into public.attendance_audit (session_id, actor_id, action, reason) values (c.id, auth.uid(), 'sessions_merged', p.id::text);
    v_n := v_n + 1;
  end loop;
  if v_n <> array_length(p_ids, 1) then raise exception 'One of the classes was not found.'; end if;   -- rolls the whole merge back
  return v_n;
end $function$;

create or replace function public.unmerge_session(p_child uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  update public.sessions set merged_into = null, merged_at = null, merged_by = null
   where id = p_child and lecturer_id = auth.uid() and merged_into is not null;
  if not found then raise exception 'That class is not merged, or it is not yours'; end if;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_child, auth.uid(), 'sessions_unmerged');
  return true;
end $function$;

-- ---------- add names after the class ----------
create or replace function public.lecturer_add_late(p_session uuid, p_matrics text[], p_note text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare s public.sessions; m text; v_m text; sid uuid; v_gid uuid; v_added int := 0; v_already int := 0; v_missing text[] := '{}'; v_note text := left(trim(coalesce(p_note, '')), 200);
        v_seen text[] := '{}';
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  if length(v_note) < 3 then raise exception 'Give a short reason (for example: arrived late). It is kept in the record.'; end if;
  select * into s from public.sessions where id = p_session and lecturer_id = auth.uid();
  if not found then raise exception 'Class not found, or it is not yours'; end if;
  if s.cancelled_at is not null then raise exception 'This class is cancelled. Restore it first.'; end if;
  if p_matrics is null or coalesce(array_length(p_matrics, 1), 0) = 0 then raise exception 'Enter at least one matric number.'; end if;
  if array_length(p_matrics, 1) > 200 then raise exception 'Add at most 200 names at a time.'; end if;
  v_gid := coalesce(s.merged_into, s.id);
  foreach m in array p_matrics loop
    v_m := upper(trim(coalesce(m, '')));
    if v_m = '' or v_m = any(v_seen) then continue; end if;
    v_seen := v_seen || v_m;
    sid := null;
    select pr.id into sid from public.profiles pr where upper(trim(coalesce(pr.matric, ''))) = v_m and pr.role = 'student' limit 1;
    if sid is null then v_missing := v_missing || v_m; continue; end if;
    if exists (select 1 from public.attendance a join public.sessions z on z.id = a.session_id
                where a.student_id = sid and coalesce(z.merged_into, z.id) = v_gid) then v_already := v_already + 1; continue; end if;
    insert into public.attendance (session_id, student_id, lecturer_id, course_code, class_level, method, in_range,
                                   added_late, added_by, added_at, added_note)
      values (s.id, sid, s.lecturer_id, public.att_course_key(s.course), s.class_level, 'manual', null, true, auth.uid(), now(), v_note)
      on conflict do nothing;
    if found then
      v_added := v_added + 1;
      insert into public.attendance_audit (session_id, student_id, actor_id, action, reason) values (s.id, sid, auth.uid(), 'late_add', v_note);
    else v_already := v_already + 1; end if;
  end loop;
  return jsonb_build_object('added', v_added, 'already', v_already, 'not_found', to_jsonb(v_missing));
end $function$;

-- ---------- per-class accounting, merge-aware ----------
create or replace function public.attendance_breakdown(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_course text; v_uni text; v_rows jsonb; v_counts jsonb; v_merged integer;
begin
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  select upper(regexp_replace(coalesce(s.course, ''), '\s', '', 'g')) into v_course
    from public.sessions s where s.id = p_session and s.lecturer_id = auth.uid();
  if v_course is null then raise exception 'Class not found, or it is not yours'; end if;
  select pr.uni into v_uni from public.profiles pr where pr.id = auth.uid();
  select count(*) into v_merged from public.sessions z where z.merged_into = p_session;

  with grp as (
    select z.id from public.sessions z where z.id = p_session or z.merged_into = p_session
  ), marked as (
    select distinct on (a.student_id) a.student_id, coalesce(a.method, 'code') as method, coalesce(a.geo_status, 'unconfirmed') as geo,
           a.distance_m, a.marked_at, a.added_late
      from public.attendance a where a.session_id in (select id from grp)
     order by a.student_id, (coalesce(a.method, 'code') = 'manual'), a.marked_at
  ), tried as (
    select distinct on (t.student_id) t.student_id, t.location_permission, t.reason, t.attempted_at
      from public.attendance_attempts t where t.session_id in (select id from grp) and t.outcome <> 'verified'
     order by t.student_id, t.attempted_at desc
  ), roster as (
    select sc.student_id from public.student_courses sc join public.profiles q on q.id = sc.student_id
     where sc.code = v_course and lower(trim(coalesce(q.uni, ''))) = lower(trim(coalesce(v_uni, '')))
    union select student_id from marked
    union select student_id from tried
  ), cat as (
    select r.student_id,
           case when m.student_id is not null then
                  case when m.method = 'manual' then 'lecturer_correction'
                       when m.method = 'ble' then 'ble_verified'
                       when m.geo = 'inside' then 'gps_in_range'
                       when m.geo = 'outside' then 'gps_outside'
                       when m.geo = 'disabled' then 'location_disabled'
                       else 'location_unconfirmed' end
                when t.student_id is not null then
                  case when t.location_permission in ('denied', 'unavailable') then 'location_disabled' else 'attempt_failed' end
                else 'no_attempt' end as category,
           m.method as via, m.geo, m.distance_m, m.marked_at, m.added_late, t.reason, t.attempted_at as tried_at
      from roster r
      left join marked m on m.student_id = r.student_id
      left join tried t on t.student_id = r.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'student_id', c.student_id, 'name', coalesce(p.name, ''), 'matric', coalesce(p.matric, ''),
           'category', c.category, 'method', c.via, 'geo_status', c.geo, 'distance_m', c.distance_m,
           'at', coalesce(c.marked_at, c.tried_at), 'reason', c.reason, 'added_late', coalesce(c.added_late, false)) order by p.matric, p.name), '[]'::jsonb)
    into v_rows
    from cat c join public.profiles p on p.id = c.student_id;

  select coalesce(jsonb_object_agg(z.k, z.n), '{}'::jsonb) into v_counts
    from (select e->>'category' as k, count(*) as n from jsonb_array_elements(v_rows) e group by 1) z;

  return jsonb_build_object('session_id', p_session, 'course', v_course, 'merged_count', v_merged, 'counts', v_counts, 'rows', v_rows);
end $function$;
revoke execute on function public.attendance_breakdown(uuid) from public, anon;
grant  execute on function public.attendance_breakdown(uuid) to authenticated;

-- ---------- exam clearance: a merged group is ONE class; a student present in any session of it counts once ----------
-- helper: the sessions that belong to a class that counts (valid primary, not cancelled/test, group reached the minimum size).
-- Not granted to app users: only the definer functions below call it.
create or replace function public.att_kept_groups(p_lecturer uuid, p_code text, p_min integer)
returns table (session_id uuid, gid uuid)
language sql stable security definer set search_path to 'public' as $function$
  with grp as (
    select s.id, coalesce(s.merged_into, s.id) as gid from public.sessions s
     where s.lecturer_id = p_lecturer and public.att_course_key(s.course) = p_code
       and s.cancelled_at is null and coalesce(s.is_test, false) = false
  )
  select g.id, g.gid from grp g
   where g.gid in (
     select g2.gid from grp g2 group by g2.gid
     having bool_or(g2.id = g2.gid)
        and (select count(distinct a.student_id) from public.attendance a
              where a.session_id in (select g3.id from grp g3 where g3.gid = g2.gid)) >= p_min)
$function$;
revoke execute on function public.att_kept_groups(uuid, text, integer) from public, anon, authenticated;

create or replace function public.clearance_report(p_course text, p_cutoff integer default 50)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_code text := upper(regexp_replace(coalesce(p_course, ''), '\s', '', 'g'));
  v_cut integer := least(greatest(coalesce(p_cutoff, 50), 0), 100);
  v_min integer := greatest(public.att_min_size(), 1);
  v_held integer; v_uni text; v_rows jsonb; v_id uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'lecturer') then raise exception 'Lecturers only'; end if;
  if v_code = '' then raise exception 'Choose a course'; end if;
  select pr.uni into v_uni from public.profiles pr where pr.id = auth.uid();

  select count(distinct k.gid) into v_held from public.att_kept_groups(auth.uid(), v_code, v_min) k;

  with per as (
    select distinct on (a.student_id, k.gid) a.student_id as sid, k.gid, coalesce(a.method, 'code') as method, a.geo_status
      from public.attendance a join public.att_kept_groups(auth.uid(), v_code, v_min) k on k.session_id = a.session_id
     order by a.student_id, k.gid, (coalesce(a.method, 'code') = 'manual'), a.marked_at
  ), people as (
    select per.sid from per
    union
    select sc.student_id from public.student_courses sc join public.profiles q on q.id = sc.student_id
     where sc.code = v_code and lower(trim(coalesce(q.uni, ''))) = lower(trim(coalesce(v_uni, '')))
  ), counted as (
    select p.id, coalesce(p.name, '') as nm, coalesce(p.matric, '') as mt,
           (select count(*) from per x where x.sid = p.id) as att,
           (select count(*) from per x where x.sid = p.id and x.method = 'ble') as n_ble,
           (select count(*) from per x where x.sid = p.id and x.method <> 'ble' and x.geo_status = 'inside') as n_in,
           (select count(*) from per x where x.sid = p.id and x.method <> 'ble' and x.geo_status = 'outside') as n_out,
           (select count(*) from per x where x.sid = p.id and x.geo_status in ('unconfirmed', 'disabled')) as n_unc,
           (select count(*) from per x where x.sid = p.id and x.method = 'manual') as n_man
      from public.profiles p where p.id in (select pe.sid from people pe)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', c.nm, 'matric', c.mt, 'attended', c.att, 'held', v_held,
           'pct', case when v_held > 0 then round(100.0 * c.att / v_held) else 0 end,
           'eligible', v_held > 0 and 100.0 * c.att >= v_cut * v_held,
           'ble', c.n_ble, 'gps_in', c.n_in, 'gps_out', c.n_out, 'unconfirmed', c.n_unc, 'manual', c.n_man) order by c.mt, c.nm), '[]'::jsonb)
    into v_rows from counted c;

  insert into public.exam_clearance_reports (lecturer_id, course, cutoff, held, rows)
    values (auth.uid(), v_code, v_cut, v_held, v_rows) returning id into v_id;
  return jsonb_build_object('id', v_id, 'course', v_code, 'cutoff', v_cut, 'held', v_held, 'rows', v_rows, 'generated_at', now());
end $function$;
revoke execute on function public.clearance_report(text, integer) from public, anon;
grant  execute on function public.clearance_report(text, integer) to authenticated;

-- ---------- "Your classes": merge info and group-wide present counts ----------
drop function if exists public.my_classes(integer);
create or replace function public.my_classes(p_limit integer default 60)
returns table (id uuid, course text, topic text, class_level text, created_at timestamptz, present integer,
               cancelled_at timestamptz, cancel_reason text, is_test boolean, merged_into uuid, merged_count integer, late_added integer)
language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  return query
    select s.id, s.course, s.topic, s.class_level, s.created_at,
           (select count(distinct a.student_id)::integer from public.attendance a
             where a.session_id = s.id or a.session_id in (select z.id from public.sessions z where z.merged_into = s.id)),
           s.cancelled_at, s.cancel_reason, coalesce(s.is_test, false), s.merged_into,
           (select count(*)::integer from public.sessions z where z.merged_into = s.id),
           (select count(*)::integer from public.attendance a
             where a.added_late and (a.session_id = s.id or a.session_id in (select z.id from public.sessions z where z.merged_into = s.id)))
      from public.sessions s
     where s.lecturer_id = auth.uid()
     order by s.created_at desc
     limit least(greatest(coalesce(p_limit, 60), 1), 200);
end $function$;
revoke execute on function public.my_classes(integer) from public, anon;
grant  execute on function public.my_classes(integer) to authenticated;

-- ---------- student's own record: a merged group is one class held, one mark ----------
create or replace function public.my_attendance_report(p_courses text[] default '{}')
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid(); v_uni text; v_min integer := greatest(public.att_min_size(), 1);
  v_pct integer; v_norm text[]; v_att text[];
  held jsonb := '[]'; marks jsonb := '[]'; heldq jsonb := '[]'; marksq jsonb := '[]';
begin
  if v_uid is null then raise exception 'Not logged in'; end if;
  select uni into v_uni from public.profiles where id = v_uid;
  v_pct := coalesce((select num_value from public.app_settings where key = 'attendance_pass_pct'), 70);

  select coalesce(array_agg(distinct upper(regexp_replace(s.course, '\s', '', 'g'))), '{}') into v_att
    from public.attendance a join public.sessions s on s.id = a.session_id where a.student_id = v_uid;
  v_norm := coalesce((select array_agg(upper(regexp_replace(x, '\s', '', 'g'))) from unnest(coalesce(p_courses, '{}')) x), '{}') || v_att;

  select coalesce(jsonb_agg(jsonb_build_object('course', k.c, 'at', k.at)), '[]') into held from (
    select upper(regexp_replace(s.course, '\s', '', 'g')) c, s.created_at at
      from public.sessions s join public.profiles lp on lp.id = s.lecturer_id
     where s.merged_into is null
       and upper(regexp_replace(s.course, '\s', '', 'g')) = any(v_norm)
       and (v_uni is null or lp.uni is null or lower(trim(lp.uni)) = lower(trim(v_uni)))
       and (select count(distinct a.student_id) from public.attendance a
             where a.session_id = s.id or a.session_id in (select z.id from public.sessions z where z.merged_into = s.id)) >= v_min
     order by s.created_at desc limit 2000) k;

  select coalesce(jsonb_agg(jsonb_build_object('course', m.c, 'topic', m.topic, 'at', m.at,
         'distance_m', m.distance_m, 'accuracy_m', m.accuracy_m, 'method', m.method, 'in_range', m.in_range, 'kind', 'code') order by m.at desc), '[]') into marks from (
    select * from (
      select distinct on (coalesce(s.merged_into, s.id))
             upper(regexp_replace(s.course, '\s', '', 'g')) c, s.topic, a.marked_at at, a.distance_m, a.accuracy_m,
             to_jsonb(a)->>'method' as method, (to_jsonb(a)->>'in_range')::boolean as in_range
        from public.attendance a join public.sessions s on s.id = a.session_id
       where a.student_id = v_uid
         and (select count(distinct a2.student_id) from public.attendance a2 join public.sessions s2 on s2.id = a2.session_id
               where coalesce(s2.merged_into, s2.id) = coalesce(s.merged_into, s.id)) >= v_min
       order by coalesce(s.merged_into, s.id), (coalesce(a.method, 'code') = 'manual'), a.marked_at) d
     order by d.at desc limit 500) m;

  begin
    select coalesce(jsonb_agg(jsonb_build_object('course', k.c, 'at', k.at)), '[]') into heldq from (
      select upper(regexp_replace(q.course, '\s', '', 'g')) c, (select min(m.marked_at) from public.qa_marks m where m.session_id = q.id) at
        from public.qa_sessions q join public.profiles lp on lp.id = q.lecturer
       where q.closed_at is not null
         and upper(regexp_replace(q.course, '\s', '', 'g')) = any(v_norm)
         and (v_uni is null or lp.uni is null or lower(trim(lp.uni)) = lower(trim(v_uni)))
         and (select count(*) from public.qa_marks m where m.session_id = q.id) >= v_min
       limit 2000) k;
    select coalesce(jsonb_agg(jsonb_build_object('course', m.c, 'topic', null, 'at', m.at,
           'distance_m', m.distance_m, 'accuracy_m', m.accuracy_m, 'method', 'qr', 'in_range', m.in_range, 'kind', 'qr') order by m.at desc), '[]') into marksq from (
      select upper(regexp_replace(q.course, '\s', '', 'g')) c, k.marked_at at, k.distance_m, k.accuracy_m, (to_jsonb(k)->>'in_range')::boolean as in_range
        from public.qa_marks k join public.qa_sessions q on q.id = k.session_id
       where k.student = v_uid and q.closed_at is not null
         and (select count(*) from public.qa_marks m2 where m2.session_id = q.id) >= v_min
       order by k.marked_at desc limit 500) m;
  exception when others then
    heldq := '[]'; marksq := '[]';
  end;

  return jsonb_build_object('pct', v_pct, 'held', held || heldq, 'marks', marks || marksq);
end $function$;
revoke execute on function public.my_attendance_report(text[]) from public, anon;
grant  execute on function public.my_attendance_report(text[]) to authenticated;

revoke execute on function public.merge_sessions(uuid, uuid[]), public.unmerge_session(uuid), public.lecturer_add_late(uuid, text[], text) from public, anon;
grant  execute on function public.merge_sessions(uuid, uuid[]), public.unmerge_session(uuid), public.lecturer_add_late(uuid, text[], text) to authenticated;

commit;
notify pgrst, 'reload schema';

-- ---------------- checks (read-only) ----------------
-- select proname from pg_proc where proname in ('merge_sessions','unmerge_session','lecturer_add_late','my_classes') order by 1;     -- expect 4
-- select count(*) from information_schema.columns where table_name = 'attendance' and column_name in ('added_late','added_by','added_at','added_note');  -- expect 4
-- select prosrc like '%att_kept_groups%' from pg_proc where proname = 'clearance_report';                                                   -- expect true
-- Undo (keeps data): update public.sessions set merged_into = null;  then re-run sql/24 (attendance_breakdown, clearance_report),
--   sql/29 (my_classes) and sql/04 (my_attendance_report).
