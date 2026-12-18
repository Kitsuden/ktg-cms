<!--
  Calendario (design 6.3, 9.4): the month with what comes out each day (published and scheduled by
  their date, drafts by their planned date), from kon-blog's calendar for this site.
-->
<script lang="ts">
  import { Badge, Button, MonthView, PageHeader, Skeleton } from "tallao";

  import type { CalendarEntry } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { STATUS } from "#lib/cms/format.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  const today = new Date();
  let month = $state(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`);
  let entries = $state<CalendarEntry[] | null>(null);
  let error = $state("");

  async function load() {
    error = "";
    entries = null;
    const [y, m] = month.split("-").map(Number);
    // The grid shows a few days of the months around: ask a week either side (93 days at most).
    const from = new Date(y, m - 1, 1 - 7);
    const to = new Date(y, m, 1 + 7);
    try {
      entries = await cms.api.calendar(cms.query(site), from, to);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo leer el calendario.";
      entries = [];
    }
  }

  $effect(() => {
    void [params.site, month];
    load();
  });

  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const byDay = $derived.by(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of entries ?? []) {
      const k = key(new Date(e.date));
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return map;
  });
  const count = $derived(entries?.length ?? 0);
</script>

<svelte:head><title>Calendario · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title="Calendario" description="Lo publicado y programado en su fecha; los borradores, en su fecha prevista.">
    {#snippet actions()}
      <Button variant="secondary" href={cms.href(`/${site.id}/articulos`)}>Ver la lista</Button>
    {/snippet}
  </PageHeader>
  {#if error}<p role="alert" class="c-panel">{error}</p>{/if}
  {#if entries === null}
    <Skeleton height="28rem" />
  {:else}
    {#if count === 0}
      <p class="c-muted">No hay nada con fecha este mes. Pon una fecha prevista a un borrador desde su panel de Publicación.</p>
    {/if}
    <MonthView month={month} locale="es" previousLabel="Mes anterior" nextLabel="Mes siguiente" onmonthchange={(m) => (month = m)}>
      {#snippet day(d)}
        {#each byDay.get(d.date) ?? [] as e (e.id)}
          <a class="entry {e.status}" href={cms.href(`/${site.id}/articulos/${e.id}`)} title={`${STATUS[e.status].label}: ${e.title}`}>
            <span class="c-sr">{STATUS[e.status].label}:</span>{e.title}
          </a>
        {/each}
      {/snippet}
    </MonthView>
    <div class="c-row legend" aria-label="Leyenda">
      <Badge size="sm" variant="success" dot>Publicado</Badge>
      <Badge size="sm" variant="info" dot>Programado</Badge>
      <Badge size="sm" variant="secondary" dot>Borrador con fecha prevista</Badge>
    </div>
  {/if}
</div>

<style>
  .entry {
    display: block;
    font-size: 0.75rem;
    line-height: 1.3;
    padding: 0.125rem 0.375rem;
    margin-top: 0.125rem;
    border-radius: var(--ta-radius-sm);
    border-left: 3px solid rgb(var(--ta-muted));
    background: rgb(var(--ta-subtle));
    color: inherit;
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .entry.published {
    border-left-color: rgb(var(--ta-success));
  }
  .entry.scheduled {
    border-left-color: rgb(var(--ta-info));
  }
  .entry:hover {
    background: rgb(var(--ta-accent) / 0.12);
  }
  .entry:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
  }
  .legend {
    font-size: 0.8125rem;
  }
</style>
