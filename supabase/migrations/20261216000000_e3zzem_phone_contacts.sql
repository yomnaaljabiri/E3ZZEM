-- E3ZZEM: seventh migration.
-- 1. Friends from contacts. The app stores only a hash of the user's phone number
--    (sha256 of 'e3zzem:' || E.164, computed on the device). Nobody can read another
--    user's row; the only way to use the hashes is match_contacts(), which:
--      - needs a signed-in user,
--      - skips users who turned off "find me by phone", the caller and existing friends,
--      - reads at most 2000 hashes and returns at most 50 people,
--      - may be called at most 10 times a day per user (limits number guessing).
--    Numbers are not SMS-verified, so a match is a suggestion, never proof of identity.
-- 2. Drop tables the app no longer uses (personal goals, reflections, verse notes).

create table if not exists public.phone_directory (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone_hash text not null check (phone_hash ~ '^[0-9a-f]{64}$'),
  discoverable boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists phone_directory_hash_idx on public.phone_directory (phone_hash) where discoverable;

alter table public.phone_directory enable row level security;
drop policy if exists "own phone" on public.phone_directory;
create policy "own phone" on public.phone_directory for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Internal: how many times each user matched contacts on a given day. No client access.
create table if not exists public.contact_match_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls int not null default 0,
  primary key (user_id, day)
);
alter table public.contact_match_log enable row level security;

create or replace function public.match_contacts(hashes text[])
returns table (id uuid, username text, display_name text, avatar_url text)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into contact_match_log as l (user_id, day, calls) values (me, current_date, 1)
    on conflict (user_id, day) do update set calls = l.calls + 1
    returning l.calls into n;
  if n > 10 then raise exception 'too many contact lookups today'; end if;
  return query
    select p.id, p.username, p.display_name, p.avatar_url
    from (select distinct h from unnest((coalesce(hashes, '{}'::text[]))[1:2000]) as h) wanted
    join phone_directory d on d.phone_hash = wanted.h and d.discoverable
    join profiles p on p.id = d.user_id
    where p.id <> me and not are_friends(me, p.id)
    order by p.display_name
    limit 50;
end $$;

revoke all on function public.match_contacts(text[]) from public, anon;
grant execute on function public.match_contacts(text[]) to authenticated;

-- the two goal policies point at each other's table, so drop them first (no cascade)
do $$ begin
  if to_regclass('public.personal_goals') is not null then
    drop policy if exists "participants see shared goals" on public.personal_goals;
  end if;
  if to_regclass('public.goal_participants') is not null then
    drop policy if exists "goal owner manages participants" on public.goal_participants;
  end if;
end $$;
drop table if exists public.goal_participants;
drop table if exists public.personal_goals;
drop table if exists public.reflections;
drop table if exists public.verse_notes;
