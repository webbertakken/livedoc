// What a sheet holds beside its filled cells, asked in SQL (docs/specs/013-workspace/empty-document-cleanup.md "Which
// documents"): anything in its layout but the look of its grid (SHEET_LAYOUT_LOOK, @livedoc/sheets).
import { SHEET_LAYOUT_LOOK } from '@livedoc/sheets';

const LOOK = SHEET_LAYOUT_LOOK.map((part) => `'${part}'`).join(', ');

/** Whether the layout in column `layout` holds content: 1 or 0. One that is not JSON fails safe as content. */
export const layoutHoldsContentSql = (layout: string): string => `CASE
       WHEN ${layout} IS NULL THEN 0
       WHEN NOT json_valid(${layout}) THEN 1
       WHEN EXISTS (SELECT 1 FROM json_each(${layout}) part
                     WHERE part.key NOT IN (${LOOK}) AND part.type <> 'null'
                       AND part.value NOT IN ('[]', '{}')) THEN 1
       ELSE 0
     END`;
