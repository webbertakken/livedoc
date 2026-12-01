'use client';

// A spreadsheet in an embed (docs/specs/029-sheets/surface.md "Layout", D705; docs/specs/013-workspace/embeds.md): the
// grid and the sheet bar alone, so the formula bar's row asks whether it is in one.
import { createContext, useContext } from 'react';

const EmbedContext = createContext(false);

export const SpreadsheetEmbedProvider = EmbedContext.Provider;

/** Whether the spreadsheet is drawn in an embed. */
export const useSpreadsheetEmbedded = (): boolean => useContext(EmbedContext);
