/**
 * The link for the site's preview, without ever publishing by accident
 * ============================================================================
 *
 * The preview reads the post from Kitsuden, so what it shows is what the server has. Before, the
 * CMS saved the post first, and on a PUBLISHED post a save is what readers see: opening the preview
 * pushed half-finished changes to the live site. Now:
 *
 *   · The unsaved work goes to the server's autosave (`draft.flush()`), which never touches the
 *     post, and the link asks kon-blog 2.5.0 to show that autosave (`unsaved: true`).
 *   · An older kon-blog shows only what was saved. A post that is not published is not on the site,
 *     so it is still saved first, as before. A published one is never saved from here: the preview
 *     shows the live version and says so.
 */
import type { CmsApi } from "#lib/api/client.ts";
import type { Post } from "#lib/api/types.ts";

import type { SaveState } from "./draft.svelte.ts";
import type { Site } from "./sites.ts";

export interface SiteLink {
  /** The site's preview page with the token; null for a site without one. */
  url: string | null;
  token: string;
  /** The preview shows the unsaved work too (kon-blog 2.5.0). */
  unsaved: boolean;
  /** Something the person should know about what they are looking at; empty when nothing. */
  note: string;
}

export interface LinkDraft {
  id: string;
  post: Post | null;
  state: SaveState;
  flush(): Promise<boolean>;
  save(): Promise<boolean>;
}

export const NOTE_LIVE_ONLY =
  "Este Kitsuden enseña en la vista previa solo lo guardado, y en un artículo publicado guardar es publicar: tus últimos cambios no salen aquí hasta que pulses Actualizar.";
export const NOTE_BEHIND = "No se pudo mandar tu último cambio a Kitsuden: la vista previa puede ir un poco por detrás.";

export async function siteLink(site: Site, draft: LinkDraft, api: Pick<CmsApi, "createPreviewLink">): Promise<SiteLink | null> {
  const flushed = await draft.flush();
  let link;
  try {
    link = await api.createPreviewLink(draft.id, { unsaved: true });
  } catch {
    return null;
  }
  let note = "";
  if (link.unsaved) {
    if (!flushed) note = NOTE_BEHIND;
  } else if (draft.state === "dirty") {
    if (draft.post?.status === "published") note = NOTE_LIVE_ONLY;
    else if (!(await draft.save())) return null;
  }
  return {
    url: site.previewUrl ? site.previewUrl.replace("{token}", encodeURIComponent(link.token)) : null,
    token: link.token,
    unsaved: link.unsaved,
    note,
  };
}
