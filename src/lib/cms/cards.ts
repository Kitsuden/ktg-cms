/**
 * The cards the editor offers: each is a block type a Kitsuden site draws, with the fields its
 * renderer reads (the starter's `BlockRenderer.astro` and the shared `render-blocks.ts`). Field
 * keys are the renderer's, not new names: `deck` reads `titulo` and `nota`, for example.
 *
 * Three cards are new types no site draws yet (bracket, build, spoiler, design 7.2 point 17):
 * they carry `fallback: { label, url }` (design 3.3) and are offered only on a site that lists
 * them in KTG_SITES `cards`.
 */
import type { Site } from "./sites.ts";

export type FieldKind = "text" | "textarea" | "url" | "select" | "image" | "images" | "tierlist" | "checkbox" | "number";

export interface CardField {
  key: string;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
}

export interface CardDef {
  kind: string;
  label: string;
  description: string;
  keywords: string[];
  fields: CardField[];
  /** What a new card starts with. */
  defaults: () => Record<string, unknown>;
  /** One line for the card's header and the raw view. */
  summary: (data: Record<string, unknown>) => string;
  /** Drawn for real in game guides under /<juego>/ (INCRUSTABLES, design 0.2); else a label there. */
  inGuides: boolean;
  /** A type no site draws yet: offered only where KTG_SITES lists it. */
  newType?: boolean;
}

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const HINT_KIND = "ktg:hint";

export const CARDS: CardDef[] = [
  {
    kind: "tier-list",
    label: "Tier list",
    description: "Una tier list del sitio, con tu nota",
    keywords: ["tier", "ranking", "meta", "clasificación"],
    fields: [
      { key: "templateSlug", label: "Tier list", kind: "tierlist", required: true },
      { key: "note", label: "Nota", kind: "textarea", hint: "Sale debajo de la tier list." },
      { key: "showUnranked", label: "Mostrar los que no tienen tier", kind: "checkbox" },
    ],
    defaults: () => ({ templateSlug: "", note: "" }),
    summary: (d) => s(d.templateSlug) || "Sin elegir",
    inGuides: true,
  },
  {
    kind: "deck",
    label: "Mazo",
    description: "Un mazo con su lista o su resumen",
    keywords: ["deck", "mazo", "cartas", "tcg"],
    fields: [
      { key: "game", label: "Juego (slug)", kind: "text", required: true, hint: "El juego de cartas, como lo nombra el sitio: hearthstone, marvel-snap…" },
      { key: "archetype", label: "Arquetipo", kind: "text" },
      { key: "deck", label: "Lista o código del mazo", kind: "textarea" },
      {
        key: "view",
        label: "Vista",
        kind: "select",
        options: [
          { value: "summary", label: "Resumen" },
          { value: "list", label: "Lista completa" },
        ],
      },
      { key: "titulo", label: "Título", kind: "text" },
      { key: "nota", label: "Nota", kind: "textarea" },
    ],
    defaults: () => ({ game: "", archetype: "", deck: "", view: "summary", titulo: "", nota: "" }),
    summary: (d) => [s(d.titulo) || s(d.archetype), s(d.game)].filter(Boolean).join(" · ") || "Sin elegir",
    inGuides: true,
  },
  {
    kind: "embed",
    label: "Clip",
    description: "Vídeo de YouTube o Vimeo",
    keywords: ["video", "vídeo", "youtube", "vimeo", "clip", "embed"],
    fields: [
      { key: "url", label: "Dirección del vídeo", kind: "url", required: true, hint: "Pega el enlace normal: el sitio lo convierte en reproductor." },
      {
        key: "aspectRatio",
        label: "Proporción",
        kind: "select",
        options: [
          { value: "16:9", label: "16:9" },
          { value: "4:3", label: "4:3" },
          { value: "1:1", label: "1:1" },
          { value: "9:16", label: "9:16 (vertical)" },
        ],
      },
      { key: "caption", label: "Pie", kind: "text" },
    ],
    defaults: () => ({ url: "", aspectRatio: "16:9", caption: "" }),
    summary: (d) => s(d.caption) || s(d.url) || "Sin vídeo",
    inGuides: false,
  },
  {
    kind: "image-gallery",
    label: "Imagen o galería",
    description: "Una o varias imágenes de la biblioteca",
    keywords: ["imagen", "foto", "galería", "image", "gallery"],
    fields: [
      { key: "images", label: "Imágenes", kind: "images", required: true },
      {
        key: "layout",
        label: "Disposición",
        kind: "select",
        options: [
          { value: "grid", label: "Cuadrícula" },
          { value: "masonry", label: "Mosaico" },
        ],
      },
      { key: "columns", label: "Columnas", kind: "number" },
    ],
    defaults: () => ({ images: [], layout: "grid", columns: 1 }),
    summary: (d) => {
      const n = Array.isArray(d.images) ? d.images.length : 0;
      return n === 0 ? "Sin imágenes" : n === 1 ? "1 imagen" : `${n} imágenes`;
    },
    inGuides: false,
  },
  {
    kind: "callout",
    label: "Aviso",
    description: "Un recuadro que destaca un consejo o una advertencia",
    keywords: ["aviso", "nota", "consejo", "callout", "advertencia"],
    fields: [
      {
        key: "variant",
        label: "Tipo",
        kind: "select",
        options: [
          { value: "info", label: "Información" },
          { value: "warning", label: "Advertencia" },
          { value: "success", label: "Consejo" },
        ],
      },
      { key: "title", label: "Título", kind: "text" },
      { key: "content", label: "Texto", kind: "textarea", required: true, hint: "Texto plano: el aviso no admite formato." },
    ],
    defaults: () => ({ variant: "info", title: "", content: "" }),
    summary: (d) => s(d.title) || s(d.content).slice(0, 60) || "Vacío",
    inGuides: false,
  },
  {
    kind: "character-builder",
    label: "Planificador de builds",
    description: "El planificador de un juego, para que el lector pruebe",
    keywords: ["build", "planificador", "builder", "personaje"],
    fields: [{ key: "definitionSlug", label: "Planificador (slug)", kind: "text", required: true, hint: "El slug del planificador en el sitio." }],
    defaults: () => ({ definitionSlug: "" }),
    summary: (d) => s(d.definitionSlug) || "Sin elegir",
    inGuides: false,
  },
  {
    kind: "game-map",
    label: "Mapa",
    description: "Un mapa del juego con sus marcadores",
    keywords: ["mapa", "map", "ubicaciones"],
    fields: [
      { key: "mapTitle", label: "Título del mapa", kind: "text" },
      { key: "mapImageUrl", label: "Imagen del mapa", kind: "image", required: true },
    ],
    defaults: () => ({ mapTitle: "", mapImageUrl: "", markers: [], categories: [] }),
    summary: (d) => {
      const n = Array.isArray(d.markers) ? d.markers.length : 0;
      return `${s(d.mapTitle) || "Mapa"} · ${n === 1 ? "1 marcador" : `${n} marcadores`}`;
    },
    inGuides: false,
  },
  {
    kind: "smart-grid",
    label: "Tabla de datos",
    description: "Una tabla filtrable desde un dataset del sitio",
    keywords: ["tabla", "dataset", "datos", "grid"],
    fields: [{ key: "datasetId", label: "Dataset (id)", kind: "text", required: true, hint: "El id del dataset en Kitsuden." }],
    defaults: () => ({ datasetId: "", columns: [] }),
    summary: (d) => s(d.datasetId) || "Sin elegir",
    inGuides: false,
  },
  {
    kind: "streamer-widget",
    label: "Canal en directo",
    description: "Un canal de Twitch, YouTube o Kick",
    keywords: ["twitch", "kick", "directo", "stream", "canal"],
    fields: [
      {
        key: "platform",
        label: "Plataforma",
        kind: "select",
        options: [
          { value: "twitch", label: "Twitch" },
          { value: "youtube", label: "YouTube" },
          { value: "kick", label: "Kick" },
        ],
      },
      { key: "channelName", label: "Canal", kind: "text", required: true },
    ],
    defaults: () => ({ platform: "twitch", channelName: "" }),
    summary: (d) => [s(d.channelName), s(d.platform)].filter(Boolean).join(" · ") || "Sin canal",
    inGuides: false,
  },
  {
    kind: "comparison-slider",
    label: "Antes y después",
    description: "Dos imágenes que se comparan deslizando",
    keywords: ["antes", "después", "comparar", "comparison"],
    fields: [
      { key: "beforeImageUrl", label: "Imagen de antes", kind: "image", required: true },
      { key: "afterImageUrl", label: "Imagen de después", kind: "image", required: true },
      { key: "beforeLabel", label: "Rótulo de antes", kind: "text" },
      { key: "afterLabel", label: "Rótulo de después", kind: "text" },
    ],
    defaults: () => ({ beforeImageUrl: "", afterImageUrl: "", beforeLabel: "Antes", afterLabel: "Después" }),
    summary: (d) => `${s(d.beforeLabel) || "Antes"} / ${s(d.afterLabel) || "Después"}`,
    inGuides: false,
  },
  {
    kind: "divider",
    label: "Separador",
    description: "Una línea o un espacio entre secciones",
    keywords: ["separador", "línea", "divider", "hr"],
    fields: [
      {
        key: "style",
        label: "Estilo",
        kind: "select",
        options: [
          { value: "line", label: "Línea" },
          { value: "space", label: "Espacio" },
        ],
      },
    ],
    defaults: () => ({ style: "line" }),
    summary: (d) => (d.style === "space" ? "Espacio" : "Línea"),
    inGuides: false,
  },
  {
    // A cut marker, not content: kon-blog 2.4.0 cuts the body here for readers without access, and
    // every renderer draws nothing for it. Offered only when kon-blog knows it (the editor page).
    kind: "paywall",
    label: "Muro de pago",
    description: "Lo de abajo solo lo leen los miembros",
    keywords: ["muro", "paywall", "miembros", "pago", "suscriptores"],
    fields: [],
    defaults: () => ({}),
    summary: () => "Lo de abajo es para quien tenga acceso",
    inGuides: true,
  },
  {
    kind: "spoiler",
    label: "Spoiler",
    description: "Texto oculto hasta que el lector lo abre",
    keywords: ["spoiler", "oculto", "destripe"],
    fields: [
      { key: "title", label: "Aviso", kind: "text", required: true, hint: "Lo que se ve cerrado: «Spoiler del final»." },
      { key: "content", label: "Texto oculto", kind: "textarea", required: true },
    ],
    defaults: () => ({ title: "Spoiler", content: "" }),
    summary: (d) => s(d.title) || "Spoiler",
    inGuides: false,
    newType: true,
  },
  {
    kind: "bracket",
    label: "Bracket",
    description: "El cuadro de un torneo",
    keywords: ["bracket", "torneo", "cuadro", "esports"],
    fields: [
      { key: "title", label: "Torneo", kind: "text", required: true },
      { key: "url", label: "Página del torneo", kind: "url", required: true },
    ],
    defaults: () => ({ title: "", url: "" }),
    summary: (d) => s(d.title) || "Sin torneo",
    inGuides: false,
    newType: true,
  },
  {
    kind: "build",
    label: "Build guardada",
    description: "Una build concreta del planificador",
    keywords: ["build", "guardada", "equipo"],
    fields: [
      { key: "title", label: "Nombre de la build", kind: "text", required: true },
      { key: "url", label: "Enlace de la build", kind: "url", required: true },
    ],
    defaults: () => ({ title: "", url: "" }),
    summary: (d) => s(d.title) || "Sin build",
    inGuides: false,
    newType: true,
  },
];

export const CARD_BY_KIND = new Map(CARDS.map((c) => [c.kind, c]));

/** The cards every Kitsuden site draws today (design 4): all but the new types. */
export const DRAWN_EVERYWHERE = CARDS.filter((c) => !c.newType).map((c) => c.kind);

/** The cards a site draws: KTG_SITES `cards`, or the ones every site draws. */
export function siteCards(site: Site): { offered: CardDef[]; missing: CardDef[] } {
  // The paywall is a marker every renderer draws as nothing, so every site has it.
  const drawn = new Set([...(site.cards ?? DRAWN_EVERYWHERE), "paywall"]);
  return { offered: CARDS.filter((c) => drawn.has(c.kind)), missing: CARDS.filter((c) => !drawn.has(c.kind)) };
}

/**
 * The data a card is saved with. A new type gets `fallback: { label, url }` (design 3.3), so a
 * site that does not know it yet can draw a link instead of nothing. A spoiler's fallback has no
 * link: its title and text are the fallback.
 */
export function withFallback(kind: string, data: Record<string, unknown>): Record<string, unknown> {
  const def = CARD_BY_KIND.get(kind);
  if (!def?.newType) return data;
  if (kind === "spoiler") return { ...data, fallback: { label: s(data.title) || "Spoiler", url: null } };
  const url = s(data.url);
  return { ...data, fallback: url ? { label: s(data.title) || def.label, url } : null };
}

/** What a card still lacks before it can be published: the names of its empty required fields. */
export function missingFields(kind: string, data: unknown): string[] {
  const def = CARD_BY_KIND.get(kind);
  if (!def) return [];
  const d = (data ?? {}) as Record<string, unknown>;
  return def.fields
    .filter((f) => f.required)
    .filter((f) => {
      const v = d[f.key];
      return Array.isArray(v) ? v.length === 0 : !s(v);
    })
    .map((f) => f.label);
}
