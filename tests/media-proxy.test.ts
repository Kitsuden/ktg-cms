// Kitsuden's files on the CMS's origin (src/lib/server/media.ts): the library drew
// `/media/uploads/x.png` on a host that had no `/media`, and every image came out broken.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MEDIA_CSP, isMediaPath, mediaRequestHeaders, mediaResponseHeaders, mediaUpstream } from "../src/lib/server/media.ts";

describe("which paths are Kitsuden's files", () => {
  it("takes /media/ under the base path, and nothing else", () => {
    expect(isMediaPath("/media/uploads/a.png", "")).toBe(true);
    expect(isMediaPath("/cms/media/uploads/a.png", "/cms")).toBe(true);
    expect(isMediaPath("/media/uploads/a.png", "/cms")).toBe(false);
    expect(isMediaPath("/mediateca", "")).toBe(false);
    expect(isMediaPath("/api/media", "")).toBe(false);
  });

  it.each(["/media/uploads/1798127866691_ab7546049f86_portada.png", "/media/uploads/2026/12/portada%20final.webp", "/media/x.svg"])(
    "asks Kitsuden for %s as it is",
    (path) => {
      expect(mediaUpstream(path, "")).toBe(path);
    },
  );

  it("keeps the base path out of what it asks for", () => {
    expect(mediaUpstream("/cms/media/uploads/a.png", "/cms")).toBe("/media/uploads/a.png");
  });

  it.each([
    "/media/../api/blog",
    "/media/uploads/../../api/auth/get-session",
    "/media/%2e%2e/api/blog",
    "/media/uploads%2f..%2fapi",
    "/media/uploads%5ca.png",
    "/media/uploads/a.png%00.svg",
    "/media//etc",
    "/media/./a.png",
    "/media/%E0%A4%A",
    "/media/",
  ])("refuses %s", (path) => {
    expect(mediaUpstream(path, "")).toBeNull();
  });
});

describe("what crosses the proxy", () => {
  it("sends no cookie or authorization, only caching headers and the visitor", () => {
    const incoming = new Headers({ cookie: "session=secret", authorization: "Bearer x", "if-none-match": '"abc"', accept: "image/*" });
    const out = mediaRequestHeaders(incoming, "203.0.113.7");
    expect(out.get("cookie")).toBeNull();
    expect(out.get("authorization")).toBeNull();
    expect(out.get("if-none-match")).toBe('"abc"');
    expect(out.get("x-forwarded-for")).toBe("203.0.113.7");
  });

  it("always answers with the sandbox, whatever Kitsuden sent", () => {
    const upstream = new Headers({
      "content-type": "image/svg+xml",
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src *",
      "set-cookie": "a=b",
      "access-control-allow-origin": "*",
    });
    const out = mediaResponseHeaders(upstream);
    expect(out.get("content-security-policy")).toBe(MEDIA_CSP);
    expect(MEDIA_CSP).toContain("sandbox");
    expect(MEDIA_CSP).toContain("default-src 'none'");
    expect(out.get("x-content-type-options")).toBe("nosniff");
    expect(out.get("content-type")).toBe("image/svg+xml");
    expect(out.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(out.get("set-cookie")).toBeNull();
    expect(out.get("access-control-allow-origin")).toBeNull();
  });
});

describe("the hook", () => {
  const hooks = readFileSync(join(__dirname, "..", "src", "hooks.server.ts"), "utf-8").replace(/\r\n/g, "\n"); // a Windows checkout has CRLF

  it("answers /media before the app's pages, with GET and HEAD only", () => {
    expect(hooks).toMatch(/if \(isMediaPath\(pathname, B\)\) return media\(event\);\n\s*if \(!pathname\.startsWith\(`\$\{B\}\/api\/`\)\) return resolve\(event\);/);
    expect(hooks).toMatch(/request\.method !== "GET" && request\.method !== "HEAD"\) return problem\(405/);
  });
});
