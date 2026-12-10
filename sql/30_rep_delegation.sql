-- =====================================================================
-- Academic Summit - sql/30: let the lecturer hand check-in to the class rep
-- Run ONCE in the Supabase SQL editor AFTER sql/24 and sql/27. Safe to re-run.
--
-- 1. rep_delegation: a per-lecturer, per-course switch ("Let class rep run check-in").
-- 2. With it ON, the course's class rep can, on the lecturer's LIVE class:
--      - issue a new 5-digit code at once (no approval step)        -> rep_issue_code
--      - broadcast the Bluetooth beacon from THE REP'S phone         -> ble_rep_rotate_token, rep_open_checkin_window
--    With it OFF the old rule applies (one re-issue request, lecturer approves) and the rep's Bluetooth stops at once.
-- 3. The class still belongs to the lecturer: records, exports, level/department rules (sql/25, 27) are unchanged.
-- 4. Only ONE phone may broadcast per class (sessions.ble_issuer_id). The lecturer can take it back (ble_take_over).
--    ble_rotate_token is re-created: same as sql/18 plus that single-broadcaster rule.
-- The rep cannot START a class. The lecturer starts it; the rep runs it.
-- NOT run against a database here. Checks and undo are at the bottom.
-- =====================================================================
begin;

alter table public.sessions add column if not exists ble_issuer_id uuid;
alter table public.sessions add column if not exists ble_issuer_at timestamptz;

create or replace function public.att_course_key(p text)
returns text language sql immutable as
$$ select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')) $$;

create table if not exists public.rep_delegation (
  lecturer_id uuid not null references auth.users(id) on delete cascade,
  course_key  text not null,
  allow_codes boolean not null default false,
  updated_at  timestamptz not null default now(),
  primary key (lecturer_id, course_key)
);
alter table public.rep_delegation enable row level security;     -- no policies: reachable only through the functions below

-- ---------- lecturer: the switch ----------
create or replace function public.lecturer_set_rep_delegation(p_course text, p_on boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_key text := public.att_course_key(p_course); v_on boolean := coalesce(p_on, false);
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_is_lecturer() then raise exception 'Lecturers only'; end if;
  if v_key = '' then raise exception 'Choose a course'; end if;
  insert into public.rep_delegation (lecturer_id, course_key, allow_codes, updated_at)
    values (auth.uid(), v_key, v_on, now())
    on conflict (lecturer_id, course_key) do update set allow_codes = excluded.allow_codes, updated_at = now();
  if not v_on then
    -- the rep's Bluetooth stops working immediately
    update public.sessions
       set ble_token = null, ble_prev_token = null, ble_issuer_id = null, ble_issuer_at = null
     where lecturer_id = auth.uid() and public.att_course_key(course) = v_key
       and ble_issuer_id is not null and ble_issuer_id <> auth.uid();
  end if;
  insert into public.attendance_audit (session_id, actor_id, action, reason)
    values (null, auth.uid(), case when v_on then 'rep_delegation_on' else 'rep_delegation_off' end, v_key);
  return v_on;
end $function$;

create or replace function public.lecturer_rep_delegations()
returns table (course_key text, allow_codes boolean)
language sql stable security definer set search_path to 'public' as
$$ select d.course_key, d.allow_codes from public.rep_delegation d where d.lecturer_id = auth.uid() $$;

-- ---------- "is the caller an authorised rep for this live class?" ----------
-- course_reps is not in this repo, so the lecturer link is detected: if the table has a lecturer column
-- (lecturer_id / appointed_by / lecturer) the rep must also have been appointed by THIS lecturer.
do $do$
declare v_col text; v_link text := '';
begin
  select column_name into v_col from information_schema.columns
   where table_schema = 'public' and table_name = 'course_reps' and column_name in ('lecturer_id', 'appointed_by', 'lecturer')
   order by case column_name when 'lecturer_id' then 1 when 'appointed_by' then 2 else 3 end limit 1;
  if v_col is not null then v_link := format(' and r.%I = s.lecturer_id', v_col);
  else raise notice 'course_reps has no lecturer column: a rep of this course code is accepted for any lecturer who switched delegation on for it.';
  end if;
  execute format($f$
    create or replace function public.att_rep_allowed(p_session uuid)
    returns boolean language sql stable security definer set search_path to 'public' as
    $body$ select exists (
      select 1 from public.sessions s
        join public.course_reps r on r.rep_id = auth.uid() and r.revoked_at is null
                                 and public.att_course_key(r.course) = public.att_course_key(s.course)%s
        join public.rep_delegation d on d.lecturer_id = s.lecturer_id
                                    and d.course_key = public.att_course_key(s.course) and d.allow_codes
       where s.id = p_session and s.cancelled_at is null) $body$ $f$, v_link);
end $do$;
revoke execute on function public.att_rep_allowed(uuid) from public, anon;
grant  execute on function public.att_rep_allowed(uuid) to authenticated;

create or replace function public.rep_delegation_status(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_ok boolean; v_iss uuid; v_at timestamptz; v_ble text := 'off';
begin
  if auth.uid() is null then return jsonb_build_object('allowed', false, 'ble', 'off'); end if;
  v_ok := public.att_rep_allowed(p_session_id);
  if v_ok then
    select ble_issuer_id, ble_issuer_at into v_iss, v_at from public.sessions where id = p_session_id;
    if v_iss is not null and v_at > now() - interval '100 seconds' then
      v_ble := case when v_iss = auth.uid() then 'mine' else 'other' end;
    end if;
  end if;
  return jsonb_build_object('allowed', coalesce(v_ok, false), 'ble', v_ble);
end $function$;

-- ---------- rep: issue a new code (no approval when delegation is on) ----------
create or replace function public.rep_issue_code(p_session uuid)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare v_code text; i int := 0; v_life interval; v_n int;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_rep_allowed(p_session) then
    raise exception 'Your lecturer has not allowed class reps to issue codes for this class.';
  end if;
  select count(*) into v_n from public.attendance_audit
   where session_id = p_session and actor_id = auth.uid() and action = 'rep_issued_code' and created_at > now() - interval '1 minute';
  if v_n >= 6 then raise exception 'Too many new codes in a minute. Wait a little.'; end if;
  v_life := make_interval(secs => greatest(least(public.att_num('code_life_s', 60), 300), 20));
  loop
    v_code := lpad(floor(random() * 100000)::int::text, 5, '0');
    if not exists (select 1 from public.sessions where code = v_code and expires_at > now()) then exit; end if;
    i := i + 1; if i >= 8 then raise exception 'Could not make a fresh code. Try again.'; end if;
  end loop;
  update public.sessions set code = v_code, expires_at = now() + v_life where id = p_session;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'rep_issued_code');
  return v_code;
end $function$;

-- ---------- Bluetooth: one broadcaster per class ----------
create or replace function public.ble_rotate_token(p_session uuid, p_token text)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_iss uuid; v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_token is null or p_token !~ '^[A-Z2-9]{4,8}$' then raise exception 'Bad token'; end if;
  select ble_issuer_id, ble_issuer_at into v_iss, v_at from public.sessions where id = p_session and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  if v_iss is not null and v_iss <> auth.uid() and v_at > now() - interval '100 seconds' then
    raise exception 'Bluetooth is running on your class rep''s phone. Use Take over in the Class reps card to move it back to yours.';
  end if;
  update public.sessions
     set ble_prev_token = ble_token, ble_prev_at = ble_token_at,
         ble_token = p_token, ble_token_at = now(), ble_issuer_id = auth.uid(), ble_issuer_at = now()
   where id = p_session and lecturer_id = auth.uid();
end $function$;
revoke execute on function public.ble_rotate_token(uuid, text) from public, anon;
grant  execute on function public.ble_rotate_token(uuid, text) to authenticated;

create or replace function public.ble_rep_rotate_token(p_session uuid, p_token text)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_iss uuid; v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_token is null or p_token !~ '^[A-Z2-9]{4,8}$' then raise exception 'Bad token'; end if;
  if not public.att_rep_allowed(p_session) then
    raise exception 'Your lecturer has not allowed class reps to run Bluetooth check-in for this class.';
  end if;
  select ble_issuer_id, ble_issuer_at into v_iss, v_at from public.sessions where id = p_session;
  if v_iss is not null and v_iss <> auth.uid() and v_at > now() - interval '100 seconds' then
    raise exception 'Bluetooth is already running on another phone for this class.';
  end if;
  update public.sessions
     set ble_prev_token = ble_token, ble_prev_at = ble_token_at,
         ble_token = p_token, ble_token_at = now(), ble_issuer_id = auth.uid(), ble_issuer_at = now()
   where id = p_session;
  if v_iss is distinct from auth.uid() then   -- log only when the broadcaster changes, not on every rotation
    insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'rep_ble_started');
  end if;
end $function$;

create or replace function public.rep_open_checkin_window(p_session uuid, p_minutes integer default 2)
returns timestamptz language plpgsql security definer set search_path to 'public' as $function$
declare v_until timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutes, 2), 1), 10));
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if not public.att_rep_allowed(p_session) then
    raise exception 'Your lecturer has not allowed class reps to open check-in for this class.';
  end if;
  update public.sessions set checkin_open_until = v_until where id = p_session;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'window_opened_by_rep');
  return v_until;
end $function$;

-- stop broadcasting (the current broadcaster only)
create or replace function public.ble_release(p_session uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  update public.sessions set ble_token = null, ble_prev_token = null, ble_issuer_id = null, ble_issuer_at = null
   where id = p_session and ble_issuer_id = auth.uid();
  return found;
end $function$;

-- lecturer: move Bluetooth back to the lecturer's phone
create or replace function public.ble_take_over(p_session uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  update public.sessions set ble_token = null, ble_prev_token = null, ble_issuer_id = null, ble_issuer_at = null
   where id = p_session and lecturer_id = auth.uid();
  if not found then raise exception 'Not your class'; end if;
  insert into public.attendance_audit (session_id, actor_id, action) values (p_session, auth.uid(), 'ble_taken_back');
  return true;
end $function$;

revoke execute on function public.lecturer_set_rep_delegation(text, boolean), public.lecturer_rep_delegations(),
  public.rep_delegation_status(uuid), public.rep_issue_code(uuid), public.ble_rep_rotate_token(uuid, text),
  public.rep_open_checkin_window(uuid, integer), public.ble_release(uuid), public.ble_take_over(uuid) from public, anon;
grant  execute on function public.lecturer_set_rep_delegation(text, boolean), public.lecturer_rep_delegations(),
  public.rep_delegation_status(uuid), public.rep_issue_code(uuid), public.ble_rep_rotate_token(uuid, text),
  public.rep_open_checkin_window(uuid, integer), public.ble_release(uuid), public.ble_take_over(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';

-- ---------------- checks (read-only) ----------------
-- select proname from pg_proc where proname in ('lecturer_set_rep_delegation','lecturer_rep_delegations','att_rep_allowed','rep_delegation_status',
--   'rep_issue_code','ble_rep_rotate_token','rep_open_checkin_window','ble_release','ble_take_over') order by 1;      -- expect 9 rows
-- select prosrc like '%ble_issuer_id%' from pg_proc where proname = 'ble_rotate_token';                              -- expect true
-- Undo: re-run sql/18's ble_rotate_token block, then:
--   drop function if exists public.rep_issue_code(uuid), public.ble_rep_rotate_token(uuid, text), public.rep_open_checkin_window(uuid, integer),
--     public.ble_release(uuid), public.ble_take_over(uuid), public.rep_delegation_status(uuid), public.att_rep_allowed(uuid),
--     public.lecturer_set_rep_delegation(text, boolean), public.lecturer_rep_delegations();   drop table if exists public.rep_delegation;
