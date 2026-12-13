-- Qindeel: fourth migration. Streak freezes are used automatically (same rule as src/lib/streak.ts):
-- when a day ends without its level being completed, one freeze is spent on it (at most 2 frozen
-- days in a row); with no freeze left the streak goes back to 0.

create or replace function public.freeze_ledger(u uuid, extra_frozen int default null, extra_out boolean default false)
returns table (balance int, ok boolean, cur int, best int)
language plpgsql stable security definer set search_path = public as $$
declare today int := greatest(ramadan_day_for(u), 0); last int; d int; bal int := 0; good boolean := true;
        run int := 0; earn int := 0; top int := 0; frun int := 0; rest int[]; frozen int[]; spent int[]; g record; gday int; x int;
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
      run := run + 1; earn := earn + 1; frun := 0;
      if earn % 4 = 0 then bal := least(2, bal + 1); end if;
    elsif d = any(frozen) then frun := frun + 1;        -- bridge
    elsif d = any(rest) then null;                      -- bridge
    elsif d < today then
      -- the day ended without its level: a freeze covers it automatically, if there is one
      if bal > 0 and frun < 2 then bal := bal - 1; frun := frun + 1;
      else run := 0; earn := 0; frun := 0;
      end if;
    end if;                                             -- today still in progress does not break the chain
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

-- bring every stored streak in line with the new rule
do $$ declare r record; begin for r in select user_id from streak_state loop perform recompute_streak(r.user_id); end loop; end $$;

revoke all on function public.freeze_ledger(uuid, int, boolean) from public, anon, authenticated;
