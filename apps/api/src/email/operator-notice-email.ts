// The operator's notice (docs/specs/014-identity/transactional-email.md "Operator notice"): the product tells the owner of
// its Bug Tracker, in plain words, something about itself that needs a person. Transactional for the operator.
import type { Env } from '../types';
import { escapeHtml, shell, type RenderedEmail } from './templates';

export type OperatorNotice = {
  readonly subject: string;
  /** What happened, one sentence. */
  readonly what: string;
  /** What is known of it, and what may be done. */
  readonly points: readonly string[];
};

const FOOTER =
  'You’re receiving this because you own this LiveDoc host’s Bug Tracker, and this host has something to tell you.';

export function operatorNoticeEmail(
  env: Env,
  notice: OperatorNotice,
): RenderedEmail & { kind: 'OperatorNotice' } {
  return {
    kind: 'OperatorNotice',
    subject: notice.subject,
    html: shell(env, {
      heading: escapeHtml(notice.subject),
      intro: escapeHtml(notice.what),
      points: notice.points.map(escapeHtml),
      footer: FOOTER,
    }),
    text: [notice.what, '', ...notice.points.map((point) => `- ${point}`), '', FOOTER].join('\n'),
  };
}
