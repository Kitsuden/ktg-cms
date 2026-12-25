/**
 * Kitsuden's files (`/media/…`) on the CMS's own origin.
 *
 * The library and the articles keep the addresses Kitsuden gives an upload, `/media/uploads/x.png`,
 * relative, as the sites draw them (each site serves Kitsuden's `/media`). On its own host the CMS
 * has no `/media`, so every image came out broken: it answers them by asking Kitsuden. Served
 * under one proxy next to Kitsuden (`KTG_CMS_BASE=/cms`), `/media` is Kitsuden's already and never
 * reaches the CMS.
 *
 * Read only and public: no cookie goes with the request. The answer carries the sandbox Kitsuden
 * puts on an upload, set here rather than trusted, because someone's SVG must never run on the
 * origin that holds the editors' session.
 */

/** Kitsuden's own policy for an upload (apps/api, static media). */
export const MEDIA_CSP = "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox";

const REQUEST = ["accept", "if-none-match", "if-modified-since"];
const RESPONSE = ["content-type", "content-length", "cache-control", "etag", "last-modified"];

/** Whether the path is one of Kitsuden's files under the app's base path. */
export function isMediaPath(pathname: string, base: string): boolean {
  return pathname.startsWith(`${base}/media/`);
}

/**
 * The path to ask Kitsuden for, or null when it would leave `/media/`: dot segments, empty
 * segments, encoded slashes or backslashes, a NUL, or something that does not decode.
 */
export function mediaUpstream(pathname: string, base: string): string | null {
  if (!isMediaPath(pathname, base)) return null;
  const path = pathname.slice(base.length);
  if (/%2f|%5c|%00|\\/i.test(path)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  const segments = decoded.slice("/media/".length).split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  return path;
}

/** What goes to Kitsuden: the caching headers, and who is asking (its limits count each visitor). */
export function mediaRequestHeaders(incoming: Headers, visitor: string | null): Headers {
  const out = new Headers();
  for (const name of REQUEST) {
    const v = incoming.get(name);
    if (v) out.set(name, v);
  }
  if (visitor) out.set("x-forwarded-for", visitor);
  return out;
}

/** What comes back: the file's own headers, and always the sandbox. */
export function mediaResponseHeaders(upstream: Headers): Headers {
  const out = new Headers();
  for (const name of RESPONSE) {
    const v = upstream.get(name);
    if (v) out.set(name, v);
  }
  out.set("content-security-policy", MEDIA_CSP);
  out.set("x-content-type-options", "nosniff");
  return out;
}
