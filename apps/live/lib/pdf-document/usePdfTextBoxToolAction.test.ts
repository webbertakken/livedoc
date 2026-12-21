// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { INSERT_TEXT_BOX } from './pdf-menus';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { usePdfTextBoxToolAction } from './usePdfTextBoxToolAction';

// editing-text.md "Boxes as objects": the toolbar's Text box and Insert > Text box take the tool in hand, checked while
// it is; taking it again puts it down; leaving Editing puts it down; outside Editing they are not offered.

describe('the Text box tool’s action', () => {
  it('takes the tool in hand and puts it down, checked while in hand', () => {
    const tool = PdfTextBoxTool.create();
    const view = renderHook((editing: boolean) => usePdfTextBoxToolAction({ tool }, editing), {
      initialProps: true,
    });
    expect(view.result.current[INSERT_TEXT_BOX]?.checked).toBe(false);
    act(() => view.result.current[INSERT_TEXT_BOX]!.run());
    expect(tool.inHand()).toBe(true);
    expect(view.result.current[INSERT_TEXT_BOX]?.checked).toBe(true);
    act(() => view.result.current[INSERT_TEXT_BOX]!.run());
    expect(tool.inHand()).toBe(false);
    act(() => tool.set(true));
    view.rerender(false);
    expect(tool.inHand()).toBe(false);
    expect(view.result.current).toEqual({});
  });

  it('tells its listeners once a change, and none for no change', () => {
    const tool = PdfTextBoxTool.create();
    let told = 0;
    const stop = tool.subscribe(() => (told += 1));
    tool.set(true);
    tool.set(true);
    stop();
    tool.set(false);
    expect(told).toBe(1);
  });
});
