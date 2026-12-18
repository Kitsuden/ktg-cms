<script lang="ts">
  // fonts.md, product panels: Inter Tight, Inter, JetBrains Mono. Self-hosted, never from a CDN.
  import "@fontsource-variable/inter";
  import "@fontsource-variable/inter-tight";
  import "@fontsource-variable/jetbrains-mono";
  import "tallao/tokens.css";
  import "tallao/base.css";
  import "#lib/cms/cms.css";

  import { es, setLabels, Spinner, Toaster } from "tallao";

  import { httpApi } from "#lib/api/client.ts";
  import { DEMO_SITES, demoApi } from "#lib/api/demo.ts";
  import { Cms, provideCms } from "#lib/cms/app.svelte.ts";
  import Login from "#lib/cms/Login.svelte";
  import { siteQuery, type Site } from "#lib/cms/sites.ts";

  import type { LayoutProps } from "./$types";

  let { data, children }: LayoutProps = $props();

  setLabels(es);

  // svelte-ignore state_referenced_locally
  const live = data.mode === "live";
  // svelte-ignore state_referenced_locally
  const sites: Site[] = data.sites ?? DEMO_SITES;
  /** The demo keeps posts per site: it finds the site from the same query Kitsuden gets. */
  const siteOfQuery = (q: Record<string, string>) =>
    sites.find((s) => JSON.stringify(siteQuery(s)) === JSON.stringify(q))?.id ?? sites[0].id;

  const cms: Cms = new Cms(
    live ? httpApi(__KTG_BASE__, fetch, () => cms.onExpired()) : demoApi(siteOfQuery),
    sites,
    __KTG_BASE__,
  );
  provideCms(cms);
  cms.start();
</script>

<svelte:head>
  <title>KTG Web CMS</title>
  <meta name="description" content="La redacción de tus webs gamer sobre Kitsuden." />
</svelte:head>

<div class="c-rule" aria-hidden="true"></div>

{#if !cms.ready}
  <div class="boot" role="status">
    <Spinner label="Cargando KTG Web CMS" />
  </div>
{:else if !cms.session}
  <Login demo={!live} />
{:else}
  {@render children()}
  {#if cms.expired}
    <Login demo={!live} overlay />
  {/if}
{/if}

<Toaster position="bottom-right" />

<style>
  .boot {
    min-height: 100dvh;
    display: grid;
    place-items: center;
  }
</style>
