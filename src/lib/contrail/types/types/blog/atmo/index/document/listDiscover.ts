import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';
import * as BlogAtmoIndexDocumentListRecords from "./listRecords.js";

const _mainSchema = /*#__PURE__*/ v.query(
	"blog.atmo.index.document.listDiscover",
	{
		"params": /*#__PURE__*/ v.object(
			{
				/**
				 * @maxLength 512
				 */
				"cursor": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
					/*#__PURE__*/ v.string(),
					[/*#__PURE__*/ v.stringLength(0, 512)]
				)),
				/**
				 * Embed the referenced publication record
				 */
				"hydratePublication": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
				/**
				 * @minimum 1
				 * @maximum 50
				 * @default 25
				 */
				"limit": /*#__PURE__*/ v.optional(
					/*#__PURE__*/ v.constrain(
						/*#__PURE__*/ v.integer(),
						[/*#__PURE__*/ v.integerRange(1, 50)]
					),
					25
				),
				/**
				 * Include the authors' handles and indexed profiles
				 */
				"profiles": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
			}
		),
		"output": {
			"type": "lex",
			"schema": /*#__PURE__*/ v.object(
				{
					"cursor": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
					get "profiles"() {
						return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.array(BlogAtmoIndexDocumentListRecords.profileEntrySchema))
					},
					get "records"() {
						return /*#__PURE__*/ v.array(BlogAtmoIndexDocumentListRecords.recordSchema)
					},
				}
			),
		}
	}
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface $params extends v.InferInput<mainSchema['params']> {}

export interface $output extends v.InferXRPCBodyInput<mainSchema['output']> {}
declare module '@atcute/lexicons/ambient' {
	interface XRPCQueries {
		"blog.atmo.index.document.listDiscover": mainSchema;
	}
}
