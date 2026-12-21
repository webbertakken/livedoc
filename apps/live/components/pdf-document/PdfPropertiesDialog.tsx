'use client';

// File > Properties (docs/specs/035-pdf-documents/document-tools.md "Properties", "Tabs", "Description"): its tabs,
// Description first, Security, Fonts and Size read when chosen. Description: Title, Author, Subject and Keywords as
// fields, what the file is as text, its custom properties, each a name and a value, and its Additional metadata. An
// Editor in Editing changes the four and the custom ones and applies them; everyone else reads them, the × closing it.
import { useId, useState, type KeyboardEvent } from 'react';
import {
  DocumentProperties,
  InitialView,
  PDF_CUSTOM_PROPERTY_NAME_MAX_CHARS,
  PDF_PROPERTY_MAX_CHARS,
  type CustomNameRefusal,
  type PageName,
  type PropertiesShown,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogTabs, officeTabPanel } from '@/components/office/OfficeDialogTabs';
import { PDF_PROPERTIES_TABS, type PdfPropertiesTab } from '@/lib/pdf-document/pdf-properties-tabs';
import { PdfFontsTab, PdfSecurityTab, PdfSizeTab } from './PdfPropertiesTabs';
import { PdfXmpDisclosure } from './PdfXmpTree';
import { PdfInitialViewFields, type PdfInitialViewFieldsValue } from './PdfInitialViewFields';
import { initialPageNumber } from '@/lib/pdf-document/pdf-initial-view';
import {
  PDF_PROPERTIES_COPY as COPY,
  PDF_STANDARD_FIELDS,
} from '@/lib/pdf-document/pdf-document-properties';
import type {
  PdfDocumentProperties,
  PdfPropertiesView,
} from '@/lib/pdf-document/usePdfDocumentProperties';

const FIELD =
  'h-field min-w-0 flex-1 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) read-only:border-transparent read-only:px-0 pointer-coarse:h-11 pointer-coarse:text-base';

const BUTTON =
  'h-field shrink-0 rounded-control px-2 text-body text-(--office-ink) outline-none hover:bg-(--office-menu-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';

export function PdfPropertiesDialog({
  properties,
  pages,
}: {
  properties: PdfDocumentProperties;
  // The document's pages in their order now, by name: the initial view's page is a number among them.
  pages: readonly { name: PageName }[];
}) {
  const { view } = properties;
  return (
    <>
      {view.phase === 'ready' ? (
        <ReadyDialog properties={properties} view={view} pages={pages} />
      ) : (
        <OfficeDialog
          helpArticle="pdfFiles"
          open={view.phase !== 'closed'}
          onClose={properties.close}
          title={COPY.title}
        >
          {view.phase === 'failed' ? (
            <p role="alert" className="text-body">
              {COPY.failed}
            </p>
          ) : (
            <p role="status" className="text-body text-(--office-muted)">
              {COPY.reading}
            </p>
          )}
        </OfficeDialog>
      )}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-properties-said="">
        {properties.said}
      </p>
    </>
  );
}

function ReadyDialog({
  properties,
  view,
  pages,
}: {
  properties: PdfDocumentProperties;
  view: Extract<PdfPropertiesView, { phase: 'ready' }>;
  pages: readonly { name: PageName }[];
}) {
  const id = useId();
  const { editable } = properties;
  const [shown, setShown] = useState<PropertiesShown>(view.shown);
  // document-tools.md "Initial view": the page as a number among the pages now; a part set only where it changed.
  const [opened] = useState<PdfInitialViewFieldsValue>(() => ({
    ...view.initialView,
    page: initialPageNumber(view.initialView.page, pages),
  }));
  const [initial, setInitial] = useState(opened);
  const initialSet = () => {
    const name = pages[initial.page - 1]?.name;
    return InitialView.delta(
      { ...opened, page: null },
      { ...initial, page: initial.page !== opened.page && name ? name : null },
    );
  };
  const setValue = (at: number, value: string) =>
    setShown((was) => ({
      ...was,
      custom: was.custom.map((property, i) => (i === at ? { ...property, value } : property)),
    }));
  const remove = (at: number) =>
    setShown((was) => ({ ...was, custom: was.custom.filter((_, i) => i !== at) }));
  // document-tools.md "Tabs": Security and Fonts are read when first chosen; Description stays as typed meanwhile.
  const [tab, setTab] = useState<PdfPropertiesTab>('description');
  const [chosen, setChosen] = useState<ReadonlySet<PdfPropertiesTab>>(new Set(['description']));
  const choose = (next: PdfPropertiesTab) => {
    setTab(next);
    setChosen((was) => new Set([...was, next]));
  };

  return (
    <OfficeDialog
      open
      wide
      onClose={properties.close}
      title={COPY.title}
      {...(editable
        ? { primary: { label: COPY.apply, onPress: () => properties.apply(shown, initialSet()) } }
        : {})}
    >
      <OfficeDialogTabs
        id={id}
        label={COPY.title}
        tabs={PDF_PROPERTIES_TABS}
        value={tab}
        onChange={choose}
      />
      {/* Description outgrows a short window: it scrolls under the dialog's title and buttons. */}
      <div
        {...officeTabPanel(id, 'description')}
        hidden={tab !== 'description'}
        className="-mx-1 min-h-0 overflow-y-auto px-1"
      >
        <div className="grid gap-2" data-pdf-properties-description="">
          {PDF_STANDARD_FIELDS.map(([key, label]) => (
            <div key={key} className="flex items-center gap-3">
              <label
                htmlFor={`${id}-${key}`}
                className="w-28 shrink-0 text-body text-(--office-muted)"
              >
                {label}
              </label>
              <input
                id={`${id}-${key}`}
                type="text"
                autoComplete="off"
                readOnly={!editable}
                maxLength={PDF_PROPERTY_MAX_CHARS}
                value={shown.standard[key]}
                onChange={(event) =>
                  setShown((was) => ({
                    ...was,
                    standard: { ...was.standard, [key]: event.target.value },
                  }))
                }
                className={FIELD}
              />
            </div>
          ))}
        </div>
        <dl className="mt-4 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-body">
          {view.facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-(--office-muted)">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <section aria-labelledby={`${id}-custom`} className="mt-4" data-pdf-properties-custom="">
          <h3 id={`${id}-custom`} className="mb-1 text-body font-medium">
            {COPY.custom}
          </h3>
          {shown.custom.length === 0 ? (
            <p className="text-body text-(--office-muted)">{COPY.noCustom}</p>
          ) : (
            <ul className="grid gap-1">
              {shown.custom.map(({ name, value }, at) => (
                <li key={name} className="flex items-center gap-2">
                  <label
                    htmlFor={`${id}-custom-${name}`}
                    className="w-28 shrink-0 truncate text-body text-(--office-muted)"
                  >
                    {name}
                  </label>
                  <input
                    id={`${id}-custom-${name}`}
                    type="text"
                    autoComplete="off"
                    readOnly={!editable}
                    maxLength={PDF_PROPERTY_MAX_CHARS}
                    value={value}
                    onChange={(event) => setValue(at, event.target.value)}
                    className={FIELD}
                  />
                  {editable ? (
                    <button
                      type="button"
                      className={BUTTON}
                      aria-label={COPY.removeOf(name)}
                      onClick={() => remove(at)}
                    >
                      {COPY.remove}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {editable ? (
            <AddProperty
              listed={shown.custom.map(({ name }) => name)}
              onAdd={(name, value) =>
                setShown((was) => ({ ...was, custom: [...was.custom, { name, value }] }))
              }
            />
          ) : null}
        </section>
        <PdfInitialViewFields
          value={initial}
          held={view.initialView.zoom}
          pages={pages.length}
          editable={editable}
          onChange={setInitial}
        />
        <PdfXmpDisclosure read={properties.readXmp} />
      </div>
      {chosen.has('security') ? (
        <div {...officeTabPanel(id, 'security')} hidden={tab !== 'security'}>
          <PdfSecurityTab read={properties.readSecurity} />
        </div>
      ) : null}
      {chosen.has('fonts') ? (
        <div {...officeTabPanel(id, 'fonts')} hidden={tab !== 'fonts'}>
          <PdfFontsTab read={properties.readFonts} />
        </div>
      ) : null}
      {chosen.has('size') ? (
        <div {...officeTabPanel(id, 'size')} hidden={tab !== 'size'}>
          <PdfSizeTab read={properties.readSize} />
        </div>
      ) : null}
    </OfficeDialog>
  );
}

/** Add property: a name and a value, the name checked as it is added; what refuses it said under them. */
function AddProperty({
  listed,
  onAdd,
}: {
  listed: readonly string[];
  onAdd: (name: string, value: string) => void;
}) {
  const id = useId();
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [refused, setRefused] = useState<CustomNameRefusal | null>(null);
  const add = () => {
    const typed = name.trim();
    const refusal = DocumentProperties.customNameRefusal(typed, listed);
    setRefused(refusal);
    if (refusal) return;
    onAdd(typed, value);
    setName('');
    setValue('');
  };
  const invalid = refused ? { 'aria-invalid': true, 'aria-describedby': `${id}-problem` } : {};
  return (
    <div className="mt-2 grid gap-1" role="group" aria-label={COPY.add}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          autoComplete="off"
          aria-label={COPY.name}
          placeholder={COPY.name}
          maxLength={PDF_CUSTOM_PROPERTY_NAME_MAX_CHARS}
          value={name}
          // Enter adds the property, never applies the dialog.
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            add();
          }}
          onChange={(event) => {
            setName(event.target.value);
            setRefused(null);
          }}
          className={`${FIELD} max-w-40`}
          {...invalid}
        />
        <input
          type="text"
          autoComplete="off"
          aria-label={COPY.value}
          placeholder={COPY.value}
          maxLength={PDF_PROPERTY_MAX_CHARS}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className={FIELD}
        />
        <button type="button" className={BUTTON} onClick={() => add()}>
          {COPY.add}
        </button>
      </div>
      <p
        id={`${id}-problem`}
        role={refused ? 'alert' : undefined}
        className="text-body text-(--office-error)"
      >
        {refused ? COPY.refusals[refused] : null}
      </p>
    </div>
  );
}
