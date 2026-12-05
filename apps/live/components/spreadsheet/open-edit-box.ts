// The open edit's text box: the cell's, or the formula bar's when the edit is there. A dialog or a menu that wrote
// into the edit gives it back its keys through this.
export const openEditBox = (sheetId: string, inBar: boolean) =>
  document.querySelector<HTMLTextAreaElement>(
    `textarea[data-sheet-editor="${sheetId}"][aria-label${inBar ? '="Formula bar"' : '^="Edit cell"'}]`,
  );
