'use client';

// The mode switch in the office title row (docs/specs/004-interface-design/office-shell.md "Modes"): a pill naming this
// person's mode, whose menu lists the kind's modes their level reaches with what each does. A mode not yet built is
// listed dimmed. On a locked tab the menu ends with Unlock Tab, for whoever may
// (docs/specs/006-document/locked-tabs.md "In the editor").
import { useId, useRef } from 'react';
import {
  ChevronDownIcon,
  Glyph,
  Prims,
  useClickOutside,
  useMenu,
  useMenuButton,
} from '@livedoc/ui';
import type { IconPrim } from '@livedoc/icons';
import { lucideLockOpen } from '@livedoc/icons/lucide';
import type { OfficeModeInfo } from '@/lib/office/office-mode';

function ModeGlyph({ icon }: { icon: readonly IconPrim[] | undefined }) {
  return (
    <Glyph size={18} units={24}>
      {icon ? <Prims prims={icon} /> : null}
    </Glyph>
  );
}

export type OfficeModeChoice = {
  mode: string;
  modes: readonly OfficeModeInfo[];
  onChange: (mode: string) => void;
  // Unlocks the tab; absent on an unlocked one, and for whoever may not.
  unlock?: (() => void) | null;
};

export function OfficeModeSwitch({ mode, modes, onChange, unlock = null }: OfficeModeChoice) {
  const { open, close, toggle, trigger, setTrigger, onTriggerKeyDown } = useMenuButton();
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, close, open);
  const current = modes.find((m) => m.mode === mode);
  return (
    <div ref={box} className="relative">
      <button
        ref={setTrigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Mode: ${current?.label ?? mode}`}
        onClick={toggle}
        onKeyDown={onTriggerKeyDown}
        data-office-mode={mode}
        className="relative flex h-10 shrink-0 items-center gap-2 rounded-full pr-2 pl-3 text-body text-(--office-ink) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
      >
        <ModeGlyph icon={current?.icon} />
        <span className="text-optical-centre phone:sr-only">{current?.label}</span>
        <span className="phone:hidden">
          <ChevronDownIcon size={14} />
        </span>
      </button>
      {open ? (
        <ModeMenu
          trigger={trigger}
          onClose={close}
          mode={mode}
          modes={modes}
          onChoose={(next) => {
            close();
            if (next !== mode) onChange(next);
          }}
          onUnlock={
            unlock &&
            (() => {
              close();
              unlock();
            })
          }
        />
      ) : null}
    </div>
  );
}

function ModeMenu({
  trigger,
  onClose,
  mode,
  modes,
  onChoose,
  onUnlock,
}: {
  trigger: HTMLElement | null;
  onClose: () => void;
  mode: string;
  modes: readonly OfficeModeInfo[];
  onChoose: (mode: string) => void;
  onUnlock: (() => void) | null;
}) {
  const { attach, surfaceProps } = useMenu({ onClose, trigger, label: 'Mode' });
  const descriptionId = useId();
  return (
    <div
      ref={attach}
      {...surfaceProps}
      className="absolute top-full right-0 z-30 mt-1 w-72 rounded-menu bg-(--office-menu) py-2 text-(--office-ink) shadow-lg outline-none"
    >
      {modes.map((m) => {
        const soon = m.status === 'comingSoon';
        return (
          <button
            key={m.mode}
            type="button"
            role="menuitemradio"
            aria-checked={m.mode === mode}
            aria-disabled={soon || undefined}
            aria-describedby={`${descriptionId}-${m.mode}`}
            tabIndex={-1}
            onClick={() => {
              if (!soon) onChoose(m.mode);
            }}
            className={`flex w-full items-start gap-3 px-4 py-2 text-left outline-none hover:bg-(--office-menu-hover) focus-visible:bg-(--office-menu-hover) ${soon ? 'opacity-50' : ''} ${m.mode === mode ? 'bg-(--office-pressed) text-(--office-pressed-ink)' : ''}`}
          >
            <span className="mt-0.5">
              <ModeGlyph icon={m.icon} />
            </span>
            <span className="min-w-0">
              <span className="block text-body">{m.label}</span>
              <span
                id={`${descriptionId}-${m.mode}`}
                className="block text-supporting text-(--office-muted)"
              >
                {soon ? 'Coming soon' : m.description}
              </span>
            </span>
          </button>
        );
      })}
      {onUnlock ? (
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={onUnlock}
          className="mt-2 flex w-full items-center gap-3 border-t border-(--office-line) px-4 pt-3 pb-1 text-left text-body outline-none hover:bg-(--office-menu-hover) focus-visible:bg-(--office-menu-hover)"
        >
          <ModeGlyph icon={lucideLockOpen} />
          Unlock Tab
        </button>
      ) : null}
    </div>
  );
}
