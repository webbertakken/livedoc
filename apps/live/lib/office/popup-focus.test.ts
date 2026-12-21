// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { MOVE_FOCUS_TO_POPUP, POPUP_FOCUS_ACTIONS, moveFocusToCard } from './popup-focus';

afterEach(() => {
  document.body.innerHTML = '';
});

function page(withCard: boolean) {
  document.body.innerHTML = `
    <div id="grid" tabindex="0"></div>
    ${withCard ? '<div data-office-card><button id="title" disabled>x</button><button id="open">Open</button><button id="copy">Copy</button></div>' : ''}
  `;
  const grid = document.getElementById('grid')!;
  grid.focus();
  return grid;
}

// docs/specs/004-interface-design/office-shell.md "Shortcut layer": Move focus to popup.
describe('moveFocusToCard', () => {
  it('moves focus to the shown card’s first control, and Escape gives it back', () => {
    const grid = page(true);
    expect(moveFocusToCard()).toBe(true);
    expect(document.activeElement?.id).toBe('open');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.getElementById('open')!.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(grid);
  });

  it('leaves other keys to the card, and Escape gives focus back once', () => {
    const grid = page(true);
    moveFocusToCard();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.getElementById('open')!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    document.getElementById('copy')!.focus();
    document
      .getElementById('copy')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(grid);
    document.getElementById('open')!.focus();
    const again = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.getElementById('open')!.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(false);
  });

  it('does nothing with no card shown', () => {
    const grid = page(false);
    expect(moveFocusToCard()).toBe(false);
    expect(document.activeElement).toBe(grid);
  });

  it('is bound under the registry rows’ id', () => {
    page(true);
    POPUP_FOCUS_ACTIONS[MOVE_FOCUS_TO_POPUP]!.run();
    expect(document.activeElement?.id).toBe('open');
  });
});
