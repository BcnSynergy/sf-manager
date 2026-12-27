import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { topLevelStyleRules } from './print-blocks';

// EN-68, specs review-history-ui "Review Dates Are Short and Localized" and
// review-session-ui "The Draft List Shows a Short, Localized Start Date": a
// date in a table stays on one line, and the table's wrap scrolls when the
// table is wider. jsdom applies no index.css, so this reads the source, as
// index-css-print-credit.test.ts does (EN-50). It pins the declarations, not
// the resulting layout. It reads only plain, un-nested, lower-case
// declarations of the named property. Rules inside an at-rule (such as
// `@media`), rules whose selector is written differently and related
// properties (such as `text-wrap`) are not read.
const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

// Every value `property` gets in the top-level rules for `selector`, in order,
// so a later override of that property with the same selector shows up too.
function declaredValues(selector: string, property: string): string[] {
  return topLevelStyleRules(css)
    .filter((rule) => rule.prelude.split(',').some((part) => part.trim() === selector))
    .flatMap((rule) => rule.body.split(';'))
    .map((declaration) => declaration.split(':').map((part) => part.trim()))
    .filter(([name]) => name === property)
    .map(([, value]) => value ?? '');
}

describe('index.css table rules', () => {
  it('keeps a table date on one line', () => {
    expect(declaredValues('.sf-table-wrap td.sf-date', 'white-space')).toEqual(['nowrap']);
  });

  it('lets the table wrap scroll sideways', () => {
    expect(declaredValues('.sf-table-wrap', 'overflow-x')).toEqual(['auto']);
    // The shorthand would also set `overflow-x`.
    expect(declaredValues('.sf-table-wrap', 'overflow')).toEqual([]);
  });

  // A solid red button in every row would outweigh the page's primary action;
  // the solid one stays in the confirmation dialog.
  it('outlines a danger button inside a table instead of filling it', () => {
    expect(declaredValues('.sf-table-wrap .sf-btn-danger', 'background')).toEqual([
      'var(--surface)',
    ]);
    expect(declaredValues('.sf-table-wrap .sf-btn-danger', 'color')).toEqual(['var(--danger)']);
    expect(declaredValues('.sf-btn-danger', 'background')).toEqual(['var(--danger)']);
    // Without its own hover rule, the solid button's hover would win here.
    const hover = '.sf-table-wrap .sf-btn-danger:hover:not(:disabled)';
    expect(declaredValues(hover, 'background')).toEqual(['var(--danger-soft)']);
    expect(declaredValues(hover, 'color')).toEqual(['var(--danger)']);
  });

  // TD-68: without it, `overflow-x` does not clip the absolutely positioned
  // hidden "Actions" header, and the page grows wider than a phone screen.
  it('makes the table wrap the containing block of its hidden headers', () => {
    expect(declaredValues('.sf-table-wrap', 'position')).toEqual(['relative']);
  });
});
