import { getDialect, type Database } from '@atmo-dev/contrail';
import {
	DOCUMENT_COLLECTION,
	PUBLICATION_COLLECTION,
	parseArticle,
	parsePublication,
	publicationPath,
	publicationUri
} from '@atmo-dev/kit/articles-data';
import { notBridged } from '#lib/contrail.config.js';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '#lib/moderation.js';
import { queryIndex } from '#lib/server/contrail/records.js';
import { index } from '#lib/server/contrail/runtime.js';
import { cachedRead } from '#lib/server/edge-cache.js';
import { buildSitemapXml, type SitemapEntry } from '#lib/server/feeds.js';
import { SITE_URL, postPath } from '#lib/site.js';
import type { RequestHandler } from './$types';

/** D1 binds at most 100 values in a statement. */
const CHUNK = 90;

/** The newest blogs made here and their newest posts; none of bridged accounts. */
async function indexedEntries(origin: string): Promise<SitemapEntry[]> {
	const { db } = await index();
	const dialect = getDialect(db as unknown as Database);
	const publications = await queryIndex(PUBLICATION_COLLECTION, {
		limit: 200,
		source: {
			conditions: [`${dialect.jsonExtract('r.record', 'url')} LIKE ?`, notBridged.condition],
			params: [`${SITE_URL}/profile/%`, ...notBridged.params]
		}
	});

	const entries: SitemapEntry[] = [];
	const allowed: string[] = [];
	for (const record of publications.records) {
		const publication = parsePublication(record.did, record.rkey, record.value);
		if (!publication) continue;
		if (shouldExcludeFromPublicFeeds(extractSelfLabels(record.value))) continue;
		allowed.push(publicationUri(record.did, publication.rkey));
		entries.push({ loc: `${origin}${publicationPath(record.did, publication.rkey)}` });
	}

	// Through the indexed `site` field, rather than reading every document there is.
	const site = dialect.jsonExtract('r.record', 'site');
	for (let start = 0; start < allowed.length; start += CHUNK) {
		const uris = allowed.slice(start, start + CHUNK);
		const documents = await queryIndex(DOCUMENT_COLLECTION, {
			limit: 200,
			source: { conditions: [`${site} IN (${uris.map(() => '?').join(', ')})`], params: uris }
		});
		for (const record of documents.records) {
			const article = parseArticle(record.did, record.rkey, record.value);
			if (!article) continue;
			if (shouldExcludeFromPublicFeeds(extractSelfLabels(record.value))) continue;
			entries.push({
				loc: `${origin}${postPath(record.did, article)}`,
				lastmod: article.updatedAt ?? article.publishedAt
			});
		}
	}
	return entries;
}

export const GET: RequestHandler = async ({ url }) => {
	const origin = url.origin;
	const fixed: SitemapEntry[] = [
		{ loc: `${origin}/` },
		{ loc: `${origin}/discover` },
		{ loc: `${origin}/data` }
	];
	// `2`: posts at their address below the publication.
	// The static entries are served even if the index is unavailable; that answer is not kept.
	const indexed = await cachedRead(`sitemap/2/${origin}`, 3600, () =>
		indexedEntries(origin).catch((cause) => {
			console.error('[sitemap] index read failed', cause);
			return null;
		})
	);

	return new Response(buildSitemapXml([...fixed, ...(indexed ?? [])]), {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': indexed ? 'public, max-age=3600' : 'public, max-age=60'
		}
	});
};
