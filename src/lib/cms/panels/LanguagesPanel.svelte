<!--
  Idiomas: the article's versions in the site's languages (kon-blog translations), what is missing
  and what is out of date, start a translation, and mark one as up to date.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Alert, Badge, Button, Skeleton } from "tallao";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { TranslationList } from "#lib/api/types.ts";

  import type { Draft } from "../draft.svelte.ts";
  import { ago, language, STATUS } from "../format.ts";
  import type { Site } from "../sites.ts";

  let { draft, api, site, base }: { draft: Draft; api: CmsApi; site: Site; base: string } = $props();

  let list = $state<TranslationList | null>(null);
  let error = $state("");
  let busy = $state<string | null>(null);

  async function load() {
    error = "";
    try {
      list = await api.translations(draft.id, site.locales);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudieron leer las traducciones.";
      list = { groupId: null, docs: [], missingLocales: [] };
    }
  }

  $effect(() => {
    void draft.id;
    load();
  });

  async function translate(locale: string) {
    busy = locale;
    error = "";
    try {
      if (draft.state === "dirty") await draft.save();
      const copy = await api.createTranslation(draft.id, locale);
      await goto(`${base}/${site.id}/articulos/${copy.id}`);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo crear la traducción.";
    } finally {
      busy = null;
    }
  }

  async function current(id: string) {
    busy = id;
    try {
      await api.markTranslationCurrent(id);
      await load();
    } finally {
      busy = null;
    }
  }
</script>

<div class="c-stack">
  {#if error}<Alert variant="error">{error}</Alert>{/if}
  {#if list === null}
    <Skeleton lines={3} />
  {:else}
    <ul class="c-list">
      {#each list.docs as t (t.id)}
        <li class="row">
          <div class="c-stack tight">
            <span class="lang">{language(t.locale)}{t.current ? " · este" : ""}</span>
            <span class="c-row small">
              <Badge size="sm" variant={STATUS[t.status].variant}>{STATUS[t.status].label}</Badge>
              {#if t.outdated}<Badge size="sm" variant="warning">Desactualizada</Badge>{/if}
              <span class="c-muted">{ago(t.updatedAt)}</span>
            </span>
          </div>
          <div class="c-row">
            {#if !t.current}<Button size="sm" variant="ghost" href={`${base}/${site.id}/articulos/${t.id}`}>Abrir</Button>{/if}
            {#if t.outdated}
              <Button size="sm" variant="ghost" loading={busy === t.id} onclick={() => current(t.id)}>Ya está al día</Button>
            {/if}
          </div>
        </li>
      {/each}
      {#each list.missingLocales as l (l)}
        <li class="row">
          <div class="c-stack tight">
            <span class="lang c-muted">{language(l)}</span>
            <span class="small c-muted">Falta esta versión.</span>
          </div>
          <Button size="sm" variant="secondary" loading={busy === l} disabled={draft.readOnly} onclick={() => translate(l)}>Traducir</Button>
        </li>
      {/each}
    </ul>
    <p class="small c-muted">«Traducir» crea un borrador con el mismo texto y las mismas tarjetas, listo para traducirlo. La traducción automática necesita decidir dónde vive (pregunta 13).</p>
  {/if}
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.625rem 0;
  }
  .tight {
    gap: 0.25rem;
  }
  .lang {
    font-weight: 500;
  }
  .small {
    font-size: 0.8125rem;
    margin: 0;
  }
</style>
