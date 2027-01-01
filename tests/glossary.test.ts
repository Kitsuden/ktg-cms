// A game's glossary on the screen (glossary.ts): rows in and out, kon-games' limits, the site's
// languages first, search, and saving that stops when someone changed it meanwhile.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { demoApi } from "#lib/api/demo.ts";
import type { GlossaryEntry } from "#lib/api/types.ts";
import { entriesOf, filterRows, GLOSSARY_MAX, localesOf, newRow, problemsOf, rowsOf, sameGlossary, saveGlossary } from "#lib/cms/glossary.ts";

const entries: GlossaryEntry[] = [
  { term: "Rover", keep: true, note: "Protagonista" },
  { term: "Echo", translations: { es: "Eco", pt: "Eco" } },
];

describe("rows and entries", () => {
  it("round-trips, trims, drops empty rows and the names of a kept term", () => {
    const rows = rowsOf(entries);
    expect(entriesOf(rows)).toEqual(entries);
    rows[0].translations.es = "Viajero";
    rows[1].term = "  Echo ";
    rows[1].translations.en = "   ";
    rows.push(newRow());
    expect(entriesOf(rows)).toEqual(entries);
    expect(entriesOf([newRow()])).toBeNull();
    expect(sameGlossary([], null)).toBe(true);
  });

  it("a glossary read back from Kitsuden is the one that was sent, whatever order its keys come in", () => {
    // jsonb gives the keys back sorted: `keep` before `term`, `es` before `pt`.
    const stored = [
      { keep: true, note: "Protagonista", term: "Rover" },
      { term: "Echo", translations: { pt: "Eco", es: "Eco" } },
    ] as GlossaryEntry[];
    expect(sameGlossary(entriesOf(rowsOf(stored)), stored)).toBe(true);
    expect(sameGlossary(entries, stored)).toBe(true);
    // A kept term never sends names, so names stored with it change nothing.
    expect(sameGlossary([{ term: "Rover", keep: true }], [{ term: "Rover", keep: true, translations: { es: "Errante" } }])).toBe(true);
  });

  it("and a real change is still one", () => {
    expect(sameGlossary(entries, [entries[1]!, entries[0]!])).toBe(false);
    expect(sameGlossary(entries, [entries[0]!, { term: "Echo", translations: { es: "Eco", pt: "Eco", en: "Echo" } }])).toBe(false);
    expect(sameGlossary(entries, [{ term: "Rover", note: "Protagonista" }, entries[1]!])).toBe(false);
    expect(sameGlossary(entries, [{ ...entries[0]!, note: "Otra" }, entries[1]!])).toBe(false);
    expect(sameGlossary(entries, [entries[0]!])).toBe(false);
  });

  it("says what is wrong with a row, as kon-games would refuse it", () => {
    const rows = rowsOf(entries);
    const dup = { ...newRow("echo"), translations: { es: "Eco" } };
    const nothing = newRow("Tacet");
    const noTerm = { ...newRow(), translations: { es: "Resonador" } };
    const long = { ...newRow("x".repeat(121)), keep: true };
    const { rows: problems, list } = problemsOf([...rows, dup, nothing, noTerm, long]);
    expect(problems.get(dup.key)).toMatch(/ya está/);
    expect(problems.get(nothing.key)).toMatch(/No traducir/);
    expect(problems.get(noTerm.key)).toMatch(/Escribe el término/);
    expect(problems.get(long.key)).toMatch(/120/);
    expect(problems.has(rows[0].key)).toBe(false);
    expect(list).toBeNull();
    const many = Array.from({ length: GLOSSARY_MAX + 1 }, (_, i) => ({ ...newRow(`T${i}`), keep: true }));
    expect(problemsOf(many).list).toMatch(/300/);
  });

  it("shows the site's languages first, then the others the glossary has; search ignores accents", () => {
    const rows = rowsOf([...entries, { term: "Tacet Discord", translations: { es: "Discordia Tácita", fr: "Discorde" } }]);
    expect(localesOf(["es", "en"], rows)).toEqual(["es", "en", "pt", "fr"]);
    expect(filterRows(rows, "tacita").map((r) => r.term)).toEqual(["Tacet Discord"]);
    expect(filterRows(rows, "")).toHaveLength(3);
  });
});

describe("saving", () => {
  beforeEach(() => localStorage.clear());

  it("saves on the demo and stops when someone changed the glossary meanwhile", async () => {
    const api = demoApi(() => "valhalla");
    const loaded = (await api.game("g-wuwa")).glossary ?? null;
    expect(loaded?.map((e) => e.term)).toContain("Echo");
    const mine = rowsOf(loaded);
    mine.push({ ...newRow("Sonata"), translations: { es: "Sonata" } });
    const saved = await saveGlossary(api, "g-wuwa", loaded, mine);
    expect(saved.kind).toBe("saved");

    // Someone else saves on top; my next save, from the old base, is a conflict.
    await api.saveGlossary("g-wuwa", [{ term: "Rover", keep: true }]);
    const out = await saveGlossary(api, "g-wuwa", saved.kind === "saved" ? (saved.game.glossary ?? null) : null, mine);
    expect(out).toEqual({ kind: "conflict", theirs: [{ term: "Rover", keep: true }] });
    expect((await saveGlossary(api, "g-wuwa", null, mine, true)).kind).toBe("saved");
    expect((await api.game("g-wuwa")).glossary?.map((e) => e.term)).toContain("Sonata");
  });

  it("sends null to clear it", async () => {
    const api = { game: vi.fn(async () => ({ id: "g", title: "G", slug: "g", glossary: null })), saveGlossary: vi.fn(async () => ({ id: "g", title: "G", slug: "g", glossary: null })) };
    await saveGlossary(api, "g", null, [newRow()]);
    expect(api.saveGlossary).toHaveBeenCalledWith("g", null);
  });
});
