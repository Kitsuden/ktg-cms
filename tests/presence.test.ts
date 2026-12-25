/**
 * Presence: who else has an article open. The socket's behaviour against the core's protocol
 * (join, the room's list, refusals, reconnecting) and the faces the editor shows.
 */
import { describe, expect, it } from "vitest";

import { presenceRoom, realtimeUrl, uniquePeople, watchPresenceSocket, type PresenceDeps, type PresenceState } from "#lib/api/presence.ts";
import { knownPeople, othersIn, presenceLabel, SOMEONE } from "#lib/cms/presence-people.ts";

class FakeSocket {
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  // The server's side.
  accept() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  drop() {
    this.readyState = 3;
    this.onclose?.({});
  }
}

function harness() {
  const sockets: FakeSocket[] = [];
  const timers = new Map<number, { fn: () => void; ms: number; every: boolean }>();
  let next = 1;
  const deps: PresenceDeps = {
    open: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    setTimeout: (fn, ms) => (timers.set(next, { fn, ms, every: false }), next++),
    clearTimeout: (h) => void timers.delete(h as number),
    setInterval: (fn, ms) => (timers.set(next, { fn, ms, every: true }), next++),
    clearInterval: (h) => void timers.delete(h as number),
  };
  const states: PresenceState[] = [];
  const fire = (every: boolean) => {
    for (const [id, t] of [...timers]) {
      if (t.every !== every) continue;
      if (!every) timers.delete(id);
      t.fn();
    }
  };
  return { deps, sockets, timers, states, listener: (s: PresenceState) => states.push(s), runTimeouts: () => fire(false), runIntervals: () => fire(true) };
}

const POST = "0b8f6f2e-1d2c-4b8a-9a63-3f0d5c1e7a11";
const ROOM = `kon:blog:lock:${POST}`;

describe("presence socket", () => {
  it("the room is kon-blog's lock channel of the post", () => {
    expect(presenceRoom(POST)).toBe(ROOM);
  });

  it("the socket is this app's origin, wss when the page is https", () => {
    expect(realtimeUrl("/cms", { protocol: "https:", host: "cms.example" })).toBe("wss://cms.example/cms/api/realtime");
    expect(realtimeUrl("", { protocol: "http:", host: "localhost:4430" })).toBe("ws://localhost:4430/api/realtime");
  });

  it("joins on open and reports who is there, once per person", () => {
    const h = harness();
    watchPresenceSocket("ws://x/api/realtime", POST, h.listener, h.deps);
    const s = h.sockets[0];
    s.accept();
    expect(s.sent).toEqual([{ type: "presence:join", room: ROOM }]);

    // The same editor in two tabs is two sockets in the room: one face.
    s.receive({ type: "presence", room: ROOM, users: [{ id: "u1" }, { id: "u2" }, { id: "u1" }], count: 3 });
    expect(h.states.at(-1)).toEqual({ status: "live", people: [{ id: "u1" }, { id: "u2" }] });

    // Another room's list is not this one's.
    s.receive({ type: "presence", room: "kon:blog:lock:other", users: [{ id: "u9" }] });
    expect(h.states.at(-1)!.people.map((p) => p.id)).toEqual(["u1", "u2"]);
  });

  it("a refusal ends it: no retry, nobody shown", () => {
    const h = harness();
    watchPresenceSocket("ws://x", POST, h.listener, h.deps);
    h.sockets[0].accept();
    h.sockets[0].receive({ type: "error", message: "Not authorized for this room" });
    expect(h.states.at(-1)).toEqual({ status: "denied", people: [] });
    expect(h.sockets[0].closed).toBe(true);
    h.runTimeouts();
    expect(h.sockets).toHaveLength(1);
  });

  it("losing the permission (presence:left) ends it too", () => {
    const h = harness();
    watchPresenceSocket("ws://x", POST, h.listener, h.deps);
    h.sockets[0].accept();
    h.sockets[0].receive({ type: "presence", room: ROOM, users: [{ id: "u1" }] });
    h.sockets[0].receive({ type: "presence:left", room: ROOM });
    expect(h.states.at(-1)).toEqual({ status: "denied", people: [] });
    expect(h.sockets).toHaveLength(1);
  });

  it("a dropped socket comes back, later each time, and joins again", () => {
    const h = harness();
    watchPresenceSocket("ws://x", POST, h.listener, h.deps);
    h.sockets[0].accept();
    h.sockets[0].receive({ type: "presence", room: ROOM, users: [{ id: "u1" }, { id: "u2" }] });
    h.sockets[0].drop();
    expect(h.states.at(-1)).toEqual({ status: "offline", people: [] });
    const waits = () => [...h.timers.values()].filter((t) => !t.every).map((t) => t.ms);
    expect(waits()).toEqual([1000]);

    h.runTimeouts();
    expect(h.sockets).toHaveLength(2);
    h.sockets[1].drop();
    expect(waits()).toEqual([2000]);
    h.runTimeouts();
    h.sockets[2].accept();
    expect(h.sockets[2].sent).toEqual([{ type: "presence:join", room: ROOM }]);
  });

  it("pings while open, and leaves the room when the editor closes", () => {
    const h = harness();
    const stop = watchPresenceSocket("ws://x", POST, h.listener, h.deps);
    const s = h.sockets[0];
    s.accept();
    h.runIntervals();
    expect(s.sent.at(-1)).toEqual({ type: "ping" });

    stop();
    expect(s.sent.at(-1)).toEqual({ type: "presence:leave", room: ROOM });
    expect(s.closed).toBe(true);
    expect(h.timers.size).toBe(0);
    // Its close arriving later does not bring it back.
    s.drop();
    h.runTimeouts();
    expect(h.sockets).toHaveLength(1);
  });

  it("ignores what is not a list of ids", () => {
    expect(uniquePeople(null)).toEqual([]);
    expect(uniquePeople([{ id: 3 }, {}, null, { id: "" }, { id: "ok" }])).toEqual([{ id: "ok" }]);
  });
});

describe("the faces", () => {
  const known = knownPeople([
    { id: "me", name: "Yo" },
    { id: "a1", displayName: "Marta Ortega", image: "/m.png" },
    { id: "h1", name: "Bo Chen" },
    null,
    { id: "a1", name: "Otro nombre" },
  ]);

  it("names the others from what the editor knows, and leaves the person out", () => {
    const faces = othersIn([{ id: "me" }, { id: "a1" }, { id: "h1" }, { id: "zz" }], "me", known);
    expect(faces).toEqual([
      { id: "a1", name: "Marta Ortega", src: "/m.png" },
      { id: "h1", name: "Bo Chen", src: null },
      { id: "zz", name: SOMEONE, src: null },
    ]);
  });

  it("says it in a sentence", () => {
    expect(presenceLabel([])).toBe("");
    expect(presenceLabel([{ id: "a", name: "Marta", src: null }])).toBe("Marta también está en este artículo");
    expect(presenceLabel([{ id: "a", name: "Marta", src: null }, { id: "b", name: "Bo", src: null }])).toBe("Marta y 1 persona más están en este artículo");
    expect(presenceLabel([{ id: "a", name: "Marta", src: null }, { id: "b", name: "Bo", src: null }, { id: "c", name: "C", src: null }])).toBe(
      "Marta y 2 personas más están en este artículo",
    );
  });
});
