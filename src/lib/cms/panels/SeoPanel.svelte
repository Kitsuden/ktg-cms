<!--
  SEO: the title and description for search engines with their limits (kon-blog cuts at 70 and
  170), the excerpt, a snippet of how Google shows it, and kon-blog's own check (validate-seo).
  With kon-blog 2.7.0 and its AI ready, each field can ask for suggestions (`POST /ai/assist`):
  nothing is written until the person picks one.
-->
<script lang="ts">
  import { Alert, Button, Field, Input, Textarea } from "tallao";
  import { plainText } from "tallao/editor";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { AssistTask, SeoCheck } from "#lib/api/types.ts";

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

  // ── Suggestions with AI (kon-blog 2.7.0) ───────────────────────────────
  type SeoField = "metaTitle" | "metaDescription" | "excerpt";
  const TASK: Record<SeoField, AssistTask> = { metaTitle: "seo-title", metaDescription: "meta-description", excerpt: "excerpt" };
  const LIMIT: Record<SeoField, number> = { metaTitle: 70, metaDescription: 170, excerpt: 300 };
  /** The AI is there and has an agent; false hides the buttons (also on an older kon-blog). */
  let aiReady = $state(false);
  $effect(() => {
    api
      .aiStatus()
      .then((s) => (aiReady = !!s?.ready))
      .catch(() => (aiReady = false));
  });
  let asking = $state<{ field: SeoField; task: AssistTask } | null>(null);
  let offers = $state<{ field: SeoField; texts: string[]; glossary: number } | null>(null);
  let aiError = $state("");

  async function assist(field: SeoField, task: AssistTask) {
    const body = plainText(draft.doc).slice(0, 20_000);
    const text = task === "proofread" ? draft[field] : body || draft.title;
    if (!text.trim()) {
      aiError = task === "proofread" ? "No hay nada que corregir todavía." : "Escribe algo del artículo antes de pedir propuestas.";
      return;
    }
    asking = { field, task };
    aiError = "";
    offers = null;
    try {
      const r = await api.assist({ task, text, locale: draft.post?.locale ?? "es", title: draft.title, postId: draft.id });
      const texts = r.result ? [r.result] : r.suggestions;
      offers = { field, texts: texts.map((t) => t.slice(0, LIMIT[field])), glossary: r.glossaryTerms };
    } catch (e) {
      aiError = e instanceof Error ? e.message : "La IA no respondió.";
    } finally {
      asking = null;
    }
  }

  function pick(field: SeoField, text: string) {
    draft[field] = text;
    draft.touch();
    offers = null;
  }
</script>

{#snippet aiFor(field: SeoField)}
  {#if aiReady && !draft.readOnly}
    <div class="c-row ai">
      <Button size="sm" variant="ghost" loading={asking?.field === field && asking.task !== "proofread"} disabled={!!asking} onclick={() => assist(field, TASK[field])}>Proponer con IA</Button>
      {#if field !== "metaTitle" && draft[field].trim()}
        <Button size="sm" variant="ghost" loading={asking?.field === field && asking.task === "proofread"} disabled={!!asking} onclick={() => assist(field, "proofread")}>Corregir</Button>
      {/if}
    </div>
    {#if offers?.field === field}
      <ul class="offers" aria-label="Propuestas de la IA">
        {#each offers.texts as t, i (i)}
          <li><button type="button" class="offer" onclick={() => pick(field, t)}>{t}</button></li>
        {/each}
      </ul>
      <p class="small c-muted">
        Pulsa la que quieras para usarla; nada cambia hasta entonces.{offers.glossary ? ` Siguió el glosario del juego (${offers.glossary} ${offers.glossary === 1 ? "término" : "términos"}).` : ""}
        <button type="button" class="link" onclick={() => (offers = null)}>Cerrar</button>
      </p>
    {/if}
  {/if}
{/snippet}

<div class="c-stack">
  <div class="snippet" aria-label="Así se verá en Google">
    <span class="host c-mono">{(site.url ?? "tu-web").replace(/^https?:\/\//, "")} › blog › {draft.slug}</span>
    <span class="t">{shownTitle || "Sin título"}</span>
    <span class="d">{shownDesc || "Sin descripción: Google elegirá un trozo del texto."}</span>
  </div>

  <Field label="Título para buscadores" hint={`${count(draft.metaTitle.length, 70)}. Vacío: el título del artículo.`}>
    <Input bind:value={draft.metaTitle} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>
  {@render aiFor("metaTitle")}
  <Field label="Descripción para buscadores" hint={`${count(draft.metaDescription.length, 170)}. Apunta a 120-160 caracteres.`}>
    <Textarea bind:value={draft.metaDescription} rows={3} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>
  {@render aiFor("metaDescription")}
  <Field label="Extracto" hint="Sale en las listas del blog y al compartir.">
    <Textarea bind:value={draft.excerpt} rows={3} disabled={draft.readOnly} oninput={() => draft.touch()} />
  </Field>
  {@render aiFor("excerpt")}
  {#if aiError}<Alert variant="error" onDismiss={() => (aiError = "")} dismissLabel="Cerrar">{aiError}</Alert>{/if}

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
  .ai {
    margin-top: -0.5rem;
    gap: 0.25rem;
  }
  .offers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  .offer {
    width: 100%;
    text-align: left;
    font: inherit;
    font-size: 0.8125rem;
    color: inherit;
    padding: 0.5rem 0.625rem;
    min-height: 2.75rem;
    border: 1px solid rgb(var(--ta-border));
    border-radius: var(--ta-radius);
    background: transparent;
    cursor: pointer;
  }
  .offer:hover {
    background: rgb(var(--ta-subtle));
  }
  .offer:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .small {
    font-size: 0.8125rem;
    margin: 0;
  }
  .link {
    font: inherit;
    color: rgb(var(--ta-accent));
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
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
