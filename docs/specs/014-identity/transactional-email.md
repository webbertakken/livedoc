# Transactional & lifecycle email

**Status: in progress.** Optional, off by default. Lets the api worker send a small set
of account emails, sign-in codes included. Like sign-in ([Auth + guest access](auth-and-guest-access.md)) and AI
([AI Assistance](../007-editor/ai-assistance.md)), it is **entirely gated on configuration**: with no email
transport the whole feature is inert (no sends, no new request work) and everything else behaves exactly as
before. Guests and the canvas stay
account-free and never receive email.

## 1. What we send

Five messages, two kinds:

**Lifecycle (onboarding) — signed-in users only:**

1. **Welcome** — sent the first time we see an authenticated user. Tips on
   building a first document (shapes, arrows, templates).
2. **Week 1** — ~7 days after the welcome. Tips on the Explorer (folders,
   search, recents, sharing from the grid).
3. **Week 2** — ~14 days after the welcome. Introduces Teams (shared documents,
   inviting people, Admin/Member roles — [Teams](../013-workspace/teams.md)).

**Transactional — always send (when the feature is on):**

4. **Team invite** — when an email address is invited to a team ([Teams](../013-workspace/teams.md)), the
   invitee gets a message with a link to sign in and view/accept the invite
   (`/explorer/invites`), and a quieter **Decline invite** link to
   `/join/decline?token=<token>` that turns it down with no account and no
   sign-in ([Teams → Declining from the email](../013-workspace/teams.md#declining-from-the-email)).
5. **Account deleted** — after a user deletes their account (spec: account
   self-deletion), a confirmation that the account and its data are gone.

[Account settings & email notifications](profile-and-email-notifications.md) adds two further opt-out
notifications — **someone joined my document** and **someone responded to my team
invite** — read from the [User preferences](../007-editor/user-preferences.md) preference blob, set in the Settings dialog.

**Later additions (same gate + best-effort `ctx.waitUntil` contract):**

6. **Activation nudge** (#4, onboarding) — ~3 days after sign-up, to anyone who
   still has zero documents (`dueForActivation`'s `NOT EXISTS` check). Daily cron,
   opt-out `notifyTips`. `activation_sent_at`, migration 0031.
7. **Win-back** (#5, opt-out `notifyTips`) — one-shot for owners quiet ~4 weeks
   (last document activity via the newest `documents.saved_at`; zero-document owners are excluded,
   that's #4's job). Daily cron. `winback_sent_at`, migration 0032.
8. **Milestone** (#6, opt-out `notifyMilestones`) — a celebration when an owner's
   document count reaches 10, fired on a genuine create. Atomic `claimMilestone`
   dedups a burst of saves. `milestone_sent_at`, migration 0033.
9. **API-token expiry** (#3, transactional) — 7 days before a token's 6-month
   expiry, so a script / connected tool doesn't silently break. Daily cron.
   `api_tokens.expiry_warned_at`, migration 0030.
10. **New comment** (#1, opt-out `notifyComments`) — when someone other than the
    owner comments on a document (either comment path), the owner is emailed
    **immediately** (no cron). Never includes the comment text. On the tab save
    it counts only the saver's own new comments: a save can carry a peer's
    comment that reached the saver live first, and that is not the saver
    commenting.
11. **Action assigned** (opt-out `notifyActionAssigned`) — a teammate assigned
    the recipient an action ([Assigned actions](../012-collaboration/assigned-actions.md)).
12. **Mentioned** (opt-out `notifyMentions`) — a teammate @-mentioned the
    recipient in a comment ([Comment mentions](../012-collaboration/comment-mentions.md)). Unlike the owner's new-comment email it
    quotes the comment (the first 280 characters): the recipient was named in
    it, and the document is in their own team's library.
13. **Team invite reminders** (transactional, kinds `TeamInviteReminder1` /
    `TeamInviteReminder2` / `TeamInviteReminder3`) — 1, 7 and 21 days after an
    invite nobody has answered, from the daily cron, each with its own Decline
    invite link. The invite expires (is rejected) 28 days after it was sent. Not
    opt-out: the recipient may have no account to hold a preference, and the
    Decline link is the one-click way to stop them. Stamps on the invite's own
    `team_members` row (`reminder1_sent_at` to `reminder3_sent_at`, `reminder_attempts`, `clock_started_at`, migration 0095); see [Teams → Reminders and expiry](../013-workspace/teams.md#reminders-and-expiry).
14. **Something is waiting** (transactional, kind `InviteeWaiting`): a teammate assigned an action to, or mentioned,
    someone who has not answered their team invite. See [Before they accept](#before-they-accept).
15. **Worker issue** (transactional, operator only, kind `WorkerIssue`): a new or returning worker error, to the
    Bug Tracker's owner, at most 10 an hour. Not opt-out: it stops when the Issues automations or the webhook secret
    go. See [Worker issues](../016-platform/worker-issues.md#the-email).
16. **Operator notice** (transactional, operator only, kind `OperatorNotice`): this host tells the Bug Tracker's owner
    something about itself, such as a ceiling met or its database overloaded. Whoever sends one says how often. See
    [Written rows](../016-platform/written-rows.md#webber-hears-of-it) and
    [Read limit](../016-platform/read-limit.md#webber-hears-of-it).

The three opt-out lifecycle/notification categories (`notifyComments`,
`notifyTips`, `notifyMilestones`) join the [Account settings & email notifications](profile-and-email-notifications.md) pair in `getNotificationPrefs`
and as switches in Settings > Notifications; every opt-out email's footer links to
`/explorer?settings=notifications` (also emitted as a `List-Unsubscribe` header; the old `/explorer/profile` URL in already-sent mail redirects there, see [Account settings & email notifications](profile-and-email-notifications.md)) so the
recipient can turn it off in one click. `notifyTips` governs **every** tip /
check-in after the immediate welcome, i.e. week 1, week 2, the activation nudge,
and win-back all respect it, and so all four carry that footer and header; only
the welcome (sent when the account is created, before any toggle could exist) is
unconditional and carries neither. The opt-out toggles are
documented for users in the [Email Notifications](../../../apps/help/app/account-and-data/email-notifications/page.mdx)
help article.

## 2. Gating: a transport is the switch

One port (`apps/api/src/email/transport.ts`), and the first transport configured carries every email:

1. **The outbox**, when `EMAIL_OUTBOX` is `1` (previews and the local e2e stack): nothing is sent; each message
   is kept in `email_outbox` and `GET /api/preview/outbox?to=<address>` reads the newest back. The daily cron
   keeps a day of it.
2. **Cloudflare Email Service**, through the `EMAIL` send_email binding: docs.nu's transport. It needs the From
   domain onboarded under Email Sending, and it takes transactional mail only.
3. **Resend**, when `RESEND_API_KEY` (secret) is set and there is no binding: a self-host off Cloudflare's
   sending.

With none, `emailEnabled(env)` is false and every send is a no-op; no `email_lifecycle` writes happen either.

- `EMAIL_FROM` (plain var, optional): the From identity, `LiveDoc <hello@docs.nu>` by default.
- `APP_BASE_URL` (plain var, optional): public origin for links in emails, `https://docs.nu` by default.
- Every send but a sign-in code is best-effort (`sendEmail` never throws). A sign-in code's failure is the
  person's to see (`sendSignInCodeEmail`, [Auth + guest access](auth-and-guest-access.md#email-for-sign-in)).

### Ceilings

A ceiling on emails is counted in one place, `apps/api/src/email/mail-allowance.ts`, whatever the email.

- **D1 counts, in one conditional statement.** An email takes one from every limit that counts it, or from none
  while any of them is full, so two requests at the same moment never share the last one.
- **Each limit has a window**: a UTC hour, day or month. A refusal says when every full limit is open again.
- **A mailbox is counted, not a spelling.** For counting only, an address loses its case and its `+tag`, and at Gmail
  its dots, because all of those reach one mailbox. The email goes to the address as it was given.
- **An email that cannot be counted does not leave.**
- **Storage.** `mail_allowance (bucket, ends_at, count)`, migration 0137. The bucket is the SHA-256 of what is counted,
  so no address, account or network is stored in the clear. The daily cron deletes every window that has ended.

**What counts against what** (`apps/api/src/email/ceilings.ts`). Every email names where its address comes from.

| Counted                                        | Hour | UTC day                             | UTC month |
| ---------------------------------------------- | ---- | ----------------------------------- | --------- |
| The account that typed the address             | 40   | 60                                  |           |
| The mailbox, for emails to typed addresses     |      | 3                                   | 8         |
| The mailbox of an account, for everything else |      | 3.5% of the provider's, at least 10 |           |
| All emails to typed addresses together         |      | 20% of the provider's               |           |
| Everything but sign-in codes and operator's    |      | 35% of the provider's               |           |

- **A typed address** is one that somebody entered and whose owner has agreed to nothing: a team invite, its
  reminders, what a teammate sends an invitee, and the receipt of an abuse report. They share one count.
- **The account is counted**, whatever session, token, team or workbench asks. A reminder counts for whoever sent the
  invite. A visitor who reports abuse has no account, so only the mailbox and the totals count.
- **A mailbox of an account** gets at most a tenth of what all of them share: 35 a day at docs.nu. So nobody uses up the
  others' notices by writing to themselves. The hourly caps of [notices](../034-text-documents/review.md#notifications)
  (12 for each person) and of mentions and assigned actions (60 for each sender) stay beside it and spread a busy day.
- **A sign-in code always finds room.** The provider's day may touch two UTC days, and twice 35% is still less than it
  sends. Sign-in codes take nothing from these ceilings: they have
  [their own](auth-and-guest-access.md#how-often-a-code-may-be-asked-for), a tenth of the provider's day for codes that
  strangers ask for, and accounts keep what is left.
- **The provider's day** is `EMAIL_DAILY_LIMIT`, 1000 when unset, which is what Cloudflare Email Service allows
  docs.nu. A deployment whose provider sends fewer sets it.
- **Over a ceiling the email is not sent, and what it was about still stands.** It is not queued, and it is no failure
  of the address. The log says `[email] held` with the kind of ceiling, never the person or the mailbox.
- **The operator's own email** ([Worker issues](../016-platform/worker-issues.md#the-email)) is not counted here: it must
  leave when D1 is what broke, and it has a cap of its own.

### Words a person typed

A name or a comment reaches an email as words, never as an address to follow.

- **Taken apart.** A space goes in after each dot of a domain and before the slashes of a scheme, in the subject, the
  text and the HTML, so no mail program makes a link of it. "evil.example/pay" reads "evil. example/pay".
- **Left out.** An email to an invitee says "a team" when the team's name holds such an address.
- **Characters nobody sees** (zero-width spaces, direction marks) are dropped from typed words.
- **Who answered an invite** keeps their email address whole: they proved it theirs.
- Every template puts typed words through `apps/api/src/email/typed-words.ts`.

### Before they accept

Someone invited to a team who has not said yes gets none of a teammate's words. When a teammate assigns them an action
or mentions them, they are told that something is waiting in a team that invited them, and nothing more: no team name,
document, sender or text. One sender causes at most one such email a day to the same address. Once they have accepted,
they get what every teammate gets.

## 3. Data model

One table, keyed by the owner id (the account id — lifecycle email is
account-only). Migration `0029_email_lifecycle.sql`:

```sql
CREATE TABLE IF NOT EXISTS email_lifecycle (
  owner_id        TEXT PRIMARY KEY,   -- account id (acct_…)
  email           TEXT NOT NULL,      -- the account's verified address
  created_at      INTEGER NOT NULL,   -- when the account was created (ms)
  welcome_sent_at INTEGER,
  week1_sent_at   INTEGER,
  week2_sent_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_email_lifecycle_due ON email_lifecycle (created_at);
```

The `email` is only ever the address the account was created with, which every account has verified (an email
code proves it, and Google verifies its own): never a client-supplied value, never a guest. Rows exist only
for accounts.

## 4. Sign-up detection: the account's creation

Sign-up is the account's creation, which better-auth reports to LiveDoc's own hook (`user.create.after` in
`apps/api/src/auth/identity-hooks.ts`), once per account whichever method made it. Only when `emailEnabled`, the hook
does an `INSERT OR IGNORE` into `email_lifecycle` with the account's address. If a **new** row was created
(`meta.changes === 1`), it sends the welcome and stamps `welcome_sent_at`. Were the row already there, it would
instead take the given address when it differs (an `UPDATE` guarded on `email <> ''` and on the address actually
changing), and "is new" stays the insert's answer alone. All of this runs in the background (`waitUntil`) so it never
delays the sign-up, and is wrapped so an email or D1 hiccup can't fail it.

**Turning email on later welcomes nobody already there.** An account created while email was off gets no row, and
only an account's creation writes one, so a deployment that switches email on never mails the accounts it already
has. A row whose `email` is the empty string is a **suppression row**: every due-query skips it and an address update
leaves it as it is, so an operator can keep an account out of the series by writing one.

## 5. Scheduling the series — the existing daily cron

The api worker already runs `crons = ["0 3 * * *"]`. Its `scheduled()` handler
gains a step (guarded by `emailEnabled`): select a bounded batch of rows where
`created_at <= now - 7d AND week1_sent_at IS NULL`, send the Explorer email and
stamp `week1_sent_at`; same for `14d` / `week2_sent_at` (Teams). Daily cadence
means "after 1 week" resolves to the first daily run on/after day 7 — close
enough for onboarding; no per-user timers.

A failed send (the welcome inline, or any stage in the sweep) leaves its stamp
unset for the next run to retry, and counts against the row: `send_attempts`
goes up by one and `last_attempt_at` records when (migration 0086). Once a row
reaches `MAX_SEND_ATTEMPTS` (3, in `db/email-lifecycle.ts`) every due-query
skips it, so an address that always fails (a deleted mailbox, a hard bounce)
cannot hold a place in the oldest-first batch for good; the sweep logs
`[email-lifecycle] giving up` once, when it does. A successful send, or an
address update (§4), resets the count to zero.

## 6. Code shape

- `apps/api/src/email/client.ts` — `emailEnabled(env)` + `sendEmail(env, msg)`
  (POST `https://api.resend.com/emails`, `Bearer RESEND_API_KEY`). Never throws:
  returns `{ sent }` and logs on failure, so email is always best-effort and
  never blocks or fails the caller.
- `apps/api/src/email/templates.ts` — the `{ kind, subject, html }` builders
  (on-brand, inline-styled HTML; links use `APP_BASE_URL`). `kind` is the
  template's telemetry token (see below): it rides on the builder's return so
  it reaches `sendEmail` through the spread every caller already writes,
  instead of being re-stated (and forgotten) at each call site.
  **Branding.** Every builder renders through one shell, so every email looks
  the same: a brand-gradient band across the top of the card (sky-400 to
  blue-700, flat `#0ea5e9` where a client drops gradients), the logo mark beside
  the "Live"/"Doc" wordmark in the header, a brand-50 page behind the card,
  and a footer under the card with the lockup again, the tagline ("Documents
  of every kind, together, in real time. Free and open source.") and a link to the
  site. Both lockups link to `APP_BASE_URL`. The mark is a transparent 64px PNG
  (`/email/livedoc-mark-64.png`, shown at 28px in the header and 22px in
  the footer) served by the marketing app and written by `pnpm icons:brand`,
  because Gmail and Outlook drop SVG and most clients block `data:` images.
  Its `alt` is empty, since the wordmark beside it names the product when
  images are blocked. The path is permanent: every email already sent points
  at it.
- `apps/api/src/db/email-lifecycle.ts` — sighting upsert (returns "is new", and
  refreshes a returning owner's address), the
  two due-queries + mark-sent, and row deletion (called from `deleteAccount`).
- Hooks: welcome on account creation (`auth/identity-hooks.ts`), week1/week2 in `scheduled()`,
  invite in `routes/teams.ts` (invite create), invite reminders + expiry in
  `scheduled()` via `email/team-invite-reminders.ts`, deletion in `routes/account.ts`.

All sends use `ctx.waitUntil` (or are already in the cron) — email is never on
the request's critical path.

**Counting sends ([Telemetry + public transparency dashboard](../017-telemetry/telemetry.md)).** `sendEmail` writes one
anonymous `Email·Sent·<kind>` row straight to the events table, and a failure
writes `Error·Api·Http<status>.SendEmail` (or `Network.SendEmail` when the
request never completed). Server-side rather than through `POST /api/events`
because nothing about an email reaches a browser: the send happens in a cron or
a `waitUntil` after the response has gone, so this is the only place that can
count it. Before this, the whole lifecycle series was unmeasurable and a dead
`RESEND_API_KEY` was invisible — every failure went to `console.error` and
nowhere else. Gated on `TELEMETRY_ENABLED` like every other emit, and its own
failure is swallowed: telemetry must never turn a delivered email into a thrown
send. The template kind and nothing else goes on the wire — never an address, a
name, or a recipient count.

## 7. Privacy / security

- The address is the account's verified one, except where §2 "Ceilings" names a typed address.
- Words a person typed appear only where a message is about them, and never as an address to follow
  ([Words a person typed](#words-a-person-typed)).
- The team invite and its reminders go to an address an Admin typed, which may
  have no account: that is why they carry no account footer, and why their only
  credential is the single-purpose decline token, stored hashed
  ([Teams → Declining from the email](../013-workspace/teams.md#declining-from-the-email)).
- Off by default; self-hosters opt in by providing their own Resend key + domain
  (keeps [Open source + distribution](../002-project-scope/open-source-and-business-model.md) self-hosting intact — no required SaaS call).

## 8. Out of scope (for now)

Unsubscribe endpoint for the lifecycle series, dark-mode email variants, bounce handling beyond the attempt cap in §5 (Resend handles
delivery; sends are best-effort and idempotent via the `*_sent_at` stamps). Per-notification
**email preferences** are no longer out of scope — [Account settings & email notifications](profile-and-email-notifications.md)
adds an opt-out toggle for each of its two transactional notifications, stored
in the [User preferences](../007-editor/user-preferences.md) preference blob.
