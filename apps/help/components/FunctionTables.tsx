// Functions in groups, each a heading and a table of what each takes, does and an example, read from the formula
// engine's own catalogue (FUNCTION_DOCS), so an article can never list a function the grid does not have. Rendered at
// build time: no script reaches the page. Drawn with the article's own heading, table and code pieces (raw tags skip
// the MDX map: an unstyled table that ran off a phone's edge, its Example column out of reach).
import { FUNCTION_DOCS } from '@livedoc/sheets';
import { InlineCode, SectionHeading, Table, Td, Th } from '@/mdx-components';

/** A group's heading and its functions' names, listed A to Z. */
export type FunctionGroup = readonly [heading: string, names: readonly string[]];

export function FunctionTables({ groups }: { groups: readonly FunctionGroup[] }) {
  return (
    <>
      {groups.map(([heading, names]) => (
        <section key={heading}>
          <SectionHeading>{heading}</SectionHeading>
          <Table>
            <thead>
              <tr>
                <Th>Function</Th>
                <Th>Does</Th>
                <Th>Example</Th>
              </tr>
            </thead>
            <tbody>
              {[...names].sort().map((name) => {
                const doc = FUNCTION_DOCS[name];
                return (
                  <tr key={name}>
                    <Td>
                      <InlineCode>
                        {name}({doc?.args.join(', ') ?? ''})
                      </InlineCode>
                    </Td>
                    <Td>{doc?.summary}</Td>
                    <Td>{doc ? <InlineCode>{doc.example}</InlineCode> : null}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </section>
      ))}
    </>
  );
}
