import type { Sense } from './normalize';

/**
 * Предположение части речи без нейросети (C-57, ADR-0011). Главный довод — русский
 * перевод: он показывает, в каком значении слово выучено («struggle — борьба» → сущ.).
 * Если по-русски не понять — окончание английского слова. Предложение всегда подтверждает
 * пользователь; спорные случаи помечаются.
 */

export type Pos = 'noun' | 'verb' | 'adj' | 'adv' | 'other';

export interface PosGuess {
  pos: Pos;
  /** Доводы противоречат друг другу — стоит посмотреть внимательно. */
  doubtful: boolean;
}

// -ти только после согласной основы глаголов: идти, нести, везти, расти (но не «почти»).
const RU_VERB = /(ть|ться|[сзйд]ти|[сзйд]тись|чь|чься)$/;
const RU_NOT_VERB = /ость$/; // необходимость, плотность — существительные
const RU_NOUN = /(ние|тие|ствие|ство|ость|ция|сия|изм|тель|ник|щик|чик|ота|ие)$/;
const RU_ADJ = /(ый|ий|ой|ая|яя|ое|ее|ые|ие|ым|им|ыми|ийся|ыйся)$/;

/** Частые английские слова, которые бывают и существительным, и глаголом (C-57: уточнять). */
const NOUN_VERB = new Set(
  (
    'answer attempt approach bias break call care change charge check concern contact control ' +
    'cost cover cut damage deal demand design doubt dream drink effect encounter end estimate ' +
    'experience fall favour fear fight fix focus force guess handle harm harvest help hope ' +
    'impact increase issue judge kiss laugh lead leave level link list look love mark matter ' +
    'mind name need offer order pay plan play point practice present process promise question ' +
    'reach record release report request rest result return review risk rule run score search ' +
    'share shop show sign sleep smile sound start step stop store struggle study support ' +
    'survey talk taste test trade travel trust try turn use visit wait walk watch wish witness work'
  ).split(' '),
);

/** Наречия без -ly (их окончание не выдаёт). */
const ADVERBS = new Set(
  (
    'perhaps therefore however maybe also already still yet soon often never always almost ' +
    'quite rather instead indeed otherwise moreover nevertheless anyway somehow'
  ).split(' '),
);

/** Часть речи русского значения по главному слову (для фразы — по первому глаголу или последнему слову). */
export function ruPos(ru: string): Pos | null {
  const words = ru
    .toLowerCase()
    .replace(/[^а-яё\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  if (words.some((w) => RU_VERB.test(w) && !RU_NOT_VERB.test(w) && w.length > 3)) return 'verb';
  const head = words[words.length - 1] as string;
  if (words.length > 3) return null;
  if (RU_NOUN.test(head)) return 'noun';
  if (RU_ADJ.test(head)) return 'adj';
  return null;
}

function enPos(en: string): Pos | null {
  const t = en.toLowerCase().trim();
  if (t.startsWith('to ')) return 'verb';
  if (t.includes(' ')) return null;
  if (ADVERBS.has(t)) return 'adv';
  if (/ly$/.test(t) && t.length > 4) return 'adv';
  if (/(tion|sion|ment|ness|ity|ance|ence|ship|hood|ism|er|or|ist)$/.test(t)) return 'noun';
  if (/(ous|ful|able|ible|ive|less|ic|ical|ent|ant|al|ary)$/.test(t)) return 'adj';
  if (/(ate|ize|ise|ify|en)$/.test(t)) return 'verb';
  return null;
}

export function suggestPos(en: string, senses: readonly Sense[], sentence: boolean): PosGuess {
  if (sentence) return { pos: 'other', doubtful: false };
  const fromRu = senses.map((s) => ruPos(s.ru));
  const known = fromRu.filter((p): p is Pos => p !== null);
  const fromEn = enPos(en);
  const firstRu = known[0];
  const sensesDisagree = new Set(known).size > 1;

  let pos: Pos;
  if (firstRu) pos = firstRu;
  else if (fromEn) pos = fromEn;
  else pos = en.includes(' ') ? 'other' : 'noun';

  const enDisagrees = fromEn !== null && fromEn !== pos;
  const homograph = NOUN_VERB.has(enKeyLite(en)) && (pos === 'noun' || pos === 'verb');
  return { pos, doubtful: sensesDisagree || enDisagrees || homograph };
}

/** В какие слоты подходит элемент (ADR-0006): существительное — в noun_phrase, глагол — в verb_phrase. */
export function slotTagsFor(pos: Pos): string[] {
  if (pos === 'noun') return ['noun_phrase'];
  if (pos === 'verb') return ['verb_phrase'];
  return [];
}

const enKeyLite = (en: string) => en.toLowerCase().trim().replace(/^to /, '');
