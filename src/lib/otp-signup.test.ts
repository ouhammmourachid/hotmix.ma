import { describe, expect, test } from 'bun:test';
import { baseUsername, classifyCreateUserError, usernameWithSuffix } from './otp-signup';

const pbError = (status: number, data: Record<string, { code: string }> = {}) => ({
  status,
  response: { code: status, message: 'error', data },
});

describe('usernames (#15)', () => {
  test('two emails with the same local part get different usernames on retry', () => {
    const first = baseUsername('rachid@gmail.com');
    const second = usernameWithSuffix('rachid@yahoo.com');
    expect(first).toBe('rachid');
    expect(second).toMatch(/^rachid_[a-z0-9]{6}$/);
    expect(second).not.toBe(first);
  });

  test('characters the username pattern refuses are replaced', () => {
    expect(baseUsername('Sara+Shop@gmail.com')).toBe('sara_shop');
    expect(baseUsername('.dot.start@x.ma')).toBe('dot.start');
  });

  test('short local parts are padded to a valid length', () => {
    expect(baseUsername('a@x.ma')).toBe('user_a');
    expect(baseUsername('@x.ma')).toBe('user');
  });
});

describe('classifyCreateUserError (#15)', () => {
  test('an existing email means the account is there', () => {
    expect(classifyCreateUserError(pbError(400, { email: { code: 'validation_not_unique' } }))).toBe('exists');
    expect(classifyCreateUserError(pbError(400, {
      email: { code: 'validation_not_unique' },
      username: { code: 'validation_not_unique' },
    }))).toBe('exists');
  });

  test('a taken username is retried, not treated as an existing account', () => {
    expect(classifyCreateUserError(pbError(400, { username: { code: 'validation_not_unique' } }))).toBe('username_taken');
  });

  test('rate limits, network and server errors stop the sign-in', () => {
    expect(classifyCreateUserError(pbError(429))).toBe('rate_limited');
    expect(classifyCreateUserError(pbError(0))).toBe('network');
    expect(classifyCreateUserError(pbError(500))).toBe('server_error');
  });

  test('a locked create rule leaves account creation to the server', () => {
    expect(classifyCreateUserError(pbError(403))).toBe('server_managed');
  });
});
