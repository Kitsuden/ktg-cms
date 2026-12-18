/**
 * The app's settings, read when the process starts (SvelteKit 3: `$app/env/private`).
 * All optional: with no KITSUDEN_API_URL the app runs as an in-memory demo.
 */
import { defineEnvVars } from "@sveltejs/kit/env";

import { parseSites } from "#lib/cms/sites.ts";

/** An http(s) origin, or nothing. A path or a query would be dropped, so they are refused. */
function origin(name: string) {
  return (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`${name} must be an http(s) URL`);
    if (url.pathname !== "/" || url.search) throw new Error(`${name} is an origin only, e.g. http://kitsuden_api:3000`);
    return url.origin;
  };
}

export const variables = defineEnvVars({
  KITSUDEN_API_URL: {
    schema: origin("KITSUDEN_API_URL"),
    description: "Kitsuden's API as the app's server reaches it (e.g. http://kitsuden_api:3000). Empty: demo mode.",
  },
  KTG_SITES: {
    schema: (value: string | undefined) => (value ? JSON.stringify(parseSites(JSON.parse(value))) : undefined),
    description:
      "The sites this newsroom writes for, as JSON: [{ id, name, url, collection?, hub?, locales?, previewUrl?, cards? }]. Empty: one site with the whole blog.",
  },
});
