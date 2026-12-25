/**
 * What the editor checks before publishing or scheduling: errors stop it, warnings let the person
 * go on knowing. They read only what is on screen (the SEO check of kon-blog runs in its panel).
 */
import { plainText, type EditorDoc } from "tallao/editor";

import type { BlockTypeSpec } from "../api/types.ts";
import { CARD_BY_KIND, cardDef, HINT_KIND, missingFields } from "./cards.ts";
import { wordsOf } from "./blocks.ts";

export interface Check {
  level: "error" | "warning" | "info";
  text: string;
}

export interface CheckInput {
  title: string;
  metaDescription: string;
  excerpt: string;
  layout: string;
  doc: EditorDoc;
  /** The kinds the site draws. */
  offered: Set<string>;
  /** The post has games: it may also show as a guide under /<juego>/. */
  hasGames: boolean;
  warned: Set<string>;
  /** kon-blog 2.4.0: who can read it, and whether it goes by email. Absent on an older kon-blog. */
  access?: "public" | "members" | "paid";
  emailMode?: "web_and_email" | "email_only" | "none" | null;
  /** The block types the core declares (V2): what a card needs comes from there when it does. */
  specs?: ReadonlyMap<string, BlockTypeSpec>;
}

export function checks(input: CheckInput): Check[] {
  const out: Check[] = [];
  const nodes = input.doc.content ?? [];
  const cards = nodes.filter((n) => n.type === "card").map((n) => n.attrs ?? {});
  const words = wordsOf(plainText(input.doc));

  if (!input.title.trim()) out.push({ level: "error", text: "El artículo no tiene título." });
  if (words === 0 && cards.filter((c) => c.kind !== HINT_KIND).length === 0) out.push({ level: "error", text: "El artículo está vacío." });

  for (const c of cards) {
    const kind = String(c.kind ?? "");
    if (kind === HINT_KIND) continue;
    const spec = input.specs?.get(kind) ?? null;
    const def = cardDef(kind, spec);
    if (!def) continue;
    const lacks = missingFields(kind, c.data, spec);
    if (lacks.length) out.push({ level: "warning", text: `La tarjeta «${def.label}» está incompleta: falta ${lacks.join(", ").toLowerCase()}. El sitio la mostrará vacía.` });
    // A type only the core declares: the CMS does not know whether the site draws it, the save says.
    if ((CARD_BY_KIND.has(kind) && !input.offered.has(kind)) || input.warned.has(String(c.id ?? ""))) {
      out.push({
        level: "warning",
        text: def.newType
          ? `Esta web todavía no muestra «${def.label}»: se verá ${kind === "spoiler" ? "su texto sin ocultar" : "un enlace"} en su lugar.`
          : `Esta web todavía no muestra «${def.label}».`,
      });
    }
    if (kind === "image-gallery" && Array.isArray((c.data as { images?: unknown[] })?.images)) {
      const noAlt = ((c.data as { images: { alt?: string }[] }).images ?? []).filter((i) => !i?.alt?.trim()).length;
      if (noAlt) out.push({ level: "warning", text: noAlt === 1 ? "Una imagen no tiene texto alternativo." : `${noAlt} imágenes no tienen texto alternativo.` });
    }
  }

  const walls = cards.filter((c) => c.kind === "paywall").length;
  if (input.access && input.access !== "public" && walls === 0) {
    out.push({
      level: "warning",
      text: `No hay muro de pago: quien no ${input.access === "paid" ? "pague" : "tenga cuenta"} solo verá el extracto. Pon la tarjeta «Muro de pago» donde acaba la parte libre.`,
    });
  }
  if (input.access === "public" && walls > 0) out.push({ level: "info", text: "El muro de pago no tiene efecto: el artículo es público." });
  if (walls > 1) out.push({ level: "info", text: "Hay más de un muro de pago: cuenta el primero." });
  if (input.emailMode === "email_only") out.push({ level: "info", text: "Solo por correo: se envía a la newsletter y no sale en la web." });

  if (!input.metaDescription.trim() && !input.excerpt.trim()) out.push({ level: "warning", text: "No hay descripción para buscadores ni extracto: Google elegirá un trozo del texto." });
  if (input.layout === "tips" && nodes.filter((n) => n.type === "heading" && n.attrs?.level === 2).length < 2) {
    out.push({ level: "warning", text: "La plantilla «Pasos» numera los títulos de sección, y hay menos de dos." });
  }
  if (input.hasGames) {
    const labels = cards.filter((c) => c.kind !== HINT_KIND && CARD_BY_KIND.get(String(c.kind))?.inGuides === false).length;
    if (labels) out.push({ level: "info", text: `${labels === 1 ? "Una tarjeta se verá" : `${labels} tarjetas se verán`} como un rótulo en las guías de /<juego>/ (en /blog se ven completas).` });
  }
  if (cards.some((c) => c.kind === HINT_KIND)) out.push({ level: "info", text: "Las notas de la plantilla no se publican." });
  return out;
}
