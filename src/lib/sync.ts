// Write-through sync to Supabase. Every call is a no-op in demo mode, so the UI
// never depends on the network. Local state (zustand + AsyncStorage) stays the
// source of truth for instant interactions; Supabase persists it per user.
import { supabase } from './supabase';
import type { Moment, Settings, TaskState } from '../types';
import { normalizePhone } from './phone';
import { hashPhone } from './contacts';

async function userId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function log(label: string, error: unknown) {
  if (error) console.warn(`[sync:${label}]`, error);
}

export const sync = {
  async pushProfile(s: { profile: { name: string; username: string; city: string; photo?: string }; settings: Settings; goals: unknown }) {
    const id = await userId();
    if (!id || !supabase) return;
    const { error } = await supabase.from('profiles').upsert({
      id, display_name: s.profile.name, username: s.profile.username, city: s.profile.city, avatar_url: s.profile.photo ?? null,
      language: s.settings.lang,
    });
    log('profile', error);
    await sync.pushPlan(s as any);
    await sync.pushSettings(s.settings);
  },

  /** The plan row also carries the month: its first day and its length decide the server's day numbers. */
  async pushPlan(s: { goals: unknown; plan: unknown; firstDay?: number; settings: Pick<Settings, 'ramadanStart' | 'monthLength'> }) {
    const id = await userId();
    if (!id || !supabase) return;
    const { error } = await supabase.from('quran_plans').upsert(
      // first_day: the day this month's journey began (the server's streak ignores the days before it)
      { user_id: id, goals: s.goals, schedule: s.plan, ramadan_start: s.settings.ramadanStart, month_length: s.settings.monthLength || 30, first_day: s.firstDay ?? 1 },
      { onConflict: 'user_id' },
    );
    log('plan', error);
  },

  /** `monthStart` is day 1 of the month the day belongs to, so a new month never overwrites the last one. */
  async pushTask(monthStart: string, day: number, taskId: string, t: TaskState) {
    const id = await userId();
    if (!id || !supabase) return;
    const { error } = await supabase.from('daily_tasks').upsert(
      { user_id: id, month_start: monthStart, ramadan_day: day, task_key: taskId, status: t.status, value: t.value },
      { onConflict: 'user_id,month_start,ramadan_day,task_key' },
    );
    log('task', error);
    // XP is granted server-side by a trigger on daily_tasks (see migration) so clients cannot mint XP.
  },

  async pushSettings(s: Settings) {
    const id = await userId();
    if (!id || !supabase) return;
    const { error } = await supabase.from('prayer_settings').upsert(
      { user_id: id, city: s.city, country: s.country, method: s.calcMethod, notify: s.notifications },
      { onConflict: 'user_id' },
    );
    log('settings', error);
    const { error: e2 } = await supabase.from('privacy_settings').upsert({
      user_id: id, show_xp: s.privacy.showXP, show_badges: s.privacy.showBadges, show_streak: s.privacy.showStreak, show_journey: s.privacy.showJourney,
    }, { onConflict: 'user_id' });
    log('privacy', e2);
  },

  /** Own number, as a hash only, so friends who have it in their contacts can find me (if I allow it). */
  async pushPhone(phone: string | undefined, discoverable: boolean) {
    const id = await userId();
    if (!id || !supabase) return;
    const e164 = phone ? normalizePhone(phone) : null;
    if (!e164) {
      const { error } = await supabase.from('phone_directory').delete().eq('user_id', id);
      log('phone', error);
      return;
    }
    const { error } = await supabase.from('phone_directory').upsert(
      { user_id: id, phone_hash: await hashPhone(e164), discoverable, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
    log('phone', error);
  },

  async pushMoment(m: Moment) {
    const id = await userId();
    if (!id || !supabase || !m.uri) return;
    try {
      const blob = await (await fetch(m.uri)).blob();
      const path = `${id}/${m.id}.jpg`;
      const up = await supabase.storage.from('moments').upload(path, blob, { contentType: 'image/jpeg' });
      log('moment-upload', up.error);
      const { data, error } = await supabase.from('moments').insert({
        id: m.id, author_id: id, storage_path: path, caption: m.caption, prompt: m.prompt, audience: m.audience,
      }).select('id').single();
      log('moment', error);
      if (data && m.audience === 'selected' && m.audienceIds.length)
        await supabase.from('moment_audience').insert(m.audienceIds.map((viewer) => ({ moment_id: data.id, viewer_id: viewer })));
    } catch (e) { log('moment', e); }
  },

  async deleteMoment(momentId: string) {
    if (!supabase) return;
    const { error } = await supabase.from('moments').delete().eq('id', momentId);
    log('moment-delete', error);
  },
};

// ---------------------------------------------------------------------------
// Whole-state progress sync (table public.user_state, one row per user, RLS
// owner-only). Lets a user log in on a new device and get their journey back.
// XP shown to friends is still derived server-side from daily_tasks.
export type Snapshot = {
  goals: unknown; plan: unknown; progress: unknown; habitList: unknown; habitLog: unknown;
  memory: unknown; sessions: unknown; settings: unknown; profile: unknown; firstDay?: number;
};

let snapTimer: ReturnType<typeof setTimeout> | null = null;
export function pushSnapshotSoon(get: () => Snapshot, delay = 4000) {
  if (!supabase) return;
  if (snapTimer) clearTimeout(snapTimer);
  snapTimer = setTimeout(async () => {
    snapTimer = null;
    const id = await userId();
    if (!id || !supabase) return;
    const s = get();
    const { error } = await supabase.from('user_state').upsert({ user_id: id, state: s, client_updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    log('snapshot', error);
  }, delay);
}

/** After login: returns the saved snapshot (or null if this account has none yet). */
export async function pullSnapshot(): Promise<Partial<Snapshot> | null> {
  const id = await userId();
  if (!id || !supabase) return null;
  const { data, error } = await supabase.from('user_state').select('state').eq('user_id', id).maybeSingle();
  log('pull', error);
  return (data?.state as Partial<Snapshot>) ?? null;
}
