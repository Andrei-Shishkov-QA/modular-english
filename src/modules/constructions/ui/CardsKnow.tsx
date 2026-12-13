import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import { knowTestCards, knowTestPassed } from '../engine/cards-know.ts';
import type { CardItem } from '../engine/cards-lesson.ts';
import { CARDS } from '../engine/thresholds.ts';
import { packOf, recordCard } from '../runtime.ts';
import ls from './lesson.module.css';
import { speaker } from './speak.ts';
import { FlashCard } from './FlashCard.tsx';

/** «Я это знаю» на карточках (ADR-0023): 10 карточек по-английски → сразу этап 4. */
export function CardsKnow(props: {
  ctx: ModuleContext;
  construction: Construction;
  onExit: () => void;
}) {
  const { ctx } = props;
  const [items, setItems] = useState<CardItem[] | null>(null);
  const [answers, setAnswers] = useState<Attempt[]>([]);
  const [shown, setShown] = useState(0);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const say = useMemo(() => speaker(ctx, () => {}), [ctx]);

  useEffect(() => {
    void (async () => {
      await ctx.core.sessions.start({ mode: 'normal' });
      const cards = packOf(ctx).data.cards.get(props.construction.id) ?? [];
      setItems(knowTestCards(props.construction, cards, ctx.core.sessions.random('cards-know')));
    })();
  }, []);

  const current = items?.[shown];
  const finished = items !== null && !current;
  useEffect(() => {
    if (finished) void saving.current.then(() => ctx.core.sessions.finish());
  }, [finished]);

  if (!items) return <p>Готовлю проверку…</p>;
  if (finished) {
    const passed = knowTestPassed(answers);
    const known = answers.filter((a) => a.result === 'correct').length;
    return (
      <section class={ls['card']} data-testid="know-result">
        <h2>{passed ? '✓ Засчитано' : 'Пока не засчитано'}</h2>
        <p>
          «Знаю»: {known} из {answers.length}.{' '}
          {passed
            ? 'Конструкция сразу на этапе 4 — карточки вперемешку.'
            : `Нужно не меньше ${Math.ceil(CARDS.KNOW_TEST * CARDS.PASS_SHARE)} «знаю» из ${CARDS.KNOW_TEST} и отвечать быстро. Конструкция пойдёт по этапам обычным порядком.`}
        </p>
        <button type="button" class={ls['primary']} data-testid="know-back" onClick={props.onExit}>
          К карточке
        </button>
      </section>
    );
  }
  return (
    <div data-testid="know-test">
      <p class={ls['meta']}>
        «Я это знаю»: {props.construction.name ?? props.construction.title} · карточка {shown + 1}{' '}
        из {items.length}
      </p>
      <FlashCard
        key={shown}
        item={current as CardItem}
        say={say}
        clock={ctx.services.clock}
        onAnswer={(o) => {
          saving.current = recordCard(ctx, current as CardItem, o).then(
            (a) => setAnswers((xs) => [...xs, a]),
            (e: unknown) => ctx.log.error('карточка не записана в журнал', e),
          );
        }}
        onGone={() => void saving.current.then(() => setShown((n) => n + 1))}
      />
    </div>
  );
}
