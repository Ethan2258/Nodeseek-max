"use strict";
// 2026-12-27：点开帖子更快、页面打开后不再自己动。原因和实测数字见各段注释和 CHANGELOG v1.9.117
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { webkit, devices } = require("playwright"), { launch, open } = require("./harness.cjs"), P = require("./fixtures/pages.cjs");
const { sitePage, serveSiteScript, thread } = require("./fixtures/site-scripts.cjs");
const S = "https://www.nodeseek.com";
const settings = (theme = {}) => ({ "nspp:settings:www.nodeseek.com": { "attendance": { enabled: false }, "modern-theme": { font: "system", ...theme } } });
const desk = { viewport: { width: 1280, height: 900 }, seed: settings() };
const dark = { ...desk, colorScheme: "dark", seed: settings({ colorMode: "dark" }) };
const phone = (width = 390) => ({ viewport: { width, height: 844 }, device: { ...devices["iPhone 13"], viewport: { width, height: 844 } }, seed: settings() });
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const near = (a, b, d = 0.6) => Math.abs(a - b) <= d;
const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");

// 真站把 __config__ 写在页面最底下（#temp-script 后面的内联脚本才解析），画第一帧时还没有；夹具默认写在 <head> 里，这里挪到最后
const configLast = (html) => {
	const script = /<script>window\.__config__ = [\s\S]*?<\/script>/.exec(html)[0];
	return html.replace(script, "").replace("</body>", () => `${script}</body>`);
};
// 第一帧画出来以后，每一帧记下 selectors 里看得见的元素的位置和文字；和上一帧不一样就记一笔
const watchFrames = (selectors, ms = 2500) => `(() => {
	if (window.top !== window) return;
	const moved = window.__moved = []; let prev = null; const start = performance.now();
	const tick = () => {
		if (performance.getEntriesByType("paint").length && document.querySelector("#nsk-head")) {
			const now = {};
			for (const el of document.querySelectorAll(${JSON.stringify(selectors)})) {
				const box = el.getBoundingClientRect();
				if (!box.width || !box.height) continue;
				now[(el.id || String(el.className).split(" ").slice(0, 2).join(".")) + "|" + el.textContent.trim().slice(0, 8)] = [box.x, box.y, box.width].map((v) => Math.round(v)).join(",");
			}
			window.__frames = (window.__frames || 0) + 1;
			if (prev) for (const key of new Set([...Object.keys(prev), ...Object.keys(now)])) if (prev[key] !== now[key]) moved.push(key + " " + (prev[key] || "没有") + " → " + (now[key] || "没有") + " @" + Math.round(performance.now()));
			window.__first ||= now;
			prev = now;
		}
		if (performance.now() - start < ${ms}) requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
})();`;

for (const engine of engines) {
	let browser;
	test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });
	const visit = async (url, options, run) => {
		const { context, page, errors } = await open(browser, S + url, options);
		try {
			await ready(page);
			await run(page, context);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	};

	// 根元素带着 ::selection 时，它的样式每重算一次，整页元素都跟着重算一遍（首页 3900 个）。换页淡入淡出开始前浏览器正好要给根元素打标记
	test(`${engine} 选中文字的颜色：根元素上不挂，页面深处照样是主题的颜色`, async () => {
		await visit("/", { ...desk, html: P.listPage({ count: 12 }) }, async (page) => {
			const read = () => {
				const probe = document.createElement("i");
				probe.style.cssText = "background-color:var(--selection);color:var(--mark-text)";
				document.body.append(probe);
				const want = [getComputedStyle(probe).backgroundColor, getComputedStyle(probe).color].join(" ");
				probe.remove();
				const of = (el) => { const style = getComputedStyle(el, "::selection"); return [style.backgroundColor, style.color].join(" "); };
				return { want, root: of(document.documentElement), title: of(document.querySelector(".post-list-item .post-title > a")), side: of(document.querySelector("#nsk-right-panel-container a")) };
			};
			// 不支持高亮继承的浏览器由脚本空闲时补一条规则
			await page.waitForFunction(`(() => { const s = (${read})(); return s.title === s.want && s.side === s.want; })()`, null, { timeout: 5e3 }).catch(() => {});
			const s = await page.evaluate(read);
			assert.equal(s.title, s.want, JSON.stringify(s));
			assert.equal(s.side, s.want, JSON.stringify(s));
			assert.notEqual(s.root, s.want, "根元素自己没有 ::selection：" + JSON.stringify(s));
		});
	});

	// 点中的链接以前用透明度变淡、还过渡 0.1 秒：每一帧浏览器都要把整页的绘制属性走一遍（首页一次约 30ms），正好赶在换页之前
	test(`${engine} 点中的帖子标题：只把字调淡，透明度不变、没有过渡；离开时复原；带图的链接整块调淡，也没有过渡`, async () => {
		await visit("/", { ...desk, html: P.listPage({ count: 12 }), pages: { "/post-1000-1": P.postPage(), "/space/10": P.nativeSpacePage() } }, async (page) => {
			const click = (selector) => page.evaluate((selector) => {
				const link = document.querySelector(selector), before = { color: getComputedStyle(link).color, style: link.getAttribute("style") };
				const host = window.navigation || window, type = window.navigation ? "navigate" : "click";
				host.addEventListener(type, () => {
					const style = getComputedStyle(link), canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
					const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
					const during = { pending: link.hasAttribute("data-nsmax-nav-pending"), opacity: style.opacity, alpha: rgba(style.color)[3] / rgba(before.color)[3], running: link.getAnimations().length };
					window.dispatchEvent(new Event("pagehide"));
					const after = { pending: link.hasAttribute("data-nsmax-nav-pending"), color: getComputedStyle(link).color, style: link.getAttribute("style") };
					sessionStorage.setItem("__click", JSON.stringify({ before, during, after }));
				}, { once: true });
				link.click();
			}, selector);
			const result = async (url) => {
				await page.waitForURL(url);
				await ready(page);
				return page.evaluate(() => JSON.parse(sessionStorage.getItem("__click")));
			};
			await click('.post-list-item .post-title > a[href="/post-1000-1"]');
			const title = await result("**/post-1000-1");
			assert.deepEqual([title.during.pending, title.during.opacity, title.during.running], [true, "1", 0], JSON.stringify(title));
			assert.ok(title.during.alpha > 0.65 && title.during.alpha < 0.8, "字淡到原来的七成左右：" + JSON.stringify(title));
			assert.deepEqual([title.after.pending, title.after.style], [false, title.before.style], JSON.stringify(title));
			await page.goto(S + "/", { waitUntil: "domcontentloaded" });
			await ready(page);
			await click('.post-list-item > a[href="/space/10"]');
			const avatar = await result("**/space/10");
			assert.deepEqual([avatar.during.pending, avatar.during.opacity, avatar.during.running, avatar.after.pending], [true, "0.72", 0, false], JSON.stringify(avatar));
		});
	});

	// 每个遮罩、裁切、变形浏览器都要单开一组绘制属性。一页 95 行以前有 545 个遮罩、576 个裁切、99 个变形，页面上任何东西一动都要全走一遍：
	// 实测一次 31ms，去掉以后 9ms，从首页点开帖子因此早约 0.1 秒看到新页面
	test(`${engine} 列表每行的小图标是画好颜色的背景图：没有遮罩和变形，只有头像、长名字裁切；颜色和主题变量一致，位置对得上`, async () => {
		const long = "名字特别长一直写到放不下为止还没写完的用户", html = (options) => P.listPage({ count: 20, ...options }).replace(">user3</a>", `>${long}</a>`).replace(">replier5</a>", `>${long}</a>`);
		for (const [name, options, mobile] of [["电脑浅色", desk, false], ["电脑深色", dark, false], ["手机", phone(), true]]) {
			await visit("/", { ...options, html: html({ mobile }) }, async (page) => {
				const s = await page.evaluate(() => {
					const root = getComputedStyle(document.documentElement), bad = { mask: [], transform: [], clip: [] }, icons = {}, box = (el) => el.getBoundingClientRect();
					const decode = (value) => decodeURIComponent(value.trim().replace(/^url\("data:image\/svg\+xml,|"\)$/g, ""));
					const who = (el) => (typeof el.className === "string" && el.className) || el.localName;
					for (const el of document.querySelectorAll("ul.post-list > li.post-list-item *")) {
						if (!el.checkVisibility() || el.closest("svg")) continue;
						for (const pseudo of [null, "::before", "::after"]) {
							const style = getComputedStyle(el, pseudo);
							if (pseudo && (style.content === "none" || style.display === "none")) continue;
							const label = who(el) + (pseudo || "");
							if ((style.maskImage || style.webkitMaskImage || "none") !== "none") bad.mask.push(label);
							if (style.transform !== "none") bad.transform.push(label);
							if (!pseudo && style.overflow !== "visible" && el.localName !== "img" && !el.hasAttribute("data-nsmax-long")) bad.clip.push(label);
							if (pseudo === "::before" && style.backgroundImage.startsWith("url(")) (icons[who(el).split(" ").filter((c) => c !== "info-item")[0]] ||= new Set()).add([style.backgroundPositionX, style.width, style.height, style.backgroundImage === root.getPropertyValue("--nsmax-row-icons").trim() ? "同一张" : "另一张"].join(" "));
						}
					}
					const svg = decode(root.getPropertyValue("--nsmax-row-icons"));
					const doc = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
					const names = [...document.querySelectorAll("a[data-nsmax-long]")].filter((a) => a.checkVisibility()).map((a) => ({ text: a.textContent.trim(), cut: a.scrollWidth > a.clientWidth, em: box(a).width / parseFloat(getComputedStyle(a).fontSize), dots: getComputedStyle(a).textOverflow }));
					return {
						bad, names, box: doc.getAttribute("viewBox"), broken: doc.localName !== "svg" || !!doc.querySelector("parsererror"),
						strokes: [doc.getAttribute("stroke"), doc.querySelector("g:last-of-type").getAttribute("stroke")],
						want: ["--text-subtle", "--text-disabled"].map((key) => root.getPropertyValue(key).trim()),
						icons: Object.fromEntries(Object.entries(icons).map(([key, set]) => [key, [...set]])),
						rows: [...document.querySelectorAll("ul.post-list > li.post-list-item")].filter((li) => li.querySelector(".post-info").scrollWidth > li.querySelector(".post-info").clientWidth + 1).length
					};
				});
				assert.deepEqual(s.bad, { mask: [], transform: [], clip: [] }, name);
				assert.deepEqual([s.broken, s.box], [false, "0 0 120 24"], name + "图能解析，五格");
				assert.deepEqual(s.strokes, s.want, name + "图里的颜色和 --text-subtle、--text-disabled 一致");
				const at = (key) => s.icons[key]?.map((item) => item.split(" ").slice(0, 1).concat(item.split(" ").at(-1)).join(" "));
				assert.deepEqual([at("info-author"), at("info-views"), at("info-comments-count"), at("nsmax-topic-pages"), at("nsmax-inline-category")], [["0% 同一张"], ["25% 同一张"], ["50% 同一张"], ["75% 同一张"], ["100% 同一张"]], name + JSON.stringify(s.icons));
				for (const list of Object.values(s.icons)) for (const item of list) assert.equal(item.split(" ")[1], item.split(" ")[2], name + "盒子不是正方形会露出隔壁的图标：" + item);
				// 手机上不显示最后回复的人，只剩作者那一个
				assert.equal(s.names.length, mobile ? 1 : 2, name + "只有看得见的长名字：" + JSON.stringify(s.names));
				for (const item of s.names) assert.ok(item.text === long && item.cut && item.em <= 14.05 && item.dots === "ellipsis", name + JSON.stringify(item));
				assert.equal(s.rows, 0, name + "没有哪一行被撑宽");
			});
		}
	});

	// 菜单是站点脚本跑起来以后才放进页面的。以前每层先高 7px、楼中楼每条先高 22px，过一两帧到一百多毫秒再收回去；空占位又不占地方，
	// 菜单一来楼中楼的正文要重新折行，那一条高 20px，手机上主帖那一排先多占 14.5px
	test(`${engine} 站点脚本晚到：操作菜单放进页面的前后，主帖、楼层、楼中楼里每一块的位置都不变；自己的楼层、有数字的按钮也一样`, async () => {
		const grab = () => {
			const out = {}, put = (key, el) => { const r = el?.getBoundingClientRect(); if (r?.width) out[key] = [r.x, r.y + scrollY, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
			for (const li of document.querySelectorAll("#nsk-body-left .content-item")) {
				put(li.id, li);
				for (const [key, selector] of [["正文", "article"], ["时间", ".date-created"], ["楼号", ".floor-link"], ["楼中楼", ".nsmax-floor-box"], ["签名", ".signature"]]) put(li.id + key, Array.from(li.querySelectorAll(selector)).find((el) => el.closest(".content-item") === li));
			}
			return out;
		};
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			let before;
			const init = `if (window.top === window) window.__onSiteReady = () => queueMicrotask(() => { window.__now = (${grab})(); });`;
			await visit("/post-1000-1", { ...options, init, html: sitePage(thread({ mobile }), { comments: { 0: { upvoteCount: 12, likeCount: 3 }, 2: { upvoteCount: 3 }, 7: { likeCount: 128 } } }), beforeNavigate: (page) => serveSiteScript(page, async () => {
				await page.waitForSelector("li[id='1'] > .nsmax-floor-box > .nsmax-nested-replies > li[id='6']", { timeout: 5e3 }).catch(() => {});
				await page.waitForTimeout(400);
				before = await page.evaluate(grab);
			}) }, async (page) => {
				await page.waitForTimeout(700);
				const s = await page.evaluate((grab) => ({ now: window.__now, later: new Function("return (" + grab + ")()")(), menus: document.querySelectorAll(".content-item .comment-menu .menu-item").length, slots: document.querySelectorAll(".comment-menu-mount").length }), grab.toString());
				assert.ok(s.menus > 40 && s.slots === 0, name + JSON.stringify([s.menus, s.slots]));
				assert.ok(Object.keys(before).length > 35 && before["2正文"] && before["6时间"], name + "放菜单之前楼中楼已经收好：" + Object.keys(before).join());
				for (const [when, after] of [["刚放上", s.now], ["过一会儿", s.later]]) {
					const moved = Object.keys(before).filter((key) => !after[key] || before[key].some((v, i) => !near(v, after[key][i]))).map((key) => `${key} ${before[key]} → ${after[key]}`);
					assert.deepEqual(moved, [], name + when);
				}
			});
		}
	});

	// 站点按楼层在页面上的先后配菜单的数据。脚本在那之前把楼中楼收进框里、先后就变了：点赞、投鸡腿、回复都落到隔壁楼层
	test(`${engine} 站点脚本晚到、脚本先把楼中楼收好了：每一层的操作仍然是这一层自己的`, async () => {
		const worlds = [["页面世界", {}]];
		if (engine === "chromium") worlds.push(["隔离世界", { manager: { type: "tampermonkey-dom" } }]);
		for (const [world, extra] of worlds) for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			let nested = 0;
			await visit("/post-1000-1", { ...options, ...extra, html: sitePage(thread({ mobile }), {}), beforeNavigate: (page) => serveSiteScript(page, async () => {
				await page.waitForSelector(".nsmax-nested-replies > li[id='6']", { timeout: 3e3 }).catch(() => {});
				nested = await page.locator(".nsmax-nested-replies > li").count();
			}) }, async (page) => {
				await page.waitForTimeout(300);
				const s = await page.evaluate(() => {
					const items = [...document.querySelectorAll("#nsk-body-left .content-item")];
					for (const li of items) [...li.querySelectorAll(".menu-item[title='点赞']")].find((el) => el.closest(".content-item") === li).click();
					// 每一层最后那个按钮：给主题看的标记、提示、给读屏的名字、画出来的字
					const last = (li) => { const el = [...li.querySelectorAll(".menu-item")].filter((el) => el.closest(".content-item") === li).at(-1), text = el.querySelector("span").textContent.trim(); return li.id + " " + [el.dataset.nsmaxAction, el.title, el.getAttribute("aria-label"), text].join(" "); };
					return { ids: items.map((li) => li.id), acts: window.__acts.map(([, id]) => String(id - 9000)), nested: document.querySelectorAll(".nsmax-nested-replies > li").length, last: items.map(last) };
				});
				assert.equal(s.nested, 3, world + name);
				assert.equal(nested, 3, world + name + "站点脚本来之前就收好了");
				assert.deepEqual(s.acts, s.ids, world + name + "点了第几楼的赞，就是第几楼");
				assert.deepEqual(s.last, s.ids.map((id) => id === "0" ? s.last[s.ids.indexOf(id)] : id + (id === "4" ? " edit 编辑 编辑 编辑" : " reply 回复 回复 回复")), world + name + "只有自己写的第 4 楼是「编辑」（主帖的收在楼主信息那一行）");
			});
		}
	});

	// 站点给头像绑了点击：拦下链接、弹它自己的旧资料卡。旧卡在主题里不显示，点了就什么反应也没有
	test(`${engine} 点小头像进这个人的主页：列表、楼中楼，电脑和手机都是`, async () => {
		const list = sitePage(P.listPage({ count: 12 })), pages = { "/space/26": P.nativeSpacePage() };
		const listTo = /<li class="post-list-item[\s\S]*?<a href="(\/space\/\d+)"/.exec(list)[1];
		pages[listTo] = P.nativeSpacePage();
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			for (const [url, html, selector, to] of [["/", sitePage(P.listPage({ count: 12, mobile })), `ul.post-list a[href="${listTo}"] img.avatar-normal`, listTo], ["/post-1000-1", sitePage(thread({ mobile })), "li[id='6'] img.avatar-normal", "/space/26"]]) {
				await visit(url, { ...options, html, pages, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
					await page.waitForFunction(() => window.__siteReady);
					await page.waitForTimeout(200);
					const avatar = page.locator(selector).first();
					await (mobile ? avatar.tap() : avatar.click());
					await page.waitForURL("**" + to, { timeout: 4e3 }).catch(() => {});
					assert.equal(new URL(page.url()).pathname, to, `${name} ${url} ${selector}`);
					await ready(page);
				});
			}
		}
	});

	// 点头像的那一下在 document 上就截住了：靠 window 上的点击画进度条的浏览器（没有 Navigation API 的 Safari）、靠点击收起的资料卡，都要照常
	test(`${engine} 点小头像：没有 Navigation API 的浏览器顶上照样出进度条，资料卡当场收起；按着 Ctrl 点开新标签页，这一页不动`, async () => {
		const html = sitePage(P.listPage({ count: 12 })), to = /<li class="post-list-item[\s\S]*?<a href="(\/space\/\d+)"/.exec(html)[1], avatar = `ul.post-list a[href="${to}"] img.avatar-normal`, card = ".nsmax-person-pop";
		const beforeNavigate = async (page) => {
			await serveSiteScript(page);
			await page.route("**" + to, async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.fallback(); });
		};
		const scriptSource = `Object.defineProperty(window, "navigation", { value: undefined, configurable: true });\n${fs.readFileSync(process.env.NSMAX_SCRIPT_PATH || path.join(__dirname, "../nodeseek-max.user.js"), "utf8")}`;
		await visit("/", { ...desk, html, pages: { [to]: P.nativeSpacePage() }, scriptSource, beforeNavigate }, async (page, context) => {
			await page.waitForFunction(() => window.__siteReady);
			await page.waitForTimeout(200);
			// 正在换页时 WebKit 不让外面读页面：在页面里记下来，到了新页面再看
			await page.evaluate((card) => {
				new MutationObserver(() => { if (document.getElementById("nsmax-nav-progress")) sessionStorage.setItem("bar", "有"); }).observe(document.body, { childList: true });
				// 收起有 0.1 秒左右的淡出，淡出中的不算还开着
				window.addEventListener("click", () => setTimeout(() => sessionStorage.setItem("card", document.querySelector(`${card}:not([data-nsmax-leaving])`) ? "还开着" : "收起了"), 0), true);
			}, card);
			const over = async () => {
				await page.mouse.move(5, 500);
				await page.waitForTimeout(150);
				await page.locator(avatar).first().hover();
				await page.waitForSelector(card, { timeout: 4e3 });
			};
			const read = () => page.evaluate(() => ({ at: location.pathname, bar: sessionStorage.getItem("bar"), card: sessionStorage.getItem("card") }));
			if (engine === "chromium") {
				await over();
				const [tab] = await Promise.all([context.waitForEvent("page", { timeout: 4e3 }), page.locator(avatar).first().click({ modifiers: ["ControlOrMeta"] })]);
				await page.waitForTimeout(300);
				assert.deepEqual(await read(), { at: "/", bar: null, card: "收起了" });
				await tab.close();
			}
			await over();
			await page.locator(avatar).first().click({ noWaitAfter: true });
			await page.waitForURL("**" + to, { timeout: 6e3 });
			assert.deepEqual(await read(), { at: to, bar: "有", card: "收起了" });
			await ready(page);
		});
	});

	// 脚本管理器注入时 <html> 往往已经在了，启动那一段当场就跑。它写好的值，要是存在排在后面的 var 里，等执行到那句 var 又被清成初始值：
	// 「脚本自己跳页时画进度条」（nsmaxNavStart）因此从没生效过。查的是没压缩的脚本，压缩不改先后
	if (engine === "chromium") test("启动时写好的状态，不会被排在后面的 var 清掉", async () => {
		let count = 0;
		const scriptSource = fs.readFileSync(path.join(__dirname, "../nodeseek-max.user.js"), "utf8").replace(/^\tvar ([A-Za-z_$][\w$]*) = /gm, (all, name) => (count++, `\tif (${name} !== undefined) (window.__wiped ||= []).push(${JSON.stringify(name)});\n${all}`));
		assert.ok(count > 300, "找到的顶层变量：" + count);
		for (const mode of [{}, { injectWhenRoot: true }, { injectAfterPaint: true }]) for (const [url, html] of [["/", P.listPage({ count: 12 })], ["/post-1000-1", P.postPage()]]) {
			await visit(url, { ...desk, html, scriptSource, ...mode }, async (page) => assert.deepEqual(await page.evaluate(() => window.__wiped || []), [], `${url} ${JSON.stringify(mode)}`));
		}
	});

	// 手机上点「回复」以前一路滑到页面底部去找回复框，路上自动接上来的下一页又把它顶出屏幕，人停在半路
	test(`${engine} 手机上点「回复」：回复框挪到这一层下面、整个看得见，不往下翻页；「取消回复」放回底部`, async () => {
		const floors = (make, at, long) => [make(1, "收了"), make(2, at(1) + "我也要"), ...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => make(n, long.repeat(3)))];
		const first = thread({ mobile: true, floors }).replaceAll("/page-2", "/post-1000-2"), next = thread({ mobile: true, floors: (make, at, long) => [11, 12, 13, 14, 15].map((n) => make(n, long.repeat(3))) });
		await visit("/post-1000-1", { ...phone(), html: sitePage(first), pages: { "/post-1000-2": sitePage(next) }, beforeNavigate: (page) => serveSiteScript(page) }, async (page) => {
			await page.waitForFunction(() => window.__siteReady && document.querySelector(".nsmax-nested-replies > li[id='2']"));
			await page.waitForTimeout(300);
			for (const [id, host] of [["1", "1"], ["2", "1"]]) {
				await page.evaluate((id) => { const li = document.getElementById(id); [...li.querySelectorAll(".menu-item[title='回复']")].find((el) => el.closest(".content-item") === li).scrollIntoView({ block: "center", behavior: "instant" }); }, id);
				await page.waitForTimeout(150);
				await page.locator(`li[id='${id}'] .menu-item[title='回复']`).first().tap();
				await page.waitForTimeout(1200);
				const s = await page.evaluate(() => { const md = document.querySelector(".md-editor"), r = md.getBoundingClientRect(); return { host: md.closest("ul.comments > li")?.id || null, top: Math.round(r.top), bottom: Math.round(r.bottom), screen: innerHeight, head: Math.round(document.querySelector("#nsk-head").getBoundingClientRect().bottom), text: md.querySelector("textarea").value, floors: document.querySelectorAll("li.content-item").length }; });
				assert.equal(s.host, host, JSON.stringify(s));
				assert.ok(s.top >= s.head && s.bottom <= s.screen + 1, "整个回复框都在屏幕里：" + JSON.stringify(s));
				assert.match(s.text, new RegExp(`@user${id} #${id} `), JSON.stringify(s));
				assert.equal(s.floors, 10, "没有因为滚动翻页：" + JSON.stringify(s));
			}
			await page.locator(".nsmax-reply-cancel").tap();
			assert.equal(await page.evaluate(() => !!document.querySelector(".md-editor").closest("li")), false);
		});
	});

	// 标题栏有两处在写回复数，一处写「—」、一处写「41+」，每轮整理来回改一次；评论区标题也从「全部回复」改成「全部回复 · 共 5 页」
	test(`${engine} 多页帖子的回复数：写上以后不再变回「—」，评论区标题第一次就写着共几页，之后只换一次准确数`, async () => {
		const full = P.postPage(), five = configLast(full.replace('"postPageCount":1', '"postPageCount":5').replace(/<a href="\/page-3" class="pager-pos"><span class="ellipsis">\.\.<\/span>3<\/a>/g, '<a href="/post-1000-5" class="pager-pos"><span class="ellipsis">..</span>5</a>'));
		assert.match(five, /<span class="ellipsis">\.\.<\/span>5<\/a>/);
		const last = full.replace('"postPageCount":1', '"postPageCount":5').replace('"postPage":1', '"postPage":5').replace(/<li class="content-item" id="(\d)">/g, (_, n) => `<li class="content-item" id="${40 + Number(n)}">`);
		const init = `(() => { if (window.top !== window) return; const seen = window.__seen = { count: [], head: [], views: [] }; const put = (list, text) => { if (text && list.at(-1) !== text) list.push(text); };
			const stat = (n) => document.querySelector(".nsmax-post-stats .nsmax-post-stat-item:nth-child(" + n + ")");
			new MutationObserver(() => { put(seen.count, stat(2)?.querySelector("span").textContent.trim()); put(seen.head, document.querySelector("#nsk-body-left .comment-container .nsmax-reply-title")?.textContent.replace(/\\s+/g, " ").trim()); }).observe(document, { childList: true, subtree: true, characterData: true });
			const tick = () => { if (document.documentElement && performance.getEntriesByType("paint").length && stat(1)) put(seen.views, String(Math.round(stat(1).getBoundingClientRect().x))); if (performance.now() < 9e3) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })();`;
		await visit("/post-1000-1", { ...desk, html: five, pages: { "/post-1000-5": last }, init }, async (page) => {
			await page.waitForFunction(() => window.__seen.count.at(-1) === "43", null, { timeout: 8e3 });
			await page.waitForTimeout(300);
			const s = await page.evaluate(() => ({ ...window.__seen, now: document.querySelector(".nsmax-reply-title")?.textContent.replace(/\s+/g, " ").trim() }));
			assert.deepEqual(s.count.filter((text, i) => i && text === "—"), [], JSON.stringify(s));
			assert.ok(s.count.length <= 3 && s.count.at(-2) === "41+", "先是下限，再是准确数：" + JSON.stringify(s));
			assert.match(s.head[0], /共 5 页/, JSON.stringify(s));
			assert.ok(s.head.length <= 2 && /43/.test(s.head.at(-1)), JSON.stringify(s));
			assert.equal(s.views.length, 1, "换成准确数时，左边的浏览数不挪：" + JSON.stringify(s));
			// 不挪也不留空：数字的右边和标题栏内容的右边对齐（下限多出来的「+」伸到右边留白里）
			const edge = await page.evaluate(() => { const title = document.querySelector(".nsk-post > .post-title"), words = document.createRange(); words.selectNodeContents(document.querySelector(".nsmax-post-stats .nsmax-post-stat-item:last-child > span")); const style = getComputedStyle(title); return title.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) - words.getBoundingClientRect().right; });
			assert.ok(near(edge, 0), "回复数和标题栏右边对齐，差 " + edge);
		});
	});

	// 通知、设置、个人主页没有左侧版块栏，__config__ 又在页面最底下：「曝光」以前要等页面读完才补进顶栏，排在后面的 NQ 往右跳 57px
	test(`${engine} 没有左侧版块栏的页面：第二次打开起，「曝光」第一帧就在顶栏里，后面的不再挪；站点撤掉的版块会拿走；清缓存时一起清掉`, async () => {
		const notice = configLast(P.notificationPage({ leftNav: false }));
		const { context, page, errors } = await open(browser, S + "/", { ...desk, viewport: { width: 1440, height: 900 }, html: configLast(P.listPage({ count: 6 })), pages: { "/notification": notice, "/setting": configLast(P.settingPage()).replace(/\{"key":"expose"[^}]*\},?/, "") }, init: watchFrames("#nsk-head > *, #nsk-head ul.nav-menu > li") });
		try {
			await ready(page);
			await page.goto(S + "/notification", { waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForTimeout(700);
			const s = await page.evaluate(() => ({ first: Object.keys(window.__first), moved: window.__moved, frames: window.__frames }));
			assert.ok(s.frames > 5 && s.first.some((key) => key.endsWith("|曝光")) && s.first.some((key) => key.endsWith("NQ")), JSON.stringify(s));
			assert.deepEqual(s.moved, []);
			// 这一页的清单里没有「曝光」了
			await page.goto(S + "/setting", { waitUntil: "domcontentloaded" });
			await ready(page);
			await page.waitForFunction(() => ![...document.querySelectorAll("#nsk-head ul.nav-menu > li")].some((li) => li.textContent.trim() === "曝光"), null, { timeout: 3e3 });
			assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nsmax:header-cats")).some((item) => item.text === "曝光")), false);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	// ≡ 以前等主题模块启动才加：窗口窄于 1000px 时每次打开页面都先画出一排版块，约 0.3 秒后版块收走、站标往右挪 40px
	test(`${engine} 电脑窗口窄的时候：≡ 和放不下的版块在第一帧之前就排好，之后顶栏不动；拉宽以后 ≡ 收起`, async () => {
		for (const width of [480, 760, 860, 940]) {
			for (const [url, html] of [["/", P.listPage({ count: 12 })], ["/post-1000-1", P.postPage()]]) {
				// 站点脚本晚 0.6 秒到：和真站一样，第一帧在功能模块启动之前就画出来
				await visit(url, { ...desk, viewport: { width, height: 900 }, html: sitePage(html), init: watchFrames("#nsk-head > *, #nsk-head ul.nav-menu > li"), beforeNavigate: (page) => serveSiteScript(page, () => page.waitForTimeout(600)) }, async (page) => {
					await page.waitForTimeout(600);
					const s = await page.evaluate(() => ({ first: window.__first, moved: window.__moved, frames: window.__frames, menu: document.querySelector("#nsk-head > .nsmax-mobile-menu").checkVisibility() }));
					assert.ok(s.frames > 5, width + url + JSON.stringify(s));
					assert.equal(s.menu, true, `${width}px ${url} 有 ≡`);
					assert.deepEqual(s.moved, [], `${width}px ${url}`);
					await page.locator("#nsk-head > .nsmax-mobile-menu").click();
					await page.waitForSelector("dialog.nsmax-mobile-nav[open] a[href$='/categories/expose']");
				});
			}
		}
		await visit("/", { ...desk, viewport: { width: 940, height: 900 }, html: P.listPage({ count: 12 }) }, async (page) => {
			await page.setViewportSize({ width: 1500, height: 900 });
			await page.waitForFunction(() => !document.querySelector("#nsk-head > .nsmax-mobile-menu").checkVisibility() && document.querySelector("#nsk-head ul.nav-menu").checkVisibility(), null, { timeout: 3e3 });
		});
	});

	// ≡ 自己也占地方：亮着时版块条窄了 46px，本来放得下的 NQ 就一直排不回来。同一个宽度，从窄拖过来是 ≡ 加一段空白，从宽拖过来是完整的一排
	test(`${engine} 电脑窗口拖宽拖窄：同一个宽度顶栏的样子一样，和重新打开也一样`, async () => {
		const read = (page) => page.evaluate(() => { const nav = document.querySelector("#nsk-head ul.nav-menu"), line = nav.getBoundingClientRect(); return [document.querySelector("#nsk-head > .nsmax-mobile-menu").checkVisibility() ? "≡" : "", ...[...nav.children].filter((li) => { const r = li.getBoundingClientRect(); return r.height && r.top + r.height / 2 < line.bottom; }).map((li) => li.textContent.trim())].join(" "); });
		const widths = Array.from({ length: 16 }, (_, i) => 880 + i * 20), seen = { 拖宽: {}, 拖窄: {} };
		await visit("/", { ...desk, viewport: { width: 880, height: 900 }, html: P.listPage({ count: 12 }) }, async (page) => {
			for (const [way, list] of [["拖宽", widths], ["拖窄", [...widths].reverse()]]) for (const width of list) {
				await page.setViewportSize({ width, height: 900 });
				await page.waitForTimeout(150);
				seen[way][width] = await read(page);
			}
			assert.deepEqual(seen.拖宽, seen.拖窄);
			assert.ok(seen.拖宽[880].startsWith("≡") && seen.拖宽[1180].endsWith("NQ") && !seen.拖宽[1180].startsWith("≡"), JSON.stringify(seen.拖宽));
		});
		const edge = widths.find((width) => !seen.拖宽[width].startsWith("≡"));
		for (const width of [edge - 20, edge]) await visit("/", { ...desk, viewport: { width, height: 900 }, html: P.listPage({ count: 12 }) }, async (page) => {
			await page.waitForTimeout(300);
			assert.equal(await read(page), seen.拖宽[width], width + "px 重新打开");
		});
	});

	// 楼中楼里的配图以前没有占位：下好时那一条从一行字撑到两百多像素，下面的楼层整个往下掉
	test(`${engine} 楼中楼里见过的配图：没下好时就占着下好以后的大小`, async () => {
		const img = "https://example.com/nested.png", wide = "https://example.com/wide.png", small = "https://example.com/tall.png";
		const html = (mobile) => P.postPage({ mobile }).replace("价格不错，帮顶", `<a href="/space/11">@buyer</a> <a href="/post-1000-1#1">#1</a> 看图</p><p><img src="${img}" alt="图"></p><p><img src="${wide}" alt="图"></p><p><img src="${small}" alt="图">`);
		const sizes = { [img]: [800, 600], [wide]: [1600, 200], [small]: [150, 120] };
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			let release;
			const gate = new Promise((resolve) => { release = resolve; });
			const beforeNavigate = (page) => page.route("https://example.com/*.png", async (route) => {
				const [w, h] = sizes[route.request().url()];
				await gate;
				await route.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><rect width='${w}' height='${h}' fill='#6a8'/></svg>` });
			});
			const init = `if (window.top === window) localStorage.setItem("nsmax:image-sizes", ${JSON.stringify(JSON.stringify(Object.fromEntries(Object.entries(sizes).map(([src, [w, h]]) => [src, `${w}x${h}`]))))});`;
			await visit("/post-1000-1", { ...options, html: html(mobile), init, beforeNavigate }, async (page) => {
				await page.waitForSelector("li[id='1'] > .nsmax-floor-box > .nsmax-nested-replies > li[id='2'] img[data-nsmax-sized]");
				const read = () => page.evaluate(() => { const li = document.querySelector("li[id='2']"); return { imgs: [...li.querySelectorAll("article img")].map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }), height: Math.round(li.getBoundingClientRect().height), loaded: [...li.querySelectorAll("article img")].every((el) => el.complete && el.naturalWidth) }; });
				const before = await read();
				release();
				await page.waitForFunction(() => [...document.querySelectorAll("li[id='2'] article img")].every((el) => el.complete && el.naturalWidth));
				await page.waitForTimeout(100);
				const after = await read();
				assert.deepEqual([before.loaded, after.loaded], [false, true], name);
				before.imgs.forEach(([w, h], i) => assert.ok(near(w, after.imgs[i][0], 1) && near(h, after.imgs[i][1], 1), name + JSON.stringify({ before, after })));
				assert.ok(near(before.height, after.height, 1.5), name + JSON.stringify({ before, after }));
				after.imgs.forEach(([w, h], i) => { const [width, height] = Object.values(sizes)[i]; assert.ok(near(h, w * height / width, 1.5), name + "按原图的比例：" + JSON.stringify(after)); });
			});
		}
	});

	// 留给滚动条的那一条，浏览器只肯画底色：短页面（通知、设置）顶栏右边缺一截。滚动条一直在、轨道和顶栏同色，就连成一片
	test(`${engine} 短页面的顶栏一直画到窗口最右边；站点锁滚动、看大图时照样锁得住；手机不受影响`, async () => {
		await visit("/notification", { ...desk, html: P.notificationPage({ leftNav: false }) }, async (page) => {
			const s = await page.evaluate(() => {
				const root = getComputedStyle(document.documentElement), body = () => getComputedStyle(document.body).overflowY, probe = document.createElement("i");
				probe.style.cssText = "color:var(--text-disabled);background-color:var(--panel)";
				document.body.append(probe);
				const out = { y: body(), bar: root.scrollbarColor, want: `${getComputedStyle(probe).color} ${getComputedStyle(probe).backgroundColor}`, inner: getComputedStyle(document.body).scrollbarColor, gutter: root.scrollbarGutter };
				probe.remove();
				document.body.style.overflow = "hidden";
				out.locked = body();
				document.body.style.overflow = "";
				document.body.classList.add("viewer-open");
				out.viewing = body();
				document.body.classList.remove("viewer-open");
				return out;
			});
			assert.deepEqual([s.y, s.locked, s.viewing], ["scroll", "hidden", "visible"].map((v, i) => i === 2 ? s.viewing : v), JSON.stringify(s));
			assert.notEqual(s.viewing, "scroll", JSON.stringify(s));
			if (s.bar !== undefined) assert.deepEqual([s.bar, s.inner], [s.want, "auto"], "轨道和顶栏同色，页面里面的滚动条不变：" + JSON.stringify(s));
		});
		await visit("/notification", { ...phone(), html: P.notificationPage({ mobile: true }) }, async (page) => {
			assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).overflowY), "scroll");
		});
	});
}

// 真的画出滚动条再看像素（Playwright 默认把滚动条藏起来）
if (engines.includes("chromium")) test("短页面、长页面：顶栏那一行一直到窗口最右边都是同一个颜色，深浅色都是", async () => {
	const browser = await launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
	try {
		for (const [name, options] of [["浅色", desk], ["深色", dark]]) for (const [url, html] of [["/notification", P.notificationPage({ leftNav: false })], ["/", P.listPage({ count: 40 })]]) {
			const { context, page, errors } = await open(browser, S + url, { ...options, html });
			try {
				await ready(page);
				const shot = (await page.screenshot()).toString("base64");
				const s = await page.evaluate(async (src) => {
					const image = new Image();
					image.src = "data:image/png;base64," + src;
					await image.decode();
					const canvas = new OffscreenCanvas(image.width, image.height), g = canvas.getContext("2d");
					g.drawImage(image, 0, 0);
					const at = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3);
					const y = Math.round(document.querySelector("body > header").getBoundingClientRect().height) - 6;
					return { bar: innerWidth - document.querySelector("body > header").getBoundingClientRect().right, head: at(Math.round(document.querySelector("body > header").getBoundingClientRect().right) - 4, y), edge: at(innerWidth - 1, y), side: at(innerWidth - 1, innerHeight / 2) };
				}, shot);
				assert.ok(s.bar >= 8, name + url + "这台机器上滚动条占位置：" + JSON.stringify(s));
				for (const part of ["edge", "side"]) assert.ok(s.head.every((v, i) => Math.abs(v - s[part][i]) <= 2), name + url + JSON.stringify(s));
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});

// 「加载下一页」第一帧就在，翻页模块要晚一点才启动：这一会儿里点它以前没反应
for (const engine of engines) test(`${engine} 翻页模块还没启动就点了「加载下一页」：启动以后接着加载`, async () => {
	const browser = engine === "webkit" ? await webkit.launch() : await launch();
	try {
		const init = `(() => { if (window.top !== window) return; new MutationObserver((records, observer) => { const button = document.querySelector("button.nspp-action[data-nsmax-early]"); if (!button) return; observer.disconnect(); window.__early = true; button.click(); }).observe(document, { childList: true, subtree: true }); })();`;
		const html = sitePage(thread().replaceAll("/page-2", "/post-1000-2")), next = sitePage(thread({ floors: (make) => [make(11, "接上来的"), make(12, "再来一层")] }));
		const { context, page, errors } = await open(browser, S + "/post-1000-1", { ...desk, init, html, pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) });
		try {
			await page.waitForSelector("li[id='12']", { state: "attached", timeout: 6e3 });
			assert.deepEqual([await page.evaluate(() => window.__early), errors], [true, []]);
		} finally { await context.close(); }
	} finally { await browser.close(); }
});

// 用户的油猴里脚本跑在隔离世界，读不到元素上的 __vue__：接上来的楼层以前全退回「打开该评论原页」的链接，点一下就跳走
if (engines.includes("chromium")) test("隔离世界里自动接上来的楼层：点赞、引用、回复都在原地，对的是这一层；楼中楼也一样", async () => {
	const browser = await launch();
	try {
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			const first = thread({ mobile }).replaceAll("/page-2", "/post-1000-2"), next = sitePage(thread({ mobile, floors: (make, at) => [make(11, "接上来的"), make(12, at(11) + "楼中楼"), make(13, "再来一层")] }), { comments: { 11: { likeCount: 7 } } });
			const { context, page, errors } = await open(browser, S + "/post-1000-1", { ...options, manager: { type: "tampermonkey-dom" }, html: sitePage(first), pages: { "/post-1000-2": next }, beforeNavigate: (page) => serveSiteScript(page) });
			try {
				await page.waitForFunction(() => window.__siteReady && [...document.querySelectorAll("button.nspp-action")].some((el) => el.textContent.includes("加载下一页")), null, { timeout: 8e3 });
				await page.evaluate(() => [...document.querySelectorAll("button.nspp-action")].find((el) => el.textContent.includes("加载下一页")).click());
				await page.waitForSelector(".nsmax-nested-replies > li[id='12'] .menu-item", { state: "attached" });
				await page.waitForTimeout(500);
				const s = await page.evaluate(() => {
					const own = (id, title) => { const li = document.getElementById(id); return [...li.querySelectorAll(`.menu-item[title='${title}']`)].find((el) => el.closest(".content-item") === li); };
					for (const [id, title] of [["11", "点赞"], ["12", "点赞"], ["13", "引用"]]) own(id, title).click();
					const quoted = document.querySelector(".md-editor").closest("ul.comments > li")?.id;
					own("12", "回复").click();
					return { acts: window.__acts, links: document.querySelectorAll("li[id='11'] .comment-menu a, li[id='13'] .comment-menu a").length, count: own("11", "加鸡腿").querySelector("span").textContent, quoted, host: document.querySelector(".md-editor").closest("ul.comments > li")?.id, text: document.querySelector(".md-editor textarea").value };
				});
				assert.deepEqual(s.acts, [["点赞", 9011], ["点赞", 9012], ["引用", 9013], ["回复", 9012]], name + JSON.stringify(s));
				assert.deepEqual([s.links, s.count, s.quoted, s.host], [0, "7", "13", "11"], name + JSON.stringify(s));
				assert.match(s.text, /@user12 #12 $/, name);
				await page.waitForTimeout(300);
				assert.equal(new URL(page.url()).pathname, "/post-1000-1", name + "没有跳走");
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});

// 登录后右栏最前面是空骨架，站点脚本到了才画成资料卡。脚本慢过 1.2 秒时先画主栏：以前右栏露着版块列表，资料卡一到整列往下挤将近 900px
if (engines.includes("chromium")) test("站点脚本很慢：主栏先出来，右栏等资料卡放好再一起出现；脚本一直不来也会显示", async () => {
	const browser = await launch();
	try {
		for (const [name, wait] of [["晚 2 秒", 2e3], ["一直不来", 5500]]) {
			let during;
			const init = `(() => { if (window.top !== window) return; const seen = window.__side = []; const tick = () => { const side = document.getElementById("nsk-right-panel-container"); if (side && performance.getEntriesByType("paint").length) { const text = [side.checkVisibility({ opacityProperty: true }) ? "看得见" : "没显示", side.querySelector(".nsmax-sb-account") ? "有资料卡" : "没有资料卡"].join(); if (seen.at(-1) !== text) seen.push(text); } if (performance.now() < 9e3) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })();`;
			const { context, page, errors } = await open(browser, S + "/post-1000-1", { ...desk, init, html: sitePage(thread(), { card: true }), beforeNavigate: (page) => serveSiteScript(page, async () => {
				await page.waitForTimeout(wait);
				during = await page.evaluate(() => ({ main: document.querySelector("#nsk-body-left").checkVisibility({ opacityProperty: true }) && performance.getEntriesByType("paint").length > 0, side: [...window.__side] }));
			}) });
			try {
				await ready(page);
				await page.waitForTimeout(500);
				const side = await page.evaluate(() => window.__side);
				assert.equal(during.main, true, name + "主栏先画出来：" + JSON.stringify(during));
				if (wait < 4e3) assert.deepEqual([during.side, side.filter((text) => text === "看得见,没有资料卡")], [["没显示,没有资料卡"], []], name + JSON.stringify(side));
				else assert.equal(during.side.at(-1), "看得见,没有资料卡", name + JSON.stringify(during));
				assert.equal(side.at(-1), "看得见,有资料卡", name + JSON.stringify(side));
				assert.deepEqual(errors, []);
			} finally { await context.close(); }
		}
	} finally { await browser.close(); }
});

// 2026-12-29：刚打开浏览器时，第一次画到「四边虚线加圆角」的框，显卡要现编译一段画虚线路径的着色器，滚动停 60～110ms（Chrome 162，16 遍都停）。
// 「图片没加载出来」的提示、「新号」标签、「展开全部 N 位」、签到日历里没到的日子以前都是这种框。单独一条边的虚线画的是直线，不用编译
test("四边都是虚线的框一个也没有，单独一条边的虚线可以", () => {
	// 样式写在脚本的字符串里：换行、制表是 \n、\t 两个字符，先换成空格，属性名前面才断得开
	const script = fs.readFileSync(process.env.NSMAX_SCRIPT_PATH || path.join(__dirname, "../nodeseek-max.user.js"), "utf8").replace(/\\[nrt]/g, " ");
	const boxes = (property) => [...script.matchAll(new RegExp(`([^{}]{0,160})\\{[^{}]*?\\b${property}:[^;{}]*\\b(?:dashed|dotted)\\b`, "g"))].map((match) => match[1].trim().slice(-120));
	assert.ok(boxes("border-(?:top|bottom|left)").length >= 5, "先确认这条检查还认得出样式里的虚线");
	assert.deepEqual(boxes("(?:border|outline)(?:-style)?"), []);
});
