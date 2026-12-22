/**
 * Editar en la web: el lado del CMS del protocolo con la vista previa del sitio
 * ============================================================================
 *
 * La vista previa del sitio (`previewUrl`) se carga en un iframe. Con «En la web» encendido, quien
 * escribe pincha un bloque de la página y el editor salta a él. El sitio cumple su parte con un
 * script en su página de vista previa (en Valhalla, `src/lib/editar-desde-el-cms.ts`); este módulo
 * es la del CMS. Versión 1 del protocolo, por `postMessage`:
 *
 *   CMS → sitio   { type: "ktg:hello" }        el sitio contesta ready, y desde ahí habla
 *                 { type: "ktg:mode", on }     enciende o apaga las marcas
 *                 { type: "ktg:reload" }       vuelve a leer la entrada (tras un autoguardado)
 *   sitio → CMS   { type: "ktg:ready", v: 1 }
 *                 { type: "ktg:select", blockId, blockType }   un bloque, por su id
 *                 { type: "ktg:select", field }                el título o la portada
 *
 * El CMS solo atiende mensajes de SU iframe (`event.source`) y con el origen de `previewUrl`, y
 * envía siempre a ese origen exacto, nunca a `"*"`.
 *
 * Un sitio sin página de vista previa se ve con una aproximación que el CMS dibuja (`srcdoc`). Esa no
 * lleva script: va en un iframe con `sandbox="allow-same-origin"` y sin `allow-scripts`, así que nada
 * de lo que haya en el texto (una tarjeta de HTML, un `onerror`) se ejecuta, y el propio CMS escucha
 * sus clics (`pickIn`). Nombra cada bloque por su posición en el editor (`index`), porque se dibuja
 * del documento del editor y no de los bloques guardados. (Un script en `srcdoc` tampoco correría:
 * hereda la CSP del CMS, que no admite scripts en línea.)
 */
import { escapeHTML, type EditorDoc } from "tallao/editor";

import { htmlOf } from "./blocks.ts";
import { specOf } from "./block-specs.svelte.ts";
import { cardDef, HINT_KIND } from "./cards.ts";

export const PROTOCOL_VERSION = 1;

export type SiteMessage =
  | { type: "ktg:ready"; v: number }
  | { type: "ktg:select"; blockId: string; blockType: string }
  | { type: "ktg:select"; field: string }
  | { type: "ktg:select"; index: number };

export type CmsMessage = { type: "ktg:hello" } | { type: "ktg:mode"; on: boolean } | { type: "ktg:reload" };

/** The origin of a site's preview page (`https://valhalla.gg/preview/{token}` → `https://valhalla.gg`). */
export function originOf(previewUrl: string | null | undefined): string | null {
  if (!previewUrl) return null;
  try {
    const url = new URL(previewUrl.replace("{token}", "t"));
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** A well-formed message from the site, or null. Ids and field names are short strings. */
export function readSiteMessage(data: unknown): SiteMessage | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const short = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
  if (d.type === "ktg:ready") return { type: "ktg:ready", v: typeof d.v === "number" ? d.v : 0 };
  if (d.type !== "ktg:select") return null;
  if (short(d.blockId)) return { type: "ktg:select", blockId: d.blockId as string, blockType: typeof d.blockType === "string" ? d.blockType.slice(0, 100) : "" };
  if (short(d.field)) return { type: "ktg:select", field: d.field as string };
  if (typeof d.index === "number" && Number.isInteger(d.index) && d.index >= 0) return { type: "ktg:select", index: d.index };
  return null;
}

/** Whether a message is from our frame: its window, with the site's origin. */
export function fromOurFrame(event: { source: unknown; origin: string }, frame: unknown, siteOrigin: string | null): boolean {
  return !!frame && event.source === frame && siteOrigin !== null && event.origin === siteOrigin;
}

/** What the CMS marks in its approximation: each top-level block, and the title. */
export const APPROXIMATION_TARGETS = "[data-ktg-index], [data-ktg-field]";

/** The block or field under a click in the approximation, as the site would name it; null outside. */
export function pickIn(element: Element | null): SiteMessage | null {
  const marked = element?.closest?.(APPROXIMATION_TARGETS);
  if (!marked) return null;
  const index = marked.getAttribute("data-ktg-index");
  if (index !== null && /^\d+$/.test(index)) return { type: "ktg:select", index: Number(index) };
  const field = marked.getAttribute("data-ktg-field");
  return field ? { type: "ktg:select", field } : null;
}

/** Where a click on the site takes the editor. */
export type Target = { kind: "block"; index: number } | { kind: "field"; field: string } | { kind: "unknown" };

export function targetOf(message: SiteMessage, indexOfBlock: (id: string) => number | undefined): Target {
  if (message.type !== "ktg:select") return { kind: "unknown" };
  if ("index" in message) return { kind: "block", index: message.index };
  if ("field" in message) return { kind: "field", field: message.field };
  const index = indexOfBlock(message.blockId);
  return index === undefined ? { kind: "unknown" } : { kind: "block", index };
}

/** The card as the reader would roughly see it when the site cannot draw it here. */
function cardHTML(kind: string, data: Record<string, unknown>): string {
  if (kind === HINT_KIND) return "";
  const def = cardDef(kind, specOf(kind));
  if (kind === "image-gallery" && Array.isArray(data.images)) {
    return data.images
      .map((i: Record<string, unknown>) => `<figure><img src="${escapeHTML(String(i.url ?? ""))}" alt="${escapeHTML(String(i.alt ?? ""))}">${i.caption ? `<figcaption>${escapeHTML(String(i.caption))}</figcaption>` : ""}</figure>`)
      .join("");
  }
  if (kind === "callout") return `<aside class="callout"><strong>${escapeHTML(String(data.title ?? ""))}</strong><p>${escapeHTML(String(data.content ?? ""))}</p></aside>`;
  if (kind === "divider") return data.style === "space" ? `<div style="height:2rem"></div>` : "<hr>";
  const label = def?.label ?? kind;
  const summary = def ? def.summary(data) : "";
  return `<div class="card"><span>${escapeHTML(label)}</span><b>${escapeHTML(summary)}</b></div>`;
}

/**
 * The article drawn by the CMS, for a site with no preview page: no site design, each top-level
 * block marked with its position in the editor. No script: the CMS listens to it from outside.
 */
export function approximationHTML(title: string, doc: EditorDoc): string {
  const body = (doc.content ?? [])
    .map((node, i) => {
      const inner = node.type === "card" && node.attrs?.kind !== "tallao:html" ? cardHTML(String(node.attrs?.kind ?? ""), (node.attrs?.data ?? {}) as Record<string, unknown>) : htmlOf([node]);
      return inner ? `<section data-ktg-index="${i}">${inner}</section>` : "";
    })
    .join("\n");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{margin:0;font:17px/1.7 system-ui,sans-serif;color:#1a1c2c;background:#fff}
      main{max-width:44rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
      h1{font-size:2.2rem;line-height:1.15;margin:0 0 1.5rem}
      h2{font-size:1.5rem;margin:2rem 0 .75rem} h3{font-size:1.2rem;margin:1.5rem 0 .5rem}
      img{max-width:100%;height:auto;border-radius:8px} figure{margin:1.5rem 0} figcaption{font-size:.85rem;color:#666}
      blockquote{border-left:3px solid #6189e8;margin:1.25rem 0;padding:.25rem 1rem;color:#444}
      pre{background:#f3f3f8;padding:1rem;border-radius:8px;overflow:auto} code{font-size:.9em}
      table{border-collapse:collapse;width:100%} td,th{border:1px solid #ddd;padding:.4rem .6rem}
      .card{display:grid;gap:.25rem;margin:1.5rem 0;padding:1rem 1.25rem;border:1px dashed #9aa0c0;border-radius:12px;background:#f7f7fc}
      .card span{font-size:.8rem;color:#666} .callout{margin:1.5rem 0;padding:1rem 1.25rem;border-radius:12px;background:#eef6ff}
      .callout p{margin:.25rem 0 0} a{color:#2b5bd7}
      .ktg-editable [data-ktg-index],.ktg-editable [data-ktg-field]{cursor:pointer;border-radius:8px;outline:2px dashed transparent;outline-offset:6px}
      .ktg-editable [data-ktg-index]:hover,.ktg-editable [data-ktg-field]:hover,.ktg-editable [data-ktg-index]:focus-visible,.ktg-editable [data-ktg-field]:focus-visible{outline-color:#6189e8}
    </style></head><body><main><h1 data-ktg-field="title">${escapeHTML(title)}</h1>${body}</main></body></html>`;
}
