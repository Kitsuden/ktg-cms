<!--
  One release of «Día de parche»: what goes out with it, and going out. Publishing applies every
  change in one transaction (all or none); a failure leaves nothing applied and says which change
  stopped it. Reverting puts each change back; an email already sent stays sent.
-->
<script lang="ts">
  import { goto } from "$app/navigation";
  import { Alert, Badge, Button, Combobox, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, toast } from "tallao";

  import type { PostRow, ReleaseItem, ReleaseWithItems } from "#lib/api/types.ts";
  import { ApiError } from "#lib/api/types.ts";
  import { useCms } from "#lib/cms/app.svelte.ts";
  import { ago, dateTime, fromLocalInput, STATUS, toLocalInput } from "#lib/cms/format.ts";
  import {
    actionLabel,
    canEdit,
    canPublish,
    canRevert,
    failure,
    gameName,
    gameTitleFrom,
    isBusy,
    kindLabel,
    patchLine,
    RELEASE_STATUS,
    validPatch,
  } from "#lib/cms/releases.ts";

  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();
  const cms = useCms();
  const site = $derived(cms.site(params.site)!);

  let release = $state<ReleaseWithItems | null>(null);
  let error = $state("");
  let working = $state(false);

  async function load() {
    error = "";
    try {
      release = await cms.api.release(params.id);
    } catch (e) {
      error = e instanceof ApiError && e.status === 404 ? "Este lanzamiento ya no existe." : e instanceof Error ? e.message : "No se pudo leer el lanzamiento.";
    }
  }

  $effect(() => {
    void params.id;
    release = null;
    load();
  });

  // Publishing or reverting on another tab or by the scheduler: read again until it settles.
  $effect(() => {
    if (!release || !isBusy(release)) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  });

  const items = $derived(release ? [...release.items].sort((a, b) => a.position - b.position) : []);
  const editable = $derived(release ? canEdit(release) : false);
  const failed = $derived(release ? failure(release, items) : null);
  const gameTitle = $derived(gameTitleFrom(items) ?? gameName(release?.game));
  const hasPatchChange = $derived(items.some((i) => i.kind === "games:patch"));

  /** Runs a change and reads the release again; the API's words when it refuses. */
  async function act(run: () => Promise<unknown>, done?: string) {
    working = true;
    try {
      await run();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kitsuden no lo aceptó.");
    } finally {
      working = false;
      await load();
    }
  }

  // ── Adding an article ──────────────────────────────────────────────────
  let postId = $state<string | null>(null);
  let postAction = $state("publish");
  /** The core's kon-blog applies a post's version for the patch (2.6.0). */
  let appliesPending = $state(false);
  $effect(() => {
    cms.api
      .releaseKinds()
      .then((kinds) => (appliesPending = kinds.some((k) => k.kind === "blog:post" && k.actions.includes("apply-pending"))))
      .catch(() => (appliesPending = false));
  });
  const POST_ACTIONS = $derived([
    { value: "publish", label: "Se publica" },
    { value: "unpublish", label: "Se retira" },
    ...(appliesPending ? [{ value: "apply-pending", label: "Sale su versión del parche" }] : []),
  ]);
  const foundPosts = new Map<string, PostRow>();

  async function findPosts(query: string) {
    const page = await cms.api.listPosts({ site: cms.query(site), status: "all", search: query, limit: 10 });
    for (const p of page.docs) foundPosts.set(p.id, p);
    const taken = new Set(items.filter((i) => i.kind === "blog:post").map((i) => i.ref));
    return page.docs.map((p) => ({ value: p.id, label: `${p.title} (${STATUS[p.status].label.toLowerCase()})`, disabled: taken.has(p.id) }));
  }

  /**
   * A published post with a version for the patch most likely gets it; another published post is
   * most likely retired; anything else, published.
   */
  $effect(() => {
    const p = postId ? foundPosts.get(postId) : null;
    if (!p) return;
    postAction = p.status === "published" ? "unpublish" : "publish";
    if (p.status !== "published" || !appliesPending) return;
    const asked = p.id;
    cms.api
      .getPending(asked)
      .then((v) => {
        if (v && postId === asked) postAction = "apply-pending";
      })
      .catch(() => {});
  });

  async function addPost() {
    if (!release || !postId) return;
    const id = postId;
    await act(() => cms.api.addReleaseItem(release!.id, { kind: "blog:post", ref: id, action: postAction }));
    postId = null;
  }

  async function addPatch() {
    if (!release?.game || !release.patch) return;
    await act(() => cms.api.addReleaseItem(release!.id, { kind: "games:patch", ref: release!.game!, action: "set-patch", payload: { version: release!.patch! } }));
  }

  async function remove(item: ReleaseItem) {
    if (!release) return;
    await act(() => cms.api.removeReleaseItem(release!.id, item.id));
  }

  // ── Schedule, publish, revert, delete ──────────────────────────────────
  let scheduling = $state(false);
  let scheduleAt = $state("");
  let confirmPublish = $state(false);
  let confirmRevert = $state(false);
  let confirmDelete = $state(false);

  function openSchedule() {
    scheduleAt = toLocalInput(release?.scheduledAt);
    scheduling = true;
  }

  async function schedule() {
    const when = fromLocalInput(scheduleAt);
    if (!release || !when) return;
    if (new Date(when).getTime() <= Date.now()) {
      toast.error("Elige una hora que aún no haya pasado.");
      return;
    }
    scheduling = false;
    await act(() => cms.api.updateRelease(release!.id, { scheduledAt: when }), `Sale el ${dateTime(when)}.`);
  }

  async function unschedule() {
    if (!release) return;
    await act(() => cms.api.updateRelease(release!.id, { scheduledAt: null }), "Ya no tiene hora: queda como borrador.");
  }

  async function publish() {
    if (!release) return;
    working = true;
    try {
      await cms.api.publishRelease(release.id);
      toast.success("Publicado: todo salió a la vez.");
    } catch (e) {
      // 409 with the release left `failed`: the notice on the page says which change and why.
      if (!(e instanceof ApiError && e.status === 409 && e.body.release)) toast.error(e instanceof Error ? e.message : "No se pudo publicar.");
    } finally {
      working = false;
      await load();
    }
  }

  async function revert() {
    if (!release) return;
    await act(() => cms.api.revertRelease(release!.id), "Deshecho: cada cambio volvió a como estaba.");
  }

  async function remove_() {
    if (!release) return;
    working = true;
    try {
      await cms.api.deleteRelease(release.id);
      toast.success("Lanzamiento borrado.");
      await goto(cms.href(`/${site.id}/lanzamientos`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar.");
    } finally {
      working = false;
    }
  }

  // ── Patch label ────────────────────────────────────────────────────────
  let editingPatch = $state(false);
  let patchDraft = $state("");
  async function savePatch() {
    if (!release) return;
    const v = patchDraft.trim();
    if (v && !validPatch(v)) {
      toast.error("El parche va de 1 a 40 caracteres.");
      return;
    }
    editingPatch = false;
    await act(() => cms.api.updateRelease(release!.id, { patch: v || null }));
  }

  const back = $derived(cms.href(`/${site.id}/lanzamientos`));
  const articleHref = (id: string) => cms.href(`/${site.id}/articulos/${id}`);
</script>

<svelte:head><title>{release?.name ?? "Lanzamiento"} · Día de parche · {site.name}</title></svelte:head>

<div class="c-page">
  {#if error}
    <EmptyState variant="error" title="No se pudo abrir el lanzamiento" description={error} actionLabel="Volver a Día de parche" actionHref={back} />
  {:else if release === null}
    <Skeleton lines={6} />
  {:else}
    <PageHeader title={release.name} description={patchLine(release, gameTitle) || undefined}>
      {#snippet breadcrumb()}
        <a class="c-link small" href={back}>← Día de parche</a>
      {/snippet}
      {#snippet status()}
        <Badge variant={RELEASE_STATUS[release!.status].variant}>{RELEASE_STATUS[release!.status].label}</Badge>
      {/snippet}
      {#snippet meta()}
        <span class="small c-muted">
          {#if release!.status === "scheduled" && release!.scheduledAt}
            Sale el {dateTime(release!.scheduledAt)} (Kitsuden lo comprueba cada minuto)
          {:else if release!.status === "published" && release!.publishedAt}
            Salió {ago(release!.publishedAt)}{release!.publishedBy ? "" : ", a su hora"}
          {:else if release!.status === "reverted" && release!.revertedAt}
            Deshecho {ago(release!.revertedAt)}
          {:else}
            Cambiado {ago(release!.updatedAt)}
          {/if}
        </span>
      {/snippet}
      {#snippet actions()}
        {#if editable}
          {#if release!.status === "scheduled"}
            <Button variant="ghost" disabled={working} onclick={unschedule}>Quitar la hora</Button>
          {/if}
          <Button variant="secondary" disabled={working || items.length === 0} onclick={openSchedule}>{release!.status === "scheduled" ? "Cambiar la hora" : "Programar"}</Button>
          <Button disabled={!canPublish(release!, items.length) || working} loading={working && confirmPublish} onclick={() => (confirmPublish = true)}>Publicar ahora</Button>
        {:else if canRevert(release!)}
          <Button variant="secondary" disabled={working} onclick={() => (confirmRevert = true)}>Deshacer</Button>
        {/if}
      {/snippet}
    </PageHeader>

    {#if isBusy(release)}
      <Alert variant="info">{release.status === "publishing" ? "Publicando: cada cambio entra a la vez." : "Deshaciendo: cada cambio vuelve a como estaba."}</Alert>
    {/if}

    {#if failed}
      <Alert variant="error" title="No salió nada">
        {#if failed.item}
          Se paró en «{failed.item.title ?? failed.item.ref}» ({kindLabel(failed.item.kind).toLowerCase()}): {failed.reason}
        {:else}
          {failed.reason}
        {/if}
        Arréglalo (o quita ese cambio) y vuelve a publicar.
      </Alert>
    {/if}

    <section class="c-panel block" aria-labelledby="cambios">
      <div class="block-head">
        <h2 id="cambios" class="block-title">{release.status === "published" || release.status === "reverted" ? "Lo que salió" : "Lo que sale"}</h2>
        <span class="small c-muted">{items.length === 1 ? "1 cambio" : `${items.length} cambios`}</span>
      </div>

      {#if items.length === 0}
        <p class="small c-muted">Todavía nada. Añade las guías y notas que tienen que salir con este parche.</p>
      {:else}
        <ol class="c-list">
          {#each items as item (item.id)}
            <li class="row" class:failed={failed?.item?.id === item.id}>
              <div class="c-stack tight">
                <span class="c-row small">
                  <Badge size="sm" variant="secondary">{kindLabel(item.kind)}</Badge>
                  <span class="c-muted">{actionLabel(item)}</span>
                </span>
                {#if item.kind === "blog:post"}
                  <a class="c-link name" href={articleHref(item.ref)}>{item.title ?? "Artículo que ya no existe"}</a>
                {:else}
                  <span class="name">{item.title ?? item.ref}</span>
                {/if}
                {#if item.appliedAt && release.status === "published"}<span class="small c-muted">Aplicado {ago(item.appliedAt)}</span>{/if}
              </div>
              {#if editable}
                <Button size="sm" variant="ghost" disabled={working} onclick={() => remove(item)} ariaLabel={`Quitar «${item.title ?? item.ref}» del lanzamiento`}>Quitar</Button>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}

      {#if editable}
        <div class="add">
          <Field label="Añadir un artículo">
            <div class="add-row">
              <div class="grow">
                <Combobox bind:value={postId} loadOptions={(q) => findPosts(q)} minChars={1} placeholder="Busca por título" emptyText="Ningún artículo con ese título" loadingText="Buscando…" />
              </div>
              <div class="action">
                <Select
                bind:value={postAction}
                ariaLabel="Qué le pasa al publicar"
                options={POST_ACTIONS}
                />
              </div>
              <Button variant="secondary" disabled={!postId || working} onclick={addPost}>Añadir</Button>
            </div>
          </Field>

          {#if release.game && !hasPatchChange}
            <div class="c-row patch">
              {#if release.patch}
                <Button size="sm" variant="ghost" disabled={working} onclick={addPatch}>Añadir: {gameTitle} pasa al parche {release.patch}</Button>
              {/if}
              {#if editingPatch}
                <Input bind:value={patchDraft} ariaLabel="Parche" placeholder="2.4" />
                <Button size="sm" onclick={savePatch}>Guardar</Button>
              {:else}
                <Button size="sm" variant="ghost" onclick={() => ((patchDraft = release!.patch ?? ""), (editingPatch = true))}>
                  {release.patch ? "Cambiar el parche" : "Poner el parche"}
                </Button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </section>

    {#if editable}
      <div class="danger">
        <Button variant="ghost" size="sm" disabled={working} onclick={() => (confirmDelete = true)}>Borrar el lanzamiento</Button>
      </div>
    {/if}
  {/if}
</div>

<Dialog bind:open={scheduling} title="Programar el lanzamiento" description="Todo sale a esa hora, a la vez. Kitsuden lo comprueba cada minuto." size="sm">
  <Field label="Fecha y hora">
    <Input type="datetime-local" bind:value={scheduleAt} />
  </Field>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (scheduling = false)}>Cancelar</Button>
    <Button disabled={!scheduleAt} onclick={schedule}>Programar</Button>
  {/snippet}
</Dialog>

<ConfirmDialog
  bind:open={confirmPublish}
  title="¿Publicar ahora?"
  description={`Salen ${items.length === 1 ? "1 cambio" : `${items.length} cambios`} a la vez. Si uno falla, no sale ninguno y te decimos cuál fue.`}
  confirmLabel="Publicar ahora"
  cancelLabel="Cancelar"
  variant="primary"
  onConfirm={publish}
/>

<ConfirmDialog
  bind:open={confirmRevert}
  title="¿Deshacer el lanzamiento?"
  description="Cada cambio vuelve a como estaba antes de publicar. Lo que ya salió de la web, como un correo a los suscriptores, no se puede recuperar."
  confirmLabel="Deshacer"
  cancelLabel="Cancelar"
  variant="danger"
  onConfirm={revert}
/>

<ConfirmDialog
  bind:open={confirmDelete}
  title="¿Borrar el lanzamiento?"
  description="Se borra el lanzamiento, no los artículos: siguen como están."
  confirmLabel="Borrar"
  cancelLabel="Cancelar"
  variant="danger"
  onConfirm={remove_}
/>

<style>
  .block {
    margin-top: 0.5rem;
    padding: 1rem 1.25rem;
  }
  .block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .block-title {
    font-size: 1rem;
    font-weight: 600;
    margin: 0 0 0.5rem;
  }
  ol.c-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 0;
  }
  .row.failed {
    box-shadow: inset 3px 0 0 rgb(var(--ta-danger));
    padding-left: 0.75rem;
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
  .add {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid rgb(var(--ta-border));
    display: grid;
    gap: 0.75rem;
  }
  .add-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 10rem auto;
    gap: 0.5rem;
    align-items: center;
  }
  @media (max-width: 40rem) {
    .add-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .add-row .grow {
      grid-column: 1 / -1;
    }
  }
  .patch {
    flex-wrap: wrap;
  }
  .danger {
    margin-top: 1.5rem;
    display: flex;
    justify-content: flex-end;
  }
</style>
