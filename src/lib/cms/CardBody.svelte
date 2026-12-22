<!--
  The body of one card in the editor (BlockEditor's `card` snippet): a one-line summary, what it
  still lacks, how the site will show it, and its form. Field keys are the site renderer's own
  (cards.ts). A card of a kind this app does not know is shown and kept as it is.
-->
<script lang="ts">
  import { Alert, Badge, Button, Checkbox, Field, Input, NumberInput, Select, Textarea } from "tallao";
  import type { CardSnippetProps } from "tallao/editor";

  import type { MediaItem, PickItem } from "#lib/api/types.ts";

  import { useCms } from "./app.svelte.ts";
  import { CARD_BY_KIND, HINT_KIND, missingFields, type CardField } from "./cards.ts";
  import MediaPicker from "./MediaPicker.svelte";
  import { cardToOpen } from "./reveal.svelte.ts";

  let {
    card,
    offered,
    warned,
  }: {
    card: CardSnippetProps;
    /** The kinds the site draws (KTG_SITES `cards`). */
    offered: Set<string>;
    /** Block ids the last save reported as a type the shared renderer does not draw. */
    warned: Set<string>;
  } = $props();

  const cms = useCms();
  const def = $derived(CARD_BY_KIND.get(card.kind));
  const data = $derived((card.data ?? {}) as Record<string, unknown>);
  const missing = $derived(missingFields(card.kind, card.data));
  // A new card opens with its form; a filled one shows its summary until «Editar».
  // svelte-ignore state_referenced_locally
  let editing = $state(missingFields(card.kind, card.data).length > 0);
  // «Editar en la web»: a click on this card in the site's preview opens its form.
  $effect(() => {
    if (cardToOpen.n && card.id && cardToOpen.id === card.id && card.editable) editing = true;
  });
  let picking = $state<CardField | null>(null);

  function set(key: string, value: unknown) {
    card.update({ ...data, [key]: value });
  }

  // The tier lists of the site's kon, read once per page (GET /api/tierlist/templates).
  let tierLists = $state<PickItem[] | null>(null);
  let tierError = $state(false);
  $effect(() => {
    if (editing && def?.fields.some((f) => f.kind === "tierlist") && tierLists === null) {
      cms.api
        .tierLists()
        .then((t) => (tierLists = t))
        .catch(() => {
          tierLists = [];
          tierError = true;
        });
    }
  });

  function picked(items: MediaItem[]) {
    const f = picking;
    if (!f) return;
    picking = null;
    if (f.kind === "image") set(f.key, items[0]?.url ?? "");
    else {
      const now = Array.isArray(data[f.key]) ? (data[f.key] as unknown[]) : [];
      set(f.key, [...now, ...items.map((m) => ({ url: m.url, alt: m.altText ?? "", caption: m.caption ?? "" }))]);
    }
  }

  function removeImage(key: string, i: number) {
    const list = Array.isArray(data[key]) ? [...(data[key] as unknown[])] : [];
    list.splice(i, 1);
    set(key, list);
  }

  function setImageAlt(key: string, i: number, alt: string) {
    const list = Array.isArray(data[key]) ? [...(data[key] as Record<string, unknown>[])] : [];
    list[i] = { ...list[i], alt };
    set(key, list);
  }

  const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
</script>

{#if card.kind === HINT_KIND}
  <div class="hint">
    <p><strong>Guía de la plantilla:</strong> {str(data.text)}</p>
    <p class="c-muted small">Esta nota no se publica. Quítala cuando ya no te haga falta.</p>
  </div>
{:else if !def}
  <div class="unknown">
    <p>
      <Badge size="sm" variant="secondary">{card.kind}</Badge>
      Este editor no sabe editar este tipo de tarjeta. Se guarda tal cual, sin tocar sus datos.
    </p>
    <p class="c-muted small c-mono">{Object.keys(data).join(", ") || "Sin datos"}</p>
  </div>
{:else}
  <div class="body">
    <div class="summary">
      <span class="what">{def.summary(data)}</span>
      {#if card.editable && def.fields.length}
        <Button size="sm" variant="ghost" onclick={() => (editing = !editing)} ariaLabel={editing ? `Cerrar el formulario de ${def.label}` : `Editar ${def.label}`}>
          {editing ? "Listo" : "Editar"}
        </Button>
      {/if}
    </div>

    {#if warned.has(card.id ?? "")}
      <Alert variant="warning">Esta web todavía no sabe mostrar esta tarjeta. {def.newType ? "Se verá el enlace de reserva." : ""}</Alert>
    {:else if !offered.has(card.kind)}
      <Alert variant="warning">
        Esta web todavía no muestra «{def.label}».
        {def.newType ? (card.kind === "spoiler" ? "Se verá su aviso y el texto, sin ocultar." : "Se verá un enlace en su lugar.") : ""}
      </Alert>
    {/if}
    {#if missing.length}
      <p class="lacks small">Falta: {missing.join(", ")}.</p>
    {/if}

    {#if editing && card.editable}
      <div class="form">
        {#each def.fields as f (f.key)}
          {#if f.kind === "checkbox"}
            <Checkbox checked={data[f.key] === true} label={f.label} onchange={(v: boolean) => set(f.key, v)} />
          {:else if f.kind === "images"}
            <Field label={f.label} required={f.required}>
              <div class="images">
                {#each Array.isArray(data[f.key]) ? (data[f.key] as Record<string, unknown>[]) : [] as img, i (i)}
                  <div class="img">
                    <img src={str(img.url)} alt="" />
                    <Input value={str(img.alt)} placeholder="Texto alternativo" aria-label={`Texto alternativo de la imagen ${i + 1}`} oninput={(e: Event) => setImageAlt(f.key, i, (e.currentTarget as HTMLInputElement).value)} />
                    <Button size="sm" variant="danger-ghost" onclick={() => removeImage(f.key, i)}>Quitar</Button>
                  </div>
                {/each}
                <Button size="sm" variant="secondary" onclick={() => (picking = f)}>Añadir imágenes</Button>
              </div>
            </Field>
          {:else if f.kind === "image"}
            <Field label={f.label} required={f.required}>
              <div class="c-row">
                {#if str(data[f.key])}<img class="thumb" src={str(data[f.key])} alt="" />{/if}
                <Button size="sm" variant="secondary" onclick={() => (picking = f)}>{str(data[f.key]) ? "Cambiar" : "Elegir imagen"}</Button>
              </div>
            </Field>
          {:else if f.kind === "tierlist"}
            <Field label={f.label} required={f.required} hint={tierError ? "No se pudo leer la lista de tier lists: escribe el slug." : undefined}>
              {#if tierLists && tierLists.length && !tierError}
                <!-- The text field comes first while the list loads and takes the Field's label: name this one itself. -->
                <Select
                  aria-label={f.label}
                  value={str(data[f.key])}
                  placeholder="Elige una tier list"
                  options={tierLists.map((t) => ({ value: t.slug, label: t.game ? `${t.name} · ${t.game}` : t.name }))}
                  onchange={(e: Event) => set(f.key, (e.currentTarget as HTMLSelectElement).value)}
                />
                {#if str(data[f.key]) && !tierLists.some((t) => t.slug === str(data[f.key]))}
                  <p class="lacks small">Esta tier list ya no existe. Elige otra o quita la tarjeta.</p>
                {/if}
              {:else}
                <Input value={str(data[f.key])} class="c-mono" oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLInputElement).value)} />
              {/if}
            </Field>
          {:else if f.kind === "select"}
            <Field label={f.label}>
              <Select value={str(data[f.key]) || f.options?.[0]?.value} options={f.options ?? []} onchange={(e: Event) => set(f.key, (e.currentTarget as HTMLSelectElement).value)} />
            </Field>
          {:else if f.kind === "number"}
            <Field label={f.label}>
              <NumberInput value={typeof data[f.key] === "number" ? (data[f.key] as number) : null} min={1} max={6} onchange={(v: number | null) => set(f.key, v ?? 1)} />
            </Field>
          {:else if f.kind === "textarea"}
            <Field label={f.label} required={f.required} hint={f.hint}>
              <Textarea value={str(data[f.key])} rows={3} oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLTextAreaElement).value)} />
            </Field>
          {:else}
            <Field label={f.label} required={f.required} hint={f.hint}>
              <Input value={str(data[f.key])} type={f.kind === "url" ? "url" : "text"} oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLInputElement).value)} />
            </Field>
          {/if}
        {/each}
        {#if !def.inGuides}
          <p class="c-muted small">En las guías de juego (/&lt;juego&gt;/…) esta tarjeta se ve como un rótulo; en /blog se ve completa.</p>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<MediaPicker
  bind:open={() => picking !== null, (v) => {
    if (!v) picking = null;
  }}
  multiple={picking?.kind === "images"}
  onpick={picked}
/>

<style>
  .body {
    display: grid;
    gap: 0.5rem;
  }
  .summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .what {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .small {
    font-size: 0.8125rem;
    margin: 0;
  }
  .lacks {
    color: rgb(var(--ta-warning));
  }
  .form {
    display: grid;
    gap: 0.75rem;
    padding-top: 0.5rem;
    border-top: 1px solid rgb(var(--ta-border) / 0.7);
  }
  .images {
    display: grid;
    gap: 0.5rem;
  }
  .img {
    display: grid;
    grid-template-columns: 4rem 1fr auto;
    gap: 0.5rem;
    align-items: center;
  }
  .img img,
  .thumb {
    width: 4rem;
    height: 2.5rem;
    object-fit: cover;
    border-radius: var(--ta-radius-sm);
  }
  .hint {
    padding: 0.25rem 0;
  }
  .hint p {
    margin: 0 0 0.25rem;
  }
  .unknown p {
    margin: 0 0 0.25rem;
  }
</style>
