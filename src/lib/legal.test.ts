import { describe, expect, it } from 'vitest';
import { getDataLabelIssues, getLegalDocumentIssues } from '@atmo-dev/kit/legal';
import {
	dataLabel,
	legalDocuments,
	legalFooterLinks,
	legalReviewNeeded,
	REPORT_EMAIL,
	reportEmailHref
} from './legal.js';

describe('legal pages and data label', () => {
	it('provides valid structure for every linked legal document', () => {
		expect(Object.keys(legalDocuments)).toEqual(['terms', 'privacy', 'imprint']);
		for (const [name, document] of Object.entries(legalDocuments)) {
			expect(legalFooterLinks[name as keyof typeof legalDocuments]).toBe(`/${name}`);
			expect(
				getLegalDocumentIssues({ ...document, status: 'published', updated: '2026-11-28' })
			).toEqual([]);
		}
	});

	it('passes all DataLabel authoring checks', () => {
		expect(getDataLabelIssues(dataLabel)).toEqual([]);
		expect(legalFooterLinks.data).toBe('/data');
	});

	it('publishes the policies with a revision date and uses Atmosphere wording', () => {
		for (const document of Object.values(legalDocuments)) {
			expect(document.status).toBe('published');
			expect(document.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			const copy = JSON.stringify(document);
			expect(copy).not.toMatch(/atproto|at protocol/i);
		}
		const labelCopy = [
			dataLabel.withoutAccount ?? '',
			...dataLabel.entries.flatMap((e) => [e.action, e.saves, e.note ?? ''])
		].join('\n');
		expect(labelCopy).not.toMatch(/atproto|at protocol/i);
		expect(legalReviewNeeded.join(' ')).toContain('postal address');
	});

	it('uses the report address across policies, footer and mailto helper', () => {
		expect(REPORT_EMAIL).toBe('reports@atmo.social');
		expect(legalFooterLinks.report).toEqual({
			label: REPORT_EMAIL,
			href: `mailto:${REPORT_EMAIL}`
		});
		const href = reportEmailHref(
			'https://atmo.blog/profile/did:plc:alice/publication/blog/article/1',
			'Spam post',
			'post'
		);
		expect(href).toMatch(/^mailto:reports@atmo\.social\?/);
		expect(href).toContain('Spam%20post');
		expect(href).toContain(
			encodeURIComponent('https://atmo.blog/profile/did:plc:alice/publication/blog/article/1')
		);
	});
});
