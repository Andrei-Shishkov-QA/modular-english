import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Pos } from '@core/lexicon/pos';
import type { ItemRecord } from '@core/storage/records';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { describeReport, importFromFile, type ImportOutcome } from '../words-flow';
import { WordRow } from './WordRow';
import home from './Home.module.css';
import styles from './Words.module.css';

type Filter = 'unknown' | 'suggested' | 'all';

const FILTERS: [Filter, string][] = [
  ['unknown', 'Проверить'],
  ['suggested', 'Предложено'],
  ['all', 'Все'],
];

/** Экран «Мои слова» (#/words): импорт из Duocards, отчёт, подтверждение части речи (C-57). */
export function Words({ app }: { app: App }) {
  const items = useSignal<ItemRecord[] | null>(null);
  const filter = useSignal<Filter>('unknown');
  const busy = useSignal(false);
  const outcome = useSignal<ImportOutcome | null>(null);
  const lex = app.core.forUser(app.user.value.id).lexicon;
  const version = app.dataVersion.value;

  useEffect(() => {
    void lex.list().then((list) => (items.value = list));
  }, [app.user.value.id, version]);

  async function act(fn: () => Promise<unknown>) {
    busy.value = true;
    try {
      await fn();
      app.dataVersion.value++;
    } finally {
      busy.value = false;
    }
  }

  const doImport = () =>
    act(async () => {
      const r = await importFromFile(app);
      if (r.kind !== 'none') outcome.value = r;
      if (r.kind === 'done' && r.report.needsReview === 0) filter.value = 'suggested';
    });

  const all = items.value ?? [];
  const count = (f: Filter) =>
    f === 'all' ? all.length : all.filter((i) => i.posStatus === f).length;
  const shown = filter.value === 'all' ? all : all.filter((i) => i.posStatus === filter.value);
  const o = outcome.value;

  return (
    <Page title="Мои слова">
      <p class={home['note']}>
        Слова из Duocards попадают в слоты конструкций. Часть речи приложение предлагает само —
        подтвердите или поправьте одним нажатием.
      </p>
      <div class={home['buttons']}>
        <button type="button" disabled={busy.value} onClick={doImport}>
          Импорт из Duocards (CSV)
        </button>
        {count('suggested') > 0 && (
          <button type="button" disabled={busy.value} onClick={() => act(lex.confirmSuggested)}>
            Подтвердить все предложенные ({count('suggested')})
          </button>
        )}
      </div>

      {o?.kind === 'error' && (
        <p role="status" class={home['warn']} data-testid="import-report">
          {o.message}
        </p>
      )}
      {o?.kind === 'done' && (
        <div class={home['card']} role="status" data-testid="import-report">
          <p>
            «{o.fileName}». {describeReport(o.report)}
          </p>
          {o.report.errors.length > 0 && (
            <ul>
              {o.report.errors.slice(0, 10).map((e) => (
                <li key={e.record}>
                  запись {e.record}: {e.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div class={styles['tabs']} role="tablist">
        {FILTERS.map(([f, label]) => (
          <button
            type="button"
            role="tab"
            key={f}
            aria-selected={filter.value === f}
            class={filter.value === f ? styles['picked'] : ''}
            onClick={() => (filter.value = f)}
          >
            {label} ({count(f)})
          </button>
        ))}
      </div>

      {items.value === null ? (
        <p>Загрузка…</p>
      ) : shown.length === 0 ? (
        <p class={home['note']} data-testid="words-empty">
          {all.length === 0 ? 'Слов пока нет — импортируйте CSV из Duocards.' : 'Здесь пусто.'}
        </p>
      ) : (
        <ul class={styles['list']}>
          {shown.map((item) => (
            <WordRow
              key={item.id}
              item={item}
              busy={busy.value}
              onPick={(pos: Pos) => act(() => lex.setPos(item.id, pos))}
            />
          ))}
        </ul>
      )}
      <p>
        <a href="#/">← На главный экран</a>
      </p>
    </Page>
  );
}
