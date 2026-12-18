/** Words and dates in Spanish, for the screens. */
import type { PostStatus, ReviewState } from "#lib/api/types.ts";

export const STATUS: Record<PostStatus, { label: string; variant: "secondary" | "success" | "info" | "warning" }> = {
  draft: { label: "Borrador", variant: "secondary" },
  published: { label: "Publicado", variant: "success" },
  scheduled: { label: "Programado", variant: "info" },
  archived: { label: "Archivado", variant: "warning" },
};

export const REVIEW: Record<ReviewState, { label: string; variant: "secondary" | "success" | "info" | "warning" } | null> = {
  none: null,
  requested: { label: "En revisión", variant: "info" },
  approved: { label: "Aprobado", variant: "success" },
  changes_requested: { label: "Con cambios pedidos", variant: "warning" },
};

export const LANGUAGES: Record<string, string> = {
  es: "Español",
  en: "Inglés",
  pt: "Portugués",
  "pt-BR": "Portugués (Brasil)",
  fr: "Francés",
  de: "Alemán",
  it: "Italiano",
  ja: "Japonés",
};

export const language = (code: string) => LANGUAGES[code] ?? code;

const dateFmt = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const rel = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

export function date(value: string | null | undefined): string {
  return value ? dateFmt.format(new Date(value)) : "—";
}

export function dateTime(value: string | null | undefined): string {
  return value ? timeFmt.format(new Date(value)) : "—";
}

/** «hace 3 minutos», «mañana»… */
export function ago(value: string | number | null | undefined): string {
  if (value == null) return "—";
  const t = typeof value === "number" ? value : new Date(value).getTime();
  const diff = (t - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "ahora mismo";
  if (abs < 3600) return rel.format(Math.round(diff / 60), "minute");
  if (abs < 86_400) return rel.format(Math.round(diff / 3600), "hour");
  if (abs < 30 * 86_400) return rel.format(Math.round(diff / 86_400), "day");
  return dateFmt.format(new Date(t));
}

/** A `datetime-local` value (local time, minutes) and back. */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Spanish for the API's English SEO warnings: the known ones, else the API's text. */
export function seoWarning(text: string): string {
  const t = text.replace(/^\[WhatsApp\]\s*/, "");
  const wa = text.startsWith("[WhatsApp]") ? "WhatsApp: " : "";
  const known: [RegExp, string][] = [
    [/title is (too )?short/i, "El título es corto: apunta a 30-60 caracteres."],
    [/title is (too )?long/i, "El título es largo: se cortará en Google por encima de 60 caracteres."],
    [/(meta )?description is missing/i, "Falta la descripción para buscadores."],
    [/description is (too )?short/i, "La descripción es corta: apunta a 120-160 caracteres."],
    [/description is (too )?long/i, "La descripción es larga: se cortará por encima de 160 caracteres."],
    [/keyword/i, "La palabra clave no aparece donde debería (título, descripción o primer párrafo)."],
  ];
  for (const [re, es] of known) if (re.test(t)) return wa + es;
  return wa + t;
}
