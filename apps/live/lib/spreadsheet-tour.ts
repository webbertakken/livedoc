// The Spreadsheet tour's relaunch signal (docs/specs/029-sheets/spreadsheet-tour.md "Where it appears"): Settings'
// Tours › "Spreadsheets Tour", turned on and closed, reruns the tour. A window event keeps Settings decoupled from
// SpreadsheetTourHost, as the other tours' relaunches do.
export const SPREADSHEET_TOUR_RELAUNCH_EVENT = 'livedoc:spreadsheet-tour-relaunch';

export function requestSpreadsheetTourRelaunch(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SPREADSHEET_TOUR_RELAUNCH_EVENT));
}
