/**
 * The api's refusal of a delete that an approved connection may not make (docs/specs/015-api/public-api-and-tokens.md
 * §3.4 "What a connection may delete"): the CLI and the Trash say what to do about it.
 */
export const CONNECTION_CANNOT_DELETE = 'connection_cannot_delete';
