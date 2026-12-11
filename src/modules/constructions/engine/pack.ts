import {
  FILE_SCHEMAS,
  FREQUENCIES,
  type Collocation,
  type Construction,
  type ModifierInfo,
  type Card,
  type CardsFile,
  type RuVerb,
  type Subject,
  type Variant,
} from '../content-schema.ts';
import type { UnderstandFile } from '../understand-schema.ts';
import type { Grammar } from './assemble.ts';
import { irregularTable } from './morphology.ts';

/**
 * Пакет конструкций в памяти: файлы → разобранные справочники (ADR-0006, ADR-0013).
 * Ту же функцию использует validate-content, поэтому приложение и CI читают пакет одинаково.
 */

export type FileKind = keyof typeof FILE_SCHEMAS;

export interface ContentFile {
  path: string;
  data: unknown;
}

export interface ConstructionsPack {
  /** В порядке изучения (ADR-0014 §7): уровень → частота → приоритет. */
  constructions: Construction[];
  collocations: Collocation[];
  subjects: Subject[];
  grammar: Grammar;
  /** Карточки по конструкциям (ADR-0023): id конструкции → карточки. */
  cards: Map<string, Card[]>;
  /** «Понять» (ADR-0024): id конструкции → задания на понимание. */
  understand: Map<string, UnderstandFile>;
}

/** Что лежит в файле — по его пути внутри пакета. */
export function kindOf(path: string): FileKind | null {
  if (/^(a1|a2|b1|b2)\/[^/]+\.json$/.test(path)) return 'construction';
  if (path === 'lexicon/collocations.json') return 'collocations';
  if (path === 'grammar/subjects.json') return 'subjects';
  if (path === 'grammar/modifiers.json') return 'modifiers';
  if (path === 'grammar/irregular-verbs.json') return 'irregular-verbs';
  if (path === 'grammar/ru-verbs.json') return 'ru-verbs';
  if (/^cards\/[^/]+\.json$/.test(path)) return 'cards';
  if (/^understand\/[^/]+\.json$/.test(path)) return 'understand';
  return null;
}

const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2'];

/** Порядок изучения: уровень → частота (ядро, часто, позже) → приоритет → id. */
export function studyOrder(a: Construction, b: Construction): number {
  return (
    CEFR_ORDER.indexOf(a.cefr) - CEFR_ORDER.indexOf(b.cefr) ||
    FREQUENCIES.indexOf(a.frequency) - FREQUENCIES.indexOf(b.frequency) ||
    a.priority - b.priority ||
    a.id.localeCompare(b.id)
  );
}

export function readPack(files: readonly ContentFile[]): {
  pack: ConstructionsPack;
  errors: string[];
} {
  const errors: string[] = [];
  const constructions: Construction[] = [];
  let collocations: Collocation[] = [];
  let subjects: Subject[] = [];
  let modifiers: ModifierInfo[] = [];
  let irregular: Grammar['irregular'] = new Map();
  let ruVerbs: NonNullable<Grammar['ruVerbs']> = new Map();
  const cards = new Map<string, Card[]>();
  const understand = new Map<string, UnderstandFile>();

  for (const f of files) {
    const kind = kindOf(f.path);
    if (!kind) continue;
    const r = FILE_SCHEMAS[kind].safeParse(f.data);
    if (!r.success) {
      for (const issue of r.error.issues.slice(0, 5)) {
        errors.push(`${f.path}: ${issue.path.join('.') || '(корень)'} — ${issue.message}`);
      }
      continue;
    }
    if (kind === 'construction') constructions.push(r.data as Construction);
    if (kind === 'collocations') collocations = r.data as Collocation[];
    if (kind === 'subjects') subjects = r.data as Subject[];
    if (kind === 'modifiers') modifiers = r.data as ModifierInfo[];
    if (kind === 'irregular-verbs') irregular = irregularTable(r.data as never);
    if (kind === 'cards') {
      const file = r.data as CardsFile;
      cards.set(file.construction, file.cards);
    }
    if (kind === 'understand') {
      const file = r.data as UnderstandFile;
      understand.set(file.construction, file);
    }
    if (kind === 'ru-verbs') ruVerbs = new Map((r.data as RuVerb[]).map((v) => [v.inf, v]));
  }
  constructions.sort(studyOrder);
  return {
    pack: {
      constructions,
      collocations,
      subjects,
      grammar: { irregular, modifiers, ruVerbs },
      cards,
      understand,
    },
    errors,
  };
}

/** Живые (не удалённые) разновидности конструкции. */
export const liveVariants = (c: Construction): Variant[] => c.variants.filter((v) => !v.retired);

/** Ссылка на разновидность в журнале и знании (ADR-0003): с префиксом модуля. */
export const variantRef = (variantId: string) => `constructions:${variantId}`;
