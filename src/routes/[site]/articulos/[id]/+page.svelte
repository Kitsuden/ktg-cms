<!--
  The editor (design 3 and 9.3): one writing column with the title as its first line, a minimal top
  bar (back, save state, preview, the next action) and a side panel with Publicación, SEO, Idiomas,
  Notas and Historial. Cards are nodes of the document; the text between them is saved as
  `richtext` blocks (blocks.ts). Autosave, the lock and the conflict rules live in draft.svelte.ts.

  Keys: Ctrl+S saves, Ctrl+Shift+P previews, Ctrl+. focus mode, Ctrl+\ the panel, Ctrl+/ the raw
  HTML, ? the list of keys. The editor's own keys (/ menu, Ctrl+K link, Markdown shortcuts) are
  tallao's BlockEditor's.
-->
<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { beforeNavigate, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import {
    Alert,
    Badge,
    Button,
    ConfirmDialog,
    Dialog,
    DropdownMenu,
    Field,
    Input,
    Kbd,
    MenuItem,
    MenuSeparator,
    ShortcutList,
    Spinner,
    Tabs,
    Textarea,
    toast,
  } from "tallao";
  import { BlockEditor, parseHTML, plainText, type CardKind, type EditorNode, type LinkSuggestion } from "tallao/editor";

  import { useCms } from "#lib/cms/app.svelte.ts";
  import { htmlOf, wordsOf } from "#lib/cms/blocks.ts";
  import CardBody from "#lib/cms/CardBody.svelte";
  import { HINT_KIND, siteCards } from "#lib/cms/cards.ts";
  import { checks, type Check } from "#lib/cms/checks.ts";
  import { Draft } from "#lib/cms/draft.svelte.ts";
  import { ago, fromLocalInput, language, STATUS } from "#lib/cms/format.ts";
  import HistoryPanel from "#lib/cms/panels/HistoryPanel.svelte";
  import LanguagesPanel from "#lib/cms/panels/LanguagesPanel.svelte";
  import NotesPanel from "#lib/cms/panels/NotesPanel.svelte";
  import PublishPanel from "#lib/cms/panels/PublishPanel.svelte";
  import SeoPanel from "#lib/cms/panels/SeoPanel.svelte";
  import Preview from "#lib/cms/Preview.svelte";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);
  const back = $derived(cms.href(`/${params.site}/articulos`));

  // One Draft per article: a new id (a translation opened from the panel) opens a new one.
  // Only the id decides: `params` is a new object on every navigation of this page, and closing
  // and reopening the same article would autosave it and then offer that copy back.
  let draft = $state<Draft>(null as unknown as Draft);
  $effect.pre(() => {
    const id = params.id;
    untrack(() => {
      if (draft?.id === id) return;
      draft?.close();
      const d = new Draft(cms.api, id);
      draft = d;
      d.open(page.url.searchParams.get("plantilla"));
    });
  });
  // The template is used once: the address drops it (without navigating) so a reload does not
  // offer it again. Once per draft, untracked: shallow routing changes `page.state` and may leave
  // `page.url` as it was, so an effect that read them would call itself without end.
  let templateCleared = "";
  $effect(() => {
    const d = draft;
    if (!d?.post || templateCleared === d.id) return;
    templateCleared = d.id;
    untrack(() => {
      if (!page.url.searchParams.has("plantilla")) return;
      const url = new URL(page.url.href);
      url.searchParams.delete("plantilla");
      replaceState(url, {});
    });
  });

  const cardsOfSite = $derived(siteCards(site));
  const offered = $derived(new Set(cardsOfSite.offered.map((c) => c.kind)));
  // The template's hints are drawn (CardBody) but never offered in the / menu, and never saved.
  // The paywall is offered only when kon-blog knows it (2.4.0); one already in the text is still drawn.
  const cards: CardKind[] = $derived([
    ...cardsOfSite.offered.map((c) => ({
      kind: c.kind,
      label: c.label,
      description: c.description,
      keywords: c.keywords,
      ...(c.kind === "paywall" && !draft?.supports24 ? { menu: false } : {}),
    })),
    { kind: HINT_KIND, label: "Nota de la plantilla", menu: false },
  ]);

  // Outdated-patch notice: the post was written for a version and its game is on another one.
  let patches = $state<{ title: string; currentPatch: string }[]>([]);
  $effect(() => {
    const ids = draft?.post?.gameIds ?? [];
    if (!ids.length) {
      patches = [];
      return;
    }
    Promise.all(ids.map((id) => cms.api.game(id).catch(() => null))).then((games) => {
      patches = games.filter((g) => g?.currentPatch).map((g) => ({ title: g!.title, currentPatch: g!.currentPatch! }));
    });
  });
  const outdated = $derived(draft?.gamePatch.trim() ? patches.filter((g) => g.currentPatch !== draft.gamePatch.trim()) : []);

  let editor = $state<ReturnType<typeof BlockEditor> | null>(null);
  let panelOpen = $state(typeof matchMedia === "function" ? matchMedia("(min-width: 1100px)").matches : true);
  let panel = $state("publish");
  let focusMode = $state(false);
  let raw = $state<string | null>(null);
  let previewing = $state(false);
  let showKeys = $state(false);
  let scheduling = $state(false);
  let scheduleAt = $state("");
  let pending = $state<{ action: "publish" | "schedule"; list: Check[] } | null>(null);
  let takingOver = $state(false);

  const words = $derived(draft ? wordsOf(plainText(draft.doc)) : 0);
  const minutes = $derived(Math.max(1, Math.round(words / 220)));

  // ── Saving ───────────────────────────────────────────────────────────────
  async function save() {
    if (raw !== null) await leaveRaw();
    if (await draft.save()) toast.success("Guardado");
  }

  function runChecks(): Check[] {
    return checks({
      title: draft.title,
      metaDescription: draft.metaDescription,
      excerpt: draft.excerpt,
      layout: draft.layout,
      doc: draft.doc,
      offered,
      hasGames: (draft.post?.gameIds?.length ?? 0) > 0,
      warned: draft.warned,
      ...(draft.supports24 ? { access: draft.access, emailMode: draft.emailMode } : {}),
    });
  }

  function ask(action: "publish" | "schedule") {
    const list = runChecks().filter((c) => c.level !== "info" || action === "publish");
    if (list.some((c) => c.level !== "info")) pending = { action, list };
    else go(action);
  }

  async function go(action: "publish" | "schedule") {
    pending = null;
    if (raw !== null) await leaveRaw();
    if (action === "publish") {
      if (await draft.publish()) toast.success("Publicado");
    } else {
      const when = fromLocalInput(scheduleAt);
      if (!when || new Date(when).getTime() <= Date.now()) {
        toast.error("Elige una fecha futura.");
        return;
      }
      scheduling = false;
      if (await draft.schedule(when)) toast.success("Programado");
    }
  }

  async function previewToken(): Promise<string | null> {
    if (draft.state === "dirty" && !(await draft.save())) return null;
    try {
      return (await cms.api.createPreviewLink(draft.id)).token;
    } catch {
      return null;
    }
  }

  // ── Raw HTML ─────────────────────────────────────────────────────────────
  let rawCards = new Map<string, unknown>();
  function enterRaw() {
    rawCards = new Map();
    const lines = (draft.doc.content ?? []).map((n: EditorNode) => {
      if (n.type === "card" && n.attrs?.kind !== "tallao:html") {
        const id = String(n.attrs?.id ?? "");
        rawCards.set(id, n.attrs?.data);
        return `<div data-ta-card="${String(n.attrs?.kind)}" data-ta-card-id="${id}" data-ta-card-data="null"></div>`;
      }
      return htmlOf([n]);
    });
    raw = lines.join("\n\n");
  }
  async function leaveRaw() {
    if (raw === null) return;
    const doc = await parseHTML(raw);
    // A card's data never changes in the raw view: it comes back from before, by id.
    for (const n of doc.content) {
      if (n.type === "card" && n.attrs && rawCards.has(String(n.attrs.id))) n.attrs.data = rawCards.get(String(n.attrs.id));
    }
    raw = null;
    draft.replaceDoc(doc.content.length ? doc : { type: "doc", content: [{ type: "paragraph" }] });
  }

  // ── Images pasted or dropped on the page go to the library and in as a card ──
  async function images(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (!pics.length || draft.readOnly) return false;
    const t = toast(pics.length === 1 ? "Subiendo la imagen…" : `Subiendo ${pics.length} imágenes…`, { duration: Infinity });
    try {
      const added = await cms.api.upload(pics);
      if (added.length) {
        editor?.insertCard("image-gallery", { images: added.map((m) => ({ url: m.url, alt: m.altText ?? "", caption: "" })), layout: "grid", columns: 1 });
        toast.success(added.length === 1 ? "Imagen añadida: escribe su texto alternativo" : `${added.length} imágenes añadidas`);
      } else toast.error("No se pudo subir: solo valen imágenes de hasta 10 MB.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir.");
    } finally {
      toast.dismiss(t);
    }
    return true;
  }
  function onpaste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])];
    if (files.some((f) => f.type.startsWith("image/"))) {
      e.preventDefault();
      images(files);
    }
  }
  function ondrop(e: DragEvent) {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.some((f) => f.type.startsWith("image/"))) {
      e.preventDefault();
      images(files);
    }
  }

  // ── Links: the site's articles ───────────────────────────────────────────
  async function linkSearch(q: string): Promise<LinkSuggestion[]> {
    if (q.trim().length < 2) return [];
    try {
      const r = await cms.api.listPosts({ site: cms.query(site), search: q, status: "published", limit: 8 });
      return r.docs.map((p) => ({ label: p.title, href: `/blog/${p.slug}`, description: `${language(p.locale)} · /blog/${p.slug}` }));
    } catch {
      return [];
    }
  }

  // ── Keys ─────────────────────────────────────────────────────────────────
  function onkeydown(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    if (mod && !e.shiftKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
      e.preventDefault();
      previewing = true;
    } else if (mod && e.key === ".") {
      e.preventDefault();
      focusMode = !focusMode;
    } else if (mod && e.key === "\\") {
      e.preventDefault();
      panelOpen = !panelOpen;
    } else if (mod && e.key === "/") {
      e.preventDefault();
      if (raw === null) enterRaw();
      else leaveRaw();
    } else if (!typing && !mod && e.key === "?") {
      showKeys = true;
    }
  }

  function onbeforeunload(e: BeforeUnloadEvent) {
    if (draft?.state === "dirty") {
      draft.autosave();
      e.preventDefault();
    }
  }
  beforeNavigate(() => {
    if (draft?.state === "dirty") draft.autosave();
  });
  onDestroy(() => draft?.close());

  const SHORTCUTS = [
    { keys: ["Mod", "S"], label: "Guardar una versión" },
    { keys: ["Mod", "Shift", "P"], label: "Vista previa" },
    { keys: ["Mod", "K"], label: "Enlace (con texto elegido)" },
    { keys: ["Mod", "B"], label: "Negrita" },
    { keys: ["Mod", "I"], label: "Cursiva" },
    { keys: ["Mod", "Alt", "2"], label: "Título de sección" },
    { keys: ["Mod", "Alt", "3"], label: "Subtítulo" },
    { keys: ["Mod", "Alt", "0"], label: "Párrafo" },
    { keys: ["/"], label: "Insertar un bloque o una tarjeta" },
    { keys: ["Alt", "Shift", "↑"], label: "Subir el bloque" },
    { keys: ["Mod", "/"], label: "Ver y editar el HTML" },
    { keys: ["Mod", "."], label: "Modo enfoque" },
    { keys: ["Mod", "\\"], label: "Mostrar u ocultar el panel" },
  ];

  const saveText = $derived.by(() => {
    if (!draft) return "";
    switch (draft.state) {
      case "saving":
        return "Guardando…";
      case "dirty":
        return draft.autosavedAt ? `Cambios sin guardar · copia automática ${ago(draft.autosavedAt)}` : "Cambios sin guardar";
      case "saved":
        return `Guardado ${ago(draft.savedAt)}`;
      case "error":
        return "No se guardó";
      default:
        return draft.post?.updatedAt ? `Guardado ${ago(draft.post.updatedAt)}` : "";
    }
  });
</script>

<svelte:window {onkeydown} {onbeforeunload} />
<svelte:head><title>{draft?.title || "Artículo"} · {site.name} · KTG Web CMS</title></svelte:head>

{#if !draft || (!draft.post && !draft.loadError)}
  <div class="loading" role="status"><Spinner label="Abriendo el artículo" /></div>
{:else if draft.loadError}
  <div class="loading">
    <Alert variant="error" title="No se pudo abrir">{draft.loadError}</Alert>
    <Button href={back} variant="secondary">Volver a los artículos</Button>
  </div>
{:else if draft.post}
  {@const post = draft.post}
  <div class="editor" class:focus={focusMode}>
    <header class="top">
      <Button href={back} variant="ghost" size="sm" ariaLabel="Volver a los artículos">← Artículos</Button>
      <span class="state c-muted" role="status" aria-live="polite">{saveText}</span>
      <span class="spacer"></span>
      <Badge variant={STATUS[post.status].variant} dot>{STATUS[post.status].label}</Badge>
      <Button variant="ghost" size="sm" onclick={() => (previewing = true)} title="Vista previa (Ctrl+Mayús+P)">Vista previa</Button>
      <Button variant="secondary" size="sm" disabled={draft.readOnly || draft.state === "saving"} onclick={save} title="Guardar (Ctrl+S)">Guardar</Button>
      {#if post.status === "published"}
        <Button size="sm" disabled={draft.readOnly} loading={draft.state === "saving"} onclick={save}>Actualizar</Button>
      {:else}
        <Button size="sm" disabled={draft.readOnly} loading={draft.state === "saving"} onclick={() => ask("publish")}>Publicar</Button>
      {/if}
      <DropdownMenu label="Más acciones">
        {#snippet trigger(props)}
          <Button {...props} size="icon" variant="ghost" ariaLabel="Más acciones">⋯</Button>
        {/snippet}
        {#if post.status !== "published"}
          <MenuItem disabled={draft.readOnly} onSelect={() => (scheduling = true)}>Programar…</MenuItem>
        {/if}
        <MenuItem onSelect={() => (raw === null ? enterRaw() : leaveRaw())}>{raw === null ? "Ver el HTML" : "Volver al editor visual"}</MenuItem>
        <MenuItem onSelect={() => (focusMode = !focusMode)}>{focusMode ? "Salir del modo enfoque" : "Modo enfoque"}</MenuItem>
        <MenuItem onSelect={() => (panelOpen = !panelOpen)}>{panelOpen ? "Ocultar el panel" : "Mostrar el panel"}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => (showKeys = true)}>Atajos de teclado</MenuItem>
      </DropdownMenu>
    </header>

    <div class="body">
      <main class="canvas" id="main" {onpaste} {ondrop} ondragover={(e) => e.preventDefault()}>
        <div class="column">
          {#if draft.readOnly}
            <Alert variant="warning" title={`${draft.lockedBy} está editando este artículo`}>
              Lo ves en solo lectura para no pisar su trabajo.
              <div class="c-row act"><Button size="sm" variant="secondary" onclick={() => (takingOver = true)}>Tomar el relevo</Button></div>
            </Alert>
          {/if}
          {#if draft.recovery}
            <Alert variant="info" title="Tienes cambios que no llegaste a guardar">
              Copia automática de {ago(draft.recovery.savedAt)}{draft.recovery.stale ? ", pero alguien ha guardado el artículo después: compáralo antes de recuperarla" : ""}.
              <div class="c-row act">
                <Button size="sm" onclick={() => draft.recover()}>Recuperarlos</Button>
                <Button size="sm" variant="ghost" onclick={() => draft.discardRecovery()}>Descartarlos</Button>
              </div>
            </Alert>
          {/if}
          {#each outdated as g (g.title)}
            <Alert variant="warning" title="Puede estar desactualizado">
              Escrito para el parche {draft.gamePatch.trim()} y {g.title} va por el {g.currentPatch}. Revísalo y cambia el parche en Publicación cuando esté al día.
            </Alert>
          {/each}
          {#if draft.legacy}
            <Alert variant="info">Este artículo tenía el texto en el formato antiguo. Al guardar pasa a bloques, sin cambiar cómo se ve.</Alert>
          {/if}
          {#if draft.saveError}
            <Alert variant="error" onDismiss={() => (draft.saveError = "")} dismissLabel="Cerrar">{draft.saveError}</Alert>
          {/if}

          <label class="c-sr" for="title">Título</label>
          <textarea
            id="title"
            class="title"
            rows="1"
            placeholder="Título del artículo"
            bind:value={draft.title}
            readonly={draft.readOnly}
            oninput={(e) => {
              const el = e.currentTarget;
              el.style.height = "auto";
              el.style.height = `${el.scrollHeight}px`;
              draft.touch();
            }}
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                editor?.focus();
              }
            }}
          ></textarea>

          {#if raw !== null}
            <Field label="HTML del artículo" hint="Las tarjetas salen como una línea <div data-ta-card>: puedes moverlas o borrarlas, sus datos no se tocan aquí.">
              <Textarea bind:value={raw} rows={24} mono oninput={() => draft.touch()} />
            </Field>
            <Button size="sm" variant="secondary" onclick={leaveRaw}>Volver al editor visual</Button>
          {:else}
            {#key draft.version}
              <BlockEditor
                bind:this={editor}
                bind:value={draft.doc}
                readonly={draft.readOnly}
                {cards}
                {linkSearch}
                ariaLabel="Texto del artículo"
                placeholder="Escribe, o pulsa / para insertar una tarjeta"
                onchange={() => draft.touch()}
              >
                {#snippet card(c)}
                  <CardBody card={c} {offered} warned={draft.warned} />
                {/snippet}
              </BlockEditor>
            {/key}
          {/if}

          <footer class="foot c-muted">
            <span>{words} {words === 1 ? "palabra" : "palabras"} · {minutes} min de lectura</span>
            <span>{language(post.locale)} · <span class="c-mono">/blog/{draft.slug}</span></span>
            <button type="button" class="keys" onclick={() => (showKeys = true)}>Atajos <Kbd>?</Kbd></button>
          </footer>
        </div>
      </main>

      {#if panelOpen && !focusMode}
        <aside class="side" aria-label="Panel del artículo">
          <div class="side-head">
            <Tabs
              bind:value={panel}
              panels={false}
              variant="pills"
              wrap
              ariaLabel="Secciones del panel"
              items={[
                { id: "publish", label: "Publicación" },
                { id: "seo", label: "SEO" },
                { id: "langs", label: "Idiomas" },
                { id: "notes", label: "Notas" },
                { id: "history", label: "Historial" },
              ]}
            />
            <Button size="icon" variant="ghost" ariaLabel="Cerrar el panel" onclick={() => (panelOpen = false)}>×</Button>
          </div>
          <div class="side-body">
            {#if panel === "publish"}
              <PublishPanel {draft} api={cms.api} onreview={() => draft.reload()} />
            {:else if panel === "seo"}
              <SeoPanel {draft} api={cms.api} {site} />
            {:else if panel === "langs"}
              <LanguagesPanel {draft} api={cms.api} {site} base={cms.base} />
            {:else if panel === "notes"}
              <NotesPanel id={draft.id} api={cms.api} />
            {:else}
              <HistoryPanel {draft} api={cms.api} />
            {/if}
            {#if panel === "publish" && cardsOfSite.missing.length}
              <p class="missing c-muted">
                Tarjetas que {site.name} todavía no muestra, por eso no están en el menú: {cardsOfSite.missing.map((c) => c.label).join(", ")}.
              </p>
            {/if}
          </div>
        </aside>
      {/if}
    </div>
  </div>

  <Preview bind:open={previewing} {site} title={draft.title} doc={draft.doc} token={previewToken} />

  <Dialog bind:open={showKeys} title="Atajos de teclado" size="md">
    <ShortcutList shortcuts={SHORTCUTS} ariaLabel="Atajos del editor" />
  </Dialog>

  <Dialog bind:open={scheduling} title="Programar la publicación" description="El artículo sale solo a esa hora (Kitsuden lo comprueba cada minuto)." size="sm">
    <Field label="Fecha y hora">
      <Input type="datetime-local" bind:value={scheduleAt} />
    </Field>
    {#snippet footer()}
      <Button variant="ghost" onclick={() => (scheduling = false)}>Cancelar</Button>
      <Button disabled={!scheduleAt} onclick={() => ask("schedule")}>Programar</Button>
    {/snippet}
  </Dialog>

  <Dialog
    open={pending !== null}
    onOpenChange={(v) => {
      if (!v) pending = null;
    }}
    title={pending?.action === "schedule" ? "Antes de programar" : "Antes de publicar"}
    size="md"
  >
    {#if pending}
      <ul class="checks">
        {#each pending.list as c, i (i)}
          <li class={c.level}><span class="c-sr">{c.level === "error" ? "Error:" : c.level === "warning" ? "Aviso:" : "Nota:"}</span>{c.text}</li>
        {/each}
      </ul>
    {/if}
    {#snippet footer()}
      <Button variant="ghost" onclick={() => (pending = null)}>Volver al artículo</Button>
      {#if pending && !pending.list.some((c) => c.level === "error")}
        <Button onclick={() => go(pending!.action)}>{pending.action === "schedule" ? "Programar igualmente" : "Publicar igualmente"}</Button>
      {/if}
    {/snippet}
  </Dialog>

  <ConfirmDialog
    open={draft.conflict}
    onOpenChange={(v) => {
      if (!v) draft.conflict = false;
    }}
    title="Alguien ha guardado este artículo después de que lo abrieras"
    description="No se ha escrito nada para no borrar su trabajo. Puedes cargar su versión (pierdes lo tuyo de ahora) o guardar la tuya encima (su versión queda en el historial)."
    confirmLabel="Guardar la mía encima"
    cancelLabel="Seguir editando"
    variant="danger"
    onConfirm={async () => {
      if (await draft.save(true)) toast.success("Guardado encima. Su versión está en el historial.");
    }}
  />

  <ConfirmDialog
    bind:open={takingOver}
    title="¿Tomar el relevo?"
    description={`${draft.lockedBy ?? "La otra persona"} perderá lo que no haya guardado y ya no podrá guardar.`}
    confirmLabel="Tomar el relevo"
    cancelLabel="Cancelar"
    variant="danger"
    onConfirm={async () => {
      await draft.takeOver();
      await draft.reload();
    }}
  />
{/if}

<style>
  .loading {
    min-height: 60vh;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 1rem;
    padding: 2rem;
  }
  .editor {
    display: grid;
    grid-template-rows: auto 1fr;
    height: 100%;
    min-height: 0;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 1rem;
    border-bottom: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-surface));
    min-width: 0;
    flex-wrap: wrap;
  }
  .state {
    font-size: 0.8125rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .spacer {
    flex: 1;
  }
  .body {
    display: grid;
    grid-template-columns: 1fr auto;
    min-height: 0;
  }
  .canvas {
    overflow: auto;
    min-height: 0;
    padding: 2rem 1.25rem 6rem;
  }
  .column {
    width: min(var(--c-read), 100%);
    margin: 0 auto;
    display: grid;
    gap: 1rem;
  }
  .act {
    margin-top: 0.5rem;
  }
  .title {
    font-family: var(--c-display);
    font-size: clamp(1.875rem, 3.5vw, 2.5rem);
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.015em;
    border: 0;
    outline: none;
    resize: none;
    background: transparent;
    color: rgb(var(--ta-text));
    padding: 0;
    overflow: hidden;
    field-sizing: content;
  }
  .title::placeholder {
    color: rgb(var(--ta-muted));
  }
  .title:focus-visible {
    box-shadow: 0 2px 0 rgb(var(--ta-accent) / 0.6);
  }
  .canvas :global(.ta-editor) {
    font-size: 1.0625rem;
    line-height: 1.7;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    font-size: 0.8125rem;
    padding-top: 1.5rem;
    border-top: 1px solid rgb(var(--ta-border) / 0.6);
  }
  .keys {
    margin-left: auto;
    background: none;
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    display: inline-flex;
    gap: 0.375rem;
    align-items: center;
    min-height: 2rem;
  }
  .side {
    width: 22rem;
    border-left: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-surface));
    display: grid;
    grid-template-rows: auto 1fr;
    min-height: 0;
  }
  .side-head {
    display: flex;
    align-items: flex-start;
    gap: 0.25rem;
    padding: 0.75rem;
    border-bottom: 1px solid rgb(var(--ta-border) / 0.7);
  }
  .side-body {
    overflow: auto;
    padding: 1rem;
    display: grid;
    gap: 1rem;
    align-content: start;
  }
  .missing {
    font-size: 0.8125rem;
    margin: 0;
    padding-top: 0.75rem;
    border-top: 1px dashed rgb(var(--ta-border));
  }
  .focus .top {
    opacity: 0.35;
    transition: opacity var(--ta-duration-base) var(--ta-ease-out);
  }
  .focus .top:hover,
  .focus .top:focus-within {
    opacity: 1;
  }
  .checks {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 0.5rem;
  }
  .checks li {
    padding: 0.5rem 0.75rem;
    border-radius: var(--ta-radius);
    border-left: 3px solid rgb(var(--ta-info));
    background: rgb(var(--ta-subtle));
    font-size: 0.875rem;
  }
  .checks li.error {
    border-left-color: rgb(var(--ta-danger));
  }
  .checks li.warning {
    border-left-color: rgb(var(--ta-warning));
  }
  @media (max-width: 1099px) {
    .body {
      grid-template-columns: 1fr;
    }
    .side {
      position: fixed;
      inset: auto 0 0 0;
      width: auto;
      max-height: 70dvh;
      border-left: 0;
      border-top: 1px solid rgb(var(--ta-border));
      border-radius: 1rem 1rem 0 0;
      box-shadow: 0 -20px 50px -20px rgb(0 0 0 / 0.6);
      z-index: 40;
    }
  }
</style>
