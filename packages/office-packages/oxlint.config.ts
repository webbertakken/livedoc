import config from '@livedoc/oxlint-config';

// This package is the escaper of an office file's XML parts (src/xml/xml-write.ts), beside `markup` for a page's.
export default { ...config, rules: { ...config.rules, 'livedoc/no-untagged-markup': 'off' } };
