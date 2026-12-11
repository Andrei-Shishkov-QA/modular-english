import { describe, expect, it } from 'vitest';
import type { Card } from '../content-schema.ts';
import { checkCards } from './cards-validate.ts';

// Проверка базы карточек (ADR-0023).

const who = ['i', 'you', 'he', 'she', 'we', 'they'] as const;
/** 40 правильных карточек: 14 простых, по 8 «не» и вопросов, 10 «вчера». */
function good(): Card[] {
  return Array.from({ length: 40 }, (_, i) => {
    const forms = i < 14 ? [] : i < 22 ? ['neg'] : i < 30 ? ['q'] : ['past'];
    const q = forms.includes('q') ? '?' : '.';
    return {
      id: `be-adj.${String(i + 1).padStart(2, '0')}`,
      en: `Phrase number ${i + 1}${q}`,
      ru: `Фраза номер ${i + 1}${q}`,
      tags: [who[i % who.length] as Card['tags'][number], ...(forms as Card['tags'])],
    };
  });
}
const known = new Set(['cx.be-adj']);

describe('база карточек', () => {
  it('правильная база — без ошибок', () => {
    expect(checkCards('cx.be-adj', good(), known)).toEqual([]);
  });

  it('ловит: не 40, повторы, вопрос без «?», два лица, чужой id, нет конструкции', () => {
    const cards = good().slice(0, 39);
    cards[1] = { ...(cards[1] as Card), en: 'Phrase number 1.' };
    cards[2] = { ...(cards[2] as Card), tags: ['i', 'he'] };
    cards[3] = { ...(cards[3] as Card), id: 'can.04' };
    cards[20] = { ...(cards[20] as Card), tags: ['i', 'q'] };
    const text = checkCards('cx.nope', cards, known).join('\n');
    expect(text).toContain('такой конструкции нет');
    expect(text).toContain('карточек 39, нужно ровно 40');
    expect(text).toContain('be-adj.02: английская фраза повторяет be-adj.01');
    expect(text).toContain('be-adj.03: нужно ровно одно лицо');
    expect(text).toContain('can.04: id должен начинаться с «nope.»');
    expect(text).toContain('вопрос ⇔ «?»');
  });

  it('мало форм и лиц — ошибка', () => {
    const flat = good().map((c) => ({
      ...c,
      tags: ['i'] as Card['tags'],
      en: c.en.replace('?', '.'),
      ru: c.ru.replace('?', '.'),
    }));
    const text = checkCards('cx.be-adj', flat, known).join('\n');
    expect(text).toContain('форма «neg»: 0 карточек');
    expect(text).toContain('лиц 1, нужно не меньше 5');
  });

  it('формы берутся из конструкции: у will нет «вчера»', () => {
    const noPast = good().map((c) => ({
      ...c,
      tags: c.tags.filter((t) => t !== 'past'),
    }));
    const forms = new Set(['neg', 'q'] as const);
    expect(checkCards('cx.be-adj', noPast, known, forms)).toEqual([]);
    const text = checkCards('cx.be-adj', good(), known, forms).join('\n');
    expect(text).toContain('be-adj.31: формы «past» у конструкции нет');
  });
});
