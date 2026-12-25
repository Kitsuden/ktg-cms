import { KITSUDEN_API_URL, KTG_SITES, KTG_SITES_FILE } from "$app/env/private";

import { WHOLE_BLOG, type Site } from "#lib/cms/sites.ts";

import type { LayoutServerLoad } from "./$types";

/** Live when there is a Kitsuden to forward to; the page never sees its address. */
export const load: LayoutServerLoad = () => {
  const live = !!KITSUDEN_API_URL;
  const listed = KTG_SITES ?? KTG_SITES_FILE;
  const sites: Site[] | null = listed ? (JSON.parse(listed) as Site[]) : live ? [WHOLE_BLOG] : null;
  return { mode: live ? ("live" as const) : ("demo" as const), sites };
};
