'use client';

// What a signature or a time stamp will cover (docs/specs/035-pdf-documents/signing.md "Certificate signatures": What
// it covers): a list labelled by its heading, a line each.
import { useId } from 'react';
import type { SigningCover } from '@livedoc/pdf-documents';
import { coverLines } from '@/lib/pdf-document/certificate-signing-copy';

export function SigningCoverList({ cover }: { cover: SigningCover }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={`${id}-cover`} className="text-supporting text-(--office-muted)">
        What it covers
      </span>
      <ul
        aria-labelledby={`${id}-cover`}
        className="m-0 flex list-none flex-col gap-0.5 p-0 text-body"
      >
        {coverLines(cover).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
