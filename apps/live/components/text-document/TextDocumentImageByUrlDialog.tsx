'use client';

// Insert > Image > By URL (docs/specs/034-text-documents/objects.md "Inserting", docs/specs/009-elements/images.md "A
// picture by its address"): an address pasted, Insert (or Enter) asks the api for the picture, and the file it answers
// is handed over to be uploaded and placed as Upload from computer's; a refusal stays in the dialog, one line under
// the field.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { apiImageByUrl, type ImageByUrlRefusal } from '@/lib/api/images';
import { debugLog } from '@/lib/debug-log';

/** What a refusal says under the field (objects.md "Inserting", (default)). */
export const IMAGE_BY_URL_LINES: Record<ImageByUrlRefusal, string> = {
  url_refused: 'Use an https address of a picture.',
  host_refused: "That address can't be reached.",
  too_many_redirects: "That address can't be reached.",
  fetch_failed: "That address can't be reached.",
  unreachable: "That address can't be reached.",
  timeout: 'That address took too long to answer.',
  not_an_image: "That address isn't a PNG, JPEG, GIF or WebP picture.",
  rate_limited: 'Too many pictures by address: try again in a minute.',
  file_too_large: 'That picture is larger than 10 MB.',
  images_unavailable: "Image uploads aren't enabled on this deployment",
  not_enabled: "This deployment doesn't fetch pictures by address.",
};

const FIELD =
  'h-field w-full rounded-control border border-(--office-line) bg-transparent px-3 text-body text-(--office-ink) outline-none placeholder:text-(--office-muted) focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-invalid:border-(--office-error)';

type Phase =
  { state: 'idle' } | { state: 'fetching' } | { state: 'refused'; reason: ImageByUrlRefusal };

export function TextDocumentImageByUrlDialog({
  ownerId,
  onFetched,
  onClose,
}: {
  ownerId: string;
  // The picture's file, to upload into the gallery and place as Upload from computer's.
  onFetched: (file: File) => void;
  onClose: () => void;
}) {
  const [address, setAddress] = useState('');
  const [phase, setPhase] = useState<Phase>({ state: 'idle' });
  const lineId = useId();
  const fieldId = useId();
  const insert = async () => {
    const wanted = address.trim();
    if (!wanted || phase.state === 'fetching') return;
    setPhase({ state: 'fetching' });
    const got = await apiImageByUrl(ownerId, wanted);
    if (!got.ok) {
      debugLog('[text-document] image by url refused', { reason: got.reason });
      setPhase({ state: 'refused', reason: got.reason });
      return;
    }
    debugLog('[text-document] image by url fetched', { type: got.file.type, bytes: got.file.size });
    onFetched(got.file);
  };
  const refused = phase.state === 'refused';
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title="Insert image"
      primary={{
        label: phase.state === 'fetching' ? 'Inserting…' : 'Insert',
        onPress: () => void insert(),
        disabled: address.trim() === '' || phase.state === 'fetching',
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={fieldId} className="text-supporting text-(--office-muted)">
          Image URL
        </label>
        <input
          id={fieldId}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste URL of image…"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            if (refused) setPhase({ state: 'idle' });
          }}
          aria-invalid={refused || undefined}
          aria-describedby={lineId}
          className={FIELD}
        />
        <p
          id={lineId}
          role={refused ? 'alert' : 'status'}
          className={`min-h-icon-title text-supporting ${refused ? 'text-(--office-error)' : 'text-(--office-muted)'}`}
        >
          {refused
            ? IMAGE_BY_URL_LINES[phase.reason]
            : phase.state === 'fetching'
              ? 'Getting the picture…'
              : 'The picture is copied into your gallery; the address is not kept.'}
        </p>
      </div>
    </OfficeDialog>
  );
}
