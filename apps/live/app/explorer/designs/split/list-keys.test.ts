// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { listKeys } from './list-keys';

// docs/specs/013-workspace/explorer-designs.md "Split": Keys.
const up = vi.fn();
const opened = vi.fn();

const documentRow = (name: string) =>
  `<li data-list-row data-name="${name}"><a href="/document/${name}" aria-hidden="true"></a><a href="/document/${name}">${name}</a></li>`;

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = `<section data-list>
    <li data-list-row data-folder="f1" data-name="Plans"><button data-row-focus>Plans</button></li>
    ${['Roadmap', 'Budget', 'Retro'].map(documentRow).join('')}
    <input value="x" />
  </section><button data-preview-open>Open</button>`;
  document.querySelector('[data-row-focus]')!.addEventListener('click', opened);
  document
    .querySelector('section')!
    .addEventListener('keydown', (e) =>
      listKeys(e as unknown as ReactKeyboardEvent<HTMLElement>, up),
    );
});
afterEach(() => vi.clearAllMocks());

const focus = (name: string) =>
  document
    .querySelector(`[data-name="${name}"]`)!
    .querySelector<HTMLElement>('button, a:not([aria-hidden])')!
    .focus();
const press = (key: string, init: KeyboardEventInit = {}) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
const focused = () => document.activeElement?.textContent;

describe('listKeys', () => {
  it('goes down from the folders into the documents, by name, and back up', () => {
    focus('Plans');
    press('ArrowDown');
    expect(focused()).toBe('Roadmap');
    expect(document.activeElement!.hasAttribute('aria-hidden')).toBe(false);
    press('ArrowUp');
    expect(focused()).toBe('Plans');
  });

  it('stays at either end, and reaches both with Home and End', () => {
    focus('Plans');
    press('ArrowUp');
    expect(focused()).toBe('Plans');
    press('End');
    expect(focused()).toBe('Retro');
    press('ArrowDown');
    expect(focused()).toBe('Retro');
    press('Home');
    expect(focused()).toBe('Plans');
  });

  it('opens a folder to the right, and goes to the preview from a document', () => {
    focus('Plans');
    press('ArrowRight');
    expect(opened).toHaveBeenCalledOnce();
    focus('Budget');
    press('ArrowRight');
    expect(focused()).toBe('Open');
  });

  it('goes up a folder to the left, from any row', () => {
    focus('Budget');
    press('ArrowLeft');
    expect(up).toHaveBeenCalledOnce();
  });

  it('goes to the next name that starts with a letter, round the end', () => {
    focus('Roadmap');
    press('r');
    expect(focused()).toBe('Retro');
    press('r');
    expect(focused()).toBe('Roadmap');
  });

  it('leaves a field, a shortcut and a selection their keys', () => {
    document.querySelector('input')!.focus();
    press('ArrowLeft');
    focus('Budget');
    press('ArrowLeft', { ctrlKey: true });
    press('ArrowLeft', { shiftKey: true });
    press('ArrowDown', { shiftKey: true });
    expect(up).not.toHaveBeenCalled();
    expect(focused()).toBe('Budget');
  });
});
