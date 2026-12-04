// The open card's gone notice as a toast (docs/specs/026-plan/plan-board.md "Open an item"): a plain info toast, or,
// with unsaved text kept, an action toast whose one button copies it. Never an Undo: that is the deleter's.
import type { ToastActionSpec } from '@/components/toast/toast-queue';
import type { OpenCardGoneNotice } from '@/hooks/plan/useOpenCardGone';

type NoticeToast = {
  info: (message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  action: (spec: ToastActionSpec) => void;
};

export const COPY_FAILED = "Couldn't copy your unsaved text.";

export function showOpenCardGone(
  toast: NoticeToast,
  { message, unsentText }: OpenCardGoneNotice,
  writeText: (text: string) => Promise<void> = (text) => navigator.clipboard.writeText(text),
): void {
  if (unsentText === null) return toast.info(message);
  toast.action({
    key: 'open-card-gone',
    message,
    actions: [
      {
        label: 'Copy',
        ariaLabel: 'Copy your unsaved text',
        onSelect: () =>
          void writeText(unsentText).then(
            () => toast.success('Copied'),
            () => toast.error(COPY_FAILED),
          ),
      },
    ],
  });
}
