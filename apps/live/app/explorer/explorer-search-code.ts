// Search draws only while open, so the panel and the catalogues it searches (the help registry, the settings
// catalogue) load apart from the Explorer, fetched once the page is idle so the first press of the search key finds
// them in (docs/specs/016-platform/web-performance.md "A surface that is not on screen loads when it is").
export const loadExplorerSearch = () => import('./ExplorerSearch').then((m) => m.ExplorerSearch);
export const EXPLORER_SEARCH_CODE = [loadExplorerSearch] as const;
