// The slowest of the quickest `share` of the durations: three keystrokes in four within a frame reads as the 45th
// quickest of 60 within it (docs/specs/034-text-documents/performance.md "A 300-page document"). Pure.
export function slowestOfShare(durations: readonly number[], share: number): number {
  if (durations.length === 0) return 0;
  const sorted = [...durations].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(durations.length * share) - 1)]!;
}
