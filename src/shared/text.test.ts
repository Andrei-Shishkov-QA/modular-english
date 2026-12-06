import { describe, expect, it } from 'vitest';
import { squashSpaces } from './text';

describe('squashSpaces', () => {
  it('схлопывает пробелы, табы и переносы', () => {
    expect(squashSpaces('  I \t want\n to  go ')).toBe('I want to go');
  });
});
