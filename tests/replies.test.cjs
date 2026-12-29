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
// 第 1～10 楼一页，第 11～15 楼在下一页；mine：哪几层是自己写的；real：页码照真站的写法，一共就这两页
const pages = (mobile, mine = [], words = long, real = false) => {
	const floors = floorsOf(mine, words);
	const two = (html) => html.replace('"postPageCount":1', '"postPageCount":2').replaceAll("/page-2", "/post-1000-2");
	const pager = (page) => real ? { page, last: 2 } : {};
	return [two(thread({ mobile, ...pager(1), floors: floors([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) })), two(thread({ mobile, ...pager(2), floors: floors([11, 12, 13, 14, 15]) })).replace('"postPage":1', '"postPage":2')].map((html) => sitePage(html));
};
// 主帖也是自己发的
const mineToo = (html) => html.replace(/<div class="nsk-post">[\s\S]*?<div class="comment-container">/, (part) => part.replaceAll("/space/10", "/space/1").replaceAll('data-uid="10"', 'data-uid="1"').replaceAll(">seller<", ">tester<"));
// 站点的确认框：记下问了什么，由测试来点
const asks = `if (window.top === window) { window.__asks = []; window.mscConfirm = (options) => { window.__asks.push(options); }; }`;
const asked = (page) => page.evaluate(() => window.__asks.length);
const answer = async (page, yes) => { await page.evaluate((yes) => { const one = window.__asks.splice(0).pop(); (yes ? one.onOk : one.onCancel)?.(); }, yes); await page.waitForTimeout(400); };
// 接上来的楼层配不上菜单，退回一排「打开该评论原页」的链接
const noMenus = (source) => source.replace("Vue.prototype.$mount = function (el) {", 'Vue.prototype.$mount = function (el) { if (document.querySelector(".comment-menu")?.__vue__ && rows()[this.commentArrayIndex].floorIndex > 10) throw new Error("配不上");');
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
	test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch({ channel: "chromium" }); });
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

	// 点一层的按钮，等编辑器挪好
	const press = async (page, id, title) => { await center(page, id); await button(page, id, title).click(); await page.waitForTimeout(500); };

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
			// 页面世界里脚本没给 onCancel；隔离世界里页面桥会给，点了要传回去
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
			for (const [selector, want] of [[".nsmax-op-quote", /^> 配置说明/], [".nsmax-op-report", /^@admin $/]]) {
				await input.fill("");
				await press("3", "回复");
				await page.locator(selector).click();
				await page.waitForTimeout(900);
				assert.match((await editor(page)).text, want, world + "主帖的引用、举报也不带");
			}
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
	test(`${engine} 屏幕刷新率再高，点「回复」最多滚三次就到位，不会反复从头滚`, async () => {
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
		const [one, two] = pages(false);
		const { context, page } = await open(browser, S + "/post-1000-1", { ...desk, html: one, pages: { "/post-1000-2": two }, beforeNavigate: (page) => serveSiteScript(page, undefined, noMenus) });
		try {
			await ready(page);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForSelector("li[id='15'] a.menu-item");
			await page.waitForTimeout(300);
			assert.deepEqual(await page.evaluate(() => [document.querySelectorAll("li[id='15'] a.menu-item").length, document.querySelectorAll("[data-nsmax-menu-lost]").length, __config__.postData.comments.length]), [5, 0, 11]);
		} finally { await context.close(); }
	});

	// 站点脚本到之前，每层放着看不见的占位按钮。把占位也拿来核对，读不到楼号就当成站点改版了：之后一个星期每次打开都等站点配完再收楼中楼，页面跳一下
	test(`${engine} 站点没改版、只是脚本来得晚：不会当成改版`, async () => {
		const gap = S + "/static/js/gap.test.js", html = sitePage(thread()).replace('<script id="temp-script"', () => `<script src="${gap}"></script><script id="temp-script"`);
		for (const [world, extra] of worlds) for (const late of [0, 60]) await visit("/post-1000-1", { ...desk, ...extra, html, beforeNavigate: async (page) => {
			await page.route(gap, async (route) => { await page.waitForTimeout(late); await route.fulfill({ status: 200, contentType: "application/javascript", body: "" }).catch(() => {}); });
			await serveSiteScript(page, () => page.waitForTimeout(300));
		} }, async (page) => {
			await ready(page);
			await page.waitForFunction(() => window.__siteReady);
			await page.waitForTimeout(300);
			assert.deepEqual(await page.evaluate(() => [localStorage.getItem("nsmax:menus-wait"), document.querySelectorAll("[data-nsmax-menu-lost]").length, document.querySelectorAll(".nsmax-nested-replies > li").length]), [null, 0, 3], `${world} 配置晚 ${late}ms`);
		});
	});

	// 两页的帖子，在第 1 页编辑到一半：以前「直达底部」打开最后一页，正在改的内容跟过去变成一条新回复
	test(`${engine} 编辑到一半点「直达底部」：留在这一页、回到编辑框，发出去的还是改这一条`, async () => {
		const [html, next] = pages(false, [6]);
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("第 6 楼改好了");
			await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
			await page.waitForTimeout(200);
			await page.locator(".nsmax-jump-reply").click();
			await page.waitForTimeout(1300);
			assert.equal(new URL(page.url()).pathname, "/post-1000-1", world);
			const s = await editor(page);
			assert.deepEqual([s.text, s.mode, s.seen, await asked(page)], ["第 6 楼改好了", "edit-comment", true, 0], world + JSON.stringify(s));
			await page.evaluate(() => window.__acts.splice(0));
			await page.locator(".md-editor button.submit").click();
			assert.deepEqual(await page.evaluate(() => window.__acts.splice(0)), [["提交 edit-comment", 9006, "第 6 楼改好了"]], world);
		});
	});

	// 主帖的「编辑」是脚本补的胶囊，点它就是去点站点自己的「编辑」：以前两个都问
	test(`${engine} 楼主编辑自己的楼层时点主帖的「编辑」：没改过不问，改过只问一次`, async () => {
		const html = sitePage(mineToo(thread({ onePage: true, floors: floorsOf([6], long)([1, 2, 3, 4, 5, 6, 7, 8]) })));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			const main = async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.locator(".nsmax-op-edit").click(); await page.waitForTimeout(500); };
			const state = async () => { const s = await editor(page); return [s.text, s.mode, await asked(page)]; };
			await press(page, "6", "编辑");
			await main();
			assert.deepEqual(await state(), ["第 0 楼原来写的", "edit-discussion", 0], world + "没改过");
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("改了一半");
			await main();
			assert.deepEqual(await state(), ["改了一半", "edit-comment", 1], world + "改过，先问");
			await answer(page, true);
			assert.deepEqual(await state(), ["第 0 楼原来写的", "edit-discussion", 0], world + "答应了就换，不再问");
		});
	});

	// 正在取下一页的时候点「编辑」「举报」，回复框本来就整个看得见：取好以后也不接，人自己点「加载下一页」才接
	test(`${engine} 回复框已经整个看得见时点「编辑」「举报」：下一页不会把它顶走；点「加载下一页」照样加载`, async () => {
		const [html, next] = pages(false, [10], "短短一层");
		for (const how of ["编辑", "举报"]) {
			let give;
			const wait = new Promise((done) => { give = done; });
			await visit("/post-1000-1", { ...desk, viewport: { width: 1280, height: 1300 }, html, pages: { "/post-1000-2": next }, beforeNavigate: async (page) => {
				await serveSiteScript(page);
				await page.route("**/post-1000-2", async (route) => { await wait; await route.fallback().catch(() => {}); });
			} }, async (page) => {
				await ready(page);
				await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
				await page.waitForTimeout(400);
				assert.ok((await editor(page)).seen, how + "之前就整个看得见");
				await page.evaluate((how) => { (how === "举报" ? document.querySelector(".nsmax-op-report") : [...document.getElementById("10").querySelectorAll(".menu-item")].find((el) => el.title === "编辑")).click(); }, how);
				await page.waitForTimeout(300);
				give();
				await page.waitForTimeout(1800);
				const s = await editor(page);
				assert.ok(s.seen && s.floors === 10, how + JSON.stringify(s));
				await page.locator("button.nspp-action", { hasText: "加载下一页" }).click();
				await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 4e3 });
			});
		}
	});

	// 编辑提交成功后站点刷新整页、删掉草稿：编辑之前写到一半的回复以前跟着没了
	test(`${engine} 回复写到一半去编辑自己的楼层：保存以后写到一半的还在，只放回一次`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([6], long)([1, 2, 3, 4, 5, 6, 7, 8]) }));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks + "window.__drafts = true;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			const input = page.locator(".md-editor textarea");
			await ready(page);
			await page.waitForTimeout(300);
			await input.fill("写到一半");
			await press(page, "6", "编辑");
			await input.fill("第 6 楼改好了");
			await page.evaluate(() => { window.__old = true; });
			await page.locator(".md-editor button.submit").click();
			await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"));
			await ready(page);
			await page.waitForFunction(() => document.querySelector(".md-editor textarea").value === "写到一半", null, { timeout: 4e3 });
			assert.deepEqual([await page.evaluate(() => location.hash), (await editor(page)).mode], ["#6", "reply"], world);
			await input.fill("");
			await page.waitForTimeout(100);
			await page.reload({ waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForTimeout(1500);
			assert.equal((await editor(page)).text, "", world + "清掉以后不会又冒出来");
		});
	});

	// 站点把地址改成那一层的 #楼号 再刷新这一页。刷新时浏览器恢复的是写字时的位置，刚发的、刚改的那一层常在屏幕外面
	test(`${engine} 发出回复、保存编辑，页面刷新以后停在那一层上；人自己再刷新，停在原来看的地方`, async () => {
		for (const [name, view, mobile] of [["电脑", desk, false], ["手机", phone, true]]) {
			const html = sitePage(thread({ mobile, onePage: true, floors: floorsOf([4], long.repeat(3))([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) }));
			for (const [world, extra] of worlds) await visit("/post-1000-1", { ...view, ...extra, init: asks + "window.__drafts = true;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				const input = page.locator(".md-editor textarea");
				// 离「正好停在顶栏下面」差多少
				const off = (id) => page.evaluate((id) => { const el = document.getElementById(id); return Math.round(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0)); }, id);
				const send = async (id, title, words, posted) => {
					await press(page, id, title);
					await input.fill(words);
					await page.evaluate((posted) => { window.__old = true; window.__posted = posted; }, posted);
					await page.locator(".md-editor button.submit").click();
					await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"));
					await ready(page);
					await page.waitForTimeout(700);
					return page.evaluate(() => location.hash);
				};
				await ready(page);
				await page.waitForTimeout(300);
				for (const words of ["第 4 楼改好了", "第 4 楼又改了一遍"]) {
					assert.equal(await send("4", "编辑", words), "#4", name + world);
					assert.ok(Math.abs(await off("4")) <= 2, `${name}${world}：${words}，差 ${await off("4")}px`);
				}
				assert.equal(await send("2", "回复", "写好了", 9), "#9", name + world);
				assert.ok(Math.abs(await off("9")) <= 2, `${name}${world}：新回复，差 ${await off("9")}px`);
				assert.equal(await page.evaluate(() => history.scrollRestoration), "auto", name + world);
				// Safari 内核自己刷新时总跳到 #楼号，不装脚本也这样
				if (engine === "webkit") return;
				await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
				await page.waitForTimeout(600);
				await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForTimeout(700);
				const y = await page.evaluate(() => scrollY);
				assert.ok(Math.abs(y - 400) <= 40, `${name}${world}：自己刷新，停在 ${y}`);
			});
		}
	});

	// 图片还没下完就去了别处：再返回时照样停在离开时的地方
	test(`${engine} 发出回复、页面还没加载完就离开：返回时停在离开时的位置`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([4], long.repeat(3))([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) }).replace('<article class="post-content">', '<article class="post-content"><p><img src="https://img.test/wait.svg" width="300" height="200" alt=""></p>'));
		await visit("/post-1000-1", { ...desk, init: asks + "window.__drafts = true;", html, pages: { "/": P.listPage({ count: 6 }) }, beforeNavigate: async (page) => { await serveSiteScript(page); await page.context().route("https://img.test/**", () => {}); } }, async (page) => {
			await ready(page);
			await press(page, "2", "回复");
			await page.locator(".md-editor textarea").fill("写好了");
			await page.evaluate(() => { window.__old = true; window.__posted = 9; });
			await page.locator(".md-editor button.submit").click();
			await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"));
			await ready(page);
			await page.waitForTimeout(500);
			assert.deepEqual(await page.evaluate(() => [document.readyState, location.hash, Math.round(document.getElementById("9").getBoundingClientRect().top)]), ["interactive", "#9", 72]);
			await page.mouse.move(600, 450);
			await page.mouse.wheel(0, -900);
			await page.waitForTimeout(700);
			const y = await page.evaluate(() => scrollY);
			await page.goto(S + "/", { waitUntil: "domcontentloaded" });
			await page.goBack({ waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForTimeout(700);
			const now = await page.evaluate(() => scrollY);
			assert.ok(Math.abs(now - y) <= 40, `离开时 ${y}，返回后 ${now}`);
		});
	});

	// 点了「编辑」以前退不出来：「清空草稿」清掉以后还是编辑状态，接着写的新回复发出去照样盖掉原来那一条
	test(`${engine} 编辑时「清空草稿」换成「取消编辑」：回到那一层，回复框换回写到一半的回复；改过的先问`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([2], long.repeat(3))([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) }));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			const input = page.locator(".md-editor textarea"), clear = page.locator(".md-editor .nsmax-draft-clear");
			const state = async () => { const s = await editor(page); return [s.text, s.mode, await clear.textContent(), await clear.isVisible(), await asked(page)]; };
			const near = () => page.evaluate(() => { const r = document.getElementById("2").getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight - 40; });
			await input.fill("写到一半");
			assert.deepEqual(await state(), ["写到一半", "reply", "清空草稿", true, 0], world);
			await press(page, "2", "编辑");
			assert.deepEqual(await state(), ["第 2 楼原来写的", "edit-comment", "取消编辑", true, 0], world);
			await clear.click();
			await page.waitForTimeout(700);
			assert.deepEqual([...await state(), await near()], ["写到一半", "reply", "清空草稿", true, 0, true], world + "没改过直接退出来");
			await input.fill("");
			await press(page, "2", "编辑");
			await input.fill("");
			assert.deepEqual(await state(), ["", "edit-comment", "取消编辑", true, 0], world + "删空了也能取消");
			await input.fill("改了一半");
			await clear.click();
			await page.waitForTimeout(300);
			assert.deepEqual(await state(), ["改了一半", "edit-comment", "取消编辑", true, 1], world + "改过，先问");
			await answer(page, false);
			assert.deepEqual(await state(), ["改了一半", "edit-comment", "取消编辑", true, 0], world + "接着改");
			await clear.click();
			await page.waitForTimeout(300);
			await answer(page, true);
			await page.waitForTimeout(400);
			assert.deepEqual([...await state(), await near()], ["", "reply", "清空草稿", false, 0, true], world + "放弃修改");
			await page.evaluate(() => window.__acts.splice(0));
			await input.fill("新的回复");
			await page.locator(".md-editor button.submit").click();
			assert.deepEqual(await page.evaluate(() => window.__acts.splice(0)), [["提交 new-comment", null, "新的回复"]], world);
		});
	});

	// 站点以后要是换不了状态：先说清楚，不能问完「放弃修改吗」才说换不了，改的字也跟着没人管了
	test(`${engine} 站点的编辑器换不了状态：直接说清楚、不先问放不放弃；再点别的「编辑」照样先问`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([4, 6], long)([1, 2, 3, 4, 5, 6, 7, 8]) }));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks, html, beforeNavigate: (page) => serveSiteScript(page, undefined, (source) => source.replaceAll("setMode", "switchTo")) }, async (page) => {
			await ready(page);
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("改了一半");
			const state = async () => { const s = await editor(page); return [s.text, s.mode, await asked(page)]; };
			await press(page, "3", "回复");
			assert.deepEqual(await state(), ["改了一半", "edit-comment", 0], world);
			assert.match(await page.locator(".nsmax-toast").textContent(), /先保存/, world);
			await page.locator(".nsmax-draft-clear").click();
			assert.deepEqual(await state(), ["改了一半", "edit-comment", 0], world + "取消编辑也一样");
			await press(page, "4", "编辑");
			assert.deepEqual(await state(), ["改了一半", "edit-comment", 1], world);
		});
	});

	// 接上来的楼层配不上菜单时是一排链接，点了去那一页。以前不问，改到一半的字跟到那一页变成新回复
	test(`${engine} 编辑到一半点「打开原页」的「回复」链接：改过先问，答应了才走，改的字不带过去`, async () => {
		const [html, next] = pages(false, [6]), init = asks + "window.__drafts = true;";
		const { context, page } = await open(browser, S + "/post-1000-1", { ...desk, init, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page, undefined, noMenus) });
		try {
			await ready(page);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForSelector("li[id='15'] a.menu-item");
			await page.waitForTimeout(300);
			await page.locator(".md-editor textarea").fill("写到一半");
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("改了一半");
			await center(page, "15");
			await page.locator("li[id='15'] a.menu-item[title='回复']").click();
			await page.waitForTimeout(500);
			assert.deepEqual([new URL(page.url()).pathname, await asked(page), (await editor(page)).text], ["/post-1000-1", 1, "改了一半"]);
			await answer(page, true).catch(() => {});
			await page.waitForURL("**/post-1000-2#15", { timeout: 6e3 });
			await ready(page);
			await page.waitForTimeout(500);
			assert.equal((await editor(page)).text, "写到一半");
		} finally { await context.close(); }
	});

	// 站点的草稿要过一会儿才存好。下一页早就取好的话，那时已经走了：到了那一页，放回来的是改到一半的内容，引用也没了
	test(`${engine} 编辑到一半点主帖的「引用」去最后一页：带过去的是写到一半的回复和引用，不是改到一半的内容`, async () => {
		// 不自动翻页：接到最后一页的话就不用换页了
		const [html, next] = pages(false, [6]), manual = { "nspp:settings:www.nodeseek.com": { ...seed["nspp:settings:www.nodeseek.com"], "infinite-scroll": { comments: false } } };
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, seed: manual, init: asks + "window.__drafts = true;", html, pages: { "/post-1000-3": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(300);
			await page.locator(".md-editor textarea").fill("写到一半");
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("改了一半");
			await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
			await page.locator(".nsmax-op-quote").click();
			await page.waitForTimeout(300);
			assert.equal(await asked(page), 1, world);
			await answer(page, true).catch(() => {});
			await page.waitForURL("**/post-1000-3*", { timeout: 6e3 });
			await ready(page);
			await page.waitForTimeout(1200);
			assert.match((await editor(page)).text, /^写到一半\n\n> 配置说明/, world);
		});
	});

	// 不自动翻页：离开、返回都在同一页上看
	const still = { "nspp:settings:www.nodeseek.com": { ...seed["nspp:settings:www.nodeseek.com"], "infinite-scroll": { comments: false } } };
	const toast = (page) => page.locator(".nsmax-toast").textContent({ timeout: 2e3 }).catch(() => "");
	// 点「保存」「发送」，等站点刷新完
	const submitted = async (page, posted) => {
		await page.evaluate((posted) => { window.__old = true; window.__posted = posted; }, posted);
		await page.locator(".md-editor button.submit").click();
		await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"), null, { timeout: 8e3 });
		await ready(page);
	};

	// 保存要等站点回话。这时候换回「回复」，站点按新回复去处理回话，跳到不存在的 /NaN，写到一半的回复也没了
	test(`${engine} 点了保存、站点还没回话就点「取消编辑」「回复」、别的「编辑」：先等着；保存完写到一半的回复还在`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([4, 6], long)([1, 2, 3, 4, 5, 6, 7, 8]) }));
		for (const [i, how] of ["取消编辑", "回复", "编辑"].entries()) {
			const [world, extra] = worlds[i % worlds.length];
			await visit("/post-1000-1", { ...desk, ...extra, init: asks + "window.__drafts = true; window.__saving = 1800;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				await ready(page);
				await page.waitForTimeout(300);
				await page.locator(".md-editor textarea").fill("写到一半");
				await press(page, "6", "编辑");
				await page.locator(".md-editor textarea").fill("第 6 楼改好了");
				await page.evaluate(() => { window.__old = true; });
				await page.locator(".md-editor button.submit").click();
				if (how === "取消编辑") await page.locator(".nsmax-draft-clear").click();
				else await press(page, how === "回复" ? "3" : "4", how);
				await page.waitForTimeout(100);
				const s = await editor(page);
				assert.deepEqual([s.text, s.mode, s.host, await asked(page)], ["第 6 楼改好了", "edit-comment", null, 0], world + how);
				assert.match(await toast(page), /正在保存/, world + how);
				await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"), null, { timeout: 8e3 });
				await ready(page);
				await page.waitForTimeout(1000);
				assert.deepEqual([await page.evaluate(() => location.pathname + location.hash), (await editor(page)).text], ["/post-1000-1#6", "写到一半"], world + how);
			});
		}
	});

	// 「举报」填的「@admin 」、自己手打的「@某某」不带楼号，不是点「回复」时自动填的
	test(`${engine} 主帖和楼层的「引用」：不清掉「@admin 」和自己打的「@某某」；点「回复」自动填的「@某某 #楼号」照样换掉`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([], long)([1, 2, 3, 4]) }));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			const main = async (name) => { await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.locator(".nsmax-op-" + name).click(); await page.waitForTimeout(600); };
			await main("report");
			await main("quote");
			assert.match((await editor(page)).text, /^@admin\s+> 配置说明/, world);
			await page.locator(".md-editor textarea").fill("");
			await main("quote");
			await main("report");
			assert.match((await editor(page)).text, /^@admin \n\n> 配置说明/, world + "先引用再举报：引用还是单独一段");
			await page.locator(".md-editor textarea").fill("@张三 ");
			await main("quote");
			assert.match((await editor(page)).text, /^@张三\s+> 配置说明/, world);
			await page.locator(".md-editor textarea").fill("");
			await press(page, "3", "回复");
			assert.equal((await editor(page)).text, "@user3 #3 ", world);
			await main("quote");
			assert.match((await editor(page)).text, /^> 配置说明/, world);
			// 楼层的「引用」（夹具里填的是「@某某 #楼号」）：先「举报」再去引用那一层
			await page.locator(".md-editor textarea").fill("");
			await main("report");
			await press(page, "3", "引用");
			assert.equal((await editor(page)).text, "@admin @user3 #3 ", world + "先举报再引用楼层");
			await press(page, "2", "引用");
			assert.equal((await editor(page)).text, "@admin @user2 #2 ", world + "换一层引用");
			await press(page, "3", "回复");
			assert.equal((await editor(page)).text, "@user3 #3 ", world + "不举报了，改成回复");
		});
	});

	// 框里先写了字再点「回复」：以前换一层回复、取消回复，前面自动填的「@某某 #楼号」都留着，发出去还会提醒那个人
	test(`${engine} 写到一半点「回复」：换一层就换人，取消回复就去掉；后面接着写了字的留着`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([], long)([1, 2, 3, 4]) }));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			const input = page.locator(".md-editor textarea"), cancel = async () => { await page.locator(".nsmax-reply-cancel").click(); await page.waitForTimeout(200); };
			const is = async (text, what) => assert.equal((await editor(page)).text, text, world + what);
			await ready(page);
			await input.fill("写到一半");
			await press(page, "3", "回复");
			await is("写到一半@user3 #3 ", "点回复");
			await press(page, "2", "回复");
			await is("写到一半@user2 #2 ", "换一层");
			await cancel();
			await is("写到一半", "取消");
			await press(page, "3", "回复");
			await input.fill("写到一半@user3 #3 说得对");
			await press(page, "2", "回复");
			await is("写到一半@user3 #3 说得对@user2 #2 ", "后面写了字再换一层");
			await cancel();
			await is("写到一半@user3 #3 说得对", "后面写了字再取消");
		});
	});

	// 接上来的楼层退回链接时，「点赞」「反对」也是链接，点了一样离开这一页：以前改到一半的字跟过去变成新回复
	test(`${engine} 编辑到一半点「打开原页」的「点赞」链接：到了那一页，框里是写到一半的回复`, async () => {
		const [html, next] = pages(false, [6]);
		const { context, page } = await open(browser, S + "/post-1000-1", { ...desk, init: asks + "window.__drafts = true;", html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page, undefined, noMenus) });
		try {
			await ready(page);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForSelector("li[id='15'] a.menu-item");
			await page.waitForTimeout(300);
			await page.locator(".md-editor textarea").fill("写到一半");
			await press(page, "6", "编辑");
			await page.locator(".md-editor textarea").fill("改了一半");
			await page.waitForTimeout(100);
			await center(page, "15");
			await page.locator("li[id='15'] a.menu-item[title='点赞']").click();
			await page.waitForURL("**/post-1000-2#15", { timeout: 6e3 });
			await ready(page);
			await page.waitForTimeout(500);
			const s = await editor(page);
			assert.deepEqual([s.text, s.mode], ["写到一半", "reply"]);
		} finally { await context.close(); }
	});

	// 写到一半的回复以前隔 0.8 秒才放回来，这之间动了手就丢了
	test(`${engine} 保存编辑、页面一刷新完就接着动手：写到一半的回复不丢；发出去以后不会又冒出来`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([4, 6], long)([1, 2, 3, 4, 5, 6, 7, 8]) }));
		for (const [i, how] of ["编辑别的再取消", "回复别人再取消", "接着写再编辑别的并保存", "写完发出去"].entries()) {
			const [world, extra] = worlds[i % worlds.length];
			await visit("/post-1000-1", { ...desk, ...extra, init: asks + "window.__drafts = true;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				const input = page.locator(".md-editor textarea");
				await ready(page);
				await page.waitForTimeout(300);
				await input.fill("写到一半");
				await press(page, "6", "编辑");
				await input.fill("第 6 楼改好了");
				await submitted(page);
				let want = "写到一半";
				if (how === "编辑别的再取消") {
					await button(page, "4", "编辑").click();
					await page.waitForTimeout(1200);
					await page.locator(".nsmax-draft-clear").click();
				} else if (how === "回复别人再取消") {
					await button(page, "3", "回复").click();
					await page.waitForTimeout(1200);
					await page.locator(".nsmax-reply-cancel").click();
					want = "写到一半";
				} else if (how === "接着写再编辑别的并保存") {
					await input.fill(want = "写到一半，又写了点");
					await button(page, "4", "编辑").click();
					await page.waitForTimeout(400);
					await input.fill("第 4 楼改好了");
					await submitted(page);
				} else {
					await input.fill("写到一半，写完了");
					await submitted(page, 8);
					want = "";
				}
				await page.waitForTimeout(1500);
				assert.deepEqual([(await editor(page)).text, (await editor(page)).mode], [want, "reply"], world + how);
				await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForTimeout(1500);
				assert.equal((await editor(page)).text, want, world + how + "，再刷新一次");
			});
		}
	});

	// 真站每个页码链接都带着 aria-current="page"，以前把第一个页码「1」当成这一页，以为后面还有，去打开同一个地址：什么都没发生
	test(`${engine} 打开的就是最后一页、或者已经接到最后一页：点「直达底部」、主帖的「回复」滚到回复框，不重开页面`, async () => {
		for (const [name, view, mobile] of [["电脑", desk, false], ["手机", phone, true]]) {
			const [html, next] = pages(mobile, [], long.repeat(3), true);
			for (const path of ["/post-1000-2", "/post-1000-1"]) await visit(path, { ...view, html: path.endsWith("2") ? next : html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				await ready(page);
				await page.waitForTimeout(300);
				if (path.endsWith("1")) {
					await page.evaluate(() => document.querySelector("ul.comments").nextElementSibling.scrollIntoView({ block: "end", behavior: "instant" }));
					await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 6e3 });
					await page.waitForTimeout(500);
				}
				await page.locator(".md-editor textarea").fill("写了字");
				await page.evaluate(() => { window.__same = true; });
				for (const what of [".nsmax-jump-reply", ".nsmax-op-reply"]) {
					await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
					await page.waitForTimeout(200);
					await page.evaluate((what) => document.querySelector(what).click(), what);
					await page.waitForTimeout(1500);
					const s = await editor(page);
					assert.ok(s.seen, `${name} ${path} ${what}：${JSON.stringify(s)}`);
					assert.deepEqual([s.text, await page.evaluate(() => [location.pathname + location.hash, window.__same, Object.keys(sessionStorage).filter((key) => key.includes("carry"))])], ["写了字", [path, true, []]], `${name} ${what}`);
				}
			});
		}
	});

	// 站点一个帖子只存一份草稿，编辑时存的是改到一半的字。以前只管了几条路，从别的路离开，这些字就变成一条新回复，写到一半的回复也没了
	test(`${engine} 编辑到一半离开这一页：再打开时框里是写到一半的回复；那一层再点「编辑」，接着上次改`, async () => {
		const [html, next] = pages(false, [6], long, true);
		for (const [i, how] of ["点页码", "刷新", "关掉再开", "没保存成", "草稿来得晚", "连着改"].entries()) {
			const [world, extra] = worlds[i % worlds.length], name = world + how;
			await visit("/post-1000-1", { ...desk, ...extra, seed: still, init: asks + "window.__drafts = true;" + (how === "草稿来得晚" ? "window.__draftLate = 900;" : ""), html, pages: { "/post-1000-1": html, "/post-1000-2": next, "/": P.listPage({ count: 6 }) }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				const input = page.locator(".md-editor textarea"), clear = page.locator(".nsmax-draft-clear");
				const state = async () => { const s = await editor(page); return [s.text, s.mode, await asked(page)]; };
				await ready(page);
				await page.waitForTimeout(300);
				await input.fill("写到一半");
				await press(page, "6", "编辑");
				await input.fill("改了一半");
				// 一眨眼改了好几次：站点的草稿里存下的是前面那一次
				if (how === "连着改") await page.evaluate(() => { const input = document.querySelector(".md-editor textarea"); for (const value of ["改了一半，", "改了一半，又改", "改了一半"]) { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); } });
				if (how === "没保存成") {
					await page.evaluate(() => { window.__refuse = true; });
					await page.locator(".md-editor button.submit").click();
				}
				await page.waitForTimeout(100);
				if (how === "点页码") {
					await page.evaluate(() => document.querySelector(".post-bottom-pager a[href='/post-1000-2']").click());
					await page.waitForURL("**/post-1000-2");
				} else if (how === "关掉再开") {
					await page.evaluate(() => sessionStorage.clear());
					await page.goto(S + "/", { waitUntil: "domcontentloaded" });
					await page.goto(S + "/post-1000-1", { waitUntil: "domcontentloaded" });
				} else await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForTimeout(400);
				assert.deepEqual(await state(), ["写到一半", "reply", 0], name);
				assert.match(await toast(page), /第 6 楼改到一半没保存/, name);
				await page.waitForTimeout(900);
				assert.deepEqual(await state(), ["写到一半", "reply", 0], name + "，过一会儿");
				if (how === "点页码") await page.goto(S + "/post-1000-1", { waitUntil: "domcontentloaded" });
				else await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForTimeout(1200);
				assert.deepEqual(await state(), ["写到一半", "reply", 0], name + "，再打开一次");
				await press(page, "6", "编辑");
				assert.deepEqual(await state(), ["改了一半", "edit-comment", 0], name + "，接着改");
				assert.match(await toast(page), /接着上次/, name);
				await clear.click();
				await page.waitForTimeout(200);
				assert.equal(await asked(page), 1, name + "，取消先问");
				await answer(page, true);
				assert.deepEqual(await state(), ["写到一半", "reply", 0], name + "，不改了");
				await press(page, "6", "编辑");
				assert.deepEqual(await state(), ["第 6 楼原来写的", "edit-comment", 0], name + "，放弃过的不再放回来");
			});
		}
	});

	// 站点存草稿时，一次改动马上存，之后 10 毫秒里的丢掉、不补存；落盘也要一会儿
	test(`${engine} 编辑到一半换回「回复」、改完字马上离开：再打开几次，框里都是最后的样子`, async () => {
		const html = sitePage(thread({ onePage: true, floors: floorsOf([6], long)([1, 2, 3, 4, 5, 6, 7, 8]) }));
		for (const [i, [how, want]] of [["回复第 3 楼", "写到一半@user3 #3 "], ["回复以后接着写", "写到一半，写完了"], ["取消编辑以后清空", ""], ["改完马上离开", "写到一半"]].entries()) {
			const [world, extra] = worlds[i % worlds.length];
			await visit("/post-1000-1", { ...desk, ...extra, init: asks + "window.__drafts = true;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
				const input = page.locator(".md-editor textarea");
				await ready(page);
				await page.waitForTimeout(300);
				await input.fill("写到一半");
				await press(page, "6", "编辑");
				if (how === "取消编辑以后清空") {
					await page.locator(".nsmax-draft-clear").click();
					await input.fill(want);
				} else if (how !== "改完马上离开") {
					await press(page, "3", "回复");
					if (how === "回复以后接着写") await input.fill(want);
				}
				await page.waitForTimeout(150);
				for (const time of ["", "，再刷新", "，第三次刷新"]) {
					await page.evaluate((typing) => {
						window.__old = true;
						const input = document.querySelector(".md-editor textarea");
						if (typing) { input.value = "改了一半"; input.dispatchEvent(new Event("input", { bubbles: true })); }
						location.reload();
					}, !time && how === "改完马上离开");
					await page.waitForFunction(() => !window.__old && document.querySelector(".md-editor textarea"), null, { timeout: 8e3 });
					await ready(page);
					await page.waitForTimeout(300);
					const s = await editor(page);
					assert.deepEqual([s.text, s.mode], [want, "reply"], world + how + time);
				}
			});
		}
	});

	// 主帖的标题也是改到一半的内容
	test(`${engine} 编辑主帖到一半刷新：再点「编辑」标题和正文都接着上次的；保存以后不再提`, async () => {
		const html = sitePage(mineToo(thread({ onePage: true, floors: floorsOf([6], long)([1, 2, 3, 4, 5, 6, 7, 8]) })));
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...desk, ...extra, init: asks + "window.__drafts = true;", html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			const main = async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.locator(".nsmax-op-edit").click(); await page.waitForTimeout(500); };
			const state = async () => { const s = await editor(page); return [s.text, s.mode, await page.evaluate(() => document.querySelector("#mde-title")?.value ?? null)]; };
			await ready(page);
			await page.waitForTimeout(300);
			await main();
			assert.equal((await state())[0], "第 0 楼原来写的", world);
			await page.locator(".md-editor textarea").fill("正文改了一半");
			await page.locator("#mde-title").fill("标题改了一半");
			await page.reload({ waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForTimeout(400);
			assert.deepEqual(await state(), ["", "reply", null], world);
			assert.match(await toast(page), /主帖改到一半没保存/, world);
			await main();
			assert.deepEqual(await state(), ["正文改了一半", "edit-discussion", "标题改了一半"], world);
			await submitted(page);
			await page.waitForTimeout(400);
			assert.deepEqual(await state(), ["", "reply", null], world + "保存以后");
			assert.doesNotMatch(await toast(page), /改到一半/, world);
			await main();
			assert.deepEqual(await state(), ["正文改了一半", "edit-discussion", "标题改了一半"], world + "保存以后再编辑");
			assert.doesNotMatch(await toast(page), /接着上次/, world);
		});
	});

	// 自己点的「加载下一页」还没回来就去写字：以前当成自动翻页一起停掉，要再点一次
	test(`${engine} 点了「加载下一页」马上去写回复、点「编辑」：照样接上来，回复框留在原处`, async () => {
		const [html, next] = pages(false, [10], "短短一层");
		for (const [i, how] of ["写回复", "编辑"].entries()) {
			const [world, extra] = worlds[i % worlds.length];
			let give;
			const wait = new Promise((done) => { give = done; });
			await visit("/post-1000-1", { ...desk, ...extra, html, pages: { "/post-1000-2": next }, beforeNavigate: async (page) => {
				await serveSiteScript(page);
				await page.route("**/post-1000-2", async (route) => { await wait; await route.fallback().catch(() => {}); });
			} }, async (page) => {
				await ready(page);
				await page.waitForSelector("button.nspp-action");
				await page.evaluate(() => [...document.querySelectorAll("button.nspp-action")].find((el) => el.textContent.includes("加载下一页")).click());
				if (how === "编辑") await press(page, "10", "编辑");
				else await page.locator(".md-editor textarea").click();
				await page.waitForTimeout(900);
				const before = await editor(page);
				assert.ok(before.seen && before.floors === 10, world + how + JSON.stringify(before));
				give();
				await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 4e3 });
				await page.waitForTimeout(900);
				const after = await editor(page);
				assert.ok(Math.abs(after.rect[0] - before.rect[0]) <= 2, `${world}${how}：回复框 ${before.rect} → ${after.rect}`);
			});
		}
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
		// 站点设置里把每页楼数改成 20 的人：第 25 楼在第 2 页，站点自己拼的链接还是按每页 10 楼写成第 3 页
		const range = (from) => Array.from({ length: 20 }, (_, i) => from + i), many = [1, 21, 41].map((from, i) => sitePage(thread({ floors: floorsOf([], "一层")(range(from)) }).replace('"postPageCount":1', '"postPageCount":3').replace('"postPage":1', `"postPage":${i + 1}`).replaceAll("/page-2", "/post-1000-2").replace("window.__config__ = {", "window.__config__ = { commmentPerPage: 20,")));
		await visit("/post-1000-3#25", { ...desk, html: many[2], pages: { "/post-1000-1": many[0], "/post-1000-2": many[1] }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await page.waitForURL("**/post-1000-2#25", { timeout: 6e3 });
			await ready(page);
			await page.waitForTimeout(500);
			assert.deepEqual([await where(page), await page.evaluate(() => !!document.getElementById("25"))], ["/post-1000-2#25", true], "每页 20 楼");
		});
	});
}
