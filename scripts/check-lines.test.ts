import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { countLines, findLongFiles } from './check-lines.ts';

describe('check-lines', () => {
  it('считает строки', () => {
    expect(countLines('')).toBe(0);
    expect(countLines('a')).toBe(1);
    expect(countLines('a\nb\n')).toBe(2);
    expect(countLines('a\nb')).toBe(2);
  });

  it('находит длинные файлы кода и пропускает контент, json и fixtures', () => {
    const root = mkdtempSync(join(tmpdir(), 'lines-'));
    for (const d of ['src/a', 'tests/fixtures', 'content'])
      mkdirSync(join(root, d), { recursive: true });
    const lines = (n: number) => 'x\n'.repeat(n);
    writeFileSync(join(root, 'src/a/ok.ts'), lines(300));
    writeFileSync(join(root, 'src/a/long.tsx'), lines(301));
    writeFileSync(join(root, 'src/a/long.css'), lines(400));
    writeFileSync(join(root, 'src/a/data.json'), lines(1000));
    writeFileSync(join(root, 'tests/fixtures/big.ts'), lines(1000));
    writeFileSync(join(root, 'content/big.ts'), lines(1000));
    const found = findLongFiles(root, ['src', 'tests', 'content'].slice(0, 2));
    expect(found.map((f) => f.file).sort()).toEqual(['src/a/long.css', 'src/a/long.tsx']);
    expect(found.find((f) => f.file.endsWith('tsx'))?.lines).toBe(301);
  });
});
