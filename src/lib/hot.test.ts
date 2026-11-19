import { describe, expect, it } from 'vitest';
import { hotScore } from './hot.js';

describe('hot score', () => {
	it('ranks more recommendations first at the same age', () => {
		expect(hotScore(3, 1)).toBeGreaterThan(hotScore(2, 1));
	});

	it('lets a newer post overtake an older one with more recommendations', () => {
		expect(hotScore(2, 0)).toBeGreaterThan(hotScore(8, 7));
		expect(hotScore(14, 7)).toBeGreaterThan(hotScore(1, 0));
	});

	it('treats a post dated ahead of now as new', () => {
		expect(hotScore(1, -3)).toBe(hotScore(1, 0));
	});
});
