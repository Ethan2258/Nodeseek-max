"use strict";
// 看过的帖子变灰（2026-11-28 加回）：列表里打开看过的帖子标题换成次一级字色。以前两回的问题都要避开——
// 浏览器 :visited 一页浅灰像配色错了、帖子页自己的标题也被标灰、记录写油猴存储让返回上一页整页重新加载、首帧之后才标闪一下
const test = require("node:test");
const assert = require("node:assert/strict");
const { launch, open } = require("./harness.cjs");
const { listPage, postPage } = require("./fixtures/pages.cjs");
const OPT_KEY = "nspp:settings:www.nodeseek.com";
const READ_KEY = "nsmax:read-posts";
let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser?.close(); });
const wait = (page, ms) => page.waitForTimeout(ms);
const ready = (page) => page.waitForFunction(() => document.documentElement.hasAttribute("data-nsmax-theme") && !document.documentElement.hasAttribute("data-nsmax-mounting") && performance.getEntriesByName("nsmax:deferred-start").length);
// 列表里的帖子都当作已经按内容查过抽奖，免得后台查抽奖的请求、标签混进来
const CHECKED = `localStorage.setItem("nsmax:special-checked", JSON.stringify(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [String(1000 + i), Date.now()]))));`;
const seedRead = (ids) => `if (window.top === window) { ${CHECKED} if (localStorage.getItem(${JSON.stringify(READ_KEY)}) === null) localStorage.setItem(${JSON.stringify(READ_KEY)}, ${JSON.stringify(ids)}); }`;
const stored = (page) => page.evaluate((key) => localStorage.getItem(key), READ_KEY);
// 自动接上的行，链接是完整网址：一律按路径比
const readRows = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#nsk-body-left ul.post-list > li.post-list-item[data-nsmax-read]"), (li) => new URL(li.querySelector(".post-title a").getAttribute("href"), location.href).pathname));

test("列表：首帧就标好看过的帖子；字色是 --text-muted（浅色、深色对比度都过 4.5:1），只换颜色不改行高，鼠标移上去照常是悬停色", async () => {
	for (const dark of [false, true]) {
		// 第一帧画出来时已经标上的行
		const init = `${seedRead("1000,1003,9999")};(() => { if (window.top !== window) return; new PerformanceObserver((list) => {
			if (window.__first || !list.getEntries().some((entry) => entry.name === "first-contentful-paint")) return;
			window.__first = Array.from(document.querySelectorAll("li.post-list-item[data-nsmax-read] .post-title a"), (a) => a.getAttribute("href"));
		}).observe({ type: "paint", buffered: true }); })();`;
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage({ dark }), colorScheme: dark ? "dark" : "light", init, viewport: { width: 1440, height: 900 } });
		try {
			await ready(page);
			await page.waitForFunction(() => window.__first);
			assert.deepEqual(await page.evaluate(() => window.__first), ["/post-1000-1", "/post-1003-1"], "第一帧里就是标好的样子，不会先黑后灰");
			assert.deepEqual(await readRows(page), ["/post-1000-1", "/post-1003-1"]);
			const look = await page.evaluate(() => {
				const rgb = (value) => value.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
				const lum = (value) => { const [r, g, b] = rgb(value).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
				const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
				const probe = document.createElement("span");
				document.body.append(probe);
				const token = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
				const tokens = { text: token("--text"), muted: token("--text-muted"), panel: (probe.style.color = "var(--panel)", getComputedStyle(probe).color) };
				probe.remove();
				const color = (href) => getComputedStyle(document.querySelector(`.post-title a[href="${href}"]`)).color;
				return { tokens, read: color("/post-1000-1"), unread: color("/post-1002-1"), contrast: ratio(color("/post-1000-1"), tokens.panel), apart: ratio(color("/post-1000-1"), color("/post-1002-1")) };
			});
			assert.equal(look.read, look.tokens.muted, "看过的标题是 --text-muted");
			assert.equal(look.unread, look.tokens.text, "没看过的照旧是正文色");
			assert.ok(look.contrast >= 4.5, `看过的标题对卡片底色对比度 ${look.contrast.toFixed(2)}`);
			assert.ok(look.apart >= 1.8, `和没看过的标题分得开：${look.apart.toFixed(2)}`);
			// 只换颜色：去掉标记前后整行一样高、标题一样宽
			const size = await page.evaluate(() => {
				const row = document.querySelector('li.post-list-item[data-nsmax-read]');
				const measure = () => [row.getBoundingClientRect().height, row.querySelector(".post-title a").getBoundingClientRect().width, getComputedStyle(row.querySelector(".post-title a")).fontWeight];
				const marked = measure();
				row.removeAttribute("data-nsmax-read");
				const plain = measure();
				row.setAttribute("data-nsmax-read", "");
				return { marked, plain };
			});
			assert.deepEqual(size.marked, size.plain, "标上前后行高、标题宽度、字重都不变");
			// 鼠标移上去：悬停色（浅色是正文黑，深色是亮黄），和没看过的标题一样
			await page.locator('.post-title a[href="/post-1002-1"]').hover();
			await wait(page, 400);
			const unreadHover = await page.locator('.post-title a[href="/post-1002-1"]').evaluate((a) => getComputedStyle(a).color);
			await page.locator('.post-title a[href="/post-1000-1"]').hover();
			await wait(page, 400);
			const readHover = await page.locator('.post-title a[href="/post-1000-1"]').evaluate((a) => getComputedStyle(a).color);
			assert.equal(readHover, unreadHover, "看过的标题悬停时和别的标题一样变色");
			assert.notEqual(readHover, look.tokens.muted);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
});

test("帖子页：真看过才记（后台打开切过去才算），按帖子编号记、再看一次挪到最后；帖子页自己的标题不变灰；不写油猴存储", async () => {
	// 页面一开始不可见（中键在后台打开）：__show() 之后才算看过
	const init = `${seedRead("1005,1000,1007")};(() => {
		if (window.top !== window) return;
		let state = "hidden";
		Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => state });
		Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => state !== "visible" });
		window.__show = () => { state = "visible"; document.dispatchEvent(new Event("visibilitychange")); };
		const set = Storage.prototype.setItem; window.__writes = [];
		Storage.prototype.setItem = function (key, value) { window.__writes.push(String(key)); return set.call(this, key, value); };
	})();`;
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-3", { html: postPage(), init, viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		await wait(page, 2600);
		assert.equal(await stored(page), "1005,1000,1007", "后台标签页里没看，不记");
		await page.evaluate(() => window.__show());
		await page.waitForFunction((key) => localStorage.getItem(key) === "1005,1007,1000", READ_KEY);
		// 帖子页自己的标题、侧栏最近浏览不跟着变灰
		const title = await page.evaluate(() => {
			const probe = document.createElement("span");
			document.body.append(probe);
			probe.style.color = "var(--text-muted)";
			const muted = getComputedStyle(probe).color;
			probe.remove();
			const heading = document.querySelector(".nsk-post .post-title h1 a, .nsk-post .post-title h1");
			return { muted, heading: getComputedStyle(heading).color, marked: document.querySelectorAll("[data-nsmax-read]").length };
		});
		assert.notEqual(title.heading, title.muted, "帖子页自己的标题不变灰");
		assert.equal(title.marked, 0);
		const writes = await page.evaluate(() => window.__writes);
		assert.deepEqual(writes.filter((key) => key.startsWith("__gm__:")), [], "不写油猴存储（写了会让返回上一页整页重新加载）");
		assert.equal(writes.filter((key) => key === "nsmax:read-posts").length, 1, "看一篇只写一次");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("从帖子返回（往返缓存恢复）、别的标签页里看完：列表马上按新记录标；记录是空的也照常", async () => {
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), init: `if (window.top === window) { ${CHECKED} }`, pages: { "/post-1002-1": postPage() }, viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		assert.deepEqual(await readRows(page), [], "没有记录：一行都不标");
		// 另一个标签页打开 1002：这一页收到 storage 事件后标上
		const other = await context.newPage();
		await other.goto("https://www.nodeseek.com/post-1002-1", { waitUntil: "domcontentloaded" });
		await page.waitForFunction(() => document.querySelector('li.post-list-item[data-nsmax-read] .post-title a[href="/post-1002-1"]'), null, { timeout: 8000 });
		assert.equal(await stored(page), "1002");
		await other.close();
		// 往返缓存恢复：离开期间记录变了（同一标签页里写的不会有 storage 事件），pageshow(persisted) 时重标
		await page.evaluate((key) => {
			localStorage.setItem(key, "1002,1004");
			window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
		}, READ_KEY);
		assert.deepEqual(await readRows(page), ["/post-1002-1", "/post-1004-1"]);
		// 切回这个标签页时也对一遍（标签页被冻结、错过了 storage 事件）
		await page.evaluate((key) => {
			localStorage.setItem(key, "1004");
			document.dispatchEvent(new Event("visibilitychange"));
		}, READ_KEY);
		assert.deepEqual(await readRows(page), ["/post-1004-1"]);
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("自动接上的下一页：新行画出来之前就标好", async () => {
	const pageN = (n) => listPage().replace(/href="\/page-2" rel="next"/g, `href="/page-${n + 1}" rel="next"`).replace(/\/post-(\d+)-1/g, (m, id) => `/post-${Number(id) + n * 100}-1`);
	const init = `${seedRead("1001,1201,1203")};(() => {
		if (window.top !== window) return;
		window.__late = [];
		new MutationObserver((records) => {
			for (const record of records) for (const node of record.addedNodes) {
				if (node.nodeType !== 1 || !node.matches("li.post-list-item") || document.readyState === "loading") continue;
				// 下一帧画之前（requestAnimationFrame 在绘制前）看这一行标没标
				requestAnimationFrame(() => window.__late.push([new URL(node.querySelector(".post-title a")?.getAttribute("href") || "/", location.href).pathname, node.hasAttribute("data-nsmax-read")]));
			}
		}).observe(document, { childList: true, subtree: true });
	})();`;
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), init, pages: { "/page-2": pageN(2), "/page-3": pageN(3) }, seed: { [OPT_KEY]: { "infinite-scroll": { enabled: true, posts: true, comments: true } } }, viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		for (let i = 0; i < 6 && !(await page.locator('a[href$="/post-1203-1"]').count()); i++) {
			await page.mouse.wheel(0, 4000);
			await wait(page, 450);
		}
		await page.waitForSelector('a[href$="/post-1203-1"]', { state: "attached" });
		await wait(page, 100);
		const late = await page.evaluate(() => window.__late.filter(([href]) => /\/post-12\d\d-1/.test(href)));
		assert.ok(late.length >= 6, "接上了第 2 页");
		assert.deepEqual(late.filter(([, marked]) => marked).map(([href]) => href), ["/post-1201-1", "/post-1203-1"], "第一次画出来时就标好了");
		assert.deepEqual(await readRows(page), ["/post-1001-1", "/post-1201-1", "/post-1203-1"]);
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("关掉「看过的帖子变灰」：列表不标、帖子页不记；设置里在「浏览」页", async () => {
	const seed = { [OPT_KEY]: { "sb-read-posts": { enabled: false } } };
	{
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), seed, init: seedRead("1000,1003"), viewport: { width: 1440, height: 900 } });
		try {
			await ready(page);
			await wait(page, 300);
			assert.deepEqual(await readRows(page), []);
			await page.evaluate(() => window.__gmMenus["NodeSeek Max 设置"]());
			const item = page.locator("#nspp-settings").getByText("看过的帖子变灰", { exact: true });
			await item.first().waitFor({ state: "attached" });
			// 在「浏览」页，紧跟在「我的回复」后面
			const order = await page.evaluate(() => Array.from(document.getElementById("nspp-settings").shadowRoot.querySelectorAll("*"), (el) => el.childElementCount === 0 ? el.textContent.trim() : "").filter((text) => ["我的回复", "看过的帖子变灰", "悬停资料卡"].includes(text)));
			assert.deepEqual(order, ["我的回复", "看过的帖子变灰", "悬停资料卡"]);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
	{
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postPage(), seed, init: seedRead("1003"), viewport: { width: 1440, height: 900 } });
		try {
			await ready(page);
			await wait(page, 2600);
			assert.equal(await stored(page), "1003", "关掉以后不再记录");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
});

test("记录上限 5000 篇、最早的先丢；站点存储满了丢掉最早的一半再写", async () => {
	const many = Array.from({ length: 5000 }, (_, i) => String(100000 + i)).join(",");
	{
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postPage(), init: seedRead(many), viewport: { width: 1440, height: 900 } });
		try {
			await ready(page);
			await page.waitForFunction((key) => (localStorage.getItem(key) || "").endsWith(",1000"), READ_KEY);
			const ids = (await stored(page)).split(",");
			assert.equal(ids.length, 5000);
			assert.equal(ids[0], "100001", "最早看的那篇丢掉");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
	{
		// 记录超过 20000 字时写不进去（模拟站点存储满了）
		const init = `${seedRead(many)};(() => { if (window.top !== window) return; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === ${JSON.stringify(READ_KEY)} && String(value).length > 20000) throw new DOMException("full", "QuotaExceededError"); return set.call(this, key, value); }; })();`;
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/post-1000-1", { html: postPage(), init, viewport: { width: 1440, height: 900 } });
		try {
			await ready(page);
			await page.waitForFunction((key) => (localStorage.getItem(key) || "").endsWith(",1000"), READ_KEY);
			const ids = (await stored(page)).split(",");
			assert.ok(ids.length < 2900 && ids.length > 1000, `丢掉最早的一半：剩 ${ids.length} 篇`);
			assert.equal(ids.at(-1), "1000", "刚看的这篇留着");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
});

test("手机（触屏）：列表里看过的照样变灰；点过的链接一直算悬停，也不会把刚看的那篇变回正文色", async () => {
	const { devices } = require("playwright");
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage({ mobile: true }), init: seedRead("1000"), viewport: { width: 390, height: 844 }, device: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } } });
	try {
		await ready(page);
		assert.deepEqual(await readRows(page), ["/post-1000-1"]);
		const link = page.locator('.post-title a[href="/post-1000-1"]');
		const before = await link.evaluate((a) => getComputedStyle(a).color);
		await link.hover();
		await wait(page, 400);
		assert.equal(await link.evaluate((a) => a.matches(":hover")), true);
		assert.equal(await link.evaluate((a) => getComputedStyle(a).color), before, "触屏上停在链接上（点过以后）也还是灰的");
		assert.notEqual(before, await page.locator('.post-title a[href="/post-1002-1"]').evaluate((a) => getComputedStyle(a).color));
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});
