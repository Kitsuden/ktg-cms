/**
 * The demo's copy of what a core with Kitsuden/kitsuden#114 serves at
 * `/api/page-builder/block-types` for six types: four this editor writes forms for, and two it
 * does not (`facebook-group`, `stat-compare`), whose forms come only from here. Copied from
 * `@kitsuden/shared` `block-fields.ts` (cb14c39) in the shape `/block-types` serves; the real API
 * serves every page type.
 */
import type { BlockTypeSpec } from "./types.ts";

export const DEMO_BLOCK_TYPES: BlockTypeSpec[] = [
  {
    "type": "tier-list",
    "label": {
      "en": "Tier List",
      "es": "Tier List"
    },
    "fields": [
      {
        "key": "templateSlug",
        "input": "remote-select",
        "label": {
          "en": "Tier list",
          "es": "Tier list"
        },
        "required": true,
        "help": {
          "en": "Picked, not typed: a misspelled slug gives no error, it saves the page and shows it without the tier list. When the template is republished each patch, every page that embeds it updates by itself.",
          "es": "Se elige, no se teclea: un slug mal escrito no da error, guarda la página y sale sin la tier list. Al republicar la plantilla cada parche, todas las páginas que la incrusten se actualizan solas."
        },
        "source": {
          "endpoint": "/tierlist/templates",
          "listKey": "data",
          "valueKey": "slug",
          "labelKey": "title"
        }
      },
      {
        "key": "showUnranked",
        "input": "boolean",
        "label": {
          "en": "Show unranked",
          "es": "Mostrar sin ranquear"
        },
        "help": {
          "en": "The pool of what has no tier yet. Useful after a patch.",
          "es": "El pool de lo que aún no tiene tier. Útil tras un parche."
        }
      },
      {
        "key": "allowFork",
        "input": "boolean",
        "label": {
          "en": "Let the reader make their own",
          "es": "Permitir que el lector haga la suya"
        },
        "help": {
          "en": "Adds a button to fork the list and share it by code.",
          "es": "Añade un botón para bifurcar la lista y compartirla por código."
        }
      },
      {
        "key": "note",
        "input": "text",
        "label": {
          "en": "Note",
          "es": "Nota"
        },
        "help": {
          "en": "Under the title: where the ranking comes from (calculation, opinion, patch…).",
          "es": "Bajo el título: de dónde sale la clasificación (cálculo, opinión, parche…)."
        }
      },
      {
        "key": "compareWith",
        "input": "text",
        "label": {
          "en": "Compare with (version id)",
          "es": "Comparar con (id de versión)"
        },
        "help": {
          "en": "Shows the diff: who moved up and who moved down compared to that version.",
          "es": "Pinta el diff: quién subió y quién bajó respecto a esa versión."
        }
      }
    ],
    "described": true
  },
  {
    "type": "embed",
    "label": {
      "en": "Video or embed",
      "es": "Vídeo o incrustado"
    },
    "fields": [
      {
        "key": "url",
        "input": "url",
        "label": {
          "en": "Video link",
          "es": "Enlace del vídeo"
        },
        "required": true,
        "help": {
          "en": "Paste the link as you copy it: /watch, youtu.be, Shorts or live. If it has a timestamp (?t=90) the video starts there.",
          "es": "Pega el enlace tal cual lo copias: /watch, youtu.be, Shorts o en directo. Si lleva minuto (?t=90) el vídeo empieza ahí."
        }
      },
      {
        "key": "caption",
        "input": "text",
        "label": {
          "en": "Caption",
          "es": "Pie"
        }
      },
      {
        "key": "aspectRatio",
        "input": "select",
        "label": {
          "en": "Aspect Ratio",
          "es": "Relación de aspecto"
        },
        "options": [
          {
            "value": "16:9",
            "label": {
              "en": "16:9",
              "es": "16:9"
            }
          },
          {
            "value": "4:3",
            "label": {
              "en": "4:3",
              "es": "4:3"
            }
          },
          {
            "value": "1:1",
            "label": {
              "en": "1:1",
              "es": "1:1"
            }
          }
        ]
      }
    ],
    "described": true
  },
  {
    "type": "callout",
    "label": {
      "en": "Callout Box",
      "es": "Cuadro destacado"
    },
    "fields": [
      {
        "key": "title",
        "input": "text",
        "label": {
          "en": "Title",
          "es": "Título"
        }
      },
      {
        "key": "content",
        "input": "textarea",
        "label": {
          "en": "Content",
          "es": "Contenido"
        },
        "required": true
      },
      {
        "key": "variant",
        "input": "select",
        "label": {
          "en": "Variant",
          "es": "Variante"
        },
        "options": [
          {
            "value": "info",
            "label": {
              "en": "Info",
              "es": "Información"
            }
          },
          {
            "value": "warning",
            "label": {
              "en": "Warning",
              "es": "Advertencia"
            }
          },
          {
            "value": "success",
            "label": {
              "en": "Success",
              "es": "Éxito"
            }
          },
          {
            "value": "danger",
            "label": {
              "en": "Danger",
              "es": "Peligro"
            }
          },
          {
            "value": "tip",
            "label": {
              "en": "Tip",
              "es": "Consejo"
            }
          }
        ]
      }
    ],
    "described": true
  },
  {
    "type": "facebook-group",
    "label": {
      "en": "Facebook group",
      "es": "Grupo de Facebook"
    },
    "fields": [
      {
        "key": "url",
        "input": "text",
        "label": {
          "en": "Group link",
          "es": "Enlace del grupo"
        },
        "required": true
      },
      {
        "key": "title",
        "input": "text",
        "label": {
          "en": "Title (optional)",
          "es": "Título (opcional)"
        }
      },
      {
        "key": "description",
        "input": "textarea",
        "label": {
          "en": "Text (optional)",
          "es": "Texto (opcional)"
        }
      },
      {
        "key": "ctaLabel",
        "input": "text",
        "label": {
          "en": "Button text (optional)",
          "es": "Texto del botón (opcional)"
        }
      }
    ],
    "described": true
  },
  {
    "type": "stat-compare",
    "label": {
      "en": "Stat Compare",
      "es": "Comparar estadísticas"
    },
    "fields": [
      {
        "key": "datasetId",
        "input": "remote-select",
        "label": {
          "en": "Dataset",
          "es": "Dataset"
        },
        "required": true,
        "source": {
          "endpoint": "/data-sets",
          "listKey": "docs",
          "valueKey": "id",
          "labelKey": "name"
        }
      },
      {
        "key": "stats",
        "input": "json",
        "label": {
          "en": "Stats (JSON)",
          "es": "Stats (JSON)"
        },
        "required": true,
        "help": {
          "en": "[{\"key\": \"hp\", \"label\": \"HP\"}] — numeric fields of the dataset",
          "es": "[{\"key\": \"hp\", \"label\": \"Vida\"}] — campos numéricos del dataset"
        }
      },
      {
        "key": "nameField",
        "input": "text",
        "label": {
          "en": "Name field",
          "es": "Campo de nombre"
        }
      },
      {
        "key": "imageField",
        "input": "text",
        "label": {
          "en": "Image field",
          "es": "Campo de imagen"
        }
      },
      {
        "key": "tagField",
        "input": "text",
        "label": {
          "en": "Labels field",
          "es": "Campo de etiquetas"
        }
      },
      {
        "key": "filterField",
        "input": "text",
        "label": {
          "en": "Only rows with the field…",
          "es": "Solo filas con el campo…"
        }
      },
      {
        "key": "filterValue",
        "input": "json",
        "label": {
          "en": "…equal to (JSON)",
          "es": "…igual a (JSON)"
        }
      },
      {
        "key": "title",
        "input": "text",
        "label": {
          "en": "Title",
          "es": "Título"
        }
      },
      {
        "key": "note",
        "input": "text",
        "label": {
          "en": "Note",
          "es": "Nota"
        }
      }
    ],
    "described": true
  },
  {
    "type": "deck",
    "label": {
      "en": "Meta deck",
      "es": "Mazo del meta"
    },
    "fields": [
      {
        "key": "game",
        "input": "remote-select",
        "label": {
          "en": "Game",
          "es": "Juego"
        },
        "required": true,
        "source": {
          "endpoint": "/games",
          "listKey": "docs",
          "valueKey": "slug",
          "labelKey": "title"
        }
      },
      {
        "key": "archetype",
        "input": "text",
        "label": {
          "en": "Archetype",
          "es": "Arquetipo"
        },
        "help": {
          "en": "The archetype id, the one in its address: /<game>/meta/<this>. Leave it empty if you are going to embed a specific list.",
          "es": "El id del arquetipo, el que sale en su dirección: /<juego>/meta/<esto>. Déjalo vacío si vas a incrustar una lista concreta."
        }
      },
      {
        "key": "deck",
        "input": "text",
        "label": {
          "en": "Specific list (optional)",
          "es": "Lista concreta (opcional)"
        },
        "help": {
          "en": "The id of a real list (/<game>/decks/<this>). If you set it, it takes precedence over the archetype.",
          "es": "El id de una lista real (/<juego>/decks/<esto>). Si lo pones, manda sobre el arquetipo."
        }
      },
      {
        "key": "view",
        "input": "select",
        "label": {
          "en": "What to show",
          "es": "Qué enseñar"
        },
        "options": [
          {
            "value": "summary",
            "label": {
              "en": "Summary card (key figures and cards)",
              "es": "Ficha resumida (cifras y cartas clave)"
            }
          },
          {
            "value": "list",
            "label": {
              "en": "Card list only",
              "es": "Solo la lista de cartas"
            }
          }
        ]
      },
      {
        "key": "title",
        "input": "text",
        "label": {
          "en": "Title",
          "es": "Título"
        }
      },
      {
        "key": "note",
        "input": "text",
        "label": {
          "en": "Note",
          "es": "Nota"
        }
      }
    ],
    "described": true
  }
];
