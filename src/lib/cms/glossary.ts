/**
 * A game's glossary as the screen edits it (kon-games 2.6.0 `games.glossary`): one row per term,
 * with «No traducir» or its official name in each of the site's languages, and a note for the team.
 * kon-blog hands the AI the terms an article uses, for translations and writing help.
 *
 * The limits are kon-games' own (games.routes.ts `GLOSSARY`), checked here so a row says what is
 * wrong before saving. kon-games has no version check on a game, so `saveGlossary` reads the game
 * again first: if someone changed the glossary meanwhile, the screen asks before writing over it.
 */
import type { CmsApi } from "#lib/api/client.ts";
import type { Game, GlossaryEntry } from "#lib/api/types.ts";

export const GLOSSARY_MAX = 300;
export const TERM_MAX = 120;
export const NOTE_MAX = 300;
const LOCALE = /^[a-z]{2}(-[A-Z]{2})?$/;

export interface GlossaryRow {
  /** Only for the screen ({#each} key, focus): never sent. */
  key: string;
  term: string;
  keep: boolean;
  translations: Record<string, string>;
  note: string;
}

let seq = 0;
export const newRow = (term = ""): GlossaryRow => ({ key: `r${++seq}`, term, keep: false, translations: {}, note: "" });

export function rowsOf(entries: GlossaryEntry[] | null | undefined): GlossaryRow[] {
  return (entries ?? []).map((e) => ({
    ...newRow(e.term),
    keep: e.keep === true,
    translations: { ...(e.translations ?? {}) },
    note: e.note ?? "",
  }));
}

const blank = (r: GlossaryRow) => !r.term.trim() && !r.note.trim() && !Object.values(r.translations).some((v) => v.trim());

/** What is sent: trimmed, empty rows left out; a term kept as it is has no translations. Empty is null. */
export function entriesOf(rows: GlossaryRow[]): GlossaryEntry[] | null {
  const out: GlossaryEntry[] = [];
  for (const r of rows) {
    if (blank(r)) continue;
    const entry: GlossaryEntry = { term: r.term.trim() };
    if (r.keep) entry.keep = true;
    else {
      const translations = Object.fromEntries(
        Object.entries(r.translations)
          .map(([locale, v]) => [locale, v.trim()] as const)
          .filter(([locale, v]) => v && LOCALE.test(locale)),
      );
      if (Object.keys(translations).length) entry.translations = translations;
    }
    if (r.note.trim()) entry.note = r.note.trim();
    out.push(entry);
  }
  return out.length ? out : null;
}

/**
 * One entry as what it means, whatever order its keys came in. Kitsuden stores the glossary as
 * jsonb, which gives the keys back sorted (`keep` before `term`): comparing the text made a saved
 * glossary look changed for good. A kept term has no names, as `entriesOf` sends it.
 */
const meaning = (e: GlossaryEntry) => [
  e.term,
  e.keep === true,
  e.keep === true
    ? []
    : Object.entries(e.translations ?? {})
        .filter(([, v]) => v)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  e.note ?? "",
];

/** The same terms in the same order, with the same meaning. Empty and null are the same. */
export const sameGlossary = (a: GlossaryEntry[] | null | undefined, b: GlossaryEntry[] | null | undefined) =>
  JSON.stringify((a ?? []).map(meaning)) === JSON.stringify((b ?? []).map(meaning));

export interface GlossaryProblems {
  /** By row key: what is wrong with that row. */
  rows: Map<string, string>;
  /** Of the whole list. */
  list: string | null;
}

export function problemsOf(rows: GlossaryRow[]): GlossaryProblems {
  const problems = new Map<string, string>();
  const seen = new Map<string, string>();
  let count = 0;
  for (const r of rows) {
    if (blank(r)) continue;
    count++;
    const term = r.term.trim();
    const key = term.toLowerCase();
    if (!term) problems.set(r.key, "Escribe el término.");
    else if (term.length > TERM_MAX) problems.set(r.key, `El término va hasta ${TERM_MAX} caracteres.`);
    else if (seen.has(key)) problems.set(r.key, `«${term}» ya está en la lista.`);
    else if (!r.keep && Object.values(r.translations).some((v) => v.trim().length > TERM_MAX)) problems.set(r.key, `Cada nombre va hasta ${TERM_MAX} caracteres.`);
    else if (r.note.trim().length > NOTE_MAX) problems.set(r.key, `La nota va hasta ${NOTE_MAX} caracteres.`);
    else if (!r.keep && !Object.values(r.translations).some((v) => v.trim())) problems.set(r.key, "Marca «No traducir» o escribe su nombre en algún idioma.");
    if (term) seen.set(key, r.key);
  }
  return { rows: problems, list: count > GLOSSARY_MAX ? `Un glosario tiene hasta ${GLOSSARY_MAX} términos; este tiene ${count}.` : null };
}

/** The languages the screen shows: the site's, then any other the glossary already has. */
export function localesOf(siteLocales: string[], rows: GlossaryRow[]): string[] {
  const out = [...siteLocales];
  for (const r of rows) for (const l of Object.keys(r.translations)) if (!out.includes(l)) out.push(l);
  return out;
}

/** Rows whose term, names or note contain `query` (accents and case ignored). */
export function filterRows(rows: GlossaryRow[], query: string): GlossaryRow[] {
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = fold(query.trim());
  if (!q) return rows;
  return rows.filter((r) => [r.term, r.note, ...Object.values(r.translations)].some((v) => fold(v).includes(q)));
}

export type SaveOutcome = { kind: "saved"; game: Game } | { kind: "conflict"; theirs: GlossaryEntry[] | null };

/**
 * Saves `rows` over `base` (the glossary the screen loaded). Unless `force`, it reads the game
 * first and stops when its glossary is no longer `base`.
 */
export async function saveGlossary(
  api: Pick<CmsApi, "game" | "saveGlossary">,
  gameId: string,
  base: GlossaryEntry[] | null,
  rows: GlossaryRow[],
  force = false,
): Promise<SaveOutcome> {
  if (!force) {
    const now = await api.game(gameId);
    if (!sameGlossary(now.glossary, base)) return { kind: "conflict", theirs: now.glossary ?? null };
  }
  return { kind: "saved", game: await api.saveGlossary(gameId, entriesOf(rows)) };
}
