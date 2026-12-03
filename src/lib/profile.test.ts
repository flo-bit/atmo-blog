import { describe, expect, it } from 'vitest';
import { parseAnyPublication, publicationUrl } from '@atmo-dev/kit/articles-data';
import { listedOnProfile } from './profile.js';

const did = 'did:plc:257wekqxg4hyapkq6k47igmp';
const indexed = (rkey: string, url: string, count: number) => ({
	...parseAnyPublication(did, rkey, { name: rkey, url })!,
	count
});

describe('publications listed on a profile', () => {
	it('lists one made elsewhere only once it has a post', () => {
		expect(listedOnProfile(indexed('3mbupndgqy2jv', 'https://flo-bit.pckt.blog', 0))).toBe(false);
		expect(listedOnProfile(indexed('3mfb4kcy5zkew', 'https://greengale.app/flo-bit.dev', 0))).toBe(
			false
		);
		expect(listedOnProfile(indexed('3mjsbb57vz62h', 'https://flo-bit.offprint.app', 1))).toBe(true);
	});

	it('always lists one made on atmo.blog, even empty', () => {
		const rkey = '3n3pl56j4vsn4';
		const own = indexed(rkey, publicationUrl(did, rkey), 0);
		expect(own.url).toBeUndefined();
		expect(listedOnProfile(own)).toBe(true);
		expect(listedOnProfile({ ...own, count: 1 })).toBe(true);
	});
});
