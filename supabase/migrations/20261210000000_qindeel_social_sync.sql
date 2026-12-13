-- Qindeel: second migration (backward compatible with 20261208000000_wird_schema.sql)
-- • closes RLS gaps found in the audit (client-writable streaks, open profile reads,
--   unchecked moment audiences, future-day completions)
-- • adds: progress snapshot sync, close friends, invite-code redemption, friend request
--   RPCs, privacy-filtered friend summaries, server-side streaks, group-streak + challenge XP,
--   memorization/recitation records, habits.
-- Nothing here ranks users against each other: there is no leaderboard query.

-- ───────────────────────── helpers ─────────────────────────
-- Ramadan day (1..30) "today" for a user, from their saved plan start date.
create or replace function public.ramadan_day_for(u uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (current_date - p.ramadan_start) + 1 from quran_plans p where p.user_id = u), 0);
$$;

-- ───────────────────────── profiles: no more open reads ─────────────────────────
-- Before: every signed-in user could read every profile (incl. city). Now: you, your
-- friends, and people with a pending request involving you. Search goes through find_user().
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles self and friends" on public.profiles for select to authenticated using (
  id = auth.uid() or are_friends(id, auth.uid())
  or exists (select 1 from friend_requests r where r.status = 'pending'
             and ((r.from_id = id and r.to_id = auth.uid()) or (r.to_id = id and r.from_id = auth.uid()))));

create or replace function public.find_user(q text)
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url from profiles p
  where p.id <> auth.uid() and length(q) >= 3
    and (p.username = lower(q) or p.username like lower(q) || '%')
  order by p.username limit 10;
$$;

-- ───────────────────────── friend requests & invitations ─────────────────────────
drop policy if exists "decline request" on public.friend_requests;
drop policy if exists "send request" on public.friend_requests;
-- all writes go through the functions below
create or replace function public.send_friend_request(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if target = me then raise exception 'cannot add yourself'; end if;
  if are_friends(me, target) then return 'already_friends'; end if;
  -- they already asked me → accept instead of creating a second request
  if exists (select 1 from friend_requests where from_id = target and to_id = me and status = 'pending') then
    perform accept_friend_request((select id from friend_requests where from_id = target and to_id = me and status = 'pending'));
    return 'accepted';
  end if;
  insert into friend_requests (from_id, to_id, status) values (me, target, 'pending')
    on conflict (from_id, to_id) do update set status = 'pending', created_at = now();
  insert into notifications (user_id, kind, payload) values (target, 'friend_request', jsonb_build_object('from', me));
  return 'sent';
end $$;

create or replace function public.decline_friend_request(req uuid) returns void
language sql security definer set search_path = public as $$
  update friend_requests set status = 'declined' where id = req and to_id = auth.uid() and status = 'pending';
$$;

create or replace function public.cancel_friend_request(req uuid) returns void
language sql security definer set search_path = public as $$
  delete from friend_requests where id = req and from_id = auth.uid() and status = 'pending';
$$;

-- Invite codes: sharing your code is consent, so redeeming it makes you friends directly.
create or replace function public.redeem_invite(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); inviter uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into inviter from profiles where invite_code = upper(trim(code));
  if inviter is null then raise exception 'invalid code'; end if;
  if inviter = me then raise exception 'own code'; end if;
  insert into friendships values (me, inviter, now()), (inviter, me, now()) on conflict do nothing;
  update friend_requests set status = 'accepted' where status = 'pending'
    and ((from_id = me and to_id = inviter) or (from_id = inviter and to_id = me));
  insert into notifications (user_id, kind, payload) values (inviter, 'invite_redeemed', jsonb_build_object('by', me));
  return inviter;
end $$;

-- unfriending also removes them from close friends (both directions)
create or replace function public.remove_friend(other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from friendships where (user_id = auth.uid() and friend_id = other) or (user_id = other and friend_id = auth.uid());
  delete from close_friends where (user_id = auth.uid() and friend_id = other) or (user_id = other and friend_id = auth.uid());
end $$;

-- ───────────────────────── close friends ─────────────────────────
create table if not exists public.close_friends (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);
alter table public.close_friends enable row level security;
create policy "own close list read" on public.close_friends for select to authenticated using (user_id = auth.uid());
create policy "add close friend" on public.close_friends for insert to authenticated
  with check (user_id = auth.uid() and are_friends(auth.uid(), friend_id));
create policy "remove close friend" on public.close_friends for delete to authenticated using (user_id = auth.uid());

-- ───────────────────────── moments: audience enforced on the server ─────────────────────────
-- 'group' now means the author's close-friends list at viewing time; 'selected' uses moment_audience.
create or replace function public.can_view_moment(m uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from moments mo
    where mo.id = m and mo.expires_at > now()
      and (mo.author_id = u
        or (are_friends(mo.author_id, u)
            and (mo.audience = 'all'
                 or (mo.audience = 'group' and exists (select 1 from close_friends c where c.user_id = mo.author_id and c.friend_id = u))
                 or (mo.audience = 'selected' and exists (select 1 from moment_audience a where a.moment_id = mo.id and a.viewer_id = u))))));
$$;

-- The author can always read their own rows directly. Needed for INSERT … RETURNING:
-- can_view_moment() looks the row up by id and cannot see it inside the inserting statement.
create policy "author reads own moments" on public.moments for select to authenticated using (author_id = auth.uid());

-- expiry is set by the server, not the client
create or replace function public.moments_fix_expiry() returns trigger
language plpgsql as $$
begin
  new.created_at := now();
  new.expires_at := now() + interval '24 hours';
  return new;
end $$;
drop trigger if exists moments_expiry on public.moments;
create trigger moments_expiry before insert on public.moments for each row execute function public.moments_fix_expiry();

-- a photo path must live in the author's own folder
alter table public.moments drop constraint if exists moments_path_owner;
alter table public.moments add constraint moments_path_owner check (split_part(storage_path, '/', 1) = author_id::text);

drop policy if exists "author sets audience" on public.moment_audience;
create policy "author reads audience" on public.moment_audience for select to authenticated using (
  exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));
create policy "author adds friends to audience" on public.moment_audience for insert to authenticated with check (
  exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()) and are_friends(auth.uid(), viewer_id));
create policy "author removes audience" on public.moment_audience for delete to authenticated using (
  exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));

-- replies: the author may delete replies on their photo; repliers may delete their own
create policy "delete reply" on public.moment_replies for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));

-- notify the author about reactions and replies
create or replace function public.notify_moment_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select author_id into a from moments where id = new.moment_id;
  if a is not null and a <> new.user_id then
    insert into notifications (user_id, kind, payload)
    values (a, case when tg_table_name = 'moment_replies' then 'moment_reply' else 'moment_reaction' end,
            jsonb_build_object('moment_id', new.moment_id, 'by', new.user_id));
  end if;
  return new;
end $$;
drop trigger if exists moment_reply_notify on public.moment_replies;
create trigger moment_reply_notify after insert on public.moment_replies for each row execute function public.notify_moment_activity();
drop trigger if exists moment_reaction_notify on public.moment_reactions;
create trigger moment_reaction_notify after insert on public.moment_reactions for each row execute function public.notify_moment_activity();

-- notifications are written by the server only (clients read and mark read)
drop policy if exists "own notifications" on public.notifications;
create policy "read own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "mark own notifications" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own notifications" on public.notifications for delete to authenticated using (user_id = auth.uid());

-- ───────────────────────── daily tasks: no completing future days ─────────────────────────
create or replace function public.daily_tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare today int := ramadan_day_for(new.user_id);
begin
  if new.status = 'completed' and today > 0 and new.ramadan_day > today then
    raise exception 'cannot complete a future day (%)', new.ramadan_day;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists daily_tasks_guard on public.daily_tasks;
create trigger daily_tasks_guard before insert or update on public.daily_tasks for each row execute function public.daily_tasks_guard();

-- ───────────────────────── streaks computed on the server ─────────────────────────
-- A day counts when every task row the user has for that day is completed (rest days and
-- frozen days keep the chain). Clients can no longer write streak_state.
drop policy if exists "own streak" on public.streak_state;
create policy "read own streak" on public.streak_state for select to authenticated using (user_id = auth.uid());

create or replace function public.recompute_streak(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare today int := greatest(ramadan_day_for(u), 0); d int; cur int := 0; best int := 0; run int := 0;
        rest int[]; frozen int[]; complete boolean;
begin
  select coalesce(rest_days, '{}'), coalesce(frozen_days, '{}') into rest, frozen from streak_state where user_id = u;
  rest := coalesce(rest, '{}'); frozen := coalesce(frozen, '{}');
  for d in 1 .. least(today, 30) loop
    select bool_and(status = 'completed') and count(*) > 0 into complete
      from daily_tasks where user_id = u and ramadan_day = d and (task_key in ('reading','memo','revision') or task_key like 'memo%');
    if coalesce(complete, false) or d = any(rest) or d = any(frozen) then run := run + 1;
    elsif d < today then run := 0;  -- today still in progress does not break the chain
    end if;
    best := greatest(best, run);
  end loop;
  cur := run;
  insert into streak_state (user_id, current, best) values (u, cur, best)
    on conflict (user_id) do update set current = excluded.current, best = greatest(streak_state.best, excluded.best);
  -- 7-day milestone XP, once per milestone
  if cur > 0 and cur % 7 = 0 then
    insert into xp_transactions (user_id, source_key, amount)
    values (u, 'streak7:' || today, coalesce((select amount from xp_config where key = 'streak7'), 50))
    on conflict (user_id, source_key) do nothing;
  end if;
end $$;

create or replace function public.daily_tasks_streak() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform recompute_streak(new.user_id); return new; end $$;
drop trigger if exists daily_tasks_streak on public.daily_tasks;
create trigger daily_tasks_streak after insert or update of status on public.daily_tasks for each row execute function public.daily_tasks_streak();

-- Spend a freeze (server checks the balance)
create or replace function public.use_streak_freeze(day int) returns int
language plpgsql security definer set search_path = public as $$
declare left_ int;
begin
  insert into streak_state (user_id) values (auth.uid()) on conflict do nothing;
  update streak_state set freezes_left = freezes_left - 1, frozen_days = array_append(frozen_days, day)
    where user_id = auth.uid() and freezes_left > 0 and not (day = any(frozen_days))
    returning freezes_left into left_;
  if left_ is null then raise exception 'no freezes left'; end if;
  perform recompute_streak(auth.uid());
  return left_;
end $$;

create or replace function public.toggle_rest_day(day int) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into streak_state (user_id) values (auth.uid()) on conflict do nothing;
  update streak_state set rest_days = case when day = any(rest_days) then array_remove(rest_days, day) else array_append(rest_days, day) end
    where user_id = auth.uid();
  perform recompute_streak(auth.uid());
end $$;

-- ───────────────────────── challenges: group streak + XP on the server ─────────────────────────
-- no checking in for days that have not happened yet
create or replace function public.checkin_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c challenges;
begin
  select * into c from challenges where id = new.challenge_id;
  if new.ramadan_day < c.start_day or new.ramadan_day >= c.start_day + c.days then raise exception 'day outside challenge'; end if;
  if ramadan_day_for(new.user_id) > 0 and new.ramadan_day > ramadan_day_for(new.user_id) then raise exception 'future day'; end if;
  return new;
end $$;
drop trigger if exists checkin_guard on public.challenge_checkins;
create trigger checkin_guard before insert on public.challenge_checkins for each row execute function public.checkin_guard();

-- consecutive days (ending at the latest fully-done day) on which EVERY member checked in
create or replace function public.challenge_group_streak(c uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare ch challenges; n int; d int; run int := 0;
begin
  if not (is_member(c, auth.uid()) or exists (select 1 from challenges where id = c and owner_id = auth.uid())) then return null; end if;
  select * into ch from challenges where id = c;
  select count(*) into n from challenge_members where challenge_id = c;
  for d in ch.start_day .. ch.start_day + ch.days - 1 loop
    if (select count(*) from challenge_checkins where challenge_id = c and ramadan_day = d) >= n and n > 0 then run := run + 1;
    elsif exists (select 1 from challenge_checkins where challenge_id = c and ramadan_day > d) then run := 0;
    end if;
  end loop;
  return run;
end $$;

-- finishing every day of a challenge grants challenge XP once
create or replace function public.challenge_xp() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch challenges;
begin
  select * into ch from challenges where id = new.challenge_id;
  if (select count(*) from challenge_checkins where challenge_id = ch.id and user_id = new.user_id) >= ch.days then
    insert into xp_transactions (user_id, source_key, amount)
    values (new.user_id, 'challenge:' || ch.id, coalesce((select amount from xp_config where key = 'challenge'), 30))
    on conflict (user_id, source_key) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists challenge_checkin_xp on public.challenge_checkins;
create trigger challenge_checkin_xp after insert on public.challenge_checkins for each row execute function public.challenge_xp();

create or replace function public.challenge_uncheck_xp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from xp_transactions where user_id = old.user_id and source_key = 'challenge:' || old.challenge_id;
  return old;
end $$;
drop trigger if exists challenge_uncheck_xp on public.challenge_checkins;
create trigger challenge_uncheck_xp after delete on public.challenge_checkins for each row execute function public.challenge_uncheck_xp();

-- ───────────────────────── friend summary (privacy filtered) ─────────────────────────
-- What a friend card shows. Each field is null when the owner hides it.
create or replace function public.friend_summaries()
returns table (id uuid, username text, display_name text, avatar_url text, xp int, streak int, days_done int, is_close boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url,
    case when coalesce(ps.show_xp, true) then (select coalesce(sum(amount), 0)::int from xp_transactions x where x.user_id = p.id) end,
    case when coalesce(ps.show_streak, true) then (select s.current from streak_state s where s.user_id = p.id) end,
    case when coalesce(ps.show_journey, true) then (
      select count(distinct ramadan_day)::int from daily_tasks t where t.user_id = p.id and t.status = 'completed') end,
    exists (select 1 from close_friends c where c.user_id = auth.uid() and c.friend_id = p.id)
  from friendships f join profiles p on p.id = f.friend_id
  left join privacy_settings ps on ps.user_id = p.id
  where f.user_id = auth.uid()
  order by p.display_name;  -- alphabetical, never ranked by score
$$;

-- ───────────────────────── progress sync ─────────────────────────
create table if not exists public.user_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  state jsonb not null,
  client_updated_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.user_state enable row level security;
create policy "own state" on public.user_state for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  language text not null default 'ar' check (language in ('en','ar')),
  recitation jsonb not null default '{"provider":"device","reciter":"ar.alafasy","playbackRate":1,"showHeard":true}',
  moments_default text not null default 'all' check (moments_default in ('all','group')),
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
create policy "own settings" on public.user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── recitation & memorization records ─────────────────────────
create table if not exists public.recitation_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('reading','memorization','review')),
  ramadan_day int not null check (ramadan_day between 0 and 30),
  duration_ms int not null check (duration_ms >= 0),
  words int not null check (words >= 0),
  correct int not null check (correct >= 0 and correct <= words),
  independent int not null check (independent >= 0 and independent <= correct),
  mistakes int not null default 0,
  verified boolean not null,         -- false = self-reported or simulated
  pages int[], verses text[],
  created_at timestamptz not null default now()
);
create index if not exists on_sessions_user on public.recitation_sessions (user_id, created_at);
alter table public.recitation_sessions enable row level security;
create policy "own sessions" on public.recitation_sessions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.verse_memory (
  user_id uuid not null references public.profiles(id) on delete cascade,
  verse_key text not null check (verse_key ~ '^[0-9]{1,3}:[0-9]{1,3}$'),
  stage int not null check (stage between 1 and 6),
  ease real not null default 2.5,
  interval_days int not null default 0,
  due_day int not null,
  reps int not null default 0,
  lapses int not null default 0,
  good_days int[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, verse_key)
);
alter table public.verse_memory enable row level security;
create policy "own memory" on public.verse_memory for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── habits ─────────────────────────
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  icon text not null default 'check',
  created_at timestamptz not null default now()
);
create table if not exists public.habit_checks (
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  ramadan_day int not null check (ramadan_day between 1 and 30),
  primary key (habit_id, ramadan_day)
);
alter table public.habits enable row level security;
alter table public.habit_checks enable row level security;
create policy "own habits" on public.habits for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own habit checks" on public.habit_checks for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from habits h where h.id = habit_id and h.user_id = auth.uid()));

-- ───────────────────────── profile row on sign-up ─────────────────────────
-- Creates the profile + settings rows the moment an auth user exists, so RLS-protected
-- inserts never race the first login. Username is a placeholder until onboarding sets it.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username, display_name)
  values (new.id, 'user_' || substr(replace(new.id::text, '-', ''), 1, 10), split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  insert into privacy_settings (user_id) values (new.id) on conflict do nothing;
  insert into user_settings (user_id) values (new.id) on conflict do nothing;
  insert into streak_state (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- functions callable by signed-in users only
revoke all on function public.find_user(text), public.send_friend_request(uuid), public.decline_friend_request(uuid),
  public.cancel_friend_request(uuid), public.redeem_invite(text), public.remove_friend(uuid), public.use_streak_freeze(int),
  public.toggle_rest_day(int), public.challenge_group_streak(uuid), public.friend_summaries(), public.recompute_streak(uuid)
  from public, anon;
grant execute on function public.find_user(text), public.send_friend_request(uuid), public.decline_friend_request(uuid),
  public.cancel_friend_request(uuid), public.redeem_invite(text), public.remove_friend(uuid), public.use_streak_freeze(int),
  public.toggle_rest_day(int), public.challenge_group_streak(uuid), public.friend_summaries()
  to authenticated;
-- recompute_streak is internal (called by triggers): not granted to clients
