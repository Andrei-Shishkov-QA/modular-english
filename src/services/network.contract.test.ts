import { describe, expect, it } from 'vitest';
import { createFakeNetwork } from './fake/network';
import { createWebNetwork } from './web/network';

describe('сервис «Сеть»', () => {
  it('web: по navigator.onLine; без navigator — считаем, что сеть есть', () => {
    expect(createWebNetwork({ onLine: false }).online()).toBe(false);
    expect(createWebNetwork({ onLine: true }).online()).toBe(true);
    expect(createWebNetwork(undefined).online()).toBe(true);
  });
  it('fake: переключается вручную', () => {
    const n = createFakeNetwork();
    expect(n.online()).toBe(true);
    n.set(false);
    expect(n.online()).toBe(false);
  });
});
