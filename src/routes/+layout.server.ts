import { KITSUDEN_API_URL, KTG_SITES } from "$app/env/private";

import { WHOLE_BLOG, type Site } from "#lib/cms/sites.ts";

import type { LayoutServerLoad } from "./$types";

/** Live when there is a Kitsuden to forward to; the page never sees its address. */
export const load: LayoutServerLoad = () => {
  const live = !!KITSUDEN_API_URL;
  const sites: Site[] | null = KTG_SITES ? (JSON.parse(KTG_SITES) as Site[]) : live ? [WHOLE_BLOG] : null;
  return { mode: live ? ("live" as const) : ("demo" as const), sites };
};
