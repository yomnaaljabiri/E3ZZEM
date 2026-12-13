# Qindeel — قِنديل (formerly WIRD)

**Your Ramadan. Your Journey. Together.**

Qindeel is a mobile-first Ramadan companion built with Expo (React Native + TypeScript) and Supabase. It works like a Duolingo-style journey, with private Snapchat-style moments on top. A personalised 30-day Quran plan becomes a winding map of daily checkpoints. Reading, memorization, tafsir, personal goals and optional habits all feed into XP, gentle streaks and collectible badges. Friends, Together Streaks and disappearing photo Moments make it social without leaderboards.

---

## Quick start

```bash
npm install
npx expo start            # press i / a for a simulator, or scan with a dev build
npx expo start --web      # browser preview
npm run typecheck
```

On first launch the onboarding offers **"Explore with sample progress"**. Keep it on to start on Day 12 with a realistic history, friends, moments and two group challenges, which works well for a demo. Turn it off to start fresh.

> Ramadan 1448 is expected to begin around 8 Feb 2027 (subject to moon sighting). Before then the journey shows a countdown. Use **Settings → Demo clock** to simulate any Ramadan day.

### Demo mode vs. connected mode

| | Demo mode (default) | Connected (Supabase keys set) |
|---|---|---|
| Accounts | Saved on the device | Supabase Auth (email + password) |
| Progress, plan, settings | AsyncStorage | AsyncStorage + write-through to Postgres |
| XP | Calculated locally, idempotent | Minted by a DB trigger (clients can't insert XP) |
| Friends, moments, challenges | Labelled sample data | Tables + RLS (see schema) |
| Quran text, tafsir, prayer times | **Live APIs in both modes** | Same |

The app shows a "Demo mode · sample data" chip whenever no backend is configured.

## Connect Supabase

1. Create a project, then run the migration:
   ```bash
   supabase link --project-ref <ref>
   supabase db push      # applies supabase/migrations/20261208000000_wird_schema.sql
   ```
2. Deploy the expiry function and set its secret:
   ```bash
   supabase functions deploy purge-moments --no-verify-jwt
   supabase secrets set CRON_SECRET=<random-string>
   ```
   Then set `app.functions_url` and `app.cron_secret` for the database (see the comment in the migration). pg_cron calls the function every 15 minutes.
3. Copy `.env.example` to `.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

## Trusted data sources (nothing is generated or hardcoded)

- **Quran text:** Tanzil Uthmani text via `api.alquran.cloud` (`quran-uthmani`), rendered in the Amiri Quran font. If the request fails, the app shows an error state and never substitutes text. `src/data/surahs.ts` holds metadata only (names, verse counts, Juz start pages).
- **Tafsir:** Tafsir al-Muyassar (`ar.muyassar`) with the Saheeh International translation (`en.sahih`).
- **Prayer times:** AlAdhan API, with a configurable method. Ministry of Awqaf Jordan (id 23) is the default, and 9 others are offered. If the API is unreachable, the app shows "unavailable" instead of made-up times.

## What's in the MVP

**Simplified goals (v2):** two journeys only, daily reading (wird) and memorization. Pick one or both at onboarding and add the other any time later; it starts on the current day and earlier days stay unchanged. Each level on the map has a translucent ring split into one segment per goal, and a level is complete only when every segment is done. Tafsir is paused: it stays in the data model and returns as a third segment when switched on.

**Navigation (v2):** the app opens on **Recent photos** (friends' latest moments, newest first). Tabs: Photos · Journey · Friends · Profile. The Quran screens are reached from a level, not from a tab. Moments are **camera only**, with no gallery upload.

**Phase 1 (core):** onboarding with auth, profile, language and location, goal setup (1–4× khatma or custom pages; memorization surahs and verses per day). A personalised 30-day plan you can edit per day, with automatic redistribution. The animated roadmap is split into the three Ashra, with milestone nodes and odd-night markers. Each task has Not started / In progress / Completed states and page or verse steppers. The Mushaf reader logs pages as you read. Tafsir and memorize mode let you hide verses to test yourself and add verse reflections. XP, levels, streaks with rest days and Streak Freezes, badges and profile.

**Phase 2 (social):** username search, friend requests, invite code and link, a close-friends group, cheers, privacy-aware friend profiles. Together Streaks: templates, invites, per-member progress, collective progress, a group streak that holds when half the circle shows up, and encouragement messages. Moments: a daily prompt, camera or gallery, audience per post (all / close friends / selected), viewed and unviewed rings, a story viewer with auto-advance, reactions, replies, and 24-hour expiry with real deletion.

**Phase 3 (started):** prayer times with countdown, Suhoor (Imsak) and Iftar cards, and Expo Notifications scheduling for Adhan, Suhoor and Iftar reminders (iOS and Android).

**Design principles kept:** no public rankings of worship (friends are sorted alphabetically). XP, badges, streak and journey can each be hidden. Streak copy is encouraging, never punishing. XP is configurable and can't be farmed: each task pays once, and un-completing a task removes its XP. Future days are locked.

## Project structure

```
src/app/            Expo Router screens (tabs: Journey, Quran, Moments, Friends, Profile)
src/components/     Design system (ui.tsx), Roadmap, TaskRow, GoalEditor, BadgeArt, Scenes…
src/lib/            plan generator, tasks, stats, gamification, challenge maths, api, sync, notifications
src/store/useApp.ts Zustand store (persisted) — single source of truth for the UI
supabase/           SQL migration (tables, indexes, RLS, triggers, cron) + purge-moments Edge Function
```

## Notes and next steps

- RTL: Arabic switches the whole layout via `direction: 'rtl'`, Tajawal type and Arabic copy on the core screens. Some secondary strings are still English only.
- Notifications and the camera need a development build (`npx expo run:ios|android` or EAS), not Expo Go.
- Next: pull friends, moments and challenges from Supabase with Realtime (the schema and publication are ready, but the UI currently reads them from the local store). Also needed: badge awarding on the server, and push notifications for friend activity.
- Sample people and moments are fictional. Friends' sample photos are illustrations; your own moments use your real photos.

## Visual identity: Qindeel (v3)

Light and warm only, with no dark surfaces and no pink. The palette is sky `#E6F3F6`, sand `#F6EAD3`, cream `#FFFBF3`, saffron `#F5A524` (reading and primary actions) and sage `#6DBFA8` (memorization). Text is warm brown `#3D3427`, and `#9A5C0C` is used for saffron text. Display type is Baloo Bhaijaan 2 and body text is Readex Pro. Each level ring is saffron for reading and sage for memorization, and the app is light mode only. Tokens are in `src/theme/index.ts`.

## v4 changes

- **Home is the road map.** A slim top bar shows the day, streak and XP. On opening, friends' unseen photos appear as small square slides over a dimmed, see-through backdrop.
- **Tabs:** Journey · Photos · Habits · Circle (friends and shared challenges) · Profile.
- **Photos** is a 3-column grid. "Everyone" mixes all photos by time and is the default. Filters show only your own photos or one friend's.
- **Habits:** add as many habits as you want, check them off each day and fix past days on a 30-day grid. Each check earns a small amount of XP.
- **Goals:** the khatma choice reads "how many times in the 30 days" and shows the pages per day. Memorization can be chosen by Surah, by Juz, or as the whole Quran (Juz boundaries are in `JUZ_START` in `src/data/surahs.ts`).
- **Badges** are mihrab-arch shapes, each with its own drawing: sprout, lantern, book on a stand, two lanterns, crescent.

## v5: voice games, real accounts, server-side rules (autonomous session)
- **Quran text bundled offline**: Tanzil Uthmani (verified, sha256 in `src/data/quran/tanzil-uthmani.json`). No verse is generated.
- **Reading game** (`/session/read`): word-by-word recitation tracking (correct / uncertain / missed / repeated), retry word, repeat verse, pause/resume, unlimited attempts. Only *words* are checked, not tajweed.
- **Memorization game** (`/session/memorize`): six levels from full text to a connected passage from memory; words appear only when recited; hints count as assisted; SM-2 style spaced review; mastery needs two good unassisted days.
- **Speech recognisers**: phone engine (`expo-speech-recognition`, needs an EAS dev build), optional Quran ASR server (`supabase/functions/quran-asr`), and a clearly labelled simulator.
- **Roadmap** levels are lanterns, one glass pane per goal.
- **Prayer times**: AlAdhan first; if unreachable, computed on the device with `adhan` using the same method angles (Jordan: 18°/18°, Maghrib +5 min). The source is shown on screen.
- **Accounts**: sign up with email confirmation, log in, forgot password + reset screen, change password (re-checks the current one), change email (confirmed by link), log out, delete account (Edge Function). Password rules: 8+ characters, upper, lower, digit, in the app and in Supabase Auth.
- **Settings**: account, language, audio and recitation, prayer location and method, notifications, privacy, goals, Ramadan dates. XP and freezes are read-only (granted by the server).
- **Supabase**: second migration `20261210000000_qindeel_social_sync.sql` adds close friends, invite redemption, friend-request functions, privacy-filtered friend summaries, server streaks and freezes, group streaks and challenge XP, progress sync, sessions, verse memory and habits, plus RLS fixes. Tested in PGlite: `supabase/tests`.
- External setup: see `docs/EXTERNAL_REQUIREMENTS.md`. Full report: `docs/REPORT.md`.

### Tests
```bash
npx tsc --noEmit
npx vitest run                       # 46 unit tests
cd supabase/tests && npm i --no-save @electric-sql/pglite@0.2 && node behaviour.mjs ../migrations/*.sql && node rls.mjs ../migrations/*.sql
```
