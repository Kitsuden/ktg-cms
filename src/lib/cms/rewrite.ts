/**
 * AI on a stretch of the article body: the person selects text in the editor and picks
 * Acortar, Alargar or Corregir in its toolbar (tallao's `selectionTools`). kon-blog 2.7.0's
 * `POST /api/blog/ai/assist` gets the selection as Markdown, with the article's title and id so
 * the model sees its game's glossary, and the answer replaces the selection as one undo step.
 *
 * Nothing is written when the text changed while the model answered (the person kept typing):
 * tallao's `replaceSelection` refuses, and the page says to select it again.
 */
import type { SelectedText, SelectionTool } from "tallao/editor";

import type { CmsApi } from "#lib/api/client.ts";
import type { AssistTask } from "#lib/api/types.ts";

/** kon-blog's limit for the text of one request (ASSIST_TEXT_MAX). */
export const REWRITE_MAX = 20_000;

export interface RewriteKind {
  task: Extract<AssistTask, "shorten" | "lengthen" | "proofread">;
  label: string;
  /** Shown while the model writes. */
  working: string;
  done: string;
}

export const REWRITES: RewriteKind[] = [
  { task: "shorten", label: "Acortar", working: "Acortando el texto…", done: "Texto acortado" },
  { task: "lengthen", label: "Alargar", working: "Alargando el texto…", done: "Texto alargado" },
  { task: "proofread", label: "Corregir", working: "Corrigiendo el texto…", done: "Texto corregido" },
];

export type RewriteOutcome =
  | { kind: "done"; glossaryTerms: number }
  | { kind: "stale" }
  | { kind: "too-long" }
  | { kind: "empty" }
  | { kind: "failed"; message: string };

export interface RewriteContext {
  api: Pick<CmsApi, "assist">;
  /** The article: its language, title and id (for the glossary of its games). */
  post: { id: string; locale: string; title: string };
  /** The editor: puts the answer back where the selection was read; false when it changed. */
  replace: (selected: SelectedText, markdown: string) => boolean;
}

export async function rewriteSelection(ctx: RewriteContext, task: RewriteKind["task"], selected: SelectedText): Promise<RewriteOutcome> {
  if (selected.markdown.length > REWRITE_MAX) return { kind: "too-long" };
  if (!selected.text.trim()) return { kind: "empty" };
  try {
    const r = await ctx.api.assist({
      task,
      text: selected.markdown,
      locale: ctx.post.locale,
      title: ctx.post.title || undefined,
      postId: ctx.post.id,
    });
    const result = r.result?.trim();
    if (!result) return { kind: "failed", message: "La IA no devolvió texto. Vuelve a intentarlo." };
    return ctx.replace(selected, result) ? { kind: "done", glossaryTerms: r.glossaryTerms } : { kind: "stale" };
  } catch (e) {
    return { kind: "failed", message: e instanceof Error ? e.message : "La IA no respondió." };
  }
}

/** What the page says once a rewrite ends. */
export function rewriteMessage(kind: RewriteKind, outcome: RewriteOutcome): { tone: "success" | "info" | "error"; text: string } {
  switch (outcome.kind) {
    case "done":
      return { tone: "success", text: `${kind.done}. Ctrl+Z lo deshace.` };
    case "stale":
      return { tone: "info", text: "El texto cambió mientras la IA escribía. Selecciónalo otra vez." };
    case "too-long":
      return { tone: "error", text: "Selecciona un trozo más corto: la IA trabaja con hasta 20 000 caracteres." };
    case "empty":
      return { tone: "info", text: "Selecciona el texto que quieres cambiar." };
    default:
      return { tone: "error", text: outcome.message };
  }
}

/** The toolbar buttons; `run` gets the selection tallao read. */
export function rewriteTools(run: (kind: RewriteKind, selected: SelectedText) => void): SelectionTool[] {
  return REWRITES.map((kind) => ({ key: `ai-${kind.task}`, label: kind.label, run: (selected) => run(kind, selected) }));
}
