import { describe, expect, test } from 'bun:test';
import { cleanStyle } from './sanitize-html';

describe('cleanStyle (#50)', () => {
  test('keeps alignment, colour and weight from a rich-text editor', () => {
    expect(cleanStyle('text-align: center; color: #333; FONT-WEIGHT: bold'))
      .toBe('text-align: center; color: #333; font-weight: bold');
  });

  test('drops properties that could cover the page', () => {
    expect(cleanStyle('position: fixed; inset: 0; z-index: 9999; text-align: right'))
      .toBe('text-align: right');
  });

  test('drops values that load something', () => {
    expect(cleanStyle('background-color: url(https://example.com/x.png)')).toBe('');
    expect(cleanStyle('color: expression(alert(1))')).toBe('');
  });
});
