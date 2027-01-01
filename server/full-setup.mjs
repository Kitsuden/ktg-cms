#!/usr/bin/env node
/**
 * First run of the whole stack (compose.full.yml). On a new Kitsuden it makes the first
 * administrator and installs the kons this app writes with, from Kitsuden's signed registry, the
 * way its panel does: a plan, then the install of exactly that plan.
 *
 * The compose runs it inside the Kitsuden API image, against an API started only for this and
 * listening on loopback, before the real API starts. That order matters: a kon that claims names
 * Kitsuden settles at startup (kon-games) is mounted at the next start, and the next start is the
 * real API. It keeps nothing, and running it again changes nothing that is already there.
 *
 * A `.mjs` on purpose: the compose copies this one file out of the app's image, away from the
 * package.json that makes the rest of `server/` a module.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const DEFAULT_KONS = ["kon-blog", "kon-games"];
const KON_ID = /^kon-[a-z0-9][a-z0-9-]{0,60}$/;

/**
 * The settings, from the environment, and what is wrong with them.
 * @param {Record<string, string | undefined>} env
 * @param {(path: string) => string} [readFile]
 */
export function readSettings(env, readFile = (path) => readFileSync(path, "utf-8")) {
  const problems = [];
  const text = (name) => (env[name] ?? "").trim();

  let api = text("KITSUDEN_API_URL").replace(/\/+$/, "");
  try {
    const url = new URL(api);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("not http");
  } catch {
    problems.push("KITSUDEN_API_URL must be the address of the Kitsuden API, like http://127.0.0.1:3000.");
    api = "";
  }

  // Kitsuden reads the Origin of a sign-in; it must be one it allows (ALLOWED_ORIGINS).
  let origin = "";
  try {
    origin = new URL(text("ORIGIN") || "http://localhost:4430").origin;
  } catch {
    problems.push("ORIGIN must be the address people open this app at, like https://cms.example.com.");
  }

  const kons = text("KTG_KONS")
    ? text("KTG_KONS")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    : DEFAULT_KONS;
  for (const k of kons) if (!KON_ID.test(k)) problems.push(`KTG_KONS: "${k}" is not a kon id (kon-blog, kon-games).`);
  if (!kons.includes("kon-blog")) problems.push("KTG_KONS must include kon-blog: the app writes with it.");

  let token = text("KTG_SETUP_TOKEN");
  if (!token && text("KTG_SETUP_TOKEN_FILE")) {
    try {
      token = readFile(text("KTG_SETUP_TOKEN_FILE")).trim();
    } catch {
      problems.push(`KTG_SETUP_TOKEN_FILE: ${text("KTG_SETUP_TOKEN_FILE")} cannot be read.`);
    }
  }

  const email = text("KTG_ADMIN_EMAIL");
  // A password may start or end with a space: it is taken as written.
  const password = env.KTG_ADMIN_PASSWORD ?? "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("KTG_ADMIN_EMAIL is not an email address.");
  if (Boolean(email) !== Boolean(password)) problems.push("Set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD together.");

  const wait = Number(text("KTG_SETUP_WAIT") || 600);
  return {
    problems,
    api,
    origin,
    kons: [...new Set(kons)],
    token,
    admin: email && password ? { name: text("KTG_ADMIN_NAME") || email.split("@")[0], email, password } : null,
    waitSeconds: Number.isFinite(wait) && wait > 0 ? wait : 600,
  };
}

/** The `Cookie` header for what a sign-in set. */
export function cookieHeader(setCookies) {
  return (setCookies ?? [])
    .map((c) => c.split(";")[0].trim())
    .filter((c) => c.includes("="))
    .join("; ");
}

/** Kitsuden's own words for a refusal: its problem+json, or the old `{ error }`. */
export function refusal(status, body) {
  const b = body && typeof body === "object" ? body : {};
  const nested = b.error && typeof b.error === "object" ? b.error.message : null;
  const said = [b.detail, b.message, nested, typeof b.error === "string" ? b.error : null].find((v) => typeof v === "string" && v.trim());
  const extra = [b.reason, b.hint].filter((v) => typeof v === "string" && v.trim() && v !== said);
  return [`${status}`, said ?? "no reason given", ...extra].join(": ");
}

/** Whether a plan can be installed as it is, and Kitsuden's reasons when it cannot. */
export function planVerdict(plan) {
  const p = plan && typeof plan === "object" ? plan : {};
  const reasons = [...(Array.isArray(p.problems) ? p.problems : [])];
  for (const k of Array.isArray(p.kons) ? p.kons : []) for (const x of Array.isArray(k.problems) ? k.problems : []) reasons.push(x);
  const accept = p.accept && typeof p.accept === "object" ? p.accept : null;
  if (!p.id || !accept || !Object.keys(accept).length) reasons.push("the plan names nothing to install");
  const ok = p.installable !== false && reasons.length === 0;
  return { ok, reasons: [...new Set(reasons.map(String))], accept: accept ?? {}, waitsForRestart: p.requiresRestart === true };
}

/** One module of `GET /api/modules`, whichever category it is listed under. */
export function moduleOf(modules, id) {
  const categories = modules && typeof modules === "object" && modules.categories ? Object.values(modules.categories) : [];
  for (const c of categories) for (const m of c?.modules ?? []) if (m?.key === id) return m;
  return null;
}

const say = (line) => console.log(`KTG setup: ${line}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Stop extends Error {}

/** @param {ReturnType<typeof readSettings>} s */
export async function run(s, { fetch: f = fetch, log = say } = {}) {
  const headers = { "content-type": "application/json", origin: s.origin };
  const call = async (method, path, body, extra = {}) => {
    const res = await f(`${s.api}${path}`, {
      method,
      headers: { ...headers, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await res.json().catch(() => null);
    return { res, status: res.status, data };
  };

  // 1. The API answers.
  const deadline = Date.now() + s.waitSeconds * 1000;
  for (let told = false; ; ) {
    try {
      const res = await f(`${s.api}/live`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) break;
    } catch {
      // Not up yet.
    }
    if (Date.now() > deadline) throw new Stop(`Kitsuden did not answer at ${s.api} in ${s.waitSeconds} s. Its log is just above.`);
    if (!told) log("waiting for Kitsuden to start (its first start creates the database)…");
    told = true;
    await sleep(3000);
  }

  // 2. The first administrator, once.
  const init = await call("GET", "/api/system/init-check");
  if (init.status !== 200 || typeof init.data?.initialized !== "boolean") throw new Stop(`Kitsuden did not say whether it has an administrator (${refusal(init.status, init.data)}).`);
  if (!s.admin) {
    throw new Stop(
      init.data.initialized
        ? "this Kitsuden already has an administrator. Set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD to that account so the kons can be checked."
        : "set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD in .env: the first administrator of this Kitsuden.",
    );
  }
  if (!init.data.initialized) {
    const made = await call("POST", "/api/system/setup", { name: s.admin.name, email: s.admin.email, password: s.admin.password, ...(s.token ? { setupToken: s.token } : {}) });
    if (made.status !== 200 && made.status !== 201) throw new Stop(`Kitsuden refused to make the first administrator (${refusal(made.status, made.data)}).`);
    log(`administrator ${s.admin.email} created.`);
  } else {
    log("Kitsuden already has an administrator.");
  }

  // 3. Its session.
  const signIn = await call("POST", "/api/auth/sign-in/email", { email: s.admin.email, password: s.admin.password });
  const cookie = cookieHeader(signIn.res.headers.getSetCookie?.());
  if (signIn.status !== 200 || !cookie) throw new Stop(`could not sign in as ${s.admin.email} (${refusal(signIn.status, signIn.data)}). KTG_ADMIN_PASSWORD must be that account's password.`);
  if (signIn.data?.twoFactorRedirect) throw new Stop(`${s.admin.email} signs in with a second step, which this cannot do. Install the kons from Kitsuden's panel (Kons → Catalog).`);
  const auth = { cookie };

  // 4. The kons, from the signed registry.
  const registry = await call("GET", "/api/kon-registry", undefined, auth);
  if (registry.status !== 200) throw new Stop(`${s.admin.email} cannot read the kon registry (${refusal(registry.status, registry.data)}): the account must be an administrator.`);
  const installed = await call("GET", "/api/kon-registry/installed", undefined, auth);
  const fromRegistry = new Set((installed.data?.kons ?? []).map((k) => k?.id));
  let waits = false;

  for (const id of s.kons) {
    if (fromRegistry.has(id)) {
      log(`${id} is already installed.`);
      continue;
    }
    if (!registry.data?.configured) throw new Stop(`this Kitsuden has no kon registry (${registry.data?.hint ?? registry.data?.error ?? "set KITSUDEN_KON_REGISTRY=official"}), so ${id} cannot be installed.`);

    let plan = null;
    for (let attempt = 1; ; attempt++) {
      plan = await call("POST", "/api/kon-registry/plans", { kon: id }, auth);
      // The registry is fetched from the network: a bad gateway or an outage is worth another try.
      if ((plan.status === 502 || plan.status === 503) && attempt < 4) {
        log(`${id}: the registry did not answer (${plan.status}); trying again.`);
        await sleep(5000 * attempt);
        continue;
      }
      break;
    }
    if (plan.status === 409) {
      // Already here another way: built into the image, or in Kitsuden's own config.
      log(`${id} is already part of this Kitsuden (${refusal(409, plan.data)}).`);
    } else if (plan.status !== 201 && plan.status !== 200) {
      throw new Stop(`Kitsuden could not plan the install of ${id} (${refusal(plan.status, plan.data)}).`);
    } else {
      const verdict = planVerdict(plan.data);
      if (!verdict.ok) throw new Stop(`${id} cannot be installed from the registry: ${verdict.reasons.join("; ") || "Kitsuden says it is not installable"}.`);
      const done = await call("POST", `/api/kon-registry/plans/${encodeURIComponent(plan.data.id)}/install`, { accept: verdict.accept }, auth);
      if (done.status !== 200 && done.status !== 201) throw new Stop(`Kitsuden did not install ${id} (${refusal(done.status, done.data)}).`);
      waits ||= verdict.waitsForRestart;
      log(`${Object.keys(verdict.accept).join(", ")} installed${verdict.waitsForRestart ? " (mounted at Kitsuden's next start)" : ""}.`);
    }
  }

  // 5. Switched on.
  let modules = await call("GET", "/api/modules", undefined, auth);
  for (const id of s.kons) {
    const m = moduleOf(modules.data, id);
    if (m?.enabled) continue;
    const on = await call("PATCH", `/api/modules/${encodeURIComponent(id)}`, { enabled: true }, auth);
    if (on.status !== 200) throw new Stop(`${id} is installed but Kitsuden did not switch it on (${refusal(on.status, on.data)}).`);
    log(`${id} switched on.`);
  }
  modules = await call("GET", "/api/modules", undefined, auth);
  const off = s.kons.filter((id) => !moduleOf(modules.data, id)?.enabled);
  if (off.length) throw new Stop(`${off.join(", ")} did not end up switched on. Kitsuden's panel (Kons) says why.`);

  await call("POST", "/api/auth/sign-out", {}, auth).catch(() => null);
  log(`ready: ${s.kons.join(", ")} on Kitsuden ${registry.data?.registry?.name ? `(registry "${registry.data.registry.name}")` : ""}`.trim() + ".");
  return { waitsForRestart: waits };
}

async function main() {
  const s = readSettings(process.env);
  if (s.problems.length) {
    for (const p of s.problems) say(p);
    process.exit(2);
  }
  try {
    await run(s);
  } catch (err) {
    if (err instanceof Stop) say(err.message);
    else say(`stopped by an error it did not expect: ${err?.stack ?? err}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
