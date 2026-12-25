/**
 * KTG Web CMS in production: adapter-node's handler, plus Kitsuden's WebSocket forwarded on the
 * same server (server/realtime-proxy.js says why it cannot be a route).
 *
 *   pnpm build && pnpm start
 *
 * The same variables as `node build`: PORT, HOST, ORIGIN, ADDRESS_HEADER, XFF_DEPTH, plus the
 * app's own (KITSUDEN_API_URL, KTG_SITES or KTG_SITES_FILE). KTG_CMS_BASE must be the one the app
 * was built with. At start it prints how it is set up and what looks wrong (server/startup.js).
 */
import { createServer } from "node:http";

import { handler } from "./build/handler.js";
import { attachRealtime } from "./server/realtime-proxy.js";
import { describeConfig, probeKitsuden } from "./server/startup.js";

const env = process.env;
const server = createServer(handler);

attachRealtime(
  server,
  {
    apiUrl: env.KITSUDEN_API_URL || undefined,
    base: env.KTG_CMS_BASE ?? "",
    appOrigin: env.ORIGIN || undefined,
    addressHeader: env.ADDRESS_HEADER || undefined,
    xffDepth: Number(env.XFF_DEPTH ?? 1) || 1,
  },
  { exclusive: true },
);

const port = Number(env.PORT ?? 3000);
const host = env.HOST ?? "0.0.0.0";
server.listen(port, host, () => {
  console.log(`KTG Web CMS on http://${host}:${port}`);
  const { lines, warnings } = describeConfig(env);
  for (const line of lines) console.log(`  ${line}`);
  for (const warning of warnings) console.warn(`  ! ${warning}`);
  if (env.KITSUDEN_API_URL) {
    probeKitsuden(env.KITSUDEN_API_URL).then(({ ok, message }) => (ok ? console.log(`  ${message}`) : console.warn(`  ! ${message}`)));
  }
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
