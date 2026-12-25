// docs/specs/013-workspace/teams.md "The invitation's email": what an admin reads when the invite stands but a ceiling
// held its email back. The same words whichever ceiling, so they tell nothing about the address.
export function invitationEmailHeld(email: string): string {
  return `${email} is invited, but no email went out: too many invitation emails were sent lately. The invite is on their Invites page when they sign in with this address, so let them know yourself.`;
}
