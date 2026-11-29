import { describe, expect, it } from 'vitest';
import { IMAGES_UNAVAILABLE_HINT, IMAGES_UNAVAILABLE_NOTE, storingImages } from './image-storage';

describe('storingImages', () => {
  const run = () => {};

  it('keeps an action as it is where images are stored', () => {
    const action = { run, disabled: true };
    expect(storingImages('ready', action)).toBe(action);
  });

  it('dims an action with why where the deployment stores no images', () => {
    const dimmed = storingImages('unavailable', { run });
    expect(dimmed).toMatchObject({
      disabled: true,
      note: IMAGES_UNAVAILABLE_NOTE,
      hint: IMAGES_UNAVAILABLE_HINT,
    });
    expect(dimmed.run).not.toBe(run);
  });
});
