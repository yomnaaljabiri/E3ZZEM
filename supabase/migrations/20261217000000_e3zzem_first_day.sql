-- E3ZZEM: eighth migration. The journey starts on the day the user joined.
-- 1. quran_plans.first_day: the first day of this month's journey (1 from the next month on;
--    the app sends it with the plan). The streak walk skips the days before it, so joining on
--    day 12 neither breaks the streak nor uses freezes for days 1-11.
-- 2. A new account starts with two freezes (carry_balance default 2), like the app.

alter table public.quran_plans
  add column if not exists first_day int not null default 1 check (first_day between 1 and 30);

alter table public.streak_state alter column carry_balance set default 2;

create or replace function public.freeze_ledger(u uuid, extra_frozen int default null, extra_out boolean default false, upto int default null)
returns table (balance int, ok boolean, cur int, best int, earn int, frun int)
language plpgsql stable security definer set search_path = public as $$
declare today int := coalesce(upto, greatest(ramadan_day_for(u), 0)); mlen int := month_length_for(u); since date := plan_start_for(u);
        fd int := coalesce((select p.first_day from quran_plans p where p.user_id = u), 1);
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
  for d in greatest(1, fd) .. last loop   -- days before the user joined are not part of the journey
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

revoke all on function public.freeze_ledger(uuid, int, boolean, int) from public, anon, authenticated;
