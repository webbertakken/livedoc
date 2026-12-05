// The mark of a folder that syncs to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md
// "Folders that sync to the tablet"): an original glyph, a slim paper tablet with a written line, in the text colour.
// Filled on the folder whose setting it is, an outline on a folder inside it, so the two differ by shape and never by
// colour alone. Not reMarkable's logo: the repo ships no vendor trademark marks (iconography.md).

export function RemarkableSyncIcon({
  size = 14,
  solid = false,
}: {
  size?: number;
  /** The folder's own setting: the tablet filled. */
  solid?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false">
      <rect
        x="3.25"
        y="1.75"
        width="9.5"
        height="12.5"
        rx="1.5"
        fill={solid ? 'currentColor' : 'none'}
        fillOpacity={solid ? 0.3 : undefined}
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.6 6c.9-1 1.5-1 2 0s1.2 1 2.1 0M5.6 9.4h4.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
