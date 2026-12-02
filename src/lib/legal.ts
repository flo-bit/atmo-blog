import type { DataLabelData, LegalDocumentData, LegalFooterLinks } from '@atmo-dev/kit/legal';
import {
	BookOpen,
	Compass,
	Heart,
	LogIn,
	MessageCircle,
	MonitorSmartphone,
	Server,
	Settings,
	SquarePen,
	Users
} from '@sketchyicons/svelte';
import { DOCUMENT_COLLECTION, PUBLICATION_COLLECTION } from '@atmo-dev/kit/articles-data';
import { RECOMMEND, SETTINGS, SITE_NAME, SITE_URL, SUBSCRIPTION } from './site.js';

export const REPORT_EMAIL = 'reports@atmo.social';
export const SOURCE_URL = 'https://github.com/flo-bit/atmo-blog';

const contact = [{ label: REPORT_EMAIL, href: `mailto:${REPORT_EMAIL}` }];

/** Builds a mailto link prefilled with the reported URL and optional reason. */
export function reportEmailHref(
	subjectUrl: string,
	reason?: string,
	kind: 'post' | 'publication' | 'account' = 'post'
): string {
	const subject = `Report ${kind} on ${SITE_NAME}`;
	const lines = [`Link: ${subjectUrl}`];
	if (reason?.trim()) lines.push('', 'Reason:', reason.trim());
	const query = new URLSearchParams({ subject, body: lines.join('\n') });
	return `mailto:${REPORT_EMAIL}?${query.toString().replace(/\+/g, '%20')}`;
}

// App-owned policy text, published 2026-12-02. The imprint has no postal address yet.
export const legalDocuments: Record<'terms' | 'privacy' | 'imprint', LegalDocumentData> = {
	terms: {
		title: 'Terms of service',
		status: 'published',
		updated: '2026-12-02',
		sections: [
			{
				id: 'service',
				title: `Using ${SITE_NAME}`,
				paragraphs: [
					`${SITE_NAME} is a blogging and reading app built for Atmosphere accounts. You can read public blogs and browse Discover without an account. Creating publications, writing posts, recommending, subscribing, saving reading settings, or posting to Bluesky requires signing in with an Atmosphere account.`
				]
			},
			{
				id: 'public-content',
				title: 'Your content',
				paragraphs: [
					'You retain your rights to what you publish. Only publish text and images you have the right to share. Publications, posts, uploaded images, recommendations, subscriptions, and reading-preference records are stored as public records with your account provider and may be indexed, displayed, or retained by other Atmosphere services.',
					'Changes and deletions may take time to appear in this app as the index updates. We cannot remove copies held by independent services. Published records are public, not private storage.'
				]
			},
			{
				id: 'elsewhere',
				title: 'Posts made elsewhere',
				paragraphs: [
					`Publications created on other publishing apps remain hosted on their own sites. ${SITE_NAME} links to them by default and shows their text here only when both the author's settings and the reader's choice allow it. Authors can opt out at any time in Settings.`
				]
			},
			{
				id: 'conduct',
				title: 'Community rules',
				items: [
					'Do not publish illegal content or violate copyright, privacy, or other rights.',
					'Do not harass, threaten, impersonate deceptively, or promote violence.',
					'Do not use the service for spam, scams, phishing, malware, or abuse of its infrastructure.'
				]
			},
			{
				id: 'reporting',
				title: 'Reports and restrictions',
				paragraphs: [
					'To report a post, publication, or account, use the report dialog or email us with the link and your reason. You do not need an account to report by email. Do not attach or redistribute illegal imagery.',
					'We may restrict access to this app or hide content from its display and Discover feeds to address abuse or legal obligations. This does not delete records from an account provider or other apps. Email us if you believe a restriction is mistaken.'
				],
				links: contact
			},
			{
				id: 'availability',
				title: 'Availability and changes',
				paragraphs: [
					'The service may change or be interrupted. Unpublished drafts live only in your browser and are not backed up by us; export important drafts if you want a local copy. Nothing in these terms limits rights or liability that cannot lawfully be limited. Changes to these terms will be reflected on this page.'
				]
			}
		]
	},
	privacy: {
		title: 'Privacy policy',
		status: 'published',
		updated: '2026-12-02',
		sections: [
			{
				id: 'contact',
				title: 'Who operates this app',
				paragraphs: [
					`${SITE_NAME} is operated by Florian Killius. Contact us about privacy, access, correction, or deletion requests using the email below.`
				],
				links: contact
			},
			{
				id: 'authentication',
				title: 'Signing in',
				paragraphs: [
					'We use Atmosphere OAuth so your account provider handles sign-in directly; we never receive your password. We store your account identifier and session tokens in Cloudflare KV to keep you signed in and perform the actions you request. You choose whether to allow optional Bluesky posting.'
				]
			},
			{
				id: 'public-records',
				title: 'Public account data and indexing',
				paragraphs: [
					'We index public publications, posts, subscriptions, recommendations, and app settings in a Cloudflare D1 database so blogs and Discover load quickly. We also cache rendered article formatting and generate link preview cards (stored in Cloudflare R2 for up to 90 days).',
					'To delete a publication or post, use the delete button in the app or remove the record directly from your account provider. Updates and deletions appear as the index catches up; other Atmosphere services may retain their own copies.'
				]
			},
			{
				id: 'device-storage',
				title: 'Cookies and browser storage',
				paragraphs: [
					'We use strictly necessary cookies to keep you signed in and to remember if you opted in to reading posts from other sites here. Unpublished drafts and draft images are stored only in your browser (IndexedDB) and are never sent to our servers until you publish. The sign-in dialog also stores recent handles in browser storage so you can sign back in quickly.'
				]
			},
			{
				id: 'external-services',
				title: 'Hosting and external services',
				paragraphs: [
					'Cloudflare hosts the app, its index database, session storage, and cached preview images. Delivering and securing the service can involve processing request metadata such as IP addresses.',
					'Uploaded images, including those in posts made elsewhere, load through Bluesky’s public image CDN (cdn.bsky.app); our server also reads their size from it. Images that a post made elsewhere links from another website load from that website. Profile information and post comments load from Bluesky’s public API. Account suggestions as you type a handle come from typeahead.cove.town. Embedded external links (such as YouTube videos, GIFs, or Atmosphere events) connect to their respective providers, which may receive your IP address.',
					'A post can contain a mini-app. Its card shows the mini-app’s name and picture, which our server reads from its author’s account provider; the picture loads from Bluesky’s image CDN. The mini-app itself loads only after you press Play: from load.webtil.es, the public loading service for mini-apps, and from its author’s account provider, found through plc.directory; these then receive your IP address. It runs in an isolated frame and stops when you stop it, scroll it away, or leave the page; whatever it stored in your browser is deleted then. In Firefox and Safari, a mini-app can also contact servers its author chose; you are told before the first one runs there.'
				]
			},
			{
				id: 'reports',
				title: 'Email reports',
				paragraphs: [
					'If you email us a report, your email address, message, and any links you include are used to handle the request. Do not include information unnecessary for the report. Contact us at the same address about handling or deleting correspondence.'
				],
				links: contact
			}
		]
	},
	imprint: {
		title: 'Imprint',
		status: 'published',
		updated: '2026-12-02',
		sections: [
			{ id: 'operator', title: 'Operator', address: ['Florian Killius'], links: contact },
			{
				id: 'contact',
				title: 'Contact and reports',
				paragraphs: [
					`For questions about ${SITE_NAME}, privacy requests, or content reports, email us with the relevant link.`
				],
				links: contact
			},
			{
				id: 'source',
				title: 'Source code',
				links: [{ label: `${SITE_NAME} on GitHub`, href: SOURCE_URL }]
			}
		]
	}
};

export type LegalPage = keyof typeof legalDocuments;

export const dataLabel: DataLabelData = {
	withoutAccount:
		'You can browse Discover, read public blogs, and subscribe to RSS feeds without signing in. No account or tracking cookies are set when you just read.',
	entries: [
		{
			action: 'Create or edit a publication',
			saves: 'Its name, description, optional icon, colors, and Discover visibility.',
			visibility: 'public',
			icon: BookOpen,
			collection: PUBLICATION_COLLECTION
		},
		{
			action: 'Publish or edit a post',
			saves:
				'Its title, summary, Markdown text, optional cover image, uploaded images, and publish date.',
			visibility: 'public',
			icon: SquarePen,
			collection: DOCUMENT_COLLECTION
		},
		{
			action: 'Recommend a post',
			saves: 'A link from your account to the post you recommended.',
			visibility: 'public',
			icon: Heart,
			collection: RECOMMEND
		},
		{
			action: 'Subscribe to a publication',
			saves: 'A link from your account to the publication you subscribed to.',
			visibility: 'public',
			icon: Users,
			collection: SUBSCRIPTION
		},
		{
			action: 'Choose where your posts made elsewhere are shown',
			saves: 'Your preference (readers choose, never, or always) for posts written on other apps.',
			visibility: 'public',
			icon: Settings,
			collection: SETTINGS
		},
		{
			action: 'Announce, share, or comment on Bluesky',
			saves: 'A public Bluesky post or reply from your account.',
			visibility: 'public',
			icon: MessageCircle,
			collection: 'app.bsky.feed.post',
			optional: true
		},
		{
			action: 'Sign in',
			saves: 'Your account identifier and session tokens so you stay signed in across requests.',
			note: 'Cleared when you sign out. Temporary sign-in state expires after 10 minutes.',
			visibility: 'app',
			icon: LogIn
		},
		{
			action: 'Index public posts and generate link preview cards',
			saves: 'A searchable index copy of public blog records and generated PNG preview cards.',
			note: 'Preview cards expire automatically after 90 days.',
			visibility: 'app',
			icon: Server
		},
		{
			action: 'Write unpublished drafts',
			saves: 'Draft text and un-uploaded images in your browser’s IndexedDB storage.',
			note: 'Never synced or sent to our servers until you click Publish.',
			visibility: 'device',
			icon: MonitorSmartphone
		},
		{
			action: 'Turn on “Read posts from other sites here”',
			saves: 'A browser cookie remembering your reading preference on this device.',
			visibility: 'device',
			icon: Compass,
			optional: true
		}
	],
	removal: { label: 'How to remove or delete your data', href: '/privacy#public-records' }
};

export const legalFooterLinks: LegalFooterLinks = {
	terms: '/terms',
	privacy: '/privacy',
	data: '/data',
	imprint: '/imprint',
	report: { label: REPORT_EMAIL, href: `mailto:${REPORT_EMAIL}` },
	source: { label: 'Source', href: SOURCE_URL }
};

// These are drafts, not a determination of legal compliance or legal advice.
export const legalReviewNeeded = [
	'Confirm operator details and add a full postal address to the imprint.',
	'Review applicable legal bases, recipients/processors, international transfers and safeguards.',
	'Confirm retention and deletion periods for sessions, indexed records, caches, R2 cards, logs and email.',
	'Review third-party embeds, browser storage, consent requirements, audience and statutory rights.',
	`Confirm reporting and appeal procedures for ${SITE_URL}; review the documents before setting status to published and adding a revision date.`
] as const;
