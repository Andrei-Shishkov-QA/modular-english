import { describe, expect, it } from 'vitest';
import { statusOf } from './status.ts';

const at = (stage: 1 | 2 | 3 | 4 | 5, refresh = false) => ({
  stage,
  refresh: refresh ? { resume: 5 as const, answered: 0, known: 0 } : null,
});

describe('статус конструкции по уровню «Учу» (ADR-0025)', () => {
  it('свой уровень — учить; выучена — поддерживать', () => {
    expect(statusOf('A1', at(2), 'A1')).toBe('now');
    expect(statusOf('A1', at(5), 'A1')).toBe('keep');
  });
  it('ниже уровня и не выучена — долг (в том числе после отката); выше — позже', () => {
    expect(statusOf('A1', at(3), 'B1')).toBe('debt');
    expect(statusOf('A1', at(5, true), 'B1')).toBe('debt');
    expect(statusOf('B2', at(1), 'A1')).toBe('later');
    expect(statusOf('B2', at(5), 'A1')).toBe('later');
  });
});
