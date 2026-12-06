import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateContent } from './validate-content.ts';

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'content-'));
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

describe('validate-content', () => {
  it('принимает пустой пакет из репозитория', () => {
    const { errors, packs } = validateContent(join(process.cwd(), 'content'));
    expect(errors).toEqual([]);
    expect(packs.map((p) => p.pack)).toContain('constructions');
  });

  it('ловит битый JSON, плохую версию и чужое имя пакета', () => {
    const root = tree({
      'a/pack.json': '{"pack":"b","version":"1.0"}',
      'a/x/broken.json': '{',
      'c/note.json': '{}',
      'schema/ignored.json': '{',
    });
    const { errors } = validateContent(root);
    expect(errors).toHaveLength(4);
    expect(errors.join('\n')).toMatch(/broken\.json: не читается/);
    expect(errors.join('\n')).toMatch(/поле pack должно быть "a"/);
    expect(errors.join('\n')).toMatch(/version должна быть/);
    expect(errors.join('\n')).toMatch(/c: нет pack\.json/);
  });

  it('сообщает, если папки content нет', () => {
    expect(validateContent('/nonexistent-dir').errors[0]).toMatch(/Нет папки/);
  });
});
