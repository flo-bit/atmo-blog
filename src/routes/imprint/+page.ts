import { legalDocuments } from '#lib/legal.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => ({
	pageTitle: legalDocuments.imprint.title,
	pageDescription: `${legalDocuments.imprint.title} for atmo.blog.`,
	document: legalDocuments.imprint
});
