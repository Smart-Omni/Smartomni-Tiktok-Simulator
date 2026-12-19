import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => !f.includes('__tests__'));
const read = (ext: RegExp) => files.filter((f) => ext.test(f)).map((f) => readFileSync(join(SRC, f), 'utf8')).join('\n');

// A stylesheet that selects on a visible label stops working without any error when the label is reworded or translated.
describe('labels used as CSS selectors', () => {
  const labels = [...new Set([...read(/\.css$/).matchAll(/\[aria-label=['"]?([^'"\]]+)['"]?\]/g)].map((m) => m[1]))];
  const source = read(/\.tsx$/);

  it('finds the selectors', () => expect(labels.length).toBeGreaterThan(0));
  it.each(labels)('"%s" is still a label in the pages', (label) => {
    expect(source).toMatch(new RegExp(`(label|title|aria-label)="${label}"`));
  });
});
