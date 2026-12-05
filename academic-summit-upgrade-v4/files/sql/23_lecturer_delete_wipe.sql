-- =====================================================================
-- Academic Summit - lecturer class deletion switch + owner "clear all attendance records"
-- Run ONCE in the Supabase SQL editor AFTER 11_admin_team.sql and 18_lecturer_binding_ble.sql. Safe to re-run.
--
-- WHY: attendance-upgrade.js (module lec-delete.js) calls five database functions that no earlier migration created:
--   lecturer_delete_on, admin_set_lecturer_delete, delete_my_session, admin_wipe_preview, admin_wipe_attendance
-- so the owner's "Turn deleting on" button, the lecturer "Delete this class" button and "Clear all attendance records"
-- all failed with "could not find the function". This file creates them.
--
-- RULES (all enforced here on the server, not in the app):
--   * The switch starts OFF. Only the OWNER (royal30061@gmail.com, same rule as admin_add_admin) can turn it on or off.
--   * A lecturer can delete only THEIR OWN class, and only while the switch is ON. Direct table deletes stay revoked (sql/12).
--   * "Clear all" is owner-only, needs the exact phrase WIPE ALL ATTENDANCE, and bumps attendance_epoch so students' phones
--     clear their local attendance list.
--   * Nothing here touches profiles, courses, materials or settings other than the two keys below.
-- =====================================================================
begin;

insert into public.app_settings (key, value) values ('lecturer_delete', false)
  on conflict (key) do nothing;
insert into public.app_settings (key, value, num_value) values ('attendance_epoch', false, 0)
  on conflict (key) do nothing;

create or replace function public.lec_is_owner()
returns boolean language sql stable security definer set search_path to 'public' as
$$ select lower(coalesce(auth.jwt()->>'email', '')) = 'royal30061@gmail.com' $$;

-- anyone signed in may ask whether deleting is currently allowed (the app hides the buttons when it is off)
create or replace function public.lecturer_delete_on()
returns boolean language sql stable security definer set search_path to 'public' as
$$ select coalesce((select value from public.app_settings where key = 'lecturer_delete'), false) $$;

create or replace function public.admin_set_lecturer_delete(p_on boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.lec_is_owner() then raise exception 'Only the owner can change this'; end if;
  insert into public.app_settings (key, value, updated_at, updated_by)
    values ('lecturer_delete', coalesce(p_on, false), now(), auth.uid())
    on conflict (key) do update
      set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return coalesce(p_on, false);
end $function$;

-- delete one class (a 5-digit/Bluetooth class in sessions, or a QR class in qa_sessions) and every mark in it.
-- returns the number of attendance marks removed.
create or replace function public.delete_my_session(p_id uuid)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_n integer := 0; v_k integer := 0; v_found boolean := false;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  if not public.lecturer_delete_on() then raise exception 'Deleting classes is switched off by the administrator'; end if;
  if p_id is null then raise exception 'No class given'; end if;

  if exists (select 1 from public.sessions where id = p_id and lecturer_id = auth.uid()) then
    v_found := true;
    if to_regclass('public.ble_marks') is not null then delete from public.ble_marks where session_id = p_id; end if;
    delete from public.attendance where session_id = p_id;
    get diagnostics v_n = row_count;
    delete from public.sessions where id = p_id and lecturer_id = auth.uid();
  end if;

  if not v_found and to_regclass('public.qa_sessions') is not null then
    execute 'select exists (select 1 from public.qa_sessions where id = $1 and lecturer = $2)' into v_found using p_id, auth.uid();
    if v_found then
      if to_regclass('public.qa_marks') is not null then
        execute 'delete from public.qa_marks where session_id = $1' using p_id; get diagnostics v_n = row_count;
      end if;
      if to_regclass('public.qa_tokens') is not null then execute 'delete from public.qa_tokens where session_id = $1' using p_id; end if;
      execute 'delete from public.qa_sessions where id = $1 and lecturer = $2' using p_id, auth.uid();
    end if;
  end if;

  if not v_found then raise exception 'Class not found, or it is not yours'; end if;
  return v_n;
end $function$;

-- what "clear all" would remove (shown before the owner confirms)
create or replace function public.admin_wipe_preview()
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare a integer := 0; s integer := 0; q integer := 0; r integer := 0;
begin
  if not public.lec_is_owner() then raise exception 'Only the owner can do this'; end if;
  select count(*) into a from public.attendance;
  select count(*) into s from public.sessions;
  if to_regclass('public.qa_sessions') is not null then execute 'select count(*) from public.qa_sessions' into q; end if;
  select count(*) into r from public.exam_clearance_reports;
  return jsonb_build_object('attendance', a, 'sessions', s, 'qr_sessions', q, 'clearance_reports', r);
end $function$;

create or replace function public.admin_wipe_attendance(p_phrase text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.lec_is_owner() then raise exception 'Only the owner can do this'; end if;
  if coalesce(trim(p_phrase), '') <> 'WIPE ALL ATTENDANCE' then raise exception 'The confirmation phrase did not match'; end if;

  -- children first, then parents. "where true" keeps tools that block unqualified deletes happy.
  if to_regclass('public.ble_marks') is not null then delete from public.ble_marks where true; end if;
  if to_regclass('public.attendance_attempts') is not null then execute 'delete from public.attendance_attempts where true'; end if;
  if to_regclass('public.attendance_audit') is not null then execute 'delete from public.attendance_audit where true'; end if;
  delete from public.attendance where true;
  if to_regclass('public.qa_marks') is not null then execute 'delete from public.qa_marks where true'; end if;
  if to_regclass('public.qa_tokens') is not null then execute 'delete from public.qa_tokens where true'; end if;
  if to_regclass('public.qa_sessions') is not null then execute 'delete from public.qa_sessions where true'; end if;
  delete from public.sessions where true;
  delete from public.exam_clearance_reports where true;
  if to_regclass('public.attempt_log') is not null then execute 'delete from public.attempt_log where true'; end if;
  if to_regclass('public.att_attempts') is not null then execute 'delete from public.att_attempts where true'; end if;

  -- students' phones compare this number with the one they stored and clear their local list when it is newer
  insert into public.app_settings (key, value, num_value, updated_at, updated_by)
    values ('attendance_epoch', false, extract(epoch from now())::integer, now(), auth.uid())
    on conflict (key) do update
      set num_value = extract(epoch from now())::integer, updated_at = now(), updated_by = auth.uid();
  return true;
end $function$;

revoke execute on function public.lec_is_owner(), public.lecturer_delete_on(), public.admin_set_lecturer_delete(boolean),
  public.delete_my_session(uuid), public.admin_wipe_preview(), public.admin_wipe_attendance(text) from public, anon;
grant  execute on function public.lec_is_owner(), public.lecturer_delete_on(), public.admin_set_lecturer_delete(boolean),
  public.delete_my_session(uuid), public.admin_wipe_preview(), public.admin_wipe_attendance(text) to authenticated;

commit;
notify pgrst, 'reload schema';

-- Check after running (should list all five):
--   select proname from pg_proc where proname in ('lecturer_delete_on','admin_set_lecturer_delete','delete_my_session','admin_wipe_preview','admin_wipe_attendance');
-- Undo: select public.admin_set_lecturer_delete(false);   -- switch off; the functions can stay.
