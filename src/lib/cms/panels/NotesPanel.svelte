<!--
  Notas: the team's notes on the article (kon-blog notes): write one, resolve it, open it again,
  delete it. They are never published.
-->
<script lang="ts">
  import { Alert, Button, Checkbox, EmptyState, Field, Skeleton, Textarea } from "tallao";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { Note } from "#lib/api/types.ts";

  import { ago } from "../format.ts";

  let { id, api }: { id: string; api: CmsApi } = $props();

  let notes = $state<Note[] | null>(null);
  let body = $state("");
  let error = $state("");
  let busy = $state(false);
  let showResolved = $state(false);

  async function load() {
    try {
      notes = await api.notes(id);
    } catch (e) {
      notes = [];
      error = e instanceof Error ? e.message : "No se pudieron leer las notas.";
    }
  }

  $effect(() => {
    void id;
    load();
  });

  async function add(event: SubmitEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    busy = true;
    error = "";
    try {
      await api.addNote(id, body.trim());
      body = "";
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo guardar la nota.";
    } finally {
      busy = false;
    }
  }

  async function resolve(n: Note) {
    await api.resolveNote(id, n.id, !n.resolved);
    await load();
  }

  async function remove(n: Note) {
    await api.deleteNote(id, n.id);
    await load();
  }

  const shown = $derived((notes ?? []).filter((n) => showResolved || !n.resolved));
  const resolvedCount = $derived((notes ?? []).filter((n) => n.resolved).length);
</script>

<div class="c-stack">
  <form class="c-stack" onsubmit={add}>
    <Field label="Nueva nota" hint="Solo la ve el equipo.">
      <Textarea bind:value={body} rows={3} />
    </Field>
    <Button type="submit" size="sm" variant="secondary" loading={busy} disabled={!body.trim()}>Añadir nota</Button>
  </form>
  {#if error}<Alert variant="error">{error}</Alert>{/if}
  {#if notes === null}
    <Skeleton lines={3} />
  {:else if shown.length === 0}
    <EmptyState size="sm" level={null} title={notes.length ? "No hay notas abiertas" : "No hay notas"} description="Las notas del equipo sobre este artículo salen aquí." icon={false} />
  {:else}
    <ul class="c-list">
      {#each shown as n (n.id)}
        <li class="note" class:done={n.resolved}>
          <p class="text">{n.body}</p>
          <span class="small c-muted">{n.author?.name ?? "Alguien"} · {ago(n.createdAt)}</span>
          <div class="c-row">
            <Button size="sm" variant="ghost" onclick={() => resolve(n)}>{n.resolved ? "Reabrir" : "Resolver"}</Button>
            <Button size="sm" variant="danger-ghost" onclick={() => remove(n)}>Borrar</Button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  {#if resolvedCount}
    <Checkbox bind:checked={showResolved} label={`Mostrar las resueltas (${resolvedCount})`} />
  {/if}
</div>

<style>
  .note {
    display: grid;
    gap: 0.25rem;
    padding: 0.625rem 0;
  }
  .done .text {
    text-decoration: line-through;
    color: rgb(var(--ta-muted));
  }
  .text {
    margin: 0;
    white-space: pre-wrap;
  }
  .small {
    font-size: 0.8125rem;
  }
</style>
