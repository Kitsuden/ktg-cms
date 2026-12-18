/**
 * The demo: the same CmsApi in memory, kept in localStorage so a reload keeps what was written.
 * It follows kon-blog's rules where the screens depend on them: the 409 of expectedUpdatedAt, the
 * 409 of a lock held by someone else, translation groups with `missingLocales` and `outdated`,
 * autosaves marked `stale`, revisions on every text change, and the review states.
 */
import type { CmsApi, ListQuery } from "./client.ts";
import type {
  Autosave,
  CalendarEntry,
  ContentBlock,
  LockState,
  MediaItem,
  Note,
  Post,
  PostInput,
  PostRow,
  PostSummary,
  ReviewState,
  Revision,
  Session,
  Translation,
} from "./types.ts";
import { ApiError } from "./types.ts";

interface DemoPost extends Post {
  site: string;
  reviewState: ReviewState;
  translatedFromId: string | null;
  translatedFromAt: string | null;
}

interface Store {
  posts: DemoPost[];
  revisions: (Revision & { postId: string })[];
  autosaves: Record<string, Autosave>;
  notes: Record<string, Note[]>;
  media: MediaItem[];
  session: Session | null;
  seq: number;
  version: number;
}

const KEY = "ktg-cms-demo";
/** Bumped when the stored shape changes: an older copy starts over from the seed. */
const VERSION = 2;
const ME = { id: "demo-editor", name: "Editora de prueba" };
const day = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

/** The sites of the demo: the four webs of one Kitsuden (KTG_SITES of the demo). */
export const DEMO_SITES = [
  { id: "valhalla", name: "Valhalla", url: "https://valhalla.example", collection: null, hub: true, locales: ["es", "en", "pt"], previewUrl: null, cards: null },
  { id: "todogachas", name: "TodoGachas", url: "https://todogachas.example", collection: "todogachas", hub: false, locales: ["es", "en"], previewUrl: null, cards: null },
  { id: "cardback", name: "Cardback", url: "https://cardback.example", collection: "cardback", hub: false, locales: ["es", "en"], previewUrl: null, cards: null },
  { id: "cozy", name: "Cozy Games", url: "https://cozy.example", collection: "cozy", hub: false, locales: ["es", "en"], previewUrl: null, cards: null },
];

const picture = (a: string, b: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/></svg>`)}`;

function rt(id: string, order: number, content: string, format: "markdown" | "html" = "markdown"): ContentBlock {
  return { id, type: "richtext", order, data: { format, content } };
}

function seed(): Store {
  const now = Date.now();
  const base = (p: Partial<DemoPost> & Pick<DemoPost, "id" | "title" | "slug" | "site">): DemoPost => ({
    excerpt: null,
    content: "",
    status: "draft",
    publishedAt: null,
    plannedAt: null,
    authorId: ME.id,
    author: { id: ME.id, displayName: ME.name, image: null },
    metaTitle: null,
    metaDescription: null,
    featuredImageId: null,
    blocks: [],
    commentsEnabled: true,
    layout: "article",
    locale: "es",
    translationGroupId: null,
    gameIds: [],
    tagIds: [],
    reviewState: "none",
    translatedFromId: null,
    translatedFromAt: null,
    access: "public",
    accessTierIds: null,
    emailMode: null,
    emailNewsletterId: null,
    gamePatch: null,
    createdAt: iso(now - 10 * day),
    updatedAt: iso(now - 2 * day),
    ...p,
  });
  const posts: DemoPost[] = [
    base({
      id: "11111111-1111-4111-8111-111111111111",
      site: "valhalla",
      title: "Mejores equipos del parche 2.1",
      slug: "mejores-equipos-parche-2-1",
      excerpt: "El parche 2.1 sube al equipo de hielo y castiga las builds de veneno.",
      status: "published",
      publishedAt: iso(now - 3 * day),
      metaTitle: "Mejores equipos del parche 2.1",
      metaDescription: "Los equipos que dominan el parche 2.1, con su tier list y por qué suben o bajan.",
      translationGroupId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      gameIds: ["g-wuwa"],
      // Written for 2.1 while the game is on 2.3 (DEMO_GAMES): the editor shows the notice.
      gamePatch: "2.1",
      blocks: [
        rt("t1", 0, "El parche cambia dos cosas: el **daño de hielo** sube un 15 % y el veneno pierde su segundo tick.\n\n## Qué ha cambiado\n\n- Hielo +15 %\n- Veneno: un tick menos\n- Ruan<sup>1</sup> recibe un nuevo eco"),
        { id: "c1", type: "tier-list", order: 1, data: { templateSlug: "meta-2-1", note: "Solo modo historia." } },
        rt("t2", 2, "## Por qué sube el equipo de hielo\n\nPorque ahora congela antes del segundo turno."),
        { id: "c2", type: "embed", order: 3, data: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", aspectRatio: "16:9", caption: "La rotación en vídeo" } },
      ],
    }),
    base({
      id: "22222222-2222-4222-8222-222222222222",
      site: "valhalla",
      title: "Best teams of patch 2.1",
      slug: "best-teams-patch-2-1",
      locale: "en",
      status: "draft",
      translationGroupId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      translatedFromId: "11111111-1111-4111-8111-111111111111",
      translatedFromAt: iso(now - 6 * day),
      gameIds: ["g-wuwa"],
      blocks: [rt("t1", 0, "The patch changes two things.")],
      updatedAt: iso(now - 6 * day),
    }),
    base({
      id: "33333333-3333-4333-8333-333333333333",
      site: "valhalla",
      title: "Guía de la Torre del Abismo",
      slug: "guia-torre-del-abismo",
      layout: "tips",
      status: "draft",
      reviewState: "requested",
      plannedAt: iso(now + 2 * day),
      blocks: [rt("t1", 0, "<h2>Piso 1</h2><p>Lleva un sanador.</p><details><summary>Truco</summary><p>Salta la primera ola.</p></details>", "html")],
      updatedAt: iso(now - 1 * day),
    }),
    base({
      id: "44444444-4444-4444-8444-444444444444",
      site: "todogachas",
      title: "Calculadora de pity: cómo leerla",
      slug: "calculadora-de-pity",
      status: "scheduled",
      publishedAt: iso(now + 4 * day),
      blocks: [rt("t1", 0, "La calculadora te dice cuántas tiradas te faltan.")],
    }),
    base({
      id: "55555555-5555-4555-8555-555555555555",
      site: "cardback",
      title: "Mazo de control para la nueva expansión",
      slug: "mazo-control-expansion",
      status: "draft",
      reviewState: "changes_requested",
      blocks: [
        rt("t1", 0, "Un mazo lento que gana en el turno diez."),
        { id: "c1", type: "deck", order: 1, data: { game: "hearthstone", archetype: "Control", deck: "AAECAZ…", view: "summary", titulo: "Control", nota: "" } },
        { id: "c2", type: "bracket", order: 2, data: { title: "Copa de invierno", url: "https://cardback.example/torneos/copa", fallback: { label: "Copa de invierno", url: "https://cardback.example/torneos/copa" } } },
      ],
    }),
  ];
  return {
    posts,
    revisions: [],
    autosaves: {},
    notes: {
      "55555555-5555-4555-8555-555555555555": [
        { id: "n1", body: "Falta explicar por qué no lleva removal barato.", author: { id: "rev", name: "Revisor" }, resolved: false, resolvedBy: null, resolvedAt: null, createdAt: iso(now - day) },
      ],
    },
    media: [
      { id: "m1", filename: "torre-del-abismo.webp", mimeType: "image/webp", url: picture("#3d2a8a", "#3fd0e0"), altText: "La Torre del Abismo de noche", caption: null, focalPoint: { x: 0.5, y: 0.3 } },
      { id: "m2", filename: "equipo-hielo.webp", mimeType: "image/webp", url: picture("#0f4c75", "#bbe1fa"), altText: "El equipo de hielo", caption: null, focalPoint: null },
    ],
    session: null,
    seq: 100,
    version: VERSION,
  };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<Store> & { version?: number };
      if (stored.version === VERSION && Array.isArray(stored.posts) && Array.isArray(stored.media)) return stored as Store;
      // An older or broken copy: start over, but keep whoever was signed in.
      return { ...seed(), session: stored.session ?? null };
    }
  } catch {
    // Unreadable: start over.
  }
  return seed();
}

const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

const DEMO_GAMES = [
  { id: "g-wuwa", title: "Wuthering Waves", slug: "wuthering-waves", currentPatch: "2.3" },
  { id: "g-hsr", title: "Honkai: Star Rail", slug: "honkai-star-rail", currentPatch: "3.4" },
  { id: "g-hs", title: "Hearthstone", slug: "hearthstone", currentPatch: null },
  { id: "g-pp", title: "Petit Planet", slug: "petit-planet", currentPatch: null },
];

export function demoApi(siteOfQuery: (q: Record<string, string>) => string): CmsApi {
  const db = load();
  /**
   * What reaches the API is JSON. The app hands the demo live Svelte state, which structuredClone
   * cannot copy: a save went through and then threw, so the next one looked like a conflict.
   */
  const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      // Full storage: the demo keeps working in memory.
    }
  };
  const uuid = () => globalThis.crypto?.randomUUID?.() ?? `00000000-0000-4000-8000-${String(++db.seq).padStart(12, "0")}`;
  const find = (id: string) => {
    const p = db.posts.find((x) => x.id === id);
    if (!p) throw new ApiError(404, "Post not found");
    return p;
  };
  const textOf = (p: Post) => JSON.stringify(p.blocks) + p.title;
  const words = (p: Post) =>
    (p.blocks ?? []).reduce((n, b) => n + (b.type === "richtext" ? String(b.data.content ?? "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length : 0), 0);
  const revise = (p: DemoPost) => {
    db.revisions.unshift({
      id: uuid(),
      postId: p.id,
      kind: "revision",
      savedBy: ME.id,
      writer: { id: ME.id, name: ME.name, image: null },
      title: p.title,
      words: words(p),
      createdAt: iso(Date.now()),
      postUpdatedAt: p.updatedAt,
      snapshot: { title: p.title, excerpt: p.excerpt, metaTitle: p.metaTitle, metaDescription: p.metaDescription, blocks: p.blocks, layout: p.layout },
    });
  };
  const out = (p: DemoPost): Post => {
    const { site: _s, translatedFromId: _f, translatedFromAt: _a, ...rest } = p;
    return structuredClone(rest);
  };
  const summary = (p: DemoPost): PostSummary => ({
    id: p.id,
    title: p.title,
    slug: p.slug,
    locale: p.locale,
    status: p.status,
    authorId: p.authorId,
    reviewState: p.reviewState,
    reviewRequestedBy: p.reviewState === "none" ? null : ME.id,
    reviewRequestedAt: p.reviewState === "none" ? null : p.updatedAt,
    publishedAt: p.publishedAt,
    updatedAt: p.updatedAt,
  });
  const warnings = (p: Post) => {
    const known = new Set(["richtext", "tier-list", "deck", "embed", "image-gallery", "callout", "character-builder", "game-map", "smart-grid", "streamer-widget", "comparison-slider", "divider", "paywall"]);
    const unknown = new Map<string, string[]>();
    for (const b of p.blocks ?? []) if (!known.has(b.type)) unknown.set(b.type, [...(unknown.get(b.type) ?? []), b.id]);
    return [...unknown].map(([type, blockIds]) => ({
      code: "unknown-block-type" as const,
      type,
      blockIds,
      message: `The shared renderer does not draw «${type}» blocks`,
    }));
  };
  const lock: Record<string, { by: string; name: string; until: number }> = {};

  return {
    live: false,
    async session() {
      await wait(60);
      return db.session;
    },
    async signIn(login, password) {
      await wait(300);
      if (!login.trim() || !password) throw new ApiError(400, "Escribe tu correo o usuario y tu contraseña.");
      db.session = { user: { id: ME.id, name: ME.name, email: login.includes("@") ? login : `${login}@demo.test`, role: "editor" } };
      save();
      return { twoFactor: false };
    },
    async verifyTotp() {},
    async signOut() {
      db.session = null;
      save();
    },

    async listPosts(q: ListQuery) {
      await wait();
      const site = siteOfQuery(q.site);
      let docs = db.posts.filter((p) => p.site === site);
      if (q.status && q.status !== "all") docs = docs.filter((p) => p.status === q.status);
      if (q.locale) docs = docs.filter((p) => p.locale === q.locale);
      if (q.search) {
        const s = q.search.toLowerCase();
        docs = docs.filter((p) => p.title.toLowerCase().includes(s) || (p.excerpt ?? "").toLowerCase().includes(s));
      }
      docs = [...docs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      const limit = q.limit ?? 20;
      const page = q.page ?? 1;
      const slice = docs.slice((page - 1) * limit, page * limit);
      return {
        docs: slice.map((p) => {
          const { blocks: _b, content: _c, ...row } = out(p);
          return { ...row, gameIds: p.gameIds ?? [], reviewState: p.reviewState } as PostRow;
        }),
        totalDocs: docs.length,
        totalPages: Math.max(1, Math.ceil(docs.length / limit)),
        page,
        hasNextPage: page * limit < docs.length,
        hasPrevPage: page > 1,
      };
    },
    async getPost(id) {
      await wait();
      return out(find(id));
    },
    async createPost(input: PostInput, siteId?: string) {
      await wait();
      const body = wire(input);
      const now = iso(Date.now());
      const p: DemoPost = {
        id: uuid(),
        site: siteId ?? "valhalla",
        title: body.title ?? "Sin título",
        slug: body.slug || (body.title ?? "sin-titulo").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        excerpt: body.excerpt ?? null,
        content: "",
        status: body.status ?? "draft",
        publishedAt: null,
        plannedAt: body.plannedAt ?? null,
        authorId: ME.id,
        author: { id: ME.id, displayName: ME.name, image: null },
        metaTitle: body.metaTitle ?? null,
        metaDescription: body.metaDescription ?? null,
        featuredImageId: null,
        blocks: body.blocks ?? [],
        commentsEnabled: true,
        layout: body.layout ?? "article",
        locale: body.locale ?? "es",
        translationGroupId: null,
        gameIds: body.gameIds ?? [],
        tagIds: [],
        access: "public",
        accessTierIds: null,
        emailMode: null,
        emailNewsletterId: null,
        gamePatch: null,
        reviewState: "none",
        translatedFromId: null,
        translatedFromAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.posts.push(p);
      revise(p);
      save();
      const w = warnings(p);
      return { ...out(p), ...(w.length ? { warnings: w } : {}) };
    },
    async updatePost(id, input) {
      await wait();
      const body = wire(input);
      const p = find(id);
      const held = lock[id];
      if (held && held.by !== ME.id && held.until > Date.now()) {
        throw new ApiError(409, `${held.name} is editing this post`, { error: "Locked", lock: { heldBy: held.by, name: held.name, expiresAt: iso(held.until) } });
      }
      if (body.expectedUpdatedAt && p.updatedAt && new Date(p.updatedAt).getTime() !== new Date(body.expectedUpdatedAt).getTime()) {
        throw new ApiError(409, "Someone saved this post after you opened it.", { error: "Conflict", currentUpdatedAt: p.updatedAt });
      }
      const before = textOf(p);
      const { expectedUpdatedAt: _e, ...rest } = body;
      Object.assign(p, rest);
      if (rest.status === "published" && !p.publishedAt) p.publishedAt = iso(Date.now());
      p.updatedAt = iso(Date.now());
      if (textOf(p) !== before) revise(p);
      delete db.autosaves[id];
      save();
      const w = warnings(p);
      return { ...out(p), ...(w.length ? { warnings: w } : {}) };
    },
    async deletePost(id) {
      await wait();
      db.posts = db.posts.filter((p) => p.id !== id);
      save();
    },
    async publishPost(id) {
      await wait();
      const p = find(id);
      p.status = "published";
      p.publishedAt = iso(Date.now());
      p.updatedAt = p.publishedAt;
      save();
      return out(p);
    },
    async schedulePost(id, publishedAt) {
      await wait();
      if (new Date(publishedAt).getTime() <= Date.now()) throw new ApiError(400, "publishedAt must be in the future");
      const p = find(id);
      p.status = "scheduled";
      p.publishedAt = new Date(publishedAt).toISOString();
      p.updatedAt = iso(Date.now());
      save();
      return out(p);
    },

    async getAutosave(id) {
      await wait(60);
      const a = db.autosaves[id];
      if (!a) return null;
      const p = find(id);
      return { ...a, stale: !!a.snapshot.baseUpdatedAt && a.snapshot.baseUpdatedAt !== p.updatedAt };
    },
    async saveAutosave(id, snapshot) {
      await wait(60);
      const p = find(id);
      db.autosaves[id] = { id: uuid(), snapshot: wire(snapshot), savedAt: iso(Date.now()), postUpdatedAt: p.updatedAt, stale: false };
      save();
    },
    async discardAutosave(id) {
      delete db.autosaves[id];
      save();
    },
    async listRevisions(id) {
      await wait();
      return db.revisions.filter((r) => r.postId === id).map(({ snapshot: _s, postId: _p, ...r }) => r);
    },
    async getRevision(id, revisionId) {
      await wait();
      const r = db.revisions.find((x) => x.postId === id && x.id === revisionId);
      if (!r) throw new ApiError(404, "Revision not found");
      return structuredClone(r);
    },
    async restoreRevision(id, revisionId) {
      const r = await this.getRevision(id, revisionId);
      const p = find(id);
      Object.assign(p, r.snapshot);
      p.updatedAt = iso(Date.now());
      revise(p);
      save();
      return out(p);
    },
    async createPreviewLink(id) {
      await wait();
      find(id);
      const token = Array.from({ length: 43 }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"[Math.floor(Math.random() * 64)]).join("");
      return { token, path: `/api/blog/preview/${token}`, expiresAt: iso(Date.now() + 72 * 3_600_000) };
    },
    async translations(id, locales) {
      await wait();
      const p = find(id);
      const group = p.translationGroupId;
      const members = group ? db.posts.filter((x) => x.translationGroupId === group) : [p];
      const docs: Translation[] = members.map((x) => {
        const from = x.translatedFromId ? db.posts.find((o) => o.id === x.translatedFromId) : null;
        return {
          id: x.id,
          locale: x.locale,
          slug: x.slug,
          title: x.title,
          status: x.status,
          updatedAt: x.updatedAt,
          current: x.id === id,
          translatedFromId: x.translatedFromId,
          outdated: !!(from && x.translatedFromAt && from.updatedAt && from.updatedAt > x.translatedFromAt),
        };
      });
      const have = new Set(docs.map((d) => d.locale));
      return { groupId: group, docs, missingLocales: locales.filter((l) => !have.has(l)) };
    },
    async createTranslation(id, locale) {
      await wait();
      const p = find(id);
      if (p.locale === locale) throw new ApiError(400, `The post is already in «${locale}»`);
      const group = p.translationGroupId ?? uuid();
      p.translationGroupId = group;
      if (db.posts.some((x) => x.translationGroupId === group && x.locale === locale)) throw new ApiError(409, "That language already has a version");
      const copy: DemoPost = {
        ...structuredClone(p),
        id: uuid(),
        slug: `${p.slug}-${locale}`,
        locale,
        status: "draft",
        publishedAt: null,
        reviewState: "none",
        translatedFromId: p.id,
        translatedFromAt: p.updatedAt,
        createdAt: iso(Date.now()),
        updatedAt: iso(Date.now()),
      };
      db.posts.push(copy);
      save();
      return out(copy);
    },
    async markTranslationCurrent(id) {
      const p = find(id);
      const from = p.translatedFromId ? db.posts.find((o) => o.id === p.translatedFromId) : null;
      p.translatedFromAt = from?.updatedAt ?? p.translatedFromAt;
      save();
    },
    async validateSeo(body) {
      await wait(80);
      const warnings: string[] = [];
      const title = body.title ?? "";
      const desc = body.metaDescription ?? "";
      if (title.length < 30) warnings.push("Title is short (under 30 characters)");
      if (title.length > 60) warnings.push("Title is long (over 60 characters)");
      if (!desc) warnings.push("Meta description is missing");
      else if (desc.length < 120) warnings.push("Meta description is short (under 120 characters)");
      else if (desc.length > 160) warnings.push("Meta description is long (over 160 characters)");
      return { valid: warnings.length === 0, warnings };
    },

    async acquireLock(id, takeOver) {
      await wait(40);
      const held = lock[id];
      if (held && held.by !== ME.id && held.until > Date.now() && !takeOver) {
        throw new ApiError(409, `${held.name} is editing this post`, { error: "Locked", lock: { heldBy: held.by, name: held.name, expiresAt: iso(held.until) } });
      }
      lock[id] = { by: ME.id, name: ME.name, until: Date.now() + 120_000 };
      return { locked: true, mine: true, holder: { id: ME.id, name: ME.name }, expiresAt: iso(lock[id].until) } satisfies LockState;
    },
    async lockState(id) {
      const held = lock[id];
      if (!held || held.until < Date.now()) return { locked: false, mine: false, holder: null, expiresAt: null };
      return { locked: true, mine: held.by === ME.id, holder: { id: held.by, name: held.name }, expiresAt: iso(held.until) };
    },
    async releaseLock(id) {
      if (lock[id]?.by === ME.id) delete lock[id];
    },
    async notes(id) {
      await wait(60);
      return structuredClone(db.notes[id] ?? []);
    },
    async addNote(id, body) {
      await wait(60);
      const n: Note = { id: uuid(), body, author: { id: ME.id, name: ME.name }, resolved: false, resolvedBy: null, resolvedAt: null, createdAt: iso(Date.now()) };
      (db.notes[id] ??= []).push(n);
      save();
      return n;
    },
    async resolveNote(id, noteId, resolved) {
      const n = (db.notes[id] ?? []).find((x) => x.id === noteId);
      if (n) Object.assign(n, { resolved, resolvedBy: resolved ? ME.id : null, resolvedAt: resolved ? iso(Date.now()) : null });
      save();
    },
    async deleteNote(id, noteId) {
      db.notes[id] = (db.notes[id] ?? []).filter((x) => x.id !== noteId);
      save();
    },
    async requestReview(id) {
      find(id).reviewState = "requested";
      save();
    },
    async approveReview(id) {
      find(id).reviewState = "approved";
      save();
    },
    async requestChanges(id, note) {
      find(id).reviewState = "changes_requested";
      if (note) await this.addNote(id, note);
      save();
    },
    async reviewQueue(state = "requested") {
      await wait();
      return db.posts.filter((p) => p.reviewState === state).map(summary);
    },
    async calendar(siteQ, from, to) {
      await wait();
      const site = siteOfQuery(siteQ);
      const docs: CalendarEntry[] = [];
      for (const p of db.posts.filter((x) => x.site === site)) {
        const date = p.status === "published" || p.status === "scheduled" ? p.publishedAt : p.status === "draft" ? (p.plannedAt ?? null) : null;
        if (!date) continue;
        const t = new Date(date).getTime();
        if (t >= from.getTime() && t < to.getTime()) docs.push({ id: p.id, title: p.title, slug: p.slug, locale: p.locale, status: p.status, date, plannedAt: p.plannedAt, publishedAt: p.publishedAt });
      }
      return docs.sort((a, b) => a.date.localeCompare(b.date));
    },

    async media(search) {
      await wait();
      const s = (search ?? "").toLowerCase();
      return db.media.filter((m) => !s || m.filename.toLowerCase().includes(s));
    },
    async upload(files) {
      await wait(300);
      const added: MediaItem[] = [];
      for (const f of files) {
        if (!f.type.startsWith("image/")) continue;
        const url = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(f);
        });
        const m = { id: uuid(), filename: f.name, mimeType: f.type, url, altText: null, caption: null, focalPoint: null } as MediaItem;
        db.media.unshift(m);
        added.push(m);
      }
      save();
      return added;
    },
    async updateMedia(id, input) {
      await wait();
      const changes = wire(input);
      const m = db.media.find((x) => x.id === id);
      if (!m) throw new ApiError(404, "Media not found");
      if (changes.altText !== undefined) m.altText = changes.altText;
      if (changes.caption !== undefined) m.caption = changes.caption;
      if (changes.focalPoint !== undefined) m.focalPoint = changes.focalPoint;
      save();
      return { ...m };
    },
    async games(search) {
      await wait(80);
      const s = search.toLowerCase();
      return DEMO_GAMES.filter((g) => g.title.toLowerCase().includes(s));
    },
    async game(id) {
      await wait(80);
      const g = DEMO_GAMES.find((x) => x.id === id);
      if (!g) throw new ApiError(404, "Game not found");
      return g;
    },
    async tiers() {
      await wait(80);
      return [
        { id: "tier-plus", name: "Plus", level: 1 },
        { id: "tier-pro", name: "Pro", level: 2 },
      ];
    },
    async newsletters() {
      await wait(80);
      return [
        { id: "nl-semanal", name: "Lo mejor de la semana" },
        { id: "nl-parches", name: "Avisos de parche" },
      ];
    },
    async emailTest(id) {
      await wait(300);
      find(id);
    },
    async tierLists() {
      await wait(80);
      return [
        { id: "tl1", slug: "meta-2-1", name: "Meta del parche 2.1", game: "wuthering-waves" },
        { id: "tl2", slug: "soportes-2-1", name: "Mejores soportes 2.1", game: "wuthering-waves" },
        { id: "tl3", slug: "hsr-3-0", name: "Tier list 3.0", game: "honkai-star-rail" },
      ];
    },
    async maps() {
      await wait(80);
      return [];
    },
  };
}
