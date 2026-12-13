// Phone numbers in one shape (E.164, "+9627…") so the same person's number matches
// whether it was typed with a 0, with 00, with spaces or with Arabic digits.

// Calling codes we can recognise at the start of a number (longest match wins).
const CODES = [
  '962', '966', '971', '970', '972', '961', '963', '964', '965', '968', '973', '974', '967',
  '20', '212', '213', '216', '218', '249', '90', '92', '91', '60', '62', '44', '49', '33', '1',
];
export const DEFAULT_CODE = '962'; // Jordan

const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** The calling code of a number in E.164, or the default when it is missing or unknown. */
export function callingCode(e164?: string | null): string {
  const digits = e164?.startsWith('+') ? e164.slice(1) : '';
  return CODES.filter((c) => digits.startsWith(c)).sort((a, b) => b.length - a.length)[0] ?? DEFAULT_CODE;
}

/**
 * "+962 79 123 4567", "00962791234567", "0791234567", "٠٧٩١٢٣٤٥٦٧" → "+962791234567".
 * A number without a country code gets `code` (the user's own). Returns null for something that is not a phone number.
 */
export function normalizePhone(raw: string, code = DEFAULT_CODE): string | null {
  const s = toLatinDigits(raw ?? '').replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  if (!s) return null;
  let digits: string;
  if (s.startsWith('+')) digits = s.slice(1).replace(/\+/g, '');
  else if (s.startsWith('00')) digits = s.slice(2);
  else if (s.startsWith('0')) digits = code + s.slice(1);
  else if (s.length <= 10) digits = code + s;
  else digits = s;
  // a trunk 0 written after the country code ("+962 079…")
  const cc = CODES.filter((c) => digits.startsWith(c)).sort((a, b) => b.length - a.length)[0];
  if (cc && digits[cc.length] === '0') digits = cc + digits.slice(cc.length + 1);
  if (digits.length < 8 || digits.length > 15) return null;
  return '+' + digits;
}
