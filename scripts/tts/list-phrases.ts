// Все английские фразы пакета конструкций — для озвучки заранее (ADR-0018).
// node scripts/tts/list-phrases.ts [--generator [--first]] > phrases.json
//   По умолчанию — то, что звучит в приложении (ADR-0025): карточки и примеры носителей.
//   --generator — ещё и все фразы генератора заданий (заморожен, ADR-0023), ~6 тыс.;
//   --first — у генератора только первые слова каждой разновидности (этап 1).
// Свои слова пользователя (DuoCards) сюда не попадают: их фразы читает голос телефона.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { modifierSets, assemble } from '../../src/modules/constructions/engine/assemble.ts';
import { iQuestionOk } from '../../src/modules/constructions/engine/generate.ts';
import { liveVariants, readPack } from '../../src/modules/constructions/engine/pack.ts';
import { wordsFor } from '../../src/modules/constructions/engine/words.ts';
import type { Filler } from '../../src/modules/constructions/engine/fillers.ts';
import { audioKey } from '../../src/shared/audio-key.ts';

const dir = 'content/constructions';
const first = process.argv.includes('--first');
const generator = process.argv.includes('--generator');

function* files(d: string): Generator<string> {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (e.name.endsWith('.json')) yield p;
  }
}

const { pack, errors } = readPack(
  [...files(dir)].map((f) => ({
    path: relative(dir, f).replace(/\\/g, '/'),
    data: JSON.parse(readFileSync(f, 'utf8')),
  })),
);
if (errors.length) throw new Error(errors.join('\n'));

const out = new Map<string, string>();
const add = (en: string) => out.set(audioKey(en), en);

// Карточки (ADR-0023) — первыми: они звучат в занятиях с первой минуты. Всегда, и с --first.
for (const c of pack.constructions) for (const card of pack.cards.get(c.id) ?? []) add(card.en);

for (const c of pack.constructions)
  for (const v of liveVariants(c)) for (const e of v.examples) add(e.en);

for (const c of generator ? pack.constructions : []) {
  for (const v of liveVariants(c)) {
    const { pools } = wordsFor({
      variant: v,
      stage: first ? 1 : 3,
      subjects: pack.subjects,
      collocations: pack.collocations,
      userWords: [],
      attempts: [],
    });
    for (const mods of modifierSets(v.modifiers)) {
      const noI = mods.includes('q') && !iQuestionOk(v);
      let combos: Record<string, Filler>[] = [{}];
      for (const [slot, spec] of Object.entries(v.slots)) {
        const options: readonly Filler[] =
          spec.type === 'subject'
            ? pools.subjects
                .filter((s) => !spec.only || spec.only.includes(s.id))
                .filter((s) => !(noI && s.id === 'i'))
                .map((subject) => ({ kind: 'subject', subject }))
            : spec.type === 'noun_phrase'
              ? pools.nouns
              : pools.verbs;
        combos = combos.flatMap((c0) => options.map((o) => ({ ...c0, [slot]: o })));
      }
      for (const f of combos) add(assemble(v, f, mods, pack.grammar).en);
    }
  }
}

const list = [...out].map(([key, en]) => ({ key, en }));
const chars = list.reduce((n, p) => n + p.en.length, 0);
console.error(`фраз: ${list.length}, символов: ${chars}`);
console.log(JSON.stringify(list, null, 0));
