/**
 * Whether a publication is listed on its author's profile: one made here always is, so a new
 * author sees the blog they just made; one made elsewhere only once it has a post. Other apps
 * create publications nobody wrote in. `count` is the index's count of the publication's
 * documents, which leaves out hidden ones; drafts are kept in the browser and never count.
 */
export const listedOnProfile = (publication: { url?: string; count: number }) =>
	!publication.url || publication.count > 0;
