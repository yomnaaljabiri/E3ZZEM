// Server side of the social features (friends, invitations, close friends, photos,
// challenges). Only used when a Supabase project is configured and the account is real;
// the store keeps working locally either way. All permission checks live in SQL (RLS +
// security-definer functions in supabase/migrations), not here.
import { supabase } from './supabase';
import type { Challenge, Friend, FriendRequest, Moment } from '../types';
import type { FreezeGift } from './streak';

const hueOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const must = () => { if (!supabase) throw new Error('no backend'); return supabase; };
async function me(): Promise<string> {
  const { data } = await must().auth.getUser();
  if (!data.user) throw new Error('not signed in');
  return data.user.id;
}

type SummaryRow = { id: string; username: string; display_name: string; avatar_url: string | null; xp: number | null; streak: number | null; days_done: number | null; is_close: boolean };
const toFriend = (r: SummaryRow): Friend & { photo?: string } => ({
  id: r.id, name: r.display_name, username: r.username, city: '', hue: hueOf(r.id),
  xp: r.xp ?? 0, streak: r.streak ?? 0, day: r.days_done ?? 0, shareActivity: r.days_done !== null, photo: r.avatar_url ?? undefined,
});

export async function findUsers(q: string): Promise<Friend[]> {
  const { data, error } = await must().rpc('find_user', { q: q.trim().replace(/^@/, '') });
  if (error) throw error;
  return (data ?? []).map((r: any) => ({ id: r.id, name: r.display_name, username: r.username, city: '', hue: hueOf(r.id), xp: 0, streak: 0, day: 0, shareActivity: false }));
}

/** People whose (hashed) number is among my contacts' hashes and who allow being found by number. */
export async function matchContacts(hashes: string[]): Promise<Friend[]> {
  if (!hashes.length) return [];
  const { data, error } = await must().rpc('match_contacts', { hashes });
  if (error) throw error;
  return (data ?? []).map((r: any) => ({ id: r.id, name: r.display_name, username: r.username, city: '', hue: hueOf(r.id), xp: 0, streak: 0, day: 0, shareActivity: false }));
}

export const sendFriendRequest = async (id: string) => { const { data, error } = await must().rpc('send_friend_request', { target: id }); if (error) throw error; return data as string; };
export const acceptFriendRequest = async (reqId: string) => { const { error } = await must().rpc('accept_friend_request', { req: reqId }); if (error) throw error; };
export const declineFriendRequest = async (reqId: string) => { const { error } = await must().rpc('decline_friend_request', { req: reqId }); if (error) throw error; };
export const removeFriend = async (id: string) => { const { error } = await must().rpc('remove_friend', { other: id }); if (error) throw error; };
export const redeemInvite = async (code: string) => { const { data, error } = await must().rpc('redeem_invite', { code }); if (error) throw error; return data as string; };

export async function setCloseFriends(ids: string[]) {
  const sb = must(); const uid = await me();
  const { data } = await sb.from('close_friends').select('friend_id');
  const cur = new Set((data ?? []).map((r: any) => r.friend_id as string));
  const want = new Set(ids);
  const add = ids.filter((i) => !cur.has(i)).map((friend_id) => ({ user_id: uid, friend_id }));
  const del = [...cur].filter((i) => !want.has(i));
  if (add.length) await sb.from('close_friends').insert(add);
  if (del.length) await sb.from('close_friends').delete().eq('user_id', uid).in('friend_id', del);
}

export async function loadSocial(): Promise<{ myId: string; inviteCode?: string; friends: Friend[]; requests: FriendRequest[]; closeGroup: string[]; moments: Moment[]; challenges: Challenge[]; freezeGifts: FreezeGift[] }> {
  const sb = must(); const uid = await me();
  const [prof, sums, reqs, moms, chs, gifts] = await Promise.all([
    sb.from('profiles').select('invite_code').eq('id', uid).maybeSingle(),
    sb.rpc('friend_summaries'),
    sb.from('friend_requests').select('id, created_at, from:profiles!friend_requests_from_id_fkey(id, username, display_name, avatar_url)').eq('to_id', uid).eq('status', 'pending'),
    sb.from('moments').select('id, author_id, storage_path, caption, prompt, audience, created_at, expires_at, moment_views(viewer_id), moment_reactions(user_id, emoji)').order('created_at', { ascending: false }).limit(200),
    sb.from('challenges').select('*, challenge_members(user_id), challenge_checkins(user_id, ramadan_day), challenge_messages(author_id, body, created_at)'),
    sb.from('freeze_gifts').select('id, from_id, to_id, from_day, to_day, created_at'),
  ]);
  const local = (id: string) => (id === uid ? 'me' : id);
  const friendRows = (sums.data ?? []) as SummaryRow[];
  const friends = friendRows.map(toFriend);
  const requests: FriendRequest[] = (reqs.data ?? []).map((r: any) => ({
    id: r.id, at: Date.parse(r.created_at),
    from: { id: r.from.id, name: r.from.display_name, username: r.from.username, city: '', hue: hueOf(r.from.id), xp: 0, streak: 0, day: 0, shareActivity: false },
  }));
  // photos live in a private bucket: short-lived signed URLs, issued only for rows RLS let us read
  const rows = (moms.data ?? []) as any[];
  const signed = rows.length ? await sb.storage.from('moments').createSignedUrls(rows.map((m) => m.storage_path), 3600) : { data: [] as any[] };
  const urlOf = new Map((signed.data ?? []).map((s: any) => [s.path, s.signedUrl]));
  const moments: Moment[] = rows.map((m) => ({
    id: m.id, authorId: local(m.author_id), uri: urlOf.get(m.storage_path), caption: m.caption ?? '', prompt: m.prompt ?? undefined,
    createdAt: Date.parse(m.created_at), expiresAt: Date.parse(m.expires_at), audience: m.audience, audienceIds: [],
    viewed: m.author_id === uid || (m.moment_views ?? []).some((v: any) => v.viewer_id === uid),
    reactions: (m.moment_reactions ?? []).map((r: any) => ({ by: local(r.user_id), emoji: r.emoji })),
  }));
  const challenges: Challenge[] = (chs.data ?? []).map((c: any) => {
    const completions: Record<string, number[]> = {};
    for (const k of c.challenge_checkins ?? []) (completions[local(k.user_id)] ??= []).push(k.ramadan_day);
    return {
      id: c.id, name: c.name, type: c.type, goal: c.goal, days: c.days, startDay: c.start_day, createdAt: Date.parse(c.created_at),
      members: (c.challenge_members ?? []).map((m: any) => local(m.user_id)), completions,
      cheers: (c.challenge_messages ?? []).map((m: any) => ({ by: local(m.author_id), text: m.body, at: Date.parse(m.created_at) })),
    };
  });
  const freezeGifts: FreezeGift[] = ((gifts.data ?? []) as any[]).map((g) => g.to_id === uid
    ? { id: g.id, dir: 'in', friendId: g.from_id, day: g.to_day, at: Date.parse(g.created_at) }
    : { id: g.id, dir: 'out', friendId: g.to_id, day: g.from_day, at: Date.parse(g.created_at) });
  return { freezeGifts, myId: uid, inviteCode: prof.data?.invite_code, friends, requests, closeGroup: friendRows.filter((r) => r.is_close).map((r) => r.id), moments, challenges };
}

export async function markViewed(momentId: string) { const uid = await me(); await must().from('moment_views').upsert({ moment_id: momentId, viewer_id: uid }, { onConflict: 'moment_id,viewer_id' }); }
export async function react(momentId: string, emoji: string) { const uid = await me(); await must().from('moment_reactions').upsert({ moment_id: momentId, user_id: uid, emoji }, { onConflict: 'moment_id,user_id' }); }

export async function createChallenge(c: { id: string; name: string; type: string; goal: string; startDay: number; days: number; members: string[] }): Promise<string> {
  const sb = must(); const uid = await me();
  const { data, error } = await sb.from('challenges').insert({ id: c.id, owner_id: uid, name: c.name, type: c.type, goal: c.goal, start_day: c.startDay, days: c.days }).select('id').single();
  if (error) throw error;
  const ids = Array.from(new Set([uid, ...c.members.filter((m) => m !== 'me')]));
  const { error: e2 } = await sb.from('challenge_members').insert(ids.map((user_id) => ({ challenge_id: data.id, user_id })));
  if (e2) throw e2;
  return data.id as string;
}
export async function setCheckin(challengeId: string, day: number, on: boolean) {
  const sb = must(); const uid = await me();
  if (on) { const { error } = await sb.from('challenge_checkins').insert({ challenge_id: challengeId, user_id: uid, ramadan_day: day }); if (error) throw error; }
  else await sb.from('challenge_checkins').delete().match({ challenge_id: challengeId, user_id: uid, ramadan_day: day });
}
export async function postChallengeMessage(challengeId: string, body: string) { const uid = await me(); await must().from('challenge_messages').insert({ challenge_id: challengeId, author_id: uid, body: body.slice(0, 280) }); }
export async function leaveChallenge(challengeId: string) { const uid = await me(); await must().from('challenge_members').delete().match({ challenge_id: challengeId, user_id: uid }); }

/** Give one of my freezes to a friend; fails with 'friend is full' when they already hold the maximum. */
export const sendStreakFreeze = async (friendId: string) => { const { error } = await must().rpc('send_streak_freeze', { target: friendId }); if (error) throw error; };
