# Signing

**Status: built.** Built: the engine reads the certificate
signatures a file arrives with (how each is encoded, its time by the signer's clock, its reason, what it covers, what
a certifying one allows, whom its certificate names, its time stamp) and checks each; the signatures panel,
the title row's signature chip and the two signed notices; drawn signatures and initials (the dialog's three ways,
keeping them, the Sign control, placing by a press, by Enter or into a signature field, Manage signatures, the panel's
drawn rows); signing with a certificate at B-B, or B-T through the host's time stamp authority and its relay, not
visible or visible in a box or an empty signature field, with or without a graphic, Lock after signing, the list of
what a signature will cover, a time stamp alone with its row, and verification information (B-LT) when signing and
in a time stamp alone's dialog through the revocation relay, and after signing on a signature's row; View signed
version and Compare with now ([Document tools](document-tools.md#comparing)); the changes listed under what a
signature covers; the visible signature's page button; a certified file's certification honoured, the fields a
signature locked read-only, Certify, and Editing's warning before a rewrite; the signed version kept for the
document's life and named in version history, and the "Signed an earlier version" rows
([Version history](version-history.md#the-signed-versions-on-the-signatures-panel)).

Two things are called a signature, and a [PDF document](pdf-document.md) has both (ruling C4): a **drawn signature**,
a picture of a signature placed on a page, and a **certificate signature**, a cryptographic signature over the file's
bytes made with a person's own certificate file. LiveDoc also checks the signatures a file arrives with. Sending a
document out for signature, and certificates issued by LiveDoc, are left out. Signing is Reviewing's
([Editing modes](editing-modes.md)). The research is [Signing](../../research/pdf-documents/signing.md).

## Drawn signatures

- **Making one** (Insert > Signature > Drawn signature, or the Sign control's **Add signature…**): a dialog with three
  ways, **Draw** (pointer or finger, pressure where the device gives it, with Clear), **Type** (the person's name in
  one of four script faces from the mark faces: Caveat, Pacifico, Lobster, Amatic SC `(default)`) and **Upload** (a
  PNG, JPEG or SVG; **Make the paper transparent**, ticked `(default)`, turns its near-white to clear). One colour:
  black `(default)`, blue, or the person's own from the [colour picker](../004-interface-design/colour-picker.md);
  an upload keeps its own colours. **Initials** (Insert > Signature > Initials, or **Add initials…**) are made the
  same way and kept apart. **Place** takes the Sign tool holding it; **Cancel** and Escape make nothing.
- **The picture** is made in the browser, never on the servers: a PNG with transparent paper, held to
  `PDF_CUSTOM_STAMP_MAX_SIDE_PX` on its longer side and `PDF_SIGNATURE_PICTURE_MAX_BYTES`, drawn smaller until it is.
  Drawn and typed ones are cropped to their ink `(default)`.
- **Kept for reuse**, where the person ticks **Keep this signature** (ticked `(default)`): a kept drawn signature is a
  [custom stamp](custom-stamps.md) marked for signing (`signing`: `signature` or `initials`), kept and owned as
  custom stamps are ([Where they are kept](custom-stamps.md#where-they-are-kept)): in this browser for a guest and from a
  document in This Browser, with the account otherwise, which the dialog says beside the tick. At most `PDF_KEPT_SIGNATURES`
  signatures and as many initials; the sixth of a kind is refused (`too_many_kept_signatures`): "You keep the most
  signatures LiveDoc keeps (5). Remove one in Manage signatures first.", or "initials" for initials, whose tick reads
  **Keep these initials**. Its name is "Signature" or "Initials" and its
  category "Signatures" or "Initials" `(default)`; it is never in the Stamp control or Manage stamps, nor counted
  against custom stamps. A kept signature is never in a document other people can read until it is placed, and is
  removed from **Manage signatures** at any time.
- **Manage signatures** (the Sign control's **Manage signatures…**): a dialog listing the kept signatures, then the kept
  initials, each by its picture, with **Remove**, which asks in place first: "Remove this signature? Signatures already
  placed stay." ("Remove these initials? Initials already placed stay." for initials) `(default)`. With none kept it
  reads "You keep no signatures yet." and offers **Add signature…**. A removal that fails reads "That signature couldn’t
  be removed. Try again."
- **Not kept**: it is placed once and kept nowhere but the document it is placed in; Select is in hand again after it,
  and taking another tool first lets it go, nothing placed `(default)`.
- **Its natural size** `(default)`: a signature 180 pt wide, initials 72 pt wide, its shape kept, held to a third of
  the page as a stamp is.
- **The Sign control** (the toolbar, Reviewing): a split toggle as the Stamp control is; its grid lists the kept
  signatures, the kept initials, then **Add signature…**, **Add initials…** and **Manage signatures…**. Pressed, it
  takes the Sign tool holding the signature it shows (the last taken, else the newest kept); with none kept it opens
  **Add signature…** `(default)`.
- **Placing**: with the Sign tool in hand, a press on a page places it at its natural size, centred on the press and
  held to the page; a press inside a **signature field** (one the file shows) fits it to the field's box, its shape
  kept, centred; where the page's fields cannot be read it is placed as on the page. Enter places it at the text caret,
  or the centre of the page in view, or into the focused signature field
  ([Accessibility](accessibility.md#keyboard-alone)). A placed one is then moved, resized and deleted as a mark is, by
  its maker; with a kept one the Sign tool stays in hand after a press `(default)`.
- **In the file** it is a stamp annotation with its own appearance, or the appearance of the signature field it sits
  in, written as an addition, so it invalidates nothing before it ([Saving](saving.md#addition-or-rewrite)). The mark
  is a stamp mark with `signing` set; its words are "Signature" or "Initials", never drawn.
- **On a page the file turns** it is placed and fitted on the page as it reads and stands at the page's turn, as
  every stamp does ([Marks](marks.md#on-a-page-the-file-turns)); a signature field's box is taken as it reads.
- **It proves nothing by itself.** The place it is made says so once: "A drawn signature is a picture. To prove who
  signed and that nothing changed since, use a certificate signature."
- Dates, names and other text beside a signature are Text marks; **Sign here** stamps show where one is wanted
  ([Marks](marks.md#stamps)).

## Certificate signatures

- **Signing** (Insert > Signature > Certificate signature): the person chooses their **certificate file** (`.p12` or
  `.pfx`) and gives its password; the dialog shows whom the certificate names, who issued it and when it expires.
  They may add a **reason**, a **place** and contact details, and choose **visible** (a box they drag on a page, or an
  empty signature field) or **not visible**.
- **The dialog** `(default)`, "Sign with a certificate", takes two steps. First **Certificate file** (**Choose
  file…**, a `.p12` or `.pfx` of at most `PDF_CERTIFICATE_FILE_MAX_BYTES`) and **Password**, then **Continue**,
  which reads the file here and empties the password field. Then it names the certificate ("Ada Lovelace, issued by
  Analytical Engines CA, expires 1 January 2036"), offers **Reason**, **Place** and **Contact details** (each at most
  `PDF_SIGNATURE_FIELD_MAX_CHARS`, trimmed), says "Time from this computer: 4 December 2026, 17:20", and ends in
  **Sign**, with **Back** to choose another file and **Cancel**. While it signs, Sign reads "Signing…" and nothing in
  the dialog can be changed; signed, the dialog closes and the panel lists the new signature. A refusal is said in
  the dialog, under its step's fields, and keeps what was given there, so Sign can be pressed again `(default)`.
- **Visible or not** `(default)`: the details step's tick **Show it on a page**, ticked. Ticked, **Sign** first asks
  where: the dialog steps aside and the notice bar reads "Drag a box for the signature, or choose a signature field.
  Esc goes back." with **Back**; the place chosen, the dialog returns and signs. Escape or Back lets the place go and
  the dialog returns, nothing signed.
- **Choosing the place** `(default)`: a drag on a page draws the box; a press places a box of
  `PDF_CERTIFICATE_BOX_WIDTH_PT` by `PDF_CERTIFICATE_BOX_HEIGHT_PT` centred on it, held to the page, and so does a
  drag narrower or lower than `PDF_CERTIFICATE_BOX_MIN_PT`; a press inside an empty signature field the file shows
  takes that field. Enter places the box at the centre of the page in view, and each empty signature field is a
  control, "Sign in <field>", as for a drawn signature ([Accessibility](accessibility.md#keyboard-alone)). A field
  already signed is not offered; one whose widget is apart from it is read as unsigned (the reader sees no further),
  and signing it again is refused as a signing that could not be made `(default)`.
- **In the file**, a box is a new signature field with its widget on the page, `Signature_<n>` the first number
  free, its appearance in the box; an empty field keeps its own widget, which takes the appearance. Both are written
  in the signing's own addition, never the bake, so the room's bake stays the browser's.
- **The certificate file never leaves the browser.** It is read by the page's own code, never uploaded, stored,
  logged or sent to the room; its key is imported as non-extractable where the browser allows and dropped when the
  dialog closes. A certificate is refused before signing where it is not valid on this computer's clock, or where
  its key usage names neither digital signatures nor non-repudiation. LiveDoc's servers never see the key or its
  password.
- **What is signed is the bake**: the stored file with every live change written in. The signature is appended as an
  addition (PAdES, `ETSI.CAdES.detached`), and **the signed file becomes the stored file**, for everyone, in one step
  ([Saving](saving.md#when-the-stored-file-is-replaced)). Changes made after it sit on top as live changes.
- **Before signing**, the dialog lists what the signature will cover: pages, marks, field values, and who made the
  live changes about to be written in, so a person signs what they see.
- **What it covers** `(default)`: the details step's list, kept current while the dialog is open. First "All 3 pages,
  as they show now." ("The 1 page, as it shows now." for one). Then, where live changes wait to be written in,
  "Written in as it is signed: 2 marks, 1 field value, 1 comment, 1 removal, 1 turned page.", naming only the kinds
  there are, in that order: marks added or changed, field values, comments made here, marks, fields or objects
  removed, pages turned. Then "By Ada Lovelace and Grace Hopper.": the names the marks, field values and comments
  carry, sorted, the first `PDF_SIGNING_COVER_NAMES` and then "and 2 others" ("and 1 other"). With none waiting:
  "No changes wait to be written in."
- **Levels**: LiveDoc signs at **PAdES B-B** always: the signature and the signer's certificate, with the time from
  the signer's own clock, and says so ("Time from this computer"). Where the host has configured a time stamp
  authority, the dialog offers **Add a time stamp** (B-T), and **Add verification information** (B-LT), which
  embeds the revocation data the issuer publishes; neither is a call docs.nu makes to a third party unless the host
  set one and its name is shown.
- **The time stamp authority** `(default)`: a host names one in the api's vars, `PDF_TIME_STAMP_URL` (the https
  address of an RFC 3161 authority) and `PDF_TIME_STAMP_NAME` (its name as people read it, "DigiCert"); one that asks
  for credentials takes them as the secret `PDF_TIME_STAMP_AUTHORIZATION`, sent as its `Authorization` header. With
  both vars set, `GET /api/capabilities` answers `pdfTimeStampAuthority` with the name; otherwise it is absent and no
  time stamp, verification information or time stamp alone is offered. docs.nu names none until one is chosen.
- **The relay** `(default)`: most authorities answer no browser (no cross-origin headers), so the page sends its time
  stamp query to `POST /api/pdf/time-stamp`, which forwards it to the configured address alone, follows no redirect,
  and answers the reply as it came. It takes a query of at most `PDF_TIME_STAMP_QUERY_MAX_BYTES` that is a well-formed
  RFC 3161 query (version 1, its imprint a SHA-256, SHA-384 or SHA-512 digest of that length, nothing after it), typed
  `application/timestamp-query`, from any owner who may sign (guests too; never an API token or a workbench session),
  at most `PDF_TIME_STAMP_RATE` a minute each where the host binds the limiter; a reply that is not
  `application/timestamp-reply`, is larger than `PDF_TIME_STAMP_REPLY_MAX_BYTES`, is not a 200, or comes later than
  `PDF_TIME_STAMP_TIMEOUT_MS` is answered 502 as `no_answer`. With no authority named it answers 404 `not_enabled`:
  time stamps are off, and signing works as ever. It logs no bytes.
- **A time stamp** `(default)`: where an authority is configured, the details step's tick **Add a
  time stamp from DigiCert**, ticked. Ticked, the time line reads "Time from DigiCert's time stamp, added as you sign",
  and the signature carries the authority's time stamp over its value (B-T), its room in the file
  `PDF_TIME_STAMPED_RESERVED_BYTES`; the visible appearance still shows this computer's time, the time it is drawn
  with. Where the authority does not answer, the dialog says "The time stamp service didn't answer. Sign with this
  computer's time instead?" with **Sign without it**, which signs at B-B, and Sign, which asks it again.
- **Verification information when signing** `(default)`: under the time stamp's tick, **Add verification
  information**, unticked, offered while the time stamp is ticked. Ticked, the signing also writes a DSS holding the
  certificates of the signer and of the time stamp and the revocation data their issuers publish (an OCSP reply, else
  a CRL), written as the revision that follows the signature's (B-LT). The page cannot reach an issuer's revocation
  service either, so it sends a certificate and its issuer to `POST /api/pdf/revocation`; the issuer certificates
  come only from what the certificate file and the time stamp carry, never fetched from the addresses they name. It
  runs only where an authority is configured. A certificate whose issuer publishes nothing, or does not answer, is
  signed at B-T with no DSS written, and the dialog's place for it says so after signing: "Signed with a time
  stamp. The issuer gave no revocation data, so no verification information was added.", the dialog staying open with
  it and **Done** `(default)`.
- **The revocation relay** `(default)`: the addresses come from a certificate a person chose, so the api treats them
  as given by the caller. `POST /api/pdf/revocation` takes JSON `{ kind: 'ocsp' | 'crl', certificate, issuer }`, each
  certificate base64 DER of at most `PDF_REVOCATION_CERTIFICATE_MAX_BYTES`, the body at most
  `PDF_REVOCATION_REQUEST_MAX_BYTES`, from any owner who may sign (never an API token or a workbench session), at
  most `PDF_TIME_STAMP_RATE` a minute each, shared with the time stamp relay. It fetches only the first OCSP responder
  (by GET, the request in its address) or the first CRL distribution point that certificate names: http or https, a
  public host on its scheme's default port, no user name or password, through the public fetch's guards; a redirect
  only to the same host, at most `PDF_REVOCATION_MAX_REDIRECTS`; within `PDF_TIME_STAMP_TIMEOUT_MS`; a reply of at
  most `PDF_REVOCATION_REPLY_MAX_BYTES` that is DER. It answers the reply's bytes as they came, else `not_enabled`
  (404, no authority named: signing works as ever), `forbidden`, `rate_limited`, `not_a_request` (400),
  `no_revocation` (404, the certificate names no such address) or `no_answer` (502, refused or unanswered). It logs
  no bytes, certificates or addresses beyond the host.
- **The visible appearance** shows the signer's name, the date, the reason and place where given, and optionally the
  person's drawn signature or a picture as its graphic; the text is real text, so it is read aloud. Its lines
  `(default)`: "Signed by Ada Lovelace", "4 December 2026, 17:20 GMT" (this computer's time and zone), "Reason: …",
  "Place: …"; each a line of its own, left-aligned in a thin frame, all at the largest size from
  `PDF_CERTIFICATE_TEXT_MAX_PT` down to `PDF_CERTIFICATE_TEXT_MIN_PT` at which they fit the box, and cut at the box
  below that. They are set in Helvetica, or in the mark faces where Helvetica lacks a character
  ([Marks](marks.md#words-in-every-script)).
- **On a page the file turns** `(default)`: the box is chosen and its lines and graphic laid out on the page as it
  reads ([Marks](marks.md#on-a-page-the-file-turns)), so they read upright. The widget carries `MK` `R` the
  page's turn, its appearance drawn upright in `BBox` with that turn as its `Matrix`, `Rect` the box as it shows;
  an empty field's widget turned by its own `MK` `R` is laid out by that turn instead.
- **Its graphic** `(default)`: while **Show it on a page** is ticked, the details step offers **Graphic**: **None**
  (chosen at first), each kept signature by its picture, and **Choose a picture…**, a PNG or JPEG of at most
  `PDF_SIGNATURE_PICTURE_MAX_BYTES`; any other file reads "Choose a PNG or JPEG picture of at most 1 MB." and is not
  taken. Chosen, the graphic stands in the box's left part, at most `PDF_CERTIFICATE_GRAPHIC_SHARE` of its width and
  its whole height less `PDF_CERTIFICATE_GRAPHIC_INSET_PT` all round, its shape kept and centred there; the lines
  take the rest of the box. In the file it is an image in the appearance, a PNG's see-through its soft mask, written
  in the signing's own addition. A kept signature's picture is read as the Sign control reads it; one that cannot be
  read refuses the signing as one that could not be made.
- **Lock after signing** (a tick in the dialog, **Lock the fields after signing**, unticked `(default)`, offered
  where the file has fields): the signature locks every field, so no value changes afterwards; marks and further
  signatures are still additions on top. In the file, the field's `/Lock` locks all fields and the signature carries
  the matching field lock reference, as the standard has it.
- **A time stamp alone** (Insert > Signature > Time stamp, where the host configured an authority): a document time
  stamp with no signer, proving the file existed as it is at that time; it replaces the stored file as a certificate
  signature does.
- **Its dialog** `(default)`: "Add a time stamp", reading "A time stamp from DigiCert proves this PDF existed as it
  is now. It replaces the stored file, as signing does.", then the list of what it will cover as the certificate
  dialog's, **Add verification information** (unticked; the authority's own certificates and revocation data), and
  **Add time stamp** ("Adding…" meanwhile) and **Cancel**. It is the bake time-stamped as an addition, an invisible
  field of its own (`Timestamp_<n>`, the first number free); an Editor's and a Participant's, as signing is, and the
  room checks a Participant's as a signature. A refusal is said as signing's are; the authority not answering reads
  "The time stamp service didn't answer. Try again later.". With verification information ticked and none come, it
  stays open reading "Time stamp added. Its issuer gave no revocation data, so no verification information was added."
  with **Done** `(default)`.
- **Verification information after signing**: where the host configured an authority, a signature's row offers **Add
  verification information**, which appends the revocation data for that signature as an addition.
- **Its button** `(default)`: on each row whose signature is intact and LiveDoc can check, while no DSS in the file
  already names it, for an Editor and a Participant. It appends a DSS with the certificates and revocation data of
  that signature and its time stamp, fetched as when signing, and replaces the stored file as signing does; the room
  checks a Participant's as a signature's addition (the catalogue's `/DSS` and new objects alone). Meanwhile it reads
  "Adding…"; where an issuer gave nothing it reads "The issuer gave no revocation data." and nothing is added.
- **Which signature, and whether a DSS names it** `(default)`: the row's signature is the one whose byte range ends
  where the row says the file ended when it was signed; a DSS names a signature where its VRI holds the SHA-1 of that
  signature's value (a DSS with no VRI names none). The addition holds that signature's data alone, as one revision
  after the bake. Where the host names no authority, or for a Viewer, the button is absent. Any other refusal reads as
  signing's do, under the row. The row's button is the panel's; the panel is read again once the stored file is
  replaced, and the row then shows no button.
- **Several signatures**: a signed file is signed again as an addition; each earlier signature stays valid and covers
  the state it signed.
- <a id="the-signed-file-is-checked-by-the-room"></a>**The signed file is checked by the room**: an Editor may replace the stored file by any trigger; a Participant's
  signed file must hold the live changes the room holds and a signature, and nothing else, since an addition could
  otherwise change pages, marks or the catalogue under the name of a signature
  ([Live editing and storage](live-editing-and-storage.md#replacing-the-stored-file)):
  - **The room bakes the live changes itself**, as the browser does (the same deterministic bake: the stored file, the
    live changes, their pictures and the mark faces they need), and the signed file must begin with the room's bake
    byte for byte. So every mark, field value and removal, and each one's appearance, is the room's own; a held
    mark's id with another appearance is no match. An edited text box is written by the reader's own binary, the one
    the browser runs, loaded by the room only for a bake that holds one ([Editing text](editing-text.md#in-the-file)).
    A stored file that claims a conformance and holds no live change is baked too, its claims taken out, in the browser
    as in the room ([Conformance claims](saving.md#conformance-claims)).
    Where the live changes ask a rewrite (a page turned, a text box edited), the bake is a rewrite: the signed file
    begins with it, not with the stored file, and is signed by a Participant as any other.
  - **What follows the bake is a signature and nothing else**, at most `PDF_SIGNATURE_ADDITION_MAX_REVISIONS`
    revisions (a signature, then its verification information), each judged against the file before it as PDF
    readers judge the changes allowed after signing: new objects, and old objects changed only where a signature
    changes them (the catalogue's `/AcroForm`,
    `/DSS` and `/Extensions`; the form's `/Fields` gaining signature fields and its `/SigFlags`; a page's
    `/Annots` gaining their widgets; an unsigned signature field gaining its value, appearance and lock, and its
    widget, where it has one apart, gaining its appearance). Each new
    signature field is a signature field, each widget carries no action, and no object is deleted. Each new signature
    covers its whole revision but itself ([The signatures panel](#the-signatures-panel)). Read by ranges,
    never the whole file.
  - **Mark faces and pictures come from the document's own blobs**: the signer's browser stores each face file the
    bake needs as a blob, and the room takes only a face whose SHA-256 is one LiveDoc ships (`MARK_FACE_HASHES`).
  - **What the room cannot bake, an Editor signs**: a stored file over `PDF_PARTICIPANT_SIGNING_MAX_BYTES`, a
    protected file, or a form whose fields calculate or format their values is refused, and the refusal says an Editor
    can sign it.
- **A file that cannot take an addition** (a repaired one) is not signed: "This PDF was damaged when it arrived.
  Download a repaired copy and sign that." ([Opening](opening.md#damaged-files))
- **Removing a certificate signature** is clearing its signature field, an Editor's act that says what it does: the
  signature's bytes stay in the file's earlier state, as the format has it; the field shows unsigned again.

## The signatures panel

The left panel's **Signatures** and the title row's signature chip. Each certificate signature is a row:

| Shown                            | Says                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Intact or not**                | "Not changed since it was signed", "Changed since it was signed" or "The signed content was changed": the bytes' digest against the signed one, the signature against the signer's certificate, and whether the file ends where the signature does |
| **What it covers**               | "The whole file", or "The signed version, before later changes, is intact", with those changes listed: what a page shows, other changes, pages changed, marks, fields filled, another signature, verification information                          |
| **Who the certificate names**    | The subject's name and organisation, the issuer, the validity dates, the serial number                                                                                                                                                             |
| **When**                         | The time, and whether it is the signer's clock or a time stamp, and by whom that says it is                                                                                                                                                        |
| **Reason and place**             | As the signer gave them                                                                                                                                                                                                                            |
| **What LiveDoc has not checked** | "LiveDoc hasn't checked who issued this certificate." Always, plainly                                                                                                                                                                              |

- **What a signature covers is read from its byte range**: the whole file where the range ends at the file's end,
  the file before later changes where it ends earlier.
- **A signature covers everything but itself**: its byte range is two runs, the first from the file's start, in order
  and inside the file. The bytes between them are one hexadecimal string: `<`, digits and white space, `>`.
  That string is the `/Contents` of this same signature, and the very bytes that are checked.
  Its dictionary lies in the signed bytes and holds `/ByteRange` and `/Contents` once each, the range as it is used.
  A signature of which any of this is not so covers nothing that can be said, whatever its digest says: the row reads
  "LiveDoc can't check this kind of signature.", never intact.
  It holds for a document time stamp and a certification alike, and for whatever goes by what a signature covers: the
  signed version, Compare, verification information, the room's check of a signed file, and what agents are told.
- **What a signature says of itself is read from its signed dictionary**: its kind, time, reason and what it certifies,
  never from a copy of that dictionary written into the file later.
- **The first words fit the file that is open** `(default)`: an intact signature over the file before later changes
  reads "Changed since it was signed", then "The signed version, before later changes, is intact".
  "Not changed since it was signed" stands where the signature covers the whole file, or where the changes after it are
  read and are verification information alone, which changes nothing a person sees; what it covers then reads "The
  whole file, but for verification information added later".
  The page button says the same, but waits for no reading of the changes.
- **The changes after it are read by comparing** `(default)`: the file as it stood when signed (its signed version)
  against the stored file, each opened in the engine's worker. A mark of the file's own is the same mark by its name
  in the file; it is added, removed, or changed where its kind, box, colour, opacity, words, state or date differ.
  A field is filled where its value or tick differs, a signature field aside; a signature is another where it is in
  the stored file and not in the signed version; pages are changed where their count, or a page's size or turn,
  differ. The live changes are not the file's, so they are never listed.
- **What came after a signature is said whole**: the comparison is joined to what the file's own objects say.
  Every object the later saves changed, added or freed is explained by a kind the panel lists: what a page draws, its
  box, turn or place, a mark, a field's value and look, a signature, or verification information.
  A change that is not explained is another change: a layer's setting, a page label, a script, a bookmark, a link, a
  title, a field moved or added.
  An object explained in one place is named in every other place that shows it: a picture a field and a page share is
  the page's too.
  Whatever can't be read as one addition after another, by LiveDoc's own reader and the writer alike, is another change.
  Only what a program writes of its own save goes unnamed: its date, its own name, the save's number, and an object
  nothing in the file points at.
- **They are listed under what the signature covers** `(default)`, each a line, in this order: "What page 1 shows was
  changed", "Other changes LiveDoc can't list", "Pages changed", "2 marks added on pages 1, 3", "1 mark changed on
  page 2", "1 mark removed on page 2", "3 fields filled", "1 more signature", "Verification information added". Where
  none of these is found: "Other changes LiveDoc can't list". While read: "Reading what changed…"; where the signed
  version cannot be read: "What changed couldn't be read." A signed version that no longer opens, as after a rewrite,
  is an answer of the engine, never an error, so the file stays open.
- **They are read when the Signatures panel shows the row** `(default)`, one signature at a time, the first
  `PDF_MAX_LATER_CHANGES_READ`; a row past those reads "Open Details to read what changed" and reads them when its
  Details open.
- **The signer is read from the signature's own bytes**: the certificate its signer names by issuer and serial
  number. A signature whose bytes are not a readable signed-data structure, pass `PDF_SIGNATURE_MAX_BYTES`, or name
  a certificate they do not carry has no signer to show; nothing is guessed from another certificate in it.
- **A browser cannot say whether a signer is trusted**: that needs a list of trusted issuers no page can read. So
  LiveDoc says what it can prove and never shows a green tick that means "trusted"; the row's glyph is "intact",
  "changed since", "changed" or "can't be checked", each with words.
- **View signed version** opens the file as it stood when that signature was made, read-only, from the bytes the
  signature covers; **Compare with now** shows what changed since ([Document tools](document-tools.md#comparing)).
- **Which rows offer it**: every certificate signature's and document time stamp's row whose covering can be said;
  a row reading "LiveDoc can't check this kind of signature." for its range offers none. Every role may.
- **Its bytes** are the stored file's first bytes, as many as the signature covers, read in this browser from the
  stored file the panel was read on; nothing is sent, and the live changes are not in it.
- **It opens over the whole window** `(default)`: a bar with "Signed version" and "Signed by Ada Lovelace · 21 Nov
  2026, 14:02 · Read only" (a document time stamp's: "Time stamp that says it is by DigiCert · …"; no time where the
  file gives none), and **Back to now**; under it the version as any PDF is drawn, in Viewing: its title row, pages,
  Find, zoom, its own signatures panel and Download, which saves the version's bytes as they are.
- **Nothing of now reaches it** `(default)`: no live changes, no one else on the tab, nothing that changes it, so
  no signed notice; a stored file replaced meanwhile leaves it as opened.
- **Back to now**, or Escape on its bar, closes it and puts focus back on the row's button; within the version, Escape
  is the version's own. It is a modal: the bar's words name it, and Tab stays inside it.
- **Download certificate** saves the signer's certificate as a `.cer` file.
- A signature whose kind LiveDoc cannot check (an unknown sub-filter or algorithm) reads "LiveDoc can't check this
  kind of signature."; nothing is guessed.
- **A row** reads, in order: the glyph and its words; "Signed by <name>, <organisation>" (or "No signer can be
  shown"); what it covers; when ("21 Nov 2026, 14:02 · Time from the signer's computer"); the reason; what a
  certifying one allows; the line on what LiveDoc has not checked; then **Details**, which discloses the issuer, the
  validity dates, the serial number and **Download certificate** `(default)`.
- **A time stamp is read from the signature's own bytes** `(default)`: its unsigned time stamp attribute, or a document
  time stamp's contents. Its time shows only where its message imprint is the digest of the signature's value (of the
  covered bytes, for a document time stamp), its signature verifies against the certificate in it, that certificate
  says it is for time stamps (the extended key usage of RFC 3161), and the time lies inside its validity.
  A time stamp that does not check reads "· Time stamp can't be checked" and the time is the signer's clock's.
- **No time stamp is called trusted**: anybody can make a certificate under any name, and LiveDoc keeps no list of
  authorities to check it against. When reads "21 Nov 2026, 14:02 · Time stamp that says it is by DigiCert, which LiveDoc
  hasn't checked", with the name the certificate gives itself.
- **A document time stamp's row** `(default)`: "Time stamp that says it is by DigiCert" in place of the signer ("A time
  stamp whose authority can't be shown" where its token does not check), its glyph and words as a signature's, what it
  covers, when, and the line on what LiveDoc has not checked.
- **Beyond `PDF_MAX_SIGNATURES_CHECKED`** a row reads "Checked when you open its details" until its Details open
  `(default)`.
- Drawn signatures are listed under their own heading, **Drawn signatures**, after the certificate signatures, in
  page order: "A drawn signature by Ada, page 3" or "Drawn initials by Ada, page 3" ("by someone" where the mark names
  nobody) `(default)`, then once the line that a drawn signature proves nothing by itself. A row is a button that goes
  to its page `(default)`.
- Signature fields still unsigned are listed with **Sign**.
- The check runs in the engine's worker, on Web Crypto, when the file opens and again when the stored file changes;
  it never asks a server.

## Certified files

A **certifying signature** carries what its signer allows afterwards: no changes; filling fields and signing; or
those and marks.

- **The file's certification** is its first certificate signature's, where that one certifies `(default)`: the
  standard lets only the first certify, so a later signature that says it certifies certifies nothing.
- LiveDoc reads it and honours it: a change the certifier forbade is refused with the reason, in Reviewing as in
  Editing.

| Certification                 | Field values, certificate signatures | Marks, comments, drawn signatures, deleting the file's own marks |
| ----------------------------- | ------------------------------------ | ---------------------------------------------------------------- |
| No changes                    | Refused                              | Refused                                                          |
| Filling in fields and signing | Allowed                              | Refused                                                          |
| Filling in, signing and marks | Allowed                              | Allowed                                                          |

- **The reason** `(default)`: "The person who certified this PDF doesn't allow changes." where it allows none, "The
  person who certified this PDF doesn't allow marks." where it allows filling in and signing, and "The person
  who certified this PDF doesn't allow changes to its pages." for a page's turn where it allows marks. A comment
  starts on a mark, so it is refused with its mark; a reply joins its thread's annotation and is refused alike.
- **Allowed under every certification** `(default)`: a time stamp alone and verification information, which the
  standard counts as no change; a page's turn and every rewrite are refused by all three.
- **Where it is held** `(default)`: the live changes refuse a forbidden change by name, `pdf_certified`, in the page,
  whatever way it comes (a tool, a key, a paste, an undo); Sign with a certificate is refused before its dialog opens
  where no changes are allowed. The room does not judge it: honouring a certification keeps the certifier's word for
  the people in LiveDoc, and a change sent past the page only breaks the certification, which every reader then
  shows. The certification holds from when the file's signatures are read; nothing is refused before then.
- **Certify** (in the certificate signature dialog, when the file has no signature yet, for an Editor): the details
  step's **Certify** choice, **Don't certify** `(default)`, "No changes allowed", "Filling in and signing allowed"
  or "Filling in, signing and marks allowed"; the choice is written with the signature, its DocMDP reference naming
  what it allows and the catalogue's `Perms` naming the signature, as the standard has it. It is offered once the
  file's signatures are read and none is there, a document time stamp counting as one `(default)`; a file signed
  already is never certified, its signing refused as one that could not be made. A Participant's signed file that
  certifies is refused by the room as holding more than a signature (`found=signature-field`).
- **A field a signature locked** (Lock after signing, or a lock the file arrived with) reads as read-only: its value
  stays as signed, in Reviewing as in Editing. A lock names every field, the fields it lists, or every field but
  those it lists.
- An Editor may still make a forbidden change through Editing, knowing it breaks the certification, after the warning
  below: a rewrite, which no certification allows.

## Changes after a signature

| Change after a signature                                                           | The earlier signature                                                 |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Marks, comments, field values, a drawn signature, another certificate signature    | Stays valid; it then covers the earlier state                         |
| A change its certification forbids                                                 | Refused in Reviewing; in Editing it reads as broken                   |
| A field it locked                                                                  | Refused                                                               |
| Recognised text written into the file ([Scans](scans.md#writing-it-into-the-file)) | Its bytes stay covered; the page's added content is a change after it |
| Page content, pages, document tools: any rewrite                                   | Broken: the file is rewritten                                         |
| Redaction, protection, reduce file size, flattening                                | Broken                                                                |

- **Reviewing never breaks a signature.** The notice bar says so on a signed file: "This PDF is signed. Reviewing
  keeps its signatures valid."
- **Editing breaks them, and says so first** (fork F8; Webber, 2026-12-23). The first rewriting change on a stored file
  that carries certificate signatures opens a dialog: "Editing will invalidate 2 signatures. The signed version stays in
  version history." with **Edit anyway** and **Cancel**. It is asked once per stored file per person; entering
  Editing shows the same line as a notice before anything is changed.
- **What the dialog counts and when** `(default)`: every certificate signature and document time stamp the panel
  lists, "1 signature" for one. The rewriting changes built are Tools > Flatten, whose dialog comes after it, and a
  page's turn, which no control makes yet. Edit anyway is kept for the stored file in this browser, under its key;
  Cancel changes nothing and asks again next time. A certified file says "Editing will invalidate 2 signatures
  and the certification." in place of the first sentence. The dialog is titled "Edit a signed PDF?"; it is asked once
  the file's signatures are read, and in Editing the notice bar's signed line is this one, whatever the checks found.
- **The signed version is kept**: the stored file as signed stays a previous version for as long as the document
  lives, not 30 days, and is named "Signed by <name>, <date>" in version history
  ([Saving](saving.md#previous-versions-and-version-history)).
- After a rewrite the panel shows the old signatures as "Signed an earlier version" with **View signed version**;
  the pages no longer show them as valid.
- The alternatives passed over, kept for the ruling: refusing Editing on a signed file; editing only a copy.

## Limits

| Constant                               | Value     | Why                                                                                                  |
| -------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `PDF_KEPT_SIGNATURES`                  | 5         | `(default)` Kept drawn signatures, and as many initials, a person                                    |
| `PDF_SIGNATURE_WIDTH_PT`               | 180       | `(default)` A drawn signature's natural width                                                        |
| `PDF_INITIALS_WIDTH_PT`                | 72        | `(default)` Drawn initials' natural width                                                            |
| `PDF_SIGNATURE_PICTURE_MAX_BYTES`      | 1,048,576 | `(default)` An uploaded signature picture; larger is scaled down                                     |
| `PDF_CERTIFICATE_FILE_MAX_BYTES`       | 1,048,576 | `(default)` A certificate file; real ones are a few kilobytes                                        |
| `PDF_SIGNATURE_FIELD_MAX_CHARS`        | 200       | `(default)` A reason, a place or contact details given when signing                                  |
| `PDF_PARTICIPANT_SIGNING_MAX_BYTES`    | 8,388,608 | Measured: a check peaks 61 MB over an empty file's at 8 MB, half of a room's 128 MB                  |
| `PDF_SIGNATURE_ADDITION_MAX_BYTES`     | 8,388,608 | `(default)` What may follow the bake in a Participant's signed file: a signature with its DSS        |
| `PDF_SIGNATURE_ADDITION_MAX_OBJECTS`   | 10,000    | `(default)` Objects in what follows the bake: a signature, its field, appearance and DSS are dozens  |
| `PDF_CERTIFICATE_BOX_WIDTH_PT`         | 180       | `(default)` A visible signature's box placed by a press: a drawn signature's width                   |
| `PDF_CERTIFICATE_BOX_HEIGHT_PT`        | 54        | `(default)` Its height: four lines at 12 pt                                                          |
| `PDF_CERTIFICATE_BOX_MIN_PT`           | 24        | `(default)` A drag narrower or lower than this is a press                                            |
| `PDF_CERTIFICATE_TEXT_MAX_PT`          | 12        | `(default)` The largest size a visible signature's lines are set at                                  |
| `PDF_CERTIFICATE_TEXT_MIN_PT`          | 4         | `(default)` The smallest; below it the lines are cut at the box                                      |
| `PDF_CERTIFICATE_GRAPHIC_SHARE`        | 0.4       | `(default)` The most of a visible signature's width its graphic takes                                |
| `PDF_CERTIFICATE_GRAPHIC_INSET_PT`     | 2         | `(default)` The space kept round the graphic, inside the frame                                       |
| `PDF_SIGNING_COVER_NAMES`              | 3         | `(default)` Names What it covers lists before "and 2 others"                                         |
| `PDF_SIGNATURE_RESERVED_BYTES`         | 32,768    | `(default)` Room kept in the file for the signature's bytes; a B-B signature is about 25 KB in all   |
| `PDF_TIME_STAMPED_RESERVED_BYTES`      | 65,536    | `(default)` Room for a signature with its time stamp token, a few kilobytes more than B-B            |
| `PDF_TIME_STAMP_QUERY_MAX_BYTES`       | 1,024     | `(default)` A time stamp query relayed; a real one is under 100 bytes                                |
| `PDF_TIME_STAMP_REPLY_MAX_BYTES`       | 65,536    | `(default)` A time stamp reply relayed; one with its authority's certificates is a few KB            |
| `PDF_TIME_STAMP_TIMEOUT_MS`            | 10,000    | `(default)` How long the api waits for an authority or a revocation service                          |
| `PDF_TIME_STAMP_RATE`                  | 30        | `(default)` Time stamps, and revocation fetches, a minute per owner                                  |
| `PDF_REVOCATION_REPLY_MAX_BYTES`       | 4,194,304 | `(default)` An OCSP reply or a CRL relayed; a large issuer's CRL runs to megabytes                   |
| `PDF_REVOCATION_CERTIFICATE_MAX_BYTES` | 16,384    | `(default)` A certificate sent to the revocation relay; real ones are one or two kilobytes           |
| `PDF_REVOCATION_REQUEST_MAX_BYTES`     | 49,152    | `(default)` The revocation relay's body: two certificates in base64 and their names                  |
| `PDF_REVOCATION_MAX_REDIRECTS`         | 2         | `(default)` Redirects a revocation service may give, each to its own host                            |
| `PDF_SIGNATURE_ADDITION_MAX_REVISIONS` | 2         | `(default)` Revisions after the bake: a signature or time stamp, then its verification information   |
| `PDF_MAX_SIGNATURES`                   | 1,000     | `(default)` Signatures read from one file; more are kept in the file and not listed                  |
| `PDF_SIGNATURE_MAX_BYTES`              | 1,048,576 | `(default)` One signature's bytes read; a signature with its certificates is tens of kilobytes       |
| `PDF_MAX_SIGNATURES_CHECKED`           | 200       | `(default)` Signatures checked on open; more are checked when their row is opened                    |
| `PDF_LATER_REVISIONS_MAX`              | 200       | `(default)` Saves after a signature read for what they changed; past it there are other changes      |
| `PDF_LATER_REVISIONS_MAX_BYTES`        | 64 MiB    | `(default)` What the objects one save packs together may inflate to                                  |
| `PDF_LATER_OBJECTS_MAX`                | 200,000   | `(default)` Objects looked through for what a change belongs to; past it there are other changes     |
| `PDF_SIGNATURE_DICTIONARY_MAX_BYTES`   | 64 KiB    | `(default)` How far before a signature's bytes its own dictionary is looked for                      |
| `PDF_MAX_LATER_CHANGES_READ`           | 20        | `(default)` Rows whose later changes are read as the panel shows them; each opens the signed version |

## Share roles

F7, ruled: a Participant signs, with drawn and with certificate signatures.

| Role            | Signing                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Editor**      | Places and removes drawn signatures; signs with a certificate; certifies; clears a signature field                     |
| **Participant** | Places drawn signatures and removes their own; signs with a certificate, which replaces the stored file by an addition |
| **Viewer**      | Reads the signatures panel, views a signed version, downloads a certificate; signs nothing                             |

## Keyboard and accessibility

- The Draw way has equals: Type and Upload make a drawn signature with no pointer; a kept signature is placed by
  Enter at the caret or the focused signature field, then moved by arrow keys.
- The certificate dialog is the shell's: every field labelled, the password field never echoed to a live region,
  errors tied to their field.
- A signature row's state is words, with a glyph beside them; "LiveDoc hasn't checked who issued this certificate" is
  part of the row's accessible name.
- A visible certificate signature on the page is a button named "Signed by <name>, <date>: <state>" that opens its
  row.
- **The page button** `(default)`: over each signed signature field the page shows, in the page's tab sequence
  after its marks and in every mode, named "Signed by Ada Lovelace, Analytical Engines, 21 Nov 2026, 14:02: Not
  changed since it was signed" (the row's signer, the time its bar gives, and its state). Enter or Space, or a press
  while Select is in hand, opens the Signatures panel and puts focus on its row; with another tool in hand the press
  is the tool's. A field is its signature's where the field's signature names the same byte range; a signed field no
  signature matches is named "Signed field <label>" and opens the panel.

## Telemetry and observability

- `Pdf · Added · Signature.<Drawn|Typed|Uploaded|Kept>`, `Pdf · Added · CertificateSignature.<BB|BT|BLT>`,
  `Pdf · Added · Certification.<NoChanges|FillAndSign|FillSignAndMark>`, `Pdf · Opened · SignedVersion`,
  `Pdf · Selected · InvalidateSignatures.<Edit|Cancel>`, `Pdf · Added · TimeStamp`,
  `Pdf · Added · VerificationInformation`. Never a signer's name, a reason or a certificate's contents.
- Fingerprints of time stamps `(default)`: in the page, `[pdf] time-stamp-failed reason=<no_answer|failed>` where an
  authority's time stamp was not had, `[pdf] time-stamped bytes=<n> ms=<n>` where a time stamp alone replaced the
  stored file, `[pdf] verification-added ocsp=<n> crls=<n>` and
  `[pdf] verification-missing count=<n>` where an issuer gave nothing; in the api,
  `[time-stamp] relayed status=<n> bytes=<n> ms=<n>`, `[time-stamp] refused reason=<reason>`,
  `[revocation] fetched kind=<ocsp|crl> host=<host> bytes=<n> ms=<n>` and
  `[revocation] refused reason=<reason> why=<why>`.
- Fingerprints: `[pdf] signatures-checked count=<n> intact=<n> changed=<n> unchecked=<n> ms=<n>`,
  `[pdf] signed level=<level> bytes=<n> ms=<n>`, `[pdf] sign-refused reason=<reason>` (`wrong_password`,
  `not_a_certificate_file`, `not_a_picture`, `expired`, `not_yet_valid`, `not_for_signing`, `damaged`, `changed`,
  `not_an_addition`, `not_the_bake`, `not_a_signature`, `cannot_check_size`, `cannot_check_protected`,
  `cannot_check_calculated`, `certified`, `failed`);
  `[pdf] change-refused reason=pdf_certified allows=<no-changes|fields|fields-and-marks>` where the live changes
  refused a change the certification forbids `(default)`; `[pdf] invalidate-signatures choice=<edit|cancel>` where
  Editing's question before a rewrite was answered `(default)`; `[pdf] sign-place-chosen way=<drag|press|key|field>`
  where a visible signature's place was chosen, and `[pdf] sign-place-let-go` where it was let go;
  `[pdf] sign-faces-stored count=<n>` where a Participant's browser stored the mark faces for the room, and
  `[pdf] sign-faces-failed` where one could not be; in the room,
  `[pdf] signature-check-refused reason=<name> found=<what>` with the room's refusal's name, and
  `[pdf] signature-checked bytes=<n> ms=<n>`; in the page,
  `[pdf] signature-placed way=<drawn|typed|uploaded|kept> field=<bool>`, `[pdf] signature-kept kind=<kind>`,
  `[pdf] signature-refused reason=<reason>` where a drawn signature was not made, kept or placed,
  `[pdf] signature-let-go` where one not kept was let go unplaced, `[pdf] signature-removed kind=<kind>` where a kept
  one was removed,
  `[pdf] signatures-failed reason=<error>` where the list could not be read,
  `[pdf] signed-version-opened bytes=<n>` and `[pdf] signed-version-failed reason=<error>` for View signed version,
  `[pdf] later-changes-read marks=<n> fields=<n> signatures=<n> pages=<bool> drawn=<n> verification=<bool>
other=<bool> ms=<n>`, `[pdf] later-objects-other found=<kinds>`, `[pdf] later-objects-unread reason=<name> bytes=<n>` and
  `[pdf] later-changes-failed reason=<error>` and `[pdf] later-changes-unread reason=<refusal> bytes=<n>` for the
  changes listed under what a signature covers,
  `[pdf] certificate-missing at=<n>` and
  `[pdf] certificate-failed reason=<error>` where Download certificate found none. No log ever carries a key, a
  password, a certificate or a name.

## Errors

| When                                                                                   | A person sees                                                                                                 |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The certificate file's password is wrong                                               | "That password didn't open this certificate file."                                                            |
| The file is not a certificate file                                                     | "Choose a .p12 or .pfx file."                                                                                 |
| The certificate has expired                                                            | "This certificate expired on 3 May 2026." **Sign anyway** is not offered                                      |
| The certificate is not valid yet                                                       | "This certificate is valid from 3 May 2026." `(default)`                                                      |
| The file is larger than a certificate file is                                          | "Choose a .p12 or .pfx file." `(default)`                                                                     |
| A file that cannot take an addition                                                    | "This PDF was damaged when it arrived. Download a repaired copy and sign that."                               |
| The signature could not be made or stored                                              | "This PDF couldn't be signed. Try again." `(default)`                                                         |
| The certificate may not be used for signing                                            | "This certificate isn't meant for signing documents."                                                         |
| The time stamp authority does not answer                                               | "The time stamp service didn't answer. Sign with this computer's time instead?"                               |
| Someone else replaced the stored file meanwhile                                        | "This PDF changed while you were signing. Review it and sign again."                                          |
| A Participant's signing would rewrite the file, though its live changes ask no rewrite | "Signing this PDF rewrites it, which only an Editor can do." `(default)`                                      |
| A Participant signs a file too large to check                                          | "This PDF is too large for the room to check your signature. An Editor can sign it." `(default)`              |
| A Participant signs a protected file                                                   | "This PDF is protected, so the room can't check your signature. An Editor can sign it." `(default)`           |
| A Participant signs a form that calculates                                             | "This form calculates its values, so the room can't check your signature. An Editor can sign it." `(default)` |
| A Participant's signed file holds more                                                 | "This PDF couldn't be signed. Try again." `(default)`, logged with what the room found                        |
| A change on a file certified for no changes                                            | "The person who certified this PDF doesn't allow changes." `(default)`                                        |
| A mark on a file certified for filling in                                              | "The person who certified this PDF doesn't allow marks."                                                      |
| A signed version could not be read                                                     | "The signed version couldn't be opened. Try again." `(default)`                                               |
