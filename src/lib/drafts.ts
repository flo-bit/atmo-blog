/** Unpublished writing, kept in this browser only. */
export type Draft = {
	id: string;
	/** The account it was written with. */
	did: string;
	publication: string;
	publicationName: string;
	/** Of the published post this is a new version of. */
	rkey?: string;
	title: string;
	/** Empty for the automatic one. */
	description?: string;
	/** `local:<id>` for an image stored with the draft, `cid:<CID>` for the published one. */
	cover?: string;
	text: string;
	updatedAt: number;
};

type StoredImage = { id: string; draft: string; blob: Blob };

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
	return (opening ??= new Promise((resolve, reject) => {
		const request = indexedDB.open('atmo-blog', 1);
		request.onupgradeneeded = () => {
			const db = request.result;
			db.createObjectStore('drafts', { keyPath: 'id' }).createIndex('did', 'did');
			db.createObjectStore('images', { keyPath: 'id' }).createIndex('draft', 'draft');
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => {
			opening = undefined;
			reject(request.error);
		};
	}));
}

function done<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function store(name: 'drafts' | 'images', mode: IDBTransactionMode = 'readonly') {
	return (await open()).transaction(name, mode).objectStore(name);
}

/** The id of the draft holding unpublished changes to a published post. */
export const editDraftId = (did: string, rkey: string) => `edit:${did}:${rkey}`;

export async function listDrafts(did: string): Promise<Draft[]> {
	const drafts = await done<Draft[]>((await store('drafts')).index('did').getAll(did));
	return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getDraft(id: string): Promise<Draft | undefined> {
	return done<Draft | undefined>((await store('drafts')).get(id));
}

export async function saveDraft(draft: Draft): Promise<void> {
	await done((await store('drafts', 'readwrite')).put(draft));
}

export async function deleteDraft(id: string): Promise<void> {
	await done((await store('drafts', 'readwrite')).delete(id));
	const images = await store('images', 'readwrite');
	for (const key of await done(images.index('draft').getAllKeys(id))) images.delete(key);
}

/** Removes all local drafts (and their stored images) belonging to a deleted publication. */
export async function deletePublicationDrafts(did: string, publication: string): Promise<void> {
	const drafts = await listDrafts(did);
	for (const draft of drafts) {
		if (draft.publication === publication) await deleteDraft(draft.id);
	}
}

export async function addImage(draft: string, blob: Blob): Promise<string> {
	const id = crypto.randomUUID();
	await done((await store('images', 'readwrite')).put({ id, draft, blob } satisfies StoredImage));
	return id;
}

export async function getImages(draft: string): Promise<Map<string, Blob>> {
	const images = await done<StoredImage[]>((await store('images')).index('draft').getAll(draft));
	return new Map(images.map((image) => [image.id, image.blob]));
}

/** `local:<id>` in an image destination refers to an image stored with the draft. */
export function localImageId(url: string): string | undefined {
	return /^local:[0-9a-f-]{36}$/.test(url) ? url.slice(6) : undefined;
}
