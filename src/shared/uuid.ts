/**
 * UUIDv7 (RFC 9562): первые 48 бит — время в мс, дальше случайные биты.
 * Сортируется по времени и создаётся без сети (ADR-0003). Время и случайность
 * передаются снаружи — чтобы в тестах ID были предсказуемыми.
 */
export function uuidv7(nowMs: number, random: () => number): string {
  const bytes = new Uint8Array(16);
  let t = Math.max(0, Math.floor(nowMs));
  for (let i = 5; i >= 0; i--) {
    bytes[i] = t % 256;
    t = Math.floor(t / 256);
  }
  for (let i = 6; i < 16; i++) bytes[i] = Math.floor(random() * 256);
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f); // версия 7
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f); // вариант RFC
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
