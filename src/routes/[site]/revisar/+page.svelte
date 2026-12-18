<!--
  Por revisar (design 9.5): kon-blog's review queue, by state. The queue is the whole blog's (the
  route takes no site), so posts of the other sites show too, marked as such when they are not
  in this site's list.
-->
<script lang="ts">
  import { Badge, Button, EmptyState, PageHeader, Skeleton, Tabs } from "tallao";

  import type { PostSummary } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { ago, language, STATUS } from "#lib/cms/format.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let queue = $state<"requested" | "changes_requested" | "approved">("requested");
  let list = $state<PostSummary[] | null>(null);
  let error = $state("");

  async function load() {
    error = "";
    list = null;
    try {
      list = await cms.api.reviewQueue(queue);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo leer la cola de revisión.";
      list = [];
    }
  }

  $effect(() => {
    void queue;
    load();
  });

  const EMPTY = {
    requested: "No hay nada por revisar.",
    changes_requested: "Nadie tiene cambios pendientes.",
    approved: "No hay artículos aprobados sin publicar.",
  };
</script>

<svelte:head><title>Por revisar · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title="Por revisar" description="Revisar es un consejo: publicar no necesita aprobación.">
    {#snippet tabs()}
      <Tabs
        panels={false}
        bind:value={queue}
        ariaLabel="Estado de la revisión"
        items={[
          { id: "requested", label: "Pedidas" },
          { id: "changes_requested", label: "Con cambios pedidos" },
          { id: "approved", label: "Aprobadas" },
        ]}
      />
    {/snippet}
  </PageHeader>

  {#if error}
    <EmptyState variant="error" title="No se pudo leer la cola" description={error} onRetry={load} retryLabel="Reintentar" />
  {:else if list === null}
    <Skeleton lines={5} />
  {:else if list.length === 0}
    <EmptyState title={EMPTY[queue]} icon="check" />
  {:else}
    <ul class="c-list c-panel">
      {#each list as p (p.id)}
        <li class="row">
          <div class="c-stack tight">
            <a class="c-link name" href={cms.href(`/${site.id}/articulos/${p.id}`)}>{p.title}</a>
            <span class="c-row small c-muted">
              <Badge size="sm" variant={STATUS[p.status].variant}>{STATUS[p.status].label}</Badge>
              {language(p.locale)} · pedida {ago(p.reviewRequestedAt)}
            </span>
          </div>
          <Button size="sm" variant="secondary" href={cms.href(`/${site.id}/articulos/${p.id}`)}>Revisar</Button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 0;
  }
  .tight {
    gap: 0.25rem;
  }
  .name {
    font-weight: 500;
  }
  .small {
    font-size: 0.8125rem;
  }
</style>
