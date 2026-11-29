import { describe, expect, it } from 'vitest';
import type { ItemTypeDef } from '@livedoc/items';
import {
  ABUSE_REPORT_TYPE_LABEL,
  abuseReportCard,
  abuseReportReference,
  findAbuseReportType,
  type AbuseReportFiling,
} from './abuse-report-card';

// docs/specs/016-platform/abuse-reports.md "The Abuse Reports board".

const fullType: ItemTypeDef = {
  id: 'abuse-report',
  label: 'Abuse Report',
  newTitle: 'New abuse report',
  glyph: 'flag',
  color: '#b91c1c',
  fields: ['title', 'status', 'description'],
  custom: [
    { id: 'f-reason', label: 'Reason', kind: 'choice', options: ['Privacy or personal data'] },
    { id: 'f-loc', label: 'Location', kind: 'link' },
    { id: 'f-tab', label: 'Tab', kind: 'text' },
    { id: 'f-sel', label: 'Selection', kind: 'text' },
    { id: 'f-who', label: 'Notifier', kind: 'text' },
    { id: 'f-mail', label: 'email', kind: 'text' },
    { id: 'f-id', label: 'Identity', kind: 'text' },
    { id: 'f-good', label: 'Good faith', kind: 'text' },
    { id: 'f-dec', label: 'Decision', kind: 'longtext' },
  ],
};

const filing = (extra: Partial<AbuseReportFiling> = {}): AbuseReportFiling => ({
  documentId: 'doc_1',
  documentName: 'Quarterly notes',
  location: 'https://docs.nu/document/doc_1#t=tab-1',
  tabId: 'tab-1',
  selection: { from: 4, to: 19 },
  reason: 'privacy',
  explanation: 'This page publishes my home address and phone number.',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  identity: { kind: 'guest', id: 'g-1' },
  ...extra,
});

describe('findAbuseReportType', () => {
  it('finds the type by label, case apart', () => {
    expect(ABUSE_REPORT_TYPE_LABEL).toBe('Abuse Report');
    expect(findAbuseReportType([{ ...fullType, label: 'abuse report' }])?.id).toBe('abuse-report');
    expect(findAbuseReportType([{ ...fullType, label: 'Bug Report' }])).toBeUndefined();
  });
});

describe('abuseReportReference', () => {
  it('names a card AR-<number>', () => {
    expect(abuseReportReference(12)).toBe('AR-12');
  });
});

describe('abuseReportCard', () => {
  it('fills every field the type has, Decision left for the operator', () => {
    const card = abuseReportCard(filing(), fullType);
    expect(card).toEqual({
      type: 'abuse-report',
      fields: {
        title: 'Privacy or personal data: Quarterly notes',
        description: 'This page publishes my home address and phone number.',
        'f-reason': 'Privacy or personal data',
        'f-loc': 'https://docs.nu/document/doc_1#t=tab-1',
        'f-tab': 'tab-1',
        'f-sel': 'characters 4–19',
        'f-who': 'Ada Lovelace',
        'f-mail': 'ada@example.com',
        'f-id': 'Guest `g-1`',
        'f-good': 'Confirmed',
      },
    });
  });

  it('says an anonymous child sexual abuse material report is anonymous, leaving out what it lacks', () => {
    const card = abuseReportCard(
      filing({
        reason: 'child-abuse',
        name: undefined,
        email: undefined,
        tabId: undefined,
        selection: undefined,
        location: 'https://docs.nu/document/doc_1',
        identity: { kind: 'anonymous', id: null },
      }),
      fullType,
    );
    expect(card.fields).toEqual({
      title: 'Child sexual abuse material: Quarterly notes',
      description: 'This page publishes my home address and phone number.',
      'f-reason': 'Child sexual abuse material',
      'f-loc': 'https://docs.nu/document/doc_1',
      'f-mail': 'Anonymous (child sexual abuse material)',
      'f-id': 'Anonymous',
      'f-good': 'Confirmed',
    });
  });

  it('names an untitled document so', () => {
    expect(abuseReportCard(filing({ documentName: '  ' }), fullType).fields['title']).toBe(
      'Privacy or personal data: Untitled document',
    );
  });

  it('writes what the type has no field for into the description under its label', () => {
    const card = abuseReportCard(filing(), { ...fullType, custom: [] });
    expect(card.fields['description']).toBe(
      [
        'This page publishes my home address and phone number.',
        'Reason:\nPrivacy or personal data',
        'Location:\nhttps://docs.nu/document/doc_1#t=tab-1',
        'Tab:\ntab-1',
        'Selection:\ncharacters 4–19',
        'Notifier:\nAda Lovelace',
        'Email:\nada@example.com',
        'Identity:\nGuest `g-1`',
        'Good faith:\nConfirmed',
      ].join('\n\n'),
    );
  });
});
