<!--
  The preview at three sizes (design 6.4). When the site has a preview page (KTG_SITES
  `previewUrl`, design 7.3 point 24) it loads it in a frame with a fresh preview link, so the
  article is drawn with the site's own templates. Until the site has that page, the article is
  drawn here from the editor's own HTML, without the site's look: the screen says so.
-->
<script lang="ts">
  import { Alert, Button, CopyButton, Dialog, Spinner, Tabs } from "tallao";
  import type { EditorDoc } from "tallao/editor";

  import type { SiteLink } from "./site-link.ts";
  import SiteFrame from "./SiteFrame.svelte";
  import { approximationHTML, originOf } from "./site-frame.ts";
  import type { Site } from "./sites.ts";

  let {
    open = $bindable(false),
    site,
    title,
    doc,
    /** Asks Kitsuden for a preview link (never saving a published post); null when it could not. */
    link,
  }: { open?: boolean; site: Site; title: string; doc: EditorDoc; link: () => Promise<SiteLink | null> } = $props();

  type Size = "desktop" | "tablet" | "mobile";
  let size = $state<Size>("desktop");
  const WIDTH: Record<Size, number> = { desktop: 1280, tablet: 820, mobile: 390 };

  let current = $state<SiteLink | null>(null);
  let loading = $state(false);
  let failed = $state(false);

  $effect(() => {
    if (!open || !site.previewUrl) return;
    loading = true;
    failed = false;
    link()
      .then((l) => {
        current = l;
        failed = !l;
      })
      .catch(() => (failed = true))
      .finally(() => (loading = false));
  });

  const srcdoc = $derived(open && !site.previewUrl ? approximationHTML(title, doc) : "");
</script>

<Dialog bind:open title="Vista previa" size="2xl">
  <div class="c-stack">
    <div class="c-row bar">
      <Tabs
        variant="pills"
        panels={false}
        bind:value={size}
        ariaLabel="Tamaño de la vista previa"
        items={[
          { id: "desktop", label: "Escritorio" },
          { id: "tablet", label: "Tableta" },
          { id: "mobile", label: "Móvil" },
        ]}
      />
      {#if current?.url}
        <CopyButton text={current.url} label="Copiar enlace de vista previa" />
      {/if}
    </div>
    {#if !site.previewUrl}
      <Alert variant="info">
        {site.name} todavía no tiene página de vista previa, así que esto es una aproximación sin el diseño del sitio. Las tarjetas salen como un recuadro con su resumen.
      </Alert>
    {/if}
    {#if current?.note}
      <Alert variant="warning">{current.note}</Alert>
    {/if}
    {#if failed}
      <Alert variant="error">No se pudo pedir el enlace de vista previa. Guarda el artículo y vuelve a intentarlo.</Alert>
    {/if}
    <div class="stage">
      {#if site.previewUrl}
        {#if loading}
          <div class="wait"><Spinner label="Preparando la vista previa" /></div>
        {:else if current?.url}
          <SiteFrame title="Vista previa en {site.name}" url={current.url} siteOrigin={originOf(site.previewUrl)} width={WIDTH[size]} />
        {/if}
      {:else}
        <SiteFrame title="Vista previa aproximada" {srcdoc} width={WIDTH[size]} />
      {/if}
    </div>
  </div>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>Cerrar</Button>
  {/snippet}
</Dialog>

<style>
  .bar {
    justify-content: space-between;
  }
  .stage {
    background: rgb(var(--ta-subtle));
    border-radius: var(--ta-radius-lg);
    padding: 1rem;
    height: min(70vh, 52rem);
  }
  .wait {
    display: grid;
    place-items: center;
    height: 100%;
  }
</style>
