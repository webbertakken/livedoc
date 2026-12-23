/** Longer than any test run, in ms; see run-folder.js. */
export declare const LONGEST_RUN_MS: number;
/** Gives this test run a temporary folder of its own; the answer closes it. See run-folder.js. */
export declare function openRunFolder(): () => void;
export default openRunFolder;
