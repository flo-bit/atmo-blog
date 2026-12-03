/** The public read API's methods, served at `/xrpc/{method}`. */
export const API_METHODS = [
	'blog.atmo.index.document.listDiscover',
	'blog.atmo.index.document.listHot'
] as const;
export type ApiMethod = (typeof API_METHODS)[number];
