/**
 * KTG Web CMS's server does two things: it serves the page, and it forwards a closed list of
 * Kitsuden's routes, so the person's session cookie works on the app's own origin:
 *
 * - `/api/blog/*`: kon-blog, all the editorial work;
 * - `/api/media` (list), `/api/media/upload`, `/api/media/:id`: the core's library;
 * - `/api/games` and `/api/games/:id` (GET): the game picker and the game's current patch;
 * - `/api/tierlist/templates` and `/api/maps/maps` (GET): the card pickers;
 * - `/api/members/tiers` and `/api/newsletter/newsletters` (GET): who can read a post, and where
 *   it is emailed;
 * - `/api/releases`, `/api/releases/kinds`, `/api/releases/:id[/items[/:itemId]|/publish|/revert]`:
 *   the core's content releases, for «Día de parche»;
 * - `/api/page-builder/block-types` (GET): the core's block types and their declared fields, for
 *   the card forms; `/api/data-sets`, `/api/builder/definitions`, `/api/cardsim/games` (GET): the
 *   lists a card field picks from;
 * - the core's account routes in AUTH_ROUTES, and its first run in SYSTEM_ROUTES;
 * - `/media/*` (GET, HEAD): Kitsuden's files, read only and without the cookie (lib/server/media.ts).
 *
 * Nothing else goes through. It forwards the person's own cookie and holds no credential, so
 * Kitsuden decides every call exactly as it does for the admin (session, role, RLS). Put the
 * app's origin in Kitsuden's ALLOWED_ORIGINS. With KITSUDEN_API_URL unset there is nothing to
 * forward to: the app runs as a demo, in memory.
 *
 * Hardening, as in KTG Bot (its hooks.server.ts says why each line is there):
 * - the visitor's address goes to Kitsuden as `X-Forwarded-For`, REPLACING what the browser sent;
 * - a write from another site is refused before it is forwarded (Origin, Sec-Fetch-Site);
 * - every answer carries headers that keep the page out of frames and referrers in check.
 */

import { KITSUDEN_API_URL } from "$app/env/private";
import type { Handle } from "@sveltejs/kit/hooks";

import { isMediaPath, mediaRequestHeaders, mediaResponseHeaders, mediaUpstream } from "#lib/server/media.ts";

type RequestEvent = Parameters<Handle>[0]["event"];
type Resolve = Parameters<Handle>[0]["resolve"];

const B = __KTG_BASE__;

/** The core's account routes, each with its one method (KTG Bot's list). */
const AUTH_ROUTES = new Map([
  ["sign-in/email", "POST"],
  ["sign-in/username", "POST"],
  ["two-factor/verify-totp", "POST"],
  ["two-factor/verify-backup-code", "POST"],
  ["get-session", "GET"],
  ["sign-out", "POST"],
]);
const SYSTEM_ROUTES = new Map([["init-check", "GET"]]);

/**
 * The other mounts: a prefix, what may follow it, and the methods. `rest` is the path after the
 * prefix, decoded; a null pattern means only the prefix itself.
 */
const MOUNTS: { prefix: string; upstream: string; rest: RegExp | null; methods: Set<string> }[] = [
  { prefix: "/api/blog", upstream: "/api/blog", rest: /^(\/.*)?$/, methods: new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]) },
  { prefix: "/api/media", upstream: "/api/media", rest: /^(\/upload|\/[0-9a-f-]{36}|\/folders)?$/, methods: new Set(["GET", "POST", "PATCH"]) },
  { prefix: "/api/games", upstream: "/api/games", rest: /^(\/[0-9a-f-]{36})?$/, methods: new Set(["GET"]) },
  // Plans for the access selector and newsletters for «Enviar por correo» (kon-members, kon-newsletter).
  { prefix: "/api/members/tiers", upstream: "/api/members/tiers", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/newsletter/newsletters", upstream: "/api/newsletter/newsletters", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/tierlist/templates", upstream: "/api/tierlist/templates", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/maps/maps", upstream: "/api/maps/maps", rest: null, methods: new Set(["GET"]) },
  // Card forms (V2): the core's block types with their declared fields, and the lists a
  // `remote-select` field picks from. Reads only, the exact list and nothing under it.
  { prefix: "/api/page-builder/block-types", upstream: "/api/page-builder/block-types", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/data-sets", upstream: "/api/data-sets", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/builder/definitions", upstream: "/api/builder/definitions", rest: null, methods: new Set(["GET"]) },
  { prefix: "/api/cardsim/games", upstream: "/api/cardsim/games", rest: null, methods: new Set(["GET"]) },
  // «Día de parche»: the core's content releases (docs/releases.md), the list, one, its changes,
  // and publishing or reverting it.
  {
    prefix: "/api/releases",
    upstream: "/api/releases",
    rest: /^(\/kinds|\/[0-9a-f-]{36}(\/items(\/[0-9a-f-]{36})?|\/publish|\/revert)?)?$/,
    methods: new Set(["GET", "POST", "PATCH", "DELETE"]),
  },
];

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const FORWARD_REQUEST = ["cookie", "content-type", "accept", "accept-language", "origin", "user-agent", "if-match"];
const FORWARD_RESPONSE = ["content-type", "set-cookie", "etag", "retry-after", "cache-control"];
/** The media upload is the largest body: 20 files of 10 MB at most, cut before reading. */
const MAX_BODY = 25_000_000;

const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

const problem = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { message } }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function crossSite(event: RequestEvent): boolean {
  if (SAFE.has(event.request.method)) return false;
  const site = event.request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = event.request.headers.get("origin");
  return !!origin && origin !== event.url.origin;
}

function visitor(event: RequestEvent): string | null {
  try {
    return event.getClientAddress();
  } catch {
    return null;
  }
}

async function forward(event: RequestEvent, path: string, noStore: boolean): Promise<Response> {
  const { request } = event;
  if (crossSite(event)) return problem(403, "Cross-site request refused");
  if (!KITSUDEN_API_URL) return problem(404, "KTG Web CMS has no Kitsuden to talk to (KITSUDEN_API_URL is empty): it runs as a demo.");

  const headers = new Headers();
  for (const name of FORWARD_REQUEST) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  const ip = visitor(event);
  if (!ip) return problem(503, "The visitor's address could not be resolved (check ADDRESS_HEADER and XFF_DEPTH)");
  headers.set("x-forwarded-for", ip);

  let body: ArrayBuffer | undefined;
  if (request.method !== "GET" && request.method !== "DELETE" && request.method !== "HEAD") {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_BODY) return problem(413, "The request is too large");
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY) return problem(413, "The request is too large");
  }

  let res: Response;
  try {
    res = await fetch(new URL(`${path}${event.url.search}`, KITSUDEN_API_URL), { method: request.method, headers, body, redirect: "manual" });
  } catch {
    return problem(502, "Kitsuden did not answer. Is the API up?");
  }
  const out = new Headers();
  for (const name of FORWARD_RESPONSE) {
    if (name === "set-cookie") for (const c of res.headers.getSetCookie()) out.append("set-cookie", c);
    else {
      const v = res.headers.get(name);
      if (v) out.set(name, v);
    }
  }
  // Drafts, sessions and locks are never kept by a cache.
  if (noStore || !out.has("cache-control")) out.set("cache-control", "no-store");
  return new Response(res.body, { status: res.status, headers: out });
}

/** One of Kitsuden's files: an image of the library or of an article. */
async function media(event: RequestEvent): Promise<Response> {
  const { request } = event;
  if (request.method !== "GET" && request.method !== "HEAD") return problem(405, "Method not allowed");
  const path = mediaUpstream(event.url.pathname, B);
  if (!path) return problem(400, "Bad path");
  if (!KITSUDEN_API_URL) return problem(404, "Not found");
  let res: Response;
  try {
    res = await fetch(new URL(path, KITSUDEN_API_URL), { method: request.method, headers: mediaRequestHeaders(request.headers, visitor(event)), redirect: "manual" });
  } catch {
    return problem(502, "Kitsuden did not answer. Is the API up?");
  }
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers: mediaResponseHeaders(res.headers) });
}

/** The path stays inside its mount: no dot segments, no encoded slashes or backslashes. */
const BAD_PATH = /(^|\/)\.\.?(\/|$)|%2f|%5c|\\/i;

async function route(event: RequestEvent, resolve: Resolve): Promise<Response> {
  const { pathname } = event.url;
  if (isMediaPath(pathname, B)) return media(event);
  if (!pathname.startsWith(`${B}/api/`)) return resolve(event);
  const path = pathname.slice(B.length);
  if (BAD_PATH.test(path)) return problem(400, "Bad path");

  for (const [prefix, routes, noStore] of [
    ["/api/auth/", AUTH_ROUTES, true],
    ["/api/system/", SYSTEM_ROUTES, true],
  ] as const) {
    if (!path.startsWith(prefix)) continue;
    const method = routes.get(path.slice(prefix.length));
    if (!method) return problem(404, "Not found");
    if (event.request.method !== method) return problem(405, "Method not allowed");
    return forward(event, path, noStore);
  }

  for (const mount of MOUNTS) {
    if (path !== mount.prefix && !path.startsWith(`${mount.prefix}/`)) continue;
    let rest = path.slice(mount.prefix.length);
    try {
      rest = decodeURIComponent(rest);
    } catch {
      return problem(400, "Bad path");
    }
    if (mount.rest ? !mount.rest.test(rest) : rest !== "") return problem(404, "Not found");
    if (!mount.methods.has(event.request.method)) return problem(405, "Method not allowed");
    return forward(event, `${mount.upstream}${path.slice(mount.prefix.length)}`, mount.prefix === "/api/blog");
  }
  return problem(404, "Not found");
}

export const handle: Handle = async ({ event, resolve }) => {
  event.locals.locale = "es";
  const res = await route(event, resolve);
  if (event.url.protocol === "https:" && !res.headers.has("strict-transport-security")) {
    try {
      res.headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
    } catch {
      // An immutable answer keeps its own headers.
    }
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    try {
      if (!res.headers.has(name)) res.headers.set(name, value);
    } catch {
      // An immutable answer (a static file) keeps its own headers.
    }
  }
  return res;
};
