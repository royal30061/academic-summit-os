-- Run once in the Supabase SQL editor. Lets the admin allow lecturers to start a class without the location check.
begin;
insert into public.app_settings(key, value) values ('lecturer_location_optional', false) on conflict (key) do nothing;

create or replace function public.admin_set_setting(p_key text, p_value boolean)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_app_admin() then raise exception 'Admins only'; end if;
  if p_key not in ('geofence_enforced', 'device_lock_enforced', 'lecturer_location_optional') then raise exception 'Unknown setting'; end if;
  update public.app_settings
     set value = coalesce(p_value, false), updated_at = now(), updated_by = auth.uid()
   where key = p_key;
end $function$;

create or replace function public.start_session(
  p_course text, p_topic text,
  p_lat double precision default null, p_lng double precision default null, p_acc double precision default null,
  p_radius integer default 100)
returns table(id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_column
declare v_code text; v_id uuid; v_exp timestamptz := now() + interval '90 seconds'; v_rad integer;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'lecturer') then
    raise exception 'Lecturers only';
  end if;
  v_rad := least(greatest(coalesce(p_radius, 100), 50), 700);
  if public.att_setting('geofence_enforced')
     and not (public.att_setting('lecturer_location_optional') and p_lat is null and p_lng is null) then
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      raise exception 'Location is required to start a class while the range check is on. Turn on location and try again.';
    end if;
    if p_acc is null or p_acc > 100 then
      raise exception 'Your location is too imprecise to set the class range. Step near a window and try again.';
    end if;
  end if;
  loop
    v_code := lpad(floor(random()*100000)::int::text, 5, '0');
    exit when not exists (select 1 from public.sessions where code = v_code and expires_at > now());
  end loop;
  insert into public.sessions (lecturer_id, course, topic, code, expires_at, ref_lat, ref_lng, ref_acc, radius_m)
    values (auth.uid(), p_course, p_topic, v_code, v_exp, p_lat, p_lng, p_acc, v_rad)
    returning sessions.id into v_id;
  return query select v_id, v_code, v_exp;
end $function$;

create or replace function public.qa_open(
  p_course text,
  p_lat double precision default null, p_lng double precision default null, p_acc integer default null,
  p_radius integer default 100)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare sid uuid; v_ok boolean; v_rad integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  v_ok := coalesce(p_lat between -90 and 90 and p_lng between -180 and 180, false);
  if public.att_setting('geofence_enforced')
     and not (public.att_setting('lecturer_location_optional') and p_lat is null and p_lng is null) then
    if not v_ok then
      raise exception 'Location is required to start a class while the range check is on. Turn on location and try again.';
    end if;
    if p_acc is null or p_acc > 100 then
      raise exception 'Your location is too imprecise to set the class range. Step near a window and try again.';
    end if;
  end if;
  v_rad := least(greatest(coalesce(p_radius, 100), 50), 700);
  insert into qa_sessions (lecturer, course, ref_lat, ref_lng, ref_acc, radius_m)
    values (auth.uid(), trim(p_course),
            case when v_ok then p_lat end, case when v_ok then p_lng end, p_acc, v_rad)
    returning id into sid;
  return sid;
end $function$;

-- Tells a student's phone whether any class open right now uses location. Says nothing about codes.
create or replace function public.att_location_needed()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.sessions where expires_at > now() and ref_lat is not null)
$$;
revoke execute on function public.att_location_needed() from public, anon;
grant  execute on function public.att_location_needed() to authenticated;
commit;
