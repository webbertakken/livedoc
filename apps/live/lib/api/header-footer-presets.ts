// Header and footer preset calls (docs/specs/035-pdf-documents/document-tools.md "Presets"): list, keep and delete a
// person's presets. Owner-scoped as custom stamps are; guests included (apiHeaders attaches the session token when
// signed in, else the X-Owner-Id header). A refusal is thrown as an ApiError whose `code` is its name.
import type { HeaderFooterPresetInput, HeaderFooterPresetRecord } from '@livedoc/pdf-documents';
import { dedupeInFlight } from '../dedupe';
import { API_BASE, apiFetch, apiHeaders, expectOk, expectOkVoid } from './core';

async function _apiListHeaderFooterPresets(ownerId: string): Promise<HeaderFooterPresetRecord[]> {
  const res = await apiFetch(`${API_BASE}/header-footer-presets`, {
    headers: await apiHeaders(ownerId),
  });
  const { presets } = await expectOk<{ presets: HeaderFooterPresetRecord[] }>(
    res,
    'list header and footer presets',
  );
  return presets;
}
export const apiListHeaderFooterPresets = dedupeInFlight(
  _apiListHeaderFooterPresets,
  (ownerId) => ownerId,
);

export async function apiCreateHeaderFooterPreset(
  ownerId: string,
  input: HeaderFooterPresetInput,
): Promise<HeaderFooterPresetRecord> {
  const res = await apiFetch(`${API_BASE}/header-footer-presets`, {
    method: 'POST',
    headers: await apiHeaders(ownerId, { body: true }),
    body: JSON.stringify(input),
  });
  const { preset } = await expectOk<{ preset: HeaderFooterPresetRecord }>(
    res,
    'create header and footer preset',
  );
  return preset;
}

export async function apiDeleteHeaderFooterPreset(ownerId: string, id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/header-footer-presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await apiHeaders(ownerId),
  });
  await expectOkVoid(res, 'delete header and footer preset');
}
