-- Qindeel: fifth migration. The journey is every Hijri month, not only Ramadan.
--
-- quran_plans.ramadan_start keeps its name but now means "day 1 of the current Hijri month",
-- and month_length (29 or 30) says how long that month is. Day numbers (ramadan_day) stay
-- 1..30 inside a month; daily_tasks rows also carry the month they belong to (month_start),
-- so a new month never overwrites, completes or re-grants the last one.
-- When the client moves the plan to the next month, the finished month's streak is handed
-- over (freezes held, chain, counters): same rule as monthCarry() in src/lib/streak.ts.

-- ───────────────────────── the month on the plan ─────────────────────────
alter table public.quran_plans add column if not exists month_length int not null default 30;
alter table public.quran_plans drop constraint if exists quran_plans_month_length_check;
alter table public.quran_plans add constraint quran_plans_month_length_check check (month_length between 29 and 30);

create or replace function public.plan_start_for(u uuid) returns date
language sql stable security definer set search_path = public as $$
  select p.ramadan_start from quran_plans p where p.user_id = u;
$$;
create or replace function public.month_length_for(u uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select p.month_length from quran_plans p where p.user_id = u), 30);
$$;

-- ───────────────────────── daily tasks belong to a month ─────────────────────────
alter table public.daily_tasks add column if not exists month_start date;
update public.daily_tasks t set month_start = coalesce(plan_start_for(t.user_id), date '2027-02-08') where month_start is null;
alter table public.daily_tasks alter column month_start set not null;
alter table public.daily_tasks drop constraint if exists daily_tasks_pkey;
alter table public.daily_tasks add primary key (user_id, month_start, ramadan_day, task_key);

-- rows sent without a month get the plan's current month (runs before daily_tasks_guard: triggers fire by name)
create or replace function public.daily_tasks_month() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.month_start is null then new.month_start := coalesce(plan_start_for(new.user_id), current_date); end if;
  return new;
end $$;
drop trigger if exists daily_tasks_a_month on public.daily_tasks;
create trigger daily_tasks_a_month before insert or update on public.daily_tasks for each row execute function public.daily_tasks_month();

-- no completing future days of the current month, nor any day of a month that has not started
create or replace function public.daily_tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare today int := ramadan_day_for(new.user_id); cur date := plan_start_for(new.user_id);
begin
  -- checked when a day is completed, not when its row is only moved (see plan_month_recompute)
  if new.status = 'completed' and cur is not null
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.ramadan_day is distinct from new.ramadan_day) then
    if new.month_start > cur then raise exception 'cannot complete a future month'; end if;
    if new.month_start = cur and today > 0 and new.ramadan_day > today then
      raise exception 'cannot complete a future day (%)', new.ramadan_day;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- XP keys name the month, so day 5 of the next month earns its own XP
update public.xp_transactions x
   set source_key = 'task:' || coalesce(plan_start_for(x.user_id), date '2027-02-08') || ':' || substr(x.source_key, 6)
 where x.source_key ~ '^task:[0-9]+:';
create or replace function public.grant_task_xp() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := 'task:' || new.month_start || ':' || new.ramadan_day || ':' || new.task_key; amt int;
begin
  if new.status = 'completed' then
    select amount into amt from xp_config where key = split_part(new.task_key, ':', 1);
    insert into xp_transactions (user_id, source_key, amount) values (new.user_id, k, coalesce(amt, 5))
      on conflict (user_id, source_key) do nothing;
  else
    delete from xp_transactions where user_id = new.user_id and source_key = k;  -- un-completing removes XP
  end if;
  return new;
end $$;

-- a level is a day of the current month
create or replace function public.level_complete(u uuid, d int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select bool_and(status = 'completed') and count(*) > 0 from daily_tasks
    where user_id = u and month_start = plan_start_for(u) and ramadan_day = d
      and (task_key in ('reading','memo','revision') or task_key like 'memo%')), false);
$$;

-- ───────────────────────── the streak carried between months ─────────────────────────
alter table public.streak_state
  add column if not exists carry_balance int not null default 0,
  add column if not exists carry_run int not null default 0,
  add column if not exists carry_earn int not null default 0,
  add column if not exists carry_frun int not null default 0,
  add column if not exists carry_best int not null default 0;

-- The ledger walk, now starting from the carry and walking the month's own length.
-- upto: walk as if that were today (used to close a finished month).
drop function if exists public.freeze_ledger(uuid, int, boolean);
create or replace function public.freeze_ledger(u uuid, extra_frozen int default null, extra_out boolean default false, upto int default null)
returns table (balance int, ok boolean, cur int, best int, earn int, frun int)
language plpgsql stable security definer set search_path = public as $$
declare today int := coalesce(upto, greatest(ramadan_day_for(u), 0)); mlen int := month_length_for(u); since date := plan_start_for(u);
        last int; d int; bal int := 0; good boolean := true;
        run int := 0; er int := 0; top int := 0; fr int := 0; rest int[]; frozen int[]; spent int[]; g record; gday int; x int;
begin
  select coalesce(s.rest_days, '{}'), coalesce(s.frozen_days, '{}'), coalesce(s.freeze_spent_on, '{}'),
         s.carry_balance, s.carry_run, s.carry_earn, s.carry_frun, s.carry_best
    into rest, frozen, spent, bal, run, er, fr, top
    from streak_state s where s.user_id = u;
  rest := coalesce(rest, '{}'); frozen := coalesce(frozen, '{}'); spent := coalesce(spent, '{}');
  bal := coalesce(bal, 0); run := coalesce(run, 0); er := coalesce(er, 0); fr := coalesce(fr, 0); top := greatest(coalesce(top, 0), run);
  last := least(today, mlen);
  gday := greatest(1, least(today, mlen));
  if extra_frozen is not null then frozen := array_append(frozen, extra_frozen); spent := array_append(spent, gday); end if;
  for d in 1 .. last loop
    -- gifts are numbered by day of the month: only this month's count
    for g in select (to_id = u) as incoming from freeze_gifts
              where ((to_id = u and to_day = d) or (from_id = u and from_day = d)) and (since is null or created_at::date >= since)
              order by created_at loop
      if g.incoming then bal := least(2, bal + 1); else bal := bal - 1; end if;
    end loop;
    if extra_out and d = gday then bal := bal - 1; end if;
    foreach x in array spent loop if x = d then bal := bal - 1; end if; end loop;
    if level_complete(u, d) then
      run := run + 1; er := er + 1; fr := 0;
      if er % 4 = 0 then bal := least(2, bal + 1); end if;
    elsif d = any(frozen) then fr := fr + 1;            -- bridge
    elsif d = any(rest) then null;                      -- bridge
    elsif d < today then
      -- the day ended without its level: a freeze covers it automatically, if there is one
      if bal > 0 and fr < 2 then bal := bal - 1; fr := fr + 1;
      else run := 0; er := 0; fr := 0;
      end if;
    end if;                                             -- today still in progress does not break the chain
    if bal < 0 then good := false; bal := 0; end if;
    top := greatest(top, run);
  end loop;
  for g in select (to_id = u) as incoming from freeze_gifts
            where ((to_id = u and to_day > last) or (from_id = u and from_day > last)) and (since is null or created_at::date >= since) loop
    if g.incoming then bal := least(2, bal + 1); else bal := bal - 1; end if;
  end loop;
  if extra_out and gday > last then bal := bal - 1; end if;
  foreach x in array spent loop if x > last then bal := bal - 1; end if; end loop;
  if bal < 0 then good := false; bal := 0; end if;
  return query select bal, good, run, top, er, fr;
end $$;

create or replace function public.recompute_streak(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l record; today int := greatest(ramadan_day_for(u), 0);
begin
  select * into l from freeze_ledger(u);
  insert into streak_state (user_id, current, best, freezes_left) values (u, l.cur, l.best, l.balance)
    on conflict (user_id) do update set current = excluded.current, best = greatest(streak_state.best, excluded.best), freezes_left = excluded.freezes_left;
  -- 7-day milestone XP, once per milestone (the key names the month)
  if l.cur > 0 and l.cur % 7 = 0 then
    insert into xp_transactions (user_id, source_key, amount)
    values (u, 'streak7:' || coalesce(plan_start_for(u)::text, '') || ':' || today, coalesce((select amount from xp_config where key = 'streak7'), 50))
    on conflict (user_id, source_key) do nothing;
  end if;
end $$;

create or replace function public.use_streak_freeze(day int) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today int; mlen int; fr int[]; rs int[]; n int := 1; d int; l record;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into streak_state (user_id) values (me) on conflict do nothing;
  perform 1 from streak_state where user_id = me for update;
  mlen := month_length_for(me);
  today := least(greatest(ramadan_day_for(me), 0), mlen);
  if day < 1 or day > today then raise exception 'cannot freeze a future day (%)', day; end if;
  select frozen_days, rest_days into fr, rs from streak_state where user_id = me;
  if day = any(fr) then raise exception 'day already frozen'; end if;
  if day = any(rs) then raise exception 'rest day'; end if;
  if level_complete(me, day) then raise exception 'day already complete'; end if;
  d := day - 1; while d >= 1 and d = any(fr) loop n := n + 1; d := d - 1; end loop;
  d := day + 1; while d <= mlen and d = any(fr) loop n := n + 1; d := d + 1; end loop;
  if n > 2 then raise exception 'at most 2 frozen days in a row'; end if;
  select * into l from freeze_ledger(me, day);
  if not l.ok then raise exception 'no freezes left'; end if;
  update streak_state set frozen_days = array_append(frozen_days, day), freeze_spent_on = array_append(freeze_spent_on, greatest(today, 1)) where user_id = me;
  perform recompute_streak(me);
  return (select freezes_left from streak_state where user_id = me);
end $$;

-- Moving the plan to a new month (day 1 at least 25 days later) closes the old month:
-- its ledger, walked to the end, becomes the carry; the per-month day lists start empty.
-- A skipped month breaks the chain but keeps the freezes held. A shift of a day or two
-- (moon sighting) is not a new month.
create or replace function public.plan_month_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare l record; gap int;
begin
  if old.ramadan_start is not distinct from new.ramadan_start then return new; end if;
  gap := new.ramadan_start - old.ramadan_start;
  if gap < 25 then return new; end if;
  insert into streak_state (user_id) values (new.user_id) on conflict do nothing;
  -- still the old plan row here (BEFORE trigger), so the walk covers the finished month
  select * into l from freeze_ledger(new.user_id, null, false, old.month_length + 1);
  update streak_state set
    carry_balance = l.balance,
    carry_run = case when gap <= old.month_length + 2 then l.cur else 0 end,
    carry_earn = case when gap <= old.month_length + 2 then l.earn else 0 end,
    carry_frun = case when gap <= old.month_length + 2 then l.frun else 0 end,
    carry_best = l.best,
    rest_days = '{}', frozen_days = '{}', freeze_spent_on = '{}'
  where user_id = new.user_id;
  return new;
end $$;
drop trigger if exists plan_month_change on public.quran_plans;
create trigger plan_month_change before update of ramadan_start on public.quran_plans for each row execute function public.plan_month_change();

create or replace function public.plan_month_recompute() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- a shift of a few days (moon sighting) is the same month: its rows and XP follow the new start
  if tg_op = 'UPDATE' and old.ramadan_start is distinct from new.ramadan_start and abs(new.ramadan_start - old.ramadan_start) < 25 then
    update daily_tasks set month_start = new.ramadan_start where user_id = new.user_id and month_start = old.ramadan_start;
    update xp_transactions set source_key = 'task:' || new.ramadan_start || substr(source_key, length('task:' || old.ramadan_start) + 1)
     where user_id = new.user_id and source_key like 'task:' || old.ramadan_start || ':%';
  end if;
  perform recompute_streak(new.user_id);
  return new;
end $$;
drop trigger if exists plan_month_recompute on public.quran_plans;
create trigger plan_month_recompute after insert or update of ramadan_start, month_length on public.quran_plans for each row execute function public.plan_month_recompute();

-- ───────────────────────── friend cards count this month only ─────────────────────────
create or replace function public.friend_summaries()
returns table (id uuid, username text, display_name text, avatar_url text, xp int, streak int, days_done int, is_close boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url,
    case when coalesce(ps.show_xp, true) then (select coalesce(sum(amount), 0)::int from xp_transactions x where x.user_id = p.id) end,
    case when coalesce(ps.show_streak, true) then (select s.current from streak_state s where s.user_id = p.id) end,
    case when coalesce(ps.show_journey, true) then (
      select count(distinct ramadan_day)::int from daily_tasks t
       where t.user_id = p.id and t.status = 'completed' and t.month_start = plan_start_for(p.id)) end,
    exists (select 1 from close_friends c where c.user_id = auth.uid() and c.friend_id = p.id)
  from friendships f join profiles p on p.id = f.friend_id
  left join privacy_settings ps on ps.user_id = p.id
  where f.user_id = auth.uid()
  order by p.display_name;  -- alphabetical, never ranked by score
$$;

-- bring every stored streak in line (new XP keys, month-aware ledger)
do $$ declare r record; begin for r in select user_id from streak_state loop perform recompute_streak(r.user_id); end loop; end $$;

-- internal helpers read any user's rows: not callable by clients
revoke all on function public.freeze_ledger(uuid, int, boolean, int), public.level_complete(uuid, int),
  public.plan_start_for(uuid), public.month_length_for(uuid), public.plan_month_change(), public.plan_month_recompute(), public.daily_tasks_month()
  from public, anon, authenticated;
