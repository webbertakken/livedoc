// A UTC day as the worker issues ledger and the scan digest name it: `YYYY-MM-DD`.
export const utcDayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
