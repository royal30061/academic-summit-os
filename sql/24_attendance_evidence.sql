-- =====================================================================
-- Academic Summit - attendance evidence, check-in window, cancelled classes, exam clearance 0-100% (UI: 0-70%)
-- Run ONCE in the Supabase SQL editor AFTER 15, 18 and 23. Safe to re-run. Run sql/23 first.
--
-- WHAT THIS CHANGES (read before running):
--  1. attendance.geo_status: inside | outside | unconfirmed | disabled | not_used. The verification METHOD (code / ble / qr / manual)
--     stays in attendance.method and is never overwritten.
--  2. BEHAVIOUR CHANGE: a Bluetooth mark is proximity evidence, not GPS. Before, ble_mark wrote in_range = true, so BLE students
--     looked "inside the GPS range". Now BLE marks get in_range = NULL and geo_status = 'not_used'. Existing BLE rows are corrected too.
--  3. attendance_attempts: every verified mark is logged by a trigger; failed attempts and the location-permission state are logged
--     by the app through record_attempt(). This is what lets the lecturer tell "location off" and "never tried" from "absent".
--  4. Check-in window: sessions.checkin_open_until. open_checkin_window(session, minutes) opens it (default 2 minutes). ble_mark and
--     mark_attendance refuse marks after it closes. If it was never opened the old behaviour applies, so nothing breaks before the
--     lecturer app is updated. Decided by the DATABASE clock, never the phone's.
--  5. Cancelled / test classes: cancel_session() and set_session_test(). They no longer count toward "classes held" in exam clearance.
--  6. clearance_report: cutoff accepted 0-100 (the new screen offers 0-70, default 50), excludes cancelled/test classes, and each
--     student row now carries a verification breakdown. All old fields are unchanged.
--  7. attendance_breakdown(session): the full accounting for one class, including students who never tried.
-- NOT verified by executing it against a database here. After running, use the checks at the bottom.
-- =====================================================================
begin;

-- ---------- 1. columns ----------
alter table public.attendance add column if not exists geo_status text;
alter table public.sessions   add column if not exists checkin_open_until timestamptz;
alter table public.sessions   add column if not exists cancelled_at timestamptz;
alter table public.sessions   add column if not exists cancel_reason text;
alter table public.sessions   add column if not exists is_test boolean not null default false;

do $q$ begin
  if to_regclass('public.qa_marks') is not null then
    alter table public.qa_marks add column if not exists geo_status text;
  end if;
end $q$;

-- ---------- 2. attempts + audit (no policies: reachable only through the functions below) ----------
create table if not exists public.attendance_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  lecturer_id uuid,
  course_code text,
  method text,
  outcome text not null,                    -- verified | started | rejected | error
  geo_status text,
  location_permission text,                 -- granted | denied | prompt | unavailable | unknown
  reason text,
  platform text,
  attempted_at timestamptz not null default now()
);
create index if not exists attendance_attempts_session_ix on public.attendance_attempts (session_id, student_id);
create index if not exists attendance_attempts_student_ix on public.attendance_attempts (student_id, attempted_at desc);
alter table public.attendance_attempts enable row level security;

create table if not exists public.attendance_audit (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions(id) on delete set null,
  student_id uuid,
  actor_id uuid,
  action text not null,                     -- window_opened | window_closed | session_cancelled | session_marked_test | correction
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists attendance_audit_session_ix on public.attendance_audit (session_id, created_at desc);
alter table public.attendance_audit enable row level security;

-- ---------- 3. evidence trigger (name starts with z so it runs AFTER att_stamp_in_range from sql/05 + 14) ----------
create or replace function public.att_stamp_zevidence()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_m text := coalesce(new.method, 'code');
begin
  if v_m = 'ble' then
    new.in_range := null;                   -- proximity by Bluetooth is not a GPS reading
    new.geo_status := 'not_used';
  elsif v_m = 'manual' then
    new.geo_status := coalesce(new.geo_status, 'not_used');
  elsif new.in_range is true then
    new.geo_status := 'inside';
  elsif new.in_range is false then
    new.geo_status := 'outside';
  elsif exists (select 1 from public.attendance_attempts t
                 where t.student_id = new.student_id and t.attempted_at > now() - interval '10 minutes'
                   and t.location_permission in ('denied', 'unavailable')) then
    new.geo_status := 'disabled';
  else
    new.geo_status := 'unconfirmed';
  end if;
  return new;
end $function$;
drop trigger if exists att_stamp_zevidence on public.attendance;
create trigger att_stamp_zevidence before insert on public.attendance
  for each row execute function public.att_stamp_zevidence();

create or replace function public.att_log_verified()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into public.attendance_attempts (session_id, student_id, lecturer_id, course_code, method, outcome, geo_status, location_permission)
    values (new.session_id, new.student_id, new.lecturer_id, new.course_code, coalesce(new.method, 'code'), 'verified', new.geo_status, 'unknown');
  return new;
exception when others then
  return new;                               -- logging must never block a genuine check-in
end $function$;
drop trigger if exists att_log_verified on public.attendance;
create trigger att_log_verified after insert on public.attendance
  for each row execute function public.att_log_verified();

-- back-fill existing rows (BLE rows lose the incorrect in_range = true; everything else is classified from what was stored)
update public.attendance set in_range = null, geo_status = 'not_used' where method = 'ble' and geo_status is null;
update public.attendance set geo_status = 'not_used' where method = 'manual' and geo_status is null;
update public.attendance set geo_status = case when in_range is true then 'inside' when in_range is false then 'outside' else 'unconfirmed' end
 where geo_status is null;

-- ---------- 4. the app reports failed attempts and the location-permission state ----------
create or replace function public.record_attempt(
  p_method text, p_outcome text, p_loc_permission text default 'unknown', p_reason text default null,
  p_platform text default null, p_code text default null, p_session uuid default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_sid uuid; v_lid uuid; v_course text; v_n integer;
begin
  if auth.uid() is null then return; end if;
  if public.att_is_lecturer() then return; end if;
  if p_method is null or p_method not in ('code', 'ble', 'qr') then return; end if;           -- telemetry never raises
  if p_outcome is null or p_outcome not in ('started', 'rejected', 'error') then return; end if;
  select count(*) into v_n from public.attendance_attempts where student_id = auth.uid() and attempted_at > now() - interval '1 minute';
  if v_n >= 20 then return; end if;
  if p_session is not null then
    select id, lecturer_id, upper(regexp_replace(coalesce(course, ''), '\s', '', 'g')) into v_sid, v_lid, v_course
      from public.sessions where id = p_session;
  elsif p_code is not null and length(p_code) between 3 and 12 then
    select id, lecturer_id, upper(regexp_replace(coalesce(course, ''), '\s', '', 'g')) into v_sid, v_lid, v_course
      from public.sessions where code = p_code order by created_at desc limit 1;
  end if;
  insert into public.attendance_attempts (session_id, student_id, lecturer_id, course_code, method, outcome, geo_status,
                                          location_permission, reason, platform)
    values (v_sid, auth.uid(), v_lid, v_course, p_method, p_outcome,
            case when p_loc_permission in ('denied', 'unavailable') then 'disabled' else null end,
            case when p_loc_permission in ('granted', 'denied', 'prompt', 'unavailable') then p_loc_permission else 'unknown' end,
            left(p_reason, 200), left(p_platform, 20));
end $function$;
revoke execute on function public.record_attempt(text, text, text, text, text, text, uuid) from public, anon;
grant  execute on function public.record_attempt(text, text, text, text, text, text, uuid) to authenticated;

-- ---------- 5. check-in window ----------
create or replace function public.open_checkin_window(p_session uuid, p_minutes integer default 2)
returns timestamptz language plpgsql security definer set search_path to 'public' as $function$
declare v_until timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutes, 2), 1), 10));
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  update public.sessions set checkin_open_until = v_until
   where id = p_session and lecturer_id = auth.uid() and cancelled_at is null;
  if not found then raise exception 'Not your class, or it was cancelled'; end if;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'window_opened');
  return v_until;
end $function$;

create or replace function public.close_checkin_window(p_session uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  update public.sessions set checkin_open_until = now() where id = p_session and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'window_closed');
  return true;
end $function$;

-- ---------- 6. cancelled / test classes ----------
create or replace function public.cancel_session(p_id uuid, p_reason text default null)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a short reason'; end if;
  update public.sessions set cancelled_at = now(), cancel_reason = left(trim(p_reason), 200), checkin_open_until = now()
   where id = p_id and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  insert into public.attendance_audit (session_id, actor_id, action, reason) values (p_id, auth.uid(), 'session_cancelled', left(trim(p_reason), 200));
  return true;
end $function$;

create or replace function public.set_session_test(p_id uuid, p_on boolean default true)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  update public.sessions set is_test = coalesce(p_on, true) where id = p_id and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  insert into public.attendance_audit (session_id, actor_id, action, reason)
    values (p_id, auth.uid(), 'session_marked_test', case when coalesce(p_on, true) then 'on' else 'off' end);
  return true;
end $function$;

revoke execute on function public.open_checkin_window(uuid, integer), public.close_checkin_window(uuid),
  public.cancel_session(uuid, text), public.set_session_test(uuid, boolean) from public, anon;
grant  execute on function public.open_checkin_window(uuid, integer), public.close_checkin_window(uuid),
  public.cancel_session(uuid, text), public.set_session_test(uuid, boolean) to authenticated;

-- ---------- 7. ble_mark: BLE is not GPS; refuses cancelled classes and a closed window ----------
-- Identical to sql/18 except: the session must not be cancelled, the check-in window (when opened) must still be open,
-- and the attendance row is written with in_range = NULL. NOTE: sessions.expires_at is deliberately NOT required here. It is the
-- 5-digit code's expiry (set by start_session, which is not in this repo), and a Bluetooth class outlives that code.
create or replace function public.ble_mark(
  p_token text, p_rssi integer default null, p_device text default null, p_session uuid default null)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_sid uuid; v_course text; v_lid uuid; v_level text; v_dev text;
  v_max integer := greatest(public.att_num('att_max_attempts', 3), 1); v_n integer; v_wait integer;
  v_rssi integer := case when p_rssi between -127 and 0 then p_rssi else null end;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if public.att_is_lecturer() then raise exception 'Lecturers cannot mark attendance'; end if;
  if p_token is null or p_token !~ '^[A-Z2-9]{4,8}$' then raise exception 'Bluetooth code not recognised. Try again.'; end if;

  select count(*) into v_n from public.attempt_log where student_id = auth.uid() and at > now() - interval '1 minute';
  if v_n >= v_max then
    select greatest(1, ceil(60 - extract(epoch from (now() - t.at))))::integer into v_wait
      from (select at from public.attempt_log where student_id = auth.uid() and at > now() - interval '1 minute'
             order by at desc offset v_max - 1 limit 1) t;
    raise exception 'Too many attempts. Try again in % seconds.', coalesce(v_wait, 60);
  end if;
  insert into public.attempt_log (student_id) values (auth.uid());
  perform public.att_guard();

  select id, course, lecturer_id, class_level into v_sid, v_course, v_lid, v_level
    from public.sessions
   where (p_session is null or id = p_session)
     and cancelled_at is null
     and (checkin_open_until is null or checkin_open_until > now())
     and ((ble_token = p_token and ble_token_at > now() - interval '90 seconds')
       or (ble_prev_token = p_token and ble_prev_at > now() - interval '90 seconds'))
   order by created_at desc limit 1;
  if v_sid is null then raise exception 'Check-in is closed or the Bluetooth code expired. Stay near the lecturer and try again.'; end if;

  if public.att_setting('device_lock_enforced') then
    if p_device is null or length(p_device) < 16 then
      raise exception 'Device check failed. Refresh the app and try again.';
    end if;
    v_dev := encode(sha256(convert_to(p_device, 'utf8')), 'hex');
    perform pg_advisory_xact_lock(hashtext(v_sid::text || v_dev));
    if exists (select 1 from public.attendance
                where session_id = v_sid and device_hash = v_dev and student_id <> auth.uid()) then
      raise exception 'This phone has already marked attendance for this class. Each student must use their own phone.';
    end if;
  end if;

  insert into public.attendance (session_id, student_id, device_hash, in_range, lecturer_id, course_code, class_level, method)
    values (v_sid, auth.uid(), v_dev, null, v_lid, upper(regexp_replace(coalesce(v_course, ''), '\s', '', 'g')), v_level, 'ble')
    on conflict do nothing;

  insert into public.ble_marks (session_id, student_id, rssi, device_hash)
    values (v_sid, auth.uid(), v_rssi, v_dev)
    on conflict (session_id, student_id)
    do update set rssi = greatest(coalesce(public.ble_marks.rssi, -127), coalesce(excluded.rssi, -127));

  return v_course;
end $function$;
revoke execute on function public.ble_mark(text, integer, text, uuid) from public, anon;
grant  execute on function public.ble_mark(text, integer, text, uuid) to authenticated;

-- ---------- 8. mark_attendance: sql/18 version + refuses cancelled classes and a closed window ----------
create or replace function public.mark_attendance(
  p_code text,
  p_lat double precision default null, p_lng double precision default null, p_acc double precision default null,
  p_device text default null)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_sid uuid; v_course text; v_lid uuid; v_level text;
  v_rlat double precision; v_rlng double precision; v_rad integer;
  v_dist integer; v_acc integer; v_reason text; v_dev text;
  v_max integer := greatest(public.att_num('att_max_attempts', 3), 1); v_n integer; v_wait integer;
  v_inrange boolean;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if public.att_is_lecturer() then raise exception 'Lecturers cannot mark attendance'; end if;

  select count(*) into v_n from public.attempt_log where student_id = auth.uid() and at > now() - interval '1 minute';
  if v_n >= v_max then
    select greatest(1, ceil(60 - extract(epoch from (now() - t.at))))::integer into v_wait
      from (select at from public.attempt_log where student_id = auth.uid() and at > now() - interval '1 minute'
             order by at desc offset v_max - 1 limit 1) t;
    raise exception 'Too many attempts. Try again in % seconds.', coalesce(v_wait, 60);
  end if;
  insert into public.attempt_log (student_id) values (auth.uid());

  perform public.att_guard();

  select id, course, lecturer_id, class_level, ref_lat, ref_lng, radius_m
    into v_sid, v_course, v_lid, v_level, v_rlat, v_rlng, v_rad
    from public.sessions
   where code = p_code and expires_at > now()
     and cancelled_at is null
     and (checkin_open_until is null or checkin_open_until > now())
   order by created_at desc limit 1;

  if v_sid is null then raise exception 'Invalid or expired code'; end if;

  v_dist := null; v_acc := null; v_inrange := null;
  if public.att_setting('geofence_enforced') and v_rlat is not null and v_rlng is not null then
    v_reason := public.att_geo_reason(v_rlat, v_rlng, coalesce(v_rad, 100), p_lat, p_lng, p_acc);
    if v_reason is null then v_inrange := true;
    elsif v_reason = 'outside' then v_inrange := false;
    else v_inrange := null;
    end if;
  elsif p_lat is not null and p_lng is not null and v_rlat is not null and v_rlng is not null then
    v_dist := round(public.att_distance_m(p_lat, p_lng, v_rlat, v_rlng));
    v_acc  := coalesce(round(p_acc), 0);
  end if;

  if public.att_setting('device_lock_enforced') then
    if p_device is null or length(p_device) < 16 then
      raise exception 'Device check failed. Refresh the app and try again.';
    end if;
    v_dev := encode(sha256(convert_to(p_device, 'utf8')), 'hex');
    perform pg_advisory_xact_lock(hashtext(v_sid::text || v_dev));
    if exists (select 1 from public.attendance
                where session_id = v_sid and device_hash = v_dev and student_id <> auth.uid()) then
      raise exception 'This phone has already marked attendance for this class. Each student must use their own phone.';
    end if;
  end if;

  insert into public.attendance (session_id, student_id, distance_m, accuracy_m, device_hash, in_range,
                                 lecturer_id, course_code, class_level, method)
    values (v_sid, auth.uid(), v_dist, v_acc, v_dev, v_inrange,
            v_lid, upper(regexp_replace(coalesce(v_course, ''), '\s', '', 'g')), v_level, 'code')
    on conflict do nothing;

  update public.att_attempts set ok = true
   where uid = auth.uid()
     and at = (select max(at) from public.att_attempts where uid = auth.uid());

  return v_course;
end $function$;

-- ---------- 9. per-class accounting (includes students who never tried) ----------
create or replace function public.attendance_breakdown(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_course text; v_uni text; v_rows jsonb; v_counts jsonb;
begin
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  select upper(regexp_replace(coalesce(s.course, ''), '\s', '', 'g')) into v_course
    from public.sessions s where s.id = p_session and s.lecturer_id = auth.uid();
  if v_course is null then raise exception 'Class not found, or it is not yours'; end if;
  select pr.uni into v_uni from public.profiles pr where pr.id = auth.uid();

  with marked as (
    select a.student_id, coalesce(a.method, 'code') as method, coalesce(a.geo_status, 'unconfirmed') as geo, a.distance_m, a.marked_at
      from public.attendance a where a.session_id = p_session
  ), tried as (
    select distinct on (t.student_id) t.student_id, t.location_permission, t.reason, t.attempted_at
      from public.attendance_attempts t where t.session_id = p_session and t.outcome <> 'verified'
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
           m.method as via, m.geo, m.distance_m, m.marked_at, t.reason, t.attempted_at as tried_at
      from roster r
      left join marked m on m.student_id = r.student_id
      left join tried t on t.student_id = r.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'student_id', c.student_id, 'name', coalesce(p.name, ''), 'matric', coalesce(p.matric, ''),
           'category', c.category, 'method', c.via, 'geo_status', c.geo, 'distance_m', c.distance_m,
           'at', coalesce(c.marked_at, c.tried_at), 'reason', c.reason) order by p.matric, p.name), '[]'::jsonb)
    into v_rows
    from cat c join public.profiles p on p.id = c.student_id;

  select coalesce(jsonb_object_agg(z.k, z.n), '{}'::jsonb) into v_counts
    from (select e->>'category' as k, count(*) as n from jsonb_array_elements(v_rows) e group by 1) z;

  return jsonb_build_object('session_id', p_session, 'course', v_course, 'counts', v_counts, 'rows', v_rows);
end $function$;
revoke execute on function public.attendance_breakdown(uuid) from public, anon;
grant  execute on function public.attendance_breakdown(uuid) to authenticated;

-- ---------- 10. exam clearance: 0-100 cutoff, only qualifying classes, verification breakdown ----------
alter table public.exam_clearance_reports drop constraint if exists exam_clearance_reports_cutoff_check;
alter table public.exam_clearance_reports add constraint exam_clearance_reports_cutoff_check check (cutoff between 0 and 100);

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

  -- a class counts only if it was not cancelled, is not a test, and reached the minimum class size
  select count(*) into v_held from public.sessions s
   where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
     and s.cancelled_at is null and coalesce(s.is_test, false) = false
     and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min;

  with kept as (
    select s.id from public.sessions s
     where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
       and s.cancelled_at is null and coalesce(s.is_test, false) = false
       and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min
  ), people as (
    select a.student_id as sid from public.attendance a where a.session_id in (select id from kept)
    union
    select sc.student_id from public.student_courses sc join public.profiles q on q.id = sc.student_id
     where sc.code = v_code and lower(trim(coalesce(q.uni, ''))) = lower(trim(coalesce(v_uni, '')))
  ), counted as (
    select p.id, coalesce(p.name, '') as nm, coalesce(p.matric, '') as mt,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept)) as att,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept) and a.method = 'ble') as n_ble,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept) and coalesce(a.method, 'code') <> 'ble' and a.geo_status = 'inside') as n_in,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept) and coalesce(a.method, 'code') <> 'ble' and a.geo_status = 'outside') as n_out,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept) and a.geo_status in ('unconfirmed', 'disabled')) as n_unc,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept) and a.method = 'manual') as n_man
      from public.profiles p where p.id in (select sid from people)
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

commit;
notify pgrst, 'reload schema';

-- ---------------- checks to run after applying (read-only) ----------------
-- 1) all new functions exist:
--    select proname from pg_proc where proname in ('record_attempt','open_checkin_window','close_checkin_window','cancel_session',
--      'set_session_test','attendance_breakdown','att_stamp_zevidence','att_log_verified') order by 1;
-- 2) no BLE row still claims GPS range:   select count(*) from public.attendance where method = 'ble' and in_range is not null;   -- expect 0
-- 3) every row classified:               select count(*) from public.attendance where geo_status is null;                          -- expect 0
-- 4) triggers fire in the right order:   select tgname from pg_trigger where tgrelid = 'public.attendance'::regclass and not tgisinternal order by tgname;
--      -- att_stamp_in_range must sort BEFORE att_stamp_zevidence
-- Undo (keeps data): re-run sql/18_lecturer_binding_ble.sql (restores ble_mark and mark_attendance), sql/15 (clearance_report),
--   then: drop trigger if exists att_stamp_zevidence on public.attendance; drop trigger if exists att_log_verified on public.attendance;
