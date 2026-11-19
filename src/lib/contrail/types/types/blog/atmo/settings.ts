import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';

const _mainSchema = /*#__PURE__*/ v.record(
	/*#__PURE__*/ v.literal("self"),
	/*#__PURE__*/ v.object(
		{
			"$type": /*#__PURE__*/ v.literal("blog.atmo.settings"),
			/**
			 * Which of the account's posts in publications made elsewhere may be shown on atmo.blog itself, instead of linking to their own site. readers (the default): for signed-in readers who chose to read posts here. here: never; only posts written on atmo.blog are shown on it. all: for everyone.
			 */
			"inline": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string<"all" | "here" | "readers" | (string & {})>()),
		}
	)
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface Main extends v.InferInput<typeof mainSchema> {}
declare module '@atcute/lexicons/ambient' {
	interface Records {
		"blog.atmo.settings": mainSchema;
	}
}
