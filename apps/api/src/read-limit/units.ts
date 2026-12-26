// Counting what something costs in units on one of Cloudflare's rate limiters, which count calls alone
// (docs/specs/016-platform/read-limit.md): each unit is a call.

export type UnitLimiter = { limit: (input: { key: string }) => Promise<{ success: boolean }> };

/** Takes `units` for `key`; false where they are not there. A limiter that fails stops nobody: it must not be what
 * takes the api down. */
export async function takeUnits(
  limiter: UnitLimiter,
  key: string,
  units: number,
  tag: string,
): Promise<boolean> {
  try {
    const taken = await Promise.all(Array.from({ length: units }, () => limiter.limit({ key })));
    return taken.every(({ success }) => success);
  } catch (err) {
    console.error(`${tag} count_failed`, err);
    return true;
  }
}

const REMEMBERED_MAX = 5_000;

/**
 * What things last cost, by this isolate: taken before the next of the same, so that those sent all at once are held
 * by what they cost and not only those after the first has answered. Forgotten whole when it is full.
 */
export class LastUnits {
  private readonly units = new Map<string, number>();

  of(what: string): number {
    return this.units.get(what) ?? 0;
  }

  note(what: string, units: number): void {
    if (this.units.size >= REMEMBERED_MAX) this.units.clear();
    if (units > 0) this.units.set(what, units);
    else this.units.delete(what);
  }

  forget(): void {
    this.units.clear();
  }
}
