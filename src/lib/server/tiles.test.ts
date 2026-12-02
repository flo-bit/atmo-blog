import { describe, expect, it, vi } from 'vitest';
import { error } from '@sveltejs/kit';
import { linkEmbedUrls, loadLinkEmbedData, resolveLinkEmbed } from '@atmo-dev/kit';
import { parseArticleText } from '@atmo-dev/kit/articles-data';
import { tileLinkEmbed } from '@atmo-dev/kit/tiles';
import type { TileCard } from '@atmo-dev/kit/tiles-data';
import { noRedirectFetch, tileCard, tileVerdict } from './tiles.js';
import type { Actor, Profile } from './repo.js';

const did = 'did:plc:izttpdp3l6vss5crelt5kcux' as const;
const uri = `at://${did}/ing.dasl.masl/3n3p2o7y7g22o`;
const actor: Actor = { did, handle: 'robin.berjon.com', pds: 'https://eurosky.social' };
const card: TileCard = {
	title: 'Anatomy of a Protist',
	description: 'An interactive diagram.',
	image: 'https://cdn.bsky.app/img/feed_thumbnail/plain/x/y@webp',
	author: { did }
};

describe('a mini-app on its own line', () => {
	const embeds = [tileLinkEmbed()];
	const found = (text: string) => linkEmbedUrls(parseArticleText(text), embeds);

	it('is an embed when its at-URI is alone on its line', () => {
		expect(found(`Try this:\n\n${uri}\n\nThat was it.`)).toEqual([uri]);
		// After a hard line break (`\` at the end of a line), as for web links.
		expect(found(`Try this:\\\n${uri}\\\nThat was it.`)).toEqual([uri]);
		// A single newline only wraps: the at-URI is then inside a sentence.
		expect(found(`Try this:\n${uri}\nThat was it.`)).toEqual([]);
	});

	it('stays text inside a sentence, in formatting or in code', () => {
		expect(found(`Try ${uri} now.`)).toEqual([]);
		expect(found(`**${uri}**`)).toEqual([]);
		expect(found(`\`${uri}\``)).toEqual([]);
		expect(found(`\`\`\`\n${uri}\n\`\`\``)).toEqual([]);
	});

	it('refuses handles, other collections and anything after the record key', () => {
		expect(found('at://robin.berjon.com/ing.dasl.masl/3n3p2o7y7g22o')).toEqual([]);
		expect(found(`at://${did}/app.bsky.feed.post/3n3p2o7y7g22o`)).toEqual([]);
		expect(found(`${uri}?cid=x`)).toEqual([]);
		expect(found(`${uri}/more`)).toEqual([]);
	});

	it('comes before the other embeds and leaves web links to them', async () => {
		const { linkEmbeds } = await import('../embeds.js');
		expect(resolveLinkEmbed(uri, linkEmbeds)?.embed.id).toBe('tile');
		expect(resolveLinkEmbed('https://bsky.app/profile/a.example', linkEmbeds)?.embed.id).toBe(
			'profile'
		);
	});

	it('is loaded ahead with the page, keyed by its at-URI', async () => {
		const loadCard = vi.fn(async () => card);
		const data = await loadLinkEmbedData(parseArticleText(uri), [tileLinkEmbed({ loadCard })]);
		expect(data).toEqual({ [uri]: card });
	});
});

describe('tile cards', () => {
	const deps = (labels?: string[], loaded: TileCard | null = card) => ({
		actor: vi.fn(async () => actor),
		profile: vi.fn(async (): Promise<Profile> => ({
			did,
			handle: actor.handle,
			...(labels ? { labels } : {})
		})),
		card: vi.fn(async () => loaded)
	});

	it("shows the tile's own name and picture, with the handle the account resolves to", async () => {
		const d = deps();
		expect(await tileCard(uri, d)).toEqual({
			...card,
			author: { did, handle: 'robin.berjon.com' }
		});
		const [pointer, options] = d.card.mock.calls[0] as unknown as [
			{ did: string; rkey: string },
			{ handle: boolean; image: (did: string, cid: string) => string }
		];
		expect(pointer).toMatchObject({ did, rkey: '3n3p2o7y7g22o' });
		expect(options.handle).toBe(false);
		// Pictures load from Bluesky's image CDN, not from the author's server.
		expect(options.image(did, 'bafkreiabc')).toMatch(/^https:\/\/cdn\.bsky\.app\//);
	});

	it('is null, and the line a plain at-URI, when the record is not there', async () => {
		expect(await tileCard(uri, deps(undefined, null))).toBeNull();
	});

	it('loads nothing for what is not a tile pointer', async () => {
		const d = deps();
		expect(await tileCard('at://robin.berjon.com/ing.dasl.masl/x', d)).toBeNull();
		expect(await tileCard(`at://${did}/app.bsky.feed.post/x`, d)).toBeNull();
		expect(d.card).not.toHaveBeenCalled();
		expect(d.actor).not.toHaveBeenCalled();
	});

	it('leaves it to the browser when the record could not be read', async () => {
		const d = { ...deps(), card: vi.fn(async () => Promise.reject(new Error('down'))) };
		await expect(tileCard(uri, d)).rejects.toThrow('down');
	});

	it('cannot be played when the author is hidden by a label', async () => {
		expect(await tileCard(uri, deps(['!takedown']))).toMatchObject({
			title: card.title,
			playable: false,
			reason: 'Hidden by moderation.'
		});
	});

	it('covers the picture when the author carries a warning label', async () => {
		const result = await tileCard(uri, deps(['porn']));
		expect(result).toMatchObject({ warning: 'Adult content' });
		expect(result?.playable).toBeUndefined();
	});

	it('cannot be played when the account is not shown here (unknown or bridged)', async () => {
		const d = {
			...deps(),
			actor: vi.fn(async (): Promise<Actor> => error(404, 'Not found'))
		};
		expect(await tileCard(uri, d)).toMatchObject({
			playable: false,
			reason: 'This account is not shown here.',
			author: { did }
		});
	});

	it('tries again later when the account could not be looked up', async () => {
		const d = {
			...deps(),
			actor: vi.fn(async (): Promise<Actor> => error(502, 'Could not look up this account'))
		};
		await expect(tileCard(uri, d)).rejects.toMatchObject({ status: 502 });
	});
});

describe('tile verdicts', () => {
	it('plays tiles by unlabeled accounts and ignores labels that are not about moderation', () => {
		expect(tileVerdict({})).toEqual({});
		expect(tileVerdict({ labels: ['bot'] })).toEqual({});
	});

	it('refuses hidden accounts and warns for labeled ones', () => {
		expect(tileVerdict({ labels: ['!hide'] })).toEqual({
			playable: false,
			reason: 'Hidden by moderation.'
		});
		expect(tileVerdict({ labels: ['graphic-media'] })).toEqual({ warning: 'Graphic media' });
	});
});

describe('fetching for tile cards', () => {
	it('never asks for `redirect: error`, which Workers refuse, and fails on a redirect', async () => {
		const base = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
			init?.redirect === 'manual'
				? new Response(null, { status: 302, headers: { location: 'https://elsewhere.example' } })
				: new Response('{}')
		);
		const guarded = noRedirectFetch(base as typeof fetch);
		await expect(guarded('https://pds.example', { redirect: 'error' })).rejects.toThrow();
		expect(base.mock.calls[0][1]?.redirect).toBe('manual');
	});

	it('passes other answers on', async () => {
		const guarded = noRedirectFetch((async () => new Response('{}', { status: 404 })) as never);
		expect((await guarded('https://pds.example')).status).toBe(404);
	});
});
