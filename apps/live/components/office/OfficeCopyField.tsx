'use client';

// A read-only value to copy, in an office dialog (docs/specs/034-text-documents/editing-surface.md "Extensions holds
// Agents"): its label, the value in a field, and Copy, which says "Copied" once done; a copy the browser refuses says
// to select it and copy it, the field's text selected for that.
import { useId, useRef, useState } from 'react';
import { debugLog } from '@/lib/debug-log';

type Copy = 'idle' | 'copied' | 'refused';

export function OfficeCopyField({
  label,
  value,
  onCopied,
}: {
  label: string;
  value: string;
  // Told once the browser has the value (telemetry).
  onCopied?: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement | null>(null);
  const [copy, setCopy] = useState<Copy>('idle');
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopy('copied');
      onCopied?.();
    } catch (error) {
      debugLog('[office] copy refused', { label, error: String(error) });
      field.current?.select();
      setCopy('refused');
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-body text-(--office-ink)">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          ref={field}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="h-field min-w-0 flex-1 rounded-control border border-(--office-line) bg-transparent px-3 font-mono text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        />
        <button
          type="button"
          onClick={() => void onCopy()}
          className="touch-target relative rounded-full px-3 py-1 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        >
          Copy
        </button>
      </div>
      <p role="status" className="min-h-icon-title text-supporting text-(--office-muted)">
        {copy === 'copied' ? 'Copied' : copy === 'refused' ? 'Select it and copy it yourself' : ''}
      </p>
    </div>
  );
}
