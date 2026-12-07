import type { Construction } from '../content-schema.ts';
import { liveVariants } from '../engine/pack.ts';
import s from './lesson.module.css';

/**
 * Источники примеров (v0.1.1): лицензия Tatoeba (CC BY 2.0 FR) требует указать авторов —
 * указываем здесь, одной страницей, а не под каждым примером.
 */
export function Sources(props: { constructions: readonly Construction[]; onBack: () => void }) {
  return (
    <section data-testid="sources">
      <p>
        <button type="button" class={s['link']} onClick={props.onBack}>
          ← Назад
        </button>
      </p>
      <h2>Источники примеров</h2>
      <p class={s['meta']}>
        Примеры предложений и переводы — проект Tatoeba (tatoeba.org), лицензия CC BY 2.0 FR.
        Авторы: английское предложение / перевод.
      </p>
      {props.constructions.map((c) => (
        <div key={c.id}>
          <h3>{c.title}</h3>
          <ul class={`${s['meta']} ${s['sources']}`}>
            {liveVariants(c).flatMap((v) =>
              v.examples.map((e) => (
                <li key={`${v.id}-${e.source.enId}`}>
                  {e.en} — №{e.source.enId} / №{e.source.ruId}, {e.source.author}
                </li>
              )),
            )}
          </ul>
        </div>
      ))}
    </section>
  );
}
