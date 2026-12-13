// Handles links from Supabase emails (confirm signup, recovery, email change)
// on native, where the session is not read from the URL automatically.
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { supabase } from './supabase';

function params(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = url.split(/[?#]/).slice(1).join('&');
  for (const kv of parts.split('&')) {
    const [k, v] = kv.split('=');
    if (k) out[decodeURIComponent(k)] = decodeURIComponent(v ?? '');
  }
  return out;
}

export async function handleAuthUrl(url: string | null) {
  if (!url || !supabase) return;
  const p = params(url);
  try {
    if (p.code) await supabase.auth.exchangeCodeForSession(p.code);
    else if (p.access_token && p.refresh_token) await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
    else return;
  } catch (e) { console.warn('[auth-link]', e); return; }
  if (p.type === 'recovery' || url.includes('reset-password')) router.push('/reset-password');
}

/** Call once from the root layout. Returns an unsubscribe function. */
export function startAuthListeners(onSignedOut: () => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') router.push('/reset-password');
    if (event === 'SIGNED_OUT') onSignedOut();
  });
  let sub: { remove: () => void } | null = null;
  if (Platform.OS !== 'web') {
    Linking.getInitialURL().then(handleAuthUrl);
    sub = Linking.addEventListener('url', (e) => handleAuthUrl(e.url));
  }
  return () => { data.subscription.unsubscribe(); sub?.remove(); };
}
