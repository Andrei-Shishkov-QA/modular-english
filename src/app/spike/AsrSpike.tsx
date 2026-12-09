import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Asr, AsrResult } from '@ports/asr';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import { limitForSensitivity, meterPos } from '@shared/onset';
import { Page } from '@ui/Page';
import { bestGrade, type Grade } from './match';
import styles from './spike.module.css';

export { sameWords, words } from './match';

/** В настройках устройства (в бэкап не попадают). */
export const GOOGLE_KEY = 'asr.googleKey';
export const SENS_KEY = 'mic.sensitivity';

const PHRASES = [
  'We are not ready.',
  'She needs to call her mom.',
  'Does he need a new plan?',
  'I would like a coffee.',
  'They were busy yesterday.',
  'Can you open the ticket?',
  'I want to check the logs.',
];

const MARK: Record<Grade, string> = { exact: '✓', close: '≈', wrong: '✗' };

interface Try {
  engine: string;
  expected: string;
  heard: string | null;
  grade: Grade;
  sec: number;
  timing?: AsrResult['timing'];
  error?: string;
}

const s1 = (ms?: number) => (ms === undefined ? '—' : (ms / 1000).toFixed(1));

export function timingText(t: Try): string {
  const base = `${t.sec.toFixed(1)} с всего`;
  const m = t.timing;
  return m
    ? `${base} (начал через ${s1(m.onsetMs)}, говорил ${s1(m.speechMs)}, распознал за ${s1(m.recognizeMs)})`
    : base;
}

/** Открыто ли как приложение с экрана «Домой» (а не во вкладке Safari). */
function standalone(): boolean {
  const w = globalThis as unknown as {
    matchMedia?: (q: string) => { matches: boolean };
    navigator?: { standalone?: boolean };
  };
  return !!(w.matchMedia?.('(display-mode: standalone)').matches || w.navigator?.standalone);
}

interface Store<T> {
  get(): Promise<T | undefined>;
  set(v: T): Promise<void>;
}

/**
 * Скрытая страница проверки распознавания (#/dev/asr, ADR-0019): движки сравниваются
 * на одних и тех же фразах — что понял, совпало ли, сколько времени ушло.
 */
export function AsrSpike(props: {
  engines: Asr[];
  keyStore: Store<string>;
  sensStore: Store<number>;
  random: Random;
  clock: Clock;
}) {
  const { engines, keyStore, sensStore, random, clock } = props;
  const engineIx = useSignal(0);
  const key = useSignal('');
  const saved = useSignal(false);
  const sens = useSignal(6);
  const level = useSignal(0);
  const loading = useSignal<string | null>(null);
  const phrase = useSignal('');
  const busy = useSignal(false);
  const tries = useSignal<Try[]>([]);
  const asr = engines[engineIx.value];
  const limit = limitForSensitivity(sens.value);

  useEffect(() => {
    void keyStore.get().then((k) => {
      key.value = k ?? '';
      saved.value = !!k;
    });
    void sensStore.get().then((v) => v && (sens.value = v));
  }, []);

  useEffect(() => {
    if (!busy.value || !asr?.level) return;
    const id = setInterval(() => (level.value = asr.level?.() ?? 0), 80);
    return () => clearInterval(id);
  }, [busy.value, asr]);

  async function pick(i: number) {
    engineIx.value = i;
    const e = engines[i];
    if (!e?.prepare) return;
    loading.value = 'Загрузка модели: 0%';
    try {
      await e.prepare((p) => (loading.value = `Загрузка модели: ${Math.round(p * 100)}%`));
      loading.value = null;
    } catch (err) {
      loading.value = `Не загрузилась: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  async function go() {
    if (!asr || busy.value) return;
    const expected = random.pick(PHRASES);
    phrase.value = expected;
    busy.value = true;
    const started = clock.monotonic();
    let t: Try;
    try {
      const r = await asr.listen({ lang: 'en-US', hint: expected, limit });
      const g = r ? bestGrade(r.alternatives, expected) : 'wrong';
      t = {
        engine: asr.engine,
        expected,
        heard: r?.text ?? null,
        grade: g,
        sec: 0,
        timing: r?.timing,
      };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      t = { engine: asr.engine, expected, heard: null, grade: 'wrong', sec: 0, error };
    }
    t.sec = (clock.monotonic() - started) / 1000;
    tries.value = [t, ...tries.value];
    busy.value = false;
    level.value = 0;
  }

  const count = (g: Grade) => tries.value.filter((t) => t.grade === g).length;
  return (
    <Page title="Проверка распознавания">
      <p>
        <a href="#/">← На главную</a>
      </p>
      <p data-testid="asr-mode">
        Открыто: {standalone() ? 'приложение с экрана «Домой»' : 'вкладка браузера'}
      </p>
      <p>
        {engines.map((e, i) => (
          <button
            key={e.engine}
            type="button"
            class={i === engineIx.value ? styles['primary'] : undefined}
            data-testid={`asr-engine-${i}`}
            onClick={() => void pick(i)}
          >
            {e.engine}
          </button>
        ))}
      </p>
      {loading.value && <p data-testid="asr-loading">{loading.value}</p>}
      {asr?.engine.startsWith('Google') && (
        <label class={styles['sens']}>
          Ключ Google (хранится только на этом телефоне){saved.value ? ' — сохранён' : ''}
          <input
            type="password"
            autocomplete="off"
            data-testid="asr-key"
            value={key.value}
            onInput={(e) => {
              key.value = (e.target as HTMLInputElement).value;
              saved.value = false;
            }}
          />
          <button
            type="button"
            data-testid="asr-key-save"
            onClick={() =>
              void keyStore.set(key.value.trim()).then(() => (saved.value = !!key.value.trim()))
            }
          >
            Сохранить ключ
          </button>
        </label>
      )}
      <label class={styles['sens']}>
        Чувствительность: {sens.value} из 10
        <input
          type="range"
          min={1}
          max={10}
          step={1}
          value={sens.value}
          data-testid="asr-sens"
          onInput={(e) => {
            sens.value = Number((e.target as HTMLInputElement).value);
            void sensStore.set(sens.value);
          }}
        />
      </label>
      <div
        class={`${styles['meter']} ${level.value >= limit ? styles['heard'] : ''}`}
        aria-label="Громкость"
      >
        <div style={{ width: `${meterPos(level.value) * 100}%` }} />
        <span class={styles['mark']} style={{ left: `${meterPos(limit) * 100}%` }} />
      </div>
      <button
        type="button"
        class={styles['primary']}
        data-testid="asr-try"
        disabled={busy.value || !!loading.value?.startsWith('Загрузка')}
        onClick={go}
      >
        {busy.value ? 'Говорите…' : 'Новая фраза'}
      </button>
      <p class={styles['phrase']} data-testid="asr-phrase">
        {busy.value ? phrase.value : ''}
      </p>
      <p data-testid="asr-results">
        Попыток: {tries.value.length} · ✓ {count('exact')} · ≈ {count('close')} · ✗ {count('wrong')}
      </p>
      <ol>
        {tries.value.map((t, i) => (
          <li key={i}>
            {MARK[t.grade]} {t.expected} → {t.error ?? t.heard ?? 'не услышал'} · {timingText(t)} ·{' '}
            {t.engine}
          </li>
        ))}
      </ol>
    </Page>
  );
}
