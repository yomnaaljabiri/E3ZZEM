# ما يحتاجه E3ZZEM من خارج الكود

The app runs fully without any of these, in a labelled demo mode on one device.
Each item below switches on one real capability. **No keys are in the repository.**
Copy `.env.example` to `.env`; `.env` is git-ignored.

| # | What | Why | Where to get it | Where it goes |
|---|------|-----|-----------------|---------------|
| 1 | Supabase project | Accounts, friends, photos, sync | supabase.com → New project (free tier is enough) | — |
| 2 | `EXPO_PUBLIC_SUPABASE_URL` | Client connects to the project | Project Settings → API → Project URL | `.env` |
| 3 | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Public key (safe in the app; RLS protects data) | Project Settings → API → `anon` `public` | `.env` |
| 4 | `SUPABASE_SERVICE_ROLE_KEY` | Used **only** inside Edge Functions (delete-account, purge-moments) | Set automatically by Supabase for functions. **Never** put it in `.env` or the app | — |
| 5 | Database schema | Tables, RLS, triggers | `supabase link --project-ref <ref>` then `supabase db push` (runs every file in `supabase/migrations`, in order) | — |
| 6 | Edge Functions | Account deletion, photo expiry, Quran ASR proxy | `supabase functions deploy delete-account`, `supabase functions deploy purge-moments --no-verify-jwt`, `supabase functions deploy quran-asr` | — |
| 7 | `CRON_SECRET` | Lets pg_cron call purge-moments | Any random string: `supabase secrets set CRON_SECRET=...` and in SQL `alter database postgres set app.cron_secret = '...'; alter database postgres set app.functions_url = 'https://<ref>.supabase.co/functions/v1';` | Function secret + DB setting |
| 8 | Auth settings (dashboard) | Server-side password rules and verification | Authentication → Providers → Email: **Confirm email ON**, **Secure email change ON**. Authentication → Policies (Password): **min length 8**, **Lowercase, uppercase letters and digits**. URL Configuration: Site URL + redirect URLs `e3zzem://`, `e3zzem://reset-password`, `https://<your-web-domain>/reset-password` | Dashboard (mirrored in `supabase/config.toml` for local) |
| 9 | SMTP (recommended) | Supabase's built-in mailer allows only a few emails per hour | Authentication → SMTP Settings (Resend, Postmark, SES …) | Dashboard |
| 10 | Quran ASR model (optional) | More accurate recognition of recitation than the phone's general Arabic engine | Hugging Face → Inference Endpoints → deploy `tarteel-ai/whisper-base-ar-quran` (or a larger Quran Whisper) → copy URL; create a token at hf.co/settings/tokens | `supabase secrets set HF_ASR_URL=... HF_TOKEN=hf_...` |
| 11 | `EXPO_PUBLIC_QURAN_ASR_URL` | App sends audio to the proxy (web build) | `https://<ref>.supabase.co/functions/v1/quran-asr` | `.env` |
| 12 | EAS development build | Microphone recognition, the in-app camera, contacts and notifications on phones (Expo Go lacks some of these native modules) | `npm i -g eas-cli`, `eas login`, `eas build --profile development --platform android` (or ios: needs Apple Developer account, $99/yr) | — |
| 13 | Network access to `api.aladhan.com` and `cdn.islamic.network` | Live prayer times; reciter audio | Normal internet. Without it, prayer times are computed on the device (35 built-in cities) and the listen button reports that audio is unavailable | — |

## Verification after setup
1. Sign up with a weak password → refused both in the app and by Supabase.
2. Sign up properly → confirmation email arrives → open it → log in.
3. Second account → search by username or redeem the first account's invite code → both appear as friends.
4. Post a photo for close friends → only close friends see it; after 24 h it is gone (row and file).
5. Both accounts enter their phone number; the second (not yet friends) saves the first one's number in the phone's contacts → Add friends → "Find friends from contacts" shows the first account. Turning off Settings → Privacy → find me by phone hides it.
6. Settings → delete account → the user disappears from Authentication → Users and the photos from Storage.
