// A page's draw order as Arranging changes it (docs/specs/035-pdf-documents/objects.md "Arranging"): every object of
// the page stands at a rank, the file's own at their index in the page's content, an edited text box's lines half a
// step below the page's object count, the pictures added from the count on and the shapes added after them; an
// object given an order stands at it instead. And the four steps of Format > Arrange as the rank each gives. Pure;
// plain values, checked as they arrive from other people's browsers.

/** Format > Arrange's steps, as its items name them. */
export const OBJECT_ORDER_STEPS = ['front', 'forward', 'backward', 'back'] as const;
export type ObjectOrderStep = (typeof OBJECT_ORDER_STEPS)[number];

/** An object as the order reckons it: its name, its own rank, and its order where it has one. */
export type OrderedObject<Name> = {
  readonly name: Name;
  readonly own: number;
  readonly order?: number;
};

/** Where an object stands: its order, or its own rank. */
const rankOf = ({ own, order }: { own: number; order?: number }): number => order ?? own;

/** Lowest first; at equal ranks, as they stand without orders. */
const lowestFirst = <Name>(a: OrderedObject<Name>, b: OrderedObject<Name>): number =>
  rankOf(a) - rankOf(b) || a.own - b.own;

export const ObjectOrder = {
  /** An entry's `order`: undefined where it has none; null where it is no finite number. */
  parse: (value: unknown): number | undefined | null => {
    if (value === undefined) return undefined;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  },

  /** The rank an edited text box's lines stand at, on a page of `count` objects. */
  textRank: (count: number): number => count - 0.5,

  /** The rank the `at`th object added to a page of `count` objects stands at, pictures first, then shapes. */
  addedRank: (count: number, at: number): number => count + at,

  /** Where an object stands. */
  rank: rankOf,

  /** Objects in the order the page draws them: lowest first, at equal ranks as they stand without orders. */
  sorted: <Name>(objects: readonly OrderedObject<Name>[]): OrderedObject<Name>[] =>
    [...objects].sort(lowestFirst),

  /**
   * The order `step` gives the object named `name` among `objects`, the page's pictures and shapes, on a page of
   * `count` objects; null where it already stands there, or is not among them.
   */
  step: <Name>(
    objects: readonly OrderedObject<Name>[],
    name: Name,
    step: ObjectOrderStep,
    count: number,
  ): number | null => {
    const sorted = ObjectOrder.sorted(objects);
    const at = sorted.findIndex((object) => object.name === name);
    const object = sorted[at];
    if (!object) return null;
    const rank = rankOf(object);
    const top = sorted.at(-1)!;
    const bottom = sorted[0]!;
    switch (step) {
      case 'front':
        return at === sorted.length - 1 && rank >= count
          ? null
          : Math.max(count - 1, rankOf(top)) + 1;
      case 'back':
        return at === 0 && rank < 0 ? null : Math.min(0, rankOf(bottom)) - 1;
      case 'forward': {
        const next = sorted[at + 1];
        if (!next) return null;
        const above = sorted[at + 2];
        const whole = Math.floor(rankOf(next)) + 1;
        const upper =
          above && rankOf(above) > rankOf(next) ? Math.min(whole, rankOf(above)) : whole;
        return (rankOf(next) + upper) / 2;
      }
      case 'backward': {
        const previous = sorted[at - 1];
        if (!previous) return null;
        const below = sorted[at - 2];
        const whole = Math.ceil(rankOf(previous)) - 1;
        const lower =
          below && rankOf(below) < rankOf(previous) ? Math.max(whole, rankOf(below)) : whole;
        return (rankOf(previous) + lower) / 2;
      }
    }
  },
} as const;
