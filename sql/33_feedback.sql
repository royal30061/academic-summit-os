-- Run once in the Supabase SQL editor, after sql/11. Safe to re-run.
begin;
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  mood text not null check (mood in ('smooth','okay','problem','idea')),
  message text not null default '' check (length(message) <= 1000),
  context jsonb not null default '{}',
  anonymous boolean not null default false,
  status text not null default 'new' check (status in ('new','seen','done')),
  reply text
);
alter table public.feedback enable row level security;  -- no policies: only the functions below can touch it

create or replace function public.send_feedback(p_mood text, p_message text, p_context jsonb, p_anon boolean)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from feedback where user_id = auth.uid() and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Daily limit reached'; end if;
  if pg_column_size(p_context) > 2000 then raise exception 'Too much detail'; end if;
  insert into feedback (user_id, mood, message, context, anonymous)
  values (auth.uid(), p_mood, coalesce(p_message,''), coalesce(p_context,'{}'), coalesce(p_anon,false));
end $f$;

create or replace function public.my_feedback()
returns table (mood text, message text, reply text) language sql stable security definer set search_path to 'public' as $f$
  select mood, message, reply from feedback where user_id = auth.uid() order by created_at desc limit 10
$f$;

create or replace function public.admin_feedback(p_mood text default null)
returns table (id bigint, created_at timestamptz, mood text, message text, context jsonb, status text, reply text, who text)
language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(public.is_app_admin(), false) then raise exception 'Admins only'; end if;
  return query select f.id, f.created_at, f.mood, f.message, f.context, f.status, f.reply,
    case when f.anonymous then null else concat_ws(' | ', p.name, p.role, to_jsonb(p)->>'matric', to_jsonb(p)->>'program', to_jsonb(p)->>'level') end
  from feedback f left join profiles p on p.id = f.user_id
  where p_mood is null or f.mood = p_mood order by f.created_at desc limit 50;
end $f$;

create or replace function public.admin_feedback_update(p_id bigint, p_status text, p_reply text default null)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not coalesce(public.is_app_admin(), false) then raise exception 'Admins only'; end if;
  update feedback set status = p_status, reply = coalesce(left(p_reply, 1000), reply) where id = p_id;
end $f$;

revoke execute on function public.send_feedback(text,text,jsonb,boolean), public.my_feedback(), public.admin_feedback(text), public.admin_feedback_update(bigint,text,text) from public, anon;
grant  execute on function public.send_feedback(text,text,jsonb,boolean), public.my_feedback(), public.admin_feedback(text), public.admin_feedback_update(bigint,text,text) to authenticated;
commit;
