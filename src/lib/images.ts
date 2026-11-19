import { isBlobRef, type ArticleBlobRef } from '@atmo-dev/kit/articles-data';

/** Uploads an image to the signed-in account. */
export async function uploadImage(blob: Blob): Promise<ArticleBlobRef> {
	const response = await fetch('/api/blob', {
		method: 'POST',
		headers: { 'content-type': blob.type },
		body: blob
	});
	const body: unknown = await response.json().catch(() => undefined);
	if (!response.ok) {
		// Say why: a signed-out session, a missing permission and an unreachable server differ.
		const message = (body as { message?: string } | undefined)?.message;
		throw new Error(
			message ? `Could not upload an image: ${message}` : 'Could not upload an image.'
		);
	}
	const uploaded = body;
	if (!isBlobRef(uploaded)) throw new Error('Could not upload an image.');
	return uploaded;
}
