// A download's file name, safe on every filesystem: anything but letters, digits, dots, dashes, underscores and
// spaces becomes a dash, runs of dashes and of spaces collapse to one.
export function sanitizeFilename(name: string): string {
  return name
    .replace(/[^A-Za-z0-9._\- ]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}
