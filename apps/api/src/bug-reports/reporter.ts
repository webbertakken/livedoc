// Where a bug reporter's screenshots sit (docs/specs/016-platform/bug-reports.md "Screenshots").
import { sha256Hex, type BugReporter } from '@livedoc/api-schema';

// Where a reporter's screenshots sit in the bucket: a hash of the id, so a key names no one, or `anonymous`.
export async function reporterTag(reporter: BugReporter): Promise<string> {
  if (reporter.id === null) return 'anonymous';
  return (await sha256Hex(new TextEncoder().encode(reporter.id))).slice(0, 32);
}
