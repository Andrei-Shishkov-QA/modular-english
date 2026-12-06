import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Speech, Voice } from '@ports/speech';
import { Page } from '@ui/Page';
import { copyText, onOnlineChange, readEnvironment, stopwatch } from './environment';
import { buildReport, pickSpikeVoices, summarize, type Attempt } from './report';
import styles from './spike.module.css';

const DEFAULT_PHRASE = "I haven't checked the logs yet. Do you want to go there tomorrow?";

/**
 * Скрытая страница спайка озвучки (#/spike/tts, C-28, C-77).
 * Ходит в озвучку только через порт Speech — так спайк заодно проверяет сам интерфейс.
 */
export function TtsSpike({ speech }: { speech: Speech | undefined }) {
  const env = useSignal(readEnvironment());
  const voices = useSignal<Voice[]>([]);
  const loading = useSignal(true);
  const selected = useSignal<string | undefined>(undefined);
  const phrase = useSignal(DEFAULT_PHRASE);
  const rate = useSignal(1);
  const busy = useSignal(false);
  const attempts = useSignal<Attempt[]>([]);
  const copied = useSignal<'' | 'ok' | 'fail'>('');

  useEffect(() => onOnlineChange(() => (env.value = readEnvironment())), []);

  async function reloadVoices() {
    if (!speech) return;
    loading.value = true;
    const all = await speech.voices('en');
    voices.value = all;
    const picked = pickSpikeVoices(all);
    if (!picked.some((v) => v.id === selected.value)) {
      selected.value = (picked.find((v) => v.isDefault) ?? picked[0])?.id;
    }
    loading.value = false;
  }

  useEffect(() => {
    void reloadVoices();
  }, []);

  async function say(voice: Voice) {
    if (!speech) return;
    const elapsed = stopwatch();
    const base = { voiceName: voice.name, rate: rate.value, online: readEnvironment().online };
    try {
      await speech.speak(phrase.value, { lang: voice.lang, voiceId: voice.id, rate: rate.value });
      attempts.value = [...attempts.value, { ...base, ok: true, ms: elapsed() }];
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      attempts.value = [...attempts.value, { ...base, ok: false, ms: elapsed(), error }];
    }
  }

  async function run(list: Voice[]) {
    busy.value = true;
    for (const v of list) await say(v);
    busy.value = false;
  }

  if (!speech) {
    return (
      <Page title="Спайк: озвучка">
        <p data-testid="tts-unavailable">В этом браузере нет озвучки (speechSynthesis).</p>
        <pre class={styles['report']}>{buildReport(env.value, [], [])}</pre>
      </Page>
    );
  }

  const picked = pickSpikeVoices(voices.value);
  const s = summarize(voices.value);
  const current = picked.find((v) => v.id === selected.value);
  const report = buildReport(env.value, voices.value, attempts.value);

  return (
    <Page title="Спайк: озвучка">
      <p class={styles['env']} data-testid="tts-env">
        {env.value.online ? 'Онлайн' : 'Офлайн'} ·{' '}
        {env.value.standalone ? 'запущено как приложение' : 'вкладка браузера'}
      </p>

      <section>
        <h2 class={styles['h2']}>
          Голоса en-US / en-GB{' '}
          <button type="button" onClick={() => void reloadVoices()}>
            Обновить
          </button>
        </h2>
        <p class={styles['muted']} data-testid="tts-summary">
          {loading.value
            ? 'Загружаю голоса…'
            : `Всего английских: ${s.allEnglish}; en-US: ${s.us}; en-GB: ${s.gb}; офлайн: ${s.offline}`}
        </p>
        {!loading.value && picked.length === 0 && (
          <p data-testid="tts-no-voices">Голосов en-US / en-GB не нашлось.</p>
        )}
        <ul class={styles['voices']}>
          {picked.map((v) => (
            <li key={v.id}>
              <label>
                <input
                  type="radio"
                  name="voice"
                  checked={v.id === selected.value}
                  onChange={() => (selected.value = v.id)}
                />{' '}
                <b>{v.name}</b> <span class={styles['muted']}>{v.lang}</span>{' '}
                <span class={v.offline ? styles['ok'] : styles['warn']}>
                  {v.offline ? 'офлайн ✓' : 'нужен интернет'}
                </span>
                {v.isDefault && <span class={styles['muted']}> · по умолчанию</span>}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 class={styles['h2']}>Проверка</h2>
        <label class={styles['field']}>
          Фраза
          <textarea
            rows={3}
            value={phrase.value}
            onInput={(e) => (phrase.value = e.currentTarget.value)}
          />
        </label>
        <label class={styles['field']}>
          Скорость: <b data-testid="tts-rate">{rate.value.toFixed(2)}</b>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={rate.value}
            onInput={(e) => (rate.value = Number(e.currentTarget.value))}
          />
        </label>
        <div class={styles['buttons']}>
          <button
            type="button"
            disabled={!current || busy.value}
            onClick={() => current && void run([current])}
          >
            ▶ Произнести
          </button>
          <button
            type="button"
            disabled={picked.length === 0 || busy.value}
            onClick={() => void run(picked)}
          >
            Каждым голосом по очереди
          </button>
          <button type="button" onClick={() => speech.cancel()}>
            ■ Стоп
          </button>
        </div>
      </section>

      <section>
        <h2 class={styles['h2']}>Отчёт</h2>
        <button
          type="button"
          onClick={async () => (copied.value = (await copyText(report)) ? 'ok' : 'fail')}
        >
          Скопировать отчёт
        </button>{' '}
        {copied.value === 'ok' && <span class={styles['ok']}>скопировано</span>}
        {copied.value === 'fail' && (
          <span class={styles['warn']}>не вышло — выделите текст ниже вручную</span>
        )}
        <pre class={styles['report']} data-testid="tts-report">
          {report}
        </pre>
      </section>
    </Page>
  );
}
