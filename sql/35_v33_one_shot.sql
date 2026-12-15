-- Academic Summit v33: ONE script. Paste it all into the Supabase SQL editor and run it once.
-- It runs as a single transaction: if anything fails, NOTHING changes. Safe to run again.
-- The table at the bottom shows what applied.

-- 1) Stops the 'column "verified" does not exist' errors (nobody is verified, so that function simply exits).
alter table public.profiles add column if not exists verified boolean not null default false;

-- 2) Code life: 90 seconds when a class starts, 30 seconds for each "add time".
insert into public.app_settings (key, value, num_value) values ('code_life_s', false, 30)
on conflict (key) do update set num_value = 30;

do $q$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'start_session' loop
    d := pg_get_functiondef(r.oid);
    if position('make_interval(secs => greatest(least(public.att_num(''code_life_s'', 60), 300), 20))' in d) > 0 then
      execute replace(d, 'make_interval(secs => greatest(least(public.att_num(''code_life_s'', 60), 300), 20))', 'interval ''90 seconds''');
    end if;
  end loop;
end $q$;

-- 3) "Add more time" keeps the SAME code, never shortens it, and keeps the Nearby check-in window open too.
create or replace function public.reissue_session(p_session_id uuid)
returns table(s_code text, s_expires timestamptz)
language plpgsql security definer set search_path to 'public' as $f$
declare v_exp timestamptz := now() + make_interval(secs => greatest(least(public.att_num('code_life_s', 60), 300), 20));
begin
  update public.sessions s
     set expires_at = greatest(s.expires_at, v_exp),
         created_at = now(),
         checkin_open_until = case when s.checkin_open_until is null then null
                                   else greatest(s.checkin_open_until, v_exp) end
   where s.id = p_session_id and s.lecturer_id = auth.uid() and s.cancelled_at is null
  returning s.code, s.expires_at into s_code, s_expires;
  if not found then raise exception 'Not your session'; end if;
  return next;
end $f$;

-- 4) When the lecturer approves a course rep's request: same code, more time (no new code that kills the old one).
create or replace function public.decide_reissue(p_id uuid, p_ok boolean)
returns text language plpgsql security definer set search_path to 'public' as $f$
declare v_sid uuid; v_code text;
        v_exp timestamptz := now() + make_interval(secs => greatest(least(public.att_num('code_life_s', 60), 300), 20));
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
  update public.sessions s
     set expires_at = greatest(s.expires_at, v_exp),
         checkin_open_until = case when s.checkin_open_until is null then null
                                   else greatest(s.checkin_open_until, v_exp) end
   where s.id = v_sid and s.cancelled_at is null
  returning s.code into v_code;
  if v_code is null then raise exception 'That class is no longer open'; end if;
  update public.rep_reissue_requests set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = p_id;
  return v_code;
end $f$;

-- 5) A student who already marked a class is told so (typed-code check-ins only).
create or replace function public.att_already_marked()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.method = 'code' and auth.uid() is not null and new.student_id = auth.uid()
     and exists (select 1 from public.attendance a where a.session_id = new.session_id and a.student_id = new.student_id) then
    raise exception 'You have already marked this class.';
  end if;
  return new;
end $f$;

drop trigger if exists att_already_marked_trg on public.attendance;
create trigger att_already_marked_trg before insert on public.attendance
  for each row execute function public.att_already_marked();

notify pgrst, 'reload schema';

-- 6) What applied (the last two kinds of rows are for me: send them if the rep problem is still there).
select 'profiles.verified column' as item,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'profiles' and column_name = 'verified')
            then 'OK' else 'NOT APPLIED' end as detail
union all
select 'class start lasts 90 s',
       case when coalesce((select bool_and(p.prosrc like '%interval ''90 seconds''%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'start_session'), false)
            then 'OK' else 'CHECK: send me this row' end
union all
select 'add-time seconds', coalesce((select num_value::text from public.app_settings where key = 'code_life_s'), 'missing')
union all
select 'add time keeps the same code',
       case when coalesce((select bool_and(p.prosrc not like '%random()%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'reissue_session'), false)
            then 'OK' else 'NOT APPLIED' end
union all
select 'rep approval keeps the same code',
       case when coalesce((select bool_and(p.prosrc not like '%random()%') from pg_proc p
                            where p.pronamespace = 'public'::regnamespace and p.proname = 'decide_reissue'), false)
            then 'OK' else 'NOT APPLIED' end
union all
select 'already-marked message',
       case when exists (select 1 from pg_trigger where tgname = 'att_already_marked_trg' and not tgisinternal)
            then 'OK' else 'NOT APPLIED' end
union all
select 'appoint_rep (send me this)', pg_get_functiondef(p.oid)
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'appoint_rep'
union all
select 'rep index (send me this)', i.indexdef
  from pg_indexes i where i.schemaname = 'public' and i.tablename like '%rep%';
