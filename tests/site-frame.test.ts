/**
 * «Editar en la web»: from a click on the site to a place in the editor, and a preview link that
 * never publishes a published post by accident.
 */
import { describe, expect, it, vi } from "vitest";

import type { ContentBlock, PreviewLink } from "#lib/api/types.ts";
import { openBlocks, runStarts, saveBlocks } from "#lib/cms/blocks.ts";
import { HINT_KIND } from "#lib/cms/cards.ts";
import { approximationHTML, fromOurFrame, originOf, pickIn, readSiteMessage, targetOf } from "#lib/cms/site-frame.ts";
import { NOTE_BEHIND, NOTE_LIVE_ONLY, previewAddress, siteLink, type LinkDraft } from "#lib/cms/site-link.ts";
import type { Site } from "#lib/cms/sites.ts";

const md = (id: string, order: number, content: string): ContentBlock => ({ id, type: "richtext", order, data: { content } });
const card = (id: string, order: number, type: string, data: Record<string, unknown>): ContentBlock => ({ id, type, order, data });

const post: ContentBlock[] = [
  md("t1", 0, "El parche cambia **dos** cosas."),
  card("c1", 1, "tier-list", { templateSlug: "meta-2-1" }),
  md("t2", 2, "## Por qué\n\nPorque congela antes."),
  md("t3", 3, "- Hielo\n- Veneno"),
];

describe("where each block starts in the editor", () => {
  it("on open: a card is its node, a text block points at the start of its stretch", async () => {
    const opened = await openBlocks(post);
    // t1 = one paragraph (0), c1 (1), then t2 (heading + paragraph) and t3 (a list) share a stretch from 2.
    expect(opened.anchors).toEqual({ t1: 0, c1: 1, t2: 2, t3: 2 });
  });

  it("after a change before the card, the save says where everything moved", async () => {
    const opened = await openBlocks(post);
    opened.doc.content.unshift({ type: "paragraph", content: [{ type: "text", text: "Nuevo" }] });
    const { anchors } = saveBlocks(opened.doc, opened.stretches);
    expect(anchors).toEqual({ t1: 0, c1: 2, t2: 3, t3: 3 });
  });

  it("a template hint is never saved and does not shift the others", async () => {
    const opened = await openBlocks(post);
    opened.doc.content.splice(1, 0, { type: "card", attrs: { kind: HINT_KIND, data: {}, id: "h" } });
    const { anchors } = saveBlocks(opened.doc, opened.stretches);
    expect(anchors.h).toBeUndefined();
    expect(anchors.c1).toBe(2);
    expect(runStarts(opened.doc)).toEqual([0, 1, 2, 3]);
  });
});

describe("the protocol with the site", () => {
  it("the origin of a preview page", () => {
    expect(originOf("https://valhalla.gg/preview/{token}")).toBe("https://valhalla.gg");
    expect(originOf("http://localhost:4321/todogachas/preview/{token}")).toBe("http://localhost:4321");
    expect(originOf("javascript:alert(1)//{token}")).toBeNull();
    expect(originOf(undefined)).toBeNull();
  });

  it("reads only well-formed messages", () => {
    expect(readSiteMessage({ type: "ktg:ready", v: 1 })).toEqual({ type: "ktg:ready", v: 1 });
    expect(readSiteMessage({ type: "ktg:select", blockId: "c1", blockType: "tier-list" })).toEqual({ type: "ktg:select", blockId: "c1", blockType: "tier-list" });
    expect(readSiteMessage({ type: "ktg:select", field: "title" })).toEqual({ type: "ktg:select", field: "title" });
    expect(readSiteMessage({ type: "ktg:select", index: 3 })).toEqual({ type: "ktg:select", index: 3 });
    expect(readSiteMessage({ type: "ktg:select", index: -1 })).toBeNull();
    expect(readSiteMessage({ type: "ktg:select", blockId: "x".repeat(201) })).toBeNull();
    expect(readSiteMessage({ type: "otra" })).toBeNull();
    expect(readSiteMessage(null)).toBeNull();
  });

  it("listens only to its own frame, with the site's origin", () => {
    const frame = {};
    expect(fromOurFrame({ source: frame, origin: "https://valhalla.gg" }, frame, "https://valhalla.gg")).toBe(true);
    expect(fromOurFrame({ source: frame, origin: "https://malo.com" }, frame, "https://valhalla.gg")).toBe(false);
    expect(fromOurFrame({ source: {}, origin: "https://valhalla.gg" }, frame, "https://valhalla.gg")).toBe(false);
    expect(fromOurFrame({ source: frame, origin: "null" }, frame, null)).toBe(false);
    expect(fromOurFrame({ source: frame, origin: "https://valhalla.gg" }, null, "https://valhalla.gg")).toBe(false);
  });

  it("in the approximation, a click names the block by its position, or the title", () => {
    const el = (attrs: Record<string, string>, parent: unknown = null) => ({
      getAttribute: (n: string) => attrs[n] ?? null,
      closest(): unknown {
        return "data-ktg-index" in attrs || "data-ktg-field" in attrs ? this : parent && (parent as { closest(): unknown }).closest();
      },
    });
    const section = el({ "data-ktg-index": "4" });
    expect(pickIn(el({}, section) as unknown as Element)).toEqual({ type: "ktg:select", index: 4 });
    expect(pickIn(el({ "data-ktg-field": "title" }) as unknown as Element)).toEqual({ type: "ktg:select", field: "title" });
    expect(pickIn(el({ "data-ktg-index": "x" }) as unknown as Element)).toBeNull();
    expect(pickIn(el({}) as unknown as Element)).toBeNull();
  });

  it("turns a click into a place in the editor", () => {
    const where = (id: string) => ({ c1: 1 })[id as "c1"];
    expect(targetOf({ type: "ktg:select", blockId: "c1", blockType: "tier-list" }, where)).toEqual({ kind: "block", index: 1 });
    expect(targetOf({ type: "ktg:select", blockId: "zz", blockType: "x" }, where)).toEqual({ kind: "unknown" });
    expect(targetOf({ type: "ktg:select", index: 4 }, where)).toEqual({ kind: "block", index: 4 });
    expect(targetOf({ type: "ktg:select", field: "title" }, where)).toEqual({ kind: "field", field: "title" });
  });

  it("the approximation marks each block by position, escapes the title and carries no script", () => {
    const html = approximationHTML("<b>Guía</b>", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hola" }] }, { type: "card", attrs: { kind: "tier-list", data: {}, id: "c1" } }] });
    expect(html).toContain('<section data-ktg-index="0">');
    expect(html).toContain('<section data-ktg-index="1">');
    expect(html).toContain('data-ktg-field="title">&lt;b&gt;Guía&lt;/b&gt;</h1>');
    expect(html).not.toContain("<script");
  });
});

describe("the preview link never publishes", () => {
  const site = { id: "valhalla", name: "Valhalla", previewUrl: "https://valhalla.gg/preview/{token}" } as Site;
  const link = (unsaved: boolean): PreviewLink => ({ token: "tok", path: "/api/blog/preview/tok", expiresAt: "2026-12-25T00:00:00Z", unsaved });
  const draft = (status: string, state: LinkDraft["state"], flushed = true): LinkDraft & { save: ReturnType<typeof vi.fn> } => ({
    id: "p1",
    post: { status } as LinkDraft["post"],
    state,
    flush: vi.fn(async () => flushed),
    save: vi.fn(async () => true),
  });

  it("kon-blog 2.5.0: sends the autosave and asks for it, without saving", async () => {
    const d = draft("published", "dirty");
    const api = { createPreviewLink: vi.fn(async () => link(true)) };
    const l = await siteLink(site, d, api);
    expect(api.createPreviewLink).toHaveBeenCalledWith("p1", { unsaved: true });
    expect(d.flush).toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
    expect(l).toEqual({ url: "https://valhalla.gg/preview/tok", token: "tok", unsaved: true, pending: false, note: "" });
  });

  it("kon-blog 2.6.0: writing the version for the patch, the link asks for that version", async () => {
    const d = { ...draft("published", "dirty"), target: "pending" as const };
    const api = { createPreviewLink: vi.fn(async () => link(false)) };
    const l = await siteLink(site, d, api);
    expect(d.flush).toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
    expect(api.createPreviewLink).toHaveBeenCalledWith("p1");
    expect(l).toEqual({ url: "https://valhalla.gg/preview/tok?version=pending", token: "tok", unsaved: false, pending: true, note: "" });
  });

  it("the pending version goes in the query, before any fragment, whatever the site's template", () => {
    expect(previewAddress("https://a.gg/p/{token}", "t/1", false)).toBe("https://a.gg/p/t%2F1");
    expect(previewAddress("https://a.gg/p?t={token}", "t", true)).toBe("https://a.gg/p?t=t&version=pending");
    expect(previewAddress("https://a.gg/p/{token}#top", "t", true)).toBe("https://a.gg/p/t?version=pending#top");
  });

  it("an older kon-blog and a published post: never saves, and says the preview is the live version", async () => {
    const d = draft("published", "dirty");
    const l = await siteLink(site, d, { createPreviewLink: async () => link(false) });
    expect(d.save).not.toHaveBeenCalled();
    expect(l?.note).toBe(NOTE_LIVE_ONLY);
  });

  it("an older kon-blog and a draft: saves first, as before (a draft is not on the site)", async () => {
    const d = draft("draft", "dirty");
    const l = await siteLink(site, d, { createPreviewLink: async () => link(false) });
    expect(d.save).toHaveBeenCalled();
    expect(l?.note).toBe("");
  });

  it("an autosave that did not go through is said", async () => {
    const l = await siteLink(site, draft("draft", "dirty", false), { createPreviewLink: async () => link(true) });
    expect(l?.note).toBe(NOTE_BEHIND);
  });

  it("no link, no preview", async () => {
    expect(await siteLink(site, draft("draft", "idle"), { createPreviewLink: async () => Promise.reject(new Error("x")) })).toBeNull();
  });
});
