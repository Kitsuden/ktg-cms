<!--
  Medios (design 9.8): the core's library, shared by every site. Search and upload here; inside an
  article, pasting or dropping an image uploads it too. Opening an image edits its alt text and
  caption (PATCH /api/media/:id) and, when the core keeps one per image, its focal point: the
  spot every crop keeps in frame.
-->
<script lang="ts">
  import { Alert, Button, Dialog, EmptyState, Field, FileUpload, Input, PageHeader, SearchInput, Skeleton, Textarea, toast } from "tallao";

  import type { MediaItem } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let items = $state<MediaItem[] | null>(null);
  let search = $state("");
  let error = $state("");
  let note = $state("");

  async function load() {
    error = "";
    try {
      items = await cms.api.media(search.trim() || undefined);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo leer la biblioteca.";
      items = [];
    }
  }

  $effect(() => {
    load();
  });

  // The image open in the dialog, and what is being written for it.
  let open = $state<MediaItem | null>(null);
  let alt = $state("");
  let caption = $state("");
  let focal = $state<{ x: number; y: number } | null>(null);
  let saving = $state(false);
  // A core that keeps a focal point per image returns the key (null when unset).
  const focalSupported = $derived(!!open && "focalPoint" in open);

  function edit(m: MediaItem) {
    open = m;
    alt = m.altText ?? "";
    caption = m.caption ?? "";
    focal = m.focalPoint ?? null;
  }

  function pick(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    focal = { x: round((e.clientX - r.left) / r.width), y: round((e.clientY - r.top) / r.height) };
  }
  function nudge(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.02;
    const now = focal ?? { x: 0.5, y: 0.5 };
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    focal = { x: round(now.x + m[0]), y: round(now.y + m[1]) };
  }
  const round = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));

  async function saveOne() {
    if (!open) return;
    saving = true;
    try {
      const saved = await cms.api.updateMedia(open.id, { altText: alt.trim(), caption: caption.trim(), ...(focalSupported ? { focalPoint: focal } : {}) });
      items = (items ?? []).map((m) => (m.id === saved.id ? { ...m, ...saved } : m));
      open = null;
      toast.success("Imagen guardada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      saving = false;
    }
  }

  async function upload(files: File[]) {
    note = "";
    try {
      const added = await cms.api.upload(files);
      note = added.length === files.length ? (added.length === 1 ? "Imagen subida." : `${added.length} imágenes subidas.`) : "Algún archivo no se subió: solo valen imágenes de hasta 10 MB.";
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo subir.";
    }
  }
</script>

<svelte:head><title>Medios · {site.name} · KTG Web CMS</title></svelte:head>

<div class="c-page">
  <PageHeader title="Medios" description="La biblioteca de imágenes, la misma para todas tus webs." />
  <FileUpload accept="image/*" multiple paste="document" maxSize={10_000_000} chooseLabel="Subir imágenes" dropLabel="o suéltalas aquí" pasteLabel="También puedes pegarlas" onfiles={upload} />
  {#if note}<Alert variant="info">{note}</Alert>{/if}
  {#if error}<Alert variant="error">{error}</Alert>{/if}
  <SearchInput bind:value={search} placeholder="Buscar por nombre de archivo" ariaLabel="Buscar imágenes" oninput={() => load()} onclear={() => load()} />
  {#if items === null}
    <Skeleton height="16rem" />
  {:else if items.length === 0}
    <EmptyState title={search ? "No hay imágenes con ese nombre" : "No hay imágenes en la biblioteca"} description="Sube la primera para usarla en tus artículos." icon="image" />
  {:else}
    <ul class="grid">
      {#each items as m (m.id)}
        <li>
          <button type="button" class="tile" onclick={() => edit(m)} aria-label={`Editar ${m.filename}`}>
            <img src={m.url} alt="" loading="lazy" style:object-position={m.focalPoint ? `${m.focalPoint.x * 100}% ${m.focalPoint.y * 100}%` : null} />
            <span class="name" title={m.filename}>{m.filename}</span>
            {#if !m.altText}<span class="lacks">Sin texto alternativo</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<Dialog
  open={open !== null}
  onOpenChange={(v) => {
    if (!v) open = null;
  }}
  title={open?.filename ?? "Imagen"}
  size="2xl"
>
  {#if open}
    <div class="edit">
      <div class="c-stack">
        {#if focalSupported}
          <button type="button" class="focal" onclick={pick} onkeydown={nudge} aria-label="Punto focal: haz clic donde está lo importante, o muévelo con las flechas">
            <img src={open.url} alt="" />
            {#if focal}<span class="dot" style:left={`${focal.x * 100}%`} style:top={`${focal.y * 100}%`} aria-hidden="true"></span>{/if}
          </button>
          <p class="small c-muted">
            {focal ? `Punto focal en ${Math.round(focal.x * 100)} % y ${Math.round(focal.y * 100)} %.` : "Sin punto focal: los recortes se centran."}
            Los recortes de la web lo mantienen a la vista.
          </p>
          {#if focal}<Button size="sm" variant="ghost" onclick={() => (focal = null)}>Quitar el punto focal</Button>{/if}
          <div class="crops" aria-hidden="true">
            {#each ["1 / 1", "16 / 9", "3 / 4"] as ratio (ratio)}
              <img src={open.url} alt="" style:aspect-ratio={ratio} style:object-position={focal ? `${focal.x * 100}% ${focal.y * 100}%` : "50% 50%"} />
            {/each}
          </div>
        {:else}
          <img class="still" src={open.url} alt="" />
          <p class="small c-muted">El punto focal por imagen necesita una versión del núcleo que lo guarde.</p>
        {/if}
      </div>
      <div class="c-stack">
        <Field label="Texto alternativo" hint="Lo que leen quienes no ven la imagen. Describe lo que importa de ella, no «imagen de».">
          <Textarea bind:value={alt} rows={3} />
        </Field>
        <Field label="Pie" hint="Sale debajo de la imagen. Pon aquí la fuente o la licencia si hace falta.">
          <Input bind:value={caption} />
        </Field>
      </div>
    </div>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = null)}>Cancelar</Button>
    <Button loading={saving} onclick={saveOne}>Guardar</Button>
  {/snippet}
</Dialog>

<style>
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  }
  .tile {
    width: 100%;
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
    display: grid;
    gap: 0.375rem;
    padding: 0.5rem;
    border-radius: var(--ta-radius-lg);
    border: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-surface));
  }
  .tile:hover {
    border-color: rgb(var(--ta-accent) / 0.6);
  }
  .tile:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .edit {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 1.25rem;
  }
  .focal {
    position: relative;
    padding: 0;
    border: 0;
    background: none;
    cursor: crosshair;
    border-radius: var(--ta-radius);
    overflow: hidden;
    line-height: 0;
  }
  .focal:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
  }
  .focal img,
  .still {
    width: 100%;
    max-height: 22rem;
    object-fit: contain;
    background: rgb(var(--ta-subtle));
    border-radius: var(--ta-radius);
  }
  .dot {
    position: absolute;
    width: 1.25rem;
    height: 1.25rem;
    margin: -0.625rem 0 0 -0.625rem;
    border-radius: 50%;
    border: 2px solid #fff;
    box-shadow: 0 0 0 2px rgb(0 0 0 / 0.6);
    pointer-events: none;
  }
  .crops {
    display: grid;
    grid-template-columns: 1fr 1.6fr 0.85fr;
    gap: 0.5rem;
    align-items: end;
  }
  .crops img {
    width: 100%;
    height: auto;
    object-fit: cover;
    border-radius: var(--ta-radius-sm);
  }
  @media (max-width: 700px) {
    .edit {
      grid-template-columns: 1fr;
    }
  }
  .tile img {
    width: 100%;
    aspect-ratio: 16 / 10;
    object-fit: cover;
    border-radius: var(--ta-radius);
  }
  .name {
    font-size: 0.8125rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lacks {
    font-size: 0.75rem;
    color: rgb(var(--ta-warning));
  }
  .small {
    font-size: 0.8125rem;
  }
</style>
