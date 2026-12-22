// @vitest-environment jsdom
// reading-surface.md "The pages": memory is bounded; a canvas leaving gives its pixels up at once.
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { useCanvasRelease } from './useCanvasRelease';

function Picture() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useCanvasRelease(canvas);
  return <canvas ref={canvas} width={300} height={200} />;
}

describe('useCanvasRelease', () => {
  it('sets the canvas to no size as it unmounts', () => {
    const view = render(<Picture />);
    const canvas = view.container.querySelector('canvas')!;
    expect(canvas.width).toBe(300);
    view.unmount();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
});
