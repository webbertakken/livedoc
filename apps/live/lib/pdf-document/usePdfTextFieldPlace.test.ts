// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePdfTextFieldPlace } from './usePdfTextFieldPlace';

// editing-text.md "Lists": new words put in the caret's field, the caret placed in them, and placed again once the
// field is drawn with them, as a draw of the words before moves it.
describe('usePdfTextFieldPlace', () => {
  it('shows the words and the caret, again once the field is drawn with them, then no more', () => {
    const show = vi.fn();
    const view = renderHook(({ text }) => usePdfTextFieldPlace(text, show), {
      initialProps: { text: 'aa' },
    });
    const to = { value: '• aa', start: 3, end: 3 };
    view.result.current(to);
    expect(show).toHaveBeenCalledExactlyOnceWith(to);
    view.rerender({ text: 'aa' });
    expect(show).toHaveBeenCalledTimes(1);
    view.rerender({ text: '• aa' });
    expect(show).toHaveBeenCalledTimes(2);
    view.rerender({ text: '• aa' });
    expect(show).toHaveBeenCalledTimes(2);
  });
});
