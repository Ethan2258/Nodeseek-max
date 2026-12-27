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
// 第 1～10 楼一页，第 11～15 楼在下一页；mine：哪几层是自己写的
const pages = (mobile, mine = []) => {
	const floors = (list) => (make) => list.map((n) => make(n, long, mine.includes(n) ? 1 : 20 + n));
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
		const [html, next] = pages(true, [6]);
		for (const [world, extra] of worlds) await visit("/post-1000-1", { ...phone, ...extra, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await center(page, "6");
			await page.waitForTimeout(200);
			await button(page, "6", "编辑").tap();
			await page.waitForTimeout(1200);
			const s = await editor(page);
			assert.deepEqual([s.text, s.mode, s.title, s.send], ["第 6 楼原来写的", "edit-comment", "编辑回复", "编辑评论"], world);
			assert.ok(s.seen, world + "整个编辑框都在屏幕里：" + JSON.stringify(s));
			assert.deepEqual(s.locked, [], world + "页面没有锁住");
			assert.equal(s.floors, 10, world + "没有因为滚动接上下一页");
			assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#nspp-tools") || document.body).visibility), "visible", world + "悬浮的工具按钮还在");
			await page.evaluate(() => scrollBy({ top: -1500, behavior: "instant" }));
			await page.waitForTimeout(300);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			await page.waitForFunction(() => document.querySelectorAll("ul.comments li.content-item").length === 15, null, { timeout: 5e3 });
		});
	});

	// 编辑框里还装着自己那条评论的时候去回复别人：站点只往后面添「@某某」，发出去仍旧是「保存编辑」，自己原来那条就被盖掉了
	test(`${engine} 正在编辑自己的楼层时去回复别人：换回「回复」，编辑前写到一半的字还在；改过还没保存的先问一句`, async () => {
		const [html] = pages(false, [6]);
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
			await page.evaluate(() => window.__asked.onCancel());
			await page.waitForTimeout(200);
			assert.equal((await editor(page)).text, "改了一半", world);
			await page.evaluate(() => window.__asked.onOk());
			await page.waitForTimeout(700);
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode, await acts()], ["3", "@user3 #3 ", "reply", [["引用", 9003]]], world);
			// 主帖的「回复」也一样
			await press("6", "编辑");
			await page.locator(".nsmax-op-reply").click();
			await page.waitForTimeout(900);
			s = await editor(page);
			assert.deepEqual([s.host, s.text, s.mode], [null, "", "reply"], world);
		});
	});

	// 停没停住以前按「连着 5 帧几乎没动」算：屏幕刷新率高，平滑滚动刚起步的 5 帧还不到 1px，被当成停住、从头再滚，约 1.8 秒才到位
	test(`${engine} 高刷新率的屏幕上点「回复」：回复框不会反复从头滚，一次滚到位`, async () => {
		const [html] = pages(false);
		// 每 3 毫秒回调一次，和 300Hz 的屏幕一样；浏览器真正滚动还是按它自己的节奏
		const init = `(() => { if (window.top !== window) return; const raf = requestAnimationFrame.bind(window), stop = cancelAnimationFrame.bind(window); window.requestAnimationFrame = (run) => window.__fast ? 1e9 + setTimeout(() => run(performance.now()), 3) : raf(run); window.cancelAnimationFrame = (id) => id >= 1e9 ? clearTimeout(id - 1e9) : stop(id); window.__raf = raf; })();`;
		await visit("/post-1000-1", { ...desk, viewport: { width: 1280, height: 700 }, init, html, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			await page.evaluate(() => { const li = document.getElementById("5"); scrollBy({ top: li.getBoundingClientRect().bottom - innerHeight + 4, behavior: "instant" }); });
			await page.waitForTimeout(300);
			await button(page, "5", "回复").hover();
			const spent = await page.evaluate(async () => {
				const md = document.querySelector(".md-editor"), calls = [], base = Element.prototype.scrollIntoView;
				Element.prototype.scrollIntoView = function (...args) { if (this === md) calls.push(Math.round(performance.now() - from)); return base.apply(this, args); };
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
				return { at, calls, y: scrollY };
			});
			assert.ok(spent.at > 0 && spent.at < 1200, "回复框多久整个露出来：" + JSON.stringify(spent));
			assert.ok(spent.calls.length <= 2, "滚了几次：" + JSON.stringify(spent));
		});
	});

	// 站点改了菜单里的名字，脚本就读不到每一层的菜单配的是谁：先把楼中楼收好、站点再按先后配，还是会配到隔壁
	test(`${engine} 站点改版、认不出楼层的菜单：点了不会算到别的楼层头上，刷新以后每一层都对；有一层出错不连累别的`, async () => {
		const rename = (source) => source.replaceAll("setIndex", "useRow").replaceAll("this.floorIndex", "this.floorNo").replace("floorIndex: row.floorIndex", "floorNo: row.floorIndex").replace("floorIndex: null", "floorNo: null");
		const broken = (source) => source.replace("setIndex(n) {", 'setIndex(n) { if (this.commentArrayIndex !== null && rows()[n].floorIndex === 2) throw new Error("这一层出错");');
		const like = (page) => page.evaluate(() => {
			window.__acts.length = 0;
			const out = {};
			for (const li of document.querySelectorAll("#nsk-body-left .content-item")) {
				[...li.querySelectorAll(".menu-item[title='点赞']")].find((el) => el.closest(".content-item") === li).click();
				out[li.id] = window.__acts.splice(0).map(([, id]) => String(id - 9000)).join();
			}
			return { out, toast: document.querySelector(".nsmax-toast")?.textContent || "" };
		});
		const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, String(id)]));
		for (const [world, extra] of worlds) for (const [name, change] of [["改了名", rename], ["有一层出错", broken]]) {
			await visit("/post-1000-1", { ...desk, ...extra, html: sitePage(thread()), beforeNavigate: (page) => serveSiteScript(page, () => page.waitForTimeout(700), change) }, async (page) => {
				await ready(page);
				await page.waitForSelector(".nsmax-nested-replies > li[id='6']");
				await page.waitForTimeout(300);
				const first = await like(page), wrong = Object.entries(first.out).filter(([id, liked]) => liked && liked !== id);
				assert.deepEqual(wrong, [], `${world}${name} 点了这一层、算到别的楼层头上：${JSON.stringify(first)}`);
				if (change === broken) assert.deepEqual(first.out, { ...all, 2: "" }, world + name);
				assert.match(first.toast, /刷新/, world + name + "没点成的说一声");
				if (change === broken) return;
				await page.reload({ waitUntil: "domcontentloaded" });
				await ready(page);
				await page.waitForSelector(".nsmax-nested-replies > li[id='6']");
				await page.waitForTimeout(300);
				assert.deepEqual((await like(page)).out, all, world + name + "刷新以后");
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
		});
		await visit("/post-1000-1#15", { ...desk, html: hot, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await ready(page);
			await page.waitForTimeout(500);
			assert.equal(await where(page), "/post-1000-1#15", "第 15 楼是热评，这一页就有");
		});
	});
}
