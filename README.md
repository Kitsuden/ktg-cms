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

One container next to any Kitsuden that has kon-blog (kon-games adds the glossary and patch day).
It keeps no data and no key, so it needs no database and no volume, and it runs on any Docker host
(amd64 or arm64): a VPS, Coolify, Portainer, Dokploy, a NAS.

No Kitsuden yet? [The whole stack](#the-whole-stack) starts one with it, from one file.

### What it needs

| | Tested with | |
| --- | --- | --- |
| Kitsuden | 0.9.5-beta (`3c3718b`, main of 2027-01-01) | sign-in, the library, presence rooms, content releases |
| kon-blog | 2.7.2 | everything editorial; 2.7.0 is the oldest that has it all |
| kon-games | 2.6.0 | optional: the game picker, glossaries and «Día de parche» |

Kitsuden's panel installs both kons from its official registry. The cards that pick from another
kon's lists (builds, maps, tier lists, decks) need that kon; without it the card asks for the value
by hand. The whole app was run before 0.2.1 against Kitsuden `8fa04bb` and kon-blog 2.7.1, which
differ from these only in how a kon's tables are installed: sign-in, two people on one article (lock
and presence), autosave, review, the library, a game's glossary, a patch-day release and
translations. The versions above are the ones [the whole stack](#the-whole-stack) starts and its
test signs in to.

### The whole stack

`compose.full.yml` starts everything on one Docker host: Postgres, Valkey, Kitsuden (API and
panel), kon-blog and kon-games, and this app, already connected.

```bash
git clone https://github.com/Kitsuden/ktg-cms && cd ktg-cms
cp .env.full.example .env        # write KTG_ADMIN_EMAIL and KTG_ADMIN_PASSWORD in it
docker compose -f compose.full.yml up -d
```

| | |
| --- | --- |
| `http://localhost:4430` | KTG Web CMS: sign in with the account from `.env` |
| `http://localhost:4431` | Kitsuden's panel: people and roles, the AI agent, more kons |
| `http://localhost:4432` | Kitsuden's API, for a site or an agent |

Kitsuden publishes no image yet, so the first `up` builds it from its source at the commit this
app was tested with: under 3 minutes on GitHub's runners, up to 20 on a small or busy machine,
about 2 GB of images plus the build cache, and 4 GB of free memory. The first start then takes
half a minute, and later ones seconds.

What the first start does, in order (`docker compose -f compose.full.yml logs kitsuden_bootstrap`
tells it):

1. Generates Kitsuden's passwords and keys into a volume. None is in `.env` or in the file.
2. Creates the database and runs Kitsuden's migrations.
3. Makes the first administrator from `KTG_ADMIN_EMAIL` and `KTG_ADMIN_PASSWORD`.
4. Installs kon-blog and kon-games from Kitsuden's signed registry, the way its panel does (a plan,
   then exactly that plan), and switches them on.
5. Starts the API, the panel and this app.

Steps 3 and 4 happen once. Afterwards you can delete `KTG_ADMIN_PASSWORD` from `.env`; the next
`up -d` recreates the step without it. The account signs in with an email and a password, so do not
give it a second step (2FA) before the first start has finished.

- **Other ports, or a Kitsuden already on this machine**: `KTG_CMS_PORT`, `KITSUDEN_ADMIN_PORT`,
  `KITSUDEN_API_PORT` in `.env`. The project is named `ktg-cms-full` and shares nothing with
  another Kitsuden.
- **A domain**: the three ports listen on this machine only. Put your reverse proxy (Caddy,
  Traefik, nginx, Coolify) in front of them with HTTPS, and set `ORIGIN`, `KITSUDEN_ADMIN_URL` and
  `KITSUDEN_PUBLIC_URL` to the three addresses, plus `TRUSTED_PROXY_HOPS` and `ADDRESS_HEADER`
  (`.env.full.example` has them). A site that offers «Editar en la web» goes in
  `ALLOWED_ORIGINS_EXTRA`.
- **More kons**: Kitsuden's panel, Kons → Catalog. Or add them to `KTG_KONS` (with the password
  back in `.env`) and `up -d`: the step runs again and the API restarts.
- **Update this app**: `docker compose -f compose.full.yml pull ktg_cms`, then `up -d`.
- **Update Kitsuden**: `KITSUDEN_REF` in `.env` (a full commit hash, a tag or a branch, not older
  than the one in `compose.full.yml`), then `up -d --build`. Its migrations run at the start; back
  up first.
- **Back up**: the database and the media are two volumes.
  `docker compose -f compose.full.yml exec kitsuden_db pg_dump -U kitsuden kitsuden | gzip > kitsuden.sql.gz`
  for the first; `kitsuden_uploads` holds the second. Nothing here does it on a schedule.
- **Stop**: `docker compose -f compose.full.yml down`. With `-v` it deletes the database, the
  media and the secrets.

This is one Kitsuden on one host, sized for a newsroom. Several API replicas, scheduled backups
with point-in-time restore, S3 media and the public site are in
[Kitsuden's install guide](https://github.com/Kitsuden/kitsuden/tree/main/docs/install).
`.github/workflows/full-stack.yml` starts this stack on a clean machine and uses it (signs in,
writes an article, saves a game's glossary) whenever its files change, and once a week.

### With docker compose

```bash
curl -fsSLO https://raw.githubusercontent.com/Kitsuden/ktg-cms/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/Kitsuden/ktg-cms/main/.env.example -o .env
# in .env: KITSUDEN_API_URL and ORIGIN
docker compose up -d
docker compose logs ktg_cms
```

### With docker run

```bash
docker run -d --name ktg-cms --restart unless-stopped -p 127.0.0.1:4430:3000 \
  -e KITSUDEN_API_URL=https://api.example.com \
  -e ORIGIN=https://cms.example.com \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  ghcr.io/kitsuden/ktg-cms:latest
```

On a hosting panel: image `ghcr.io/kitsuden/ktg-cms:latest`, port `3000`, and the variables
below. The image has a healthcheck.

### The settings

| Variable | |
| --- | --- |
| `KITSUDEN_API_URL` | Kitsuden's API as the container reaches it: its public URL, or its name on a shared Docker network (`http://kitsuden_api:3000`). Not `localhost`, which in a container is the CMS itself. Empty: a demo with no Kitsuden. |
| `ORIGIN` | The address people open, exactly (`https://cms.example.com`). Sign-in and live presence need it. |
| `KTG_SITES` or `KTG_SITES_FILE` | The sites it writes for (JSON, see `.env.example`), or a mounted file with the same list. Empty: one site with the whole blog. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | Behind a proxy: where the visitor's address is (`X-Forwarded-For`, `1`), so Kitsuden's sign-in limit counts each visitor. |

Then two settings outside the CMS:

- **Kitsuden**: add the CMS's `ORIGIN` to `ALLOWED_ORIGINS`.
- **Each site** that offers «Editar en la web»: `PUBLIC_CMS_ORIGIN` set to the same origin.

Any domain works: the browser only talks to the CMS, which forwards each person's Kitsuden session
on the server. The CMS must be served over HTTPS when Kitsuden is (its session cookie is `Secure`);
`http://localhost` is the exception browsers make.

At start the container prints how it is set up, whether Kitsuden answers, and what looks wrong
(`docker compose logs` or `docker logs ktg-cms`).

### Kitsuden on the same Docker host

Join its network instead of going through the public URL:

```bash
docker compose -f docker-compose.yml -f compose.kitsuden-network.yml up -d
```

`KITSUDEN_NETWORK` names that network (`docker network ls`); `KITSUDEN_API_URL` defaults to
`http://kitsuden_api:3000`.

### Under a path

The published image answers at the root of its host. To serve it under a path of a domain it
shares with Kitsuden (`https://example.com/cms`), build it with that path, which SvelteKit fixes at
build time:

```bash
git clone https://github.com/Kitsuden/ktg-cms && cd ktg-cms
KTG_CMS_BASE=/cms docker compose -f docker-compose.yml -f compose.build.yml up -d --build
```

### Images

`ghcr.io/kitsuden/ktg-cms` (`.github/workflows/release.yml`, only after CI has passed):
`latest` and `0.2.0` from a `v0.2.0` tag, `edge` from main, `sha-<commit>` for every build. Each is
signed (cosign, keyless) and carries its build provenance:

```bash
gh attestation verify oci://ghcr.io/kitsuden/ktg-cms:latest -R Kitsuden/ktg-cms
```

The image runs `node server.js` as a non-root user on a read-only filesystem.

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
  del equipo». The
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
- The site's side lives in the site, not here. Kitsuden/valhalla has it in `main`: the preview
  page, spoiler, bracket and build, the reader's wall, the outdated-patch notice, the wiki cards
  and its half of «Editar en la web». For the preview to load inside this app, the site needs
  `PUBLIC_CMS_ORIGIN` set to this app's origin. Another site has to draw those itself.
- The cover is not changed from «Editar en la web» (a click on it says so).

## Checks

```bash
pnpm check   # svelte-check
pnpm test    # vitest: block round trip, sites, cards, pre-publish checks, the demo's save rules, «Editar en la web»
pnpm build   # adapter-node; `pnpm start` runs server.js: ./build plus the WebSocket forwarder
```

## License

MIT. See [LICENSE](LICENSE).
