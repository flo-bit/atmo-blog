import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';

const _mainSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("blog.atmo.content.markdown")),
		/**
		 * The uploaded images the text refers to.
		 * @maxLength 200
		 */
		"images": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.array(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.blob(),
				[
					/*#__PURE__*/ v.blobSize(2000000),
					/*#__PURE__*/ v.blobAccept([
						"image/png",
						"image/jpeg",
						"image/webp",
						"image/avif"
					])
				]
			)),
			[/*#__PURE__*/ v.arrayLength(0, 200)]
		)),
		/**
		 * CommonMark with strikethrough, tables, footnotes ([^1]), task lists (- [ ]), TeX math ($x$ in a line, $$ on lines of their own), highlights (==text==) and callouts (a quote whose first line is [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION]). A single newline inside a paragraph does not break the line. A link alone in its own paragraph may be shown as an embed. An image whose destination is cid:<CID> refers to the blob with that CID in images. An image's title is its caption.
		 * @maxLength 1000000
		 */
		"text": /*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string(),
			[/*#__PURE__*/ v.stringLength(0, 1000000)]
		),
	}
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface Main extends v.InferInput<typeof mainSchema> {}
