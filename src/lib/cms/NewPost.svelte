<!--
  «Nuevo artículo»: the title, the language and the kind of article (its template). It creates the
  draft in Kitsuden at once (autosave, the lock and the preview need a post) and opens the editor
  with the template's starting document.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Alert, Button, Dialog, Field, Input, Select } from "tallao";

  import { ApiError } from "#lib/api/types.ts";

  import { useCms } from "./app.svelte.ts";
  import { language } from "./format.ts";
  import type { Site } from "./sites.ts";
  import { TEMPLATES } from "./templates.ts";

  let { open = $bindable(false), site }: { open?: boolean; site: Site } = $props();

  const cms = useCms();

  let title = $state("");
  // svelte-ignore state_referenced_locally
  let locale = $state(site.locales[0] ?? "es");
  let template = $state("guide");
  let busy = $state(false);
  let error = $state("");

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (!title.trim()) {
      error = "Ponle un título: puedes cambiarlo luego.";
      return;
    }
    busy = true;
    error = "";
    try {
      const t = TEMPLATES.find((x) => x.id === template);
      const post = await cms.api.createPost({ title: title.trim(), locale, layout: t?.layout ?? "article", status: "draft", content: "", blocks: [] }, site.id);
      open = false;
      await goto(cms.href(`/${site.id}/articulos/${post.id}?plantilla=${template}`));
    } catch (e) {
      error = e instanceof ApiError && e.status === 409 ? "Ya hay un artículo con esa dirección. Cambia un poco el título." : e instanceof Error ? e.message : "No se pudo crear.";
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title="Nuevo artículo" description="Elige qué vas a escribir: la plantilla deja el esqueleto y las tarjetas habituales." size="lg">
  <form id="new-post" class="c-stack" onsubmit={create}>
    {#if error}<Alert variant="error">{error}</Alert>{/if}
    <Field label="Título" required>
      <Input bind:value={title} />
    </Field>
    <Field label="Idioma">
      <Select bind:value={locale} options={site.locales.map((l) => ({ value: l, label: language(l) }))} />
    </Field>
    <fieldset class="kinds">
      <legend>Tipo de artículo</legend>
      {#each TEMPLATES as t (t.id)}
        <label class="kind" class:on={template === t.id}>
          <input type="radio" name="template" value={t.id} bind:group={template} />
          <span class="kind-name">{t.name}</span>
          <span class="kind-desc c-muted">{t.description}</span>
        </label>
      {/each}
    </fieldset>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>Cancelar</Button>
    <Button type="submit" form="new-post" loading={busy}>Crear borrador</Button>
  {/snippet}
</Dialog>

<style>
  .kinds {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  }
  legend {
    font-size: 0.875rem;
    font-weight: 500;
    margin-bottom: 0.5rem;
  }
  .kind {
    display: grid;
    gap: 0.125rem;
    padding: 0.75rem 0.875rem;
    border-radius: var(--ta-radius);
    border: 1px solid rgb(var(--ta-border));
    cursor: pointer;
    min-height: 2.75rem;
  }
  .kind.on {
    border-color: rgb(var(--ta-accent));
    background: rgb(var(--ta-accent) / 0.08);
  }
  .kind:focus-within {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .kind input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .kind-name {
    font-weight: 600;
  }
  .kind-desc {
    font-size: 0.8125rem;
  }
</style>
