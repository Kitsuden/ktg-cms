/**
 * Kitsuden's WebSocket (`/api/realtime`), forwarded by KTG Web CMS's own server
 * ============================================================================
 *
 * The person's session cookie lives on the app's origin (hooks.server.ts forwards the HTTP routes
 * with it), so a socket the browser opened straight to Kitsuden would arrive with no session and
 * presence would refuse it. SvelteKit cannot answer an upgrade from a route, so this sits on the
 * Node server itself: `server.js` in production, a Vite plugin while developing.
 *
 * Only `<base>/api/realtime` is forwarded, with the same hardening as the HTTP routes:
 * - another site's page is refused before anything is forwarded: a browser sends cookies in a
 *   WebSocket handshake whoever opens it (there is no CORS for sockets), so `Origin` must be this
 *   app's;
 * - only the person's cookie, their `Origin` (Kitsuden checks it against ALLOWED_ORIGINS, where the
 *   app's origin already is) and the handshake headers go through; the visitor's address goes as
 *   `X-Forwarded-For`, REPLACING what the browser sent;
 * - with no KITSUDEN_API_URL (the demo) there is nothing to forward to: 404.
 *
 * Frames are passed through untouched: what may be subscribed or joined is Kitsuden's to decide.
 */
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const FORWARD = [
  "cookie",
  "origin",
  "user-agent",
  "sec-websocket-key",
  "sec-websocket-version",
  "sec-websocket-extensions",
  "sec-websocket-protocol",
];

/**
 * @param {import("node:net").Socket} socket
 * @param {number} status
 * @param {string} text
 */
function refuse(socket, status, text) {
  if (!socket.writable) return;
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/**
 * The visitor's address, as adapter-node reads it: ADDRESS_HEADER when the app sits behind a
 * proxy (X-Forwarded-For counted XFF_DEPTH from the right), the socket's otherwise.
 * @param {import("node:http").IncomingMessage} req
 * @param {{ addressHeader?: string, xffDepth?: number }} options
 * @returns {string | null}
 */
export function visitorAddress(req, { addressHeader, xffDepth = 1 }) {
  if (!addressHeader) return req.socket.remoteAddress ?? null;
  const raw = req.headers[addressHeader.toLowerCase()];
  const value = Array.isArray(raw) ? raw.join(",") : raw;
  if (!value) return null;
  if (addressHeader.toLowerCase() !== "x-forwarded-for") return value.trim() || null;
  const hops = value.split(",").map((s) => s.trim()).filter(Boolean);
  return hops.length >= xffDepth ? hops[hops.length - xffDepth] : null;
}

/**
 * Whether the page that opened the socket is this app's.
 * @param {string | undefined} origin the handshake's Origin
 * @param {string | undefined} host the handshake's Host
 * @param {string | undefined} appOrigin ORIGIN, when adapter-node is told the public address
 */
export function sameApp(origin, host, appOrigin) {
  if (!origin) return false;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (appOrigin) return url.origin === new URL(appOrigin).origin;
  return !!host && url.host === host;
}

/**
 * The upgrade listener. Returns true when the request was this one's (answered or forwarded),
 * false when it is another path, which the caller leaves to whoever else listens (Vite's HMR).
 *
 * @param {{ apiUrl?: string, base?: string, appOrigin?: string, addressHeader?: string, xffDepth?: number }} options
 * @returns {(req: import("node:http").IncomingMessage, socket: import("node:net").Socket, head: Buffer) => boolean}
 */
export function realtimeUpgrade(options) {
  const path = `${(options.base ?? "").replace(/\/+$/, "")}/api/realtime`;
  return (req, socket, head) => {
    const pathname = new URL(req.url ?? "/", "http://app").pathname;
    if (pathname !== path) return false;
    socket.on("error", () => socket.destroy());

    if (!options.apiUrl) {
      refuse(socket, 404, "Not Found");
      return true;
    }
    if (!sameApp(req.headers.origin, req.headers.host, options.appOrigin)) {
      refuse(socket, 403, "Forbidden");
      return true;
    }
    const ip = visitorAddress(req, options);
    if (!ip) {
      refuse(socket, 503, "Service Unavailable");
      return true;
    }

    /** @type {Record<string, string>} */
    const headers = { connection: "Upgrade", upgrade: "websocket", "x-forwarded-for": ip };
    for (const name of FORWARD) {
      const value = req.headers[name];
      if (typeof value === "string" && value) headers[name] = value;
    }

    const target = new URL("/api/realtime", options.apiUrl);
    const send = target.protocol === "https:" ? httpsRequest : httpRequest;
    const upstream = send(target, { method: "GET", headers, timeout: 10_000 });

    upstream.on("upgrade", (res, remote, remoteHead) => {
      let answer = "HTTP/1.1 101 Switching Protocols\r\n";
      for (let i = 0; i < res.rawHeaders.length; i += 2) answer += `${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}\r\n`;
      socket.write(`${answer}\r\n`);
      if (remoteHead.length) socket.write(remoteHead);
      if (head.length) remote.write(head);
      remote.on("error", () => socket.destroy());
      socket.on("close", () => remote.destroy());
      remote.on("close", () => socket.destroy());
      remote.pipe(socket);
      socket.pipe(remote);
    });
    // Kitsuden answered without upgrading (a 403 for an origin it does not list, say).
    upstream.on("response", (res) => {
      res.resume();
      refuse(socket, res.statusCode ?? 502, res.statusMessage || "Bad Gateway");
    });
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", () => refuse(socket, 502, "Bad Gateway"));
    upstream.end();
    return true;
  };
}

/**
 * Listens for upgrades on a Node server. `exclusive`: nobody else listens (production), so an
 * upgrade to another path is closed instead of left hanging.
 * @param {import("node:http").Server} server
 * @param {Parameters<typeof realtimeUpgrade>[0]} options
 * @param {{ exclusive?: boolean }} [mode]
 */
export function attachRealtime(server, options, { exclusive = false } = {}) {
  const handle = realtimeUpgrade(options);
  server.on("upgrade", (req, socket, head) => {
    if (!handle(req, /** @type {import("node:net").Socket} */ (socket), head) && exclusive) socket.destroy();
  });
}
