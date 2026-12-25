/**
 * Faces for the presence row: the room gives ids, and an editor cannot list the team (the core's
 * `/api/users` is the admin's), so names come from what the editor already has open: the session,
 * the post's author, the lock's holder. Anyone else is «Alguien del equipo».
 */
import type { PresencePerson } from "#lib/api/presence.ts";

export interface KnownPerson {
  name: string;
  image?: string | null;
}

export interface Face {
  id: string;
  name: string;
  src: string | null;
}

export const SOMEONE = "Alguien del equipo";

/** Ids → names, from every source that names someone; the first name found wins. */
export function knownPeople(sources: ({ id: string; name?: string | null; displayName?: string | null; image?: string | null } | null | undefined)[]): Map<string, KnownPerson> {
  const known = new Map<string, KnownPerson>();
  for (const s of sources) {
    const name = s?.name?.trim() || s?.displayName?.trim();
    if (!s?.id || !name || known.has(s.id)) continue;
    known.set(s.id, { name, image: s.image ?? null });
  }
  return known;
}

/** The others in the room, named, without the person looking. */
export function othersIn(people: PresencePerson[], selfId: string | null | undefined, known: Map<string, KnownPerson>): Face[] {
  return people
    .filter((p) => p.id !== selfId)
    .map((p) => {
      const k = known.get(p.id);
      return { id: p.id, name: p.name || k?.name || SOMEONE, src: p.image ?? k?.image ?? null };
    });
}

/** «Marta Ortega también está en este artículo», «Marta y 2 más…». */
export function presenceLabel(faces: Face[]): string {
  if (faces.length === 0) return "";
  const [first] = faces;
  if (faces.length === 1) return `${first.name} también está en este artículo`;
  const rest = faces.length - 1;
  return `${first.name} y ${rest} ${rest === 1 ? "persona más están" : "personas más están"} en este artículo`;
}
