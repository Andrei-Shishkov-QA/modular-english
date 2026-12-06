import { valueAtPath, type Key, type KeyRange } from '@ports/storage';

/** Ключи и диапазоны по правилам IndexedDB — для хранилища в памяти. */

function rank(k: unknown): number {
  if (typeof k === 'number') return 1;
  if (typeof k === 'string') return 2;
  return 3; // массив
}

export function isValidKey(k: unknown): k is Key {
  if (typeof k === 'number') return !Number.isNaN(k);
  if (typeof k === 'string') return true;
  return Array.isArray(k) && k.every(isValidKey);
}

export function compareKeys(a: Key, b: Key): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compareKeys(a[i] as Key, b[i] as Key);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

export function inRange(k: Key, r: KeyRange | undefined): boolean {
  if (!r) return true;
  if (r.lower !== undefined) {
    const c = compareKeys(k, r.lower);
    if (c < 0 || (c === 0 && r.lowerOpen)) return false;
  }
  if (r.upper !== undefined) {
    const c = compareKeys(k, r.upper);
    if (c > 0 || (c === 0 && r.upperOpen)) return false;
  }
  return true;
}

export function checkRange(r: KeyRange | undefined): void {
  if (r?.lower !== undefined && r.upper !== undefined && compareKeys(r.lower, r.upper) > 0) {
    throw new DOMException('Нижняя граница больше верхней', 'DataError');
  }
}

/** Ключ записи по keyPath; `undefined`, если ключа нет или он недопустим. */
export function keyAt(record: unknown, keyPath: string | string[]): Key | undefined {
  if (Array.isArray(keyPath)) {
    const parts = keyPath.map((p) => valueAtPath(record, p));
    return parts.every(isValidKey) ? (parts as Key) : undefined;
  }
  const v = valueAtPath(record, keyPath);
  return isValidKey(v) ? v : undefined;
}

/** Ключи записи в индексе: для multiEntry — по одному на каждый элемент массива. */
export function indexKeys(record: unknown, keyPath: string | string[], multiEntry: boolean): Key[] {
  if (multiEntry && typeof keyPath === 'string') {
    const v = valueAtPath(record, keyPath);
    if (Array.isArray(v)) {
      const valid = v.filter(isValidKey) as Key[];
      return valid.filter((k, i) => valid.findIndex((x) => compareKeys(x, k) === 0) === i);
    }
  }
  const k = keyAt(record, keyPath);
  return k === undefined ? [] : [k];
}
