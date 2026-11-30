import { dataLabel } from '#lib/legal.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => ({
	pageTitle: 'Your data',
	pageDescription: 'What atmo.blog saves, where it lives, and who can see it.',
	label: dataLabel
});
