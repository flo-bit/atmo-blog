import { describe, expect, it } from 'vitest';
import {
	evaluateModeration,
	extractAccountLabels,
	extractSelfLabels,
	shouldExcludeFromPublicFeeds
} from './moderation.js';

describe('moderation labels', () => {
	it('extracts and normalizes self-labels from standard.site records', () => {
		expect(
			extractSelfLabels({
				labels: {
					$type: 'com.atproto.label.defs#selfLabels',
					values: [{ val: 'Nudity' }, { val: 'spoiler' }, { val: 'nudity' }]
				}
			})
		).toEqual(['nudity', 'spoiler']);
		expect(extractSelfLabels({ labels: { $type: 'other', values: [{ val: 'porn' }] } })).toEqual(
			[]
		);
		expect(extractSelfLabels(null)).toEqual([]);
	});

	it('extracts active account labels while respecting negations and expiry', () => {
		const now = Date.parse('2026-11-28T12:00:00Z');
		expect(
			extractAccountLabels(
				[
					{ val: 'porn' },
					{ val: 'sexual' },
					{ val: 'sexual', neg: true },
					{ val: 'graphic-media', exp: '2026-11-27T00:00:00Z' },
					{ val: 'spoiler', exp: '2026-11-30T00:00:00Z' }
				],
				now
			)
		).toEqual(['porn', 'spoiler']);
	});

	it('evaluates hide over warn over allow across multiple sources', () => {
		expect(evaluateModeration([], undefined)).toEqual({ action: 'allow', labels: [], reasons: [] });
		expect(evaluateModeration(['nudity'], ['graphic-media'])).toEqual({
			action: 'warn',
			labels: ['nudity', 'graphic-media'],
			reasons: ['Nudity', 'Graphic media']
		});
		expect(evaluateModeration(['spoiler'], ['!takedown']).action).toBe('hide');
	});

	it('excludes adult, graphic, and hidden labels from Discover and OG cards', () => {
		expect(shouldExcludeFromPublicFeeds(['porn'])).toBe(true);
		expect(shouldExcludeFromPublicFeeds(['!hide'])).toBe(true);
		expect(shouldExcludeFromPublicFeeds(['graphic-media'])).toBe(true);
		expect(shouldExcludeFromPublicFeeds(['spoiler'])).toBe(false);
		expect(shouldExcludeFromPublicFeeds([])).toBe(false);
	});
});
