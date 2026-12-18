<!--
  SEO: the title and description for search engines with their limits (kon-blog cuts at 70 and
  170), the excerpt, a snippet of how Google shows it, and kon-blog's own check (validate-seo).
-->
<script lang="ts">
  import { Alert, Button, Field, Input, Textarea } from "tallao";
  import { plainText } from "tallao/editor";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { SeoCheck } from "#lib/api/types.ts";

  import type { Draft } from "../draft.svelte.ts";
  import { seoWarning } from "../format.ts";
  import type { Site } from "../sites.ts";

  let { draft, api, site }: { draft: Draft; api: CmsApi; site: Site } = $props();

  let check = $state<SeoCheck | null>(null);
  let busy = $state(false);
  let error = $state("");

  const shownTitle = $derived(draft.metaTitle || draft.title);
  const shownDesc = $derived(draft.metaDescription || draft.excerpt);

  async function run() {
    busy = true;
    error = "";
    try {
      check = await api.validateSeo({
        title: shownTitle,
        metaDescription: shownDesc,
        excerpt: draft.excerpt,
        content: plainText(draft.doc),
      });
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo comprobar.";
    } finally {
      busy = false;
    }
  }

  const count = (n: number, max: number) => `${n}/${max}`;
</script>

<div class="c-stack">
  <div class="snippet" aria-label="Así se verá en Google">
    <span class="host c-mono">{(site.url ?? "tu-web").replace(/^https?:\/\//, "")} › blog › {draft.slug}</span>
    <span class="t">{shownTitle || "Sin título"}</span>
    <span class="d">{shownDesc || "Sin descripción: Google elegirá un trozo del texto."}</span>
  </div>

  <Field label="Título para buscadores" hint={`${count(draft.metaTitle.length, 70)}. Vacío: el título del artículo.`}>
    <Input bind:value={draft.metaTitle} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>
  <Field label="Descripción para buscadores" hint={`${count(draft.metaDescription.length, 170)}. Apunta a 120-160 caracteres.`}>
    <Textarea bind:value={draft.metaDescription} rows={3} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>
  <Field label="Extracto" hint="Sale en las listas del blog y al compartir.">
    <Textarea bind:value={draft.excerpt} rows={3} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>

  <Button variant="secondary" size="sm" loading={busy} onclick={run}>Comprobar SEO</Button>
  {#if error}<Alert variant="error">{error}</Alert>{/if}
  {#if check}
    {#if check.warnings.length === 0}
      <Alert variant="success">Todo en orden.</Alert>
    {:else}
      <ul class="warn">
        {#each check.warnings as w, i (i)}<li>{seoWarning(w)}</li>{/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .snippet {
    display: grid;
    gap: 0.125rem;
    padding: 0.75rem;
    border-radius: var(--ta-radius);
    background: rgb(var(--ta-subtle));
    font-family: Arial, sans-serif;
  }
  .host {
    font-size: 0.75rem;
    color: rgb(var(--ta-muted));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .t {
    color: rgb(138 180 248);
    font-size: 1.0625rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :global([data-tallao-theme="light"]) .t {
    color: rgb(26 13 171);
  }
  .d {
    font-size: 0.8125rem;
    color: rgb(var(--ta-text-dim));
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .warn {
    margin: 0;
    padding-left: 1.1rem;
    display: grid;
    gap: 0.25rem;
    font-size: 0.8125rem;
    color: rgb(var(--ta-warning));
  }
</style>
