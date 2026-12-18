<!--
  Artículos (design 9.2): the site's posts with their status, review, language and date; filters
  by status and language, search by title. The site filter is kon-blog's (`?collection`,
  `?withoutCollection`).
-->
<script lang="ts">
  import { Badge, Button, EmptyState, PageHeader, Pagination, SearchInput, Select, Skeleton } from "tallao";

  import type { Page, PostRow } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { ago, language, REVIEW, STATUS } from "#lib/cms/format.ts";
  import NewPost from "#lib/cms/NewPost.svelte";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let status = $state("all");
  let locale = $state("");
  let search = $state("");
  let page = $state(1);
  let result = $state<Page<PostRow> | null>(null);
  let error = $state("");
  let creating = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function load() {
    error = "";
    try {
      result = await cms.api.listPosts({ site: cms.query(site), status, locale: locale || undefined, search: search.trim() || undefined, page, limit: 20 });
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo leer el blog.";
      result = null;
    }
  }

  $effect(() => {
    void [params.site, status, locale, page];
    load();
  });

  function typed() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      page = 1;
      load();
    }, 250);
  }

  const filtered = $derived(status !== "all" || !!locale || !!search.trim());
  const edit = (id: string) => cms.href(`/${site.id}/articulos/${id}`);
</script>

<svelte:head><title>Artículos · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title="Artículos" description={`Todo lo que hay en ${site.name}, del más reciente al más antiguo.`}>
    {#snippet actions()}
      <Button onclick={() => (creating = true)}>Nuevo artículo</Button>
    {/snippet}
  </PageHeader>

  <div class="filters c-row">
    <SearchInput bind:value={search} placeholder="Buscar por título" ariaLabel="Buscar artículos" oninput={typed} onclear={typed} class="search" />
    <Select
      bind:value={status}
      width="auto"
      aria-label="Estado"
      onchange={() => (page = 1)}
      options={[
        { value: "all", label: "Todos los estados" },
        { value: "draft", label: "Borradores" },
        { value: "scheduled", label: "Programados" },
        { value: "published", label: "Publicados" },
        { value: "archived", label: "Archivados" },
      ]}
    />
    <Select
      bind:value={locale}
      width="auto"
      aria-label="Idioma"
      onchange={() => (page = 1)}
      options={[{ value: "", label: "Todos los idiomas" }, ...site.locales.map((l) => ({ value: l, label: language(l) }))]}
    />
  </div>

  {#if error}
    <EmptyState variant="error" title="No se pudo leer el blog" description={error} onRetry={load} retryLabel="Reintentar" />
  {:else if result === null}
    <Skeleton lines={8} />
  {:else if result.docs.length === 0}
    {#if filtered}
      <EmptyState
        variant="no-results"
        title="Ningún artículo con estos filtros"
        clearFiltersLabel="Quitar filtros"
        onClearFilters={() => {
          status = "all";
          locale = "";
          search = "";
          page = 1;
        }}
      />
    {:else}
      <EmptyState title={`${site.name} no tiene artículos todavía`} description="Empieza por una guía, una noticia o una tier list." actionLabel="Nuevo artículo" onAction={() => (creating = true)} />
    {/if}
  {:else}
    <div class="table" role="table" aria-label="Artículos">
      <div class="tr th" role="row">
        <span role="columnheader">Título</span>
        <span role="columnheader">Estado</span>
        <span role="columnheader">Idioma</span>
        <span role="columnheader">Autor</span>
        <span role="columnheader">Cambiado</span>
      </div>
      {#each result.docs as p (p.id)}
        <div class="tr" role="row">
          <span role="cell" class="t">
            <a class="c-link" href={edit(p.id)}>{p.title || "Sin título"}</a>
            <span class="c-mono c-muted slug">/blog/{p.slug}</span>
          </span>
          <span role="cell" class="c-row">
            <Badge size="sm" variant={STATUS[p.status].variant}>{STATUS[p.status].label}</Badge>
            {#if p.reviewState && REVIEW[p.reviewState]}
              <Badge size="sm" variant={REVIEW[p.reviewState]!.variant}>{REVIEW[p.reviewState]!.label}</Badge>
            {/if}
          </span>
          <span role="cell">{language(p.locale)}</span>
          <span role="cell" class="c-dim">{p.author?.displayName ?? "—"}</span>
          <span role="cell" class="c-muted">{ago(p.updatedAt)}</span>
        </div>
      {/each}
    </div>
    {#if result.totalPages > 1}
      <Pagination bind:page pageCount={result.totalPages} total={result.totalDocs} pageSize={20} ariaLabel="Páginas" previousLabel="Anterior" nextLabel="Siguiente" />
    {/if}
  {/if}
</div>

<NewPost bind:open={creating} {site} />

<style>
  .filters :global(.search) {
    flex: 1 1 16rem;
  }
  .table {
    display: grid;
    border: 1px solid rgb(var(--ta-border));
    border-radius: var(--ta-radius-lg);
    background: rgb(var(--ta-surface));
    overflow: hidden;
  }
  .tr {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 1.6fr) 7rem minmax(0, 1fr) 8rem;
    gap: 0.75rem;
    align-items: center;
    padding: 0.75rem 1rem;
    font-size: 0.875rem;
  }
  .tr + .tr {
    border-top: 1px solid rgb(var(--ta-border) / 0.7);
  }
  .th {
    font-size: 0.8125rem;
    color: rgb(var(--ta-muted));
    background: rgb(var(--ta-subtle) / 0.5);
  }
  .t {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
  }
  .t a {
    font-weight: 500;
    font-size: 0.9375rem;
  }
  .slug {
    font-size: 0.75rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    .th {
      display: none;
    }
    .tr {
      grid-template-columns: 1fr;
      gap: 0.375rem;
    }
  }
</style>
