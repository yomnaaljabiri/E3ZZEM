-- E3ZZEM — Supabase schema, RLS, XP ledger and photo expiry
-- Run with: supabase db push   (or paste into the SQL editor)

create extension if not exists pgcrypto;
create extension if not exists pg_cron;

-- ───────────────────────── Profiles & privacy ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9._]{3,24}$'),
  display_name text not null,
  avatar_url text,
  city text,
  language text not null default 'en' check (language in ('en','ar')),
  invite_code text unique not null default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table public.privacy_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  show_xp boolean not null default true,
  show_badges boolean not null default true,
  show_streak boolean not null default true,
  show_journey boolean not null default true
);

create table public.prayer_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  city text not null,
  country text not null,
  method int not null default 23,
  notify jsonb not null default '{"prayers":true,"suhoor":true,"iftar":true,"friends":true}'
);

-- ───────────────────────── Friends ─────────────────────────
create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  unique (from_id, to_id),
  check (from_id <> to_id)
);
create index on public.friend_requests (to_id, status);

-- one row per direction keeps RLS checks to a single index lookup
create table public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where user_id = a and friend_id = b);
$$;

create or replace function public.accept_friend_request(req uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r friend_requests;
begin
  select * into r from friend_requests where id = req and to_id = auth.uid() and status = 'pending';
  if not found then raise exception 'request not found'; end if;
  update friend_requests set status = 'accepted' where id = req;
  insert into friendships values (r.from_id, r.to_id, now()), (r.to_id, r.from_id, now()) on conflict do nothing;
end $$;

-- ───────────────────────── Quran plan & daily progress ─────────────────────────
create table public.quran_plans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  goals jsonb not null,        -- reading / memorization / tafsir goals
  schedule jsonb not null,     -- 30 DayPlan objects
  ramadan_start date not null default '2027-02-08',
  updated_at timestamptz not null default now()
);

create table public.daily_tasks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  ramadan_day int not null check (ramadan_day between 1 and 30),
  task_key text not null,      -- 'reading' | 'memo' | 'revision' | 'tafsir' | 'goal:<id>' | 'habit:<id>'
  status text not null check (status in ('not_started','in_progress','completed')),
  value int not null default 0 check (value >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, ramadan_day, task_key)
);
create index on public.daily_tasks (user_id, status);

create table public.reflections (
  user_id uuid not null references public.profiles(id) on delete cascade,
  ramadan_day int not null check (ramadan_day between 1 and 30),
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, ramadan_day)
);

create table public.verse_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  surah int not null check (surah between 1 and 114),
  ayah int not null check (ayah >= 1),
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.verse_notes (user_id, surah, ayah);

create table public.personal_goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text,
  category text not null check (category in ('quran','worship','learning','health','charity','family')),
  frequency text not null check (frequency in ('daily','weekly')),
  start_day int not null, end_day int not null,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  reminder time,
  created_at timestamptz not null default now()
);
create table public.goal_participants (
  goal_id uuid references public.personal_goals(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (goal_id, user_id)
);

-- ───────────────────────── Gamification ─────────────────────────
create table public.xp_config (
  key text primary key,
  amount int not null
);
insert into public.xp_config values
  ('reading',20),('memo',15),('revision',8),('tafsir',15),('goal',10),('habit',5),('streak7',50),('challenge',30);

-- Append-only ledger; unique source_key stops double rewards.
create table public.xp_transactions (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_key text not null,          -- e.g. 'task:12:reading', 'streak7:14', 'challenge:<id>'
  amount int not null,
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);

-- XP is minted only by the database, never by the client.
create or replace function public.grant_task_xp() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := 'task:' || new.ramadan_day || ':' || new.task_key; amt int;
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
create trigger daily_tasks_xp after insert or update of status on public.daily_tasks
  for each row execute function public.grant_task_xp();

create table public.badges (
  id text primary key, name_en text not null, name_ar text not null
);
insert into public.badges values
  ('first_step','First Step','الخطوة الأولى'), ('seven_flame','Seven Day Flame','شعلة السبعة أيام'),
  ('quran_explorer','Quran Explorer','مستكشف القرآن'), ('together_strong','Together Strong','معاً أقوى'),
  ('ramadan_finisher','Ramadan Finisher','خاتم رمضان');
create table public.user_badges (
  user_id uuid references public.profiles(id) on delete cascade,
  badge_id text references public.badges(id),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table public.streak_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current int not null default 0,
  best int not null default 0,
  freezes_left int not null default 2,
  rest_days int[] not null default '{}',
  frozen_days int[] not null default '{}'
);

-- ───────────────────────── Together Streaks ─────────────────────────
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  type text not null check (type in ('juz_daily','memorize_5','kahf','tafsir_daily','adhkar','custom')),
  goal text not null,
  start_day int not null, days int not null check (days between 1 and 30),
  created_at timestamptz not null default now()
);
create table public.challenge_members (
  challenge_id uuid references public.challenges(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create table public.challenge_checkins (
  challenge_id uuid references public.challenges(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  ramadan_day int not null,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id, ramadan_day)
);
create table public.challenge_messages (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid references public.challenges(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete cascade,
  body text not null check (length(body) <= 280),
  created_at timestamptz not null default now()
);

create or replace function public.is_member(c uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenge_members where challenge_id = c and user_id = u);
$$;

-- ───────────────────────── Ramadan Moments ─────────────────────────
create table public.moments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  caption text check (length(caption) <= 140),
  prompt text,
  audience text not null default 'all' check (audience in ('all','group','selected')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index on public.moments (expires_at);
create table public.moment_audience (
  moment_id uuid references public.moments(id) on delete cascade,
  viewer_id uuid references public.profiles(id) on delete cascade,
  primary key (moment_id, viewer_id)
);
create table public.moment_views (
  moment_id uuid references public.moments(id) on delete cascade,
  viewer_id uuid references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (moment_id, viewer_id)
);
create table public.moment_reactions (
  moment_id uuid references public.moments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  emoji text not null,
  primary key (moment_id, user_id)
);
create table public.moment_replies (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid references public.moments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  body text not null check (length(body) <= 280),
  created_at timestamptz not null default now()
);

create or replace function public.can_view_moment(m uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from moments mo
    where mo.id = m and mo.expires_at > now()
      and (mo.author_id = u
        or (are_friends(mo.author_id, u)
            and (mo.audience = 'all'
                 or exists (select 1 from moment_audience a where a.moment_id = mo.id and a.viewer_id = u)))));
$$;

-- ───────────────────────── Notifications ─────────────────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,             -- 'friend_request' | 'cheer' | 'challenge_checkin' | 'moment_reply' ...
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, read_at);

create or replace function public.notify_challenge_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, kind, payload)
  select m.user_id, 'challenge_checkin', jsonb_build_object('challenge_id', new.challenge_id, 'by', new.user_id, 'day', new.ramadan_day)
  from challenge_members m where m.challenge_id = new.challenge_id and m.user_id <> new.user_id;
  return new;
end $$;
create trigger challenge_checkin_notify after insert on public.challenge_checkins
  for each row execute function public.notify_challenge_checkin();

-- ───────────────────────── Row Level Security ─────────────────────────
alter table public.profiles enable row level security;
alter table public.privacy_settings enable row level security;
alter table public.prayer_settings enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.quran_plans enable row level security;
alter table public.daily_tasks enable row level security;
alter table public.reflections enable row level security;
alter table public.verse_notes enable row level security;
alter table public.personal_goals enable row level security;
alter table public.goal_participants enable row level security;
alter table public.xp_config enable row level security;
alter table public.xp_transactions enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
alter table public.streak_state enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;
alter table public.challenge_checkins enable row level security;
alter table public.challenge_messages enable row level security;
alter table public.moments enable row level security;
alter table public.moment_audience enable row level security;
alter table public.moment_views enable row level security;
alter table public.moment_reactions enable row level security;
alter table public.moment_replies enable row level security;
alter table public.notifications enable row level security;

-- profiles: anyone signed in can find a user by username (search); only you edit yours
create policy "profiles readable" on public.profiles for select to authenticated using (true);
create policy "profiles own write" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles own update" on public.profiles for update to authenticated using (id = auth.uid());

create policy "own privacy" on public.privacy_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "friends read privacy" on public.privacy_settings for select to authenticated using (are_friends(user_id, auth.uid()));
create policy "own prayer settings" on public.prayer_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "see own requests" on public.friend_requests for select to authenticated using (auth.uid() in (from_id, to_id));
create policy "send request" on public.friend_requests for insert to authenticated with check (from_id = auth.uid());
create policy "decline request" on public.friend_requests for update to authenticated using (to_id = auth.uid());
create policy "see own friendships" on public.friendships for select to authenticated using (user_id = auth.uid());
create policy "unfriend" on public.friendships for delete to authenticated using (auth.uid() in (user_id, friend_id));

-- Journey data: owner full access; friends read only when the owner shares their journey
create policy "own plan" on public.quran_plans for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own tasks" on public.daily_tasks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "friends see journey" on public.daily_tasks for select to authenticated using (
  are_friends(user_id, auth.uid())
  and coalesce((select show_journey from privacy_settings p where p.user_id = daily_tasks.user_id), true));
create policy "own reflections" on public.reflections for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own notes" on public.verse_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own goals" on public.personal_goals for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "participants see shared goals" on public.personal_goals for select to authenticated using (
  visibility = 'shared' and exists (select 1 from goal_participants g where g.goal_id = id and g.user_id = auth.uid()));
create policy "goal owner manages participants" on public.goal_participants for all to authenticated using (
  exists (select 1 from personal_goals g where g.id = goal_id and g.owner_id = auth.uid()) or user_id = auth.uid());

create policy "xp config readable" on public.xp_config for select to authenticated using (true);
-- XP: read own; friends read only if show_xp. No insert/update policy → clients cannot mint XP.
create policy "read own xp" on public.xp_transactions for select to authenticated using (user_id = auth.uid());
create policy "friends read xp" on public.xp_transactions for select to authenticated using (
  are_friends(user_id, auth.uid()) and coalesce((select show_xp from privacy_settings p where p.user_id = xp_transactions.user_id), true));

create policy "badges readable" on public.badges for select to authenticated using (true);
create policy "read own badges" on public.user_badges for select to authenticated using (user_id = auth.uid());
create policy "friends read badges" on public.user_badges for select to authenticated using (
  are_friends(user_id, auth.uid()) and coalesce((select show_badges from privacy_settings p where p.user_id = user_badges.user_id), true));

create policy "own streak" on public.streak_state for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "friends read streak" on public.streak_state for select to authenticated using (
  are_friends(user_id, auth.uid()) and coalesce((select show_streak from privacy_settings p where p.user_id = streak_state.user_id), true));

create policy "members see challenge" on public.challenges for select to authenticated using (is_member(id, auth.uid()) or owner_id = auth.uid());
create policy "create challenge" on public.challenges for insert to authenticated with check (owner_id = auth.uid());
create policy "owner edits challenge" on public.challenges for update to authenticated using (owner_id = auth.uid());
create policy "members see members" on public.challenge_members for select to authenticated using (is_member(challenge_id, auth.uid()));
create policy "owner invites friends" on public.challenge_members for insert to authenticated with check (
  exists (select 1 from challenges c where c.id = challenge_id and c.owner_id = auth.uid())
  and (user_id = auth.uid() or are_friends(auth.uid(), user_id)));
create policy "leave challenge" on public.challenge_members for delete to authenticated using (user_id = auth.uid());
create policy "members see checkins" on public.challenge_checkins for select to authenticated using (is_member(challenge_id, auth.uid()));
create policy "own checkin" on public.challenge_checkins for insert to authenticated with check (user_id = auth.uid() and is_member(challenge_id, auth.uid()));
create policy "undo own checkin" on public.challenge_checkins for delete to authenticated using (user_id = auth.uid());
create policy "members read messages" on public.challenge_messages for select to authenticated using (is_member(challenge_id, auth.uid()));
create policy "members post messages" on public.challenge_messages for insert to authenticated with check (author_id = auth.uid() and is_member(challenge_id, auth.uid()));

create policy "view permitted moments" on public.moments for select to authenticated using (can_view_moment(id, auth.uid()));
create policy "post own moment" on public.moments for insert to authenticated with check (author_id = auth.uid());
create policy "delete own moment" on public.moments for delete to authenticated using (author_id = auth.uid());
create policy "author sets audience" on public.moment_audience for all to authenticated using (
  exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));
create policy "record own view" on public.moment_views for insert to authenticated with check (viewer_id = auth.uid() and can_view_moment(moment_id, auth.uid()));
create policy "author sees views" on public.moment_views for select to authenticated using (
  viewer_id = auth.uid() or exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));
create policy "react to visible" on public.moment_reactions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and can_view_moment(moment_id, auth.uid()));
create policy "see reactions" on public.moment_reactions for select to authenticated using (can_view_moment(moment_id, auth.uid()));
create policy "reply to visible" on public.moment_replies for insert to authenticated with check (user_id = auth.uid() and can_view_moment(moment_id, auth.uid()));
create policy "author and replier see replies" on public.moment_replies for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from moments m where m.id = moment_id and m.author_id = auth.uid()));

create policy "own notifications" on public.notifications for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── Storage (private bucket) ─────────────────────────
insert into storage.buckets (id, name, public) values ('moments', 'moments', false) on conflict do nothing;

create policy "upload into own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "read permitted moment photos" on storage.objects for select to authenticated
  using (bucket_id = 'moments' and exists (
    select 1 from public.moments m where m.storage_path = name and public.can_view_moment(m.id, auth.uid())));
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────── Real expiry: delete files AND rows ─────────────────────────
-- Expired moments are already invisible through RLS (can_view_moment checks expires_at).
-- Actual deletion: every 15 minutes pg_cron calls the `purge-moments` Edge Function, which
-- removes the photos through the Storage API (direct SQL deletes on storage.objects are not
-- allowed) and then deletes the moment rows (reactions, replies, views cascade).
-- Before running, set the two settings used below (Dashboard → Database → Vault or ALTER DATABASE):
--   app.functions_url   e.g. https://<project-ref>.supabase.co/functions/v1
--   app.cron_secret     a random string, also set as CRON_SECRET for the function
create extension if not exists pg_net;
select cron.schedule('purge-expired-moments', '*/15 * * * *', $$
  select net.http_post(
    url := current_setting('app.functions_url') || '/purge-moments',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret', current_setting('app.cron_secret')),
    body := '{}'::jsonb)
$$);

-- Realtime for live social updates
alter publication supabase_realtime add table public.challenge_checkins, public.challenge_messages, public.moments, public.notifications;
