"use strict";
// 冒烟测试工具：在 Chromium 中以 document-start 时机注入用户脚本，并用本地路由模拟站点与接口。
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
// NSMAX_SCRIPT_PATH：CI 里拿压缩后的发布产物再跑一遍完整测试（默认测源码）
const SCRIPT = fs.readFileSync(process.env.NSMAX_SCRIPT_PATH ? path.resolve(process.env.NSMAX_SCRIPT_PATH) : path.join(ROOT, "nodeseek-max.user.js"), "utf8");

const hotPosts = (kind) => ({
	updated_at: Math.floor(Date.now() / 1e3) - 120,
	posts: Array.from({ length: 15 }, (_, index) => ({
		score: 5e3 - index * 300,
		post: {
			id: 3000 + index,
			title: `${kind === "hot" ? "实时" : kind === "daily" ? "日榜" : "周榜"}热帖 ${index + 1}：甲骨文免费机器又开放注册了`,
			author: `author${index}`,
			author_id: 100 + index,
			views: 1000 - index * 20,
			comments: 50 - index
		}
	}))
});

// 油猴 API 垫片：存储落到 localStorage，跨域请求只放行热榜与更新检查。
const gmShim = (seed, fontFiles, manager) => `(() => {
	const PREFIX = "__gm__:";
	const seed = ${JSON.stringify(seed || {})};
	for (const [key, value] of Object.entries(seed)) if (localStorage.getItem(PREFIX + key) === null) localStorage.setItem(PREFIX + key, JSON.stringify(value));
	window.GM_getValue = (key, fallback) => {
		const raw = localStorage.getItem(PREFIX + key);
		return raw === null ? fallback : JSON.parse(raw);
	};
	window.GM_setValue = (key, value) => localStorage.setItem(PREFIX + key, JSON.stringify(value));
	window.GM_addStyle = (css) => {
		const style = document.createElement("style");
		style.textContent = css;
		(document.head || document.documentElement).append(style);
		return style;
	};
	window.__gmMenus = {};
	window.GM_registerMenuCommand = (name, callback) => { window.__gmMenus[name] = callback; };
	// 脚本不再弹系统通知（2026-12-25）：谁调用了就记下来，测试里查
	window.__gmNotifications = [];
	window.GM_notification = (details) => { window.__gmNotifications.push(details); };
	window.unsafeWindow = window;
	window.__gmRequests = [];
	window.GM_xmlhttpRequest = (details) => {
		window.__gmRequests.push(details.url);
		const hot = details.url.match(/^https:\\/\\/api\\.bimg\\.eu\\.org\\/(hot|daily|weekly)\\.json/);
		setTimeout(() => {
			if (hot) details.onload?.({ status: 200, responseText: JSON.stringify(window.__hotPosts(hot[1])) });
			else if (details.url.startsWith("https://cdn.jsdelivr.net/")) {
				// 字体：提供了真实文件就返回真实内容，否则返回一段伪造数据，验证签名/哈希校验会拒绝它。
				const encoded = ${JSON.stringify(fontFiles || {})}[details.url.split("/").pop()];
				const bytes = encoded ? Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)) : new Uint8Array(20000).fill(7);
				details.onload?.({ status: 200, response: bytes.buffer });
			}
			else if (details.url.includes("github.com/Ethan2258/Nodeseek-max/releases/")) details.onload?.({ status: 200, responseText: "// ==UserScript==\\n// @version      1.0.0\\n// ==/UserScript==\\n" });
			else if (details.url.startsWith("https://api.nodeimage.com/api/user/api-key")) {
				details.onload?.({ status: 200, response: { api_key: "mock-key" } });
			}
			else if (details.url.startsWith("https://api.nodeimage.com/api/upload") || details.url.startsWith("https://image.110726.com/")) {
				window.__uploads = (window.__uploads || []).concat({ url: details.url, headers: details.headers, anonymous: details.anonymous });
				details.onload?.({ status: 200, response: { success: true, links: { direct: "https://api.nodeimage.com/api/i/abc123.png" }, duplicate: false, image: { name: "shot.png", originalUrl: "/api/i/abc123.png" } } });
			}
			else if (details.url.startsWith("https://img.example.com/")) {
				// 第三方 / 自定义图床：记下请求（地址、请求头、表单字段），按自定义接口常见格式返回 data.url
				const fields = details.data instanceof FormData ? Array.from(details.data.keys()) : [];
				window.__uploads = (window.__uploads || []).concat({ url: details.url, headers: details.headers, anonymous: details.anonymous, fields });
				details.onload?.({ status: 200, response: { success: true, data: { url: "https://img.example.com/i/custom42.png", links: { url: "https://img.example.com/i/lsky42.png" } } } });
			}
			else details.onerror?.({});
		}, 30);
		return { abort() {} };
	};
	window.__hotPosts = ${hotPosts.toString()};
	const manager = ${JSON.stringify(manager || null)};
	if (manager?.type === "userscripts") {
		const get = window.GM_getValue, set = window.GM_setValue, xhr = window.GM_xmlhttpRequest;
		const pause = () => new Promise(resolve => setTimeout(resolve, manager.delay || 0));
		window.GM_info = { scriptHandler: "Userscripts", version: "test" };
		window.__userscriptsWrites = [];
		window.GM = {
			info: window.GM_info,
			async getValue(key, fallback) { await pause(); if (manager.failRead) throw new Error("存储读取失败"); return get(key, fallback); },
			async listValues() { await pause(); if (manager.failRead) throw new Error("存储读取失败"); return Object.keys(localStorage).filter(key => key.startsWith(PREFIX)).map(key => key.slice(PREFIX.length)); },
			async setValue(key, value) { await pause(); if (window.__userscriptsFailSettings && key.startsWith("nspp:settings:")) throw new Error("存储暂时不可用"); window.__userscriptsWrites.push(key); set(key, value); },
			xmlHttpRequest(details) { let handle; const task = new Promise((resolve,reject) => { handle = xhr({ ...details, onload(value) { details.onload?.(value); resolve(value); }, onerror(error) { details.onerror?.(error); reject(error); } }); }); task.abort = () => handle?.abort(); return task; }
		};
		delete window.GM_getValue; delete window.GM_setValue; delete window.GM_addStyle;
		delete window.GM_registerMenuCommand; delete window.GM_notification; delete window.unsafeWindow;
		if (manager.legacyXhr === false) delete window.GM_xmlhttpRequest;
	}
	if (manager?.type === "tampermonkey-dom") { window.GM_info = { scriptHandler: "Tampermonkey", sandboxMode: "dom", version: "5.6" }; window.GM = { info: window.GM_info }; }
})();`;

const apiResponses = {
	"/api/block-list/list": { success: true, data: [{ block_member_id: 42, block_member_name: "spammer" }] },
	"/api/notification/unread-count": { success: true, unreadCount: { atMe: 1, reply: 1, message: 1 } },
	"/api/notification/at-me/list": { success: true, atList: [
		{ id: 1, post_id: 2001, commenter_id: 42, commenter_name: "spammer", post_title: "垃圾广告", content: "<p>@tester 快来买</p>", viewed: 0, created_at: new Date().toISOString() },
		{ id: 2, post_id: 2002, commenter_id: 7, commenter_name: "friend", post_title: "正常讨论", content: "<p>@tester 你怎么看</p>", viewed: 1, created_at: new Date().toISOString() }
	] },
	"/api/notification/reply-to-me/list": { success: true, replyList: [] },
	"/api/account/getInfo/": { success: true, detail: { member_id: 10, member_name: "user0", rank: 3, coin: 1107, stardust: 19, nPost: 46, nComment: 867, follows: 0, fans: 0, created_at: new Date(Date.now() - 65 * 864e5).toISOString() } },
	"/api/notification/message/with/": { success: true, talkTo: { member_id: 7, member_name: "friend" }, msgArray: [
		{ id: 21, sender_id: 7, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "在吗？周末一起测速", viewed: 1, created_at: new Date(Date.now() - 36e5).toISOString() },
		{ id: 22, sender_id: 1, receiver_id: 7, sender_name: "tester", receiver_name: "friend", content: "好啊，用 NodeQuality 跑一遍", viewed: 1, created_at: new Date(Date.now() - 35e5).toISOString() },
		{ id: 23, sender_id: 7, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "行，结果发我", viewed: 0, created_at: new Date(Date.now() - 6e5).toISOString() }
	] },
	"/api/notification/message/list": { success: true, msgArray: [
		{ id: 11, sender_id: 42, receiver_id: 1, sender_name: "spammer", receiver_name: "tester", content: "加我微信", viewed: 0, created_at: new Date().toISOString() },
		{ id: 12, sender_id: 7, receiver_id: 1, sender_name: "friend", receiver_name: "tester", content: "周末一起测速", viewed: 1, created_at: new Date().toISOString() }
	] }
};

// options：额外的启动参数，比如 { ignoreDefaultArgs: ["--hide-scrollbars"] } 让滚动条真的画出来。
// { channel: "chromium" }：用完整版 Chrome。GitHub 上默认起的是精简版（headless shell），带着 #楼号 的页面刷新、返回时，图片还没下完它就常跳到
// #楼号，不恢复位置：不装脚本 24 次里也有 9 次；完整版（用户用的）72 次一次也没有（2026-12-29，两种都是 160.0.8195.19）。看「返回、刷新停在哪」的测试都用它
async function launch(options = {}) {
	// NSMAX_CHROMIUM：本地没有 Playwright 自带的 Chromium 时，指向已安装的 Chrome / Edge 可执行文件
	const candidates = [
		"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
		path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome SxS\\Application\\chrome.exe")
	];
	const defaultChrome = candidates.find(p => fs.existsSync(p));
	const executablePath = process.env.NSMAX_CHROMIUM || defaultChrome;
	// 「悬停预加载」的预取由浏览器进程自己发，不经过下面 open() 的拦截，以前会真的连到 nodeseek.com（2026-12-27）：
	// 不走系统代理、域名一律解析不了，请求就出不了这台机器
	return chromium.launch({ executablePath, args: ["--disable-gpu", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"], ...options });
}

// 打开一个页面：所有请求都在本地处理，外部网络一律拒绝。
// api：按接口路径给出依次返回的响应 [{ status, headers, body }]，用完后回到默认模拟数据；calls 记录每个接口被请求的次数。
// injectWhenRoot：等 <html> 元素出现后再执行脚本（Tampermonkey 在 Chrome 上的实际注入时机），默认在文档创建时执行。
// injectAfterPaint：页面画出第一帧之后才执行脚本（油猴默认的「Content Script API」注入得晚时就是这样）。
// manager: { type: "tampermonkey-dom" }：脚本放进隔离世界，读不到页面自己的变量，也看不到站点挂在元素上的 Vue 实例。
// 油猴按 @sandbox DOM 跑就是这样（用户电脑上的真实情况）；页面在 page.evaluate 里看不到脚本，反过来也一样。只有 Chromium 做得到
async function open(browser, url, { html, seed, fontFiles, manager, colorScheme = "light", viewport = { width: 1280, height: 900 }, device = {}, pages = {}, script = true, css = "", api = {}, external = {}, init = "", injectWhenRoot = false, injectAfterPaint = false, beforeNavigate, scriptSource = SCRIPT } = {}) {
	const calls = {};
	const context = await browser.newContext({ colorScheme, viewport, deviceScaleFactor: 1, ...device });
	const errors = [];
	const body = `${gmShim(seed, fontFiles, manager)}\n;(function () {\n${scriptSource}\n})();`;
	const run = `const run = () => { try { (0, eval)(${JSON.stringify(body)}); } catch (error) { window.__injectError = String(error); throw error; } };`;
	const isolated = manager?.type === "tampermonkey-dom";
	if (script && !isolated) await context.addInitScript({ content: injectAfterPaint
		? `(() => { if (window.top !== window) return; ${run} new PerformanceObserver((list, observer) => { if (!list.getEntries().some((entry) => entry.name === "first-contentful-paint")) return; observer.disconnect(); setTimeout(run, 0); }).observe({ type: "paint", buffered: true }); })();`
		: injectWhenRoot ? `(() => { ${run} if (document.documentElement) run(); else new MutationObserver((records, observer) => { if (!document.documentElement) return; observer.disconnect(); run(); }).observe(document, { childList: true }); })();` : body });
	if (init) await context.addInitScript({ content: init });
	if (css) await context.addInitScript({ content: `document.addEventListener("DOMContentLoaded", () => { const style = document.createElement("style"); style.textContent = ${JSON.stringify(css)}; document.head.append(style); });` });
	await context.route("**/*", async (route) => {
		const request = route.request();
		const target = new URL(request.url());
		// DeepFlood（同一套站点程序）和 NodeSeek 一样处理
		if (target.hostname === "www.nodeseek.com" || target.hostname === "www.deepflood.com") {
			const key = target.pathname.replace(/\/$/, "") || "/";
			if (key.startsWith("/api/")) {
				calls[key] = (calls[key] || 0) + 1;
				const scripted = api[key]?.[calls[key] - 1];
				// delay：接口晚一点回来（毫秒），看接口回来之前页面先显示什么
				if (scripted?.delay) await new Promise((resolve) => setTimeout(resolve, scripted.delay));
				if (scripted) return route.fulfill({ status: scripted.status, headers: { "content-type": "application/json", ...scripted.headers }, body: JSON.stringify(scripted.body ?? {}) });
				const body = Object.entries(apiResponses).find(([prefix]) => key === prefix || key.startsWith(`${prefix}`))?.[1] ?? { success: true, data: [] };
				return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
			}
			const page = pages[target.pathname] ?? (target.pathname === new URL(url).pathname ? html : undefined);
			// pages 里也可以给 { body, contentType }（比如站点直接返回 JSON 的地址）
			if (page) return route.fulfill({ status: 200, contentType: typeof page === "object" ? page.contentType : "text/html; charset=utf-8", body: typeof page === "object" ? page.body : page });
			if (/^\/avatar\//.test(target.pathname)) return route.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><rect width='40' height='40' fill='#9aa5b1'/></svg>" });
			return route.fulfill({ status: 404, body: "not found" });
		}
		// external：别的网站的接口（按主机名给出 JSON，或者一个按网址返回 JSON 的函数；返回 undefined 时照旧拒绝），比如抽奖开奖用的 drand
		if (external[target.hostname]) {
			const body = typeof external[target.hostname] === "function" ? await external[target.hostname](target) : external[target.hostname];
			if (body !== undefined) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
		}
		if (["example.com", "example.org", "link.zhihu.com", "c.pc.qq.com"].includes(target.hostname)) return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>${target.hostname}</title><p>${target.href}</p>` });
		return route.abort();
	});
	const page = await context.newPage();
	// WebKit 把「页面跳走、刷新那一下还在路上的请求」报成页面错误（… due to access control checks），Chromium 不报。
	// 这是浏览器在收尾，不是脚本出错：主干 CI 上两次撞到（脚本启动时查未读数的请求还没回来，测试就跳页 / 刷新）。
	// 只放过紧挨着整页跳转的这一条（前后 2 秒内，报错和跳转请求谁先到都算）；页面没跳而请求被拦，照样记成错误
	const cut = [];
	let leaving = -Infinity;
	page.on("request", (request) => {
		if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
		leaving = Date.now();
		for (const entry of cut.splice(0)) {
			if (leaving - entry.at < 2000 && errors.includes(entry.text)) errors.splice(errors.indexOf(entry.text), 1);
		}
	});
	page.on("pageerror", (error) => {
		// 浏览器按规范发的提示，不是脚本出错：这一帧又有尺寸变了、下一帧接着送。WebKit 打开带 #楼号 的帖子时偶尔有（v1.9.116 也有）
		if (/^ResizeObserver loop/.test(error.message) && browser.browserType().name() === "webkit") return;
		const text = `pageerror: ${error.message}`;
		if (/due to access control checks\.?$/.test(error.message)) {
			if (Date.now() - leaving < 2000) return;
			cut.push({ text, at: Date.now() });
		}
		errors.push(text);
	});
	page.on("console", (message) => {
		if (message.type() === "error" && !/Failed to load resource|net::ERR_FAILED/.test(message.text())) errors.push(`console: ${message.text()}`);
	});
	if (script && isolated) {
		const client = await context.newCDPSession(page);
		await client.send("Page.enable");
		await client.send("Page.addScriptToEvaluateOnNewDocument", { worldName: "userscript", source: `if (window.top === window) { ${run} run(); }` });
	}
	if (beforeNavigate) await beforeNavigate(page);
	await page.goto(url, { waitUntil: "domcontentloaded" });
	return { context, page, errors, calls };
}

// 脚本里的主题样式：把各段拼起来，还原构建时换成单字符的高频长串
function themeCssOf(source) {
	const lines = source.split("\n");
	const value = (name) => JSON.parse(lines.find((line) => line.startsWith(`\tvar ${name} = `)).trimEnd().slice(`\tvar ${name} = `.length, -1));
	const tokens = value("nsmax_theme_tokens");
	return value("nsmax_theme_segments").map(([, css]) => css).join("").replace(new RegExp(`[${Object.keys(tokens).join("")}]`, "g"), (token) => tokens[token]);
}

module.exports = {
	launch,
	open,
	themeCssOf,
	ROOT
};
