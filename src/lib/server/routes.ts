/**
 * The closed list of Kitsuden routes the app forwards (hooks.server.ts says what each is for).
 * Pure, so the list is tested as it is used: `resolveApiRoute` says where a request goes, or the
 * status it gets instead.
 */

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

interface Mount {
  prefix: string;
  upstream: string;
  /** What may follow the prefix, decoded; null means only the prefix itself. */
  rest: RegExp | null;
  methods: Set<string>;
  /** When set, a method other than GET is allowed only where the rest matches this. */
  writes?: RegExp;
}

/**
 * The other mounts: a prefix, what may follow it, and the methods. `rest` is the path after the
 * prefix, decoded; a null pattern means only the prefix itself.
 */
const MOUNTS: Mount[] = [
  { prefix: "/api/blog", upstream: "/api/blog", rest: /^(\/.*)?$/, methods: new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]) },
  { prefix: "/api/media", upstream: "/api/media", rest: /^(\/upload|\/[0-9a-f-]{36}|\/folders)?$/, methods: new Set(["GET", "POST", "PATCH"]) },
  // The game picker and a game's current patch (GET); «Juegos» saves one game's glossary (PATCH on
  // that game, never on the list). Kitsuden decides who may, as for every call.
  { prefix: "/api/games", upstream: "/api/games", rest: /^(\/[0-9a-f-]{36})?$/, methods: new Set(["GET", "PATCH"]), writes: /^\/[0-9a-f-]{36}$/ },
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

const BAD_PATH = /(^|\/)\.\.?(\/|$)|%2f|%5c|\\/i;

export type ApiRoute = { upstream: string; noStore: boolean } | { status: 400 | 404 | 405; message: string };

/**
 * Where a request under `/api/` goes in Kitsuden, or why it goes nowhere.
 *
 * @param path the path without the app's base, still encoded (`/api/blog/…`)
 */
export function resolveApiRoute(path: string, method: string): ApiRoute {
  if (BAD_PATH.test(path)) return { status: 400, message: "Bad path" };

  for (const [prefix, routes] of [
    ["/api/auth/", AUTH_ROUTES],
    ["/api/system/", SYSTEM_ROUTES],
  ] as const) {
    if (!path.startsWith(prefix)) continue;
    const allowed = routes.get(path.slice(prefix.length));
    if (!allowed) return { status: 404, message: "Not found" };
    if (method !== allowed) return { status: 405, message: "Method not allowed" };
    return { upstream: path, noStore: true };
  }

  for (const mount of MOUNTS) {
    if (path !== mount.prefix && !path.startsWith(`${mount.prefix}/`)) continue;
    let rest = path.slice(mount.prefix.length);
    try {
      rest = decodeURIComponent(rest);
    } catch {
      return { status: 400, message: "Bad path" };
    }
    if (mount.rest ? !mount.rest.test(rest) : rest !== "") return { status: 404, message: "Not found" };
    if (!mount.methods.has(method)) return { status: 405, message: "Method not allowed" };
    if (mount.writes && method !== "GET" && !mount.writes.test(rest)) return { status: 405, message: "Method not allowed" };
    return { upstream: `${mount.upstream}${path.slice(mount.prefix.length)}`, noStore: mount.prefix === "/api/blog" };
  }
  return { status: 404, message: "Not found" };
}
