'use client';

// Help > Report abuse (docs/specs/016-platform/abuse-reports.md "The form"): the DSA Art. 16(2) notice over the
// document: where the content is, the reason and why it is illegal, the notifier's name and email (optional for child
// sexual abuse material) and the good-faith statement; then the receipt on screen (Art. 16(4)), or the reason it
// failed with every field kept. Loaded on the first opening (AbuseReportProvider). Nothing of the document is copied.
import { useId, useRef, useState, type ReactNode } from 'react';
import {
  ABUSE_REPORT_LIMITS,
  ABUSE_REPORT_REASONS,
  ANONYMOUS_ABUSE_REASON,
  type AbuseReason,
} from '@livedoc/api-schema';
import { Button } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { ABUSE_REPORT_COPY as COPY } from '@/lib/abuse-report/copy';
import {
  abuseReportFormNeeds,
  abuseReportSubmissionOf,
  EMPTY_ABUSE_REPORT_FORM,
  type AbuseReportField,
  type AbuseReportForm,
  type AbuseReportPlace,
} from '@/lib/abuse-report/form';
import { sendAbuseReport, type AbuseReportSendResult } from '@/lib/abuse-report/send';
import { apiFetch, apiHeaders } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';
import { getGuestSelfId } from '@/lib/local-identity';
import { track } from '@/lib/telemetry';

const FIELD =
  'h-field w-full rounded-control border border-(--office-line) bg-transparent px-3 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-invalid:border-(--office-error)';
const AREA = `${FIELD} h-auto min-h-28 py-2 [field-sizing:content] max-h-72`;
const CHECK = 'size-icon-row shrink-0 accent-(--office-primary)';
const LABEL = 'text-supporting text-(--office-muted)';
const NEED = 'text-supporting text-(--office-error)';

type Sent = Extract<AbuseReportSendResult, { kind: 'filed' | 'stored' }>;
type Phase =
  | { kind: 'editing'; error: string | null }
  | { kind: 'sending' }
  | { kind: 'sent'; result: Sent; email: string };

const FAILURES = { rate_limited: COPY.rateLimited, failed: COPY.failed } as const;

function Receipt({
  sent,
  onClose,
}: {
  sent: Extract<Phase, { kind: 'sent' }>;
  onClose: () => void;
}) {
  const focusOnMount = (node: HTMLDivElement | null) => node?.focus();
  const { result, email } = sent;
  return (
    <div
      ref={focusOnMount}
      tabIndex={-1}
      role="status"
      className="flex flex-col gap-2 outline-none"
    >
      <p className="text-panel-title">{COPY.received}</p>
      <p className="text-body">
        {result.kind === 'filed' ? COPY.reference(result.reference) : COPY.stored}
      </p>
      {result.emailed && email ? <p className="text-body">{COPY.emailed(email)}</p> : null}
      <div className="flex justify-end pt-2">
        <Button onClick={onClose}>{COPY.done}</Button>
      </div>
    </div>
  );
}

// One field's label, its control and what it still needs, tied together for assistive technology.
function Field({
  id,
  label,
  need,
  children,
}: {
  id: string;
  label: ReactNode;
  need: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children}
      {need ? (
        <p id={`${id}-need`} className={NEED}>
          {need}
        </p>
      ) : null}
    </div>
  );
}

// Where the content is: the link read-only, the tab and the selection each a choice.
function Where({
  place,
  form,
  set,
}: {
  place: AbuseReportPlace;
  form: AbuseReportForm;
  set: (patch: Partial<AbuseReportForm>) => void;
}) {
  const linkId = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-panel-title">{COPY.where}</legend>
      <label htmlFor={linkId} className={LABEL}>
        {COPY.thisDocument}
      </label>
      <input id={linkId} readOnly value={place.link} className={FIELD} />
      {place.tab ? (
        <label className="flex items-center gap-3 text-body">
          <input
            type="checkbox"
            className={CHECK}
            checked={form.onlyTab}
            onChange={(e) => set({ onlyTab: e.target.checked })}
          />
          {COPY.onlyThisTab} ({COPY.tab(place.tab.name)})
        </label>
      ) : null}
      {place.selection ? (
        <label className="flex items-center gap-3 text-body">
          <input
            type="checkbox"
            className={CHECK}
            checked={form.withSelection}
            onChange={(e) => set({ withSelection: e.target.checked })}
          />
          {COPY.selectedText}
        </label>
      ) : null}
      <p className={LABEL}>{COPY.copiedNothing}</p>
    </fieldset>
  );
}

export function AbuseReportDialog({
  place,
  onClose,
}: {
  place: AbuseReportPlace;
  onClose: () => void;
}) {
  const [form, setForm] = useState<AbuseReportForm>(EMPTY_ABUSE_REPORT_FORM);
  const [phase, setPhase] = useState<Phase>({ kind: 'editing', error: null });
  // What each field still needs, shown once Send report has been pressed.
  const [shown, setShown] = useState(false);
  const body = useRef<HTMLDivElement | null>(null);
  const id = useId();
  const ids = {
    reason: `${id}-reason`,
    explanation: `${id}-explanation`,
    hint: `${id}-hint`,
    count: `${id}-count`,
    name: `${id}-name`,
    email: `${id}-email`,
    goodFaith: `${id}-good-faith`,
  };
  const set = (patch: Partial<AbuseReportForm>) => setForm((f) => ({ ...f, ...patch }));
  const needs = shown ? abuseReportFormNeeds(form) : {};
  const anonymous = form.reason === ANONYMOUS_ABUSE_REASON;
  const invalid = (field: AbuseReportField) =>
    needs[field] ? { 'aria-invalid': true, 'aria-describedby': `${ids[field]}-need` } : {};

  const send = async () => {
    if (phase.kind === 'sending') return;
    const missing = Object.keys(abuseReportFormNeeds(form)) as AbuseReportField[];
    if (missing.length > 0) {
      setShown(true);
      debugLog('[abuse-reports] form.incomplete', { fields: missing });
      requestAnimationFrame(() =>
        body.current?.querySelector<HTMLElement>(`#${ids[missing[0]!]}`)?.focus(),
      );
      return;
    }
    setPhase({ kind: 'sending' });
    const result = await sendAbuseReport(abuseReportSubmissionOf(form, place), {
      fetcher: apiFetch,
      identity: async () =>
        (await apiHeaders(getGuestSelfId() ?? '', { share: place.shareCode })) as Record<
          string,
          string
        >,
      shareCode: place.shareCode,
    });
    if (result.kind === 'failed') {
      setPhase({ kind: 'editing', error: FAILURES[result.reason] });
      return;
    }
    track('Feedback', 'Completed', 'Abuse');
    setPhase({ kind: 'sent', result, email: form.email.trim() });
  };

  const sending = phase.kind === 'sending';
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={COPY.title}
      {...(phase.kind === 'sent'
        ? {}
        : {
            primary: {
              label: sending ? COPY.sending : COPY.send,
              onPress: () => void send(),
              disabled: sending,
            },
          })}
    >
      {phase.kind === 'sent' ? (
        <Receipt sent={phase} onClose={onClose} />
      ) : (
        <div ref={body} data-abuse-report-dialog="" className="flex flex-col gap-4 overflow-y-auto">
          <p className="text-body">{COPY.intro}</p>
          <Where place={place} form={form} set={set} />
          <Field id={ids.reason} label={COPY.reason} need={needs.reason}>
            <select
              id={ids.reason}
              value={form.reason}
              onChange={(e) => set({ reason: e.target.value as AbuseReason | '' })}
              className={`${FIELD} cursor-pointer [&>option]:bg-(--office-menu)`}
              {...invalid('reason')}
            >
              <option value="">{COPY.chooseReason}</option>
              {ABUSE_REPORT_REASONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id={ids.explanation} label={COPY.explanation} need={needs.explanation}>
            <p id={ids.hint} className={LABEL}>
              {COPY.explanationHint}
            </p>
            <textarea
              id={ids.explanation}
              value={form.explanation}
              onChange={(e) => set({ explanation: e.target.value })}
              maxLength={ABUSE_REPORT_LIMITS.explanationMax}
              rows={4}
              className={AREA}
              {...invalid('explanation')}
              aria-describedby={[
                ids.hint,
                ids.count,
                needs.explanation && `${ids.explanation}-need`,
              ]
                .filter(Boolean)
                .join(' ')}
            />
            <span id={ids.count} aria-live="polite" className={`${LABEL} self-end`}>
              {`${form.explanation.trim().length.toLocaleString('en-GB')} / ${ABUSE_REPORT_LIMITS.explanationMax.toLocaleString('en-GB')}`}
            </span>
          </Field>
          {anonymous ? <p className="text-body">{COPY.anonymous}</p> : null}
          <Field id={ids.name} label={COPY.name} need={needs.name}>
            <input
              id={ids.name}
              autoComplete="name"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              maxLength={ABUSE_REPORT_LIMITS.name}
              className={FIELD}
              {...invalid('name')}
            />
          </Field>
          <Field id={ids.email} label={COPY.email} need={needs.email}>
            <input
              id={ids.email}
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
              maxLength={ABUSE_REPORT_LIMITS.email}
              className={FIELD}
              {...invalid('email')}
            />
          </Field>
          <div className="flex flex-col gap-1">
            <label className="flex items-start gap-3 text-body">
              <input
                id={ids.goodFaith}
                type="checkbox"
                className={`${CHECK} mt-0.5`}
                checked={form.goodFaith}
                onChange={(e) => set({ goodFaith: e.target.checked })}
                {...invalid('goodFaith')}
              />
              {COPY.statement}
            </label>
            {needs.goodFaith ? (
              <p id={`${ids.goodFaith}-need`} className={NEED}>
                {needs.goodFaith}
              </p>
            ) : null}
          </div>
          {phase.kind === 'editing' && phase.error ? (
            <p role="alert" className="text-body text-(--office-error)">
              {phase.error}
            </p>
          ) : null}
        </div>
      )}
    </OfficeDialog>
  );
}
