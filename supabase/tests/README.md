# Database tests (no Supabase project needed)

Runs both migrations inside PGlite (Postgres compiled to WASM) with small stubs for
`auth`, `storage` and `cron`, then checks behaviour and row-level security.

```bash
cd supabase/tests
npm i --no-save @electric-sql/pglite@0.2
node behaviour.mjs ../migrations/*.sql   # friends, invites, streaks, XP, expiry, privacy
node rls.mjs ../migrations/*.sql         # 19 checks run as the `authenticated` role
```
