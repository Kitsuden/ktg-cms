# KTG Web CMS

The writing room for gaming sites on [Kitsuden](https://github.com/Kitsuden): pick a site, write an
article with gamer cards (tier lists, decks, clips, builds…), preview it on the site, and publish or
schedule it. A typed SvelteKit 3 app built with [tallao](https://github.com/tallao-ui/tallao) and its
`tallao/editor` block editor. Its interface is in Spanish.

KTG Web CMS is its own project. Kitsuden and kon-blog do not depend on it: it talks to kon-blog's
routes (2.3.0) and to a few core routes, with the person's own session. It holds no key.

```
┌ sidebar ─────────┬ editor ─────────────────────────────────────┬ panel ─────────────┐
│ mark · site ▾    │ ← Artículos · Guardado hace 1 min    Publicar │ Publicación · SEO  │
│ Inicio           │                                               │ Idiomas · Notas    │
│ Artículos        │ Mejores equipos del parche 2.1               │ Historial          │
│ Calendario       │ text, / for cards, cards as blocks            │                    │
│ Por revisar      │ ┌ Tier list ───────────────── Editar ┐        │ status, schedule,  │
│ Medios           │ └ meta-2-1 ────────────────────────────┘        │ review, template…  │
└──────────────────┴───────────────────────────────────────────────┴────────────────────┘
```

## Run it

```bash
pnpm install
pnpm dev            # http://localhost:4430
```

With no `KITSUDEN_API_URL` it runs as a **demo**: any sign-in works and what you write stays in
the browser (localStorage `ktg-cms-demo`). With it, see `.env.example`:

| Variable | What it is |
| --- | --- |
| `KITSUDEN_API_URL` | Kitsuden's API as the app's server reaches it (origin only). |
| `KTG_SITES` | The sites, as JSON: id, name, url, collection or hub, locales, previewUrl with `{token}`, cards. Empty: one site with the whole blog. |
| `KTG_CMS_BASE` | Serve under a path (build time). |

In production run `pnpm start` (`node server.js`), not `node build`: the session cookie is on the
app's origin, so Kitsuden's WebSocket goes through the app's own server
(`server/realtime-proxy.js`; SvelteKit routes cannot answer an upgrade). It forwards only
`<base>/api/realtime`, only from the app's own pages (`Origin`, or `ORIGIN` when set), with the
person's cookie and the visitor's address (`ADDRESS_HEADER`, `XFF_DEPTH` as adapter-node).
`pnpm dev` and `pnpm preview` do the same through a Vite plugin.

`tallao` comes from GitHub at a pinned commit (`github:tallao-ui/tallao#<sha>` in
`package.json`) until a release on npm has `tallao/editor`; it builds its `dist/` on install. To
try a local tallao, point it at `link:../tallao-editor` and run `pnpm package` there after each
change.

## Deploy

One image, next to a Kitsuden that has kon-blog (and kon-games for the glossary and patch day):

```bash
cp .env.example .env        # ORIGIN, KTG_SITES, KITSUDEN_NETWORK
docker compose up -d --build
```

- In Kitsuden, add the CMS's origin to `ALLOWED_ORIGINS`, and serve both where the session cookie
  reaches the CMS: another port of localhost, a path behind one proxy (`KTG_CMS_BASE=/cms`, a build
  argument), or a subdomain the cookie's domain covers.
- Each site that offers «Editar en la web» needs `PUBLIC_CMS_ORIGIN` set to the CMS's origin.
- The image runs `node server.js` as a non-root user with a read-only filesystem; CI builds it and
  waits for its healthcheck (`.github/workflows/ci.yml`).

## What it does

- **Sign-in** with a Kitsuden account (email or username, then the authenticator code if the
  account has one). The session is Kitsuden's own cookie, forwarded by the app's proxy.
- **Sites**: one newsroom for several sites on one Kitsuden. A site is a kon-blog collection
  (`?collection=`) or the hub (`?withoutCollection=true`).
- **Articles**: list with status, review, language and search; new article from a template
  (blank, guide, patch notes, news, review, tier list). Template hints are cards that are never
  saved.
- **Editor**: one column, title first; Markdown shortcuts, `/` for blocks and cards, links to the
  site's articles, images pasted or dropped go to the library. `Ctrl+/` edits the raw HTML.
- **Saving** (kon-blog rules): autosave to the server 4 s after a change; a newer autosave is
  offered back on open; saving sends `expectedUpdatedAt`, so a later save by someone else is never
  overwritten without asking; the edit lock is taken on open and renewed, and «Tomar el relevo»
  takes it over.
- **Blocks**: untouched text keeps its blocks and its Markdown; text that changed is saved as one
  `richtext` block with `format: "html"`. HTML the editor cannot edit (a `<details>`, a table) is
  kept as it came. An old `content` body moves into the blocks on the first save.
- **Cards**: tier list, deck, clip, gallery, notice, character builder, map, smart table,
  streamer, before/after, divider; and the new types spoiler, bracket and saved build, offered
  only on a site that lists them in `cards`, and saved with a `fallback` link for the sites that
  do not draw them yet. Save warnings (`unknown-block-type`) mark the card.
- **Before publishing**: title, empty body, incomplete cards, cards the site cannot draw, images
  with no alt text, no description, the «Pasos» template with too few sections, cards that show as
  a label in game guides.
- **Preview** on the site's preview page (`previewUrl` + kon-blog preview link) at desktop, tablet
  and phone widths; with no preview page, an approximation without the site's design. The preview
  shows the unsaved work (kon-blog 2.5.0 `unsaved` links read the writer's autosave); on an older
  kon-blog a draft is saved first and a published post is never saved to preview it (saving it
  would put the changes live), so the preview says it shows the live version.
- **Editar en la web** (Ctrl+Shift+E): the site's preview next to the text. A click on a block or
  the title there takes the editor to it, and a card opens its form; the page reads the article
  again after each autosave. The site marks its blocks (`data-block-id`, `data-ktg-field`) and
  talks to the app by `postMessage`, always at the exact origin of the other side:
  app → site `ktg:hello`, `ktg:mode {on}`, `ktg:reload`; site → app `ktg:ready {v:1}`,
  `ktg:select {blockId, blockType}` or `ktg:select {field}`. The approximation carries no
  script (sandboxed); the app listens to its clicks itself.
- **Who else is here**: the faces of the others with the article open, next to its status (with
  the name on hover, and said once to screen readers when it changes). It is the core's presence
  room `kon:blog:lock:<id>` over its WebSocket (`/api/realtime`), which kon-blog opens to admins
  and editors; the same person in two tabs is one face, a dropped socket comes back on its own, and
  a refusal ends it quietly. The room gives ids only, and an editor cannot list the team, so the
  names come from the session, the post's author and the lock's holder; anyone else is «Alguien
  del equipo». Needs the core's presence authorizer (branch `feat/live-presence-releases`); the
  rooms live in each API process's memory, so with several API replicas two people on different
  ones do not see each other. In the demo, Marta Ortega opens the article a moment after you.
- **Panel**: status, planned date, back to draft, review (request, approve, ask for changes),
  template, address, comments; SEO with a search snippet and kon-blog's check; languages
  (missing, out of date, translate, mark up to date); team notes; history with a diff and restore.
- **Access, email and patch** (kon-blog 2.4.0; on an older kon-blog the panel says so and sends
  none of them): who can read a post (everyone, members, paid, with a choice of plans from
  kon-members), the «Muro de pago» card where the free part ends, a warning when a members or
  paid post has no wall; at publish, web and email, email only or web only, which newsletter,
  and «Enviarme una prueba»; the game patch a post was written for, with a notice in the editor
  when kon-games says the game is on another one.
- **Calendar**, **review queue** and **media library**: search, upload, and per image the alt
  text, caption and focal point (click or arrow keys, with three crop previews). The focal point
  is offered when the core returns `focalPoint` on media.

## What it does not do yet

- Twitch and Google sign-in (design decisions 11 and 12) and machine translation (decision 13).
- The site's side lives in the site, not here: Valhalla's preview page, spoiler, bracket and
  build, the reader's wall, the outdated-patch notice and the wiki cards are in Kitsuden/valhalla
  PR #3, and its half of «Editar en la web» in the branch `feat/edit-from-cms`. For the preview to
  load inside this app, the site needs `PUBLIC_CMS_ORIGIN` set to this app's origin.
- The cover is not changed from «Editar en la web» (a click on it says so).

## Checks

```bash
pnpm check   # svelte-check
pnpm test    # vitest: block round trip, sites, cards, pre-publish checks, the demo's save rules, «Editar en la web»
pnpm build   # adapter-node; `pnpm start` runs server.js: ./build plus the WebSocket forwarder
```

## License

MIT. See [LICENSE](LICENSE).
