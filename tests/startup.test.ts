/**
 * What the server says at start (server/startup.js): the settings in a few lines, the mistakes that
 * would otherwise be a sign-in failing with no reason, and whether Kitsuden answers.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { describeConfig, probeKitsuden } from "../server/startup.js";
import { readSitesFile } from "../src/env.ts";

describe("describeConfig", () => {
  it("a demo with nothing set says so and asks for ORIGIN", () => {
    const { lines, warnings } = describeConfig({});
    expect(lines[0]).toContain("in-memory demo");
    expect(lines).toContain("Sites: the demo's");
    expect(warnings.join("\n")).toContain("ORIGIN is not set");
  });

  it("a live setup names the API, the public address and what Kitsuden must allow", () => {
    const { lines, warnings } = describeConfig({
      KITSUDEN_API_URL: "http://kitsuden_api:3000",
      ORIGIN: "https://cms.example.com",
      KTG_SITES_FILE: "/config/sites.json",
      ADDRESS_HEADER: "X-Forwarded-For",
    });
    expect(warnings).toEqual([]);
    expect(lines).toContain("Kitsuden: http://kitsuden_api:3000");
    expect(lines).toContain("Public address: https://cms.example.com");
    expect(lines).toContain("Sites: from /config/sites.json");
    expect(lines).toContain("Visitor address: header X-Forwarded-For (depth 1)");
    expect(lines).toContain("In Kitsuden, ALLOWED_ORIGINS must include https://cms.example.com");
  });

  it("the public address carries the base path", () => {
    expect(describeConfig({ ORIGIN: "https://example.com", KTG_CMS_BASE: "/cms" }).lines).toContain(
      "Public address: https://example.com/cms",
    );
  });

  it("KTG_SITES wins over the file, as the app reads them", () => {
    expect(describeConfig({ KITSUDEN_API_URL: "http://a:3000", KTG_SITES: "[]", KTG_SITES_FILE: "/x" }).lines).toContain("Sites: from KTG_SITES");
  });

  it("an ORIGIN with a path is refused with where the path goes", () => {
    expect(describeConfig({ ORIGIN: "https://example.com/cms" }).warnings.join("\n")).toContain("KTG_CMS_BASE");
  });

  it("plain http outside localhost warns about the Secure cookie; localhost does not", () => {
    expect(describeConfig({ ORIGIN: "http://cms.example.com" }).warnings.join("\n")).toContain("plain http");
    expect(describeConfig({ ORIGIN: "http://localhost:4430" }).warnings).toEqual([]);
  });

  it("never echoes KTG_SITES", () => {
    const { lines } = describeConfig({ KTG_SITES: '[{"id":"secret-site"}]' });
    expect(lines.join("\n")).not.toContain("secret-site");
  });
});

describe("probeKitsuden", () => {
  const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  it("a Kitsuden answers with its version", async () => {
    const r = await probeKitsuden("http://api:3000", { fetch: answer(200, { product: "kitsuden", version: "0.9.5-beta" }) as typeof fetch });
    expect(r).toEqual({ ok: true, message: "Kitsuden 0.9.5-beta answers at http://api:3000" });
  });

  it("a Kitsuden up to 0.8 (`producto`) is still one", async () => {
    const r = await probeKitsuden("http://api:3000", { fetch: answer(200, { producto: "kitsuden", version: "0.8.0" }) as typeof fetch });
    expect(r.ok).toBe(true);
  });

  it("asks /api/version of the API's origin", async () => {
    let asked = "";
    await probeKitsuden("http://api:3000", {
      fetch: (async (url: URL) => {
        asked = String(url);
        return new Response("{}", { status: 404 });
      }) as unknown as typeof fetch,
    });
    expect(asked).toBe("http://api:3000/api/version");
  });

  it("something that is not Kitsuden is named as such", async () => {
    const r = await probeKitsuden("http://site:3000", { fetch: answer(200, { hello: 1 }) as typeof fetch });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("not as a Kitsuden API");
  });

  it("an error status says to check the URL", async () => {
    const r = await probeKitsuden("http://panel:3000", { fetch: answer(404, {}) as typeof fetch });
    expect(r.message).toContain("answered 404");
  });

  it("no answer says why, and that localhost is the CMS's own container", async () => {
    const refused = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    const r = await probeKitsuden("http://localhost:3000", {
      fetch: (async () => {
        throw refused;
      }) as typeof fetch,
    });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ECONNREFUSED");
    expect(r.message).toContain("localhost is the CMS's own container");
  });
});

describe("KTG_SITES_FILE", () => {
  const schema = readSitesFile;

  it("reads and checks the same list as KTG_SITES", () => {
    const dir = mkdtempSync(join(tmpdir(), "ktg-sites-"));
    try {
      const file = join(dir, "sites.json");
      writeFileSync(file, JSON.stringify([{ id: "web", name: "Web", url: "https://example.com" }]));
      const sites = JSON.parse(schema(file)!);
      expect(sites).toHaveLength(1);
      expect(sites[0]).toMatchObject({ id: "web", name: "Web" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a missing file says which and why", () => {
    expect(() => schema(join(tmpdir(), "no-such-ktg-sites.json"))).toThrow(/cannot read .*no-such-ktg-sites\.json \(ENOENT\)/);
  });

  it("a bad list fails as KTG_SITES would", () => {
    const dir = mkdtempSync(join(tmpdir(), "ktg-sites-"));
    try {
      const file = join(dir, "sites.json");
      writeFileSync(file, "[]");
      expect(() => schema(file)).toThrow("non-empty JSON array");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("empty is nothing", () => {
    expect(schema(undefined)).toBeUndefined();
  });
});
