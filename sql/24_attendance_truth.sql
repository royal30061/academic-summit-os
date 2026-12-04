-- =====================================================================
-- Academic Summit - attendance truth model + server-side check-in window
-- Run ONCE in the Supabase SQL editor. Safe to re-run. Additive only.
-- Separates geo_status / verification_method / attendance_status, records
-- attempts (so "location disabled" != "absent"), and moves the BLE check-in
-- window to the server clock (checkin_open_until + checkin_open()).
-- =====================================================================
begin;

create table if not exists public.attendance_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('verified','pending','corrected','failed')),
  geo_status text check (geo_status in ('inside','outside','unconfirmed','disabled')),
  verification_method text check (verification_method in ('ble','code','qr','manual')),
  location_permission text check (location_permission in ('granted','denied','unavailable','unknown')),
  platform text,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists att_attempts_session_idx on public.attendance_attempts (session_id, created_at desc);
create index if not exists att_attempts_student_idx on public.attendance_attempts (student_id, created_at desc);
alter table public.attendance_attempts enable row level security;
drop policy if exists aa_insert on public.attendance_attempts;
create policy aa_insert on public.attendance_attempts for insert to authenticated with check (student_id = auth.uid());
drop policy if exists aa_read on public.attendance_attempts;
create policy aa_read on public.attendance_attempts for select to authenticated using (
  student_id = auth.uid() or public.is_app_admin() or
  exists (select 1 from public.sessions s where s.id = session_id and s.lecturer_id = auth.uid())
);
revoke update, delete on public.attendance_attempts from anon, authenticated;

alter table public.attendance add column if not exists geo_status text;
alter table public.attendance add column if not exists verification_method text;
alter table public.attendance add column if not exists attendance_status text not null default 'verified';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'attendance_geo_status_chk') then
    alter table public.attendance add constraint attendance_geo_status_chk check (geo_status in ('inside','outside','unconfirmed','disabled'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'attendance_verification_method_chk') then
    alter table public.attendance add constraint attendance_verification_method_chk check (verification_method in ('ble','code','qr','manual'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'attendance_attendance_status_chk') then
    alter table public.attendance add constraint attendance_attendance_status_chk check (attendance_status in ('verified','pending','corrected'));
  end if;
end $$;
update public.attendance set verification_method = coalesce(verification_method, case when method in ('ble','code','qr','manual') then method else 'code' end) where verification_method is null;
update public.attendance set geo_status = coalesce(geo_status, case when in_range is true then 'inside' when in_range is false then 'outside' else 'unconfirmed' end) where geo_status is null;

alter table public.sessions add column if not exists checkin_open_until timestamptz;
alter table public.sessions add column if not exists is_cancelled boolean not null default false;
alter table public.sessions add column if not exists is_test boolean not null default false;
update public.sessions set checkin_open_until = created_at + interval '2 minutes' where checkin_open_until is null;
create or replace function public.checkin_open(p_session uuid)
returns boolean language sql stable security definer set search_path to 'public' as
$$ select exists (select 1 from public.sessions s where s.id = p_session and coalesce(s.is_cancelled,false) = false and now() <= coalesce(s.checkin_open_until, s.expires_at)) $$;
revoke execute on function public.checkin_open(uuid) from public, anon;
grant execute on function public.checkin_open(uuid) to authenticated;

create or replace function public.log_attendance_attempt(p_session uuid, p_status text, p_geo text default null, p_method text default null, p_platform text default null, p_location text default null, p_reason text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  insert into public.attendance_attempts (session_id, student_id, status, geo_status, verification_method, location_permission, platform, reason)
  values (p_session, auth.uid(), coalesce(p_status,'failed'), p_geo, p_method, p_location, left(p_platform,40), left(p_reason,160))
  returning id into v_id;
  return v_id;
end $function$;
revoke execute on function public.log_attendance_attempt(uuid,text,text,text,text,text,text) from public, anon;
grant execute on function public.log_attendance_attempt(uuid,text,text,text,text,text,text) to authenticated;

create or replace function public.attendance_log_verified()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into public.attendance_attempts (session_id, student_id, status, geo_status, verification_method)
  values (new.session_id, new.student_id, 'verified', new.geo_status, new.verification_method);
  return new;
end $function$;
drop trigger if exists attendance_verified_log on public.attendance;
create trigger attendance_verified_log after insert on public.attendance for each row execute function public.attendance_log_verified();

alter table public.exam_clearance_reports drop constraint if exists exam_clearance_reports_cutoff_check;
alter table public.exam_clearance_reports add constraint exam_clearance_reports_cutoff_check check (cutoff between 0 and 70);

create or replace function public.clearance_report(p_course text, p_cutoff integer default 50)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_code text := upper(regexp_replace(coalesce(p_course, ''), '\s', '', 'g'));
  v_cut integer := least(greatest(coalesce(p_cutoff, 50), 0), 70);
  v_min integer := greatest(public.att_min_size(), 1);
  v_held integer; v_uni text; v_rows jsonb; v_id uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'lecturer') then raise exception 'Lecturers only'; end if;
  if v_code = '' then raise exception 'Choose a course'; end if;
  select pr.uni into v_uni from public.profiles pr where pr.id = auth.uid();
  select count(*) into v_held from public.sessions s
   where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
     and coalesce(s.is_cancelled,false) = false and coalesce(s.is_test,false) = false
     and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min;
  with kept as (
    select s.id from public.sessions s
     where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
       and coalesce(s.is_cancelled,false) = false and coalesce(s.is_test,false) = false
       and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min
  ), people as (
    select a.student_id as sid from public.attendance a where a.session_id in (select id from kept)
    union
    select sc.student_id from public.student_courses sc join public.profiles q on q.id = sc.student_id
     where sc.code = v_code and lower(trim(coalesce(q.uni, ''))) = lower(trim(coalesce(v_uni, '')))
  ), counted as (
    select p.id, coalesce(p.name, '') as nm, coalesce(p.matric, '') as mt,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept)) as att
      from public.profiles p where p.id in (select sid from people)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', c.nm, 'matric', c.mt, 'attended', c.att, 'held', v_held,
           'pct', case when v_held > 0 then round(100.0 * c.att / v_held) else 0 end,
           'eligible', v_held > 0 and 100.0 * c.att >= v_cut * v_held) order by c.mt, c.nm), '[]'::jsonb)
    into v_rows from counted c;
  insert into public.exam_clearance_reports (lecturer_id, course, cutoff, held, rows)
    values (auth.uid(), v_code, v_cut, v_held, v_rows) returning id into v_id;
  return jsonb_build_object('id', v_id, 'course', v_code, 'cutoff', v_cut, 'held', v_held, 'rows', v_rows, 'generated_at', now());
end $function$;
revoke execute on function public.clearance_report(text, integer) from public, anon;
grant execute on function public.clearance_report(text, integer) to authenticated;

create or replace function public.clearance_export(p_course text, p_cutoff integer default 50, p_scope text default 'all')
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_code text := upper(regexp_replace(coalesce(p_course, ''), '\s', '', 'g'));
  v_cut integer := least(greatest(coalesce(p_cutoff, 50), 0), 70);
  v_min integer := greatest(public.att_min_size(), 1);
  v_held integer; v_uni text; v_rows jsonb;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'lecturer') then raise exception 'Lecturers only'; end if;
  if v_code = '' then raise exception 'Choose a course'; end if;
  if p_scope not in ('eligible','below','all') then raise exception 'Unknown scope'; end if;
  select pr.uni into v_uni from public.profiles pr where pr.id = auth.uid();
  select count(*) into v_held from public.sessions s
   where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
     and coalesce(s.is_cancelled,false) = false and coalesce(s.is_test,false) = false
     and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min;
  with kept as (
    select s.id from public.sessions s
     where s.lecturer_id = auth.uid() and upper(regexp_replace(s.course, '\s', '', 'g')) = v_code
       and coalesce(s.is_cancelled,false) = false and coalesce(s.is_test,false) = false
       and (select count(*) from public.attendance a where a.session_id = s.id) >= v_min
  ), people as (
    select a.student_id as sid from public.attendance a where a.session_id in (select id from kept)
    union
    select sc.student_id from public.student_courses sc join public.profiles q on q.id = sc.student_id
     where sc.code = v_code and lower(trim(coalesce(q.uni, ''))) = lower(trim(coalesce(v_uni, '')))
  ), counted as (
    select p.id, coalesce(p.name, '') as nm, coalesce(p.matric, '') as mt,
           (select count(*) from public.attendance a where a.student_id = p.id and a.session_id in (select id from kept)) as att,
           (select coalesce(jsonb_object_agg(coalesce(a.verification_method,'code'), a.c), '{}'::jsonb)
              from (select verification_method, count(*) c from public.attendance a
                     where a.student_id = p.id and a.session_id in (select id from kept) group by 1) a) as breakdown
      from public.profiles p where p.id in (select sid from people)
  ), rows as (
    select c.*, case when v_held > 0 and 100.0 * c.att >= v_cut * v_held then 'eligible' else 'below' end as status
      from counted c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'matric', r.mt, 'name', r.nm, 'attended', r.att, 'total', v_held,
           'pct', case when v_held > 0 then round(100.0 * r.att / v_held) else 0 end,
           'status', r.status, 'verification', r.breakdown) order by r.mt, r.nm), '[]'::jsonb)
    into v_rows from rows r
   where p_scope = 'all' or r.status = p_scope;
  return jsonb_build_object('course', v_code, 'cutoff', v_cut, 'scope', p_scope, 'held', v_held, 'rows', v_rows, 'generated_at', now());
end $function$;
revoke execute on function public.clearance_export(text, integer, text) from public, anon;
grant execute on function public.clearance_export(text, integer, text) to authenticated;

commit;
notify pgrst, 'reload schema';
