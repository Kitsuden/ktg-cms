/**
 * «Día de parche»: the words and rules of a release (releases.ts), the demo that follows the core
 * (all or none, the failure, the revert, the scheduler), and the proxy that lets the routes through.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it } from "vitest";

import { demoApi } from "../src/lib/api/demo.ts";
import type { Release, ReleaseItem } from "../src/lib/api/types.ts";
import { ApiError } from "../src/lib/api/types.ts";
import {
  actionLabel,
  canEdit,
  canPublish,
  canRevert,
  failure,
  gameName,
  gameTitleFrom,
  grouped,
  kindLabel,
  patchLine,
  validPatch,
} from "../src/lib/cms/releases.ts";

const release = (over: Partial<Release>): Release => ({
  id: "r",
  name: "Parche",
  description: null,
  site: "valhalla",
  game: null,
  patch: null,
  status: "draft",
  scheduledAt: null,
  publishedAt: null,
  revertedAt: null,
  error: null,
  failedItemId: null,
  createdBy: null,
  publishedBy: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...over,
});
const item = (over: Partial<ReleaseItem>): ReleaseItem => ({
  id: "i",
  kind: "blog:post",
  ref: "p",
  action: "publish",
  payload: {},
  title: "Guía",
  position: 0,
  appliedAt: null,
  ...over,
});

describe("the words of a release", () => {
  it("says what each change does", () => {
    expect(actionLabel(item({ action: "publish" }))).toBe("Se publica");
    expect(actionLabel(item({ action: "unpublish" }))).toBe("Se retira de la web");
    expect(actionLabel(item({ action: "apply-pending" }))).toBe("Sale su versión del parche");
    expect(actionLabel(item({ kind: "games:patch", action: "set-patch", payload: { version: " 2.4 " } }))).toBe("Pasa al parche 2.4");
    expect(actionLabel(item({ kind: "games:patch", action: "set-patch", payload: {} }))).toBe("Cambia el parche");
    expect(kindLabel("blog:post")).toBe("Artículo");
    expect(kindLabel("games:patch")).toBe("Parche del juego");
    expect(kindLabel("blocks:page")).toBe("Página");
    expect(kindLabel("tierlist:list")).toBe("tierlist:list");
  });

  it("names the game and the patch", () => {
    expect(gameName("wuthering-waves")).toBe("Wuthering Waves");
    expect(gameName(null)).toBe("");
    expect(gameTitleFrom([item({ kind: "games:patch", title: "Wuthering Waves → 2.4" })])).toBe("Wuthering Waves");
    expect(gameTitleFrom([item({})])).toBeNull();
    expect(patchLine({ game: "wuthering-waves", patch: "2.4" }, "Wuthering Waves")).toBe("Wuthering Waves · parche 2.4");
    expect(patchLine({ game: null, patch: "2.4" })).toBe("Parche 2.4");
    expect(patchLine({ game: null, patch: null })).toBe("");
  });

  it("follows the core on what can change, go out and be undone", () => {
    for (const status of ["draft", "scheduled", "failed"] as const) expect(canEdit({ status })).toBe(true);
    for (const status of ["publishing", "published", "reverting", "reverted"] as const) expect(canEdit({ status })).toBe(false);
    expect(canPublish({ status: "draft" }, 0)).toBe(false);
    expect(canPublish({ status: "failed" }, 2)).toBe(true);
    expect(canRevert({ status: "published" })).toBe(true);
    expect(canRevert({ status: "reverted" })).toBe(false);
  });

  it("accepts a patch as kon-games stores it: 1 to 40 characters", () => {
    expect(validPatch("2.4")).toBe(true);
    expect(validPatch("Temporada 3")).toBe(true);
    expect(validPatch("   ")).toBe(false);
    expect(validPatch("x".repeat(41))).toBe(false);
  });

  it("says which change stopped a failed release, and why", () => {
    const items = [item({ id: "a" }), item({ id: "b", title: "Notas" })];
    expect(failure(release({ status: "failed", error: "Post gone", failedItemId: "b" }), items)).toEqual({ item: items[1], reason: "Post gone" });
    expect(failure(release({ status: "failed", error: null, failedItemId: "zz" }), items)).toEqual({ item: null, reason: "Kitsuden no dijo por qué." });
    expect(failure(release({ status: "draft" }), items)).toBeNull();
  });

  it("groups the list: what needs attention, then what is coming (soonest first), then what went out", () => {
    const list = [
      release({ id: "pub", status: "published", publishedAt: "2026-12-10T00:00:00.000Z" }),
      release({ id: "late", status: "scheduled", scheduledAt: "2026-12-30T00:00:00.000Z" }),
      release({ id: "draft", status: "draft" }),
      release({ id: "soon", status: "scheduled", scheduledAt: "2026-12-24T00:00:00.000Z" }),
      release({ id: "bad", status: "failed" }),
    ];
    expect(grouped(list).map((g) => [g.id, g.releases.map((r) => r.id)])).toEqual([
      ["attention", ["bad"]],
      ["upcoming", ["soon", "late", "draft"]],
      ["done", ["pub"]],
    ]);
    expect(grouped([])).toEqual([]);
  });
});

describe("the demo publishes as the core does", () => {
  beforeEach(() => localStorage.clear());
  const api = () => demoApi(() => "valhalla");
  const SEEDED = "77777777-7777-4777-8777-777777777777";
  const GUIDE = "33333333-3333-4333-8333-333333333333";

  it("ships the seeded patch day: the guide goes live and the game moves to 2.4, then both come back", async () => {
    const a = api();
    expect((await a.releases({ site: "valhalla" })).map((r) => r.id)).toContain(SEEDED);
    expect(await a.releases({ site: "cardback" })).toEqual([]);
    expect((await a.getPost(GUIDE)).status).toBe("draft");

    const out = await a.publishRelease(SEEDED);
    expect(out.status).toBe("published");
    expect((await a.getPost(GUIDE)).status).toBe("published");
    expect((await a.game("g-wuwa")).currentPatch).toBe("2.4");
    expect((await a.release(SEEDED)).items.every((i) => i.appliedAt)).toBe(true);

    const back = await a.revertRelease(SEEDED);
    expect(back.status).toBe("reverted");
    expect((await a.getPost(GUIDE)).status).toBe("draft");
    expect((await a.game("g-wuwa")).currentPatch).toBe("2.3");
    await expect(a.revertRelease(SEEDED)).rejects.toMatchObject({ status: 409 });
  });

  it("applies nothing when one change fails, and says which one", async () => {
    const a = api();
    const r = await a.createRelease({ name: "Roto", site: "valhalla" });
    await a.addReleaseItem(r.id, { kind: "blog:post", ref: GUIDE, action: "publish" });
    const doomed = "11111111-1111-4111-8111-111111111111";
    const gone = await a.addReleaseItem(r.id, { kind: "blog:post", ref: doomed, action: "unpublish" });
    await a.deletePost(doomed);

    const err = await a.publishRelease(r.id).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.body.release.status).toBe("failed");
    const after = await a.release(r.id);
    expect(after).toMatchObject({ status: "failed", failedItemId: gone.id });
    expect((await a.getPost(GUIDE)).status).toBe("draft");

    // A failed release still takes changes: take the broken one out and it goes.
    await a.removeReleaseItem(r.id, gone.id);
    expect((await a.publishRelease(r.id)).status).toBe("published");
  });

  it("refuses what the core refuses", async () => {
    const a = api();
    const r = await a.createRelease({ name: "X", site: "valhalla" });
    await expect(a.addReleaseItem(r.id, { kind: "blog:post", ref: "nope", action: "publish" })).rejects.toMatchObject({ status: 404 });
    await expect(a.addReleaseItem(r.id, { kind: "blog:post", ref: GUIDE, action: "set-patch" })).rejects.toMatchObject({ status: 422 });
    await expect(a.addReleaseItem(r.id, { kind: "tierlist:list", ref: "x", action: "publish" })).rejects.toMatchObject({ status: 422 });
    await a.addReleaseItem(r.id, { kind: "blog:post", ref: GUIDE, action: "publish" });
    await expect(a.addReleaseItem(r.id, { kind: "blog:post", ref: GUIDE, action: "unpublish" })).rejects.toMatchObject({ status: 409 });
    await a.publishRelease(r.id);
    await expect(a.addReleaseItem(r.id, { kind: "games:patch", ref: "g-hsr", action: "set-patch", payload: { version: "3.5" } })).rejects.toMatchObject({ status: 409 });
    await expect(a.deleteRelease(r.id)).rejects.toMatchObject({ status: 409 });
  });

  it("schedules, unschedules, and publishes on its own when the time comes", async () => {
    const a = api();
    const r = await a.createRelease({ name: "Luego", site: "valhalla" });
    await a.addReleaseItem(r.id, { kind: "games:patch", ref: "honkai-star-rail", action: "set-patch", payload: { version: "3.5" } });
    const future = new Date(Date.now() + 3_600_000).toISOString();
    expect((await a.updateRelease(r.id, { scheduledAt: future })).status).toBe("scheduled");
    expect((await a.updateRelease(r.id, { scheduledAt: null })).status).toBe("draft");
    await a.updateRelease(r.id, { scheduledAt: new Date(Date.now() - 1000).toISOString() });
    expect((await a.release(r.id)).status).toBe("published");
    expect((await a.game("g-hsr")).currentPatch).toBe("3.5");
  });
});

describe("the demo translates with «AI»", () => {
  beforeEach(() => localStorage.clear());

  it("makes a draft in a missing language, and an autosave in an outdated one", async () => {
    const a = demoApi(() => "valhalla");
    expect((await a.aiStatus())?.ready).toBe(true);
    const guide = "33333333-3333-4333-8333-333333333333";
    const made = await a.translateWithAi(guide, "en");
    expect(made.kind).toBe("draft");
    const draft = await a.getPost(made.postId);
    expect(draft).toMatchObject({ locale: "en", status: "draft" });
    expect(draft.title.startsWith("[EN] ")).toBe(true);

    const again = await a.translateWithAi(guide, "en");
    expect(again).toEqual({ kind: "autosave", postId: made.postId });
    expect((await a.getAutosave(made.postId))?.snapshot.title).toMatch(/^\[EN\] /);
    // Unsaved work there already: refused, as kon-blog does.
    await expect(a.translateWithAi(guide, "en")).rejects.toMatchObject({ status: 409 });
    await expect(a.translateWithAi(guide, "es")).rejects.toMatchObject({ status: 400 });
  }, 15_000); // the demo «thinks» 1.4 s per translation
});

describe("the proxy lets the release routes through, and only those", () => {
  const hooks = readFileSync(join(__dirname, "..", "src", "lib", "server", "routes.ts"), "utf-8");
  const source = /prefix: "\/api\/releases",[\s\S]*?rest: (\/.*\/),/.exec(hooks)?.[1];
  const rest = new RegExp(source!.slice(1, -1));
  const id = "77777777-7777-4777-8777-777777777777";

  it("is mounted", () => {
    expect(source).toBeTruthy();
    expect(hooks).toMatch(/upstream: "\/api\/releases",\s*rest:[^\n]*\n\s*methods: new Set\(\["GET", "POST", "PATCH", "DELETE"\]\)/);
  });

  it.each(["", "/kinds", `/${id}`, `/${id}/items`, `/${id}/items/${id}`, `/${id}/publish`, `/${id}/revert`])("passes %s", (path) => {
    expect(rest.test(path)).toBe(true);
  });

  it.each(["/scheduler", `/${id}/approve`, `/${id}/items/${id}/x`, "/../admin", `/${id}/publish/`])("stops %s", (path) => {
    expect(rest.test(path)).toBe(false);
  });
});
