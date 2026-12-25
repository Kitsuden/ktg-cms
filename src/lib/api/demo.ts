/**
 * The demo: the same CmsApi in memory, kept in localStorage so a reload keeps what was written.
 * It follows kon-blog's rules where the screens depend on them: the 409 of expectedUpdatedAt, the
 * 409 of a lock held by someone else, translation groups with `missingLocales` and `outdated`,
 * autosaves marked `stale`, revisions on every text change, and the review states.
 */
import type { CmsApi, ListQuery } from "./client.ts";
import { DEMO_BLOCK_TYPES } from "./demo-block-types.ts";
import type {
  Autosave,
  AutosaveSnapshot,
  PendingVersion,
  GlossaryEntry,
  CalendarEntry,
  ContentBlock,
  LockState,
  MediaItem,
  Note,
  Post,
  PostInput,
  PostRow,
  PostSummary,
  Release,
  ReleaseItem,
  ReleaseKind,
  ReleaseWithItems,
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

/** A release of the demo, with what each change recorded to be put back. */
interface DemoRelease extends ReleaseWithItems {
  snapshots: Record<string, unknown>;
}

interface Store {
  /** Absent in a copy saved before «Día de parche»: filled from the seed on load. */
  releases?: DemoRelease[];
  posts: DemoPost[];
  revisions: (Revision & { postId: string })[];
  autosaves: Record<string, Autosave>;
  /** Absent in a copy saved before kon-blog 2.7.0: starts empty. */
  pending?: Record<string, PendingVersion>;
  /** Each game's glossary (kon-games 2.6.0); absent in an older copy: the seed's. */
  glossaries?: Record<string, GlossaryEntry[]>;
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
/** Who else has the article open in the demo. */
const DEMO_COLLEAGUE = { id: "demo-colleague", name: "Marta Ortega", image: null };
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
      blocks: [
        rt("t1", 0, "<h2>Piso 1</h2><p>Lleva un sanador.</p><details><summary>Truco</summary><p>Salta la primera ola.</p></details>", "html"),
        // A type this editor has no form of its own for: the form comes from the core's declaration.
        { id: "c1", type: "stat-compare", order: 1, data: { datasetId: "", title: "Soportes frente a frente", note: "" } },
      ],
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

/** The demo's patch day: Wuthering Waves 2.4 on Valhalla, with a guide and the game's patch. */
function seedReleases(): DemoRelease[] {
  const now = Date.now();
  const id = "77777777-7777-4777-8777-777777777777";
  return [
    {
      id,
      name: "Wuthering Waves 2.4",
      description: "La guía de la Torre y el parche del juego salen a la vez.",
      site: "valhalla",
      game: "wuthering-waves",
      patch: "2.4",
      status: "draft",
      scheduledAt: null,
      publishedAt: null,
      revertedAt: null,
      error: null,
      failedItemId: null,
      createdBy: ME.id,
      publishedBy: null,
      createdAt: iso(now - day),
      updatedAt: iso(now - day),
      items: [
        { id: "77777777-0000-4000-8000-000000000001", kind: "blog:post", ref: "33333333-3333-4333-8333-333333333333", action: "publish", payload: {}, title: "Guía de la Torre del Abismo", position: 0, appliedAt: null },
        { id: "77777777-0000-4000-8000-000000000002", kind: "games:patch", ref: "g-wuwa", action: "set-patch", payload: { version: "2.4" }, title: "Wuthering Waves → 2.4", position: 1, appliedAt: null },
      ],
      snapshots: {},
    },
  ];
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

/** Wuthering Waves comes with a glossary, so the screen and the AI have something to show. */
const DEMO_GLOSSARIES: Record<string, GlossaryEntry[]> = {
  "g-wuwa": [
    { term: "Rover", keep: true, note: "El protagonista: no se traduce." },
    { term: "Echo", translations: { es: "Eco", pt: "Eco" } },
    { term: "Resonator", translations: { es: "Resonador", pt: "Ressonador" } },
    { term: "Tacet Discord", translations: { es: "Discordia Tácita" } },
  ],
};

const DEMO_GAMES = [
  { id: "g-wuwa", title: "Wuthering Waves", slug: "wuthering-waves", currentPatch: "2.3" },
  { id: "g-hsr", title: "Honkai: Star Rail", slug: "honkai-star-rail", currentPatch: "3.4" },
  { id: "g-hs", title: "Hearthstone", slug: "hearthstone", currentPatch: null },
  { id: "g-pp", title: "Petit Planet", slug: "petit-planet", currentPatch: null },
];

export function demoApi(siteOfQuery: (q: Record<string, string>) => string): CmsApi {
  const db = load();
  /** What kon-games stores: an empty glossary is null. */
  const glossaryOfDemo = (id: string): GlossaryEntry[] | null => {
    const list = (db.glossaries ?? DEMO_GLOSSARIES)[id];
    return list?.length ? structuredClone(list) : null;
  };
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
  /** kon-blog's `block-keys.ts`: a block saved with a 0.8 key the 0.9 contract renamed is refused. */
  const refuseOldKeys = (blocks: unknown) => {
    for (const b of Array.isArray(blocks) ? (blocks as { id?: string; type?: string; data?: Record<string, unknown> }[]) : []) {
      if (b?.type !== "deck" || !b.data) continue;
      const old = ["titulo", "nota"].filter((k) => k in b.data!);
      if (old.length) throw new ApiError(422, `Block ${b.id} (deck) uses 0.8 keys: ${old.join(", ")}. Use title and note.`, { blockId: b.id });
    }
  };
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
  /** A draft copy of `p` in `locale`, in its translation group (kon-blog create-translation). */
  const translationOf = (p: DemoPost, locale: string): DemoPost => {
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
    return copy;
  };
  const lock: Record<string, { by: string; name: string; until: number }> = {};

  db.releases ??= seedReleases();
  db.pending ??= {};
  const pending = db.pending;
  /** The editorial fields of a snapshot, as kon-blog's `pendingFields` writes them on the post. */
  const fieldsOf = (snap: AutosaveSnapshot): Partial<DemoPost> => {
    const { baseUpdatedAt: _b, ...fields } = wire(snap);
    if (!fields.title) delete fields.title;
    return fields as Partial<DemoPost>;
  };
  const releases = db.releases;
  const KINDS: ReleaseKind[] = [
    { kind: "blocks:page", label: "Page-builder page", actions: ["publish", "unpublish"] },
    { kind: "blog:post", label: "Blog post", actions: ["publish", "unpublish", "apply-pending"] },
    { kind: "games:patch", label: "Game patch (currentPatch)", actions: ["set-patch"] },
  ];
  const EDITABLE = new Set(["draft", "scheduled", "failed"]);
  const findRelease = (id: string) => {
    const r = releases.find((x) => x.id === id);
    if (!r) throw new ApiError(404, "Release not found");
    return r;
  };
  const editable = (id: string) => {
    const r = findRelease(id);
    if (!EDITABLE.has(r.status)) throw new ApiError(409, `The release is ${r.status}: it no longer takes changes`);
    return r;
  };
  const releaseOut = (r: DemoRelease): Release => {
    const { items: _i, snapshots: _s, ...rest } = r;
    return wire(rest);
  };
  const withItems = (r: DemoRelease): ReleaseWithItems => {
    const { snapshots: _s, ...rest } = r;
    return wire(rest);
  };
  const describeItem = (kind: string, ref: string, payload: Record<string, unknown>): string | null => {
    if (kind === "blog:post") return db.posts.find((p) => p.id === ref)?.title ?? null;
    if (kind === "games:patch") {
      const g = DEMO_GAMES.find((x) => x.id === ref || x.slug === ref);
      return g ? `${g.title} → ${String(payload.version ?? "")}` : null;
    }
    return null;
  };
  /**
   * Applies every change or none, as the core's transaction does: each change is tried on copies
   * first, and only when all of them went through are they written.
   */
  const publishNow = (r: DemoRelease, by: string | null) => {
    const writes: (() => void)[] = [];
    const snapshots: Record<string, unknown> = {};
    for (const item of [...r.items].sort((a, b) => a.position - b.position)) {
      const fail = (error: string) => {
        r.status = "failed";
        r.error = error;
        r.failedItemId = item.id;
        r.updatedAt = iso(Date.now());
        save();
        throw new ApiError(409, error, { error, release: releaseOut(r) });
      };
      if (item.kind === "blog:post" && item.action === "apply-pending") {
        const post = db.posts.find((p) => p.id === item.ref);
        if (!post) fail(`Post ${item.ref} no longer exists`);
        const waiting = pending[item.ref];
        if (!waiting) fail(`Post ${item.ref} has no pending version to apply`);
        const { title, excerpt, metaTitle, metaDescription, blocks, layout } = post!;
        snapshots[item.id] = { fields: wire({ title, excerpt, metaTitle, metaDescription, blocks, layout }), pending: wire(waiting) };
        writes.push(() => {
          Object.assign(post!, fieldsOf(waiting!.snapshot), { updatedAt: iso(Date.now()) });
          revise(post!);
          delete pending[item.ref];
        });
      } else if (item.kind === "blog:post") {
        const post = db.posts.find((p) => p.id === item.ref);
        if (!post) fail(`Post ${item.ref} no longer exists`);
        snapshots[item.id] = { status: post!.status, publishedAt: post!.publishedAt };
        writes.push(() => {
          post!.status = item.action === "publish" ? "published" : "draft";
          post!.publishedAt = item.action === "publish" ? (post!.publishedAt ?? iso(Date.now())) : post!.publishedAt;
          post!.updatedAt = iso(Date.now());
        });
      } else if (item.kind === "games:patch") {
        const game = DEMO_GAMES.find((g) => g.id === item.ref || g.slug === item.ref);
        if (!game) fail(`Game ${item.ref} no longer exists`);
        snapshots[item.id] = { currentPatch: game!.currentPatch };
        writes.push(() => {
          game!.currentPatch = String(item.payload.version ?? "");
        });
      } else {
        fail(`No loaded kon takes "${item.kind}" in a release`);
      }
    }
    for (const w of writes) w();
    const at = iso(Date.now());
    for (const item of r.items) item.appliedAt = at;
    Object.assign(r, { status: "published", publishedAt: at, publishedBy: by, error: null, failedItemId: null, snapshots, updatedAt: at });
    save();
  };
  /** The minute tick of the core: a scheduled release whose time came is published. */
  const tick = () => {
    for (const r of releases) {
      if (r.status !== "scheduled" || !r.scheduledAt || r.scheduledAt > iso(Date.now())) continue;
      try {
        publishNow(r, null);
      } catch {
        // Left `failed`, with the reason.
      }
    }
  };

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
      refuseOldKeys(body.blocks);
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
      refuseOldKeys(body.blocks);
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
    async getPending(id) {
      await wait(60);
      const v = pending[id];
      if (!v) return null;
      const p = find(id);
      return { ...wire(v), stale: !!v.postUpdatedAt && v.postUpdatedAt !== p.updatedAt };
    },
    async savePending(id, snapshot) {
      await wait(80);
      const p = find(id);
      pending[id] = { id: uuid(), snapshot: wire(snapshot), savedBy: ME.id, writer: { id: ME.id, name: ME.name, image: null }, savedAt: iso(Date.now()), postUpdatedAt: p.updatedAt, stale: false };
      save();
    },
    async discardPending(id) {
      delete pending[id];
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
    async createPreviewLink(id, options) {
      await wait();
      find(id);
      const token = Array.from({ length: 43 }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"[Math.floor(Math.random() * 64)]).join("");
      return { token, path: `/api/blog/preview/${token}`, expiresAt: iso(Date.now() + 72 * 3_600_000), unsaved: options?.unsaved === true };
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
      const copy = translationOf(find(id), locale);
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
    // A teammate opens the same article a moment later, so the demo shows what presence looks like.
    watchPresence(_id, listener) {
      listener({ status: "connecting", people: [] });
      const me = { id: ME.id, name: ME.name };
      const join = setTimeout(() => listener({ status: "live", people: [me, DEMO_COLLEAGUE] }), 1200);
      listener({ status: "live", people: [me] });
      return () => clearTimeout(join);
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
      return DEMO_GAMES.filter((g) => g.title.toLowerCase().includes(s)).map((g) => ({ ...g, glossary: glossaryOfDemo(g.id) }));
    },
    async game(id) {
      await wait(80);
      const g = DEMO_GAMES.find((x) => x.id === id);
      if (!g) throw new ApiError(404, "Game not found");
      return { ...g, glossary: glossaryOfDemo(g.id) };
    },
    async saveGlossary(id, glossary) {
      await wait(300);
      const g = DEMO_GAMES.find((x) => x.id === id);
      if (!g) throw new ApiError(404, "Game not found");
      if (glossary && glossary.length > 300) throw new ApiError(422, "A glossary has at most 300 terms");
      db.glossaries = { ...(db.glossaries ?? structuredClone(DEMO_GLOSSARIES)), [id]: wire(glossary ?? []) };
      save();
      return { ...g, glossary: glossaryOfDemo(id) };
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
    async blockTypes() {
      await wait(60);
      return structuredClone(DEMO_BLOCK_TYPES);
    },
    /** The demo's lists: tier lists, games and two data sets; any other list is not here. */
    async remoteOptions(source) {
      await wait(120);
      const rows: Record<string, Record<string, unknown>[]> = {
        "/tierlist/templates": [
          { slug: "meta-2-1", title: "Meta del parche 2.1" },
          { slug: "soportes-2-1", title: "Mejores soportes 2.1" },
        ],
        "/games": DEMO_GAMES.map((g) => ({ slug: g.slug, title: g.title })),
        "/data-sets": [
          { id: "ds-wuwa-resonators", name: "Resonadores de Wuthering Waves" },
          { id: "ds-hsr-characters", name: "Personajes de Honkai: Star Rail" },
        ],
      };
      const list = rows[source.endpoint];
      if (!list) throw new ApiError(404, "Not found");
      return list.map((r) => ({ value: String(r[source.valueKey]), label: String(r[source.labelKey] ?? r[source.valueKey]) }));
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

    async aiStatus() {
      await wait(60);
      return { ready: true, engine: true, callsLeftToday: 187 };
    },
    /** The demo has no model: the «translation» is the same text, marked, as a draft or an autosave. */
    async translateWithAi(id, locale) {
      await wait(1400);
      const p = find(id);
      if (p.locale === locale) throw new ApiError(400, `The post is already in «${locale}»`, { field: "locale" });
      const group = p.translationGroupId;
      const existing = group ? db.posts.find((x) => x.translationGroupId === group && x.locale === locale) : undefined;
      const mark = `[${locale.toUpperCase()}] `;
      if (existing) {
        if (existing.translatedFromId !== p.id) throw new ApiError(409, "That translation was made from another post", { existingId: existing.id });
        if (db.autosaves[existing.id]) throw new ApiError(409, "You already have unsaved work in that version: save or discard it first");
        db.autosaves[existing.id] = {
          id: uuid(),
          snapshot: wire({ title: mark + p.title, excerpt: p.excerpt, metaTitle: p.metaTitle, metaDescription: p.metaDescription, blocks: p.blocks ?? [], layout: (p.layout ?? undefined) as AutosaveSnapshot["layout"], baseUpdatedAt: existing.updatedAt ?? undefined }),
          savedAt: iso(Date.now()),
          postUpdatedAt: existing.updatedAt,
          stale: false,
        };
        save();
        return { kind: "autosave", postId: existing.id };
      }
      const made = translationOf(p, locale);
      made.title = mark + p.title;
      save();
      return { kind: "draft", postId: made.id };
    },

    /** The demo has no model: rewrites mark the text, suggestions come from the title. */
    async assist({ task, text, title }) {
      await wait(900);
      if (!text.trim()) throw new ApiError(400, "Send the text to work on");
      const base = (title || text).replace(/\s+/g, " ").trim();
      const clip = (t: string, max: number) => (t.length <= max ? t : t.slice(0, t.lastIndexOf(" ", max) > max * 0.6 ? t.lastIndexOf(" ", max) : max).trimEnd());
      const words = text.split(/\s+/);
      switch (task) {
        case "shorten":
          return { task, result: words.slice(0, Math.max(8, Math.ceil(words.length / 2))).join(" "), suggestions: [], glossaryTerms: 0 };
        case "lengthen":
          return { task, result: `${text}\n\n(En la demo no hay modelo: aquí iría el mismo texto desarrollado.)`, suggestions: [], glossaryTerms: 0 };
        case "proofread":
          return { task, result: text.replace(/\s+([,.;:])/g, "$1").replace(/ {2,}/g, " "), suggestions: [], glossaryTerms: 0 };
        case "seo-title":
          return { task, result: null, suggestions: [clip(base, 60), clip(`${base}: guía`, 60), clip(`Cómo ${base.charAt(0).toLowerCase()}${base.slice(1)}`, 60)], glossaryTerms: 0 };
        case "excerpt":
          return { task, result: null, suggestions: [clip(text.replace(/\s+/g, " "), 300), clip(`Todo sobre ${base}.`, 300)], glossaryTerms: 0 };
        default:
          return { task, result: null, suggestions: [clip(`${base}. ${text.replace(/\s+/g, " ")}`, 160), clip(`Lee ${base} y prepárate para el parche.`, 160)], glossaryTerms: 0 };
      }
    },

    async releaseKinds() {
      await wait(60);
      return wire(KINDS);
    },
    async releases(q) {
      await wait();
      tick();
      return releases
        .filter((r) => (!q.site || r.site === q.site) && (!q.status || r.status === q.status) && (!q.game || r.game === q.game))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(releaseOut);
    },
    async release(id) {
      await wait();
      tick();
      return withItems(findRelease(id));
    },
    async createRelease(fields) {
      await wait();
      const at = iso(Date.now());
      const r: DemoRelease = {
        id: uuid(),
        name: fields.name,
        description: fields.description ?? null,
        site: fields.site ?? null,
        game: fields.game ?? null,
        patch: fields.patch ?? null,
        status: fields.scheduledAt ? "scheduled" : "draft",
        scheduledAt: fields.scheduledAt ?? null,
        publishedAt: null,
        revertedAt: null,
        error: null,
        failedItemId: null,
        createdBy: ME.id,
        publishedBy: null,
        createdAt: at,
        updatedAt: at,
        items: [],
        snapshots: {},
      };
      releases.push(r);
      save();
      return releaseOut(r);
    },
    async updateRelease(id, fields) {
      await wait();
      const r = editable(id);
      if (fields.name !== undefined) r.name = fields.name;
      if (fields.description !== undefined) r.description = fields.description;
      if (fields.site !== undefined) r.site = fields.site;
      if (fields.game !== undefined) r.game = fields.game;
      if (fields.patch !== undefined) r.patch = fields.patch;
      if (fields.scheduledAt !== undefined) {
        r.scheduledAt = fields.scheduledAt;
        r.status = fields.scheduledAt ? "scheduled" : "draft";
      }
      r.updatedAt = iso(Date.now());
      save();
      return releaseOut(r);
    },
    async deleteRelease(id) {
      await wait();
      editable(id);
      releases.splice(releases.findIndex((r) => r.id === id), 1);
      save();
    },
    async addReleaseItem(id, input) {
      await wait();
      const r = editable(id);
      const kind = KINDS.find((k) => k.kind === input.kind);
      if (!kind) throw new ApiError(422, `No loaded kon takes "${input.kind}" in a release`);
      if (!kind.actions.includes(input.action)) throw new ApiError(422, `${input.kind} takes ${kind.actions.join(", ")}`);
      const payload = input.payload ?? {};
      const title = describeItem(input.kind, input.ref, payload);
      if (!title) throw new ApiError(404, `${input.kind} "${input.ref}" not found`);
      if (input.action === "apply-pending" && !pending[input.ref]) throw new ApiError(409, `Post ${input.ref} has no pending version to apply`);
      if (r.items.some((i) => i.kind === input.kind && i.ref === input.ref)) throw new ApiError(409, `${input.kind} "${input.ref}" is already in this release`);
      const item: ReleaseItem = { id: uuid(), kind: input.kind, ref: input.ref, action: input.action, payload, title, position: r.items.length, appliedAt: null };
      r.items.push(item);
      r.updatedAt = iso(Date.now());
      save();
      return wire(item);
    },
    async removeReleaseItem(id, itemId) {
      await wait();
      const r = editable(id);
      const at = r.items.findIndex((i) => i.id === itemId);
      if (at < 0) throw new ApiError(404, "Item not found");
      r.items.splice(at, 1);
      save();
    },
    async publishRelease(id) {
      await wait(500);
      const r = findRelease(id);
      if (!EDITABLE.has(r.status)) throw new ApiError(409, `The release is ${r.status}: it cannot be published`);
      publishNow(r, ME.id);
      return releaseOut(r);
    },
    async revertRelease(id) {
      await wait(500);
      const r = findRelease(id);
      if (r.status !== "published") throw new ApiError(409, `The release is ${r.status}: only a published one reverts`);
      for (const item of [...r.items].sort((a, b) => b.position - a.position)) {
        const before = r.snapshots[item.id] as Record<string, unknown> | undefined;
        if (!before) continue;
        if (item.kind === "blog:post" && item.action === "apply-pending") {
          const post = db.posts.find((p) => p.id === item.ref);
          if (post) Object.assign(post, before.fields as Partial<DemoPost>, { updatedAt: iso(Date.now()) });
          pending[item.ref] ??= before.pending as PendingVersion;
        } else if (item.kind === "blog:post") {
          const post = db.posts.find((p) => p.id === item.ref);
          if (post) Object.assign(post, { status: before.status, publishedAt: before.publishedAt, updatedAt: iso(Date.now()) });
        } else if (item.kind === "games:patch") {
          const game = DEMO_GAMES.find((g) => g.id === item.ref || g.slug === item.ref);
          if (game) game.currentPatch = (before.currentPatch as string | null) ?? null;
        }
      }
      const at = iso(Date.now());
      Object.assign(r, { status: "reverted", revertedAt: at, updatedAt: at });
      save();
      return releaseOut(r);
    },
  };
}
