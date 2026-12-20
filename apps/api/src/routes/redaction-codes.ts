// /api/redaction-codes (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): a person's sets of
// redaction codes, owner-scoped as custom stamps are, guests included (the owner is the X-Owner-Id header where there
// is no session token); the shipped sets given on the first read or make. Each refusal is named; a set of another
// owner reads as none. Logs never carry a set's name nor a code.
//   GET    /api/redaction-codes      the owner's sets, oldest first
//   POST   /api/redaction-codes      one made
//   PATCH  /api/redaction-codes/:id  renamed, or its codes replaced whole
//   DELETE /api/redaction-codes/:id  deleted
import { RedactionCodes } from '@livedoc/pdf-documents';
import {
  createRedactionCodeSet,
  deleteRedactionCodeSet,
  getRedactionCodeSet,
  giveShippedRedactionCodes,
  listRedactionCodeSets,
  updateRedactionCodeSet,
} from '../db';
import { json, noContent, notFound } from '../responses';
import { readBody, requireOwner, type RouteContext } from './context';

/** Each refusal of a redaction code set's, with its status. */
export const REDACTION_CODES_REFUSALS = {
  redaction_codes_invalid: 400,
  redaction_code_set_exists: 409,
  too_many_redaction_code_sets: 409,
  redaction_code_set_not_found: 404,
} as const;
export type RedactionCodesRefusalName = keyof typeof REDACTION_CODES_REFUSALS;

function refused(name: RedactionCodesRefusalName, owner: string): Response {
  console.warn(`[redaction-codes] refused reason=${name} owner=${owner}`);
  return json({ error: name }, { status: REDACTION_CODES_REFUSALS[name] });
}

/** The shipped sets, given where the owner was never given them. */
async function giveShipped(ctx: RouteContext, owner: string): Promise<void> {
  const given = await giveShippedRedactionCodes(
    ctx.env,
    owner,
    Date.now(),
    () => `codes-${crypto.randomUUID()}`,
  );
  if (given > 0) console.info(`[redaction-codes] shipped sets=${given}`);
}

async function make(ctx: RouteContext, owner: string): Promise<Response> {
  const body = await readBody(ctx);
  if (body instanceof Response) return body;
  const read = RedactionCodes.input(body);
  if (!read.ok) return refused(read.refusal, owner);
  if (await getRedactionCodeSet(ctx.env, read.value.id))
    return refused('redaction_code_set_exists', owner);
  await giveShipped(ctx, owner);
  const set = await createRedactionCodeSet(ctx.env, owner, read.value, Date.now());
  if (!set) return refused('too_many_redaction_code_sets', owner);
  console.info(`[redaction-codes] created id=${set.id} codes=${set.codes.length}`);
  return json({ set }, { status: 201 });
}

async function change(ctx: RouteContext, owner: string, id: string): Promise<Response> {
  const body = await readBody(ctx);
  if (body instanceof Response) return body;
  const read = RedactionCodes.patch(body);
  if (!read.ok) return refused(read.refusal, owner);
  await updateRedactionCodeSet(ctx.env, id, read.value, Date.now());
  const { set } = (await getRedactionCodeSet(ctx.env, id))!;
  console.info(`[redaction-codes] changed id=${id} codes=${set.codes.length}`);
  return json({ set });
}

export async function handleRedactionCodes(ctx: RouteContext): Promise<Response> {
  const { request, env, segments } = ctx;
  if (segments[1] !== 'redaction-codes' || segments.length > 3) return notFound();
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  if (segments.length === 2) {
    if (request.method === 'GET') {
      await giveShipped(ctx, owner);
      return json({ sets: await listRedactionCodeSets(env, owner) });
    }
    if (request.method === 'POST') return make(ctx, owner);
    return notFound();
  }
  const id = segments[2]!;
  const kept = await getRedactionCodeSet(env, id);
  if (!kept || kept.ownerId !== owner) return refused('redaction_code_set_not_found', owner);
  if (request.method === 'PATCH') return change(ctx, owner, id);
  if (request.method === 'DELETE') {
    await deleteRedactionCodeSet(env, id);
    console.info(`[redaction-codes] deleted id=${id}`);
    return noContent();
  }
  return notFound();
}
