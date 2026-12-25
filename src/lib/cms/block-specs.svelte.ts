/**
 * The block types the core declares (V2, core #114), read once per page life and shared by every
 * card form, the publish checks and the site frame. Until they arrive, or on a core that does not
 * declare them, `specOf` answers null and the cards keep the forms written in `cards.ts`.
 *
 * Also the lists a `remote-select` field picks from, read once per list.
 */
import type { CmsApi } from "../api/client.ts";
import type { BlockTypeSpec, RemoteOption, RemoteSource } from "../api/types.ts";

export const blockSpecs = $state<{ byType: ReadonlyMap<string, BlockTypeSpec>; loaded: boolean }>({ byType: new Map(), loaded: false });

let started: Promise<void> | null = null;

/** Reads the declared types once; later calls wait for the same read. Never throws. */
export function loadBlockSpecs(api: CmsApi): Promise<void> {
  started ??= api
    .blockTypes()
    .then((types) => {
      blockSpecs.byType = new Map(types.filter((t) => Array.isArray(t.fields) && t.fields.length > 0).map((t) => [t.type, t]));
    })
    .catch(() => {})
    .finally(() => {
      blockSpecs.loaded = true;
    });
  return started;
}

/** The declared type of a card, if the core declares it. */
export const specOf = (kind: string): BlockTypeSpec | null => blockSpecs.byType.get(kind) ?? null;

const lists = new Map<string, Promise<RemoteOption[]>>();

/** A remote-select's options, read once per list. A failure is not kept: the next form asks again. */
export function remoteOptions(api: CmsApi, source: RemoteSource): Promise<RemoteOption[]> {
  const key = `${source.endpoint}|${source.listKey}|${source.valueKey}|${source.labelKey}`;
  let list = lists.get(key);
  if (!list) {
    list = api.remoteOptions(source);
    lists.set(key, list);
    list.catch(() => lists.delete(key));
  }
  return list;
}

/** For tests: forget what was read. */
export function resetBlockSpecs() {
  started = null;
  lists.clear();
  blockSpecs.byType = new Map();
  blockSpecs.loaded = false;
}
