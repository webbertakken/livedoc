import { definePlugin, defineRule } from '@oxlint/plugins';
import { COPYING_APPEND } from '@livedoc/oxlint-config/copying-append';
import {
  leavesAttributeOpen,
  UNTAGGED_MARKUP_MESSAGES,
  writesAttribute,
} from '@livedoc/oxlint-config/markup-template';
import { NATIVE_TITLE } from '@livedoc/oxlint-config/native-title';
import { RAW_ICON_SVG } from '@livedoc/oxlint-config/raw-svg';

// The repo's own rules, loaded through oxlint's `jsPlugins`. Each reports every node its
// selector matches, with the message that names the primitive to use instead.

type Restriction = { selector: string; message: string };

const restrict = ({ selector, message }: Restriction) =>
  defineRule({
    meta: { type: 'problem', messages: { restricted: message } },
    createOnce: (context) => ({
      [selector]: (node) => context.report({ node, messageId: 'restricted' }),
    }),
  });

// Reads whole templates, which one selector cannot.
const noUntaggedMarkup = defineRule({
  meta: { type: 'problem', messages: UNTAGGED_MARKUP_MESSAGES },
  createOnce: (context) => ({
    TemplateLiteral(node) {
      const pieces = node.quasis.map((quasi) => quasi.value.raw.replaceAll('\\', ''));
      // A tagged template is the `markup` tag's own, or no markup (`String.raw` writes patterns).
      const tagged = node.parent.type === 'TaggedTemplateExpression';
      if (!tagged && writesAttribute(pieces)) context.report({ node, messageId: 'untagged' });
      if (leavesAttributeOpen(pieces)) context.report({ node, messageId: 'open' });
    },
    "BinaryExpression[operator='+'] > Literal"(node: { value?: unknown }) {
      if (typeof node.value === 'string' && leavesAttributeOpen([node.value]))
        context.report({ node: node as never, messageId: 'open' });
    },
  }),
});

export default definePlugin({
  meta: { name: 'livedoc' },
  rules: {
    'no-native-title': restrict(NATIVE_TITLE),
    'no-raw-icon-svg': restrict(RAW_ICON_SVG),
    'no-copying-append': restrict(COPYING_APPEND),
    'no-untagged-markup': noUntaggedMarkup,
  },
});
