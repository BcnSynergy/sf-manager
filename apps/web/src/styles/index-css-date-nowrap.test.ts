import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// EN-68, specs review-history-ui "Review Dates Are Short and Localized" and
// review-session-ui "The Draft List Shows a Short, Localized Start Date": a
// date in a table stays on one line, and the table's wrap scrolls when the
// table is wider. jsdom applies no index.css, so this reads the source, as
// index-css-print-credit.test.ts does (EN-50). It pins the rules, not the
// resulting layout.
const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function firstRuleBody(selector: string): string {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
    (match) => (match[1] ?? '').trim() === selector,
  );
  return rule?.[2] ?? '';
}

describe('index.css table date rules', () => {
  it('keeps a table date on one line', () => {
    expect(firstRuleBody('.sf-table-wrap td.sf-date')).toMatch(/(^|;|\s)white-space:\s*nowrap;/);
  });

  it('lets the table wrap scroll sideways', () => {
    expect(firstRuleBody('.sf-table-wrap')).toMatch(/(^|;|\s)overflow-x:\s*auto;/);
  });
});
