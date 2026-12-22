/**
 * Who else has an article open, from Kitsuden's presence rooms
 * ============================================================================
 *
 * Over the core's WebSocket (`/api/realtime`, forwarded by this app's server with the person's
 * cookie: server/realtime-proxy.js):
 *
 *   → { type: "presence:join",  room: "kon:blog:lock:<postId>" }
 *   → { type: "presence:leave", room }
 *   ← { type: "presence", room, users: [{ id }] }     everyone in the room, after every change
 *   ← { type: "presence:left", room }                 the permission was lost (swept every minute)
 *   ← { type: "error", message: "Not authorized for this room" }
 *
 * kon-blog lets admins and editors into `lock:*`; a reader never enters. The answer carries ids
 * only: names come from what the editor already knows (presence-people.ts).
 *
 * What this does with it:
 * - one entry per person, not per socket: the same editor in two tabs is one face;
 * - a dropped socket comes back on its own (1 s, 2 s, 4 s… up to 30 s) and joins again;
 * - a refusal ends it: retrying would only be refused again, and the room is not this person's;
 * - a ping every 25 s keeps proxies from closing a quiet socket.
 *
 * Limit (the core's, said in the plan): rooms live in each API process's memory, so with several
 * replicas two people on different replicas do not see each other.
 */

export type PresenceStatus = "connecting" | "live" | "offline" | "denied";

export interface PresencePerson {
  id: string;
  /** Only the demo knows it; the live room gives ids. */
  name?: string;
  image?: string | null;
}

export interface PresenceState {
  status: PresenceStatus;
  /** Everyone in the room, this person included, once each. */
  people: PresencePerson[];
}

export type PresenceListener = (state: PresenceState) => void;

/** The room of a post: kon-blog's lock channel name, which its authorizer reads. */
export const presenceRoom = (postId: string) => `kon:blog:lock:${postId}`;

/** Messages that mean "this room is not for you": no retry. */
const REFUSALS = ["Not authorized for this room", "Presence requires an authenticated session", "Invalid room format"];

interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface PresenceDeps {
  /** `new WebSocket(url)`; a fake in tests. */
  open(url: string): SocketLike;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const OPEN = 1;
const PING_MS = 25_000;
const MAX_BACKOFF_MS = 30_000;

const browserDeps = (): PresenceDeps => ({
  open: (url) => new WebSocket(url) as unknown as SocketLike,
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as number),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as number),
});

/** `ws(s)://<this origin><base>/api/realtime`. */
export function realtimeUrl(base: string, location: { protocol: string; host: string }): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${base}/api/realtime`;
}

/** The ids of a `presence` message, once each, in order of arrival. */
export function uniquePeople(users: unknown): PresencePerson[] {
  if (!Array.isArray(users)) return [];
  const seen = new Set<string>();
  const out: PresencePerson[] = [];
  for (const u of users) {
    const id = u && typeof u === "object" ? (u as { id?: unknown }).id : undefined;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id });
  }
  return out;
}

/**
 * Joins the presence room of a post and reports who is in it until the returned function is
 * called (which leaves the room and closes the socket).
 */
export function watchPresenceSocket(url: string, postId: string, listener: PresenceListener, deps: PresenceDeps = browserDeps()): () => void {
  const room = presenceRoom(postId);
  let socket: SocketLike | null = null;
  let ping: unknown = null;
  let retry: unknown = null;
  let attempt = 0;
  let stopped = false;
  let people: PresencePerson[] = [];

  const report = (status: PresenceStatus) => listener({ status, people: status === "live" ? people : [] });

  const stopPing = () => {
    if (ping !== null) deps.clearInterval(ping);
    ping = null;
  };

  const giveUp = () => {
    stopped = true;
    stopPing();
    socket?.close();
    socket = null;
    report("denied");
  };

  function connect() {
    if (stopped) return;
    report("connecting");
    let s: SocketLike;
    try {
      s = deps.open(url);
    } catch {
      scheduleRetry();
      return;
    }
    socket = s;
    s.onopen = () => {
      if (stopped || socket !== s) return;
      attempt = 0;
      s.send(JSON.stringify({ type: "presence:join", room }));
      stopPing();
      ping = deps.setInterval(() => {
        if (s.readyState === OPEN) s.send(JSON.stringify({ type: "ping" }));
      }, PING_MS);
    };
    s.onmessage = (ev) => {
      if (stopped || socket !== s) return;
      let msg: { type?: unknown; room?: unknown; users?: unknown; message?: unknown };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === "presence" && msg.room === room) {
        people = uniquePeople(msg.users);
        report("live");
      } else if (msg.type === "presence:left" && msg.room === room) {
        giveUp();
      } else if (msg.type === "error" && typeof msg.message === "string" && REFUSALS.includes(msg.message)) {
        giveUp();
      }
    };
    s.onclose = () => {
      if (socket !== s) return;
      socket = null;
      stopPing();
      if (!stopped) scheduleRetry();
    };
    s.onerror = () => {
      /* onclose follows and decides */
    };
  }

  function scheduleRetry() {
    if (stopped) return;
    people = [];
    report("offline");
    const wait = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt);
    attempt += 1;
    retry = deps.setTimeout(() => {
      retry = null;
      connect();
    }, wait);
  }

  connect();

  return () => {
    if (stopped && !socket) return;
    stopped = true;
    if (retry !== null) deps.clearTimeout(retry);
    stopPing();
    const s = socket;
    socket = null;
    if (s) {
      if (s.readyState === OPEN) s.send(JSON.stringify({ type: "presence:leave", room }));
      s.close();
    }
  };
}
