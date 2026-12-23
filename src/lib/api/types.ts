/**
 * What kon-blog 2.3.0 and the core answer, as far as this app reads it. Each shape follows the
 * route's output schema (kon-blog `src/schemas.ts`, `src/editorial.ts`, `src/workflow.ts`).
 */

export type PostStatus = "draft" | "published" | "scheduled" | "archived";
export type ReviewState = "none" | "requested" | "approved" | "changes_requested";
export type Layout = "article" | "tips";

/** A block of a post: `{ id, type, data, order }` (`ContentBlock`, shared render-blocks.ts). */
export interface ContentBlock {
  id: string;
  type: string;
  data: Record<string, unknown>;
  order?: number;
}

export interface SaveWarning {
  code: "unknown-block-type";
  type: string;
  blockIds: string[];
  message: string;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: unknown;
  status: PostStatus;
  publishedAt: string | null;
  plannedAt?: string | null;
  authorId: string | null;
  author?: { id: string; displayName: string; image: string | null } | null;
  metaTitle: string | null;
  metaDescription: string | null;
  featuredImageId: string | null;
  blocks: ContentBlock[] | null;
  commentsEnabled: boolean | null;
  layout: string | null;
  locale: string;
  translationGroupId: string | null;
  gameIds?: string[];
  tagIds?: string[];
  reviewState?: ReviewState;
  blocksHtml?: string;
  /** kon-blog 2.4.0: who can read it. Older kon-blog: absent (everything is public). */
  access?: Access;
  accessTierIds?: string[] | null;
  /** kon-blog 2.4.0: email on publish. null/absent: kon-newsletter's default (the first newsletter). */
  emailMode?: EmailMode | null;
  emailNewsletterId?: string | null;
  /** kon-blog 2.4.0: the game version the article was written for. */
  gamePatch?: string | null;
  warnings?: SaveWarning[];
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PostRow extends Omit<Post, "blocks" | "content"> {
  categories?: { id: string; name: string; slug: string }[];
  gameIds: string[];
}

export interface Page<T> {
  docs: T[];
  totalDocs: number;
  totalPages: number;
  page: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/** The fields a save may send (kon-blog createPostSchema / updatePostSchema). */
export interface PostInput {
  title?: string;
  slug?: string;
  content?: string;
  excerpt?: string;
  metaTitle?: string;
  metaDescription?: string;
  status?: PostStatus;
  publishedAt?: string | null;
  plannedAt?: string | null;
  featuredImageId?: string;
  blocks?: ContentBlock[];
  gameIds?: string[];
  commentsEnabled?: boolean;
  layout?: Layout;
  locale?: string;
  translationGroupId?: string | null;
  access?: Access;
  accessTierIds?: string[] | null;
  emailMode?: EmailMode | null;
  emailNewsletterId?: string | null;
  gamePatch?: string | null;
  expectedUpdatedAt?: string;
}

export type Access = "public" | "members" | "paid";
export type EmailMode = "web_and_email" | "email_only" | "none";

export interface PostSummary {
  id: string;
  title: string;
  slug: string;
  locale: string;
  status: PostStatus;
  authorId: string | null;
  reviewState: ReviewState;
  reviewRequestedBy: string | null;
  reviewRequestedAt: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface CalendarEntry {
  id: string;
  title: string;
  slug: string;
  locale: string;
  status: PostStatus;
  date: string;
  plannedAt?: string | null;
  publishedAt?: string | null;
}

export interface LockState {
  locked: boolean;
  mine: boolean;
  holder: { id: string; name: string | null } | null;
  expiresAt: string | null;
}

export interface AutosaveSnapshot {
  title?: string;
  excerpt?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  blocks?: ContentBlock[];
  layout?: Layout;
  baseUpdatedAt?: string;
}

export interface Autosave {
  id: string;
  snapshot: AutosaveSnapshot;
  savedAt: string;
  postUpdatedAt: string | null;
  stale: boolean;
}

/**
 * A published post's next text, waiting for a release (kon-blog 2.6.0, `PUT /:id/pending`): one per
 * post. A release applies it with the `blog:post` action `apply-pending`.
 */
export interface PendingVersion {
  id: string;
  snapshot: AutosaveSnapshot;
  savedBy: string;
  writer: Writer | null;
  savedAt: string;
  postUpdatedAt: string | null;
  /** The post was saved after this version was. */
  stale: boolean;
}

export interface Writer {
  id: string;
  name: string;
  image: string | null;
}

export interface RevisionSummary {
  id: string;
  kind: "revision" | "autosave";
  savedBy: string | null;
  writer: Writer | null;
  title: string | null;
  words: number;
  createdAt: string;
  postUpdatedAt: string | null;
}

export interface Revision extends RevisionSummary {
  snapshot: Record<string, unknown>;
}

export interface Translation {
  id: string;
  locale: string;
  slug: string;
  title: string;
  status: PostStatus;
  updatedAt: string | null;
  current: boolean;
  translatedFromId: string | null;
  outdated: boolean;
}

export interface TranslationList {
  groupId: string | null;
  docs: Translation[];
  missingLocales: string[];
}

export interface Note {
  id: string;
  body: string;
  author: { id: string; name: string | null } | null;
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface PreviewLink {
  token: string;
  path: string;
  expiresAt: string;
  /**
   * The link also shows the unsaved work (the server autosave) of whoever made it (kon-blog 2.5.0).
   * False on an older kon-blog: the preview shows only what was saved.
   */
  unsaved: boolean;
}

export interface SeoCheck {
  valid: boolean;
  warnings: string[];
  [key: string]: unknown;
}

export interface MediaItem {
  id: string;
  filename: string;
  mimeType: string;
  url: string;
  altText?: string | null;
  caption?: string | null;
  width?: number | null;
  height?: number | null;
  /** Core media: where crops keep the subject (0–1 each). */
  focalPoint?: { x: number; y: number } | null;
}

export interface MediaChanges {
  altText?: string;
  caption?: string;
  focalPoint?: { x: number; y: number } | null;
}

export interface Game {
  id: string;
  title: string;
  slug: string;
  /** kon-games: the game's current version, for the outdated-patch notice. */
  currentPatch?: string | null;
  /** kon-games 2.6.0: names kon-blog's AI keeps or translates its own way. */
  glossary?: GlossaryEntry[] | null;
}

/**
 * One term of a game's glossary (kon-games 2.6.0 `games.glossary`): a name never translated
 * (`keep`), or its official name per language. kon-blog gives the AI the terms its text uses.
 */
export interface GlossaryEntry {
  term: string;
  keep?: boolean;
  /** { es: "Eco", pt: "Eco" } */
  translations?: Record<string, string>;
  note?: string;
}

/** A membership plan (kon-members `GET /tiers`). */
export interface Tier {
  id: string;
  name: string;
  level?: number;
}

/** A newsletter list (kon-newsletter `GET /newsletters`). */
export interface Newsletter {
  id: string;
  name: string;
}

/** A text the core serves in its two languages (`@kitsuden/shared` block-fields). */
export interface SpecText {
  en: string;
  es: string;
}

/** How a block field is filled in (core 0.9.x, `GET /api/page-builder/block-types` `fields`). */
export type BlockInput = "text" | "textarea" | "url" | "select" | "number" | "boolean" | "json" | "image" | "gallery" | "remote-select";

/** Where a `remote-select` takes its options from: a list another kon answers. */
export interface RemoteSource {
  /** Relative to `/api`, e.g. `/tierlist/templates`. */
  endpoint: string;
  listKey: string;
  valueKey: string;
  labelKey: string;
}

export interface BlockFieldSpec {
  key: string;
  /** A newer core may add inputs: an editor that does not know one shows it as text. */
  input: BlockInput | (string & {});
  label: SpecText;
  required?: boolean;
  placeholder?: SpecText | string;
  help?: SpecText;
  options?: { value: string; label: SpecText }[];
  source?: RemoteSource;
}

/** One block type as the core serves it. `fields` only where the core declares them (#114). */
export interface BlockTypeSpec {
  type: string;
  label?: SpecText;
  described?: boolean;
  fields?: BlockFieldSpec[];
}

export interface RemoteOption {
  value: string;
  label: string;
}

export interface PickItem {
  id: string;
  slug: string;
  name: string;
  game: string | null;
}

export interface Session {
  user: { id: string; name: string; email: string; role?: string | null; image?: string | null };
}

// ─── Content releases (the core's /api/releases, docs/releases.md) ─────────────

export type ReleaseStatus = "draft" | "scheduled" | "publishing" | "published" | "failed" | "reverting" | "reverted";

/** A release: changes of several kons that publish together, or not at all. */
export interface Release {
  id: string;
  name: string;
  description: string | null;
  /** The site's key (this app's site id). */
  site: string | null;
  game: string | null;
  patch: string | null;
  status: ReleaseStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  revertedAt: string | null;
  /** Why the last publish or revert failed. */
  error: string | null;
  failedItemId: string | null;
  createdBy: string | null;
  publishedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One change in a release: `kind` is `<kon>:<kind>` (`blog:post`, `games:patch`, `blocks:page`). */
export interface ReleaseItem {
  id: string;
  kind: string;
  ref: string;
  action: string;
  payload: Record<string, unknown>;
  /** What the kon calls it (`describe`), when it still exists. */
  title: string | null;
  position: number;
  appliedAt: string | null;
}

export interface ReleaseWithItems extends Release {
  items: ReleaseItem[];
}

/** What a release can carry here (`GET /api/releases/kinds`). */
export interface ReleaseKind {
  kind: string;
  label: string;
  actions: string[];
}

export interface ReleaseFields {
  name?: string;
  description?: string | null;
  site?: string | null;
  game?: string | null;
  patch?: string | null;
  /** ISO time; `null` takes it off the schedule. */
  scheduledAt?: string | null;
}

// ─── AI translation (kon-blog 2.5.0) ──────────────────────────────────────────

/** `GET /api/blog/ai/settings`, reduced to what the editor needs. */
export interface AiStatus {
  /** An agent engine and a chosen translator: translation can run. */
  ready: boolean;
  /** The installation has an agent engine at all. */
  engine: boolean;
  callsLeftToday: number;
}

/**
 * `POST /api/blog/:id/ai-translations`: either a new DRAFT post in that language (`post`), or,
 * when that language already has a version made from this post, the caller's autosave of it.
 */
export interface AiTranslation {
  kind: "draft" | "autosave";
  /** The post to open: the new draft, or the version whose autosave was written. */
  postId: string;
}

/** What the AI can do with a piece of text (kon-blog 2.6.0, `POST /api/blog/ai/assist`). */
export type AssistTask = "shorten" | "lengthen" | "proofread" | "seo-title" | "excerpt" | "meta-description";

export interface AssistResult {
  task: AssistTask;
  /** shorten, lengthen, proofread: the new text. */
  result: string | null;
  /** seo-title, excerpt, meta-description: up to 3 proposals. */
  suggestions: string[];
  /** Terms of the game's glossary the model was given. */
  glossaryTerms: number;
}

/** An answer that was not 2xx, with what the API said. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
  /** 409 from a lock held by someone else (kon-blog `lockedAnswer`). */
  get locked(): { id: string | null; name: string | null; expiresAt: string } | null {
    const lock = this.body.lock as { heldBy?: string; name?: string | null; expiresAt?: string } | undefined;
    return this.status === 409 && lock?.expiresAt
      ? { id: typeof lock.heldBy === "string" ? lock.heldBy : null, name: lock.name ?? null, expiresAt: lock.expiresAt }
      : null;
  }
  /** 409 from expectedUpdatedAt: someone saved after this copy was opened. */
  get conflict(): boolean {
    return this.status === 409 && "currentUpdatedAt" in this.body;
  }
}
