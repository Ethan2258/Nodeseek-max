"use strict";
// 私信聊天的滚动位置（2026-12-13）：发完消息、轮询、切回标签页以后一直停在最新消息；往上翻着看时不被拉走；
// 刷新时已经画好的消息节点不重建（以前整块重建，图片重新加载、内容先塌后撑，iPhone Safari 没有滚动锚定，画面就停在上面）
const test = require("node:test");
const assert = require("node:assert/strict");
const { webkit, devices } = require("playwright");
const { launch, open } = require("./harness.cjs");
const { nativeTalkPage } = require("./fixtures/pages.cjs");

const IMAGE = "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='300'><rect width='600' height='300' fill='#58a'/></svg>";
const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");
// Chromium 用电脑尺寸，WebKit 用 iPhone（用户主要在 iPhone Safari 上用）
const layouts = { chromium: { viewport: { width: 1280, height: 900 } }, webkit: { viewport: { width: 390, height: 664 }, device: (({ defaultBrowserType, ...device }) => device)(devices["iPhone 13"]) } };

// 服务器：会话记录 history（可以在测试里往里加），/send 收到的消息追加进去；图片晚 imageDelay 毫秒到、不让缓存，
// gate 给了就等测试放行才回图片
// spacing：相邻两条消息隔多久（超过 5 分钟才有时间分隔线）
function server({ count = 40, image = (i) => i % 9 === 4, imageDelay = 300, spacing = 4e5 } = {}) {
	const now = Date.now();
	const history = Array.from({ length: count }, (_, i) => ({
		id: 100 + i, sender_id: i % 3 ? 10 : 1, receiver_id: i % 3 ? 1 : 10, sender_name: i % 3 ? "friend" : "tester", receiver_name: i % 3 ? "tester" : "friend",
		content: image(i) ? `看图 ![图](https://img.example.net/${i}.png)` : `第 ${i} 条消息，${"内容".repeat(i % 5 + 1)}`,
		viewed: 1, is_markdown: true, created_at: new Date(now - (count - i) * spacing).toISOString()
	}));
	// talkName：服务器说的对方名字（测改名）
	const state = { history, nextId: 500, gate: null, sent: [], talkName: "friend" };
	state.route = async (page) => {
		await page.route("https://img.example.net/**", async (route) => {
			if (state.gate) await state.gate;
			await new Promise((resolve) => setTimeout(resolve, imageDelay));
			await route.fulfill({ status: 200, headers: { "cache-control": "no-store" }, contentType: "image/svg+xml", body: IMAGE }).catch(() => {});
		});
		await page.route(/\/api\/notification\/message\/with\/10$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, talkTo: { member_id: 10, member_name: state.talkName }, msgArray: history }) }));
		await page.route(/\/api\/notification\/message\/send$/, (route) => {
			const body = JSON.parse(route.request().postData());
			const row = { id: state.nextId++, sender_id: 1, receiver_id: 10, sender_name: "tester", receiver_name: "friend", content: body.content, viewed: 0, is_markdown: body.markdown, created_at: new Date().toISOString() };
			history.push(row);
			state.sent.push(row);
			route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) });
		});
		await page.route(/\/api\/notification\/message\/list/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, msgArray: [{ ...history.at(-1), max_id: history.at(-1).id }] }) }));
	};
	return state;
}

const openTalk = (browser, engine, state) => open(browser, "https://www.nodeseek.com/notification?nsmax-msg-poll=1#/message?mode=talk&to=10", {
	html: nativeTalkPage({ mobile: engine === "webkit" }), ...layouts[engine], beforeNavigate: state.route
});
const rowCount = (page) => page.evaluate(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length);
const gap = (page) => page.evaluate(() => { const t = document.querySelector(".nspp-messages-thread"); return Math.round(t.scrollHeight - t.scrollTop - t.clientHeight); });
// 从现在起每一帧记一次离底部多远（取最大值）
const startGapLog = (page) => page.evaluate(() => {
	const t = document.querySelector(".nspp-messages-thread");
	window.__maxGap = 0;
	const tick = () => { window.__maxGap = Math.max(window.__maxGap, t.scrollHeight - t.scrollTop - t.clientHeight); window.__gapFrame = requestAnimationFrame(tick); };
	tick();
});
const maxGap = (page) => page.evaluate(() => { cancelAnimationFrame(window.__gapFrame); return Math.round(window.__maxGap); });
async function send(page, engine, text) {
	await page.locator(".nspp-messages textarea").fill(text);
	if (engine === "webkit") await page.locator(".nspp-messages-send").tap();
	else await page.keyboard.press("Enter");
}
// 站点的「切回标签页」：消息中心收到 visibilitychange 会把会话和聊天记录都重新读一遍（和 60 秒一次的轮询走同一段）
const refreshAll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const wait = (page, ms) => page.waitForTimeout(ms);

for (const engine of engines) {
	let browser;
	test.before(async () => { if (!browser) browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });

	test(`${engine} 私信发完消息：轮询、切回标签页以后一直贴着底，已经画好的消息和图片不重建`, async () => {
		const state = server();
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length >= 40);
			await wait(page, 1200);
			assert.ok(await gap(page) <= 2, "打开会话停在最底下");
			// 给现有的消息和图片做记号（用 JS 属性，不改 DOM）：重建过的节点就没有这个记号了
			await page.evaluate(() => { for (const el of document.querySelectorAll(".nspp-messages-thread .nspp-messages-message, .nspp-messages-thread img")) el.__probe = true; });
			const marked = await page.evaluate(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length);
			await startGapLog(page);
			await send(page, engine, "我刚发的一条消息");
			await page.waitForFunction(() => (document.querySelector(".nspp-messages-thread")?.textContent || "").includes("我刚发的一条消息"));
			await wait(page, 1500);
			await refreshAll(page);
			await wait(page, 1500);
			await refreshAll(page);
			await wait(page, 2000);
			assert.ok(await maxGap(page) <= 2, "发消息以后每一帧都在最底下");
			const after = await page.evaluate(() => {
				const rows = [...document.querySelectorAll(".nspp-messages-thread .nspp-messages-message")];
				return { kept: rows.filter((el) => el.__probe).length, rows: rows.length, images: [...document.querySelectorAll(".nspp-messages-thread img")].every((img) => img.__probe || !img.closest(".nspp-messages-bubble")), sent: rows.filter((el) => el.textContent.includes("我刚发的一条消息")).length };
			});
			assert.equal(after.kept, marked, "原来的消息节点一个都没重建");
			assert.equal(after.images, true, "气泡里的图片还是原来那几张（不重新加载）");
			assert.equal(after.sent, 1, "刚发的消息只有一条（本地那条换成服务器回来的，不重复）");
			assert.equal(after.rows, 41);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	test(`${engine} 私信最后一条带图：图片晚到也停在最底下（打开时、自己发图时）`, async () => {
		const state = server({ count: 20, image: (i) => i === 19, imageDelay: 600 });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length >= 20);
			await page.waitForFunction(() => [...document.querySelectorAll(".nspp-messages-bubble img")].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(await gap(page) <= 2, `图片到了以后还在最底下（离底 ${await gap(page)}px）`);
			await send(page, engine, "再发一张 ![图](https://img.example.net/mine.png)");
			await page.waitForFunction(() => [...document.querySelectorAll(".nspp-messages-bubble img")].some((img) => img.src.endsWith("/mine.png") && img.complete && img.naturalWidth > 0), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(await gap(page) <= 2, `自己发的图片到了以后还在最底下（离底 ${await gap(page)}px）`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	// 离底不到 48px 仍算贴着底：来了新消息要跟到底。以前窗口高度一变（手机地址栏收放、输入框长高）也滚到底，慢慢往上拖的那一小段被弹回去
	test(`${engine} 私信从最底下往上拖了一点：自动刷新、窗口变高变矮都不弹回去，来了新消息才跟到底`, async () => {
		const state = server({ count: 40, image: () => false });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length >= 40);
			await wait(page, 800);
			await page.evaluate(() => { document.querySelector(".nspp-messages-thread").scrollTop -= 30; });
			await wait(page, 200);
			assert.equal(await gap(page), 30, "拖开了 30px");
			await refreshAll(page);
			await wait(page, 1200);
			assert.equal(await gap(page), 30, "自动刷新，没有新内容");
			const size = page.viewportSize(), tall = () => page.evaluate(() => document.querySelector(".nspp-messages-thread").clientHeight), before = await tall();
			for (const height of [size.height - 60, size.height - 10]) {
				await page.setViewportSize({ width: size.width, height });
				await wait(page, 300);
				assert.notEqual(await tall(), before, "聊天区的高度跟着变了");
				assert.equal(await gap(page), 30, `窗口高 ${height}`);
			}
			state.history.push({ id: 900, sender_id: 10, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "对方新发的消息", viewed: 0, is_markdown: true, created_at: new Date().toISOString() });
			await page.waitForFunction(() => (document.querySelector(".nspp-messages-thread")?.textContent || "").includes("对方新发的消息"), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(await gap(page) <= 2, `新消息来了跟到底（离底 ${await gap(page)}px）`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	// 手机键盘开着时往上滑开一段，再收起键盘：聊天区变高，人已经在最底下了，脚本还当他在往上翻，新消息来了不跟、也没有提示
	test(`${engine} 私信往上滑开一段，聊天区变高、人又回到最底下：来了新消息照样跟到底`, async () => {
		const state = server({ count: 40, image: () => false });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length >= 40);
			await wait(page, 800);
			const size = page.viewportSize();
			await page.setViewportSize({ width: size.width, height: size.height - 250 });
			await wait(page, 300);
			await page.evaluate(() => { document.querySelector(".nspp-messages-thread").scrollTop -= 120; });
			await wait(page, 200);
			assert.equal(await gap(page), 120, "滑开了 120px");
			await page.setViewportSize(size);
			await wait(page, 300);
			assert.ok(await gap(page) < 1, `聊天区变高以后就在最底下（离底 ${await gap(page)}px）`);
			state.history.push({ id: 901, sender_id: 10, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "对方新发的消息，" + "写得长一点。".repeat(20), viewed: 0, is_markdown: true, created_at: new Date().toISOString() });
			await page.waitForFunction(() => (document.querySelector(".nspp-messages-thread")?.textContent || "").includes("对方新发的消息"), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(await gap(page) <= 2, `新消息来了跟到底（离底 ${await gap(page)}px）`);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	test(`${engine} 私信往上翻着看：上面的图片晚到、来了新消息，看着的那一条都不动`, async () => {
		const state = server({ count: 40, image: (i) => i === 20, imageDelay: 50 });
		let release;
		state.gate = new Promise((resolve) => { release = resolve; });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length >= 40);
			await wait(page, 500);
			// 往上翻：第 23 条消息顶到视口最上面，带图的第 20 条在视口上面一点（图片还没回来）
			const target = await page.evaluate(() => {
				const t = document.querySelector(".nspp-messages-thread");
				const row = [...t.querySelectorAll(".nspp-messages-message")].find((el) => el.textContent.includes("第 23 条消息"));
				t.scrollTop += row.getBoundingClientRect().top - t.getBoundingClientRect().top;
				return true;
			});
			assert.ok(target);
			await wait(page, 300);
			const where = () => page.evaluate(() => {
				const t = document.querySelector(".nspp-messages-thread");
				const row = [...t.querySelectorAll(".nspp-messages-message")].find((el) => el.textContent.includes("第 23 条消息"));
				return Math.round(row.getBoundingClientRect().top - t.getBoundingClientRect().top);
			});
			const before = await where();
			release();
			await page.waitForFunction(() => [...document.querySelectorAll(".nspp-messages-bubble img")].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(Math.abs(await where() - before) <= 2, `上面的图片撑开以后，看着的那一条不动（${before} → ${await where()}）`);
			// 对方发来一条新消息（自动轮询读到）
			state.history.push({ id: 900, sender_id: 10, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "对方新发的消息", viewed: 0, is_markdown: true, created_at: new Date().toISOString() });
			await page.waitForFunction(() => (document.querySelector(".nspp-messages-thread")?.textContent || "").includes("对方新发的消息"), null, { timeout: 8e3 });
			await wait(page, 300);
			assert.ok(Math.abs(await where() - before) <= 2, "来了新消息也不把正在看的位置拉走");
			assert.ok(await gap(page) > 100, "没被拉到最底下");
			assert.equal(await rowCount(page), 41);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});

	for (const [dense, spacing] of [["", 4e5], ["（聊得密，前面补上消息以后时间分隔线没了）", 6e4]]) test(`${engine} 私信「加载更早的本地记录」：早的加在上面，原来最上面那条留在原处${dense}`, async () => {
		const state = server({ count: 230, image: () => false, spacing });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForSelector(".nspp-messages-earlier");
			await page.evaluate(() => { document.querySelector(".nspp-messages-thread").scrollTop = 0; });
			await wait(page, 300);
			const where = () => page.evaluate(() => {
				const t = document.querySelector(".nspp-messages-thread");
				const row = [...t.querySelectorAll(".nspp-messages-message")].find((el) => el.textContent.includes("第 30 条消息"));
				return row ? Math.round(row.getBoundingClientRect().top - t.getBoundingClientRect().top) : null;
			});
			const before = await where();
			assert.ok(before !== null && before < 400, "第 30 条（显示出来的 200 条里最早的）在视口顶上");
			await page.locator(".nspp-messages-earlier").click();
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length === 230);
			await wait(page, 200);
			assert.ok(Math.abs(await where() - before) <= 2, `原来最上面那条留在原处（${before} → ${await where()}）`);
			assert.equal(await page.locator(".nspp-messages-earlier").count(), 0, "全部显示出来以后不再有「加载更早」");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});
	// 「加载更早」按钮会沿用好几轮（v1.9.106 起），以前点的时候按建按钮那一刻的名字重画：第二次打开时先按本地存档画（那时还是旧名字），
	// 服务器回来换成新名字以后消息条数没变、按钮没重建，一点「加载更早」聊天顶上的名字又变回旧的
	test(`${engine} 私信「加载更早」：对方改了名，点了以后顶上还是新名字，头像的替代文字也跟着换`, async () => {
		const state = server({ count: 230, image: () => false });
		const { context, page, errors } = await openTalk(browser, engine, state);
		try {
			await page.waitForSelector(".nspp-messages-earlier");
			// 第一次打开把 230 条存进本地存档；对方改名后再打开同一个会话
			state.talkName = "friend-new";
			await page.reload({ waitUntil: "domcontentloaded" });
			const heading = page.locator(".nspp-messages-heading > strong");
			await page.waitForFunction(() => document.querySelector(".nspp-messages-heading > strong")?.textContent === "friend-new");
			await page.waitForSelector(".nspp-messages-earlier");
			await wait(page, 300);
			await page.locator(".nspp-messages-earlier").click();
			await page.waitForFunction(() => document.querySelectorAll(".nspp-messages-thread .nspp-messages-message").length === 230);
			assert.equal(await heading.textContent(), "friend-new", "点了「加载更早」以后顶上还是新名字");
			const alts = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll(".nspp-messages-thread .nspp-messages-message:not(.is-mine) .nspp-messages-avatar"), (img) => img.alt))]);
			assert.deepEqual(alts, ["friend-new"], "对方头像的替代文字是新名字");
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	});
}
