import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

// The static preview image for pages without their own: the app's mark, wordmark, font and
// the home page's drawing. No app server or live data needed.
const kitRequire = createRequire(import.meta.resolve('@atmo-dev/kit'));
const font = await readFile(
	kitRequire.resolve('@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')
);
const asset = (name) => readFile(new URL(`../src/lib/assets/${name}`, import.meta.url), 'utf8');
const favicon = await asset('favicon.svg');
const growth = await asset('growth.svg');

const browser = await chromium.launch({
	executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
});
try {
	const page = await browser.newPage({
		viewport: { width: 1200, height: 630 },
		deviceScaleFactor: 1
	});
	await page.setContent(`<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<title>atmo.blog</title>
<style>
	@font-face {
		font-family: Figtree;
		src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
		font-weight: 300 900;
	}
	* { box-sizing: border-box; }
	body { margin: 0; overflow: hidden; background: #111113; color: #fafafa; font-family: Figtree, sans-serif; }
	.logo { position: absolute; left: 76px; top: 100px; display: flex; align-items: center; gap: 14px; }
	.logo > svg { width: 48px; height: 48px; }
	.wordmark { font-size: 42px; font-weight: 600; letter-spacing: -1.05px; line-height: 1; }
	.wordmark span { color: #a1a1aa; }
	h1 { position: absolute; left: 76px; top: 255px; margin: 0; font-size: 70px; line-height: 1.06; font-weight: 600; letter-spacing: -1.75px; }
	/* As on the home page: the black-and-white drawing on a disc of the accent (teal-400, the
	   dark-mode one). A thin light outline keeps its black shapes off the dark background. */
	.art { position: absolute; left: 680px; top: 85px; width: 460px; height: 460px; border-radius: 50%; background: #00d5be; }
	.art svg { position: absolute; left: -2%; top: -4%; width: 104%; height: auto; filter: drop-shadow(2px 0 #fafafa) drop-shadow(-2px 0 #fafafa) drop-shadow(0 2px #fafafa) drop-shadow(0 -2px #fafafa); }
</style>
<div class="logo">
	${favicon}
	<div class="wordmark">atmo<span>.blog</span></div>
</div>
<h1>A blog that<br />belongs to you.</h1>
<div class="art">${growth}</div>
</html>`);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: new URL('../static/og.png', import.meta.url).pathname });
	console.log('Generated static/og.png (1200 × 630).');
} finally {
	await browser.close();
}
