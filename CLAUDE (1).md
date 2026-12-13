# CLAUDE.md — E3ZZEM (formerly Qindeel / قِنديل)

Read this first. Then read `docs/REPORT.md` (what is done or partial), `docs/AUDIT.md` and `docs/EXTERNAL_REQUIREMENTS.md`.

## Who I am / how to talk to me
- Arabic speaker (Jordanian dialect), 42 school student. **Reply in Arabic.** Code, comments and commits stay in English.
- Building this for the **Ramadan Global Buildathon**.
- Prefer simple and clear over clever. Do not ask many questions; make a sensible choice and tell me what you chose.

## The app
The app's name is **E3ZZEM** (display name, onboarding, widget, permission texts). Internal ids: slug `e3zzem`, bundle id / package `com.e3zzem.app`, URL scheme `e3zzem://` (auth email links: the Supabase redirect URLs must list `e3zzem://` and `e3zzem://reset-password`), store key `e3zzem-state-v1` (saves under the old key `qindeel-state-v1` are moved over on first read). Invites share the code only (no web link). App icon (`assets/`): a cream crescent with a dotted road of two level-rings rising to it, on a saffron gradient with a faint eight-pointed star; the splash shows the same mark in saffron on cream.
A social Quran companion (born for Ramadan, now every month) built with React Native, Expo SDK 58 and TypeScript, using expo-router.
- **Hijri months:** the journey is one road map per Hijri month (29 or 30 days, Umm al-Qura via Intl, tabular fallback; `src/lib/hijri.ts`). `settings.ramadanStart` keeps its old name but means day 1 of the current month; `settings.monthLength` and `settings.hijri` go with it. Day 1 can move ±2 days in Settings (moon sighting). When the month ends, the map ends too (no endless scroll) and a card opens `/new-month`: a short summary, then repeat last month's goals or set new ones (`startMonth` in the store). The streak and freezes carry over (`monthCarry` in `streak.ts`); a skipped month breaks the chain but keeps the freezes. Habits stay but their table starts empty. Past months are kept as short summaries (`history`). Ramadan still gets its three ashra banners and odd-night stars; other months get one banner with the month name.
- **Main screen:** a road map of the month's days, where each level is a circle. A completed level is filled sage green with no ring. Otherwise it keeps the cream fill, with a progress ring split in two halves: right for reading, left for memorization.
- **Day page:** has no reflection, no day options, no "add a personal goal" button, and no +/- buttons on reading or memorization (they only move through the voice sessions). A streak-freeze card shows only on a past missed day. Its task list is only the Quran tasks (reading, memorization, revision); there is no `core` flag any more.
- **Goals:** reading (الورد, "how many khatmas this month") and memorization (by surah, juz or the whole Quran). The daily number of new verses is not a setting: the verses still to learn are split evenly over the month's days (`memoSplit` in `plan.ts`, max 20 a day; a bigger scope continues next month, and verses learned in earlier months are not taught again). When the goal is finished early, the remaining days get a revision chunk of the memorized verses, so each level still has a memorization half. A goal starts on the day it is added and never changes earlier days. A night is complete only when every active goal is done.
- **Day page:** voice reading session (`src/app/session/read.tsx`) and voice memorization game with 6 levels and spaced review (`src/app/session/memorize.tsx`).
- **Reading session:** voice only. No demo simulator (a stored `provider: 'demo'` falls back to `device` there) and no "I read it" self-log button; "Skip" exists only while correcting mistakes. A sticky Mushaf-style band (`SurahBar`) always shows the surah being read now (from the cursor), juz and page, and the page scrolls to keep the current word in view (`WordFlow.onWordLayout`). Listen (`استمع`) plays the reciter from the current verse to the end of the page and pauses the mic meanwhile. Mic: passing errors (network, busy, silence) are retried up to 6 times in a row with a growing pause; only permission / language / unavailable stop it; web restarts wait 300 ms; results that repeat already-final words (Safari) are trimmed (`transcript.ts`). Speed: an interim result that already completes the passage with every word right is committed at once, and the engine restarts 30 ms after it ends an utterance (`RESTART_MS`); iOS uses the `dictation` task hint. The memorization game has no demo simulator either (recognizers are `device` and `remote` only). There is no Word button (it did nothing); the status line (Listening…) is centered above the controls (`MicStatus`).
  - Reading: a wrong word gets `MAX_MISSES` (3) tries (`align.ts`); then it turns red (`failed`) and the cursor catches up with the reader. Tapping a word goes back to it with fresh tries; after a fix the cursor stops at the next red word. Memorization never gives up on a word. After a page or session, verses with mistakes are recited again from their start ("time to correct your mistakes").
  - Memorization: each surah on its own; a finished Mushaf page of a surah, or a finished surah, opens a review from memory (`src/lib/memorize/milestones.ts`).
  - Quran text is shown like the Mushaf: each surah starts with its framed name and the basmalah (`SurahBanner` in `WordFlow.tsx`).
- **Levels open one per day** (by date only; finishing a level does not open the next).
- **Joining mid-month:** a new account's journey starts on today's day (`firstDay` in the store, `quran_plans.first_day` on the server): the map starts at that day's number, goals start that day, earlier days are 'rest' for the streak, and the streak starts at 0 with 2 freezes (`carry.balance`, server `carry_balance` default 2). The next month starts at day 1. The demo keeps a history from day 1.
- **Extra after the level:** once a day's level is complete, "كمّل القراءة" / "كمّل الحفظ" go past the day's share (the next pages; the goal's next verses, `mode: 'extra'`). Each extra page or verse gives `xp.extra` (5) XP (max 40 a day; on the server one `daily_tasks` row per unit, `extra:reading:<page>` / `extra:memo:<s>:<a>`, refused before the level is complete) and counts toward the goal. The road map shows a "+N" badge on that night.
- **Rebalancing (`rebalancePlan` in `plan.ts`, store `rebalance()`):** today and the coming days are re-planned from what was actually done; past days never change. Today's share depends only on earlier days, so it stays put during the day. Extra pages or verses make the coming days lighter; a short day is spread over them. Reading never drops below `MIN_DAILY_PAGES` (2) a night; past the goal it goes on into the next khatma. Memorization with nothing left gives a daily revision chunk. Runs on app open/resume, after pages, verses, goal changes and the demo clock. The plan screen no longer has per-day page steppers.
- **Moments (لحظات, the photos tab; custom tab icons for Journey and Moments in `(tabs)/_layout.tsx`):** camera only, in-app (`expo-camera` `CameraView` in `moment/new.tsx`, flip + retake; no gallery on any platform, also not on web). The grid measures its width (`onLayout`) for 3 exact columns. Reactions only, no replies (the server refuses new replies). The camera opens from a saffron button on the home bar, the "صوّر" button on the Photos tab, or a long-press on the Photos tab; photos are taken at quality 0.9. Shown in a 3-column grid; the default is everyone mixed by time, with a filter for mine or one friend. Unseen photos open as a swipe-one-photo-at-a-time deck over a dimmed backdrop; the viewer swipes up/down one photo per screen (Locket-style, no timer). They expire after 24 h.
- **Tabs:**
  - Habits: one table, a column per habit and a row per day (tap a cell to check it). Columns share the width (flex), so a few habits still fill the table. Max 6 habits (`MAX_HABITS`): six columns plus the day column fit a phone without sideways scrolling. A home-screen widget (`expo-widgets`, `src/widgets/`) shows today's habits with tick buttons. On iOS the app reads ticks back from the widget timeline. On Android it only hears taps while the app process is alive.
  - الصحبة: friends, close friends, invite codes, group challenges and group streaks.
  - Badges: eight-pointed star medallions with ribbon tails, one color per badge (`BADGE_COLORS`); locked ones are muted sand with a lock and a progress bar.
- **Prayer times:** AlAdhan, with an on-device fallback (`src/lib/prayerLocal.ts`). The default method is Jordan Awqaf (id 23). Suhoor/Iftar cards, toggles and reminders only when `settings.hijri.month` is Ramadan; reminder titles use Arabic prayer names.
- **Phone & contacts:** sign-up asks for a phone number (`src/lib/phone.ts` normalizes to E.164; Jordan +962 default). Only `sha256('e3zzem:'+E.164)` goes to the server (`phone_directory`, owner-only). "Find friends from contacts" (onboarding friends step, add-friends) hashes the device contacts (`src/lib/contacts.ts`, new `Contact.getAllDetails` API; the legacy `getContactsAsync` throws in this version) and calls `match_contacts` (max 2000 hashes, 50 results, 10 calls a day; skips self, friends and users who turned off Settings → Privacy → find me by phone). Numbers are not SMS-verified.
- **Profile:** hero, 3 stats, one "My Quran progress" card → `/quran`, badges, one Settings entry. Removed features: tafsir, the silent Mushaf reader, personal goals, reflections, verse notes, cheers, dark theme.
- **Streak:** a completed level = +1; rest/frozen days keep the chain. Freezes are automatic: when a day ends without its level, one freeze covers it (max 2 frozen days in a row), and with none left the streak goes back to 0. Max 2 held, earned every 4 levels in a row, and friends can gift one (it moves from the sender). Rules in `src/lib/streak.ts`, mirrored in SQL.
- **Demo clock:** a demo day setting (up to month length + 1, which shows the month-end card).

## Visual identity (do not break)
- **Palette:**
  - sky `#E6F3F6`
  - sand `#F6EAD3`
  - cream `#FFFBF3`
  - saffron `#F5A524` (reading)
  - sage `#6DBFA8` (memorization)
  - text `#3D3427`
  - goldText `#9A5C0C`, used for gold text instead of saffron (contrast)
- **Fonts:** Baloo Bhaijaan 2 for headings, Readex Pro for body, AmiriQuran for verses.
- **NO pink. NO dark theme** (light only). Do not copy Duolingo's branding.
- RTL via `direction: 'rtl'`. Strings live in `src/i18n` (ar/en).

## Hard rules
- **Never generate, type or "fix" Quranic text.** It comes only from `src/data/quran/tanzil-uthmani.json` (Tanzil, sha256 is checked in tests).
- Speech recognition checks **words only**. Never claim it assesses tajweed. "Uncertain" is never counted as correct. Hints count as assisted.
- **Points and streaks:**
  - No public rankings comparing religious activity.
  - XP and streaks are granted by the server (SQL triggers), not edited by the user.
- **Secrets:**
  - Never commit `.env`.
  - Never put the Supabase service-role key in the app.
  - Never invent API keys or fake a successful integration.
- **Privacy rules live in SQL** (RLS + security-definer functions), not only in the UI. Photo expiry is enforced on the server.
- Demo mode (no Supabase env vars) must stay working and honest: backend-only actions say they need a server.
- Extend the existing code; do not rewrite or replace features.
- Do not say a test passed unless you ran it.

## Structure
```
src/app/                 screens (expo-router). (tabs)/ = road map, photos, habits, friends, badges
src/app/session/         read.tsx, memorize.tsx (voice games)
src/store/useApp.ts      zustand + AsyncStorage persist ('e3zzem-state-v1', version 7 with migrate (v7 adds `firstDay`); v4 moves old saves to the current Hijri month, v5 adds xp.extra, v6 drops removed features via `cleanSettings`)
src/lib/plan.ts          30-day plan, goals, day completion
src/lib/quranText.ts     verses, pages, juz, audio urls, reciters
src/lib/recitation/      normalize.ts, align.ts (word alignment), recognizers.ts, useRecitation.ts
src/lib/memorize/srs.ts  6 stages, hidden-word masks, SM-2 review, mastery
src/lib/memorize/milestones.ts  per-surah blocks, page / surah reviews
src/lib/streak.ts        streak + freeze ledger (earn, gift, spend)
src/lib/auth.ts          Supabase auth + password rules (8+, upper, lower, digit)
src/lib/social.ts        friends, invites, close friends, photos, challenges on Supabase
src/lib/sync.ts          push tasks/moments + whole-state snapshot sync
src/lib/prayerLocal.ts   on-device prayer times (adhan)
supabase/migrations/     6 SQL files (schema + social/sync/RLS fixes + streak freezes + automatic freezes + Hijri months + extra XP / reactions only)
supabase/functions/      purge-moments, delete-account, quran-asr
supabase/tests/          PGlite behaviour + RLS tests
tests/                   vitest unit tests
```

## Commands
```bash
npm install
npx expo start            # w = web
npx tsc --noEmit          # must stay clean
npx vitest run            # 106 tests, must stay green
cd supabase/tests && npm i --no-save @electric-sql/pglite@0.2 && node behaviour.mjs ../migrations/*.sql && node rls.mjs ../migrations/*.sql
```
Before saying a change is done, run `tsc` and `vitest`. When SQL changes, also run the two Supabase test scripts.

## Gotchas
- Expo packages: install with `npx expo install <pkg>` (keeps SDK-compatible versions).
- Navigation in the custom tab bar: use `router.navigate`, not `navigation.navigate`.
- ScrollView refs: use the `ScrollViewInstance` type (React Native 0.88).
- The habits widget needs a dev build too (`expo-widgets` is native; not in Expo Go). Widget layout files (`'widget'` directive) run in an isolated runtime: no hooks, app state or imports at run time.
- The mic in the phone build needs an EAS dev build (`expo-speech-recognition` is native); Expo Go can't do it. On web it uses Chrome's Speech API.
- Changing persisted store shape → bump `version` and extend `migrate` in `useApp.ts`.
- Permission texts: config plugins don't overwrite keys already in `ios.infoPlist`, so camera/contacts/mic texts live there. `WRITE_CONTACTS` is blocked (read only).
- `expo lint` still reports 14 React Compiler advisory errors (Date.now / setState in effects in home, memorize, useRecitation, usePrayerTimes). The compiler is not enabled, so they don't change behaviour.
- Server months: `daily_tasks` rows carry `month_start` (part of the key) and XP keys name the month. Moving `quran_plans.ramadan_start` by 25+ days closes the month (trigger `plan_month_change` sets the streak carry); a smaller move is a moon-sighting shift and moves this month's rows with it. The client must send `ramadan_start` and `month_length` in `pushPlan`, and `month_start` in `pushTask`.

## Not done yet (see docs/REPORT.md §9)
- Not tested against a real Supabase project, a real phone mic, the in-app camera, device contacts or the Quran ASR model.
- Phone numbers are not verified by SMS (would need Supabase phone auth + an SMS provider).
- Reciter ids other than `ar.alafasy` are unverified.
- Sync is last-write-wins.
