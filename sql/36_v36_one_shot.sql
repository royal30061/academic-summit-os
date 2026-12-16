-- Academic Summit v36: ONE script. Paste it all into the Supabase SQL editor and run it once.
-- One transaction: if anything fails, NOTHING changes. Safe to run again. The table at the bottom shows what applied.

-- 1) A student can fix their own level (the app's direct edit of the profile table is refused by the database).
create or replace function public.set_my_level(p_level text)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v text := regexp_replace(coalesce(p_level, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if v not in ('100', '200', '300', '400', '500', '600') then raise exception 'Pick a level between 100 and 600'; end if;
  if public.att_is_lecturer() then raise exception 'Lecturers do not have a level'; end if;
  execute format('update public.profiles set level = %L where id = $1', v) using auth.uid();
  return v;
end $f$;
revoke execute on function public.set_my_level(text) from public, anon;
grant execute on function public.set_my_level(text) to authenticated;

-- 2) Check-in typed with NO connection and delivered later (up to 30 minutes).
--    It runs the normal mark_attendance (device, level, range and every other rule still apply), but the code only has to have been
--    valid at the time the phone says the student typed it. The class stays untouched for everyone else.
create or replace function public.mark_attendance_late(
  p_code text, p_marked_at timestamptz,
  p_lat double precision default null, p_lng double precision default null, p_acc double precision default null,
  p_device text default null)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v_sid uuid; v_exp timestamptz; v_open timestamptz; v_res text;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_marked_at is null or p_marked_at > now() + interval '1 minute' or p_marked_at < now() - interval '30 minutes' then
    raise exception 'Too late to send this check-in. Ask your lecturer to add you.';
  end if;
  select s.id, s.expires_at, s.checkin_open_until into v_sid, v_exp, v_open
    from public.sessions s
   where s.code = p_code and s.cancelled_at is null
   order by s.created_at desc limit 1
     for update;
  if v_sid is null or p_marked_at > v_exp + interval '90 seconds' then
    raise exception 'Invalid or expired code';
  end if;
  update public.sessions
     set expires_at = now() + interval '30 seconds',
         checkin_open_until = case when v_open is null then null else now() + interval '30 seconds' end
   where id = v_sid;
  v_res := public.mark_attendance(p_code := p_code, p_lat := p_lat, p_lng := p_lng, p_acc := p_acc, p_device := p_device);
  update public.sessions set expires_at = v_exp, checkin_open_until = v_open where id = v_sid;
  begin
    update public.attendance set marked_at = p_marked_at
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

select 'set_my_level (level fix)' as item,
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'set_my_level')
            then 'OK' else 'NOT APPLIED' end as detail
union all
select 'mark_attendance_late (offline check-in)',
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'mark_attendance_late')
            then 'OK' else 'NOT APPLIED' end
union all
select 'already-marked message (v33)',
       case when exists (select 1 from pg_trigger where tgname = 'att_already_marked_trg' and not tgisinternal)
            then 'OK' else 'MISSING: run the v33 script' end;
