/**
 * «Día de parche»: what the screens say about a content release (the core's `/api/releases`,
 * `docs/releases.md` in Kitsuden). A release groups the changes that go out with a game's patch
 * (the guides, the patch notes, the game's `currentPatch`) and publishes them in one transaction:
 * all of them or none. Reverting puts each one back as it was.
 *
 * Only words and rules here; the API calls are in `api/client.ts`.
 */
import type { Release, ReleaseItem, ReleaseStatus } from "../api/types.ts";

type Variant = "secondary" | "success" | "info" | "warning" | "error";

export const RELEASE_STATUS: Record<ReleaseStatus, { label: string; variant: Variant }> = {
  draft: { label: "Borrador", variant: "secondary" },
  scheduled: { label: "Programado", variant: "info" },
  publishing: { label: "Publicando", variant: "info" },
  published: { label: "Publicado", variant: "success" },
  failed: { label: "Falló", variant: "error" },
  reverting: { label: "Deshaciendo", variant: "warning" },
  reverted: { label: "Deshecho", variant: "warning" },
};

/** The statuses the core lets change (`EDITABLE` in `lib/releases.ts`). */
const EDITABLE: ReadonlySet<ReleaseStatus> = new Set(["draft", "scheduled", "failed"]);

export const canEdit = (r: Pick<Release, "status">) => EDITABLE.has(r.status);
export const canPublish = (r: Pick<Release, "status">, items: number) => EDITABLE.has(r.status) && items > 0;
export const canRevert = (r: Pick<Release, "status">) => r.status === "published";
/** Publishing or reverting right now: the screen reads it again until it settles. */
export const isBusy = (r: Pick<Release, "status">) => r.status === "publishing" || r.status === "reverting";

/** What kind of thing a change is, in the newsroom's words. */
export function kindLabel(kind: string): string {
  switch (kind) {
    case "blog:post":
      return "Artículo";
    case "games:patch":
      return "Parche del juego";
    case "blocks:page":
      return "Página";
    default:
      return kind;
  }
}

/** What the change does when the release goes out. */
export function actionLabel(item: Pick<ReleaseItem, "kind" | "action" | "payload">): string {
  if (item.kind === "games:patch" && item.action === "set-patch") {
    const v = typeof item.payload.version === "string" ? item.payload.version.trim() : "";
    return v ? `Pasa al parche ${v}` : "Cambia el parche";
  }
  if (item.action === "publish") return "Se publica";
  if (item.action === "unpublish") return "Se retira de la web";
  if (item.kind === "blog:post" && item.action === "apply-pending") return "Sale su versión del parche";
  return item.action;
}

/** The order the release groups appear in on the list: what needs attention first. */
export const GROUPS: { id: string; label: string; statuses: ReleaseStatus[] }[] = [
  { id: "attention", label: "Necesitan atención", statuses: ["failed", "publishing", "reverting"] },
  { id: "upcoming", label: "Próximos", statuses: ["scheduled", "draft"] },
  { id: "done", label: "Ya salieron", statuses: ["published", "reverted"] },
];

/** Releases by group, each group soonest first (scheduled by date, then drafts, newest first). */
export function grouped(list: Release[]): { id: string; label: string; releases: Release[] }[] {
  const key = (r: Release) => r.scheduledAt ?? r.publishedAt ?? r.revertedAt ?? r.updatedAt;
  return GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    releases: list
      .filter((r) => g.statuses.includes(r.status))
      .sort((a, b) => {
        if (g.id === "upcoming") {
          if (a.scheduledAt && !b.scheduledAt) return -1;
          if (!a.scheduledAt && b.scheduledAt) return 1;
          if (a.scheduledAt && b.scheduledAt) return a.scheduledAt.localeCompare(b.scheduledAt);
          return b.updatedAt.localeCompare(a.updatedAt);
        }
        return key(b).localeCompare(key(a));
      }),
  })).filter((g) => g.releases.length > 0);
}

/**
 * A release keeps the game as plain text, the game's slug here (`wuthering-waves`). Its title,
 * when the screen has no better source: `Wuthering Waves`.
 */
export function gameName(slug: string | null | undefined): string {
  if (!slug) return "";
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** The game's title from a `games:patch` change (`Wuthering Waves → 2.4`), the best source there is. */
export function gameTitleFrom(items: Pick<ReleaseItem, "kind" | "title">[]): string | null {
  const t = items.find((i) => i.kind === "games:patch")?.title;
  const name = t?.split("→")[0]?.trim();
  return name || null;
}

/** «Wuthering Waves 2.4»: the game and the patch, when the release says them. */
export function patchLine(r: Pick<Release, "game" | "patch">, gameTitle?: string | null): string {
  const game = gameTitle ?? r.game;
  if (game && r.patch) return `${game} · parche ${r.patch}`;
  if (game) return game;
  if (r.patch) return `Parche ${r.patch}`;
  return "";
}

/** The failed change, and the core's reason, for the failure notice. */
export function failure(r: Pick<Release, "status" | "error" | "failedItemId">, items: ReleaseItem[]): { item: ReleaseItem | null; reason: string } | null {
  if (r.status !== "failed") return null;
  return { item: items.find((i) => i.id === r.failedItemId) ?? null, reason: r.error ?? "Kitsuden no dijo por qué." };
}

/** A version as kon-games stores it (`patchVersion`): 1 to 40 characters once trimmed (`2.4`, `Season 4`). */
export function validPatch(v: string): boolean {
  const t = v.trim();
  return t.length >= 1 && t.length <= 40;
}
