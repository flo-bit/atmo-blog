# atmo.blog

Write a blog on your Atmosphere account. Publications and posts are
[standard.site](https://standard.site) records in the author's own repository; post content is
Markdown.

## Stack

SvelteKit 3, Svelte 5, TypeScript, Tailwind CSS 4, pnpm 11, Node 24, Cloudflare Workers.

- `@atmo-dev/kit`: UI, and from `@atmo-dev/kit/articles` the article editor and view, article
  cards and link embeds, and the reading and building of publication and document records.
  This app adds the routes, the reads and writes, drafts, and highlighting and math.
- `@standard-reader/renderer-svelte`: reads the content of posts made elsewhere (Leaflet, pckt,
  Offprint, …) for showing them here. See [Posts made elsewhere](#posts-made-elsewhere).
- `@svelte-atproto/oauth`: server OAuth with KV session and state stores.
- `@atmo-dev/contrail`: an embedded AppView reading public blog records from D1. No separate
  API service. Writes go to the signed-in user's PDS and notify the index after success. Identity
  and avatar lookup, image blobs, and embeds outside the indexed collections still use their own
  services. Edit/delete checks and read-modify-write operations use the authoritative PDS.

## Local development

```sh
corepack pnpm install --frozen-lockfile
cp .env.example .env
pnpm atproto:setup        # writes COOKIE_SECRET and CLIENT_ASSERTION_KEY into .env
```

Open **http://127.0.0.1:5540**, not `localhost`: loopback OAuth needs the literal IPv4 host.
Leave `ORIGIN` empty locally. KV and D1 live in `.wrangler/state/`.

```sh
pnpm backfill        # backfill.atmo.tools → local D1, resumable
pnpm dev             # restart if the server was running before DB was added
```

The backfill took 58 minutes in November 2026 and left a 2.8 GB database: about 563,000 posts,
19,000 publications, 19,000 subscriptions and 9,000 recommendations.

`pnpm backfill` needs a fresh or interrupted index. It does not use production storage or crawl
PDSes. The export still sends documents with plain web URLs in `site`, but they are discarded
before storage without tombstones. Snapshots don't include actor identities. Bridgy publication
metadata may be present, but an author on `atproto.brid.gy` or under `*.brid.gy` is not shown.
Discover also honors `preferences.showInDiscover: false`; that flag does not change direct links.

Vite dev doesn't run scheduled ingestion. To catch up locally, set a private `CRON_SECRET` in
`.env`, restart, then send `POST /api/cron` with that value in `X-Cron-Secret` and
`Content-Type: application/json`. Changes go into the same local index. The bootstrap's
checkpoint must still be in Jetstream's retention window. Each request reads at most 3,000 records,
4 MB of them, or 20 seconds of the stream, so repeat it until one runs the full 20 seconds; after a
fresh backfill that is a few dozen requests. To reseed, preserve OAuth KV and back
up or move only the local D1 state before starting a fresh index.

After changing `src/lib/contrail.config.ts` or a Lexicon, run `pnpm contrail:generate` and commit
the generated Lexicons and types. `pnpm contrail:check` detects contract drift.

Signing in uses real accounts and writes real records. Records made in development also name
`https://atmo.blog` as their address (see below), so use a test account.

Link preview cards need two tables in the local database, once (see
[`src/lib/server/og/README.md`](src/lib/server/og/README.md)):

```sh
pnpm exec wrangler d1 execute atmo-blog-index-2 --local --file scripts/og-cache-schema.sql
```

`pnpm og:generate` redraws `static/og.png`, the preview for pages without their own (Playwright).

To run the built Worker, with the same local index and the cron handler:

```sh
pnpm build
pnpm exec wrangler dev --ip 127.0.0.1 --port 5540 --local --test-scheduled
curl 'http://127.0.0.1:5540/__scheduled?cron=*+*+*+*+*'    # one ingestion run
```

Signing in does not work there: a build needs a public `ORIGIN`. Use `pnpm dev` for that.

## Checks

```sh
pnpm check
pnpm lint
pnpm test
pnpm build
```

## Routes

| Route                                                                     | Shows                                           |
| ------------------------------------------------------------------------- | ----------------------------------------------- |
| `/`                                                                       | Landing page, with the top five of Discover     |
| `/discover`                                                               | Recent posts that people recommend              |
| `/profile/{actor}`                                                        | An account's blogs, or its only one             |
| `/profile/{actor}/publication/{rkey}`                                     | A publication and all its posts                 |
| `/profile/{actor}/publication/{rkey}/rss.xml`                             | The publication's RSS 2.0 feed                  |
| `/profile/{did}/publication/{rkey}/article/{rkey}`                        | A post; one made elsewhere, or a redirect to it |
| `/profile/{did}/publication/{rkey}/article/{rkey}/edit`                   | Editing a post (author only)                    |
| `/profile/{did}/publication/{rkey}/article/{rkey}/og.png`                 | The post's link preview card                    |
| `/profile/{actor}/article/{rkey}`, with `/edit` and `/og.png`             | The former address: 308 to the post's address   |
| `/publication/new`, `/profile/{actor}/publication/{rkey}/edit`            | Creating and editing a publication              |
| `/write/new?publication={rkey}`, `/write/{draft}`                         | Writing a new post                              |
| `/settings`                                                               | Reading here, and the author's say over it      |
| `/data`, `/terms`, `/privacy`, `/imprint`                                 | Data summary and legal pages                    |
| `/sitemap.xml`                                                            | Sitemap of public pages and native blogs/posts  |
| `/.well-known/site.standard.publication/profile/{did}/publication/{rkey}` | Publication verification                        |

`{actor}` is a handle or a DID.

### A post's address

A post has one address: its publication's `url` followed by its own `path`, as its records give
them, so `https://atmo.blog/profile/{did}/publication/{rkey}/article/{rkey}` (`postPath` in
`src/lib/site.ts`; Kit's `articlePath` builds the former short one and is not used). Bluesky
compares exactly that string before it shows a link as an article, so the address names the
DID. A request with a handle, with another publication's key, or for the former short address
`/profile/{actor}/article/{rkey}` gets a 308 to it (`src/lib/server/address.ts`), query
included, with `/edit` and `/og.png` kept; the former address is 404 once the post is gone.
Publication and profile pages keep handles in their addresses.

Until 3 December 2026 it was the other way round: the address below the publication answered
with a 308 to the short one, without an expiry, and browsers keep that for good. Sent straight
back, such a browser would go round in a circle. So the former address redirects to the post's
address with `?moved=1`, which no browser has an answer kept for, and the page removes the mark
from the address bar once it is shown (`MOVED` in `src/lib/site.ts`). The canonical link and
`og:url` never carry it. `/edit` and `/og.png` never redirected the other way and get no mark.

## Discover

Posts from the last 30 days that somebody other than their author recommends
(`site.standard.graph.recommend`), ordered by

```
recommenders / (age in days + 2) ^ 1.5
```

so a post needs about three times as many recommendations after two days, and eight times as
many after a week, to keep the place it had when new (`src/lib/hot.ts`). Each account counts
once per post. Left out: publications with `preferences.showInDiscover: false`, Blento
publications, bridged accounts, and posts without a recommendation.

The ranking is worked out at most once an hour and kept in the index database (`blog_hot`), so
a new recommendation can take up to an hour to move a post. Scheduled ingestion refreshes it;
without that, the first request after the hour does.

## API

Two public read methods for listing posts, for any app and any origin
(`src/routes/xrpc/[...path]/+server.ts`, `src/lib/server/api.ts`). GET only, no sign-in, CORS `*`.

| Method                                  | Lists                                 | Cached |
| --------------------------------------- | ------------------------------------- | ------ |
| `blog.atmo.index.document.listDiscover` | Newest posts first                    | 60 s   |
| `blog.atmo.index.document.listHot`      | Discover's ranking (refreshed hourly) | 300 s  |

Parameters, nothing else (anything unknown, repeated or invalid is a 400):

- `limit`: 1–50, default 25.
- `cursor`: from the previous page. A page may hold fewer than `limit` posts, even none while
  `cursor` is present; it is the last page only when `cursor` is absent. `listHot`'s cursor is a position in the ranking:
  when the ranking is refreshed, a client paging through it may see a post twice or miss one.
- `hydratePublication=true`: the post's publication record as `publication`.
- `profiles=true`: `profiles`, with each shown author's `did`, `handle` and, when indexed, their
  `app.bsky.actor.profile` (`uri`, `cid`, `value`).

Each record is Contrail's: `uri`, `cid`, `did`, `collection`, `rkey`, `time_us`, `value` (the
`site.standard.document` as a listing), and `recommendsCount` and `selfLabels` where there are any.
`value` never carries the post's text: only `$type`, `site`, `path`, `title`, `description` (at
most 1,000 characters), `publishedAt`, `updatedAt`, `tags`, `coverImage`, `bskyPostRef`,
`contributors` and `labels`. The text is read from the author's own server
(`com.atproto.repo.getRecord`). A post's web address is its
publication's `url` followed by the document's `path`; build links that way. Lexicons:
[`listDiscover`](lexicons/custom/blog/atmo/index/document/listDiscover.json),
[`listHot`](lexicons/custom/blog/atmo/index/document/listHot.json).

```sh
curl 'https://atmo.blog/xrpc/blog.atmo.index.document.listHot?limit=10&profiles=true&hydratePublication=true'
```

Left out: everything Discover leaves out (posts outside a publication of their own account,
publications that opted out of Discover and Blento ones, bridged and excluded accounts, accounts
and records taken down or hidden by moderation, posts whose record or publication carries a label
Discover hides), and besides, posts whose author's profile carries such a label or asks not to be
shown to logged-out readers (`!no-unauthenticated`). Other index methods (`listRecords`,
`getRecord`, `getProfile`, settings, subscriptions, recommendations, cursors) are not served.

Limits and cost:

- 60 requests a minute per client address, IPv6 by its /64 (`API_LIMIT` in `wrangler.jsonc`, counted per
  Cloudflare location), then 429 with `Retry-After`.
- Responses are the same for everyone (no cookies are read) and kept in Cloudflare's cache for
  the time above, by their parameters; browsers keep them for 30 seconds. `listHot` never works out the ranking: it reads what
  scheduled ingestion stored.
- A page reads in rounds of three index queries, at most three rounds (two with a cursor). An
  author the index has no identity for is looked up as the pages do, cached, at most 20 a request;
  past that, the page ends before that author's post, with a cursor there.

## Records

**Publication** — `site.standard.publication`, with
`url: https://atmo.blog/profile/{did}/publication/{rkey}`. That address is also what marks a
publication as made here. `icon` is optional.

Publications with any other `url` were made elsewhere. They are listed on the profile and have a
page here, but their posts link to their own site (`url` + the post's `path`) unless they are
[shown here](#posts-made-elsewhere), and they cannot be edited, deleted or written to from this
app.

**Post** — `site.standard.document` with

- `site`: the AT URI of one of the author's publications made here,
- `path`: `/article/{rkey}`,
- `content`: `blog.atmo.content.markdown` ([lexicon](lexicons/custom/blog/atmo/content/markdown.json)):
  the Markdown `text` and the uploaded `images` it refers to as `![alt](cid:{cid})`,
- `description`: what the author wrote, otherwise the opening paragraphs,
- `coverImage`: optional, at most 1 MB,
- `textContent`: plain text, for other readers.

Other documents in a publication made here, and documents without a publication, are ignored. Editing keeps fields
this app does not write (tags, cover image, …).

Records are read and built by the kit (`parseArticle`, `articleRecord`, … in
`@atmo-dev/kit/articles-data`), so other apps show and write the same posts.

**Settings** — `blog.atmo.settings` ([lexicon](lexicons/custom/blog/atmo/settings.json)), one record
with the key `self`: `inline` is the author's say over their posts made elsewhere.

The lexicons are not published. Nothing here publishes them.

### Posts made elsewhere

A post in a publication made elsewhere belongs on its author's site, and by default that is
where it opens. It is shown on this site only when both sides allow it:

| The author's `inline` | Shown here to                                                        |
| --------------------- | -------------------------------------------------------------------- |
| `readers` (default)   | Signed-in readers who turned on **Read posts from other sites here** |
| `here`                | Nobody: only posts written here are shown here                       |
| `all`                 | Everyone                                                             |

The reader's choice is a cookie (`read-here`) in their browser, not a record. Signed-out
visitors and crawlers therefore only ever get such a post where its author chose `all`;
otherwise its address here redirects (307) to the post's own address.

When a post is shown here:

- Its content is read by `@standard-reader/renderer-core` and rendered with this site's article
  typography (`StandardBody.svelte`). Formats that renderer does not know, and posts with
  nothing to show, are not shown here.
- **Read on {site}** sits in the byline, `rel="canonical"` names the original address, and
  sharing links to it. The page's AT tags name the document as an alternate, not as canonical.
- Raw HTML, polls, sign-up forms, embedded posts and publications, galleries and other parts
  that only work on the post's own site are left out, and the page says that parts are missing.
  Embedded pages, websites and Bluesky posts become link embeds or links; nothing is framed.
- Uploaded images come from Bluesky's CDN by `(did, cid)`, resized and as WebP. Images on other
  sites load from there, not through this one. See [Images](#images).
- Recommend, Share and comments work as for posts written here.

`/settings` shows the author's choice only to accounts that have a publication made elsewhere.

### Markdown

CommonMark, `~~strikethrough~~`, `==highlights==`, callouts (blockquotes beginning with `[!NOTE]`,
`[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]`), tables, footnotes (`[^1]`), task lists
(`- [ ]`) and math (`$x^2$` in a line, `$$` on lines of their own). A newline inside a paragraph
wraps; a line break is `\` at the end of a line. A link alone in its own paragraph becomes an embed
(posts, profiles, YouTube, GIFs, events, and other posts here). So does a
[mini-app](#mini-apps)'s address alone on its line. Raw HTML is shown as text.

Pasting a whole Markdown file works: front matter is dropped, and its `title` or a leading
`# Heading` becomes the post title when there is none yet.

Code blocks are highlighted on the server with highlight.js (its common languages and
Dockerfile) when a post is shown; one that names no language is guessed among the languages
the editor guesses (`src/lib/server/highlight.ts`), so it reads as it was written. Formulas
are rendered there with KaTeX, so reading a post loads no highlighting or math code; only article pages carry KaTeX's stylesheet, and its fonts
load when a formula uses them. The editor highlights code itself as it is written (Kit's
lowlight, loaded with the first code block) and shows TeX as its source.

## Mini-apps

A line that is only a mini-app's address, `at://<did>/ing.dasl.masl/<rkey>` (a
[DASL web tile](https://dasl.ing/tiles.html)), is shown as its card, in the post and in the editor.
It is the plain address in the Markdown; there is no syntax of its own. Addresses with a handle
instead of a DID, with anything after the record key, or inside a sentence stay text.

- The card is Kit's `TilePlayer` (`tileLinkEmbed` from `@atmo-dev/kit/tiles`, in
  `src/lib/embeds.ts`). It shows the tile's own `name`, `description` and screenshot or icon, read
  from its record on the author's PDS by the server (`src/lib/server/tiles.ts`, Kit's
  `loadTileCard`) and kept in the edge cache for an hour. The picture loads from Bluesky's image
  CDN. Pages load it ahead with the other embeds; the editor asks the server (`loadTile` in
  `blog.remote.ts`).
- Nothing of the tile loads before Play. Then it runs in a sandboxed frame served by
  `load.webtil.es`, with its files from the author's PDS. One host for the app runs at most two
  at a time and stops all of them on every navigation.
- The author's account labels decide, as for posts: hidden accounts' tiles cannot be played and
  say why, warning labels cover the picture, and accounts not shown here (unknown or bridged) are
  not played either. A tile whose record cannot be found stays a plain address.
- In development SvelteKit warns once about `history.pushState` (`history_api_conflict`): the
  player uses the History API itself, on purpose (see Kit's `docs/tiles.md`).

## Images

Images in posts, here or from elsewhere, and covers load from Bluesky's image CDN
(`cdn.bsky.app`) as WebP: the 1000px version (`feed_thumbnail`), and the original
(`feed_fullsize`) for sharp screens when it is at most 2000px wide (`src/lib/sized.ts`). Each
carries its width and height, so its space is kept while it loads. The cover, or else a first
image near the top, loads first with `fetchpriority="high"`; the rest load lazily.

Sizes come from the record where it has them (Leaflet's and Offprint's `aspectRatio`, pckt's
`naturalWidth`/`naturalHeight`). Uploaded images without one, which includes every image of a
post written here, are measured on the server: the first bytes of up to 24 images are read
from the CDN in parallel, for at most 1.5 s, and kept in the edge cache per version of the post
(`src/lib/server/measure.ts`). Images on other sites without a size in the record get none and
can still shift the page as they load; they are not fetched or proxied by this site.

## Permissions

Sign-in asks for `include:site.standard.authFull`, standard.site's published permission set
(publications, documents, subscriptions and recommendations), `repo:blog.atmo.settings` for the
account's settings record, and `blob:image/*` for uploads. A session from before the settings
permission is asked for it on `/settings`. The optional, initially selected “Post to Bluesky”
permission requests `include:app.bsky.authCreatePosts`; authors who skipped it can allow it later
when announcing a post.

## Moderation and caching

- Self-labels (`com.atproto.label.defs#selfLabels`) on publications and documents, and account
  labels on Bluesky profiles, are enforced across article pages, publication pages, profiles,
  Discover, RSS feeds, sitemap, and generated OG cards (`src/lib/moderation.ts`). Labeled adult or
  graphic content is excluded from Discover and OG cards and gated behind a click-to-reveal warning.
- Report links on posts, publications, and profiles open an email report dialog addressed to
  `reports@atmo.social`.
- `src/hooks.server.ts` attaches baseline security headers (`X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`) and sets `Cache-Control: private, no-store` on signed-in,
  `read-here`, cookie-setting, and private routes (with `Vary: Cookie` on HTML).

## Comments, recommendations, subscriptions

- After publishing, the author can post about it on Bluesky. That post is stored as the
  document's `bskyPostRef`, and its replies are shown as the post's comments (read in the
  browser from Bluesky's public API, respecting moderation warnings and logged-out
  restrictions). Posts without `bskyPostRef` have no comments section or comment button.
- Instead, the author can **use an existing post**: they paste its link or at-URI, and the
  server checks that it is a post of their own that exists and is not a reply, then stores it with its CID as
  `bskyPostRef` (`linkBlueskyPost`). Somebody else's post is refused. Above the comments the
  author can change the post or remove it; that only changes `bskyPostRef`, never the Bluesky
  post.
- Link cards posted from here (announcing and sharing) carry `associatedRefs`: strongRefs of
  the document and its publication with the CIDs their account has at that moment, which is
  what makes Bluesky show an article card (`src/lib/server/refs.ts`). They are written only
  when the card's address is the publication's `url` + the document's `path`. For a post made
  elsewhere, Bluesky's `app.bsky.embed.getEmbedExternalView` is asked and its verified refs
  are used, or none.
- Post actions sit below each post: **Recommend**, **Comment** (when there is a `bskyPostRef`),
  and **Share on Bluesky**. With posting permission, Comment and Share open the kit's post
  composer here, as a reply or with the post as a link card (no text is filled in). Otherwise Comment opens the announcement
  on Bluesky and Share opens Bluesky's composer with the article link. External articles use
  their original URL. A malformed reference without a valid CID opens on Bluesky instead of
  attempting an invalid reply. Sharing never changes the author's announcement reference.
- **Recommend** writes a `site.standard.graph.recommend` record; **Subscribe**, on a publication
  page, a `site.standard.graph.subscription` record. The count on a post comes from
  the index.

## Drafts

Drafts live in IndexedDB in the browser they were written in, per account, including images
that are not uploaded yet. They do not sync. Images are uploaded when a post is published, at
most 2 MB each; larger ones are scaled down and re-encoded as WebP first.

## Deployment

Deployed as the Worker `atmo-blog` at **https://atmo.blog**. `dev.atmo.blog`, its address before
the release, redirects there (`src/hooks.server.ts`). Pushing to `main` builds and
deploys it (Cloudflare Workers Builds: `pnpm run build`, then `npx wrangler deploy`).

`wrangler.jsonc` names the resources:

- D1 `atmo-blog-index-2` (`DB`): the index, plus the link preview tables from
  `scripts/og-cache-schema.sql`, applied once with
  `wrangler d1 execute atmo-blog-index-2 --remote --file scripts/og-cache-schema.sql`.
- KV `atmo-blog-oauth-sessions` and `atmo-blog-oauth-states`. KV is eventually consistent and
  the request lock is per isolate; read the OAuth package's notes on multiple workers.
- R2 `atmo-blog-og-images` (`OG_IMAGES`), with the lifecycle rules in
  `scripts/og-cache-lifecycle.json`.
- Rate limiting `API_LIMIT` (namespace `1003`), for the public API. Namespaces are shared by the
  account's Workers: `1001` and `1002` are other apps'.
- `ORIGIN` is a plain variable. It is the OAuth client's identity: changing it signs everyone
  out.

Secrets, set once and kept by later deployments:

```sh
pnpm -s atproto:secret | wrangler secret put COOKIE_SECRET
pnpm -s atproto:keygen | wrangler secret put CLIENT_ASSERTION_KEY
pnpm exec wrangler secret put CRON_SECRET
```

**The index was backfilled** from an Alluvium export on 30 November 2026; the cron continues
from the bootstrap's cursor. A new database must be backfilled the same way before the cron
ingests into it (`pnpm backfill --remote`, once explicitly authorized). Don't point development
at the remote binding.

## Limits

- Publication and Discover lists paginate through the index. Records published elsewhere may
  take until the next successful ingestion run to appear or disappear.
- Uploaded images (covers, icons, images in posts) load from Bluesky's image CDN
  (`cdn.bsky.app`), resized: readers' browsers contact it, and images depend on it. GIFs are
  not accepted for now, as it serves an animated one as its first frame.
- Signed-in flows (publishing, editing, deleting, recommending, subscribing, reading posts from
  other sites here) were tested with a real account under `pnpm dev` only. Announcing on
  Bluesky and the author's `inline` setting were not.
- Posts dated in the future are listed by when they were first seen, so their place in a list
  does not match the date shown on them.
