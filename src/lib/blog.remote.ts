import { error } from '@sveltejs/kit';
import { command, getRequestEvent, query } from '$app/server';
import * as v from 'valibot';
import { createTID } from '@svelte-atproto/oauth/helper';
import {
	ARTICLE_IMAGE_TYPES,
	ARTICLE_LIMITS,
	ArticleError,
	BLUESKY_POST_URI,
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	accentColors,
	articleRecord,
	articleSummary,
	baseColors,
	documentPublication,
	documentUri,
	isBlobRef,
	isImageBlob,
	parseArticle,
	parseExternalDocument,
	parsePublication,
	publicationRecord,
	rkeyOf,
	type ArticleBlobRef
} from '@atmo-dev/kit/articles-data';
import { needsPermissions } from '@svelte-atproto/oauth/permissions';
import { getAuth } from './atproto/index.js';
import { INLINE, READ_HERE_COOKIE } from './inline.js';
import { notify } from './server/contrail/runtime.js';
import { chooseThumb, thumbSources } from './server/thumb.js';
import { LinkPostError, ownPost } from './server/link-post.js';
import { postGone } from './server/own.js';
import { recordRefs, verifiedRefs } from './server/refs.js';
import { tileCard } from './server/tiles.js';
import { inlineFor, listed } from './server/publication.js';
import {
	getAnyPublication,
	getArticle,
	getPublication,
	getRecord,
	getSource,
	getSourceRecord,
	listEveryRecord,
	listLinks,
	listRecommendedForUris,
	loadActor,
	publicationPosts
} from './server/repo.js';
import {
	AT_RECORD,
	BLUESKY_POST,
	RECOMMEND,
	RKEY,
	SETTINGS,
	SETTINGS_WRITE,
	SITE_URL,
	SUBSCRIPTION,
	postPath
} from './site.js';

const rkey = v.pipe(v.string(), v.regex(RKEY));
const image = v.custom<ArticleBlobRef>(isImageBlob);

/** What the record builders refuse is the author's to fix. */
function build<T>(make: () => T): T {
	try {
		return make();
	} catch (cause) {
		if (cause instanceof ArticleError) error(400, cause.message);
		throw cause;
	}
}

/** The signed-in account. Its records are read from, and written to, its own server. */
async function viewer() {
	const { locals } = getRequestEvent();
	if (!locals.client || !locals.did) error(401, 'Sign in to continue');
	return { client: locals.client, did: locals.did, actor: await loadActor(locals.did) };
}

async function sourcePublication(actor: Awaited<ReturnType<typeof loadActor>>, key: string) {
	return parsePublication(actor.did, key, await getSourceRecord(actor, PUBLICATION, key));
}

/**
 * Writes a record. With `swap`, the CID of the version it was made from, the account's server
 * refuses when the record has changed since: nothing written meanwhile is overwritten.
 */
async function write(
	collection: string,
	key: string,
	record: Record<string, unknown>,
	swap?: string
): Promise<'saved' | 'changed' | 'large' | 'failed'> {
	const { client, did } = await viewer();
	const response = await client.post('com.atproto.repo.putRecord', {
		input: {
			repo: did,
			collection: collection as `${string}.${string}.${string}`,
			rkey: key,
			record,
			...(swap ? { swapRecord: swap as never } : {})
		}
	});
	if (!response.ok) {
		if (response.data?.error === 'InvalidSwap') return 'changed';
		return response.status === 413 ? 'large' : 'failed';
	}
	await notify(response.data.uri);
	return 'saved';
}

async function put(
	collection: string,
	key: string,
	record: Record<string, unknown>,
	swap?: string
) {
	const result = await write(collection, key, record, swap);
	if (result === 'changed') error(409, 'This was changed somewhere else just now. Try again.');
	if (result === 'large') error(400, 'This is too large to save.');
	if (result !== 'saved') error(502, 'Saving failed');
}

/**
 * The reader's choice to open posts made elsewhere here, where their authors allow it. Kept in
 * this browser: it is nobody else's to know.
 */
export const setReadHere = command(v.object({ on: v.boolean() }), async (input) => {
	const { cookies, url } = getRequestEvent();
	await viewer();
	const options = {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:'
	} as const;
	if (input.on) cookies.set(READ_HERE_COOKIE, '1', { ...options, maxAge: 60 * 60 * 24 * 365 });
	else cookies.delete(READ_HERE_COOKIE, options);
});

/** The author's say over their posts made elsewhere, in their settings record. */
export const setInline = command(v.object({ inline: v.picklist(INLINE) }), async (input) => {
	const { actor } = await viewer();
	if (!(await getAuth().api.can(SETTINGS_WRITE))) error(403, 'Allow saving settings first');
	const existing = await getSourceRecord(actor, SETTINGS, 'self');
	await put(SETTINGS, 'self', {
		...(existing && typeof existing === 'object' ? existing : {}),
		$type: SETTINGS,
		inline: input.inline
	});
});

export const savePublication = command(
	v.object({
		rkey: v.optional(rkey),
		name: v.pipe(v.string(), v.maxLength(1000)),
		description: v.optional(v.pipe(v.string(), v.maxLength(3000))),
		/** A newly uploaded icon, `null` to remove it; otherwise it stays. */
		icon: v.optional(v.nullable(image)),
		/** Its colors, `null` for the site's own; otherwise they stay. */
		theme: v.optional(
			v.nullable(v.object({ accent: v.picklist(accentColors), base: v.picklist(baseColors) }))
		),
		/** Whether the publication's posts may appear in Discover feeds. */
		showInDiscover: v.optional(v.boolean())
	}),
	async (input) => {
		const { did, actor } = await viewer();
		const key = input.rkey ?? createTID();
		let existing: unknown;
		if (input.rkey) {
			if (!(await sourcePublication(actor, key))) error(404, 'Publication not found');
			existing = await getSourceRecord(actor, PUBLICATION, key);
		}
		const record = build(() =>
			publicationRecord({ ...input, did, rkey: key, existing, origin: SITE_URL })
		);
		if (input.showInDiscover !== undefined) {
			const existingPrefs =
				record.preferences && typeof record.preferences === 'object'
					? (record.preferences as Record<string, unknown>)
					: {};
			record.preferences = { ...existingPrefs, showInDiscover: input.showInDiscover };
		}
		await put(PUBLICATION, key, record);
		return { rkey: key };
	}
);

/** Deletes the publication together with the posts written here for it. */
export const deletePublication = command(v.object({ rkey }), async (input) => {
	const { client, did, actor } = await viewer();
	if (!(await sourcePublication(actor, input.rkey))) error(404, 'Publication not found');
	// Every post, however many documents the account has: one left behind could not be opened.
	const posts = (await listEveryRecord(actor, DOCUMENT)).flatMap((record) => {
		const post = parseArticle(did, rkeyOf(record.uri), record.value);
		return post?.publication === input.rkey ? [post.rkey] : [];
	});
	const writes = [
		...posts.map((post) => ({
			$type: 'com.atproto.repo.applyWrites#delete' as const,
			collection: DOCUMENT,
			rkey: post
		})),
		// Last, so a failure part-way leaves the publication to try again from.
		{
			$type: 'com.atproto.repo.applyWrites#delete' as const,
			collection: PUBLICATION,
			rkey: input.rkey
		}
	];
	for (let index = 0; index < writes.length; index += 100) {
		const response = await client.post('com.atproto.repo.applyWrites', {
			input: { repo: did, writes: writes.slice(index, index + 100) as never }
		});
		if (!response.ok) error(502, 'Deleting failed');
		await notify(
			writes
				.slice(index, index + 100)
				.map((write) => `at://${did}/${write.collection}/${write.rkey}`)
		);
	}
});

const blob = v.custom<ArticleBlobRef>(isBlobRef);

/** Uploads one image (for a post, a cover or an icon) to the signed-in account. */
export const uploadImage = command(
	v.pipe(
		v.file(),
		v.mimeType(ARTICLE_IMAGE_TYPES as `${string}/${string}`[]),
		v.minSize(1),
		v.maxSize(ARTICLE_LIMITS.imageBytes)
	),
	async (file): Promise<ArticleBlobRef> => {
		const { locals } = getRequestEvent();
		if (!locals.client || !locals.did) error(401, 'Sign in to continue');
		let response;
		try {
			response = await locals.client.post('com.atproto.repo.uploadBlob', {
				input: file,
				signal: AbortSignal.timeout(30_000)
			});
		} catch (cause) {
			console.error('[blob] upload did not complete', cause);
			error(504, 'Your account server did not answer. Try again.');
		}
		if (!response.ok) {
			console.error('[blob] upload refused', response.status, response.data);
			// The session may predate the upload permission, or have lost it.
			if (needsPermissions(response))
				error(403, 'Uploading images is not allowed for this session. Sign out and in again.');
			error(502, `Your account server refused the image (${response.status}).`);
		}
		const uploaded: unknown = response.data.blob;
		if (!isBlobRef(uploaded)) error(502, 'Your account server did not store the image.');
		// As plain data, whatever the client made of it.
		return {
			$type: 'blob',
			ref: { $link: uploaded.ref.$link },
			mimeType: uploaded.mimeType,
			size: uploaded.size
		};
	}
);

export const publishArticle = command(
	v.object({
		publication: rkey,
		/** Of the post being edited. */
		rkey: v.optional(rkey),
		title: v.pipe(v.string(), v.maxLength(3000)),
		/** Left out for the automatic one. */
		description: v.optional(v.pipe(v.string(), v.maxLength(3000))),
		/** A newly uploaded cover, `null` to remove it; otherwise it stays. */
		cover: v.optional(v.nullable(image)),
		text: v.pipe(v.string(), v.maxLength(ARTICLE_LIMITS.text)),
		/** Images uploaded for this version. */
		blobs: v.pipe(v.array(blob), v.maxLength(ARTICLE_LIMITS.images))
	}),
	async (input) => {
		const { did, actor } = await viewer();
		if (!(await sourcePublication(actor, input.publication))) error(404, 'Publication not found');

		const key = input.rkey ?? createTID();
		let existing: unknown;
		let version: string | undefined;
		if (input.rkey) {
			const source = await getSource(actor, DOCUMENT, key);
			existing = source?.value;
			version = source?.cid;
			if (!parseArticle(did, key, existing)) error(404, 'Post not found');
		}
		await put(
			DOCUMENT,
			key,
			build(() => articleRecord({ ...input, did, rkey: key, existing })),
			version
		);
		return { rkey: key };
	}
);

export const deleteArticle = command(v.object({ rkey }), async (input) => {
	const { client, did, actor } = await viewer();
	// Only posts written here; other documents in the account are not this app's to delete.
	if (!parseArticle(did, input.rkey, await getSourceRecord(actor, DOCUMENT, input.rkey)))
		error(404, 'Post not found');
	const response = await client.post('com.atproto.repo.deleteRecord', {
		input: { repo: did, collection: DOCUMENT, rkey: input.rkey }
	});
	if (!response.ok) error(502, 'Deleting failed');
	await notify(`at://${did}/${DOCUMENT}/${input.rkey}`);
});

/** The next page of a publication. */
export const morePosts = query(
	v.object({
		actor: v.pipe(v.string(), v.maxLength(300)),
		publication: rkey,
		cursor: v.pipe(v.string(), v.maxLength(1024))
	}),
	async (input) => {
		const event = getRequestEvent();
		const actor = await loadActor(input.actor);
		const publication = await getAnyPublication(actor, input.publication);
		if (!publication) error(404, 'Not found');
		const page = await publicationPosts(actor, publication, input.cursor);
		const [inline, recommended] = await Promise.all([
			page.posts.some((post) => post.readable) ? inlineFor(actor, event) : false,
			event.locals.did && page.posts.length
				? listRecommendedForUris(
						event.locals.did,
						page.posts.map((post) => documentUri(actor.did, post.rkey))
					).catch(() => [])
				: []
		]);
		return { posts: listed(page.posts, inline), cursor: page.cursor, recommended };
	}
);

/**
 * Recommends or subscribes: one record naming the subject, or none. What there is already comes
 * from the index, which is told of every write made here. Should it be behind, a second record
 * may be written; turning it off removes every one the index knows.
 */
async function setLink(collection: string, field: string, subject: string, on: boolean) {
	const { client, did } = await viewer();
	const existing = (await listLinks({ did }, collection, field, subject)).get(subject) ?? [];
	const nsid = collection as `${string}.${string}.${string}`;
	if (on && !existing.length) {
		const response = await client.post('com.atproto.repo.createRecord', {
			input: {
				repo: did,
				collection: nsid,
				record: { $type: collection, [field]: subject, createdAt: new Date().toISOString() }
			}
		});
		if (!response.ok) error(502, 'Saving failed');
		await notify(response.data.uri);
	}
	if (!on)
		for (const key of existing) {
			const response = await client.post('com.atproto.repo.deleteRecord', {
				input: { repo: did, collection: nsid, rkey: key }
			});
			if (!response.ok) error(502, 'Saving failed');
			await notify(`at://${did}/${collection}/${key}`);
		}
}

const subject = (collection: string) =>
	v.pipe(
		v.string(),
		v.maxLength(600),
		v.check((uri) => AT_RECORD.exec(uri)?.[2] === collection)
	);

export const setRecommended = command(
	v.object({ document: subject(DOCUMENT), on: v.boolean() }),
	(input) => setLink(RECOMMEND, 'document', input.document, input.on)
);

export const setSubscribed = command(
	v.object({ publication: subject(PUBLICATION), on: v.boolean() }),
	(input) => setLink(SUBSCRIPTION, 'publication', input.publication, input.on)
);

const facet = v.object({
	index: v.object({
		byteStart: v.pipe(v.number(), v.integer(), v.minValue(0)),
		byteEnd: v.pipe(v.number(), v.integer(), v.minValue(0))
	}),
	features: v.pipe(
		v.array(
			v.variant('$type', [
				v.object({ $type: v.literal('app.bsky.richtext.facet#link'), uri: v.string() }),
				v.object({ $type: v.literal('app.bsky.richtext.facet#tag'), tag: v.string() }),
				v.object({ $type: v.literal('app.bsky.richtext.facet#mention'), did: v.string() })
			])
		),
		v.maxLength(3)
	)
});
/** What the composer hands over for one post. Facets are byte ranges of exactly this text. */
const post = {
	text: v.pipe(v.string(), v.maxBytes(3000)),
	facets: v.pipe(v.array(facet), v.maxLength(50)),
	languages: v.optional(
		v.pipe(
			v.array(v.pipe(v.string(), v.regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8})*$/))),
			v.maxLength(3)
		)
	)
};

/** Creates a Bluesky post in the viewer's account. */
async function createPost(
	input: { text: string; facets: unknown[]; languages?: string[] },
	extra: Record<string, unknown>
) {
	const { client, did } = await viewer();
	// A link card can stand alone; anything else needs words.
	if (!input.text.trim() && !extra.embed) error(400, 'Write something first');
	if ([...new Intl.Segmenter().segment(input.text)].length > 300)
		error(400, 'Posts must be 300 characters or fewer');
	if (!(await getAuth().api.can(BLUESKY_POST))) error(403, 'Allow posting to Bluesky first');
	const createdAt = new Date().toISOString();
	const created = await client.post('com.atproto.repo.createRecord', {
		input: {
			repo: did,
			collection: 'app.bsky.feed.post',
			record: {
				$type: 'app.bsky.feed.post',
				text: input.text,
				...(input.facets.length ? { facets: input.facets } : {}),
				...(input.languages?.length ? { langs: input.languages } : {}),
				createdAt,
				...extra
			}
		}
	});
	if (!created.ok) error(502, 'Posting failed');
	return { ...created.data, createdAt };
}

/**
 * Announces a post on Bluesky with a link card, and notes that Bluesky post in the document:
 * its replies are then shown as the comments.
 */
export const announceArticle = command(v.object({ rkey, ...post }), async (input) => {
	const { did, actor } = await viewer();
	const read = async () => {
		const source = await getSource(actor, DOCUMENT, input.rkey);
		const article = parseArticle(did, input.rkey, source?.value);
		return source && article
			? { article, value: source.value as Record<string, unknown>, version: source.cid }
			: undefined;
	};
	const found = await read();
	if (!found || !(await sourcePublication(actor, found.article.publication)))
		error(404, 'Post not found');
	// One announcement, one thread of comments: a second click or an old tab makes no other.
	// Only once that Bluesky post was deleted is it replaced.
	if (found.article.bskyPost && !(await postGone(found.article.bskyPost)))
		error(409, 'This post is already on Bluesky.');
	const { article, value: existing } = found;
	const { fetch, locals } = getRequestEvent();
	const thumb = await chooseThumb(
		thumbSources(locals.client, fetch, {
			did,
			rkey: input.rkey,
			publication: article.publication,
			// The cover is already in this account; the card can reuse it.
			cover: isImageBlob(existing.coverImage) ? existing.coverImage : undefined
		})
	);
	// The post's one address, and the records behind it: with both, Bluesky shows it as an
	// article. The document's CID is the one before this announcement is noted in it.
	const address = `${SITE_URL}${postPath(did, article)}`;
	const associatedRefs = await recordRefs(actor, article, address);
	const { uri, cid } = await createPost(input, {
		embed: {
			$type: 'app.bsky.embed.external',
			external: {
				uri: address,
				title: article.title,
				description: article.description ?? '',
				...(thumb ? { thumb } : {}),
				...(associatedRefs ? { associatedRefs } : {})
			}
		}
	});
	// The Bluesky post exists now. It is noted in the document as that is by then, so that an
	// edit made in the meantime stays; a failed attempt is made again from what is there.
	let current: typeof found | undefined = found;
	for (let attempt = 0; attempt < 3 && current; attempt++) {
		const saved = await write(
			DOCUMENT,
			input.rkey,
			{ ...current.value, bskyPostRef: { uri, cid } },
			current.version
		).catch(() => 'failed' as const);
		if (saved === 'saved') return { uri };
		current = await read().catch(() => undefined);
		// Another post was connected in the meantime (linked from another tab): that choice stays.
		// Not the one this started from: that is the deleted announcement being replaced.
		const other = current?.article.bskyPost;
		if (other && other !== uri && other !== found.article.bskyPost) return { uri: other };
	}
	error(502, 'Posted on Bluesky, but the comments could not be connected to this post.');
});

/**
 * Connects the comments to a Bluesky post the author already made, named by its link or at-URI:
 * it is noted in the document as `bskyPostRef`, in place of any other. Without `post` the note
 * is removed. The Bluesky post itself is never written to or deleted.
 */
export const linkBlueskyPost = command(
	v.object({ rkey, post: v.optional(v.pipe(v.string(), v.maxLength(1000))) }),
	async (input) => {
		const { did, actor } = await viewer();
		let ref: { uri: string; cid: string } | undefined;
		if (input.post !== undefined) {
			try {
				ref = await ownPost(input.post, actor);
			} catch (cause) {
				if (cause instanceof LinkPostError)
					error(cause.reason === 'not-found' ? 404 : 400, cause.message);
				throw cause;
			}
		}
		// As the document is by then, so that an edit made in the meantime stays.
		for (let attempt = 0; attempt < 3; attempt++) {
			const source = await getSource(actor, DOCUMENT, input.rkey);
			// Only posts written here: others are not this app's to write to.
			if (!source || !parseArticle(did, input.rkey, source.value)) error(404, 'Post not found');
			const next = { ...(source.value as Record<string, unknown>) };
			if (ref) next.bskyPostRef = ref;
			else delete next.bskyPostRef;
			const saved = await write(DOCUMENT, input.rkey, next, source.cid);
			if (saved === 'saved') return { uri: ref?.uri };
			if (saved !== 'changed') break;
		}
		error(502, 'Saving failed');
	}
);

/**
 * A Bluesky post by the viewer: sharing a blog post as a link card, or replying to the post
 * that announces one, which is how comments are written.
 */
export const postToBluesky = command(
	v.object({
		...post,
		/** The blog post to link to as a card. */
		article: v.optional(v.object({ did: v.pipe(v.string(), v.maxLength(300)), rkey })),
		reply: v.optional(
			v.object({
				uri: v.pipe(v.string(), v.regex(BLUESKY_POST_URI)),
				cid: v.pipe(v.string(), v.regex(/^[a-z0-9]{20,200}$/))
			})
		)
	}),
	async (input) => {
		let embed: Record<string, unknown> | undefined;
		if (input.article) {
			const author = await loadActor(input.article.did);
			// Look up the document by key, irrespective of the publication list window.
			const record = await getRecord(author, DOCUMENT, input.article.rkey);
			const publicationKey = documentPublication(author.did, record);
			const publication = publicationKey && (await getAnyPublication(author, publicationKey));
			if (!publication) error(404, 'Publication not found');
			const shared = publication.url
				? parseExternalDocument(input.article.rkey, record, publication)
				: parseArticle(author.did, input.article.rkey, record);
			if (!shared) error(404, 'Post not found');
			// A card without an image is still posted.
			const { fetch, locals } = getRequestEvent();
			const thumb = await chooseThumb(
				thumbSources(locals.client, fetch, {
					did: author.did,
					rkey: shared.rkey,
					publication: shared.publication,
					// A post made elsewhere has no card here, only its cover.
					card: !publication.url,
					coverCid: shared.cover
				})
			);
			const address = shared.url ?? `${SITE_URL}${postPath(author.did, shared)}`;
			// A post made elsewhere gets them only where Bluesky finds its records back that address.
			const associatedRefs = shared.url
				? await verifiedRefs(author, shared, address)
				: await recordRefs(author, shared, address);
			embed = {
				$type: 'app.bsky.embed.external',
				external: {
					uri: address,
					title: shared.title,
					description: shared.description ?? '',
					...(thumb ? { thumb } : {}),
					...(associatedRefs ? { associatedRefs } : {})
				}
			};
		}
		const { uri, cid, createdAt } = await createPost(input, {
			...(embed ? { embed } : {}),
			...(input.reply ? { reply: { root: input.reply, parent: input.reply } } : {})
		});
		return { uri, cid, createdAt };
	}
);

/** A public event, for links to atmo.rsvp shown as event cards. */
export const loadEvent = query(
	v.object({ actor: v.pipe(v.string(), v.maxLength(300)), rkey }),
	async (input) => {
		const actor = await loadActor(input.actor);
		const value = await getSourceRecord(actor, 'community.lexicon.calendar.event', input.rkey);
		if (!value || typeof value !== 'object') return null;
		return {
			...(value as Record<string, unknown>),
			did: actor.did,
			rkey: input.rkey,
			uri: `at://${actor.did}/community.lexicon.calendar.event/${input.rkey}`
		};
	}
);

/** A post written here, for links to it shown as article cards. */
export const loadLinkedArticle = query(
	v.object({ actor: v.pipe(v.string(), v.maxLength(300)), rkey }),
	async (input) => {
		const actor = await loadActor(input.actor);
		const article = await getArticle(actor, input.rkey);
		const publication = article && (await getPublication(actor, article.publication));
		if (!article || !publication) return null;
		return {
			did: actor.did,
			article: articleSummary(article),
			author: actor.handle,
			publication: publication.name
		};
	}
);

/** The card of a mini-app's at-URI: its own name and picture, its author, and their verdict. */
export const loadTile = query(v.object({ uri: v.pipe(v.string(), v.maxLength(600)) }), (input) =>
	tileCard(input.uri)
);
