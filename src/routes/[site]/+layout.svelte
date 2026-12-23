<!--
  Every page of a site sits in the frame: the site switcher and the newsroom's sections. The
  editor fills the main area edge to edge (its own top bar and side panel).
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { AppShell, Button, DropdownMenu, EmptyState, MenuItem, MenuLabel, Sidebar, ThemeToggle } from "tallao";

  import { useCms } from "#lib/cms/app.svelte.ts";
  import Logo from "#lib/cms/Logo.svelte";

  import type { LayoutProps } from "./$types";

  let { params, children }: LayoutProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site));

  const editing = $derived(page.route.id === "/[site]/articulos/[id]");
  const current = $derived(
    page.route.id === "/[site]"
      ? "home"
      : page.route.id?.startsWith("/[site]/articulos")
        ? "posts"
        : page.route.id === "/[site]/calendario"
          ? "calendar"
          : page.route.id === "/[site]/revisar"
            ? "review"
            : page.route.id === "/[site]/medios"
              ? "media"
              : page.route.id?.startsWith("/[site]/lanzamientos")
                ? "releases"
                : page.route.id?.startsWith("/[site]/juegos")
                  ? "games"
                  : "",
  );

  const groups = $derived(
    site
      ? [
          {
            items: [
              { id: "home", label: "Inicio", href: cms.href(`/${site.id}`), icon: "home" as const },
              { id: "posts", label: "Artículos", href: cms.href(`/${site.id}/articulos`), icon: "file" as const },
              { id: "calendar", label: "Calendario", href: cms.href(`/${site.id}/calendario`), icon: "calendar" as const },
              { id: "releases", label: "Día de parche", href: cms.href(`/${site.id}/lanzamientos`), icon: "bolt" as const },
              { id: "review", label: "Por revisar", href: cms.href(`/${site.id}/revisar`), icon: "eye" as const },
              { id: "media", label: "Medios", href: cms.href(`/${site.id}/medios`), icon: "image" as const },
              { id: "games", label: "Juegos", href: cms.href(`/${site.id}/juegos`), icon: "text" as const },
            ],
          },
        ]
      : [],
  );
</script>

{#if !site}
  <main class="missing">
    <EmptyState
      variant="error"
      title="Esta web no está en la redacción"
      description="La dirección apunta a una web que no está en KTG_SITES."
      actionLabel="Elegir otra web"
      actionHref={cms.href("/")}
    />
  </main>
{:else}
  <AppShell flush={editing} navLabel="Secciones" menuLabel="Abrir menú" skipLabel="Saltar al contenido">
    {#snippet sidebar({ mobile })}
      <Sidebar {groups} {current} collapsible={!mobile} persistKey={mobile ? undefined : "ktg-cms-nav"} ariaLabel="Secciones">
        {#snippet header()}
          <div class="side-head">
            <a class="c-link" href={cms.href("/")} aria-label="KTG Web CMS: elegir web"><Logo size={26} /></a>
            {#if cms.sites.length > 1}
              <DropdownMenu label="Cambiar de web">
                {#snippet trigger(props)}
                  <button class="switch" {...props}>
                    <span class="switch-label c-muted">Escribes para</span>
                    <span class="switch-name">{site.name}</span>
                  </button>
                {/snippet}
                <MenuLabel>Tus webs</MenuLabel>
                {#each cms.sites as s (s.id)}
                  <MenuItem checkType="radio" checked={s.id === site.id} onSelect={() => goto(cms.href(`/${s.id}`))}>{s.name}</MenuItem>
                {/each}
              </DropdownMenu>
            {:else}
              <span class="switch"><span class="switch-label c-muted">Escribes para</span><span class="switch-name">{site.name}</span></span>
            {/if}
          </div>
        {/snippet}
        {#snippet footer(collapsed)}
          {#if !collapsed}
            <div class="side-foot">
              <span class="who">{cms.session?.user.name}</span>
              <div class="c-row">
                <ThemeToggle storageKey="ktg-cms-theme" size="icon" variant="ghost" lightLabel="Tema claro" darkLabel="Tema oscuro" />
                <Button variant="ghost" size="sm" onclick={() => cms.signOut()}>Salir</Button>
              </div>
            </div>
          {/if}
        {/snippet}
      </Sidebar>
    {/snippet}
    {#if !cms.api.live && !editing}
      <p class="demo-note c-muted">Modo demostración: no hay ningún Kitsuden conectado y lo que escribas se guarda solo en este navegador.</p>
    {/if}
    {@render children()}
  </AppShell>
{/if}

<style>
  .missing {
    min-height: 100dvh;
    display: grid;
    place-items: center;
  }
  .side-head {
    display: grid;
    gap: 0.875rem;
    padding: 0.25rem 0.25rem 0.5rem;
  }
  .switch {
    display: grid;
    gap: 0.125rem;
    text-align: start;
    width: 100%;
    padding: 0.5rem 0.625rem;
    border-radius: var(--ta-radius);
    border: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-elevated));
    color: inherit;
    font: inherit;
    cursor: pointer;
    min-height: 2.75rem;
  }
  button.switch:hover {
    border-color: rgb(var(--ta-accent) / 0.5);
  }
  button.switch:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .switch-label {
    font-size: 0.75rem;
  }
  .switch-name {
    font-weight: 600;
  }
  .side-foot {
    display: grid;
    gap: 0.25rem;
    padding: 0.25rem;
  }
  .who {
    font-size: 0.8125rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .demo-note {
    margin: 0 0 1rem;
    font-size: 0.8125rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--ta-radius);
    border: 1px dashed rgb(var(--ta-border));
  }
</style>
