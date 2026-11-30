// Moroccan phone helpers. Browser autofill often supplies the international
// form ("00212 6…", "+212 06…"), so every input is folded to the local
// 10-digit form ("06XXXXXXXX") before it is checked or sent.

// Keep digits and a single leading "+", and turn a "00" international prefix into "+"
export function sanitizePhoneInput(raw: string): string {
  const cleaned = raw.trim().replace(/(?!^\+)[^\d]/g, '');
  return cleaned.startsWith('00') ? '+' + cleaned.slice(2) : cleaned;
}

// Convert a complete international number to local form; anything else is returned as-is
export function toLocalPhone(phone: string): string {
  const match = sanitizePhoneInput(phone).match(/^\+?2120?([5-8]\d{8})$/);
  return match ? '0' + match[1] : sanitizePhoneInput(phone);
}

// Valid Moroccan numbers are 0 followed by 5, 6, 7 or 8 and eight more digits
export function isValidMoroccanPhone(phone: string): boolean {
  return /^0[5-8]\d{8}$/.test(toLocalPhone(phone));
}

// Checks a phone field as it is typed: only numbers starting with 0, +212 or 212 are accepted,
// cut to their full length. `ok: false` means the keystroke is rejected and an error shown.
export function parsePhoneTyping(raw: string): { ok: true; value: string } | { ok: false } {
  // Autofill may paste a full international number ("00212…", "+212 06…"); fold it to local form first
  const sanitized = toLocalPhone(raw);
  if (!sanitized) return { ok: true, value: '' };

  // A partly typed country code ("+2", "21") is fine; anything longer must start with all of it
  const fits = (prefix: string) =>
    sanitized.length <= prefix.length ? prefix.startsWith(sanitized) : sanitized.startsWith(prefix);

  if (sanitized.startsWith('+')) {
    return fits('+212') ? { ok: true, value: sanitized.slice(0, 13) } : { ok: false };
  }
  if (sanitized.startsWith('2')) {
    return fits('212') ? { ok: true, value: sanitized.slice(0, 12) } : { ok: false };
  }
  if (sanitized.startsWith('0')) return { ok: true, value: sanitized.slice(0, 10) };
  return { ok: false };
}
