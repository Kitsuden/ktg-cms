#!/usr/bin/env node
/**
 * The whole stack, once it is up (compose.full.yml): what a person does first, through the doors
 * the compose opens. Run by .github/workflows/full-stack.yml; by hand:
 *
 *   KTG_ADMIN_EMAIL=… KTG_ADMIN_PASSWORD=… node tests/full-stack-smoke.mjs
 *
 * It writes a draft article and a game named «Smoke …» and deletes neither.
 */
const CMS = (process.env.KTG_CMS_URL ?? "http://localhost:4430").replace(/\/+$/, "");
const PANEL = (process.env.KITSUDEN_ADMIN_URL ?? "http://localhost:4431").replace(/\/+$/, "");
const API = (process.env.KITSUDEN_PUBLIC_URL ?? "http://localhost:4432").replace(/\/+$/, "");
const email = process.env.KTG_ADMIN_EMAIL;
const password = process.env.KTG_ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Set KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD to the account in .env.");
  process.exit(2);
}

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
  return ok;
};
const short = (v) => JSON.stringify(v)?.slice(0, 240) ?? "";

const headers = { "content-type": "application/json", origin: CMS };
const call = async (base, method, path, body, extra = {}) => {
  const res = await fetch(`${base}${path}`, { method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Not JSON: a page.
  }
  return { status: res.status, data, text, res };
};

// The doors.
let r = await call(CMS, "GET", "/");
check("the CMS answers", r.status === 200 || (r.status >= 300 && r.status < 400), `${r.status}`);
r = await call(PANEL, "GET", "/");
check("Kitsuden's panel answers", r.status === 200, `${r.status}`);
r = await call(PANEL, "GET", "/api/version");
check("the panel reaches the API", r.status === 200 && r.data?.product === "kitsuden", short(r.data));
r = await call(API, "GET", "/api/version");
check("the API answers on its own port", r.status === 200 && typeof r.data?.version === "string", short(r.data));
console.log(`     Kitsuden ${r.data?.version}`);

// A stranger gets nothing.
r = await call(CMS, "POST", "/api/blog", { title: "no" });
check("writing without a session is refused", r.status === 401 || r.status === 403, `${r.status}`);
r = await call(CMS, "POST", "/api/system/setup", { name: "x", email: "x@example.com", password: "x".repeat(20) });
check("the CMS does not forward the first-administrator route", r.status === 404, `${r.status}`);
r = await call(API, "GET", "/api/system/init-check");
check("Kitsuden has its administrator", r.data?.initialized === true, short(r.data));

// Sign in through the CMS, as the sign-in page does.
r = await call(CMS, "POST", "/api/auth/sign-in/email", { email, password });
const cookie = (r.res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
// Its answer carries the session: the status is enough here.
if (!check("the account from .env signs in through the CMS", r.status === 200 && Boolean(cookie), `${r.status}`)) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
const auth = { cookie };
r = await call(CMS, "GET", "/api/auth/get-session", undefined, auth);
check("the session is an administrator's", r.status === 200 && r.data?.user?.role === "admin", `${r.status} role=${r.data?.user?.role}`);

// kon-blog: an article, saved and read back.
const one = (d) => d?.post ?? d?.doc ?? d?.game ?? d;
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const title = `Smoke ${stamp}`;
r = await call(CMS, "POST", "/api/blog", { title, locale: "es", blocks: [{ id: "b1", type: "richtext", data: { format: "markdown", content: "Written by the smoke test." } }] }, auth);
const post = one(r.data);
check("kon-blog: an article is created", (r.status === 200 || r.status === 201) && typeof post?.id === "string", `${r.status} ${short(r.data)}`);
if (post?.id) {
  r = await call(CMS, "PUT", `/api/blog/${post.id}/lock`, {}, auth);
  check("kon-blog: the article is locked for its writer", r.status === 200, `${r.status} ${short(r.data)}`);
  r = await call(CMS, "PATCH", `/api/blog/${post.id}`, { title: `${title} (saved)` }, auth);
  check("kon-blog: the article is saved", r.status === 200, `${r.status} ${short(r.data)}`);
  r = await call(CMS, "GET", `/api/blog/${post.id}`, undefined, auth);
  check("kon-blog: and read back, body included", r.status === 200 && one(r.data)?.title === `${title} (saved)` && r.text.includes("Written by the smoke test."), `${r.status} ${short(one(r.data)?.title)}`);
  r = await call(CMS, "DELETE", `/api/blog/${post.id}/lock`, undefined, auth);
  check("kon-blog: the lock is released", r.status < 300, `${r.status}`);
}
const day = 864e5;
r = await call(CMS, "GET", `/api/blog/calendar?from=${encodeURIComponent(new Date(Date.now() - 30 * day).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 30 * day).toISOString())}`, undefined, auth);
check("kon-blog: the calendar answers", r.status === 200, `${r.status} ${short(r.data)}`);
r = await call(CMS, "GET", "/api/media?type=image&limit=10", undefined, auth);
check("the media library answers", r.status === 200, `${r.status}`);

// kon-games: mounted only at a start, so this is what the two-step first run is for.
r = await call(CMS, "GET", "/api/games?limit=5&includeMedia=false", undefined, auth);
check("kon-games: the game list answers", r.status === 200, `${r.status} ${short(r.data)}`);
r = await call(API, "POST", "/api/games", { title, slug: `smoke-${stamp}`, status: "published" }, auth);
const game = one(r.data);
check("kon-games: a game is created in Kitsuden", (r.status === 200 || r.status === 201) && typeof game?.id === "string", `${r.status} ${short(r.data)}`);
if (game?.id) {
  const glossary = [{ term: "Rover", keep: true }, { term: "Echo", translations: { es: "Eco" } }];
  r = await call(CMS, "PATCH", `/api/games/${game.id}`, { glossary }, auth);
  check("kon-games: its glossary is saved through the CMS", r.status === 200, `${r.status} ${short(r.data)}`);
  r = await call(CMS, "GET", `/api/games/${game.id}?includeMedia=false`, undefined, auth);
  check("kon-games: and read back", r.status === 200 && one(r.data)?.glossary?.length === 2, `${r.status} ${short(one(r.data)?.glossary)}`);
}

// «Día de parche»: the core's releases know both kons.
r = await call(CMS, "GET", "/api/releases/kinds", undefined, auth);
const kinds = JSON.stringify(r.data ?? "");
check("releases know articles and game patches", r.status === 200 && kinds.includes("blog:post") && kinds.includes("games:patch"), `${r.status} ${kinds.slice(0, 200)}`);

r = await call(CMS, "POST", "/api/auth/sign-out", {}, auth);
check("sign-out", r.status === 200, `${r.status}`);

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
