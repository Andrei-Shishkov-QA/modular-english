import { describe, expect, it } from 'vitest';
import { formsOf } from './forms.ts';
import { COLLOCATIONS, GRAMMAR, SUBJECTS, V } from './test-kit.ts';

const pack = { subjects: SUBJECTS, collocations: COLLOCATIONS };

describe('«Как строится» в карточке', () => {
  it('be + прилагательное: am / is / are, was, not, вопрос', () => {
    const rows = formsOf(V.beReady, pack, GRAMMAR);
    expect(rows.map((r) => [r.label, r.en])).toEqual([
      ['я', 'I am ready.'],
      ['он, она', 'He is ready.'],
      ['мы, вы, они', 'They are ready.'],
      ['вчера', 'She was ready.'],
      ['не', 'I am not ready.'],
      ['вопрос', 'Are you ready?'],
    ]);
  });

  it('с глаголом: одна и та же «начинка» во всех формах', () => {
    const rows = formsOf(V.wantTo, pack, GRAMMAR);
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows[1]?.en).toMatch(/^He wants to /);
    expect(rows.find((r) => r.label === 'вопрос')?.en).toMatch(/^Do you want to .+\?$/);
  });
});
