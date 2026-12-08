import { describe, expect, it } from 'vitest';
import { createAppleAsr } from './asr-apple';

type Handler = Record<string, ((e?: unknown) => void) | null>;
function fakeCtor(behave: (r: Handler) => void) {
  return class {
    lang = '';
    interimResults = true;
    maxAlternatives = 1;
    continuous = true;
    onresult = null;
    onerror = null;
    onend = null;
    start() {
      queueMicrotask(() => behave(this as unknown as Handler));
    }
    abort() {}
  };
}

describe('распознавание Apple (Web Speech)', () => {
  it('нет в браузере — недоступно и понятная ошибка', async () => {
    const a = createAppleAsr(undefined);
    expect(a.isAvailable()).toBe(false);
    await expect(a.listen({ lang: 'en-US' })).rejects.toThrow('не умеет');
  });

  it('варианты распознавания; тишина — null; запрет — понятная ошибка', async () => {
    const ok = createAppleAsr(
      fakeCtor((r) =>
        r.onresult?.({
          results: [[{ transcript: ' We are ready ' }, { transcript: 'we were ready' }]],
        }),
      ),
    );
    expect(await ok.listen({ lang: 'en-US' })).toEqual({
      text: 'We are ready',
      alternatives: ['We are ready', 'we were ready'],
    });
    const silent = createAppleAsr(fakeCtor((r) => r.onerror?.({ error: 'no-speech' })));
    expect(await silent.listen({ lang: 'en-US' })).toBeNull();
    const denied = createAppleAsr(fakeCtor((r) => r.onerror?.({ error: 'service-not-allowed' })));
    await expect(denied.listen({ lang: 'en-US' })).rejects.toThrow('недоступен в этом режиме');
    const ended = createAppleAsr(fakeCtor((r) => r.onend?.()));
    expect(await ended.listen({ lang: 'en-US', timeoutMs: 50 })).toBeNull();
    ended.cancel();
  });
});
