import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';
import * as AppBskyActorProfile from "../../../../app/bsky/actor/profile.js";
import * as ComAtprotoLabelDefs from "../../../../com/atproto/label/defs.js";
import * as SiteStandardDocument from "../../../../site/standard/document.js";
import * as SiteStandardGraphRecommend from "../../../../site/standard/graph/recommend.js";
import * as SiteStandardPublication from "../../../../site/standard/publication.js";

const _hydrateRecommendsRecordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.listRecords#hydrateRecommendsRecord")),
		"cid": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.cidString()),
		"collection": /*#__PURE__*/ v.nsidString(),
		"did": /*#__PURE__*/ v.didString(),
		"rkey": /*#__PURE__*/ v.string(),
		/**
		 * Author declarations on this record version, not trusted labeler claims
		 * @maxLength 10
		 */
		get "selfLabels"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.array(ComAtprotoLabelDefs.selfLabelSchema),
				[/*#__PURE__*/ v.arrayLength(0, 10)]
			))
		},
		"time_us": /*#__PURE__*/ v.integer(),
		"uri": /*#__PURE__*/ v.resourceUriString(),
		get "value"() {
			return SiteStandardGraphRecommend.mainSchema
		},
	}
);
const _mainSchema = /*#__PURE__*/ v.query(
	"blog.atmo.index.document.listRecords",
	{
		"params": /*#__PURE__*/ v.object(
			{
				/**
				 * Filter by DID or handle
				 */
				"actor": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.actorIdentifierString()),
				"cursor": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
				/**
				 * Embed the referenced publication record
				 */
				"hydratePublication": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
				/**
				 * Number of recommends records to embed
				 * @minimum 1
				 * @maximum 50
				 */
				"hydrateRecommends": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
					/*#__PURE__*/ v.integer(),
					[/*#__PURE__*/ v.integerRange(1, 50)]
				)),
				/**
				 * @minimum 1
				 * @maximum 200
				 * @default 50
				 */
				"limit": /*#__PURE__*/ v.optional(
					/*#__PURE__*/ v.constrain(
						/*#__PURE__*/ v.integer(),
						[/*#__PURE__*/ v.integerRange(1, 200)]
					),
					50
				),
				/**
				 * Sort direction
				 */
				"order": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string<"asc" | "desc" | (string & {})>()),
				/**
				 * Include indexed profile and identity information
				 */
				"profiles": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
				/**
				 * Minimum total recommends count
				 */
				"recommendsCountMin": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.integer()),
				/**
				 * Filter by site
				 */
				"site": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
				/**
				 * Field to sort by (default: time_us)
				 */
				"sort": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string<"recommendsCount" | "site" | (string & {})>()),
			}
		),
		"output": {
			"type": "lex",
			"schema": /*#__PURE__*/ v.object(
				{
					"cursor": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
					get "profiles"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(profileEntrySchema))
					},
					get "records"() {
						return /*#__PURE__*/ v.array(recordSchema)
					},
				}
			),
		}
	}
);
const _profileEntrySchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.listRecords#profileEntry")),
		"cid": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.cidString()),
		"collection": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.nsidString()),
		"did": /*#__PURE__*/ v.didString(),
		"handle": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
		"rkey": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
		/**
		 * Author declarations on this record version, not trusted labeler claims
		 * @maxLength 10
		 */
		get "selfLabels"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.array(ComAtprotoLabelDefs.selfLabelSchema),
				[/*#__PURE__*/ v.arrayLength(0, 10)]
			))
		},
		"uri": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.resourceUriString()),
		get "value"() {
			return /*#__PURE__*/ v.optional(AppBskyActorProfile.mainSchema)
		},
	}
);
const _recordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.listRecords#record")),
		"cid": /*#__PURE__*/ v.cidString(),
		"collection": /*#__PURE__*/ v.nsidString(),
		"did": /*#__PURE__*/ v.didString(),
		get "publication"() {
			return /*#__PURE__*/ v.optional(refPublicationRecordSchema)
		},
		get "recommends"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(hydrateRecommendsRecordSchema))
		},
		/**
		 * Total recommends count
		 */
		"recommendsCount": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.integer()),
		"rkey": /*#__PURE__*/ v.string(),
		/**
		 * Author declarations on this record version, not trusted labeler claims
		 * @maxLength 10
		 */
		get "selfLabels"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.array(ComAtprotoLabelDefs.selfLabelSchema),
				[/*#__PURE__*/ v.arrayLength(0, 10)]
			))
		},
		"time_us": /*#__PURE__*/ v.integer(),
		"uri": /*#__PURE__*/ v.resourceUriString(),
		get "value"() {
			return SiteStandardDocument.mainSchema
		},
	}
);
const _refPublicationRecordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.listRecords#refPublicationRecord")),
		"cid": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.cidString()),
		"collection": /*#__PURE__*/ v.nsidString(),
		"did": /*#__PURE__*/ v.didString(),
		"rkey": /*#__PURE__*/ v.string(),
		/**
		 * Author declarations on this record version, not trusted labeler claims
		 * @maxLength 10
		 */
		get "selfLabels"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.array(ComAtprotoLabelDefs.selfLabelSchema),
				[/*#__PURE__*/ v.arrayLength(0, 10)]
			))
		},
		"time_us": /*#__PURE__*/ v.integer(),
		"uri": /*#__PURE__*/ v.resourceUriString(),
		get "value"() {
			return SiteStandardPublication.mainSchema
		},
	}
);
type hydrateRecommendsRecord$schematype = typeof _hydrateRecommendsRecordSchema;
type main$schematype = typeof _mainSchema;
type profileEntry$schematype = typeof _profileEntrySchema;
type record$schematype = typeof _recordSchema;
type refPublicationRecord$schematype = typeof _refPublicationRecordSchema;

export interface hydrateRecommendsRecordSchema extends hydrateRecommendsRecord$schematype {}

export interface mainSchema extends main$schematype {}

export interface profileEntrySchema extends profileEntry$schematype {}

export interface recordSchema extends record$schematype {}

export interface refPublicationRecordSchema extends refPublicationRecord$schematype {}
export const hydrateRecommendsRecordSchema = _hydrateRecommendsRecordSchema as hydrateRecommendsRecordSchema;
export const mainSchema = _mainSchema as mainSchema;
export const profileEntrySchema = _profileEntrySchema as profileEntrySchema;
export const recordSchema = _recordSchema as recordSchema;
export const refPublicationRecordSchema = _refPublicationRecordSchema as refPublicationRecordSchema;

export interface HydrateRecommendsRecord extends v.InferInput<typeof hydrateRecommendsRecordSchema> {}

export interface ProfileEntry extends v.InferInput<typeof profileEntrySchema> {}

export interface Record extends v.InferInput<typeof recordSchema> {}

export interface RefPublicationRecord extends v.InferInput<typeof refPublicationRecordSchema> {}

export interface $params extends v.InferInput<mainSchema['params']> {}

export interface $output extends v.InferXRPCBodyInput<mainSchema['output']> {}
declare module '@atcute/lexicons/ambient' {
	interface XRPCQueries {
		"blog.atmo.index.document.listRecords": mainSchema;
	}
}
