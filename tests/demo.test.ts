// The demo follows kon-blog's save rules: a save with the date it last read goes through, an
// older date is a conflict. Two saves in a row from the same editor must both go through.
import { beforeEach, describe, expect, it } from "vitest";

import { demoApi } from "#lib/api/demo.ts";

const ID = "11111111-1111-4111-8111-111111111111";

describe("demo saves", () => {
  beforeEach(() => localStorage.clear());

  it("lets the same editor save twice in a row", async () => {
    const api = demoApi(() => "valhalla");
    let post = await api.getPost(ID);
    const first = await api.updatePost(ID, { title: "Uno", expectedUpdatedAt: new Date(post.updatedAt!).toISOString() });
    post = { ...post, ...first };
    const second = await api.updatePost(ID, { title: "Dos", expectedUpdatedAt: new Date(post.updatedAt!).toISOString() });
    expect(second.title).toBe("Dos");
  });

  it("takes live state as the network would, and still answers", async () => {
    // The page hands over Svelte state: proxies, which structuredClone refuses.
    const api = demoApi(() => "valhalla");
    let post = await api.getPost(ID);
    const live = new Proxy({ templateSlug: "meta-2-1" }, {});
    const first = await api.updatePost(ID, {
      blocks: [{ id: "c1", type: "tier-list", order: 0, data: live }],
      expectedUpdatedAt: new Date(post.updatedAt!).toISOString(),
    });
    post = { ...post, ...first };
    await expect(api.updatePost(ID, { title: "Otra", expectedUpdatedAt: new Date(post.updatedAt!).toISOString() })).resolves.toBeTruthy();
  });

  it("saves the access, email and patch fields", async () => {
    const api = demoApi(() => "valhalla");
    const saved = await api.updatePost(ID, { access: "paid", accessTierIds: ["tier-pro"], emailMode: "email_only", emailNewsletterId: "nl-parches", gamePatch: "2.3" });
    expect(saved).toMatchObject({ access: "paid", accessTierIds: ["tier-pro"], emailMode: "email_only", emailNewsletterId: "nl-parches", gamePatch: "2.3" });
  });

  it("keeps an image's alt text, caption and focal point", async () => {
    const api = demoApi(() => "valhalla");
    const [m] = await api.media();
    const saved = await api.updateMedia(m.id, { altText: "Texto", caption: "Pie", focalPoint: { x: 0.2, y: 0.8 } });
    expect(saved).toMatchObject({ altText: "Texto", caption: "Pie", focalPoint: { x: 0.2, y: 0.8 } });
    expect((await api.media()).find((x) => x.id === m.id)?.focalPoint).toEqual({ x: 0.2, y: 0.8 });
  });

  it("starts over from the seed when the stored copy has an older shape", async () => {
    localStorage.setItem("ktg-cms-demo", JSON.stringify({ posts: [], session: null }));
    const api = demoApi(() => "valhalla");
    expect((await api.getPost(ID)).title).toBeTruthy();
  });
});

describe("demo: the version for the patch and the AI's help (kon-blog 2.7.0)", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the next text apart; a release applies it and its revert brings both back", async () => {
    const api = demoApi(() => "valhalla");
    const before = await api.getPost(ID);
    expect(await api.getPending(ID)).toBeNull();
    await api.savePending(ID, { title: "Mejores equipos del parche 2.2", excerpt: "Lo nuevo de 2.2" });
    expect((await api.getPost(ID)).title).toBe(before.title);
    expect((await api.getPending(ID))?.snapshot.title).toBe("Mejores equipos del parche 2.2");

    expect((await api.releaseKinds()).find((k) => k.kind === "blog:post")?.actions).toContain("apply-pending");
    const r = await api.createRelease({ name: "Parche 2.2" });
    await api.addReleaseItem(r.id, { kind: "blog:post", ref: ID, action: "apply-pending" });
    await api.publishRelease(r.id);
    const after = await api.getPost(ID);
    expect(after).toMatchObject({ title: "Mejores equipos del parche 2.2", excerpt: "Lo nuevo de 2.2", status: "published" });
    expect(await api.getPending(ID)).toBeNull();

    await api.revertRelease(r.id);
    expect((await api.getPost(ID)).title).toBe(before.title);
    expect((await api.getPending(ID))?.snapshot.title).toBe("Mejores equipos del parche 2.2");
  });

  it("a post without a pending version cannot be added to apply one", async () => {
    const api = demoApi(() => "valhalla");
    const r = await api.createRelease({ name: "Vacío" });
    await expect(api.addReleaseItem(r.id, { kind: "blog:post", ref: ID, action: "apply-pending" })).rejects.toMatchObject({ status: 409 });
  });

  it("the AI's help answers suggestions within their limits and a rewrite as one text", async () => {
    const api = demoApi(() => "valhalla");
    const titles = await api.assist({ task: "seo-title", text: "El parche 2.1 sube al equipo de hielo.", locale: "es", title: "Mejores equipos del parche 2.1 para empezar con buen pie y sin gastar" });
    expect(titles.result).toBeNull();
    expect(titles.suggestions.length).toBeGreaterThan(0);
    expect(titles.suggestions.every((t) => t.length <= 60)).toBe(true);
    const fixed = await api.assist({ task: "proofread", text: "Hola , mundo .", locale: "es" });
    expect(fixed).toMatchObject({ result: "Hola, mundo.", suggestions: [] });
  });
});
