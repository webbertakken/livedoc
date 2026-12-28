import { describe, expect, it } from 'vitest';
import { apiErrorTypes, reflexEvent } from './reflex-events';

// Our own events in the words that Reflex takes (docs/specs/017-telemetry/reflex.md "Events").

describe('reflexEvent', () => {
  it('tells an event as it is, and names the lack of a type', () => {
    expect(reflexEvent('Element', 'Added', 'Square')).toEqual(['Element', 'Added', 'Square']);
    expect(reflexEvent('Session', 'SignedUp')).toEqual(['Session', 'SignedUp', 'Plain']);
    expect(reflexEvent('Session', 'SignedUp', null)).toEqual(['Session', 'SignedUp', 'Plain']);
  });

  it('leaves out a page view, which a visit tells by itself', () => {
    expect(reflexEvent('Page', 'View', '/document')).toBeNull();
  });

  it.each([
    'Uncaught.Document.TypeError',
    'UnhandledRejection.Help.Other',
    'Render.Canvas.TypeError',
    'DocumentLoad.Error',
  ])('leaves out %s, which is told as the error itself', (type) => {
    expect(reflexEvent('Error', 'Client', type)).toBeNull();
  });

  it.each([
    ['Client', 'RealtimeResync', 'RealtimeResync'],
    ['Warning', 'DocumentLoad.Slow', 'DocumentLoad.Slow'],
    ['Api', 'Http403.SaveTab.Forbidden', 'Http403.SaveTab'],
    ['Api', 'Http418.SaveTab', 'Http4xx.SaveTab'],
    ['Api', 'Http520.SaveTab', 'Http5xx.SaveTab'],
    ['Api', 'Network.Put.Documents.Tabs', 'Network.Put.Documents'],
    ['Api', 'Confined.Get.Documents.Workbook.Link', 'Confined.Get.Documents'],
    ['Api', 'Auth.NoSessionToken', 'Auth.NoSessionToken'],
  ] as const)('tells Error·%s·%s as %s', (action, type, told) => {
    expect(reflexEvent('Error', action, type)).toEqual(['Error', action, told]);
  });
});

describe('apiErrorTypes', () => {
  it('holds whatever a failed request comes to', () => {
    const told = new Set(apiErrorTypes().map((type) => reflexEvent('Error', 'Api', type)?.[2]));

    for (const type of [
      'Http403.SaveTab.Forbidden',
      'Http599.ResolveTeamInviteLink',
      'Http451.PDFVersionRestore',
      'Network.Delete.Documents.Tabs',
      'Network.Get.Unknown',
    ])
      expect(told).toContain(reflexEvent('Error', 'Api', type)?.[2]);
  });
});
