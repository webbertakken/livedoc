'use client';

// The argument hint inside a call of a named function (docs/specs/029-sheets/data-tools.md "Named ranges and named
// functions"): its call with the argument the caret is in shown bold, its description, and that argument's
// description and example as its maker wrote them; compact, the call alone (surface.md "Formula bar", D813).
import type { NamedFunction } from '@livedoc/sheets';
import { useSheetController } from './sheet-controller';
import { FunctionHelpChevron } from './FunctionHelpChevron';

export function NamedFunctionHint({
  fn,
  index,
  separator,
  compact = false,
}: {
  fn: NamedFunction;
  // The argument the caret is in (0-based); past the last, none is bold.
  index: number;
  separator: ',' | ';';
  compact?: boolean;
}) {
  const c = useSheetController();
  const hint = fn.hints?.[index] ?? null;
  const muted = { color: c.palette.muted };
  return (
    <div
      role="note"
      className="absolute left-0 top-full z-20 mt-1 w-80 rounded-menu border py-2 pl-3 pr-8 text-body shadow-lg"
      style={{
        backgroundColor: c.palette.surface,
        borderColor: c.palette.border,
        color: c.palette.text,
      }}
    >
      <FunctionHelpChevron compact={compact} />
      <div className="font-mono">
        {fn.name}(
        {fn.params.map((p, i) => (
          <span key={i} style={i === index ? { fontWeight: 700 } : muted}>
            {i > 0 ? `${separator} ` : ''}
            {p}
          </span>
        ))}
        )
      </div>
      {compact ? null : (
        <NamedFunctionDetails fn={fn} index={index} hint={hint} muted={muted} />
      )}
    </div>
  );
}

function NamedFunctionDetails({
  fn,
  index,
  hint,
  muted,
}: {
  fn: NamedFunction;
  index: number;
  hint: NonNullable<NamedFunction['hints']>[number] | null;
  muted: { color: string };
}) {
  return (
    <>
      {fn.description ? (
        <div className="mt-1" style={muted}>
          {fn.description}
        </div>
      ) : null}
      {hint?.description ? (
        <div className="mt-1">
          <span className="font-mono">{fn.params[index]}</span>: {hint.description}
        </div>
      ) : null}
      {hint?.example ? (
        <div className="mt-1 font-mono text-supporting" style={muted}>
          Example: {hint.example}
        </div>
      ) : null}
    </>
  );
}
