# Unsigned contributions

Status: **implemented**.

What the screen calls anonymous cannot be traced to its writer by anybody who receives it.
An idea in an [Idea box](idea-box.md) and an answer to a [live poll](live-poll.md) are unsigned.

## One rule

- Everything the room sends on passes one rule on its way out (`senderShownFor`, `packages/api-schema/src/room-sender.ts`).
- `SIGNED_OP_KINDS` lists the kinds of op that carry their sender's presence id: those a receiver draws beside a person.
- Every other kind leaves as `unsigned`, and so does a kind nobody has listed yet.
- The catch-up log keeps an op as it was sent, so a replay names nobody the live relay did not.
- `unsigned` is not `system`: only the room and the api send as `system`, and a client trusts that.
- A test sends every kind the room knows through the real room, and names the ones that may carry a sender.

## Nothing else ties it to the writer

- The words travel without an author, and the element has no field for one.
- An idea's id is random, made for that idea, so the writer's own page knows its card and nobody else learns from it.
- An answer to a poll leaves under a random name the room gives it for that poll alone, never under the collab key,
  which stands beside a name in the roster.
- Writing an idea selects nothing, so no ring with a name stands on the box.
- No log line of the room or the api says who sent an idea or an answer.

## The pointer

- A person's pointer over an idea box, or over an estimate card not revealed, is sent to nobody: resting on a card or in
  the field, it would say under their name what they answer (`overPrivateAnswer`).
- Their cursor leaves the others' boards at its edge and is back when the pointer is.

## The save

- The room stores an idea itself, from its ledger, whatever level its writer has.
- Once the room has answered, the writer's page counts the idea as saved, so its own saves leave it out.
- A save that changes nothing but the ideas in a box writes no Timeline event: the feed would put its sender beside them.
- With no room to answer, the writer's own save carries the idea, and the rule above keeps it out of the feed.
