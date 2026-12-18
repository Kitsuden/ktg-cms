/** KTG_SITES, the cards each site offers, and the checks before publishing. */
import { describe, expect, it } from "vitest";

import { missingFields, siteCards } from "#lib/cms/cards.ts";
import { checks } from "#lib/cms/checks.ts";
import { parseSites, siteQuery, WHOLE_BLOG } from "#lib/cms/sites.ts";
import { TEMPLATES } from "#lib/cms/templates.ts";

describe("parseSites", () => {
  it("fills in the defaults", () => {
    const [s] = parseSites([{ id: "valhalla", name: "Valhalla", hub: true }]);
    expect(s).toEqual({ id: "valhalla", name: "Valhalla", url: null, collection: null, hub: true, locales: ["es", "en", "pt"], previewUrl: null, cards: null });
  });

  it("refuses what would break the app, saying where", () => {
    expect(() => parseSites([])).toThrow(/non-empty/);
    expect(() => parseSites([{ id: "Valhalla Web", name: "V" }])).toThrow(/KTG_SITES\[0\]\.id/);
    expect(() => parseSites([{ id: "a", name: "A" }, { id: "a", name: "B" }])).toThrow(/twice/);
    expect(() => parseSites([{ id: "a", name: "A", previewUrl: "https://a.example/preview" }])).toThrow(/\{token\}/);
    expect(() => parseSites([{ id: "a", name: "A", previewUrl: "javascript:alert(1)//{token}" }])).toThrow();
    expect(() => parseSites([{ id: "a", name: "A", locales: ["español"] }])).toThrow(/locales/);
  });

  it("filters the blog per site the way kon-blog reads it", () => {
    const [hub, tg] = parseSites([
      { id: "valhalla", name: "Valhalla", hub: true },
      { id: "todogachas", name: "TodoGachas", collection: "todogachas" },
    ]);
    expect(siteQuery(hub)).toEqual({ withoutCollection: "true" });
    expect(siteQuery(tg)).toEqual({ collection: "todogachas" });
    expect(siteQuery(WHOLE_BLOG)).toEqual({});
  });
});

describe("siteCards", () => {
  it("offers what every site draws, and leaves the new types out until the site lists them", () => {
    const { offered, missing } = siteCards(WHOLE_BLOG);
    expect(offered.map((c) => c.kind)).toContain("tier-list");
    expect(missing.map((c) => c.kind).sort()).toEqual(["bracket", "build", "spoiler"]);
    // The wall is a marker every renderer draws as nothing: every site has it.
    const [only] = parseSites([{ id: "b", name: "B", cards: ["tier-list"] }]);
    expect(siteCards(only).offered.map((c) => c.kind)).toEqual(["tier-list", "paywall"]);
    const [s] = parseSites([{ id: "a", name: "A", cards: ["tier-list", "spoiler"] }]);
    expect(siteCards(s).offered.map((c) => c.kind)).toEqual(["tier-list", "paywall", "spoiler"]);
  });

  it("names the required fields a card still lacks", () => {
    expect(missingFields("tier-list", {})).toEqual(["Tier list"]);
    expect(missingFields("tier-list", { templateSlug: "meta" })).toEqual([]);
    expect(missingFields("nothing-known", {})).toEqual([]);
  });
});

describe("checks", () => {
  const offered = new Set(siteCards(WHOLE_BLOG).offered.map((c) => c.kind));
  const base = { title: "Guía", metaDescription: "Una guía", excerpt: "", layout: "article", offered, hasGames: false, warned: new Set<string>() };

  it("stops an empty or untitled article", () => {
    const empty = checks({ ...base, title: " ", doc: { type: "doc", content: [{ type: "paragraph" }] } });
    expect(empty.filter((c) => c.level === "error").map((c) => c.text)).toEqual(["El artículo no tiene título.", "El artículo está vacío."]);
  });

  it("warns of incomplete cards, cards the site cannot draw and images with no alt text", () => {
    const list = checks({
      ...base,
      doc: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Texto" }] },
          { type: "card", attrs: { kind: "tier-list", data: {}, id: "a" } },
          { type: "card", attrs: { kind: "bracket", data: { title: "Copa", url: "https://x.example" }, id: "b" } },
          { type: "card", attrs: { kind: "image-gallery", data: { images: [{ url: "/m/1.webp", alt: "" }] }, id: "c" } },
        ],
      },
    });
    const texts = list.map((c) => c.text).join("\n");
    expect(list.every((c) => c.level !== "error")).toBe(true);
    expect(texts).toContain("«Tier list» está incompleta");
    expect(texts).toContain("todavía no muestra «Bracket»: se verá un enlace");
    expect(texts).toContain("Una imagen no tiene texto alternativo.");
  });

  it("asks for a wall on a members or paid article, and says when it does nothing", () => {
    const text = { type: "paragraph", content: [{ type: "text", text: "Texto" }] };
    const wall = { type: "card", attrs: { kind: "paywall", data: {}, id: "w" } };
    const paid = checks({ ...base, access: "paid", doc: { type: "doc", content: [text] } }).map((c) => c.text);
    expect(paid.some((t) => t.startsWith("No hay muro de pago: quien no pague"))).toBe(true);
    expect(checks({ ...base, access: "paid", doc: { type: "doc", content: [text, wall] } }).some((c) => c.text.startsWith("No hay muro"))).toBe(false);
    expect(checks({ ...base, access: "public", doc: { type: "doc", content: [text, wall] } }).map((c) => c.text)).toContain("El muro de pago no tiene efecto: el artículo es público.");
    // An older kon-blog sends no access: nothing is said about walls.
    expect(checks({ ...base, doc: { type: "doc", content: [text, wall] } }).some((c) => c.text.includes("muro"))).toBe(false);
  });

  it("every template opens into an article that can be published once its hints are written over", () => {
    for (const t of TEMPLATES) {
      const doc = t.doc();
      expect(doc.type).toBe("doc");
      const errors = checks({ ...base, doc }).filter((c) => c.level === "error");
      // A blank template is empty on purpose; the others have headings to write under.
      if (t.id !== "blank") expect(errors).toEqual([]);
    }
  });
});
