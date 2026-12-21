// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { inOfficeChrome } from './office-chrome';

// editing-text.md "Formatting": the box stays open while the toolbar, a menu, a control's popup or the
// Spacing panel has focus.
describe('inOfficeChrome', () => {
  it('finds the menu bar, a menu, the toolbar and a popup, a panel that holds the caret, and nothing else', () => {
    document.body.innerHTML = `
      <div role="toolbar"><button id="bold"></button></div>
      <div role="menubar"><span id="file"></span></div>
      <div role="menu"><div id="item"></div></div>
      <div data-office-popup=""><input id="colour" /></div>
      <aside data-office-holds-caret=""><input id="spacing" /></aside>
      <aside><input id="subject" /></aside>
      <div id="page"><textarea id="field"></textarea></div>`;
    for (const id of ['bold', 'file', 'item', 'colour', 'spacing'])
      expect(inOfficeChrome(document.getElementById(id)), id).toBe(true);
    expect(inOfficeChrome(document.getElementById('field'))).toBe(false);
    expect(inOfficeChrome(document.getElementById('subject'))).toBe(false);
    expect(inOfficeChrome(null)).toBe(false);
    expect(inOfficeChrome(window)).toBe(false);
  });
});
