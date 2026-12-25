// What a check returns before ordering: the finding without its severity, and where its primary
// subject sits for reading order (null reads first).

import type { LintCode } from '@livedoc/api-schema';
import type { ElementId, Point } from '@livedoc/document';
import type { LintContext } from '../context';
import type { LintLogger } from '../log';
import type { Crossings } from '../measures';

export type RawFinding = {
  code: LintCode;
  refs: string[];
  message: string;
  fix: string;
  at: Point | null;
};

export type CheckInput = LintContext & {
  crossings: Crossings | null;
  log: LintLogger;
  // Told by a check that ends before the tab does (collect), with the element it stopped at.
  stopped: (at: ElementId) => void;
  // The elements whose colours the write being linted set; every element when absent (a whole tab's lint).
  coloured?: ReadonlySet<string>;
};

export type Check = (input: CheckInput) => RawFinding[];
