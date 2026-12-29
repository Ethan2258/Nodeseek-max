"use strict";
// 带 #20 的帖子：滑开、刷新、离开、返回，看 Chrome 停在哪。node probe/back.cjs <产物|none|fix:产物>… [--runs=3] [--full]
const path = require("node:path"), fs = require("node:fs");
const root = process.env.PROBE_ROOT || path.join(__dirname, "..");
const { launch, open } = require(path.join(root, "tests/harness.cjs"));
const { postPage, listPage } = require(path.join(root, "tests/fixtures/pages.cjs"));
const src = fs.readFileSync(path.join(root, "tests/scroll-keep.test.cjs"), "utf8");
const postWith = new Function("postPage", src.slice(src.indexOf("function postWith"), src.indexOf("const topOf")) + "; return postWith;")(postPage);
const arg = (name, fallback) => { const hit = process.argv.find((x) => x.startsWith(`--${name}=`)); return hit ? hit.slice(name.length + 3) : fallback; };
const runs = Number(arg("runs", 3)), full = process.argv.includes("--full"), files = process.argv.slice(2).filter((x) => !x.startsWith("--"));
const OLD = 'else if (navigationType === "back_forward" && !held) window.addEventListener("DOMContentLoaded"';
const NEW = 'else if ((navigationType === "back_forward" || navigationType === "reload") && idOf(location.hash)) window.addEventListener("DOMContentLoaded"';
// 只在滚动事件里读位置：别的时候读会逼浏览器先排一遍版，恢复位置就提前了，毛病看不到
const init = `(() => { if (window.top !== window) return; const log = window.__log = [], at = () => Math.round(performance.now());
	addEventListener("scroll", () => log.push("滚到" + Math.round(scrollY) + "@" + at()), true);
	document.addEventListener("DOMContentLoaded", () => log.push("解析完@" + at()));
	addEventListener("load", () => log.push("加载完@" + at()));
	new PerformanceObserver((list) => { for (const e of list.getEntries()) log.push(e.name + "@" + Math.round(e.startTime)); }).observe({ type: "paint", buffered: true });
	for (const name of ["scrollTo", "scrollBy", "scroll"]) { const raw = window[name]; window[name] = function (...a) { log.push(name + JSON.stringify(a).slice(0, 50) + "@" + at()); return raw.apply(this, a); }; }
	const into = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { log.push("scrollIntoView#" + this.id + "@" + at()); return into.apply(this, a); };
})();`;
(async () => {
	const browser = await launch(full ? { channel: "chromium" } : {});
	console.log("浏览器", browser.version(), full ? "完整版" : "headless shell");
	for (const file of files) {
		const none = file === "none", fix = file.startsWith("fix:");
		let source = none ? "" : fs.readFileSync(fix ? file.slice(4) : file, "utf8");
		if (fix) { if (source.split(OLD).length !== 2) throw new Error("没找到要换的那一句"); source = source.replace(OLD, NEW); }
		let wrong = 0, total = 0, shown = 0;
		for (let run = 0; run < runs; run++) for (const hang of [true, false]) {
			const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1#20", {
				html: postWith(1, 1, 30, { images: [2] }), pages: { "/page-2": listPage() }, viewport: { width: 1280, height: 900 }, script: !none, scriptSource: source, init,
				beforeNavigate: (page) => page.context().route("https://img.example.net/**", (route) => hang ? undefined : route.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='300'/>" }))
			});
			const ready = () => none ? page.waitForTimeout(300) : page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
			const y = () => page.evaluate(() => Math.round(scrollY));
			const check = async (name, left) => {
				const now = await y(), bad = Math.abs(now - left) > 4;
				total++; if (bad) wrong++;
				if (bad ? shown++ < 6 : run === 0) console.log(`  ${bad ? "错" : "对"} ${hang ? "图没下完" : "图下完了"} ${name}：${left} → ${now}  ${(await page.evaluate(() => window.__log)).slice(0, 14).join("  ")}`);
			};
			await ready(); await page.waitForTimeout(700);
			await page.mouse.move(600, 450); await page.mouse.wheel(0, -900); await page.waitForTimeout(1000);
			let left = await y();
			await page.reload({ waitUntil: "domcontentloaded" }); await ready(); await page.waitForTimeout(700);
			await check("刷新", left);
			await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
			for (let i = 1; i < 4; i++) {
				left = await y();
				await page.goto("https://www.nodeseek.com/page-2", { waitUntil: "domcontentloaded" });
				await page.goBack({ waitUntil: "domcontentloaded" }); await ready(); await page.waitForTimeout(800);
				await check("返回" + i, left);
				await page.mouse.wheel(0, i % 2 ? 300 : -200); await page.waitForTimeout(500);
			}
			if (errors.length) console.log("  报错", errors.slice(0, 2));
			await context.close();
		}
		console.log(`${path.basename(file)}：${total} 次里停错 ${wrong} 次`);
	}
	await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
