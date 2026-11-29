// The words of Report abuse (docs/specs/016-platform/abuse-reports.md "The form"), each once.
export const ABUSE_REPORT_COPY = {
  title: 'Report abuse',
  intro:
    'Tell us about illegal content in this document. We review every report and tell you what we decide.',
  where: 'Where',
  thisDocument: 'This document',
  tab: (name: string) => `Tab: ${name}`,
  onlyThisTab: 'Only this tab',
  selectedText: 'The selected text',
  copiedNothing:
    'Nothing of the document is copied into the report: the link, the tab and where the selection is name where it is.',
  reason: 'Reason',
  chooseReason: 'Choose a reason',
  explanation: 'Why is it illegal?',
  explanationHint:
    'Explain why you believe this content is illegal, and under which law if you know.',
  name: 'Your name',
  email: 'Your email',
  anonymous: 'You may report this anonymously.',
  statement:
    'I believe in good faith that the information and allegations in this report are accurate and complete.',
  send: 'Send report',
  sending: 'Sending…',
  received: 'Report received',
  reference: (reference: string) => `Reference: ${reference}.`,
  stored: 'Your report is saved and will be reviewed.',
  emailed: (email: string) => `We have sent a confirmation to ${email}.`,
  done: 'Done',
  rateLimited: 'You have sent several reports just now. Try again later.',
  failed: 'Sending failed. Please try again.',
  // What a field still needs, said under it once Send report is pressed.
  needs: {
    reason: 'Choose a reason.',
    explanationShort: (min: number) => `Write at least ${min} characters.`,
    explanationLong: (max: number) => `Write at most ${max.toLocaleString('en-GB')} characters.`,
    name: 'Enter your name.',
    nameLong: (max: number) => `Use at most ${max} characters.`,
    email: 'Enter your email address.',
    emailInvalid: 'Enter an email address like name@example.com.',
    statement: 'Confirm the statement to send the report.',
  },
} as const;
