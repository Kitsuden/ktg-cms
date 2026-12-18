/**
 * A post's blocks ↔ one editor document (design 3.2, "Ida y vuelta con kon-blog").
 *
 * Open: blocks in `order`; each `richtext` becomes HTML (Markdown through `marked` with GFM, as the
 * shared renderer does) and then editor nodes through tallao's `parseHTML`; every other block is a
 * card with `kind = type`, its `data` and its `id`. Consecutive text blocks become one stretch.
 *
 * Save: `splitBlocks` cuts the document at its cards. A stretch that was not touched goes back as
 * the very blocks it came from (so Markdown written by an agent stays Markdown until a person
 * edits it); a changed stretch becomes one `richtext` block with `format: "html"`, reusing the
 * stretch's first id. Template hints (`ktg:hint` cards) are never saved.
 */
import { marked } from "marked";
import { HTML_KIND, parseHTML, renderHTML, splitBlocks, type EditorDoc, type EditorNode } from "tallao/editor";

import type { ContentBlock } from "#lib/api/types.ts";

import { HINT_KIND, withFallback } from "./cards.ts";

/** A stretch of text as it was opened: its blocks, and the HTML the editor draws for it. */
export interface Stretch {
  blocks: ContentBlock[];
  html: string;
}

export interface Opened {
  doc: EditorDoc;
  stretches: Stretch[];
  /** The post kept its body in the old `content` HTML; it is now the first stretch. */
  legacy: boolean;
}

const renderCard = (c: { kind: string; data: unknown }) => (c.kind === HTML_KIND ? String((c.data as { html?: string })?.html ?? "") : null);

/** The HTML the editor writes for some nodes. */
export const htmlOf = (content: EditorNode[]) => renderHTML({ type: "doc", content }, { card: renderCard });

/** A `richtext` block's HTML: Markdown (the default, as kon-blog reads it) through marked. */
export function richtextHTML(block: ContentBlock): string {
  const text = String(block.data?.content ?? "");
  if (!text) return "";
  if (block.data?.format === "html") return text;
  return marked.parse(text, { gfm: true, async: false }) as string;
}

export const byOrder = (blocks: ContentBlock[]) => [...blocks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

export async function openBlocks(blocks: ContentBlock[] | null | undefined, legacyContent?: unknown): Promise<Opened> {
  const content: EditorNode[] = [];
  const stretches: Stretch[] = [];
  let run: { blocks: ContentBlock[]; nodes: EditorNode[] } | null = null;
  const close = () => {
    if (run) stretches.push({ blocks: run.blocks, html: htmlOf(run.nodes) });
    run = null;
  };

  const list = byOrder(blocks ?? []);
  const legacy = typeof legacyContent === "string" && legacyContent.trim() !== "" && !list.some((b) => b.type === "richtext");
  if (legacy) {
    const nodes = (await parseHTML(legacyContent as string)).content;
    content.push(...nodes);
    // No block to give back: the stretch is new, so it is always written.
    stretches.push({ blocks: [], html: "\u0000legacy" });
  }

  for (const b of list) {
    if (b.type === "richtext") {
      const nodes = (await parseHTML(richtextHTML(b))).content;
      if (!run) run = { blocks: [], nodes: [] };
      run.blocks.push(b);
      run.nodes.push(...nodes);
      content.push(...nodes);
    } else {
      close();
      content.push({ type: "card", attrs: { kind: b.type, data: b.data ?? {}, id: b.id } });
    }
  }
  close();
  if (content.length === 0) content.push({ type: "paragraph" });
  return { doc: { type: "doc", content }, stretches, legacy };
}

let counter = 0;
/** A block id: the format kon-blog's own editor uses is free text, so a random one is enough. */
export function newBlockId(): string {
  counter += 1;
  const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${counter}`;
  return `b-${rand}`;
}

/** True when a stretch has no text a reader would see (an empty paragraph left by the editor). */
function blank(nodes: EditorNode[]): boolean {
  return nodes.every((n) => n.type === "paragraph" && (n.content ?? []).every((c) => c.type === "text" && !(c.text ?? "").trim()));
}

/**
 * The document as blocks, and the stretches to compare the next save with (so a stretch saved
 * once as HTML is not rewritten again when it does not change).
 */
export function saveBlocks(doc: EditorDoc, stretches: Stretch[]): { blocks: ContentBlock[]; stretches: Stretch[] } {
  const out: ContentBlock[] = [];
  const next: Stretch[] = [];
  let t = 0;
  for (const run of splitBlocks(doc)) {
    if (run.type === "card") {
      if (run.kind === HINT_KIND) continue;
      const data = withFallback(run.kind, (run.data ?? {}) as Record<string, unknown>);
      out.push({ id: run.id ?? newBlockId(), type: run.kind, data, order: 0 });
      continue;
    }
    const before = stretches[t++];
    const html = htmlOf(run.content);
    if (before && before.html === html && before.blocks.length) {
      // Untouched: the same blocks, in the same format.
      for (const b of before.blocks) out.push({ ...b });
      next.push(before);
      continue;
    }
    if (blank(run.content)) {
      next.push({ blocks: [], html });
      continue;
    }
    const block: ContentBlock = { id: before?.blocks[0]?.id ?? newBlockId(), type: "richtext", data: { format: "html", content: html }, order: 0 };
    out.push(block);
    next.push({ blocks: [block], html });
  }
  const blocks = out.map((b, order) => ({ ...b, order }));
  // The stretches hold the same objects' final order.
  for (const st of next) st.blocks = st.blocks.map((b) => blocks.find((x) => x.id === b.id) ?? b);
  return { blocks, stretches: next };
}

/** The words of a text, for the word count: a version (2.1) or a figure (1,5) is one word. */
export function wordsOf(text: string): number {
  return (text.match(/[\p{L}\p{N}](?:[\p{L}\p{N}'’-]|[.,](?=\p{N}))*/gu) ?? []).length;
}
