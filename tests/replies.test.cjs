"use strict";
// 2026-12-28：帖子里点「回复」「引用」「编辑」以后的事：编辑器停在哪、页面还能不能动、发出去的是新回复还是改旧的那条、按钮认的是不是这一层
const test = require("node:test"), assert = require("node:assert/strict");
const { webkit, devices } = require("playwright"), { launch, open } = require("./harness.cjs"), P = require("./fixtures/pages.cjs");
const { sitePage, serveSiteScript, thread } = require("./fixtures/site-scripts.cjs");
const S = "https://www.nodeseek.com";
const seed = { "nspp:settings:www.nodeseek.com": { "attendance": { enabled: false }, "modern-theme": { font: "system" } } };
const desk = { viewport: { width: 1280, height: 900 }, seed };
const phone = { viewport: { width: 390, height: 844 }, device: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }, seed };
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");
const long = "这一层写得长一点，长到一行放不下要折行：先说价格，再说线路，最后说说售后，一共要写满两行才行。".repeat(2);
const floorsOf = (mine, words) => (list) => (make) => list.map((n) => make(n, words, mine.includes(n) ? 1 : 20 + n));
// 第 1～10 楼一页，第 11～15 楼在下一页；mine：哪几层是自己写的
const pages = (mobile, mine = [], words = long) => {
	const floors = floorsOf(mine, words);
	const two = (html) => html.replace('"postPageCount":1', '"postPageCount":2').replaceAll("/page-2", "/post-1000-2");
	return [two(thread({ mobile, floors: floors([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) })), two(thread({ mobile, floors: floors([11, 12, 13, 14, 15]) })).replace('"postPage":1', '"postPage":2')].map((html) => sitePage(html));
};
// 这一层自己的按钮（楼中楼里的不算）
const button = (page, id, title) => page.locator(`li[id='${id}'] > .nsmax-floor-actions .menu-item[title='${title}'], li[id='${id}'] > .comment-menu .menu-item[title='${title}']`).first();
const center = (page, id) => page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: "center", behavior: "instant" }), id);
const editor = (page) => page.evaluate(() => {
	const md = document.querySelector(".md-editor"), r = md.getBoundingClientRect(), root = getComputedStyle(document.documentElement);
	return {
		host: md.closest("ul.comments li.content-item")?.id || null, seen: r.top >= document.querySelector("#nsk-head").getBoundingClientRect().bottom && r.bottom <= innerHeight + 1, rect: [r.top, r.bottom].map(Math.round), text: md.querySelector("textarea").value,
		mode: md.getAttribute("data-nsmax-editor-mode"), title: md.querySelector(".nsmax-editor-heading")?.textContent, send: md.querySelector("button.submit").textContent.trim(),
		locked: [root.overflowY, getComputedStyle(document.body).overflowY].filter((v) => v === "hidden" || v === "clip"), floors: document.querySelectorAll("ul.comments li.content-item").length
	};
});

for (const engine of engines) {
	let browser;
	test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });
	const visit = async (url, options, run) => {
		const { context, page, errors } = await open(browser, S + url, options);
		try {
			await run(page, context);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	};
	const worlds = [["页面世界", {}]];
	if (engine === "chromium") worlds.push(["隔离世界", { manager: { type: "tampermonkey-dom" } }]);

	// 编辑框滚到眼前的这一会儿不接下一页，用的标记以前是给早就没有的悬浮回复框锁住整页用的：手机上点完「编辑」整页再也滑不动
	test(`${engine} 手机上编辑自己的楼层：编辑框整个看得见，页面照样能滑；滑开以后下一页接着自动接上来`, async () => {
		const [html, next] = pages(true, [2], long.repeat(3));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...phone, ...extra, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await center(page, "2");
			await page.waitForTimeout(200);
			await button(page, "2", "编辑").tap();
			await page.waitForTimeout(1200);
			const s = await editor(page);
			assert.deepEqual([s.text, s.mode, s.title, s.send], ["第 2 楼原来写的", "edit-comment", "编辑回复", "编辑评论"], world);
			assert.ok(s.seen, world + "整个编辑框都在屏幕里：" + JSON.stringify(s));
			assert.deepEqual(s.locked, [], world + "页面没有锁住");
			assert.equal(s.floors, 10, world + "没有因为滚动接上下一页");
			assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#nspp-tools") || document.body).visibility), "visible", world + "悬浮的工具按钮还在");
			// 人用手指往上滑开
			await page.evaluate(() => { document.body.dispatchEvent(new Event("touchstart", { bubbles: true })); scrollBy({ top: -1500, behavior: "instant" }); });
			await page.waitForTimeout(300);
			assert.ok(!(await editor(page)).seen, world + "滑开以后不会又被拉回来");
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 5e3 });
		});
	});

	// 离底部近的时候下一页已经在往上接了：接完的那几层把编辑框又顶出屏幕，以前就停在那里
	test(`${engine} 下一页正在接的时候点「编辑」：接完以后编辑框还是整个看得见`, async () => {
		const [html, next] = pages(true, [9]);
		await visit("/post-1000-1", { ...phone, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(600);
			// 滚到第 9 楼，新的楼层刚接上一层就点
			await page.evaluate(() => new Promise((done) => {
				const list = document.querySelector("ul.comments"), press = () => { const li = document.getElementById("9"); [...li.querySelectorAll(".menu-item")].find((el) => el.title === "编辑").click(); done(); };
				if (list.children.length > 10) return press();
				new MutationObserver((records, observer) => { if (list.children.length > 10) { observer.disconnect(); press(); } }).observe(list, { childList: true });
				document.getElementById("9").scrollIntoView({ block: "center", behavior: "instant" });
			}));
			await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 5e3 });
			await page.waitForTimeout(700);
			const s = await editor(page);
			assert.ok(s.seen && s.mode === "edit-comment", JSON.stringify(s));
		});
	});

	// 编辑框里还装着自己那条评论的时候去回复别人：站点只往后面添「@某某」，发出去仍旧是「保存编辑」，自己原来那条就被盖掉了
	test(`${engine} 正在编辑自己的楼层时去回复别人：换回「回复」，编辑前写到一半的字还在；改过还没保存的先问一句`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([6], long)([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) }));
		const init = `if (window.top === window) window.mscConfirm = (options) => { window.__asked = options; };`;
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			const input = page.locator(".md-editor textarea"), send = page.locator(".md-editor button.submit"), acts = () => page.evaluate(() => window.__acts.splice(0));
			const press = async (id, title) => { await center(page, id); await button(page, id, title).click(); await page.waitForTimeout(700); };
			await input.fill("写到一半 ");
			await press("6", "编辑");
			assert.deepEqual([(await editor(page)).text, (await editor(page)).mode], ["第 6 楼原来写的", "edit-comment"], world);
			await acts();
			// 没改过：直接换回来
			await press("2", "回复");
			let s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode, s.title], ["2", "写到一半 @user2 #2 ", "reply", "发表回复"], world);
			await send.click();
			assert.deepEqual(await acts(), [["回复", 9002], ["提交 new-comment", null, "写到一半 @user2 #2 "]], world + "发出去的是新回复");
			// 改过没保存：先问；选「取消」什么都不动，选「放弃修改」才去回复
			await input.fill("");
			await press("6", "编辑");
			await input.fill("改了一半");
			await acts();
			await press("3", "引用");
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode, await acts()], [null, "改了一半", "edit-comment", []], world + "先别动");
			assert.match(await page.evaluate(() => window.__asked.title), /还没保存/, world);
			await page.evaluate(() => window.__asked.onCancel?.());
			await page.waitForTimeout(200);
			assert.equal((await editor(page)).text, "改了一半", world);
			await press("3", "引用");
			await page.evaluate(() => window.__asked.onOk());
			await page.waitForTimeout(700);
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode, await acts()], ["3", "@user3 #3 ", "reply", [["引用", 9003]]], world);
			// 主帖的「回复」也一样；前面留下的「@user3 #3」不带到给楼主的回复里
			await press("6", "编辑");
			await page.locator(".nsmax-op-reply").click();
			await page.waitForTimeout(900);
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode], [null, "", "reply"], world);
			await press("3", "回复");
			assert.equal((await editor(page)).text, "@user3 #3 ", world);
			await page.locator(".nsmax-op-reply").click();
			await page.waitForTimeout(900);
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode], [null, "", "reply"], world + "没在编辑时也一样");
		});
	});

	// 一路滑到页面底部要一秒多，路上的楼层排好以后变高，滑到的是出发时算的旧位置：手机上楼层长的帖子停在半路，回复框还在屏幕下面
	test(`${engine} 手机上楼层长的帖子，点主帖的「回复」「引用」「举报」「直达底部」：回复框整个看得见，不停在半路`, async () => {
		const words = long.repeat(3), one = sitePage(thread({ mobile: true, onePage: true, floors: floorsOf([], words)([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) })), [first, last] = pages(true, [], words);
		for (const [name, selector] of [["回复", ".nsmax-op-reply"], ["引用", ".nsmax-op-quote"], ["直达底部", ".nsmax-jump-reply"]]) await visit("/post-1000-1", { ...phone, html: one, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			await page.evaluate((selector) => document.querySelector(selector).click(), selector);
			await page.waitForTimeout(1300);
			const s = await editor(page);
			assert.ok(s.seen, name + "：" + JSON.stringify(s));
		});
		// 「举报」用的是这一页的回复框：滑过去的路上不接下一页，不然又被顶出去
		await visit("/post-1000-1", { ...phone, html: first, pages: { "/post-1000-2": last }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			await page.evaluate(() => document.querySelector(".nsmax-op-report").click());
			await page.waitForTimeout(1300);
			const s = await editor(page);
			assert.ok(s.seen && s.floors === 10 && s.text === "@admin ", "举报：" + JSON.stringify(s));
		});
	});

	// 从前面的页点主帖「回复」，打开最后一页直接停在回复框；图片还在下的时候人已经滑走了，整页下完也不拽回去
	test(`${engine} 打开最后一页停在回复框：楼层排好、图片下完以后还看得全；人先滑开了就不拽回去`, async () => {
		const last = pages(true, [], long.repeat(3))[1].replace("</article>", '<p><img src="/slow.png"></p></article>');
		for (const away of [false, true]) await visit("/post-1000-2#nsmax-reply", { ...phone, html: last, beforeNavigate: async (page) => {
			await serveSiteScript(page);
			await page.route("**/slow.png", async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>' }); });
		} }, async (page) => {
			await ready(page);
			await page.waitForFunction(() => scrollY > 1000);
			if (away) await page.evaluate(() => { document.body.dispatchEvent(new Event("touchstart", { bubbles: true })); scrollTo({ top: 300, behavior: "instant" }); });
			await page.waitForFunction(() => document.readyState === "complete");
			await page.waitForTimeout(900);
			const s = await editor(page), y = await page.evaluate(() => scrollY);
			if (away) assert.ok(Math.abs(y - 300) < 60, "被拽走了：" + y);
			else assert.ok(s.seen, JSON.stringify(s));
		});
	});

	// 停没停住以前按「连着 5 帧几乎没动」算：屏幕刷新率越高 5 帧越短，平滑滚动刚起步就被当成停住、从头再滚
	test(`${engine} 屏幕刷新率再高，点「回复」也只滚一两次就到位，不会反复从头滚`, async () => {
		const [html] = pages(false);
		// 每 2 毫秒回调一次，和 500Hz 的屏幕一样；浏览器真正滚动还是按它自己的节奏
		const init = `(() => {
			if (window.top !== window) return;
			const raf = requestAnimationFrame.bind(window), stop = cancelAnimationFrame.bind(window), channel = new MessageChannel(), waiting = new Map();
			let id = 1e9, last = 0;
			channel.port1.onmessage = () => { if (performance.now() - last >= 2) { last = performance.now(); const now = [...waiting]; waiting.clear(); for (const [, run] of now) run(last); } if (waiting.size) channel.port2.postMessage(0); };
			window.requestAnimationFrame = (run) => { if (!window.__fast) return raf(run); if (!waiting.size) channel.port2.postMessage(0); waiting.set(++id, run); return id; };
			window.cancelAnimationFrame = (key) => key > 1e9 ? waiting.delete(key) : stop(key);
			window.__raf = raf;
		})();`;
		await visit("/post-1000-1", { ...desk, viewport: { width: 1280, height: 700 }, init, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			await page.evaluate(() => { const li = document.getElementById("5"); scrollBy({ top: li.getBoundingClientRect().bottom - innerHeight + 4, behavior: "instant" }); });
			await page.waitForTimeout(300);
			await button(page, "5", "回复").hover();
			const spent = await page.evaluate(async () => {
				const md = document.querySelector(".md-editor"), calls = [], base = Element.prototype.scrollIntoView, by = window.scrollBy, count = () => calls.push(Math.round(performance.now() - from));
				Element.prototype.scrollIntoView = function (...args) { if (this === md) count(); return base.apply(this, args); };
				window.scrollBy = function (...args) { count(); return by.apply(this, args); };
				const from = performance.now(), li = document.getElementById("5");
				window.__fast = true;
				[...li.querySelectorAll(".menu-item[title='回复']")].find((el) => el.closest(".content-item") === li).click();
				let at = 0;
				while (performance.now() - from < 4000) {
					await new Promise(window.__raf);
					const r = md.getBoundingClientRect();
					if (md.closest("li") && r.bottom <= innerHeight + 1) { at = Math.round(performance.now() - from); break; }
				}
				window.__fast = false;
				Element.prototype.scrollIntoView = base;
				window.scrollBy = by;
				return { at, calls, y: scrollY };
			});
			assert.ok(spent.at > 0 && spent.at < 1200, "回复框多久整个露出来：" + JSON.stringify(spent));
			// 站点自己滚一次，脚本滚一次；停下来以后回复框长高了一截，再补一次
			assert.ok(spent.calls.length <= 3, "滚了几次：" + JSON.stringify(spent));
		});
	});

	// 站点改了菜单里的名字，脚本就读不到每一层的菜单配的是谁：先把楼中楼收好、站点再按先后配，还是会配到隔壁
	test(`${engine} 站点改版、认不出楼层的菜单：点了不会算到别的楼层头上，刷新以后每一层都对；有一层出错不连累别的`, async () => {
		const rename = (source) => source.replaceAll("setIndex", "useRow").replaceAll("this.floorIndex", "this.floorNo").replace("floorIndex: row.floorIndex", "floorNo: row.floorIndex").replace("floorIndex: null", "floorNo: null");
		const broken = (source) => source.replace("setIndex(n) {", 'setIndex(n) { if (this.commentArrayIndex !== null && rows()[n].floorIndex === 3) throw new Error("这一层出错");');
		const like = (page) => page.evaluate(() => {
			window.__acts.length = 0;
			const out = {};
			for (const li of document.querySelectorAll("#nsk-body-left .content-item")) {
				[...li.querySelectorAll(".menu-item[title='点赞']")].find((el) => el.closest(".content-item") === li).click();
				out[li.id] = window.__acts.splice(0).map(([, id]) => String(id - 9000)).join();
			}
			return { out, toast: document.querySelector(".nsmax-toast")?.textContent || "" };
		});
		const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, String(id)])), slot = (text) => text.replaceAll("comment-menu-mount", "floor-menu-slot");
		for (const [world, extra] of worlds) for (const [name, change, html = sitePage(thread())] of [["改了名", rename], ["占位的元素也改了名", (source) => slot(rename(source)), slot(sitePage(thread()))], ["有一层出错", broken]]) {
			await visit("/post-1000-1", { ...desk, ...extra, html, beforeNavigate: (page) => serveSiteScript(page, () => page.waitForTimeout(700), change) }, async (page) => {
				await ready(page);
				await page.waitForSelector(".nsmax-nested-replies > li[id='6']");
				await page.waitForTimeout(300);
				const first = await like(page), wrong = Object.entries(first.out).filter(([id, liked]) => liked && liked !== id);
				assert.deepEqual(wrong, [], `${world}${name} 点了这一层、算到别的楼层头上：${JSON.stringify(first)}`);
				if (change === broken) assert.deepEqual(first.out, { ...all, 3: "" }, world + name);
				assert.match(first.toast, /刷新/, world + name + "没点成的说一声");
				if (change === broken) return;
				await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForSelector(".nsmax-nested-replies > li[id='6']");
				await page.waitForTimeout(300);
				assert.deepEqual((await like(page)).out, all, world + name + "刷新以后");
			});
		}
		// 脚本到得晚：站点早就配好了，楼中楼是后来才收的，不能当成配错
		await visit("/post-1000-1", { ...desk, injectAfterPaint: true, html: sitePage(thread()), beforeNavigate: (page) => serveSiteScript(page, undefined, rename) }, async (page) => {
			await ready(page);
			await page.waitForSelector(".nsmax-nested-replies > li[id='6']");
			await page.waitForTimeout(300);
			assert.deepEqual(await like(page), { out: all, toast: "" }, "脚本晚到");
		});
		// 接上来的楼层配不上菜单，退回「打开该评论原页」的链接：链接照样能点
		const [one, two] = pages(false), fails = (source) => source.replace("Vue.prototype.$mount = function (el) {", 'Vue.prototype.$mount = function (el) { if (document.querySelector(".comment-menu")?.__vue__ && rows()[this.commentArrayIndex].floorIndex > 10) throw new Error("配不上");');
		const { context, page } = await open(browser, S + "/post-1000-1", { ...desk, html: one, pages: { "/post-1000-2": two }, beforeNavigate: (page) => serveSiteScript(page, undefined, fails) });
		try {
			await ready(page);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForSelector("li[id='15'] a.menu-item");
			await page.waitForTimeout(300);
			assert.deepEqual(await page.evaluate(() => [document.querySelectorAll("li[id='15'] a.menu-item").length, document.querySelectorAll("[data-nsmax-menu-lost]").length, __config__.postData.comments.length]), [5, 0, 11]);
		} finally { await context.close(); }
	});

	// 接上来的楼层编辑完，站点把地址改成 #15 再刷新，刷新的却是第 1 页，没有第 15 楼
	test(`${engine} 地址里的 #楼号 不在这一页：直接去它那一页；在这一页、超出最后一页、按返回回来的都不动`, async () => {
		const [html, next] = pages(false), hot = sitePage(thread({ floors: (make) => [make(15, "热评"), make(1, long), make(2, long)] }).replace('"postPageCount":1', '"postPageCount":2'));
		const where = (page) => page.evaluate(() => location.pathname + location.hash);
		await visit("/post-1000-1", { ...desk, html, pages: { "/post-1000-2": next, "/": P.listPage({ count: 6 }) }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.evaluate(() => { location.hash = 15; location.reload(); });
			await page.waitForURL("**/post-1000-2#15", { timeout: 6e3 });
			await ready(page);
			await page.waitForTimeout(500);
			const top = await page.evaluate(() => document.getElementById("15").getBoundingClientRect().top);
			assert.ok(top >= 0 && top < 700, "停在第 15 楼：" + top);
			for (const at of ["/post-1000-1#25", "/post-1000-2#12", "/post-1000-1#3"]) {
				await page.goto(S + "/", { waitUntil: "domcontentloaded" });
				await page.goto(S + at, { waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForTimeout(500);
				assert.equal(await where(page), at);
			}
			// 在第 1 页点过接上来那一层的 #楼号、去了别处再返回：停在原来的地方
			await page.goto(S + "/post-1000-1", { waitUntil: "domcontentloaded" });
			await ready(page);
			await page.evaluate(() => { location.hash = 15; });
			await page.goto(S + "/", { waitUntil: "domcontentloaded" });
			await page.goBack({ waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForTimeout(500);
			assert.equal(await where(page), "/post-1000-1#15", "按返回回来的");
		});
		await visit("/post-1000-1#15", { ...desk, html: hot, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			assert.equal(await where(page), "/post-1000-1#15", "第 15 楼是热评，这一页就有");
		});
	});
}
