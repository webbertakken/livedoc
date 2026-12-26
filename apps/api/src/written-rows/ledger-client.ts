// The way to a payer's counter (docs/specs/016-platform/written-rows.md "When the counter cannot be asked").
import type { Env } from '../types';
import type { Taken, TakenFor } from './ledger';
import { Payer } from './payer';

/** How long a payer waits when its counter could not be asked. */
export const UNREACHED_PAUSE_MS = 30_000;

export type RowLedger = {
  take(payer: Payer, rows: number, takenFor: TakenFor): Promise<Taken>;
  /** `held` rows are free again, `written` were written. Answers whether the counter heard it. */
  settle(payer: Payer, held: number, written: number): Promise<boolean>;
  /** `rows` spent on what goes on past a ceiling: counted whatever the answer, which says whether more may be. */
  spend(payer: Payer, rows: number): Promise<Taken>;
};

/** Null on a host without the binding, which counts nothing and stops nobody. */
export function rowLedger(env: Pick<Env, 'WRITTEN_ROWS_LEDGER'>): RowLedger | null {
  const ledgers = env.WRITTEN_ROWS_LEDGER;
  if (!ledgers) return null;
  const of = (payer: Payer) => ledgers.get(ledgers.idFromName(Payer.write(payer)));
  const asked = async (payer: Payer, question: () => Promise<Taken>): Promise<Taken> => {
    try {
      return await question();
    } catch (error) {
      const goes = Payer.goesOnUncounted(payer);
      console.error('[written-rows] ledger.unreached', { group: payer.group, goes }, error);
      return goes ? { ok: true } : { ok: false, until: Date.now() + UNREACHED_PAUSE_MS };
    }
  };
  return {
    take: (payer, rows, takenFor) =>
      asked(payer, () => of(payer).take(Payer.write(payer), rows, takenFor)),
    spend: (payer, rows) => asked(payer, () => of(payer).spend(Payer.write(payer), rows)),
    settle: async (payer, held, written) => {
      if (held === 0 && written === 0) return true;
      try {
        await of(payer).settle(Payer.write(payer), held, written);
        return true;
      } catch (error) {
        console.error(
          '[written-rows] ledger.unsettled',
          { group: payer.group, held, written },
          error,
        );
        return false;
      }
    },
  };
}
