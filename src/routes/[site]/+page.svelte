<!--
  Inicio: what needs you today on this site. Every section shows even when empty, with what is
  missing (the owner's rule for screens).
-->
<script lang="ts">
  import { Badge, Button, PageHeader, Skeleton } from "tallao";

  import type { PostRow, PostSummary } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { ago, dateTime, REVIEW, STATUS } from "#lib/cms/format.ts";
  import NewPost from "#lib/cms/NewPost.svelte";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let creating = $state(false);
  let drafts = $state<PostRow[] | null>(null);
  let scheduled = $state<PostRow[] | null>(null);
  let recent = $state<PostRow[] | null>(null);
  let review = $state<PostSummary[] | null>(null);
  let error = $state("");

  async function load() {
    error = "";
    const q = cms.query(site);
    try {
      const [d, s, p, r] = await Promise.all([
        cms.api.listPosts({ site: q, status: "draft", limit: 6 }),
        cms.api.listPosts({ site: q, status: "scheduled", limit: 6 }),
        cms.api.listPosts({ site: q, status: "published", limit: 5 }),
        cms.api.reviewQueue("requested"),
      ]);
      drafts = d.docs;
      scheduled = s.docs;
      recent = p.docs;
      review = r;
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo leer el blog.";
    }
  }

  $effect(() => {
    void params.site;
    load();
  });

  const edit = (id: string) => cms.href(`/${site.id}/articulos/${id}`);
</script>

<svelte:head><title>Inicio · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title={`Hola, ${cms.session?.user.name ?? ""}`} description={`Lo que te espera hoy en ${site.name}.`}>
    {#snippet actions()}
      <Button href={cms.href(`/${site.id}/calendario`)} variant="secondary">Calendario</Button>
      <Button onclick={() => (creating = true)}>Nuevo artículo</Button>
    {/snippet}
  </PageHeader>

  {#if error}
    <p role="alert" class="c-panel">{error} <Button size="sm" variant="ghost" onclick={load}>Reintentar</Button></p>
  {/if}

  <div class="c-grid">
    <section class="c-panel" aria-labelledby="h-review">
      <h2 id="h-review">Por revisar</h2>
      {#if review === null}
        <Skeleton lines={3} />
      {:else if review.length === 0}
        <p class="c-muted empty">No hay nada por revisar.</p>
      {:else}
        <ul class="c-list">
          {#each review.slice(0, 6) as p (p.id)}
            <li class="item">
              <a class="c-link title" href={edit(p.id)}>{p.title}</a>
              <span class="c-muted small">Pedida {ago(p.reviewRequestedAt)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="c-panel" aria-labelledby="h-drafts">
      <h2 id="h-drafts">Borradores</h2>
      {#if drafts === null}
        <Skeleton lines={3} />
      {:else if drafts.length === 0}
        <p class="c-muted empty">No hay borradores en {site.name}.</p>
      {:else}
        <ul class="c-list">
          {#each drafts as p (p.id)}
            <li class="item">
              <a class="c-link title" href={edit(p.id)}>{p.title}</a>
              <span class="c-row small">
                <span class="c-muted">Cambiado {ago(p.updatedAt)}</span>
                {#if p.reviewState && REVIEW[p.reviewState]}
                  <Badge size="sm" variant={REVIEW[p.reviewState]!.variant}>{REVIEW[p.reviewState]!.label}</Badge>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="c-panel" aria-labelledby="h-scheduled">
      <h2 id="h-scheduled">Programados</h2>
      {#if scheduled === null}
        <Skeleton lines={3} />
      {:else if scheduled.length === 0}
        <p class="c-muted empty">No hay nada programado.</p>
      {:else}
        <ul class="c-list">
          {#each scheduled as p (p.id)}
            <li class="item">
              <a class="c-link title" href={edit(p.id)}>{p.title}</a>
              <span class="c-muted small">Sale el {dateTime(p.publishedAt)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="c-panel" aria-labelledby="h-recent">
      <h2 id="h-recent">Publicado hace poco</h2>
      {#if recent === null}
        <Skeleton lines={3} />
      {:else if recent.length === 0}
        <p class="c-muted empty">Todavía no hay nada publicado en {site.name}.</p>
      {:else}
        <ul class="c-list">
          {#each recent as p (p.id)}
            <li class="item">
              <a class="c-link title" href={edit(p.id)}>{p.title}</a>
              <span class="c-row small">
                <Badge size="sm" variant={STATUS[p.status].variant}>{STATUS[p.status].label}</Badge>
                <span class="c-muted">{ago(p.publishedAt)}</span>
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</div>

<NewPost bind:open={creating} {site} />

<style>
  .item {
    display: grid;
    gap: 0.25rem;
    padding: 0.625rem 0;
  }
  .title {
    font-weight: 500;
  }
  .small {
    font-size: 0.8125rem;
  }
  .empty {
    margin: 0;
    font-size: 0.875rem;
  }
</style>
