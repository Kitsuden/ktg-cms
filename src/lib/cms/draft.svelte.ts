/**
 * One article open in the editor: the server's copy, what is being written, and the editorial
 * rules around it (kon-blog 2.3.0):
 *
 * - **Saving** sends `expectedUpdatedAt`: when someone saved after this copy was opened, kon-blog
 *   answers 409 and writes nothing; the page asks what to do (`conflict`).
 * - **Autosave** goes to the server (`PUT /:id/autosave`) a few seconds after the last change, so
 *   the text survives a closed tab or another device. On open, a newer autosave is offered back;
 *   `stale` says the post was saved after it started.
 * - **The lock** (`PUT /:id/lock`, 120 s) is taken on open and renewed every minute. Held by
 *   someone else, the article opens read-only, with «Tomar el relevo».
 * - **Warnings** of a save (`unknown-block-type`) mark the cards the site cannot draw.
 * - **The patch version** (kon-blog 2.7.0, `PUT /:id/pending`): on a published post the person can
 *   write the text for the next patch instead (`target = "pending"`). Then every save and autosave
 *   goes to the pending version, never to the post: readers keep the published text until a
 *   release applies it (`apply-pending`).
 */
import { untrack } from "svelte";
import type { EditorDoc } from "tallao/editor";

import type { CmsApi } from "#lib/api/client.ts";
import {
  ApiError,
  type Access,
  type Autosave,
  type AutosaveSnapshot,
  type EmailMode,
  type Layout,
  type LockState,
  type PendingVersion,
  type Post,
  type PostInput,
} from "#lib/api/types.ts";

import { openBlocks, saveBlocks, type Anchors, type Stretch } from "./blocks.ts";
import { TEMPLATE_BY_ID } from "./templates.ts";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
/** What saving writes: the post, or its version for the next patch (kon-blog 2.7.0). */
export type SaveTarget = "post" | "pending";

const AUTOSAVE_MS = 4000;
const LOCK_RENEW_MS = 60_000;

export class Draft {
  post = $state<Post | null>(null);
  loadError = $state("");

  title = $state("");
  excerpt = $state("");
  metaTitle = $state("");
  metaDescription = $state("");
  slug = $state("");
  layout = $state<Layout>("article");
  commentsEnabled = $state(true);
  plannedAt = $state<string | null>(null);
  /** kon-blog 2.4.0 fields. `supports24` is false on an older kon-blog: they are not sent. */
  access = $state<Access>("public");
  accessTierIds = $state<string[] | null>(null);
  emailMode = $state<EmailMode | null>(null);
  emailNewsletterId = $state<string | null>(null);
  gamePatch = $state("");
  supports24 = $state(false);
  doc = $state<EditorDoc>({ type: "doc", content: [{ type: "paragraph" }] });
  /** Bumped when the document is replaced from outside (a restore, the raw mode): remounts the editor. */
  version = $state(0);
  legacy = $state(false);

  state = $state<SaveState>("idle");
  savedAt = $state<number | null>(null);
  autosavedAt = $state<number | null>(null);
  saveError = $state("");
  /** A newer autosave than the post, offered on open. */
  recovery = $state<Autosave | null>(null);
  /** Someone saved after this copy was opened (409 with currentUpdatedAt). */
  conflict = $state(false);
  lock = $state<LockState | null>(null);
  lockedBy = $state<string | null>(null);
  /** Who holds the lock when it is someone else: presence names them by it. */
  lockHolder = $state<{ id: string; name: string } | null>(null);
  warned = $state<Set<string>>(new Set());
  /** The post's version for the patch, as the server has it; null when there is none. */
  pending = $state<PendingVersion | null>(null);
  /** This kon-blog keeps patch versions (2.6.0). */
  supportsPending = $state(false);
  target = $state<SaveTarget>("post");

  #stretches: Stretch[] = [];
  /** Where the blocks last sent to the server (saved or autosaved) start in the editor. */
  #anchors: Anchors = {};
  #autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  #lockTimer: ReturnType<typeof setInterval> | null = null;
  #ready = false;

  constructor(
    readonly api: CmsApi,
    readonly id: string,
  ) {}

  get readOnly() {
    return this.lockedBy !== null;
  }

  async open(template?: string | null) {
    try {
      const post = await this.api.getPost(this.id);
      await this.#take(post);
      const fresh = !post.blocks?.length && !(typeof post.content === "string" && post.content.trim());
      const t = template ? TEMPLATE_BY_ID.get(template) : null;
      if (fresh && t) {
        this.doc = t.doc();
        this.version++;
        this.state = "dirty";
      }
      await this.#acquire(false);
      try {
        const a = await this.api.getAutosave(this.id);
        if (a && a.snapshot && (!post.updatedAt || new Date(a.savedAt) > new Date(post.updatedAt))) this.recovery = a;
      } catch {
        // No autosave to offer.
      }
      await this.refreshPending();
      this.#ready = true;
    } catch (e) {
      this.loadError = e instanceof ApiError && e.status === 404 ? "Este artículo no existe o lo han borrado." : e instanceof Error ? e.message : "No se pudo abrir el artículo.";
    }
  }

  async #take(post: Post) {
    this.post = post;
    this.title = post.title;
    this.excerpt = post.excerpt ?? "";
    this.metaTitle = post.metaTitle ?? "";
    this.metaDescription = post.metaDescription ?? "";
    this.slug = post.slug;
    this.layout = post.layout === "tips" ? "tips" : "article";
    this.commentsEnabled = post.commentsEnabled !== false;
    this.plannedAt = post.plannedAt ?? null;
    // kon-blog 2.4.0 returns `access` on every read; without it, the fields do not exist yet.
    this.supports24 = typeof post.access === "string";
    this.access = post.access ?? "public";
    this.accessTierIds = post.accessTierIds ?? null;
    this.emailMode = post.emailMode ?? null;
    this.emailNewsletterId = post.emailNewsletterId ?? null;
    this.gamePatch = post.gamePatch ?? "";
    const opened = await openBlocks(post.blocks, post.content);
    this.doc = opened.doc;
    this.#stretches = opened.stretches;
    this.#anchors = opened.anchors;
    this.legacy = opened.legacy;
    this.version++;
    this.state = "idle";
  }

  /** Anything the person changed: the page calls it from the fields and the editor. */
  touch() {
    if (!this.#ready || this.readOnly) return;
    this.state = "dirty";
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    this.#autosaveTimer = setTimeout(() => this.autosave(), AUTOSAVE_MS);
  }

  #body(): PostInput {
    const { blocks, stretches, anchors } = saveBlocks(this.doc, this.#stretches);
    this.#pending = stretches;
    this.#anchors = anchors;
    return {
      title: this.title.trim() || "Sin título",
      excerpt: this.excerpt,
      metaTitle: this.metaTitle,
      metaDescription: this.metaDescription,
      slug: this.slug,
      layout: this.layout,
      commentsEnabled: this.commentsEnabled,
      plannedAt: this.plannedAt,
      blocks,
      // The body is the blocks; an old body in `content` was moved into them on open.
      ...(this.legacy ? { content: "" } : {}),
      ...(this.supports24
        ? {
            access: this.access,
            accessTierIds: this.access === "paid" && this.accessTierIds?.length ? this.accessTierIds : null,
            emailMode: this.emailMode,
            emailNewsletterId: this.emailMode && this.emailMode !== "none" ? this.emailNewsletterId : null,
            gamePatch: this.gamePatch.trim() || null,
          }
        : {}),
    };
  }
  #pending: Stretch[] = [];

  /**
   * The index in `doc.content` where the block with this id starts, as the server last got it
   * (the preview draws those blocks). Undefined for an id this copy never sent.
   */
  indexOfBlock(id: string): number | undefined {
    return Object.hasOwn(this.#anchors, id) ? this.#anchors[id] : undefined;
  }

  /**
   * Sends what is not saved yet to the server's autosave now, for a preview that shows it. Never
   * saves the post: on a published post a save is what readers see. True when the server has it.
   */
  async flush(): Promise<boolean> {
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    if (this.state !== "dirty") return true;
    return this.autosave();
  }

  /** The editorial fields on screen, as an autosave or a pending version takes them. */
  #snapshot(): AutosaveSnapshot {
    const b = this.#body();
    return {
      title: b.title,
      excerpt: b.excerpt ?? null,
      metaTitle: b.metaTitle?.slice(0, 70) ?? null,
      metaDescription: b.metaDescription?.slice(0, 170) ?? null,
      blocks: b.blocks,
      layout: b.layout,
      ...(this.post?.updatedAt ? { baseUpdatedAt: new Date(this.post.updatedAt).toISOString() } : {}),
    };
  }

  /** True when the server has the autosave (or there was nothing to send). */
  async autosave(): Promise<boolean> {
    if (this.state !== "dirty" || this.readOnly) return this.state !== "dirty";
    if (this.target === "pending") return this.savePending();
    try {
      await this.api.saveAutosave(this.id, this.#snapshot());
      this.autosavedAt = Date.now();
      return true;
    } catch {
      // The next change tries again; Save still works.
      return false;
    }
  }

  // ── The version for the patch (kon-blog 2.7.0) ────────────────────────────

  /** Reads the pending version again; an older kon-blog has none and the screens hide it. */
  async refreshPending() {
    try {
      const v = await this.api.getPending(this.id);
      this.supportsPending = v !== undefined;
      this.pending = v ?? null;
    } catch {
      // Not readable now: the post still opens.
    }
  }

  /** Writes what is on screen as the pending version. Never touches the post. */
  async savePending(): Promise<boolean> {
    if (this.readOnly || !this.post) return false;
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    this.state = "saving";
    this.saveError = "";
    try {
      await this.api.savePending(this.id, this.#snapshot());
      this.#stretches = this.#pending;
      this.state = "saved";
      this.savedAt = Date.now();
      await this.refreshPending();
      return true;
    } catch (e) {
      this.state = "error";
      this.saveError = e instanceof Error ? e.message : "No se pudo guardar la versión del parche.";
      return false;
    }
  }

  /**
   * From now on, saving writes the version for the patch. With one on the server, it replaces
   * what is on screen; without one, the text on screen becomes its start.
   */
  async editPending() {
    if (!this.supportsPending || this.readOnly) return;
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    await this.refreshPending();
    const v = this.pending;
    this.target = "pending";
    if (v) {
      await this.#apply(v.snapshot, true);
      this.state = "idle";
    } else {
      this.state = "dirty";
      await this.savePending();
    }
  }

  /** Back to the published text; the pending version stays on the server, saved first. */
  async leavePending() {
    if (this.target !== "pending") return;
    if (this.state === "dirty" && !(await this.savePending())) return;
    this.target = "post";
    await this.reload();
  }

  /** Throws the pending version away (and goes back to the published text if it was open). */
  async discardPending() {
    await this.api.discardPending(this.id);
    this.pending = null;
    if (this.target === "pending") {
      this.target = "post";
      await this.reload();
    }
  }

  /**
   * Saves a revision. `force` overwrites someone else's save (after the person chose to).
   * Returns false when nothing was written.
   */
  async save(force = false, extra: PostInput = {}): Promise<boolean> {
    if (this.target === "pending") {
      if (Object.keys(extra).length) {
        this.saveError = "Estás escribiendo la versión del parche: vuelve al texto publicado para cambiar el estado.";
        return false;
      }
      return this.savePending();
    }
    if (this.readOnly || !this.post) return false;
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    this.state = "saving";
    this.saveError = "";
    try {
      const body = { ...this.#body(), ...extra };
      if (!force && this.post.updatedAt) body.expectedUpdatedAt = new Date(this.post.updatedAt).toISOString();
      const saved = await this.api.updatePost(this.id, body);
      this.#stretches = this.#pending;
      this.post = { ...this.post, ...saved };
      this.legacy = false;
      this.slug = saved.slug ?? this.slug;
      this.warned = new Set((saved.warnings ?? []).flatMap((w) => w.blockIds));
      this.conflict = false;
      this.recovery = null;
      this.state = "saved";
      this.savedAt = Date.now();
      return true;
    } catch (e) {
      this.state = "error";
      if (e instanceof ApiError && e.conflict) this.conflict = true;
      else if (e instanceof ApiError && e.locked) {
        this.lockedBy = e.locked.name ?? "Otra persona";
        this.lockHolder = e.locked.id && e.locked.name ? { id: e.locked.id, name: e.locked.name } : null;
        this.saveError = `${this.lockedBy} ha tomado el relevo de este artículo. Copia lo que te haga falta: ya no puedes guardar.`;
      } else this.saveError = e instanceof Error ? e.message : "No se pudo guardar.";
      return false;
    }
  }

  async publish(): Promise<boolean> {
    if (this.target === "pending") return false;
    if (!(await this.save())) return false;
    try {
      const p = await this.api.publishPost(this.id);
      this.post = { ...this.post!, ...p };
      return true;
    } catch (e) {
      this.saveError = e instanceof ApiError && e.status === 202 ? "Publicar necesita la aprobación de una persona: queda pendiente." : e instanceof Error ? e.message : "No se pudo publicar.";
      return false;
    }
  }

  async schedule(when: string): Promise<boolean> {
    if (this.target === "pending") return false;
    if (!(await this.save())) return false;
    try {
      const p = await this.api.schedulePost(this.id, when);
      this.post = { ...this.post!, ...p };
      return true;
    } catch (e) {
      this.saveError = e instanceof Error ? e.message : "No se pudo programar.";
      return false;
    }
  }

  /** Back to draft: unschedules or unpublishes (status draft, no date). */
  async unpublish(): Promise<boolean> {
    return this.save(false, { status: "draft", publishedAt: null });
  }

  /** The newer autosave replaces what is on screen; it is saved for real with the next Save. */
  async recover() {
    const a = this.recovery;
    if (!a) return;
    await this.#apply(a.snapshot);
    this.recovery = null;
    this.state = "dirty";
  }

  /**
   * Puts a snapshot's fields on screen. `own`: the blocks become this copy's own (a pending
   * version is saved from them); a recovered autosave keeps the post's, as it always did.
   */
  async #apply(s: AutosaveSnapshot, own = false) {
    if (s.title !== undefined) this.title = s.title;
    if (s.excerpt !== undefined) this.excerpt = s.excerpt ?? "";
    if (s.metaTitle !== undefined) this.metaTitle = s.metaTitle ?? "";
    if (s.metaDescription !== undefined) this.metaDescription = s.metaDescription ?? "";
    if (s.layout) this.layout = s.layout;
    if (s.blocks) {
      const opened = await openBlocks(s.blocks);
      this.doc = opened.doc;
      if (own) {
        this.#stretches = opened.stretches;
        this.#anchors = opened.anchors;
      }
      this.version++;
    }
  }

  async discardRecovery() {
    this.recovery = null;
    try {
      await this.api.discardAutosave(this.id);
    } catch {
      // It stays on the server; it will be offered again.
    }
  }

  /** After a conflict: reload the server's copy (what was written here is lost). */
  async reload() {
    const post = await this.api.getPost(this.id);
    await this.#take(post);
    this.conflict = false;
  }

  async restored(post: Post) {
    await this.#take(post);
  }

  /** Replaces the document (raw mode, a restore of the text only). */
  replaceDoc(doc: EditorDoc) {
    this.doc = doc;
    this.version++;
    this.touch();
  }

  async #acquire(takeOver: boolean) {
    try {
      this.lock = await this.api.acquireLock(this.id, takeOver);
      this.lockedBy = null;
      this.lockHolder = null;
      if (!this.#lockTimer) {
        this.#lockTimer = setInterval(() => {
          untrack(() => {
            if (!this.lockedBy) this.#acquire(false);
          });
        }, LOCK_RENEW_MS);
      }
    } catch (e) {
      if (e instanceof ApiError && e.locked) {
        this.lockedBy = e.locked.name ?? "Otra persona";
        this.lockHolder = e.locked.id && e.locked.name ? { id: e.locked.id, name: e.locked.name } : null;
      }
      // Any other failure: the article stays editable; kon-blog still guards each save.
    }
  }

  takeOver() {
    return this.#acquire(true);
  }

  async close() {
    if (this.#autosaveTimer) clearTimeout(this.#autosaveTimer);
    if (this.#lockTimer) clearInterval(this.#lockTimer);
    if (this.state === "dirty") await this.autosave();
    if (!this.lockedBy) {
      try {
        await this.api.releaseLock(this.id);
      } catch {
        // It expires by itself in two minutes.
      }
    }
  }
}
