/**
 * The sites this newsroom writes for. A post belongs to a site through the collection of its
 * first game (kon-blog `src/sites.ts`): the app never invents a field for it. A site asks the
 * blog with `?collection=<slug>`; the hub (Valhalla) also asks `?withoutCollection=true`, the
 * posts none of whose games is in a collection.
 *
 * KTG_SITES has the shape of the starter's PUBLIC_WEBS plus what the editor needs:
 * - `locales`: the site's languages, for the translation chips (default es, en, pt);
 * - `previewUrl`: the site's preview page with `{token}` where the preview token goes. Empty
 *   until the site has that page: then the preview is drawn inside the app;
 * - `cards`: the card types the site can draw. Others show in the insert menu, disabled, with
 *   the reason. Empty: the ones every Kitsuden site draws today (cards.ts, `DRAWN_EVERYWHERE`).
 */

export interface Site {
  id: string;
  name: string;
  url: string | null;
  collection: string | null;
  hub: boolean;
  locales: string[];
  previewUrl: string | null;
  cards: string[] | null;
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const LOCALE = /^[a-z]{2}(-[A-Z]{2})?$/;
const TYPE = /^[a-z][a-z0-9-]{0,40}$/;

function httpUrl(value: unknown, name: string): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new Error(`${name} must be a URL`);
  const url = new URL(value.replace("{token}", "TOKEN"));
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`${name} must be an http(s) URL`);
  return value;
}

/** Checks KTG_SITES and fills in the defaults. Throws with the reason on a bad entry. */
export function parseSites(raw: unknown): Site[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("KTG_SITES must be a non-empty JSON array");
  const seen = new Set<string>();
  return raw.map((entry, i) => {
    if (!entry || typeof entry !== "object") throw new Error(`KTG_SITES[${i}] must be an object`);
    const e = entry as Record<string, unknown>;
    const id = String(e.id ?? "");
    if (!ID.test(id)) throw new Error(`KTG_SITES[${i}].id must be a short slug (a-z, 0-9, -)`);
    if (seen.has(id)) throw new Error(`KTG_SITES has «${id}» twice`);
    seen.add(id);
    const name = String(e.name ?? "").trim();
    if (!name) throw new Error(`KTG_SITES[${i}].name is required`);
    const collection = e.collection == null || e.collection === "" ? null : String(e.collection);
    if (collection !== null && !ID.test(collection)) throw new Error(`KTG_SITES[${i}].collection must be a collection slug`);
    const locales = Array.isArray(e.locales) ? e.locales.map(String) : ["es", "en", "pt"];
    if (locales.length === 0 || locales.some((l) => !LOCALE.test(l))) throw new Error(`KTG_SITES[${i}].locales must be codes like es, en, pt-BR`);
    const previewUrl = httpUrl(e.previewUrl, `KTG_SITES[${i}].previewUrl`);
    if (previewUrl && !previewUrl.includes("{token}")) throw new Error(`KTG_SITES[${i}].previewUrl must contain {token}`);
    const cards = Array.isArray(e.cards) ? e.cards.map(String) : null;
    if (cards?.some((c) => !TYPE.test(c))) throw new Error(`KTG_SITES[${i}].cards must be block types`);
    return {
      id,
      name,
      url: httpUrl(e.url, `KTG_SITES[${i}].url`),
      collection,
      hub: e.hub === true,
      locales,
      previewUrl,
      cards,
    };
  });
}

/** With no KTG_SITES on a live install: one site with the whole blog, no filter. */
export const WHOLE_BLOG: Site = {
  id: "blog",
  name: "Todo el blog",
  url: null,
  collection: null,
  hub: false,
  locales: ["es", "en", "pt"],
  previewUrl: null,
  cards: null,
};

/** The list query that keeps a site's posts (kon-blog `?collection` / `?withoutCollection`). */
export function siteQuery(site: Site): Record<string, string> {
  const q: Record<string, string> = {};
  if (site.collection) q.collection = site.collection;
  if (site.hub) q.withoutCollection = "true";
  return q;
}
