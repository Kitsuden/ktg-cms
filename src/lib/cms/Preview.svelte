<!--
  The preview at three sizes (design 6.4). When the site has a preview page (KTG_SITES
  `previewUrl`, design 7.3 point 24) it loads it in a frame with a fresh preview token, so the
  article is drawn with the site's own templates. Until the site has that page, the article is
  drawn here from the editor's own HTML, without the site's look: the screen says so.
-->
<script lang="ts">
  import { Alert, Button, CopyButton, Dialog, Spinner, Tabs } from "tallao";
  import { escapeHTML, type EditorDoc } from "tallao/editor";

  import { htmlOf } from "./blocks.ts";
  import { CARD_BY_KIND, HINT_KIND } from "./cards.ts";
  import type { Site } from "./sites.ts";

  let {
    open = $bindable(false),
    site,
    title,
    doc,
    /** Saves if needed and asks Kitsuden for a preview token; null when it could not. */
    token,
  }: { open?: boolean; site: Site; title: string; doc: EditorDoc; token: () => Promise<string | null> } = $props();

  type Size = "desktop" | "tablet" | "mobile";
  let size = $state<Size>("desktop");
  const WIDTH: Record<Size, number> = { desktop: 1280, tablet: 820, mobile: 390 };

  let url = $state<string | null>(null);
  let loading = $state(false);
  let failed = $state(false);

  $effect(() => {
    if (!open || !site.previewUrl) return;
    loading = true;
    failed = false;
    token()
      .then((t) => {
        url = t ? site.previewUrl!.replace("{token}", encodeURIComponent(t)) : null;
        failed = !t;
      })
      .catch(() => (failed = true))
      .finally(() => (loading = false));
  });

  /** The card as the reader would roughly see it when the site cannot draw it here. */
  function cardHTML(kind: string, data: Record<string, unknown>): string {
    if (kind === HINT_KIND) return "";
    const def = CARD_BY_KIND.get(kind);
    if (kind === "image-gallery" && Array.isArray(data.images)) {
      return data.images
        .map((i: Record<string, unknown>) => `<figure><img src="${escapeHTML(String(i.url ?? ""))}" alt="${escapeHTML(String(i.alt ?? ""))}">${i.caption ? `<figcaption>${escapeHTML(String(i.caption))}</figcaption>` : ""}</figure>`)
        .join("");
    }
    if (kind === "callout") return `<aside class="callout"><strong>${escapeHTML(String(data.title ?? ""))}</strong><p>${escapeHTML(String(data.content ?? ""))}</p></aside>`;
    if (kind === "divider") return data.style === "space" ? `<div style="height:2rem"></div>` : "<hr>";
    const label = def?.label ?? kind;
    const summary = def ? def.summary(data) : "";
    return `<div class="card"><span>${escapeHTML(label)}</span><b>${escapeHTML(summary)}</b></div>`;
  }

  const srcdoc = $derived.by(() => {
    if (!open || site.previewUrl) return "";
    const body = (doc.content ?? [])
      .map((node) => {
        if (node.type === "card" && node.attrs?.kind !== "tallao:html") {
          return cardHTML(String(node.attrs?.kind ?? ""), (node.attrs?.data ?? {}) as Record<string, unknown>);
        }
        return htmlOf([node]);
      })
      .join("\n");
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{margin:0;font:17px/1.7 system-ui,sans-serif;color:#1a1c2c;background:#fff}
      main{max-width:44rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
      h1{font-size:2.2rem;line-height:1.15;margin:0 0 1.5rem}
      h2{font-size:1.5rem;margin:2rem 0 .75rem} h3{font-size:1.2rem;margin:1.5rem 0 .5rem}
      img{max-width:100%;height:auto;border-radius:8px} figure{margin:1.5rem 0} figcaption{font-size:.85rem;color:#666}
      blockquote{border-left:3px solid #6189e8;margin:1.25rem 0;padding:.25rem 1rem;color:#444}
      pre{background:#f3f3f8;padding:1rem;border-radius:8px;overflow:auto} code{font-size:.9em}
      table{border-collapse:collapse;width:100%} td,th{border:1px solid #ddd;padding:.4rem .6rem}
      .card{display:grid;gap:.25rem;margin:1.5rem 0;padding:1rem 1.25rem;border:1px dashed #9aa0c0;border-radius:12px;background:#f7f7fc}
      .card span{font-size:.8rem;color:#666} .callout{margin:1.5rem 0;padding:1rem 1.25rem;border-radius:12px;background:#eef6ff}
      .callout p{margin:.25rem 0 0} a{color:#2b5bd7}
    </style></head><body><main><h1>${escapeHTML(title)}</h1>${body}</main></body></html>`;
  });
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
      {#if url}
        <CopyButton text={url} label="Copiar enlace de vista previa" />
      {/if}
    </div>
    {#if !site.previewUrl}
      <Alert variant="info">
        {site.name} todavía no tiene página de vista previa, así que esto es una aproximación sin el diseño del sitio. Las tarjetas salen como un recuadro con su resumen.
      </Alert>
    {/if}
    {#if failed}
      <Alert variant="error">No se pudo pedir el enlace de vista previa. Guarda el artículo y vuelve a intentarlo.</Alert>
    {/if}
    <div class="stage">
      {#if site.previewUrl}
        {#if loading}
          <div class="wait"><Spinner label="Preparando la vista previa" /></div>
        {:else if url}
          <iframe title="Vista previa en {site.name}" src={url} style:width="{WIDTH[size]}px" referrerpolicy="no-referrer"></iframe>
        {/if}
      {:else}
        <iframe title="Vista previa aproximada" sandbox="" {srcdoc} style:width="{WIDTH[size]}px"></iframe>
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
    display: grid;
    justify-items: center;
    overflow: auto;
    background: rgb(var(--ta-subtle));
    border-radius: var(--ta-radius-lg);
    padding: 1rem;
    height: min(70vh, 52rem);
  }
  iframe {
    max-width: 100%;
    height: 100%;
    border: 0;
    border-radius: var(--ta-radius);
    background: #fff;
    box-shadow: 0 12px 40px -20px rgb(0 0 0 / 0.5);
  }
  .wait {
    display: grid;
    place-items: center;
    height: 100%;
  }
</style>
