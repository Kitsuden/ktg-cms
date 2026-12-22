<!--
  Idiomas: the article's versions in the site's languages (kon-blog translations), what is missing
  and what is out of date, start a translation, and mark one as up to date.

  With kon-blog 2.5.0 and its AI set up (`aiStatus().ready`), «Traducir con IA» writes the missing
  version as a draft, translated; on a version that is out of date, «Retraducir con IA» writes the
  translation into your autosave of it, which its editor offers to restore. Nothing is published.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Alert, Badge, Button, Skeleton, toast } from "tallao";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { AiStatus, TranslationList } from "#lib/api/types.ts";
  import { ApiError } from "#lib/api/types.ts";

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

  /** `undefined` while asking; `null` when this kon-blog has no AI translation (or not for you). */
  let ai = $state<AiStatus | null | undefined>(undefined);
  $effect(() => {
    api.aiStatus().then(
      (status) => (ai = status),
      () => (ai = null),
    );
  });
  const aiReady = $derived(!!ai?.ready && ai.callsLeftToday > 0);

  /** The API's refusals, said for the newsroom (kon-blog `AI_NOTE`). */
  function aiProblem(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 429) return "Se acabó el cupo de traducciones con IA de hoy. Mañana vuelve a haber.";
      if (e.status === 502) return "El modelo no dio una traducción usable. No se escribió nada: prueba otra vez.";
      if (e.status === 422) return "Un filtro paró la traducción. No se escribió nada.";
      return e.message;
    }
    return e instanceof Error ? e.message : "No se pudo traducir.";
  }

  async function translateWithAi(locale: string, target?: string) {
    busy = target ?? `ai:${locale}`;
    error = "";
    try {
      if (draft.state === "dirty") await draft.save();
      const result = await api.translateWithAi(draft.id, locale);
      toast.success(
        result.kind === "draft"
          ? `Traducido al ${language(locale).toLowerCase()}: revísalo antes de publicar.`
          : `La traducción está en tu borrador sin guardar de esa versión: revísala y guarda.`,
      );
      await goto(`${base}/${site.id}/articulos/${result.postId}`);
    } catch (e) {
      error = aiProblem(e);
    } finally {
      busy = null;
    }
  }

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
            {#if t.outdated && aiReady && t.translatedFromId === draft.id}
              <Button size="sm" variant="secondary" loading={busy === `re:${t.id}`} disabled={busy !== null} onclick={() => translateWithAi(t.locale, `re:${t.id}`)}>Retraducir con IA</Button>
            {/if}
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
          <div class="c-row">
            {#if aiReady}
              <Button size="sm" variant="ghost" loading={busy === l} disabled={draft.readOnly || busy !== null} onclick={() => translate(l)}>Copiar</Button>
              <Button size="sm" variant="secondary" loading={busy === `ai:${l}`} disabled={draft.readOnly || busy !== null} onclick={() => translateWithAi(l)}>Traducir con IA</Button>
            {:else}
              <Button size="sm" variant="secondary" loading={busy === l} disabled={draft.readOnly || busy !== null} onclick={() => translate(l)}>Traducir</Button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if busy?.startsWith("ai:") || busy?.startsWith("re:")}
      <p class="small c-muted" role="status">Traduciendo con IA. Un artículo largo tarda hasta un minuto.</p>
    {:else if aiReady}
      <p class="small c-muted">«Traducir con IA» deja un borrador traducido: título, texto, SEO y textos de las imágenes. Las tarjetas y los enlaces no cambian. Nada se publica. Quedan {ai?.callsLeftToday} llamadas hoy.</p>
    {:else if ai?.ready && ai.callsLeftToday <= 0}
      <p class="small c-muted">Se acabó el cupo de traducciones con IA de hoy. «Traducir» crea un borrador con el mismo texto para traducirlo a mano.</p>
    {:else if ai && ai.engine}
      <p class="small c-muted">«Traducir» crea un borrador con el mismo texto, listo para traducirlo. Para traducir con IA, alguien con permiso de admin tiene que elegir el agente que traduce en los ajustes del blog de Kitsuden.</p>
    {:else}
      <p class="small c-muted">«Traducir» crea un borrador con el mismo texto y las mismas tarjetas, listo para traducirlo.</p>
    {/if}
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
