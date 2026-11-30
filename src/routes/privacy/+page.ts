import { legalDocuments } from '#lib/legal.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => ({
	pageTitle: legalDocuments.privacy.title,
	pageDescription: `${legalDocuments.privacy.title} for atmo.blog.`,
	document: legalDocuments.privacy
});
