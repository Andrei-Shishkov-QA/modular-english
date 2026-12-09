import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Asr, AsrResult } from '@ports/asr';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import { limitForSensitivity, meterPos } from '@shared/onset';
import { Page } from '@ui/Page';
import { ENGINE_KEY, GOOGLE_KEY, SENS_KEY, type AsrEngine } from '../recognition';
import styles from '../spike/spike.module.css';
import { bestGrade, type Grade } from './match';

/**
 * «Распознавание речи» (ADR-0020): движок, ключ Google, чувствительность — и проверка
 * на пробных фразах: что понял, совпало ли, сколько времени ушло.
 */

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
const NAMES: Record<AsrEngine, string> = {
  google: 'Google (точнее, нужен ключ и интернет)',
  apple: 'Apple (бесплатно, встроено в iPhone)',
  off: 'Выключено — проверяю себя сам',
};

interface Try {
  expected: string;
  heard: string | null;
  grade: Grade;
  sec: number;
  timing?: AsrResult['timing'] | undefined;
  error?: string;
}

const s1 = (ms?: number) => (ms === undefined ? '—' : (ms / 1000).toFixed(1));

export function timingText(t: Pick<Try, 'sec' | 'timing'>): string {
  const base = `${t.sec.toFixed(1)} с всего`;
  const m = t.timing;
  return m
    ? `${base} (начал через ${s1(m.onsetMs)}, говорил ${s1(m.speechMs)}, распознал за ${s1(m.recognizeMs)})`
    : base;
}

export interface DeviceSettings {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, v: T): Promise<void>;
}

export function RecognitionSettings(props: {
  engines: { google: Asr; apple?: Asr | undefined };
  settings: DeviceSettings;
  random: Random;
  clock: Clock;
}) {
  const { engines, settings, random, clock } = props;
  const engine = useSignal<AsrEngine>('google');
  const key = useSignal('');
  const saved = useSignal(false);
  const sens = useSignal(6);
  const level = useSignal(0);
  const phrase = useSignal('');
  const busy = useSignal(false);
  const tries = useSignal<Try[]>([]);
  const asr = engine.value === 'off' ? undefined : engines[engine.value];
  const limit = limitForSensitivity(sens.value);
  const choices: AsrEngine[] = engines.apple ? ['google', 'apple', 'off'] : ['google', 'off'];

  useEffect(() => {
    void settings.get<AsrEngine>(ENGINE_KEY).then((e) => e && (engine.value = e));
    void settings.get<string>(GOOGLE_KEY).then((k) => {
      key.value = k ?? '';
      saved.value = !!k;
    });
    void settings.get<number>(SENS_KEY).then((v) => v && (sens.value = v));
  }, []);

  useEffect(() => {
    if (!busy.value || !asr?.level) return;
    const id = setInterval(() => (level.value = asr.level?.() ?? 0), 80);
    return () => clearInterval(id);
  }, [busy.value, asr]);

  async function go() {
    if (!asr || busy.value) return;
    const expected = random.pick(PHRASES);
    phrase.value = expected;
    busy.value = true;
    const started = clock.monotonic();
    let t: Try;
    try {
      const r = await asr.listen({ lang: 'en-US', hints: [expected], limit });
      const g = r ? bestGrade(r.alternatives, expected) : 'wrong';
      t = { expected, heard: r?.text ?? null, grade: g, sec: 0, timing: r?.timing };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      t = { expected, heard: null, grade: 'wrong', sec: 0, error };
    }
    t.sec = (clock.monotonic() - started) / 1000;
    tries.value = [t, ...tries.value];
    busy.value = false;
    level.value = 0;
  }

  const count = (g: Grade) => tries.value.filter((t) => t.grade === g).length;
  return (
    <Page title="Распознавание речи">
      <p>
        <a href="#/">← На главную</a>
      </p>
      <fieldset class={styles['sens']} data-testid="asr-engines">
        <legend>Чем распознавать</legend>
        {choices.map((c) => (
          <label key={c}>
            <input
              type="radio"
              name="asr-engine"
              data-testid={`asr-engine-${c}`}
              checked={engine.value === c}
              onChange={() => {
                engine.value = c;
                void settings.set(ENGINE_KEY, c);
              }}
            />{' '}
            {NAMES[c]}
          </label>
        ))}
      </fieldset>
      {engine.value === 'google' && (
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
              void settings
                .set(GOOGLE_KEY, key.value.trim())
                .then(() => (saved.value = !!key.value.trim()))
            }
          >
            Сохранить ключ
          </button>
        </label>
      )}
      {asr && (
        <>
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
                void settings.set(SENS_KEY, sens.value);
              }}
            />
          </label>
          {engine.value === 'google' && (
            <div
              class={`${styles['meter']} ${level.value >= limit ? styles['heard'] : ''}`}
              aria-label="Громкость"
            >
              <div style={{ width: `${meterPos(level.value) * 100}%` }} />
              <span class={styles['mark']} style={{ left: `${meterPos(limit) * 100}%` }} />
            </div>
          )}
          <button
            type="button"
            class={styles['primary']}
            data-testid="asr-try"
            disabled={busy.value}
            onClick={go}
          >
            {busy.value ? 'Говорите…' : 'Проверить на фразе'}
          </button>
          <p class={styles['phrase']} data-testid="asr-phrase">
            {busy.value ? phrase.value : ''}
          </p>
          <p data-testid="asr-results">
            Попыток: {tries.value.length} · ✓ {count('exact')} · ≈ {count('close')} · ✗{' '}
            {count('wrong')}
          </p>
          <ol>
            {tries.value.map((t, i) => (
              <li key={i}>
                {MARK[t.grade]} {t.expected} → {t.error ?? t.heard ?? 'не услышал'} ·{' '}
                {timingText(t)}
              </li>
            ))}
          </ol>
        </>
      )}
    </Page>
  );
}
