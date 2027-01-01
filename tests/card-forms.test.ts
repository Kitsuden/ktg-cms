/**
 * V2: the card forms come from the core's declaration of each block type (core #114) when it serves
 * one, and from cards.ts when it does not; the deck's 0.8 keys move to their 0.9 names.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { plainText } from "tallao/editor";
import { beforeEach, describe, expect, it } from "vitest";

import { DEMO_BLOCK_TYPES } from "../src/lib/api/demo-block-types.ts";
import { demoApi } from "../src/lib/api/demo.ts";
import type { BlockTypeSpec } from "../src/lib/api/types.ts";
import { cardDef, CARD_BY_KIND, describedCard, formFields, missingFields, normalized, withFallback } from "../src/lib/cms/cards.ts";
import { checks } from "../src/lib/cms/checks.ts";

const spec = (type: string) => DEMO_BLOCK_TYPES.find((t) => t.type === type)!;

describe("the form of a card", () => {
  it("is cards.ts's when the core declares nothing", () => {
    expect(formFields("embed", null)).toBe(CARD_BY_KIND.get("embed")!.fields);
    expect(formFields("embed", { type: "embed", fields: [] })).toBe(CARD_BY_KIND.get("embed")!.fields);
  });

  it("is the core's declaration when it serves one: its keys, its inputs, Spanish labels", () => {
    const deck = formFields("deck", spec("deck"));
    expect(deck.map((f) => [f.key, f.kind])).toEqual([
      ["game", "game"],
      ["archetype", "text"],
      ["deck", "text"],
      ["view", "select"],
      ["title", "text"],
      ["note", "text"],
    ]);
    expect(deck.find((f) => f.key === "game")).toMatchObject({ label: "Juego", required: true });
    expect(deck.find((f) => f.key === "view")?.options?.[0]).toEqual({ value: "summary", label: "Ficha resumida (cifras y cartas clave)" });
    expect(deck.find((f) => f.key === "archetype")?.hint).toMatch(/\/<juego>\/meta/);
  });

  it("maps every input the core declares", () => {
    const fields: BlockTypeSpec = {
      type: "x",
      fields: [
        { key: "a", input: "boolean", label: { en: "A", es: "A" } },
        { key: "b", input: "gallery", label: { en: "B", es: "B" } },
        { key: "c", input: "json", label: { en: "C", es: "C" } },
        { key: "d", input: "image", label: { en: "D", es: "D" } },
        { key: "e", input: "remote-select", label: { en: "E", es: "E" }, source: { endpoint: "/tierlist/templates", listKey: "data", valueKey: "slug", labelKey: "title" } },
        { key: "f", input: "remote-select", label: { en: "F", es: "F" }, source: { endpoint: "/data-sets", listKey: "docs", valueKey: "id", labelKey: "name" } },
        { key: "g", input: "color-of-the-future", label: { en: "G", es: "G" } },
      ],
    };
    const out = formFields("x", fields);
    expect(out.map((f) => f.kind)).toEqual(["checkbox", "images", "json", "image", "tierlist", "remote", "text"]);
    expect(out[5].source?.endpoint).toBe("/data-sets");
  });

  it("keeps cards.ts's number limits for a declared field with the same key", () => {
    const gallery: BlockTypeSpec = { type: "image-gallery", fields: [{ key: "columns", input: "number", label: { en: "Columns", es: "Columnas" } }] };
    expect(formFields("image-gallery", gallery)[0]).toMatchObject({ kind: "number", min: 1, max: 6 });
  });

  it("exists for a type only the core declares, and knows what it lacks", () => {
    expect(cardDef("stat-compare", null)).toBeUndefined();
    const def = cardDef("stat-compare", spec("stat-compare"))!;
    expect(def.label).toBe(describedCard(spec("stat-compare")).label);
    expect(def.fields.find((f) => f.key === "datasetId")?.kind).toBe("remote");
    expect(def.fields.filter((f) => f.kind === "json").map((f) => f.key)).toEqual(["stats", "filterValue"]);
    expect(def.summary({ title: "Soportes" })).toBe("Soportes");
    const required = def.fields.filter((f) => f.required).map((f) => f.label);
    expect(required.length).toBeGreaterThan(0);
    expect(missingFields("stat-compare", { title: "x" }, spec("stat-compare"))).toEqual(required);
    expect(missingFields("stat-compare", { title: "x", datasetId: "ds", stats: [{ field: "atk" }] }, spec("stat-compare"))).toEqual([]);
    expect(missingFields("stat-compare", { title: "x" }, null)).toEqual([]);
    expect(missingFields("stat-compare", { datasetId: "ds", stats: { atk: true } }, spec("stat-compare"))).toEqual([]);
    expect(missingFields("stat-compare", { datasetId: "ds", stats: {} }, spec("stat-compare"))).toHaveLength(1);
  });
});

describe("the deck's 0.8 keys", () => {
  it("move to title and note when shown and when saved", () => {
    expect(normalized("deck", { game: "hs", titulo: "Control", nota: "Ojo" })).toEqual({ game: "hs", title: "Control", note: "Ojo" });
    expect(normalized("deck", { titulo: "Viejo", title: "Nuevo" })).toEqual({ title: "Nuevo" });
    expect(withFallback("deck", { game: "hs", titulo: "Control" })).toEqual({ game: "hs", title: "Control" });
    expect(normalized("callout", { titulo: "x" })).toEqual({ titulo: "x" });
    expect(CARD_BY_KIND.get("deck")!.defaults()).toMatchObject({ title: "", note: "" });
    expect(CARD_BY_KIND.get("deck")!.defaults()).not.toHaveProperty("titulo");
  });

  it("are refused by the demo on save, as kon-blog does", async () => {
    localStorage.clear();
    const api = demoApi(() => "cardback");
    const id = "55555555-5555-4555-8555-555555555555";
    const post = await api.getPost(id);
    await expect(api.updatePost(id, { blocks: post.blocks })).rejects.toMatchObject({ status: 422 });
    const fixed = post.blocks!.map((b) => ({ ...b, data: withFallback(b.type, (b.data ?? {}) as Record<string, unknown>) }));
    await expect(api.updatePost(id, { blocks: fixed })).resolves.toMatchObject({ id });
  });
});

describe("the publish checks", () => {
  const doc = (kind: string, data: Record<string, unknown>) => ({
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Texto" }] },
      { type: "card", attrs: { kind, data, id: "c1" } },
    ],
  });
  const base = { title: "T", metaDescription: "", excerpt: "", layout: "article", offered: new Set(["deck"]), hasGames: false, warned: new Set<string>() };

  it("ask what the declared fields require, and do not claim the site lacks a type the CMS does not know", () => {
    const d = doc("stat-compare", { title: "x" });
    expect(plainText(d as never)).toContain("Texto");
    const specs = new Map([["stat-compare", spec("stat-compare")]]);
    const out = checks({ ...base, doc: d as never, specs }).map((c) => c.text);
    expect(out.some((t) => t.includes("está incompleta"))).toBe(true);
    expect(out.some((t) => t.includes("todavía no muestra"))).toBe(false);
    expect(checks({ ...base, doc: d as never }).some((c) => c.text.includes("está incompleta"))).toBe(false);
  });
});

describe("the demo serves the declared types and their lists", () => {
  beforeEach(() => localStorage.clear());

  it("answers block types and the lists it has, and refuses the others", async () => {
    const api = demoApi(() => "valhalla");
    expect((await api.blockTypes()).map((t) => t.type)).toContain("deck");
    const sets = await api.remoteOptions({ endpoint: "/data-sets", listKey: "docs", valueKey: "id", labelKey: "name" });
    expect(sets[0]).toEqual({ value: "ds-wuwa-resonators", label: "Resonadores de Wuthering Waves" });
    await expect(api.remoteOptions({ endpoint: "/cardsim/games", listKey: "data", valueKey: "slug", labelKey: "name" })).rejects.toMatchObject({ status: 404 });
  });
});

describe("the proxy", () => {
  const hooks = readFileSync(join(__dirname, "..", "src", "lib", "server", "routes.ts"), "utf-8");
  it.each(["/api/page-builder/block-types", "/api/data-sets", "/api/builder/definitions", "/api/cardsim/games"])("lets %s through as a GET of the exact list", (path) => {
    expect(hooks).toContain(`{ prefix: "${path}", upstream: "${path}", rest: null, methods: new Set(["GET"]) }`);
  });
});
