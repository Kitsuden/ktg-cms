<!--
  Juegos: kon-games' games and how many terms each glossary has. A game's glossary says which
  names the AI never translates and the official name of the rest in each language; kon-blog
  hands it to the AI when it translates an article or helps write it.
-->
<script lang="ts">
  import { Button, EmptyState, Input, PageHeader, Skeleton } from "tallao";

  import type { Game } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let search = $state("");
  let list = $state<Game[] | null>(null);
  let error = $state("");
  let asked = 0;

  async function load(query: string) {
    const mine = ++asked;
    error = "";
    try {
      const games = await cms.api.games(query.trim());
      if (mine === asked) list = games;
    } catch (e) {
      if (mine !== asked) return;
      error = e instanceof Error ? e.message : "No se pudieron leer los juegos.";
      list = [];
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const q = search;
    clearTimeout(timer);
    timer = setTimeout(() => load(q), q ? 250 : 0);
    return () => clearTimeout(timer);
  });

  const terms = (g: Game) => {
    const n = g.glossary?.length ?? 0;
    return n === 0 ? "Sin glosario" : n === 1 ? "1 término" : `${n} términos`;
  };
</script>

<svelte:head><title>Juegos · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader
    title="Juegos"
    description="El glosario de cada juego dice qué nombres no se traducen y cuál es el nombre oficial del resto en cada idioma. La IA lo usa al traducir y al ayudarte a escribir."
  />

  <div class="search">
    <Input bind:value={search} type="search" placeholder="Busca un juego" aria-label="Buscar un juego" />
  </div>

  {#if error}
    <EmptyState variant="error" title="No se pudieron leer los juegos" description={error} onRetry={() => load(search)} retryLabel="Reintentar" />
  {:else if list === null}
    <Skeleton lines={5} />
  {:else if list.length === 0}
    <EmptyState
      title={search.trim() ? "Ningún juego con ese nombre" : "Aún no hay juegos"}
      description={search.trim() ? "Prueba con otra parte del nombre." : "Los juegos se crean en Kitsuden (kon-games); después aparecen aquí."}
      icon="search"
    />
  {:else}
    <ul class="c-list c-panel">
      {#each list as g (g.id)}
        <li class="row">
          <div class="c-stack tight">
            <a class="c-link name" href={cms.href(`/${site.id}/juegos/${g.id}`)}>{g.title}</a>
            <span class="small c-muted">{terms(g)}{g.currentPatch ? ` · parche ${g.currentPatch}` : ""}</span>
          </div>
          <Button size="sm" variant="secondary" href={cms.href(`/${site.id}/juegos/${g.id}`)}>
            {g.glossary?.length ? "Editar glosario" : "Crear glosario"}
          </Button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .search {
    max-width: 24rem;
    margin-bottom: 1rem;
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
  }
</style>
