-- Academic Summit v37: ONE script. Paste it all into the Supabase SQL editor and run it once.
-- It runs as a single transaction: if anything fails (including a missing column), NOTHING changes. Safe to run again.
--   1) Reissue makes a NEW code for the same class again (30 seconds each time, as many times as you like). The "same code, more
--      time" behaviour from v33 is dropped. Every replaced code is remembered for the class, so a check-in typed offline with an
--      older code can still be accepted when the phone reconnects.
--   2) live_class_now(): the live class for THIS student's level and course, so Home can pop the Mark card by itself.
--      It never returns the code.
--   3) mark_attendance_late: a check-in typed offline is accepted if its saved tap time (kept to the second) was inside that code's
--      life or within 60 SECONDS after it ended.

-- Dry run first: if any column below does not exist, the script stops here with the name of the column and nothing is changed.
do $q$
begin
  perform 1
    from public.sessions s join public.profiles l on l.id = s.lecturer_id
   where s.cancelled_at is null and s.expires_at > now() and s.checkin_open_until is null
     and coalesce(s.class_level::text, '') = '' and s.course = 'x' and s.created_at > now()
     and lower(trim(l.uni)) = 'x' and lower(trim(l.program)) = 'x' and l.name is not null and l.role is not null
     and regexp_replace(coalesce(l.level::text, ''), '\D', '', 'g') = 'x' and s.code = 'x' and s.id is not null
   limit 1;
end $q$;

-- Remember every code a class has used (only the server's own functions can touch this table).
create table if not exists public.session_code_log (
  id bigserial primary key,
  session_id uuid not null,
  code text not null,
  valid_from timestamptz not null,
  valid_until timestamptz not null
);
create index if not exists session_code_log_code_idx on public.session_code_log (code, valid_until desc);
alter table public.session_code_log enable row level security;
revoke all on public.session_code_log from anon, authenticated;

-- Reissue = a NEW code for the same class. Also keeps the Nearby check-in window open so a fresh code is never refused.
create or replace function public.reissue_session(p_session_id uuid)
returns table(s_code text, s_expires timestamptz)
language plpgsql security definer set search_path to 'public' as $f$
declare v_code text; v_old text; v_from timestamptz; v_until timestamptz; v_open timestamptz;
        v_exp timestamptz := now() + make_interval(secs => greatest(least(public.att_num('code_life_s', 60), 300), 20));
begin
  select s.code, s.created_at, s.expires_at, s.checkin_open_until into v_old, v_from, v_until, v_open
    from public.sessions s
   where s.id = p_session_id and s.lecturer_id = auth.uid() and s.cancelled_at is null
     for update;
  if not found then raise exception 'Not your session'; end if;
  loop
    v_code := lpad(floor(random() * 100000)::int::text, 5, '0');
    exit when v_code is distinct from v_old
          and not exists (select 1 from public.sessions x where x.code = v_code and x.expires_at > now())
          and not exists (select 1 from public.session_code_log g where g.code = v_code and g.valid_until > now() - interval '35 minutes');
  end loop;
  insert into public.session_code_log (session_id, code, valid_from, valid_until)
    values (p_session_id, v_old, v_from, least(v_until, now()));
  delete from public.session_code_log where valid_until < now() - interval '2 days';
  update public.sessions
     set code = v_code, expires_at = v_exp, created_at = now(),
         checkin_open_until = case when v_open is null then null else greatest(v_open, v_exp) end
   where id = p_session_id;
  s_code := v_code; s_expires := v_exp;
  return next;
end $f$;

-- When the lecturer approves a course rep's request: also a new code for the same class.
create or replace function public.decide_reissue(p_id uuid, p_ok boolean)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v_sid uuid; v_code text;
begin
  select session_id into v_sid from public.rep_reissue_requests where id = p_id and status = 'pending';
  if v_sid is null then raise exception 'That request is no longer waiting'; end if;
  if not exists (select 1 from public.sessions where id = v_sid and lecturer_id = auth.uid()) then
    raise exception 'Not your class';
  end if;
  if not p_ok then
    update public.rep_reissue_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_id;
    return 'rejected';
  end if;
  select r.s_code into v_code from public.reissue_session(v_sid) r;
  update public.rep_reissue_requests set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = p_id;
  return v_code;
end $f$;

create index if not exists sessions_live_idx on public.sessions (expires_at) where cancelled_at is null;

create or replace function public.live_class_now(p_courses text[] default '{}')
returns table(r_sid uuid, r_course text, r_lecturer text, r_expires timestamptz,
              r_open_until timestamptz, r_marked boolean, r_now timestamptz)
language plpgsql stable security definer set search_path to 'public' as $f$
declare v_uni text; v_prog text; v_level text; v_role text; v_norm text[];
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select lower(trim(coalesce(p.uni, ''))), lower(trim(coalesce(p.program, ''))),
         regexp_replace(coalesce(p.level::text, ''), '\D', '', 'g'), coalesce(p.role, 'student')
    into v_uni, v_prog, v_level, v_role
    from public.profiles p where p.id = auth.uid();
  if v_role = 'lecturer' then return; end if;
  v_norm := coalesce((select array_agg(upper(regexp_replace(x, '\s', '', 'g'))) from unnest(coalesce(p_courses, '{}')) x), '{}');
  return query
    select s.id, s.course, coalesce(l.name, 'Your lecturer'), s.expires_at, s.checkin_open_until,
           exists (select 1 from public.attendance a where a.session_id = s.id and a.student_id = auth.uid()),
           now()
      from public.sessions s
      join public.profiles l on l.id = s.lecturer_id
     where s.cancelled_at is null
       and (s.expires_at > now() - interval '60 seconds'
            or (s.checkin_open_until is not null and s.checkin_open_until > now()))
       and (v_uni = '' or l.uni is null or lower(trim(l.uni)) = v_uni)
       and (coalesce(s.class_level::text, '') = '' or regexp_replace(s.class_level::text, '\D', '', 'g') = v_level)
       and (upper(regexp_replace(s.course, '\s', '', 'g')) = any(v_norm)
            or (v_prog <> '' and coalesce(trim(l.program), '') <> ''
                and (v_prog like '%' || lower(trim(l.program)) || '%' or lower(trim(l.program)) like '%' || v_prog || '%')))
     order by s.created_at desc limit 1;
end $f$;
revoke execute on function public.live_class_now(text[]) from public, anon;
grant execute on function public.live_class_now(text[]) to authenticated;

create or replace function public.mark_attendance_late(
  p_code text, p_marked_at timestamptz,
  p_lat double precision default null, p_lng double precision default null, p_acc double precision default null,
  p_device text default null)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v_sid uuid; v_cur text; v_exp timestamptz; v_open timestamptz; v_until timestamptz; v_res text; v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_marked_at is null or p_marked_at > now() + interval '1 minute' or p_marked_at < now() - interval '30 minutes' then
    raise exception 'Too late to send this check-in. Ask your lecturer to add you.';
  end if;
  v_at := date_trunc('second', p_marked_at);
  -- the code is the class's current code
  select s.id, s.code, s.expires_at, s.checkin_open_until into v_sid, v_cur, v_exp, v_open
    from public.sessions s
   where s.code = p_code and s.cancelled_at is null
   order by s.created_at desc limit 1
     for update;
  if v_sid is not null then
    v_until := v_exp;
  else
    -- or it was the class's code earlier and has been replaced by a reissue since
    select g.session_id, g.valid_until into v_sid, v_until
      from public.session_code_log g
     where g.code = p_code and g.valid_until > now() - interval '35 minutes'
     order by g.valid_until desc limit 1;
    if v_sid is not null then
      select s.code, s.expires_at, s.checkin_open_until into v_cur, v_exp, v_open
        from public.sessions s where s.id = v_sid and s.cancelled_at is null
         for update;
      if not found then v_sid := null; end if;
    end if;
  end if;
  if v_sid is null or v_at > v_until + interval '60 seconds' then
    raise exception 'Invalid or expired code';
  end if;
  -- let the normal mark_attendance see this code as live, inside this transaction only
  update public.sessions
     set code = p_code, expires_at = now() + interval '30 seconds',
         checkin_open_until = case when v_open is null then null else now() + interval '30 seconds' end
   where id = v_sid;
  v_res := public.mark_attendance(p_code := p_code, p_lat := p_lat, p_lng := p_lng, p_acc := p_acc, p_device := p_device);
  update public.sessions set code = v_cur, expires_at = v_exp, checkin_open_until = v_open where id = v_sid;
  begin
    update public.attendance set marked_at = v_at
     where session_id = v_sid and student_id = auth.uid() and coalesce(method, 'code') = 'code';
  exception when others then null;
  end;
  begin
    update public.attendance set verification_method = 'offline_synced'
     where session_id = v_sid and student_id = auth.uid() and coalesce(method, 'code') = 'code';
  exception when others then null;
  end;
  return v_res;
end $f$;
revoke execute on function public.mark_attendance_late(text, timestamptz, double precision, double precision, double precision, text) from public, anon;
grant execute on function public.mark_attendance_late(text, timestamptz, double precision, double precision, double precision, text) to authenticated;

notify pgrst, 'reload schema';

select 'live_class_now (Home pop-up)' as item,
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'live_class_now')
            then 'OK' else 'NOT APPLIED' end as detail
union all
select 'offline grace is 60 seconds',
       case when coalesce((select bool_and(p.prosrc like '%interval ''60 seconds''%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'mark_attendance_late'), false)
            then 'OK' else 'NOT APPLIED' end
union all
select 'reissue makes a NEW code (same class)',
       case when coalesce((select bool_and(p.prosrc like '%random()%' and p.prosrc like '%session_code_log%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'reissue_session'), false)
            then 'OK' else 'NOT APPLIED' end
union all
select 'offline check-in knows replaced codes',
       case when coalesce((select bool_and(p.prosrc like '%session_code_log%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'mark_attendance_late'), false)
            then 'OK' else 'NOT APPLIED' end
union all
select 'columns the pop-up needs',
       case when (select count(*) from information_schema.columns
                   where table_schema = 'public'
                     and ((table_name = 'sessions' and column_name in ('course', 'class_level', 'expires_at', 'checkin_open_until', 'cancelled_at', 'lecturer_id', 'created_at'))
                       or (table_name = 'profiles' and column_name in ('uni', 'program', 'level', 'name', 'role')))) = 12
            then 'OK' else 'MISSING COLUMNS: send me this row' end;
