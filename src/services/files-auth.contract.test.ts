import { describe, expect, it, vi } from 'vitest';
import type { Auth, ProfileState, ProfileStore } from '@ports/auth';
import type { Files } from '@ports/files';
import { createFakeAuth, FAKE_USER } from '@services/fake/auth';
import { createFakeFiles } from '@services/fake/files';
import { createLocalAuth } from '@services/web/auth';
import { createWebFiles, prefersShare } from '@services/web/files';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/140.0';

function memoryProfiles(): ProfileStore & { state: ProfileState | null } {
  const box = {
    state: null as ProfileState | null,
    load: async () => box.state,
    save: async (s: ProfileState) => {
      box.state = structuredClone(s);
    },
  };
  return box;
}

let idn = 0;
const newId = () => `id-${++idn}`;

const auths: [string, () => Promise<Auth>][] = [
  ['fake', async () => createFakeAuth()],
  ['local', () => createLocalAuth(memoryProfiles(), newId)],
];

describe.each(auths)('Auth contract: %s', (_name, make) => {
  it('есть текущий пользователь, он в списке профилей', async () => {
    const a = await make();
    const me = a.currentUser();
    expect(me.kind).toBe('local');
    expect((await a.listProfiles()).map((p) => p.id)).toContain(me.id);
  });

  it('adoptProfile + switchProfile; неизвестный профиль — ошибка; повторный adopt ничего не дублирует', async () => {
    const a = await make();
    const other = { id: 'other', displayName: 'Другой', kind: 'local' as const };
    await a.adoptProfile(other);
    await a.adoptProfile(other);
    expect(await a.listProfiles()).toHaveLength(2);
    await a.switchProfile('other');
    expect(a.currentUser().id).toBe('other');
    await expect(a.switchProfile('nope')).rejects.toThrow('nope');
  });
});

describe('local auth', () => {
  it('первый запуск создаёт профиль и сохраняет; второй — читает тот же', async () => {
    const store = memoryProfiles();
    const first = await createLocalAuth(store, newId);
    const again = await createLocalAuth(store, newId);
    expect(again.currentUser().id).toBe(first.currentUser().id);
    await first.adoptProfile({ id: 'x', displayName: 'X', kind: 'local' });
    await first.switchProfile('x');
    expect(store.state?.currentUserId).toBe('x');
  });

  it('если текущий профиль потерян — создаёт новый, старые сохраняет', async () => {
    const store = memoryProfiles();
    store.state = { profiles: [FAKE_USER], currentUserId: 'потерян' };
    const a = await createLocalAuth(store, newId);
    expect(a.currentUser().id).not.toBe(FAKE_USER.id);
    expect(await a.listProfiles()).toHaveLength(2);
  });
});

const files: [string, () => Files][] = [
  ['fake', () => createFakeFiles()],
  [
    'web',
    () =>
      createWebFiles({
        nav: { userAgent: WINDOWS, maxTouchPoints: 0 },
        url: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
      }),
  ],
];

describe.each(files)('Files contract: %s', (_name, make) => {
  it('saveText сохраняет файл', async () => {
    expect(await make().saveText('a.json', '{}', 'application/json')).toBe('downloaded');
  });
});

describe('fake files', () => {
  it('pickText отдаёт файлы из очереди, потом null', async () => {
    const f = createFakeFiles();
    f.toPick.push({ name: 'b.json', text: '{}' });
    expect(await f.pickText(['.json'])).toEqual({ name: 'b.json', text: '{}' });
    expect(await f.pickText(['.json'])).toBeNull();
  });
});

describe('web files', () => {
  const url = { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() };

  it('iPhone и iPad предпочитают «Поделиться», Windows — скачивание', () => {
    expect(prefersShare({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(true);
    expect(prefersShare({ userAgent: 'Macintosh', maxTouchPoints: 5 })).toBe(true);
    expect(prefersShare({ userAgent: 'Macintosh', maxTouchPoints: 0 })).toBe(false);
    expect(prefersShare({ userAgent: WINDOWS, maxTouchPoints: 0 })).toBe(false);
    expect(prefersShare(undefined)).toBe(false);
  });

  it('скачивание: ссылка с именем файла нажимается и убирается', async () => {
    const clicks: string[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this.download);
    });
    const f = createWebFiles({ nav: undefined, url });
    expect(await f.saveText('b.json', '{}', 'application/json')).toBe('downloaded');
    expect(clicks).toEqual(['b.json']);
    expect(document.querySelector('a')).toBeNull();
    spy.mockRestore();
  });

  it('iPhone: «Поделиться»; отмена — cancelled; запрет — откат на скачивание', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const nav = (share: () => Promise<void>) => ({
      userAgent: IPHONE,
      maxTouchPoints: 5,
      canShare: () => true,
      share,
    });
    const ok = createWebFiles({ nav: nav(async () => {}), url });
    expect(await ok.saveText('a.json', '{}', 'application/json')).toBe('shared');
    const abort = new DOMException('cancel', 'AbortError');
    const cancelled = createWebFiles({ nav: nav(() => Promise.reject(abort)), url });
    expect(await cancelled.saveText('a.json', '{}', 'application/json')).toBe('cancelled');
    const denied = new DOMException('gesture', 'NotAllowedError');
    const fallback = createWebFiles({ nav: nav(() => Promise.reject(denied)), url });
    expect(await fallback.saveText('a.json', '{}', 'application/json')).toBe('downloaded');
    vi.restoreAllMocks();
  });

  it('pickText: выбранный файл читается, отмена — null', async () => {
    const f = createWebFiles({ nav: undefined, url });
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');

    click.mockImplementationOnce(function (this: HTMLInputElement) {
      const file = new File(['{"a":1}'], 'b.json', { type: 'application/json' });
      Object.defineProperty(this, 'files', { value: [file] });
      this.dispatchEvent(new Event('change'));
    });
    expect(await f.pickText(['.json', 'application/json'])).toEqual({
      name: 'b.json',
      text: '{"a":1}',
    });

    click.mockImplementationOnce(function (this: HTMLInputElement) {
      this.dispatchEvent(new Event('cancel'));
    });
    expect(await f.pickText(['.json'])).toBeNull();

    click.mockImplementationOnce(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [] });
      this.dispatchEvent(new Event('change'));
    });
    expect(await f.pickText(['.json'])).toBeNull();
    expect(document.querySelector('input')).toBeNull();
    click.mockRestore();
  });
});
