-- Qindeel: third migration. Streak freezes become a ledger (same rules as src/lib/streak.ts).
--  • a completed level adds one point; rest and frozen days keep the chain but add nothing
--  • one freeze is earned for every 4 completed levels in a row
--  • a user holds at most 2 freezes
--  • one freeze covers one day; at most 2 frozen days in a row
--  • friends can gift a freeze: it moves from the sender's balance to the receiver's
-- The balance is computed here from facts (completed days, frozen days, gifts); nobody writes it.

alter table public.streak_state alter column freezes_left set default 0;
-- the Ramadan day each freeze was spent on (parallel to frozen_days): a missed day is often
-- frozen the day after, with a freeze that arrived in between
alter table public.streak_state add column if not exists freeze_spent_on int[] not null default '{}';
update public.streak_state set freeze_spent_on = frozen_days where cardinality(freeze_spent_on) = 0 and cardinality(frozen_days) > 0;

create table if not exists public.freeze_gifts (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  from_day int not null check (from_day between 1 and 30),  -- sender's Ramadan day at the time
  to_day int not null check (to_day between 1 and 30),      -- receiver's Ramadan day at the time
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index if not exists freeze_gifts_to on public.freeze_gifts (to_id);
create index if not exists freeze_gifts_from on public.freeze_gifts (from_id);
alter table public.freeze_gifts enable row level security;
-- read your own gifts (sent or received); writes only through send_streak_freeze()
create policy "own freeze gifts" on public.freeze_gifts for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());

-- Is day d a completed level for u? (every core task row of the day is completed)
create or replace function public.level_complete(u uuid, d int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select bool_and(status = 'completed') and count(*) > 0 from daily_tasks
    where user_id = u and ramadan_day = d and (task_key in ('reading','memo','revision') or task_key like 'memo%')), false);
$$;

-- The ledger walk. Per day: gifts and freezes spent that day, then the day's completion.
-- The balance may dip inside a day but must not end a day below zero.
-- extra_frozen / extra_out simulate a freeze or a gift (today) before it is saved.
create or replace function public.freeze_ledger(u uuid, extra_frozen int default null, extra_out boolean default false)
returns table (balance int, ok boolean, cur int, best int)
language plpgsql stable security definer set search_path = public as $$
declare today int := greatest(ramadan_day_for(u), 0); last int; d int; bal int := 0; good boolean := true;
        run int := 0; earn int := 0; top int := 0; rest int[]; frozen int[]; spent int[]; g record; gday int; x int;
begin
  select coalesce(s.rest_days, '{}'), coalesce(s.frozen_days, '{}'), coalesce(s.freeze_spent_on, '{}') into rest, frozen, spent
    from streak_state s where s.user_id = u;
  rest := coalesce(rest, '{}'); frozen := coalesce(frozen, '{}'); spent := coalesce(spent, '{}');
  last := least(today, 30);
  gday := greatest(1, least(today, 30));
  if extra_frozen is not null then frozen := array_append(frozen, extra_frozen); spent := array_append(spent, gday); end if;
  for d in 1 .. last loop
    for g in select (to_id = u) as incoming from freeze_gifts
              where (to_id = u and to_day = d) or (from_id = u and from_day = d) order by created_at loop
      if g.incoming then bal := least(2, bal + 1); else bal := bal - 1; end if;
    end loop;
    if extra_out and d = gday then bal := bal - 1; end if;
    foreach x in array spent loop if x = d then bal := bal - 1; end if; end loop;
    if level_complete(u, d) then
      run := run + 1; earn := earn + 1;
      if earn % 4 = 0 then bal := least(2, bal + 1); end if;
    elsif d = any(rest) or d = any(frozen) then null;   -- bridge
    elsif d < today then run := 0; earn := 0;           -- today still in progress does not break the chain
    end if;
    if bal < 0 then good := false; bal := 0; end if;
    top := greatest(top, run);
  end loop;
  -- gifts dated after the walked days (e.g. before Ramadan starts)
  for g in select (to_id = u) as incoming from freeze_gifts
            where (to_id = u and to_day > last) or (from_id = u and from_day > last) loop
    if g.incoming then bal := least(2, bal + 1); else bal := bal - 1; end if;
  end loop;
  if extra_out and gday > last then bal := bal - 1; end if;
  foreach x in array spent loop if x > last then bal := bal - 1; end if; end loop;
  if bal < 0 then good := false; bal := 0; end if;
  return query select bal, good, run, top;
end $$;

-- streak_state is rewritten from the ledger
create or replace function public.recompute_streak(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l record; today int := greatest(ramadan_day_for(u), 0);
begin
  select * into l from freeze_ledger(u);
  insert into streak_state (user_id, current, best, freezes_left) values (u, l.cur, l.best, l.balance)
    on conflict (user_id) do update set current = excluded.current, best = greatest(streak_state.best, excluded.best), freezes_left = excluded.freezes_left;
  -- 7-day milestone XP, once per milestone
  if l.cur > 0 and l.cur % 7 = 0 then
    insert into xp_transactions (user_id, source_key, amount)
    values (u, 'streak7:' || today, coalesce((select amount from xp_config where key = 'streak7'), 50))
    on conflict (user_id, source_key) do nothing;
  end if;
end $$;

-- Spend a freeze on a day: not a future, completed, rest or already frozen day,
-- at most 2 frozen days in a row, and only if the ledger can pay for it.
create or replace function public.use_streak_freeze(day int) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today int; fr int[]; rs int[]; n int := 1; d int; l record;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into streak_state (user_id) values (me) on conflict do nothing;
  perform 1 from streak_state where user_id = me for update;
  today := least(greatest(ramadan_day_for(me), 0), 30);
  if day < 1 or day > today then raise exception 'cannot freeze a future day (%)', day; end if;
  select frozen_days, rest_days into fr, rs from streak_state where user_id = me;
  if day = any(fr) then raise exception 'day already frozen'; end if;
  if day = any(rs) then raise exception 'rest day'; end if;
  if level_complete(me, day) then raise exception 'day already complete'; end if;
  d := day - 1; while d >= 1 and d = any(fr) loop n := n + 1; d := d - 1; end loop;
  d := day + 1; while d <= 30 and d = any(fr) loop n := n + 1; d := d + 1; end loop;
  if n > 2 then raise exception 'at most 2 frozen days in a row'; end if;
  select * into l from freeze_ledger(me, day);
  if not l.ok then raise exception 'no freezes left'; end if;
  update streak_state set frozen_days = array_append(frozen_days, day), freeze_spent_on = array_append(freeze_spent_on, greatest(today, 1)) where user_id = me;
  perform recompute_streak(me);
  return (select freezes_left from streak_state where user_id = me);
end $$;

-- Gift one of my freezes to a friend.
create or replace function public.send_streak_freeze(target uuid) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); mine record; theirs record;
begin
  if me is null then raise exception 'not signed in'; end if;
  if target = me then raise exception 'cannot gift yourself'; end if;
  if not are_friends(me, target) then raise exception 'not friends'; end if;
  insert into streak_state (user_id) values (me), (target) on conflict do nothing;
  -- lock both rows in a fixed order so two crossing gifts cannot deadlock or double-spend
  perform 1 from streak_state where user_id in (me, target) order by user_id for update;
  select * into mine from freeze_ledger(me, null, true);
  if not mine.ok then raise exception 'no freezes left'; end if;
  select * into theirs from freeze_ledger(target);
  if theirs.balance >= 2 then raise exception 'friend is full'; end if;
  insert into freeze_gifts (from_id, to_id, from_day, to_day)
  values (me, target, greatest(1, least(ramadan_day_for(me), 30)), greatest(1, least(ramadan_day_for(target), 30)));
  insert into notifications (user_id, kind, payload) values (target, 'freeze_gift', jsonb_build_object('from', me));
  perform recompute_streak(me);
  perform recompute_streak(target);
  return (select freezes_left from streak_state where user_id = me);
end $$;

-- existing rows: move to the ledger balance (the old counter started everyone at 2)
do $$ declare r record; begin for r in select user_id from streak_state loop perform recompute_streak(r.user_id); end loop; end $$;

revoke all on function public.send_streak_freeze(uuid), public.use_streak_freeze(int), public.freeze_ledger(uuid, int, boolean), public.level_complete(uuid, int) from public, anon;
grant execute on function public.send_streak_freeze(uuid), public.use_streak_freeze(int) to authenticated;
-- freeze_ledger and level_complete are internal (they read any user's days): not granted to clients
revoke all on function public.freeze_ledger(uuid, int, boolean), public.level_complete(uuid, int) from authenticated;
