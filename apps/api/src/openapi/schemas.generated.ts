// GENERATED FILE — do not edit by hand.
// Produced by scripts/gen-openapi-schemas.mjs from @livedoc/api-schema.
// Regenerate with: pnpm --filter @livedoc/api gen:openapi
// Served as the `components.schemas` of GET /api/openapi.json (docs/specs/015-api/api-documentation.md).
import type { ComponentSchemas } from './types';

export const COMPONENT_SCHEMAS: ComponentSchemas = {
  "AbuseReason": {
    "enum": [
      "child-abuse",
      "terrorism",
      "hate-speech",
      "violence",
      "intimate-images",
      "scam",
      "intellectual-property",
      "privacy",
      "other"
    ],
    "type": "string"
  },
  "AbuseReportFiledResponse": {
    "additionalProperties": false,
    "properties": {
      "emailed": {
        "type": "boolean"
      },
      "reference": {
        "type": "string"
      }
    },
    "required": [
      "reference",
      "emailed"
    ],
    "type": "object"
  },
  "AbuseReportSelection": {
    "additionalProperties": false,
    "properties": {
      "from": {
        "type": "number"
      },
      "to": {
        "type": "number"
      }
    },
    "required": [
      "from",
      "to"
    ],
    "type": "object"
  },
  "AbuseReportStoredResponse": {
    "additionalProperties": false,
    "properties": {
      "emailed": {
        "type": "boolean"
      },
      "stored": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "stored",
      "emailed"
    ],
    "type": "object"
  },
  "AbuseReportSubmission": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "email": {
        "type": "string"
      },
      "explanation": {
        "type": "string"
      },
      "goodFaith": {
        "const": true,
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "reason": {
        "$ref": "#/components/schemas/AbuseReason"
      },
      "selection": {
        "$ref": "#/components/schemas/AbuseReportSelection"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "documentId",
      "reason",
      "explanation",
      "goodFaith"
    ],
    "type": "object"
  },
  "AccentEdge": {
    "enum": [
      "left",
      "top",
      "bottom"
    ],
    "type": "string"
  },
  "AccessLevel": {
    "enum": [
      "view",
      "participate",
      "edit"
    ],
    "type": "string"
  },
  "ActivityAction": {
    "additionalProperties": false,
    "properties": {
      "anchor": {
        "$ref": "#/components/schemas/CollabAnchor"
      },
      "assignedToMe": {
        "type": "boolean"
      },
      "assignee": {
        "additionalProperties": false,
        "properties": {
          "name": {
            "type": [
              "string",
              "null"
            ]
          },
          "userId": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "userId",
          "name"
        ],
        "type": "object"
      },
      "assigner": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "id",
          "name"
        ],
        "type": "object"
      },
      "createdAt": {
        "type": "number"
      },
      "createdByMe": {
        "type": "boolean"
      },
      "description": {
        "type": "string"
      },
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "elementId": {
        "type": "string"
      },
      "elementLabel": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "tabId": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "number"
      },
      "via": {
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      }
    },
    "required": [
      "anchor",
      "assignedToMe",
      "assignee",
      "assigner",
      "createdAt",
      "createdByMe",
      "description",
      "documentId",
      "documentName",
      "elementId",
      "elementLabel",
      "id",
      "name",
      "shareCode",
      "tabId",
      "tabName",
      "teamId",
      "updatedAt",
      "via"
    ],
    "type": "object"
  },
  "ActivityCard": {
    "additionalProperties": false,
    "properties": {
      "board": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "elementId": {
                "type": "string"
              },
              "tabId": {
                "type": "string"
              },
              "tabName": {
                "type": "string"
              },
              "title": {
                "type": "string"
              }
            },
            "required": [
              "tabId",
              "tabName",
              "elementId",
              "title"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      },
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "key": {
        "type": "number"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "type": [
          "string",
          "null"
        ]
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "title": {
        "type": "string"
      },
      "type": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      },
      "via": {
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      }
    },
    "required": [
      "documentId",
      "documentName",
      "teamId",
      "via",
      "shareCode",
      "board",
      "id",
      "key",
      "type",
      "title",
      "status",
      "updatedAt"
    ],
    "type": "object"
  },
  "ActivityCardThread": {
    "additionalProperties": false,
    "properties": {
      "board": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "elementId": {
                "type": "string"
              },
              "tabId": {
                "type": "string"
              },
              "tabName": {
                "type": "string"
              },
              "title": {
                "type": "string"
              }
            },
            "required": [
              "tabId",
              "tabName",
              "elementId",
              "title"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      },
      "commentCount": {
        "type": "number"
      },
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "firstAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "key": {
        "type": "number"
      },
      "latest": {
        "additionalProperties": false,
        "properties": {
          "at": {
            "type": "number"
          },
          "authorColor": {
            "type": "string"
          },
          "authorName": {
            "type": "string"
          },
          "text": {
            "type": "string"
          }
        },
        "required": [
          "text",
          "authorName",
          "authorColor",
          "at"
        ],
        "type": "object"
      },
      "mentionsYou": {
        "type": "boolean"
      },
      "onYourDocument": {
        "type": "boolean"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "title": {
        "type": "string"
      },
      "type": {
        "type": "string"
      },
      "via": {
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      },
      "youCommented": {
        "type": "boolean"
      }
    },
    "required": [
      "board",
      "commentCount",
      "documentId",
      "documentName",
      "firstAt",
      "id",
      "key",
      "latest",
      "mentionsYou",
      "onYourDocument",
      "shareCode",
      "teamId",
      "title",
      "type",
      "via",
      "youCommented"
    ],
    "type": "object"
  },
  "ActivityFormResponses": {
    "additionalProperties": false,
    "properties": {
      "boardTabId": {
        "type": [
          "string",
          "null"
        ]
      },
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "heading": {
        "type": "string"
      },
      "latestAt": {
        "type": "number"
      },
      "tabId": {
        "type": "string"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "unseen": {
        "type": "number"
      },
      "via": {
        "enum": [
          "own",
          "team"
        ],
        "type": "string"
      }
    },
    "required": [
      "documentId",
      "documentName",
      "teamId",
      "via",
      "tabId",
      "heading",
      "boardTabId",
      "unseen",
      "latestAt"
    ],
    "type": "object"
  },
  "ActivityThread": {
    "additionalProperties": false,
    "properties": {
      "anchor": {
        "$ref": "#/components/schemas/CollabAnchor"
      },
      "canComment": {
        "type": "boolean"
      },
      "commentCount": {
        "type": "number"
      },
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "elementId": {
        "type": "string"
      },
      "elementLabel": {
        "type": "string"
      },
      "firstAt": {
        "type": "number"
      },
      "latest": {
        "additionalProperties": false,
        "properties": {
          "at": {
            "type": "number"
          },
          "authorColor": {
            "type": "string"
          },
          "authorName": {
            "type": "string"
          },
          "text": {
            "type": "string"
          }
        },
        "required": [
          "text",
          "authorName",
          "authorColor",
          "at"
        ],
        "type": "object"
      },
      "mentionsYou": {
        "type": "boolean"
      },
      "onYourDocument": {
        "type": "boolean"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "tabId": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "via": {
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      },
      "youCommented": {
        "type": "boolean"
      }
    },
    "required": [
      "anchor",
      "canComment",
      "commentCount",
      "documentId",
      "documentName",
      "elementId",
      "elementLabel",
      "firstAt",
      "latest",
      "mentionsYou",
      "onYourDocument",
      "shareCode",
      "tabId",
      "tabName",
      "teamId",
      "via",
      "youCommented"
    ],
    "type": "object"
  },
  "AgendaItem": {
    "additionalProperties": false,
    "properties": {
      "label": {
        "type": "string"
      },
      "minutes": {
        "type": "number"
      }
    },
    "required": [
      "label",
      "minutes"
    ],
    "type": "object"
  },
  "AgentPresenceResult": {
    "additionalProperties": false,
    "properties": {
      "expiresAt": {
        "type": "number"
      },
      "focus": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "status": {
        "type": [
          "string",
          "null"
        ]
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "status",
      "focus",
      "expiresAt"
    ],
    "type": "object"
  },
  "AiConversationTurn": {
    "additionalProperties": false,
    "properties": {
      "content": {
        "type": "string"
      },
      "role": {
        "enum": [
          "user",
          "assistant"
        ],
        "type": "string"
      }
    },
    "required": [
      "role",
      "content"
    ],
    "type": "object"
  },
  "AiMode": {
    "enum": [
      "clean",
      "ask"
    ],
    "type": "string"
  },
  "AiProviderNames": {
    "additionalProperties": false,
    "properties": {
      "assistant": {
        "type": "string"
      },
      "reader": {
        "type": "string"
      },
      "storm": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "AiRequest": {
    "additionalProperties": false,
    "properties": {
      "elements": {
        "items": {},
        "type": "array"
      },
      "focusIds": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "history": {
        "items": {
          "$ref": "#/components/schemas/AiConversationTurn"
        },
        "type": "array"
      },
      "mode": {
        "$ref": "#/components/schemas/AiMode"
      },
      "prompt": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      }
    },
    "required": [
      "mode",
      "prompt",
      "elements",
      "tabName"
    ],
    "type": "object"
  },
  "Anchor": {
    "enum": [
      "n",
      "nne",
      "ne",
      "ene",
      "e",
      "ese",
      "se",
      "sse",
      "s",
      "ssw",
      "sw",
      "wsw",
      "w",
      "wnw",
      "nw",
      "nnw"
    ],
    "type": "string"
  },
  "AnimationSpeed": {
    "enum": [
      "slowest",
      "slow",
      "normal",
      "fast"
    ],
    "type": "string"
  },
  "AnnotationElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "articleNote": {
        "enum": [
          "comment",
          "action"
        ],
        "type": "string"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "headerFill": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "rotation": {
        "type": "number"
      },
      "strokeColor": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "annotation",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "AnswerTarget": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "to": {
            "const": "description",
            "type": "string"
          }
        },
        "required": [
          "to"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "to": {
            "const": "title",
            "type": "string"
          }
        },
        "required": [
          "to"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "fieldId": {
            "type": "string"
          },
          "to": {
            "const": "field",
            "type": "string"
          }
        },
        "required": [
          "to",
          "fieldId"
        ],
        "type": "object"
      }
    ]
  },
  "AnyNoticeLinkDto": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/NoticeLinkDto"
      },
      {
        "$ref": "#/components/schemas/SheetNoticeLinkDto"
      }
    ],
    "description": "What any notification email's signed link opens, by the kind of document it names."
  },
  "ApiToken": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "expiresAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "lastUsedAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "readOnly": {
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "name",
      "createdAt",
      "lastUsedAt",
      "expiresAt",
      "readOnly"
    ],
    "type": "object"
  },
  "ArrowElement": {
    "additionalProperties": false,
    "properties": {
      "arrowEnds": {
        "$ref": "#/components/schemas/ArrowEnds"
      },
      "arrowStyle": {
        "$ref": "#/components/schemas/ArrowStyle"
      },
      "arrowheadColor": {
        "type": "string"
      },
      "arrowheadShape": {
        "$ref": "#/components/schemas/ArrowheadShape"
      },
      "arrowheadSize": {
        "$ref": "#/components/schemas/ArrowheadSize"
      },
      "arrowheadStartShape": {
        "$ref": "#/components/schemas/ArrowheadShape"
      },
      "curveOffset": {
        "additionalProperties": false,
        "properties": {
          "dx": {
            "type": "number"
          },
          "dy": {
            "type": "number"
          }
        },
        "required": [
          "dx",
          "dy"
        ],
        "type": "object"
      },
      "curvePoints": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "dx": {
              "type": "number"
            },
            "dy": {
              "type": "number"
            }
          },
          "required": [
            "dx",
            "dy"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "elbowOffset": {
        "additionalProperties": false,
        "properties": {
          "dx": {
            "type": "number"
          },
          "dy": {
            "type": "number"
          }
        },
        "required": [
          "dx",
          "dy"
        ],
        "type": "object"
      },
      "exactEnd": {
        "type": "boolean"
      },
      "exactStart": {
        "type": "boolean"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "flow": {
        "$ref": "#/components/schemas/ArrowFlow"
      },
      "flowRepeat": {
        "type": "boolean"
      },
      "flowSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "font": {
        "type": "string"
      },
      "from": {
        "$ref": "#/components/schemas/Endpoint"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "labelFill": {
        "type": "string"
      },
      "labelMaxWidth": {
        "type": "number"
      },
      "labelOffset": {
        "additionalProperties": false,
        "properties": {
          "offset": {
            "type": "number"
          },
          "t": {
            "type": "number"
          }
        },
        "required": [
          "t",
          "offset"
        ],
        "type": "object"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "opacity": {
        "type": "number"
      },
      "penColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "penTextColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "routeBehind": {
        "type": "boolean"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "strokeWidth": {
        "type": "number"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "to": {
        "$ref": "#/components/schemas/Endpoint"
      },
      "type": {
        "const": "arrow",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type",
      "from",
      "to"
    ],
    "type": "object"
  },
  "ArrowEnds": {
    "enum": [
      "from",
      "to",
      "both",
      "none"
    ],
    "type": "string"
  },
  "ArrowFlow": {
    "enum": [
      "dashes",
      "dots",
      "beads",
      "pulse",
      "grow",
      "glow",
      "heartbeat",
      "breathe",
      "shimmer",
      "signal",
      "draw",
      "comet",
      "rainbow",
      "strobe",
      "wind"
    ],
    "type": "string"
  },
  "ArrowStyle": {
    "enum": [
      "straight",
      "curved",
      "angled"
    ],
    "type": "string"
  },
  "ArrowheadShape": {
    "enum": [
      "triangle",
      "triangle-hollow",
      "line",
      "circle",
      "circle-hollow",
      "diamond",
      "diamond-hollow",
      "one",
      "zero-or-one",
      "many",
      "zero-or-many",
      "one-or-many"
    ],
    "type": "string"
  },
  "ArrowheadSize": {
    "enum": [
      "small",
      "medium",
      "large",
      "extra-large"
    ],
    "type": "string"
  },
  "ArticleAlign": {
    "enum": [
      "left",
      "center",
      "right",
      "justify"
    ],
    "type": "string"
  },
  "ArticleBlock": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/ArticleParagraphBlock"
      },
      {
        "$ref": "#/components/schemas/ArticleListBlock"
      },
      {
        "$ref": "#/components/schemas/ArticleCodeBlock"
      },
      {
        "$ref": "#/components/schemas/ArticleDividerBlock"
      },
      {
        "$ref": "#/components/schemas/ArticlePageBreakBlock"
      },
      {
        "$ref": "#/components/schemas/ArticleZoneBlock"
      }
    ]
  },
  "ArticleCodeBlock": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "text": {
        "type": "string"
      },
      "type": {
        "const": "code",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type",
      "text"
    ],
    "type": "object"
  },
  "ArticleDividerBlock": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "type": {
        "const": "divider",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type"
    ],
    "type": "object"
  },
  "ArticleFlow": {
    "additionalProperties": false,
    "properties": {
      "blocks": {
        "items": {
          "$ref": "#/components/schemas/ArticleBlock"
        },
        "type": "array"
      },
      "style": {
        "$ref": "#/components/schemas/ArticleStyle"
      }
    },
    "required": [
      "blocks"
    ],
    "type": "object"
  },
  "ArticleLineSpacing": {
    "enum": [
      "single",
      "onehalf",
      "double"
    ],
    "type": "string"
  },
  "ArticleListBlock": {
    "additionalProperties": false,
    "properties": {
      "align": {
        "$ref": "#/components/schemas/ArticleAlign"
      },
      "checked": {
        "const": true,
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "level": {
        "type": "number"
      },
      "list": {
        "$ref": "#/components/schemas/ArticleListKind"
      },
      "runs": {
        "items": {
          "$ref": "#/components/schemas/ArticleRun"
        },
        "type": "array"
      },
      "type": {
        "const": "list",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type",
      "list",
      "runs"
    ],
    "type": "object"
  },
  "ArticleListKind": {
    "enum": [
      "bullet",
      "numbered",
      "todo"
    ],
    "type": "string"
  },
  "ArticleLookId": {
    "enum": [
      "clean",
      "classic",
      "report",
      "notebook",
      "bold"
    ],
    "type": "string"
  },
  "ArticleMargins": {
    "enum": [
      "narrow",
      "normal",
      "wide"
    ],
    "type": "string"
  },
  "ArticlePageBreakBlock": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "type": {
        "const": "pageBreak",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type"
    ],
    "type": "object"
  },
  "ArticleParagraphBlock": {
    "additionalProperties": false,
    "properties": {
      "align": {
        "$ref": "#/components/schemas/ArticleAlign"
      },
      "id": {
        "type": "string"
      },
      "runs": {
        "items": {
          "$ref": "#/components/schemas/ArticleRun"
        },
        "type": "array"
      },
      "style": {
        "$ref": "#/components/schemas/ArticleParagraphStyle"
      },
      "type": {
        "const": "paragraph",
        "type": "string"
      }
    },
    "required": [
      "id",
      "type",
      "runs"
    ],
    "type": "object"
  },
  "ArticleParagraphSpacing": {
    "enum": [
      "none",
      "normal",
      "wide"
    ],
    "type": "string"
  },
  "ArticleParagraphStyle": {
    "enum": [
      "body",
      "title",
      "subtitle",
      "h1",
      "h2",
      "h3",
      "quote"
    ],
    "type": "string"
  },
  "ArticleRules": {
    "enum": [
      "none",
      "title",
      "headings"
    ],
    "type": "string"
  },
  "ArticleRun": {
    "additionalProperties": false,
    "description": "A stretch of text with one formatting. `text` may hold '\\n', a line break inside the block.",
    "properties": {
      "b": {
        "const": true,
        "type": "boolean"
      },
      "code": {
        "const": true,
        "type": "boolean"
      },
      "color": {
        "type": "string"
      },
      "hl": {
        "type": "string"
      },
      "href": {
        "type": "string"
      },
      "i": {
        "const": true,
        "type": "boolean"
      },
      "nk": {
        "const": "action",
        "type": "string"
      },
      "note": {
        "type": "string"
      },
      "s": {
        "const": true,
        "type": "boolean"
      },
      "sub": {
        "const": true,
        "type": "boolean"
      },
      "sup": {
        "const": true,
        "type": "boolean"
      },
      "text": {
        "type": "string"
      },
      "u": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "text"
    ],
    "type": "object"
  },
  "ArticleStyle": {
    "additionalProperties": false,
    "description": "An article's look (docs/specs/034-text-documents/migration.md \"Pages mode removed\"). Every field is optional, absent being its default (`resolveArticleStyle`).",
    "properties": {
      "accent": {
        "type": "string"
      },
      "accentHeadings": {
        "type": "boolean"
      },
      "bodyFont": {
        "type": "string"
      },
      "headingFont": {
        "type": "string"
      },
      "lineSpacing": {
        "$ref": "#/components/schemas/ArticleLineSpacing"
      },
      "look": {
        "$ref": "#/components/schemas/ArticleLookId"
      },
      "margins": {
        "$ref": "#/components/schemas/ArticleMargins"
      },
      "pageNumbers": {
        "type": "boolean"
      },
      "paragraphSpacing": {
        "$ref": "#/components/schemas/ArticleParagraphSpacing"
      },
      "rules": {
        "$ref": "#/components/schemas/ArticleRules"
      },
      "textSize": {
        "$ref": "#/components/schemas/ArticleTextSize"
      }
    },
    "type": "object"
  },
  "ArticleTextSize": {
    "enum": [
      "small",
      "normal",
      "large"
    ],
    "type": "string"
  },
  "ArticleZoneAlign": {
    "enum": [
      "left",
      "center",
      "right"
    ],
    "type": "string"
  },
  "ArticleZoneAt": {
    "additionalProperties": false,
    "properties": {
      "page": {
        "type": "string"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "page",
      "x",
      "y"
    ],
    "type": "object"
  },
  "ArticleZoneBlock": {
    "additionalProperties": false,
    "properties": {
      "align": {
        "$ref": "#/components/schemas/ArticleZoneAlign"
      },
      "at": {
        "$ref": "#/components/schemas/ArticleZoneAt"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "type": {
        "const": "zone",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "wrap": {
        "$ref": "#/components/schemas/ArticleZoneWrap"
      },
      "zone": {
        "$ref": "#/components/schemas/ArticleZoneKind"
      }
    },
    "required": [
      "id",
      "type",
      "zone",
      "width",
      "height"
    ],
    "type": "object"
  },
  "ArticleZoneKind": {
    "enum": [
      "object",
      "drawing"
    ],
    "type": "string"
  },
  "ArticleZoneWrap": {
    "enum": [
      "inline",
      "left",
      "right"
    ],
    "type": "string"
  },
  "AttachPoint": {
    "enum": [
      "top-left",
      "top",
      "top-right",
      "right",
      "bottom-right",
      "bottom",
      "bottom-left",
      "left"
    ],
    "type": "string"
  },
  "Axis": {
    "enum": [
      "r",
      "c"
    ],
    "type": "string"
  },
  "BackgroundPattern": {
    "enum": [
      "grid",
      "blank",
      "lines",
      "crosshatch",
      "graph",
      "confetti",
      "stripes",
      "diagonal",
      "waves",
      "bricks",
      "isometric",
      "hexagonal",
      "engineering",
      "checkerboard",
      "sparkles",
      "eggs",
      "cobwebs",
      "snowflakes",
      "candy-stripes",
      "flow",
      "drift",
      "aurora",
      "ripple",
      "ribbons"
    ],
    "type": "string"
  },
  "Banding": {
    "additionalProperties": false,
    "properties": {
      "band1": {
        "type": "string"
      },
      "band2": {
        "type": "string"
      },
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "foot": {
        "type": "string"
      },
      "footer": {
        "const": true,
        "type": "boolean"
      },
      "head": {
        "type": "string"
      },
      "header": {
        "const": true,
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      }
    },
    "required": [
      "band1",
      "band2",
      "c1",
      "c2",
      "foot",
      "head",
      "id",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "BlobKey": {
    "type": "string"
  },
  "BoardSortDir": {
    "enum": [
      "asc",
      "desc"
    ],
    "type": "string"
  },
  "BoardSortLevel": {
    "additionalProperties": false,
    "properties": {
      "dir": {
        "$ref": "#/components/schemas/BoardSortDir"
      },
      "field": {
        "type": "string"
      }
    },
    "required": [
      "field",
      "dir"
    ],
    "type": "object"
  },
  "BoardWidgetKind": {
    "enum": [
      "count",
      "progress",
      "filter",
      "mine",
      "people",
      "unplaced",
      "types",
      "wip",
      "due",
      "points",
      "priorities",
      "unassigned",
      "top-voted",
      "stale"
    ],
    "type": "string"
  },
  "Border": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "s": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "w": {
        "enum": [
          1,
          2,
          3
        ],
        "type": "number"
      }
    },
    "required": [
      "w",
      "s",
      "c"
    ],
    "type": "object"
  },
  "BorderRadius": {
    "enum": [
      "none",
      "sm",
      "md",
      "lg",
      "full"
    ],
    "type": "string"
  },
  "BorderStroke": {
    "enum": [
      "none",
      "thin",
      "medium",
      "thick",
      "extra-thick"
    ],
    "type": "string"
  },
  "BorderStyle": {
    "enum": [
      "solid",
      "dashed",
      "dotted",
      "double"
    ],
    "type": "string"
  },
  "BoundaryStyle": {
    "enum": [
      "tab",
      "inset",
      "c4"
    ],
    "type": "string"
  },
  "BoxedElement": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/ShapeElement"
      },
      {
        "$ref": "#/components/schemas/TextElement"
      },
      {
        "$ref": "#/components/schemas/StickyElement"
      },
      {
        "$ref": "#/components/schemas/ImageElement"
      },
      {
        "$ref": "#/components/schemas/FreehandElement"
      },
      {
        "$ref": "#/components/schemas/PathElement"
      },
      {
        "$ref": "#/components/schemas/TableElement"
      },
      {
        "$ref": "#/components/schemas/AnnotationElement"
      },
      {
        "$ref": "#/components/schemas/LinkCardElement"
      },
      {
        "$ref": "#/components/schemas/VideoElement"
      }
    ]
  },
  "BugReportContext": {
    "additionalProperties": false,
    "properties": {
      "embedded": {
        "const": true,
        "type": "boolean"
      },
      "from": {
        "type": "string"
      },
      "mode": {
        "$ref": "#/components/schemas/EditorMode"
      },
      "online": {
        "type": "boolean"
      },
      "recentErrors": {
        "items": {
          "$ref": "#/components/schemas/BugReportRecentError"
        },
        "type": "array"
      },
      "release": {
        "type": "string"
      },
      "route": {
        "type": "string"
      },
      "shareRole": {
        "$ref": "#/components/schemas/BugReportShareRole"
      },
      "tabKind": {
        "$ref": "#/components/schemas/TabKind"
      },
      "userAgent": {
        "type": "string"
      },
      "viewport": {
        "additionalProperties": false,
        "properties": {
          "height": {
            "type": "number"
          },
          "pixelRatio": {
            "type": "number"
          },
          "width": {
            "type": "number"
          }
        },
        "required": [
          "width",
          "height",
          "pixelRatio"
        ],
        "type": "object"
      }
    },
    "required": [
      "route",
      "viewport",
      "online",
      "recentErrors"
    ],
    "type": "object"
  },
  "BugReportErrorSource": {
    "enum": [
      "uncaught",
      "rejection",
      "render",
      "api",
      "warning",
      "code"
    ],
    "type": "string"
  },
  "BugReportFiledResponse": {
    "additionalProperties": false,
    "properties": {
      "number": {
        "type": "number"
      }
    },
    "required": [
      "number"
    ],
    "type": "object"
  },
  "BugReportRecentError": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "source": {
        "$ref": "#/components/schemas/BugReportErrorSource"
      }
    },
    "required": [
      "at",
      "source",
      "message"
    ],
    "type": "object"
  },
  "BugReportScreenshot": {
    "additionalProperties": false,
    "properties": {
      "contentType": {
        "$ref": "#/components/schemas/BugReportScreenshotType"
      },
      "data": {
        "type": "string"
      }
    },
    "required": [
      "contentType",
      "data"
    ],
    "type": "object"
  },
  "BugReportScreenshotType": {
    "enum": [
      "image/webp",
      "image/jpeg",
      "image/png"
    ],
    "type": "string"
  },
  "BugReportShareRole": {
    "anyOf": [
      {
        "const": "owner",
        "type": "string"
      },
      {
        "$ref": "#/components/schemas/AccessLevel"
      }
    ]
  },
  "BugReportStoredResponse": {
    "additionalProperties": false,
    "properties": {
      "stored": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "stored"
    ],
    "type": "object"
  },
  "BugReportSubmission": {
    "additionalProperties": false,
    "properties": {
      "context": {
        "$ref": "#/components/schemas/BugReportContext"
      },
      "details": {
        "type": "string"
      },
      "screenshot": {
        "$ref": "#/components/schemas/BugReportScreenshot"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "title"
    ],
    "type": "object"
  },
  "CachedValue": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "n": {
            "type": "number"
          }
        },
        "required": [
          "n"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "s": {
            "type": "string"
          }
        },
        "required": [
          "s"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "b": {
            "type": "boolean"
          }
        },
        "required": [
          "b"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "e": {
            "$ref": "#/components/schemas/ErrorCode"
          }
        },
        "required": [
          "e"
        ],
        "type": "object"
      }
    ]
  },
  "CapabilitiesResponse": {
    "additionalProperties": false,
    "properties": {
      "abuseReports": {
        "type": "boolean"
      },
      "aiEnabled": {
        "type": "boolean"
      },
      "aiProviders": {
        "$ref": "#/components/schemas/AiProviderNames"
      },
      "apiBase": {
        "type": "string"
      },
      "authEnabled": {
        "type": "boolean"
      },
      "cli": {
        "additionalProperties": false,
        "properties": {
          "minVersion": {
            "type": "string"
          }
        },
        "required": [
          "minVersion"
        ],
        "type": "object"
      },
      "documentFormat": {
        "type": "number"
      },
      "driveMode": {
        "$ref": "#/components/schemas/DriveMode"
      },
      "emailEnabled": {
        "type": "boolean"
      },
      "emailOutbox": {
        "type": "boolean"
      },
      "filesEnabled": {
        "type": "boolean"
      },
      "googleClientId": {
        "type": [
          "string",
          "null"
        ]
      },
      "imagesByUrl": {
        "type": "boolean"
      },
      "oauthIssuer": {
        "type": "string"
      },
      "pdfTimeStampAuthority": {
        "type": "string"
      },
      "signInMethods": {
        "items": {
          "$ref": "#/components/schemas/SignInMethod"
        },
        "type": "array"
      }
    },
    "required": [
      "aiEnabled"
    ],
    "type": "object"
  },
  "CardField": {
    "anyOf": [
      {
        "const": "key",
        "type": "string"
      },
      {
        "const": "type",
        "type": "string"
      },
      {
        "const": "assignee",
        "type": "string"
      },
      {
        "const": "priority",
        "type": "string"
      },
      {
        "const": "labels",
        "type": "string"
      },
      {
        "const": "estimate",
        "type": "string"
      },
      {
        "const": "start",
        "type": "string"
      },
      {
        "const": "due",
        "type": "string"
      },
      {
        "const": "votes",
        "type": "string"
      },
      {
        "const": "checklist",
        "type": "string"
      },
      {
        "const": "comments",
        "type": "string"
      },
      {
        "const": "description",
        "type": "string"
      },
      {
        "$ref": "#/components/schemas/CustomCardField"
      }
    ]
  },
  "CardMedia": {
    "enum": [
      "badge",
      "tile",
      "initial"
    ],
    "type": "string"
  },
  "CardSearchFilter": {
    "additionalProperties": false,
    "properties": {
      "by": {
        "$ref": "#/components/schemas/SwimlaneBy"
      },
      "field": {
        "type": "string"
      },
      "key": {
        "type": "string"
      }
    },
    "required": [
      "by",
      "key"
    ],
    "type": "object"
  },
  "CardSize": {
    "enum": [
      "minimal",
      "compact",
      "detailed"
    ],
    "type": "string"
  },
  "CardTable": {
    "additionalProperties": false,
    "properties": {
      "cols": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "c": {
              "type": "string"
            },
            "field": {
              "type": "string"
            }
          },
          "required": [
            "c",
            "field"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "controls": {
        "type": "string"
      },
      "drafts": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "head": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "rows": {
        "additionalProperties": {
          "type": "string"
        },
        "type": "object"
      },
      "type": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "head",
      "cols",
      "rows",
      "type"
    ],
    "type": "object"
  },
  "CellAnchor": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "dx": {
        "type": "number"
      },
      "dy": {
        "type": "number"
      },
      "r": {
        "type": "string"
      }
    },
    "required": [
      "r",
      "c",
      "dx",
      "dy"
    ],
    "type": "object"
  },
  "CellChange": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "f": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/FormatPatch"
          },
          {
            "type": "null"
          }
        ]
      },
      "i": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/CellInput"
          },
          {
            "type": "null"
          }
        ]
      },
      "n": {
        "type": [
          "string",
          "null"
        ]
      },
      "r": {
        "type": "string"
      }
    },
    "required": [
      "r",
      "c"
    ],
    "type": "object"
  },
  "CellCommentThreads": {
    "additionalProperties": {
      "$ref": "#/components/schemas/CommentThread"
    },
    "type": "object"
  },
  "CellFormat": {
    "additionalProperties": false,
    "properties": {
      "b": {
        "const": true,
        "type": "boolean"
      },
      "bb": {
        "$ref": "#/components/schemas/Border"
      },
      "bg": {
        "type": "string"
      },
      "bl": {
        "$ref": "#/components/schemas/Border"
      },
      "br": {
        "$ref": "#/components/schemas/Border"
      },
      "bt": {
        "$ref": "#/components/schemas/Border"
      },
      "cur": {
        "type": "string"
      },
      "dp": {
        "type": "number"
      },
      "fc": {
        "type": "string"
      },
      "ff": {
        "type": "string"
      },
      "fs": {
        "$ref": "#/components/schemas/FontSize"
      },
      "ha": {
        "enum": [
          "l",
          "c",
          "r"
        ],
        "type": "string"
      },
      "i": {
        "const": true,
        "type": "boolean"
      },
      "ln": {
        "type": "string"
      },
      "nc": {
        "type": "string"
      },
      "nf": {
        "$ref": "#/components/schemas/NumberFormatKind"
      },
      "ro": {
        "$ref": "#/components/schemas/Rotation"
      },
      "st": {
        "const": true,
        "type": "boolean"
      },
      "u": {
        "const": true,
        "type": "boolean"
      },
      "va": {
        "enum": [
          "t",
          "m",
          "b"
        ],
        "type": "string"
      },
      "wr": {
        "enum": [
          "o",
          "w",
          "c"
        ],
        "type": "string"
      }
    },
    "type": "object"
  },
  "CellInput": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "n": {
            "type": "number"
          }
        },
        "required": [
          "n"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "s": {
            "type": "string"
          }
        },
        "required": [
          "s"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "b": {
            "type": "boolean"
          }
        },
        "required": [
          "b"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "f": {
            "$ref": "#/components/schemas/StoredFormula"
          }
        },
        "required": [
          "f"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "img": {
            "$ref": "#/components/schemas/CellPicture"
          }
        },
        "required": [
          "img"
        ],
        "type": "object"
      }
    ]
  },
  "CellPicture": {
    "additionalProperties": false,
    "properties": {
      "alt": {
        "type": "string"
      },
      "id": {
        "type": "string"
      }
    },
    "required": [
      "id"
    ],
    "type": "object"
  },
  "ChairFacing": {
    "enum": [
      "n",
      "e",
      "s",
      "w"
    ],
    "type": "string"
  },
  "ChangesetAuthor": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name",
      "color"
    ],
    "type": "object"
  },
  "ChangesetBase": {
    "additionalProperties": false,
    "properties": {
      "elements": {
        "additionalProperties": {
          "type": "string"
        },
        "type": "object"
      },
      "rev": {
        "type": "number"
      }
    },
    "required": [
      "rev"
    ],
    "type": "object"
  },
  "ChangesetCounts": {
    "additionalProperties": false,
    "properties": {
      "added": {
        "type": "number"
      },
      "changed": {
        "type": "number"
      },
      "removed": {
        "type": "number"
      }
    },
    "required": [
      "added",
      "changed",
      "removed"
    ],
    "type": "object"
  },
  "ChangesetDetail": {
    "additionalProperties": false,
    "properties": {
      "changeset": {
        "$ref": "#/components/schemas/ChangesetSummary"
      },
      "results": {
        "items": {
          "$ref": "#/components/schemas/ResultLine"
        },
        "type": "array"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "changeset",
      "results",
      "text"
    ],
    "type": "object"
  },
  "ChangesetReplaceBody": {
    "additionalProperties": false,
    "properties": {
      "backgroundPattern": {
        "$ref": "#/components/schemas/BackgroundPattern"
      },
      "dashboard": {
        "additionalProperties": {},
        "type": "object"
      },
      "elements": {
        "items": {},
        "type": "array"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "form": {
        "additionalProperties": {},
        "type": "object"
      },
      "graph": {},
      "kind": {
        "enum": [
          "board",
          "sheet"
        ],
        "type": "string"
      },
      "layer": {
        "type": "string"
      },
      "layout": {
        "enum": [
          "auto",
          "preserve"
        ],
        "type": "string"
      },
      "mermaid": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "opensIn": {
        "$ref": "#/components/schemas/EditorMode"
      },
      "template": {
        "type": "string"
      },
      "theme": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "ChangesetRequest": {
    "additionalProperties": false,
    "properties": {
      "base": {
        "$ref": "#/components/schemas/ChangesetBase"
      },
      "operations": {
        "anyOf": [
          {
            "items": {},
            "type": "array"
          },
          {
            "type": "string"
          }
        ]
      },
      "replace": {
        "$ref": "#/components/schemas/ChangesetReplaceBody"
      },
      "strict": {
        "type": "boolean"
      },
      "summary": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "ChangesetResponse": {
    "additionalProperties": false,
    "properties": {
      "changeset": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ChangesetWritten"
          },
          {
            "type": "null"
          }
        ]
      },
      "dryRun": {
        "type": "boolean"
      },
      "lint": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/LintReport"
          },
          {
            "type": "null"
          }
        ]
      },
      "results": {
        "items": {
          "$ref": "#/components/schemas/ResultLine"
        },
        "type": "array"
      },
      "text": {
        "type": "string"
      },
      "warnings": {
        "items": {
          "type": "string"
        },
        "type": "array"
      }
    },
    "required": [
      "dryRun",
      "changeset",
      "results",
      "text",
      "warnings",
      "lint"
    ],
    "type": "object"
  },
  "ChangesetSummary": {
    "additionalProperties": false,
    "properties": {
      "agent": {
        "type": "boolean"
      },
      "author": {
        "$ref": "#/components/schemas/ChangesetAuthor"
      },
      "counts": {
        "$ref": "#/components/schemas/ChangesetCounts"
      },
      "createdAt": {
        "type": "number"
      },
      "documentTab": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "rev": {
        "type": "number"
      },
      "revertOf": {
        "type": [
          "string",
          "null"
        ]
      },
      "sheetId": {
        "type": "string"
      },
      "summary": {
        "type": [
          "string",
          "null"
        ]
      },
      "tabId": {
        "type": "string"
      },
      "tokenId": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "tabId",
      "rev",
      "author",
      "agent",
      "summary",
      "counts",
      "revertOf",
      "createdAt"
    ],
    "type": "object"
  },
  "ChangesetWritten": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "previousRev": {
        "type": "number"
      },
      "rebasedOver": {
        "type": "number"
      },
      "rev": {
        "type": "number"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "tabId",
      "rev",
      "previousRev",
      "rebasedOver"
    ],
    "type": "object"
  },
  "ChartLegendPosition": {
    "enum": [
      "top",
      "right",
      "bottom",
      "left"
    ],
    "type": "string"
  },
  "ChartPaletteId": {
    "enum": [
      "vivid",
      "ocean",
      "forest",
      "sunset",
      "berry",
      "earth",
      "grey",
      "contrast"
    ],
    "type": "string"
  },
  "ChartSource": {
    "additionalProperties": false,
    "properties": {
      "cols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "range": {
        "additionalProperties": false,
        "properties": {
          "c1": {
            "type": "string"
          },
          "c2": {
            "type": "string"
          },
          "r1": {
            "type": "string"
          },
          "r2": {
            "type": "string"
          }
        },
        "required": [
          "r1",
          "c1",
          "r2",
          "c2"
        ],
        "type": "object"
      },
      "sheetId": {
        "type": "string"
      }
    },
    "required": [
      "sheetId",
      "range"
    ],
    "type": "object"
  },
  "ChartStack": {
    "enum": [
      "stacked",
      "percent"
    ],
    "type": "string"
  },
  "ChartType": {
    "enum": [
      "column",
      "bar",
      "line",
      "area",
      "stepped-area",
      "scatter",
      "bubble",
      "pie",
      "doughnut",
      "radar",
      "candlestick",
      "ohlc",
      "histogram",
      "waterfall",
      "treemap",
      "gauge",
      "scorecard",
      "timeline",
      "table",
      "combo"
    ],
    "type": "string"
  },
  "ChartVariant": {
    "enum": [
      "horizontal",
      "area",
      "stepped-area",
      "scatter",
      "bubble",
      "doughnut",
      "radar",
      "candlestick",
      "ohlc",
      "histogram",
      "waterfall",
      "treemap",
      "gauge",
      "scorecard",
      "timeline",
      "table",
      "combo"
    ],
    "type": "string"
  },
  "ChecklistItem": {
    "additionalProperties": false,
    "properties": {
      "done": {
        "type": "boolean"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "text",
      "done"
    ],
    "type": "object"
  },
  "ChipLook": {
    "enum": [
      "solid",
      "ink",
      "outline",
      "tinted",
      "quiet"
    ],
    "type": "string"
  },
  "CodeLanguage": {
    "enum": [
      "plain",
      "ts",
      "js",
      "python",
      "json",
      "bash",
      "sql",
      "html",
      "css",
      "yaml"
    ],
    "type": "string"
  },
  "CodeThemeId": {
    "enum": [
      "midnight",
      "graphite",
      "ocean",
      "forest",
      "plum",
      "contrast",
      "paper",
      "parchment"
    ],
    "type": "string"
  },
  "CollabAnchor": {
    "enum": [
      "element",
      "text",
      "cell",
      "mark"
    ],
    "type": "string"
  },
  "ColourBackground": {
    "additionalProperties": false,
    "properties": {
      "fill": {
        "$ref": "#/components/schemas/PageColourFill"
      },
      "pattern": {
        "$ref": "#/components/schemas/PagePattern"
      }
    },
    "type": "object"
  },
  "ColumnWidth": {
    "enum": [
      1,
      2,
      3
    ],
    "type": "number"
  },
  "Comment": {
    "additionalProperties": false,
    "properties": {
      "authorColor": {
        "type": "string"
      },
      "authorId": {
        "type": "string"
      },
      "authorName": {
        "type": "string"
      },
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "mentions": {
        "items": {
          "$ref": "#/components/schemas/CommentMention"
        },
        "type": "array"
      },
      "text": {
        "type": "string"
      },
      "tokenId": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "text",
      "createdAt",
      "authorName",
      "authorColor"
    ],
    "type": "object"
  },
  "CommentMention": {
    "additionalProperties": false,
    "properties": {
      "handle": {
        "type": "string"
      },
      "memberId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "userId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "userId",
      "name",
      "handle"
    ],
    "type": "object"
  },
  "CommentThread": {
    "additionalProperties": false,
    "properties": {
      "comments": {
        "items": {
          "$ref": "#/components/schemas/Comment"
        },
        "type": "array"
      },
      "resolved": {
        "type": "boolean"
      }
    },
    "required": [
      "comments",
      "resolved"
    ],
    "type": "object"
  },
  "CommentsView": {
    "additionalProperties": false,
    "properties": {
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "threads": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "cell": {
              "type": "string"
            },
            "comments": {
              "items": {
                "additionalProperties": false,
                "properties": {
                  "authorName": {
                    "type": "string"
                  },
                  "createdAt": {
                    "type": "number"
                  },
                  "text": {
                    "type": "string"
                  }
                },
                "required": [
                  "authorName",
                  "createdAt",
                  "text"
                ],
                "type": "object"
              },
              "type": "array"
            },
            "kind": {
              "type": "string"
            },
            "label": {
              "type": [
                "string",
                "null"
              ]
            },
            "ref": {
              "type": "string"
            },
            "resolved": {
              "type": "boolean"
            }
          },
          "required": [
            "ref",
            "kind",
            "label",
            "resolved",
            "comments"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "header",
      "threads",
      "elision"
    ],
    "type": "object"
  },
  "ConceptAnim": {
    "enum": [
      "build",
      "pulse",
      "flow"
    ],
    "type": "string"
  },
  "ConceptRow": {
    "additionalProperties": false,
    "properties": {
      "label": {
        "type": "string"
      },
      "note": {
        "type": "string"
      }
    },
    "required": [
      "label"
    ],
    "type": "object"
  },
  "ConditionOp": {
    "enum": [
      "empty",
      "notEmpty",
      "contains",
      "notContains",
      "startsWith",
      "endsWith",
      "exactly",
      "dateBefore",
      "dateAfter",
      "dateOn",
      "gt",
      "gte",
      "lt",
      "lte",
      "between",
      "notBetween",
      "eq",
      "neq"
    ],
    "type": "string"
  },
  "ContentMatchDTO": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "page": {
        "description": "The page the match is on, from 1, where the tab is a PDF's (docs/specs/035-pdf-documents/starting-and-finding.md).",
        "type": "number"
      },
      "snippet": {
        "additionalProperties": false,
        "properties": {
          "marks": {
            "items": {
              "$ref": "#/components/schemas/ContentSnippetMark"
            },
            "type": "array"
          },
          "text": {
            "type": "string"
          }
        },
        "required": [
          "text",
          "marks"
        ],
        "type": "object"
      },
      "tabId": {
        "description": "The tab the text was found in; null when it was the document's cards.",
        "type": [
          "string",
          "null"
        ]
      },
      "tabName": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "documentId",
      "tabId",
      "tabName",
      "snippet"
    ],
    "type": "object"
  },
  "ContentSearchDTO": {
    "additionalProperties": false,
    "description": "`GET /api/search/content?q=`: best first, one per document, at most 50.",
    "properties": {
      "matches": {
        "items": {
          "$ref": "#/components/schemas/ContentMatchDTO"
        },
        "type": "array"
      }
    },
    "required": [
      "matches"
    ],
    "type": "object"
  },
  "ContentSnippetMark": {
    "description": "A half-open range of UTF-16 offsets into a snippet's text.",
    "items": {
      "type": "number"
    },
    "maxItems": 2,
    "minItems": 2,
    "type": "array"
  },
  "ConversionLoss": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "functions_left",
            "type": "string"
          },
          "names": {
            "items": {
              "type": "string"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "count",
          "names"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "names_left",
            "type": "string"
          },
          "names": {
            "items": {
              "type": "string"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "count",
          "names"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "sheet_renamed",
            "type": "string"
          },
          "names": {
            "items": {
              "additionalProperties": false,
              "properties": {
                "from": {
                  "type": "string"
                },
                "to": {
                  "type": "string"
                }
              },
              "required": [
                "from",
                "to"
              ],
              "type": "object"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "count",
          "names"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "functions": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "const": "formula_uncalculated",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count",
          "functions"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "formula_unwritten",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "text_cut",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "columns_cut",
            "type": "string"
          },
          "sheets": {
            "items": {
              "type": "string"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "count",
          "sheets"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "functions": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "const": "answers_differ",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count",
          "functions"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "features": {
            "items": {
              "$ref": "#/components/schemas/SimplifiedFeature"
            },
            "type": "array"
          },
          "k": {
            "const": "validation_simplified",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count",
          "features"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "features": {
            "items": {
              "$ref": "#/components/schemas/ProtectionSimplified"
            },
            "type": "array"
          },
          "k": {
            "const": "protections_simplified",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count",
          "features"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "protection_passwords_left",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "features": {
            "items": {
              "$ref": "#/components/schemas/PivotSimplified"
            },
            "type": "array"
          },
          "k": {
            "const": "pivots_simplified",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count",
          "features"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "filter_views_left",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "slicers_left",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "slicers_unseen",
            "type": "string"
          }
        },
        "required": [
          "k",
          "count"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "count": {
            "type": "number"
          },
          "k": {
            "const": "kept",
            "type": "string"
          },
          "kinds": {
            "items": {
              "$ref": "#/components/schemas/KeptKind"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "count",
          "kinds"
        ],
        "type": "object"
      }
    ],
    "description": "A loss of converting, one a kind, counted (D88)."
  },
  "CreationTabKind": {
    "enum": [
      "diagram",
      "event-storming",
      "text-document",
      "sheet",
      "pdf"
    ],
    "type": "string"
  },
  "CurrentTokenResponse": {
    "additionalProperties": false,
    "properties": {
      "accountId": {
        "type": "string"
      },
      "accountName": {
        "type": [
          "string",
          "null"
        ]
      },
      "expiresAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "role": {
        "enum": [
          "full",
          "read-only"
        ],
        "type": "string"
      },
      "tokenId": {
        "type": "string"
      },
      "tokenName": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "accountId",
      "accountName",
      "tokenId",
      "tokenName",
      "role",
      "expiresAt"
    ],
    "type": "object"
  },
  "CustomCardField": {
    "type": "string"
  },
  "CustomFieldDef": {
    "additionalProperties": false,
    "properties": {
      "currency": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/CustomFieldKind"
      },
      "label": {
        "type": "string"
      },
      "linkType": {
        "type": "string"
      },
      "onCard": {
        "type": "boolean"
      },
      "options": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "scale": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "label",
      "kind"
    ],
    "type": "object"
  },
  "CustomFieldKind": {
    "enum": [
      "text",
      "longtext",
      "number",
      "currency",
      "date",
      "checkbox",
      "link",
      "email",
      "choice",
      "multichoice",
      "rating",
      "card"
    ],
    "type": "string"
  },
  "CustomTheme": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "definition": {
        "$ref": "#/components/schemas/CustomThemeDefinition"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "ownerId": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "ownerId",
      "name",
      "definition",
      "createdAt",
      "updatedAt"
    ],
    "type": "object"
  },
  "CustomThemeDefinition": {
    "additionalProperties": false,
    "properties": {
      "backgroundColor": {
        "type": "string"
      },
      "backgroundOpacity": {
        "type": "number"
      },
      "backgroundPattern": {
        "$ref": "#/components/schemas/BackgroundPattern"
      },
      "elementFill": {
        "type": [
          "string",
          "null"
        ]
      },
      "elementStroke": {
        "type": [
          "string",
          "null"
        ]
      },
      "elementText": {
        "type": [
          "string",
          "null"
        ]
      },
      "palette": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "fill": {
              "type": "string"
            },
            "stroke": {
              "type": "string"
            },
            "text": {
              "type": "string"
            }
          },
          "required": [
            "fill",
            "stroke",
            "text"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "patternColor": {
        "type": "string"
      },
      "rootColor": {
        "additionalProperties": false,
        "properties": {
          "fill": {
            "type": "string"
          },
          "stroke": {
            "type": "string"
          },
          "text": {
            "type": "string"
          }
        },
        "required": [
          "fill",
          "stroke",
          "text"
        ],
        "type": "object"
      },
      "shapeColors": {
        "additionalProperties": false,
        "properties": {
          "action-card": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "actor": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "agenda": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "avatar-pad": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "badge": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "banner": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "bar-chart": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "bookshelf": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "boundary": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "browser": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "callout": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "card": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "chair": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "checklist": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "chevrons": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "circle": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "cloud": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "code-block": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "coffee-machine": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "comment-pin": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "cycle": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "cylinder": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "decision": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "desk": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "diagram-key": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "diamond": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "document": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "done-check": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "entity": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "estimate": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "fence": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "final-state": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "focus-button": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "foldable": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "frame": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "hexagon": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "hub": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "icon": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "idea-box": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "lane": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "laptop": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "layer-stack": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "legend": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "line-chart": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "meeting-table": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "mind-node": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "mode-button": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "monitor": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "onion": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "page": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "parallelogram": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "phone": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "picker": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "pie-chart": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "plan-board": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "plan-card": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "plan-sheet": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "plan-view": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "plant": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "pointer-note": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "portal": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "process": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "progress-bar": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "progress-ring": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "pyramid": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "qa-board": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "quiz": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "rating": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "reaction-pad": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "reveal": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "roll-call": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "room": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "rug": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "sankey": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "sequence": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "session-button": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "site-header": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "smartwatch": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "sofa": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "speech-bubble": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "square": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "stack": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "stadium": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "star": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "stat-row": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "step": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "sticker": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "tab-window": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "tablet": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "temperature": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "timeline-rail": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "trapezoid": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "triangle": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          },
          "water-cooler": {
            "additionalProperties": false,
            "properties": {
              "fill": {
                "type": "string"
              },
              "stroke": {
                "type": "string"
              },
              "text": {
                "type": "string"
              }
            },
            "type": "object"
          }
        },
        "type": "object"
      }
    },
    "required": [
      "backgroundColor",
      "backgroundPattern",
      "patternColor",
      "elementFill",
      "elementStroke",
      "elementText"
    ],
    "type": "object"
  },
  "DashboardCardContent": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "at": {
            "type": "number"
          },
          "state": {
            "$ref": "#/components/schemas/DashboardStatus"
          },
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "text": {
            "type": "string"
          },
          "type": {
            "const": "status",
            "type": "string"
          }
        },
        "required": [
          "type",
          "state",
          "text",
          "at"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "items": {
            "items": {
              "$ref": "#/components/schemas/DashboardChecklistItem"
            },
            "type": "array"
          },
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "title": {
            "type": "string"
          },
          "type": {
            "const": "checklist",
            "type": "string"
          }
        },
        "required": [
          "type",
          "title",
          "items"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "date": {
            "type": "string"
          },
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "title": {
            "type": "string"
          },
          "type": {
            "const": "key-date",
            "type": "string"
          }
        },
        "required": [
          "type",
          "title",
          "date"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "links": {
            "items": {
              "$ref": "#/components/schemas/DashboardLink"
            },
            "type": "array"
          },
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "title": {
            "type": "string"
          },
          "type": {
            "const": "links",
            "type": "string"
          }
        },
        "required": [
          "type",
          "title",
          "links"
        ],
        "type": "object"
      },
      {
        "$ref": "#/components/schemas/SheetMetricContent"
      },
      {
        "$ref": "#/components/schemas/FormMetricContent"
      }
    ]
  },
  "DashboardCardStyle": {
    "additionalProperties": false,
    "properties": {
      "borderStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "borderWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "fill": {
        "type": "string"
      },
      "preset": {
        "type": "string"
      },
      "shadow": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ElementShadow"
          },
          {
            "const": "none",
            "type": "string"
          }
        ]
      },
      "stroke": {
        "type": "string"
      },
      "text": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "DashboardChecklistItem": {
    "additionalProperties": false,
    "properties": {
      "done": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "text",
      "done"
    ],
    "type": "object"
  },
  "DashboardContent": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "of": {
            "$ref": "#/components/schemas/DashboardTabOf"
          },
          "tabId": {
            "type": "string"
          },
          "type": {
            "const": "tab",
            "type": "string"
          }
        },
        "required": [
          "type",
          "tabId"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "elementId": {
            "type": "string"
          },
          "type": {
            "const": "element",
            "type": "string"
          }
        },
        "required": [
          "type",
          "elementId"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "documentId": {
            "type": "string"
          },
          "type": {
            "const": "spreadsheet",
            "type": "string"
          }
        },
        "required": [
          "type",
          "documentId"
        ],
        "type": "object"
      },
      {
        "$ref": "#/components/schemas/DashboardSheetChart"
      },
      {
        "additionalProperties": false,
        "properties": {
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "text": {
            "type": "string"
          },
          "title": {
            "type": "string"
          },
          "type": {
            "const": "note",
            "type": "string"
          }
        },
        "required": [
          "type",
          "title",
          "text"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "style": {
            "$ref": "#/components/schemas/DashboardCardStyle"
          },
          "text": {
            "type": "string"
          },
          "title": {
            "type": "string"
          },
          "type": {
            "const": "title",
            "type": "string"
          }
        },
        "required": [
          "type",
          "title",
          "text"
        ],
        "type": "object"
      },
      {
        "$ref": "#/components/schemas/DashboardCardContent"
      }
    ]
  },
  "DashboardLayout": {
    "additionalProperties": false,
    "properties": {
      "background": {
        "const": "tint",
        "type": "string"
      },
      "rows": {
        "items": {
          "$ref": "#/components/schemas/DashboardRow"
        },
        "type": "array"
      }
    },
    "required": [
      "rows"
    ],
    "type": "object"
  },
  "DashboardLink": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "tabId": {
            "not": {}
          },
          "url": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "label",
          "url"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "tabId": {
            "type": "string"
          },
          "url": {
            "not": {}
          }
        },
        "required": [
          "id",
          "label",
          "tabId"
        ],
        "type": "object"
      }
    ]
  },
  "DashboardRow": {
    "additionalProperties": false,
    "properties": {
      "fill": {
        "const": true,
        "type": "boolean"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "slots": {
        "items": {
          "$ref": "#/components/schemas/DashboardSlot"
        },
        "type": "array"
      }
    },
    "required": [
      "id",
      "height",
      "slots"
    ],
    "type": "object"
  },
  "DashboardSheetChart": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "chartId": {
            "type": "string"
          },
          "documentId": {
            "type": "string"
          },
          "sheetId": {
            "type": "string"
          },
          "type": {
            "const": "sheet-chart",
            "type": "string"
          }
        },
        "required": [
          "chartId",
          "documentId",
          "sheetId",
          "type"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "chartType": {
            "$ref": "#/components/schemas/ChartType"
          },
          "documentId": {
            "type": "string"
          },
          "range": {
            "additionalProperties": false,
            "properties": {
              "c1": {
                "type": "string"
              },
              "c2": {
                "type": "string"
              },
              "r1": {
                "type": "string"
              },
              "r2": {
                "type": "string"
              }
            },
            "required": [
              "r1",
              "c1",
              "r2",
              "c2"
            ],
            "type": "object"
          },
          "sheetId": {
            "type": "string"
          },
          "type": {
            "const": "sheet-chart",
            "type": "string"
          }
        },
        "required": [
          "chartType",
          "documentId",
          "range",
          "sheetId",
          "type"
        ],
        "type": "object"
      }
    ]
  },
  "DashboardSlot": {
    "additionalProperties": false,
    "properties": {
      "content": {
        "$ref": "#/components/schemas/DashboardContent"
      },
      "id": {
        "type": "string"
      },
      "span": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "span"
    ],
    "type": "object"
  },
  "DashboardStatus": {
    "enum": [
      "on-track",
      "at-risk",
      "off-track"
    ],
    "type": "string"
  },
  "DashboardTabOf": {
    "enum": [
      "board",
      "sheet",
      "diagram"
    ],
    "type": "string"
  },
  "DateOp": {
    "enum": [
      "valid",
      "before",
      "onOrBefore",
      "after",
      "onOrAfter",
      "on",
      "between",
      "notBetween"
    ],
    "type": "string"
  },
  "DatePeriod": {
    "enum": [
      "today",
      "tomorrow",
      "yesterday",
      "pastWeek",
      "pastMonth",
      "pastYear"
    ],
    "type": "string"
  },
  "DecisionStatus": {
    "enum": [
      "proposed",
      "accepted",
      "rejected",
      "superseded"
    ],
    "type": "string"
  },
  "DeclinedType": {
    "enum": [
      "note",
      "context",
      "name",
      "reword",
      "kind",
      "split",
      "remove"
    ],
    "type": "string"
  },
  "DiffView": {
    "additionalProperties": false,
    "properties": {
      "changes": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "changes": {
              "items": {
                "additionalProperties": false,
                "properties": {
                  "after": {},
                  "before": {},
                  "field": {
                    "type": "string"
                  }
                },
                "required": [
                  "field",
                  "before",
                  "after"
                ],
                "type": "object"
              },
              "type": "array"
            },
            "kind": {
              "type": "string"
            },
            "label": {
              "type": [
                "string",
                "null"
              ]
            },
            "op": {
              "enum": [
                "+",
                "-",
                "~"
              ],
              "type": "string"
            },
            "ref": {
              "type": "string"
            }
          },
          "required": [
            "op",
            "ref",
            "kind",
            "label",
            "changes"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "since": {
        "type": "number"
      }
    },
    "required": [
      "header",
      "since",
      "changes",
      "elision"
    ],
    "type": "object"
  },
  "Document": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "folderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "itemTypes": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ItemTypeCatalogue"
          },
          {
            "type": "null"
          }
        ]
      },
      "itemTypesRev": {
        "type": "number"
      },
      "name": {
        "type": "string"
      },
      "notebookNotes": {
        "anyOf": [
          {
            "items": {
              "$ref": "#/components/schemas/NotebookNote"
            },
            "type": "array"
          },
          {
            "type": "null"
          }
        ]
      },
      "notebookOrigin": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/NotebookOrigin"
          },
          {
            "type": "null"
          }
        ]
      },
      "opensIn": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TabOpening"
          },
          {
            "type": "null"
          }
        ]
      },
      "ownerColor": {
        "type": [
          "string",
          "null"
        ]
      },
      "ownerId": {
        "type": "string"
      },
      "ownerName": {
        "type": [
          "string",
          "null"
        ]
      },
      "presentation": {
        "type": [
          "string",
          "null"
        ]
      },
      "savedAt": {
        "type": "number"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "shareable": {
        "type": "boolean"
      },
      "source": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/DocumentSource"
          },
          {
            "type": "null"
          }
        ]
      },
      "tabKind": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/CreationTabKind"
          },
          {
            "type": "null"
          }
        ]
      },
      "tabs": {
        "items": {
          "$ref": "#/components/schemas/TabSummary"
        },
        "type": "array"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "templateFamily": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TemplateFamily"
          },
          {
            "type": "null"
          }
        ]
      },
      "viewersCopyOut": {
        "type": "boolean"
      },
      "workbook": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/WorkbookRecord"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "createdAt",
      "folderId",
      "id",
      "name",
      "opensIn",
      "ownerColor",
      "ownerId",
      "ownerName",
      "presentation",
      "savedAt",
      "shareCode",
      "shareable",
      "source",
      "tabKind",
      "tabs",
      "teamId",
      "templateFamily"
    ],
    "type": "object"
  },
  "DocumentCommentThread": {
    "additionalProperties": false,
    "properties": {
      "cell": {
        "type": "string"
      },
      "cellRef": {
        "type": "string"
      },
      "comments": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "authorColor": {
              "type": "string"
            },
            "authorId": {
              "type": "string"
            },
            "authorName": {
              "type": "string"
            },
            "createdAt": {
              "type": "number"
            },
            "id": {
              "type": "string"
            },
            "mentions": {
              "items": {
                "$ref": "#/components/schemas/CommentMention"
              },
              "type": "array"
            },
            "text": {
              "type": "string"
            },
            "tokenId": {
              "type": "string"
            }
          },
          "required": [
            "id",
            "text",
            "createdAt",
            "authorName",
            "authorColor"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "elementId": {
        "type": "string"
      },
      "label": {
        "type": [
          "string",
          "null"
        ]
      },
      "ref": {
        "type": "string"
      },
      "resolved": {
        "type": "boolean"
      },
      "tabId": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "tabName",
      "elementId",
      "ref",
      "label",
      "resolved",
      "comments"
    ],
    "type": "object"
  },
  "DocumentSource": {
    "enum": [
      "ai",
      "mcp",
      "cli"
    ],
    "type": "string"
  },
  "DocumentStats": {
    "additionalProperties": false,
    "properties": {
      "bytes": {
        "type": "number"
      },
      "comments": {
        "type": "number"
      },
      "elements": {
        "type": "number"
      },
      "mode": {
        "$ref": "#/components/schemas/TabOpening"
      }
    },
    "required": [
      "mode",
      "elements",
      "comments",
      "bytes"
    ],
    "type": "object"
  },
  "DocumentSummary": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "empty": {
        "type": "boolean"
      },
      "folderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "opensIn": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TabOpening"
          },
          {
            "type": "null"
          }
        ]
      },
      "ownerId": {
        "type": "string"
      },
      "pdf": {
        "$ref": "#/components/schemas/PdfDocumentFacts"
      },
      "savedAt": {
        "type": "number"
      },
      "shareCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "shareable": {
        "type": "boolean"
      },
      "source": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/DocumentSource"
          },
          {
            "type": "null"
          }
        ]
      },
      "spreadsheet": {
        "const": true,
        "type": "boolean"
      },
      "stats": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/DocumentStats"
          },
          {
            "type": "null"
          }
        ]
      },
      "tabKind": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/CreationTabKind"
          },
          {
            "type": "null"
          }
        ]
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "templateFamily": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TemplateFamily"
          },
          {
            "type": "null"
          }
        ]
      },
      "textDocument": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "createdAt",
      "empty",
      "folderId",
      "id",
      "name",
      "opensIn",
      "ownerId",
      "savedAt",
      "shareCode",
      "shareable",
      "source",
      "stats",
      "tabKind",
      "teamId",
      "templateFamily"
    ],
    "type": "object"
  },
  "DrawingAnimation": {
    "enum": [
      "draw",
      "trace",
      "dash",
      "boil",
      "ink",
      "glow",
      "shimmer"
    ],
    "type": "string"
  },
  "DriveAccessToken": {
    "additionalProperties": false,
    "properties": {
      "accessToken": {
        "type": "string"
      },
      "expiresAt": {
        "type": "number"
      }
    },
    "required": [
      "accessToken",
      "expiresAt"
    ],
    "type": "object"
  },
  "DriveConnection": {
    "additionalProperties": false,
    "properties": {
      "connectedAt": {
        "type": "number"
      },
      "hasRefreshToken": {
        "type": "boolean"
      },
      "pageToken": {
        "type": [
          "string",
          "null"
        ]
      },
      "pageTokenSavedAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "pendingAccountSwitch": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "expiresAt": {
                "type": "number"
              }
            },
            "required": [
              "expiresAt"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      },
      "rootFolderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "$ref": "#/components/schemas/DriveConnectionStatus"
      }
    },
    "required": [
      "status",
      "hasRefreshToken",
      "rootFolderId",
      "pageToken",
      "pageTokenSavedAt",
      "connectedAt",
      "pendingAccountSwitch"
    ],
    "type": "object"
  },
  "DriveConnectionStatus": {
    "enum": [
      "connected",
      "needs_reconnect"
    ],
    "type": "string"
  },
  "DriveItem": {
    "additionalProperties": false,
    "properties": {
      "driveFileId": {
        "type": "string"
      },
      "headRevisionId": {
        "type": [
          "string",
          "null"
        ]
      },
      "kind": {
        "$ref": "#/components/schemas/DriveItemKind"
      },
      "ldId": {
        "type": "string"
      },
      "ldName": {
        "type": "string"
      },
      "md5": {
        "type": [
          "string",
          "null"
        ]
      },
      "mirroredSavedAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "name": {
        "type": "string"
      },
      "notice": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/DriveNotice"
          },
          {
            "type": "null"
          }
        ]
      },
      "noticeParentId": {
        "type": [
          "string",
          "null"
        ]
      },
      "parentId": {
        "type": [
          "string",
          "null"
        ]
      },
      "trashed": {
        "type": "boolean"
      }
    },
    "required": [
      "kind",
      "ldId",
      "driveFileId",
      "name",
      "ldName",
      "parentId",
      "trashed",
      "md5",
      "headRevisionId",
      "mirroredSavedAt",
      "notice",
      "noticeParentId"
    ],
    "type": "object"
  },
  "DriveItemKind": {
    "enum": [
      "document",
      "folder"
    ],
    "type": "string"
  },
  "DriveLease": {
    "additionalProperties": false,
    "properties": {
      "acquired": {
        "type": "boolean"
      },
      "expiresAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "holder": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "acquired",
      "holder",
      "expiresAt"
    ],
    "type": "object"
  },
  "DriveMode": {
    "enum": [
      "off",
      "browser",
      "broker"
    ],
    "type": "string"
  },
  "DriveNotice": {
    "const": "unseen_folder",
    "type": "string"
  },
  "DropdownOption": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "v": {
        "type": "string"
      }
    },
    "required": [
      "v"
    ],
    "type": "object"
  },
  "EditWarning": {
    "additionalProperties": false,
    "properties": {
      "code": {
        "$ref": "#/components/schemas/EditWarningCode"
      },
      "message": {
        "type": "string"
      },
      "ref": {
        "type": "string"
      }
    },
    "required": [
      "code",
      "message"
    ],
    "type": "object"
  },
  "EditWarningCode": {
    "enum": [
      "no_base",
      "shape_coerced",
      "value_coerced",
      "label_capped",
      "colour_overrides_theme",
      "arrows_freed"
    ],
    "type": "string"
  },
  "EditorMode": {
    "enum": [
      "draw",
      "diagram",
      "plan"
    ],
    "type": "string"
  },
  "Element": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/BoxedElement"
      },
      {
        "$ref": "#/components/schemas/ArrowElement"
      }
    ]
  },
  "ElementAction": {
    "additionalProperties": false,
    "properties": {
      "assignee": {
        "$ref": "#/components/schemas/ElementActionAssignee"
      },
      "assignerId": {
        "type": "string"
      },
      "assignerName": {
        "type": [
          "string",
          "null"
        ]
      },
      "createdAt": {
        "type": "number"
      },
      "description": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "status": {
        "$ref": "#/components/schemas/ElementActionStatus"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "name",
      "description",
      "assignee",
      "teamId",
      "assignerId",
      "assignerName",
      "status",
      "createdAt",
      "updatedAt"
    ],
    "type": "object"
  },
  "ElementActionAssignee": {
    "additionalProperties": false,
    "properties": {
      "memberId": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "userId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "userId",
      "name"
    ],
    "type": "object"
  },
  "ElementActionStatus": {
    "enum": [
      "open",
      "done",
      "wont-do"
    ],
    "type": "string"
  },
  "ElementAnimation": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/ShapeAnimation"
      },
      {
        "$ref": "#/components/schemas/StickyAnimation"
      },
      {
        "$ref": "#/components/schemas/DrawingAnimation"
      },
      {
        "$ref": "#/components/schemas/MediaAnimation"
      },
      {
        "$ref": "#/components/schemas/TableAnimation"
      }
    ]
  },
  "ElementId": {
    "type": "string"
  },
  "ElementLink": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "tab",
            "type": "string"
          },
          "tabId": {
            "$ref": "#/components/schemas/TabId"
          }
        },
        "required": [
          "kind",
          "tabId"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "elementId": {
            "$ref": "#/components/schemas/ElementId"
          },
          "kind": {
            "const": "element",
            "type": "string"
          },
          "tabId": {
            "$ref": "#/components/schemas/TabId"
          }
        },
        "required": [
          "kind",
          "tabId",
          "elementId"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "documentId": {
            "type": "string"
          },
          "kind": {
            "const": "document",
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        },
        "required": [
          "kind",
          "documentId",
          "name"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "url",
            "type": "string"
          },
          "url": {
            "type": "string"
          }
        },
        "required": [
          "kind",
          "url"
        ],
        "type": "object"
      }
    ]
  },
  "ElementShadow": {
    "additionalProperties": false,
    "properties": {
      "blur": {
        "type": "number"
      },
      "offsetX": {
        "type": "number"
      },
      "offsetY": {
        "type": "number"
      },
      "opacity": {
        "type": "number"
      }
    },
    "required": [
      "offsetX",
      "offsetY",
      "blur",
      "opacity"
    ],
    "type": "object"
  },
  "Elision": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "arguments": {
            "additionalProperties": {
              "type": [
                "string",
                "number",
                "boolean"
              ]
            },
            "type": "object"
          },
          "collapsed": {
            "items": {
              "additionalProperties": false,
              "properties": {
                "elements": {
                  "type": "number"
                },
                "kind": {
                  "type": "string"
                },
                "ref": {
                  "type": "string"
                }
              },
              "required": [
                "ref",
                "kind",
                "elements"
              ],
              "type": "object"
            },
            "type": "array"
          },
          "command": {
            "type": "string"
          },
          "dropped": {
            "items": {
              "enum": [
                "notes",
                "attributes"
              ],
              "type": "string"
            },
            "type": "array"
          },
          "omitted": {
            "items": {
              "additionalProperties": false,
              "properties": {
                "count": {
                  "type": "number"
                },
                "noun": {
                  "type": "string"
                }
              },
              "required": [
                "noun",
                "count"
              ],
              "type": "object"
            },
            "type": "array"
          }
        },
        "required": [
          "dropped",
          "collapsed",
          "omitted",
          "arguments",
          "command"
        ],
        "type": "object"
      },
      {
        "type": "null"
      }
    ]
  },
  "EmbedProvider": {
    "enum": [
      "youtube",
      "vimeo",
      "loom",
      "figma",
      "gdocs",
      "website"
    ],
    "type": "string"
  },
  "Endpoint": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "free",
            "type": "string"
          },
          "x": {
            "type": "number"
          },
          "y": {
            "type": "number"
          }
        },
        "required": [
          "kind",
          "x",
          "y"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "anchor": {
            "$ref": "#/components/schemas/Anchor"
          },
          "elementId": {
            "$ref": "#/components/schemas/ElementId"
          },
          "field": {
            "type": "number"
          },
          "kind": {
            "const": "pinned",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "elementId",
          "anchor"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "arrowId": {
            "$ref": "#/components/schemas/ElementId"
          },
          "kind": {
            "const": "on-arrow",
            "type": "string"
          },
          "t": {
            "type": "number"
          }
        },
        "required": [
          "kind",
          "arrowId",
          "t"
        ],
        "type": "object"
      }
    ]
  },
  "EntityField": {
    "additionalProperties": false,
    "properties": {
      "key": {
        "$ref": "#/components/schemas/EntityKey"
      },
      "name": {
        "type": "string"
      },
      "type": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "EntityKey": {
    "enum": [
      "pk",
      "fk",
      "pk-fk",
      "uk"
    ],
    "type": "string"
  },
  "ErrorCode": {
    "enum": [
      "#NULL!",
      "#DIV/0!",
      "#VALUE!",
      "#REF!",
      "#NAME?",
      "#N/A",
      "#NUM!",
      "#ERROR!"
    ],
    "type": "string"
  },
  "EsContext": {
    "additionalProperties": false,
    "properties": {
      "names": {
        "description": "The names suggested for it; read with `nameSuggestionsFor`.",
        "items": {
          "$ref": "#/components/schemas/EsNameSuggestion"
        },
        "type": "array"
      },
      "notes": {
        "description": "The workshop notes it groups, by id.",
        "items": {
          "$ref": "#/components/schemas/ElementId"
        },
        "type": "array"
      },
      "suggestion": {
        "$ref": "#/components/schemas/EsContextSuggestion"
      }
    },
    "required": [
      "notes"
    ],
    "type": "object"
  },
  "EsContextSuggestion": {
    "additionalProperties": false,
    "description": "Who suggested a context and why; present while it is suggested, dropped when a person applies it.",
    "properties": {
      "by": {
        "type": "string"
      },
      "reason": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "EsDeclined": {
    "additionalProperties": false,
    "properties": {
      "about": {
        "description": "The notes or contexts it was about, in id order.",
        "items": {
          "$ref": "#/components/schemas/ElementId"
        },
        "type": "array"
      },
      "kind": {
        "$ref": "#/components/schemas/EventStormingNoteKind",
        "description": "Its kind, where it has one: a suggested note's, or the kind a change proposed."
      },
      "type": {
        "$ref": "#/components/schemas/DeclinedType"
      },
      "words": {
        "description": "Its words or name; a split's parts joined by \" | \".",
        "type": "string"
      }
    },
    "required": [
      "type",
      "about"
    ],
    "type": "object"
  },
  "EsKindChange": {
    "additionalProperties": false,
    "properties": {
      "by": {
        "type": "string"
      },
      "change": {
        "const": "kind",
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/EventStormingNoteKind"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": [
      "change",
      "kind"
    ],
    "type": "object"
  },
  "EsLanePlan": {
    "additionalProperties": false,
    "properties": {
      "by": {
        "type": "string"
      },
      "lanes": {
        "description": "The lanes, top to bottom.",
        "items": {
          "$ref": "#/components/schemas/EsPlanLane"
        },
        "type": "array"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": [
      "lanes"
    ],
    "type": "object"
  },
  "EsNameSuggestion": {
    "additionalProperties": false,
    "description": "Another name an agent proposes (docs/specs/021-event-storming/suggested-changes.md \"Name suggestions\"): for the context that holds it, or, with `with`, for that context and those others merged into one.",
    "properties": {
      "by": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "reason": {
        "type": "string"
      },
      "with": {
        "description": "The other contexts it names, when it is a name for a merge.",
        "items": {
          "$ref": "#/components/schemas/ElementId"
        },
        "type": "array"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "EsNoteChange": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/EsRewordChange"
      },
      {
        "$ref": "#/components/schemas/EsKindChange"
      },
      {
        "$ref": "#/components/schemas/EsSplitChange"
      },
      {
        "$ref": "#/components/schemas/EsRemoveChange"
      }
    ]
  },
  "EsPlanLane": {
    "additionalProperties": false,
    "properties": {
      "name": {
        "description": "What the lane holds, in the business's words.",
        "type": "string"
      },
      "notes": {
        "description": "The workshop notes it holds, by id.",
        "items": {
          "$ref": "#/components/schemas/ElementId"
        },
        "type": "array"
      }
    },
    "required": [
      "name",
      "notes"
    ],
    "type": "object"
  },
  "EsRemoveChange": {
    "additionalProperties": false,
    "properties": {
      "by": {
        "type": "string"
      },
      "change": {
        "const": "remove",
        "type": "string"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": [
      "change"
    ],
    "type": "object"
  },
  "EsRewordChange": {
    "additionalProperties": false,
    "description": "Other words for the note; with `term` and `to`, a term that changes wherever the board holds it.",
    "properties": {
      "by": {
        "type": "string"
      },
      "change": {
        "const": "reword",
        "type": "string"
      },
      "reason": {
        "type": "string"
      },
      "term": {
        "type": "string"
      },
      "to": {
        "type": "string"
      },
      "words": {
        "type": "string"
      }
    },
    "required": [
      "change",
      "words"
    ],
    "type": "object"
  },
  "EsSplitChange": {
    "additionalProperties": false,
    "description": "Several notes for one that holds several facts: the note keeps the first part.",
    "properties": {
      "by": {
        "type": "string"
      },
      "change": {
        "const": "split",
        "type": "string"
      },
      "parts": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": [
      "change",
      "parts"
    ],
    "type": "object"
  },
  "EsSuggestion": {
    "additionalProperties": false,
    "properties": {
      "anchorId": {
        "$ref": "#/components/schemas/ElementId"
      },
      "by": {
        "type": "string"
      },
      "gap": {
        "type": "string"
      },
      "reason": {
        "type": "string"
      },
      "side": {
        "$ref": "#/components/schemas/EsSuggestionSide"
      }
    },
    "required": [
      "anchorId",
      "side"
    ],
    "type": "object"
  },
  "EsSuggestionSide": {
    "enum": [
      "before",
      "after",
      "above",
      "below"
    ],
    "type": "string"
  },
  "EstimateScale": {
    "enum": [
      "fibonacci",
      "tshirt",
      "powers"
    ],
    "type": "string"
  },
  "EventStormingNoteKind": {
    "enum": [
      "domain-event",
      "command",
      "actor",
      "policy",
      "read-model",
      "external-system",
      "aggregate",
      "hotspot"
    ],
    "type": "string"
  },
  "FieldChange": {
    "additionalProperties": false,
    "properties": {
      "from": {
        "$ref": "#/components/schemas/JsonValue"
      },
      "key": {
        "type": "string"
      },
      "to": {
        "$ref": "#/components/schemas/JsonValue"
      }
    },
    "required": [
      "key"
    ],
    "type": "object"
  },
  "FileMeaning": {
    "description": "A file's meaning: a standard's, never Google's.",
    "enum": [
      "ooxml",
      "openformula"
    ],
    "type": "string"
  },
  "FilterColour": {
    "additionalProperties": false,
    "properties": {
      "is": {
        "type": "string"
      },
      "key": {
        "enum": [
          "bg",
          "fc"
        ],
        "type": "string"
      }
    },
    "required": [
      "key",
      "is"
    ],
    "type": "object"
  },
  "FilterCondition": {
    "additionalProperties": false,
    "properties": {
      "a": {
        "type": "string"
      },
      "b": {
        "type": "string"
      },
      "colour": {
        "$ref": "#/components/schemas/FilterColour"
      },
      "d": {
        "$ref": "#/components/schemas/DatePeriod"
      },
      "fx": {
        "$ref": "#/components/schemas/StoredFormula"
      },
      "op": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ConditionOp"
          },
          {
            "const": "formula",
            "type": "string"
          }
        ]
      },
      "values": {
        "items": {
          "type": "string"
        },
        "type": "array"
      }
    },
    "type": "object"
  },
  "FilterViewGroup": {
    "additionalProperties": false,
    "description": "What a group by view groups (data-tools.md \"Group by view\"): its table and the column, by ids; each column's aggregation by column id (D501), and whether the headers hide them (D502).",
    "properties": {
      "aggs": {
        "additionalProperties": {
          "$ref": "#/components/schemas/GroupAggregate"
        },
        "type": "object"
      },
      "c": {
        "type": "string"
      },
      "hide": {
        "const": true,
        "type": "boolean"
      },
      "t": {
        "type": "string"
      }
    },
    "required": [
      "t",
      "c"
    ],
    "type": "object"
  },
  "FilterViewSortKey": {
    "additionalProperties": false,
    "description": "One key of a view's sort: a column by id, Z to A when `desc`.",
    "properties": {
      "c": {
        "type": "string"
      },
      "desc": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "c"
    ],
    "type": "object"
  },
  "FindField": {
    "enum": [
      "label",
      "note",
      "edge",
      "cell",
      "field",
      "item",
      "node",
      "code",
      "comment"
    ],
    "type": "string"
  },
  "FindView": {
    "additionalProperties": false,
    "properties": {
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "matches": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "field": {
              "$ref": "#/components/schemas/FindField"
            },
            "kind": {
              "type": "string"
            },
            "label": {
              "type": [
                "string",
                "null"
              ]
            },
            "path": {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            "ref": {
              "type": "string"
            }
          },
          "required": [
            "ref",
            "kind",
            "label",
            "field",
            "path"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "q": {
        "type": "string"
      }
    },
    "required": [
      "header",
      "q",
      "matches",
      "elision"
    ],
    "type": "object"
  },
  "Finish": {
    "enum": [
      "flexible",
      "professional",
      "sketch",
      "marker"
    ],
    "type": "string"
  },
  "FlowchartDirection": {
    "enum": [
      "down",
      "right"
    ],
    "type": "string"
  },
  "Folder": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "ownerId": {
        "type": "string"
      },
      "parentId": {
        "type": [
          "string",
          "null"
        ]
      },
      "remarkableSync": {
        "type": "boolean"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "ownerId",
      "parentId",
      "teamId",
      "name",
      "createdAt",
      "updatedAt",
      "remarkableSync"
    ],
    "type": "object"
  },
  "FontSize": {
    "type": "number"
  },
  "FormCanvas": {
    "additionalProperties": false,
    "description": "A canvas style as a form draws it: the pattern in each half's colour, at the tab's size, speed and strength.",
    "properties": {
      "color": {
        "$ref": "#/components/schemas/FormHalves"
      },
      "opacity": {
        "type": "number"
      },
      "pattern": {
        "$ref": "#/components/schemas/BackgroundPattern"
      },
      "scale": {
        "type": "number"
      },
      "speed": {
        "type": "number"
      }
    },
    "required": [
      "pattern",
      "color"
    ],
    "type": "object"
  },
  "FormCover": {
    "$ref": "#/components/schemas/ColourBackground"
  },
  "FormDefinition": {
    "additionalProperties": false,
    "properties": {
      "closedMessage": {
        "type": "string"
      },
      "closesAt": {
        "type": "number"
      },
      "confirmation": {
        "type": "string"
      },
      "cover": {
        "$ref": "#/components/schemas/FormCover"
      },
      "description": {
        "type": "string"
      },
      "destination": {
        "$ref": "#/components/schemas/FormDestination"
      },
      "heading": {
        "type": "string"
      },
      "limit": {
        "type": "number"
      },
      "sections": {
        "items": {
          "$ref": "#/components/schemas/FormSection"
        },
        "type": "array"
      },
      "sheet": {
        "$ref": "#/components/schemas/FormSheetDestination"
      },
      "starter": {
        "$ref": "#/components/schemas/StarterId"
      },
      "v": {
        "const": 1,
        "type": "number"
      }
    },
    "required": [
      "v",
      "heading",
      "sections"
    ],
    "type": "object"
  },
  "FormDestination": {
    "additionalProperties": false,
    "properties": {
      "status": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      },
      "typeId": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "typeId",
      "status"
    ],
    "type": "object"
  },
  "FormHalves": {
    "additionalProperties": false,
    "description": "A colour for each half of the page.",
    "properties": {
      "dark": {
        "type": "string"
      },
      "light": {
        "type": "string"
      }
    },
    "required": [
      "light",
      "dark"
    ],
    "type": "object"
  },
  "FormLink": {
    "additionalProperties": false,
    "properties": {
      "code": {
        "type": "string"
      },
      "createdAt": {
        "type": "number"
      },
      "open": {
        "type": "boolean"
      }
    },
    "required": [
      "code",
      "open",
      "createdAt"
    ],
    "type": "object"
  },
  "FormLinkResponse": {
    "additionalProperties": false,
    "properties": {
      "canPublish": {
        "type": "boolean"
      },
      "link": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/FormLink"
          },
          {
            "type": "null"
          }
        ]
      },
      "responses": {
        "type": "number"
      },
      "suspendedAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "unseen": {
        "type": "number"
      }
    },
    "required": [
      "link",
      "responses",
      "unseen",
      "suspendedAt",
      "canPublish"
    ],
    "type": "object"
  },
  "FormLook": {
    "additionalProperties": false,
    "properties": {
      "accent": {
        "$ref": "#/components/schemas/FormHalves"
      },
      "backdrop": {
        "$ref": "#/components/schemas/FormHalves"
      },
      "canvas": {
        "$ref": "#/components/schemas/FormCanvas"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "font": {
        "type": "string"
      },
      "onAccent": {
        "$ref": "#/components/schemas/FormHalves"
      }
    },
    "required": [
      "backdrop",
      "accent",
      "onAccent",
      "finish"
    ],
    "type": "object"
  },
  "FormMetricContent": {
    "additionalProperties": false,
    "properties": {
      "formTabId": {
        "type": "string"
      },
      "metric": {
        "$ref": "#/components/schemas/FormMetricKind"
      },
      "type": {
        "const": "form-metric",
        "type": "string"
      }
    },
    "required": [
      "type",
      "metric",
      "formTabId"
    ],
    "type": "object"
  },
  "FormMetricKind": {
    "enum": [
      "responses",
      "new",
      "status",
      "limit",
      "closes",
      "link"
    ],
    "type": "string"
  },
  "FormPlanSheet": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "not": {}
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "sheetId"
    ],
    "type": "object"
  },
  "FormQuestion": {
    "additionalProperties": false,
    "properties": {
      "dropdown": {
        "const": true,
        "type": "boolean"
      },
      "goesTo": {
        "$ref": "#/components/schemas/AnswerTarget"
      },
      "help": {
        "type": "string"
      },
      "highLabel": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "lowLabel": {
        "type": "string"
      },
      "max": {
        "type": "number"
      },
      "min": {
        "type": "number"
      },
      "options": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "other": {
        "const": true,
        "type": "boolean"
      },
      "placeholder": {
        "type": "string"
      },
      "prompt": {
        "type": "string"
      },
      "required": {
        "const": true,
        "type": "boolean"
      },
      "scale": {
        "type": "number"
      },
      "style": {
        "enum": [
          "stars",
          "numbers"
        ],
        "type": "string"
      },
      "type": {
        "$ref": "#/components/schemas/QuestionType"
      },
      "whole": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "type",
      "prompt"
    ],
    "type": "object"
  },
  "FormReportBody": {
    "additionalProperties": false,
    "properties": {
      "note": {
        "type": "string"
      },
      "reason": {
        "$ref": "#/components/schemas/FormReportReason"
      }
    },
    "required": [
      "reason"
    ],
    "type": "object"
  },
  "FormReportReason": {
    "enum": [
      "spam",
      "phishing",
      "offensive",
      "other"
    ],
    "type": "string"
  },
  "FormResponseAccepted": {
    "additionalProperties": false,
    "properties": {
      "number": {
        "type": "number"
      }
    },
    "required": [
      "number"
    ],
    "type": "object"
  },
  "FormResponseBody": {
    "additionalProperties": false,
    "properties": {
      "answers": {
        "additionalProperties": {},
        "type": "object"
      },
      "other": {
        "additionalProperties": {},
        "type": "object"
      },
      "website": {
        "type": "string"
      }
    },
    "required": [
      "answers"
    ],
    "type": "object"
  },
  "FormSection": {
    "additionalProperties": false,
    "properties": {
      "description": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "questions": {
        "items": {
          "$ref": "#/components/schemas/FormQuestion"
        },
        "type": "array"
      },
      "showIf": {
        "$ref": "#/components/schemas/SectionRule"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "title",
      "questions"
    ],
    "type": "object"
  },
  "FormSheetDestination": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/FormPlanSheet"
      },
      {
        "$ref": "#/components/schemas/FormSpreadsheetSheet"
      }
    ]
  },
  "FormSpreadsheetSheet": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "not": {}
      }
    },
    "required": [
      "documentId",
      "sheetId"
    ],
    "type": "object"
  },
  "FormatPatch": {
    "additionalProperties": false,
    "properties": {
      "b": {},
      "bb": {},
      "bg": {},
      "bl": {},
      "br": {},
      "bt": {},
      "cur": {},
      "dp": {},
      "fc": {},
      "ff": {},
      "fs": {},
      "ha": {},
      "i": {},
      "ln": {},
      "nc": {},
      "nf": {},
      "ro": {},
      "st": {},
      "u": {},
      "va": {},
      "wr": {}
    },
    "type": "object"
  },
  "FormatRule": {
    "additionalProperties": false,
    "properties": {
      "a": {
        "type": "string"
      },
      "also": {
        "items": {
          "$ref": "#/components/schemas/IdRange"
        },
        "type": "array"
      },
      "b": {
        "type": "string"
      },
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "fx": {
        "$ref": "#/components/schemas/StoredFormula"
      },
      "id": {
        "type": "string"
      },
      "is": {
        "enum": [
          "when",
          "scale"
        ],
        "type": "string"
      },
      "max": {
        "$ref": "#/components/schemas/ScalePoint"
      },
      "mid": {
        "$ref": "#/components/schemas/ScalePoint"
      },
      "min": {
        "$ref": "#/components/schemas/ScalePoint"
      },
      "op": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ConditionOp"
          },
          {
            "const": "formula",
            "type": "string"
          }
        ]
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "style": {
        "$ref": "#/components/schemas/FormatStyle"
      }
    },
    "required": [
      "c1",
      "c2",
      "id",
      "is",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "FormatStyle": {
    "additionalProperties": false,
    "properties": {
      "b": {
        "const": true,
        "type": "boolean"
      },
      "bg": {
        "type": "string"
      },
      "fc": {
        "type": "string"
      },
      "i": {
        "const": true,
        "type": "boolean"
      },
      "st": {
        "const": true,
        "type": "boolean"
      },
      "u": {
        "const": true,
        "type": "boolean"
      }
    },
    "type": "object"
  },
  "FreehandElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "borderRadius": {
        "$ref": "#/components/schemas/BorderRadius"
      },
      "closed": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "packedPoints": {
        "description": "The stroke's points, normalised into its box, and a pen's pressure at each when it reported one, packed into one block: base64 of a version byte, a flags byte and a little-endian record per point (x u16, y u16, optional pressure u8). See docs/specs/006-document/stroke-points.md.",
        "format": "byte",
        "type": "string"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "pen": {
        "const": "highlighter",
        "type": "string"
      },
      "penColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "penWidth": {
        "type": "number"
      },
      "rotation": {
        "type": "number"
      },
      "straightEdges": {
        "type": "boolean"
      },
      "streamline": {
        "type": "number"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "themeLockFill": {
        "type": "boolean"
      },
      "type": {
        "const": "freehand",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height",
      "packedPoints",
      "closed"
    ],
    "type": "object"
  },
  "FreehandRunJson": {
    "additionalProperties": false,
    "properties": {
      "closed": {
        "type": "number"
      },
      "refs": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "run": {
        "const": "freehand",
        "type": "string"
      }
    },
    "required": [
      "run",
      "refs",
      "closed"
    ],
    "type": "object"
  },
  "GraphView": {
    "additionalProperties": false,
    "properties": {
      "arrows": {
        "items": {
          "$ref": "#/components/schemas/ViewEdgeJson"
        },
        "type": "array"
      },
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "nodes": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "id": {
              "type": "string"
            },
            "kind": {
              "type": "string"
            },
            "label": {
              "type": [
                "string",
                "null"
              ]
            },
            "ref": {
              "type": "string"
            }
          },
          "required": [
            "ref",
            "id",
            "kind",
            "label"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "header",
      "nodes",
      "arrows",
      "elision"
    ],
    "type": "object"
  },
  "GroupAggregate": {
    "description": "A group's aggregation of one column (data-tools.md \"Group by view\", D501), Google's list.",
    "enum": [
      "avg",
      "count",
      "empty",
      "filled",
      "max",
      "min",
      "pctEmpty",
      "pctFilled",
      "pctUnique",
      "sum",
      "unique"
    ],
    "type": "string"
  },
  "GroupMark": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "string"
      },
      "depth": {
        "type": "number"
      }
    },
    "required": [
      "at",
      "depth"
    ],
    "type": "object"
  },
  "HeroCaption": {
    "additionalProperties": false,
    "properties": {
      "subtitle": {
        "type": "string"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "title",
      "subtitle"
    ],
    "type": "object"
  },
  "HomeAction": {
    "additionalProperties": false,
    "description": "One thing somebody did.",
    "properties": {
      "detail": {
        "description": "The comment's words, the action's name, or the team's name; null for an edit.",
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "description": "The event's id.",
        "type": "string"
      },
      "occurredAt": {
        "type": "number"
      },
      "personId": {
        "type": "string"
      },
      "verb": {
        "$ref": "#/components/schemas/HomeVerb"
      }
    },
    "required": [
      "id",
      "verb",
      "personId",
      "occurredAt",
      "detail"
    ],
    "type": "object"
  },
  "HomeGroup": {
    "additionalProperties": false,
    "description": "One document's actions on one of the reader's days.",
    "properties": {
      "actions": {
        "description": "Every action, newest first.",
        "items": {
          "$ref": "#/components/schemas/HomeAction"
        },
        "type": "array"
      },
      "day": {
        "description": "YYYY-MM-DD in the reader's time zone.",
        "type": "string"
      },
      "documentId": {
        "type": "string"
      },
      "empty": {
        "description": "Nothing drawn: ask for no thumbnail.",
        "type": "boolean"
      },
      "folderId": {
        "description": "Null for `shared`, and for a document at its space's root.",
        "type": [
          "string",
          "null"
        ]
      },
      "folderName": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "description": "`<documentId>:<day>`.",
        "type": "string"
      },
      "latestAt": {
        "type": "number"
      },
      "name": {
        "description": "The document's current name.",
        "type": "string"
      },
      "ownerName": {
        "type": [
          "string",
          "null"
        ]
      },
      "people": {
        "description": "Distinct people, newest action first.",
        "items": {
          "$ref": "#/components/schemas/HomePerson"
        },
        "type": "array"
      },
      "savedAt": {
        "description": "The thumbnail's version.",
        "type": "number"
      },
      "shareCode": {
        "description": "The live share code that opens it, or a read-only caller's visit handle; set for `shared` only.",
        "type": [
          "string",
          "null"
        ]
      },
      "spreadsheet": {
        "const": true,
        "description": "A spreadsheet, as its room last summarised it: its thumbnail's placeholder is a grid (docs/specs/029-sheets/spreadsheet.md \"In the Explorer\"). Absent for any other document.",
        "type": "boolean"
      },
      "summary": {
        "description": "More than one person acted: one entry with a summary sentence.",
        "type": "boolean"
      },
      "tabId": {
        "description": "The one tab a tab-scoped share opens; null = every tab.",
        "type": [
          "string",
          "null"
        ]
      },
      "teamId": {
        "description": "Null for `shared`: the owner's filing is theirs.",
        "type": [
          "string",
          "null"
        ]
      },
      "teamName": {
        "type": [
          "string",
          "null"
        ]
      },
      "total": {
        "type": "number"
      },
      "verbs": {
        "description": "Distinct verbs with their counts, in `HOME_VERBS` order.",
        "items": {
          "$ref": "#/components/schemas/HomeVerbCount"
        },
        "type": "array"
      },
      "via": {
        "description": "How the person reaches it: their own, a joined team's, or shared with them by a link.",
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      }
    },
    "required": [
      "actions",
      "day",
      "documentId",
      "empty",
      "folderId",
      "folderName",
      "id",
      "latestAt",
      "name",
      "ownerName",
      "people",
      "savedAt",
      "shareCode",
      "summary",
      "tabId",
      "teamId",
      "teamName",
      "total",
      "verbs",
      "via"
    ],
    "type": "object"
  },
  "HomeJumpBackInItem": {
    "additionalProperties": false,
    "description": "One document of Jump back in, with the two measures Within reach places it by.",
    "properties": {
      "documentId": {
        "type": "string"
      },
      "empty": {
        "description": "Nothing drawn: ask for no thumbnail.",
        "type": "boolean"
      },
      "folderId": {
        "description": "Null for `shared`, and for a document at its space's root.",
        "type": [
          "string",
          "null"
        ]
      },
      "folderName": {
        "type": [
          "string",
          "null"
        ]
      },
      "lastUsedAt": {
        "description": "The later of the person's last open and last real edit: recent.",
        "type": "number"
      },
      "name": {
        "description": "The document's current name.",
        "type": "string"
      },
      "ownerName": {
        "type": [
          "string",
          "null"
        ]
      },
      "savedAt": {
        "description": "The thumbnail's version.",
        "type": "number"
      },
      "shareCode": {
        "description": "The live share code that opens it, or a read-only caller's visit handle; set for `shared` only.",
        "type": [
          "string",
          "null"
        ]
      },
      "spreadsheet": {
        "const": true,
        "description": "A spreadsheet, as its room last summarised it: its thumbnail's placeholder is a grid (docs/specs/029-sheets/spreadsheet.md \"In the Explorer\"). Absent for any other document.",
        "type": "boolean"
      },
      "tabId": {
        "description": "The one tab a tab-scoped share opens; null = every tab.",
        "type": [
          "string",
          "null"
        ]
      },
      "teamId": {
        "description": "Null for `shared`: the owner's filing is theirs.",
        "type": [
          "string",
          "null"
        ]
      },
      "teamName": {
        "type": [
          "string",
          "null"
        ]
      },
      "useDays": {
        "description": "UTC days in the use window on which the person opened or edited it: most used.",
        "type": "number"
      },
      "via": {
        "description": "How the person reaches it: their own, a joined team's, or shared with them by a link.",
        "enum": [
          "own",
          "team",
          "shared"
        ],
        "type": "string"
      }
    },
    "required": [
      "documentId",
      "empty",
      "folderId",
      "folderName",
      "lastUsedAt",
      "name",
      "ownerName",
      "savedAt",
      "shareCode",
      "tabId",
      "teamId",
      "teamName",
      "useDays",
      "via"
    ],
    "type": "object"
  },
  "HomePerson": {
    "additionalProperties": false,
    "description": "Somebody who acted.",
    "properties": {
      "color": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "pictureUrl": {
        "type": [
          "string",
          "null"
        ]
      },
      "you": {
        "description": "The reader, under any identity they have had: named **You**.",
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "you",
      "name",
      "color",
      "pictureUrl"
    ],
    "type": "object"
  },
  "HomeResponse": {
    "additionalProperties": false,
    "description": "`GET /api/home`.",
    "properties": {
      "jumpBackIn": {
        "description": "The server's Within reach set: the most used, then the recent; at most twice the per-row N.",
        "items": {
          "$ref": "#/components/schemas/HomeJumpBackInItem"
        },
        "type": "array"
      },
      "lastSeenAt": {
        "description": "The Timeline feed's unread mark as it stood before this read (the read moves it, once per visit); null when the person had never looked. Recent activity after it is new to them.",
        "type": [
          "number",
          "null"
        ]
      },
      "recentActivity": {
        "items": {
          "$ref": "#/components/schemas/HomeGroup"
        },
        "type": "array"
      }
    },
    "required": [
      "jumpBackIn",
      "recentActivity",
      "lastSeenAt"
    ],
    "type": "object"
  },
  "HomeVerb": {
    "enum": [
      "commented",
      "replied",
      "resolved",
      "edited",
      "assigned_you",
      "assigned",
      "completed",
      "shared"
    ],
    "type": "string"
  },
  "HomeVerbCount": {
    "additionalProperties": false,
    "properties": {
      "count": {
        "type": "number"
      },
      "verb": {
        "$ref": "#/components/schemas/HomeVerb"
      }
    },
    "required": [
      "verb",
      "count"
    ],
    "type": "object"
  },
  "HuedPenColourName": {
    "description": "The eight hued stock colours, each tuned per board.",
    "enum": [
      "blue",
      "red",
      "orange",
      "yellow",
      "green",
      "teal",
      "violet",
      "pink"
    ],
    "type": "string"
  },
  "IconAnimation": {
    "enum": [
      "spin",
      "beat",
      "pulse",
      "glow",
      "ping",
      "breathe",
      "shimmer",
      "bounce",
      "wiggle",
      "flash",
      "tada",
      "flip",
      "jump",
      "swing",
      "float"
    ],
    "type": "string"
  },
  "IconPosition": {
    "enum": [
      "left",
      "right",
      "above",
      "below"
    ],
    "type": "string"
  },
  "IconSearchResponse": {
    "additionalProperties": false,
    "properties": {
      "icons": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "id": {
              "type": "string"
            },
            "label": {
              "type": "string"
            },
            "set": {
              "enum": [
                "line",
                "technology"
              ],
              "type": "string"
            }
          },
          "required": [
            "id",
            "label",
            "set"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "more": {
        "type": "number"
      }
    },
    "required": [
      "icons",
      "more"
    ],
    "type": "object"
  },
  "IconSize": {
    "enum": [
      "sm",
      "md",
      "lg",
      "xl"
    ],
    "type": "string"
  },
  "IconWeight": {
    "enum": [
      "thin",
      "regular",
      "bold"
    ],
    "type": "string"
  },
  "IdRange": {
    "additionalProperties": false,
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      }
    },
    "required": [
      "r1",
      "c1",
      "r2",
      "c2"
    ],
    "type": "object"
  },
  "ImageCredit": {
    "additionalProperties": false,
    "properties": {
      "licenseUrl": {
        "type": "string"
      },
      "sourceUrl": {
        "type": "string"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "text",
      "sourceUrl"
    ],
    "type": "object"
  },
  "ImageElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "alt": {
        "type": "string"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "borderRadius": {
        "$ref": "#/components/schemas/BorderRadius"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "credit": {
        "$ref": "#/components/schemas/ImageCredit"
      },
      "fillColor": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "heroCaption": {
        "$ref": "#/components/schemas/HeroCaption"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "imageId": {
        "type": [
          "string",
          "null"
        ]
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "naturalHeight": {
        "type": "number"
      },
      "naturalWidth": {
        "type": "number"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "objectFit": {
        "enum": [
          "cover",
          "contain"
        ],
        "type": "string"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "rotation": {
        "type": "number"
      },
      "shadow": {
        "$ref": "#/components/schemas/ElementShadow"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "image",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height",
      "imageId"
    ],
    "type": "object"
  },
  "ImageSummary": {
    "additionalProperties": false,
    "properties": {
      "byteSize": {
        "type": "number"
      },
      "contentType": {
        "type": "string"
      },
      "createdAt": {
        "type": "number"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "originalName": {
        "type": "string"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "contentType",
      "byteSize",
      "width",
      "height",
      "createdAt"
    ],
    "type": "object"
  },
  "Item": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "createdBy": {
        "$ref": "#/components/schemas/ItemPerson"
      },
      "fields": {
        "$ref": "#/components/schemas/ItemFields"
      },
      "id": {
        "type": "string"
      },
      "key": {
        "type": "number"
      },
      "rank": {
        "type": "string"
      },
      "rev": {
        "type": "number"
      },
      "type": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      },
      "updatedBy": {
        "$ref": "#/components/schemas/ItemPerson"
      }
    },
    "required": [
      "id",
      "type",
      "key",
      "rank",
      "fields",
      "rev",
      "createdAt",
      "updatedAt",
      "createdBy",
      "updatedBy"
    ],
    "type": "object"
  },
  "ItemCreate": {
    "additionalProperties": false,
    "properties": {
      "comments": {
        "$ref": "#/components/schemas/ItemFieldValue"
      },
      "fields": {
        "$ref": "#/components/schemas/ItemFields"
      },
      "id": {
        "type": "string"
      },
      "key": {
        "type": "number"
      },
      "place": {
        "$ref": "#/components/schemas/ItemPlace"
      },
      "type": {
        "type": "string"
      },
      "votes": {
        "additionalProperties": {
          "type": "number"
        },
        "type": "object"
      }
    },
    "required": [
      "type",
      "fields"
    ],
    "type": "object"
  },
  "ItemFieldValue": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "number"
      },
      {
        "type": "boolean"
      },
      {
        "type": "null"
      },
      {
        "items": {
          "$ref": "#/components/schemas/ItemFieldValue"
        },
        "type": "array"
      },
      {
        "additionalProperties": {
          "$ref": "#/components/schemas/ItemFieldValue"
        },
        "type": "object"
      }
    ]
  },
  "ItemFields": {
    "additionalProperties": {
      "$ref": "#/components/schemas/ItemFieldValue"
    },
    "type": "object"
  },
  "ItemMoveRequest": {
    "additionalProperties": false,
    "properties": {
      "after": {
        "type": [
          "string",
          "null"
        ]
      },
      "before": {
        "type": [
          "string",
          "null"
        ]
      },
      "clear": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "set": {
        "$ref": "#/components/schemas/ItemFields"
      },
      "status": {
        "type": "string"
      },
      "type": {
        "type": "string"
      },
      "undo": {
        "const": true,
        "description": "Marks an undo or redo of an earlier change: lets it restore a status the card's type leaves out.",
        "type": "boolean"
      }
    },
    "type": "object"
  },
  "ItemPatchRequest": {
    "additionalProperties": false,
    "properties": {
      "clear": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "set": {
        "$ref": "#/components/schemas/ItemFields"
      },
      "type": {
        "type": "string"
      },
      "undo": {
        "const": true,
        "description": "Marks an undo or redo of an earlier change: lets it restore a status the card's type leaves out.",
        "type": "boolean"
      }
    },
    "type": "object"
  },
  "ItemPerson": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "name",
      "color"
    ],
    "type": "object"
  },
  "ItemPlace": {
    "additionalProperties": false,
    "properties": {
      "after": {
        "type": [
          "string",
          "null"
        ]
      },
      "before": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "ItemResponse": {
    "additionalProperties": false,
    "properties": {
      "item": {
        "$ref": "#/components/schemas/Item"
      },
      "rev": {
        "type": "number"
      }
    },
    "required": [
      "item",
      "rev"
    ],
    "type": "object"
  },
  "ItemTypeCatalogue": {
    "additionalProperties": false,
    "properties": {
      "types": {
        "items": {
          "$ref": "#/components/schemas/ItemTypeDef"
        },
        "type": "array"
      },
      "version": {
        "type": "number"
      }
    },
    "required": [
      "version",
      "types"
    ],
    "type": "object"
  },
  "ItemTypeDef": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "custom": {
        "items": {
          "$ref": "#/components/schemas/CustomFieldDef"
        },
        "type": "array"
      },
      "defaultStatus": {
        "type": "string"
      },
      "detailsLabel": {
        "type": "string"
      },
      "display": {
        "additionalProperties": false,
        "properties": {
          "compact": {
            "additionalProperties": false,
            "properties": {
              "body": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "foot": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "footEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "head": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "headEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "lead": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "row": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "trail": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              }
            },
            "type": "object"
          },
          "detailed": {
            "additionalProperties": false,
            "properties": {
              "body": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "foot": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "footEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "head": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "headEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "lead": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "row": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "trail": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              }
            },
            "type": "object"
          },
          "minimal": {
            "additionalProperties": false,
            "properties": {
              "body": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "foot": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "footEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "head": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "headEnd": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "lead": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "row": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              },
              "trail": {
                "items": {
                  "$ref": "#/components/schemas/CardField"
                },
                "type": "array"
              }
            },
            "type": "object"
          }
        },
        "type": "object"
      },
      "excludedStatuses": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "fields": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "glyph": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/PlanGlyphId"
          },
          {
            "const": "item",
            "type": "string"
          }
        ]
      },
      "id": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "newTitle": {
        "type": "string"
      },
      "tabs": {
        "items": {
          "$ref": "#/components/schemas/ItemTypeTab"
        },
        "type": "array"
      }
    },
    "required": [
      "id",
      "label",
      "newTitle",
      "glyph",
      "color",
      "fields"
    ],
    "type": "object"
  },
  "ItemTypeTab": {
    "additionalProperties": false,
    "properties": {
      "fields": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "label": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "label",
      "fields"
    ],
    "type": "object"
  },
  "ItemTypesRequest": {
    "additionalProperties": false,
    "properties": {
      "expectedRev": {
        "type": "number"
      },
      "itemTypes": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ItemTypeCatalogue"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "itemTypes"
    ],
    "type": "object"
  },
  "ItemTypesResponse": {
    "additionalProperties": false,
    "properties": {
      "itemTypes": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ItemTypeCatalogue"
          },
          {
            "type": "null"
          }
        ]
      },
      "itemTypesRev": {
        "type": "number"
      }
    },
    "required": [
      "itemTypes",
      "itemTypesRev"
    ],
    "type": "object"
  },
  "ItemsBulkRequest": {
    "additionalProperties": false,
    "properties": {
      "items": {
        "items": {
          "$ref": "#/components/schemas/ItemCreate"
        },
        "type": "array"
      }
    },
    "required": [
      "items"
    ],
    "type": "object"
  },
  "ItemsPatchRequest": {
    "additionalProperties": false,
    "properties": {
      "items": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "clear": {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            "id": {
              "type": "string"
            },
            "set": {
              "$ref": "#/components/schemas/ItemFields"
            },
            "type": {
              "type": "string"
            }
          },
          "required": [
            "id"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "undo": {
        "const": true,
        "description": "Marks an undo or redo of an earlier change: lets it restore a status the card's type leaves out.",
        "type": "boolean"
      }
    },
    "required": [
      "items"
    ],
    "type": "object"
  },
  "ItemsResponse": {
    "additionalProperties": false,
    "properties": {
      "items": {
        "items": {
          "$ref": "#/components/schemas/Item"
        },
        "type": "array"
      },
      "rev": {
        "type": "number"
      }
    },
    "required": [
      "items",
      "rev"
    ],
    "type": "object"
  },
  "ItemsTallyRequest": {
    "additionalProperties": false,
    "properties": {
      "items": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "id": {
              "type": "string"
            },
            "votes": {
              "additionalProperties": {
                "type": "number"
              },
              "type": "object"
            }
          },
          "required": [
            "id",
            "votes"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "items"
    ],
    "type": "object"
  },
  "JsonValue": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "number"
      },
      {
        "type": "boolean"
      },
      {
        "type": "null"
      },
      {
        "items": {
          "$ref": "#/components/schemas/JsonValue"
        },
        "type": "array"
      },
      {
        "additionalProperties": {
          "$ref": "#/components/schemas/JsonValue"
        },
        "type": "object"
      }
    ]
  },
  "KeptItem<StoredAt>": {
    "additionalProperties": false,
    "description": "One kept element (or attribute, `name=\"value\"`) as the file wrote it, with the outer bindings it needs.",
    "properties": {
      "at": {
        "$ref": "#/components/schemas/StoredAt"
      },
      "ns": {
        "$ref": "#/components/schemas/XmlBindings"
      },
      "place": {
        "$ref": "#/components/schemas/KeptPlace"
      },
      "xml": {
        "type": "string"
      }
    },
    "required": [
      "place",
      "xml",
      "ns",
      "at"
    ],
    "type": "object"
  },
  "KeptKind": {
    "description": "What a person is told a kept item is (files-and-print.md \"Converting\"); `support` items are never counted.",
    "enum": [
      "drawings",
      "notes",
      "named-ranges",
      "validation",
      "format-rules",
      "filters",
      "merges",
      "pivot-tables",
      "tables",
      "links",
      "print-settings",
      "protection",
      "column-widths",
      "view-settings",
      "other"
    ],
    "type": "string"
  },
  "KeptPartDto": {
    "additionalProperties": false,
    "properties": {
      "data": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "rels": {
        "items": {
          "$ref": "#/components/schemas/KeptRelationshipLinkDto"
        },
        "type": "array"
      },
      "type": {
        "type": "string"
      }
    },
    "required": [
      "name",
      "type",
      "data",
      "rels"
    ],
    "type": "object"
  },
  "KeptPlace": {
    "enum": [
      "scripts",
      "styles",
      "common-styles",
      "settings",
      "spreadsheet-before",
      "spreadsheet-after",
      "table-before",
      "table-after",
      "table-attribute",
      "cell",
      "cell-after",
      "cell-text",
      "cell-attribute",
      "workbook",
      "workbook-attribute",
      "stylesheet",
      "sheet-attribute",
      "worksheet",
      "worksheet-attribute"
    ],
    "type": "string"
  },
  "KeptRelationship<StoredAt>": {
    "additionalProperties": false,
    "description": "An XLSX relationship kept on the package's, the workbook's or a sheet's part (`at` names the sheet), with its id; an internal target is the part's name from the package's root, `/`-led.",
    "properties": {
      "at": {
        "$ref": "#/components/schemas/StoredAt"
      },
      "external": {
        "type": "boolean"
      },
      "from": {
        "enum": [
          "package",
          "workbook",
          "sheet"
        ],
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "target": {
        "type": "string"
      },
      "type": {
        "type": "string"
      }
    },
    "required": [
      "at",
      "from",
      "id",
      "target",
      "type"
    ],
    "type": "object"
  },
  "KeptRelationshipLinkDto": {
    "additionalProperties": false,
    "properties": {
      "external": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "target": {
        "type": "string"
      },
      "type": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "type",
      "target"
    ],
    "type": "object"
  },
  "KeptStandard": {
    "description": "The standard kept content belongs to: written back only to a file of it (D109).",
    "enum": [
      "odf",
      "ooxml"
    ],
    "type": "string"
  },
  "KeyRow": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "enum": [
          "line",
          "tag"
        ],
        "type": "string"
      },
      "style": {
        "type": "string"
      },
      "tag": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "kind"
    ],
    "type": "object"
  },
  "KnownTimelineEventType": {
    "enum": [
      "document_created",
      "document_renamed",
      "document_duplicated",
      "document_moved",
      "document_edited",
      "document_offline",
      "document_synced",
      "document_opened_by_visitor",
      "document_copied_by_visitor",
      "folder_created",
      "folder_deleted",
      "comment_added",
      "comment_resolved",
      "action_assigned",
      "action_completed",
      "share_link_created",
      "share_link_expiring",
      "shared_tab_parted",
      "team_created",
      "team_invite_received",
      "team_invite_accepted",
      "team_invite_declined",
      "team_member_joined",
      "team_member_left",
      "team_member_removed",
      "team_role_changed",
      "team_document_added",
      "team_document_removed",
      "team_renamed",
      "team_deleted",
      "team_invite_link_enabled",
      "team_invite_link_disabled",
      "token_created",
      "token_revoked",
      "token_expiring",
      "theme_saved",
      "theme_deleted",
      "image_uploaded"
    ],
    "type": "string"
  },
  "Layer": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "locked": {
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "opacity": {
        "type": "number"
      },
      "visible": {
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "name"
    ],
    "type": "object"
  },
  "LayoutChange": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "after": {
            "type": [
              "string",
              "null"
            ]
          },
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "enum": [
              "insertRows",
              "insertCols"
            ],
            "type": "string"
          }
        },
        "required": [
          "k",
          "after",
          "ids"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "enum": [
              "deleteRows",
              "deleteCols"
            ],
            "type": "string"
          }
        },
        "required": [
          "k",
          "ids"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "after": {
            "type": [
              "string",
              "null"
            ]
          },
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "enum": [
              "moveRows",
              "moveCols"
            ],
            "type": "string"
          }
        },
        "required": [
          "k",
          "ids",
          "after"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "enum": [
              "orderRows",
              "orderCols"
            ],
            "type": "string"
          }
        },
        "required": [
          "k",
          "ids"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "axis": {
            "$ref": "#/components/schemas/Axis"
          },
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "const": "size",
            "type": "string"
          },
          "px": {
            "type": [
              "number",
              "null"
            ]
          }
        },
        "required": [
          "k",
          "axis",
          "ids",
          "px"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "axis": {
            "$ref": "#/components/schemas/Axis"
          },
          "hidden": {
            "type": "boolean"
          },
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "const": "hide",
            "type": "string"
          }
        },
        "required": [
          "k",
          "axis",
          "ids",
          "hidden"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "axis": {
            "$ref": "#/components/schemas/Axis"
          },
          "depths": {
            "additionalProperties": {
              "type": "number"
            },
            "type": "object"
          },
          "k": {
            "const": "depth",
            "type": "string"
          }
        },
        "required": [
          "k",
          "axis",
          "depths"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "at": {
            "type": "string"
          },
          "axis": {
            "$ref": "#/components/schemas/Axis"
          },
          "collapsed": {
            "type": "boolean"
          },
          "depth": {
            "type": "number"
          },
          "k": {
            "const": "collapse",
            "type": "string"
          }
        },
        "required": [
          "k",
          "axis",
          "at",
          "depth",
          "collapsed"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "after": {
            "type": "boolean"
          },
          "axis": {
            "$ref": "#/components/schemas/Axis"
          },
          "k": {
            "const": "controls",
            "type": "string"
          }
        },
        "required": [
          "k",
          "axis",
          "after"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "cols": {
            "type": "number"
          },
          "k": {
            "const": "freeze",
            "type": "string"
          },
          "rows": {
            "type": "number"
          }
        },
        "required": [
          "k"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "merge",
            "type": "string"
          },
          "range": {
            "$ref": "#/components/schemas/IdRange"
          }
        },
        "required": [
          "k",
          "range"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "unmerge",
            "type": "string"
          },
          "range": {
            "$ref": "#/components/schemas/IdRange"
          }
        },
        "required": [
          "k",
          "range"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "merges",
            "type": "string"
          },
          "merges": {
            "items": {
              "$ref": "#/components/schemas/IdRange"
            },
            "type": "array"
          }
        },
        "required": [
          "k",
          "merges"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "filter": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/SheetFilter"
              },
              {
                "type": "null"
              }
            ]
          },
          "k": {
            "const": "filter",
            "type": "string"
          }
        },
        "required": [
          "k",
          "filter"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "type": "string"
          },
          "cond": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/FilterCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "k": {
            "const": "filterCond",
            "type": "string"
          }
        },
        "required": [
          "k",
          "col",
          "cond"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "type": "string"
          },
          "cond": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/FilterCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "id": {
            "type": "string"
          },
          "k": {
            "const": "tfilterCond",
            "type": "string"
          }
        },
        "required": [
          "k",
          "id",
          "col",
          "cond"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "k": {
            "const": "fview",
            "type": "string"
          },
          "view": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/SheetFilterView"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "view"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "colWidth": {
            "type": [
              "number",
              "null"
            ]
          },
          "hidden": {
            "type": "boolean"
          },
          "k": {
            "const": "options",
            "type": "string"
          },
          "rowHeight": {
            "type": [
              "number",
              "null"
            ]
          },
          "setupPending": {
            "type": "boolean"
          },
          "showGrid": {
            "type": "boolean"
          },
          "showHeaders": {
            "type": "boolean"
          },
          "tabColour": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "k"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "name",
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "range": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/IdRange"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "name",
          "range"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "k": {
            "const": "vrule",
            "type": "string"
          },
          "rule": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/ValidationRule"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "rule"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "k": {
            "const": "protection",
            "type": "string"
          },
          "protection": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/Protection"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "protection"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "k": {
            "const": "table",
            "type": "string"
          },
          "table": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/SheetTable"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "table"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "band": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/Banding"
              },
              {
                "type": "null"
              }
            ]
          },
          "id": {
            "type": "string"
          },
          "k": {
            "const": "band",
            "type": "string"
          }
        },
        "required": [
          "k",
          "id",
          "band"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "at": {
            "type": "number"
          },
          "id": {
            "type": "string"
          },
          "k": {
            "const": "frule",
            "type": "string"
          },
          "rule": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/FormatRule"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "rule"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "ids": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "k": {
            "const": "fruleOrder",
            "type": "string"
          }
        },
        "required": [
          "k",
          "ids"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "k": {
            "const": "object",
            "type": "string"
          },
          "object": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/SheetObject"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "id",
          "object"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "print",
            "type": "string"
          },
          "print": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/PrintSettings"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "k",
          "print"
        ],
        "type": "object"
      }
    ]
  },
  "LayoutView": {
    "additionalProperties": false,
    "properties": {
      "arrows": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "from": {
              "type": "string"
            },
            "ref": {
              "type": "string"
            },
            "style": {
              "type": "string"
            },
            "to": {
              "type": "string"
            }
          },
          "required": [
            "ref",
            "from",
            "to",
            "style"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "boxes": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "h": {
              "type": "number"
            },
            "r": {
              "type": "number"
            },
            "ref": {
              "type": "string"
            },
            "w": {
              "type": "number"
            },
            "x": {
              "type": "number"
            },
            "y": {
              "type": "number"
            }
          },
          "required": [
            "ref",
            "x",
            "y",
            "w",
            "h",
            "r"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "origin": {
        "additionalProperties": false,
        "properties": {
          "x": {
            "type": "number"
          },
          "y": {
            "type": "number"
          }
        },
        "required": [
          "x",
          "y"
        ],
        "type": "object"
      },
      "rows": {
        "anyOf": [
          {
            "items": {
              "additionalProperties": false,
              "properties": {
                "container": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "rows": {
                  "items": {
                    "items": {
                      "type": "string"
                    },
                    "type": "array"
                  },
                  "type": "array"
                }
              },
              "required": [
                "container",
                "rows"
              ],
              "type": "object"
            },
            "type": "array"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "header",
      "origin",
      "boxes",
      "arrows",
      "rows",
      "elision"
    ],
    "type": "object"
  },
  "LegendItem": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "label": {
        "type": "string"
      }
    },
    "required": [
      "label"
    ],
    "type": "object"
  },
  "LineSeries": {
    "additionalProperties": false,
    "properties": {
      "axis": {
        "const": "right",
        "type": "string"
      },
      "color": {
        "type": "string"
      },
      "line": {
        "const": true,
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "type": {
        "enum": [
          "column",
          "line",
          "area",
          "stepped-area"
        ],
        "type": "string"
      },
      "values": {
        "items": {
          "type": [
            "number",
            "null"
          ]
        },
        "type": "array"
      }
    },
    "required": [
      "name",
      "values"
    ],
    "type": "object"
  },
  "LinkCardElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "headerFill": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "meta": {
        "$ref": "#/components/schemas/LinkCardMeta"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "rotation": {
        "type": "number"
      },
      "shadow": {
        "$ref": "#/components/schemas/ElementShadow"
      },
      "strokeColor": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "link-card",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "LinkCardMeta": {
    "additionalProperties": false,
    "properties": {
      "favicon": {
        "type": "string"
      },
      "image": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "url": {
        "type": "string"
      }
    },
    "required": [
      "url"
    ],
    "type": "object"
  },
  "LinkedRecordKind": {
    "const": "actions",
    "type": "string"
  },
  "LintCode": {
    "enum": [
      "box-overlap",
      "arrow-dangling",
      "arrow-behind-box",
      "edge-crossings",
      "label-collision",
      "label-overflow",
      "node-isolated",
      "group-escape",
      "group-split-edges",
      "duplicate-label",
      "flow-backwards",
      "aspect-extreme",
      "colour-on-themed",
      "text-overflow"
    ],
    "type": "string"
  },
  "LintFinding": {
    "additionalProperties": false,
    "properties": {
      "code": {
        "$ref": "#/components/schemas/LintCode"
      },
      "fix": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "refs": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "severity": {
        "$ref": "#/components/schemas/LintSeverity"
      }
    },
    "required": [
      "code",
      "severity",
      "refs",
      "message",
      "fix"
    ],
    "type": "object"
  },
  "LintMeasures": {
    "additionalProperties": false,
    "properties": {
      "arrows": {
        "type": "number"
      },
      "behind": {
        "type": "number"
      },
      "boxes": {
        "type": "number"
      },
      "crossings": {
        "type": [
          "number",
          "null"
        ]
      },
      "extent": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "height": {
                "type": "number"
              },
              "width": {
                "type": "number"
              }
            },
            "required": [
              "width",
              "height"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      },
      "overlaps": {
        "type": "number"
      }
    },
    "required": [
      "crossings",
      "behind",
      "overlaps",
      "extent",
      "arrows",
      "boxes"
    ],
    "type": "object"
  },
  "LintReport": {
    "additionalProperties": false,
    "properties": {
      "counts": {
        "additionalProperties": false,
        "properties": {
          "error": {
            "type": "number"
          },
          "info": {
            "type": "number"
          },
          "warning": {
            "type": "number"
          }
        },
        "required": [
          "error",
          "warning",
          "info"
        ],
        "type": "object"
      },
      "findings": {
        "items": {
          "$ref": "#/components/schemas/LintFinding"
        },
        "type": "array"
      },
      "measures": {
        "$ref": "#/components/schemas/LintMeasures"
      },
      "skipped": {
        "additionalProperties": false,
        "properties": {
          "crossings": {
            "type": "boolean"
          },
          "rest": {
            "const": true,
            "type": "boolean"
          }
        },
        "required": [
          "crossings"
        ],
        "type": "object"
      }
    },
    "required": [
      "measures",
      "findings",
      "counts",
      "skipped"
    ],
    "type": "object"
  },
  "LintSeverity": {
    "enum": [
      "error",
      "warning",
      "info"
    ],
    "type": "string"
  },
  "MediaAnimation": {
    "enum": [
      "kenburns",
      "zoom",
      "pan",
      "tilt",
      "develop",
      "focus",
      "wipe",
      "iris",
      "sheen"
    ],
    "type": "string"
  },
  "MindFlow": {
    "enum": [
      "tree",
      "leftward",
      "balanced",
      "downward",
      "upward",
      "bubble",
      "round",
      "any"
    ],
    "type": "string"
  },
  "MindLook": {
    "const": "person",
    "type": "string"
  },
  "MindSpacing": {
    "description": "How far apart a map's nodes sit (docs/specs/009-elements/mind-node.md \"Spacing\").",
    "enum": [
      "tight",
      "compact",
      "comfortable",
      "wide"
    ],
    "type": "string"
  },
  "NamedFunction": {
    "additionalProperties": false,
    "properties": {
      "body": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "hints": {
        "items": {
          "anyOf": [
            {
              "$ref": "#/components/schemas/NamedFunctionHint"
            },
            {
              "type": "null"
            }
          ]
        },
        "type": "array"
      },
      "name": {
        "type": "string"
      },
      "params": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "refs": {
        "items": {
          "$ref": "#/components/schemas/StoredRef"
        },
        "type": "array"
      }
    },
    "required": [
      "name",
      "params",
      "body"
    ],
    "type": "object"
  },
  "NamedFunctionHint": {
    "additionalProperties": false,
    "description": "An argument's description and example, as the function help shows them.",
    "properties": {
      "description": {
        "type": "string"
      },
      "example": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "NoteCrop": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "number"
      },
      "image": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "image"
    ],
    "type": "object"
  },
  "NoteText": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "number"
      },
      "legible": {
        "type": "boolean"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "text",
      "legible"
    ],
    "type": "object"
  },
  "NotebookDocument": {
    "additionalProperties": false,
    "description": "A document made from a notebook, as the listings by origin answer it.",
    "properties": {
      "documentId": {
        "type": "string"
      },
      "folderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "inTrash": {
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "notebookOrigin": {
        "$ref": "#/components/schemas/NotebookOrigin"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "documentId",
      "name",
      "folderId",
      "teamId",
      "inTrash",
      "notebookOrigin"
    ],
    "type": "object"
  },
  "NotebookNote": {
    "additionalProperties": false,
    "description": "A notebook that wrote on a board: the layer its notes landed on, and their fingerprint as the import left them.",
    "properties": {
      "fingerprint": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "modifiedAt": {
        "type": "number"
      },
      "notebookId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "notebookId",
      "modifiedAt",
      "tabId",
      "layerId",
      "fingerprint"
    ],
    "type": "object"
  },
  "NotebookOrigin": {
    "additionalProperties": false,
    "description": "The notebook a document was made from; `syncedAt` is the api's clock when it last wrote this.",
    "properties": {
      "modifiedAt": {
        "type": "number"
      },
      "notebookId": {
        "type": "string"
      },
      "pages": {
        "items": {
          "$ref": "#/components/schemas/NotebookOriginPage"
        },
        "type": "array"
      },
      "syncedAt": {
        "type": "number"
      }
    },
    "required": [
      "notebookId",
      "modifiedAt",
      "syncedAt",
      "pages"
    ],
    "type": "object"
  },
  "NotebookOriginPage": {
    "additionalProperties": false,
    "description": "One page of the notebook: its id, the tab it landed on, the tab revision the import left, and the fingerprint of the tab's elements as it left them. `fingerprint` is null on a page recorded before fingerprints: it is compared by revision alone (remarkable-import.md \"Importing again\").",
    "properties": {
      "fingerprint": {
        "type": [
          "string",
          "null"
        ]
      },
      "pageId": {
        "type": "string"
      },
      "rev": {
        "type": "number"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "pageId",
      "tabId",
      "rev",
      "fingerprint"
    ],
    "type": "object"
  },
  "NoticeCommentChoice": {
    "enum": [
      "all",
      "for-you",
      "none"
    ],
    "type": "string"
  },
  "NoticeEditChoice": {
    "enum": [
      "added-or-removed",
      "none"
    ],
    "type": "string"
  },
  "NoticeLinkDto": {
    "additionalProperties": false,
    "description": "What an email's signed settings link opens: GET, PUT and POST /api/notification-links/<token>.",
    "properties": {
      "documentName": {
        "type": "string"
      },
      "kind": {
        "const": "text-document",
        "type": "string"
      },
      "setting": {
        "$ref": "#/components/schemas/NoticeSettingDto"
      }
    },
    "required": [
      "kind",
      "documentName",
      "setting"
    ],
    "type": "object"
  },
  "NoticeLinkWriteBody": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/NoticeSettingDto"
      },
      {
        "$ref": "#/components/schemas/NotificationRulesDto"
      }
    ],
    "description": "What PUT /api/notification-links/<token> keeps: the choices of the link's kind."
  },
  "NoticeSettingDto": {
    "additionalProperties": false,
    "description": "The setting: GET and PUT /api/documents/<id>/notification-settings.",
    "properties": {
      "comments": {
        "$ref": "#/components/schemas/NoticeCommentChoice"
      },
      "edits": {
        "$ref": "#/components/schemas/NoticeEditChoice"
      }
    },
    "required": [
      "comments",
      "edits"
    ],
    "type": "object"
  },
  "NotificationRuleFrequency": {
    "enum": [
      "never",
      "right-away",
      "daily"
    ],
    "type": "string"
  },
  "NotificationRulesDto": {
    "additionalProperties": false,
    "description": "How often each trigger emails: any change made, a form's response. One frequency per trigger (D564).",
    "properties": {
      "changes": {
        "$ref": "#/components/schemas/NotificationRuleFrequency"
      },
      "form": {
        "$ref": "#/components/schemas/NotificationRuleFrequency"
      }
    },
    "required": [
      "changes",
      "form"
    ],
    "type": "object"
  },
  "NotificationRulesReadDto": {
    "additionalProperties": false,
    "description": "GET and PUT /api/documents/<id>/notification-rules: the rules and the address they email.",
    "properties": {
      "address": {
        "type": [
          "string",
          "null"
        ]
      },
      "rules": {
        "$ref": "#/components/schemas/NotificationRulesDto"
      }
    },
    "required": [
      "rules",
      "address"
    ],
    "type": "object"
  },
  "NumOp": {
    "enum": [
      "between",
      "notBetween",
      "gt",
      "gte",
      "lt",
      "lte",
      "eq",
      "neq"
    ],
    "type": "string"
  },
  "NumberFormatKind": {
    "enum": [
      "auto",
      "number",
      "percent",
      "currency",
      "accounting",
      "financial",
      "scientific",
      "date",
      "time",
      "datetime",
      "duration",
      "text",
      "custom"
    ],
    "type": "string"
  },
  "OfficeComment": {
    "additionalProperties": false,
    "properties": {
      "assignee": {},
      "at": {
        "description": "When it was made (ms); kept through edits.",
        "type": "number"
      },
      "author": {
        "$ref": "#/components/schemas/OfficeCommentAuthor"
      },
      "edited": {
        "description": "When it was last edited (ms).",
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "mentions": {
        "items": {},
        "type": "array"
      },
      "reactions": {
        "additionalProperties": {
          "items": {
            "type": "string"
          },
          "type": "array"
        },
        "description": "Each emoji's reactors by key, sorted; an emoji with none is absent.",
        "type": "object"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "text",
      "at",
      "author"
    ],
    "type": "object"
  },
  "OfficeCommentAuthor": {
    "additionalProperties": false,
    "description": "Who wrote a comment: their adder key on the document, or a file's name for them with no key.",
    "properties": {
      "colour": {
        "type": "string"
      },
      "fromComparison": {
        "const": true,
        "description": "A comparison's attribution, never anyone's own (review.md \"Compare documents\").",
        "type": "boolean"
      },
      "fromFile": {
        "const": true,
        "type": "boolean"
      },
      "initials": {
        "description": "A file's initials for them, where it had them.",
        "type": "string"
      },
      "key": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name",
      "colour"
    ],
    "type": "object"
  },
  "OutlineNode": {
    "additionalProperties": false,
    "properties": {
      "attributes": {
        "items": {
          "$ref": "#/components/schemas/ViewAttributeJson"
        },
        "type": "array"
      },
      "children": {
        "items": {
          "anyOf": [
            {
              "$ref": "#/components/schemas/OutlineNode"
            },
            {
              "$ref": "#/components/schemas/FreehandRunJson"
            }
          ]
        },
        "type": "array"
      },
      "collapsed": {
        "type": "number"
      },
      "edges": {
        "items": {
          "$ref": "#/components/schemas/ViewEdgeJson"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "type": "string"
      },
      "label": {
        "type": [
          "string",
          "null"
        ]
      },
      "ref": {
        "type": "string"
      },
      "summary": {
        "type": [
          "string",
          "null"
        ]
      },
      "unknown": {
        "type": "boolean"
      }
    },
    "required": [
      "ref",
      "id",
      "kind",
      "unknown",
      "label",
      "summary",
      "attributes",
      "edges",
      "children",
      "collapsed"
    ],
    "type": "object"
  },
  "OutlineView": {
    "additionalProperties": false,
    "properties": {
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "nodes": {
        "items": {
          "anyOf": [
            {
              "$ref": "#/components/schemas/OutlineNode"
            },
            {
              "$ref": "#/components/schemas/FreehandRunJson"
            }
          ]
        },
        "type": "array"
      },
      "ownLineArrows": {
        "items": {
          "$ref": "#/components/schemas/ViewEdgeJson"
        },
        "type": "array"
      }
    },
    "required": [
      "header",
      "nodes",
      "ownLineArrows",
      "elision"
    ],
    "type": "object"
  },
  "OverviewTab": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "outOfScope": {
            "const": true,
            "type": "boolean"
          },
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "outOfScope",
          "ref"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "counts": {
            "additionalProperties": false,
            "properties": {
              "arrows": {
                "type": "number"
              },
              "boxes": {
                "type": "number"
              },
              "frames": {
                "type": "number"
              },
              "lanes": {
                "type": "number"
              }
            },
            "required": [
              "boxes",
              "frames",
              "lanes",
              "arrows"
            ],
            "type": "object"
          },
          "drawingOf": {
            "type": "string"
          },
          "elements": {
            "type": "number"
          },
          "finish": {
            "$ref": "#/components/schemas/Finish"
          },
          "hidden": {
            "type": "number"
          },
          "mode": {
            "$ref": "#/components/schemas/EditorMode"
          },
          "outOfScope": {
            "const": false,
            "type": "boolean"
          },
          "rev": {
            "type": [
              "number",
              "null"
            ]
          },
          "tab": {
            "additionalProperties": false,
            "properties": {
              "id": {
                "type": "string"
              },
              "kind": {
                "$ref": "#/components/schemas/TabKind"
              },
              "name": {
                "type": "string"
              },
              "ref": {
                "type": "string"
              }
            },
            "required": [
              "id",
              "ref",
              "name",
              "kind"
            ],
            "type": "object"
          },
          "threads": {
            "additionalProperties": false,
            "properties": {
              "open": {
                "type": "number"
              },
              "total": {
                "type": "number"
              }
            },
            "required": [
              "open",
              "total"
            ],
            "type": "object"
          },
          "unknown": {
            "type": "number"
          },
          "view": {
            "$ref": "#/components/schemas/ViewName"
          }
        },
        "required": [
          "counts",
          "elements",
          "hidden",
          "outOfScope",
          "rev",
          "tab",
          "threads",
          "unknown",
          "view"
        ],
        "type": "object"
      }
    ]
  },
  "OverviewView": {
    "additionalProperties": false,
    "properties": {
      "document": {
        "additionalProperties": false,
        "properties": {
          "drawings": {
            "type": "number"
          },
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "savedAt": {
            "type": "number"
          },
          "tabs": {
            "type": "number"
          }
        },
        "required": [
          "id",
          "name",
          "savedAt",
          "tabs"
        ],
        "type": "object"
      },
      "elision": {
        "$ref": "#/components/schemas/Elision"
      },
      "tabs": {
        "items": {
          "$ref": "#/components/schemas/OverviewTab"
        },
        "type": "array"
      }
    },
    "required": [
      "document",
      "tabs",
      "elision"
    ],
    "type": "object"
  },
  "Padding": {
    "enum": [
      "none",
      "sm",
      "md",
      "lg"
    ],
    "type": "string"
  },
  "Page": {
    "additionalProperties": false,
    "properties": {
      "background": {
        "$ref": "#/components/schemas/PageBackground"
      },
      "device": {
        "$ref": "#/components/schemas/WireframeDeviceId"
      },
      "fit": {
        "$ref": "#/components/schemas/PageSides"
      },
      "flow": {
        "type": "string"
      },
      "frameLook": {
        "$ref": "#/components/schemas/WireframeFrameLook"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/PageKind"
      },
      "locked": {
        "const": true,
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "orientation": {
        "$ref": "#/components/schemas/PageOrientation"
      },
      "rowAt": {
        "$ref": "#/components/schemas/RowAt"
      },
      "size": {
        "$ref": "#/components/schemas/PageSizeId"
      },
      "startedBlank": {
        "const": true,
        "type": "boolean"
      },
      "systemBars": {
        "const": false,
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "orientation"
    ],
    "type": "object"
  },
  "PageBackground": {
    "additionalProperties": false,
    "properties": {
      "fill": {
        "$ref": "#/components/schemas/PageFill"
      },
      "pattern": {
        "$ref": "#/components/schemas/PagePattern"
      }
    },
    "type": "object"
  },
  "PageColourFill": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "color": {
            "type": "string"
          },
          "kind": {
            "const": "solid",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "color"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "angle": {
            "type": "number"
          },
          "from": {
            "type": "string"
          },
          "kind": {
            "const": "gradient",
            "type": "string"
          },
          "motion": {
            "$ref": "#/components/schemas/PageMotion"
          },
          "speed": {
            "type": "number"
          },
          "to": {
            "type": "string"
          }
        },
        "required": [
          "kind",
          "from",
          "to",
          "angle"
        ],
        "type": "object"
      }
    ]
  },
  "PageFill": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/PageColourFill"
      },
      {
        "$ref": "#/components/schemas/PageImageFill"
      }
    ]
  },
  "PageImageFill": {
    "additionalProperties": false,
    "properties": {
      "credit": {
        "$ref": "#/components/schemas/ImageCredit"
      },
      "imageId": {
        "type": "string"
      },
      "kind": {
        "const": "image",
        "type": "string"
      },
      "overlay": {
        "$ref": "#/components/schemas/PageImageOverlay"
      },
      "position": {
        "$ref": "#/components/schemas/PageImagePosition"
      },
      "preview": {
        "type": "string"
      },
      "tone": {
        "type": "string"
      }
    },
    "required": [
      "kind",
      "imageId"
    ],
    "type": "object"
  },
  "PageImageOverlay": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/PageImageOverlayKind"
      },
      "strength": {
        "type": "number"
      }
    },
    "required": [
      "kind",
      "strength"
    ],
    "type": "object"
  },
  "PageImageOverlayKind": {
    "enum": [
      "light",
      "dark",
      "tint",
      "fade"
    ],
    "type": "string"
  },
  "PageImagePosition": {
    "enum": [
      "top",
      "bottom"
    ],
    "type": "string"
  },
  "PageKind": {
    "enum": [
      "infographic",
      "article",
      "slide",
      "logo",
      "wireframe"
    ],
    "type": "string"
  },
  "PageMotion": {
    "enum": [
      "flow",
      "drift",
      "aurora",
      "ripple",
      "ribbons",
      "mesh",
      "starfield",
      "retro-grid",
      "bokeh",
      "waves",
      "spotlight",
      "beams",
      "sunburst",
      "fireflies",
      "snowfall",
      "lava",
      "dot-wave",
      "clouds",
      "warp",
      "orbits",
      "radar",
      "equaliser",
      "confetti",
      "threads"
    ],
    "type": "string"
  },
  "PageOrientation": {
    "enum": [
      "portrait",
      "landscape"
    ],
    "type": "string"
  },
  "PagePattern": {
    "enum": [
      "dots",
      "grid",
      "lines"
    ],
    "type": "string"
  },
  "PageSides": {
    "additionalProperties": false,
    "properties": {
      "height": {
        "type": "number"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "width",
      "height"
    ],
    "type": "object"
  },
  "PageSizeId": {
    "enum": [
      "a4",
      "letter",
      "a3",
      "square",
      "social",
      "wide",
      "slide",
      "slide-classic",
      "logo",
      "device",
      "fit"
    ],
    "type": "string"
  },
  "PagesRetired": {
    "additionalProperties": false,
    "description": "What the Pages migration made of a tab's pages (Tab.pagesRetired).",
    "properties": {
      "articles": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "documentId": {
              "type": "string"
            },
            "title": {
              "type": "string"
            }
          },
          "required": [
            "title",
            "documentId"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "otherPages": {
        "type": "number"
      }
    },
    "required": [
      "articles",
      "otherPages"
    ],
    "type": "object"
  },
  "PairingRequestStatus": {
    "enum": [
      "pending",
      "approved",
      "declined",
      "expired"
    ],
    "type": "string"
  },
  "PaperSize": {
    "enum": [
      "letter",
      "tabloid",
      "legal",
      "statement",
      "executive",
      "folio",
      "a3",
      "a4",
      "a5",
      "b4",
      "b5"
    ],
    "type": "string"
  },
  "ParticipantRecord": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "pictureUrl": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "id",
      "name",
      "color",
      "createdAt",
      "pictureUrl"
    ],
    "type": "object"
  },
  "ParticipantResponse": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "number"
      },
      "participantId": {
        "type": "string"
      },
      "value": {
        "type": "string"
      }
    },
    "required": [
      "participantId",
      "value",
      "at"
    ],
    "type": "object"
  },
  "PathElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "borderRadius": {
        "$ref": "#/components/schemas/BorderRadius"
      },
      "closed": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "fillSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "font": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "nodes": {
        "items": {
          "$ref": "#/components/schemas/PathNode"
        },
        "type": "array"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "penColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "rotation": {
        "type": "number"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "strokeWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "subpaths": {
        "items": {
          "items": {
            "$ref": "#/components/schemas/PathNode"
          },
          "type": "array"
        },
        "type": "array"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "path",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height",
      "nodes",
      "closed"
    ],
    "type": "object"
  },
  "PathHandleMode": {
    "enum": [
      "corner",
      "mirrored",
      "aligned"
    ],
    "type": "string"
  },
  "PathNode": {
    "additionalProperties": false,
    "properties": {
      "handleIn": {
        "$ref": "#/components/schemas/PathPoint"
      },
      "handleOut": {
        "$ref": "#/components/schemas/PathPoint"
      },
      "mode": {
        "$ref": "#/components/schemas/PathHandleMode"
      },
      "nx": {
        "type": "number"
      },
      "ny": {
        "type": "number"
      }
    },
    "required": [
      "mode",
      "nx",
      "ny"
    ],
    "type": "object"
  },
  "PathPoint": {
    "additionalProperties": false,
    "properties": {
      "nx": {
        "type": "number"
      },
      "ny": {
        "type": "number"
      }
    },
    "required": [
      "nx",
      "ny"
    ],
    "type": "object"
  },
  "PdfDocumentFacts": {
    "additionalProperties": false,
    "description": "What the lists show of a PDF document: its pages, and whether its stored file is signed, protected or unreadable.",
    "properties": {
      "pages": {
        "type": "number"
      },
      "protected": {
        "const": true,
        "type": "boolean"
      },
      "signed": {
        "const": true,
        "type": "boolean"
      },
      "unreadable": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "pages"
    ],
    "type": "object"
  },
  "PdfStoredReason": {
    "enum": [
      "budget",
      "flattened",
      "scaled",
      "reduced",
      "protected",
      "unprotected",
      "hidden-removed",
      "redacted",
      "recognised",
      "signed",
      "sync",
      "replaced"
    ],
    "type": "string"
  },
  "PdfStoredRequest": {
    "additionalProperties": false,
    "description": "A replacement of the stored file asked without a socket (live-editing-and-storage.md \"Replacing the stored file\", Without a socket): the `pdf-stored` op's asking, the tab named by the path. `blob` is stored for the document first.",
    "properties": {
      "at": {
        "description": "The fingerprint of the live changes the new file holds.",
        "type": "string"
      },
      "blob": {
        "description": "The new file's key, its SHA-256 in 64 lower-case hex characters.",
        "type": "string"
      },
      "from": {
        "description": "The stored file it replaces, as the tab names it now.",
        "type": "string"
      },
      "pages": {
        "type": "number"
      },
      "reason": {
        "$ref": "#/components/schemas/PdfStoredReason"
      },
      "size": {
        "type": "number"
      }
    },
    "required": [
      "from",
      "blob",
      "size",
      "pages",
      "reason",
      "at"
    ],
    "type": "object"
  },
  "PdfStoredResponse": {
    "additionalProperties": false,
    "description": "The stored file, once the room has made it so.",
    "properties": {
      "stored": {
        "additionalProperties": false,
        "properties": {
          "blob": {
            "type": "string"
          },
          "pages": {
            "type": "number"
          },
          "reason": {
            "$ref": "#/components/schemas/PdfStoredReason"
          },
          "size": {
            "type": "number"
          }
        },
        "required": [
          "blob",
          "size",
          "pages",
          "reason"
        ],
        "type": "object"
      }
    },
    "required": [
      "stored"
    ],
    "type": "object"
  },
  "PdfStoredToldReason": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/PdfStoredReason"
      },
      {
        "const": "restored",
        "type": "string"
      }
    ],
    "description": "Why the room replaced a PDF document's stored file, as it tells everyone: a reason a client asks, or a version of an earlier term restored, which only the room's own restore makes (version-history.md \"Restoring a version\")."
  },
  "PdfVersionDto": {
    "additionalProperties": false,
    "properties": {
      "blob": {
        "description": "The stored file it stood on; null before the room named one.",
        "type": [
          "string",
          "null"
        ]
      },
      "editors": {
        "items": {
          "$ref": "#/components/schemas/VersionEditorDto"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "enum": [
          "automatic",
          "named"
        ],
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "pinned": {
        "description": "Kept for good with a name the reader says (\"Signed by <name>, <date>\"), which can't be removed.",
        "type": "boolean"
      },
      "reason": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/PdfStoredToldReason"
          },
          {
            "type": "null"
          }
        ],
        "description": "Why the stored file was replaced, for the version a replacement opened."
      },
      "restoredFrom": {
        "description": "The version a restore brought back, for one taken after a restore.",
        "type": [
          "string",
          "null"
        ]
      },
      "takenAt": {
        "type": "number"
      },
      "takenBy": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/VersionEditorDto"
          },
          {
            "type": "null"
          }
        ],
        "description": "The namer or restorer; null for an automatic version."
      },
      "term": {
        "description": "Its term: a stored file's time as the tab's stored file.",
        "type": "number"
      }
    },
    "required": [
      "blob",
      "editors",
      "id",
      "kind",
      "name",
      "pinned",
      "reason",
      "restoredFrom",
      "takenAt",
      "takenBy",
      "term"
    ],
    "type": "object"
  },
  "PdfVersionListDto": {
    "additionalProperties": false,
    "description": "The versions, newest first, the tab's last edit, and the term it is in now.",
    "properties": {
      "lastEdit": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TextDocumentLastEditDto"
          },
          {
            "type": "null"
          }
        ]
      },
      "term": {
        "type": "number"
      },
      "versions": {
        "items": {
          "$ref": "#/components/schemas/PdfVersionDto"
        },
        "type": "array"
      }
    },
    "required": [
      "versions",
      "lastEdit",
      "term"
    ],
    "type": "object"
  },
  "PdfVersionReadDto": {
    "additionalProperties": false,
    "description": "One version read whole: a text document's parts (its snapshot and the one before it in its term), and, for a version of an earlier term, that term's kept live changes (a Yjs update, base64); null for the current term's.",
    "properties": {
      "changes": {
        "type": [
          "string",
          "null"
        ]
      },
      "clients": {
        "additionalProperties": {
          "$ref": "#/components/schemas/VersionEditorDto"
        },
        "description": "Each Yjs client id's author.",
        "type": "object"
      },
      "deletedBy": {
        "additionalProperties": {
          "type": "string"
        },
        "description": "The deletions each editor made in it, by key (a Yjs snapshot holding them, base64).",
        "type": "object"
      },
      "previous": {
        "type": "string"
      },
      "snapshot": {
        "type": "string"
      },
      "version": {
        "$ref": "#/components/schemas/PdfVersionDto"
      }
    },
    "required": [
      "changes",
      "clients",
      "deletedBy",
      "previous",
      "snapshot",
      "version"
    ],
    "type": "object"
  },
  "PdfVersionWriteDto": {
    "additionalProperties": false,
    "description": "What a name or restore answers: the version as it now stands.",
    "properties": {
      "version": {
        "$ref": "#/components/schemas/PdfVersionDto"
      }
    },
    "required": [
      "version"
    ],
    "type": "object"
  },
  "PenColourName": {
    "anyOf": [
      {
        "const": "ink",
        "type": "string"
      },
      {
        "const": "grey",
        "type": "string"
      },
      {
        "$ref": "#/components/schemas/HuedPenColourName"
      }
    ]
  },
  "PickerSource": {
    "enum": [
      "participants",
      "options"
    ],
    "type": "string"
  },
  "PieAnim": {
    "enum": [
      "grow",
      "pop",
      "spin",
      "pulse"
    ],
    "type": "string"
  },
  "PieSlice": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "value": {
        "type": [
          "number",
          "null"
        ]
      }
    },
    "required": [
      "label",
      "value"
    ],
    "type": "object"
  },
  "PivotCalcSummary": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/PivotSummary"
      },
      {
        "const": "CUSTOM",
        "type": "string"
      }
    ]
  },
  "PivotDateRule": {
    "enum": [
      "second",
      "minute",
      "hour",
      "hourMinute",
      "hourMinuteAmPm",
      "dayOfWeek",
      "dayOfYear",
      "dayOfMonth",
      "dayMonth",
      "month",
      "quarter",
      "year",
      "yearQuarter",
      "yearMonth",
      "yearMonthDay"
    ],
    "type": "string"
  },
  "PivotGrouping": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "k": {
            "const": "date",
            "type": "string"
          },
          "rule": {
            "$ref": "#/components/schemas/PivotDateRule"
          }
        },
        "required": [
          "k",
          "rule"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "end": {
            "type": "number"
          },
          "k": {
            "const": "interval",
            "type": "string"
          },
          "size": {
            "type": "number"
          },
          "start": {
            "type": "number"
          }
        },
        "required": [
          "k",
          "size"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "groups": {
            "items": {
              "additionalProperties": false,
              "properties": {
                "items": {
                  "items": {
                    "type": "string"
                  },
                  "type": "array"
                },
                "name": {
                  "type": "string"
                }
              },
              "required": [
                "name",
                "items"
              ],
              "type": "object"
            },
            "type": "array"
          },
          "k": {
            "const": "custom",
            "type": "string"
          }
        },
        "required": [
          "k",
          "groups"
        ],
        "type": "object"
      }
    ]
  },
  "PivotShowAs": {
    "enum": [
      "row",
      "column",
      "total"
    ],
    "type": "string"
  },
  "PivotSimplified": {
    "description": "Why another app's pivot table works more simply than LiveDoc's (D606).",
    "enum": [
      "summary",
      "custom-summary",
      "calculated-field",
      "sort-by-value",
      "grouping",
      "filter-by-condition",
      "filter-by-formula",
      "repeat-labels"
    ],
    "type": "string"
  },
  "PivotSummary": {
    "enum": [
      "SUM",
      "COUNTA",
      "COUNT",
      "COUNTUNIQUE",
      "AVERAGE",
      "MAX",
      "MIN",
      "MEDIAN",
      "PRODUCT",
      "STDEV",
      "STDEVP",
      "VAR",
      "VARP"
    ],
    "type": "string"
  },
  "PlanBoardKind": {
    "enum": [
      "board",
      "all-cards",
      "archive"
    ],
    "type": "string"
  },
  "PlanBoardOutline": {
    "additionalProperties": false,
    "properties": {
      "columns": {
        "items": {
          "$ref": "#/components/schemas/PlanColumnOutline"
        },
        "type": "array"
      },
      "elementId": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/PlanBoardKind"
      },
      "sortBy": {
        "items": {
          "$ref": "#/components/schemas/BoardSortLevel"
        },
        "type": "array"
      },
      "tabId": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "types": {
        "anyOf": [
          {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "tabId",
      "tabName",
      "elementId",
      "title",
      "kind",
      "types",
      "columns"
    ],
    "type": "object"
  },
  "PlanBoardSetup": {
    "additionalProperties": false,
    "properties": {
      "addTypes": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "allCards": {
        "type": "boolean"
      },
      "archive": {
        "type": "boolean"
      },
      "cardFields": {
        "items": {
          "$ref": "#/components/schemas/CardField"
        },
        "type": "array"
      },
      "cardSize": {
        "$ref": "#/components/schemas/CardSize"
      },
      "collects": {
        "$ref": "#/components/schemas/LinkedRecordKind"
      },
      "columns": {
        "items": {
          "$ref": "#/components/schemas/PlanColumn"
        },
        "type": "array"
      },
      "doneColumnId": {
        "type": "string"
      },
      "fillTab": {
        "type": "boolean"
      },
      "hideWriting": {
        "type": "boolean"
      },
      "sortBy": {
        "items": {
          "$ref": "#/components/schemas/BoardSortLevel"
        },
        "type": "array"
      },
      "swimlaneBy": {
        "$ref": "#/components/schemas/SwimlaneBy"
      },
      "swimlaneField": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "widgets": {
        "items": {
          "$ref": "#/components/schemas/BoardWidgetKind"
        },
        "type": "array"
      }
    },
    "required": [
      "title",
      "columns",
      "swimlaneBy",
      "cardFields",
      "hideWriting"
    ],
    "type": "object"
  },
  "PlanCardRef": {
    "additionalProperties": false,
    "properties": {
      "itemId": {
        "type": "string"
      },
      "size": {
        "enum": [
          "minimal",
          "compact",
          "detailed"
        ],
        "type": "string"
      }
    },
    "required": [
      "itemId"
    ],
    "type": "object"
  },
  "PlanColumn": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "done": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "width": {
        "$ref": "#/components/schemas/ColumnWidth"
      },
      "wipLimit": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "status",
      "name"
    ],
    "type": "object"
  },
  "PlanColumnOutline": {
    "additionalProperties": false,
    "properties": {
      "done": {
        "const": true,
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "wipLimit": {
        "type": "number"
      }
    },
    "required": [
      "status",
      "name"
    ],
    "type": "object"
  },
  "PlanGlyphId": {
    "enum": [
      "task",
      "story",
      "bug",
      "project",
      "action",
      "epic",
      "milestone",
      "release",
      "ticket",
      "kanban",
      "checklist",
      "inbox",
      "person",
      "team",
      "user-plus",
      "user-check",
      "contact",
      "crown",
      "chat",
      "mail",
      "phone",
      "megaphone",
      "bell",
      "send",
      "video",
      "at",
      "calendar",
      "flag",
      "clock",
      "target",
      "pin",
      "hourglass",
      "repeat",
      "note",
      "idea",
      "bookmark",
      "book",
      "document",
      "pencil",
      "lightbulb",
      "puzzle",
      "quote",
      "star",
      "heart",
      "risk",
      "shield",
      "lock",
      "eye",
      "fire",
      "sparkle",
      "info",
      "question",
      "ban",
      "trophy",
      "coin",
      "chart",
      "trend",
      "briefcase",
      "cart",
      "building",
      "percent",
      "wallet",
      "cube",
      "gift",
      "wrench",
      "code",
      "laptop",
      "database",
      "cloud",
      "globe",
      "home",
      "key",
      "leaf",
      "link"
    ],
    "type": "string"
  },
  "PlanResponse": {
    "additionalProperties": false,
    "properties": {
      "boards": {
        "items": {
          "$ref": "#/components/schemas/PlanBoardOutline"
        },
        "type": "array"
      },
      "itemTypesRev": {
        "type": "number"
      },
      "statuses": {
        "items": {
          "$ref": "#/components/schemas/PlanStatusName"
        },
        "type": "array"
      },
      "tabs": {
        "items": {
          "$ref": "#/components/schemas/PlanTabOutline"
        },
        "type": "array"
      },
      "types": {
        "items": {
          "$ref": "#/components/schemas/ItemTypeDef"
        },
        "type": "array"
      }
    },
    "required": [
      "boards",
      "statuses",
      "types",
      "itemTypesRev"
    ],
    "type": "object"
  },
  "PlanSheetRef": {
    "additionalProperties": false,
    "properties": {
      "copyOf": {
        "type": "string"
      },
      "fillTab": {
        "const": true,
        "type": "boolean"
      },
      "sheetId": {
        "type": "string"
      },
      "start": {
        "type": "string"
      }
    },
    "required": [
      "sheetId"
    ],
    "type": "object"
  },
  "PlanStatusName": {
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string"
      },
      "status": {
        "type": "string"
      }
    },
    "required": [
      "status",
      "name"
    ],
    "type": "object"
  },
  "PlanTabOutline": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "kind": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "sheetIds": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "theme": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "name",
      "kind"
    ],
    "type": "object"
  },
  "PlanViewId": {
    "anyOf": [
      {
        "const": "metric:count",
        "type": "string"
      },
      {
        "const": "metric:progress",
        "type": "string"
      },
      {
        "const": "metric:people",
        "type": "string"
      },
      {
        "const": "metric:types",
        "type": "string"
      },
      {
        "const": "metric:priorities",
        "type": "string"
      },
      {
        "const": "metric:due",
        "type": "string"
      },
      {
        "const": "metric:unassigned",
        "type": "string"
      },
      {
        "const": "metric:points",
        "type": "string"
      },
      {
        "const": "metric:top-voted",
        "type": "string"
      },
      {
        "const": "metric:stale",
        "type": "string"
      },
      {
        "$ref": "#/components/schemas/PlanVisualisation"
      }
    ]
  },
  "PlanViewRef": {
    "additionalProperties": false,
    "properties": {
      "filters": {
        "items": {
          "$ref": "#/components/schemas/CardSearchFilter"
        },
        "type": "array"
      },
      "namesWidth": {
        "type": "number"
      },
      "rowOrder": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "statuses": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "swimlaneBy": {
        "$ref": "#/components/schemas/SwimlaneBy"
      },
      "swimlaneField": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "types": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "view": {
        "$ref": "#/components/schemas/PlanViewId"
      }
    },
    "required": [
      "view"
    ],
    "type": "object"
  },
  "PlanVisualisation": {
    "enum": [
      "gantt",
      "calendar",
      "start-calendar",
      "workload",
      "status-mix",
      "priority-matrix",
      "search"
    ],
    "type": "string"
  },
  "PollStyle": {
    "enum": [
      "yesNo",
      "yesNoAbstain",
      "choice",
      "collaborators",
      "rating",
      "text"
    ],
    "type": "string"
  },
  "PrintBand": {
    "additionalProperties": false,
    "description": "A header's or footer's three places: words, with `{page}`, `{pages}`, `{title}`, `{sheet}`, `{date}`, `{time}`.",
    "properties": {
      "c": {
        "type": "string"
      },
      "l": {
        "type": "string"
      },
      "r": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "PrintBreaks": {
    "additionalProperties": false,
    "description": "A sheet's custom page breaks (D598): the rows and columns, by id, a new page starts at.",
    "properties": {
      "cols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "rows": {
        "items": {
          "type": "string"
        },
        "type": "array"
      }
    },
    "type": "object"
  },
  "PrintFit": {
    "enum": [
      "normal",
      "width",
      "height",
      "page"
    ],
    "type": "string"
  },
  "PrintMargins": {
    "anyOf": [
      {
        "const": "normal",
        "type": "string"
      },
      {
        "const": "narrow",
        "type": "string"
      },
      {
        "const": "wide",
        "type": "string"
      },
      {
        "$ref": "#/components/schemas/PrintMarginsIn"
      }
    ]
  },
  "PrintMarginsIn": {
    "additionalProperties": false,
    "description": "Margins in inches.",
    "properties": {
      "b": {
        "type": "number"
      },
      "l": {
        "type": "number"
      },
      "r": {
        "type": "number"
      },
      "t": {
        "type": "number"
      }
    },
    "required": [
      "t",
      "r",
      "b",
      "l"
    ],
    "type": "object"
  },
  "PrintScale": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/PrintFit"
      },
      {
        "additionalProperties": false,
        "properties": {
          "percent": {
            "type": "number"
          }
        },
        "required": [
          "percent"
        ],
        "type": "object"
      }
    ]
  },
  "PrintSettings": {
    "additionalProperties": false,
    "description": "What a sheet keeps; each field absent is its default (D596).",
    "properties": {
      "align": {
        "additionalProperties": false,
        "properties": {
          "h": {
            "enum": [
              "c",
              "r"
            ],
            "type": "string"
          },
          "v": {
            "enum": [
              "m",
              "b"
            ],
            "type": "string"
          }
        },
        "type": "object"
      },
      "breaks": {
        "$ref": "#/components/schemas/PrintBreaks"
      },
      "foot": {
        "$ref": "#/components/schemas/PrintBand"
      },
      "grid": {
        "const": false,
        "type": "boolean"
      },
      "head": {
        "$ref": "#/components/schemas/PrintBand"
      },
      "landscape": {
        "const": true,
        "type": "boolean"
      },
      "margins": {
        "$ref": "#/components/schemas/PrintMargins"
      },
      "notes": {
        "const": true,
        "description": "Show Notes (D599).",
        "type": "boolean"
      },
      "order": {
        "const": "over",
        "type": "string"
      },
      "paper": {
        "$ref": "#/components/schemas/PaperSize"
      },
      "repeatCols": {
        "const": false,
        "type": "boolean"
      },
      "repeatRows": {
        "const": false,
        "type": "boolean"
      },
      "scale": {
        "$ref": "#/components/schemas/PrintScale"
      }
    },
    "type": "object"
  },
  "ProgressAnim": {
    "enum": [
      "fill",
      "pulse",
      "stripes"
    ],
    "type": "string"
  },
  "Protection": {
    "additionalProperties": false,
    "description": "A protection of a range (`range`), or of its whole sheet (no `range`) but its `except` ranges.",
    "properties": {
      "can": {
        "$ref": "#/components/schemas/ProtectionPermission"
      },
      "description": {
        "type": "string"
      },
      "except": {
        "items": {
          "$ref": "#/components/schemas/IdRange"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kept": {
        "$ref": "#/components/schemas/ProtectionKept"
      },
      "range": {
        "$ref": "#/components/schemas/IdRange"
      }
    },
    "required": [
      "id",
      "can"
    ],
    "type": "object"
  },
  "ProtectionKept": {
    "additionalProperties": false,
    "description": "What a protected sheet's file held that LiveDoc has no form for, as the file wrote it: its password hash and Excel's allowances, by their attribute names (standard-mapping.md \"Protection in the file\", D351). Never shown nor checked; written back only to a file of its `standard`.",
    "properties": {
      "attributes": {
        "additionalProperties": {
          "type": "string"
        },
        "type": "object"
      },
      "standard": {
        "enum": [
          "ooxml",
          "odf"
        ],
        "type": "string"
      }
    },
    "required": [
      "standard",
      "attributes"
    ],
    "type": "object"
  },
  "ProtectionPermission": {
    "description": "Who writes where a protection stands: anyone after a warning, Editors (and the owner), or the owner alone.",
    "enum": [
      "warn",
      "editors",
      "owner"
    ],
    "type": "string"
  },
  "ProtectionSimplified": {
    "enum": [
      "ranges",
      "warnings"
    ],
    "type": "string"
  },
  "PublicForm": {
    "additionalProperties": false,
    "properties": {
      "confirmation": {
        "type": "string"
      },
      "cover": {
        "$ref": "#/components/schemas/FormCover"
      },
      "description": {
        "type": "string"
      },
      "heading": {
        "type": "string"
      },
      "sections": {
        "items": {
          "$ref": "#/components/schemas/PublicSection"
        },
        "type": "array"
      }
    },
    "required": [
      "heading",
      "sections",
      "confirmation"
    ],
    "type": "object"
  },
  "PublicFormResponse": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "form": {
            "$ref": "#/components/schemas/PublicForm"
          },
          "look": {
            "$ref": "#/components/schemas/FormLook"
          },
          "state": {
            "const": "open",
            "type": "string"
          }
        },
        "required": [
          "state",
          "form",
          "look"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "heading": {
            "type": "string"
          },
          "look": {
            "$ref": "#/components/schemas/FormLook"
          },
          "message": {
            "type": "string"
          },
          "state": {
            "const": "closed",
            "type": "string"
          }
        },
        "required": [
          "state",
          "heading",
          "message",
          "look"
        ],
        "type": "object"
      }
    ]
  },
  "PublicQuestion": {
    "additionalProperties": false,
    "properties": {
      "dropdown": {
        "const": true,
        "type": "boolean"
      },
      "help": {
        "type": "string"
      },
      "highLabel": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "lowLabel": {
        "type": "string"
      },
      "max": {
        "type": "number"
      },
      "min": {
        "type": "number"
      },
      "options": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "other": {
        "const": true,
        "type": "boolean"
      },
      "placeholder": {
        "type": "string"
      },
      "prompt": {
        "type": "string"
      },
      "required": {
        "const": true,
        "type": "boolean"
      },
      "scale": {
        "type": "number"
      },
      "style": {
        "enum": [
          "stars",
          "numbers"
        ],
        "type": "string"
      },
      "type": {
        "$ref": "#/components/schemas/QuestionType"
      },
      "whole": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "type",
      "prompt"
    ],
    "type": "object"
  },
  "PublicSection": {
    "additionalProperties": false,
    "properties": {
      "description": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "questions": {
        "items": {
          "$ref": "#/components/schemas/PublicQuestion"
        },
        "type": "array"
      },
      "showIf": {
        "$ref": "#/components/schemas/SectionRule"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "questions",
      "title"
    ],
    "type": "object"
  },
  "PyramidVariant": {
    "enum": [
      "pyramid",
      "inverted",
      "funnel"
    ],
    "type": "string"
  },
  "QaNote": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "number"
      },
      "author": {
        "additionalProperties": false,
        "properties": {
          "color": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        },
        "required": [
          "name",
          "color"
        ],
        "type": "object"
      },
      "doneAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "state": {
        "$ref": "#/components/schemas/QaNoteState"
      },
      "text": {
        "type": "string"
      },
      "voters": {
        "items": {
          "type": "string"
        },
        "type": "array"
      }
    },
    "required": [
      "id",
      "text",
      "at",
      "voters"
    ],
    "type": "object"
  },
  "QaNoteState": {
    "enum": [
      "discussing",
      "done"
    ],
    "type": "string"
  },
  "QuestionType": {
    "enum": [
      "short",
      "paragraph",
      "number",
      "email",
      "link",
      "date",
      "single",
      "multi",
      "rating",
      "checkbox"
    ],
    "type": "string"
  },
  "QuickSwatchSlot": {
    "enum": [
      1,
      2,
      3,
      4,
      5,
      6
    ],
    "type": "number"
  },
  "RangeName": {
    "additionalProperties": false,
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      }
    },
    "required": [
      "c1",
      "c2",
      "name",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "RatingAnim": {
    "enum": [
      "pop",
      "twinkle",
      "pulse",
      "rock"
    ],
    "type": "string"
  },
  "Reaction": {
    "enum": [
      "confetti",
      "sparkles",
      "hearts",
      "applause",
      "fireworks"
    ],
    "type": "string"
  },
  "ReadNotesRequest": {
    "additionalProperties": false,
    "properties": {
      "crops": {
        "items": {
          "$ref": "#/components/schemas/NoteCrop"
        },
        "type": "array"
      }
    },
    "required": [
      "crops"
    ],
    "type": "object"
  },
  "ReadNotesResponse": {
    "additionalProperties": false,
    "properties": {
      "texts": {
        "items": {
          "$ref": "#/components/schemas/NoteText"
        },
        "type": "array"
      }
    },
    "required": [
      "texts"
    ],
    "type": "object"
  },
  "RefCandidate": {
    "additionalProperties": false,
    "properties": {
      "kind": {
        "type": "string"
      },
      "label": {
        "type": [
          "string",
          "null"
        ]
      },
      "ref": {
        "type": "string"
      }
    },
    "required": [
      "ref",
      "kind",
      "label"
    ],
    "type": "object"
  },
  "RefErrorBody": {
    "additionalProperties": false,
    "properties": {
      "candidates": {
        "items": {
          "$ref": "#/components/schemas/RefCandidate"
        },
        "type": "array"
      },
      "error": {
        "enum": [
          "target_not_found",
          "target_ambiguous"
        ],
        "type": "string"
      },
      "input": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "stale": {
        "type": "boolean"
      }
    },
    "required": [
      "error",
      "message",
      "input",
      "candidates",
      "stale"
    ],
    "type": "object"
  },
  "RemarkableSyncedDocument": {
    "additionalProperties": false,
    "description": "One document of a synced folder, as D1's listing knows it: `savedAt` trails a write by up to a minute, `tabCount` is null until its room's summary has landed.",
    "properties": {
      "documentId": {
        "type": "string"
      },
      "folderId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "savedAt": {
        "type": "number"
      },
      "tabCount": {
        "type": [
          "number",
          "null"
        ]
      }
    },
    "required": [
      "documentId",
      "name",
      "folderId",
      "savedAt",
      "tabCount"
    ],
    "type": "object"
  },
  "ResultLine": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "at": {
            "items": {
              "type": "number"
            },
            "maxItems": 2,
            "minItems": 2,
            "type": "array"
          },
          "ends": {
            "items": {
              "type": "string"
            },
            "maxItems": 2,
            "minItems": 2,
            "type": "array"
          },
          "kind": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "mark": {
            "const": "+",
            "type": "string"
          },
          "ref": {
            "type": "string"
          },
          "size": {
            "items": {
              "type": "number"
            },
            "maxItems": 2,
            "minItems": 2,
            "type": "array"
          },
          "styleOf": {
            "type": "string"
          }
        },
        "required": [
          "mark",
          "ref",
          "kind"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "changes": {
            "items": {
              "$ref": "#/components/schemas/FieldChange"
            },
            "type": "array"
          },
          "mark": {
            "const": "~",
            "type": "string"
          },
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "mark",
          "ref",
          "changes"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "anchoredTo": {
            "type": "string"
          },
          "emptiedBy": {
            "type": "string"
          },
          "ends": {
            "items": {
              "type": "string"
            },
            "maxItems": 2,
            "minItems": 2,
            "type": "array"
          },
          "kind": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "mark": {
            "const": "-",
            "type": "string"
          },
          "pinnedTo": {
            "type": "string"
          },
          "reason": {
            "enum": [
              "pinned",
              "unwrapped",
              "anchored",
              "emptied"
            ],
            "type": "string"
          },
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "mark",
          "ref",
          "kind"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "delta": {
            "items": {
              "type": "number"
            },
            "maxItems": 2,
            "minItems": 2,
            "type": "array"
          },
          "layout": {
            "additionalProperties": false,
            "properties": {
              "direction": {
                "enum": [
                  "down",
                  "right"
                ],
                "type": "string"
              },
              "style": {
                "enum": [
                  "flow",
                  "tree",
                  "mindmap"
                ],
                "type": "string"
              }
            },
            "required": [
              "style"
            ],
            "type": "object"
          },
          "mark": {
            "const": "»",
            "type": "string"
          },
          "reason": {
            "enum": [
              "make room",
              "carried",
              "laid out",
              "landed on a lane",
              "arranged"
            ],
            "type": "string"
          },
          "refs": {
            "items": {
              "type": "string"
            },
            "type": "array"
          }
        },
        "required": [
          "mark",
          "refs",
          "reason"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "joined": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "left": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "mark": {
            "const": "container",
            "type": "string"
          },
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "mark",
          "ref",
          "joined",
          "left"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "mark": {
            "const": "!",
            "type": "string"
          },
          "warning": {
            "$ref": "#/components/schemas/EditWarning"
          }
        },
        "required": [
          "mark",
          "warning"
        ],
        "type": "object"
      }
    ]
  },
  "RevertKept": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "reason": {
        "enum": [
          "changed",
          "gone",
          "present",
          "order"
        ],
        "type": "string"
      }
    },
    "required": [
      "id",
      "reason"
    ],
    "type": "object"
  },
  "RevertResponse": {
    "additionalProperties": false,
    "properties": {
      "changeset": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/ChangesetWritten"
          },
          {
            "type": "null"
          }
        ]
      },
      "kept": {
        "items": {
          "$ref": "#/components/schemas/RevertKept"
        },
        "type": "array"
      },
      "lint": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/LintReport"
          },
          {
            "type": "null"
          }
        ]
      },
      "reverted": {
        "type": "number"
      }
    },
    "required": [
      "changeset",
      "reverted",
      "kept",
      "lint"
    ],
    "type": "object"
  },
  "RollCallEntry": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "number"
      },
      "color": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name",
      "color",
      "at"
    ],
    "type": "object"
  },
  "RoomDoor": {
    "enum": [
      "n",
      "e",
      "s",
      "w",
      "none"
    ],
    "type": "string"
  },
  "Rotation": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "const": "v",
        "type": "string"
      }
    ],
    "description": "A cell's rotation: a whole, non-zero angle in degrees, counterclockwise; or 'v', stacked."
  },
  "RowAt": {
    "additionalProperties": false,
    "properties": {
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "x",
      "y"
    ],
    "type": "object"
  },
  "RuleSource": {
    "additionalProperties": false,
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "s": {
        "type": "string"
      },
      "st": {
        "type": "string"
      }
    },
    "required": [
      "c1",
      "c2",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "RunHeading": {
    "enum": [
      1,
      2,
      3
    ],
    "type": "number"
  },
  "RunSize": {
    "enum": [
      "xs",
      "sm",
      "md",
      "lg"
    ],
    "type": "string"
  },
  "SankeyAlign": {
    "description": "Where the end nodes sit: every end node in the last column, or each node at its own step from the start.",
    "enum": [
      "justify",
      "left"
    ],
    "type": "string"
  },
  "SankeyAnim": {
    "description": "Grow sweeps the diagram in from the left; Flow runs a current along every band; Cascade brings the columns in one after another; Pulse sends a slow wave of light across the bands; Rise grows each column's nodes, then fades their bands in. Flow and Pulse loop; the rest play once.",
    "enum": [
      "grow",
      "flow",
      "cascade",
      "pulse",
      "rise"
    ],
    "type": "string"
  },
  "SankeyFlow": {
    "additionalProperties": false,
    "description": "One flow: `value` of something moving from the node named `from` to the node named `to`.",
    "properties": {
      "from": {
        "type": "string"
      },
      "to": {
        "type": "string"
      },
      "value": {
        "type": "number"
      }
    },
    "required": [
      "from",
      "to",
      "value"
    ],
    "type": "object"
  },
  "SankeyLeftover": {
    "description": "Whether a node that sends on less than it receives draws the difference as a band to a Leftover node.",
    "enum": [
      "show",
      "hide"
    ],
    "type": "string"
  },
  "SankeyLinkColor": {
    "description": "How a flow's band is coloured: its source node, its target node, a blend of both, or one quiet grey.",
    "enum": [
      "source",
      "target",
      "gradient",
      "neutral"
    ],
    "type": "string"
  },
  "SankeyNodeStyle": {
    "additionalProperties": false,
    "description": "A node's own settings, by name: its colour, and `leftover: false` when its leftover is switched off (only `false` is ever stored; absent means it draws one while the diagram shows leftovers).",
    "properties": {
      "color": {
        "type": "string"
      },
      "leftover": {
        "type": "boolean"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "SankeyValueLabel": {
    "description": "What a node's label says under its name.",
    "enum": [
      "value",
      "percent",
      "none"
    ],
    "type": "string"
  },
  "ScalePoint": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "enum": [
          "min",
          "max",
          "num",
          "pct",
          "pctile"
        ],
        "type": "string"
      },
      "c": {
        "type": "string"
      },
      "v": {
        "type": "number"
      }
    },
    "required": [
      "c",
      "at"
    ],
    "type": "object"
  },
  "SectionRule": {
    "additionalProperties": false,
    "properties": {
      "anyOf": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "questionId": {
        "type": "string"
      }
    },
    "required": [
      "questionId",
      "anyOf"
    ],
    "type": "object"
  },
  "SelectionMode": {
    "enum": [
      "select",
      "pan",
      "laser",
      "spotlight",
      "avatar",
      "eraser",
      "format",
      "isometric"
    ],
    "type": "string"
  },
  "SequenceElementMessage": {
    "additionalProperties": false,
    "properties": {
      "from": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/SequenceMessageKindName"
      },
      "label": {
        "type": "string"
      },
      "to": {
        "type": "string"
      }
    },
    "required": [
      "from",
      "to",
      "label",
      "kind"
    ],
    "type": "object"
  },
  "SequenceElementParticipant": {
    "additionalProperties": false,
    "properties": {
      "actor": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "label": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "label"
    ],
    "type": "object"
  },
  "SequenceMessageKindName": {
    "enum": [
      "call",
      "async",
      "reply"
    ],
    "type": "string"
  },
  "SessionButtonConfig": {
    "additionalProperties": false,
    "properties": {
      "dots": {
        "type": "number"
      },
      "minutes": {
        "type": "number"
      },
      "options": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "question": {
        "type": "string"
      },
      "style": {
        "$ref": "#/components/schemas/PollStyle"
      },
      "tool": {
        "$ref": "#/components/schemas/SessionTool"
      }
    },
    "required": [
      "tool"
    ],
    "type": "object"
  },
  "SessionTool": {
    "enum": [
      "timer",
      "stopwatch",
      "vote",
      "poll"
    ],
    "type": "string"
  },
  "ShapeAnimation": {
    "enum": [
      "pulse",
      "blink",
      "glow",
      "trace",
      "gradient",
      "heartbeat",
      "breathe",
      "shimmer",
      "highlight",
      "bounce",
      "wobble",
      "shake",
      "jelly",
      "float",
      "swing"
    ],
    "type": "string"
  },
  "ShapeElement": {
    "additionalProperties": false,
    "properties": {
      "accentEdge": {
        "$ref": "#/components/schemas/AccentEdge"
      },
      "accentEdgeColor": {
        "type": "string"
      },
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "actions": {
        "items": {
          "$ref": "#/components/schemas/ElementAction"
        },
        "type": "array"
      },
      "agendaCurrent": {
        "type": "number"
      },
      "agendaItems": {
        "items": {
          "$ref": "#/components/schemas/AgendaItem"
        },
        "type": "array"
      },
      "agendaTimerStartedAt": {
        "type": "number"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "attachAt": {
        "$ref": "#/components/schemas/AttachPoint"
      },
      "attachedTo": {
        "$ref": "#/components/schemas/ElementId"
      },
      "borderRadius": {
        "$ref": "#/components/schemas/BorderRadius"
      },
      "boundaryStyle": {
        "$ref": "#/components/schemas/BoundaryStyle"
      },
      "cardHeader": {
        "type": "boolean"
      },
      "cardMedia": {
        "$ref": "#/components/schemas/CardMedia"
      },
      "cellComments": {
        "$ref": "#/components/schemas/CellCommentThreads"
      },
      "chairFacing": {
        "$ref": "#/components/schemas/ChairFacing"
      },
      "chartAxis": {
        "type": "boolean"
      },
      "chartAxisTitles": {
        "additionalProperties": false,
        "properties": {
          "x": {
            "type": "string"
          },
          "y": {
            "type": "string"
          }
        },
        "type": "object"
      },
      "chartLegend": {
        "type": "boolean"
      },
      "chartLegendPosition": {
        "$ref": "#/components/schemas/ChartLegendPosition"
      },
      "chartPalette": {
        "$ref": "#/components/schemas/ChartPaletteId"
      },
      "chartSmooth": {
        "type": "boolean"
      },
      "chartSource": {
        "$ref": "#/components/schemas/ChartSource"
      },
      "chartStack": {
        "$ref": "#/components/schemas/ChartStack"
      },
      "chartTitle": {
        "type": "string"
      },
      "chartValues": {
        "type": "boolean"
      },
      "chartVariant": {
        "$ref": "#/components/schemas/ChartVariant"
      },
      "checklistItems": {
        "items": {
          "$ref": "#/components/schemas/ChecklistItem"
        },
        "type": "array"
      },
      "chipLook": {
        "$ref": "#/components/schemas/ChipLook"
      },
      "code": {
        "type": "string"
      },
      "codeLanguage": {
        "$ref": "#/components/schemas/CodeLanguage"
      },
      "codeTheme": {
        "$ref": "#/components/schemas/CodeThemeId"
      },
      "codeWrap": {
        "type": "boolean"
      },
      "collabRound": {
        "type": "string"
      },
      "colorPreset": {
        "type": "string"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "conceptAnim": {
        "$ref": "#/components/schemas/ConceptAnim"
      },
      "conceptAnimRepeat": {
        "type": "boolean"
      },
      "conceptAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "conceptRows": {
        "items": {
          "$ref": "#/components/schemas/ConceptRow"
        },
        "type": "array"
      },
      "decisionDate": {
        "type": "string"
      },
      "decisionDrivers": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "decisionStatus": {
        "$ref": "#/components/schemas/DecisionStatus"
      },
      "entityFields": {
        "items": {
          "$ref": "#/components/schemas/EntityField"
        },
        "type": "array"
      },
      "esContext": {
        "$ref": "#/components/schemas/EsContext"
      },
      "esLanePlan": {
        "$ref": "#/components/schemas/EsLanePlan"
      },
      "estimateScale": {
        "$ref": "#/components/schemas/EstimateScale"
      },
      "fillColor": {
        "type": "string"
      },
      "fillSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "fixedSize": {
        "type": "boolean"
      },
      "flowDirection": {
        "$ref": "#/components/schemas/FlowchartDirection"
      },
      "flowLaneId": {
        "$ref": "#/components/schemas/ElementId"
      },
      "flowchartId": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "headerFill": {
        "type": "string"
      },
      "headerSize": {
        "type": "number"
      },
      "height": {
        "type": "number"
      },
      "hubSpokes": {
        "type": "boolean"
      },
      "iconAnimation": {
        "$ref": "#/components/schemas/IconAnimation"
      },
      "iconAnimationRepeat": {
        "type": "boolean"
      },
      "iconAnimationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "iconId": {
        "type": "string"
      },
      "iconPosition": {
        "$ref": "#/components/schemas/IconPosition"
      },
      "iconSize": {
        "$ref": "#/components/schemas/IconSize"
      },
      "iconWeight": {
        "$ref": "#/components/schemas/IconWeight"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "ideaCardIds": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "ideaCards": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "ideasRevealed": {
        "type": "boolean"
      },
      "keyMeanings": {
        "additionalProperties": {
          "type": "string"
        },
        "type": "object"
      },
      "keyRows": {
        "items": {
          "$ref": "#/components/schemas/KeyRow"
        },
        "type": "array"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "legendItems": {
        "items": {
          "$ref": "#/components/schemas/LegendItem"
        },
        "type": "array"
      },
      "lineCategories": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "linePointNames": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "lineSeries": {
        "items": {
          "$ref": "#/components/schemas/LineSeries"
        },
        "type": "array"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "marker": {
        "$ref": "#/components/schemas/ShapeMarker"
      },
      "markerSize": {
        "$ref": "#/components/schemas/TextSizePreset"
      },
      "mindFlow": {
        "$ref": "#/components/schemas/MindFlow"
      },
      "mindGroup": {
        "type": "string"
      },
      "mindLook": {
        "$ref": "#/components/schemas/MindLook"
      },
      "mindNumbered": {
        "type": "boolean"
      },
      "mindParentId": {
        "$ref": "#/components/schemas/ElementId"
      },
      "mindPlaced": {
        "type": "boolean"
      },
      "mindSpacing": {
        "$ref": "#/components/schemas/MindSpacing"
      },
      "mode": {
        "$ref": "#/components/schemas/SelectionMode"
      },
      "navLinks": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "pageSubtitle": {
        "type": "string"
      },
      "pageTitle": {
        "type": "string"
      },
      "penColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "penTextColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "pickerOptions": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "pickerResult": {
        "type": "string"
      },
      "pickerSource": {
        "$ref": "#/components/schemas/PickerSource"
      },
      "pieAnim": {
        "$ref": "#/components/schemas/PieAnim"
      },
      "pieAnimRepeat": {
        "type": "boolean"
      },
      "pieAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "pieSlices": {
        "items": {
          "$ref": "#/components/schemas/PieSlice"
        },
        "type": "array"
      },
      "planBoard": {
        "$ref": "#/components/schemas/PlanBoardSetup"
      },
      "planCard": {
        "$ref": "#/components/schemas/PlanCardRef"
      },
      "planSheet": {
        "$ref": "#/components/schemas/PlanSheetRef"
      },
      "planView": {
        "$ref": "#/components/schemas/PlanViewRef"
      },
      "pointerTip": {
        "additionalProperties": false,
        "properties": {
          "x": {
            "type": "number"
          },
          "y": {
            "type": "number"
          }
        },
        "required": [
          "x",
          "y"
        ],
        "type": "object"
      },
      "portalTarget": {
        "$ref": "#/components/schemas/ElementId"
      },
      "processSteps": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "progress": {
        "type": "number"
      },
      "progressAnim": {
        "$ref": "#/components/schemas/ProgressAnim"
      },
      "progressAnimRepeat": {
        "type": "boolean"
      },
      "progressAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "pyramidVariant": {
        "$ref": "#/components/schemas/PyramidVariant"
      },
      "qaNotes": {
        "items": {
          "$ref": "#/components/schemas/QaNote"
        },
        "type": "array"
      },
      "qaRev": {
        "type": "number"
      },
      "quizCorrect": {
        "type": "number"
      },
      "quizLockedAt": {
        "type": "number"
      },
      "quizOptions": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "quizRevealed": {
        "type": "boolean"
      },
      "quizSeconds": {
        "type": "number"
      },
      "quizStartedAt": {
        "type": "number"
      },
      "railCount": {
        "type": "number"
      },
      "railLabels": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "rating": {
        "type": "number"
      },
      "ratingAnim": {
        "$ref": "#/components/schemas/RatingAnim"
      },
      "ratingAnimRepeat": {
        "type": "boolean"
      },
      "ratingAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "reaction": {
        "$ref": "#/components/schemas/Reaction"
      },
      "responses": {
        "items": {
          "$ref": "#/components/schemas/ParticipantResponse"
        },
        "type": "array"
      },
      "responsesRevealed": {
        "type": "boolean"
      },
      "revealed": {
        "type": "boolean"
      },
      "richText": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "rollCall": {
        "items": {
          "$ref": "#/components/schemas/RollCallEntry"
        },
        "type": "array"
      },
      "roomDoor": {
        "$ref": "#/components/schemas/RoomDoor"
      },
      "rotation": {
        "type": "number"
      },
      "sankeyAlign": {
        "$ref": "#/components/schemas/SankeyAlign"
      },
      "sankeyAnim": {
        "$ref": "#/components/schemas/SankeyAnim"
      },
      "sankeyAnimRepeat": {
        "type": "boolean"
      },
      "sankeyAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "sankeyFlows": {
        "items": {
          "$ref": "#/components/schemas/SankeyFlow"
        },
        "type": "array"
      },
      "sankeyLeftover": {
        "$ref": "#/components/schemas/SankeyLeftover"
      },
      "sankeyLeftoverName": {
        "type": "string"
      },
      "sankeyLinkColor": {
        "$ref": "#/components/schemas/SankeyLinkColor"
      },
      "sankeyNodes": {
        "items": {
          "$ref": "#/components/schemas/SankeyNodeStyle"
        },
        "type": "array"
      },
      "sankeyUnit": {
        "type": "string"
      },
      "sankeyValueLabel": {
        "$ref": "#/components/schemas/SankeyValueLabel"
      },
      "sequenceAnim": {
        "const": "play",
        "type": "string"
      },
      "sequenceAnimRepeat": {
        "type": "boolean"
      },
      "sequenceAnimSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "sequenceMessages": {
        "items": {
          "$ref": "#/components/schemas/SequenceElementMessage"
        },
        "type": "array"
      },
      "sequenceNumbered": {
        "type": "boolean"
      },
      "sequenceParticipants": {
        "items": {
          "$ref": "#/components/schemas/SequenceElementParticipant"
        },
        "type": "array"
      },
      "session": {
        "$ref": "#/components/schemas/SessionButtonConfig"
      },
      "shadow": {
        "$ref": "#/components/schemas/ElementShadow"
      },
      "shape": {
        "$ref": "#/components/schemas/ShapeKind"
      },
      "sheetAnchor": {
        "$ref": "#/components/schemas/SheetAnchor"
      },
      "stackAlign": {
        "$ref": "#/components/schemas/StackAlign"
      },
      "stackColumns": {
        "type": "number"
      },
      "stackDirection": {
        "$ref": "#/components/schemas/StackDirection"
      },
      "stackGap": {
        "type": "number"
      },
      "stackPadding": {
        "type": "number"
      },
      "stats": {
        "items": {
          "$ref": "#/components/schemas/StatItem"
        },
        "type": "array"
      },
      "stepSequence": {
        "type": "boolean"
      },
      "stickerId": {
        "type": "string"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "strokeWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "tags": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textAnimation": {
        "$ref": "#/components/schemas/TextAnimation"
      },
      "textAnimationRepeat": {
        "type": "boolean"
      },
      "textAnimationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "themeLockFill": {
        "type": "boolean"
      },
      "titleOrientation": {
        "const": "upright",
        "type": "string"
      },
      "type": {
        "const": "shape",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "windowTabId": {
        "type": "string"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "shape",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "ShapeKind": {
    "enum": [
      "square",
      "circle",
      "diamond",
      "cylinder",
      "parallelogram",
      "hexagon",
      "document",
      "page",
      "mind-node",
      "lane",
      "entity",
      "banner",
      "callout",
      "card",
      "badge",
      "step",
      "pointer-note",
      "diagram-key",
      "stack",
      "sequence",
      "boundary",
      "layer-stack",
      "pyramid",
      "cycle",
      "hub",
      "onion",
      "chevrons",
      "stat-row",
      "process",
      "site-header",
      "mode-button",
      "portal",
      "tab-window",
      "session-button",
      "reveal",
      "picker",
      "reaction-pad",
      "comment-pin",
      "action-card",
      "done-check",
      "chair",
      "fence",
      "avatar-pad",
      "desk",
      "sofa",
      "room",
      "meeting-table",
      "plant",
      "bookshelf",
      "water-cooler",
      "coffee-machine",
      "rug",
      "estimate",
      "temperature",
      "idea-box",
      "qa-board",
      "agenda",
      "decision",
      "roll-call",
      "quiz",
      "stadium",
      "actor",
      "final-state",
      "cloud",
      "triangle",
      "trapezoid",
      "star",
      "speech-bubble",
      "frame",
      "browser",
      "monitor",
      "laptop",
      "phone",
      "tablet",
      "foldable",
      "smartwatch",
      "progress-bar",
      "progress-ring",
      "timeline-rail",
      "rating",
      "pie-chart",
      "bar-chart",
      "line-chart",
      "code-block",
      "checklist",
      "legend",
      "sankey",
      "focus-button",
      "icon",
      "sticker",
      "plan-board",
      "plan-card",
      "plan-view",
      "plan-sheet"
    ],
    "type": "string"
  },
  "ShapeLibrary": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "items": {
        "items": {
          "$ref": "#/components/schemas/ShapeLibraryItem"
        },
        "type": "array"
      },
      "name": {
        "type": "string"
      },
      "ownerId": {
        "type": "string"
      },
      "source": {
        "$ref": "#/components/schemas/ShapeLibrarySource"
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "ownerId",
      "name",
      "source",
      "items",
      "createdAt",
      "updatedAt"
    ],
    "type": "object"
  },
  "ShapeLibraryItem": {
    "additionalProperties": false,
    "description": "One reusable shape: its elements placed from its top-left corner at (0, 0).",
    "properties": {
      "elements": {
        "items": {
          "$ref": "#/components/schemas/Element"
        },
        "type": "array"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "title",
      "width",
      "height",
      "elements"
    ],
    "type": "object"
  },
  "ShapeLibrarySource": {
    "const": "drawio",
    "description": "Where a library came from; one value today.",
    "type": "string"
  },
  "ShapeMarker": {
    "enum": [
      "green-circle",
      "orange-circle",
      "red-circle",
      "checkbox-unchecked",
      "checkbox-checked"
    ],
    "type": "string"
  },
  "ShareLink": {
    "additionalProperties": false,
    "properties": {
      "code": {
        "type": "string"
      },
      "createdAt": {
        "type": "number"
      },
      "documentId": {
        "type": "string"
      },
      "expiresAt": {
        "type": [
          "number",
          "null"
        ]
      },
      "expiry": {
        "$ref": "#/components/schemas/ShareLinkExpiry"
      },
      "role": {
        "$ref": "#/components/schemas/ShareRole"
      },
      "tabId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "code",
      "documentId",
      "role",
      "createdAt",
      "expiry",
      "expiresAt",
      "tabId"
    ],
    "type": "object"
  },
  "ShareLinkExpiry": {
    "enum": [
      "never",
      "week",
      "month",
      "sixMonths"
    ],
    "type": "string"
  },
  "ShareRole": {
    "$ref": "#/components/schemas/AccessLevel"
  },
  "SharedTabReach": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "documentName": {
        "type": "string"
      },
      "link": {
        "type": "boolean"
      },
      "tabId": {
        "type": "string"
      },
      "tabName": {
        "type": "string"
      },
      "teamName": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "tabId",
      "tabName",
      "documentId",
      "documentName",
      "teamName",
      "link"
    ],
    "type": "object"
  },
  "SharedTabsSummary": {
    "additionalProperties": false,
    "properties": {
      "documents": {
        "type": "number"
      },
      "open": {
        "items": {
          "$ref": "#/components/schemas/SharedTabReach"
        },
        "type": "array"
      },
      "tabs": {
        "type": "number"
      }
    },
    "required": [
      "tabs",
      "documents"
    ],
    "type": "object"
  },
  "SharedWithItem": {
    "additionalProperties": false,
    "properties": {
      "empty": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "ownerColor": {
        "type": [
          "string",
          "null"
        ]
      },
      "ownerName": {
        "type": [
          "string",
          "null"
        ]
      },
      "role": {
        "$ref": "#/components/schemas/ShareRole"
      },
      "savedAt": {
        "type": "number"
      },
      "shareCode": {
        "type": "string"
      },
      "tabId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "id",
      "name",
      "savedAt",
      "role",
      "shareCode",
      "tabId",
      "ownerName",
      "ownerColor",
      "empty"
    ],
    "type": "object"
  },
  "SheetActivityDto": {
    "additionalProperties": false,
    "description": "Who edited a spreadsheet, the most recent first, and when its kept history starts (null: kept whole).",
    "properties": {
      "editors": {
        "items": {
          "$ref": "#/components/schemas/SheetActivityEditorDto"
        },
        "type": "array"
      },
      "keptFrom": {
        "type": [
          "number",
          "null"
        ]
      }
    },
    "required": [
      "editors",
      "keptFrom"
    ],
    "type": "object"
  },
  "SheetActivityEditorDto": {
    "additionalProperties": false,
    "description": "One person who edited a spreadsheet, by their last edit (settings.md \"Activity Dashboard\").",
    "properties": {
      "color": {
        "type": [
          "string",
          "null"
        ]
      },
      "key": {
        "type": "string"
      },
      "lastEditedAt": {
        "type": "number"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "key",
      "name",
      "color",
      "lastEditedAt"
    ],
    "type": "object"
  },
  "SheetAnchor": {
    "additionalProperties": false,
    "properties": {
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "x",
      "y"
    ],
    "type": "object"
  },
  "SheetCellDto": {
    "$ref": "#/components/schemas/SheetCellJson"
  },
  "SheetCellHistoryDto": {
    "additionalProperties": false,
    "properties": {
      "steps": {
        "description": "Newest first: the current value is the first.",
        "items": {
          "$ref": "#/components/schemas/SheetCellHistoryStepDto"
        },
        "type": "array"
      },
      "trimmed": {
        "description": "Earlier edits were trimmed (or the history holds no write before the oldest step).",
        "type": "boolean"
      }
    },
    "required": [
      "steps",
      "trimmed"
    ],
    "type": "object"
  },
  "SheetCellHistoryStepDto": {
    "additionalProperties": false,
    "description": "One step of a cell's edit history: what a write left in it, who and when.",
    "properties": {
      "at": {
        "description": "When; null for an unrecorded writer, whose time is not kept.",
        "type": [
          "number",
          "null"
        ]
      },
      "cell": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "format": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "input": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "note": {
                "type": [
                  "string",
                  "null"
                ]
              }
            },
            "required": [
              "input",
              "format",
              "note"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ],
        "description": "The cell as the write left it; null when it left it empty."
      },
      "editor": {
        "$ref": "#/components/schemas/VersionEditorDto"
      },
      "what": {
        "description": "What changed: its value (or formula), only its format, only its note, or it was cleared.",
        "enum": [
          "value",
          "format",
          "note",
          "cleared"
        ],
        "type": "string"
      }
    },
    "required": [
      "at",
      "editor",
      "what",
      "cell"
    ],
    "type": "object"
  },
  "SheetCellJson": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "f": {
        "$ref": "#/components/schemas/CellFormat"
      },
      "i": {
        "$ref": "#/components/schemas/CellInput"
      },
      "n": {
        "type": "string"
      },
      "r": {
        "type": "string"
      }
    },
    "required": [
      "r",
      "c"
    ],
    "type": "object"
  },
  "SheetCellsResponse": {
    "additionalProperties": false,
    "properties": {
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellDto"
        },
        "type": "array"
      },
      "from": {
        "type": "number"
      },
      "rev": {
        "type": "number"
      },
      "to": {
        "type": "number"
      }
    },
    "required": [
      "rev",
      "from",
      "to",
      "cells"
    ],
    "type": "object"
  },
  "SheetChangesetRequest": {
    "additionalProperties": false,
    "properties": {
      "rev": {
        "type": "number"
      },
      "strict": {
        "type": "boolean"
      },
      "summary": {
        "type": "string"
      },
      "writes": {
        "items": {
          "$ref": "#/components/schemas/SheetWrite"
        },
        "type": "array"
      }
    },
    "required": [
      "writes"
    ],
    "type": "object"
  },
  "SheetChangesetResponse": {
    "additionalProperties": false,
    "properties": {
      "applied": {
        "items": {
          "$ref": "#/components/schemas/SheetWrite"
        },
        "type": "array"
      },
      "changeset": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/SheetChangesetWritten"
          },
          {
            "type": "null"
          }
        ]
      },
      "rev": {
        "type": "number"
      }
    },
    "required": [
      "changeset",
      "rev",
      "applied"
    ],
    "type": "object"
  },
  "SheetChangesetWritten": {
    "additionalProperties": false,
    "properties": {
      "counts": {
        "$ref": "#/components/schemas/ChangesetCounts"
      },
      "id": {
        "type": "string"
      },
      "previousRev": {
        "type": "number"
      },
      "rev": {
        "type": "number"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "sheetId",
      "tabId",
      "rev",
      "previousRev",
      "counts"
    ],
    "type": "object"
  },
  "SheetChart": {
    "additionalProperties": false,
    "properties": {
      "alt": {
        "type": "string"
      },
      "at": {
        "$ref": "#/components/schemas/CellAnchor"
      },
      "axis": {
        "const": false,
        "type": "boolean"
      },
      "cols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "kept": {
        "$ref": "#/components/schemas/SheetChartKept"
      },
      "kind": {
        "const": "chart",
        "type": "string"
      },
      "legend": {
        "$ref": "#/components/schemas/SheetChartLegend"
      },
      "palette": {
        "type": "string"
      },
      "range": {
        "$ref": "#/components/schemas/IdRange"
      },
      "series": {
        "additionalProperties": {
          "$ref": "#/components/schemas/SheetChartSeriesLook"
        },
        "type": "object"
      },
      "smooth": {
        "const": true,
        "type": "boolean"
      },
      "stack": {
        "$ref": "#/components/schemas/SheetChartStack"
      },
      "title": {
        "type": "string"
      },
      "type": {
        "$ref": "#/components/schemas/SheetChartType"
      },
      "values": {
        "const": true,
        "type": "boolean"
      },
      "width": {
        "type": "number"
      },
      "xTitle": {
        "type": "string"
      },
      "yTitle": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "kind",
      "at",
      "width",
      "height",
      "type"
    ],
    "type": "object"
  },
  "SheetChartKept": {
    "additionalProperties": false,
    "description": "A read chart's kept file XML: the kept part's name and the sum of the chart it was read as.",
    "properties": {
      "part": {
        "type": "string"
      },
      "sum": {
        "type": "string"
      }
    },
    "required": [
      "part",
      "sum"
    ],
    "type": "object"
  },
  "SheetChartLegend": {
    "enum": [
      "top",
      "right",
      "bottom",
      "left",
      "none"
    ],
    "type": "string"
  },
  "SheetChartSeriesLook": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "line": {
        "const": true,
        "type": "boolean"
      },
      "right": {
        "const": true,
        "type": "boolean"
      },
      "type": {
        "$ref": "#/components/schemas/SheetComboSeriesType"
      }
    },
    "type": "object"
  },
  "SheetChartStack": {
    "enum": [
      "stacked",
      "percent"
    ],
    "type": "string"
  },
  "SheetChartType": {
    "enum": [
      "column",
      "bar",
      "line",
      "area",
      "stepped-area",
      "scatter",
      "bubble",
      "pie",
      "doughnut",
      "radar",
      "candlestick",
      "ohlc",
      "histogram",
      "waterfall",
      "treemap",
      "gauge",
      "scorecard",
      "timeline",
      "table",
      "combo"
    ],
    "type": "string"
  },
  "SheetComboSeriesType": {
    "enum": [
      "column",
      "line",
      "area",
      "stepped-area"
    ],
    "type": "string"
  },
  "SheetCreateRequest": {
    "additionalProperties": false,
    "properties": {
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellDto"
        },
        "type": "array"
      },
      "copyOf": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "layout": {
        "$ref": "#/components/schemas/SheetLayout"
      },
      "restore": {
        "const": true,
        "type": "boolean"
      },
      "tabId": {
        "type": "string"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "title"
    ],
    "type": "object"
  },
  "SheetDto": {
    "$ref": "#/components/schemas/SheetJson"
  },
  "SheetFileComment": {
    "additionalProperties": false,
    "description": "A comment a file holds (docs/specs/029-sheets/standard-mapping.md \"Comments in the file\"): its author by name.",
    "properties": {
      "assignee": {},
      "at": {
        "type": "number"
      },
      "author": {
        "type": "string"
      },
      "colour": {
        "type": "string"
      },
      "edited": {
        "type": "number"
      },
      "mentions": {
        "items": {},
        "type": "array"
      },
      "reactions": {
        "additionalProperties": {
          "items": {
            "type": "string"
          },
          "type": "array"
        },
        "type": "object"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "text",
      "at",
      "author"
    ],
    "type": "object"
  },
  "SheetFileThread": {
    "additionalProperties": false,
    "description": "A thread an opened file holds, anchored by the new sheet's row and column ids.",
    "properties": {
      "anchor": {
        "additionalProperties": false,
        "properties": {
          "c1": {
            "type": "string"
          },
          "c2": {
            "type": "string"
          },
          "r1": {
            "type": "string"
          },
          "r2": {
            "type": "string"
          }
        },
        "required": [
          "r1",
          "c1",
          "r2",
          "c2"
        ],
        "type": "object"
      },
      "comments": {
        "items": {
          "$ref": "#/components/schemas/SheetFileComment"
        },
        "type": "array"
      },
      "resolved": {
        "type": "boolean"
      }
    },
    "required": [
      "anchor",
      "resolved",
      "comments"
    ],
    "type": "object"
  },
  "SheetFilter": {
    "additionalProperties": false,
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "conds": {
        "additionalProperties": {
          "$ref": "#/components/schemas/FilterCondition"
        },
        "type": "object"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      }
    },
    "required": [
      "c1",
      "c2",
      "conds",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "SheetFilterView": {
    "additionalProperties": false,
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "conds": {
        "additionalProperties": {
          "$ref": "#/components/schemas/FilterCondition"
        },
        "type": "object"
      },
      "group": {
        "$ref": "#/components/schemas/FilterViewGroup"
      },
      "id": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "sort": {
        "items": {
          "$ref": "#/components/schemas/FilterViewSortKey"
        },
        "type": "array"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "c1",
      "c2",
      "conds",
      "id",
      "r1",
      "r2",
      "title"
    ],
    "type": "object"
  },
  "SheetHistoryTrimDto": {
    "additionalProperties": false,
    "description": "When, and why, the history was last trimmed: its cap, or a write too large to keep.",
    "properties": {
      "at": {
        "type": "number"
      },
      "why": {
        "enum": [
          "cap",
          "write_too_large"
        ],
        "type": "string"
      }
    },
    "required": [
      "at",
      "why"
    ],
    "type": "object"
  },
  "SheetImage": {
    "additionalProperties": false,
    "properties": {
      "alt": {
        "type": "string"
      },
      "at": {
        "$ref": "#/components/schemas/CellAnchor"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "imageId": {
        "type": "string"
      },
      "kind": {
        "const": "image",
        "type": "string"
      },
      "naturalHeight": {
        "type": "number"
      },
      "naturalWidth": {
        "type": "number"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "kind",
      "at",
      "width",
      "height",
      "imageId"
    ],
    "type": "object"
  },
  "SheetJson": {
    "additionalProperties": false,
    "properties": {
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellJson"
        },
        "type": "array"
      },
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "layout": {
        "$ref": "#/components/schemas/SheetLayout"
      },
      "rev": {
        "type": "number"
      },
      "tabId": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      },
      "updatedBy": {
        "$ref": "#/components/schemas/SheetPerson"
      }
    },
    "required": [
      "id",
      "tabId",
      "title",
      "layout",
      "cells",
      "rev",
      "createdAt",
      "updatedAt",
      "updatedBy"
    ],
    "type": "object"
  },
  "SheetLayout": {
    "additionalProperties": false,
    "properties": {
      "bands": {
        "items": {
          "$ref": "#/components/schemas/Banding"
        },
        "type": "array"
      },
      "cardTables": {
        "items": {
          "$ref": "#/components/schemas/CardTable"
        },
        "type": "array"
      },
      "colCollapsed": {
        "items": {
          "$ref": "#/components/schemas/GroupMark"
        },
        "type": "array"
      },
      "colDepth": {
        "additionalProperties": {
          "type": "number"
        },
        "type": "object"
      },
      "colSize": {
        "additionalProperties": {
          "type": "number"
        },
        "type": "object"
      },
      "colWidth": {
        "type": "number"
      },
      "cols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "controlsAfter": {
        "additionalProperties": false,
        "properties": {
          "c": {
            "const": true,
            "type": "boolean"
          },
          "r": {
            "const": true,
            "type": "boolean"
          }
        },
        "type": "object"
      },
      "filter": {
        "$ref": "#/components/schemas/SheetFilter"
      },
      "filterViews": {
        "items": {
          "$ref": "#/components/schemas/SheetFilterView"
        },
        "type": "array"
      },
      "formatRules": {
        "items": {
          "$ref": "#/components/schemas/FormatRule"
        },
        "type": "array"
      },
      "frozenCols": {
        "type": "number"
      },
      "frozenRows": {
        "type": "number"
      },
      "hidden": {
        "const": true,
        "type": "boolean"
      },
      "hiddenCols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "hiddenRows": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "merges": {
        "items": {
          "$ref": "#/components/schemas/IdRange"
        },
        "type": "array"
      },
      "names": {
        "items": {
          "$ref": "#/components/schemas/RangeName"
        },
        "type": "array"
      },
      "objects": {
        "items": {
          "$ref": "#/components/schemas/SheetObject"
        },
        "type": "array"
      },
      "print": {
        "$ref": "#/components/schemas/PrintSettings"
      },
      "protections": {
        "items": {
          "$ref": "#/components/schemas/Protection"
        },
        "type": "array"
      },
      "rowCollapsed": {
        "items": {
          "$ref": "#/components/schemas/GroupMark"
        },
        "type": "array"
      },
      "rowDepth": {
        "additionalProperties": {
          "type": "number"
        },
        "type": "object"
      },
      "rowHeight": {
        "type": "number"
      },
      "rowSize": {
        "additionalProperties": {
          "type": "number"
        },
        "type": "object"
      },
      "rows": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "rules": {
        "items": {
          "$ref": "#/components/schemas/ValidationRule"
        },
        "type": "array"
      },
      "setupPending": {
        "const": true,
        "type": "boolean"
      },
      "showGrid": {
        "const": false,
        "type": "boolean"
      },
      "showHeaders": {
        "const": false,
        "type": "boolean"
      },
      "tabColour": {
        "type": "string"
      },
      "tables": {
        "items": {
          "$ref": "#/components/schemas/SheetTable"
        },
        "type": "array"
      }
    },
    "required": [
      "rows",
      "cols"
    ],
    "type": "object"
  },
  "SheetMetricCell": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "type": "string"
      },
      "r": {
        "type": "string"
      }
    },
    "required": [
      "r",
      "c"
    ],
    "type": "object"
  },
  "SheetMetricContent": {
    "additionalProperties": false,
    "properties": {
      "cell": {
        "$ref": "#/components/schemas/SheetMetricCell"
      },
      "col": {
        "type": "string"
      },
      "documentId": {
        "type": "string"
      },
      "metric": {
        "$ref": "#/components/schemas/SheetMetricKind"
      },
      "sheetId": {
        "type": "string"
      },
      "stat": {
        "$ref": "#/components/schemas/SheetMetricStat"
      },
      "target": {
        "$ref": "#/components/schemas/SheetMetricCell"
      },
      "type": {
        "const": "sheet-metric",
        "type": "string"
      }
    },
    "required": [
      "type",
      "metric",
      "sheetId"
    ],
    "type": "object"
  },
  "SheetMetricKind": {
    "enum": [
      "figure",
      "summary",
      "trend"
    ],
    "type": "string"
  },
  "SheetMetricStat": {
    "enum": [
      "sum",
      "average",
      "min",
      "max",
      "count"
    ],
    "type": "string"
  },
  "SheetNoticeLinkDto": {
    "additionalProperties": false,
    "description": "What a spreadsheet email's signed link opens: GET, PUT and POST /api/notification-links/<token>.",
    "properties": {
      "documentName": {
        "type": "string"
      },
      "kind": {
        "const": "spreadsheet",
        "type": "string"
      },
      "rules": {
        "$ref": "#/components/schemas/NotificationRulesDto"
      }
    },
    "required": [
      "kind",
      "documentName",
      "rules"
    ],
    "type": "object"
  },
  "SheetObject": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/SheetChart"
      },
      {
        "$ref": "#/components/schemas/SheetPivot"
      },
      {
        "$ref": "#/components/schemas/SheetImage"
      },
      {
        "$ref": "#/components/schemas/SheetSlicer"
      }
    ]
  },
  "SheetPerson": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "name",
      "color"
    ],
    "type": "object"
  },
  "SheetPivot": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "additionalProperties": false,
        "properties": {
          "c": {
            "type": "string"
          },
          "r": {
            "type": "string"
          }
        },
        "required": [
          "r",
          "c"
        ],
        "type": "object"
      },
      "columns": {
        "items": {
          "$ref": "#/components/schemas/SheetPivotGroup"
        },
        "type": "array"
      },
      "filters": {
        "items": {
          "$ref": "#/components/schemas/SheetPivotFilter"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "const": "pivot",
        "type": "string"
      },
      "rows": {
        "items": {
          "$ref": "#/components/schemas/SheetPivotGroup"
        },
        "type": "array"
      },
      "source": {
        "$ref": "#/components/schemas/RuleSource"
      },
      "values": {
        "items": {
          "$ref": "#/components/schemas/SheetPivotValue"
        },
        "type": "array"
      },
      "valuesAsRows": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "kind",
      "at"
    ],
    "type": "object"
  },
  "SheetPivotFilter": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "type": "string"
          },
          "cond": {
            "$ref": "#/components/schemas/FilterCondition"
          },
          "formula": {
            "not": {}
          }
        },
        "required": [
          "col",
          "cond"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "type": "string"
          },
          "cond": {
            "not": {}
          },
          "formula": {
            "type": "string"
          }
        },
        "required": [
          "col",
          "formula"
        ],
        "type": "object"
      }
    ]
  },
  "SheetPivotGroup": {
    "additionalProperties": false,
    "properties": {
      "col": {
        "type": "string"
      },
      "desc": {
        "const": true,
        "type": "boolean"
      },
      "grouping": {
        "$ref": "#/components/schemas/PivotGrouping"
      },
      "repeat": {
        "const": true,
        "type": "boolean"
      },
      "sortBy": {
        "additionalProperties": false,
        "properties": {
          "item": {
            "items": {
              "type": "string"
            },
            "type": "array"
          },
          "value": {
            "type": "number"
          }
        },
        "required": [
          "value"
        ],
        "type": "object"
      },
      "totals": {
        "const": false,
        "type": "boolean"
      }
    },
    "required": [
      "col"
    ],
    "type": "object"
  },
  "SheetPivotValue": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "type": "string"
          },
          "formula": {
            "not": {}
          },
          "name": {
            "type": "string"
          },
          "showAs": {
            "$ref": "#/components/schemas/PivotShowAs"
          },
          "summary": {
            "$ref": "#/components/schemas/PivotSummary"
          }
        },
        "required": [
          "col",
          "summary"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "col": {
            "not": {}
          },
          "formula": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "showAs": {
            "$ref": "#/components/schemas/PivotShowAs"
          },
          "summary": {
            "$ref": "#/components/schemas/PivotCalcSummary"
          }
        },
        "required": [
          "formula",
          "summary",
          "name"
        ],
        "type": "object"
      }
    ]
  },
  "SheetResponse": {
    "additionalProperties": false,
    "properties": {
      "sheet": {
        "$ref": "#/components/schemas/SheetDto"
      }
    },
    "required": [
      "sheet"
    ],
    "type": "object"
  },
  "SheetRevertResponse": {
    "additionalProperties": false,
    "properties": {
      "changeset": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/SheetChangesetWritten"
          },
          {
            "type": "null"
          }
        ]
      },
      "kept": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "id": {
              "type": "string"
            },
            "reason": {
              "const": "changed",
              "type": "string"
            }
          },
          "required": [
            "id",
            "reason"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "lint": {
        "type": "null"
      },
      "reverted": {
        "type": "number"
      }
    },
    "required": [
      "changeset",
      "reverted",
      "kept",
      "lint"
    ],
    "type": "object"
  },
  "SheetSlicer": {
    "additionalProperties": false,
    "properties": {
      "at": {
        "$ref": "#/components/schemas/CellAnchor"
      },
      "col": {
        "type": "string"
      },
      "filter": {
        "$ref": "#/components/schemas/FilterCondition"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "const": "slicer",
        "type": "string"
      },
      "pivots": {
        "const": false,
        "type": "boolean"
      },
      "range": {
        "$ref": "#/components/schemas/IdRange"
      },
      "title": {
        "type": "string"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "kind",
      "at",
      "width",
      "height"
    ],
    "type": "object"
  },
  "SheetTable": {
    "additionalProperties": false,
    "properties": {
      "band": {
        "type": "string"
      },
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "filter": {
        "additionalProperties": {
          "$ref": "#/components/schemas/FilterCondition"
        },
        "type": "object"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "opts": {
        "additionalProperties": {
          "items": {
            "$ref": "#/components/schemas/DropdownOption"
          },
          "type": "array"
        },
        "type": "object"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "total": {
        "const": true,
        "type": "boolean"
      },
      "types": {
        "additionalProperties": {
          "$ref": "#/components/schemas/TableColumnType"
        },
        "type": "object"
      }
    },
    "required": [
      "c1",
      "c2",
      "id",
      "name",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "SheetThread": {
    "additionalProperties": false,
    "properties": {
      "anchor": {
        "$ref": "#/components/schemas/SheetThreadAnchor"
      },
      "comments": {
        "description": "Its first comment first.",
        "items": {
          "$ref": "#/components/schemas/OfficeComment"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "resolved": {
        "type": "boolean"
      },
      "sheetId": {
        "type": "string"
      },
      "v": {
        "description": "The thread's count of changes: a session keeps the highest it has seen.",
        "type": "number"
      }
    },
    "required": [
      "id",
      "sheetId",
      "anchor",
      "resolved",
      "comments",
      "v"
    ],
    "type": "object"
  },
  "SheetThreadAnchor": {
    "additionalProperties": false,
    "description": "A thread's anchor: a range by row and column ids, one cell when they meet.",
    "properties": {
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      }
    },
    "required": [
      "r1",
      "c1",
      "r2",
      "c2"
    ],
    "type": "object"
  },
  "SheetThreadOp": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "anchor": {
            "$ref": "#/components/schemas/SheetThreadAnchor"
          },
          "assignee": {
            "$ref": "#/components/schemas/CommentMention"
          },
          "comment": {
            "type": "string"
          },
          "id": {
            "type": "string"
          },
          "mentions": {
            "items": {
              "$ref": "#/components/schemas/CommentMention"
            },
            "type": "array"
          },
          "op": {
            "const": "start",
            "type": "string"
          },
          "text": {
            "type": "string"
          }
        },
        "required": [
          "anchor",
          "comment",
          "id",
          "op",
          "text"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "assignee": {
            "$ref": "#/components/schemas/CommentMention"
          },
          "id": {
            "type": "string"
          },
          "mentions": {
            "items": {
              "$ref": "#/components/schemas/CommentMention"
            },
            "type": "array"
          },
          "op": {
            "const": "reply",
            "type": "string"
          },
          "text": {
            "type": "string"
          },
          "thread": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "op",
          "text",
          "thread"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "assignee": {
            "$ref": "#/components/schemas/CommentMention"
          },
          "comment": {
            "type": "string"
          },
          "mentions": {
            "items": {
              "$ref": "#/components/schemas/CommentMention"
            },
            "type": "array"
          },
          "op": {
            "const": "edit",
            "type": "string"
          },
          "text": {
            "type": "string"
          },
          "thread": {
            "type": "string"
          }
        },
        "required": [
          "comment",
          "op",
          "text",
          "thread"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "comment": {
            "type": "string"
          },
          "op": {
            "const": "remove",
            "type": "string"
          },
          "thread": {
            "type": "string"
          }
        },
        "required": [
          "op",
          "thread",
          "comment"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "op": {
            "const": "resolve",
            "type": "string"
          },
          "resolved": {
            "type": "boolean"
          },
          "thread": {
            "type": "string"
          }
        },
        "required": [
          "op",
          "thread",
          "resolved"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "comment": {
            "type": "string"
          },
          "emoji": {
            "type": "string"
          },
          "on": {
            "type": "boolean"
          },
          "op": {
            "const": "react",
            "type": "string"
          },
          "thread": {
            "type": "string"
          }
        },
        "required": [
          "op",
          "thread",
          "comment",
          "emoji",
          "on"
        ],
        "type": "object"
      }
    ]
  },
  "SheetThreadRequest": {
    "additionalProperties": false,
    "description": "One thread op, as sent.",
    "properties": {
      "op": {
        "$ref": "#/components/schemas/SheetThreadOp"
      }
    },
    "required": [
      "op"
    ],
    "type": "object"
  },
  "SheetThreadResponse": {
    "additionalProperties": false,
    "description": "The thread after an op, or null once removed.",
    "properties": {
      "id": {
        "type": "string"
      },
      "thread": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/SheetThread"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "id",
      "thread"
    ],
    "type": "object"
  },
  "SheetThreadsFromFileRequest": {
    "additionalProperties": false,
    "description": "An opened file's threads for one sheet, a part of them at a time.",
    "properties": {
      "threads": {
        "items": {
          "$ref": "#/components/schemas/SheetFileThread"
        },
        "type": "array"
      }
    },
    "required": [
      "threads"
    ],
    "type": "object"
  },
  "SheetThreadsFromFileResponse": {
    "additionalProperties": false,
    "description": "How many of the part's threads were stored.",
    "properties": {
      "stored": {
        "type": "number"
      }
    },
    "required": [
      "stored"
    ],
    "type": "object"
  },
  "SheetThreadsResponse": {
    "additionalProperties": false,
    "description": "The workbook's threads, as a commenter reads them (none for a Viewer).",
    "properties": {
      "threads": {
        "items": {
          "$ref": "#/components/schemas/SheetThread"
        },
        "type": "array"
      }
    },
    "required": [
      "threads"
    ],
    "type": "object"
  },
  "SheetVersionCellDto": {
    "additionalProperties": false,
    "description": "A cell as it was: its input (as stored), its format and note; null where it was empty.",
    "properties": {
      "c": {
        "type": "string"
      },
      "r": {
        "type": "string"
      },
      "was": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "format": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "input": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "note": {
                "type": [
                  "string",
                  "null"
                ]
              }
            },
            "required": [
              "input",
              "format",
              "note"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "r",
      "c",
      "was"
    ],
    "type": "object"
  },
  "SheetVersionChangeDto": {
    "additionalProperties": false,
    "description": "A cell the version changed since the one before it, and the last to change it.",
    "properties": {
      "c": {
        "type": "string"
      },
      "editor": {
        "$ref": "#/components/schemas/VersionEditorDto"
      },
      "r": {
        "type": "string"
      },
      "sheetId": {
        "type": "string"
      }
    },
    "required": [
      "sheetId",
      "r",
      "c",
      "editor"
    ],
    "type": "object"
  },
  "SheetVersionDto": {
    "additionalProperties": false,
    "properties": {
      "editors": {
        "items": {
          "$ref": "#/components/schemas/VersionEditorDto"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "enum": [
          "automatic",
          "named"
        ],
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "restoredFrom": {
        "description": "The version a restore brought back, for one taken after a restore.",
        "type": [
          "string",
          "null"
        ]
      },
      "takenAt": {
        "type": "number"
      },
      "takenBy": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/VersionEditorDto"
          },
          {
            "type": "null"
          }
        ],
        "description": "The namer or restorer; null for an automatic version."
      }
    },
    "required": [
      "id",
      "kind",
      "name",
      "takenAt",
      "takenBy",
      "restoredFrom",
      "editors"
    ],
    "type": "object"
  },
  "SheetVersionListDto": {
    "additionalProperties": false,
    "properties": {
      "trimmed": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/SheetHistoryTrimDto"
          },
          {
            "type": "null"
          }
        ]
      },
      "versions": {
        "items": {
          "$ref": "#/components/schemas/SheetVersionDto"
        },
        "type": "array"
      }
    },
    "required": [
      "versions",
      "trimmed"
    ],
    "type": "object"
  },
  "SheetVersionNameBody": {
    "additionalProperties": false,
    "description": "The body that names a version or the current one; an empty name removes a version's name.",
    "properties": {
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "SheetVersionReadDto": {
    "additionalProperties": false,
    "properties": {
      "changes": {
        "items": {
          "$ref": "#/components/schemas/SheetVersionChangeDto"
        },
        "type": "array"
      },
      "shape": {
        "description": "Its sheets in tab order.",
        "items": {
          "additionalProperties": false,
          "properties": {
            "id": {
              "type": "string"
            },
            "tabId": {
              "type": "string"
            },
            "title": {
              "type": "string"
            }
          },
          "required": [
            "id",
            "tabId",
            "title"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "sheets": {
        "additionalProperties": {
          "$ref": "#/components/schemas/SheetVersionSheetDto"
        },
        "type": "object"
      },
      "version": {
        "$ref": "#/components/schemas/SheetVersionDto"
      },
      "workbook": {
        "additionalProperties": false,
        "description": "The workbook's settings and named functions as they were (JSON), where they differ now.",
        "properties": {
          "functions": {
            "type": [
              "string",
              "null"
            ]
          },
          "settings": {
            "type": "string"
          }
        },
        "required": [
          "settings",
          "functions"
        ],
        "type": "object"
      }
    },
    "required": [
      "version",
      "shape",
      "sheets",
      "changes"
    ],
    "type": "object"
  },
  "SheetVersionRestoreDto": {
    "additionalProperties": false,
    "description": "A restore: the version of the result, and the one taken just before it (what Undo restores, D550).",
    "properties": {
      "before": {
        "$ref": "#/components/schemas/SheetVersionDto"
      },
      "version": {
        "$ref": "#/components/schemas/SheetVersionDto"
      }
    },
    "required": [
      "version",
      "before"
    ],
    "type": "object"
  },
  "SheetVersionSheetDto": {
    "additionalProperties": false,
    "description": "One sheet of a version, where it differs from the sheet now.",
    "properties": {
      "absent": {
        "const": true,
        "description": "The sheet did not exist at the version.",
        "type": "boolean"
      },
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetVersionCellDto"
        },
        "type": "array"
      },
      "cols": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "gone": {
        "const": true,
        "description": "It was deleted for good since, and cannot be shown.",
        "type": "boolean"
      },
      "layout": {
        "description": "Its layout as it was (JSON, without its order).",
        "type": "string"
      },
      "rev": {
        "description": "Its rev now: a browser holding another reads the sheet again first.",
        "type": "number"
      },
      "rows": {
        "description": "Its row and column order as it was, each whole, where it changed since.",
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "stored": {
        "$ref": "#/components/schemas/SheetDto",
        "description": "Deleted since but still stored: the sheet as stored, which the delta is laid over, as the browser holds it not."
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "rev",
      "cells"
    ],
    "type": "object"
  },
  "SheetVersionWriteDto": {
    "additionalProperties": false,
    "description": "A name or a version of now: the version as it now stands.",
    "properties": {
      "version": {
        "$ref": "#/components/schemas/SheetVersionDto"
      }
    },
    "required": [
      "version"
    ],
    "type": "object"
  },
  "SheetWrite": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "cells": {
            "items": {
              "$ref": "#/components/schemas/CellChange"
            },
            "type": "array"
          },
          "kind": {
            "const": "cells",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "cells"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "cells": {
            "items": {
              "$ref": "#/components/schemas/CellChange"
            },
            "type": "array"
          },
          "changes": {
            "items": {
              "$ref": "#/components/schemas/LayoutChange"
            },
            "type": "array"
          },
          "kind": {
            "const": "layout",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "changes"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "title",
            "type": "string"
          },
          "title": {
            "type": "string"
          }
        },
        "required": [
          "kind",
          "title"
        ],
        "type": "object"
      }
    ]
  },
  "SheetWriteRequest": {
    "additionalProperties": false,
    "properties": {
      "unchecked": {
        "type": "boolean"
      },
      "undo": {
        "type": "boolean"
      },
      "wid": {
        "type": "string"
      },
      "write": {
        "$ref": "#/components/schemas/SheetWrite"
      }
    },
    "required": [
      "write"
    ],
    "type": "object"
  },
  "SheetWriteResponse": {
    "additionalProperties": false,
    "properties": {
      "applied": {
        "$ref": "#/components/schemas/SheetWrite"
      },
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellDto"
        },
        "type": "array"
      },
      "rev": {
        "type": "number"
      }
    },
    "required": [
      "applied",
      "rev",
      "cells"
    ],
    "type": "object"
  },
  "SheetsResponse": {
    "additionalProperties": false,
    "properties": {
      "sheets": {
        "items": {
          "$ref": "#/components/schemas/SheetDto"
        },
        "type": "array"
      },
      "workbook": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/WorkbookRecord"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "sheets"
    ],
    "type": "object"
  },
  "ShowSelectedView": {
    "additionalProperties": false,
    "properties": {
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "selected": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "container": {
              "anyOf": [
                {
                  "additionalProperties": false,
                  "properties": {
                    "kind": {
                      "type": "string"
                    },
                    "label": {
                      "type": [
                        "string",
                        "null"
                      ]
                    },
                    "ref": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "ref",
                    "kind",
                    "label"
                  ],
                  "type": "object"
                },
                {
                  "type": "null"
                }
              ]
            },
            "fields": {
              "additionalProperties": {},
              "type": "object"
            },
            "incoming": {
              "items": {
                "$ref": "#/components/schemas/ViewEdgeJson"
              },
              "type": "array"
            },
            "kind": {
              "type": "string"
            },
            "omitted": {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            "outgoing": {
              "items": {
                "$ref": "#/components/schemas/ViewEdgeJson"
              },
              "type": "array"
            },
            "ref": {
              "type": "string"
            }
          },
          "required": [
            "ref",
            "kind",
            "container",
            "fields",
            "incoming",
            "outgoing",
            "omitted"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "header",
      "selected"
    ],
    "type": "object"
  },
  "ShowView": {
    "additionalProperties": false,
    "properties": {
      "container": {
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "kind": {
                "type": "string"
              },
              "label": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "ref": {
                "type": "string"
              }
            },
            "required": [
              "ref",
              "kind",
              "label"
            ],
            "type": "object"
          },
          {
            "type": "null"
          }
        ]
      },
      "fields": {
        "additionalProperties": {},
        "type": "object"
      },
      "header": {
        "$ref": "#/components/schemas/ViewHeader"
      },
      "incoming": {
        "items": {
          "$ref": "#/components/schemas/ViewEdgeJson"
        },
        "type": "array"
      },
      "kind": {
        "type": "string"
      },
      "omitted": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "outgoing": {
        "items": {
          "$ref": "#/components/schemas/ViewEdgeJson"
        },
        "type": "array"
      },
      "ref": {
        "type": "string"
      }
    },
    "required": [
      "header",
      "ref",
      "kind",
      "container",
      "fields",
      "incoming",
      "outgoing",
      "omitted"
    ],
    "type": "object"
  },
  "SignInMethod": {
    "enum": [
      "google",
      "email-code"
    ],
    "type": "string"
  },
  "SimplifiedFeature": {
    "enum": [
      "colours",
      "chips",
      "multi",
      "checkboxes"
    ],
    "type": "string"
  },
  "SpreadsheetTheme": {
    "additionalProperties": false,
    "description": "A theme: the catalogue's by its id, or a customised one (`custom`).",
    "properties": {
      "colours": {
        "$ref": "#/components/schemas/ThemeColours"
      },
      "font": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "name",
      "font",
      "colours"
    ],
    "type": "object"
  },
  "StackAlign": {
    "enum": [
      "start",
      "center",
      "end"
    ],
    "type": "string"
  },
  "StackDirection": {
    "enum": [
      "row",
      "column",
      "grid"
    ],
    "type": "string"
  },
  "StarterId": {
    "enum": [
      "blank",
      "bug-report",
      "feedback",
      "feature-request",
      "rsvp",
      "job-application",
      "contact"
    ],
    "type": "string"
  },
  "StatItem": {
    "additionalProperties": false,
    "properties": {
      "caption": {
        "type": "string"
      },
      "value": {
        "type": "string"
      }
    },
    "required": [
      "value",
      "caption"
    ],
    "type": "object"
  },
  "StickyAnimation": {
    "enum": [
      "flutter",
      "sway",
      "peel",
      "lift",
      "wiggle",
      "drop",
      "slap",
      "pulse",
      "glow",
      "highlight"
    ],
    "type": "string"
  },
  "StickyElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "addedBy": {
        "type": "string"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "esAnswer": {
        "type": "string"
      },
      "esChanges": {
        "items": {
          "$ref": "#/components/schemas/EsNoteChange"
        },
        "type": "array"
      },
      "esDraft": {
        "const": true,
        "type": "boolean"
      },
      "esKind": {
        "$ref": "#/components/schemas/EventStormingNoteKind"
      },
      "esPivotal": {
        "const": true,
        "type": "boolean"
      },
      "esSuggestion": {
        "$ref": "#/components/schemas/EsSuggestion"
      },
      "fillColor": {
        "type": "string"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "fixedSize": {
        "type": "boolean"
      },
      "font": {
        "type": "string"
      },
      "headerFill": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "penTextColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "richText": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "rotation": {
        "type": "number"
      },
      "shadow": {
        "$ref": "#/components/schemas/ElementShadow"
      },
      "strokeColor": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textAnimation": {
        "$ref": "#/components/schemas/TextAnimation"
      },
      "textAnimationRepeat": {
        "type": "boolean"
      },
      "textAnimationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "sticky",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "StoredAt": {
    "additionalProperties": false,
    "description": "An item's anchor in the model: its sheet's id, its cell's row and column ids.",
    "properties": {
      "c": {
        "type": "string"
      },
      "r": {
        "type": "string"
      },
      "sheet": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "StoredFormula": {
    "additionalProperties": false,
    "properties": {
      "c": {
        "$ref": "#/components/schemas/CachedValue"
      },
      "r": {
        "items": {
          "$ref": "#/components/schemas/StoredRef"
        },
        "type": "array"
      },
      "t": {
        "type": "string"
      }
    },
    "required": [
      "t",
      "r"
    ],
    "type": "object"
  },
  "StoredRef": {
    "additionalProperties": false,
    "properties": {
      "a": {
        "type": "number"
      },
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "open": {
        "enum": [
          "r",
          "c"
        ],
        "type": "string"
      },
      "p": {
        "items": {
          "type": "number"
        },
        "maxItems": 4,
        "minItems": 4,
        "type": "array"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "s": {
        "type": "string"
      },
      "spill": {
        "const": true,
        "type": "boolean"
      },
      "st": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "ta": {
        "type": "number"
      },
      "tc1": {
        "type": "string"
      },
      "tc2": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "StormAskRequest": {
    "additionalProperties": false,
    "properties": {
      "lanes": {
        "type": "number"
      },
      "scope": {
        "$ref": "#/components/schemas/StormAskScope"
      },
      "tab": {
        "additionalProperties": false,
        "properties": {
          "elements": {
            "items": {
              "$ref": "#/components/schemas/Element"
            },
            "type": "array"
          },
          "esAbout": {
            "type": "string"
          },
          "esDeclined": {
            "items": {
              "$ref": "#/components/schemas/EsDeclined"
            },
            "type": "array"
          },
          "id": {
            "type": "string"
          },
          "kind": {
            "type": "string"
          },
          "layers": {
            "items": {
              "$ref": "#/components/schemas/Layer"
            },
            "type": "array"
          },
          "name": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "name",
          "elements"
        ],
        "type": "object"
      },
      "topic": {
        "type": "string"
      }
    },
    "required": [
      "topic",
      "scope",
      "tab"
    ],
    "type": "object"
  },
  "StormAskResponse": {
    "additionalProperties": false,
    "properties": {
      "added": {
        "items": {
          "$ref": "#/components/schemas/Element"
        },
        "type": "array"
      },
      "changes": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "change": {
              "$ref": "#/components/schemas/EsNoteChange"
            },
            "note": {
              "$ref": "#/components/schemas/ElementId"
            }
          },
          "required": [
            "note",
            "change"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "dropped": {
        "type": "number"
      },
      "folded": {
        "enum": [
          true,
          "fits",
          "no_arrangement"
        ],
        "type": [
          "boolean",
          "string"
        ]
      },
      "lines": {
        "type": "number"
      },
      "names": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "by": {
              "type": "string"
            },
            "contexts": {
              "items": {
                "$ref": "#/components/schemas/ElementId"
              },
              "type": "array"
            },
            "name": {
              "type": "string"
            },
            "reason": {
              "type": "string"
            }
          },
          "required": [
            "contexts",
            "name"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "added",
      "names",
      "changes",
      "lines",
      "dropped"
    ],
    "type": "object"
  },
  "StormAskScope": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "board",
            "type": "string"
          }
        },
        "required": [
          "type"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "ids": {
            "items": {
              "$ref": "#/components/schemas/ElementId"
            },
            "type": "array"
          },
          "type": {
            "const": "notes",
            "type": "string"
          }
        },
        "required": [
          "type",
          "ids"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "id": {
            "$ref": "#/components/schemas/ElementId"
          },
          "type": {
            "const": "context",
            "type": "string"
          }
        },
        "required": [
          "type",
          "id"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "ids": {
            "items": {
              "$ref": "#/components/schemas/ElementId"
            },
            "type": "array"
          },
          "type": {
            "const": "contexts",
            "type": "string"
          }
        },
        "required": [
          "type",
          "ids"
        ],
        "type": "object"
      }
    ]
  },
  "SwimlaneBy": {
    "enum": [
      "none",
      "assignee",
      "type",
      "priority",
      "status",
      "field"
    ],
    "type": "string"
  },
  "Tab": {
    "additionalProperties": false,
    "properties": {
      "articles": {
        "additionalProperties": {
          "$ref": "#/components/schemas/ArticleFlow"
        },
        "type": "object"
      },
      "backgroundAnimationSpeed": {
        "type": "number"
      },
      "backgroundColor": {
        "type": "string"
      },
      "backgroundOpacity": {
        "type": "number"
      },
      "backgroundPattern": {
        "$ref": "#/components/schemas/BackgroundPattern"
      },
      "backgroundPatternScale": {
        "type": "number"
      },
      "blob": {
        "$ref": "#/components/schemas/BlobKey"
      },
      "customColours": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "dashboard": {
        "$ref": "#/components/schemas/DashboardLayout"
      },
      "defaultTextSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "drawingOf": {
        "$ref": "#/components/schemas/TabId"
      },
      "elements": {
        "items": {
          "$ref": "#/components/schemas/Element"
        },
        "type": "array"
      },
      "esAbout": {
        "type": "string"
      },
      "esDeclined": {
        "items": {
          "$ref": "#/components/schemas/EsDeclined"
        },
        "type": "array"
      },
      "esLanesSettled": {
        "type": "boolean"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "folder": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "form": {
        "$ref": "#/components/schemas/FormDefinition"
      },
      "format": {
        "$ref": "#/components/schemas/TextDocumentFormat"
      },
      "id": {
        "$ref": "#/components/schemas/TabId"
      },
      "kind": {
        "$ref": "#/components/schemas/TabKind"
      },
      "layers": {
        "items": {
          "$ref": "#/components/schemas/Layer"
        },
        "type": "array"
      },
      "locked": {
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "opensIn": {
        "$ref": "#/components/schemas/EditorMode"
      },
      "pageOrientation": {
        "$ref": "#/components/schemas/PageOrientation"
      },
      "pages": {
        "items": {
          "$ref": "#/components/schemas/Page"
        },
        "type": "array"
      },
      "pagesRetired": {
        "$ref": "#/components/schemas/PagesRetired"
      },
      "patternColor": {
        "type": "string"
      },
      "size": {
        "type": "number"
      },
      "tagColours": {
        "items": {
          "$ref": "#/components/schemas/TagColour"
        },
        "type": "array"
      },
      "templateChosen": {
        "type": "boolean"
      },
      "theme": {
        "type": "string"
      },
      "timer": {
        "$ref": "#/components/schemas/TabTimer"
      },
      "vote": {
        "$ref": "#/components/schemas/TabVote"
      },
      "workshop": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "name",
      "elements"
    ],
    "type": "object"
  },
  "TabId": {
    "type": "string"
  },
  "TabKind": {
    "enum": [
      "diagram",
      "event-storming",
      "board",
      "sheet",
      "dashboard",
      "form",
      "text-document",
      "pdf"
    ],
    "type": "string"
  },
  "TabOpening": {
    "enum": [
      "draw",
      "diagram",
      "workshop",
      "plan"
    ],
    "type": "string"
  },
  "TabRecord": {
    "additionalProperties": false,
    "properties": {
      "articles": {
        "additionalProperties": {
          "$ref": "#/components/schemas/ArticleFlow"
        },
        "type": "object"
      },
      "backgroundAnimationSpeed": {
        "type": "number"
      },
      "backgroundColor": {
        "type": "string"
      },
      "backgroundOpacity": {
        "type": "number"
      },
      "backgroundPattern": {
        "$ref": "#/components/schemas/BackgroundPattern"
      },
      "backgroundPatternScale": {
        "type": "number"
      },
      "blob": {
        "$ref": "#/components/schemas/BlobKey"
      },
      "customColours": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "dashboard": {
        "$ref": "#/components/schemas/DashboardLayout"
      },
      "defaultTextSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "documentId": {
        "type": "string"
      },
      "drawingOf": {
        "$ref": "#/components/schemas/TabId"
      },
      "elements": {
        "items": {
          "$ref": "#/components/schemas/Element"
        },
        "type": "array"
      },
      "esAbout": {
        "type": "string"
      },
      "esDeclined": {
        "items": {
          "$ref": "#/components/schemas/EsDeclined"
        },
        "type": "array"
      },
      "esLanesSettled": {
        "type": "boolean"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "folder": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "form": {
        "$ref": "#/components/schemas/FormDefinition"
      },
      "format": {
        "$ref": "#/components/schemas/TextDocumentFormat"
      },
      "id": {
        "$ref": "#/components/schemas/TabId"
      },
      "kind": {
        "$ref": "#/components/schemas/TabKind"
      },
      "layers": {
        "items": {
          "$ref": "#/components/schemas/Layer"
        },
        "type": "array"
      },
      "locked": {
        "type": "boolean"
      },
      "name": {
        "type": "string"
      },
      "opensIn": {
        "$ref": "#/components/schemas/EditorMode"
      },
      "orderIndex": {
        "type": "number"
      },
      "pageOrientation": {
        "$ref": "#/components/schemas/PageOrientation"
      },
      "pages": {
        "items": {
          "$ref": "#/components/schemas/Page"
        },
        "type": "array"
      },
      "pagesRetired": {
        "$ref": "#/components/schemas/PagesRetired"
      },
      "patternColor": {
        "type": "string"
      },
      "rev": {
        "type": "number"
      },
      "size": {
        "type": "number"
      },
      "tagColours": {
        "items": {
          "$ref": "#/components/schemas/TagColour"
        },
        "type": "array"
      },
      "templateChosen": {
        "type": "boolean"
      },
      "theme": {
        "type": "string"
      },
      "timer": {
        "$ref": "#/components/schemas/TabTimer"
      },
      "updatedAt": {
        "type": "number"
      },
      "vote": {
        "$ref": "#/components/schemas/TabVote"
      },
      "workshop": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "documentId",
      "elements",
      "id",
      "name",
      "orderIndex",
      "rev",
      "updatedAt"
    ],
    "type": "object"
  },
  "TabSaveRecord": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "id": {
        "$ref": "#/components/schemas/TabId"
      },
      "name": {
        "type": "string"
      },
      "orderIndex": {
        "type": "number"
      },
      "rev": {
        "type": "number"
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "name",
      "documentId",
      "orderIndex",
      "updatedAt",
      "rev"
    ],
    "type": "object"
  },
  "TabSummary": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "drawingOf": {
        "type": "string"
      },
      "folder": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/TabKind"
      },
      "name": {
        "type": "string"
      },
      "orderIndex": {
        "type": "number"
      },
      "outOfScope": {
        "const": true,
        "type": "boolean"
      },
      "rev": {
        "type": "number"
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "documentId",
      "name",
      "orderIndex",
      "updatedAt"
    ],
    "type": "object"
  },
  "TabTimer": {
    "additionalProperties": false,
    "properties": {
      "anchorAt": {
        "type": "number"
      },
      "durationMs": {
        "type": "number"
      },
      "frozenMs": {
        "type": "number"
      },
      "mode": {
        "$ref": "#/components/schemas/TimerMode"
      },
      "running": {
        "type": "boolean"
      },
      "startedAt": {
        "type": "number"
      }
    },
    "required": [
      "mode",
      "running"
    ],
    "type": "object"
  },
  "TabVote": {
    "additionalProperties": false,
    "properties": {
      "active": {
        "type": "boolean"
      },
      "hideCounts": {
        "type": "boolean"
      },
      "hideCursors": {
        "type": "boolean"
      },
      "onePerElement": {
        "type": "boolean"
      },
      "revealed": {
        "type": "boolean"
      },
      "reviewIndex": {
        "type": "number"
      },
      "round": {
        "type": "string"
      },
      "startedBy": {
        "type": "string"
      },
      "voteLayerId": {
        "type": "string"
      },
      "votes": {
        "additionalProperties": {
          "items": {
            "type": "string"
          },
          "type": "array"
        },
        "type": "object"
      },
      "votesPerPerson": {
        "type": "number"
      }
    },
    "required": [
      "active",
      "revealed",
      "votesPerPerson",
      "votes"
    ],
    "type": "object"
  },
  "TableAnimation": {
    "enum": [
      "rows",
      "columns",
      "cells",
      "scan",
      "sweep",
      "header",
      "pulse",
      "glow"
    ],
    "type": "string"
  },
  "TableCellStyle": {
    "additionalProperties": false,
    "properties": {
      "alignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "bg": {
        "type": "string"
      },
      "bold": {
        "type": "boolean"
      },
      "italic": {
        "type": "boolean"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "textColor": {
        "type": "string"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "underline": {
        "type": "boolean"
      }
    },
    "type": "object"
  },
  "TableColumnType": {
    "description": "A column's type; a column with none is None (data-tools.md \"Tables\").",
    "enum": [
      "text",
      "number",
      "percent",
      "currency",
      "date",
      "time",
      "dateTime",
      "dropdown",
      "checkbox"
    ],
    "type": "string"
  },
  "TableElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "cellStyles": {
        "items": {
          "items": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/TableCellStyle"
              },
              {
                "type": "null"
              }
            ]
          },
          "type": "array"
        },
        "type": "array"
      },
      "cells": {
        "items": {
          "items": {
            "type": "string"
          },
          "type": "array"
        },
        "type": "array"
      },
      "colWidths": {
        "items": {
          "type": [
            "number",
            "null"
          ]
        },
        "type": "array"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "font": {
        "type": "string"
      },
      "headerColumn": {
        "type": "boolean"
      },
      "headerFill": {
        "type": "string"
      },
      "headerRow": {
        "type": "boolean"
      },
      "headerTextColor": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "rotation": {
        "type": "number"
      },
      "rowHeights": {
        "items": {
          "type": [
            "number",
            "null"
          ]
        },
        "type": "array"
      },
      "strokeColor": {
        "type": "string"
      },
      "strokeStyle": {
        "$ref": "#/components/schemas/BorderStyle"
      },
      "strokeWidth": {
        "$ref": "#/components/schemas/BorderStroke"
      },
      "tablePreset": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textAnimation": {
        "$ref": "#/components/schemas/TextAnimation"
      },
      "textAnimationRepeat": {
        "type": "boolean"
      },
      "textAnimationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "table",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      },
      "zebra": {
        "type": "boolean"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height",
      "cells"
    ],
    "type": "object"
  },
  "TagColour": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": "string"
      },
      "tag": {
        "type": "string"
      }
    },
    "required": [
      "tag",
      "color"
    ],
    "type": "object"
  },
  "Team": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "organisation": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "name",
      "organisation",
      "createdAt",
      "updatedAt"
    ],
    "type": "object"
  },
  "TeamInvite": {
    "additionalProperties": false,
    "properties": {
      "invitedAt": {
        "type": "number"
      },
      "memberCount": {
        "type": "number"
      },
      "memberId": {
        "type": "string"
      },
      "team": {
        "$ref": "#/components/schemas/Team"
      }
    },
    "required": [
      "memberId",
      "team",
      "memberCount",
      "invitedAt"
    ],
    "type": "object"
  },
  "TeamInviteDecline": {
    "additionalProperties": false,
    "properties": {
      "status": {
        "$ref": "#/components/schemas/TeamMemberStatus"
      },
      "teamName": {
        "type": "string"
      }
    },
    "required": [
      "teamName",
      "status"
    ],
    "type": "object"
  },
  "TeamInviteLink": {
    "additionalProperties": false,
    "properties": {
      "expiresAt": {
        "type": "number"
      },
      "token": {
        "type": "string"
      }
    },
    "required": [
      "token",
      "expiresAt"
    ],
    "type": "object"
  },
  "TeamInviteLinkInfo": {
    "additionalProperties": false,
    "properties": {
      "alreadyMember": {
        "type": "boolean"
      },
      "memberCount": {
        "type": "number"
      },
      "team": {
        "$ref": "#/components/schemas/Team"
      }
    },
    "required": [
      "team",
      "memberCount",
      "alreadyMember"
    ],
    "type": "object"
  },
  "TeamListItem": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "memberCount": {
        "type": "number"
      },
      "myRole": {
        "$ref": "#/components/schemas/TeamRole"
      },
      "name": {
        "type": "string"
      },
      "organisation": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "number"
      }
    },
    "required": [
      "createdAt",
      "id",
      "memberCount",
      "myRole",
      "name",
      "organisation",
      "updatedAt"
    ],
    "type": "object"
  },
  "TeamMember": {
    "additionalProperties": false,
    "properties": {
      "createdAt": {
        "type": "number"
      },
      "email": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "pictureUrl": {
        "type": [
          "string",
          "null"
        ]
      },
      "role": {
        "$ref": "#/components/schemas/TeamRole"
      },
      "status": {
        "$ref": "#/components/schemas/TeamMemberStatus"
      },
      "teamId": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      },
      "userId": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "id",
      "teamId",
      "userId",
      "email",
      "role",
      "status",
      "name",
      "pictureUrl",
      "createdAt",
      "updatedAt"
    ],
    "type": "object"
  },
  "TeamMemberStatus": {
    "enum": [
      "invited",
      "joined",
      "declined",
      "expired"
    ],
    "type": "string"
  },
  "TeamRole": {
    "enum": [
      "admin",
      "member"
    ],
    "type": "string"
  },
  "TelemetryAction": {
    "enum": [
      "Created",
      "Deleted",
      "Added",
      "Removed",
      "Shared",
      "Joined",
      "Declined",
      "Used",
      "Changed",
      "Exported",
      "Locked",
      "Unlocked",
      "Grouped",
      "Ungrouped",
      "Duplicated",
      "Renamed",
      "Reordered",
      "Linked",
      "Unlinked",
      "Resolved",
      "Unresolved",
      "Mentioned",
      "Notified",
      "Imported",
      "Aligned",
      "Undone",
      "Redone",
      "Cleared",
      "Loaded",
      "Opened",
      "Searched",
      "Selected",
      "Toggled",
      "Zoomed",
      "Moved",
      "Closed",
      "Copied",
      "Reverted",
      "SignedIn",
      "SignedUp",
      "SignedOut",
      "Started",
      "Ended",
      "Revealed",
      "Voted",
      "View",
      "Helpful",
      "Unhelpful",
      "Returned",
      "Restored",
      "Applied",
      "Conflicted",
      "Present",
      "Held",
      "Viewed",
      "Sent",
      "Completed",
      "Api",
      "Client",
      "Warning",
      "Reported",
      "Measured",
      "Converted"
    ],
    "type": "string"
  },
  "TelemetryCategory": {
    "enum": [
      "Document",
      "Element",
      "Tab",
      "Theme",
      "Canvas",
      "Template",
      "Comment",
      "Note",
      "Action",
      "Search",
      "UI",
      "Folder",
      "Layer",
      "Session",
      "Facilitator",
      "AI",
      "Team",
      "Participant",
      "Help",
      "Token",
      "Mcp",
      "Cli",
      "Email",
      "Error",
      "Timeline",
      "Home",
      "Activity",
      "Page",
      "Cta",
      "Trash",
      "Draw",
      "Editor",
      "Drive",
      "Explorer",
      "Agent",
      "Plan",
      "Sheet",
      "Spreadsheet",
      "Pdf",
      "Form",
      "Feedback",
      "Timing"
    ],
    "type": "string"
  },
  "TelemetryCount": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "type": "string"
      },
      "category": {
        "type": "string"
      },
      "count": {
        "type": "number"
      },
      "type": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "category",
      "action",
      "type",
      "count"
    ],
    "type": "object"
  },
  "TelemetryDaily": {
    "additionalProperties": false,
    "properties": {
      "byCategory": {
        "additionalProperties": {
          "items": {
            "type": "number"
          },
          "type": "array"
        },
        "type": "object"
      },
      "byMetric": {
        "additionalProperties": {
          "items": {
            "type": "number"
          },
          "type": "array"
        },
        "type": "object"
      },
      "days": {
        "items": {
          "type": "number"
        },
        "type": "array"
      },
      "totals": {
        "items": {
          "type": "number"
        },
        "type": "array"
      }
    },
    "required": [
      "days",
      "totals",
      "byCategory",
      "byMetric"
    ],
    "type": "object"
  },
  "TelemetryEvent": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/TelemetryAction"
      },
      "category": {
        "$ref": "#/components/schemas/TelemetryCategory"
      },
      "type": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "category",
      "action"
    ],
    "type": "object"
  },
  "TelemetrySummary": {
    "additionalProperties": false,
    "properties": {
      "daily": {
        "$ref": "#/components/schemas/TelemetryDaily"
      },
      "enabled": {
        "type": "boolean"
      },
      "generatedAt": {
        "type": "number"
      },
      "previousWindows": {
        "additionalProperties": false,
        "properties": {
          "last30": {
            "$ref": "#/components/schemas/TelemetryWindow"
          },
          "last7": {
            "$ref": "#/components/schemas/TelemetryWindow"
          },
          "today": {
            "$ref": "#/components/schemas/TelemetryWindow"
          }
        },
        "required": [
          "today",
          "last7",
          "last30"
        ],
        "type": "object"
      },
      "windows": {
        "additionalProperties": false,
        "properties": {
          "last30": {
            "$ref": "#/components/schemas/TelemetryWindow"
          },
          "last7": {
            "$ref": "#/components/schemas/TelemetryWindow"
          },
          "today": {
            "$ref": "#/components/schemas/TelemetryWindow"
          }
        },
        "required": [
          "today",
          "last7",
          "last30"
        ],
        "type": "object"
      }
    },
    "required": [
      "enabled",
      "generatedAt",
      "windows"
    ],
    "type": "object"
  },
  "TelemetryWindow": {
    "additionalProperties": false,
    "properties": {
      "rows": {
        "items": {
          "$ref": "#/components/schemas/TelemetryCount"
        },
        "type": "array"
      },
      "total": {
        "type": "number"
      }
    },
    "required": [
      "total",
      "rows"
    ],
    "type": "object"
  },
  "TemplateCatalogueResponse": {
    "additionalProperties": false,
    "properties": {
      "categories": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "description": {
              "type": "string"
            },
            "id": {
              "type": "string"
            },
            "label": {
              "type": "string"
            }
          },
          "required": [
            "id",
            "label",
            "description"
          ],
          "type": "object"
        },
        "type": "array"
      },
      "templates": {
        "items": {
          "additionalProperties": false,
          "properties": {
            "category": {
              "type": "string"
            },
            "description": {
              "type": "string"
            },
            "kind": {
              "type": "string"
            },
            "title": {
              "type": "string"
            }
          },
          "required": [
            "kind",
            "title",
            "description",
            "category"
          ],
          "type": "object"
        },
        "type": "array"
      }
    },
    "required": [
      "categories",
      "templates"
    ],
    "type": "object"
  },
  "TemplateFamily": {
    "enum": [
      "retrospective",
      "kanban"
    ],
    "type": "string"
  },
  "TextAlignX": {
    "enum": [
      "left",
      "center",
      "right"
    ],
    "type": "string"
  },
  "TextAlignY": {
    "enum": [
      "top",
      "middle",
      "bottom"
    ],
    "type": "string"
  },
  "TextAnimation": {
    "enum": [
      "typewriter",
      "words",
      "cascade",
      "focus",
      "scramble",
      "highlighter",
      "underline",
      "wave",
      "shine",
      "flicker",
      "rainbow",
      "glow",
      "bounce",
      "float"
    ],
    "type": "string"
  },
  "TextDocumentFormat": {
    "enum": [
      "odf",
      "ooxml"
    ],
    "type": "string"
  },
  "TextDocumentLastEditDto": {
    "additionalProperties": false,
    "description": "When the tab's newest update was stored, and who sent it (an unrecorded sender: key, name and colour null).",
    "properties": {
      "at": {
        "type": "number"
      },
      "editor": {
        "$ref": "#/components/schemas/VersionEditorDto"
      }
    },
    "required": [
      "at",
      "editor"
    ],
    "type": "object"
  },
  "TextDocumentPagePreview": {
    "additionalProperties": false,
    "properties": {
      "height": {
        "type": "number"
      },
      "number": {
        "type": "number"
      },
      "svg": {
        "type": "string"
      },
      "width": {
        "type": "number"
      }
    },
    "required": [
      "number",
      "width",
      "height",
      "svg"
    ],
    "type": "object"
  },
  "TextDocumentPagePreviewsResponse": {
    "additionalProperties": false,
    "properties": {
      "approximate": {
        "const": true,
        "type": "boolean"
      },
      "pageCount": {
        "type": "number"
      },
      "pages": {
        "items": {
          "$ref": "#/components/schemas/TextDocumentPagePreview"
        },
        "type": "array"
      }
    },
    "required": [
      "pages",
      "pageCount",
      "approximate"
    ],
    "type": "object"
  },
  "TextDocumentVersionDto": {
    "additionalProperties": false,
    "properties": {
      "editors": {
        "items": {
          "$ref": "#/components/schemas/VersionEditorDto"
        },
        "type": "array"
      },
      "id": {
        "type": "string"
      },
      "kind": {
        "enum": [
          "automatic",
          "named"
        ],
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "restoredFrom": {
        "description": "The version a restore brought back, for one taken after a restore.",
        "type": [
          "string",
          "null"
        ]
      },
      "takenAt": {
        "type": "number"
      },
      "takenBy": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/VersionEditorDto"
          },
          {
            "type": "null"
          }
        ],
        "description": "The namer or restorer; null for an automatic version."
      }
    },
    "required": [
      "id",
      "kind",
      "name",
      "takenAt",
      "takenBy",
      "restoredFrom",
      "editors"
    ],
    "type": "object"
  },
  "TextDocumentVersionListDto": {
    "additionalProperties": false,
    "description": "The versions, newest first, and the tab's last edit (null before any).",
    "properties": {
      "lastEdit": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/TextDocumentLastEditDto"
          },
          {
            "type": "null"
          }
        ]
      },
      "versions": {
        "items": {
          "$ref": "#/components/schemas/TextDocumentVersionDto"
        },
        "type": "array"
      }
    },
    "required": [
      "versions",
      "lastEdit"
    ],
    "type": "object"
  },
  "TextDocumentVersionNameBody": {
    "additionalProperties": false,
    "description": "The body that names a version or the current one; `author` labels the person, never says whose they are.",
    "properties": {
      "author": {
        "additionalProperties": false,
        "properties": {
          "color": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        },
        "type": "object"
      },
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "TextDocumentVersionReadDto": {
    "additionalProperties": false,
    "description": "One version, its snapshot and the one before it (Yjs snapshots, base64), and who wrote what in it.",
    "properties": {
      "clients": {
        "additionalProperties": {
          "$ref": "#/components/schemas/VersionEditorDto"
        },
        "description": "Each Yjs client id's author.",
        "type": "object"
      },
      "deletedBy": {
        "additionalProperties": {
          "type": "string"
        },
        "description": "The deletions each editor made in it, by key (a Yjs snapshot holding them, base64).",
        "type": "object"
      },
      "previous": {
        "type": "string"
      },
      "snapshot": {
        "type": "string"
      },
      "version": {
        "$ref": "#/components/schemas/TextDocumentVersionDto"
      }
    },
    "required": [
      "version",
      "snapshot",
      "previous",
      "clients",
      "deletedBy"
    ],
    "type": "object"
  },
  "TextDocumentVersionWriteDto": {
    "additionalProperties": false,
    "description": "What a name or restore answers: the version as it now stands.",
    "properties": {
      "version": {
        "$ref": "#/components/schemas/TextDocumentVersionDto"
      }
    },
    "required": [
      "version"
    ],
    "type": "object"
  },
  "TextElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "addedBy": {
        "type": "string"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "fillColor": {
        "type": "string"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "font": {
        "type": "string"
      },
      "fontWeight": {
        "enum": [
          400,
          500,
          700
        ],
        "type": "number"
      },
      "headerFill": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "letterSpacing": {
        "type": "number"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "penTextColour": {
        "$ref": "#/components/schemas/PenColourName"
      },
      "richText": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "rotation": {
        "type": "number"
      },
      "sizing": {
        "$ref": "#/components/schemas/TextSizing"
      },
      "strokeColor": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textAnimation": {
        "$ref": "#/components/schemas/TextAnimation"
      },
      "textAnimationRepeat": {
        "type": "boolean"
      },
      "textAnimationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "textArc": {
        "type": "number"
      },
      "textBold": {
        "type": "boolean"
      },
      "textCase": {
        "enum": [
          "upper",
          "lower"
        ],
        "type": "string"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textScale": {
        "type": "number"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textSwatch": {
        "$ref": "#/components/schemas/QuickSwatchSlot"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "text",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "TextOp": {
    "enum": [
      "contains",
      "notContains",
      "exactly",
      "email",
      "url"
    ],
    "type": "string"
  },
  "TextRun": {
    "additionalProperties": false,
    "properties": {
      "bold": {
        "type": "boolean"
      },
      "color": {
        "type": "string"
      },
      "heading": {
        "$ref": "#/components/schemas/RunHeading"
      },
      "italic": {
        "type": "boolean"
      },
      "link": {
        "type": "string"
      },
      "muted": {
        "type": "boolean"
      },
      "size": {
        "$ref": "#/components/schemas/RunSize"
      },
      "strikethrough": {
        "type": "boolean"
      },
      "text": {
        "type": "string"
      },
      "underline": {
        "type": "boolean"
      }
    },
    "required": [
      "text"
    ],
    "type": "object"
  },
  "TextSize": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/TextSizePreset"
      },
      {
        "type": "number"
      }
    ]
  },
  "TextSizePreset": {
    "enum": [
      "scale",
      "sm",
      "md",
      "lg"
    ],
    "type": "string"
  },
  "TextSizing": {
    "enum": [
      "fit",
      "wrap"
    ],
    "type": "string"
  },
  "ThemeColours": {
    "additionalProperties": false,
    "properties": {
      "accent1": {
        "type": "string"
      },
      "accent2": {
        "type": "string"
      },
      "accent3": {
        "type": "string"
      },
      "accent4": {
        "type": "string"
      },
      "accent5": {
        "type": "string"
      },
      "accent6": {
        "type": "string"
      },
      "background": {
        "type": "string"
      },
      "link": {
        "type": "string"
      },
      "text": {
        "type": "string"
      }
    },
    "required": [
      "text",
      "background",
      "accent1",
      "accent2",
      "accent3",
      "accent4",
      "accent5",
      "accent6",
      "link"
    ],
    "type": "object"
  },
  "TimelineEvent": {
    "additionalProperties": false,
    "properties": {
      "actorId": {
        "type": [
          "string",
          "null"
        ]
      },
      "description": {
        "type": [
          "string",
          "null"
        ]
      },
      "eventType": {
        "$ref": "#/components/schemas/TimelineEventType"
      },
      "id": {
        "type": "string"
      },
      "occurredAt": {
        "type": "number"
      },
      "snapshot": {
        "additionalProperties": {},
        "type": "object"
      },
      "sourceId": {
        "type": "string"
      },
      "sourceType": {
        "$ref": "#/components/schemas/TimelineSourceType"
      },
      "title": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "sourceType",
      "sourceId",
      "eventType",
      "title",
      "description",
      "occurredAt",
      "actorId",
      "snapshot"
    ],
    "type": "object"
  },
  "TimelineEventType": {
    "anyOf": [
      {
        "$ref": "#/components/schemas/KnownTimelineEventType"
      },
      {
        "type": "string"
      }
    ]
  },
  "TimelineSourceType": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "enum": [
          "document",
          "team",
          "account"
        ],
        "type": "string"
      }
    ]
  },
  "TimerMode": {
    "enum": [
      "countdown",
      "stopwatch"
    ],
    "type": "string"
  },
  "TrashReason": {
    "enum": [
      "deleted",
      "empty"
    ],
    "type": "string"
  },
  "TrashedDocument": {
    "additionalProperties": false,
    "properties": {
      "folderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "purgeAt": {
        "type": "number"
      },
      "reason": {
        "$ref": "#/components/schemas/TrashReason"
      },
      "teamId": {
        "type": [
          "string",
          "null"
        ]
      },
      "teamName": {
        "type": [
          "string",
          "null"
        ]
      },
      "trashedAt": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "name",
      "teamId",
      "teamName",
      "folderId",
      "trashedAt",
      "purgeAt",
      "reason"
    ],
    "type": "object"
  },
  "UnfurlResult": {
    "additionalProperties": false,
    "properties": {
      "description": {
        "type": "string"
      },
      "favicon": {
        "type": "string"
      },
      "image": {
        "type": "string"
      },
      "siteName": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "url": {
        "type": "string"
      }
    },
    "required": [
      "url"
    ],
    "type": "object"
  },
  "ValidationKind": {
    "enum": [
      "list",
      "range",
      "check",
      "num",
      "date",
      "text",
      "formula"
    ],
    "type": "string"
  },
  "ValidationRule": {
    "additionalProperties": false,
    "properties": {
      "a": {
        "type": [
          "number",
          "string"
        ]
      },
      "b": {
        "type": "number"
      },
      "c1": {
        "type": "string"
      },
      "c2": {
        "type": "string"
      },
      "fx": {
        "$ref": "#/components/schemas/StoredFormula"
      },
      "help": {
        "type": "string"
      },
      "id": {
        "type": "string"
      },
      "is": {
        "$ref": "#/components/schemas/ValidationKind"
      },
      "multi": {
        "const": true,
        "type": "boolean"
      },
      "off": {
        "type": [
          "string",
          "number"
        ]
      },
      "on": {
        "type": [
          "string",
          "number"
        ]
      },
      "op": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/NumOp"
          },
          {
            "$ref": "#/components/schemas/DateOp"
          },
          {
            "$ref": "#/components/schemas/TextOp"
          }
        ]
      },
      "opts": {
        "items": {
          "$ref": "#/components/schemas/DropdownOption"
        },
        "type": "array"
      },
      "r1": {
        "type": "string"
      },
      "r2": {
        "type": "string"
      },
      "show": {
        "enum": [
          "arrow",
          "plain"
        ],
        "type": "string"
      },
      "src": {
        "$ref": "#/components/schemas/RuleSource"
      },
      "warn": {
        "const": true,
        "type": "boolean"
      }
    },
    "required": [
      "c1",
      "c2",
      "id",
      "is",
      "r1",
      "r2"
    ],
    "type": "object"
  },
  "VersionEditorDto": {
    "additionalProperties": false,
    "description": "Who wrote: their adder key on the document (null: unrecorded), with the name and colour they wrote under.",
    "properties": {
      "color": {
        "type": [
          "string",
          "null"
        ]
      },
      "key": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "key",
      "name",
      "color"
    ],
    "type": "object"
  },
  "VideoElement": {
    "additionalProperties": false,
    "properties": {
      "action": {
        "$ref": "#/components/schemas/ElementAction"
      },
      "animation": {
        "$ref": "#/components/schemas/ElementAnimation"
      },
      "animationRepeat": {
        "type": "boolean"
      },
      "animationSpeed": {
        "$ref": "#/components/schemas/AnimationSpeed"
      },
      "aspectLocked": {
        "type": "boolean"
      },
      "commentThread": {
        "$ref": "#/components/schemas/CommentThread"
      },
      "embedProvider": {
        "$ref": "#/components/schemas/EmbedProvider"
      },
      "fillColor": {
        "type": "string"
      },
      "font": {
        "type": "string"
      },
      "headerFill": {
        "type": "string"
      },
      "height": {
        "type": "number"
      },
      "id": {
        "$ref": "#/components/schemas/ElementId"
      },
      "label": {
        "type": "string"
      },
      "layerId": {
        "type": "string"
      },
      "link": {
        "$ref": "#/components/schemas/ElementLink"
      },
      "locked": {
        "type": "boolean"
      },
      "note": {
        "type": "string"
      },
      "noteRich": {
        "items": {
          "$ref": "#/components/schemas/TextRun"
        },
        "type": "array"
      },
      "opacity": {
        "type": "number"
      },
      "padding": {
        "$ref": "#/components/schemas/Padding"
      },
      "rotation": {
        "type": "number"
      },
      "shadow": {
        "$ref": "#/components/schemas/ElementShadow"
      },
      "strokeColor": {
        "type": "string"
      },
      "textAlignX": {
        "$ref": "#/components/schemas/TextAlignX"
      },
      "textAlignY": {
        "$ref": "#/components/schemas/TextAlignY"
      },
      "textBold": {
        "type": "boolean"
      },
      "textColor": {
        "type": "string"
      },
      "textItalic": {
        "type": "boolean"
      },
      "textSize": {
        "$ref": "#/components/schemas/TextSize"
      },
      "textStrikethrough": {
        "type": "boolean"
      },
      "textUnderline": {
        "type": "boolean"
      },
      "type": {
        "const": "video",
        "type": "string"
      },
      "width": {
        "type": "number"
      },
      "x": {
        "type": "number"
      },
      "y": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "type",
      "x",
      "y",
      "width",
      "height"
    ],
    "type": "object"
  },
  "ViewAttributeJson": {
    "additionalProperties": false,
    "properties": {
      "key": {
        "type": "string"
      },
      "value": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "key",
      "value"
    ],
    "type": "object"
  },
  "ViewEdgeJson": {
    "additionalProperties": false,
    "properties": {
      "from": {
        "$ref": "#/components/schemas/ViewEnd"
      },
      "id": {
        "type": "string"
      },
      "label": {
        "type": [
          "string",
          "null"
        ]
      },
      "ref": {
        "type": "string"
      },
      "style": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "to": {
        "$ref": "#/components/schemas/ViewEnd"
      }
    },
    "required": [
      "ref",
      "id",
      "from",
      "to",
      "label",
      "style"
    ],
    "type": "object"
  },
  "ViewEnd": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "ref"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "arrow": {
            "type": "string"
          }
        },
        "required": [
          "arrow"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "free": {
            "additionalProperties": false,
            "properties": {
              "x": {
                "type": "number"
              },
              "y": {
                "type": "number"
              }
            },
            "required": [
              "x",
              "y"
            ],
            "type": "object"
          }
        },
        "required": [
          "free"
        ],
        "type": "object"
      }
    ]
  },
  "ViewHeader": {
    "additionalProperties": false,
    "properties": {
      "counts": {
        "additionalProperties": false,
        "properties": {
          "arrows": {
            "type": "number"
          },
          "boxes": {
            "type": "number"
          },
          "frames": {
            "type": "number"
          },
          "lanes": {
            "type": "number"
          }
        },
        "required": [
          "boxes",
          "frames",
          "lanes",
          "arrows"
        ],
        "type": "object"
      },
      "elements": {
        "type": "number"
      },
      "finish": {
        "$ref": "#/components/schemas/Finish"
      },
      "hidden": {
        "type": "number"
      },
      "mode": {
        "$ref": "#/components/schemas/EditorMode"
      },
      "rev": {
        "type": [
          "number",
          "null"
        ]
      },
      "tab": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "kind": {
            "$ref": "#/components/schemas/TabKind"
          },
          "name": {
            "type": "string"
          },
          "ref": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "ref",
          "name",
          "kind"
        ],
        "type": "object"
      },
      "threads": {
        "additionalProperties": false,
        "properties": {
          "open": {
            "type": "number"
          },
          "total": {
            "type": "number"
          }
        },
        "required": [
          "open",
          "total"
        ],
        "type": "object"
      },
      "unknown": {
        "type": "number"
      },
      "view": {
        "$ref": "#/components/schemas/ViewName"
      }
    },
    "required": [
      "view",
      "tab",
      "elements",
      "counts",
      "hidden",
      "unknown",
      "threads",
      "rev"
    ],
    "type": "object"
  },
  "ViewName": {
    "enum": [
      "overview",
      "outline",
      "graph",
      "layout",
      "comments",
      "show",
      "find",
      "diff",
      "lint",
      "storm",
      "cells",
      "text",
      "structure"
    ],
    "type": "string"
  },
  "WireframeDeviceId": {
    "enum": [
      "iphone",
      "iphone-duo",
      "android",
      "ipad",
      "android-tablet",
      "laptop",
      "desktop",
      "browser",
      "watch"
    ],
    "type": "string"
  },
  "WireframeFrameLook": {
    "enum": [
      "theme",
      "dark",
      "light",
      "outline"
    ],
    "type": "string"
  },
  "WorkbenchPairing": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "origin": {
        "type": "string"
      },
      "pairedAt": {
        "type": "number"
      },
      "scope": {
        "$ref": "#/components/schemas/WorkbenchScope"
      },
      "tokenId": {
        "type": "string"
      }
    },
    "required": [
      "id",
      "tokenId",
      "origin",
      "name",
      "scope",
      "pairedAt"
    ],
    "type": "object"
  },
  "WorkbenchPairingRequestCreate": {
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string"
      },
      "origin": {
        "type": "string"
      },
      "scope": {
        "$ref": "#/components/schemas/WorkbenchScope"
      }
    },
    "required": [
      "origin"
    ],
    "type": "object"
  },
  "WorkbenchPairingRequestCreated": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "pairing": {
            "$ref": "#/components/schemas/WorkbenchPairing"
          },
          "status": {
            "const": "paired",
            "type": "string"
          }
        },
        "required": [
          "status",
          "pairing"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "code": {
            "type": "string"
          },
          "expiresAt": {
            "type": "number"
          },
          "interval": {
            "type": "number"
          },
          "pairingUrl": {
            "type": "string"
          },
          "status": {
            "const": "pending",
            "type": "string"
          }
        },
        "required": [
          "status",
          "pairingUrl",
          "code",
          "expiresAt",
          "interval"
        ],
        "type": "object"
      }
    ]
  },
  "WorkbenchPairingRequestView": {
    "additionalProperties": false,
    "properties": {
      "expiresAt": {
        "type": "number"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "origin": {
        "type": "string"
      },
      "scope": {
        "$ref": "#/components/schemas/WorkbenchScope"
      },
      "status": {
        "$ref": "#/components/schemas/PairingRequestStatus"
      },
      "tokenName": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "origin",
      "name",
      "tokenName",
      "scope",
      "expiresAt",
      "status"
    ],
    "type": "object"
  },
  "WorkbenchPairingStatusResponse": {
    "additionalProperties": false,
    "properties": {
      "expiresAt": {
        "type": "number"
      },
      "interval": {
        "type": "number"
      },
      "status": {
        "$ref": "#/components/schemas/PairingRequestStatus"
      }
    },
    "required": [
      "status",
      "expiresAt",
      "interval"
    ],
    "type": "object"
  },
  "WorkbenchPairingsResponse": {
    "additionalProperties": false,
    "properties": {
      "pairings": {
        "items": {
          "$ref": "#/components/schemas/WorkbenchPairing"
        },
        "type": "array"
      }
    },
    "required": [
      "pairings"
    ],
    "type": "object"
  },
  "WorkbenchPerson": {
    "additionalProperties": false,
    "properties": {
      "color": {
        "type": [
          "string",
          "null"
        ]
      },
      "id": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      },
      "pictureUrl": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "required": [
      "id",
      "name",
      "color",
      "pictureUrl"
    ],
    "type": "object"
  },
  "WorkbenchRole": {
    "$ref": "#/components/schemas/AccessLevel"
  },
  "WorkbenchScope": {
    "enum": [
      "document",
      "workspace"
    ],
    "type": "string"
  },
  "WorkbenchSessionRequest": {
    "additionalProperties": false,
    "properties": {
      "ticket": {
        "type": "string"
      }
    },
    "required": [
      "ticket"
    ],
    "type": "object"
  },
  "WorkbenchSessionResponse": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "documentId": {
            "type": "string"
          },
          "expiresAt": {
            "type": "number"
          },
          "folderId": {
            "type": "null"
          },
          "origin": {
            "type": "string"
          },
          "person": {
            "$ref": "#/components/schemas/WorkbenchPerson"
          },
          "role": {
            "$ref": "#/components/schemas/WorkbenchRole"
          },
          "scope": {
            "const": "document",
            "type": "string"
          },
          "session": {
            "type": "string"
          },
          "tabId": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "documentId",
          "expiresAt",
          "folderId",
          "origin",
          "person",
          "role",
          "scope",
          "session",
          "tabId"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "documentId": {
            "type": "null"
          },
          "expiresAt": {
            "type": "number"
          },
          "folderId": {
            "type": [
              "string",
              "null"
            ]
          },
          "origin": {
            "type": "string"
          },
          "person": {
            "$ref": "#/components/schemas/WorkbenchPerson"
          },
          "role": {
            "$ref": "#/components/schemas/WorkbenchRole"
          },
          "scope": {
            "const": "workspace",
            "type": "string"
          },
          "session": {
            "type": "string"
          },
          "tabId": {
            "type": "null"
          }
        },
        "required": [
          "documentId",
          "expiresAt",
          "folderId",
          "origin",
          "person",
          "role",
          "scope",
          "session",
          "tabId"
        ],
        "type": "object"
      }
    ]
  },
  "WorkbenchTicketRequest": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "documentId": {
            "type": "string"
          },
          "origin": {
            "type": "string"
          },
          "scope": {
            "const": "document",
            "type": "string"
          },
          "tabId": {
            "type": "string"
          }
        },
        "required": [
          "documentId",
          "origin"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "folderId": {
            "type": "string"
          },
          "origin": {
            "type": "string"
          },
          "scope": {
            "const": "workspace",
            "type": "string"
          }
        },
        "required": [
          "scope",
          "origin"
        ],
        "type": "object"
      }
    ]
  },
  "WorkbenchTicketResponse": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "expiresAt": {
        "type": "number"
      },
      "tabId": {
        "type": [
          "string",
          "null"
        ]
      },
      "url": {
        "type": "string"
      }
    },
    "required": [
      "url",
      "documentId",
      "tabId",
      "expiresAt"
    ],
    "type": "object"
  },
  "WorkbenchWorkspaceTicketResponse": {
    "additionalProperties": false,
    "properties": {
      "expiresAt": {
        "type": "number"
      },
      "folderId": {
        "type": [
          "string",
          "null"
        ]
      },
      "scope": {
        "const": "workspace",
        "type": "string"
      },
      "url": {
        "type": "string"
      }
    },
    "required": [
      "url",
      "scope",
      "folderId",
      "expiresAt"
    ],
    "type": "object"
  },
  "WorkbookConnectRequest": {
    "additionalProperties": false,
    "properties": {
      "sources": {
        "items": {
          "type": "string"
        },
        "type": "array"
      }
    },
    "required": [
      "sources"
    ],
    "type": "object"
  },
  "WorkbookConversionResponse": {
    "additionalProperties": false,
    "properties": {
      "from": {
        "$ref": "#/components/schemas/WorkbookFormat"
      },
      "losses": {
        "items": {
          "$ref": "#/components/schemas/ConversionLoss"
        },
        "type": "array"
      },
      "to": {
        "$ref": "#/components/schemas/WorkbookFormat"
      }
    },
    "required": [
      "from",
      "to",
      "losses"
    ],
    "type": "object"
  },
  "WorkbookConvertRequest": {
    "additionalProperties": false,
    "properties": {
      "format": {
        "$ref": "#/components/schemas/WorkbookFormat"
      }
    },
    "required": [
      "format"
    ],
    "type": "object"
  },
  "WorkbookForm": {
    "additionalProperties": false,
    "properties": {
      "documentId": {
        "type": "string"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "documentId",
      "tabId",
      "sheetId"
    ],
    "type": "object"
  },
  "WorkbookFormLinkRequest": {
    "additionalProperties": false,
    "properties": {
      "document": {
        "type": "string"
      },
      "sheet": {
        "type": "string"
      },
      "tab": {
        "type": "string"
      }
    },
    "required": [
      "document",
      "tab",
      "sheet"
    ],
    "type": "object"
  },
  "WorkbookFormat": {
    "enum": [
      "ods",
      "fods",
      "xlsx"
    ],
    "type": "string"
  },
  "WorkbookFunctionsRequest": {
    "additionalProperties": false,
    "properties": {
      "functions": {
        "items": {
          "$ref": "#/components/schemas/NamedFunction"
        },
        "type": "array"
      }
    },
    "required": [
      "functions"
    ],
    "type": "object"
  },
  "WorkbookKeptDto": {
    "additionalProperties": false,
    "description": "Kept content as it travels: the POST body, and GET's `kept`.",
    "properties": {
      "items": {
        "items": {
          "$ref": "#/components/schemas/KeptItem%3CStoredAt%3E"
        },
        "type": "array"
      },
      "parts": {
        "items": {
          "$ref": "#/components/schemas/KeptPartDto"
        },
        "type": "array"
      },
      "relationships": {
        "items": {
          "$ref": "#/components/schemas/KeptRelationship%3CStoredAt%3E"
        },
        "type": "array"
      },
      "standard": {
        "$ref": "#/components/schemas/KeptStandard"
      }
    },
    "required": [
      "standard",
      "items",
      "relationships",
      "parts"
    ],
    "type": "object"
  },
  "WorkbookKeptResponse": {
    "additionalProperties": false,
    "description": "GET /documents/:id/workbook/kept: the spreadsheet's kept content whole, or null when it keeps none.",
    "properties": {
      "kept": {
        "anyOf": [
          {
            "$ref": "#/components/schemas/WorkbookKeptDto"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "kept"
    ],
    "type": "object"
  },
  "WorkbookKeptStoredResponse": {
    "additionalProperties": false,
    "description": "POST /documents/:id/workbook/kept: what the spreadsheet keeps now, counted.",
    "properties": {
      "bytes": {
        "type": "number"
      },
      "items": {
        "type": "number"
      },
      "parts": {
        "type": "number"
      },
      "relationships": {
        "type": "number"
      },
      "standard": {
        "$ref": "#/components/schemas/KeptStandard"
      }
    },
    "required": [
      "standard",
      "items",
      "relationships",
      "parts",
      "bytes"
    ],
    "type": "object"
  },
  "WorkbookLinkResponse": {
    "anyOf": [
      {
        "additionalProperties": false,
        "properties": {
          "unchanged": {
            "const": true,
            "type": "boolean"
          },
          "version": {
            "type": "string"
          }
        },
        "required": [
          "unchanged",
          "version"
        ],
        "type": "object"
      },
      {
        "additionalProperties": false,
        "properties": {
          "locale": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "sheet": {
            "anyOf": [
              {
                "$ref": "#/components/schemas/SheetDto"
              },
              {
                "type": "null"
              }
            ]
          },
          "sheets": {
            "items": {
              "additionalProperties": false,
              "properties": {
                "id": {
                  "type": "string"
                },
                "title": {
                  "type": "string"
                }
              },
              "required": [
                "id",
                "title"
              ],
              "type": "object"
            },
            "type": "array"
          },
          "version": {
            "type": "string"
          }
        },
        "required": [
          "version",
          "name",
          "locale",
          "sheets",
          "sheet"
        ],
        "type": "object"
      }
    ]
  },
  "WorkbookRecalc": {
    "enum": [
      "change",
      "minute",
      "hour"
    ],
    "type": "string"
  },
  "WorkbookRecord": {
    "additionalProperties": false,
    "properties": {
      "format": {
        "$ref": "#/components/schemas/WorkbookFormat"
      },
      "forms": {
        "items": {
          "$ref": "#/components/schemas/WorkbookForm"
        },
        "type": "array"
      },
      "functions": {
        "items": {
          "$ref": "#/components/schemas/NamedFunction"
        },
        "type": "array"
      },
      "importsAllowed": {
        "const": true,
        "type": "boolean"
      },
      "meaning": {
        "$ref": "#/components/schemas/FileMeaning"
      },
      "rangeSources": {
        "items": {
          "type": "string"
        },
        "type": "array"
      },
      "settings": {
        "$ref": "#/components/schemas/WorkbookSettings"
      }
    },
    "required": [
      "format",
      "settings"
    ],
    "type": "object"
  },
  "WorkbookResponse": {
    "additionalProperties": false,
    "properties": {
      "rev": {
        "type": "number"
      },
      "sheets": {
        "items": {
          "$ref": "#/components/schemas/WorkbookSheetDto"
        },
        "type": "array"
      },
      "workbook": {
        "$ref": "#/components/schemas/WorkbookRecord"
      }
    },
    "required": [
      "workbook",
      "sheets"
    ],
    "type": "object"
  },
  "WorkbookSettings": {
    "additionalProperties": false,
    "properties": {
      "cardsDocument": {
        "type": "string"
      },
      "iterate": {
        "additionalProperties": false,
        "properties": {
          "max": {
            "type": "number"
          },
          "on": {
            "type": "boolean"
          },
          "threshold": {
            "type": "number"
          }
        },
        "required": [
          "on",
          "max",
          "threshold"
        ],
        "type": "object"
      },
      "locale": {
        "type": "string"
      },
      "recalc": {
        "$ref": "#/components/schemas/WorkbookRecalc"
      },
      "theme": {
        "$ref": "#/components/schemas/SpreadsheetTheme"
      },
      "timeZone": {
        "type": "string"
      }
    },
    "required": [
      "locale",
      "timeZone",
      "recalc",
      "iterate"
    ],
    "type": "object"
  },
  "WorkbookSettingsRequest": {
    "additionalProperties": false,
    "properties": {
      "settings": {
        "$ref": "#/components/schemas/WorkbookSettings"
      }
    },
    "required": [
      "settings"
    ],
    "type": "object"
  },
  "WorkbookSettingsResponse": {
    "additionalProperties": false,
    "properties": {
      "rev": {
        "type": "number"
      },
      "workbook": {
        "$ref": "#/components/schemas/WorkbookRecord"
      }
    },
    "required": [
      "workbook",
      "rev"
    ],
    "type": "object"
  },
  "WorkbookSheetAddRequest": {
    "additionalProperties": false,
    "properties": {
      "after": {
        "type": "string"
      },
      "copyOf": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "seed": {
        "$ref": "#/components/schemas/WorkbookSheetSeed"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "type": "object"
  },
  "WorkbookSheetAddResponse": {
    "additionalProperties": false,
    "properties": {
      "sheet": {
        "$ref": "#/components/schemas/SheetDto"
      },
      "tab": {
        "$ref": "#/components/schemas/WorkbookSheetTabDto"
      }
    },
    "required": [
      "tab",
      "sheet"
    ],
    "type": "object"
  },
  "WorkbookSheetDto": {
    "additionalProperties": false,
    "properties": {
      "cellCount": {
        "type": "number"
      },
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellJson"
        },
        "type": "array"
      },
      "createdAt": {
        "type": "number"
      },
      "id": {
        "type": "string"
      },
      "layout": {
        "$ref": "#/components/schemas/SheetLayout"
      },
      "rev": {
        "type": "number"
      },
      "rowsLoaded": {
        "type": "number"
      },
      "tabId": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "updatedAt": {
        "type": "number"
      },
      "updatedBy": {
        "$ref": "#/components/schemas/SheetPerson"
      }
    },
    "required": [
      "cellCount",
      "cells",
      "createdAt",
      "id",
      "layout",
      "rev",
      "rowsLoaded",
      "tabId",
      "title",
      "updatedAt",
      "updatedBy"
    ],
    "type": "object"
  },
  "WorkbookSheetMoveRequest": {
    "additionalProperties": false,
    "properties": {
      "after": {
        "type": "string"
      }
    },
    "required": [
      "after"
    ],
    "type": "object"
  },
  "WorkbookSheetMoveResponse": {
    "additionalProperties": false,
    "properties": {
      "orderIndex": {
        "type": "number"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "sheetId",
      "orderIndex"
    ],
    "type": "object"
  },
  "WorkbookSheetRenameRequest": {
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "type": "object"
  },
  "WorkbookSheetRenameResponse": {
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string"
      },
      "rev": {
        "type": "number"
      },
      "sheetId": {
        "type": "string"
      },
      "tabId": {
        "type": "string"
      }
    },
    "required": [
      "tabId",
      "sheetId",
      "name",
      "rev"
    ],
    "type": "object"
  },
  "WorkbookSheetSeed": {
    "additionalProperties": false,
    "properties": {
      "cells": {
        "items": {
          "$ref": "#/components/schemas/SheetCellDto"
        },
        "type": "array"
      },
      "layout": {
        "$ref": "#/components/schemas/SheetLayout"
      }
    },
    "required": [
      "layout",
      "cells"
    ],
    "type": "object"
  },
  "WorkbookSheetTabDto": {
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "orderIndex": {
        "type": "number"
      }
    },
    "required": [
      "id",
      "name",
      "orderIndex"
    ],
    "type": "object"
  },
  "XmlBindings": {
    "additionalProperties": {
      "type": "string"
    },
    "description": "Prefix to namespace URI; the empty prefix is the default namespace.",
    "type": "object"
  }
};
