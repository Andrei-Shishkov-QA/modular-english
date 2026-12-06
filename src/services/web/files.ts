import type { Files, PickedFile, SaveResult } from '@ports/files';

type ShareNav = Pick<Navigator, 'userAgent' | 'maxTouchPoints'> &
  Partial<Pick<Navigator, 'share' | 'canShare'>>;

interface Deps {
  doc: Document;
  nav: ShareNav | undefined;
  url: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
}

/**
 * iPhone и iPad: скачивание файла из приложения на экране «Домой» ненадёжно,
 * поэтому там файл отдаётся через меню «Поделиться» → «Сохранить в Файлы».
 * На ноутбуке — обычное скачивание.
 */
export function prefersShare(nav: ShareNav | undefined): boolean {
  if (!nav) return false;
  const ua = nav.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
}

const errorName = (e: unknown) => (e instanceof Error || e instanceof DOMException ? e.name : '');

export function createWebFiles(deps?: Partial<Deps>): Files {
  const doc = deps?.doc ?? document;
  const nav = deps && 'nav' in deps ? deps.nav : globalThis.navigator;
  const url = deps?.url ?? URL;

  function download(name: string, blob: Blob): SaveResult {
    const href = url.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = href;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.append(a);
    a.click();
    a.remove();
    // Браузеру нужно время, чтобы начать скачивание, — ссылку освобождаем позже.
    setTimeout(() => url.revokeObjectURL(href), 60_000);
    return 'downloaded';
  }

  return {
    async saveText(name, text, mime) {
      const blob = new Blob([text], { type: mime });
      const file = new File([blob], name, { type: mime });
      if (prefersShare(nav) && nav?.share && nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file] });
          return 'shared';
        } catch (e) {
          if (errorName(e) === 'AbortError') return 'cancelled';
          // NotAllowedError и прочее — пробуем обычное скачивание
        }
      }
      return download(name, blob);
    },

    pickText(accept) {
      return new Promise<PickedFile | null>((resolve, reject) => {
        const input = doc.createElement('input');
        input.type = 'file';
        input.accept = accept.join(',');
        input.style.display = 'none';
        const finish = () => input.remove();
        input.addEventListener('change', () => {
          const file = input.files?.[0];
          finish();
          if (!file) return resolve(null);
          file.text().then((text) => resolve({ name: file.name, text }), reject);
        });
        input.addEventListener('cancel', () => {
          finish();
          resolve(null);
        });
        doc.body.append(input);
        input.click();
      });
    },
  };
}
