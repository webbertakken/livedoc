// The static focus-ring guard (docs/specs/004-interface-design/office-shell.md: every control shows a focus ring).
//
// Tailwind 4's `outline-none` sets `--tw-outline-style: none`, and a width such as `focus-visible:outline-2` draws
// `outline-style: var(--tw-outline-style)`: with both on one element the ring is 2 px of nothing. The menu bar, its
// menus and the template gallery all drew no focus ring that way. So a class list that names `outline-none` and a
// variant's outline width names that variant's style too (`focus-visible:outline-solid`, or dashed, dotted, double).
// Checked in every string on its own (a class constant) and in each className as a whole (a list built in parts).

import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { parseSourceFiles } from '@livedoc/source-ast';
import { isTypeScriptSource, listSourceFiles } from './source-files';
import {
  isIdentifier,
  isJsxAttribute,
  isNoSubstitutionTemplateLiteral,
  isPropertyAssignment,
  isStringLiteral,
  isTemplateExpression,
  type Node,
  type SourceFile,
} from 'typescript/unstable/ast';

type FocusRingViolation = { file: string; line: number; snippet: string };

const NONE = /(^|\s)outline-none(\s|$)/;
const WIDTH = /(?:^|\s)((?:[\w-]+:)+)outline(?:-\d+)?(?=\s|$)/g;
const STYLES = ['solid', 'dashed', 'dotted', 'double'];

/** The variants whose outline width a class list sets with no style of theirs, beside `outline-none`. */
export function unstyledRings(classes: string): string[] {
  if (!NONE.test(classes)) return [];
  const tokens = new Set(classes.split(/\s+/));
  return [...classes.matchAll(WIDTH)]
    .map((m) => m[1]!)
    .filter((variant) => !STYLES.some((style) => tokens.has(`${variant}outline-${style}`)));
}

/** Every static class chunk under a node: string literals, template heads and spans. */
function classText(node: Node): string {
  const parts: string[] = [];
  const visit = (n: Node): void => {
    if (isStringLiteral(n) || isNoSubstitutionTemplateLiteral(n)) parts.push(n.text);
    else if (isTemplateExpression(n)) {
      parts.push(n.head.text);
      for (const span of n.templateSpans) {
        visit(span.expression);
        parts.push(span.literal.text);
      }
      return;
    }
    n.forEachChild(visit);
  };
  visit(node);
  return parts.join(' ');
}

/** A className attribute's value, or a `className:` property's (props built for an element). */
function classValue(node: Node, sf: SourceFile): Node | undefined {
  if (isJsxAttribute(node) && node.name.getText(sf) === 'className') return node.initializer;
  if (isPropertyAssignment(node) && isIdentifier(node.name) && node.name.text === 'className')
    return node.initializer;
  return undefined;
}

export function checkFocusRings({ root }: { root: string }): FocusRingViolation[] {
  const violations: FocusRingViolation[] = [];
  // Only a file naming `outline-none` can break the rule; skipping the rest keeps the guard fast on a busy runner.
  const candidates = listSourceFiles(root, isTypeScriptSource).filter((path) =>
    readFileSync(path, 'utf8').includes('outline-none'),
  );
  for (const sf of parseSourceFiles(candidates)) {
    const seen = new Set<number>();
    const flag = (node: Node, text: string) => {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      if (unstyledRings(text).length === 0 || seen.has(line)) return;
      seen.add(line);
      violations.push({
        file: relative(root, sf.fileName).split(sep).join('/'),
        line,
        snippet: text.replace(/\s+/g, ' ').trim().slice(0, 70),
      });
    };
    const visit = (node: Node): void => {
      const value = classValue(node, sf);
      if (value) flag(node, classText(value));
      if (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)) flag(node, node.text);
      node.forEachChild(visit);
    };
    visit(sf);
  }
  return violations;
}

export function formatFocusRingViolations(violations: FocusRingViolation[]): string {
  return violations
    .map(
      (v) =>
        `${v.file}:${v.line}  ${v.snippet}  (outline-none hides this ring: add the variant's outline-solid)`,
    )
    .join('\n');
}
