// Emails sent by the api worker, one chart per template (docs/specs/017-telemetry/telemetry.md, docs/specs/014-identity/transactional-email.md).
// Part of the metric catalogue: import from ../metric-catalogue.

import type { Metric, MetricStack, Rising } from '../metric-series';

// Emails sent, one per template (docs/specs/014-identity/transactional-email.md), by the `kind` the api worker
// reports on `Email·Sent`. The kind only, never a recipient. Grouped the way
// the templates are: the onboarding series and nudges, then notifications
// about other people's activity, then account notices. `metric-series.test`
// fails if a template has no chart here, so the Emails Sent stack's total can
// never quietly miss one.
const email = (type: string, title: string, blurb: string, rising?: Rising): Metric => ({
  category: 'Email',
  action: 'Sent',
  type,
  title,
  blurb,
  rising,
});

export const WELCOME_EMAILS = email(
  'Welcome',
  'Welcome Emails',
  'Sent on sign-up, the first of the onboarding series.',
);

export const WEEK1_EMAILS = email(
  'Week1',
  'Week 1 Emails',
  'Onboarding, a week after sign-up: finding your way around the Explorer.',
);

export const WEEK2_EMAILS = email(
  'Week2',
  'Week 2 Emails',
  'Onboarding, two weeks after sign-up: bringing your team onto the canvas.',
);

export const ACTIVATION_EMAILS = email(
  'Activation',
  'Activation Nudges',
  'A new account with no documents yet, about three days after sign-up.',
  'neutral',
);

export const WIN_BACK_EMAILS = email(
  'WinBack',
  'Win-Back Emails',
  'An account that has gone quiet for about four weeks.',
  'neutral',
);

export const MILESTONE_EMAILS = email(
  'Milestone',
  'Milestone Emails',
  'An owner reached their tenth document. Sent once per account.',
);

export const FIRST_SHARE_EMAILS = email(
  'FirstShare',
  'First Share Emails',
  'An owner created their first-ever share link. Sent once per account.',
);

export const TEAM_INVITE_EMAILS = email(
  'TeamInvite',
  'Team Invites',
  'Read against Teams / Members Added on the Collaboration tab for invite conversion.',
);

// docs/specs/013-workspace/teams.md "Reminders and expiry": the follow-ups to an invite nobody answered.
export const TEAM_INVITE_REMINDER_1_EMAILS = email(
  'TeamInviteReminder1',
  'Invite Reminders, Day 1',
  'The first follow-up to a team invite nobody has answered, a day after it was sent.',
  'neutral',
);

export const TEAM_INVITE_REMINDER_2_EMAILS = email(
  'TeamInviteReminder2',
  'Invite Reminders, Week 1',
  'The second follow-up, a week after the invite.',
  'neutral',
);

export const TEAM_INVITE_REMINDER_3_EMAILS = email(
  'TeamInviteReminder3',
  'Invite Reminders, Week 3',
  'The last follow-up, three weeks in. The invite expires a week later.',
  'neutral',
);

export const INVITEE_WAITING_EMAILS = email(
  'InviteeWaiting',
  'Waiting for Invitees',
  'Someone with an unanswered invite told that a team has something for them.',
);

export const INVITE_RESPONSE_EMAILS = email(
  'InviteResponse',
  'Invite Responses',
  "A team's admins told that an invitee accepted or declined.",
);

export const DOCUMENT_JOINED_EMAILS = email(
  'DocumentJoined',
  'Document Joined Emails',
  'An owner told that someone opened one of their shared documents for the first time.',
);

export const COMMENT_EMAILS = email(
  'CommentNotification',
  'Comment Notifications',
  'An owner told someone commented on their document. At most one per document in a burst.',
);

export const ACTION_EMAILS = email(
  'ActionAssigned',
  'Action Notifications',
  'A teammate was emailed about work assigned to them.',
);

export const MENTION_EMAILS = email(
  'Mentioned',
  'Mention Notifications',
  'A teammate was emailed because someone @-mentioned them in a comment.',
);

// docs/specs/034-text-documents/review.md "Notifications".
export const TEXT_DOCUMENT_COMMENT_EMAILS = email(
  'TextDocumentComments',
  'Text Document Comment Emails',
  'Someone was emailed the new comments of a text document, as its Notification settings ask. At most one per document in a 15-minute window.',
);

export const TEXT_DOCUMENT_EDIT_EMAILS = email(
  'TextDocumentEdits',
  'Text Document Change Emails',
  'Someone was emailed what others added to or removed from a text document, as its Notification settings ask. At most one per document in a 15-minute window.',
);

export const TEXT_DOCUMENT_COMMENT_AND_EDIT_EMAILS = email(
  'TextDocumentCommentsAndEdits',
  'Text Document Comment and Change Emails',
  'Someone was emailed both the new comments of a text document and what others changed in it, in one email. At most one per document in a 15-minute window.',
);

// docs/specs/029-sheets/settings.md "Notification rules".
export const SPREADSHEET_CHANGE_EMAILS = email(
  'SpreadsheetChanges',
  'Spreadsheet Change Emails',
  'Someone was emailed who changed a spreadsheet and where, as their Notification Rules ask: right away (5 minutes after the first change) or in a daily digest.',
);

export const SPREADSHEET_FORM_RESPONSE_EMAILS = email(
  'SpreadsheetFormResponses',
  'Spreadsheet Form Response Emails',
  'Someone was emailed the form responses a spreadsheet received, as their Notification Rules ask.',
);

export const SPREADSHEET_CHANGE_AND_FORM_RESPONSE_EMAILS = email(
  'SpreadsheetChangesAndFormResponses',
  'Spreadsheet Change and Form Response Emails',
  'Someone was emailed both who changed a spreadsheet and the form responses it received, in one email.',
);

// docs/specs/030-forms/forms.md "Hearing about responses".
export const FORM_RESPONSE_EMAILS = email(
  'FormResponse',
  'Form Response Notifications',
  'An owner told someone filled in one of their forms. At most one per form in a burst.',
);

export const FORM_SUSPENDED_EMAILS = email(
  'FormSuspended',
  'Form Suspended Emails',
  'An owner told their form link was suspended after reports from respondents.',
  'bad',
);

export const TOKEN_EXPIRING_EMAILS = email(
  'TokenExpiring',
  'Token Expiry Warnings',
  'An API token is within a week of its six-month expiry. Once per token.',
  'neutral',
);

export const ACCOUNT_DELETED_EMAILS = email(
  'AccountDeleted',
  'Account Deleted Emails',
  'The confirmation sent after someone deletes their account.',
  'bad',
);

export const SIGN_IN_CODE_EMAILS = email(
  'SignInCode',
  'Sign-in Codes',
  'A code sent to sign in or create an account with an email address.',
  'neutral',
);

// docs/specs/016-platform/worker-issues.md "The email": the operator told a worker error appeared or came back.
export const WORKER_ISSUE_EMAILS = email(
  'WorkerIssue',
  'Worker Issue Emails',
  'The operator told a new kind of server error appeared, or came back after a quiet spell. At most 10 an hour.',
  'bad',
);

// docs/specs/016-platform/written-rows.md "Webber hears of it": the host tells its operator something about itself.
export const OPERATOR_NOTICE_EMAILS = email(
  'OperatorNotice',
  'Operator Notice Emails',
  'The operator told something about the host itself, such as a daily ceiling being reached or its database being overloaded.',
  'bad',
);

// docs/specs/016-platform/abuse-reports.md "Filing" step 7: a notifier's receipt for an abuse report.
export const ABUSE_REPORT_RECEIPT_EMAILS = email(
  'AbuseReportReceipt',
  'Abuse Report Receipts',
  'The receipt sent to someone who reported illegal content and gave an email address.',
  'neutral',
);

export const EMAIL_KIND_METRICS: readonly Metric[] = [
  WELCOME_EMAILS,
  WEEK1_EMAILS,
  WEEK2_EMAILS,
  ACTIVATION_EMAILS,
  WIN_BACK_EMAILS,
  MILESTONE_EMAILS,
  FIRST_SHARE_EMAILS,
  TEAM_INVITE_EMAILS,
  TEAM_INVITE_REMINDER_1_EMAILS,
  TEAM_INVITE_REMINDER_2_EMAILS,
  TEAM_INVITE_REMINDER_3_EMAILS,
  INVITEE_WAITING_EMAILS,
  INVITE_RESPONSE_EMAILS,
  DOCUMENT_JOINED_EMAILS,
  COMMENT_EMAILS,
  ACTION_EMAILS,
  MENTION_EMAILS,
  TEXT_DOCUMENT_COMMENT_EMAILS,
  TEXT_DOCUMENT_EDIT_EMAILS,
  TEXT_DOCUMENT_COMMENT_AND_EDIT_EMAILS,
  SPREADSHEET_CHANGE_EMAILS,
  SPREADSHEET_FORM_RESPONSE_EMAILS,
  SPREADSHEET_CHANGE_AND_FORM_RESPONSE_EMAILS,
  FORM_RESPONSE_EMAILS,
  FORM_SUSPENDED_EMAILS,
  TOKEN_EXPIRING_EMAILS,
  ACCOUNT_DELETED_EMAILS,
  SIGN_IN_CODE_EMAILS,
  WORKER_ISSUE_EMAILS,
  OPERATOR_NOTICE_EMAILS,
  ABUSE_REPORT_RECEIPT_EMAILS,
];

export const EMAILS_SENT: MetricStack = {
  rising: 'neutral',
  stack: true,
  title: 'Emails Sent',
  blurb:
    'Every transactional and lifecycle email that left the worker, one chart per template. The kind only, never a recipient.',
  members: [...EMAIL_KIND_METRICS],
};
