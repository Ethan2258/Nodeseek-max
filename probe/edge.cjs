"use strict";
// 标题栏的回复数右边离标题栏内容右边差多少，差在哪一层框。node probe/edge.cjs <产物> [--chromium]
const path = require("node:path"), fs = require("node:fs");
const root = process.env.PROBE_ROOT || path.join(__dirname, "..");
const { launch, open } = require(path.join(root, "tests/harness.cjs"));
const { webkit } = require(path.join(root, "node_modules/playwright")), P = require(path.join(root, "tests/fixtures/pages.cjs"));
const seed = { "nspp:settings:www.nodeseek.com": { "attendance": { enabled: false }, "modern-theme": { font: "system" } } };
const FIX = "html[data-nsmax-theme] #nsk-body-left .nsk-post > .post-title > .nsmax-post-stats, html[data-nsmax-theme] #nsk-body-left .nsk-post > .post-title > .nsmax-post-stats > span { justify-content: flex-end !important; } html[data-nsmax-theme] #nsk-body-left .nsk-post > .post-title > .nsmax-post-stats > span > span { text-align: right !important; }";
(async () => {
	const chromium = process.argv.includes("--chromium"), browser = chromium ? await launch() : await webkit.launch();
	console.log(chromium ? "Chrome" : "WebKit", browser.version());
	for (const css of ["", FIX]) {
		const { context, page } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: P.postPage(), viewport: { width: 1280, height: 900 }, seed, css, scriptSource: fs.readFileSync(process.argv[2], "utf8") });
		await page.waitForSelector(".nsmax-post-stats .nsmax-post-stat-item"); await page.waitForTimeout(1500);
		for (const text of ["3", "43", "143", "1043", "7", "11"]) {
			const line = await page.evaluate((text) => {
				const title = document.querySelector(".nsk-post > .post-title"), stats = title.querySelector(".nsmax-post-stats"), item = stats.lastElementChild, span = item.querySelector("span");
				span.textContent = text;
				const words = document.createRange(); words.selectNodeContents(span);
				const r = (el) => el.getBoundingClientRect(), end = r(title).right - parseFloat(getComputedStyle(title).paddingRight), f = (v) => Number(v.toFixed(3));
				return JSON.stringify({ text, "差": f(end - r(words).right), "标题栏内边": f(end), stats: [f(r(stats).left), f(r(stats).right)], item: [f(r(item).left), f(r(item).right)], span: [f(r(span).left), f(r(span).right)], "字": [f(r(words).left), f(r(words).right)], "字体": getComputedStyle(span).fontFamily.slice(0, 60) });
			}, text);
			console.log(css ? "改后" : "改前", line);
		}
		await context.close();
	}
	await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
