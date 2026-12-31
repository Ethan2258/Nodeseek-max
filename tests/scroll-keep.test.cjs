"use strict";
// 帖子页正在看的位置不跳（2026-12-13，iPhone Safari 没有滚动锚定，这些都靠脚本自己补）：
// - 自动翻页接上来的楼中楼挪进视口上方的楼层时，正在看的那一层不动；
// - 手机上从别的页面返回帖子时，回到离开时那一层楼（以前按 scrollY 恢复，上面的图片、楼层晚排好，落点差几百像素）。
//   这条在测试页上旧版也能过（真站上的差距靠 NS-MAX/jump-flash-2026-12-13 的真站复刻测出来），留着防止按楼层对齐以后落错地方
const test = require("node:test");
const assert = require("node:assert/strict");
const { webkit, devices } = require("playwright");
const { launch, open } = require("./harness.cjs");
const { postPage, listPage } = require("./fixtures/pages.cjs");

const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");
const layouts = { chromium: { viewport: { width: 1280, height: 900 } }, webkit: { viewport: { width: 390, height: 664 }, device: (({ defaultBrowserType, ...device }) => device)(devices["iPhone 13"]) } };
// iPhone Safari 没有滚动锚定；测试用的 Chromium、WebKit 都有，内容在上面变高时浏览器自己会补。把锚定关掉，看的就是脚本自己补得对不对
const NO_ANCHOR = "html, body, * { overflow-anchor: none !important; }";
const IMAGE = "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='300'><rect width='600' height='300' fill='#58a'/></svg>";

// 一页帖子：拿测试页第 3 层（作者 curious）当模板，换成 from…to 这些楼层；replies：楼号 → 回复第几层（正文里 @作者 加 #楼号 链接，脚本会收进那一层的楼中楼）
function postWith(pageNo, from, to, { replies = {}, images = [] } = {}) {
	const base = postPage({ mobile: true });
	const template = base.match(/<li class="content-item" id="3">[\s\S]*?<\/li>/)[0];
	const floors = [];
	for (let floor = from; floor <= to; floor++) {
		const target = replies[floor];
		const text = target ? `<a href="/space/13">@curious</a> <a href="/post-1000-1#${target}">#${target}</a> 回复第 ${target} 层：${"这台机器晚高峰挺稳的。".repeat(3)}` : `第 ${floor} 层：${"线路怎么样？晚高峰丢包吗？".repeat(4)}`;
		// 没写宽高的图（真站帖子里很常见）：到了才撑开
		const image = images.includes(floor) ? `<img src="https://img.example.net/${floor}.png" alt="图">` : "";
		floors.push(template.replaceAll('id="3"', `id="${floor}"`).replaceAll('href="#3"', `href="#${floor}"`).replace(">#3<", `>#${floor}<`).replace("线路怎么样？晚高峰丢包吗？", text + image));
	}
	let html = base.replace(/<ul class="comments">[\s\S]*?<\/ul>/, `<ul class="comments">${floors.join("")}</ul>`).replaceAll("/page-2", "/post-1000-2");
	if (pageNo === 2) html = html.replaceAll('class="pager-pos pager-cur">1', 'class="pager-pos pager-cur">2').replaceAll('class="pager-next"', 'class="pager-end"');
	return html;
}
const topOf = (page, id) => page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), id);
// 把第 id 层滚到离视口顶 y 像素（不带平滑滚动）
const bring = (page, id, y) => page.evaluate(([id, y]) => {
	const root = document.documentElement, old = root.style.scrollBehavior;
	root.style.scrollBehavior = "auto";
	window.scrollTo(0, scrollY + document.getElementById(id).getBoundingClientRect().top - y);
	root.style.scrollBehavior = old;
}, [id, y]);
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));

for (const engine of engines) {
	let browser;
	test.before(async () => { if (!browser) browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });

	test(`${engine} 帖子页接下一页：楼中楼挪进上面的楼层，正在看的那一层不动，接上来的时间当场换成中文`, async () => {
		const first = postWith(1, 1, 30);
		const second = postWith(2, 31, 36, { replies: { 31: 1, 32: 1, 33: 2, 34: 2 } });
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: first, pages: { "/post-1000-2": second }, css: NO_ANCHOR, ...layouts[engine] });
		try {
			await ready(page);
			await page.waitForSelector("button.nspp-action");
			await bring(page, "8", 150);
			await page.waitForTimeout(300);
			const before = await topOf(page, "8");
			// 按「加载下一页」（不经过指针事件：模拟自动翻页，不算用户动过）
			await page.evaluate(() => [...document.querySelectorAll("button.nspp-action")].find((button) => button.textContent.includes("加载下一页")).click());
			await page.waitForSelector('li[id="1"] .nsmax-nested-replies > li[id="31"]');
			await page.waitForSelector('li[id="2"] .nsmax-nested-replies > li[id="34"]');
			await page.waitForTimeout(800);
			const after = await topOf(page, "8");
			assert.ok(Math.abs(after - before) <= 2, `第 8 层离视口顶 ${before} → ${after}px`);
			assert.doesNotMatch(await page.locator('li[id="31"] time').first().innerText(), /ago/i, "接上来的楼层时间已经是中文");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});
}

for (const engine of engines) test(`${engine} 帖子页看着列表下面的回复框时接下一页：新楼层把它往下推，不跟着它滚`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch();
	try {
		const first = postWith(1, 1, 30);
		const second = postWith(2, 31, 42);
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: first, pages: { "/post-1000-2": second }, css: NO_ANCHOR, ...layouts[engine] });
		try {
			await ready(page);
			await page.waitForSelector("button.nspp-action");
			// 列表下面整宽的回复框放到视口三成高处（脚本取阅读点的地方）：以前会把它当成正在看的东西，接完跟着它滚，新楼层全到了视口上方，
			// 「加载下一页」还在原处，接着又接下一页。滚过去这一下就会触发自动接下一页，所以同一时刻量好第 30 层的位置
			const before = await page.evaluate(() => {
				const editor = document.querySelector("#nsk-body-left .md-editor");
				const rect = editor.getBoundingClientRect();
				document.documentElement.style.scrollBehavior = "auto";
				window.scrollTo(0, scrollY + rect.top + Math.min(40, rect.height / 2) - innerHeight * 0.3);
				return Math.round(document.getElementById("30").getBoundingClientRect().top);
			});
			await page.waitForTimeout(300);
			await page.evaluate(() => [...document.querySelectorAll("button.nspp-action")].find((button) => button.textContent.includes("加载下一页"))?.click());
			await page.waitForSelector('li[id="42"]');
			await page.waitForTimeout(1000);
			const after = await topOf(page, "30");
			// 跟着回复框滚的话差出一整页新楼层的高度（上千像素）；WebKit 上面已经排好的楼层自己还会微调几十像素，不算
			assert.ok(Math.abs(after - before) < 150, `第 30 层（原来列表里最后一层）没被带着滚走：${before} → ${after}px`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});

// Safari 一步跳到 #楼号 以后一直记着这一层：页面一重排就把人拽回去，返回时位置恢复好了又被它拽过去（2026-12-29）
for (const engine of engines) test(`${engine} 打开带 #楼号 的帖子：滑开以后不会被拽回去（图片没下完、刷新过也一样）；从别的页返回停在离开时的地方`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch({ channel: "chromium" });
	try {
		for (const hang of [true, false]) {
			const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1#20", {
				html: postWith(1, 1, 30, { images: [2] }), pages: { "/page-2": listPage() }, viewport: { width: 1280, height: 900 },
				beforeNavigate: (page) => page.context().route("https://img.example.net/**", (route) => hang ? undefined : route.fulfill({ status: 200, contentType: "image/svg+xml", body: IMAGE }))
			});
			try {
				const y = () => page.evaluate(() => Math.round(scrollY));
				const away = async (name) => {
					await ready(page);
					await page.waitForTimeout(700);
					const top = await topOf(page, "20");
					assert.ok(Math.abs(top - 72) <= 12, `${name}停在第 20 层，差 ${top - 72}px`);
					const from = await y();
					await page.mouse.move(600, 450);
					await page.mouse.wheel(0, -900);
					await page.waitForTimeout(1200);
					const to = await y();
					assert.ok(Math.abs(from - 900 - to) <= 60, `${name}往上滑 900：${from} → ${to}`);
					return to;
				};
				const leftBeforeReload = await away("打开");
				await page.reload({ waitUntil: "domcontentloaded" });
				// Chrome 先恢复原来看的地方，手动回到 #20 以后再测滚轮。DOMContentLoaded 后立刻跳会和恢复动作撞在一起。
				// 图片一直没下完时等不到 load，确认浏览器自己恢复的位置同样没有丢。Safari 刷新时总跳到 #楼号。
				if (engine === "chromium") {
					await ready(page);
					await page.waitForTimeout(450);
					const restored = await y();
					assert.ok(Math.abs(restored - leftBeforeReload) <= 4, `刷新恢复位置：${leftBeforeReload} → ${restored}`);
					await bring(page, "20", 72);
				}
				await away("刷新");
				for (let i = 1; i < 4; i++) {
					const left = await y();
					await page.goto("https://www.nodeseek.com/page-2", { waitUntil: "domcontentloaded" });
					await page.goBack({ waitUntil: "domcontentloaded" });
					await ready(page);
					await page.waitForTimeout(800);
					assert.ok(Math.abs(await y() - left) <= 4, `图片${hang ? "没" : ""}下完，第 ${i} 次：离开时 ${left}，返回后 ${await y()}`);
					assert.match(await page.evaluate(() => getComputedStyle(document.getElementById("20")).boxShadow), /2px 0px 0px 0px inset/, "第 20 层左边那道线还在");
					await page.mouse.wheel(0, i % 2 ? 300 : -200);
					await page.waitForTimeout(500);
				}
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});

// 电脑经典布局左边那一栏作者从楼层顶上一直拉到底，上面的图变高时它不动：Chrome 拿它当定位点，就看不出正文挪了、不会补（2026-12-30，不装脚本没有这个问题）
test("chromium 电脑上看帖子，上面的图晚到：正在看的那一段不动", async () => {
	if (!engines.includes("chromium")) return;
	const browser = await launch();
	try {
		const picture = (name) => `<p><img src="https://img.example.net/${name}.png" alt="图"></p>`;
		const long = (name) => `<p>开头</p>${picture(name)}${Array.from({ length: 20 }, (_, i) => `<p data-part="${name}-${i}">第 ${i} 段：测速、线路、价格都写在这里，看看上面的图到了以后它动不动。</p>`).join("")}`;
		// 主帖、第 4 层：开头一张图，后面二十段；第 7 层：一句话加一张图
		const fill = (html, mark, body, keep = false) => {
			const from = html.indexOf('<article class="post-content">', html.indexOf(mark)) + 30, to = html.indexOf("</article>", from);
			return html.slice(0, keep ? to : from) + body + html.slice(to);
		};
		const html = fill(fill(fill(postWith(1, 1, 20), 'class="nsk-post"', long("main")), '<li class="content-item" id="4">', long("four")), '<li class="content-item" id="7">', picture("seven"), true);
		const gates = {}, arrive = {};
		for (const name of ["main", "four", "seven"]) gates[name] = new Promise((resolve) => { arrive[name] = resolve; });
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", {
			html, viewport: { width: 1280, height: 900 },
			beforeNavigate: (page) => page.context().route("https://img.example.net/**", async (route) => {
				await gates[/([a-z]+)\.png/.exec(route.request().url())[1]];
				await route.fulfill({ status: 200, contentType: "image/svg+xml", body: IMAGE }).catch(() => {});
			})
		});
		try {
			await ready(page);
			await page.waitForTimeout(500);
			for (const [name, selector, y] of [["main", '[data-part="main-8"]', 90], ["four", '[data-part="four-8"]', 90], ["seven", 'li[id="8"]', 100]]) {
				const top = () => page.evaluate((selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top), selector);
				await page.evaluate(([selector, y]) => window.scrollBy({ top: document.querySelector(selector).getBoundingClientRect().top - y, behavior: "instant" }), [selector, y]);
				await page.waitForTimeout(400);
				const before = await top(), height = await page.evaluate(() => document.documentElement.scrollHeight);
				arrive[name]();
				await page.waitForFunction((name) => { const image = document.querySelector(`img[src*="/${name}.png"]`); return image.complete && image.naturalWidth; }, name);
				await page.waitForTimeout(300);
				assert.ok(await page.evaluate(() => document.documentElement.scrollHeight) - height > 150, `${name}：图到了，页面变高了`);
				assert.ok(Math.abs(await top() - before) <= 2, `${name}：正在看的那一段 ${before} → ${await top()}px`);
			}
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});

// 从 #楼号 打开时，中间跳过去的楼层没画过，先按估计的高度占着；返回、刷新时全部排好，上面的高度变了。这时要按离开时看的那一层恢复，不能按滚动距离
test("chromium 从 #楼号 打开帖子，离开再返回、刷新：都停在离开时的地方", async () => {
	if (!engines.includes("chromium")) return;
	// 要用完整版 Chrome：精简版返回时自己会跳到 #楼号
	const browser = await launch({ channel: "chromium" });
	try {
		// 停在 #20 不动（返回后没滚动又刷新，以前 16 次里有 5 次差 69px，所以试几遍）；屏幕顶上只露出第 21 层底部 12px；露出第 22 层（有图，比作者栏高）底部 12px；第 24 层正文中间
		for (const spot of [null, null, null, null, [21, 12], [22, 12], [24, 130]]) {
			const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1#20", {
				html: postWith(1, 1, 34, { images: [2, 9, 11, 22, 24] }), pages: { "/page-2": listPage() }, viewport: { width: 1280, height: 900 },
				beforeNavigate: (page) => page.context().route("https://img.example.net/**", (route) => route.fulfill({ status: 200, contentType: "image/svg+xml", headers: { "cache-control": "no-store" }, body: IMAGE }))
			});
			try {
				await ready(page);
				await page.waitForTimeout(900);
				if (spot) {
					await page.mouse.move(600, 450);
					await page.mouse.wheel(0, 40);
					await page.waitForTimeout(300);
					await page.evaluate(([id, left]) => window.scrollBy({ top: document.getElementById(id).getBoundingClientRect().bottom - left, behavior: "instant" }), spot);
					await page.waitForTimeout(500);
				}
				const id = String(spot ? spot[0] + 1 : 20), name = spot ? `第 ${spot[0]} 层露出 ${spot[1]}px` : "停在 #20";
				assert.ok(await page.evaluate(() => !document.querySelector('li[id="11"] article').checkVisibility({ contentVisibilityAuto: true })), "跳过去的第 11 层还没画过");
				const before = await topOf(page, id), left = await page.evaluate(() => scrollY);
				await page.goto("https://www.nodeseek.com/page-2", { waitUntil: "domcontentloaded" });
				await page.goBack({ waitUntil: "load" });
				await page.waitForTimeout(500);
				assert.ok(Math.abs(await page.evaluate(() => scrollY) - left) > 150, `${name}：返回后上面的高度变了，滚动距离也得跟着变`);
				assert.ok(Math.abs(await topOf(page, id) - before) <= 2, `${name}，返回：第 ${id} 层 ${before} → ${await topOf(page, id)}px`);
				await page.reload({ waitUntil: "load" });
				await page.waitForTimeout(500);
				assert.ok(Math.abs(await topOf(page, id) - before) <= 2, `${name}，刷新：第 ${id} 层 ${before} → ${await topOf(page, id)}px`);
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});

test("webkit 手机从别的页面返回帖子：回到离开时那一层楼，上面的图片晚到也不跳", async () => {
	if (!engines.includes("webkit")) return;
	const browser = await webkit.launch();
	try {
		const post = postWith(1, 1, 12, { images: [2, 3, 4] });
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", {
			html: post, pages: { "/page-2": listPage({ mobile: true }) }, css: NO_ANCHOR, ...layouts.webkit,
			beforeNavigate: (page) => page.route("https://img.example.net/**", async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 600));
				await route.fulfill({ status: 200, headers: { "cache-control": "no-store" }, contentType: "image/svg+xml", body: IMAGE }).catch(() => {});
			})
		});
		try {
			await ready(page);
			await page.waitForFunction(() => [...document.querySelectorAll("article img")].every((img) => img.complete));
			await bring(page, "9", 160);
			await page.waitForTimeout(800);
			const before = await topOf(page, "9");
			await page.evaluate(() => { location.href = "/page-2"; });
			await page.waitForURL(/page-2/);
			await page.waitForLoadState("load");
			await page.waitForTimeout(500);
			await page.goBack({ waitUntil: "load" });
			await page.waitForTimeout(1500);
			const after = await topOf(page, "9");
			assert.ok(Math.abs(after - before) <= 3, `第 9 层离视口顶 ${before} → ${after}px`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});

// 点 iPhone 的状态栏回到顶上、页内查找、读屏滚页面都不给网页发输入事件：以前返回后的 1 秒里，这样滚走会一帧一帧被拽回来
test("webkit 手机返回帖子以后马上点状态栏回到顶上：不拽回来", async () => {
	if (!engines.includes("webkit")) return;
	const browser = await webkit.launch();
	try {
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postWith(1, 1, 12), pages: { "/page-2": listPage({ mobile: true }) }, css: NO_ANCHOR, ...layouts.webkit });
		try {
			await ready(page);
			await bring(page, "9", 160);
			await page.waitForTimeout(800);
			const before = await topOf(page, "9");
			await page.evaluate(() => { location.href = "/page-2"; });
			await page.waitForURL(/page-2/);
			await page.waitForLoadState("load");
			await page.waitForTimeout(500);
			// 回到帖子、钉住那一层 0.45 秒以后，分 6 帧滚到顶上（没有触摸、滚轮、按键）
			await page.addInitScript(() => {
				let since = 0;
				const watch = () => {
					if (performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting") && document.readyState === "complete") since ||= performance.now();
					if (!since || performance.now() - since < 450) return requestAnimationFrame(watch);
					window.__landed = document.getElementById("9") ? Math.round(document.getElementById("9").getBoundingClientRect().top) : null;
					const from = scrollY;
					let step = 0;
					const go = () => { scrollTo({ top: from * (1 - ++step / 6), behavior: "instant" }); if (step < 6) requestAnimationFrame(go); else window.__tapped = performance.now() - since; };
					go();
				};
				requestAnimationFrame(watch);
			});
			await page.goBack({ waitUntil: "load" });
			await page.waitForFunction(() => window.__tapped);
			await page.waitForTimeout(900);
			const s = await page.evaluate(() => ({ y: Math.round(scrollY), landed: window.__landed, tapped: Math.round(window.__tapped) }));
			assert.ok(Math.abs(s.landed - before) <= 3, `先回到离开时的位置：${before} → ${s.landed}`);
			assert.ok(s.tapped < 900, "还在钉住的那 1 秒里：" + JSON.stringify(s));
			assert.equal(s.y, 0, "停在顶上：" + JSON.stringify(s));
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});

// 手机上长帖子的楼层也在空闲时提前排好（2026-12-14）：以前手机上第 9 层以后一直是 content-visibility:auto，往下划时每露出一层
// 就在那一帧里现算样式、排版、重画。现在和电脑一样空闲时一批批打上 data-nsmax-cv-done，但只排屏幕下面的楼层：
// 点楼号、从通知跳到后面某一层时，跳过的那些楼层排出来高度和预留的不一样，iPhone Safari 没有滚动锚定，正在看的那一层会被顶走
const phone = { viewport: { width: 390, height: 664 }, device: (({ defaultBrowserType, ...device }) => device)(devices["iPhone 13"]) };
const floorsOf = (page) => page.evaluate(() => [...document.querySelectorAll("#nsk-body-left ul.comments > li.content-item")].map((li) => {
	const rect = li.getBoundingClientRect();
	return { id: li.id, done: li.hasAttribute("data-nsmax-cv-done"), cv: getComputedStyle(li).contentVisibility, top: rect.top, bottom: rect.bottom };
}));
for (const engine of engines) test(`${engine} 手机长帖子：屏幕下面的楼层和页脚空闲时提前排好，往下划不用现排`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch();
	try {
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postWith(1, 1, 40), css: NO_ANCHOR, ...phone });
		try {
			await ready(page);
			await page.waitForFunction(() => !document.querySelector("#nsk-body-left ul.comments > li.content-item:nth-child(n+9):not([data-nsmax-cv-done]), body > footer:not([data-nsmax-cv-done])"), null, { timeout: 20e3 });
			const floors = await floorsOf(page);
			assert.ok(floors.slice(8).every((floor) => floor.cv === "visible"), JSON.stringify(floors.slice(8, 12)));
			assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("body > footer")).contentVisibility), "visible");
			assert.equal(await page.evaluate(() => scrollY), 0, "排的时候页面没动");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});
// 2026-12-22：以前一批超过 10ms 就减半，稍慢的机器上每批都减到 1 行，手机首页 95 行要排 90 多帧，打开以后主线程接着忙 2 秒多
for (const engine of engines) test(`${engine} 空闲时提前排：手机列表一批至少 12 行、帖子至少 4 层，慢机器上也不会减到一行一行排`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch();
	try {
		// 同一批在一个任务里打上标记，变动记录会合在一次回调里
		const init = `window.__batches=[];document.addEventListener("DOMContentLoaded",()=>new MutationObserver(list=>window.__batches.push(list.filter(m=>m.target.matches("li")).length)).observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-nsmax-cv-done"]}));`;
		for (const [url, html, rows, least] of [["https://www.nodeseek.com/", listPage({ mobile: true, count: 95 }), "ul.post-list > li.post-list-item", 12], ["https://www.nodeseek.com/post-1000-1", postWith(1, 1, 40), "ul.comments > li.content-item", 4]]) {
			const { context, page, errors } = await open(browser, url, { html, init, ...phone });
			try {
				if (engine === "chromium") await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
				await page.waitForFunction((rows) => !document.querySelector(`#nsk-body-left ${rows}:not([data-nsmax-cv-done]), body > footer:not([data-nsmax-cv-done])`), rows, { timeout: 30e3 });
				const batches = await page.evaluate(() => window.__batches);
				// 最后一批可能不满（只剩几行，或者只剩页脚）
				assert.ok(batches.slice(0, -1).every((count) => count >= least && count <= 24), `${url} 每批排了 ${batches}`);
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});
for (const engine of engines) test(`${engine} 手机跳到后面某一层：只提前排屏幕下面的楼层，上面跳过的不排，正在看的那一层不动`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch();
	try {
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postWith(1, 1, 40), css: NO_ANCHOR, ...phone });
		try {
			await ready(page);
			// 打开就跳到第 30 层（提前排是整理完 0.8 秒后才开始的）
			await bring(page, "30", 120);
			await page.waitForTimeout(400);
			const before = await topOf(page, "30");
			await page.waitForFunction(() => [...document.querySelectorAll("#nsk-body-left ul.comments > li.content-item")].filter((li) => li.getBoundingClientRect().top >= innerHeight).every((li) => li.hasAttribute("data-nsmax-cv-done")), null, { timeout: 20e3 });
			await page.waitForTimeout(300);
			const floors = await floorsOf(page);
			const above = floors.filter((floor) => Number(floor.id) >= 9 && floor.bottom <= 0);
			assert.ok(above.length >= 10, `屏幕上面有跳过的楼层：${above.length}`);
			assert.deepEqual(above.filter((floor) => floor.done).map((floor) => floor.id), [], "屏幕上面的楼层不提前排");
			const after = await topOf(page, "30");
			assert.ok(Math.abs(after - before) <= 2, `第 30 层离视口顶 ${before} → ${after}px`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});
