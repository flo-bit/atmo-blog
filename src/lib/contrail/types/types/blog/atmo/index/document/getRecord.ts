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
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.getRecord#hydrateRecommendsRecord")),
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
	"blog.atmo.index.document.getRecord",
	{
		"params": /*#__PURE__*/ v.object(
			{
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
				 * Include indexed profile and identity information
				 */
				"profiles": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
				/**
				 * AT URI of the record
				 */
				"uri": /*#__PURE__*/ v.resourceUriString(),
			}
		),
		"output": {
			"type": "lex",
			"schema": /*#__PURE__*/ v.object(
				{
					"cid": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.cidString()),
					"collection": /*#__PURE__*/ v.nsidString(),
					"did": /*#__PURE__*/ v.didString(),
					get "profiles"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(profileEntrySchema))
					},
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
			),
		}
	}
);
const _profileEntrySchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.getRecord#profileEntry")),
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
const _refPublicationRecordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.document.getRecord#refPublicationRecord")),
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
type refPublicationRecord$schematype = typeof _refPublicationRecordSchema;

export interface hydrateRecommendsRecordSchema extends hydrateRecommendsRecord$schematype {}

export interface mainSchema extends main$schematype {}

export interface profileEntrySchema extends profileEntry$schematype {}

export interface refPublicationRecordSchema extends refPublicationRecord$schematype {}
export const hydrateRecommendsRecordSchema = _hydrateRecommendsRecordSchema as hydrateRecommendsRecordSchema;
export const mainSchema = _mainSchema as mainSchema;
export const profileEntrySchema = _profileEntrySchema as profileEntrySchema;
export const refPublicationRecordSchema = _refPublicationRecordSchema as refPublicationRecordSchema;

export interface HydrateRecommendsRecord extends v.InferInput<typeof hydrateRecommendsRecordSchema> {}

export interface ProfileEntry extends v.InferInput<typeof profileEntrySchema> {}

export interface RefPublicationRecord extends v.InferInput<typeof refPublicationRecordSchema> {}

export interface $params extends v.InferInput<mainSchema['params']> {}

export interface $output extends v.InferXRPCBodyInput<mainSchema['output']> {}
declare module '@atcute/lexicons/ambient' {
	interface XRPCQueries {
		"blog.atmo.index.document.getRecord": mainSchema;
	}
}
