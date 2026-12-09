import type { Asr, AsrResult } from '@ports/asr';
import { base64 } from '@shared/pcm';
import { createRecorder, type Recorder, type Utterance } from './utterance';

/**
 * Распознавание Google Speech-to-Text со своим ключом пользователя (ADR-0019).
 * Ключ вводится на телефоне и хранится только там (настройки устройства не идут в бэкап).
 * Фраза записывается с микрофона до паузы и отправляется в Google целиком.
 */

export interface GoogleAsrDeps {
  getKey: () => Promise<string | undefined>;
  recorder?: Recorder;
  post?: (url: string, body: unknown) => Promise<{ ok: boolean; status: number; json: unknown }>;
}

// v1p1beta1 — там у подсказки есть сила (boost).
const URL = 'https://speech.googleapis.com/v1p1beta1/speech:recognize?key=';

const defaultPost: NonNullable<GoogleAsrDeps['post']> = async (url, body) => {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { ok: r.ok, status: r.status, json: await r.json().catch(() => null) };
};

interface GoogleReply {
  results?: { alternatives?: { transcript?: string }[] }[];
  error?: { message?: string };
}

export function parseReply(json: unknown): AsrResult | null {
  const r = (json ?? {}) as GoogleReply;
  const alternatives = (r.results ?? [])
    .flatMap((x) => x.alternatives ?? [])
    .map((a) => (a.transcript ?? '').trim())
    .filter(Boolean);
  return alternatives.length ? { text: alternatives[0] ?? '', alternatives } : null;
}

export function requestBody(u: Utterance, lang: string, hints?: readonly string[]) {
  return {
    config: {
      encoding: 'LINEAR16',
      sampleRateHertz: u.rate,
      languageCode: lang,
      maxAlternatives: 5,
      model: 'latest_short',
      // Подсказка — ожидаемые слова: «logs» не станет «locks» (ADR-0020).
      ...(hints?.length ? { speechContexts: [{ phrases: [...hints], boost: 15 }] } : {}),
    },
    audio: { content: base64(new Uint8Array(u.pcm.buffer, u.pcm.byteOffset, u.pcm.byteLength)) },
  };
}

export function createGoogleAsr(deps: GoogleAsrDeps): Asr & { lastOnsetMs(): number | null } {
  let recorder = deps.recorder;
  const post = deps.post ?? defaultPost;
  let onset: number | null = null;
  return {
    engine: 'Google Speech-to-Text',
    isAvailable: () => true,
    lastOnsetMs: () => onset,
    async listen({ lang, timeoutMs, hints, limit }) {
      const key = (await deps.getKey())?.trim();
      if (!key) throw new Error('Нет ключа Google: впишите его выше');
      recorder ??= createRecorder();
      const u = await recorder.record({ waitMs: timeoutMs ?? 8000, limit });
      onset = u?.onsetMs ?? null;
      if (!u) return null;
      const t0 = performance.now();
      const r = await post(URL + encodeURIComponent(key), requestBody(u, lang, hints));
      const recognizeMs = Math.round(performance.now() - t0);
      if (!r.ok) {
        const msg = (r.json as GoogleReply | null)?.error?.message ?? '';
        throw new Error(
          r.status === 403
            ? `Google не пускает (403): включите Speech-to-Text для ключа. ${msg}`
            : `Google ответил ${r.status}: ${msg}`,
        );
      }
      const res = parseReply(r.json);
      return res && { ...res, timing: { onsetMs: u.onsetMs, speechMs: u.speechMs, recognizeMs } };
    },
    cancel: () => recorder?.stop(),
    level: () => recorder?.level() ?? 0,
  };
}
