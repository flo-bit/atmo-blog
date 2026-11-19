import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';
import * as AppBskyActorProfile from "../../../../app/bsky/actor/profile.js";
import * as ComAtprotoLabelDefs from "../../../../com/atproto/label/defs.js";
import * as SiteStandardDocument from "../../../../site/standard/document.js";
import * as SiteStandardGraphSubscription from "../../../../site/standard/graph/subscription.js";
import * as SiteStandardPublication from "../../../../site/standard/publication.js";

const _hydrateDocumentsRecordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.publication.getRecord#hydrateDocumentsRecord")),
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
			return SiteStandardDocument.mainSchema
		},
	}
);
const _hydrateSubscriptionsRecordSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.publication.getRecord#hydrateSubscriptionsRecord")),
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
			return SiteStandardGraphSubscription.mainSchema
		},
	}
);
const _mainSchema = /*#__PURE__*/ v.query(
	"blog.atmo.index.publication.getRecord",
	{
		"params": /*#__PURE__*/ v.object(
			{
				/**
				 * Number of documents records to embed
				 * @minimum 1
				 * @maximum 50
				 */
				"hydrateDocuments": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
					/*#__PURE__*/ v.integer(),
					[/*#__PURE__*/ v.integerRange(1, 50)]
				)),
				/**
				 * Number of subscriptions records to embed
				 * @minimum 1
				 * @maximum 50
				 */
				"hydrateSubscriptions": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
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
					get "documents"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(hydrateDocumentsRecordSchema))
					},
					/**
					 * Total documents count
					 */
					"documentsCount": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.integer()),
					get "profiles"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(profileEntrySchema))
					},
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
					get "subscriptions"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(hydrateSubscriptionsRecordSchema))
					},
					/**
					 * Total subscriptions count
					 */
					"subscriptionsCount": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.integer()),
					"time_us": /*#__PURE__*/ v.integer(),
					"uri": /*#__PURE__*/ v.resourceUriString(),
					get "value"() {
						return SiteStandardPublication.mainSchema
					},
				}
			),
		}
	}
);
const _profileEntrySchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.index.publication.getRecord#profileEntry")),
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
type hydrateDocumentsRecord$schematype = typeof _hydrateDocumentsRecordSchema;
type hydrateSubscriptionsRecord$schematype = typeof _hydrateSubscriptionsRecordSchema;
type main$schematype = typeof _mainSchema;
type profileEntry$schematype = typeof _profileEntrySchema;

export interface hydrateDocumentsRecordSchema extends hydrateDocumentsRecord$schematype {}

export interface hydrateSubscriptionsRecordSchema extends hydrateSubscriptionsRecord$schematype {}

export interface mainSchema extends main$schematype {}

export interface profileEntrySchema extends profileEntry$schematype {}
export const hydrateDocumentsRecordSchema = _hydrateDocumentsRecordSchema as hydrateDocumentsRecordSchema;
export const hydrateSubscriptionsRecordSchema = _hydrateSubscriptionsRecordSchema as hydrateSubscriptionsRecordSchema;
export const mainSchema = _mainSchema as mainSchema;
export const profileEntrySchema = _profileEntrySchema as profileEntrySchema;

export interface HydrateDocumentsRecord extends v.InferInput<typeof hydrateDocumentsRecordSchema> {}

export interface HydrateSubscriptionsRecord extends v.InferInput<typeof hydrateSubscriptionsRecordSchema> {}

export interface ProfileEntry extends v.InferInput<typeof profileEntrySchema> {}

export interface $params extends v.InferInput<mainSchema['params']> {}

export interface $output extends v.InferXRPCBodyInput<mainSchema['output']> {}
declare module '@atcute/lexicons/ambient' {
	interface XRPCQueries {
		"blog.atmo.index.publication.getRecord": mainSchema;
	}
}
