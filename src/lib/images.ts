import type { ArticleBlobRef } from '@atmo-dev/kit/articles-data';
import { uploadImage as upload } from './blog.remote.js';

/** Uploads an image to the signed-in account. Throws an `Error` whose message can be shown. */
export async function uploadImage(blob: Blob): Promise<ArticleBlobRef> {
	try {
		// Commands carry files; images kept with a draft are plain blobs.
		return await upload(new File([blob], 'image', { type: blob.type }));
	} catch (error) {
		// Say why: a signed-out session, a missing permission and an unreachable server differ.
		const message = (error as { body?: { message?: string } })?.body?.message;
		throw new Error(
			message ? `Could not upload an image: ${message}` : 'Could not upload an image.',
			{ cause: error }
		);
	}
}
