import type { Construction, Variant } from '../content-schema.ts';
import s from './lesson.module.css';
import type { Say } from './speak.ts';

/**
 * Знакомство (этап 0, ADR-0014): объяснение в 1–2 фразы и 6–8 примеров носителей с озвучкой.
 * Авторы примеров — на странице «Источники примеров» (лицензия CC BY), не под каждым примером.
 */
export function Intro(props: {
  construction: Construction;
  variant: Variant;
  say: Say;
  onNext: () => void;
}) {
  const { construction: c, variant: v } = props;
  return (
    <section class={s['card']} data-testid="intro">
      <p class={s['meta']}>Новая конструкция</p>
      <h2>{c.title}</h2>
      <p>
        <b>{c.meaning}</b>
      </p>
      <p>{c.explanation}</p>
      <ul class={s['examples']}>
        {v.examples.map((e) => (
          <li key={e.source.enId}>
            <button
              type="button"
              class={s['btn']}
              aria-label="Послушать"
              onClick={() => props.say(e.en)}
            >
              ▶
            </button>{' '}
            {e.en}
            <br />
            <span class={s['meta']}>{e.ru}</span>
          </li>
        ))}
      </ul>
      <button type="button" class={`${s['primary']} ${s['big']}`} onClick={props.onNext}>
        Попробовать
      </button>
    </section>
  );
}
