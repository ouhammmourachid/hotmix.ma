import { describe, expect, test } from 'bun:test';
import { defaultOption, missingOption } from './product-options';

const size = { id: 's', name: 'S' };
const color = { id: 'c', name: 'Black', code: '#000' };

describe('defaultOption (#25)', () => {
  test('pre-selects only a single option', () => {
    expect(defaultOption([size])).toBe(size);
    expect(defaultOption([size, { id: 'm', name: 'M' }])).toBeUndefined();
    expect(defaultOption([])).toBeUndefined();
    expect(defaultOption(undefined)).toBeUndefined();
  });
});

describe('missingOption (#25, #26)', () => {
  test('a product without sizes or colours can be added as is', () => {
    expect(missingOption({ sizes: [], colors: [] })).toBeNull();
    expect(missingOption({})).toBeNull();
  });

  test('asks for the colour first, then the size, matching the page order', () => {
    const product = { sizes: [size], colors: [color] };
    expect(missingOption(product)).toBe('color');
    expect(missingOption(product, undefined, color)).toBe('size');
    expect(missingOption(product, size)).toBe('color');
    expect(missingOption(product, size, color)).toBeNull();
  });

  test('a product with colours but no sizes only needs a colour', () => {
    expect(missingOption({ sizes: [], colors: [color] })).toBe('color');
    expect(missingOption({ sizes: [], colors: [color] }, undefined, color)).toBeNull();
  });
});
