<!--
  Where you start: the sites this newsroom writes for. With only one, it opens straight away.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Button } from "tallao";

  import { useCms } from "#lib/cms/app.svelte.ts";
  import Logo from "#lib/cms/Logo.svelte";

  const cms = useCms();

  $effect(() => {
    if (cms.sites.length === 1) goto(cms.href(`/${cms.sites[0].id}`), { replace: true });
  });
</script>

<svelte:head><title>Elige web · KTG Web CMS</title></svelte:head>

<main class="pick">
  <header class="head">
    <Logo size={34} />
    <Button variant="ghost" size="sm" onclick={() => cms.signOut()}>Salir</Button>
  </header>
  <h1>¿Para qué web escribes hoy?</h1>
  <p class="c-dim">Hola, {cms.session?.user.name}. Cada web tiene sus artículos, su calendario y sus tarjetas.</p>
  <ul class="sites">
    {#each cms.sites as site (site.id)}
      <li>
        <a class="site" href={cms.href(`/${site.id}`)}>
          <span class="name c-display">{site.name}</span>
          <span class="meta c-muted">
            {site.hub ? "Web principal" : `Colección ${site.collection ?? "—"}`} · {site.locales.join(", ")}
          </span>
          {#if site.url}<span class="url c-mono c-muted">{site.url.replace(/^https?:\/\//, "")}</span>{/if}
        </a>
      </li>
    {/each}
  </ul>
</main>

<style>
  .pick {
    width: min(56rem, 100% - 2rem);
    margin: 0 auto;
    padding: 2.5rem 0 4rem;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 3rem;
  }
  h1 {
    font-size: clamp(1.75rem, 4vw, 2.5rem);
    margin: 0 0 0.5rem;
  }
  .sites {
    list-style: none;
    padding: 0;
    margin: 2rem 0 0;
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  }
  .site {
    display: grid;
    gap: 0.25rem;
    padding: 1.25rem;
    min-height: 7rem;
    align-content: end;
    border-radius: var(--ta-radius-lg);
    border: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-surface));
    color: inherit;
    text-decoration: none;
    transition: border-color var(--ta-duration-fast) var(--ta-ease-out);
  }
  .site:hover {
    border-color: rgb(var(--ta-accent) / 0.6);
  }
  .site:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .name {
    font-size: 1.25rem;
    font-weight: 600;
  }
  .meta,
  .url {
    font-size: 0.8125rem;
  }
</style>
