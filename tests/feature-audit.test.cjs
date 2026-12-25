"use strict";
// 2026-11-08 功能逐项检查找到的问题：签到在页面没有 __config__.user 时一次都没签；「只高亮」模式下屏蔽用户、等级不够的帖子不起作用
// （2026-11-09「只高亮」去掉了，旧值按「折叠」处理）；2026-11-09：签到请求没成时不再记成今天已签。
const test = require("node:test");
const assert = require("node:assert/strict");
const { launch, open } = require("./harness.cjs");
const { listPage, boardPage } = require("./fixtures/pages.cjs");
const KEY = "nspp:settings:www.nodeseek.com";
let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser?.close(); });
const ready = (page) => page.waitForFunction(() => document.documentElement.hasAttribute("data-nsmax-theme") && !document.documentElement.hasAttribute("data-nsmax-mounting") && performance.getEntriesByName("nsmax:deferred-start").length);

test("签到：页面配置里没有当前用户、只能从 Cookie 认出账号时照样发签到请求，不会直接记成今天已签", async () => {
	const html = listPage().replace('user: { member_id: 1, member_name: "tester" }', "user: undefined");
	assert.notEqual(html, listPage(), "夹具里的用户配置格式变了");
	const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", {
		html,
		beforeNavigate: (p) => p.context().addCookies([{ name: "member_id", value: "1", url: "https://www.nodeseek.com" }]),
		api: { "/api/attendance": [{ status: 200, body: { success: true, message: "签到成功，获得 5 个鸡腿", gain: 5 } }] }
	});
	try {
		await ready(page);
		await page.waitForFunction(() => document.querySelector("#nspp-tools .nspp-tool-icon[title='已签到']") || document.querySelector("#nspp-tools .nspp-tool-icon[hidden]"), null, { timeout: 5e3 });
		assert.equal(calls["/api/attendance"], 1, "发了一次签到请求");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到：请求没成（站点出错）时不记成今天已签，按钮留着，点一下重试能签上", async () => {
	const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", {
		html: listPage(),
		api: { "/api/attendance": [{ status: 502, body: {} }, { status: 200, body: { success: true, message: "签到成功，获得 3 个鸡腿", gain: 3 } }] }
	});
	try {
		await ready(page);
		await page.waitForFunction(() => Array.from(document.querySelectorAll(".nsmax-toast")).some((toast) => toast.textContent.includes("签到没成功")), null, { timeout: 8e3 });
		// 主题下工具条本身不显示（签到入口在资料卡），这里只看按钮没被标成 hidden（以前当天就藏起来）
		const button = page.locator("#nspp-tools .nspp-tool-icon[title='签到']");
		await button.waitFor({ state: "attached", timeout: 3e3 });
		assert.equal(await button.evaluate((el) => el.hidden), false, "按钮还在");
		const first = calls["/api/attendance"];
		// 签到请求跨标签页 10 秒内只发一次（withTabLock）：测试里不等这 10 秒，清掉锁再点
		await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes(":lock:") && key.includes("attendance")) localStorage.removeItem(key); });
		await button.dispatchEvent("click");
		await page.waitForFunction(() => Array.from(document.querySelectorAll(".nsmax-toast")).some((toast) => toast.textContent.includes("签到成功")), null, { timeout: 8e3 });
		assert.equal(calls["/api/attendance"], first + 1, "点按钮又发了一次");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("关键词屏蔽：以前存的「只高亮」（已去掉）按「折叠」处理，命中的帖子和屏蔽的用户都收起来", async () => {
	const seed = { [KEY]: { "content-filter": { enabled: true, keywords: "VPS", users: "user2", mode: "highlight" } } };
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), seed });
	try {
		await ready(page);
		await page.waitForFunction(() => document.querySelectorAll(".nsmax-filtered").length >= 2);
		const state = await page.evaluate(() => {
			const item = (id) => document.querySelector(`a[href="/post-${id}-1"]`).closest(".post-list-item");
			return { keyword: item(1001).hidden, user: item(1002).hidden, other: item(1000).hidden };
		});
		assert.deepEqual(state, { keyword: true, user: true, other: false });
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

// 2026-11-22 排查：两个标签页都开着时，各页拿自己打开时读到的那份设置 / 状态改了整段写回去，后写的把先写的冲掉
const secondTab = async (context, url) => {
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
	await page.goto(url, { waitUntil: "domcontentloaded" });
	return { page, errors };
};
const addKeyword = async (page, word) => {
	await page.getByRole("button", { name: "关键词屏蔽", exact: true }).click();
	const pop = page.locator(".nsmax-pop[data-kind=keywords]");
	await pop.getByRole("textbox", { name: "要屏蔽的关键词" }).fill(word);
	await pop.getByRole("button", { name: "添加", exact: true }).click();
	await page.keyboard.press("Escape");
};
const storedFilter = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem("__gm__:" + key) || "{}")["content-filter"] || {}, KEY);

test("两个标签页各加一个屏蔽词：两个都留下（以前后加的那页拿打开时的旧名单整段写回，先加的被冲掉）", async () => {
	const { context, page: a, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), viewport: { width: 1440, height: 900 } });
	try {
		const { page: b, errors: errorsB } = await secondTab(context, "https://www.nodeseek.com/");
		await ready(a); await ready(b);
		await addKeyword(a, "甲骨文");
		await a.waitForFunction((key) => (JSON.parse(localStorage.getItem("__gm__:" + key) || "{}")["content-filter"]?.keywords || "").includes("甲骨文"), KEY);
		await addKeyword(b, "CN2");
		await b.waitForFunction((key) => (JSON.parse(localStorage.getItem("__gm__:" + key) || "{}")["content-filter"]?.keywords || "").includes("CN2"), KEY);
		assert.deepEqual((await storedFilter(b)).keywords.split("\n").sort(), ["CN2", "甲骨文"]);
		// 删一个也只删那一个：B 页没见过「甲骨文」，删「CN2」时不能连带把「甲骨文」写没
		await b.getByRole("button", { name: "关键词屏蔽", exact: true }).click();
		await b.locator(".nsmax-pop[data-kind=keywords]").getByRole("button", { name: "删除「CN2」" }).click();
		await b.waitForFunction((key) => !(JSON.parse(localStorage.getItem("__gm__:" + key) || "{}")["content-filter"]?.keywords || "").includes("CN2"), KEY);
		assert.equal((await storedFilter(b)).keywords, "甲骨文");
		assert.deepEqual([...errors, ...errorsB], []);
	} finally { await context.close(); }
});

test("签到：别的标签页签过了，这一页回到前台时按钮跟着藏起来，不再重复发签到请求", async () => {
	const seed = { [KEY]: { attendance: { enabled: true, automatic: false } } };
	const { context, page: a, errors, calls } = await open(browser, "https://www.nodeseek.com/", {
		html: listPage(), seed,
		api: { "/api/attendance": [{ status: 200, body: { success: true, message: "签到成功，获得 5 个鸡腿", gain: 5 } }] }
	});
	try {
		const { page: b, errors: errorsB } = await secondTab(context, "https://www.nodeseek.com/");
		await ready(a); await ready(b);
		const button = (page) => page.locator("#nspp-tools .nspp-tool-icon[title='签到'], #nspp-tools .nspp-tool-icon[title='已签到']");
		await button(a).dispatchEvent("click");
		await a.waitForFunction(() => Array.from(document.querySelectorAll(".nsmax-toast")).some((toast) => toast.textContent.includes("签到成功")), null, { timeout: 8e3 });
		assert.equal(calls["/api/attendance"], 1);
		await b.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes(":lock:")) localStorage.removeItem(key); window.dispatchEvent(new Event("focus")); });
		await b.waitForTimeout(300);
		assert.equal(await button(b).evaluate((el) => el.hidden), true, "B 页的签到按钮跟着藏起来");
		await button(b).dispatchEvent("click");
		await b.waitForTimeout(500);
		assert.equal(calls["/api/attendance"], 1, "B 页没有再发一次签到");
		assert.deepEqual([...errors, ...errorsB], []);
	} finally { await context.close(); }
});

// 中文输入法打字时按 Esc 是收起候选词：以前关键词弹窗、资料卡、脚本设置跟着整个关掉（全局的 Esc 没看 isComposing）
const imeEscape = (locator) => locator.evaluate((el) => {
	el.focus();
	el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 229, isComposing: true, bubbles: true, cancelable: true, composed: true }));
});
test("输入法候选词还开着时按 Esc：关键词弹窗、资料卡备注、脚本设置都不关；不在打字时 Esc 照样关", async () => {
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		await page.getByRole("button", { name: "关键词屏蔽", exact: true }).click();
		const pop = page.locator(".nsmax-pop[data-kind=keywords]");
		await imeEscape(pop.getByRole("textbox", { name: "要屏蔽的关键词" }));
		assert.equal(await pop.count(), 1, "关键词弹窗还开着");
		await page.keyboard.press("Escape");
		// 真按 Esc 关掉（淡出约 0.12 秒后从页面上拿掉）
		await pop.waitFor({ state: "detached" });

		await page.locator("ul.post-list>li .info-author a").first().hover();
		await page.waitForSelector(".nsmax-person-pop dd");
		await page.locator(".nsmax-person-pop .nsmax-person-note").click();
		const note = page.locator(".nsmax-person-pop .nsmax-person-note-form input");
		await imeEscape(note);
		assert.equal(await page.locator(".nsmax-person-pop").count(), 1, "资料卡还开着");
		assert.equal(await note.count(), 1, "备注输入框还在");
		await page.mouse.move(5, 5);

		await page.getByRole("button", { name: "NodeSeek Max 设置", exact: true }).click();
		const dialog = page.locator("#nspp-settings dialog");
		await dialog.waitFor({ state: "visible" });
		await imeEscape(page.locator("#nspp-settings input[type=search]"));
		assert.equal(await dialog.evaluate((el) => el.open), true, "设置面板还开着");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

// 2026-12-21：窗口变大变小时重新摆卡片，以前把 resize 事件当成量好的尺寸用，算出来的位置无效，卡片停在原处、窗口变窄就露出一截在外面
test("资料卡开着时改窗口大小：卡片跟着名字重新摆好，不留在窗口外面", async () => {
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		const author = page.locator("ul.post-list>li .info-author a").first();
		await author.hover();
		await page.waitForSelector(".nsmax-person-pop dd");
		await page.waitForTimeout(300);
		// 只改大小，不动鼠标、不滚动（一滚卡片就收起）
		await page.evaluate(() => { const pop = document.querySelector(".nsmax-person-pop"); pop.style.left = "1100px"; dispatchEvent(new Event("resize")); });
		const at = () => page.evaluate(() => {
			const pop = document.querySelector(".nsmax-person-pop").getBoundingClientRect(), name = document.querySelector("ul.post-list>li .info-author a").getBoundingClientRect();
			return { left: pop.left, right: pop.right, top: pop.top, bottom: pop.bottom, nameLeft: name.left, nameTop: name.top, nameBottom: name.bottom, width: innerWidth, height: innerHeight };
		});
		const box = await at();
		assert.ok(box.left < 1000, `卡片摆回名字旁边：${JSON.stringify(box)}`);
		assert.ok(Math.min(Math.abs(box.top - box.nameBottom), Math.abs(box.bottom - box.nameTop)) <= 24, `紧挨着名字：${JSON.stringify(box)}`);
		assert.ok(box.left >= 0 && box.right <= box.width && box.top >= 0 && box.bottom <= box.height, JSON.stringify(box));
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});
test("资料卡缓存：过期的那些写新的时顺手清掉，不在会话存储里越攒越多", async () => {
	const init = `if (window.top === window && !sessionStorage.getItem("nsmax:test-seeded")) { sessionStorage.setItem("nsmax:test-seeded", "1"); for (let i = 0; i < 300; i++) sessionStorage.setItem("nsmax:person:" + (90000 + i), JSON.stringify({ at: Date.now() - 36e5, data: { member_name: "old" + i } })); sessionStorage.setItem("nsmax:person:777", JSON.stringify({ at: Date.now() - 1000, data: { member_name: "fresh" } })); }`;
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), init, viewport: { width: 1440, height: 900 } });
	try {
		await ready(page);
		await page.locator("ul.post-list>li .info-author a").first().hover();
		await page.waitForSelector(".nsmax-person-pop dd");
		await page.waitForFunction(() => Object.keys(sessionStorage).filter((key) => key.startsWith("nsmax:person:")).length < 10);
		const keys = await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("nsmax:person:")));
		assert.ok(keys.includes("nsmax:person:777"), "没过期的留着");
		assert.equal(keys.some((key) => /:9\d{4}$/.test(key)), false, "过期的清掉");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

// 2026-12-25 真站：今天签过以后再签，站点回的是 HTTP 500 {"success":false,"message":"今天已完成签到，请勿重复操作"}（不是 4xx）。
// 以前 5xx 一律当成没签成，什么都不记，于是每刷新一次就再签一次、再弹一次「签到没成功」
const STATE = "nspp:state:www.nodeseek.com:attendance";
const SIGNED = { status: 500, body: { success: false, message: "今天已完成签到，请勿重复操作" } };
const beijingDay = (at = Date.now()) => new Date(at + 8 * 36e5).toISOString().slice(0, 10);
const toasts = (page) => page.evaluate(() => Array.from(document.querySelectorAll(".nsmax-toast"), (toast) => toast.textContent));
const waitToast = (page, text) => page.waitForFunction((text) => Array.from(document.querySelectorAll(".nsmax-toast")).some((toast) => toast.textContent.includes(text)), text, { timeout: 8e3 });
const signState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), STATE);
const signedToday = (page) => page.waitForFunction(([key, day]) => JSON.parse(localStorage.getItem(key) || "{}")["day:1"] === day, [STATE, beijingDay()], { timeout: 8e3 });
const signButton = (page) => page.locator("#nspp-tools .nspp-tool-icon[title='签到'], #nspp-tools .nspp-tool-icon[title='已签到']");
// 签到请求跨标签页 10 秒内只发一次（withTabLock）：清掉锁，测的才是「记住了，所以不再发」，不是「被锁挡住」
const dropLocks = (page) => page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes(":lock:")) localStorage.removeItem(key); });
const refresh = async (page) => {
	await page.waitForFunction(() => !document.querySelector("#nspp-tools [aria-busy]"));
	await dropLocks(page);
	await page.reload({ waitUntil: "domcontentloaded" });
	await ready(page);
	await signButton(page).waitFor({ state: "attached", timeout: 5e3 });
	await page.waitForTimeout(600);
};

test("签到：站点用 HTTP 500 回「今天已完成签到」时记成今天已签，不弹失败提示，刷新后不再发请求", async () => {
	const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), api: { "/api/attendance": [SIGNED, SIGNED, SIGNED] } });
	try {
		await ready(page);
		await signedToday(page);
		assert.equal(await signButton(page).evaluate((el) => el.hidden), true, "签到按钮收起来");
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), []);
		await refresh(page);
		assert.equal(calls["/api/attendance"], 1, "刷新后没有再发签到请求");
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), []);
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到：真没签成时，刷新后 10 分钟内不再自动发、不再弹；过了 10 分钟再试一次但当天不再弹；手动点每次都有回应", async () => {
	const down = { status: 502, body: {} };
	const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), api: { "/api/attendance": [down, down, down, SIGNED] } });
	try {
		await ready(page);
		await waitToast(page, "签到没成功");
		await refresh(page);
		assert.equal(calls["/api/attendance"], 1, "刷新后 10 分钟内没有再自动签");
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), [], "刷新后不再弹一次");
		// 把记下的失败时间拨到 11 分钟前
		await page.evaluate((key) => { const state = JSON.parse(localStorage.getItem(key)); state["failed:1"].at -= 11 * 60e3; localStorage.setItem(key, JSON.stringify(state)); }, STATE);
		await refresh(page);
		assert.equal(calls["/api/attendance"], 2, "过了 10 分钟自动再试");
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), [], "同一天自动签没成只提示一次");
		await dropLocks(page);
		await signButton(page).dispatchEvent("click");
		await waitToast(page, "签到没成功");
		assert.equal(calls["/api/attendance"], 3);
		assert.notEqual((await signState(page))["day:1"], beijingDay(), "没签成不记成今天已签");
		await page.waitForFunction(() => !document.querySelector("#nspp-tools [aria-busy]"));
		await dropLocks(page);
		await signButton(page).dispatchEvent("click");
		await waitToast(page, "今天已经签到过了");
		await signedToday(page);
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到：站点只说出错、没说原因时查签到榜上自己的记录——是今天的就记成已签，是昨天的不算", async () => {
	for (const [at, signed] of [[Date.now(), true], [Date.now() - 864e5, false]]) {
		const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), api: {
			"/api/attendance": [{ status: 500, body: { success: false, message: "系统繁忙" } }],
			"/api/attendance/board": [{ status: 200, body: { list: [], record: { id: 1, member_id: 1, day_id: 1540, gain: 5, created_at: new Date(at).toISOString() }, order: 10, total: 20 } }]
		} });
		try {
			await ready(page);
			if (signed) {
				await signedToday(page);
				assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), []);
			} else {
				await waitToast(page, "签到没成功");
				assert.equal((await signState(page))["day:1"], undefined, "昨天的记录不算今天签过");
			}
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
});

test("签到：离开页面时被打断的签到不算没签成，不弹提示、不让下一页等 10 分钟", async () => {
	let hold;
	const held = new Promise((resolve) => { hold = resolve; });
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), beforeNavigate: (p) => p.route(/\/api\/attendance\?/, (route) => hold(route)) });
	try {
		await ready(page);
		const route = await held;
		// persisted：页面进往返缓存（整页关掉的那种离开，模块本来就停了）
		await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
		await route.abort();
		await page.waitForFunction(() => !document.querySelector("#nspp-tools [aria-busy]"));
		await page.waitForTimeout(300);
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), []);
		assert.deepEqual(await signState(page), {}, "没有记下失败，也没有记成已签");
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到页横幅：站点回了别的错误（不是今天已签过）时不写成「今日已完成签到」，按钮留着", async () => {
	let body = { message: "USER NOT FOUND", status: 404, success: false };
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/board", {
		html: boardPage(), seed: { [KEY]: { attendance: { enabled: false } } },
		beforeNavigate: (p) => p.route(/\/api\/attendance\?/, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify(body) }))
	});
	try {
		await page.waitForSelector(".nsmax-board-banner .nsmax-board-btn-fixed");
		await page.locator(".nsmax-board-btn-fixed").click();
		await page.waitForFunction(() => document.querySelector(".nsmax-board-banner-text")?.textContent.includes("USER NOT FOUND"));
		assert.match(await page.locator(".nsmax-board-banner-text").innerText(), /^签到没成功/);
		assert.equal(await page.locator(".nsmax-board-btn-fixed").isEnabled(), true, "按钮留着，可以再点");
		body = SIGNED.body;
		await page.locator(".nsmax-board-btn-fixed").click();
		await page.waitForSelector(".nsmax-board-badge-done");
		assert.match(await page.locator(".nsmax-board-banner").innerText(), /今天已完成签到/);
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到：本机时间比站点快、刚过零点时，站点说的「今天」还是昨天——不记成新的一天已签，也不弹失败提示", async () => {
	// 本机 12 月 26 日 0 点 0 分 5 秒，站点还在 25 日；签到榜上自己的记录是 25 日的
	// 只挪 Date.now：Playwright 的 page.clock 会连 performance 一起换掉，脚本的启动标记就读不到了
	const init = `{ const now = Date.now.bind(Date); Date.now = () => now() + ${Date.parse("2026-12-25T16:00:05Z") - Date.now()}; }`;
	const board = { status: 200, body: { list: [], record: { id: 1, member_id: 1, day_id: 1540, gain: 5, created_at: "2026-12-25T10:37:51.000Z" }, order: 10, total: 20 } };
	for (const answer of [SIGNED, { status: 200, body: { success: true, message: "签到成功，获得 5 个鸡腿", gain: 5 } }]) {
		const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", {
			html: listPage(), api: { "/api/attendance": [answer], "/api/attendance/board": [board, board] }, init
		});
		try {
			await ready(page);
			await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || "{}")["failed:1"], STATE, { timeout: 8e3 });
			assert.notEqual((await signState(page))["day:1"], "2026-12-26", "新的一天还没签，不能记成已签");
			assert.deepEqual((await toasts(page)).filter((text) => text.includes("没成功")), []);
			await refresh(page);
			assert.equal(calls["/api/attendance"], 1, "等 10 分钟再试，不是每刷新一次就试");
			assert.equal(await signButton(page).evaluate((el) => el.hidden), false, "按钮还在");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	}
});

test("签到：签到榜上的记录是别的账号的（别的标签页换了账号），不算这个账号签过", async () => {
	const { context, page, errors } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), api: {
		"/api/attendance": [{ status: 500, body: { success: false, message: "系统繁忙" } }],
		"/api/attendance/board": [{ status: 200, body: { list: [], record: { id: 1, member_id: 2, day_id: 1540, gain: 5, created_at: new Date().toISOString() }, order: 10, total: 20 } }]
	} });
	try {
		await ready(page);
		await waitToast(page, "签到没成功");
		assert.notEqual((await signState(page))["day:1"], beijingDay());
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});

test("签到：没签成以后开新标签页也接着等 10 分钟；回到这一页时按存储里最新的时间算，不用这一页的旧记录", async () => {
	const down = { status: 502, body: {} };
	const { context, page: a, errors, calls } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), api: { "/api/attendance": [down, SIGNED] } });
	try {
		await ready(a);
		await waitToast(a, "签到没成功");
		await a.waitForFunction(() => !document.querySelector("#nspp-tools [aria-busy]"));
		await dropLocks(a);
		const { page: b, errors: errorsB } = await secondTab(context, "https://www.nodeseek.com/");
		await ready(b);
		await signButton(b).waitFor({ state: "attached", timeout: 5e3 });
		await b.waitForTimeout(600);
		assert.equal(calls["/api/attendance"], 1, "新标签页没有马上再签");
		assert.deepEqual((await toasts(b)).filter((text) => text.includes("签到")), []);
		await b.close();
		// 页面在往返缓存里时收不到别的页的 storage 事件：同一页里直接改存储也没有这个事件，回到前台时要重读
		await a.evaluate((key) => { const state = JSON.parse(localStorage.getItem(key)); state["failed:1"].at -= 11 * 60e3; localStorage.setItem(key, JSON.stringify(state)); document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); }, STATE);
		await signedToday(a);
		assert.equal(calls["/api/attendance"], 2);
		assert.deepEqual([...errors, ...errorsB], []);
	} finally { await context.close(); }
});

test("签到：请求先断、过一会儿才离开页面（Safari 点链接时是这个顺序）也不算没签成", async () => {
	let hold;
	const held = new Promise((resolve) => { hold = resolve; });
	const { context, page, errors, calls } = await open(browser, "https://www.nodeseek.com/", { html: listPage(), beforeNavigate: (p) => p.route(/\/api\/attendance\?/, (route) => hold(route)) });
	try {
		await ready(page);
		await (await held).abort();
		for (let i = 0; i < 50 && !calls["/api/attendance/board"]; i++) await page.waitForTimeout(20);
		await page.waitForTimeout(200);
		await page.evaluate(() => { for (const type of ["pagehide", "pageshow"]) window.dispatchEvent(new PageTransitionEvent(type, { persisted: true })); });
		await page.waitForFunction(() => !document.querySelector("#nspp-tools [aria-busy]"));
		await page.waitForTimeout(300);
		assert.deepEqual((await toasts(page)).filter((text) => text.includes("签到")), []);
		assert.deepEqual(await signState(page), {});
		assert.deepEqual(errors, []);
	} finally { await context.close(); }
});
