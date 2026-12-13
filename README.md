# E3ZZEM

**Your Quran, month by month, together.** | **رفيقك مع القرآن، شهر بشهر، مع أصحابك.**

E3ZZEM is a social Quran companion built with Expo (React Native + TypeScript) and Supabase. Each Hijri month becomes a road map of daily levels: you read and memorize with your voice, keep a streak, track daily habits and go through it with friends. There are no public rankings.

---

## Features

**Reading (الورد)**
- Choose how many times to finish the Quran this month (1–4 khatmas or a custom page count). The pages are split over the days of the month.
- Voice-only reading session: the app follows your recitation word by word. A wrong word stays open until it is read correctly. At the end, verses with mistakes are recited again.
- Mushaf-style text: surah banners, basmalah, and a sticky bar with the current surah, juz and page.
- Only *words* are checked. The app never claims to assess tajweed.

**Memorization**
- Memorize by surah, by juz, or the whole Quran. New verses are split evenly over the month (at most 20 a day).
- A six-level voice game, from full text to reciting from memory, with spaced review.

**Road map and plan**
- One level per day of the Hijri month (29 or 30 days, Umm al-Qura). Each level opens on its own day.
- Extra pages or verses after the day's level earn bonus XP and make the coming days lighter.
- At the end of the month: a short summary, then repeat or change your goals.

**Streaks and motivation**
- Streak with automatic freezes (earned every 4 levels in a row; friends can gift one).
- XP (granted by the server) and badges.

**Friends**
- Invite codes, username search, and friend suggestions from your phone contacts. Only a hash of each phone number is compared, and you can turn this off.
- Close friends, group challenges and group streaks.

**Moments**
- Photos taken live with the in-app camera (no gallery). They disappear after 24 hours.
- A daily prompt; choose who sees each photo (all friends, close friends, selected); reactions only.

**Habits**
- A monthly table of up to 6 daily habits, plus a home-screen widget.

**Prayer times**
- AlAdhan API with an on-device fallback; the default method is Jordan Awqaf. Adhan reminders, plus Suhoor and Iftar reminders in Ramadan.

**Design:** Arabic (RTL) and English; light theme only. Palette: sky `#E6F3F6`, sand `#F6EAD3`, cream `#FFFBF3`, saffron `#F5A524`, sage `#6DBFA8`; text `#3D3427`. Tokens are in `src/theme/index.ts`.

## Quick start

```bash
npm install
npx expo start            # dev build on a phone, or press w for the web
```

Without Supabase keys the app runs in **demo mode**: everything is saved on the device, friends and moments are labelled sample data, and onboarding can add sample progress.

The microphone, camera, contacts, notifications and the widget need a **development build** (`npx eas-cli@latest build --profile development`). Expo Go does not include these native modules.

## Connect Supabase

1. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. `.env` is git-ignored. Never put the service-role key in the app.
2. Apply the schema and deploy the functions:
   ```bash
   supabase link --project-ref <ref>
   supabase db push
   supabase functions deploy delete-account
   supabase functions deploy purge-moments --no-verify-jwt
   supabase functions deploy quran-asr      # optional Quran ASR proxy
   ```
3. Finish the dashboard setup (auth rules, redirect URLs `e3zzem://`, cron secret, SMTP). See [docs/EXTERNAL_REQUIREMENTS.md](docs/EXTERNAL_REQUIREMENTS.md).

Privacy rules live in SQL (row-level security and security-definer functions). Some migration file names still carry the app's earlier names (`wird`, `qindeel`). They are kept on purpose, because renaming an applied migration would run it again.

## Data sources

- **Quran text:** Tanzil Uthmani, bundled in `src/data/quran/tanzil-uthmani.json`. Its sha256 is checked in the tests, and no verse is ever generated.
- **Prayer times:** AlAdhan API; if it can't be reached, they are calculated on the device with `adhan`, and the source is shown on screen.

## Project structure

```
src/app/            Expo Router screens (tabs: Journey, Moments, Habits, Profile)
src/components/     UI kit (ui.tsx), Roadmap, WordFlow, MicPanel, GoalEditor, BadgeArt…
src/lib/            plan, hijri, streak, recitation, memorize, phone/contacts, sync, social
src/store/useApp.ts Zustand store persisted to AsyncStorage
src/widgets/        home-screen habits widget
supabase/           migrations, Edge Functions, PGlite tests
tests/              vitest unit tests
```

## Checks

```bash
npx tsc --noEmit
npx vitest run
npx expo lint
cd supabase/tests && npm i --no-save @electric-sql/pglite@0.2 && node behaviour.mjs ../migrations/*.sql && node rls.mjs ../migrations/*.sql
```
