import { describe, expect, it, vi } from 'vitest';
import type { UserPreferences } from '@/lib/user-preferences';
import {
  PDF_DEFAULT_FONT_CHOICES,
  fallbackAlone,
  pdfDefaultFont,
  withBoxFallback,
  withPdfDefaultFont,
} from './pdf-default-font';

const preferences = vi.hoisted(() => ({ current: {} as UserPreferences }));
vi.mock('@/lib/user-preferences', () => ({ readUserPreferences: () => preferences.current }));

// editing-text.md "Formatting": the Default font is Arimo until changed, one of the Font control's document fonts;
// "The Default font is kept with the box": it reaches a box as its fallback, which alone changes nothing of the box.

describe('the Default font', () => {
  it('is Arimo until changed, and Arimo for a family the Font control does not hold', () => {
    expect(PDF_DEFAULT_FONT_CHOICES[0]).toBe('Arimo');
    expect(PDF_DEFAULT_FONT_CHOICES).toContain('Lora');
    expect(pdfDefaultFont({})).toBe('Arimo');
    expect(pdfDefaultFont({ pdfDefaultFont: 'lora' })).toBe('Lora');
    expect(pdfDefaultFont({ pdfDefaultFont: 'Comic Sans MS' })).toBe('Arimo');
  });

  it('is written as the catalogue spells it, and Arimo as none', () => {
    expect(withPdfDefaultFont({ pdfDarkPages: false }, 'Lora')).toEqual({
      pdfDarkPages: false,
      pdfDefaultFont: 'Lora',
    });
    expect(withPdfDefaultFont({ pdfDefaultFont: 'Lora' }, 'Arimo')).toEqual({});
  });

  it('becomes a box’s fallback where it holds none, never replacing one', () => {
    preferences.current = { pdfDefaultFont: 'Lora' };
    expect(withBoxFallback(undefined)).toEqual({ fallback: 'Lora' });
    expect(withBoxFallback({ align: 'left' })).toEqual({ align: 'left', fallback: 'Lora' });
    expect(withBoxFallback({ fallback: 'Roboto' })).toEqual({ fallback: 'Roboto' });
    preferences.current = {};
    expect(withBoxFallback({ align: 'left' })).toEqual({ align: 'left' });
  });

  it('alone changes nothing of a box', () => {
    expect(fallbackAlone(undefined)).toBe(true);
    expect(fallbackAlone({ fallback: 'Lora' })).toBe(true);
    expect(fallbackAlone({ fallback: 'Lora', align: 'left' })).toBe(false);
  });
});
