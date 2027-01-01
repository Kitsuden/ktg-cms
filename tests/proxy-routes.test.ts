/**
 * The closed list of Kitsuden routes the app forwards (src/lib/server/routes.ts), checked with
 * the calls the app's own client makes (src/lib/api/client.ts) and with what must stay out.
 */
import { describe, expect, it } from "vitest";

import { resolveApiRoute } from "../src/lib/server/routes.ts";

const ID = "2c39d141-d437-4f4a-8090-2858a706a2c3";
const ITEM = "1994c886-e935-43f6-8509-51be178fa5f1";
const to = (method: string, path: string) => resolveApiRoute(path, method);
const goes = (upstream: string, noStore = false) => ({ upstream, noStore });
const refused = (status: number) => expect.objectContaining({ status });

describe("what the app's client calls goes through", () => {
  it.each([
    ["POST", "/api/auth/sign-in/email"],
    ["POST", "/api/auth/sign-in/username"],
    ["POST", "/api/auth/two-factor/verify-totp"],
    ["GET", "/api/auth/get-session"],
    ["POST", "/api/auth/sign-out"],
    ["GET", "/api/system/init-check"],
  ])("%s %s (never cached)", (method, path) => {
    expect(to(method, path)).toEqual(goes(path, true));
  });

  it.each([
    ["GET", "/api/blog"],
    ["POST", "/api/blog"],
    ["PATCH", `/api/blog/${ID}`],
    ["DELETE", `/api/blog/${ID}`],
    ["PUT", `/api/blog/${ID}/lock`],
    ["PUT", `/api/blog/${ID}/autosave`],
    ["POST", `/api/blog/${ID}/review/request`],
    ["POST", "/api/blog/ai/assist"],
    ["GET", "/api/blog/calendar"],
  ])("%s %s (kon-blog, never cached)", (method, path) => {
    expect(to(method, path)).toEqual(goes(path, true));
  });

  it.each([
    ["GET", "/api/media"],
    ["POST", "/api/media/upload"],
    ["PATCH", `/api/media/${ID}`],
    ["GET", "/api/games"],
    ["GET", `/api/games/${ID}`],
    ["GET", "/api/members/tiers"],
    ["GET", "/api/newsletter/newsletters"],
    ["GET", "/api/tierlist/templates"],
    ["GET", "/api/maps/maps"],
    ["GET", "/api/page-builder/block-types"],
    ["GET", "/api/data-sets"],
    ["GET", "/api/builder/definitions"],
    ["GET", "/api/cardsim/games"],
    ["GET", "/api/releases"],
    ["GET", "/api/releases/kinds"],
    ["POST", "/api/releases"],
    ["PATCH", `/api/releases/${ID}`],
    ["DELETE", `/api/releases/${ID}`],
    ["POST", `/api/releases/${ID}/items`],
    ["DELETE", `/api/releases/${ID}/items/${ITEM}`],
    ["POST", `/api/releases/${ID}/publish`],
    ["POST", `/api/releases/${ID}/revert`],
  ])("%s %s", (method, path) => {
    expect(to(method, path)).toEqual(goes(path));
  });
});

describe("«Juegos» saves a game's glossary", () => {
  it("PATCH on one game goes through (0.2.0 answered 405 and the glossary could not be saved)", () => {
    expect(to("PATCH", `/api/games/${ID}`)).toEqual(goes(`/api/games/${ID}`));
  });

  it("but nothing else writes to kon-games", () => {
    expect(to("PATCH", "/api/games")).toEqual(refused(405));
    expect(to("POST", "/api/games")).toEqual(refused(405));
    expect(to("DELETE", `/api/games/${ID}`)).toEqual(refused(405));
    expect(to("PUT", `/api/games/${ID}`)).toEqual(refused(405));
    expect(to("PATCH", `/api/games/${ID}/anything`)).toEqual(refused(404));
  });
});

describe("what stays out", () => {
  it.each([
    "/api/modules",
    "/api/users",
    "/api/system/setup",
    "/api/auth/sign-up/email",
    "/api/auth/change-password",
    "/api/agents",
    "/api/settings",
    "/api/releases/kinds/extra",
    "/api/members/tiers/1",
    "/api/bloggers",
  ])("%s is not found", (path) => {
    expect(to("GET", path)).toEqual(refused(404));
    expect(to("POST", path)).toEqual(refused(404));
  });

  it("a known route with another method is refused", () => {
    expect(to("GET", "/api/auth/sign-in/email")).toEqual(refused(405));
    expect(to("POST", "/api/auth/get-session")).toEqual(refused(405));
    expect(to("POST", "/api/members/tiers")).toEqual(refused(405));
    expect(to("DELETE", `/api/media/${ID}`)).toEqual(refused(405));
  });

  it.each(["/api/blog/../modules", "/api/blog/%2e%2e%2fmodules", "/api/blog/a%5cb", "/api/blog/a\\b", "/api/blog/./x"])(
    "a path that climbs or hides a separator is a bad path: %s",
    (path) => {
      expect(to("GET", path)).toEqual(refused(400));
    },
  );

  it("an encoding that cannot be decoded is a bad path", () => {
    expect(to("GET", "/api/blog/%E0%A4%A")).toEqual(refused(400));
  });
});
