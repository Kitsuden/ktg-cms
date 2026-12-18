<!--
  The core's media library in a dialog: search, upload, pick one image (or several with
  `multiple`). Pasting or dropping an image in the editor uploads it through the same library.
-->
<script lang="ts">
  import { Alert, Button, Dialog, EmptyState, FileUpload, SearchInput, Skeleton } from "tallao";

  import type { MediaItem } from "#lib/api/types.ts";

  import { useCms } from "./app.svelte.ts";

  let {
    open = $bindable(false),
    multiple = false,
    onpick,
  }: { open?: boolean; multiple?: boolean; onpick: (items: MediaItem[]) => void } = $props();

  const cms = useCms();
  let items = $state<MediaItem[] | null>(null);
  let search = $state("");
  let chosen = $state<string[]>([]);
  let error = $state("");
  let uploading = $state(false);

  async function load() {
    error = "";
    try {
      items = await cms.api.media(search || undefined);
    } catch (e) {
      items = [];
      error = e instanceof Error ? e.message : "No se pudo leer la biblioteca.";
    }
  }

  $effect(() => {
    if (open) {
      chosen = [];
      load();
    }
  });

  async function upload(files: File[]) {
    if (!files.length) return;
    uploading = true;
    error = "";
    try {
      const added = await cms.api.upload(files);
      if (added.length < files.length) error = "Algún archivo no se subió: solo valen imágenes JPEG, PNG, GIF, WebP o AVIF de hasta 10 MB.";
      await load();
      chosen = multiple ? [...chosen, ...added.map((a) => a.id)] : added.slice(0, 1).map((a) => a.id);
    } catch (e) {
      error = e instanceof Error ? e.message : "No se pudo subir.";
    } finally {
      uploading = false;
    }
  }

  function toggle(id: string) {
    chosen = multiple ? (chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]) : [id];
  }

  function done() {
    const map = new Map((items ?? []).map((m) => [m.id, m]));
    onpick(chosen.map((id) => map.get(id)).filter((m): m is MediaItem => !!m));
    open = false;
  }
</script>

<Dialog bind:open title={multiple ? "Elige imágenes" : "Elige una imagen"} size="2xl">
  <div class="c-stack">
    {#if error}<Alert variant="warning">{error}</Alert>{/if}
    <div class="c-row">
      <SearchInput bind:value={search} placeholder="Buscar por nombre de archivo" ariaLabel="Buscar en la biblioteca" oninput={() => load()} class="grow" />
    </div>
    <FileUpload accept="image/*" multiple paste maxSize={10_000_000} disabled={uploading} chooseLabel={uploading ? "Subiendo…" : "Subir imágenes"} dropLabel="o suéltalas aquí" pasteLabel="También puedes pegarlas" onfiles={upload} />
    {#if items === null}
      <Skeleton lines={4} />
    {:else if items.length === 0}
      <EmptyState size="sm" title={search ? "No hay imágenes con ese nombre" : "La biblioteca está vacía"} description="Sube una imagen para usarla en el artículo." icon="image" />
    {:else}
      <ul class="grid" aria-label="Imágenes de la biblioteca">
        {#each items as m (m.id)}
          <li>
            <button type="button" class="tile" class:on={chosen.includes(m.id)} aria-pressed={chosen.includes(m.id)} onclick={() => toggle(m.id)}>
              <img src={m.url} alt="" loading="lazy" />
              <span class="name">{m.altText || m.filename}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>Cancelar</Button>
    <Button disabled={chosen.length === 0} onclick={done}>{multiple && chosen.length > 1 ? `Usar ${chosen.length} imágenes` : "Usar imagen"}</Button>
  {/snippet}
</Dialog>

<style>
  :global(.grow) {
    flex: 1;
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.625rem;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    max-height: 50vh;
    overflow: auto;
  }
  .tile {
    display: grid;
    gap: 0.375rem;
    width: 100%;
    padding: 0.375rem;
    border-radius: var(--ta-radius);
    border: 2px solid transparent;
    background: rgb(var(--ta-elevated));
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-align: start;
  }
  .tile.on {
    border-color: rgb(var(--ta-accent));
  }
  .tile:focus-visible {
    outline: 2px solid rgb(var(--ta-accent));
    outline-offset: 2px;
  }
  .tile img {
    width: 100%;
    aspect-ratio: 16 / 10;
    object-fit: cover;
    border-radius: calc(var(--ta-radius) - 2px);
  }
  .name {
    font-size: 0.75rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
