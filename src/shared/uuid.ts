/**
 * UUIDv7 (RFC 9562): первые 48 бит — время в мс, дальше случайные биты.
 * Сортируется по времени и создаётся без сети (ADR-0003). Время и случайность
 * передаются снаружи — чтобы в тестах ID были предсказуемыми.
 */
export function uuidv7(nowMs: number, random: () => number, seq?: number): string {
  const bytes = new Uint8Array(16);
  let t = Math.max(0, Math.floor(nowMs));
  for (let i = 5; i >= 0; i--) {
    bytes[i] = t % 256;
    t = Math.floor(t / 256);
  }
  for (let i = 6; i < 16; i++) bytes[i] = Math.floor(random() * 256);
  if (seq !== undefined) {
    // 12 бит после версии — счётчик внутри одной миллисекунды (RFC 9562, метод 1).
    bytes[6] = (seq >> 8) & 0x0f;
    bytes[7] = seq & 0xff;
  }
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f); // версия 7
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f); // вариант RFC
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Генератор UUIDv7, растущих строго по порядку создания — и внутри одной миллисекунды.
 * Иначе две попытки в одну мс сортируются случайно, и пересчёт знания из журнала
 * может дать другой «последний ответ» (найдено property-тестом, v0.1.7).
 */
export function monotonicUuidv7(random: () => number): (nowMs: number) => string {
  let lastMs = -1;
  let seq = 0;
  return (nowMs) => {
    let ms = Math.max(0, Math.floor(nowMs));
    if (ms <= lastMs) {
      ms = lastMs;
      seq++;
      if (seq > 0xfff) {
        ms++;
        seq = 0;
      }
    } else {
      seq = Math.floor(random() * 0x800); // старт в нижней половине — есть место для роста
    }
    lastMs = ms;
    return uuidv7(ms, random, seq);
  };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
