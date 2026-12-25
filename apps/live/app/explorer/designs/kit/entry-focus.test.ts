// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ENTRY_ATTRIBUTE, PANE_ATTRIBUTE } from '../../useExplorerSelection';
import { focusEntry, focusToward } from './entry-focus';

// docs/specs/013-workspace/explorer-designs.md "Peek", "Moving": the focus lands on a document's name, never on its
// picture, a link before it that assistive technology is not told of.
function rows(...ids: string[]) {
  document.body.innerHTML = `<ul ${PANE_ATTRIBUTE}="">${ids
    .map(
      (id) => `<li ${ENTRY_ATTRIBUTE}="${id}">
        <a href="/document/${id}" aria-hidden="true" tabindex="-1"></a><a href="/document/${id}">Doc ${id}</a></li>`,
    )
    .join('')}</ul>`;
  const all = [...document.querySelectorAll('li')];
  all.forEach((row, i) => {
    row.getBoundingClientRect = () => ({ top: i * 30, left: 0, width: 10, height: 30 }) as DOMRect;
    row.scrollIntoView = () => {};
  });
  return all;
}
const focused = () => document.activeElement?.textContent;

describe('the focus in a drawn list', () => {
  afterEach(() => document.body.replaceChildren());

  it('goes to a document by its name', () => {
    rows('a', 'b');
    expect(focusEntry('b')).toBe(true);
    expect(focused()).toBe('Doc b');
  });

  it('moves to the name of the next document an arrow points at', () => {
    const [a] = rows('a', 'b');
    expect(focusToward(a!, 'ArrowDown')).toBe(true);
    expect(focused()).toBe('Doc b');
  });

  it('stays where it is with nowhere to go', () => {
    const [a] = rows('a');
    expect(focusToward(a!, 'ArrowDown')).toBe(false);
    expect(focusEntry('gone')).toBe(false);
  });
});
