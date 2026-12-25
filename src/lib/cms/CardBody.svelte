<!--
  The body of one card in the editor (BlockEditor's `card` snippet): a one-line summary, what it
  still lacks, how the site will show it, and its form. The form is the core's declaration of the
  type when it serves one (V2, core #114), else the fields in cards.ts. A card of a kind neither
  knows is shown and kept as it is. JSON fields go under «Datos avanzados» and are written only
  when they parse.
-->
<script lang="ts">
  import { Alert, Badge, Button, Checkbox, Combobox, Field, Input, NumberInput, Select, Textarea } from "tallao";
  import type { CardSnippetProps } from "tallao/editor";

  import type { MediaItem, PickItem, RemoteOption } from "#lib/api/types.ts";

  import { useCms } from "./app.svelte.ts";
  import { blockSpecs, loadBlockSpecs, remoteOptions, specOf } from "./block-specs.svelte.ts";
  import { CARD_BY_KIND, cardDef, HINT_KIND, missingFields, normalized, type CardField } from "./cards.ts";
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
  loadBlockSpecs(cms.api);
  const spec = $derived(blockSpecs.loaded ? specOf(card.kind) : null);
  const def = $derived(cardDef(card.kind, spec));
  // The 0.8 keys an older editor wrote (deck `titulo`, `nota`) show, and save, under their 0.9 names.
  const data = $derived(normalized(card.kind, card.data));
  const missing = $derived(missingFields(card.kind, card.data, spec));
  const plainFields = $derived(def?.fields.filter((f) => f.kind !== "json") ?? []);
  const jsonFields = $derived(def?.fields.filter((f) => f.kind === "json") ?? []);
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

  // The lists of the `remote` fields (another kon's rows), read once per list.
  let remote = $state<Record<string, RemoteOption[] | "error">>({});
  $effect(() => {
    if (!editing || !def) return;
    for (const f of def.fields) {
      if (f.kind !== "remote" || !f.source || remote[f.key]) continue;
      const key = f.key;
      remoteOptions(cms.api, f.source).then(
        (list) => (remote[key] = list),
        () => (remote[key] = "error"),
      );
    }
  });

  // A game of kon-games, searched by name (GET /api/games?search=).
  async function findGames(query: string) {
    const games = await cms.api.games(query);
    return games.map((g) => ({ value: g.slug, label: g.title }));
  }

  // JSON fields: the text being typed, kept until it parses.
  let jsonText = $state<Record<string, string>>({});
  let jsonError = $state<Record<string, string>>({});
  const asJson = (v: unknown) => (v === undefined || v === null || v === "" ? "" : JSON.stringify(v, null, 2));
  function typeJson(key: string, text: string) {
    jsonText[key] = text;
    if (!text.trim()) {
      jsonError[key] = "";
      set(key, undefined);
      return;
    }
    try {
      const value = JSON.parse(text);
      jsonError[key] = "";
      set(key, value);
    } catch {
      jsonError[key] = "No es JSON válido todavía: no se guarda hasta que lo sea.";
    }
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
    {:else if CARD_BY_KIND.has(card.kind) && !offered.has(card.kind)}
      <!-- Only for the cards this editor knows: of a type only the core declares, the site's word (the save's warning) is the one that counts. -->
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
        {#each plainFields as f (f.key)}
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
          {:else if f.kind === "game"}
            <Field label={f.label} required={f.required} hint={f.hint}>
              <Combobox
                value={str(data[f.key]) || null}
                options={str(data[f.key]) ? [{ value: str(data[f.key]), label: str(data[f.key]) }] : []}
                loadOptions={(q) => findGames(q)}
                minChars={1}
                placeholder="Busca el juego"
                emptyText="Ningún juego con ese nombre"
                loadingText="Buscando…"
                onValueChange={(v) => set(f.key, v ?? "")}
              />
            </Field>
          {:else if f.kind === "remote"}
            {@const list = remote[f.key]}
            <Field label={f.label} required={f.required} hint={list === "error" ? "No se pudo leer la lista: escribe el valor." : f.hint}>
              {#if Array.isArray(list) && list.length}
                <Select
                  aria-label={f.label}
                  value={str(data[f.key])}
                  placeholder="Elige uno"
                  options={list}
                  onchange={(e: Event) => set(f.key, (e.currentTarget as HTMLSelectElement).value)}
                />
                {#if str(data[f.key]) && !list.some((o) => o.value === str(data[f.key]))}
                  <p class="lacks small">«{str(data[f.key])}» ya no está en la lista. Elige otro.</p>
                {/if}
              {:else}
                <Input value={str(data[f.key])} class="c-mono" placeholder={f.placeholder} oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLInputElement).value)} />
              {/if}
            </Field>
          {:else if f.kind === "select"}
            <Field label={f.label} hint={f.hint}>
              <Select value={str(data[f.key]) || f.options?.[0]?.value} options={f.options ?? []} onchange={(e: Event) => set(f.key, (e.currentTarget as HTMLSelectElement).value)} />
            </Field>
          {:else if f.kind === "number"}
            <Field label={f.label} hint={f.hint}>
              <NumberInput value={typeof data[f.key] === "number" ? (data[f.key] as number) : null} min={f.min} max={f.max} onchange={(v: number | null) => set(f.key, v ?? undefined)} />
            </Field>
          {:else if f.kind === "textarea"}
            <Field label={f.label} required={f.required} hint={f.hint}>
              <Textarea value={str(data[f.key])} rows={3} placeholder={f.placeholder} oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLTextAreaElement).value)} />
            </Field>
          {:else}
            <Field label={f.label} required={f.required} hint={f.hint}>
              <Input value={str(data[f.key])} type={f.kind === "url" ? "url" : "text"} placeholder={f.placeholder} oninput={(e: Event) => set(f.key, (e.currentTarget as HTMLInputElement).value)} />
            </Field>
          {/if}
        {/each}
        {#if jsonFields.length}
          <details class="advanced">
            <summary>Datos avanzados</summary>
            <p class="c-muted small">Datos con estructura, en JSON. Si no sabes qué poner, déjalos como están.</p>
            {#each jsonFields as f (f.key)}
              <Field label={f.label} required={f.required} hint={f.hint} error={jsonError[f.key] || undefined}>
                <Textarea
                  value={jsonText[f.key] ?? asJson(data[f.key])}
                  rows={5}
                  class="c-mono"
                  spellcheck={false}
                  oninput={(e: Event) => typeJson(f.key, (e.currentTarget as HTMLTextAreaElement).value)}
                />
              </Field>
            {/each}
          </details>
        {/if}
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
  .advanced {
    display: grid;
    gap: 0.75rem;
  }
  .advanced summary {
    cursor: pointer;
    font-size: 0.875rem;
    font-weight: 500;
  }
  .advanced[open] summary {
    margin-bottom: 0.5rem;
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
