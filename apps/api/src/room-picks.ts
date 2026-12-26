// The picks on an estimate card in the room (docs/specs/012-collaboration/estimate-card.md "Who holds a pick"): what
// the room sends on is sealed until the card's reveal, and at the reveal the room tells everyone what was picked.
import {
  knownPicks,
  SEALED_PICK,
  withPicksSealed,
  type Element,
  type RoomElementOp,
  type ShapeElement,
  type TabLedger,
} from '@livedoc/document';

type Hooks = {
  /** The room's own store of tabs; null before it holds the document. */
  store: () => SqlStorage | null;
  readLedger: (tabId: string) => Promise<TabLedger>;
  /** Sends an op of the room's own to everyone, in order. */
  sequence: (op: unknown) => void;
};

type Op = {
  kind?: unknown;
  tabId?: unknown;
  elementId?: unknown;
  delta?: { kind?: unknown; value?: unknown; round?: unknown } | null;
  op?: RoomElementOp;
  tab?: { elements?: Element[] };
  elementOps?: RoomElementOp[];
};

export class RoomPicks {
  // The rounds told since the room woke, so an edit of a revealed card does not tell its picks again.
  private readonly told = new Set<string>();

  private readonly hooks: Hooks;

  constructor(hooks: Hooks) {
    this.hooks = hooks;
  }

  /** The op as everyone but its sender may have it. */
  sealed(op: unknown): unknown {
    const o = op as Op | null;
    if (typeof o?.tabId !== 'string') return op;
    const tabId = o.tabId;
    if (o.kind === 'el-delta')
      return this.holds(tabId, o) ? { ...o, delta: { ...o.delta, value: SEALED_PICK } } : op;
    if (o.kind === 'el' && o.op) return { ...o, op: this.sealedChange(tabId, o.op) };
    if (o.kind === 'changeset' && Array.isArray(o.elementOps))
      return { ...o, elementOps: o.elementOps.map((each) => this.sealedChange(tabId, each)) };
    if (o.kind === 'tab' && Array.isArray(o.tab?.elements))
      return { ...o, tab: { ...o.tab, elements: o.tab.elements.map(withPicksSealed) } };
    return op;
  }

  private sealedChange(tabId: string, op: RoomElementOp): RoomElementOp {
    if (op.kind === 'add' || op.kind === 'update')
      return { ...op, element: withPicksSealed(op.element) };
    if (op.kind !== 'patch' || !('responses' in op.set)) return op;
    // A patch of a card's answers says no more than that they changed: the answers travel one by one.
    const card = this.storedCard(tabId, op.id);
    const { responses: _answers, ...set } = op.set;
    return card?.shape === 'estimate' ? { ...op, set } : op;
  }

  // Held unless the store says this is no estimate card, or one revealed in this very round. A card's next round
  // starts closed, and a card not stored yet is not known to be anything else.
  private holds(tabId: string, { elementId, delta }: Op): boolean {
    if (delta?.kind !== 'response' || typeof delta.value !== 'string') return false;
    if (typeof elementId !== 'string') return false;
    const card = this.storedCard(tabId, elementId);
    if (card && card.shape !== 'estimate') return false;
    return card?.responsesRevealed !== true || card.collabRound !== (delta.round ?? undefined);
  }

  private storedCard(tabId: string, elementId: string): ShapeElement | null {
    try {
      const row = this.hooks
        .store()
        ?.exec(
          `SELECT e.value AS card FROM tabs t, json_each(t.data, '$.elements') e
            WHERE t.id = ? AND json_extract(e.value, '$.id') = ?`,
          tabId,
          elementId,
        )
        .toArray()[0];
      return row ? (JSON.parse(row.card as string) as ShapeElement) : null;
    } catch (error) {
      console.warn('[room] card-read-failed', { tabId, elementId, error: String(error) });
      return null;
    }
  }

  /** Follows an op just sent: the picks of each card it shows revealed go out, once for a round. */
  async tellRevealed(op: unknown): Promise<void> {
    const o = op as Op | null;
    if (typeof o?.tabId !== 'string') return;
    const tabId = o.tabId;
    const cards = revealedIn(o).flatMap((id) => {
      const card = this.storedCard(tabId, id);
      if (card?.shape !== 'estimate' || card.responsesRevealed !== true) return [];
      const round = `${tabId} ${id} ${card.collabRound ?? ''}`;
      if (this.told.has(round)) return [];
      this.told.add(round);
      return [card];
    });
    if (cards.length === 0) return;
    const ledger = await this.hooks.readLedger(tabId);
    for (const card of cards) {
      const picks = knownPicks(card, card, ledger.elements[card.id]);
      const round = card.collabRound;
      for (const pick of picks.values())
        this.hooks.sequence({
          kind: 'el-delta',
          tabId,
          elementId: card.id,
          delta: { kind: 'response', ...pick, ...(round ? { round } : {}) },
        });
      console.info('[room] picks-told', { tabId, elementId: card.id, picks: picks.size });
    }
  }
}

// The estimate cards an op shows revealed, or sets to be.
function revealedIn(op: Op): string[] {
  const ofElement = (el: Element) =>
    el.type === 'shape' && el.shape === 'estimate' && el.responsesRevealed === true ? [el.id] : [];
  const ofChange = (change: RoomElementOp) => {
    if (change.kind === 'add' || change.kind === 'update') return ofElement(change.element);
    return change.kind === 'patch' && change.set.responsesRevealed === true ? [change.id] : [];
  };
  if (op.kind === 'el' && op.op) return ofChange(op.op);
  if (op.kind === 'changeset') return (op.elementOps ?? []).flatMap(ofChange);
  return op.kind === 'tab' ? (op.tab?.elements ?? []).flatMap(ofElement) : [];
}
