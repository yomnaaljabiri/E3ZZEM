// Friends from the phone's contacts. Numbers never leave the phone in clear: each one is
// normalised (lib/phone) and hashed, and only the hashes go to match_contacts() on the server.
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import { callingCode, normalizePhone } from './phone';

/** Most numbers sent in one lookup (the server reads the same number at most). */
export const MAX_LOOKUP = 2000;

/** sha256 of the E.164 number with an app prefix, as hex. The server stores and compares only this. */
export const hashPhone = (e164: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `e3zzem:${e164}`);

export type ContactHashes = { ok: true; hashes: string[] } | { ok: false; reason: 'permission' | 'unsupported' | 'error' };

/** Ask for the contacts permission, read the phone numbers, and hash them. `own` is the user's number (for its country code). */
export async function contactHashes(own?: string): Promise<ContactHashes> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported' };
  try {
    const perm = await requestPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'permission' };
    const rows = await Contact.getAllDetails([ContactField.PHONES]);
    const code = callingCode(own);
    const mine = own ? normalizePhone(own, code) : null;
    const numbers = new Set<string>();
    for (const r of rows)
      for (const ph of r.phones ?? []) {
        const n = normalizePhone(ph.number ?? '', code);
        if (n && n !== mine) numbers.add(n);
      }
    const hashes = await Promise.all([...numbers].slice(0, MAX_LOOKUP).map(hashPhone));
    return { ok: true, hashes };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
