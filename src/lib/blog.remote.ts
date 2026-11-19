import { error } from '@sveltejs/kit';
import { command, getRequestEvent, query } from '$app/server';
import * as v from 'valibot';
import { createTID } from '@svelte-atproto/oauth/helper';
import {
	ARTICLE_LIMITS,
	ArticleError,
	BLUESKY_POST_URI,
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	articlePath,
	articleRecord,
	articleSummary,
	documentPublication,
	isBlobRef,
	isImageBlob,
	parseArticle,
	parseExternalDocument,
	parsePublication,
	publicationRecord,
	rkeyOf,
	type ArticleBlobRef
} from '@atmo-dev/kit/articles-data';
import { atproto } from './atproto/index.js';
import { INLINE, READ_HERE_COOKIE } from './inline.js';
import { notify } from './server/contrail/runtime.js';
import { inlineFor, listed } from './server/publication.js';
import {
	getAnyPublication,
	getArticle,
	getPublication,
	getRecord,
	getSourceRecord,
	listEveryRecord,
	listSourceLinks,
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
	SUBSCRIPTION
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

async function put(collection: string, key: string, record: Record<string, unknown>) {
	const { client, did } = await viewer();
	const response = await client.post('com.atproto.repo.putRecord', {
		input: {
			repo: did,
			collection: collection as `${string}.${string}.${string}`,
			rkey: key,
			record
		}
	});
	if (!response.ok) error(502, 'Saving failed');
	await notify(response.data.uri);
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
	if (!(await atproto.api.can(SETTINGS_WRITE))) error(403, 'Allow saving settings first');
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
		icon: v.optional(v.nullable(image))
	}),
	async (input) => {
		const { did, actor } = await viewer();
		const key = input.rkey ?? createTID();
		let existing: unknown;
		if (input.rkey) {
			if (!(await sourcePublication(actor, key))) error(404, 'Publication not found');
			existing = await getSourceRecord(actor, PUBLICATION, key);
		}
		await put(
			PUBLICATION,
			key,
			build(() => publicationRecord({ ...input, did, rkey: key, existing, origin: SITE_URL }))
		);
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
		if (input.rkey) {
			existing = await getSourceRecord(actor, DOCUMENT, key);
			if (!parseArticle(did, key, existing)) error(404, 'Post not found');
		}
		await put(
			DOCUMENT,
			key,
			build(() => articleRecord({ ...input, did, rkey: key, existing }))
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
		const actor = await loadActor(input.actor);
		const publication = await getAnyPublication(actor, input.publication);
		if (!publication) error(404, 'Not found');
		const page = await publicationPosts(actor, publication, input.cursor);
		const inline =
			page.posts.some((post) => post.readable) && (await inlineFor(actor, getRequestEvent()));
		return { posts: listed(page.posts, inline), cursor: page.cursor };
	}
);

/** Recommends or subscribes: one record naming the subject, or none. */
async function setLink(collection: string, field: string, subject: string, on: boolean) {
	const { client, did, actor } = await viewer();
	const existing = (await listSourceLinks(actor, collection, field)).get(subject) ?? [];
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
	if (!(await atproto.api.can(BLUESKY_POST))) error(403, 'Allow posting to Bluesky first');
	const created = await client.post('com.atproto.repo.createRecord', {
		input: {
			repo: did,
			collection: 'app.bsky.feed.post',
			record: {
				$type: 'app.bsky.feed.post',
				text: input.text,
				...(input.facets.length ? { facets: input.facets } : {}),
				...(input.languages?.length ? { langs: input.languages } : {}),
				createdAt: new Date().toISOString(),
				...extra
			}
		}
	});
	if (!created.ok) error(502, 'Posting failed');
	return created.data;
}

/**
 * Announces a post on Bluesky with a link card, and notes that Bluesky post in the document:
 * its replies are then shown as the comments.
 */
export const announceArticle = command(v.object({ rkey, ...post }), async (input) => {
	const { did, actor } = await viewer();
	const existing = (await getSourceRecord(actor, DOCUMENT, input.rkey)) as Record<string, unknown>;
	const article = parseArticle(did, input.rkey, existing);
	if (!article || !(await sourcePublication(actor, article.publication)))
		error(404, 'Post not found');
	const { uri, cid } = await createPost(input, {
		embed: {
			$type: 'app.bsky.embed.external',
			external: {
				uri: `${SITE_URL}${articlePath(did, input.rkey)}`,
				title: article.title,
				description: article.description ?? '',
				// The cover is already in this account; the card reuses it.
				...(isImageBlob(existing.coverImage) ? { thumb: existing.coverImage } : {})
			}
		}
	});
	await put(DOCUMENT, input.rkey, { ...existing, bskyPostRef: { uri, cid } });
	return { uri };
});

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
			embed = {
				$type: 'app.bsky.embed.external',
				external: {
					uri: shared.url ?? `${SITE_URL}${articlePath(author.did, shared.rkey)}`,
					title: shared.title,
					description: shared.description ?? ''
				}
			};
		}
		const { uri } = await createPost(input, {
			...(embed ? { embed } : {}),
			...(input.reply ? { reply: { root: input.reply, parent: input.reply } } : {})
		});
		return { uri };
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
