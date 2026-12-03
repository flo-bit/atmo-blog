# Link preview cards

Posts written here get a generated card at `/profile/[did]/publication/[rkey]/article/[doc]/og.png`: title,
publication and author, with the cover beside them when the post has one. Authors don't choose
anything. Every other page, and a post made elsewhere without a cover, uses `static/og.png`.

The renderer, storage and limits are copied from atmo.rsvp
(`08-atmo-rsvp/atmo-rsvp/apps/web/src/lib/server/og/`); its README explains the design in full.
What differs here:

- **Template**: `ArticleOgImage.svelte` next to the route. No generated avatar: a post without a
  cover is text only.
- **Version**: `imageVersion(did, rkey, content)` hashes everything the card shows (title,
  publication name, author name, cover CID), so renaming a publication or an account makes a new
  card. Bump `OG_TEMPLATE_VERSION` in `cache.ts` after changing the template or fonts.
- **Reserve**: `OG_DAILY_NEW_POST_RESERVE` keeps the day's last slots for posts whose
  `publishedAt` is that UTC day.
- **Bucket**: `atmo-blog-og-images`, keys `og/v1/<sha256>.png`.

## Request flow

1. Resolve the actor and read the post from the index. Any other spelling of the address (a
   handle, the former short one) is redirected to the one address before anything is read from
   storage or rendered, so a card is cached and budgeted once. Then its publication and the
   author's name.
2. A matching ETag returns 304. HEAD never renders.
3. Read the PNG from the edge cache, then R2.
4. On a miss, bulk crawlers get `static/og.png`. Other clients claim a global quota slot and a
   per-image lease in D1, render, and store the PNG in R2 before it is served.
5. A missing binding or table, a denied quota, a cover that can't be loaded and a failed render
   all serve `static/og.png` for 60 seconds. There is no uncapped rendering, also not locally.

Text is Noto Sans (Latin, Greek, Cyrillic); emoji are Twemoji from jsDelivr. Other scripts
render as boxes.

## Setup

Locally, once (without it every card is `static/og.png`):

```sh
pnpm exec wrangler d1 execute atmo-blog-index --local --file scripts/og-cache-schema.sql
```

Before the first deployment: create the private R2 bucket `atmo-blog-og-images`, apply
`scripts/og-cache-lifecycle.json` to it (90-day expiry; the command replaces the bucket's whole
policy), and apply `scripts/og-cache-schema.sql` to the production database. The limits are in
`wrangler.jsonc`; `0` stops new cards while stored ones keep working.

`static/og.png` is the template's text-only card with the site's own line. Redraw it when the
template's look changes.
