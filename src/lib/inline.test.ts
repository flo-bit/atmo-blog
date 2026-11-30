import { describe, expect, it } from 'vitest';
import { opensElsewhere, parseInline, resolveExternalHref, showsInline } from './inline.js';

describe('posts made elsewhere', () => {
	it('treats a missing or unknown setting as leaving it to readers', () => {
		expect(parseInline(undefined)).toBe('readers');
		expect(parseInline('everywhere')).toBe('readers');
		expect(parseInline('here')).toBe('here');
		expect(parseInline('all')).toBe('all');
	});

	it('shows them here only when the author and the reader allow it', () => {
		expect(showsInline('readers', false)).toBe(false);
		expect(showsInline('readers', true)).toBe(true);
		expect(showsInline('here', true)).toBe(false);
		expect(showsInline('all', false)).toBe(true);
	});

	it('opens a post on its own site unless it is shown here', () => {
		const post = { rkey: '3k', publication: '3p', title: 'T', publishedAt: '2026-01-01' };
		expect(opensElsewhere(post)).toBe(false);
		expect(opensElsewhere({ ...post, url: 'https://a.example/t' })).toBe(true);
		expect(opensElsewhere({ ...post, url: 'https://a.example/t', here: true })).toBe(false);
	});

	it('resolves relative links in external posts against the original article URL', () => {
		const base = 'https://alice.leaflet.pub/blog/post-1';
		expect(resolveExternalHref('/about', base)).toBe('https://alice.leaflet.pub/about');
		expect(resolveExternalHref('../other', base)).toBe('https://alice.leaflet.pub/other');
		expect(resolveExternalHref('#section-2', base)).toBe('#section-2');
		expect(resolveExternalHref('https://other.example/x', base)).toBe('https://other.example/x');
		expect(resolveExternalHref('/about')).toBeUndefined();
		expect(resolveExternalHref('javascript:alert(1)', base)).toBeUndefined();
		expect(resolveExternalHref('data:text/html,hi', base)).toBeUndefined();
	});
});
