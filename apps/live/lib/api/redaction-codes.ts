// Redaction code calls (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): list, make, change
// and delete a person's sets. Owner-scoped as custom stamps are; guests included (apiHeaders attaches the session token
// when signed in, else the X-Owner-Id header). A refusal is thrown as an ApiError whose `code` is its name.
import type {
  RedactionCodeSetInput,
  RedactionCodeSetPatch,
  RedactionCodeSetRecord,
} from '@livedoc/pdf-documents';
import { dedupeInFlight } from '../dedupe';
import { API_BASE, apiFetch, apiHeaders, expectOk, expectOkVoid } from './core';

async function _apiListRedactionCodeSets(ownerId: string): Promise<RedactionCodeSetRecord[]> {
  const res = await apiFetch(`${API_BASE}/redaction-codes`, { headers: await apiHeaders(ownerId) });
  const { sets } = await expectOk<{ sets: RedactionCodeSetRecord[] }>(res, 'list redaction codes');
  return sets;
}
export const apiListRedactionCodeSets = dedupeInFlight(
  _apiListRedactionCodeSets,
  (ownerId) => ownerId,
);

export async function apiCreateRedactionCodeSet(
  ownerId: string,
  input: RedactionCodeSetInput,
): Promise<RedactionCodeSetRecord> {
  const res = await apiFetch(`${API_BASE}/redaction-codes`, {
    method: 'POST',
    headers: await apiHeaders(ownerId, { body: true }),
    body: JSON.stringify(input),
  });
  const { set } = await expectOk<{ set: RedactionCodeSetRecord }>(res, 'create redaction codes');
  return set;
}

export async function apiUpdateRedactionCodeSet(
  ownerId: string,
  id: string,
  patch: RedactionCodeSetPatch,
): Promise<RedactionCodeSetRecord> {
  const res = await apiFetch(`${API_BASE}/redaction-codes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await apiHeaders(ownerId, { body: true }),
    body: JSON.stringify(patch),
  });
  const { set } = await expectOk<{ set: RedactionCodeSetRecord }>(res, 'update redaction codes');
  return set;
}

export async function apiDeleteRedactionCodeSet(ownerId: string, id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/redaction-codes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await apiHeaders(ownerId),
  });
  await expectOkVoid(res, 'delete redaction codes');
}
