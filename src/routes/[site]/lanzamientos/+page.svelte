<!--
  Día de parche: the site's content releases (the core's /api/releases). What goes out with a
  game's patch (the guides, the patch notes, the game's current patch) is put together here and
  published at once, or not at all. New ones start from the game and the patch.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Alert, Badge, Button, Checkbox, Combobox, Dialog, EmptyState, Field, Input, PageHeader, Skeleton } from "tallao";

  import type { Game, Release } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { ago, dateTime } from "#lib/cms/format.ts";
  import { gameName, grouped, patchLine, RELEASE_STATUS, validPatch } from "#lib/cms/releases.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let list = $state<Release[] | null>(null);
  let error = $state("");

  async function load() {
    error = "";
    list = null;
    try {
      list = await cms.api.releases({ site: site.id });
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudieron leer los lanzamientos.";
      list = [];
    }
  }

  $effect(() => {
    void site.id;
    load();
  });

  const groups = $derived(list ? grouped(list) : []);

  // ── New release ────────────────────────────────────────────────────────
  let creating = $state(false);
  let name = $state("");
  let gameId = $state<string | null>(null);
  let patch = $state("");
  let setPatch = $state(true);
  let busy = $state(false);
  let formError = $state("");
  /** The games the picker found, by id: the release keeps the slug, the patch change the id. */
  const found = new Map<string, Game>();
  const game = $derived(gameId ? (found.get(gameId) ?? null) : null);
  const suggestedName = $derived(game && patch.trim() ? `${game.title} ${patch.trim()}` : "");

  async function findGames(query: string) {
    const games = await cms.api.games(query);
    for (const g of games) found.set(g.id, g);
    return games.map((g) => ({ value: g.id, label: g.currentPatch ? `${g.title} (ahora ${g.currentPatch})` : g.title }));
  }

  function open() {
    name = "";
    gameId = null;
    patch = "";
    setPatch = true;
    formError = "";
    creating = true;
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    const title = name.trim() || suggestedName;
    if (!title) {
      formError = "Ponle un nombre, o elige el juego y el parche.";
      return;
    }
    if (patch.trim() && !validPatch(patch)) {
      formError = "El parche va de 1 a 40 caracteres, como «2.4» o «Temporada 3».";
      return;
    }
    busy = true;
    formError = "";
    try {
      const release = await cms.api.createRelease({
        name: title,
        site: site.id,
        game: game?.slug ?? null,
        patch: patch.trim() || null,
      });
      if (game && patch.trim() && setPatch) {
        await cms.api.addReleaseItem(release.id, { kind: "games:patch", ref: game.id, action: "set-patch", payload: { version: patch.trim() } });
      }
      creating = false;
      await goto(cms.href(`/${site.id}/lanzamientos/${release.id}`));
    } catch (err) {
      formError = err instanceof Error ? err.message : "No se pudo crear el lanzamiento.";
    } finally {
      busy = false;
    }
  }

  function when(r: Release): string {
    if (r.status === "scheduled" && r.scheduledAt) return `Sale el ${dateTime(r.scheduledAt)}`;
    if (r.status === "published" && r.publishedAt) return `Salió ${ago(r.publishedAt)}`;
    if (r.status === "reverted" && r.revertedAt) return `Deshecho ${ago(r.revertedAt)}`;
    if (r.status === "failed") return "No salió: ábrelo para ver por qué";
    return `Cambiado ${ago(r.updatedAt)}`;
  }
</script>

<svelte:head><title>Día de parche · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title="Día de parche" description="Lo que sale con un parche (guías, notas, el parche del juego) se publica a la vez. Si algo falla, no sale nada.">
    {#snippet actions()}
      <Button onclick={open}>Nuevo lanzamiento</Button>
    {/snippet}
  </PageHeader>

  {#if error}
    <EmptyState variant="error" title="No se pudieron leer los lanzamientos" description={error} onRetry={load} retryLabel="Reintentar" />
  {:else if list === null}
    <Skeleton lines={5} />
  {:else if groups.length === 0}
    <EmptyState
      title="Aún no hay lanzamientos"
      description="Crea uno para el próximo parche y añade las guías que tienen que salir con él."
      icon="bolt"
      actionLabel="Nuevo lanzamiento"
      onAction={open}
    />
  {:else}
    {#each groups as g (g.id)}
      <section class="group" aria-labelledby={`grupo-${g.id}`}>
        <h2 id={`grupo-${g.id}`} class="group-title">{g.label}</h2>
        <ul class="c-list c-panel">
          {#each g.releases as r (r.id)}
            <li class="row">
              <div class="c-stack tight">
                <a class="c-link name" href={cms.href(`/${site.id}/lanzamientos/${r.id}`)}>{r.name}</a>
                <span class="c-row small c-muted">
                  <Badge size="sm" variant={RELEASE_STATUS[r.status].variant}>{RELEASE_STATUS[r.status].label}</Badge>
                  {#if patchLine(r, gameName(r.game))}<span>{patchLine(r, gameName(r.game))}</span>{/if}
                  <span>{when(r)}</span>
                </span>
              </div>
              <Button size="sm" variant="secondary" href={cms.href(`/${site.id}/lanzamientos/${r.id}`)}>Abrir</Button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</div>

<Dialog bind:open={creating} title="Nuevo lanzamiento" description="Después añades lo que sale con él: guías, notas del parche, tier lists." size="md">
  <form id="nuevo-lanzamiento" class="c-stack" onsubmit={create}>
    {#if formError}<Alert variant="error">{formError}</Alert>{/if}
    <Field label="Juego" hint="Opcional: un lanzamiento puede no ser de un parche.">
      <Combobox bind:value={gameId} loadOptions={(q) => findGames(q)} minChars={1} placeholder="Busca el juego" emptyText="Ningún juego con ese nombre" loadingText="Buscando…" />
    </Field>
    <Field label="Parche">
      <Input bind:value={patch} placeholder={game?.currentPatch ? `Ahora va por el ${game.currentPatch}` : "2.4"} />
    </Field>
    {#if game && patch.trim()}
      <Checkbox bind:checked={setPatch} label={`Al publicar, ${game.title} pasa al parche ${patch.trim()}`} />
    {/if}
    <Field label="Nombre" hint={suggestedName ? `Si lo dejas vacío: «${suggestedName}»` : undefined}>
      <Input bind:value={name} placeholder={suggestedName || "Parche 2.4"} />
    </Field>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (creating = false)}>Cancelar</Button>
    <Button type="submit" form="nuevo-lanzamiento" loading={busy}>Crear lanzamiento</Button>
  {/snippet}
</Dialog>

<style>
  .group + .group {
    margin-top: 1.75rem;
  }
  .group-title {
    font-size: 0.875rem;
    font-weight: 600;
    margin: 0 0 0.5rem;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
  }
  .tight {
    gap: 0.25rem;
  }
  .name {
    font-weight: 500;
  }
  .small {
    font-size: 0.8125rem;
    flex-wrap: wrap;
  }
</style>
