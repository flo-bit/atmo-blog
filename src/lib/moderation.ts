/**
 * Moderation label handling for posts, publications and author accounts.
 * Recognizes self-labels (`com.atproto.label.defs#selfLabels`) on standard.site
 * records as well as labels carried on Bluesky actor profiles.
 */

const HIDE_LABELS = new Set(['!takedown', '!hide', 'dmca-violation', 'doxxing']);

const WARN_LABELS: Record<string, string> = {
	porn: 'Adult content',
	sexual: 'Suggestive content',
	nudity: 'Nudity',
	'graphic-media': 'Graphic media',
	gore: 'Graphic media',
	spoiler: 'Spoiler',
	'!warn': 'Content warning'
};

/** Labels that keep a post out of Discover and public OG preview cards. */
const EXCLUDE_PUBLIC_LABELS = new Set([
	...HIDE_LABELS,
	'porn',
	'sexual',
	'nudity',
	'graphic-media',
	'gore',
	'!warn'
]);

export type ModerationDecision =
	| { action: 'allow'; labels: string[]; reasons: string[] }
	| { action: 'warn'; labels: string[]; reasons: string[] }
	| { action: 'hide'; labels: string[]; reasons: string[] };

/** Extracts `com.atproto.label.defs#selfLabels` values from any record. */
export function extractSelfLabels(record: unknown): string[] {
	if (!record || typeof record !== 'object') return [];
	const labels = (record as { labels?: unknown }).labels;
	if (!labels || typeof labels !== 'object') return [];
	const type = (labels as { $type?: unknown }).$type;
	if (type !== undefined && type !== 'com.atproto.label.defs#selfLabels') return [];
	const values = (labels as { values?: unknown }).values;
	if (!Array.isArray(values)) return [];
	const found = new Set<string>();
	for (const entry of values) {
		const val = entry && typeof entry === 'object' ? (entry as { val?: unknown }).val : undefined;
		if (typeof val === 'string' && val.trim()) found.add(val.trim().toLowerCase());
	}
	return [...found];
}

/** Extracts active (non-negated, non-expired) labels from an actor profile view. */
export function extractAccountLabels(labels: unknown, now = Date.now()): string[] {
	if (!Array.isArray(labels)) return [];
	const active = new Set<string>();
	const negated = new Set<string>();
	for (const entry of labels) {
		if (!entry || typeof entry !== 'object') continue;
		const { val, neg, exp } = entry as { val?: unknown; neg?: unknown; exp?: unknown };
		if (typeof val !== 'string' || !val.trim()) continue;
		if (typeof exp === 'string') {
			const expires = Date.parse(exp);
			if (Number.isFinite(expires) && expires <= now) continue;
		}
		const normalized = val.trim().toLowerCase();
		if (neg === true) negated.add(normalized);
		else active.add(normalized);
	}
	for (const val of negated) active.delete(val);
	return [...active];
}

/** Combines labels from record, publication and account into a single UI decision. */
export function evaluateModeration(
	...groups: (readonly string[] | undefined)[]
): ModerationDecision {
	const labels = [...new Set(groups.flatMap((group) => group ?? []))];
	const hide = labels.filter((label) => HIDE_LABELS.has(label));
	if (hide.length) {
		return {
			action: 'hide',
			labels: hide,
			reasons: ['This content has been hidden due to moderation labels.']
		};
	}
	const warned = labels.filter((label) => Object.hasOwn(WARN_LABELS, label));
	if (warned.length) {
		const reasons = [...new Set(warned.map((label) => WARN_LABELS[label]))];
		return { action: 'warn', labels: warned, reasons };
	}
	return { action: 'allow', labels: [], reasons: [] };
}

/** Whether labels should keep a post out of Discover and generated OG cards. */
export function shouldExcludeFromPublicFeeds(
	...groups: (readonly string[] | undefined)[]
): boolean {
	for (const group of groups) {
		if (!group) continue;
		for (const label of group) {
			if (EXCLUDE_PUBLIC_LABELS.has(label)) return true;
		}
	}
	return false;
}
