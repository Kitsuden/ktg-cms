// The unit tests: the blocks round trip, the cards and the site settings. They run in jsdom,
// because tallao's parseHTML reads HTML with the browser's DOMParser.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  resolve: { conditions: ["browser"], dedupe: ["svelte"] },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts"],
  },
});
