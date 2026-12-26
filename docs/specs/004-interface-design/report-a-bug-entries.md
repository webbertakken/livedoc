# Report a Bug entries

Where the way to report a bug sits on each screen, and how it looks there. What the form does is
[Bug reports](../016-platform/bug-reports.md).

## The rule

- **One standing entry per screen, in the screen's own style.** The plumbing is shared (one form, one opener,
  `useOpenBugReport()`); the controls are not, so a bottom bar's icon, an error card's button and a footer link each
  look like their neighbours.
- **The name is always "Report a Bug"**, title case like every LiveDoc control label; its icon is Lucide's `bug`, at
  the bar's own icon size and weight ([Iconography](./iconography.md)).
- **Error screens name the way to report.** A crash or a failed load is when a report is worth most, so the error
  card carries "Report a Bug" as a secondary button beside its retry action, never instead of it.

## Where each entry sits

| Screen                                                                       | Place                                                                                 | Style                                                |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Explorer header, editor actions group, office title row                      | Immediately before the account control (`AccountControls`)                            | The bar's own icon button, Hover card "Report a Bug" |
| A workbench frame's editor actions group or Explorer bottom bar (no account) | In the shared right-hand cluster (`ChromeControls`), after Search and before Settings | Chrome icon button, Hover card "Report a Bug"        |
| Connection and load error cards                                              | Under the retry button                                                                | Secondary button, small                              |
| An area's crash panel (`AreaErrorBoundary`)                                  | After "Try Again"                                                                     | Secondary button, extra small                        |
| Root error page                                                              | Under "Reload"                                                                        | Text link to `/report-a-bug`                         |
| Not-found card                                                               | Under "New Document"                                                                  | Secondary button                                     |
| Help centre contact page                                                     | The "Report a Bug" card, in place of the GitHub issues card                           | Secondary call-to-action link to `/report-a-bug`     |
| Help centre home, "Still stuck?"                                             | Beside "Contact us", in place of GitHub issues                                        | Outline button to `/report-a-bug`                    |
| Shared site footer                                                           | The Contact column, after Contact                                                     | Footer link to `/report-a-bug`                       |

Every chrome entry's hover card reads "Report a Bug" / "Tell us what went wrong. Opens a short form.".

## Beside the account

- Report a Bug sits right beside the account on every page that has an account control (Webber, 2026-11-29).
- So reporting a bug or an improvement is one press away wherever someone is: the Explorer and every document kind.
- The pair is one shared control (`AccountControls`): Report a Bug, then the account control, never apart.
- In the Explorer header it is a full-height header action, the bug glyph over "Report a Bug".
- In a drawn Explorer design's bar it is the bar's flat icon button, as the account beside it is.
- In the editor actions group it is the group's flat icon button, named beside its icon by Button Labels.
- In the office title row it is a round icon button, like Settings.
- It appears with the account control, once the session is read, so neither moves when the other arrives.
- On a host without sign-in there is no account control, and Report a Bug stands alone where the account would be.
- The account menu holds no Report a Bug item: the entry is right beside it.
- An error screen with an account control holds both: the icon beside the account, and the card's own button.
- The bottom bars carry Report a Bug only where no account control is drawn: a workbench frame.
- On a phone the Explorer header and the editor actions group keep it, as reporting is mid-task.
- On a phone the office title row folds it into More with the account; Help > Help improve LiveDoc opens the same form.

## The form's look

The form is a standard dialog (`Dialog`, `lg`), a sheet on a phone, with the dialog header, the fields in one column,
and the Send button pinned in the footer so it stays above a phone's keyboard. The screenshot preview is a bordered
thumbnail at most 12rem tall, its picture never stretched. What's Attached is a closed `<details>` disclosure in muted
text. Dark mode follows the app's palette like every dialog.
