/**
 * Starting points by kind of article (design 5). A template is an article to start from: headings
 * already in place, guidance in `ktg:hint` cards (never saved, cards.ts HINT_KIND), and the cards
 * that kind of article usually has, still empty. It is not a type in the database.
 */
import type { EditorDoc, EditorNode } from "tallao/editor";

import type { Layout } from "#lib/api/types.ts";

import { CARD_BY_KIND, HINT_KIND } from "./cards.ts";
import { newBlockId } from "./blocks.ts";

export interface Template {
  id: string;
  name: string;
  description: string;
  layout: Layout;
  doc: () => EditorDoc;
}

const h2 = (text: string): EditorNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const hint = (text: string): EditorNode => ({ type: "card", attrs: { kind: HINT_KIND, data: { text }, id: newBlockId() } });
const card = (kind: string, data: Record<string, unknown> = {}): EditorNode => ({
  type: "card",
  attrs: { kind, data: { ...(CARD_BY_KIND.get(kind)?.defaults() ?? {}), ...data }, id: newBlockId() },
});
const p = (): EditorNode => ({ type: "paragraph" });
const doc = (...content: EditorNode[]): EditorDoc => ({ type: "doc", content });

export const TEMPLATES: Template[] = [
  {
    id: "blank",
    name: "En blanco",
    description: "Un documento vacío",
    layout: "article",
    doc: () => doc(p()),
  },
  {
    id: "guide",
    name: "Guía",
    description: "Resumen, requisitos, pasos y errores comunes",
    layout: "tips",
    doc: () =>
      doc(
        hint("Resume en dos líneas qué consigue el lector con esta guía."),
        p(),
        h2("Qué necesitas"),
        hint("Nivel, objetos o progreso previo. Una lista corta."),
        p(),
        h2("Paso a paso"),
        hint("Un título por paso. La plantilla «tips» los numera."),
        p(),
        card("character-builder"),
        h2("Errores comunes"),
        p(),
      ),
  },
  {
    id: "patch",
    name: "Notas de parche",
    description: "Lo importante, los cambios por sección y a quién beneficia",
    layout: "article",
    doc: () =>
      doc(
        hint("Versión y fecha del parche, en la primera frase."),
        p(),
        h2("Lo importante"),
        hint("Tres puntos como mucho."),
        p(),
        h2("Cambios"),
        hint("Una sección por sistema: personajes, objetos, modos."),
        p(),
        card("smart-grid"),
        h2("A quién beneficia"),
        p(),
      ),
  },
  {
    id: "news",
    name: "Noticia",
    description: "Entradilla, qué ha pasado, fuente y qué significa",
    layout: "article",
    doc: () =>
      doc(
        hint("La entradilla: qué, quién y cuándo, en una frase."),
        p(),
        h2("Qué ha pasado"),
        hint("Enlaza la fuente original con Ctrl+K."),
        p(),
        h2("Qué significa"),
        p(),
        card("embed"),
      ),
  },
  {
    id: "review",
    name: "Review",
    description: "Lo mejor y lo peor, secciones y veredicto",
    layout: "article",
    doc: () =>
      doc(
        hint("De qué juego hablas, en qué plataforma lo jugaste y cuántas horas."),
        p(),
        card("callout", { variant: "success", title: "Lo mejor" }),
        card("callout", { variant: "warning", title: "Lo peor" }),
        h2("Jugabilidad"),
        p(),
        h2("Apartado técnico"),
        p(),
        h2("Veredicto"),
        p(),
      ),
  },
  {
    id: "tierlist",
    name: "Tier list",
    description: "Criterios, la tier list y por qué cada tier",
    layout: "article",
    doc: () =>
      doc(
        hint("Qué criterios usas: modo de juego, nivel, parche."),
        p(),
        card("tier-list"),
        h2("Por qué cada tier"),
        p(),
        h2("Cambios desde la anterior"),
        p(),
      ),
  },
];

export const TEMPLATE_BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));
