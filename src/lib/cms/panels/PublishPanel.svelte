<!--
  Publicación: status, when it goes out, when it is planned, the template, the address and the
  comments, plus the review (advice, never a lock: publishing does not need approval, question 5).
  Access, email and game patch are kon-blog 2.4.0 fields; on an older kon-blog the sections say
  what is missing instead of offering choices that would not be saved. The version for the patch
  (kon-blog 2.7.0) is offered on a published post only: it goes out with a «Día de parche» release.
-->
<script lang="ts">
  import { Alert, Badge, Button, Checkbox, Field, Input, Select, Switch, toast } from "tallao";

  import type { CmsApi } from "#lib/api/client.ts";
  import type { Access, EmailMode, Newsletter, Release, Tier } from "#lib/api/types.ts";

  import type { Draft } from "../draft.svelte.ts";
  import { ago, dateTime, fromLocalInput, REVIEW, STATUS, toLocalInput } from "../format.ts";
  import { canEdit } from "../releases.ts";

  let { draft, api, onreview }: { draft: Draft; api: CmsApi; onreview: () => void } = $props();

  const post = $derived(draft.post!);
  let busy = $state(false);
  let message = $state("");

  // Plans and newsletters, read once: an empty list means the kon is missing or says no.
  let tiers = $state<Tier[]>([]);
  let newsletters = $state<Newsletter[]>([]);
  $effect(() => {
    if (!draft.supports24) return;
    api.tiers().then((t) => (tiers = t));
    api.newsletters().then((n) => (newsletters = n));
  });

  const ACCESS: { value: Access; label: string; hint: string }[] = [
    { value: "public", label: "Todo el mundo", hint: "Se lee entero sin cuenta." },
    { value: "members", label: "Miembros", hint: "Hasta el muro, todos; el resto, con una cuenta gratis." },
    { value: "paid", label: "De pago", hint: "Hasta el muro, todos; el resto, solo quien paga." },
  ];
  const EMAIL: { value: string; label: string }[] = [
    { value: "", label: "Como siempre (la primera newsletter)" },
    { value: "web_and_email", label: "En la web y por correo" },
    { value: "email_only", label: "Solo por correo" },
    { value: "none", label: "Solo en la web" },
  ];

  function toggleTier(id: string, on: boolean) {
    const now = new Set(draft.accessTierIds ?? []);
    if (on) now.add(id);
    else now.delete(id);
    draft.accessTierIds = now.size ? [...now] : null;
    draft.touch();
  }

  // Updating a published post skips the pre-publish checks, so the panel says it too.
  const hasWall = $derived((draft.doc.content ?? []).some((n) => n.type === "card" && n.attrs?.kind === "paywall"));

  let testing = $state(false);
  async function emailTest() {
    testing = true;
    try {
      if (draft.state === "dirty") await draft.save();
      await api.emailTest(draft.id);
      toast.success("Prueba enviada a tu correo");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar la prueba.");
    } finally {
      testing = false;
    }
  }

  // ── The version for the patch (kon-blog 2.7.0) ─────────────────────────
  /** Releases that still take changes, and whether this core applies a pending version in one. */
  let openReleases = $state<Release[]>([]);
  let releasesApply = $state(false);
  let releaseId = $state("");
  let pendingBusy = $state(false);
  let confirmDiscard = $state(false);
  $effect(() => {
    if (!draft.supportsPending || post.status !== "published") return;
    api
      .releaseKinds()
      .then((kinds) => {
        releasesApply = kinds.some((k) => k.kind === "blog:post" && k.actions.includes("apply-pending"));
        return releasesApply ? api.releases({}) : [];
      })
      .then((list) => {
        openReleases = list.filter((r) => canEdit(r));
        if (!openReleases.some((r) => r.id === releaseId)) releaseId = openReleases[0]?.id ?? "";
      })
      .catch(() => {
        releasesApply = false;
      });
  });

  async function pendingAct(run: () => Promise<unknown>, done?: string) {
    pendingBusy = true;
    try {
      await run();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kitsuden no lo aceptó.");
    } finally {
      pendingBusy = false;
    }
  }

  async function addToRelease() {
    const r = openReleases.find((x) => x.id === releaseId);
    if (!r) return;
    await pendingAct(async () => {
      if (draft.target === "pending" && draft.state === "dirty" && !(await draft.savePending())) throw new Error(draft.saveError || "No se pudo guardar la versión del parche.");
      await api.addReleaseItem(r.id, { kind: "blog:post", ref: draft.id, action: "apply-pending" });
    }, `Sale con «${r.name}»`);
  }

  async function review(kind: "request" | "approve" | "changes") {
    busy = true;
    message = "";
    try {
      if (kind === "request") {
        if (draft.state === "dirty") await draft.save();
        await api.requestReview(draft.id);
        message = "Revisión pedida. Aparece en «Por revisar».";
      } else if (kind === "approve") {
        await api.approveReview(draft.id);
        message = "Aprobado.";
      } else {
        await api.requestChanges(draft.id);
        message = "Has pedido cambios. Escribe en Notas qué hay que cambiar.";
      }
      onreview();
    } catch (e) {
      message = e instanceof Error ? e.message : "No se pudo.";
    } finally {
      busy = false;
    }
  }
</script>

<div class="c-stack">
  <section class="c-stack" aria-labelledby="p-state">
    <h3 id="p-state">Estado</h3>
    <div class="c-row">
      <Badge variant={STATUS[post.status].variant} dot>{STATUS[post.status].label}</Badge>
      {#if post.status === "published"}<span class="c-muted small">desde el {dateTime(post.publishedAt)}</span>{/if}
      {#if post.status === "scheduled"}<span class="c-muted small">sale el {dateTime(post.publishedAt)}</span>{/if}
    </div>
    {#if post.status === "draft"}
      <Field label="Fecha prevista" hint="Solo para el calendario: no publica nada.">
        <Input
          type="datetime-local"
          value={toLocalInput(draft.plannedAt)}
          disabled={draft.readOnly}
          oninput={(e: Event) => {
            draft.plannedAt = fromLocalInput((e.currentTarget as HTMLInputElement).value);
            draft.touch();
          }}
        />
      </Field>
    {/if}
    {#if post.status === "published" || post.status === "scheduled"}
      <Button size="sm" variant="secondary" disabled={draft.readOnly} onclick={() => draft.unpublish()}>
        {post.status === "published" ? "Volver a borrador" : "Desprogramar"}
      </Button>
    {/if}
  </section>

  {#if draft.supportsPending && post.status === "published"}
    <section class="c-stack" aria-labelledby="p-pending">
      <h3 id="p-pending">Versión para el parche</h3>
      {#if draft.target === "pending"}
        <p class="small">La estás escribiendo. Los lectores siguen viendo el texto publicado hasta que salga el lanzamiento.</p>
      {:else if draft.pending}
        <p class="small c-muted">
          Guardada {ago(draft.pending.savedAt)}{draft.pending.writer ? ` por ${draft.pending.writer.name}` : ""}.
        </p>
      {:else}
        <p class="small c-muted">Escribe el texto del próximo parche sin tocar lo que se lee ahora. Sale con un lanzamiento de Día de parche.</p>
      {/if}
      {#if draft.pending?.stale && draft.target !== "pending"}
        <Alert variant="warning">Alguien ha guardado el artículo después de esta versión. Al salir, la versión del parche lo sustituye entero: revísala antes.</Alert>
      {/if}
      <div class="c-row">
        {#if draft.target === "pending"}
          <Button size="sm" variant="secondary" loading={pendingBusy} onclick={() => pendingAct(() => draft.leavePending())}>Volver al texto publicado</Button>
        {:else}
          <Button size="sm" variant="secondary" loading={pendingBusy} disabled={draft.readOnly} onclick={() => pendingAct(() => draft.editPending())}>
            {draft.pending ? "Seguir con la versión del parche" : "Escribir para el parche"}
          </Button>
        {/if}
        {#if draft.pending}
          {#if confirmDiscard}
            <Button size="sm" variant="ghost" loading={pendingBusy} onclick={() => pendingAct(() => draft.discardPending(), "Versión del parche descartada").then(() => (confirmDiscard = false))}>Sí, descartarla</Button>
            <Button size="sm" variant="ghost" onclick={() => (confirmDiscard = false)}>No</Button>
          {:else}
            <Button size="sm" variant="ghost" disabled={draft.readOnly} onclick={() => (confirmDiscard = true)}>Descartar</Button>
          {/if}
        {/if}
      </div>
      {#if draft.pending}
        {#if !releasesApply}
          <p class="small c-muted">Este Kitsuden no aplica versiones en sus lanzamientos todavía.</p>
        {:else if openReleases.length}
          <div class="c-row release">
            <Select bind:value={releaseId} ariaLabel="Lanzamiento" options={openReleases.map((r) => ({ value: r.id, label: r.name }))} />
            <Button size="sm" variant="secondary" loading={pendingBusy} onclick={addToRelease}>Que salga con este</Button>
          </div>
        {:else}
          <p class="small c-muted">No hay ningún lanzamiento abierto. Crea uno en Día de parche y añade este artículo.</p>
        {/if}
      {/if}
    </section>
  {/if}

  <section class="c-stack" aria-labelledby="p-review">
    <h3 id="p-review">Revisión</h3>
    <div class="c-row">
      {#if post.reviewState && REVIEW[post.reviewState]}
        <Badge variant={REVIEW[post.reviewState]!.variant}>{REVIEW[post.reviewState]!.label}</Badge>
      {:else}
        <span class="c-muted small">Nadie la ha pedido. Publicar no necesita aprobación.</span>
      {/if}
    </div>
    <div class="c-row">
      {#if post.reviewState !== "requested"}
        <Button size="sm" variant="secondary" loading={busy} disabled={draft.readOnly} onclick={() => review("request")}>Pedir revisión</Button>
      {:else}
        <Button size="sm" variant="secondary" loading={busy} onclick={() => review("approve")}>Aprobar</Button>
        <Button size="sm" variant="ghost" loading={busy} onclick={() => review("changes")}>Pedir cambios</Button>
      {/if}
    </div>
    {#if message}<p class="small c-dim" role="status">{message}</p>{/if}
  </section>

  <section class="c-stack" aria-labelledby="p-shape">
    <h3 id="p-shape">Forma</h3>
    <Field label="Plantilla de la web" hint="«Pasos» numera los títulos y añade un índice.">
      <Select
        bind:value={draft.layout}
        disabled={draft.readOnly}
        onchange={() => draft.touch()}
        options={[
          { value: "article", label: "Artículo" },
          { value: "tips", label: "Pasos (guía numerada)" },
        ]}
      />
    </Field>
    <Field label="Dirección" hint="La parte final de la URL. Cambiarla en un artículo publicado rompe los enlaces que ya existan.">
      <Input bind:value={draft.slug} class="c-mono" disabled={draft.readOnly} oninput={() => draft.touch()} />
    </Field>
    {#if draft.supports24 && (post.gameIds?.length ?? 0) > 0}
      <Field label="Parche del juego" hint="La versión para la que está escrito. Si el juego cambia de versión, el artículo avisa.">
        <Input bind:value={draft.gamePatch} placeholder="2.1" class="c-mono" disabled={draft.readOnly} oninput={() => draft.touch()} />
      </Field>
    {/if}
    <Switch bind:checked={draft.commentsEnabled} disabled={draft.readOnly} label="Comentarios abiertos" onchange={() => draft.touch()} />
  </section>

  <section class="c-stack" aria-labelledby="p-access">
    <h3 id="p-access">Quién puede leerlo</h3>
    {#if draft.supports24}
      <div class="c-stack choices" role="radiogroup" aria-labelledby="p-access">
        {#each ACCESS as a (a.value)}
          <label class="choice">
            <input
              type="radio"
              name="access"
              value={a.value}
              checked={draft.access === a.value}
              disabled={draft.readOnly}
              onchange={() => {
                draft.access = a.value;
                draft.touch();
              }}
            />
            <span><strong>{a.label}</strong><span class="small c-muted">{a.hint}</span></span>
          </label>
        {/each}
      </div>
      {#if draft.access === "paid" && tiers.length > 1}
        <fieldset class="c-stack tiers">
          <legend class="small">Qué planes lo abren: los marcados y los superiores. Sin marcar, cualquier plan de pago.</legend>
          {#each tiers as t (t.id)}
            <Checkbox checked={draft.accessTierIds?.includes(t.id) ?? false} label={t.name} disabled={draft.readOnly} onchange={(v: boolean) => toggleTier(t.id, v)} />
          {/each}
        </fieldset>
      {/if}
      {#if draft.access !== "public" && !hasWall}
        <Alert variant="warning">
          Sin muro, quien no {draft.access === "paid" ? "pague" : "tenga cuenta"} solo verá el extracto. Pon la tarjeta «Muro de pago» donde acaba la parte libre (escribe / muro).
        </Alert>
      {:else if draft.access === "public" && hasWall}
        <p class="small c-muted">El muro de pago no tiene efecto mientras el artículo sea público.</p>
      {/if}
    {:else}
      <p class="small c-muted">Todos los artículos son públicos. Elegir «miembros» o «de pago» necesita kon-blog 2.4.0 en este Kitsuden.</p>
    {/if}
  </section>

  <section class="c-stack" aria-labelledby="p-email">
    <h3 id="p-email">Correo</h3>
    {#if draft.supports24}
      <Field label="Al publicar">
        <Select
          value={draft.emailMode ?? ""}
          disabled={draft.readOnly}
          options={EMAIL}
          onchange={(e: Event) => {
            const v = (e.currentTarget as HTMLSelectElement).value;
            draft.emailMode = v ? (v as EmailMode) : null;
            draft.touch();
          }}
        />
      </Field>
      {#if (draft.emailMode === "web_and_email" || draft.emailMode === "email_only") && newsletters.length > 1}
        <Field label="Newsletter">
          <Select
            value={draft.emailNewsletterId ?? ""}
            disabled={draft.readOnly}
            options={[{ value: "", label: "La primera" }, ...newsletters.map((n) => ({ value: n.id, label: n.name }))]}
            onchange={(e: Event) => {
              draft.emailNewsletterId = (e.currentTarget as HTMLSelectElement).value || null;
              draft.touch();
            }}
          />
        </Field>
      {/if}
      {#if post.status === "published" && draft.emailMode !== "email_only"}
        <p class="small c-muted">Ya está publicado: cambiar esto no lo vuelve a enviar.</p>
      {/if}
      <Button size="sm" variant="secondary" loading={testing} disabled={draft.readOnly} onclick={emailTest}>Enviarme una prueba</Button>
      {#if draft.access !== "public"}
        <p class="small c-muted">Por correo se envía el extracto con un enlace, no el artículo entero.</p>
      {/if}
    {:else}
      <p class="small c-muted">Al publicar se envía a la primera newsletter, si está instalada. Elegir lista, «solo por correo» y la prueba necesitan kon-blog 2.4.0.</p>
    {/if}
  </section>
</div>

<style>
  h3 {
    margin: 0;
    font-size: 0.875rem;
  }
  .small {
    font-size: 0.8125rem;
    margin: 0;
  }
  .choices {
    gap: 0.25rem;
  }
  .choice {
    display: flex;
    gap: 0.625rem;
    align-items: flex-start;
    padding: 0.5rem 0.625rem;
    min-height: 2.75rem;
    border-radius: var(--ta-radius);
    cursor: pointer;
  }
  .choice:hover {
    background: rgb(var(--ta-subtle));
  }
  .choice:has(input:checked) {
    background: rgb(var(--ta-accent) / 0.1);
  }
  .choice input {
    margin-top: 0.25rem;
    accent-color: rgb(var(--ta-accent));
  }
  .choice > span {
    display: grid;
    gap: 0.125rem;
  }
  .release {
    flex-wrap: nowrap;
  }
  .release :global(select) {
    min-width: 0;
  }
  .tiers {
    border: 0;
    padding: 0;
    margin: 0;
  }
  .tiers legend {
    margin-bottom: 0.25rem;
  }
  section + section {
    padding-top: 0.75rem;
    border-top: 1px solid rgb(var(--ta-border) / 0.7);
  }
</style>
