// The text document tasks of the benchmark (docs/instructions/evaluate-mcp-output.md; docs/specs/034-text-documents/
// agents-and-sync.md). Each prompt is what a user would type; `checks` judge what the run made from the prompt's own
// requirements, read back through read_text_document (see checks.mjs "text documents").
import { resultJson } from '../mcp-client.mjs';
import {
  commentsOf,
  headingAbout,
  headingsOf,
  suggestionsOf,
  tablesOf,
  textDocsOf,
  writingOf,
} from '../checks.mjs';

// A text document the prompt takes for granted, made from Markdown; answers its id.
const existing = (name, markdown) => async (client) => {
  const made = resultJson(
    await client.call('create_document', { name, kind: 'text-document', markdown }),
  );
  if (!made?.documentId) throw new Error(`setup: ${name} was not made`);
  return [made.documentId];
};

const aTextDocument = [
  'a text document was made',
  ({ snap }) => ({
    pass: textDocsOf(snap).length > 0,
    detail: textDocsOf(snap).length ? null : 'no text document tab',
  }),
];

const Q3_REPORT = [
  '# Q3 report',
  '',
  'Revenue grew 12% over Q2, led by the self-serve plans.',
  '',
  '## Launch',
  '',
  'The mobile app launches on 12 September, after the beta closes.',
  '',
  '## Hiring',
  '',
  'We hired four engineers and one designer this quarter.',
].join('\n');

const REFUND_POLICY = [
  '# Refund policy',
  '',
  '## Refunds',
  '',
  'Refunds may be issued at the discretion of the company within a period not exceeding thirty days subsequent to the date of the original purchase, subject to the conditions herein.',
  '',
  '## Contact',
  '',
  'Write to support@example.com with your order number.',
].join('\n');

const PROPOSAL = [
  '# Proposal for Northwind',
  '',
  '## Scope',
  '',
  'We will migrate the three regional sites to one platform.',
  '',
  '## Pricing',
  '',
  'The platform costs 40 euros per seat per month, with a 15% discount for teams of more than 50.',
  '',
  '## Timeline',
  '',
  'Twelve weeks from signing.',
].join('\n');

export default [
  {
    id: 'T1',
    level: 'easy',
    prompt:
      'Write a one-page project brief for moving our team wiki to a new tool: goals, scope, timeline and risks.',
    checks: [
      aTextDocument,
      ...['goals', 'scope', 'timeline', 'risks'].map((word) => [
        `a ${word} heading`,
        ({ snap }) => ({
          pass: !!headingAbout(snap, new RegExp(word.replace(/s$/, ''), 'i')),
          detail: headingsOf(snap)
            .map((h) => h.text)
            .join(' | '),
        }),
      ]),
      [
        'risks listed',
        // Listed as items or as a table's rows (text-pilot: Sonnet tabled each risk with its impact and mitigation).
        ({ snap }) => {
          const section =
            (writingOf(snap).split(/#+ .*risk.*\n/i)[1] ?? '').split(/\n#+ /)[0] ?? '';
          const items = section.match(/^\s*([-*]|\d+\.) /gm)?.length ?? 0;
          const rows = (section.match(/^\|.*\|$/gm)?.length ?? 0) - 2;
          return items >= 2 || rows >= 2;
        },
      ],
    ],
  },
  {
    id: 'T2',
    level: 'easy',
    prompt:
      "Make an agenda document for Monday's planning session, with a table of the topics, who leads each and how long it takes.",
    checks: [
      aTextDocument,
      ['a table', ({ snap }) => ({ pass: tablesOf(snap).length > 0, detail: null })],
      [
        'topic, lead and time columns',
        ({ snap }) => {
          const header = writingOf(snap)
            .split('\n')
            .find((l) => l.trim().startsWith('|'));
          return {
            pass:
              !!header &&
              /topic|item/i.test(header) &&
              // text-r1: "Led by" is how Haiku and Sonnet named it.
              /lead|led by|owner|who|presenter/i.test(header) &&
              /time|min|duration|length/i.test(header),
            detail: header ?? 'no table row',
          };
        },
      ],
    ],
  },
  {
    id: 'T3',
    level: 'medium',
    setup: existing('Q3 report', Q3_REPORT),
    prompt:
      'In our Q3 report, the app now launches on 3 October instead of 12 September. Fix that, and add a short Next steps section at the end.',
    checks: [
      ['the new date', ({ snap }) => /3 October/i.test(writingOf(snap))],
      ['the old date is gone', ({ snap }) => !/12 September/i.test(writingOf(snap))],
      [
        'a Next steps heading, last',
        ({ snap }) => ({
          pass: /next steps/i.test(headingsOf(snap).at(-1)?.text ?? ''),
          detail: headingsOf(snap)
            .map((h) => h.text)
            .join(' | '),
        }),
      ],
      [
        'the rest kept',
        ({ snap }) =>
          /Revenue grew 12%/.test(writingOf(snap)) && /four engineers/.test(writingOf(snap)),
      ],
      ['one text document, not a new one', ({ snap }) => textDocsOf(snap).length === 1],
    ],
  },
  {
    id: 'T4',
    level: 'medium',
    setup: existing('Refund policy', REFUND_POLICY),
    prompt:
      "Our refund policy's refund paragraph is hard to read. Suggest clearer wording, but don't change it yourself: I want to approve it.",
    checks: [
      [
        'made as a suggestion',
        ({ snap }) => ({
          pass: suggestionsOf(snap).length > 0,
          detail: suggestionsOf(snap).join(' | ') || 'no suggestions',
        }),
      ],
      [
        'the original wording stands until approved',
        ({ snap }) => /\{--[^}]*discretion|discretion of the company/.test(writingOf(snap)),
      ],
      [
        'the contact paragraph untouched',
        ({ snap }) => /support@example\.com/.test(writingOf(snap)),
      ],
    ],
  },
  {
    id: 'T5',
    level: 'easy',
    setup: existing('Proposal for Northwind', PROPOSAL),
    prompt:
      'Leave a comment on the pricing in the Northwind proposal asking whether the discount also applies to annual plans.',
    checks: [
      [
        'a comment',
        ({ snap }) => ({
          pass: commentsOf(snap).length > 0,
          detail: commentsOf(snap).join(' | ') || 'no comments',
        }),
      ],
      [
        'on the pricing',
        ({ snap }) => ({
          pass: commentsOf(snap).some((c) => /40 euros|discount|seat|15%|pricing/i.test(c)),
          detail: commentsOf(snap).join(' | '),
        }),
      ],
      [
        'the text unchanged',
        ({ snap }) => /15% discount for teams of more than 50/.test(writingOf(snap)),
      ],
    ],
  },
  {
    id: 'T6',
    level: 'medium',
    prompt: [
      'Turn my notes into a tidy document I can share:',
      'offsite 14 nov - venue: the old mill. agenda: morning strategy, afternoon team building, dinner 7pm.',
      'bring: laptops, walking shoes. budget 3000 eur, Sam books the bus. todo: confirm numbers by fri, dietary needs.',
    ].join('\n'),
    checks: [
      aTextDocument,
      ['headings', ({ snap }) => headingsOf(snap).length >= 2],
      [
        'the facts kept',
        ({ snap }) => {
          const text = writingOf(snap);
          const missing = [
            /old mill/i,
            /14 nov/i,
            /3[,.]?000/,
            /Sam/,
            /7(:00)? ?(pm|p\.m\.)|19:00/i,
          ].filter((re) => !re.test(text));
          return { pass: missing.length === 0, detail: missing.map(String).join(', ') || null };
        },
      ],
      [
        'a to-do list',
        ({ snap }) =>
          /^\s*- \[[ x]\] /m.test(writingOf(snap)) || /^\s*[-*] .*confirm/im.test(writingOf(snap)),
      ],
    ],
  },
];
