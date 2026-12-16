// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { inOfficeChrome } from './office-chrome';

// editing-text.md "Formatting": the box stays open while the toolbar, a menu or a control's popup has focus.
describe('inOfficeChrome', () => {
  it('finds the menu bar, a menu, the toolbar and a popup, and nothing else', () => {
    document.body.innerHTML = `
      <div role="toolbar"><button id="bold"></button></div>
      <div role="menubar"><span id="file"></span></div>
      <div role="menu"><div id="item"></div></div>
      <div data-office-popup=""><input id="colour" /></div>
      <div id="page"><textarea id="field"></textarea></div>`;
    for (const id of ['bold', 'file', 'item', 'colour'])
      expect(inOfficeChrome(document.getElementById(id)), id).toBe(true);
    expect(inOfficeChrome(document.getElementById('field'))).toBe(false);
    expect(inOfficeChrome(null)).toBe(false);
    expect(inOfficeChrome(window)).toBe(false);
  });
});
