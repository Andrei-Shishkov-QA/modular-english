import type { CardStage, Direction } from '../engine/cards-progress.ts';

/** Этапы карточек простыми словами (ADR-0023): плашка ⓘ, карточка конструкции, «Новый этап». */
export interface CardStageText {
  n: number;
  /** Коротко, для плашки: «на слух». */
  short: string;
  name: string;
  what: string;
}

export const CARD_STAGES: readonly CardStageText[] = [
  {
    n: 1,
    short: 'на слух',
    name: 'На слух',
    what: 'Звучит английская фраза, текста нет. Скажи вслух, что понял, — потом проверь.',
  },
  {
    n: 2,
    short: 'по-русски',
    name: 'По-русски',
    what: 'Видишь английскую фразу. Скажи перевод вслух — потом проверь.',
  },
  {
    n: 3,
    short: 'по-английски',
    name: 'По-английски',
    what: 'Видишь русскую фразу. Скажи её по-английски — потом проверь.',
  },
  {
    n: 4,
    short: 'вперемешку',
    name: 'Вперемешку',
    what: 'Все три направления вперемешку. Отвечай быстро — начинай говорить сразу.',
  },
  {
    n: 5,
    short: 'выучена',
    name: 'Выучена',
    what: 'Карточки приходят на повтор раз в несколько дней, чтобы не забылись.',
  },
];

export const cardStageText = (stage: CardStage) => CARD_STAGES[stage - 1] as CardStageText;

/** Что делать с карточкой в этом направлении. */
export const ASK: Record<Direction, { ask: string; say: string; show: string }> = {
  listen: {
    ask: 'Что сказали?',
    say: 'Скажи вслух, что понял, — потом проверь',
    show: 'Показать фразу',
  },
  'en-ru': {
    ask: 'Скажи по-русски',
    say: 'Скажи перевод вслух — потом проверь',
    show: 'Показать перевод',
  },
  'ru-en': {
    ask: 'Скажи по-английски',
    say: 'Скажи по-английски вслух — потом проверь',
    show: 'Показать ответ',
  },
};
