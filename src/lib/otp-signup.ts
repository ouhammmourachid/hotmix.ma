// Helpers for the email + one-time code sign-in. PocketBase only sends a code to an
// existing account, so the store creates the account first when the email is new.

// Usernames are optional for sign-in (customers sign in by email), but the users
// collection may still require a unique one. Two customers can share an email prefix
// (rachid@gmail.com and rachid@yahoo.com), so a taken name gets a random suffix.
const USERNAME_BASE_MAX = 30;

export function baseUsername(email: string): string {
  const local = (email.split('@')[0] ?? '').toLowerCase();
  // Keep to the characters PocketBase's default username pattern accepts: ^[\w][\w.\-]*$
  let base = local.replace(/[^a-z0-9_.-]/g, '_').replace(/^[^a-z0-9_]+/, '');
  base = base.slice(0, USERNAME_BASE_MAX);
  if (base.length < 3) base = `user_${base}`.replace(/_$/, '');
  return base;
}

export function randomSuffix(length = 6): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  let suffix = '';
  for (let i = 0; i < length; i++) suffix += alphabet[values[i] % alphabet.length];
  return suffix;
}

export function usernameWithSuffix(email: string): string {
  return `${baseUsername(email)}_${randomSuffix()}`;
}

type PocketBaseError = {
  status?: number;
  response?: { data?: Record<string, { code?: string }> };
  data?: { data?: Record<string, { code?: string }> };
};

function fieldErrors(err: unknown): Record<string, { code?: string }> {
  const e = err as PocketBaseError | undefined;
  return e?.response?.data ?? e?.data?.data ?? {};
}

export function errorStatus(err: unknown): number | undefined {
  return (err as PocketBaseError | undefined)?.status;
}

/**
 * What a failed `users.create` means for the sign-in:
 * - exists: an account with this email is already there, so just send the code
 * - username_taken: the username clashed (or was refused); retry with a random suffix
 * - server_managed: creating accounts from the browser is turned off (403); the server
 *   is expected to create the account when the code is requested
 * - rate_limited: too many sign-ups from this network; carry on to the code request, where
 *   the server creates the account (pocketbase/pb_hooks/hotmix_otp_guard.pb.js)
 * - network / server_error: stop and tell the customer
 * - unknown: some other validation problem; still request the code so an existing
 *   customer is never locked out by it
 */
export type CreateUserFailure =
  | 'exists'
  | 'username_taken'
  | 'server_managed'
  | 'rate_limited'
  | 'network'
  | 'server_error'
  | 'unknown';

export function classifyCreateUserError(err: unknown): CreateUserFailure {
  const status = errorStatus(err);
  if (status === 429) return 'rate_limited';
  if (status === 0) return 'network';
  if (status === 403) return 'server_managed';

  const fields = fieldErrors(err);
  if (fields.email?.code === 'validation_not_unique') return 'exists';
  if (fields.username) return 'username_taken';
  if (status === undefined || status >= 500) return 'server_error';
  return 'unknown';
}

// What went wrong, so the login form can show a translated message
export type OtpErrorKind = 'rate_limited' | 'network' | 'send_failed' | 'invalid_code';

export class OtpError extends Error {
  kind: OtpErrorKind;
  constructor(kind: OtpErrorKind, cause?: unknown) {
    super(kind);
    this.name = 'OtpError';
    this.kind = kind;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

export function otpErrorFromStatus(err: unknown, fallback: OtpErrorKind): OtpError {
  const status = errorStatus(err);
  if (status === 429) return new OtpError('rate_limited', err);
  if (status === 0) return new OtpError('network', err);
  return new OtpError(fallback, err);
}
