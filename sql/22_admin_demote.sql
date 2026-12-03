-- =====================================================================
-- Academic Summit - demote a lecturer back to student (server-side, admins only)
-- Run ONCE in the Supabase SQL editor AFTER 11_admin_team.sql. Safe to re-run.
-- Already applied on 2026-12-04; kept in the repo as the numbered record.
-- =====================================================================
begin;

create or replace function public.admin_demote_lecturer(p_email text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_role text; v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_app_admin() then raise exception 'Admins only'; end if;
  if v_email = '' then raise exception 'No email given'; end if;
  if v_email = 'royal30061@gmail.com' then raise exception 'The owner account cannot be demoted'; end if;
  select id, role into v_id, v_role from public.profiles where lower(email) = v_email;
  if v_id is null then raise exception 'No account with that email'; end if;
  if v_role is distinct from 'lecturer' then
    return jsonb_build_object('ok', true, 'already_student', true);
  end if;
  update public.profiles set role = 'student' where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;

revoke execute on function public.admin_demote_lecturer(text) from public, anon;
grant  execute on function public.admin_demote_lecturer(text) to authenticated;

commit;
notify pgrst, 'reload schema';
