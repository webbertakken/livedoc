// Who is sent a person's work, in words beside the feature that sends it (docs/specs/007-editor/ai-assistance.md "Said
// where it goes"). The api names the company behind its key; a self-host's own endpoint has no name to give, and an
// older api gives none.
export const UNNAMED_AI_PROVIDER = 'this server’s AI provider';

export const aiProviderName = (company: string | undefined): string =>
  company ?? UNNAMED_AI_PROVIDER;
