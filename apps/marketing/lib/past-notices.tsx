// The status page's past notices (docs/specs/019-marketing/marketing-site.md "Past notices").
import type { ReactNode } from 'react';
import { CONTACT_FORM_URL } from '@livedoc/ui';

// A resolved incident, kept so anyone who worked in LiveDoc then can learn what happened
// (docs/specs/019-marketing/marketing-site.md "Past notices"). Newest first.
export type PastNotice = {
  id: string;
  title: string;
  resolved: { iso: string; words: string };
  body: ReactNode;
};

const LINK = 'underline hover:text-slate-800 dark:hover:text-slate-100';

export const PAST_NOTICES: PastNotice[] = [
  {
    id: 'spreadsheet-edits-before-leaving',
    title: 'Spreadsheet edits made just before leaving a page',
    resolved: { iso: '2026-11-30', words: '30 November 2026' },
    body: (
      <>
        Between 9 October and 30 November 2026, an edit to a spreadsheet, or to a sheet on a Plan
        board, could be lost if it had not yet reached LiveDoc when the page was closed, reloaded or
        left. That could happen to an edit made within about a second of leaving, to the last edits
        of a quick burst, or to edits made while offline or while saving was failing: they were held
        only in the open page. This is fixed. Edits not yet sent are now kept in your browser and
        sent the next time the spreadsheet opens, the page sends what it holds as you leave and asks
        before you go while anything is unsent, and the title row shows the save status:
        &ldquo;Saving&hellip;&rdquo;, &ldquo;All changes saved&rdquo;, &ldquo;Offline: changes are
        kept in this browser&rdquo; or &ldquo;Can&rsquo;t save: we keep trying&rdquo;. We
        can&rsquo;t tell which spreadsheets were affected, because the lost edits never reached us;
        if one you worked on in that time misses a recent change, we&rsquo;re sorry, and the{' '}
        <a href={CONTACT_FORM_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
          contact form
        </a>{' '}
        is open if you&rsquo;d like help.
      </>
    ),
  },
];
