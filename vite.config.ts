// SvelteKit 3: the configuration goes in the plugin (there is no svelte.config.js).
//
// adapter-node gives one `node build` process: the page, and the proxy to Kitsuden's routes
// (src/hooks.server.ts). KTG_CMS_BASE is the path the app is served under (`/cms` next to
// Kitsuden behind one proxy); it is fixed at build time, as SvelteKit's base path is.
import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";

import { attachRealtime } from "./server/realtime-proxy.js";

const base = (process.env.KTG_CMS_BASE ?? "").replace(/\/+$/, "") as "" | `/${string}`;

/**
 * Kitsuden's WebSocket on the dev and preview servers, as server.js does in production: the
 * session cookie is on this origin, so presence must go through it (server/realtime-proxy.js).
 */
function realtime(apiUrl: string | undefined): Plugin {
  const options = { apiUrl, base };
  return {
    name: "ktg-realtime",
    configureServer(server) {
      if (server.httpServer) attachRealtime(server.httpServer as import("node:http").Server, options);
    },
    configurePreviewServer(server) {
      attachRealtime(server.httpServer as import("node:http").Server, options);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    realtime(loadEnv(mode, process.cwd(), "").KITSUDEN_API_URL || undefined),
    sveltekit({
      adapter: adapter({ out: "build", precompress: true }),
      paths: { base },
      // Scripts only from this origin, plus the nonces SvelteKit gives its own inline scripts.
      // frame-src: the preview loads the site's own preview page (any https site in KTG_SITES,
      // plus local sites while developing); the in-app preview is a sandboxed srcdoc frame.
      csp: {
        mode: "auto",
        directives: {
          "script-src": ["self"],
          "object-src": ["none"],
          "base-uri": ["self"],
          "form-action": ["self"],
          "frame-ancestors": ["none"],
          "frame-src": ["self", "https:", "http://localhost:*", "http://127.0.0.1:*"],
        },
      },
    }),
  ],
  define: { __KTG_BASE__: JSON.stringify(base) },
  // tallao comes from GitHub (or linked from a working copy) with its own Svelte: one Svelte only.
  resolve: { dedupe: ["svelte"] },
  optimizeDeps: {
    // Imported when the editor mounts; listed so Vite does not discover them late and reload.
    include: [
      "prosemirror-commands",
      "prosemirror-dropcursor",
      "prosemirror-gapcursor",
      "prosemirror-history",
      "prosemirror-inputrules",
      "prosemirror-keymap",
      "prosemirror-model",
      "prosemirror-schema-list",
      "prosemirror-state",
      "prosemirror-transform",
      "prosemirror-view",
      "marked",
    ],
  },
}));
