// AI on a selection of the body (rewrite.ts): the selection goes as Markdown with the post's
// language, title and id; the answer replaces it only if the text there is still the same.
import { describe, expect, it, vi } from "vitest";
import type { SelectedText } from "tallao/editor";

import { ApiError, type AssistResult } from "#lib/api/types.ts";
import { REWRITES, REWRITE_MAX, rewriteMessage, rewriteSelection, rewriteTools } from "#lib/cms/rewrite.ts";

const post = { id: "p1", locale: "es", title: "Guía de Echo" };
const sel = (markdown: string, text = markdown.replace(/\*/g, "")): SelectedText => ({ text, markdown, from: 1, to: 1 + text.length, blocks: 1 });
const answer = (result: string | null): AssistResult => ({ task: "shorten", result, suggestions: [], glossaryTerms: 2 });

describe("rewriteSelection", () => {
  it("sends the Markdown with the post and puts the answer back", async () => {
    const assist = vi.fn(async () => answer("  Usa **hielo**.  "));
    const replace = vi.fn(() => true);
    const out = await rewriteSelection({ api: { assist }, post, replace }, "shorten", sel("Usa el equipo de **hielo** siempre."));
    expect(assist).toHaveBeenCalledWith({ task: "shorten", text: "Usa el equipo de **hielo** siempre.", locale: "es", title: "Guía de Echo", postId: "p1" });
    expect(replace).toHaveBeenCalledWith(expect.objectContaining({ markdown: "Usa el equipo de **hielo** siempre." }), "Usa **hielo**.");
    expect(out).toEqual({ kind: "done", glossaryTerms: 2 });
  });

  it("is stale when the editor refuses: the text changed while the model wrote", async () => {
    const out = await rewriteSelection({ api: { assist: async () => answer("Otro") }, post, replace: () => false }, "proofread", sel("Texto"));
    expect(out).toEqual({ kind: "stale" });
  });

  it("asks nothing for an empty or too long selection, and reports the API's error", async () => {
    const assist = vi.fn(async () => answer("x"));
    const ctx = { api: { assist }, post, replace: () => true };
    expect(await rewriteSelection(ctx, "shorten", sel("x".repeat(REWRITE_MAX + 1)))).toEqual({ kind: "too-long" });
    expect(await rewriteSelection(ctx, "shorten", sel("   "))).toEqual({ kind: "empty" });
    expect(assist).not.toHaveBeenCalled();
    const failing = { ...ctx, api: { assist: async () => Promise.reject(new ApiError(429, "Se acabó el cupo de IA de hoy")) } };
    expect(await rewriteSelection(failing, "lengthen", sel("Texto"))).toEqual({ kind: "failed", message: "Se acabó el cupo de IA de hoy" });
    const blank = { ...ctx, api: { assist: async () => answer(null) } };
    expect((await rewriteSelection(blank, "lengthen", sel("Texto"))).kind).toBe("failed");
  });
});

describe("the toolbar and its messages", () => {
  it("offers Acortar, Alargar and Corregir, each running its task", () => {
    const run = vi.fn();
    const tools = rewriteTools(run);
    expect(tools.map((t) => t.label)).toEqual(["Acortar", "Alargar", "Corregir"]);
    tools[2].run(sel("Hola"));
    expect(run).toHaveBeenCalledWith(REWRITES[2], expect.objectContaining({ text: "Hola" }));
  });

  it("says how to undo, and what to do when the text changed", () => {
    expect(rewriteMessage(REWRITES[0], { kind: "done", glossaryTerms: 0 })).toEqual({ tone: "success", text: "Texto acortado. Ctrl+Z lo deshace." });
    expect(rewriteMessage(REWRITES[0], { kind: "stale" }).tone).toBe("info");
  });
});
