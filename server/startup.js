/**
 * What the server says when it starts: how it is set up, and the mistakes that would otherwise
 * show up later as a sign-in that fails with no reason (`docker logs` is where people look).
 *
 * Nothing here stops the server: Kitsuden may come up after the CMS, and a demo needs nothing.
 */

/**
 * The settings in a few lines, and the warnings about them. No value that could be a secret is
 * printed: the CMS holds none, and KTG_SITES is summarised, not echoed.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {{ lines: string[], warnings: string[] }}
 */
export function describeConfig(env) {
  const lines = [];
  const warnings = [];
  const api = env.KITSUDEN_API_URL || "";
  const origin = env.ORIGIN || "";
  const base = env.KTG_CMS_BASE ?? "";

  lines.push(api ? `Kitsuden: ${api}` : "Kitsuden: none (KITSUDEN_API_URL is empty): an in-memory demo");
  lines.push(`Public address: ${origin ? origin + base : "not set (ORIGIN)"}`);
  if (env.KTG_SITES) lines.push("Sites: from KTG_SITES");
  else if (env.KTG_SITES_FILE) lines.push(`Sites: from ${env.KTG_SITES_FILE}`);
  else lines.push(api ? "Sites: one, with the whole blog (no KTG_SITES)" : "Sites: the demo's");
  if (env.ADDRESS_HEADER) lines.push(`Visitor address: header ${env.ADDRESS_HEADER} (depth ${env.XFF_DEPTH || 1})`);

  if (!origin) {
    warnings.push(
      "ORIGIN is not set. Set it to the address people open, e.g. ORIGIN=https://cms.example.com: behind a proxy " +
        "or HTTPS, sign-in and live presence are refused without it.",
    );
  } else {
    let url;
    try {
      url = new URL(origin);
    } catch {
      warnings.push(`ORIGIN is not a URL: ${origin}`);
    }
    if (url && (url.pathname !== "/" || url.search)) warnings.push(`ORIGIN must be an origin only (no path): ${origin}. A path goes in KTG_CMS_BASE, at build time.`);
    if (url && url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      warnings.push(`ORIGIN is plain http (${origin}): Kitsuden's session cookie is Secure on an HTTPS Kitsuden, and browsers drop it over http.`);
    }
  }
  if (api && origin) {
    lines.push(`In Kitsuden, ALLOWED_ORIGINS must include ${new URL(origin).origin}`);
  }
  return { lines, warnings };
}

/**
 * Asks Kitsuden for its version once. Says what answered, or why nothing did.
 *
 * @param {string} apiUrl
 * @param {{ fetch?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probeKitsuden(apiUrl, options = {}) {
  const get = options.fetch ?? fetch;
  const url = new URL("/api/version", apiUrl);
  try {
    const res = await get(url, { signal: AbortSignal.timeout(options.timeoutMs ?? 5000), headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, message: `Kitsuden answered ${res.status} at ${url}. Is KITSUDEN_API_URL its API (not its panel or a site)?` };
    const body = await res.json().catch(() => null);
    if (!body || (body.product ?? body.producto) !== "kitsuden") return { ok: false, message: `${url} answered, but not as a Kitsuden API. Check KITSUDEN_API_URL.` };
    return { ok: true, message: `Kitsuden ${body.version ?? "(no version)"} answers at ${apiUrl}` };
  } catch (e) {
    const why = e?.name === "TimeoutError" ? "no answer in 5 s" : e?.cause?.code ?? e?.message ?? String(e);
    return {
      ok: false,
      message: `Kitsuden does not answer at ${apiUrl} (${why}). In Docker, use the API's name on a shared network (http://kitsuden_api:3000) or its public URL; localhost is the CMS's own container.`,
    };
  }
}
