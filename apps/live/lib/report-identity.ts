// The identity a report goes with (docs/specs/016-platform/bug-reports.md "Filing", docs/specs/016-platform/
// abuse-reports.md "Filing"): the request's identity headers, as every api call carries them, else none, since a report
// never waits on sign-in. Empty values are left out.
export async function reportIdentityOrNone(
  identity: () => Promise<Record<string, string>>,
  log: string,
): Promise<Record<string, string>> {
  try {
    return Object.fromEntries(Object.entries(await identity()).filter(([, v]) => v !== ''));
  } catch (error) {
    console.warn(`${log} send.anonymous`, { error: String(error) });
    return {};
  }
}
