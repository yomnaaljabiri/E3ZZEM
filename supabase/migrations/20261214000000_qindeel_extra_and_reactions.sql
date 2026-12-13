-- Qindeel: sixth migration.
-- 1. Extra pages / verses: after a day's level is complete, every page read or verse memorized
--    beyond the plan earns bonus XP. The client writes one daily_tasks row per extra unit
--    (task_key 'extra:reading:<page>' or 'extra:memo:<surah>:<ayah>'); grant_task_xp mints the
--    XP from xp_config key 'extra'. Such rows are refused unless the level is complete, and at
--    most 40 a day count (same cap as MAX_EXTRA_PER_DAY in the app). level_complete ignores them.
-- 2. Photos take reactions only: no new replies.

insert into public.xp_config (key, amount) values ('extra', 5) on conflict (key) do nothing;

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
    if new.task_key like 'extra:%' then
      if new.task_key !~ '^extra:(reading:[0-9]+|memo:[0-9]+:[0-9]+)$' then raise exception 'bad extra key'; end if;
      if new.month_start <> cur or not level_complete(new.user_id, new.ramadan_day) then
        raise exception 'extra only after the level is complete';
      end if;
      if (select count(*) from daily_tasks t where t.user_id = new.user_id and t.month_start = new.month_start
            and t.ramadan_day = new.ramadan_day and t.task_key like 'extra:%' and t.status = 'completed'
            and t.task_key <> new.task_key) >= 40 then
        raise exception 'extra limit for the day';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop policy if exists "reply to visible" on public.moment_replies;
