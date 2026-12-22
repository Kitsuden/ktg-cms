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

/**
 * Where each saved block starts in the editor: its id → the index of the top-level node in
 * `doc.content` (a card is its own node; a text block points at the start of its stretch). The
 * site's preview names the block a person clicked by its id; this turns it into a place to show.
 */
export type Anchors = Record<string, number>;

export interface Opened {
  doc: EditorDoc;
  stretches: Stretch[];
  anchors: Anchors;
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
  const anchors: Anchors = {};
  let run: { blocks: ContentBlock[]; nodes: EditorNode[]; start: number } | null = null;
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
      if (!run) run = { blocks: [], nodes: [], start: content.length };
      if (b.id) anchors[b.id] = run.start;
      run.blocks.push(b);
      run.nodes.push(...nodes);
      content.push(...nodes);
    } else {
      close();
      if (b.id) anchors[b.id] = content.length;
      content.push({ type: "card", attrs: { kind: b.type, data: b.data ?? {}, id: b.id } });
    }
  }
  close();
  if (content.length === 0) content.push({ type: "paragraph" });
  return { doc: { type: "doc", content }, stretches, anchors, legacy };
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

/** Where each run of `splitBlocks(doc)` starts in `doc.content`, by the same rule it cuts with. */
export function runStarts(doc: EditorDoc): number[] {
  const starts: number[] = [];
  let inText = false;
  (doc.content ?? []).forEach((node, i) => {
    if (node.type === "card" && node.attrs?.kind !== HTML_KIND) {
      starts.push(i);
      inText = false;
    } else if (!inText) {
      starts.push(i);
      inText = true;
    }
  });
  return starts;
}

/**
 * The document as blocks, and the stretches to compare the next save with (so a stretch saved
 * once as HTML is not rewritten again when it does not change).
 */
export function saveBlocks(doc: EditorDoc, stretches: Stretch[]): { blocks: ContentBlock[]; stretches: Stretch[]; anchors: Anchors } {
  const out: ContentBlock[] = [];
  const next: Stretch[] = [];
  const anchors: Anchors = {};
  const starts = runStarts(doc);
  let t = 0;
  let r = -1;
  for (const run of splitBlocks(doc)) {
    const start = starts[++r] ?? 0;
    if (run.type === "card") {
      if (run.kind === HINT_KIND) continue;
      const data = withFallback(run.kind, (run.data ?? {}) as Record<string, unknown>);
      const id = run.id ?? newBlockId();
      anchors[id] = start;
      out.push({ id, type: run.kind, data, order: 0 });
      continue;
    }
    const before = stretches[t++];
    const html = htmlOf(run.content);
    if (before && before.html === html && before.blocks.length) {
      // Untouched: the same blocks, in the same format.
      for (const b of before.blocks) {
        if (b.id) anchors[b.id] = start;
        out.push({ ...b });
      }
      next.push(before);
      continue;
    }
    if (blank(run.content)) {
      next.push({ blocks: [], html });
      continue;
    }
    const block: ContentBlock = { id: before?.blocks[0]?.id ?? newBlockId(), type: "richtext", data: { format: "html", content: html }, order: 0 };
    anchors[block.id] = start;
    out.push(block);
    next.push({ blocks: [block], html });
  }
  const blocks = out.map((b, order) => ({ ...b, order }));
  // The stretches hold the same objects' final order.
  for (const st of next) st.blocks = st.blocks.map((b) => blocks.find((x) => x.id === b.id) ?? b);
  return { blocks, stretches: next, anchors };
}

/** The words of a text, for the word count: a version (2.1) or a figure (1,5) is one word. */
export function wordsOf(text: string): number {
  return (text.match(/[\p{L}\p{N}](?:[\p{L}\p{N}'’-]|[.,](?=\p{N}))*/gu) ?? []).length;
}
