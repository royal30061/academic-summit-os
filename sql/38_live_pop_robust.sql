-- Academic Summit v38: ONE script. Paste it all into the Supabase SQL editor and run it once.
-- One transaction: if anything fails, NOTHING changes. Safe to run again. The table at the bottom shows what applied and what your data looks like.
--   1) live_class_now now trusts what the STUDENT'S PHONE says (level, department, university, courses) instead of the profile table,
--      because the app could never save profile edits to the server. If the lecturer's department is unknown it still shows the class
--      to students of the same level.
--   2) set_my_profile_basics(): the app now saves university, department (and a student's level) to the server by itself.

-- Dry run: stops here, changing nothing, if a column is missing.
do $q$
begin
  perform 1
    from public.sessions s join public.profiles l on l.id = s.lecturer_id
   where s.cancelled_at is null and s.expires_at > now() and s.checkin_open_until is null
     and coalesce(s.class_level::text, '') = '' and s.course = 'x' and s.created_at > now()
     and lower(trim(l.uni)) = 'x' and lower(trim(l.program)) = 'x' and l.name is not null and l.role is not null
     and regexp_replace(coalesce(l.level::text, ''), '\D', '', 'g') = 'x'
   limit 1;
end $q$;

create index if not exists sessions_live_idx on public.sessions (expires_at) where cancelled_at is null;

-- The app can now keep the server copy of university / department / level up to date.
create or replace function public.set_my_profile_basics(p_uni text, p_program text, p_level text default null)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v_lvl text := regexp_replace(coalesce(p_level, ''), '\D', '', 'g'); v_role text;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select coalesce(p.role, 'student') into v_role from public.profiles p where p.id = auth.uid();
  update public.profiles
     set uni = coalesce(nullif(left(trim(coalesce(p_uni, '')), 120), ''), uni),
         program = coalesce(nullif(left(trim(coalesce(p_program, '')), 160), ''), program)
   where id = auth.uid();
  if v_role <> 'lecturer' and v_lvl in ('100', '200', '300', '400', '500', '600') then
    execute format('update public.profiles set level = %L where id = $1', v_lvl) using auth.uid();
  end if;
  return 'ok';
end $f$;
revoke execute on function public.set_my_profile_basics(text, text, text) from public, anon;
grant execute on function public.set_my_profile_basics(text, text, text) to authenticated;

-- The old one-argument version is replaced (two versions would confuse the app).
drop function if exists public.live_class_now(text[]);

create or replace function public.live_class_now(
  p_courses text[] default '{}', p_level text default null, p_program text default null, p_uni text default null)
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
  -- what the phone says wins over the profile table
  v_uni := coalesce(nullif(lower(trim(coalesce(p_uni, ''))), ''), v_uni, '');
  v_prog := coalesce(nullif(lower(trim(coalesce(p_program, ''))), ''), v_prog, '');
  v_level := coalesce(nullif(regexp_replace(coalesce(p_level, ''), '\D', '', 'g'), ''), v_level, '');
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
       -- same university, or one side does not say
       and (v_uni = '' or coalesce(trim(l.uni), '') = ''
            or lower(trim(l.uni)) like '%' || v_uni || '%' or v_uni like '%' || lower(trim(l.uni)) || '%')
       -- same level, or the class or the student has no level on record
       and (v_level = '' or coalesce(s.class_level::text, '') = ''
            or regexp_replace(s.class_level::text, '\D', '', 'g') = v_level)
       -- one of the student's courses, OR the same department, OR the lecturer's department is unknown
       and (upper(regexp_replace(s.course, '\s', '', 'g')) = any(v_norm)
            or coalesce(trim(l.program), '') = ''
            or v_prog = ''
            or v_prog like '%' || lower(trim(l.program)) || '%' or lower(trim(l.program)) like '%' || v_prog || '%')
     order by s.created_at desc limit 1;
end $f$;
revoke execute on function public.live_class_now(text[], text, text, text) from public, anon;
grant execute on function public.live_class_now(text[], text, text, text) to authenticated;

notify pgrst, 'reload schema';

select 'live_class_now (4 inputs)' as item,
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'live_class_now' and p.pronargs = 4)
             and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'live_class_now' and p.pronargs = 1)
            then 'OK' else 'NOT APPLIED' end as detail
union all
select 'set_my_profile_basics (saves department)',
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'set_my_profile_basics')
            then 'OK' else 'NOT APPLIED' end
union all
select 'students with NO department on the server', count(*)::text
  from public.profiles where role is distinct from 'lecturer' and coalesce(program, '') = ''
union all
select 'students with NO level on the server', count(*)::text
  from public.profiles where role is distinct from 'lecturer' and coalesce(level::text, '') = ''
union all
select 'lecturers with NO department on the server', count(*)::text
  from public.profiles where role = 'lecturer' and coalesce(program, '') = ''
union all
select 'recent class: ' || coalesce(s.course, '?') || ' (level ' || coalesce(s.class_level::text, 'none') || ')',
       'lecturer ' || coalesce(l.name, '?') || ' | uni ' || coalesce(l.uni, 'EMPTY') || ' | dept ' || coalesce(l.program, 'EMPTY')
       || ' | started ' || to_char(s.created_at at time zone 'Africa/Lagos', 'DD Mon HH24:MI:SS')
  from (select * from public.sessions order by created_at desc limit 3) s
  join public.profiles l on l.id = s.lecturer_id;
