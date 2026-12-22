// /api/header-footer-presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): a person's header and footer
// presets, owner-scoped as custom stamps are, guests included (the owner is the X-Owner-Id header where there is no
// session token). Each refusal is named; a preset of another owner reads as none. Logs never carry a preset's name
// nor its words.
//   GET    /api/header-footer-presets      the owner's presets, oldest first
//   POST   /api/header-footer-presets      one made
//   DELETE /api/header-footer-presets/:id  deleted
import { HeaderFooterPresets } from '@livedoc/pdf-documents';
import {
  createHeaderFooterPreset,
  deleteHeaderFooterPreset,
  getHeaderFooterPresetOwner,
  listHeaderFooterPresets,
} from '../db';
import { json, noContent, notFound } from '../responses';
import { readBody, requireOwner, type RouteContext } from './context';

/** Each refusal of a header and footer preset's, with its status. */
export const HEADER_FOOTER_PRESETS_REFUSALS = {
  header_footer_preset_invalid: 400,
  header_footer_preset_exists: 409,
  too_many_header_footer_presets: 409,
  header_footer_preset_not_found: 404,
} as const;
export type HeaderFooterPresetsRefusalName = keyof typeof HEADER_FOOTER_PRESETS_REFUSALS;

function refused(name: HeaderFooterPresetsRefusalName, owner: string): Response {
  console.warn(`[header-footer-presets] refused reason=${name} owner=${owner}`);
  return json({ error: name }, { status: HEADER_FOOTER_PRESETS_REFUSALS[name] });
}

async function make(ctx: RouteContext, owner: string): Promise<Response> {
  const body = await readBody(ctx);
  if (body instanceof Response) return body;
  const read = HeaderFooterPresets.input(body);
  if (!read.ok) return refused(read.refusal, owner);
  if (await getHeaderFooterPresetOwner(ctx.env, read.value.id))
    return refused('header_footer_preset_exists', owner);
  if (HeaderFooterPresets.named(await listHeaderFooterPresets(ctx.env, owner), read.value.name))
    return refused('header_footer_preset_exists', owner);
  const preset = await createHeaderFooterPreset(ctx.env, owner, read.value, Date.now());
  if (!preset) return refused('too_many_header_footer_presets', owner);
  console.info(`[header-footer-presets] created id=${preset.id}`);
  return json({ preset }, { status: 201 });
}

export async function handleHeaderFooterPresets(ctx: RouteContext): Promise<Response> {
  const { request, env, segments } = ctx;
  if (segments[1] !== 'header-footer-presets' || segments.length > 3) return notFound();
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  if (segments.length === 2) {
    if (request.method === 'GET')
      return json({ presets: await listHeaderFooterPresets(env, owner) });
    if (request.method === 'POST') return make(ctx, owner);
    return notFound();
  }
  const id = segments[2]!;
  if ((await getHeaderFooterPresetOwner(env, id)) !== owner)
    return refused('header_footer_preset_not_found', owner);
  if (request.method === 'DELETE') {
    await deleteHeaderFooterPreset(env, id);
    console.info(`[header-footer-presets] deleted id=${id}`);
    return noContent();
  }
  return notFound();
}
