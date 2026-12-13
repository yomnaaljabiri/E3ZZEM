# E3ZZEM: implementation audit (start of the autonomous session, 2026-12-10)

> Historical record, written when the app was still called Qindeel. Several features listed here (tafsir, personal goals, the silent reader, cheers) were removed later; see the README for the current app.

This was taken by reading every file under `src/` and `supabase/` before any changes. It describes what existed at that point.

## Fully implemented (on device, persisted with zustand and AsyncStorage)
- Onboarding: language, account step, profile, city, prayer method, goals (reading 1–4× or custom pages; memorization by surahs, juz or whole Quran), friends, plan preview, and optional sample progress (simulated day 12).
- Plan engine (`lib/plan.ts`): pages split across days, per-goal `startDay`, memorization from any scope, per-day page edits with redistribution.
- Tasks and day completion (`lib/tasks.ts`): reading and memorization are the core tasks. A day is complete only when every core task is done.
- Stats (`lib/stats.ts`): streak with rest-day and freeze bridging, best streak, badges, page coverage.
- XP ledger keyed per task, so XP can't be granted twice and un-completing a task removes it. 7-day streak milestones are reconciled.
- Roadmap (circle nodes with a two-segment goal ring), day page, Mushaf reader (alquran.cloud Uthmani), and a basic memorize view that hides a verse on tap.
- Habits with a 30-day grid. Personal goals.
- Prayer times from AlAdhan, local notifications (native only), and the Jordan Awqaf method as the default.
- Light theme, Arabic RTL, and English.

## Partially implemented
- **Supabase**: the client exists and is used only when `EXPO_PUBLIC_SUPABASE_*` are set. Onboarding signs up and signs in. `sync.ts` writes the profile, plan, tasks, reflection, settings, privacy and moments to the backend. **Nothing is read back.** Login does not restore data.
- **Social** (friends, requests, moments, challenges, close friends, cheers): local only, seeded with **sample data**. There are no backend reads at all.
- **Privacy toggles**: saved locally and synced, but not enforced. Friends' data is sample data that ignores them.
- **Moment expiry**: the backend has a pg_cron job and an Edge Function. The client purges expired moments only at startup.
- **Settings**: there is no change of email or password, no password reset, no email verification flow and no account deletion.

## Mock or simulated
- `data/sample.ts`: friends, directory search, requests, moments (illustrated scenes), and challenges with simulated member check-ins.
- The demo clock (`settings.demoDay`) is part of the same persisted settings as real progress.

## Database (migration `20261208000000_wird_schema.sql`)
- **Tables**: profiles, privacy_settings, prayer_settings, friend_requests, friendships, quran_plans, daily_tasks, reflections, verse_notes, personal_goals, goal_participants, xp_config, xp_transactions, badges, user_badges, streak_state, challenges, challenge_members, challenge_checkins, challenge_messages, moments, moment_audience, moment_views, moment_reactions, moment_replies, notifications.
- **Functions**: `are_friends`, `accept_friend_request`, `grant_task_xp` (trigger), `is_member`, `can_view_moment`, `notify_challenge_checkin` (trigger).
- **RLS** is enabled on every table. A private `moments` storage bucket has owner-folder policies. A cron job calls the purge-moments Edge Function.
- **Gaps**:
  - No habits tables.
  - No memorization-progress table.
  - No close-friends table.
  - No invite-code redemption.
  - No privacy-filtered "friend summary" function.
  - No account-deletion path.
  - Streak milestones and challenge XP are not granted on the server.
  - The `daily_tasks` trigger trusts `status` without checking it against the plan.

## Navigation
- Tabs: Journey (index) · Photos · Habits · Circle (friends) · Profile.
- Stack screens: day/[day], reader, tafsir (now the memorize view), quran, prayer, plan, goals, settings, add-friends, challenge/new, challenge/[id], moment/new, moment/[id], friend/[id], onboarding.

## Known bugs and limits found
1. The memorize view revealed text on tap, with no recall check and no voice input.
2. The reader marked pages as read with a button only. Nothing verified that the user read them.
3. Prayer times and Quran text fail completely without a network, with no fallback (and the hosted demo blocks outside calls).
4. Logging in on a new device does not restore progress.
5. The persisted store has no migration `version`, so a schema change silently keeps old shapes.
6. The roadmap nodes are circles. The brand board shows lanterns.
