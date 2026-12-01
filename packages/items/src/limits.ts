// Item store bounds (docs/specs/026-plan/items.md "Limits"; provenance and
// safe ranges in docs/specs/026-plan/items.md).

export const ITEMS_MAX = 2000;
export const ITEM_FIELDS_BYTES = 16_384;
export const ITEM_FIELDS_MAX = 64;
export const ITEM_TITLE_MAX = 500;
export const ITEM_DESCRIPTION_MAX = 10_000;
export const ITEM_LABELS_MAX = 12;
export const ITEM_LABEL_MAX = 32;
export const ITEM_CHECKLIST_MAX = 50;
export const ITEM_CHECKLIST_TEXT_MAX = 200;
export const ITEM_STATUS_MAX = 40;
export const ITEM_UNKNOWN_STRING_MAX = 2000;
export const ITEM_UNKNOWN_ARRAY_MAX = 50;
export const ITEM_NUMBER_MAX = 999;
export const ITEM_BULK_MAX = 200;
export const ITEM_VOTERS_MAX = 500;
export const ITEM_VOTES_PER_PERSON_MAX = 99;
export const ITEM_WRITE_RETRIES = 3;
// The highest key a create may name (a restore, sync or copy keeps its keys); past it the next key is given.
export const ITEM_KEY_MAX = 1_000_000;
// A card's comment thread (docs/specs/026-plan/items.md "Comments"), outside ITEM_FIELDS_BYTES.
export const ITEM_COMMENTS_MAX = 200;
export const ITEM_COMMENTS_BYTES = 131_072;

export const ITEM_ID_PATTERN = /^[A-Za-z0-9_-]{6,32}$/;
export const ITEM_FIELD_KEY_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
export const ITEM_TYPE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
// A custom field's id: `f-` and a slug, or the reserved `parent` (PARENT_FIELD, a Card field).
export const CUSTOM_FIELD_ID_PATTERN = /^(?:f-[a-z0-9-]{1,30}|parent)$/;

// A custom field's bounds (docs/specs/026-plan/item-types.md). A Choice field's options are a form question's too
// (@livedoc/forms), so a form's page reads them here, apart from the type catalogue.
export const CUSTOM_FIELD_LABEL_MAX = 32;
export const CUSTOM_CHOICE_OPTIONS_MAX = 20;
export const CUSTOM_CHOICE_OPTION_MAX = 100;

// Board set-up bounds (docs/specs/026-plan/plan-board.md).
export const PLAN_COLUMNS_MAX = 12;
export const PLAN_COLUMN_NAME_MAX = 40;
export const PLAN_WIP_MAX = 99;
export const PLAN_TITLE_MAX = 80;
// A plan view's own title (a Visualisation tab's chart named with its tab; docs/specs/026-plan/plan-views.md).
export const PLAN_VIEW_TITLE_MAX = 80;
