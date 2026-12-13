// Account actions on top of Supabase Auth. Passwords go straight to Supabase
// (bcrypt server-side); nothing here stores them. In demo mode every action that
// needs a server returns { ok: false, reason: 'demo' } so the UI can say so honestly.
import { Platform } from 'react-native';
import { supabase } from './supabase';

export type PwRule = 'length' | 'upper' | 'lower' | 'digit';
export const PW_MIN = 8;

/** Same rules are enforced server-side via Supabase Auth → Password requirements (see docs/EXTERNAL_REQUIREMENTS.md). */
export function passwordChecks(pw: string): Record<PwRule, boolean> {
  return {
    length: pw.length >= PW_MIN,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /[0-9]/.test(pw),
  };
}
export const passwordValid = (pw: string) => Object.values(passwordChecks(pw)).every(Boolean);
export const emailValid = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export const PW_RULE_TEXT: Record<PwRule, { ar: string; en: string }> = {
  length: { ar: `${PW_MIN} أحرف على الأقل`, en: `At least ${PW_MIN} characters` },
  upper: { ar: 'حرف إنجليزي كبير (A-Z)', en: 'An uppercase letter (A-Z)' },
  lower: { ar: 'حرف إنجليزي صغير (a-z)', en: 'A lowercase letter (a-z)' },
  digit: { ar: 'رقم (0-9)', en: 'A number (0-9)' },
};

export type AuthResult = { ok: true; needsConfirmation?: boolean } | { ok: false; reason: 'demo' | 'invalid' | 'server'; message: string };

const redirect = (path: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}${path}`;
  return `e3zzem://${path.replace(/^\//, '')}`;
};

/** Friendly Arabic/English message for common Supabase auth errors. */
export function authErrorText(msg: string, ar: boolean): string {
  const m = msg.toLowerCase();
  const pick = (a: string, e: string) => (ar ? a : e);
  if (m.includes('invalid login')) return pick('البريد أو كلمة المرور غير صحيحة.', 'Wrong email or password.');
  if (m.includes('email not confirmed')) return pick('لم يتم تأكيد البريد بعد. افتح الرابط المرسل إلى بريدك.', 'Email not confirmed yet. Open the link we sent you.');
  if (m.includes('already registered') || m.includes('already been registered')) return pick('هذا البريد مسجل مسبقاً. سجّل الدخول بدلاً من ذلك.', 'This email is already registered. Log in instead.');
  if (m.includes('rate limit') || m.includes('too many')) return pick('محاولات كثيرة. انتظر قليلاً ثم حاول.', 'Too many attempts. Wait a moment and try again.');
  if (m.includes('password')) return pick('كلمة المرور لا تحقق الشروط.', 'Password does not meet the requirements.');
  if (m.includes('network') || m.includes('fetch')) return pick('تعذر الاتصال بالخادم.', 'Could not reach the server.');
  return msg;
}

const demo = (ar: boolean): AuthResult => ({ ok: false, reason: 'demo', message: ar ? 'غير متاح في الوضع التجريبي (لا يوجد خادم).' : 'Not available in demo mode (no backend).' });
const fail = (message: string): AuthResult => ({ ok: false, reason: 'server', message });

export async function signUp(email: string, password: string, ar = true): Promise<AuthResult> {
  if (!emailValid(email)) return { ok: false, reason: 'invalid', message: ar ? 'أدخل بريداً صحيحاً.' : 'Enter a valid email.' };
  if (!passwordValid(password)) return { ok: false, reason: 'invalid', message: ar ? 'كلمة المرور لا تحقق الشروط.' : 'Password does not meet the requirements.' };
  if (!supabase) return { ok: true };
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect('/') } });
  if (error) return fail(authErrorText(error.message, ar));
  // With "Confirm email" on, Supabase returns a user but no session until the link is opened.
  return { ok: true, needsConfirmation: !data.session };
}

export async function signIn(email: string, password: string, ar = true): Promise<AuthResult> {
  if (!emailValid(email) || !password) return { ok: false, reason: 'invalid', message: ar ? 'أدخل البريد وكلمة المرور.' : 'Enter email and password.' };
  if (!supabase) return { ok: true };
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true };
}

export async function resendConfirmation(email: string, ar = true): Promise<AuthResult> {
  if (!supabase) return demo(ar);
  const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: redirect('/') } });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true };
}

export async function requestPasswordReset(email: string, ar = true): Promise<AuthResult> {
  if (!emailValid(email)) return { ok: false, reason: 'invalid', message: ar ? 'أدخل بريداً صحيحاً.' : 'Enter a valid email.' };
  if (!supabase) return demo(ar);
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect('/reset-password') });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true };
}

/** Used on the reset screen after the recovery link signs the user in. */
export async function setNewPassword(password: string, ar = true): Promise<AuthResult> {
  if (!passwordValid(password)) return { ok: false, reason: 'invalid', message: ar ? 'كلمة المرور لا تحقق الشروط.' : 'Password does not meet the requirements.' };
  if (!supabase) return demo(ar);
  const { error } = await supabase.auth.updateUser({ password });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true };
}

/** Change password while signed in: re-check the current password first. */
export async function changePassword(current: string, next: string, ar = true): Promise<AuthResult> {
  if (!supabase) return demo(ar);
  if (!passwordValid(next)) return { ok: false, reason: 'invalid', message: ar ? 'كلمة المرور الجديدة لا تحقق الشروط.' : 'New password does not meet the requirements.' };
  if (current === next) return { ok: false, reason: 'invalid', message: ar ? 'اختر كلمة مرور مختلفة عن الحالية.' : 'Choose a different password.' };
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (!email) return fail(ar ? 'لست مسجلاً الدخول.' : 'Not signed in.');
  const re = await supabase.auth.signInWithPassword({ email, password: current });
  if (re.error) return { ok: false, reason: 'invalid', message: ar ? 'كلمة المرور الحالية غير صحيحة.' : 'Current password is wrong.' };
  const { error } = await supabase.auth.updateUser({ password: next });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true };
}

/** Supabase sends confirmation links to the new address (and the old one with "Secure email change"). */
export async function changeEmail(newEmail: string, ar = true): Promise<AuthResult> {
  if (!supabase) return demo(ar);
  if (!emailValid(newEmail)) return { ok: false, reason: 'invalid', message: ar ? 'أدخل بريداً صحيحاً.' : 'Enter a valid email.' };
  const { error } = await supabase.auth.updateUser({ email: newEmail.trim() }, { emailRedirectTo: redirect('/settings') });
  return error ? fail(authErrorText(error.message, ar)) : { ok: true, needsConfirmation: true };
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
}

/** Calls the delete-account Edge Function, which uses the service role on the server only. */
export async function deleteAccount(password: string, ar = true): Promise<AuthResult> {
  if (!supabase) return demo(ar);
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (!email) return fail(ar ? 'لست مسجلاً الدخول.' : 'Not signed in.');
  const re = await supabase.auth.signInWithPassword({ email, password });
  if (re.error) return { ok: false, reason: 'invalid', message: ar ? 'كلمة المرور غير صحيحة.' : 'Wrong password.' };
  const { error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) return fail(error.message);
  await supabase.auth.signOut();
  return { ok: true };
}

export async function currentEmail(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}
