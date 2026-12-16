import { describe, expect, test } from 'bun:test';
import { cleanStyle } from './sanitize-html';

describe('cleanStyle (#50)', () => {
  test('keeps alignment and weight from a rich-text editor, not colours or sizes', () => {
    expect(cleanStyle('text-align: center; color: rgb(0, 0, 0); FONT-WEIGHT: bold; font-size: 50vw'))
      .toBe('text-align: center; font-weight: bold');
  });

  test('drops properties that could cover the page', () => {
    expect(cleanStyle('position: fixed; inset: 0; z-index: 9999; text-align: right'))
      .toBe('text-align: right');
  });

  test('drops values that load something', () => {
    expect(cleanStyle('text-decoration: url(https://example.com/x.png)')).toBe('');
    expect(cleanStyle('font-style: expression(alert(1))')).toBe('');
  });
});
