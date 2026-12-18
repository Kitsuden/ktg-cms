/**
 * The app's state for one page life: the API (live or demo), who is signed in, the sites, and
 * the one being written for. Provided through context by the root layout.
 */
import { getContext, setContext } from "svelte";

import type { CmsApi } from "#lib/api/client.ts";
import type { Session } from "#lib/api/types.ts";

import { siteQuery, type Site } from "./sites.ts";

const KEY = Symbol("ktg-cms");

export class Cms {
  session = $state<Session | null>(null);
  /** The first look at the session is done (the sign-in can show without a flash). */
  ready = $state(false);
  /** A 401 while working: the sign-in shows over the page, the page keeps what was typed. */
  expired = $state(false);

  constructor(
    readonly api: CmsApi,
    readonly sites: Site[],
    readonly base: string,
  ) {}

  async start() {
    try {
      this.session = await this.api.session();
    } catch {
      this.session = null;
    }
    this.ready = true;
  }

  onExpired = () => {
    if (this.session) this.expired = true;
  };

  async signedIn() {
    this.session = await this.api.session();
    this.expired = false;
  }

  async signOut() {
    try {
      await this.api.signOut();
    } finally {
      this.session = null;
    }
  }

  site(id: string | undefined): Site | null {
    return this.sites.find((s) => s.id === id) ?? null;
  }

  query(site: Site) {
    return siteQuery(site);
  }

  href(path: string) {
    return `${this.base}${path}`;
  }
}

export function provideCms(cms: Cms) {
  setContext(KEY, cms);
}

export function useCms(): Cms {
  return getContext<Cms>(KEY);
}
