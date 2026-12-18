/**
 * The richtext ↔ editor round trip (design question 19): what is not touched keeps its blocks and
 * its format; what changes is written once as HTML; hints are never saved; old `content` moves in.
 */
import { describe, expect, it } from "vitest";
import type { EditorDoc, EditorNode } from "tallao/editor";

import type { ContentBlock } from "#lib/api/types.ts";
import { openBlocks, saveBlocks, wordsOf } from "#lib/cms/blocks.ts";
import { HINT_KIND } from "#lib/cms/cards.ts";

const md = (id: string, order: number, content: string): ContentBlock => ({ id, type: "richtext", order, data: { content } });
const card = (id: string, order: number, type: string, data: Record<string, unknown>): ContentBlock => ({ id, type, order, data });

const post: ContentBlock[] = [
  md("t1", 0, "El parche cambia **dos** cosas."),
  card("c1", 1, "tier-list", { templateSlug: "meta-2-1" }),
  md("t2", 2, "## Por qué\n\nPorque congela antes."),
  md("t3", 3, "- Hielo\n- Veneno"),
];

describe("openBlocks / saveBlocks", () => {
  it("gives back the same blocks, in Markdown, when nothing changed", async () => {
    const opened = await openBlocks(post);
    expect(opened.legacy).toBe(false);
    // Text, a card, then one stretch made of two consecutive richtext blocks.
    expect(opened.stretches.map((s) => s.blocks.map((b) => b.id))).toEqual([["t1"], ["t2", "t3"]]);
    const { blocks } = saveBlocks(opened.doc, opened.stretches);
    expect(blocks).toEqual(post);
  });

  it("writes a changed stretch as one HTML block with the first id, and leaves the others alone", async () => {
    const opened = await openBlocks(post);
    const doc = structuredClone(opened.doc) as EditorDoc;
    const last = doc.content.at(-1) as EditorNode;
    expect(last.type).toBe("bullet_list");
    doc.content.push({ type: "paragraph", content: [{ type: "text", text: "Y algo más." }] });
    const { blocks, stretches } = saveBlocks(doc, opened.stretches);
    expect(blocks.map((b) => b.id)).toEqual(["t1", "c1", "t2"]);
    expect(blocks[0]).toEqual(post[0]);
    expect(blocks[2].data).toMatchObject({ format: "html" });
    expect(String(blocks[2].data.content)).toContain("<h2>Por qué</h2>");
    expect(String(blocks[2].data.content)).toContain("Y algo más.");
    expect(blocks.map((b) => b.order)).toEqual([0, 1, 2]);
    // The next save, with no change, sends the same HTML block, not a new one.
    expect(saveBlocks(doc, stretches).blocks).toEqual(blocks);
  });

  it("keeps a card's id and data, and moves it with its order", async () => {
    const opened = await openBlocks(post);
    const doc = structuredClone(opened.doc) as EditorDoc;
    const i = doc.content.findIndex((n) => n.type === "card");
    const [c] = doc.content.splice(i, 1);
    doc.content.unshift(c);
    const { blocks } = saveBlocks(doc, opened.stretches);
    expect(blocks[0]).toEqual({ ...post[1], order: 0 });
  });

  it("never saves a template hint, and skips a stretch left empty", async () => {
    const doc: EditorDoc = {
      type: "doc",
      content: [
        { type: "card", attrs: { kind: HINT_KIND, data: { text: "Escribe aquí el resumen" }, id: "h1" } },
        { type: "paragraph" },
        { type: "card", attrs: { kind: "callout", data: { content: "Ojo" }, id: "c9" } },
      ],
    };
    const { blocks } = saveBlocks(doc, []);
    expect(blocks).toEqual([{ id: "c9", type: "callout", data: { content: "Ojo" }, order: 0 }]);
  });

  it("gives a new card type its fallback link, so a site that does not know it shows something", () => {
    const doc: EditorDoc = {
      type: "doc",
      content: [{ type: "card", attrs: { kind: "bracket", data: { title: "Copa", url: "https://start.gg/x" }, id: "b1" } }],
    };
    const [b] = saveBlocks(doc, []).blocks;
    expect(b.data.fallback).toEqual({ label: "Copa", url: "https://start.gg/x" });
  });

  it("moves an old `content` body into the first stretch, and writes it on save", async () => {
    const opened = await openBlocks([card("c1", 0, "divider", { style: "line" })], "<p>Texto de antes</p>");
    expect(opened.legacy).toBe(true);
    expect(opened.doc.content[0].type).toBe("paragraph");
    const { blocks } = saveBlocks(opened.doc, opened.stretches);
    expect(blocks[0]).toMatchObject({ type: "richtext", data: { format: "html", content: "<p>Texto de antes</p>" } });
    expect(blocks[1]).toMatchObject({ id: "c1", order: 1 });
  });

  it("keeps HTML the editor cannot edit, as it came", async () => {
    const html = "<p>Lleva un sanador.</p><details><summary>Truco</summary><p>Salta la ola.</p></details>";
    const opened = await openBlocks([{ id: "t1", type: "richtext", order: 0, data: { format: "html", content: html } }]);
    const doc = structuredClone(opened.doc) as EditorDoc;
    (doc.content[0].content![0] as { text: string }).text = "Lleva dos sanadores.";
    const [b] = saveBlocks(doc, opened.stretches).blocks;
    expect(String(b.data.content)).toContain("<details><summary>Truco</summary><p>Salta la ola.</p></details>");
    expect(String(b.data.content)).toContain("Lleva dos sanadores.");
  });
});

describe("wordsOf", () => {
  it("counts words with accents, numbers and apostrophes", () => {
    expect(wordsOf("El parche 2.1 sube el daño: ¡de Ruan’s equipo!")).toBe(9);
    expect(wordsOf("   ")).toBe(0);
  });
});
