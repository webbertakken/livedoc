// A PDF document's versions (docs/specs/035-pdf-documents/version-history.md "The api"): the list, one read whole,
// naming the current one or any, and restoring one. A Participant reads; only an Editor names and restores.
import type { ApiAction } from '@livedoc/api-schema';
import type {
  PdfVersionDto,
  PdfVersionListDto,
  PdfVersionReadDto,
  PdfVersionWriteDto,
} from '@livedoc/api-schema';
import { API_BASE, apiFetch, apiHeaders, expectOk } from './core';
import type { PdfDocumentScope } from './pdf-documents';
import type { VersionAuthorLabel } from './text-document-versions';

const versions = (scope: PdfDocumentScope, versionId?: string) =>
  `${API_BASE}/documents/${encodeURIComponent(scope.documentId)}/pdf-documents/${encodeURIComponent(scope.tabId)}/versions${
    versionId === undefined ? '' : `/${encodeURIComponent(versionId)}`
  }`;

async function call<T>(
  scope: PdfDocumentScope,
  url: string,
  what: ApiAction,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
  body?: unknown,
): Promise<T> {
  const headers = await apiHeaders(scope.ownerId, { share: scope.shareCode });
  const res = await apiFetch(url, {
    method,
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return expectOk<T>(res, what);
}

/** Every version of the PDF tab, newest first, with the term it is in now. */
export function apiListPdfVersions(scope: PdfDocumentScope): Promise<PdfVersionListDto> {
  return call(scope, versions(scope), 'PDF versions');
}

/** One version read whole: its snapshot, the one before it, who wrote what, and an earlier term's changes. */
export function apiReadPdfVersion(
  scope: PdfDocumentScope,
  versionId: string,
): Promise<PdfVersionReadDto> {
  return call(scope, versions(scope, versionId), 'PDF version');
}

/** Names the current version: the newest when nothing changed since it, else a version of now. */
export async function apiNameCurrentPdfVersion(
  scope: PdfDocumentScope,
  name: string,
  author?: VersionAuthorLabel,
): Promise<PdfVersionDto> {
  const answer = await call<PdfVersionWriteDto>(
    scope,
    versions(scope),
    'PDF version name',
    'POST',
    {
      name,
      ...(author ? { author } : {}),
    },
  );
  return answer.version;
}

/** Names, renames or (with an empty name) unnames one version. */
export async function apiNamePdfVersion(
  scope: PdfDocumentScope,
  versionId: string,
  name: string,
  author?: VersionAuthorLabel,
): Promise<PdfVersionDto> {
  const answer = await call<PdfVersionWriteDto>(
    scope,
    versions(scope, versionId),
    'PDF version name',
    'PUT',
    { name, ...(author ? { author } : {}) },
  );
  return answer.version;
}

/** Restores one version; answers the version of the result. */
export async function apiRestorePdfVersion(
  scope: PdfDocumentScope,
  versionId: string,
  author?: VersionAuthorLabel,
): Promise<PdfVersionDto> {
  const answer = await call<PdfVersionWriteDto>(
    scope,
    versions(scope, versionId),
    'PDF version restore',
    'POST',
    author ? { author } : {},
  );
  return answer.version;
}
