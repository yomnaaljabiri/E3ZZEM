import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const stub = `
create role authenticated; create role anon;
create schema auth; create schema storage; create schema cron;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
create function cron.schedule(a text, b text, c text) returns int language sql as $$ select 1 $$;
create schema net;
`;
await db.exec(stub);
const clean = (sql) => sql.replace(/create extension[^;]*;/gi, '').replace(/alter publication[^;]*;/gi, '');
for (const f of process.argv.slice(2)) {
  try { await db.exec(clean(fs.readFileSync(f, 'utf8'))); console.log('OK  ', f.split('/').pop()); }
  catch (e) { console.log('FAIL', f.split('/').pop(), e.message, e.position); process.exit(1); }
}
// behaviour checks (as table owner, RLS bypassed; testing the functions and triggers)
// the freeze scenarios below start from 0 freezes (accounts made before new accounts got two)
await db.exec(`alter table streak_state alter column carry_balance set default 0`);
const as = (u) => db.exec(`select set_config('request.jwt.uid', '${u}', false)`);
const q = async (s) => (await db.query(s)).rows;
const [a] = await q(`insert into auth.users (email) values ('a@x.com') returning id`);
const [b] = await q(`insert into auth.users (email) values ('b@x.com') returning id`);
const [c] = await q(`insert into auth.users (email) values ('c@x.com') returning id`);
console.log('profiles auto-created:', (await q('select count(*)::int n from public.profiles'))[0].n === 3);
await as(a.id);
console.log('request:', (await q(`select public.send_friend_request('${b.id}') r`))[0].r);
await as(b.id);
console.log('reverse request auto-accepts:', (await q(`select public.send_friend_request('${a.id}') r`))[0].r);
console.log('friends a-b:', (await q(`select public.are_friends('${a.id}','${b.id}') r`))[0].r);
const code = (await q(`select invite_code from profiles where id='${a.id}'`))[0].invite_code;
await as(c.id);
console.log('redeem invite → inviter is a:', (await q(`select public.redeem_invite('${code.toLowerCase()}') r`))[0].r === a.id);
try { await q(`select public.redeem_invite('${(await q(`select invite_code from profiles where id='${c.id}'`))[0].invite_code}')`); console.log('own code accepted: BAD'); } catch { console.log('own code rejected: true'); }
// plan + tasks + streak
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start) values ('${a.id}', '{}', '[]', current_date - 4)`);
for (const d of [1,2,3,4]) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${a.id}', ${d}, 'reading', 'completed', 20)`);
let s = (await q(`select current, best from streak_state where user_id='${a.id}'`))[0];
console.log('streak after 4 days:', s.current, 'best', s.best);
try { await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${a.id}', 9, 'reading', 'completed', 20)`); console.log('future day: BAD'); } catch (e) { console.log('future day blocked:', /future/.test(e.message)); }
const xp = (await q(`select sum(amount)::int x from xp_transactions where user_id='${a.id}'`))[0].x;
console.log('server XP for 4 readings:', xp);
await q(`update daily_tasks set status='in_progress' where user_id='${a.id}' and ramadan_day=2`);
s = (await q(`select current, best from streak_state where user_id='${a.id}'`))[0];
console.log('after un-completing day 2 → current', s.current, 'best', s.best, 'xp', (await q(`select sum(amount)::int x from xp_transactions where user_id='${a.id}'`))[0].x);
// streak freezes: earned every 4 levels in a row (max 2), spent per day, gifted between friends
await as(a.id);
try { await q(`select public.use_streak_freeze(2)`); console.log('freeze with 0 left: BAD'); } catch (e) { console.log('freeze with none left refused:', /no freezes/.test(e.message)); }
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start) values ('${b.id}', '{}', '[]', current_date - 4)`);
for (const d of [1,2,3,4]) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${b.id}', ${d}, 'reading', 'completed', 20)`);
console.log('b earned a freeze after 4 levels in a row:', (await q(`select freezes_left from streak_state where user_id='${b.id}'`))[0].freezes_left === 1);
await as(b.id);
console.log('b gifts a freeze to a → b left', (await q(`select public.send_streak_freeze('${a.id}') r`))[0].r, '| a holds', (await q(`select freezes_left from streak_state where user_id='${a.id}'`))[0].freezes_left);
try { await q(`select public.send_streak_freeze('${a.id}')`); console.log('gift with none left: BAD'); } catch (e) { console.log('gift with none left refused:', /no freezes/.test(e.message)); }
try { await q(`select public.send_streak_freeze('${c.id}')`); console.log('gift to non-friend: BAD'); } catch (e) { console.log('gift to a non-friend refused:', /not friends|no freezes/.test(e.message)); }
await as(a.id);
console.log('a freezes missed day 2 with the gift → left', (await q(`select public.use_streak_freeze(2) r`))[0].r, 'current', (await q(`select current from streak_state where user_id='${a.id}'`))[0].current, '(frozen day keeps the chain, adds nothing)');
try { await q(`select public.use_streak_freeze(9)`); console.log('freeze future day: BAD'); } catch (e) { console.log('freeze future day refused:', /future/.test(e.message)); }
// automatic freeze: c completes days 1-4 (earns one), misses day 5, completes day 6 → day 5 covered by itself
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start) values ('${c.id}', '{}', '[]', current_date - 6)`);
for (const d of [1,2,3,4,6]) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${c.id}', ${d}, 'reading', 'completed', 20)`);
let cs = (await q(`select current, freezes_left from streak_state where user_id='${c.id}'`))[0];
console.log('missed day used a freeze automatically → current', cs.current, 'freezes left', cs.freezes_left, cs.current === 5 && cs.freezes_left === 0);
await q(`update daily_tasks set status='in_progress' where user_id='${c.id}' and ramadan_day=6`);
await q(`update daily_tasks set status='completed' where user_id='${c.id}' and ramadan_day=6`);
await q(`update daily_tasks set status='in_progress' where user_id='${c.id}' and ramadan_day=4`);
cs = (await q(`select current from streak_state where user_id='${c.id}'`))[0];
console.log('no freeze left → streak back to 0 then counts again:', cs.current === 1);
// moments & audiences
await q(`insert into close_friends values ('${a.id}', '${b.id}')`);
const [m] = await q(`insert into moments (author_id, storage_path, audience, expires_at) values ('${a.id}', '${a.id}/1.jpg', 'group', now() + interval '30 days') returning id, expires_at - created_at as ttl`);
console.log('server expiry ttl:', m.ttl.hours ?? m.ttl);
console.log('b (close) sees group photo:', (await q(`select public.can_view_moment('${m.id}','${b.id}') r`))[0].r);
console.log('c (friend, not close) sees group photo:', (await q(`select public.can_view_moment('${m.id}','${c.id}') r`))[0].r);
try { await q(`insert into moments (author_id, storage_path) values ('${a.id}', '${b.id}/x.jpg')`); console.log('foreign path: BAD'); } catch { console.log('foreign storage path rejected: true'); }
await q(`update moments set expires_at = now() - interval '1 minute' where id='${m.id}'`);
console.log('expired hidden from b:', !(await q(`select public.can_view_moment('${m.id}','${b.id}') r`))[0].r);
// friend summaries respect privacy
await as(b.id);
await q(`update privacy_settings set show_xp=false where user_id='${a.id}'`);
const fs_ = await q(`select display_name, xp, streak from public.friend_summaries()`);
console.log('b sees a with xp hidden:', fs_.find(r => r.display_name === 'a')?.xp === null, 'streak shown:', fs_.find(r => r.display_name === 'a')?.streak);
// challenge group streak + XP
await as(a.id);
const [ch] = await q(`insert into challenges (owner_id, name, type, goal, start_day, days) values ('${a.id}', 'k', 'kahf', 'g', 1, 2) returning id`);
await q(`insert into challenge_members values ('${ch.id}', '${a.id}'), ('${ch.id}', '${b.id}')`);
for (const u of [a.id, b.id]) for (const d of [1, 2]) await q(`insert into challenge_checkins (challenge_id, user_id, ramadan_day) values ('${ch.id}', '${u}', ${d})`);
console.log('group streak:', (await q(`select public.challenge_group_streak('${ch.id}') r`))[0].r);
console.log('challenge XP for b:', (await q(`select amount from xp_transactions where user_id='${b.id}' and source_key like 'challenge:%'`))[0]?.amount);
try { await q(`insert into challenge_checkins (challenge_id, user_id, ramadan_day) values ('${ch.id}', '${a.id}', 5)`); console.log('outside day: BAD'); } catch { console.log('check-in outside challenge rejected: true'); }
console.log('notifications for b:', (await q(`select kind from notifications where user_id='${b.id}'`)).map(r => r.kind).join(','));
// Hijri months: a finished month hands its streak to the next; the new month's days are new rows with their own XP
const [mu] = await q(`insert into auth.users (email) values ('m@x.com') returning id`);
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start, month_length) values ('${mu.id}', '{}', '[]', current_date - 29, 29)`);
for (let d = 1; d <= 29; d++) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${mu.id}', ${d}, 'reading', 'completed', 20)`);
const xpBefore = (await q(`select sum(amount)::int x from xp_transactions where user_id='${mu.id}'`))[0].x;
let ms = (await q(`select current, freezes_left from streak_state where user_id='${mu.id}'`))[0];
console.log('29-day month all done → streak', ms.current, 'freezes', ms.freezes_left, ms.current === 29 && ms.freezes_left === 2);
await q(`update quran_plans set ramadan_start = current_date, month_length = 30 where user_id='${mu.id}'`);
ms = (await q(`select current, freezes_left, carry_run from streak_state where user_id='${mu.id}'`))[0];
console.log('next month: streak and freezes carried:', ms.current === 29 && ms.carry_run === 29 && ms.freezes_left === 2);
await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${mu.id}', 1, 'reading', 'completed', 20)`);
ms = (await q(`select current from streak_state where user_id='${mu.id}'`))[0];
const rows = (await q(`select count(*)::int n, count(distinct month_start)::int k from daily_tasks where user_id='${mu.id}'`))[0];
const xpAfter = (await q(`select sum(amount)::int x from xp_transactions where user_id='${mu.id}'`))[0].x;
console.log('day 1 of the new month continues the chain → current', ms.current, '| old month kept:', rows.n === 30 && rows.k === 2, '| day 1 earns XP again:', xpAfter === xpBefore + 20);
try { await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${mu.id}', 3, 'reading', 'completed', 20)`); console.log('future day in new month: BAD'); } catch (e) { console.log('future day of the new month blocked:', /future/.test(e.message)); }
await q(`update quran_plans set ramadan_start = ramadan_start - 1 where user_id='${mu.id}'`);
ms = (await q(`select current, carry_run from streak_state where user_id='${mu.id}'`))[0];
const moved = (await q(`select count(*)::int n from daily_tasks where user_id='${mu.id}' and month_start = (select ramadan_start from quran_plans where user_id='${mu.id}')`))[0].n;
console.log('a one-day moon-sighting shift is the same month (rows follow, chain kept):', ms.carry_run === 29 && moved === 1 && ms.current === 30);
// a month skipped: the plan jumps from a finished month to one far later
const [sk] = await q(`insert into auth.users (email) values ('sk@x.com') returning id`);
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start, month_length) values ('${sk.id}', '{}', '[]', current_date - 29, 29)`);
for (let d = 1; d <= 29; d++) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${sk.id}', ${d}, 'reading', 'completed', 20)`);
await q(`update quran_plans set ramadan_start = current_date + 59 where user_id='${sk.id}'`);
ms = (await q(`select current, freezes_left, best from streak_state where user_id='${sk.id}'`))[0];
console.log('a skipped month breaks the chain, keeps freezes and best:', ms.current === 0 && ms.freezes_left === 2 && ms.best === 29);
// extra pages / verses: bonus XP only after the level is complete, capped per day
const [ex] = await q(`insert into auth.users (email) values ('ex@x.com') returning id`);
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start, month_length) values ('${ex.id}', '{}', '[]', current_date, 30)`);
try { await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'extra:reading:21', 'completed', 1)`); console.log('extra before the level: BAD'); } catch (e) { console.log('extra before the level refused:', /after the level/.test(e.message)); }
await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'reading', 'completed', 20)`);
const exBefore = (await q(`select sum(amount)::int x from xp_transactions where user_id='${ex.id}'`))[0].x;
await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'extra:reading:21', 'completed', 1), ('${ex.id}', 1, 'extra:memo:67:5', 'completed', 1)`);
const exAfter = (await q(`select sum(amount)::int x from xp_transactions where user_id='${ex.id}'`))[0].x;
console.log('two extras after the level → +10 XP:', exAfter - exBefore === 10, '| level still complete:', (await q(`select level_complete('${ex.id}', 1) r`))[0].r);
try { await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'extra:anything', 'completed', 1)`); console.log('bad extra key: BAD'); } catch (e) { console.log('malformed extra key refused:', /bad extra/.test(e.message)); }
for (let p = 22; p < 60; p++) await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'extra:reading:${p}', 'completed', 1)`);
try { await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${ex.id}', 1, 'extra:reading:99', 'completed', 1)`); console.log('41st extra: BAD'); } catch (e) { console.log('41st extra of the day refused:', /limit/.test(e.message)); }
// a new account joining on day 12: two freezes, today is its first level, days 1-11 are not part of it
await db.exec(`alter table streak_state alter column carry_balance set default 2`);
const [jn] = await q(`insert into auth.users (email) values ('jn@x.com') returning id`);
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start, month_length, first_day) values ('${jn.id}', '{}', '[]', current_date - 11, 30, 12)`);
await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${jn.id}', 12, 'reading', 'completed', 20)`);
let js = (await q(`select current, freezes_left from streak_state where user_id='${jn.id}'`))[0];
console.log('joined on day 12 → streak 1, both freezes kept:', js.current === 1 && js.freezes_left === 2);
// the same without first_day: days 1-11 would count as missed and use up the freezes
const [jo] = await q(`insert into auth.users (email) values ('jo@x.com') returning id`);
await q(`insert into quran_plans (user_id, goals, schedule, ramadan_start, month_length) values ('${jo.id}', '{}', '[]', current_date - 11, 30)`);
await q(`insert into daily_tasks (user_id, ramadan_day, task_key, status, value) values ('${jo.id}', 12, 'reading', 'completed', 20)`);
js = (await q(`select current, freezes_left from streak_state where user_id='${jo.id}'`))[0];
console.log('(without first_day the missed days 1-11 use both freezes:', js.freezes_left === 0, ')');
try { await q(`update quran_plans set first_day = 0 where user_id='${jn.id}'`); console.log('first_day 0: BAD'); } catch { console.log('first_day out of range refused: true'); }
// RLS on: count policies per table without one
const noPol = await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity and not exists (select 1 from pg_policies p where p.tablename=c.relname)`);
const noRls = await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
console.log('tables without RLS:', noRls.map(r=>r.relname).join(',') || 'none', '| RLS tables with no policy (deny all):', noPol.map(r=>r.relname).join(',') || 'none');
