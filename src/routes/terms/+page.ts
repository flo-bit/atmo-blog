import { legalDocuments } from '#lib/legal.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => ({
	pageTitle: legalDocuments.terms.title,
	pageDescription: `${legalDocuments.terms.title} for atmo.blog.`,
	document: legalDocuments.terms
});
