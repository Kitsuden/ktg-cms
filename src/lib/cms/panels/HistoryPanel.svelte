<!--
  Historial: the saved versions (kon-blog revisions, 50 at most), who saved each and how many
  words it had. Opening one shows what changed against what is on screen; «Restaurar» brings it
  back as a new version (nothing is lost: the current one stays in the history).
-->
<script lang="ts">
  import { Alert, Button, ConfirmDialog, DiffView, EmptyState, Skeleton } from "tallao";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { ContentBlock, Revision, RevisionSummary } from "#lib/api/types.ts";

  import { byOrder, richtextHTML } from "../blocks.ts";
  import type { Draft } from "../draft.svelte.ts";
  import { ago, dateTime } from "../format.ts";

  let { draft, api }: { draft: Draft; api: CmsApi } = $props();

  let list = $state<RevisionSummary[] | null>(null);
  let open = $state<Revision | null>(null);
  let confirming = $state(false);
  let error = $state("");

  async function load() {
    try {
      list = await api.listRevisions(draft.id);
    } catch (e) {
      list = [];
      error = e instanceof Error ? e.message : "No se pudo leer el historial.";
    }
  }

  $effect(() => {
    void draft.id;
    void draft.savedAt;
    load();
  });

  async function show(r: RevisionSummary) {
    error = "";
    try {
      open = await api.getRevision(draft.id, r.id);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo abrir esa versión.";
    }
  }

  /** A version's text, readable: the text blocks without tags, and one line per card. */
  function text(blocks: unknown): string {
    if (!Array.isArray(blocks)) return "";
    return byOrder(blocks as ContentBlock[])
      .map((b) =>
        b.type === "richtext"
          ? richtextHTML(b)
              .replace(/<\/(p|h\d|li|blockquote|pre)>/g, "\n")
              .replace(/<[^>]+>/g, "")
              .replace(/&nbsp;/g, " ")
              .replace(/&amp;/g, "&")
              .replace(/&lt;/g, "<")
              .replace(/&gt;/g, ">")
              .trim()
          : `[tarjeta: ${b.type}]`,
      )
      .join("\n\n");
  }

  const changes = $derived.by(() => {
    if (!open) return [];
    const s = open.snapshot;
    const now = draft.post;
    return [
      { field: "title", label: "Título", before: (s.title as string) ?? null, after: draft.title },
      { field: "excerpt", label: "Extracto", before: (s.excerpt as string) ?? null, after: draft.excerpt || null },
      { field: "metaDescription", label: "Descripción", before: (s.metaDescription as string) ?? null, after: draft.metaDescription || null },
      { field: "text", label: "Texto", before: text(s.blocks), after: text(now?.blocks) },
    ];
  });

  async function restore() {
    if (!open) return;
    try {
      const post = await api.restoreRevision(draft.id, open.id);
      await draft.restored(post);
      open = null;
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo restaurar.";
    }
  }
</script>

<div class="c-stack">
  {#if error}<Alert variant="error">{error}</Alert>{/if}
  {#if open}
    <div class="c-row head">
      <Button size="sm" variant="ghost" onclick={() => (open = null)}>Volver al historial</Button>
      <span class="small c-muted">{dateTime(open.createdAt)}</span>
    </div>
    <DiffView {changes} beforeLabel="Esa versión" afterLabel="Guardado ahora" emptyText="Sin cambios" collapseAfter={600} emptyValueLabel="vacío" showMoreLabel="Ver más" showLessLabel="Ver menos" />
    <Button size="sm" disabled={draft.readOnly} onclick={() => (confirming = true)}>Restaurar esta versión</Button>
  {:else if list === null}
    <Skeleton lines={4} />
  {:else if list.length === 0}
    <EmptyState size="sm" level={null} title="Sin versiones todavía" description="Cada vez que guardas, la versión anterior queda aquí." icon={false} />
  {:else}
    <ul class="c-list">
      {#each list as r (r.id)}
        <li>
          <button type="button" class="rev" onclick={() => show(r)}>
            <span class="who">{r.writer?.name ?? (r.savedBy ? "Un agente" : "Antes del historial")}</span>
            <span class="small c-muted">{ago(r.createdAt)} · {r.words} palabras{r.kind === "autosave" ? " · autoguardado" : ""}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<ConfirmDialog
  bind:open={confirming}
  title="¿Restaurar esta versión?"
  description="El artículo vuelve a como estaba. Lo de ahora queda en el historial, así que puedes volver."
  confirmLabel="Restaurar"
  cancelLabel="Cancelar"
  onConfirm={restore}
/>

<style>
  .head {
    justify-content: space-between;
  }
  .rev {
    display: grid;
    gap: 0.125rem;
    width: 100%;
    padding: 0.625rem 0.25rem;
    text-align: start;
    background: none;
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    border-radius: var(--ta-radius-sm);
    min-height: 2.75rem;
  }
  .rev:hover .who {
    color: rgb(var(--ta-accent));
  }
  .rev:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
  }
  .who {
    font-weight: 500;
  }
  .small {
    font-size: 0.8125rem;
  }
</style>
