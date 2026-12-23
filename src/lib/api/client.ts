/**
 * Everything the app asks Kitsuden, as one interface with two implementations: `httpApi` over the
 * app's own proxy (hooks.server.ts) and `demoApi` in memory (demo.ts). Every route here exists in
 * kon-blog 2.3.0 or the core; the comment on each method names it.
 */
import type {
  AiStatus,
  AiTranslation,
  Autosave,
  AssistResult,
  AssistTask,
  AutosaveSnapshot,
  PendingVersion,
  BlockTypeSpec,
  CalendarEntry,
  Game,
  GlossaryEntry,
  LockState,
  MediaChanges,
  MediaItem,
  Newsletter,
  Note,
  Page,
  PickItem,
  Post,
  PostInput,
  PostRow,
  PostSummary,
  PreviewLink,
  RemoteOption,
  RemoteSource,
  Release,
  ReleaseFields,
  ReleaseItem,
  ReleaseKind,
  ReleaseStatus,
  ReleaseWithItems,
  Tier,
  Revision,
  RevisionSummary,
  SeoCheck,
  Session,
  TranslationList,
} from "./types.ts";
import { ApiError } from "./types.ts";
import { realtimeUrl, watchPresenceSocket, type PresenceListener } from "./presence.ts";

export interface ListQuery {
  site: Record<string, string>;
  status?: string;
  search?: string;
  locale?: string;
  page?: number;
  limit?: number;
}

export interface CmsApi {
  readonly live: boolean;
  // Account (core, better-auth)
  session(): Promise<Session | null>;
  signIn(login: string, password: string): Promise<{ twoFactor: boolean }>;
  verifyTotp(code: string): Promise<void>;
  signOut(): Promise<void>;
  // Posts (kon-blog)
  listPosts(q: ListQuery): Promise<Page<PostRow>>;
  getPost(id: string): Promise<Post>;
  /** `siteId` only tells the demo where the post goes; Kitsuden decides it by the first game. */
  createPost(body: PostInput, siteId?: string): Promise<Post>;
  updatePost(id: string, body: PostInput): Promise<Post>;
  deletePost(id: string): Promise<void>;
  publishPost(id: string): Promise<Post>;
  schedulePost(id: string, publishedAt: string): Promise<Post>;
  // Editorial
  getAutosave(id: string): Promise<Autosave | null>;
  saveAutosave(id: string, snapshot: AutosaveSnapshot): Promise<void>;
  discardAutosave(id: string): Promise<void>;
  listRevisions(id: string): Promise<RevisionSummary[]>;
  getRevision(id: string, revisionId: string): Promise<Revision>;
  restoreRevision(id: string, revisionId: string): Promise<Post>;
  /**
   * A preview link. `unsaved`: ask that it also show this person's unsaved work (kon-blog 2.5.0); an
   * older kon-blog rejects the field, and the link it then makes says `unsaved: false`.
   */
  createPreviewLink(id: string, options?: { unsaved?: boolean }): Promise<PreviewLink>;
  /**
   * The post's version for the patch (kon-blog 2.6.0). `undefined` when this kon-blog has none
   * (older than 2.6.0): the screens then do not offer it.
   */
  getPending(id: string): Promise<PendingVersion | null | undefined>;
  savePending(id: string, snapshot: AutosaveSnapshot): Promise<void>;
  discardPending(id: string): Promise<void>;
  translations(id: string, locales: string[]): Promise<TranslationList>;
  createTranslation(id: string, locale: string): Promise<Post>;
  markTranslationCurrent(id: string): Promise<void>;
  validateSeo(body: { title?: string; metaDescription?: string; excerpt?: string; content?: string }): Promise<SeoCheck>;
  // Workflow
  acquireLock(id: string, takeOver?: boolean): Promise<LockState>;
  lockState(id: string): Promise<LockState>;
  releaseLock(id: string): Promise<void>;
  notes(id: string): Promise<Note[]>;
  addNote(id: string, body: string): Promise<Note>;
  resolveNote(id: string, noteId: string, resolved: boolean): Promise<void>;
  deleteNote(id: string, noteId: string): Promise<void>;
  /**
   * Who else has the post open (the core's presence room `kon:blog:lock:<id>`, presence.ts), until
   * the returned function is called.
   */
  watchPresence(id: string, listener: PresenceListener): () => void;
  requestReview(id: string): Promise<void>;
  approveReview(id: string): Promise<void>;
  requestChanges(id: string, note?: string): Promise<void>;
  reviewQueue(state?: "requested" | "approved" | "changes_requested"): Promise<PostSummary[]>;
  calendar(site: Record<string, string>, from: Date, to: Date): Promise<CalendarEntry[]>;
  // Core and card sources
  media(search?: string): Promise<MediaItem[]>;
  upload(files: File[]): Promise<MediaItem[]>;
  updateMedia(id: string, changes: MediaChanges): Promise<MediaItem>;
  games(search: string): Promise<Game[]>;
  game(id: string): Promise<Game>;
  /** Replaces a game's glossary (null clears it). kon-games 2.6.0; staff only. */
  saveGlossary(id: string, glossary: GlossaryEntry[] | null): Promise<Game>;
  // Members and newsletter (kon-members, kon-newsletter): empty when the kon is not installed
  tiers(): Promise<Tier[]>;
  newsletters(): Promise<Newsletter[]>;
  emailTest(id: string): Promise<void>;
  tierLists(game?: string): Promise<PickItem[]>;
  /** The block types the core declares, with their fields (core #114). Empty on an older core. */
  blockTypes(): Promise<BlockTypeSpec[]>;
  /** The options of a `remote-select` field, from the list another kon answers. */
  remoteOptions(source: RemoteSource): Promise<RemoteOption[]>;
  maps(game?: string): Promise<PickItem[]>;
  // AI translation (kon-blog 2.5.0)
  /** Whether AI translation can run here; `null` when this kon-blog has none or it is not for this account. */
  aiStatus(): Promise<AiStatus | null>;
  translateWithAi(id: string, locale: string): Promise<AiTranslation>;
  /** Writing help (kon-blog 2.6.0): writes nothing; the editor keeps what the person picks. */
  assist(body: { task: AssistTask; text: string; locale: string; title?: string; postId?: string }): Promise<AssistResult>;
  // Content releases (the core's /api/releases): «Día de parche»
  releaseKinds(): Promise<ReleaseKind[]>;
  releases(q: { site?: string; status?: ReleaseStatus; game?: string }): Promise<Release[]>;
  release(id: string): Promise<ReleaseWithItems>;
  createRelease(fields: ReleaseFields & { name: string }): Promise<Release>;
  updateRelease(id: string, fields: ReleaseFields): Promise<Release>;
  deleteRelease(id: string): Promise<void>;
  addReleaseItem(id: string, item: { kind: string; ref: string; action: string; payload?: Record<string, unknown> }): Promise<ReleaseItem>;
  removeReleaseItem(id: string, itemId: string): Promise<void>;
  /** Publishes now. A failure is an ApiError 409 whose body carries the failed `release`. */
  publishRelease(id: string): Promise<Release>;
  revertRelease(id: string): Promise<Release>;
}

type Fetch = typeof fetch;

/** The message to show for a failed answer: the API's own words when it gave some. */
function messageOf(status: number, body: Record<string, unknown>): string {
  const err = body.error;
  if (typeof body.message === "string" && body.message) return body.message;
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string" && m) return m;
  }
  return `Kitsuden respondió ${status}`;
}

export function httpApi(base: string, fetcher: Fetch, onExpired: () => void): CmsApi {
  async function call<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | undefined>): Promise<T> {
    const url = new URL(`${base}${path}`, location.origin);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const init: RequestInit = { method, headers: { accept: "application/json" }, credentials: "same-origin" };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) {
      init.body = JSON.stringify(body);
      (init.headers as Record<string, string>)["content-type"] = "application/json";
    }
    let res: Response;
    try {
      res = await fetcher(url, init);
    } catch {
      throw new ApiError(0, "Sin conexión con KTG Web CMS. Revisa tu red y vuelve a intentarlo.");
    }
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = {};
    }
    if (res.status === 401 && !path.startsWith("/api/auth/")) onExpired();
    if (!res.ok) throw new ApiError(res.status, messageOf(res.status, json), json);
    return json as T;
  }

  const blog = (path = "") => `/api/blog${path}`;
  const id$ = (id: string) => encodeURIComponent(id);

  return {
    live: true,
    async session() {
      const s = await call<Session | null>("GET", "/api/auth/get-session");
      return s && s.user ? s : null;
    },
    async signIn(login, password) {
      const byEmail = login.includes("@");
      const r = await call<{ twoFactorRedirect?: boolean }>(
        "POST",
        byEmail ? "/api/auth/sign-in/email" : "/api/auth/sign-in/username",
        byEmail ? { email: login, password } : { username: login, password },
      );
      return { twoFactor: !!r.twoFactorRedirect };
    },
    async verifyTotp(code) {
      await call("POST", "/api/auth/two-factor/verify-totp", { code });
    },
    async signOut() {
      await call("POST", "/api/auth/sign-out", {});
    },

    // GET /api/blog — list-posts
    listPosts: (q) =>
      call("GET", blog(), undefined, { ...q.site, status: q.status ?? "all", search: q.search, locale: q.locale, page: q.page, limit: q.limit ?? 20 }),
    // GET /api/blog/:id — get-post
    getPost: (id) => call("GET", blog(`/${id$(id)}`)),
    // POST /api/blog — create-post
    createPost: (body) => call("POST", blog(), body),
    // PATCH /api/blog/:id — update-post (expectedUpdatedAt → 409 instead of overwriting)
    updatePost: (id, body) => call("PATCH", blog(`/${id$(id)}`), body),
    deletePost: async (id) => {
      await call("DELETE", blog(`/${id$(id)}`));
    },
    // POST /api/blog/:id/publish — publish-post
    publishPost: (id) => call("POST", blog(`/${id$(id)}/publish`), {}),
    // POST /api/blog/:id/schedule — schedule-post
    schedulePost: (id, publishedAt) => call("POST", blog(`/${id$(id)}/schedule`), { publishedAt }),

    // /api/blog/:id/autosave — get / save / discard
    getAutosave: async (id) => (await call<{ autosave: Autosave | null }>("GET", blog(`/${id$(id)}/autosave`))).autosave,
    saveAutosave: async (id, snapshot) => {
      await call("PUT", blog(`/${id$(id)}/autosave`), snapshot);
    },
    discardAutosave: async (id) => {
      await call("DELETE", blog(`/${id$(id)}/autosave`));
    },
    // /api/blog/:id/revisions
    listRevisions: async (id) => (await call<{ docs: RevisionSummary[] }>("GET", blog(`/${id$(id)}/revisions`))).docs,
    getRevision: (id, rev) => call("GET", blog(`/${id$(id)}/revisions/${id$(rev)}`)),
    restoreRevision: (id, rev) => call("POST", blog(`/${id$(id)}/revisions/${id$(rev)}/restore`), {}),
    // POST /api/blog/:id/preview-link
    createPreviewLink: async (id, options) => {
      if (options?.unsaved) {
        try {
          const link = await call<PreviewLink>("POST", blog(`/${id$(id)}/preview-link`), { unsaved: true });
          return { ...link, unsaved: link.unsaved === true };
        } catch (e) {
          // 400 or 422: a kon-blog before 2.5.0 does not know the field (its schema is strict).
          if (!(e instanceof ApiError && (e.status === 400 || e.status === 422))) throw e;
        }
      }
      const link = await call<PreviewLink>("POST", blog(`/${id$(id)}/preview-link`), {});
      return { ...link, unsaved: false };
    },
    // /api/blog/:id/pending — get / save / discard-pending-version (kon-blog 2.6.0)
    getPending: async (id) => {
      try {
        return (await call<{ pending: PendingVersion | null }>("GET", blog(`/${id$(id)}/pending`))).pending;
      } catch (e) {
        // 404 or 405 for the route: a kon-blog before 2.6.0.
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return undefined;
        throw e;
      }
    },
    savePending: async (id, snapshot) => {
      await call("PUT", blog(`/${id$(id)}/pending`), snapshot);
    },
    discardPending: async (id) => {
      await call("DELETE", blog(`/${id$(id)}/pending`));
    },
    // /api/blog/:id/translations
    translations: (id, locales) => call("GET", blog(`/${id$(id)}/translations`), undefined, { locales: locales.join(",") }),
    createTranslation: (id, locale) => call("POST", blog(`/${id$(id)}/translations`), { locale }),
    markTranslationCurrent: async (id) => {
      await call("POST", blog(`/${id$(id)}/translation-current`), {});
    },
    // POST /api/blog/validate-seo
    validateSeo: (body) => call("POST", blog("/validate-seo"), body),

    // /api/blog/:id/lock
    acquireLock: (id, takeOver) => call("PUT", blog(`/${id$(id)}/lock`), takeOver ? { takeOver: true } : {}),
    lockState: (id) => call("GET", blog(`/${id$(id)}/lock`)),
    releaseLock: async (id) => {
      await call("DELETE", blog(`/${id$(id)}/lock`));
    },
    // /api/blog/:id/notes
    notes: async (id) => (await call<{ docs: Note[] }>("GET", blog(`/${id$(id)}/notes`))).docs,
    addNote: (id, body) => call("POST", blog(`/${id$(id)}/notes`), { body }),
    resolveNote: async (id, noteId, resolved) => {
      await call("POST", blog(`/${id$(id)}/notes/${id$(noteId)}/resolve`), { resolved });
    },
    deleteNote: async (id, noteId) => {
      await call("DELETE", blog(`/${id$(id)}/notes/${id$(noteId)}`));
    },
    // The core's WebSocket, through this app's server (server/realtime-proxy.js).
    watchPresence: (id, listener) => {
      if (typeof WebSocket === "undefined") return () => {};
      return watchPresenceSocket(realtimeUrl(base, location), id, listener);
    },
    // /api/blog/:id/review/*
    requestReview: async (id) => {
      await call("POST", blog(`/${id$(id)}/review/request`), {});
    },
    approveReview: async (id) => {
      await call("POST", blog(`/${id$(id)}/review/approve`), {});
    },
    requestChanges: async (id, note) => {
      await call("POST", blog(`/${id$(id)}/review/changes`), note ? { note } : {});
    },
    // GET /api/blog/review-queue
    reviewQueue: async (state) => (await call<{ docs: PostSummary[] }>("GET", blog("/review-queue"), undefined, { state, limit: 100 })).docs,
    // GET /api/blog/calendar
    calendar: async (site, from, to) =>
      (await call<{ docs: CalendarEntry[] }>("GET", blog("/calendar"), undefined, { ...site, from: from.toISOString(), to: to.toISOString() })).docs,

    // GET /api/media, POST /api/media/upload (core)
    media: async (search) => (await call<{ docs: MediaItem[] }>("GET", "/api/media", undefined, { type: "image", search, limit: 60 })).docs,
    upload: async (files) => {
      const form = new FormData();
      for (const f of files) form.append("files", f);
      const r = await call<{ files: (MediaItem & { error?: string })[] }>("POST", "/api/media/upload", form);
      return r.files.filter((f) => f.id && !f.error) as MediaItem[];
    },
    // PATCH /api/media/:id (core): alt text, caption, focal point
    updateMedia: (id, changes) => call("PATCH", `/api/media/${id$(id)}`, changes),
    // GET /api/games, GET /api/games/:id (kon-games)
    games: async (search) => (await call<{ docs: Game[] }>("GET", "/api/games", undefined, { search, limit: 20, includeMedia: "false" })).docs,
    game: (id) => call("GET", `/api/games/${id$(id)}`, undefined, { includeMedia: "false" }),
    // PATCH /api/games/:id — update-game, only the `glossary` column
    saveGlossary: (id, glossary) => call("PATCH", `/api/games/${id$(id)}`, { glossary }),
    // GET /api/members/tiers (public), GET /api/newsletter/newsletters (admin). A missing kon or a
    // refused list is no choice to offer, not an error.
    tiers: async () => {
      try {
        return (await call<{ data: Tier[] }>("GET", "/api/members/tiers")).data;
      } catch {
        return [];
      }
    },
    newsletters: async () => {
      try {
        return (await call<{ newsletters: Newsletter[] }>("GET", "/api/newsletter/newsletters")).newsletters;
      } catch {
        return [];
      }
    },
    // POST /api/blog/:id/email-test (kon-blog 2.4.0): one copy to the person asking
    emailTest: async (id) => {
      await call("POST", blog(`/${id$(id)}/email-test`), {});
    },
    // GET /api/tierlist/templates (kon-tierlist), GET /api/maps/maps (kon-maps)
    tierLists: async (game) =>
      (await call<{ data: { id: string; slug: string | null; title: string; game: string | null }[] }>("GET", "/api/tierlist/templates", undefined, { game })).data
        .filter((t) => t.slug)
        .map((t) => ({ id: t.id, slug: t.slug as string, name: t.title, game: t.game })),
    maps: async (game) => (await call<{ data: PickItem[] }>("GET", "/api/maps/maps", undefined, { game })).data,

    // GET /api/page-builder/block-types (core, public). `fields` arrived with #114; an older core
    // serves `schema` only, and the editor keeps its own forms.
    blockTypes: async () => {
      try {
        const r = await call<{ blockTypes?: BlockTypeSpec[] }>("GET", "/api/page-builder/block-types");
        return Array.isArray(r.blockTypes) ? r.blockTypes : [];
      } catch {
        return [];
      }
    },
    // A remote-select's list (GET /api<endpoint>). The CMS proxy lets through only the lists it
    // mounts; anything else fails and the form falls back to typing the value.
    remoteOptions: async (source) => {
      if (!/^\/[a-z0-9/-]+$/.test(source.endpoint)) throw new ApiError(400, "Not a list this editor reads");
      const r = await call<Record<string, unknown>>("GET", `/api${source.endpoint}`);
      const rows = Array.isArray(r[source.listKey]) ? (r[source.listKey] as Record<string, unknown>[]) : [];
      return rows
        .filter((row) => row && row[source.valueKey] != null && row[source.valueKey] !== "")
        .map((row) => ({ value: String(row[source.valueKey]), label: String(row[source.labelKey] ?? row[source.valueKey]) }));
    },

    // GET /api/blog/ai/settings (kon-blog 2.5.0). An older kon-blog answers 404 (the path falls on
    // get-post); an account the policy leaves out, 403: no AI here, not an error.
    aiStatus: async () => {
      try {
        const r = await call<{ ready: boolean; engine: boolean; callsLeftToday: number }>("GET", blog("/ai/settings"));
        return { ready: r.ready === true, engine: r.engine === true, callsLeftToday: Number(r.callsLeftToday) || 0 };
      } catch (e) {
        if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return null;
        throw e;
      }
    },
    // POST /api/blog/:id/ai-translations — translate-post-with-ai (waits for the model)
    translateWithAi: async (id, locale) => {
      const r = await call<{ translation: { kind: "draft" | "autosave"; targetPostId: string | null }; post: { id?: string } | null; autosave: { postId: string } | null }>(
        "POST",
        blog(`/${id$(id)}/ai-translations`),
        { locale },
      );
      const postId = r.translation.kind === "draft" ? (r.post?.id ?? r.translation.targetPostId) : (r.autosave?.postId ?? r.translation.targetPostId);
      if (!postId) throw new ApiError(502, "Kitsuden tradujo el artículo pero no dijo dónde quedó.");
      return { kind: r.translation.kind, postId };
    },

    // POST /api/blog/ai/assist — assist-with-ai (kon-blog 2.6.0)
    assist: async (body) => {
      const r = await call<AssistResult>("POST", blog("/ai/assist"), body);
      return { task: r.task, result: r.result ?? null, suggestions: r.suggestions ?? [], glossaryTerms: r.glossaryTerms ?? 0 };
    },
    // /api/releases (core): list-release-kinds, list-releases, get/create/update/delete-release,
    // add/remove-release-item, publish-release, revert-release
    releaseKinds: async () => (await call<{ kinds: ReleaseKind[] }>("GET", "/api/releases/kinds")).kinds,
    releases: async (q) => (await call<{ releases: Release[] }>("GET", "/api/releases", undefined, { ...q, limit: 200 })).releases,
    release: (id) => call("GET", `/api/releases/${id$(id)}`),
    createRelease: (fields) => call("POST", "/api/releases", fields),
    updateRelease: (id, fields) => call("PATCH", `/api/releases/${id$(id)}`, fields),
    deleteRelease: async (id) => {
      await call("DELETE", `/api/releases/${id$(id)}`);
    },
    addReleaseItem: (id, item) => call("POST", `/api/releases/${id$(id)}/items`, item),
    removeReleaseItem: async (id, itemId) => {
      await call("DELETE", `/api/releases/${id$(id)}/items/${id$(itemId)}`);
    },
    publishRelease: (id) => call("POST", `/api/releases/${id$(id)}/publish`, {}),
    revertRelease: (id) => call("POST", `/api/releases/${id$(id)}/revert`, {}),
  };
}
