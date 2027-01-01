/**
 * The first run of the whole stack (server/full-setup.mjs, run by compose.full.yml): its settings,
 * and the calls it makes to a Kitsuden, here one that answers from memory with the shapes the real
 * one gave (0.9.5-beta, 2027-01-01).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { cookieHeader, DEFAULT_KONS, moduleOf, planVerdict, readSettings, refusal, run } from "../server/full-setup.mjs";

const ENV = { KITSUDEN_API_URL: "http://127.0.0.1:3000/", ORIGIN: "https://cms.example.com/x", KTG_ADMIN_EMAIL: "ana@example.com", KTG_ADMIN_PASSWORD: " una clave larga 1 " };

describe("readSettings", () => {
  it("takes the API, the origin, the account and the two kons the app writes with", () => {
    const s = readSettings(ENV);
    expect(s.problems).toEqual([]);
    expect(s.api).toBe("http://127.0.0.1:3000");
    expect(s.origin).toBe("https://cms.example.com");
    expect(s.kons).toEqual(DEFAULT_KONS);
    // The password is taken as written, spaces included; the name falls back to the mailbox.
    expect(s.admin).toEqual({ name: "ana", email: "ana@example.com", password: " una clave larga 1 " });
    expect(s.waitSeconds).toBe(600);
  });

  it("reads the token from a file, and the kons from a list", () => {
    const s = readSettings({ ...ENV, KTG_SETUP_TOKEN_FILE: "/run/token", KTG_KONS: " kon-blog , kon-games,kon-blog ,kon-members" }, () => "abc123\n");
    expect(s.token).toBe("abc123");
    expect(s.kons).toEqual(["kon-blog", "kon-games", "kon-members"]);
  });

  it("says what is wrong instead of starting", () => {
    const s = readSettings({ KITSUDEN_API_URL: "kitsuden_api:3000", ORIGIN: "nope", KTG_ADMIN_EMAIL: "ana", KTG_KONS: "kon-games,../x" });
    const all = s.problems.join("\n");
    expect(all).toContain("KITSUDEN_API_URL must be the address");
    expect(all).toContain("ORIGIN must be the address");
    expect(all).toContain('"../x" is not a kon id');
    expect(all).toContain("must include kon-blog");
    expect(all).toContain("KTG_ADMIN_EMAIL is not an email");
    expect(all).toContain("Set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD together");
  });

  it("no account is not a problem by itself: the run decides whether it needs one", () => {
    const s = readSettings({ KITSUDEN_API_URL: "http://127.0.0.1:3000" });
    expect(s.problems).toEqual([]);
    expect(s.admin).toBeNull();
    expect(s.origin).toBe("http://localhost:4430");
  });
});

describe("the small readers", () => {
  it("cookieHeader keeps the name and value of each cookie", () => {
    expect(cookieHeader(["a=1; Path=/; HttpOnly", "b=2; Secure", "broken"])).toBe("a=1; b=2");
    expect(cookieHeader(undefined)).toBe("");
  });

  it("refusal gives Kitsuden's own words", () => {
    expect(refusal(409, { detail: "Already installed", reason: "already_installed", hint: "Use the CLI" })).toBe("409: Already installed: already_installed: Use the CLI");
    expect(refusal(405, { error: { message: "Method not allowed" } })).toBe("405: Method not allowed");
    expect(refusal(403, { error: "System already initialized" })).toBe("403: System already initialized");
    expect(refusal(500, null)).toBe("500: no reason given");
  });

  it("planVerdict installs only a plan Kitsuden calls installable", () => {
    const plan = { id: "p1", installable: true, requiresRestart: true, problems: [], accept: { "kon-games@2.6.0": "989e" }, kons: [{ id: "kon-games", problems: [] }] };
    expect(planVerdict(plan)).toEqual({ ok: true, reasons: [], accept: { "kon-games@2.6.0": "989e" }, waitsForRestart: true });
    expect(planVerdict({ ...plan, installable: false, problems: ["needs an npm package"], kons: [{ id: "kon-x", problems: ["needs an npm package", "mount taken"] }] })).toMatchObject({
      ok: false,
      reasons: ["needs an npm package", "mount taken"],
    });
    expect(planVerdict({ id: "p1", installable: true, accept: {} }).ok).toBe(false);
    expect(planVerdict(null).ok).toBe(false);
  });

  it("moduleOf finds a module under any category", () => {
    const modules = { categories: { core: { modules: [{ key: "kon-media", enabled: true }] }, other: { modules: [{ key: "kon-games", enabled: false }] } } };
    expect(moduleOf(modules, "kon-games")).toEqual({ key: "kon-games", enabled: false });
    expect(moduleOf(modules, "kon-blog")).toBeNull();
    expect(moduleOf(null, "kon-blog")).toBeNull();
  });
});

/** A Kitsuden that answers from memory, and the calls it got. */
function kitsuden(state: { initialized: boolean; installed: string[]; enabled: string[]; configured?: boolean; refuse?: Record<string, [number, unknown]> }) {
  const calls: { method: string; path: string; body: any; headers: Record<string, string> }[] = [];
  const json = (status: number, data: unknown, headers: [string, string][] = []) => {
    const h = new Headers({ "content-type": "application/json" });
    for (const [k, v] of headers) h.append(k, v);
    return new Response(JSON.stringify(data), { status, headers: h });
  };
  const fetch = async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body, headers: (init.headers ?? {}) as Record<string, string> });
    const refused = state.refuse?.[`${method} ${path}`];
    if (refused) return json(refused[0], refused[1]);
    if (path === "/live") return json(200, { ok: true });
    if (path === "/api/system/init-check") return json(200, { initialized: state.initialized, setupTokenRequired: true });
    if (path === "/api/system/setup") {
      if (state.initialized) return json(403, { error: "System already initialized" });
      if (body.setupToken !== "tok") return json(403, { detail: "A setup token is required" });
      state.initialized = true;
      return json(200, { success: true });
    }
    if (path === "/api/auth/sign-in/email") return json(200, { user: {} }, [["set-cookie", "kitsuden.session=s1; Path=/; HttpOnly"]]);
    if (path === "/api/auth/sign-out") return json(200, {});
    if (path === "/api/kon-registry") return json(200, state.configured === false ? { configured: false, hint: "Set KITSUDEN_KON_REGISTRY=official" } : { configured: true, registry: { name: "official" } });
    if (path === "/api/kon-registry/installed") return json(200, { kons: state.installed.map((id) => ({ id })) });
    if (path === "/api/kon-registry/plans") {
      const id = body.kon as string;
      return json(201, { id: `plan-${id}`, installable: true, requiresRestart: id === "kon-games", problems: [], accept: { [`${id}@1.0.0`]: `sha-${id}` }, kons: [{ id, problems: [] }] });
    }
    const install = /^\/api\/kon-registry\/plans\/plan-(.+)\/install$/.exec(path);
    if (install) {
      if (body.accept[`${install[1]}@1.0.0`] !== `sha-${install[1]}`) return json(409, { detail: "The plan changed", reason: "plan_mismatch" });
      state.installed.push(install[1]!);
      state.enabled.push(install[1]!);
      return json(200, { installed: [install[1]] });
    }
    if (path === "/api/modules" && method === "GET") return json(200, { categories: { all: { modules: state.installed.map((key) => ({ key, enabled: state.enabled.includes(key) })) } } });
    const toggle = /^\/api\/modules\/(.+)$/.exec(path);
    if (toggle && method === "PATCH") {
      state.enabled.push(toggle[1]!);
      return json(200, {});
    }
    return json(404, { detail: "Not found" });
  };
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls, state };
}

const settings = (extra: Record<string, string> = {}) => readSettings({ ...ENV, KTG_SETUP_TOKEN: "tok", KTG_SETUP_WAIT: "1", ...extra });
const quiet = { log: () => {} };

describe("run", () => {
  it("on a new Kitsuden: makes the administrator with the token, then installs exactly each plan", async () => {
    const k = kitsuden({ initialized: false, installed: [], enabled: [] });
    const lines: string[] = [];
    const out = await run(settings(), { fetch: k.fetch, log: (l: string) => lines.push(l) });

    expect(out).toEqual({ waitsForRestart: true });
    expect(k.state).toMatchObject({ initialized: true, installed: ["kon-blog", "kon-games"] });
    const setup = k.calls.find((c) => c.path === "/api/system/setup")!;
    expect(setup.body).toEqual({ name: "ana", email: "ana@example.com", password: " una clave larga 1 ", setupToken: "tok" });
    expect(setup.headers.origin).toBe("https://cms.example.com");
    const installs = k.calls.filter((c) => c.path.endsWith("/install"));
    expect(installs.map((c) => c.body)).toEqual([{ accept: { "kon-blog@1.0.0": "sha-kon-blog" } }, { accept: { "kon-games@1.0.0": "sha-kon-games" } }]);
    // Every call after the sign-in carries its session.
    expect(installs.every((c) => c.headers.cookie === "kitsuden.session=s1")).toBe(true);
    expect(lines.join("\n")).toContain("kon-games@1.0.0 installed (mounted at Kitsuden's next start)");
    // The password is never printed.
    expect(lines.join("\n")).not.toContain("una clave larga");
  });

  it("a second run changes nothing", async () => {
    const k = kitsuden({ initialized: true, installed: ["kon-blog", "kon-games"], enabled: ["kon-blog", "kon-games"] });
    await run(settings(), { fetch: k.fetch, ...quiet });
    expect(k.calls.filter((c) => c.method !== "GET").map((c) => c.path)).toEqual(["/api/auth/sign-in/email", "/api/auth/sign-out"]);
  });

  it("a kon that is there but off is switched on", async () => {
    const k = kitsuden({ initialized: true, installed: ["kon-blog", "kon-games"], enabled: ["kon-blog"] });
    await run(settings(), { fetch: k.fetch, ...quiet });
    expect(k.calls.filter((c) => c.method === "PATCH").map((c) => c.path)).toEqual(["/api/modules/kon-games"]);
  });

  it("a kon built into the image (409 at the plan) is left alone and switched on", async () => {
    const k = kitsuden({ initialized: true, installed: [], enabled: [], refuse: { "POST /api/kon-registry/plans": [409, { detail: "Already installed", reason: "already_installed" }] } });
    k.state.installed = [];
    // Listed by /api/modules although the registry did not install it.
    const fetch = (async (url: string, init?: RequestInit) => {
      if (new URL(url).pathname === "/api/modules" && (init?.method ?? "GET") === "GET") {
        return new Response(JSON.stringify({ categories: { all: { modules: DEFAULT_KONS.map((key) => ({ key, enabled: k.state.enabled.includes(key) })) } } }), { status: 200 });
      }
      return k.fetch(url, init);
    }) as unknown as typeof globalThis.fetch;
    await run(settings(), { fetch, ...quiet });
    expect(k.calls.some((c) => c.path.endsWith("/install"))).toBe(false);
    expect(k.state.enabled).toEqual(["kon-blog", "kon-games"]);
  });

  it("stops with the reason when there is no account to make the administrator with", async () => {
    const k = kitsuden({ initialized: false, installed: [], enabled: [] });
    await expect(run(readSettings({ KITSUDEN_API_URL: "http://127.0.0.1:3000", KTG_SETUP_WAIT: "1" }), { fetch: k.fetch, ...quiet })).rejects.toThrow("set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD in .env");
    expect(k.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("stops with Kitsuden's words when it refuses the administrator, a plan or an install", async () => {
    let k = kitsuden({ initialized: false, installed: [], enabled: [], refuse: { "POST /api/system/setup": [422, { detail: "Password too short" }] } });
    await expect(run(settings(), { fetch: k.fetch, ...quiet })).rejects.toThrow("refused to make the first administrator (422: Password too short)");

    k = kitsuden({ initialized: true, installed: [], enabled: [], refuse: { "POST /api/kon-registry/plans": [404, { detail: "No such kon" }] } });
    await expect(run(settings(), { fetch: k.fetch, ...quiet })).rejects.toThrow("could not plan the install of kon-blog (404: No such kon)");

    k = kitsuden({ initialized: true, installed: [], enabled: [], refuse: { "POST /api/kon-registry/plans/plan-kon-blog/install": [409, { detail: "A migration failed", reason: "migration_failed" }] } });
    await expect(run(settings(), { fetch: k.fetch, ...quiet })).rejects.toThrow("did not install kon-blog (409: A migration failed: migration_failed)");
  });

  it("stops when the Kitsuden has no registry and a kon is missing", async () => {
    const k = kitsuden({ initialized: true, installed: [], enabled: [], configured: false });
    await expect(run(settings(), { fetch: k.fetch, ...quiet })).rejects.toThrow("has no kon registry (Set KITSUDEN_KON_REGISTRY=official)");
  });
});

describe("compose.full.yml", () => {
  const read = (name: string) => readFileSync(join(__dirname, "..", name), "utf-8").replace(/\r\n/g, "\n");
  const compose = read("compose.full.yml");

  it("builds every Kitsuden image from one commit, the one the README names", () => {
    const refs = [...compose.matchAll(/\$\{KITSUDEN_REF:-([0-9a-f]+)\}/g)].map((m) => m[1]);
    expect(refs.length).toBe(4);
    expect(new Set(refs).size).toBe(1);
    expect(refs[0]).toMatch(/^[0-9a-f]{40}$/);
    expect(read(".env.full.example")).toContain(`# KITSUDEN_REF=${refs[0]}`);
    expect(read("README.md")).toContain(refs[0]!.slice(0, 7));
  });

  it("runs the first-run script from this app's image, and the image carries it", () => {
    expect(compose).toContain("cp /app/server/full-setup.mjs /ktg-setup/full-setup.mjs");
    expect(compose).toContain("node /ktg-setup/full-setup.mjs");
    expect(read("Dockerfile")).toContain("COPY --from=build --chown=node:node /app/server ./server");
  });

  it("names no password: Kitsuden's secrets are generated, and the account comes from .env", () => {
    expect(compose).not.toMatch(/PASSWORD: (?!\$\{KTG_ADMIN_PASSWORD:-\})\S/);
    expect(compose).toContain("KTG_ADMIN_PASSWORD: ${KTG_ADMIN_PASSWORD:-}");
    expect(read(".env.full.example")).toMatch(/^KTG_ADMIN_PASSWORD=$/m);
  });

  it("the real API waits for the first run, and only the three doors are published", () => {
    expect(compose).toMatch(/kitsuden_bootstrap:\n\s+condition: service_completed_successfully/);
    expect([...compose.matchAll(/^\s+- "\$\{[A-Z_]+:-127\.0\.0\.1\}:\$\{([A-Z_]+):-(\d+)\}:\d+"$/gm)].map((m) => `${m[1]}=${m[2]}`)).toEqual([
      "KITSUDEN_API_PORT=4432",
      "KITSUDEN_ADMIN_PORT=4431",
      "KTG_CMS_PORT=4430",
    ]);
  });
});
