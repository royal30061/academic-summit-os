-- =====================================================================
-- Academic Summit - "Your classes" list for lecturers (sql/29)
-- Run ONCE in the Supabase SQL editor AFTER sql/24. Safe to re-run.
-- Gives the lecturer's Roster tab a list of every class they ran (with how many students were present), and lets a cancelled class be restored.
-- The list also works WITHOUT this file (it falls back to a plain read of the sessions table, without the present counts); cancel/restore need sql/24 and this file.
-- NOT verified by executing it against a database here.
-- =====================================================================
begin;

create or replace function public.my_classes(p_limit integer default 60)
returns table (id uuid, course text, topic text, class_level text, created_at timestamptz, present integer,
               cancelled_at timestamptz, cancel_reason text, is_test boolean)
language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  return query
    select s.id, s.course, s.topic, s.class_level, s.created_at,
           (select count(*)::integer from public.attendance a where a.session_id = s.id),
           s.cancelled_at, s.cancel_reason, coalesce(s.is_test, false)
      from public.sessions s
     where s.lecturer_id = auth.uid()
     order by s.created_at desc
     limit least(greatest(coalesce(p_limit, 60), 1), 200);
end $function$;
revoke execute on function public.my_classes(integer) from public, anon;
grant  execute on function public.my_classes(integer) to authenticated;

create or replace function public.restore_session(p_id uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  update public.sessions set cancelled_at = null, cancel_reason = null where id = p_id and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_id, auth.uid(), 'session_restored');
  return true;
end $function$;
revoke execute on function public.restore_session(uuid) from public, anon;
grant  execute on function public.restore_session(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
-- check:  select proname from pg_proc where proname in ('my_classes','restore_session');
