'use client';

// The office shell's title row (docs/specs/004-interface-design/office-shell.md "Parts", "Title row"): the mark, the
// name with the format it keeps, star and move, the menu bar from the kind's catalogue under them, the tool finder over
// that, and on the right Settings, Share, the people here and the account; the shortcut layer listens over the kind's
// surface. Every kind outside the canvas draws this one; its look is the shell's tokens (`office-shell.css`).
import { useCallback, useMemo, useState, type ReactNode, type RefObject } from 'react';
import type { HelpArticleKey } from '@/lib/help-articles';
import type { AccessLevel } from '@livedoc/api-schema';
import { Tooltip, useMediaQuery } from '@livedoc/ui';
import { lazyPart } from '@/lib/lazy-part';
import { BrandBack } from '@/components/chrome/lines/BrandBack';
import { PHONE_MEDIA_QUERY } from '@/lib/responsive';
import { OfficePhoneMore } from './OfficePhoneMore';
import {
  catalogueItems,
  visibleMenus,
  type OfficeActions,
  type OfficeCatalogue,
  withoutCopyOut,
} from '@/lib/office/office-catalogue';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import type { OfficeProposals } from '@/lib/office/office-mode';
import { officeItemLevels, proposalActions, proposalChoices } from '@/lib/office/office-proposals';
import type { ShortcutRow } from '@/lib/office/shortcut-registry';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import { track } from '@/lib/telemetry';
import type { OfficeChrome, OfficePerson } from './office-chrome';
import { OfficeMoveIcon, OfficeStarIcon } from './office-icons';
import { OfficeMenuBar, type OpenMenu } from './OfficeMenuBar';
import { OfficeModeSwitch, type OfficeModeChoice } from './OfficeModeSwitch';
import { OfficeNameField } from './OfficeNameField';
import { OfficeToolbar } from './OfficeToolbar';
import { useOfficeCopyLink } from './useOfficeCopyLink';
import type { OfficeZoom } from './OfficeZoomField';
import type { OfficeFontSize } from './OfficeFontSizeField';
import type { OfficeFontFamily } from './OfficeFontMenu';
import type { OfficeColours } from './OfficeColourControl';
import type { OfficeChoices } from './OfficeChoiceMenu';
import {
  visibleToolbar,
  type OfficeToolbar as OfficeToolbarData,
} from '@/lib/office/office-toolbar';
import type { OfficeSaveStatusSource } from './office-save-status';
import { OfficeSaveStatusShown } from './OfficeSaveStatus';
import { OfficeIconButton, OfficeTitleActions } from './OfficeTitleActions';
import { OfficeContextMenu, type OfficeContextMenuSource } from './OfficeContextMenu';
import { useOfficeContextMenu, type OfficeTelemetryKind } from './useOfficeContextMenu';
import { OfficeToolFinder } from './OfficeToolFinder';
import { useOfficeShortcuts, type ShortcutRun } from './useOfficeShortcuts';
import { useOfficeAbuseReport, type OfficeAbuseReportPlace } from './useOfficeAbuseReport';
import { useOfficeHelpActions } from './useOfficeHelpActions';
import { useOfficeOpening, type OfficeFileOpening } from './useOfficeOpening';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeShortcutsDialog = lazyPart('OfficeShortcutsDialog', () =>
  import('./OfficeShortcutsDialog').then((m) => m.OfficeShortcutsDialog),
);

// The registry rows the shell itself runs: `<menu>-menu` opens that menu (its access key), and the tool finder.
const TOOL_FINDER = 'tool-finder';
const CONTEXT_MENU = 'context-right-click-menu';
const accessKeyOf = (menuId: string) => `${menuId}-menu`;
const NO_TOOLBAR: OfficeToolbarData = [];

/** A bare title row's one button: its words ("Leave read mode") and what it does. */
export type OfficeBareTitleRow = { leave: string; onLeave: () => void };

export function OfficeTitleRow({
  name,
  format,
  formatTitle,
  formatItem,
  problem,
  notice = null,
  catalogue,
  level,
  actions,
  shortcuts,
  keyScope,
  opening,
  telemetryKind,
  chrome = null,
  tabId,
  onFollow,
  peopleDoing = null,
  saveStatus = null,
  toolbar = NO_TOOLBAR,
  zoom = null,
  fontSize = null,
  fontFamily = null,
  colours = null,
  choices = null,
  refresh,
  mode = null,
  contextMenu = null,
  bare = null,
  compact = false,
  commentHistoryItem,
  tourOffer = false,
  proposals = null,
  abusePlace = null,
  helpArticle,
  chip = null,
}: {
  name: string;
  // The format's pill (".ODT") and what it is called ("OpenDocument format").
  format: string;
  formatTitle: string;
  // The menu item a press on the pill runs (File > Convert), where the session may run it; the pill is a label else.
  formatItem?: string;
  problem: string | null;
  // What is under way (a file being opened), said politely beside the name.
  notice?: string | null;
  catalogue: OfficeCatalogue;
  level: AccessLevel;
  actions: OfficeActions;
  // The kind's shortcut registry: what the layer matches and the Keyboard shortcuts dialog lists.
  shortcuts: readonly ShortcutRow[];
  // The surface whose keys the shortcut layer hears.
  keyScope: RefObject<HTMLElement | null>;
  // File > Open: the chooser, or the Open a file dialog (useOfficeOpening); binds the item `open`.
  opening?: OfficeFileOpening;
  // `TextDocument` sends `UI · Opened · TextDocumentMenu<Name>`, `UI · Used · TextDocumentToolFinder`, ...
  telemetryKind?: OfficeTelemetryKind;
  // The document's own parts, from the editor page; null outside it (a test), where the name is text alone.
  chrome?: OfficeChrome | null;
  // The tab this surface shows, and how it brings a person's selection here into view (false: not found).
  tabId?: string;
  onFollow?: (personId: string) => boolean;
  // What each person on this tab is doing, by their id ("editing"), named after their name; null where it is not known.
  peopleDoing?: ReadonlyMap<string, string> | null;
  // The kind's save status; none for a session that saves nothing.
  saveStatus?: OfficeSaveStatusSource | null;
  // The kind's toolbar, and the zoom its zoom field works (null: no zoom field).
  toolbar?: OfficeToolbarData;
  zoom?: OfficeZoom | null;
  // The toolbar's font size field, and when what the toolbar shows may have changed.
  fontSize?: OfficeFontSize | null;
  fontFamily?: OfficeFontFamily | null;
  // The toolbar's colour controls, by id.
  colours?: OfficeColours | null;
  // The toolbar's choice controls (the Styles control), by id.
  choices?: OfficeChoices | null;
  refresh?: (listener: () => void) => () => void;
  // The person's editing mode and the modes their level allows (review.md "Editing modes").
  mode?: OfficeModeChoice | null;
  // The document's context menu (office-shell.md "Context menus"); none: the browser's own.
  contextMenu?: OfficeContextMenuSource | null;
  // The item that opens and closes the comments panel (review-surfaces.md): Comment history runs it, pressed while it
  // is checked; not drawn while nothing binds it.
  commentHistoryItem?: string;
  // The kind has a tour of its own: the Start Tour button leads its actions while a tour is on offer (office-shell.md
  // "Title row").
  tourOffer?: boolean;
  // The title row drawn bare (office-shell.md "Title row"): the name line and one button to leave; keys still heard.
  bare?: OfficeBareTitleRow | null;
  // Hide the menus (compact mode): the name line and the menu bar fold away, the toolbar stays; keys still heard, and
  // the row shows while the tool finder is open.
  compact?: boolean;
  // A mode drawn above the session's level (office-shell.md "Modes"): what runs above it; null when drawn at it.
  proposals?: OfficeProposals | null;
  // Where the kind's content is, for Help > Report abuse (docs/specs/016-platform/abuse-reports.md); none: not drawn.
  abusePlace?: OfficeAbuseReportPlace | null;
  // The kind's own landing in the help centre, opened by Help > Help (office-shell.md "Help's pages"); none: /help/.
  helpArticle?: HelpArticleKey;
  // The kind's own chip, left of the title row's actions (a PDF's signature chip, reading-surface.md "The title row").
  chip?: ReactNode;
}) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  // A phone (office-shell.md "Phone and tablet"): the toolbar is one scrolling row, the menus live in More.
  const phone = useMediaQuery(PHONE_MEDIA_QUERY);
  const [finding, setFinding] = useState(false);
  const [showingShortcuts, setShowingShortcuts] = useState(false);
  const [renameNonce, setRenameNonce] = useState(0);

  const rename = chrome?.rename ?? null;
  const share = chrome?.share ?? null;
  const copyLink = useOfficeCopyLink(share !== null);
  const move = chrome?.move ?? null;
  const trash = chrome?.trash ?? null;
  const copy = chrome?.copy ?? null;
  const openMove = useMemo(() => {
    if (!move) return null;
    return () => {
      if (telemetryKind) track('UI', 'Opened', `${telemetryKind}Move`);
      move();
    };
  }, [move, telemetryKind]);

  // Each item's least level, for a mode drawn above the session's.
  const levels = useMemo(
    () => officeItemLevels(catalogue, toolbar, contextMenu?.entries ?? []),
    [catalogue, toolbar, contextMenu],
  );
  // The document's own File items, bound where the session may use them; unbound, they are not drawn. In a mode drawn
  // above the session's level, only what a proposal can carry runs above it.
  const helpActions = useOfficeHelpActions(helpArticle);
  const abuseReport = useOfficeAbuseReport(abusePlace);
  const fileOpening = useOfficeOpening(opening, telemetryKind);
  // Copy out (docs/specs/013-workspace/copy-out.md): outside the editor page (a test) the session may.
  const copyOut = chrome?.copyOut ?? true;
  const allActions: OfficeActions = useMemo(
    () =>
      withoutCopyOut(
        proposalActions(
          {
            ...helpActions,
            ...abuseReport.actions,
            ...actions,
            ...fileOpening.actions,
            ...(rename ? { rename: { run: () => setRenameNonce((n) => n + 1) } } : {}),
            ...(openMove ? { move: { run: openMove } } : {}),
            ...(trash ? { 'move-to-trash': { run: trash } } : {}),
            ...(copy ? { 'make-a-copy': { run: copy } } : {}),
            ...(share ? { 'share-with-others': { run: share.onOpen } } : {}),
            ...copyLink,
            'search-the-menus': { run: () => setFinding(true) },
            'keyboard-shortcuts': {
              run: () => {
                if (telemetryKind) track('UI', 'Opened', `${telemetryKind}Shortcuts`);
                setOpenMenu(null);
                setShowingShortcuts(true);
              },
            },
          },
          levels,
          proposals,
        ),
        catalogue,
        copyOut,
      ),
    [
      helpActions,
      abuseReport.actions,
      actions,
      fileOpening.actions,
      rename,
      share,
      copyLink,
      openMove,
      trash,
      copy,
      telemetryKind,
      levels,
      proposals,
      catalogue,
      copyOut,
    ],
  );

  const shownChoices = useMemo(
    () => proposalChoices(choices, levels, proposals),
    [choices, levels, proposals],
  );
  const menus = useMemo(
    () => visibleMenus(catalogue, level, allActions, copyOut),
    [catalogue, level, allActions, copyOut],
  );
  const items = useMemo(() => catalogueItems(menus), [menus]);
  // The pill's press, run as its menu item is: shown at the session's level, built and enabled.
  const formatPress = useMemo(() => {
    const found = formatItem ? items.find(({ item }) => item.id === formatItem)?.item : undefined;
    const action = found && found.status === 'built' ? allActions[found.id] : undefined;
    return found && action && !action.disabled ? { label: found.label, run: action.run } : null;
  }, [formatItem, items, allActions]);
  const closeMenus = useCallback(() => setOpenMenu(null), []);
  const context = useOfficeContextMenu({
    scope: keyScope,
    source: contextMenu,
    level,
    actions: allActions,
    telemetryKind,
    onOpen: closeMenus,
  });
  const { openAtCaret } = context;
  const bar = useMemo(
    () =>
      visibleToolbar(
        toolbar,
        level,
        allActions,
        {
          zoom: zoom !== null && !phone,
          fontSize: fontSize !== null,
          font: fontFamily !== null,
          colour: colours !== null,
          choice: choices !== null,
        },
        Object.keys(choices ?? {}),
      ),
    [toolbar, level, allActions, zoom, fontSize, fontFamily, colours, choices, phone],
  );
  const shortcutOf = useMemo(() => shortcutTextOf(shortcuts, currentOfficePlatform()), [shortcuts]);

  const doingOf = useCallback(
    (person: OfficePerson) =>
      person.tabId === tabId ? (peopleDoing?.get(person.participant.id) ?? null) : null,
    [peopleDoing, tabId],
  );
  const follow = useCallback(
    (person: OfficePerson) => {
      if (telemetryKind) track('UI', 'Used', `${telemetryKind}Follow`);
      if (person.tabId === tabId) onFollow?.(person.participant.id);
      else chrome?.onOpenTab(person.tabId);
    },
    [chrome, onFollow, telemetryKind, tabId],
  );

  const onOpenMenu = useCallback(
    (next: OpenMenu) => {
      setOpenMenu(next);
      const label = next ? menus.find((m) => m.id === next.id)?.label : null;
      if (label && telemetryKind) track('UI', 'Opened', `${telemetryKind}Menu${label}`);
    },
    [menus, telemetryKind],
  );

  // What each registry row runs: the menus' access keys, the finder, and every built, bound item's shortcut.
  const runs = useMemo(() => {
    const out: Record<string, ShortcutRun> = {
      [TOOL_FINDER]: () => {
        setOpenMenu(null);
        setFinding(true);
      },
    };
    if (openAtCaret) out[CONTEXT_MENU] = openAtCaret;
    // A bare row has no menu bar to open a menu in.
    if (!bare)
      for (const menu of menus)
        out[accessKeyOf(menu.id)] = () => onOpenMenu({ id: menu.id, focus: 'first' });
    // A row of several items (`[1-6]`) runs the one its keys' argument names.
    const byArg: Record<string, Record<string, () => void>> = {};
    // Keys left to the browser (Copy, Paste) are never bound: its own clipboard events reach the kind. Nor are keys the
    // surface hears itself (the grid's), which knows when a field has them.
    const passedOn = new Set(
      shortcuts
        .filter((row) => row.status === 'browser' || row.status === 'surface')
        .map((row) => row.id),
    );
    for (const { item } of items) {
      const action = allActions[item.id];
      if (!item.shortcut || passedOn.has(item.shortcut)) continue;
      if (item.status !== 'built' || !action || action.disabled) continue;
      if (item.shortcutArg === undefined) out[item.shortcut] ??= () => action.run();
      else (byArg[item.shortcut] ??= {})[item.shortcutArg] = () => action.run();
    }
    // A built control's shortcut runs it as an item's does (Hide the menus' chevron, editing-surface.md "Compact and
    // full screen").
    for (const control of toolbar.flatMap((group) => group.controls)) {
      const action = allActions[control.id];
      if (!control.shortcut || passedOn.has(control.shortcut)) continue;
      if (control.status !== 'built' || !action || action.disabled) continue;
      out[control.shortcut] ??= () => action.run();
    }
    for (const [shortcut, runsByArg] of Object.entries(byArg))
      out[shortcut] ??= (arg) => runsByArg[arg ?? '']?.();
    // A shortcut no item or control names runs what the kind binds under its own id (office-shell.md "Shortcut layer").
    const named = new Set([
      ...catalogueItems(catalogue).map(({ item }) => item.shortcut),
      ...toolbar.flatMap((group) => group.controls.map((control) => control.shortcut)),
    ]);
    for (const { id } of shortcuts) {
      const action = allActions[id];
      if (named.has(id) || passedOn.has(id)) continue;
      if (action && !action.disabled) out[id] ??= () => action.run();
    }
    return out;
  }, [menus, items, allActions, onOpenMenu, openAtCaret, catalogue, toolbar, shortcuts, bare]);
  useOfficeShortcuts({ scope: keyScope, rows: shortcuts, runs });

  return (
    <header data-region="header" className="office-shell bg-(--office-chrome) text-(--office-ink)">
      <div
        className="flex items-start gap-1 pt-2 pr-4 pl-2 phone:items-center phone:py-1 phone:pr-1"
        hidden={compact && !finding}
      >
        {chrome ? <OfficeMark back={chrome.back} /> : null}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-(--text-name--line-height) min-w-0 items-center gap-1">
            <OfficeNameField
              name={name}
              onRename={chrome?.rename ?? null}
              focusNonce={renameNonce + (chrome?.renameNonce ?? 0)}
            />
            <Tooltip label={formatTitle}>
              {formatPress ? (
                <button
                  type="button"
                  aria-label={`${format}, ${formatTitle}: ${formatPress.label}`}
                  onClick={() => formatPress.run()}
                  className="shrink-0 rounded-control border border-(--office-line) px-2 text-supporting text-(--office-muted) hover:bg-(--office-hover) phone:hidden"
                >
                  {format}
                </button>
              ) : (
                <span
                  role="img"
                  aria-label={formatTitle}
                  className="shrink-0 rounded-control border border-(--office-line) px-2 text-supporting text-(--office-muted) phone:hidden"
                >
                  {format}
                </span>
              )}
            </Tooltip>
            {chrome?.star ? (
              <OfficeIconButton
                className="phone:hidden"
                label={chrome.star.starred ? 'Starred' : 'Star'}
                pressed={chrome.star.starred}
                onClick={() => {
                  if (telemetryKind) track('UI', 'Toggled', `${telemetryKind}Star`);
                  chrome.star?.onToggle();
                }}
              >
                <OfficeStarIcon className={chrome.star.starred ? 'fill-current' : undefined} />
              </OfficeIconButton>
            ) : null}
            {openMove ? (
              <OfficeIconButton className="phone:hidden" label="Move" onClick={openMove}>
                <OfficeMoveIcon />
              </OfficeIconButton>
            ) : null}
            {saveStatus ? <OfficeSaveStatusShown source={saveStatus} /> : null}
            {notice ? (
              <p role="status" className="truncate text-body text-slate-600 dark:text-slate-300">
                {notice}
              </p>
            ) : null}
            {problem ? (
              <p role="alert" className="truncate text-body text-red-700 dark:text-red-300">
                {problem}
              </p>
            ) : null}
          </div>
          {bare ? (
            <div className="py-0.5">
              <button
                type="button"
                onClick={bare.onLeave}
                className="relative rounded-control px-2 py-1 text-body touch-target-y text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
              >
                {bare.leave}
              </button>
            </div>
          ) : null}
          <div className="-ml-0.5 phone:hidden" hidden={bare !== null}>
            <OfficeMenuBar
              menus={menus}
              actions={allActions}
              shortcutOf={shortcutOf}
              openMenu={openMenu}
              onOpenMenu={onOpenMenu}
              onCloseMenu={(id) => setOpenMenu((current) => (current?.id === id ? null : current))}
              label="Menu bar"
            />
          </div>
          {finding ? (
            <OfficeToolFinder
              items={items}
              actions={allActions}
              shortcutOf={shortcutOf}
              onClose={() => setFinding(false)}
              onRan={() => {
                if (telemetryKind) track('UI', 'Used', `${telemetryKind}ToolFinder`);
              }}
            />
          ) : null}
        </div>
        {chip && bare === null ? <div className="self-center">{chip}</div> : null}
        {chrome ? (
          <div className="self-center">
            <OfficeTitleActions
              chrome={chrome}
              onFollow={follow}
              doingOf={doingOf}
              mode={mode}
              comments={commentHistoryItem ? (allActions[commentHistoryItem] ?? null) : null}
              tourOffer={tourOffer}
            />
          </div>
        ) : mode ? (
          <div className="self-center">
            <OfficeModeSwitch {...mode} />
          </div>
        ) : null}
        <div className="self-center" hidden={bare !== null}>
          <OfficePhoneMore
            menus={menus}
            chrome={chrome}
            actions={allActions}
            shortcutOf={shortcutOf}
          />
        </div>
      </div>
      {bar.length > 0 && !bare ? (
        <OfficeToolbar
          groups={bar}
          actions={allActions}
          shortcutOf={shortcutOf}
          zoom={phone ? null : zoom}
          fontSize={fontSize}
          fontFamily={fontFamily}
          colours={colours}
          choices={shownChoices}
          refresh={refresh}
          phone={phone}
        />
      ) : null}
      {context.at ? (
        <OfficeContextMenu
          entries={context.entries}
          at={context.at}
          actions={allActions}
          shortcutOf={shortcutOf}
          onClose={context.close}
        />
      ) : null}
      {showingShortcuts ? (
        <OfficeShortcutsDialog rows={shortcuts} onClose={() => setShowingShortcuts(false)} />
      ) : null}
      {fileOpening.element}
      {abuseReport.dialog}
    </header>
  );
}

// Back, where Google has its Docs icon: the canvas editor's Back (caret and mark, its names, hover card and targets),
// in a pill the title row's height with the office hover fill (office-shell.md "Title row").
const OFFICE_BACK_HIT_AREA =
  'relative flex h-10 shrink-0 items-center gap-2 rounded-full pl-2 pr-2 text-(--office-muted) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

function OfficeMark({ back }: { back: OfficeChrome['back'] }) {
  return <BrandBack target={back} hitArea={OFFICE_BACK_HIT_AREA} />;
}
