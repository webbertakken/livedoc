// A press followed to where it is let go: the pointer captured on what was pressed, each move told, and the end told
// once, whether let go or cancelled. Shared by the text box gestures (a drag that selects, moves, resizes or turns).

/** What a followed press tells: each move, and its end, `cancelled` where the browser took the pointer away. */
export type PointerFollow = {
  readonly move: (event: PointerEvent) => void;
  readonly end: (event: PointerEvent, cancelled: boolean) => void;
};

/** Follows the pointer `pointerId` pressed on `target`; answers how to stop following it early. */
export function followPointer(
  target: HTMLElement | SVGElement,
  pointerId: number,
  { move, end }: PointerFollow,
): () => void {
  target.setPointerCapture?.(pointerId);
  const element = target as HTMLElement;
  const stop = () => {
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', cancel);
  };
  const up = (event: PointerEvent) => {
    stop();
    end(event, false);
  };
  const cancel = (event: PointerEvent) => {
    stop();
    end(event, true);
  };
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', cancel);
  return stop;
}
