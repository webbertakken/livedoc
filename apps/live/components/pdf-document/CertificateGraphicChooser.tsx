'use client';

// A visible certificate signature's Graphic (docs/specs/035-pdf-documents/signing.md "The visible appearance": Its
// graphic): a radio group of None, each kept signature by its picture, and a picture chosen, with Choose a picture…
// to choose one; a file refused is said under the group, tied to it. What it decides is useCertificateGraphic's.
import { useId } from 'react';
import type { CertificateGraphic } from '@/lib/pdf-document/useCertificateGraphic';

/** The pictures a graphic may be, by their endings and their types. */
const ACCEPT = '.png,.jpg,.jpeg,image/png,image/jpeg';

const OPTION =
  'flex min-h-field items-center gap-2 rounded-control px-1 text-body pointer-coarse:min-h-11';

const RADIO = 'size-icon-row accent-(--office-primary)';

const CHOOSE =
  'touch-target relative inline-flex h-field w-fit shrink-0 cursor-pointer items-center rounded-control border border-(--office-line) px-3 text-body text-(--office-primary) hover:bg-(--office-hover) focus-within:ring-2 focus-within:ring-(--office-focus) pointer-coarse:h-11';

export function CertificateGraphicChooser({ graphic }: { graphic: CertificateGraphic }) {
  const id = useId();
  const { choice } = graphic;
  return (
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        {...(graphic.problem ? { 'aria-describedby': `${id}-problem` } : {})}
        className="flex flex-col gap-1"
      >
        <span id={`${id}-label`} className="text-supporting text-(--office-muted)">
          Graphic
        </span>
        <label className={OPTION}>
          <input
            type="radio"
            name={`${id}-graphic`}
            checked={choice.kind === 'none'}
            onChange={() => graphic.choose({ kind: 'none' })}
            className={RADIO}
          />
          None
        </label>
        {graphic.kept.map((stamp) => {
          const src = graphic.pictures.get(stamp.picture.key) ?? null;
          return (
            <label key={stamp.id} className={OPTION}>
              <input
                type="radio"
                name={`${id}-graphic`}
                checked={choice.kind === 'kept' && choice.id === stamp.id}
                onChange={() => graphic.choose({ kind: 'kept', id: stamp.id })}
                className={RADIO}
              />
              <span className="flex h-12 w-32 items-center rounded-control bg-(--pdf-paper) p-1">
                {src ? (
                  <img
                    src={src}
                    alt={stamp.name}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  stamp.name
                )}
              </span>
            </label>
          );
        })}
        {choice.kind === 'picture' ? (
          <label className={OPTION}>
            <input type="radio" name={`${id}-graphic`} checked readOnly className={RADIO} />
            <span className="min-w-0 truncate">{choice.name}</span>
          </label>
        ) : null}
      </div>
      <label className={CHOOSE}>
        Choose a picture…
        <input
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            void graphic.pick(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
      </label>
      {graphic.problem ? (
        <p id={`${id}-problem`} role="alert" className="text-body text-(--office-error)">
          {graphic.problem}
        </p>
      ) : null}
    </div>
  );
}
