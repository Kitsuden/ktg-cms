// @vitest-environment node
/**
 * The app's server forwards Kitsuden's WebSocket with the person's cookie, and nothing else: only
 * its path, only from the app's own pages, with the visitor's address it saw.
 */
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { attachRealtime, sameApp, visitorAddress } from "../server/realtime-proxy.js";

const servers: Server[] = [];
/** Upgraded sockets leave their server: closeAllConnections does not see them. */
const upgraded: Socket[] = [];
afterEach(async () => {
  for (const s of upgraded.splice(0)) s.destroy();
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
});

const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

/** A Kitsuden that accepts every upgrade and remembers what it was sent. */
async function fakeKitsuden() {
  const seen: IncomingMessage[] = [];
  const s = createServer((_req, res) => res.end());
  s.on("upgrade", (req, socket) => {
    seen.push(req);
    upgraded.push(socket as Socket);
    const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  });
  servers.push(s);
  return { port: await listen(s), seen };
}

async function app(apiUrl: string | undefined) {
  const s = createServer((_req, res) => res.end("page"));
  attachRealtime(s, { apiUrl, base: "/cms" }, { exclusive: true });
  servers.push(s);
  return listen(s);
}

/** Opens a socket like a browser on `origin` would; resolves "open" or the close. */
function connect(url: string, headers: Record<string, string>): Promise<"open" | "refused"> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers } as unknown as string[]);
    ws.onopen = () => (ws.close(), resolve("open"));
    ws.onerror = () => resolve("refused");
  });
}

describe("the realtime forwarder", () => {
  it("forwards the app's own page, with its cookie and the visitor's address", async () => {
    const k = await fakeKitsuden();
    const port = await app(`http://127.0.0.1:${k.port}`);
    const origin = `http://127.0.0.1:${port}`;
    const result = await connect(`ws://127.0.0.1:${port}/cms/api/realtime`, {
      origin,
      cookie: "better-auth.session_token=abc",
      "x-forwarded-for": "6.6.6.6",
      authorization: "Bearer stolen",
    });
    expect(result).toBe("open");
    expect(k.seen).toHaveLength(1);
    const h = k.seen[0].headers;
    expect(k.seen[0].url).toBe("/api/realtime");
    expect(h.cookie).toBe("better-auth.session_token=abc");
    expect(h.origin).toBe(origin);
    // What the browser claimed is replaced by the address the app saw.
    expect(h["x-forwarded-for"]).toBe("127.0.0.1");
    expect(h.authorization).toBeUndefined();
  });

  it("refuses another site's page before reaching Kitsuden", async () => {
    const k = await fakeKitsuden();
    const port = await app(`http://127.0.0.1:${k.port}`);
    const result = await connect(`ws://127.0.0.1:${port}/cms/api/realtime`, { origin: "https://evil.example", cookie: "x=1" });
    expect(result).toBe("refused");
    expect(k.seen).toHaveLength(0);
  });

  it("forwards only its own path", async () => {
    const k = await fakeKitsuden();
    const port = await app(`http://127.0.0.1:${k.port}`);
    const origin = `http://127.0.0.1:${port}`;
    expect(await connect(`ws://127.0.0.1:${port}/cms/api/other`, { origin })).toBe("refused");
    expect(await connect(`ws://127.0.0.1:${port}/api/realtime`, { origin })).toBe("refused");
    expect(k.seen).toHaveLength(0);
  });

  it("in the demo there is nothing to forward to", async () => {
    const port = await app(undefined);
    expect(await connect(`ws://127.0.0.1:${port}/cms/api/realtime`, { origin: `http://127.0.0.1:${port}` })).toBe("refused");
  });

  it("reads the page's origin and the visitor's address like adapter-node", () => {
    expect(sameApp("http://cms.example", "cms.example", undefined)).toBe(true);
    expect(sameApp("http://cms.example.evil", "cms.example", undefined)).toBe(false);
    expect(sameApp(undefined, "cms.example", undefined)).toBe(false);
    expect(sameApp("https://cms.example", "internal:3000", "https://cms.example")).toBe(true);
    expect(sameApp("https://other.example", "internal:3000", "https://cms.example")).toBe(false);

    const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.2" } }) as unknown as IncomingMessage;
    expect(visitorAddress(req({}), {})).toBe("10.0.0.2");
    expect(visitorAddress(req({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }), { addressHeader: "X-Forwarded-For", xffDepth: 1 })).toBe("2.2.2.2");
    expect(visitorAddress(req({ "x-forwarded-for": "2.2.2.2" }), { addressHeader: "x-forwarded-for", xffDepth: 2 })).toBeNull();
    expect(visitorAddress(req({ "cf-connecting-ip": "3.3.3.3" }), { addressHeader: "CF-Connecting-IP" })).toBe("3.3.3.3");
  });
});
