// An address an email can be sent to, as the api takes it and a form checks it before sending: one mailbox at one
// domain, written plainly. Not RFC 5322, whose quotes, comments and lists spell one mailbox in endless ways or name
// several, and which no account can hold.
export const EMAIL_ADDRESS_MAX = 254;

const EMAIL_ADDRESS = /^[^\s@"(),:;<>[\]\\]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u;

export function isEmailAddress(email: string): boolean {
  return email.length <= EMAIL_ADDRESS_MAX && EMAIL_ADDRESS.test(email);
}
