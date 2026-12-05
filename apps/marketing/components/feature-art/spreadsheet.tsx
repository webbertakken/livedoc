// Feature art for the Sheets category's spreadsheet cards (docs/specs/019-marketing/marketing-site.md "Story beats",
// docs/specs/029-sheets/spreadsheet.md): the files a spreadsheet opens and downloads, and a pivot table summing a table
// up. Each is a finished picture at rest; the fa-f-* loops (app/feature-art/modes.css) bring the totals in.
import { FileFormatsArt } from './file-formats';
import { at, BAR_SOFT, INK, Stage, SURFACE, Words } from './mode-parts';

/** Real Excel and OpenDocument files: an .xlsx and an .ods opened as they are, and the formats it downloads to. */
export function SheetFilesArt() {
  return (
    <FileFormatsArt
      files={[
        { label: 'XLSX', name: 'Budget.xlsx', tone: '#16a34a' },
        { label: 'ODS', name: 'Orders.ods', tone: '#0d9488' },
      ]}
      formats={[
        'Microsoft Excel (.xlsx)',
        'OpenDocument (.ods)',
        'PDF (.pdf)',
        'Comma-separated values (.csv)',
        'Tab-separated values (.tsv)',
      ]}
    />
  );
}

// The source: an order per row, its region and its amount.
const SOURCE = [
  ['North', '120'],
  ['South', '80'],
  ['North', '45'],
  ['East', '60'],
  ['South', '35'],
];

// What the pivot table makes of it: the sum per region, then the grand total.
const SUMS = [
  ['East', '60'],
  ['North', '165'],
  ['South', '115'],
];

const ROW_H = 11;

/** A pivot table: a table of orders on the left, summed up by region on the right. */
export function PivotTableArt() {
  return (
    <Stage canvas={false}>
      {/* The source table, its header row shaded. */}
      <rect
        className={SURFACE}
        x="16"
        y="8"
        width="96"
        height={ROW_H * 6 + 6}
        rx="3"
        strokeWidth="0.6"
      />
      <rect className={BAR_SOFT} x="19" y="11" width="90" height={ROW_H} rx="1" />
      <Words x={23} y={18.5} text="Region" size={4.6} weight={700} />
      <Words x={70} y={18.5} text="Amount" size={4.6} weight={700} />
      {SOURCE.map(([region, amount], i) => (
        <g key={i}>
          <Words x={23} y={18.5 + (i + 1) * ROW_H} text={region!} size={4.6} />
          <Words x={70} y={18.5 + (i + 1) * ROW_H} text={amount!} size={4.6} />
        </g>
      ))}

      <path
        className="stroke-slate-300 dark:stroke-slate-600"
        d="M122 46h28"
        stroke="#cbd5e1"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path className="fill-slate-300 dark:fill-slate-600" d="M152 46l-4-2.6v5.2z" fill="#cbd5e1" />

      {/* The pivot table: a row per region, then the grand total in bold. */}
      <rect
        className={SURFACE}
        x="162"
        y="14"
        width="122"
        height={ROW_H * 5 + 6}
        rx="3"
        strokeWidth="0.6"
      />
      <rect className={BAR_SOFT} x="165" y="17" width="116" height={ROW_H} rx="1" />
      <Words x={169} y={24.5} text="Region" size={4.6} weight={700} />
      <Words x={218} y={24.5} text="SUM of Amount" size={4.6} weight={700} />
      {SUMS.map(([region, sum], i) => (
        <g key={region} className="fa-f-in" style={at(0.4 + i * 0.3)}>
          <Words x={169} y={24.5 + (i + 1) * ROW_H} text={region!} size={4.6} />
          <Words x={218} y={24.5 + (i + 1) * ROW_H} text={sum!} size={4.6} />
        </g>
      ))}
      <g className="fa-f-in" style={at(1.4)}>
        <Words
          x={169}
          y={24.5 + 4 * ROW_H}
          text="Grand Total"
          size={4.6}
          weight={700}
          className={INK}
        />
        <Words x={218} y={24.5 + 4 * ROW_H} text="340" size={4.6} weight={700} />
      </g>
    </Stage>
  );
}
