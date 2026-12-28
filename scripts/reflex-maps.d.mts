/** Lays the scripts of every app, each with its map, in one folder as a browser knows them; gives how many maps there are. */
export declare function gatherMaps(
  apps: ReadonlyArray<{ readonly out: string; readonly servedAt: string }>,
  into: string,
): number;

/** Takes every source map out of an export, so none is served; gives how many there were. */
export declare function dropMaps(out: string): number;
