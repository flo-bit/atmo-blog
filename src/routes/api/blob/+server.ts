import { error, json } from '@sveltejs/kit';
import { needsPermissions } from '@svelte-atproto/oauth/permissions';
import { ARTICLE_IMAGE_TYPES, ARTICLE_LIMITS } from '@atmo-dev/kit/articles-data';

const MAX_IMAGE_BYTES = ARTICLE_LIMITS.imageBytes;
import type { RequestHandler } from './$types';

/** Uploads one image for a post to the signed-in account. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.client || !locals.did) error(401, 'Sign in to continue');
	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
	if (!ARTICLE_IMAGE_TYPES.includes(type)) error(415, 'Unsupported image type');
	if (Number(request.headers.get('content-length')) > MAX_IMAGE_BYTES)
		error(413, 'Image too large');
	const bytes = await request.arrayBuffer();
	if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) error(413, 'Image too large');

	let response;
	try {
		response = await locals.client.post('com.atproto.repo.uploadBlob', {
			input: new Blob([bytes], { type }),
			signal: AbortSignal.timeout(30_000)
		});
	} catch (cause) {
		console.error('[blob] upload did not complete', cause);
		error(504, 'Your account server did not answer. Try again.');
	}
	if (!response.ok) {
		console.error('[blob] upload refused', response.status, response.data);
		// The session may predate the upload permission, or have lost it.
		if (needsPermissions(response))
			error(403, 'Uploading images is not allowed for this session. Sign out and in again.');
		error(502, `Your account server refused the image (${response.status}).`);
	}
	return json(response.data.blob);
};
