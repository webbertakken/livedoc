// A kind's own files (docs/specs/019-marketing/marketing-site.md "Card illustrations"): two files kept in the formats
// they came in, an arrow, and File › Download's formats as the menu lists them, the first in play. The text document's
// and the spreadsheet's file cards draw it with their own files and formats.
import { at, Stage, SURFACE, Words } from './mode-parts';

/** A file as its card draws it: the format's badge, its tone and its name. */
export type ArtFile = { label: string; name: string; tone: string };

export function FileFormatsArt({
  files,
  formats,
}: {
  files: readonly [ArtFile, ArtFile];
  formats: readonly string[];
}) {
  return (
    <Stage canvas={false}>
      {/* The two files, each kept in the format it came in. */}
      {files
        .map((f, i) => ({ ...f, y: 14 + i * 38 }))
        .map((file) => (
          <g key={file.label}>
            <path
              className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
              d={`M18 ${file.y}h18l7 7v23H18z`}
              strokeWidth="0.7"
              fill="#fff"
              stroke="#cbd5e1"
            />
            <rect x="21" y={file.y + 16} width="19" height="7" rx="1.2" fill={file.tone} />
            <text
              x="30.5"
              y={file.y + 21.4}
              textAnchor="middle"
              fontSize="4.2"
              fontWeight="800"
              fill="#fff"
            >
              {file.label}
            </text>
            <Words x={48} y={file.y + 17} text={file.name} size={4.8} weight={600} />
          </g>
        ))}
      <path
        className="stroke-slate-300 dark:stroke-slate-600"
        d="M92 48h22"
        stroke="#cbd5e1"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path className="fill-slate-300 dark:fill-slate-600" d="M116 48l-4-2.6v5.2z" fill="#cbd5e1" />

      {/* File > Download, its formats listed as the menu lists them; Word in play. */}
      <rect className={SURFACE} x="126" y="8" width="132" height="80" rx="4" strokeWidth="0.6" />
      <Words x={134} y={19} text="Download" size={4.8} weight={700} />
      {formats.map((label, i) => (
        <g key={label}>
          {i === 0 ? (
            <rect
              className="fa-f-ring fill-sky-50 dark:fill-sky-500/15"
              style={at(0.8)}
              x="130"
              y={24 + i * 12}
              width="124"
              height="10"
              rx="2"
              fill="#f0f9ff"
            />
          ) : null}
          <Words x={136} y={31 + i * 12} text={label} size={4.6} />
        </g>
      ))}
    </Stage>
  );
}
