<!--
  A game's glossary (kon-games 2.6.0): one row per term, with «No traducir» or its official name in
  each of the site's languages (and any other language it already has), and a note for the team.
  kon-blog gives the AI the terms an article uses when it translates or helps write it.

  The rules are in glossary.ts. Ctrl+S saves. kon-games has no version check on a game, so saving
  reads it first: if someone changed the glossary meanwhile, the page asks before writing over it.
-->
<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { Alert, Badge, Button, Checkbox, Dialog, EmptyState, Input, PageHeader, Skeleton, toast } from "tallao";
  import { tick } from "svelte";

  import type { Game, GlossaryEntry } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { language } from "#lib/cms/format.ts";
  import {
    entriesOf,
    filterRows,
    GLOSSARY_MAX,
    localesOf,
    newRow,
    problemsOf,
    rowsOf,
    sameGlossary,
    saveGlossary,
    type GlossaryRow,
  } from "#lib/cms/glossary.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let game = $state<Game | null>(null);
  let loadError = $state("");
  /** The glossary as it was loaded or last saved: what «sin guardar» compares with. */
  let base = $state<GlossaryEntry[] | null>(null);
  let rows = $state<GlossaryRow[]>([]);
  let search = $state("");
  let saving = $state(false);
  let saveError = $state("");
  let tried = $state(false);
  /** Someone saved the glossary after it was loaded: what they saved, and the question. */
  let conflictOpen = $state(false);
  let theirs: GlossaryEntry[] | null = null;

  async function load() {
    loadError = "";
    game = null;
    try {
      const g = await cms.api.game(params.id);
      game = g;
      base = g.glossary ?? null;
      rows = rowsOf(base);
      tried = false;
      saveError = "";
    } catch (e) {
      loadError = e instanceof Error ? e.message : "No se pudo leer el juego.";
    }
  }

  $effect(() => {
    void params.id;
    load();
  });

  const locales = $derived(localesOf(site.locales, rows));
  const shown = $derived(filterRows(rows, search));
  const problems = $derived(problemsOf(rows));
  const dirty = $derived(game !== null && !sameGlossary(entriesOf(rows), base));
  const count = $derived(entriesOf(rows)?.length ?? 0);

  async function add() {
    const row = newRow(search.trim());
    rows = [...rows, row];
    search = "";
    await tick();
    document.getElementById(`term-${row.key}`)?.focus();
  }

  function remove(row: GlossaryRow) {
    const at = rows.indexOf(row);
    rows = rows.filter((r) => r !== row);
    const next = rows[Math.min(at, rows.length - 1)];
    if (next) tick().then(() => document.getElementById(`term-${next.key}`)?.focus());
  }

  async function save(force = false) {
    if (!game || saving) return;
    tried = true;
    if (problems.rows.size || problems.list) {
      saveError = problems.list ?? "Hay términos por completar: están marcados en la lista.";
      return;
    }
    saving = true;
    saveError = "";
    try {
      const out = await saveGlossary(cms.api, game.id, base, rows, force);
      if (out.kind === "conflict") {
        theirs = out.theirs;
        conflictOpen = true;
        return;
      }
      game = out.game;
      base = out.game.glossary ?? null;
      tried = false;
      toast.success(base ? "Glosario guardado" : "Glosario vacío guardado");
    } catch (e) {
      saveError = e instanceof Error ? e.message : "No se pudo guardar el glosario.";
    } finally {
      saving = false;
    }
  }

  function takeTheirs() {
    base = theirs;
    rows = rowsOf(base);
    conflictOpen = false;
    tried = false;
    toast.info("Tienes delante el glosario que guardaron.");
  }

  function keys(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  }

  beforeNavigate((nav) => {
    if (dirty && !saving && !confirm("El glosario tiene cambios sin guardar. ¿Salir igualmente?")) nav.cancel();
  });
</script>

<svelte:window onkeydown={keys} />
<svelte:head><title>Glosario{game ? ` de ${game.title}` : ""} · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <a class="c-link back small" href={cms.href(`/${site.id}/juegos`)}>← Juegos</a>

  {#if loadError}
    <EmptyState variant="error" title="No se pudo abrir el juego" description={loadError} onRetry={load} retryLabel="Reintentar" />
  {:else if !game}
    <Skeleton lines={6} />
  {:else}
    <PageHeader
      title={`Glosario de ${game.title}`}
      description="Los nombres que la IA no traduce y el nombre oficial del resto en cada idioma. Se usa al traducir un artículo del juego y al pedir ayuda para escribirlo."
    >
      {#snippet actions()}
        {#if dirty}<Badge variant="warning">Sin guardar</Badge>{/if}
        <Button onclick={() => save()} loading={saving} disabled={!dirty}>Guardar</Button>
      {/snippet}
    </PageHeader>

    {#if saveError}<Alert variant="error">{saveError}</Alert>{/if}

    <div class="tools">
      <Input bind:value={search} type="search" placeholder="Busca un término o un nombre" aria-label="Buscar en el glosario" />
      <Button variant="secondary" onclick={add} disabled={rows.length >= GLOSSARY_MAX}>
        {search.trim() && shown.length === 0 ? `Añadir «${search.trim()}»` : "Añadir término"}
      </Button>
      <span class="small c-muted">{count} de {GLOSSARY_MAX} términos</span>
    </div>

    {#if rows.length === 0}
      <EmptyState
        title="Este juego aún no tiene glosario"
        description="Añade los nombres propios del juego (personajes, objetos, mecánicas) para que la IA no los traduzca a su manera."
        icon="text"
        actionLabel="Añadir el primero"
        onAction={add}
      />
    {:else if shown.length === 0}
      <p class="c-muted">Ningún término con «{search.trim()}».</p>
    {:else}
      <div class="sheet c-panel">
        <table>
          <caption class="c-sr">Términos del glosario de {game.title}</caption>
          <thead>
            <tr>
              <th scope="col">Término</th>
              <th scope="col">No traducir</th>
              {#each locales as l (l)}<th scope="col">{language(l)}</th>{/each}
              <th scope="col">Nota para el equipo</th>
              <th scope="col"><span class="c-sr">Quitar</span></th>
            </tr>
          </thead>
          <tbody>
            {#each shown as row (row.key)}
              {@const problem = tried || row.term.trim() ? problems.rows.get(row.key) : undefined}
              <tr class:bad={!!problem}>
                <td>
                  <Input
                    id={`term-${row.key}`}
                    bind:value={row.term}
                    placeholder="Echo"
                    aria-label="Término"
                    aria-invalid={problem ? "true" : undefined}
                    aria-describedby={problem ? `problem-${row.key}` : undefined}
                  />
                  {#if problem}<span id={`problem-${row.key}`} class="problem">{problem}</span>{/if}
                </td>
                <td class="keep">
                  <Checkbox bind:checked={row.keep} ariaLabel={`No traducir ${row.term.trim() || "este término"}`} />
                </td>
                {#each locales as l (l)}
                  <td>
                    <Input
                      value={row.translations[l] ?? ""}
                      oninput={(e: Event) => (row.translations[l] = (e.currentTarget as HTMLInputElement).value)}
                      disabled={row.keep}
                      placeholder={row.keep ? "Igual" : ""}
                      aria-label={`${row.term.trim() || "Término"} en ${language(l)}`}
                    />
                  </td>
                {/each}
                <td><Input bind:value={row.note} aria-label={`Nota sobre ${row.term.trim() || "este término"}`} /></td>
                <td>
                  <Button size="sm" variant="ghost" onclick={() => remove(row)} aria-label={`Quitar ${row.term.trim() || "este término"}`}>Quitar</Button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="small c-muted hint">El término es el nombre como sale en el juego. Si marcas «No traducir», la IA lo deja tal cual en todos los idiomas; si no, usa el nombre que escribas en cada uno. Ctrl+S guarda.</p>
    {/if}
  {/if}
</div>

<Dialog
  bind:open={conflictOpen}
  title="Alguien cambió este glosario mientras lo editabas"
  description="No se ha guardado nada para no borrar su trabajo. Carga su glosario (pierdes tus cambios de ahora) o guarda el tuyo encima del suyo."
  size="sm"
>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (conflictOpen = false)}>Seguir editando</Button>
    <Button variant="secondary" onclick={takeTheirs}>Cargar el suyo</Button>
    <Button
      variant="danger"
      onclick={() => {
        conflictOpen = false;
        save(true);
      }}>Guardar el mío encima</Button
    >
  {/snippet}
</Dialog>

<style>
  .back {
    display: inline-block;
    margin-bottom: 0.75rem;
  }
  .small {
    font-size: 0.8125rem;
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin: 1rem 0;
  }
  .tools :global(.ta-input) {
    max-width: 22rem;
  }
  .sheet {
    overflow-x: auto;
    padding: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  th {
    text-align: left;
    font-weight: 600;
    font-size: 0.8125rem;
    padding: 0.625rem 0.5rem;
    white-space: nowrap;
    border-bottom: 1px solid rgb(var(--ta-border));
  }
  td {
    padding: 0.375rem 0.5rem;
    vertical-align: top;
    min-width: 9rem;
  }
  td.keep {
    min-width: 0;
    text-align: center;
    padding-top: 0.875rem;
  }
  td:last-child {
    min-width: 0;
  }
  tr + tr td {
    border-top: 1px solid rgb(var(--ta-border) / 0.6);
  }
  tr.bad td:first-child {
    box-shadow: inset 3px 0 0 rgb(var(--ta-danger));
  }
  .problem {
    display: block;
    margin-top: 0.25rem;
    font-size: 0.75rem;
    color: rgb(var(--ta-danger));
  }
  .hint {
    margin-top: 0.75rem;
    max-width: 70ch;
  }
</style>
